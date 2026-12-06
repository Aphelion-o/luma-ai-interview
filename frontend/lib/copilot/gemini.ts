// Server-only Gemini REST helper for the copilot API routes. Tries each model in
// order and falls back on quota, overload or timeout errors, so a free-tier key
// with no Pro quota still works (on Flash / Flash-Lite). Import only from
// app/api routes: it reads the Gemini key from server env.

const API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

function envList(name: string, fallback: string[]): string[] {
  const raw = process.env[name];
  if (!raw) return fallback;
  return raw
    .split(',')
    .map(s => s.trim())
    .filter(Boolean);
}

/** Pro tier for the pre-brief and scorecard, then cheaper fallbacks. */
export const BRIEF_MODELS = () =>
  envList('COPILOT_BRIEF_MODELS', [
    'gemini-pro-latest',
    'gemini-3.5-flash',
    'gemini-3-flash-preview',
    'gemini-3.5-flash-lite',
    'gemini-3.1-flash-lite',
  ]);

/** Fast tier for live suggestions. */
export const LIVE_MODELS = () =>
  envList('COPILOT_LIVE_MODELS', [
    'gemini-3.5-flash-lite',
    'gemini-3.1-flash-lite',
    'gemini-3.5-flash',
  ]);

/** Audio transcription. */
export const TRANSCRIBE_MODELS = () =>
  envList('COPILOT_TRANSCRIBE_MODELS', [
    'gemini-3.5-flash-lite',
    'gemini-3.1-flash-lite',
    'gemini-3.5-transcribe',
  ]);

export function geminiKey(): string | null {
  return (
    process.env.COPILOT_GEMINI_API_KEY ||
    process.env.GEMINI_API_KEY ||
    process.env.GOOGLE_API_KEY ||
    null
  );
}

type Part =
  { text: string } | { inline_data: { mime_type: string; data: string } };

interface CallOptions {
  models: string[];
  system?: string;
  parts: Part[];
  json?: boolean;
  /** Thinking level for models that support it ('low' keeps latency down). */
  thinking?: 'low' | 'high';
  timeoutMs?: number;
  temperature?: number;
  /** Retry overloaded models once after a short pause (default true). */
  retryOverloaded?: boolean;
  /**
   * Live path: call every model at once and keep the first good answer.
   * Doubles cost on a cheap tier but hides one model being overloaded.
   */
  race?: boolean;
}

export class GeminiError extends Error {
  constructor(
    message: string,
    public status: number
  ) {
    super(message);
  }
}

const RETRYABLE = new Set([404, 408, 429, 500, 502, 503, 504]);

