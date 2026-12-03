// Proxies code execution to a self-hosted Piston instance (the public
// emkc.org API is allowlist-only, and Piston sends no CORS headers).
export const PISTON_URL = process.env.PISTON_URL ?? 'http://localhost:2000';

export const ALLOWED_LANGUAGES = new Set(['javascript', 'python', 'java']);
export type AllowedLanguage = 'javascript' | 'python' | 'java';

export const MAX_SOURCE_BYTES = 64 * 1024;
export const RUN_TIMEOUT_MS = 5000;
export const COMPILE_TIMEOUT_MS = 10000;
export const MEMORY_LIMIT_BYTES = 256 * 1024 * 1024;
// This Piston build kills the process once combined output exceeds 1024 bytes
// and returns an empty stdout with run.status === 'OL'.
export const OUTPUT_CAP_BYTES = 1024;
export const PISTON_DEADLINE_MS = 20_000;

const LIMIT_ERROR =
  /^([A-Za-z0-9_]+) cannot exceed the configured limit of (\d+)$/;

export type PistonFile = { name?: string; content: string };

export type PistonRequest = {
  language: string;
  version: '*';
  files: PistonFile[];
  stdin: string;
  run_timeout: number;
  compile_timeout: number;
  run_memory_limit?: number;
  compile_memory_limit?: number;
};

export type PistonStageResult = {
  stdout?: string;
  stderr?: string;
  output?: string;
  code?: number | null;
  signal?: string | null;
  status?: string | null;
};

export type PistonResponseData = {
  language?: string;
  version?: string;
  run?: PistonStageResult;
  compile?: PistonStageResult;
  message?: string;
  timedOut?: boolean;
  outputTruncated?: boolean;
  [key: string]: unknown;
};

export function clientIp(req: Request): string {
  const forwarded = req.headers.get('x-forwarded-for');
  const ip = forwarded?.split(',')[0]?.trim();
  return ip || 'local';
}

export function createRateLimiter(limit: number, windowMs: number) {
  const hitsByIp = new Map<string, number[]>();
  return function rateLimited(ip: string): boolean {
    const now = Date.now();
    const recent = (hitsByIp.get(ip) ?? []).filter(t => now - t < windowMs);
    if (recent.length >= limit) {
      hitsByIp.set(ip, recent);
      return true;
    }
    recent.push(now);
    hitsByIp.set(ip, recent);
    return false;
  };
}

export function byteLength(value: string): number {
  return new TextEncoder().encode(value).length;
}

export function buildPistonRequest({
  language,
  code,
  stdin = '',
}: {
  language: string;
  code: string;
  stdin?: string;
}): PistonRequest {
  const pistonFile: PistonFile = { content: code };
  if (language === 'java') pistonFile.name = 'Main.java';

  return {
    language,
    version: '*',
    files: [pistonFile],
    stdin,
    run_timeout: RUN_TIMEOUT_MS,
    compile_timeout: COMPILE_TIMEOUT_MS,
    run_memory_limit: MEMORY_LIMIT_BYTES,
    compile_memory_limit: MEMORY_LIMIT_BYTES,
  };
}

export function annotate(data: unknown): unknown {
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

export async function callPiston(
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

export function relaxLimits(payload: PistonRequest, message: string): boolean {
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

export async function runOnPiston({
  language,
  code,
  stdin = '',
}: {
  language: string;
  code: string;
  stdin?: string;
}): Promise<{ status: number; data: unknown }> {
  const payload = buildPistonRequest({ language, code, stdin });
  let result = await callPiston(payload);
  for (let attempt = 0; attempt < 4; attempt++) {
    const message =
      result.data &&
      typeof result.data === 'object' &&
      !Array.isArray(result.data) &&
      typeof (result.data as { message?: unknown }).message === 'string'
        ? (result.data as { message: string }).message
        : '';
    if (result.status !== 400 || !relaxLimits(payload, message)) break;
    result = await callPiston(payload);
  }
  return { status: result.status, data: annotate(result.data) };
}
