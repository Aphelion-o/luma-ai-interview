import { contextToPrompt, sanitizeContext } from '@/lib/copilot/context';
import { BRIEF_MODELS, generateJson } from '@/lib/copilot/gemini';
import { GUARDRAIL_PROMPT, protectedTopic } from '@/lib/copilot/guardrails';
import {
  asArray,
  asString,
  geminiFailure,
  jsonError,
  rateLimit,
  readJson,
} from '@/lib/copilot/route-utils';
import type {
  Competency,
  EvidencedPoint,
  GroundingSource,
  OpeningQuestion,
  PreBrief,
} from '@/lib/copilot/types';

import { NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const maxDuration = 60;

const limited = rateLimit(10);

const SOURCES = new Set<GroundingSource>([
  'resume',
  'coding_report',
  'jd',
  'prior_interview',
  'transcript',
]);

const SYSTEM = `You prepare a busy human interviewer for a live interview at FindNeo. They have 60 seconds to read your brief before saying hello.

Use ONLY the job, resume, coding report and prior AI interview given. Every strength, gap and question must cite a short verbatim quote ("evidence") copied from those inputs and name its source: "resume", "coding_report", "jd" or "prior_interview".

${GUARDRAIL_PROMPT}
- Proctoring events (tab switches etc.) may be mentioned only as something to probe calmly about the candidate's process, never as proof of cheating.

Return JSON with exactly this shape:
{
  "snapshot": "2-3 sentences: who they are, the role, and the headline from earlier rounds",
  "strengths": [{"point": "...", "source": "resume", "evidence": "verbatim quote"}],
  "gapsToProbe": [{"point": "...", "source": "coding_report", "evidence": "verbatim quote"}],
  "competencies": [{"id": "snake_case_id", "name": "Short name", "keywords": ["lowercase", "topic", "words"], "priorSignal": "what earlier rounds showed or left open"}],
  "openingQuestions": [{"question": "<= 30 words", "competencyId": "id from competencies", "source": "resume", "evidence": "verbatim quote"}]
}
Counts: 2-4 strengths; 2-4 gapsToProbe (from résumé vs JD and the coding report); 4-6 competencies (job skills from the JD); exactly 5 openingQuestions. Output plain JSON only, no comments.
Keywords: 4-8 lowercase words or short phrases that would come up in conversation about that skill (e.g. "redis", "cache", "latency").`;

function evidenced(raw: unknown): EvidencedPoint[] {
  return asArray(raw)
    .map(item => {
      const o = (item ?? {}) as Record<string, unknown>;
      const source = asString(o.source) as GroundingSource;
      return {
        point: asString(o.point, 400),
        source: SOURCES.has(source) ? source : 'resume',
        evidence: asString(o.evidence, 400),
      };
    })
    .filter(p => p.point && !protectedTopic(p.point));
}

function normalize(raw: Record<string, unknown>, model: string): PreBrief {
  const competencies: Competency[] = asArray(raw.competencies)
    .map((item, i) => {
      const o = (item ?? {}) as Record<string, unknown>;
      const name = asString(o.name, 60);
      return {
        id: asString(o.id, 60) || `skill_${i + 1}`,
        name,
        keywords: asArray(o.keywords)
          .map(k => asString(k, 40).toLowerCase())
          .filter(Boolean)
          .slice(0, 10),
        priorSignal: asString(o.priorSignal, 300),
      };
    })
    .filter(c => c.name)
    .slice(0, 6);

  const ids = new Set(competencies.map(c => c.id));

  const openingQuestions: OpeningQuestion[] = asArray(raw.openingQuestions)
    .map(item => {
      const o = (item ?? {}) as Record<string, unknown>;
      const source = asString(o.source) as GroundingSource;
      const competencyId = asString(o.competencyId, 60);
      return {
        question: asString(o.question, 400),
        competencyId: ids.has(competencyId) ? competencyId : '',
        source: SOURCES.has(source) ? source : 'resume',
        evidence: asString(o.evidence, 400),
      };
    })
    .filter(q => q.question && !protectedTopic(q.question))
    .slice(0, 5);

  return {
    snapshot: asString(raw.snapshot, 1200),
    strengths: evidenced(raw.strengths).slice(0, 4),
    gapsToProbe: evidenced(raw.gapsToProbe).slice(0, 4),
    competencies,
    openingQuestions,
    model,
  };
}

export async function POST(req: Request) {
  const tooMany = limited(req);
  if (tooMany) return tooMany;

  const body = (await readJson(req)) as { context?: unknown } | null;
  const context = sanitizeContext(body?.context);
  if (!context) return jsonError('context is required', 400);

  try {
    const { data, model } = await generateJson<Record<string, unknown>>({
      models: BRIEF_MODELS(),
      system: SYSTEM,
      parts: [
        {
          text: `Candidate: ${context.candidateName}\n\n${contextToPrompt(context)}`,
        },
      ],
      temperature: 0.3,
      timeoutMs: 20_000,
    });
    const brief = normalize(data ?? {}, model);
    if (brief.competencies.length === 0) {
      return jsonError(`${model} returned an empty brief`, 502);
    }
    return NextResponse.json(brief);
  } catch (err) {
    return geminiFailure(err);
  }
}
