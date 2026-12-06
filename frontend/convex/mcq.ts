// MCQ round: Gemini writes questions from the JD + resume summary, cached per candidate.
// Answer keys stay on the server; the client only ever sees prompts and options.
import { ConvexError, Infer, v } from 'convex/values';

import { internal } from './_generated/api';
import { Doc, Id } from './_generated/dataModel';
import {
  QueryCtx,
  internalAction,
  internalMutation,
  internalQuery,
  mutation,
  query,
} from './_generated/server';
import { generateJson } from './gemini';
import { DEFAULT_MCQ_SETTINGS, roundsForCandidate } from './rounds';
import { mcqQuestionValidator } from './schema';

type McqQuestion = Infer<typeof mcqQuestionValidator>;

const GRACE_PERIOD_MS = 30_000;

// Used when Gemini is unavailable so the round never dead-ends in a demo.
const FALLBACK_QUESTIONS: McqQuestion[] = [
  {
    prompt:
      'What is the time complexity of looking up a key in a hash map on average?',
    options: ['O(1)', 'O(log n)', 'O(n)', 'O(n log n)'],
    multi: false,
    correct: [0],
    skill: 'Data structures',
  },
  {
    prompt: 'Which HTTP methods are idempotent by definition?',
    options: ['GET', 'POST', 'PUT', 'DELETE'],
    multi: true,
    correct: [0, 2, 3],
    skill: 'HTTP',
  },
  {
    prompt: 'Which SQL clause filters rows after aggregation?',
    options: ['WHERE', 'HAVING', 'GROUP BY', 'ORDER BY'],
    multi: false,
    correct: [1],
    skill: 'SQL',
  },
  {
    prompt: 'What does a database index mainly trade off?',
    options: [
      'Faster reads for slower writes and more storage',
      'Faster writes for slower reads',
      'Less storage for slower reads',
      'Stronger consistency for lower availability',
    ],
    multi: false,
    correct: [0],
    skill: 'Databases',
  },
  {
    prompt:
      'Which of these are valid ways to avoid race conditions on shared state?',
    options: [
      'Mutex / lock',
      'Atomic operations',
      'Adding more threads',
      'Immutable data',
    ],
    multi: true,
    correct: [0, 1, 3],
    skill: 'Concurrency',
  },
  {
    prompt: 'In Git, what does `git rebase` do compared with `git merge`?',
    options: [
      'Replays commits on top of another base, rewriting history',
      'Creates a merge commit joining two histories',
      'Deletes the source branch',
      'Pushes commits to the remote',
    ],
    multi: false,
    correct: [0],
    skill: 'Git',
  },
  {
    prompt: 'Which status code means the client is not authenticated?',
    options: ['400', '401', '403', '404'],
    multi: false,
    correct: [1],
    skill: 'HTTP',
  },
  {
    prompt: 'Which practices reduce the risk of SQL injection?',
    options: [
      'Parameterized queries',
      'String concatenation of user input',
      'Least-privilege database users',
      'Input validation',
    ],
    multi: true,
    correct: [0, 2, 3],
    skill: 'Security',
  },
  {
    prompt: 'What is the main purpose of a load balancer?',
    options: [
      'Spread traffic across several servers',
      'Encrypt data at rest',
      'Cache database queries',
      'Compile code faster',
    ],
    multi: false,
    correct: [0],
    skill: 'System design',
  },
  {
    prompt: 'Which sorting algorithm has O(n log n) worst-case time?',
    options: ['Quick sort', 'Merge sort', 'Bubble sort', 'Insertion sort'],
    multi: false,
    correct: [1],
    skill: 'Algorithms',
  },
];

function mcqSettingsFor(candidate: Doc<'candidates'>, job: Doc<'jobs'> | null) {
  const round = roundsForCandidate(candidate, job).find(r => r.type === 'mcq');
  if (!round) return null;
  return round.mcq ?? DEFAULT_MCQ_SETTINGS;
}

async function attemptFor(
  ctx: { db: QueryCtx['db'] },
  candidateId: Id<'candidates'>
): Promise<Doc<'mcqAttempts'> | null> {
  return await ctx.db
    .query('mcqAttempts')
    .withIndex('by_candidate', q => q.eq('candidateId', candidateId))
    .first();
}

// Shuffle options so the key isn't always "A", remapping correct indexes.
function shuffleOptions(q: McqQuestion): McqQuestion {
  const order = q.options.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return {
    ...q,
    options: order.map(i => q.options[i]),
    correct: order
      .map((oldIndex, newIndex) =>
        q.correct.includes(oldIndex) ? newIndex : -1
      )
      .filter(i => i >= 0),
  };
}

function isValidQuestion(q: McqQuestion): boolean {
  const n = q.options?.length ?? 0;
  if (!q.prompt || n < 2 || n > 6) return false;
  const correct = [...new Set(q.correct ?? [])].filter(i => i >= 0 && i < n);
  if (correct.length === 0) return false;
  if (!q.multi && correct.length !== 1) return false;
  return true;
}

