import { ConvexError, v } from 'convex/values';

import { mutation, query } from './_generated/server';
import { CODING_TIME_LIMIT_SECONDS } from './coding';

const GRACE_PERIOD_MS = 60_000;

const testCaseValidator = v.object({
  input: v.string(),
  expectedOutput: v.string(),
});

interface TestCaseSpec {
  input: string;
  expectedOutput: string;
}

function assertGraderSecret(provided: string): void {
  const expected = process.env.GRADER_SECRET;
  if (!expected) {
    throw new Error('Unauthorized');
  }
  const maxLen = Math.max(provided.length, expected.length);
  let diff = provided.length ^ expected.length;
  for (let i = 0; i < maxLen; i++) {
    const a = i < provided.length ? provided.charCodeAt(i) : 0;
    const b = i < expected.length ? expected.charCodeAt(i) : 0;
    diff |= a ^ b;
  }
  if (diff !== 0) {
    throw new Error('Unauthorized');
  }
}

export const getGradingBundle = query({
  args: {
    graderSecret: v.string(),
    candidateId: v.id('candidates'),
  },
  returns: v.object({
    questionId: v.id('questions'),
    title: v.string(),
    sampleTests: v.array(testCaseValidator),
    hiddenTests: v.array(testCaseValidator),
    startedAt: v.union(v.number(), v.null()),
    timeLimitSeconds: v.number(),
    isTest: v.boolean(),
    alreadySubmitted: v.boolean(),
  }),
  handler: async (ctx, args) => {
    assertGraderSecret(args.graderSecret);

    const candidate = await ctx.db.get(args.candidateId);
    if (!candidate) {
      throw new Error(`Candidate not found: ${args.candidateId}`);
    }
    if (!candidate.codingQuestionId) {
      throw new Error(
        `Candidate has no assigned coding question: ${args.candidateId}`
      );
    }

    const question = await ctx.db.get(candidate.codingQuestionId);
    if (!question) {
      throw new Error(`Question not found: ${candidate.codingQuestionId}`);
    }

    const existingSubmission = await ctx.db
      .query('codingSubmissions')
      .withIndex('by_candidate', q => q.eq('candidateId', args.candidateId))
      .first();

    const sampleTests = JSON.parse(question.sampleTests) as TestCaseSpec[];
    const hiddenTests = JSON.parse(question.hiddenTests) as TestCaseSpec[];

    return {
      questionId: question._id,
      title: question.title,
      sampleTests,
      hiddenTests,
      startedAt: candidate.codingStartedAt ?? null,
      timeLimitSeconds: CODING_TIME_LIMIT_SECONDS,
      isTest: candidate.isTest === true,
      alreadySubmitted: existingSubmission !== null,
    };
  },
});

export const recordSubmission = mutation({
  args: {
    graderSecret: v.string(),
    candidateId: v.id('candidates'),
    language: v.string(),
    code: v.string(),
    reason: v.string(),
    passed: v.number(),
    total: v.number(),
    score: v.number(),
    results: v.string(),
    report: v.string(),
  },
  returns: v.object({
    submissionId: v.id('codingSubmissions'),
    late: v.boolean(),
  }),
  handler: async (ctx, args) => {
    assertGraderSecret(args.graderSecret);

    const candidate = await ctx.db.get(args.candidateId);
    if (!candidate) {
      throw new Error(`Candidate not found: ${args.candidateId}`);
    }
    if (!candidate.codingQuestionId) {
      throw new Error(
        `Candidate has no assigned coding question: ${args.candidateId}`
      );
    }

    const existingSubmission = await ctx.db
      .query('codingSubmissions')
      .withIndex('by_candidate', q => q.eq('candidateId', args.candidateId))
      .first();

    if (existingSubmission !== null && candidate.isTest !== true) {
      throw new ConvexError('ALREADY_SUBMITTED');
    }

    const submittedAt = Date.now();
    const late =
      candidate.codingStartedAt !== undefined &&
      submittedAt >
        candidate.codingStartedAt +
          CODING_TIME_LIMIT_SECONDS * 1000 +
          GRACE_PERIOD_MS;

    const submissionId = await ctx.db.insert('codingSubmissions', {
      candidateId: args.candidateId,
      questionId: candidate.codingQuestionId,
      code: args.code,
      language: args.language,
      reason: args.reason,
      passed: args.passed,
      total: args.total,
      score: args.score,
      results: args.results,
      submittedAt,
      late,
    });

    const parsed = JSON.parse(args.report) as unknown;
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      throw new Error('Invalid report JSON');
    }
    const reportObj = parsed as Record<string, unknown>;
    const existingGrading =
      typeof reportObj.grading === 'object' &&
      reportObj.grading !== null &&
      !Array.isArray(reportObj.grading)
        ? (reportObj.grading as Record<string, unknown>)
        : {};
    reportObj.grading = {
      ...existingGrading,
      late,
      submissionId,
    };

    await ctx.db.patch(args.candidateId, {
      codingReport: JSON.stringify(reportObj),
    });

    return {
      submissionId,
      late,
    };
  },
});
