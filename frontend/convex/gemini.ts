// Minimal Gemini REST client for Convex actions (fetch works in the default runtime).
// Env (set with `npx convex env set`): GEMINI_API_KEY, optional GEMINI_MODEL.

// Flash-lite answers in a few seconds; flash is the backup when lite is overloaded.
const DEFAULT_MODEL = 'gemini-3.5-flash-lite';
const BACKUP_MODEL = 'gemini-3.5-flash';

export async function generateJson<T>(
  prompt: string,
  responseSchema: Record<string, unknown>
): Promise<T> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not set on the Convex deployment.');
  }
  const primary = process.env.GEMINI_MODEL || DEFAULT_MODEL;
  const models = [primary, primary, BACKUP_MODEL];

  let lastError: unknown;
  for (const model of models) {
    try {
      return await callModel<T>(apiKey, model, prompt, responseSchema);
    } catch (error) {
      lastError = error;
      console.warn(`Gemini ${model} failed:`, error);
    }
  }
  throw lastError;
}

async function callModel<T>(
  apiKey: string,
  model: string,
  prompt: string,
  responseSchema: Record<string, unknown>
): Promise<T> {
  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: {
          responseMimeType: 'application/json',
          responseSchema,
          temperature: 0.7,
        },
      }),
    }
  );

  if (!response.ok) {
    const body = await response.text().catch(() => '');
    throw new Error(
      `Gemini ${model} error ${response.status}: ${body.slice(0, 300)}`
    );
  }

  const data = (await response.json()) as {
    candidates?: { content?: { parts?: { text?: string }[] } }[];
  };
  const text = data.candidates?.[0]?.content?.parts
    ?.map(p => p.text ?? '')
    .join('');
  if (!text) {
    throw new Error('Empty response from Gemini.');
  }
  return JSON.parse(text) as T;
}
