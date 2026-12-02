import { NextResponse } from 'next/server';

// Proxies code execution to a self-hosted Piston instance (the public
// emkc.org API is allowlist-only, and Piston sends no CORS headers).
const PISTON_URL = process.env.PISTON_URL ?? 'http://localhost:2000';

const ALLOWED_LANGUAGES = new Set(['javascript', 'python', 'java']);
const MAX_SOURCE_BYTES = 64 * 1024;
const RUN_TIMEOUT_MS = 5000;
const COMPILE_TIMEOUT_MS = 10000;
const MEMORY_LIMIT_BYTES = 256 * 1024 * 1024;
// This Piston build kills the process once combined output exceeds 1024 bytes
// and returns an empty stdout with run.status === 'OL'.
const OUTPUT_CAP_BYTES = 1024;
const PISTON_DEADLINE_MS = 20_000;
const RATE_LIMIT = 30;
const RATE_WINDOW_MS = 60_000;

const hitsByIp = new Map<string, number[]>();

const LIMIT_ERROR =
  /^([A-Za-z0-9_]+) cannot exceed the configured limit of (\d+)$/;

type PistonFile = { name?: string; content: string };

type PistonRequest = {
  language: string;
  version: '*';
  files: PistonFile[];
  stdin: string;
  run_timeout: number;
  compile_timeout: number;
  run_memory_limit?: number;
  compile_memory_limit?: number;
};

function clientIp(req: Request): string {
  const forwarded = req.headers.get('x-forwarded-for');
  const ip = forwarded?.split(',')[0]?.trim();
  return ip || 'local';
}

function rateLimited(ip: string): boolean {
  const now = Date.now();
  const recent = (hitsByIp.get(ip) ?? []).filter(t => now - t < RATE_WINDOW_MS);
  if (recent.length >= RATE_LIMIT) {
    hitsByIp.set(ip, recent);
    return true;
  }
  recent.push(now);
  hitsByIp.set(ip, recent);
  return false;
}

function byteLength(value: string): number {
  return new TextEncoder().encode(value).length;
}

function badRequest(message: string) {
  return NextResponse.json({ message }, { status: 400 });
}

function parseExecution(
  body: unknown
): { ok: true; request: PistonRequest } | { ok: false; message: string } {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, message: 'Expected a JSON object' };
  }
  const record = body as Record<string, unknown>;
  const { language, files, stdin } = record;

  if (typeof language !== 'string' || !ALLOWED_LANGUAGES.has(language)) {
    return {
      ok: false,
      message: 'language must be one of javascript, python, java',
    };
  }
  if (!Array.isArray(files) || files.length !== 1) {
    return { ok: false, message: 'files must contain exactly one file' };
  }
  const file = files[0];
  if (!file || typeof file !== 'object' || Array.isArray(file)) {
    return {
      ok: false,
      message: 'files[0] must be an object with string content',
    };
  }
  const content = (file as Record<string, unknown>).content;
  if (typeof content !== 'string') {
    return { ok: false, message: 'files[0].content must be a string' };
  }
  if (byteLength(content) > MAX_SOURCE_BYTES) {
    return { ok: false, message: 'file content must be at most 64 KB' };
  }
  if (stdin !== undefined && typeof stdin !== 'string') {
    return { ok: false, message: 'stdin must be a string' };
  }
  const stdinText = typeof stdin === 'string' ? stdin : '';
  if (byteLength(stdinText) > MAX_SOURCE_BYTES) {
    return { ok: false, message: 'stdin must be at most 64 KB' };
  }

  const pistonFile: PistonFile = { content };
  if (language === 'java') pistonFile.name = 'Main.java';

  return {
    ok: true,
    request: {
      language,
      version: '*',
      files: [pistonFile],
      stdin: stdinText,
      run_timeout: RUN_TIMEOUT_MS,
      compile_timeout: COMPILE_TIMEOUT_MS,
      run_memory_limit: MEMORY_LIMIT_BYTES,
      compile_memory_limit: MEMORY_LIMIT_BYTES,
    },
  };
}

function annotate(data: unknown): unknown {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return data;
  const record = data as Record<string, unknown>;
  const run =
    record.run && typeof record.run === 'object' && !Array.isArray(record.run)
      ? (record.run as Record<string, unknown>)
      : undefined;
  const stdout = typeof run?.stdout === 'string' ? run.stdout : '';
  const signal = run?.signal;
  const status = run?.status;
  return {
    ...record,
    timedOut: status === 'TO' || (signal === 'SIGKILL' && status !== 'OL'),
    outputTruncated: stdout.length >= OUTPUT_CAP_BYTES || status === 'OL',
  };
}

async function callPiston(
  payload: PistonRequest
): Promise<{ status: number; data: unknown }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PISTON_DEADLINE_MS);
  try {
    const res = await fetch(`${PISTON_URL}/api/v2/execute`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    const raw = await res.text();
    try {
      return { status: res.status, data: JSON.parse(raw) };
    } catch {
      return { status: res.status, data: { message: raw } };
    }
  } finally {
    clearTimeout(timer);
  }
}

function relaxLimits(payload: PistonRequest, message: string): boolean {
  const match = LIMIT_ERROR.exec(message);
  if (!match) return false;
  const [, field, maxRaw] = match;
  const max = Number(maxRaw);
  if (!Number.isFinite(max)) return false;

  if (field === 'run_memory_limit' || field === 'compile_memory_limit') {
    if (
      payload.run_memory_limit === undefined &&
      payload.compile_memory_limit === undefined
    ) {
      return false;
    }
    delete payload.run_memory_limit;
    delete payload.compile_memory_limit;
    return true;
  }
  if (field === 'run_timeout' && payload.run_timeout > max) {
    payload.run_timeout = max;
    return true;
  }
  if (field === 'compile_timeout' && payload.compile_timeout > max) {
    payload.compile_timeout = max;
    return true;
  }
  return false;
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

  const parsed = parseExecution(body);
  if (!parsed.ok) return badRequest(parsed.message);

  try {
    let result = await callPiston(parsed.request);
    for (let attempt = 0; attempt < 4; attempt++) {
      const message =
        result.data &&
        typeof result.data === 'object' &&
        !Array.isArray(result.data) &&
        typeof (result.data as { message?: unknown }).message === 'string'
          ? (result.data as { message: string }).message
          : '';
      if (result.status !== 400 || !relaxLimits(parsed.request, message)) break;
      result = await callPiston(parsed.request);
    }
    return NextResponse.json(annotate(result.data), { status: result.status });
  } catch (err) {
    const name = err instanceof Error ? err.name : '';
    if (name === 'AbortError' || name === 'TimeoutError') {
      return NextResponse.json(
        { message: 'Code runner timed out' },
        { status: 504 }
      );
    }
    return NextResponse.json(
      {
        message: `Code runner unreachable at ${PISTON_URL}. Is the piston container running?`,
      },
      { status: 502 }
    );
  }
}
