import { contextToPrompt, sanitizeContext } from '@/lib/copilot/context';
import { LIVE_MODELS, generateJson } from '@/lib/copilot/gemini';
import {
  GUARDRAIL_PROMPT,
  isGrounded,
  protectedTopic,
  similarity,
} from '@/lib/copilot/guardrails';
import {
  asArray,
  asString,
  geminiFailure,
  jsonError,
  rateLimit,
  readJson,
} from '@/lib/copilot/route-utils';
import type {
  CoverageStatus,
  GroundingSource,
  SuggestResponse,
} from '@/lib/copilot/types';

import { NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const maxDuration = 30;

const limited = rateLimit(60);

const MAX_TURNS = 14;
const DUPLICATE_THRESHOLD = 0.45;

const SOURCES = new Set<GroundingSource>([
  'resume',
  'coding_report',
  'jd',
  'prior_interview',
  'transcript',
]);

const SYSTEM = `You are a real-time interview copilot helping a human interviewer at FindNeo. The candidate just finished speaking. Suggest 1 or 2 concise, high-signal follow-up questions the interviewer could ask next.

RULES:
1. Ground every suggestion in a verbatim "evidence" quote copied from the transcript or the candidate file, and name its "source": "transcript", "resume", "coding_report", "jd" or "prior_interview".
2. Prefer probing vague claims (missing numbers, mechanism, or personal ownership: "we did X" without what THEY did), and gaps against the job's skills. Pivot to a skill still "open" when the current topic is covered.
3. Do NOT repeat or rephrase anything in ALREADY_ASKED.
4. Each "suggestion" is at most 28 words, written as advice to the interviewer ("Ask ...").
5. Return {"suggestions": []} if the candidate turn was trivial.
${GUARDRAIL_PROMPT}
- If the candidate volunteers personal information (home town, family, religion...), ignore it completely; never build on it.

Also report which job skills the latest candidate turns touched: "probed" if discussed, "evidenced" if the candidate gave a concrete, specific example with their own contribution.

Return JSON exactly:
{
  "suggestions": [{"suggestion": "...", "followUpType": "probe_depth|verify_claim|clarify_ownership|competency_pivot|coding_followup", "competencyId": "id from SKILLS", "rationale": "<= 20 words", "source": "transcript", "evidence": "verbatim quote"}],
  "coverage": [{"competencyId": "id", "status": "probed|evidenced", "evidence": "short verbatim candidate quote"}]
}`;

interface ModelReply {
  suggestions?: unknown;
  coverage?: unknown;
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
      return {
        id: asString(o.id, 60),
        name: asString(o.name, 60),
        status: asString(o.status, 20) || 'open',
      };
    })
    .filter(c => c.id)
    .slice(0, 8);

  const transcript = asArray(body?.transcript)
    .map(t => {
      const o = (t ?? {}) as Record<string, unknown>;
      const speaker = o.speaker === 'Interviewer' ? 'Interviewer' : 'Candidate';
      const at = typeof o.at === 'number' ? o.at : 0;
      const stamp = `${String(Math.floor(at / 60)).padStart(2, '0')}:${String(Math.floor(at % 60)).padStart(2, '0')}`;
      return `[${stamp}] ${speaker}: ${asString(o.text, 1500)}`;
    })
    .slice(-MAX_TURNS);
  if (transcript.length === 0) return jsonError('transcript is required', 400);

  const alreadyAsked = asArray(body?.alreadyAsked)
    .map(q => asString(q, 300))
    .filter(Boolean)
    .slice(-40);

  const contextText = contextToPrompt(context);
  const transcriptText = transcript.join('\n');

  const startedAt = Date.now();
  let reply: ModelReply;
  let model: string;
  try {
    const result = await generateJson<ModelReply>({
      models: LIVE_MODELS(),
      system: SYSTEM,
      thinking: 'low',
      temperature: 0.3,
      timeoutMs: 12_000,
      race: true,
      parts: [
        {
          text: [
            `<CANDIDATE_FILE>\n${contextText}\n</CANDIDATE_FILE>`,
            `<SKILLS>\n${JSON.stringify(competencies)}\n</SKILLS>`,
            `<ALREADY_ASKED>\n${alreadyAsked.map(q => `- ${q}`).join('\n') || '(nothing yet)'}\n</ALREADY_ASKED>`,
            `<RECENT_TRANSCRIPT>\n${transcriptText}\n</RECENT_TRANSCRIPT>`,
          ].join('\n\n'),
        },
      ],
    });
    reply = result.data ?? {};
    model = result.model;
  } catch (err) {
    return geminiFailure(err);
  }

  const ids = new Set(competencies.map(c => c.id));
  const haystack = `${contextText}\n${transcriptText}`;
  let blocked = 0;
  let duplicates = 0;
  let ungrounded = 0;
  const kept: SuggestResponse['suggestions'] = [];

  for (const item of asArray(reply.suggestions)) {
    const o = (item ?? {}) as Record<string, unknown>;
    const suggestion = asString(o.suggestion, 400);
    const evidence = asString(o.evidence, 400);
    const rationale = asString(o.rationale, 300);
    if (!suggestion) continue;

    // Guardrail: drop anything touching protected attributes.
    if (protectedTopic(`${suggestion} ${rationale}`)) {
      blocked++;
      continue;
    }
    // Dedupe against what was already asked or suggested.
    if (
      alreadyAsked.some(q => similarity(q, suggestion) > DUPLICATE_THRESHOLD) ||
      kept.some(k => similarity(k.suggestion, suggestion) > DUPLICATE_THRESHOLD)
    ) {
      duplicates++;
      continue;
    }
    // Grounding: the evidence quote must actually appear in the inputs.
    if (!evidence || !isGrounded(evidence, haystack)) {
      ungrounded++;
      continue;
    }

    const source = asString(o.source) as GroundingSource;
    const competencyId = asString(o.competencyId, 60);
    kept.push({
      suggestion,
      followUpType: asString(o.followUpType, 40) || 'probe_depth',
      competencyId: ids.has(competencyId) ? competencyId : '',
      rationale,
      source: SOURCES.has(source) ? source : 'transcript',
      evidence,
    });
    if (kept.length === 2) break;
  }

  const coverage: SuggestResponse['coverage'] = asArray(reply.coverage)
    .map(item => {
      const o = (item ?? {}) as Record<string, unknown>;
      const status: CoverageStatus =
        o.status === 'evidenced' ? 'evidenced' : 'probed';
      return {
        competencyId: asString(o.competencyId, 60),
        status,
        evidence: asString(o.evidence, 300),
      };
    })
    .filter(c => ids.has(c.competencyId) && !protectedTopic(c.evidence));

  const latencyMs = Date.now() - startedAt;
  console.info(
    `[copilot] suggest ${model} ${latencyMs}ms: kept ${kept.length}, duplicate ${duplicates}, ungrounded ${ungrounded}, blocked ${blocked}`
  );
  const response: SuggestResponse = {
    suggestions: kept,
    coverage,
    blocked,
    model,
    latencyMs,
  };
  return NextResponse.json(response);
}
