import { api } from '@/convex/_generated/api';
import { Id } from '@/convex/_generated/dataModel';
import {
  ALLOWED_LANGUAGES,
  AllowedLanguage,
  MAX_SOURCE_BYTES,
  PISTON_URL,
  PistonResponseData,
  byteLength,
  clientIp,
  createRateLimiter,
  runOnPiston,
} from '@/lib/piston';

import { NextResponse } from 'next/server';

import { ConvexHttpClient } from 'convex/browser';

export const runtime = 'nodejs';
export const maxDuration = 60;

const RATE_LIMIT = 10;
const RATE_WINDOW_MS = 60_000;
const TEST_CONCURRENCY = 3;
const MAX_ERROR_CHARS = 300;

const ALLOWED_REASONS = new Set([
  'SUBMITTED',
  'TIME_UP',
  'VIOLATIONS',
  'SYSTEM_ERROR',
]);

type SubmissionReason = 'SUBMITTED' | 'TIME_UP' | 'VIOLATIONS' | 'SYSTEM_ERROR';

type TestCaseSpec = {
  input: string;
  expectedOutput: string;
};

type GradingBundle = {
  questionId: Id<'questions'>;
  title: string;
  sampleTests: TestCaseSpec[];
  hiddenTests: TestCaseSpec[];
  startedAt: number | null;
  timeLimitSeconds: number;
  isTest: boolean;
  alreadySubmitted: boolean;
};

type GradedTestResult = {
  kind: 'sample' | 'hidden';
  index: number;
  passed: boolean;
  timedOut: boolean;
  error?: string;
};

type ParsedSubmitBody = {
  candidateId: string;
  language: AllowedLanguage;
  code: string;
  reason: SubmissionReason;
  clientReport: Record<string, unknown>;
};

const rateLimited = createRateLimiter(RATE_LIMIT, RATE_WINDOW_MS);

