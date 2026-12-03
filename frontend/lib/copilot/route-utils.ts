import { clientIp, createRateLimiter } from '@/lib/piston';

import { NextResponse } from 'next/server';

import { GeminiError } from './gemini';

export function jsonError(message: string, status: number) {
  return NextResponse.json({ message }, { status });
}

/** Per-route limiter; returns a 429 response when the caller is over limit. */
export function rateLimit(limit: number, windowMs = 60_000) {
  const limited = createRateLimiter(limit, windowMs);
  return (req: Request) =>
    limited(clientIp(req)) ? jsonError('Too many requests', 429) : null;
}

export async function readJson(req: Request): Promise<unknown> {
  try {
    return await req.json();
  } catch {
    return null;
  }
}

export function geminiFailure(err: unknown) {
  const message = err instanceof Error ? err.message : 'Model call failed';
  console.error('[copilot]', message);
  const status = err instanceof GeminiError && err.status === 500 ? 500 : 502;
  return jsonError(`AI model unavailable: ${message}`, status);
}

export function asString(value: unknown, max = 2000): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

export function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}
