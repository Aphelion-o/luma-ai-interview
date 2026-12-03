import { contextToPrompt, sanitizeContext } from '@/lib/copilot/context';
import { BRIEF_MODELS, generateJson } from '@/lib/copilot/gemini';
import {
  GUARDRAIL_PROMPT,
  isGrounded,
  protectedTopic,
} from '@/lib/copilot/guardrails';
import {
  asArray,
  asString,
  geminiFailure,
  jsonError,
  rateLimit,
  readJson,
} from '@/lib/copilot/route-utils';
import type { Scorecard, ScorecardRating } from '@/lib/copilot/types';

import { NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const maxDuration = 60;

const limited = rateLimit(10);

const MAX_TRANSCRIPT_CHARS = 40_000;
const RECOMMENDATIONS = new Set<Scorecard['recommendation']>([
  'strong_hire',
  'hire',
  'lean_no',
  'no_hire',
  'undecided',
]);

const SYSTEM = `You draft an interview scorecard for a human interviewer at FindNeo to review and edit. The human makes the decision; you only draft.

For each job skill in SKILLS, rate 1-4 using ONLY what the candidate said in the TRANSCRIPT:
1 = no evidence or clearly below bar, 2 = partial / vague, 3 = solid with concrete specifics, 4 = exceptional depth and ownership.
Use 0 when the skill never came up in the transcript. Earlier rounds (CANDIDATE_FILE) are context only and must not raise or lower a rating on their own.

Evidence: 1-3 short verbatim quotes copied exactly from the candidate's lines in the transcript, prefixed with their [MM:SS] stamp.
Notes: 1-2 sentences on why, plus what to verify in a later round.
${GUARDRAIL_PROMPT}

Return JSON exactly:
{
  "summary": "3-4 sentence neutral summary of the interview",
  "ratings": [{"competencyId": "id", "competency": "name", "rating": 0, "evidence": ["[MM:SS] quote"], "notes": "..."}],
  "recommendation": "strong_hire|hire|lean_no|no_hire|undecided",
  "followUps": ["open questions for the next round"]
}`;

function stamp(at: number): string {
  return `${String(Math.floor(at / 60)).padStart(2, '0')}:${String(Math.floor(at % 60)).padStart(2, '0')}`;
}

export async function POST(req: Request) {
  const tooMany = limited(req);
  if (tooMany) return tooMany;

  const body = (await readJson(req)) as Record<string, unknown> | null;
  const context = sanitizeContext(body?.context);
  if (!context) return jsonError('context is required', 400);

  const competencies = asArray(body?.competencies)
    .map(c => {
      const o = (c ?? {}) as Record<string, unknown>;
      return { id: asString(o.id, 60), name: asString(o.name, 60) };
    })
    .filter(c => c.id && c.name)
    .slice(0, 8);
  if (competencies.length === 0) {
    return jsonError('competencies are required', 400);
  }

  const transcriptText = asArray(body?.transcript)
    .map(t => {
      const o = (t ?? {}) as Record<string, unknown>;
      const speaker = o.speaker === 'Interviewer' ? 'Interviewer' : 'Candidate';
      const at = typeof o.at === 'number' ? o.at : 0;
      return `[${stamp(at)}] ${speaker}: ${asString(o.text, 3000)}`;
    })
    .join('\n')
    .slice(-MAX_TRANSCRIPT_CHARS);
  if (!transcriptText) return jsonError('transcript is required', 400);

  const notes = asString(body?.interviewerNotes, 4000);

  let raw: Record<string, unknown>;
  let model: string;
  try {
    const result = await generateJson<Record<string, unknown>>({
      models: BRIEF_MODELS(),
      system: SYSTEM,
      temperature: 0.2,
      timeoutMs: 25_000,
      parts: [
        {
          text: [
            `<CANDIDATE_FILE>\n${contextToPrompt(context)}\n</CANDIDATE_FILE>`,
            `<SKILLS>\n${JSON.stringify(competencies)}\n</SKILLS>`,
            notes ? `<INTERVIEWER_NOTES>\n${notes}\n</INTERVIEWER_NOTES>` : '',
            `<TRANSCRIPT>\n${transcriptText}\n</TRANSCRIPT>`,
          ]
            .filter(Boolean)
            .join('\n\n'),
        },
      ],
    });
    raw = result.data ?? {};
    model = result.model;
  } catch (err) {
    return geminiFailure(err);
  }

  const byId = new Map(
    asArray(raw.ratings).map(r => {
      const o = (r ?? {}) as Record<string, unknown>;
      return [asString(o.competencyId, 60), o] as const;
    })
  );

  // One row per requested skill, in order, with only grounded quotes kept.
  const ratings: ScorecardRating[] = competencies.map(c => {
    const o = byId.get(c.id) ?? {};
    const evidence = asArray(o.evidence)
      .map(e => asString(e, 400))
      .filter(e => e && isGrounded(e, transcriptText) && !protectedTopic(e))
      .slice(0, 3);
    const rawRating = typeof o.rating === 'number' ? Math.round(o.rating) : 0;
    const noteText = asString(o.notes, 600);
    return {
      competencyId: c.id,
      competency: c.name,
      // A rating without any grounded quote is not trustworthy: mark unassessed.
      rating: evidence.length ? Math.min(4, Math.max(0, rawRating)) : 0,
      evidence,
      notes: protectedTopic(noteText) ? '' : noteText,
    };
  });

  const recommendation = asString(
    raw.recommendation
  ) as Scorecard['recommendation'];
  const scorecard: Scorecard = {
    summary: protectedTopic(asString(raw.summary, 1500))
      ? '(Summary withheld: it mentioned a protected personal topic. Write your own.)'
      : asString(raw.summary, 1500),
    ratings,
    recommendation: RECOMMENDATIONS.has(recommendation)
      ? recommendation
      : 'undecided',
    followUps: asArray(raw.followUps)
      .map(f => asString(f, 300))
      .filter(f => f && !protectedTopic(f))
      .slice(0, 5),
    model,
  };
  return NextResponse.json(scorecard);
}
