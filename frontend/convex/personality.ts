// Personality and work-values round: an untimed questionnaire with no right answers.
// Scored on the server; Gemini then writes a short note for the recruiter.
// The result never passes or fails a candidate on its own.
import { ConvexError, v } from 'convex/values';

import { internal } from './_generated/api';
import {
  internalAction,
  internalMutation,
  internalQuery,
  mutation,
  query,
} from './_generated/server';
import {
  PERSONALITY_ITEMS,
  type PersonalityReport,
  TRAITS,
  TRAIT_KEYS,
  ruleBasedSummary,
  scorePersonality,
} from './assessmentData';
import { generateJson } from './gemini';
import { roundsForCandidate } from './rounds';

export const getState = query({
  args: { candidateId: v.id('candidates') },
  handler: async (ctx, { candidateId }) => {
    const candidate = await ctx.db.get(candidateId);
    if (!candidate) return null;
    const job = await ctx.db.get(candidate.jobId);
    const hasRound = roundsForCandidate(candidate, job).some(
      r => r.type === 'personality'
    );
    return {
      firstName: candidate.name.split(' ')[0],
      jobTitle: job?.title ?? '',
      hasRound,
      submitted: candidate.personalityReport !== undefined,
    };
  },
});

// Records when the candidate first opened the questionnaire (reloads keep it).
export const begin = mutation({
  args: { candidateId: v.id('candidates') },
  handler: async (ctx, { candidateId }) => {
    const candidate = await ctx.db.get(candidateId);
    if (!candidate) throw new ConvexError('NOT_FOUND');
    if (candidate.personalityStartedAt === undefined) {
      await ctx.db.patch(candidateId, { personalityStartedAt: Date.now() });
    }
    return null;
  },
});

export const submit = mutation({
  args: {
    candidateId: v.id('candidates'),
    answers: v.array(v.number()), // 1-5, in PERSONALITY_ITEMS order
  },
  handler: async (ctx, { candidateId, answers }) => {
    const candidate = await ctx.db.get(candidateId);
    if (!candidate) throw new ConvexError('NOT_FOUND');
    if (candidate.personalityReport !== undefined) {
      return { alreadySubmitted: true };
    }
    if (
      answers.length !== PERSONALITY_ITEMS.length ||
      answers.some(a => !Number.isInteger(a) || a < 1 || a > 5)
    ) {
      throw new ConvexError('INVALID_ANSWERS');
    }

    const now = Date.now();
    const durationSeconds =
      candidate.personalityStartedAt !== undefined
        ? Math.round((now - candidate.personalityStartedAt) / 1000)
        : null;
    const report: PersonalityReport = {
      ...scorePersonality(answers, durationSeconds),
      answeredAt: now,
      summarySource: 'pending',
    };

    await ctx.db.patch(candidateId, {
      personalityReport: JSON.stringify(report),
    });
    await ctx.scheduler.runAfter(0, internal.personality.summarize, {
      candidateId,
    });
    return { alreadySubmitted: false };
  },
});

export const summaryContext = internalQuery({
  args: { candidateId: v.id('candidates') },
  handler: async (ctx, { candidateId }) => {
    const candidate = await ctx.db.get(candidateId);
    if (!candidate?.personalityReport) return null;
    const job = await ctx.db.get(candidate.jobId);
    return {
      report: candidate.personalityReport,
      jobTitle: job?.title ?? '',
      jobDescription: job?.description ?? '',
    };
  },
});

export const saveSummary = internalMutation({
  args: {
    candidateId: v.id('candidates'),
    summary: v.string(),
    strengths: v.array(v.string()),
    probe: v.array(v.string()),
    source: v.union(v.literal('gemini'), v.literal('rules')),
  },
  handler: async (ctx, args) => {
    const candidate = await ctx.db.get(args.candidateId);
    if (!candidate?.personalityReport) return null;
    const report = JSON.parse(candidate.personalityReport) as PersonalityReport;
    await ctx.db.patch(args.candidateId, {
      personalityReport: JSON.stringify({
        ...report,
        summary: args.summary,
        strengths: args.strengths,
        probe: args.probe,
        summarySource: args.source,
      }),
    });
    return null;
  },
});

export const summarize = internalAction({
  args: { candidateId: v.id('candidates') },
  handler: async (ctx, { candidateId }) => {
    const context = await ctx.runQuery(internal.personality.summaryContext, {
      candidateId,
    });
    if (!context) return null;
    const report = JSON.parse(context.report) as PersonalityReport;

    const profile = TRAIT_KEYS.map(k => {
      const t = TRAITS[k];
      return `- ${t.label} (${t.low} 0 to ${t.high} 100): ${report.traits[k]}`;
    }).join('\n');

    let notes: { summary: string; strengths: string[]; probe: string[] };
    let source: 'gemini' | 'rules' = 'gemini';
    try {
      notes = await generateJson(
        `You help a recruiter read a candidate's personality and work-values questionnaire.
Scores are 0-100 between two ends; 50 is the middle, and neither end is better.
Write in plain, neutral English for a busy recruiter:
- summary: 2 sentences on how this person probably likes to work. Tie it to the job where it helps.
- strengths: 2-3 short points on where this style should help in this role.
- probe: 2-3 specific interview questions to check the parts that might not fit the role.
Rules: base every point on the work-style profile only. This questionnaire says nothing about
skills, so never claim technical strengths. Describe tendencies ("likely", "tends to"), never
diagnose or judge character, and do not
mention age, gender, health or any protected trait. Do not repeat the raw numbers.

Job title: ${context.jobTitle}
Job description: ${context.jobDescription}
Profile:
${profile}`,
        {
          type: 'OBJECT',
          properties: {
            summary: { type: 'STRING' },
            strengths: { type: 'ARRAY', items: { type: 'STRING' } },
            probe: { type: 'ARRAY', items: { type: 'STRING' } },
          },
          required: ['summary', 'strengths', 'probe'],
        }
      );
      if (!notes.summary) throw new Error('Empty summary');
    } catch (error) {
      console.error('Personality summary failed, using rules:', error);
      notes = ruleBasedSummary(report.traits);
      source = 'rules';
    }

    await ctx.runMutation(internal.personality.saveSummary, {
      candidateId,
      summary: notes.summary,
      strengths: notes.strengths.slice(0, 3),
      probe: notes.probe.slice(0, 3),
      source,
    });
    return null;
  },
});

// Demo helper: npx convex run personality:reset '{"candidateId":"..."}'
export const reset = internalMutation({
  args: { candidateId: v.id('candidates') },
  handler: async (ctx, { candidateId }) => {
    await ctx.db.patch(candidateId, {
      personalityReport: undefined,
      personalityStartedAt: undefined,
    });
    return null;
  },
});