function badRequest(message: string) {
  return NextResponse.json({ message }, { status: 400 });
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function parseSubmitBody(
  body: unknown
): { ok: true; data: ParsedSubmitBody } | { ok: false; message: string } {
  if (!isPlainObject(body)) {
    return { ok: false, message: 'Expected a JSON object' };
  }

  const { candidateId, language, code, reason, clientReport } = body;

  if (typeof candidateId !== 'string' || !candidateId.trim()) {
    return { ok: false, message: 'candidateId must be a non-empty string' };
  }
  if (typeof language !== 'string' || !ALLOWED_LANGUAGES.has(language)) {
    return {
      ok: false,
      message: 'language must be one of javascript, python, java',
    };
  }
  if (typeof code !== 'string') {
    return { ok: false, message: 'code must be a string' };
  }
  if (byteLength(code) > MAX_SOURCE_BYTES) {
    return { ok: false, message: 'code must be at most 64 KB' };
  }
  if (typeof reason !== 'string' || !ALLOWED_REASONS.has(reason)) {
    return {
      ok: false,
      message:
        'reason must be one of SUBMITTED, TIME_UP, VIOLATIONS, SYSTEM_ERROR',
    };
  }
  if (!isPlainObject(clientReport)) {
    return { ok: false, message: 'clientReport must be an object' };
  }

  return {
    ok: true,
    data: {
      candidateId: candidateId.trim(),
      language: language as AllowedLanguage,
      code,
      reason: reason as SubmissionReason,
      clientReport,
    },
  };
}

function shortError(text: string | undefined): string | undefined {
  if (!text) return undefined;
  const trimmed = text.trim();
  if (!trimmed) return undefined;
  return trimmed.slice(0, MAX_ERROR_CHARS);
}

function evaluatePistonResult(
  data: unknown,
  expectedOutput: string
): { passed: boolean; timedOut: boolean; error?: string } {
  const result = isPlainObject(data) ? (data as PistonResponseData) : {};
  const timedOut = Boolean(result.timedOut);
  const compile = isPlainObject(result.compile) ? result.compile : undefined;
  const run = isPlainObject(result.run) ? result.run : undefined;

  const compileFailed =
    compile !== undefined && compile.code !== 0 && compile.code != null;
  const stdout = compileFailed
    ? ''
    : typeof run?.stdout === 'string'
      ? run.stdout
      : '';
  const passed =
    !timedOut && !compileFailed && stdout.trim() === expectedOutput.trim();

  if (passed) {
    return { passed: true, timedOut: false };
  }

  let rawError: string | undefined;
  if (compileFailed) {
    rawError =
      (typeof compile.stderr === 'string' && compile.stderr) ||
      (typeof compile.output === 'string' && compile.output) ||
      'Compilation failed';
  } else if (timedOut) {
    rawError =
      (typeof run?.stderr === 'string' && run.stderr) || 'Time limit exceeded';
  } else {
    rawError =
      (typeof run?.stderr === 'string' && run.stderr) ||
      (result.outputTruncated ? 'Output limit exceeded' : undefined);
  }

  const error = shortError(rawError);
  return error
    ? { passed: false, timedOut, error }
    : { passed: false, timedOut };
}

class PistonRunnerError extends Error {}

async function runTestsWithConcurrency(
  language: AllowedLanguage,
  code: string,
  tasks: Array<{ kind: 'sample' | 'hidden'; index: number; test: TestCaseSpec }>
): Promise<GradedTestResult[]> {
  if (!code.trim()) {
    return tasks.map(task => ({
      kind: task.kind,
      index: task.index,
      passed: false,
      timedOut: false,
      error: 'No code submitted',
    }));
  }

  const results = new Array<GradedTestResult>(tasks.length);
  let nextIndex = 0;
  let aborted = false;

  async function worker() {
    while (!aborted) {
      const idx = nextIndex++;
      if (idx >= tasks.length) return;
      const task = tasks[idx];

      let response: { status: number; data: unknown };
      try {
        response = await runOnPiston({
          language,
          code,
          stdin: task.test.input,
        });
      } catch (err) {
        aborted = true;
        throw new PistonRunnerError(
          err instanceof Error ? err.message : 'Piston request failed'
        );
      }

      if (response.status !== 200) {
        aborted = true;
        const msg =
          isPlainObject(response.data) &&
          typeof response.data.message === 'string'
            ? response.data.message
            : `Piston returned HTTP ${response.status}`;
        throw new PistonRunnerError(msg);
      }

      const evaluated = evaluatePistonResult(
        response.data,
        task.test.expectedOutput
      );
      results[idx] = {
        kind: task.kind,
        index: task.index,
        ...evaluated,
      };
    }
  }

  const workerCount = Math.min(TEST_CONCURRENCY, tasks.length);
  await Promise.all(Array.from({ length: workerCount }, () => worker()));
  return results;
}

export async function POST(req: Request) {
  if (rateLimited(clientIp(req))) {
    return NextResponse.json({ message: 'Too many requests' }, { status: 429 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return badRequest('Invalid JSON body');
  }

  const parsed = parseSubmitBody(body);
  if (!parsed.ok) return badRequest(parsed.message);

  const convexUrl = process.env.NEXT_PUBLIC_CONVEX_URL;
  const graderSecret = process.env.GRADER_SECRET;
  if (!convexUrl || !graderSecret) {
    return NextResponse.json(
      { message: 'Server grading is not configured' },
      { status: 500 }
    );
  }

  const { candidateId, language, code, reason, clientReport } = parsed.data;
  const client = new ConvexHttpClient(convexUrl);

  let bundle: GradingBundle;
  try {
    bundle = (await client.query(api.grading.getGradingBundle, {
      graderSecret,
      candidateId: candidateId as Id<'candidates'>,
    })) as GradingBundle;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    console.error('Failed to load grading bundle:', message);
    return NextResponse.json(
      { message: 'Failed to load grading bundle' },
      { status: 500 }
    );
  }

  if (bundle.alreadySubmitted && !bundle.isTest) {
    return NextResponse.json(
      { message: 'Assessment already submitted' },
      { status: 409 }
    );
  }

  const sampleTests = Array.isArray(bundle.sampleTests)
    ? bundle.sampleTests
    : [];
  const hiddenTests = Array.isArray(bundle.hiddenTests)
    ? bundle.hiddenTests
    : [];

  const tasks = [
    ...sampleTests.map((test, index) => ({
      kind: 'sample' as const,
      index,
      test,
    })),
    ...hiddenTests.map((test, index) => ({
      kind: 'hidden' as const,
      index,
      test,
    })),
  ];

  let results: GradedTestResult[];
  try {
    results = await runTestsWithConcurrency(language, code, tasks);
  } catch (err) {
    console.error(
      'Piston grading failed:',
      err instanceof Error ? err.message : err
    );
    return NextResponse.json(
      {
        message: `Code runner unreachable or timed out at ${PISTON_URL}. Submission was not recorded.`,
      },
      { status: 502 }
    );
  }

  const sampleResults = results.filter(r => r.kind === 'sample');
  const hiddenResults = results.filter(r => r.kind === 'hidden');

  const sampleTotal = sampleTests.length;
  const hiddenTotal = hiddenTests.length;
  const samplePassed = sampleResults.filter(r => r.passed).length;
  const hiddenPassed = hiddenResults.filter(r => r.passed).length;
  const passed = samplePassed + hiddenPassed;
  const total = sampleTotal + hiddenTotal;
  const score = total > 0 ? Math.round((passed / total) * 100) : 0;

  const testCases = [
    ...sampleTests.map((test, i) => ({
      name: `Test Case ${i + 1}`,
      input: test.input,
      expectedOutput: test.expectedOutput,
      status: sampleResults[i]?.passed ? 'passed' : 'failed',
    })),
    ...hiddenTests.map((_, i) => ({
      name: `Hidden Test ${i + 1}`,
      hidden: true,
      status: hiddenResults[i]?.passed ? 'passed' : 'failed',
    })),
  ];

  const grading = {
    source: 'server' as const,
    passed,
    total,
    score,
    samplePassed,
    sampleTotal,
    hiddenPassed,
    hiddenTotal,
    gradedAt: Date.now(),
  };

  const report = {
    ...clientReport,
    candidateId,
    questionId: bundle.questionId,
    questionTitle: bundle.title,
    language,
    code,
    reason,
    testCases,
    grading,
  };

  try {
    const { late } = (await client.mutation(api.grading.recordSubmission, {
      graderSecret,
      candidateId: candidateId as Id<'candidates'>,
      language,
      code,
      reason,
      passed,
      total,
      score,
      results: JSON.stringify(results),
      report: JSON.stringify(report),
    })) as { submissionId: string; late: boolean };

    return NextResponse.json(
      {
        score,
        passed,
        total,
        samplePassed,
        sampleTotal,
        hiddenPassed,
        hiddenTotal,
        late,
      },
      { status: 200 }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : '';
    const data = (err as { data?: unknown } | null)?.data;
    if (data === 'ALREADY_SUBMITTED' || message.includes('ALREADY_SUBMITTED')) {
      return NextResponse.json(
        { message: 'Assessment already submitted' },
        { status: 409 }
      );
    }
    console.error('Failed to record coding submission:', message);
    return NextResponse.json(
      { message: 'Failed to record submission' },
      { status: 500 }
    );
  }
}
