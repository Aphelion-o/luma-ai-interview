// Per-job round pipeline: an ordered list of rounds (resume, mcq, coding, interview, personality).
// Jobs without a pipeline use the legacy resume -> coding -> interview flow.
import { Infer, v } from 'convex/values';

import { Doc } from './_generated/dataModel';
import { action, mutation, query } from './_generated/server';
import { MCQ_SECTIONS, isMcqSection } from './assessmentData';
import { generateJson } from './gemini';
import { roundTypeValidator, roundValidator } from './schema';

export type Round = Infer<typeof roundValidator>;
export type RoundType = Infer<typeof roundTypeValidator>;

export const DEFAULT_ROUNDS: Round[] = [
  { type: 'resume' },
  { type: 'coding' },
  { type: 'interview' },
];

export const DEFAULT_MCQ_SETTINGS: NonNullable<Round['mcq']> = {
  questionCount: 8,
  timeLimitMinutes: 10,
  passMark: 60,
};

const clamp = (n: number, min: number, max: number) =>
  Math.min(max, Math.max(min, Math.round(n)));

// Resume screen always comes first, each type appears at most once, MCQ gets settings.
export function normalizeRounds(rounds: Round[]): Round[] {
  const seen = new Set<RoundType>(['resume']);
  const out: Round[] = [
    rounds.find(r => r.type === 'resume') ?? { type: 'resume' },
  ];
  for (const round of rounds) {
    if (seen.has(round.type)) continue;
    seen.add(round.type);
    // Personality is context only, so it carries no weight.
    const weight =
      round.type === 'personality' ? undefined : (round.weight ?? 'medium');
    if (round.type === 'mcq') {
      const s = round.mcq ?? DEFAULT_MCQ_SETTINGS;
      const sections = [...new Set(s.sections ?? [])].filter(isMcqSection);
      out.push({
        ...round,
        weight,
        mcq: {
          questionCount: clamp(s.questionCount, 3, 30),
          timeLimitMinutes: clamp(s.timeLimitMinutes, 2, 60),
          passMark: clamp(s.passMark, 0, 100),
          sections: sections.length > 0 ? sections : ['role'],
        },
      });
    } else {
      out.push({ type: round.type, reason: round.reason, weight });
    }
  }
  return out;
}

export function roundsForJob(job: Doc<'jobs'> | null): Round[] {
  return job?.rounds && job.rounds.length > 0 ? job.rounds : DEFAULT_ROUNDS;
}

export function roundsForCandidate(
  candidate: Doc<'candidates'>,
  job: Doc<'jobs'> | null
): Round[] {
  return candidate.rounds && candidate.rounds.length > 0
    ? candidate.rounds
    : roundsForJob(job);
}

export const getJobRounds = query({
  args: { jobId: v.id('jobs') },
  handler: async (ctx, { jobId }) => {
    const job = await ctx.db.get(jobId);
    if (!job) return null;
    return {
      job: {
        _id: job._id,
        title: job.title,
        description: job.description,
        requirements: job.requirements,
      },
      rounds: roundsForJob(job),
      isDefault: !job.rounds || job.rounds.length === 0,
    };
  },
});

export const setJobRounds = mutation({
  args: { jobId: v.id('jobs'), rounds: v.array(roundValidator) },
  handler: async (ctx, { jobId, rounds }) => {
    const job = await ctx.db.get(jobId);
    if (!job) throw new Error(`Job not found: ${jobId}`);
    const normalized = normalizeRounds(rounds);
    await ctx.db.patch(jobId, { rounds: normalized });
    return normalized;
  },
});

// The candidate's pipeline plus the round that follows `after` (null = pipeline finished).
export const getCandidateRounds = query({
  args: { candidateId: v.id('candidates'), after: roundTypeValidator },
  handler: async (ctx, { candidateId, after }) => {
    const candidate = await ctx.db.get(candidateId);
    if (!candidate) return null;
    const job = await ctx.db.get(candidate.jobId);
    const rounds = roundsForCandidate(candidate, job);
    const index = rounds.findIndex(r => r.type === after);
    const next = index >= 0 ? (rounds[index + 1] ?? null) : null;
    return {
      rounds: rounds.map(r => r.type),
      next: next?.type ?? null,
    };
  },
});

interface Suggestion {
  rounds: { type: string; reason: string }[];
  mcq?: {
    questionCount?: number;
    timeLimitMinutes?: number;
    passMark?: number;
    sections?: string[];
  };
}

const SUGGESTABLE: RoundType[] = ['mcq', 'coding', 'interview', 'personality'];

export const suggestRounds = action({
  args: {
    title: v.string(),
    description: v.string(),
    requirements: v.string(),
  },
  handler: async (_ctx, args): Promise<Round[]> => {
    const prompt = `You design hiring pipelines. Pick the rounds for this job from:
- mcq: timed multiple-choice knowledge test (good for checking fundamentals at volume)
- coding: timed coding problem with hidden tests (for roles that write code daily)
- interview: AI voice interview about experience and depth (communication, judgement)
- personality: untimed personality and work-values questionnaire (no right answers; useful
  for customer-facing, leadership or team-heavy roles; not used to pass or fail)
A resume screen always runs first, so do not include it. Order the rounds from cheapest
filter to most expensive. Use only the rounds that fit the role (2 or 3 rounds usually).
Give one short, specific reason per round tied to the job description (max 20 words).
If you include mcq, also suggest questionCount (5-20), timeLimitMinutes (5-30), passMark (40-80)
and sections: pick 1-3 from role (job knowledge), numerical, logical, verbal, critical
(aptitude). Use aptitude sections for graduate, analyst or high-volume roles.

Job title: ${args.title}
Description: ${args.description}
Requirements: ${args.requirements}`;

    const result = await generateJson<Suggestion>(prompt, {
      type: 'OBJECT',
      properties: {
        rounds: {
          type: 'ARRAY',
          items: {
            type: 'OBJECT',
            properties: {
              type: { type: 'STRING', enum: SUGGESTABLE },
              reason: { type: 'STRING' },
            },
            required: ['type', 'reason'],
          },
        },
        mcq: {
          type: 'OBJECT',
          properties: {
            questionCount: { type: 'INTEGER' },
            timeLimitMinutes: { type: 'INTEGER' },
            passMark: { type: 'INTEGER' },
            sections: {
              type: 'ARRAY',
              items: { type: 'STRING', enum: [...MCQ_SECTIONS] },
            },
          },
        },
      },
      required: ['rounds'],
    });

    const rounds: Round[] = [
      { type: 'resume', reason: 'Filters applicants against the JD first.' },
    ];
    for (const r of result.rounds ?? []) {
      if (!SUGGESTABLE.includes(r.type as RoundType)) continue;
      const type = r.type as RoundType;
      rounds.push(
        type === 'mcq'
          ? {
              type,
              reason: r.reason,
              mcq: {
                ...DEFAULT_MCQ_SETTINGS,
                ...result.mcq,
                sections: (result.mcq?.sections ?? []).filter(isMcqSection),
              },
            }
          : { type, reason: r.reason }
      );
    }
    return normalizeRounds(rounds);
  },
});