async function callModel(
  model: string,
  key: string,
  opts: CallOptions,
  cancel?: AbortSignal
): Promise<string> {
  const generationConfig: Record<string, unknown> = {
    temperature: opts.temperature ?? 0.4,
  };
  if (opts.json) generationConfig.responseMimeType = 'application/json';
  if (opts.thinking && model.startsWith('gemini-3')) {
    generationConfig.thinkingConfig = { thinkingLevel: opts.thinking };
  }

  const body: Record<string, unknown> = {
    contents: [{ role: 'user', parts: opts.parts }],
    generationConfig,
  };
  if (opts.system) {
    body.systemInstruction = { parts: [{ text: opts.system }] };
  }

  const res = await fetch(`${API_BASE}/${model}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify(body),
    signal: cancel
      ? AbortSignal.any([cancel, AbortSignal.timeout(opts.timeoutMs ?? 30_000)])
      : AbortSignal.timeout(opts.timeoutMs ?? 30_000),
  });

  const data = (await res.json().catch(() => null)) as {
    candidates?: {
      content?: { parts?: { text?: string; thought?: boolean }[] };
    }[];
    error?: { message?: string };
  } | null;

  if (!res.ok) {
    throw new GeminiError(
      data?.error?.message?.split('\n')[0] ?? `HTTP ${res.status}`,
      res.status
    );
  }

  const text = (data?.candidates?.[0]?.content?.parts ?? [])
    .filter(p => !p.thought && typeof p.text === 'string')
    .map(p => p.text)
    .join('');
  return text;
}

/** Calls the first model that answers. Returns the text and the model used. */
export async function generate(
  opts: CallOptions
): Promise<{ text: string; model: string }> {
  const key = geminiKey();
  if (!key) throw new GeminiError('GEMINI_API_KEY is not configured', 500);
  if (opts.race) return raceModels(key, opts);

  let lastError: unknown = null;
  // Overload (503) is usually momentary: after one full pass, retry once the
  // models that were overloaded rather than out of quota.
  const attempts = [
    ...opts.models,
    ...(opts.retryOverloaded === false ? [] : ['__pause__', ...opts.models]),
  ];
  const outOfQuota = new Set<string>();
  for (const model of attempts) {
    if (model === '__pause__') {
      await new Promise(r => setTimeout(r, 1200));
      continue;
    }
    if (outOfQuota.has(model)) continue;
    try {
      const text = await callModel(model, key, opts);
      return { text, model };
    } catch (err) {
      lastError = err;
      const retryable =
        !(err instanceof GeminiError) || RETRYABLE.has(err.status);
      console.warn(
        `[copilot] ${model} failed:`,
        err instanceof Error ? err.message.slice(0, 160) : err
      );
      if (
        err instanceof GeminiError &&
        (err.status === 429 || err.status === 404)
      ) {
        outOfQuota.add(model);
      }
      if (!retryable) break;
    }
  }
  if (lastError instanceof GeminiError) throw lastError;
  throw new GeminiError(
    lastError instanceof Error ? lastError.message : 'All models failed',
    502
  );
}

async function raceModels(
  key: string,
  opts: CallOptions
): Promise<{ text: string; model: string }> {
  const rounds = opts.retryOverloaded === false ? 1 : 2;
  let lastError: unknown = null;
  for (let round = 0; round < rounds; round++) {
    if (round > 0) await new Promise(r => setTimeout(r, 800));
    const cancel = new AbortController();
    try {
      const winner = await Promise.any(
        opts.models.map(async model => {
          try {
            return {
              text: await callModel(model, key, opts, cancel.signal),
              model,
            };
          } catch (err) {
            if (!cancel.signal.aborted) {
              console.warn(
                `[copilot] ${model} failed:`,
                err instanceof Error ? err.message.slice(0, 160) : err
              );
            }
            throw err;
          }
        })
      );
      cancel.abort(); // stop the slower calls
      return winner;
    } catch (err) {
      lastError = err instanceof AggregateError ? err.errors[0] : err;
    }
  }
  if (lastError instanceof GeminiError) throw lastError;
  throw new GeminiError(
    lastError instanceof Error ? lastError.message : 'All models failed',
    502
  );
}

/** Like generate(), but parses the JSON reply (tolerates code fences). */
function parseJsonLoose(text: string): unknown {
  const cleaned = text
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/```$/, '')
    .trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    // Small models sometimes add // comments or trailing commas.
    const repaired = cleaned
      .replace(/^\s*\/\/.*$/gm, '')
      .replace(/([\]}",\d])\s*\/\/[^\n]*$/gm, '$1')
      .replace(/,\s*([}\]])/g, '$1');
    return JSON.parse(repaired);
  }
}

/**
 * Like generate(), but parses the JSON reply. A model that returns broken
 * JSON is treated like a failed call: the next model gets a turn.
 */
export async function generateJson<T>(
  opts: CallOptions
): Promise<{ data: T; model: string }> {
  let models = opts.models;
  let lastModel = '';
  while (models.length > 0) {
    const { text, model } = await generate({ ...opts, models, json: true });
    lastModel = model;
    try {
      return { data: parseJsonLoose(text) as T, model };
    } catch {
      console.warn(`[copilot] ${model} returned invalid JSON`);
      // In race mode any model may have won; drop just that one.
      models = opts.race
        ? models.filter(m => m !== model)
        : models.slice(models.indexOf(model) + 1);
    }
  }
  throw new GeminiError(`${lastModel} returned invalid JSON`, 502);
}
