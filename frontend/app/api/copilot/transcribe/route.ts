import { TRANSCRIBE_MODELS, generate } from '@/lib/copilot/gemini';
import { geminiFailure, jsonError, rateLimit } from '@/lib/copilot/route-utils';

import { NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const maxDuration = 30;

// Two channels each send a segment every few seconds while people talk.
const limited = rateLimit(120);

const MAX_AUDIO_BYTES = 2 * 1024 * 1024; // ~60 s of 16 kHz mono WAV
const ALLOWED_TYPES = new Set(['audio/wav', 'audio/x-wav', 'audio/webm']);

const PROMPT = `Transcribe this interview audio verbatim in the language spoken (Indian English and Hinglish are common; write Hindi words in Latin script).
Keep technical terms exact (FastAPI, PostgreSQL, Kubernetes, p99...).
Output only the transcript text, no speaker labels, no timestamps, no commentary.
If there is no intelligible speech, output nothing.`;

export async function POST(req: Request) {
  const tooMany = limited(req);
  if (tooMany) return tooMany;

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return jsonError('Expected multipart form data', 400);
  }

  const audio = form.get('audio');
  if (!(audio instanceof Blob)) return jsonError('audio is required', 400);
  if (audio.size === 0) return NextResponse.json({ text: '' });
  if (audio.size > MAX_AUDIO_BYTES) return jsonError('audio too large', 413);
  const mimeType = audio.type || 'audio/wav';
  if (!ALLOWED_TYPES.has(mimeType)) {
    return jsonError('audio must be WAV or WebM', 415);
  }

  const data = Buffer.from(await audio.arrayBuffer()).toString('base64');

  try {
    const { text, model } = await generate({
      models: TRANSCRIBE_MODELS(),
      temperature: 0,
      timeoutMs: 10_000,
      race: true,
      parts: [
        { inline_data: { mime_type: mimeType.replace('x-wav', 'wav'), data } },
        { text: PROMPT },
      ],
    });
    return NextResponse.json({ text: text.trim(), model });
  } catch (err) {
    return geminiFailure(err);
  }
}
