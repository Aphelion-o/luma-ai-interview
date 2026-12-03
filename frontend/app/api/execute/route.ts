import {
  ALLOWED_LANGUAGES,
  MAX_SOURCE_BYTES,
  PISTON_URL,
  byteLength,
  clientIp,
  createRateLimiter,
  runOnPiston,
} from '@/lib/piston';

import { NextResponse } from 'next/server';

const RATE_LIMIT = 30;
const RATE_WINDOW_MS = 60_000;

const rateLimited = createRateLimiter(RATE_LIMIT, RATE_WINDOW_MS);

function badRequest(message: string) {
  return NextResponse.json({ message }, { status: 400 });
}

function parseExecution(
  body: unknown
):
  | { ok: true; params: { language: string; code: string; stdin: string } }
  | { ok: false; message: string } {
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

  return {
    ok: true,
    params: {
      language,
      code: content,
      stdin: stdinText,
    },
  };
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
    const result = await runOnPiston(parsed.params);
    return NextResponse.json(result.data, { status: result.status });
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