// Candidate-facing: creates the attempt once and kicks off generation.
export const prepare = mutation({
  args: { candidateId: v.id('candidates') },
  handler: async (ctx, { candidateId }) => {
    const existing = await attemptFor(ctx, candidateId);
    if (existing) return existing._id;

    const candidate = await ctx.db.get(candidateId);
    if (!candidate) throw new Error(`Candidate not found: ${candidateId}`);
    const job = await ctx.db.get(candidate.jobId);
    const settings = mcqSettingsFor(candidate, job);
    if (!settings) throw new ConvexError('NO_MCQ_ROUND');

    const attemptId = await ctx.db.insert('mcqAttempts', {
      candidateId,
      jobId: candidate.jobId,
      status: 'generating',
      settings,
      questions: [],
    });
    await ctx.scheduler.runAfter(0, internal.mcq.generate, { attemptId });
    return attemptId;
  },
});

export const generationContext = internalQuery({
  args: { attemptId: v.id('mcqAttempts') },
  handler: async (ctx, { attemptId }) => {
    const attempt = await ctx.db.get(attemptId);
    if (!attempt) return null;
    const candidate = await ctx.db.get(attempt.candidateId);
    const job = await ctx.db.get(attempt.jobId);
    return {
      count: attempt.settings.questionCount,
      jobTitle: job?.title ?? '',
      jobDescription: job?.description ?? '',
      requirements: job?.requirements ?? '',
      resumeSummary: candidate?.resumeSummary ?? '',
    };
  },
});

export const saveQuestions = internalMutation({
  args: {
    attemptId: v.id('mcqAttempts'),
    questions: v.array(mcqQuestionValidator),
    source: v.string(),
  },
  handler: async (ctx, { attemptId, questions, source }) => {
    const attempt = await ctx.db.get(attemptId);
    if (!attempt || attempt.status !== 'generating') return;
    await ctx.db.patch(attemptId, { questions, source, status: 'ready' });
  },
});

export const generate = internalAction({
  args: { attemptId: v.id('mcqAttempts') },
  handler: async (ctx, { attemptId }) => {
    const context = await ctx.runQuery(internal.mcq.generationContext, {
      attemptId,
    });
    if (!context) return;

    let questions: McqQuestion[] = [];
    let source = 'gemini';
    try {
      const prompt = `Write ${context.count} multiple-choice questions for a screening test.
Base them on the job's required skills, and pitch the difficulty at the candidate's
level from their resume summary. Test understanding and practical judgement, not trivia.
Rules:
- 4 options each, plausible distractors, no "all of the above" / "none of the above".
- About one in four questions has multiple correct answers (multi = true, 2-3 correct).
- Other questions have exactly one correct answer (multi = false).
- "correct" lists the 0-based indexes of the correct options.
- "skill" is a 1-3 word skill label; "explanation" is one sentence.
- Never mention the candidate by name.

Job title: ${context.jobTitle}
Job description: ${context.jobDescription}
Requirements: ${context.requirements}
Candidate resume summary (JSON): ${context.resumeSummary.slice(0, 3000)}`;

      const result = await generateJson<{ questions: McqQuestion[] }>(prompt, {
        type: 'OBJECT',
        properties: {
          questions: {
            type: 'ARRAY',
            items: {
              type: 'OBJECT',
              properties: {
                prompt: { type: 'STRING' },
                options: { type: 'ARRAY', items: { type: 'STRING' } },
                multi: { type: 'BOOLEAN' },
                correct: { type: 'ARRAY', items: { type: 'INTEGER' } },
                skill: { type: 'STRING' },
                explanation: { type: 'STRING' },
              },
              required: ['prompt', 'options', 'multi', 'correct'],
            },
          },
        },
        required: ['questions'],
      });
      questions = (result.questions ?? [])
        .filter(isValidQuestion)
        .map(q => ({
          prompt: q.prompt,
          options: q.options,
          multi: q.multi,
          correct: [...new Set(q.correct)],
          skill: q.skill,
          explanation: q.explanation,
        }))
        .slice(0, context.count);
    } catch (error) {
      console.error('MCQ generation failed, using fallback bank:', error);
    }

    if (questions.length < Math.min(3, context.count)) {
      source = 'fallback';
      questions = FALLBACK_QUESTIONS.slice(0, context.count);
    }

    await ctx.runMutation(internal.mcq.saveQuestions, {
      attemptId,
      questions: questions.map(shuffleOptions),
      source,
    });
  },
});

// Candidate-facing view of the attempt: no answer keys.
export const getAttempt = query({
  args: { candidateId: v.id('candidates') },
  handler: async (ctx, { candidateId }) => {
    const attempt = await attemptFor(ctx, candidateId);
    if (!attempt) return null;
    return {
      _id: attempt._id,
      status: attempt.status,
      settings: attempt.settings,
      startedAt: attempt.startedAt ?? null,
      questions: attempt.questions.map(q => ({
        prompt: q.prompt,
        options: q.options,
        multi: q.multi,
        skill: q.skill ?? null,
      })),
      result:
        attempt.status === 'submitted'
          ? {
              score: attempt.score ?? 0,
              correctCount: attempt.correctCount ?? 0,
              total: attempt.questions.length,
              passed: (attempt.score ?? 0) >= attempt.settings.passMark,
              late: attempt.late ?? false,
            }
          : null,
    };
  },
});

// Starts the server clock on first call; reloads keep the original start time.
export const begin = mutation({
  args: { candidateId: v.id('candidates') },
  handler: async (ctx, { candidateId }) => {
    const attempt = await attemptFor(ctx, candidateId);
    if (!attempt || attempt.status === 'generating') {
      throw new ConvexError('NOT_READY');
    }
    const serverNow = Date.now();
    let startedAt = attempt.startedAt;
    if (startedAt === undefined) {
      startedAt = serverNow;
      await ctx.db.patch(attempt._id, { startedAt });
    }
    return {
      startedAt,
      timeLimitSeconds: attempt.settings.timeLimitMinutes * 60,
      serverNow,
    };
  },
});

// Equal-split partial credit for multi-select; picking any wrong option scores 0.
function scoreQuestion(q: McqQuestion, picked: number[]): number {
  const chosen = new Set(picked);
  if (chosen.size === 0) return 0;
  if (!q.multi) return chosen.size === 1 && chosen.has(q.correct[0]) ? 1 : 0;
  for (const i of chosen) if (!q.correct.includes(i)) return 0;
  return chosen.size / q.correct.length;
}

export const submit = mutation({
  args: {
    candidateId: v.id('candidates'),
    answers: v.array(v.array(v.number())),
    reason: v.string(), // SUBMITTED | TIME_UP | VIOLATIONS
    proctoring: v.string(), // JSON from the client
  },
  handler: async (ctx, args) => {
    const attempt = await attemptFor(ctx, args.candidateId);
    if (!attempt || attempt.status === 'generating') {
      throw new ConvexError('NOT_READY');
    }
    if (attempt.status === 'submitted') {
      return { score: attempt.score ?? 0, alreadySubmitted: true };
    }

    const submittedAt = Date.now();
    const answers = attempt.questions.map(
      (_, i) => args.answers[i]?.filter(Number.isInteger) ?? []
    );
    const points = attempt.questions.map((q, i) =>
      scoreQuestion(q, answers[i])
    );
    const total = attempt.questions.length;
    const sum = points.reduce((a, b) => a + b, 0);
    const score = total > 0 ? Math.round((sum / total) * 100) : 0;
    const correctCount = points.filter(p => p === 1).length;
    const late =
      attempt.startedAt !== undefined &&
      submittedAt >
        attempt.startedAt +
          attempt.settings.timeLimitMinutes * 60_000 +
          GRACE_PERIOD_MS;

    await ctx.db.patch(attempt._id, {
      status: 'submitted',
      answers,
      score,
      correctCount,
      submittedAt,
      late,
      proctoring: args.proctoring,
    });

    let proctoring: unknown = null;
    try {
      proctoring = JSON.parse(args.proctoring);
    } catch {
      // Keep the score even if the client sent bad proctoring JSON.
    }

    // Per-skill breakdown for the recruiter.
    const bySkill: Record<string, { correct: number; total: number }> = {};
    attempt.questions.forEach((q, i) => {
      const key = q.skill || 'General';
      bySkill[key] ??= { correct: 0, total: 0 };
      bySkill[key].total += 1;
      if (points[i] === 1) bySkill[key].correct += 1;
    });

    await ctx.db.patch(args.candidateId, {
      mcqScore: score,
      mcqReport: JSON.stringify({
        score,
        correctCount,
        total,
        passMark: attempt.settings.passMark,
        passed: score >= attempt.settings.passMark,
        reason: args.reason,
        late,
        source: attempt.source,
        durationSeconds: attempt.startedAt
          ? Math.round((submittedAt - attempt.startedAt) / 1000)
          : null,
        bySkill,
        proctoring,
        submittedAt,
      }),
    });

    return { score, alreadySubmitted: false };
  },
});

// Demo helper: npx convex run mcq:reset '{"candidateId":"..."}'
export const reset = internalMutation({
  args: { candidateId: v.id('candidates') },
  handler: async (ctx, { candidateId }) => {
    const attempts = await ctx.db
      .query('mcqAttempts')
      .withIndex('by_candidate', q => q.eq('candidateId', candidateId))
      .take(10);
    for (const a of attempts) await ctx.db.delete(a._id);
    await ctx.db.patch(candidateId, {
      mcqScore: undefined,
      mcqReport: undefined,
    });
    return { removed: attempts.length };
  },
});
