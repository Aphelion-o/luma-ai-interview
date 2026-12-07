// MCQ round: Gemini writes questions from the JD + resume summary.
// Demo repo: every Start makes a fresh attempt, so the round can be retaken any time.
// The latest submitted attempt is what the recruiter dashboard shows.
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
import {
  MCQ_SECTIONS,
  MCQ_SECTION_META,
  type McqSection,
  sectionQuotas,
} from './assessmentData';
import { generateJson } from './gemini';
import { DEFAULT_MCQ_SETTINGS, roundsForCandidate } from './rounds';
import { mcqQuestionValidator } from './schema';

type McqQuestion = Infer<typeof mcqQuestionValidator>;

const GRACE_PERIOD_MS = 30_000;

// Used when Gemini is unavailable so the round never dead-ends in a demo.
const ROLE_FALLBACK: McqQuestion[] = [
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

const VERBAL_OPTIONS = ['True', 'False', 'Cannot say'];

const APTITUDE_FALLBACK: Record<Exclude<McqSection, 'role'>, McqQuestion[]> = {
  numerical: [
    {
      prompt:
        'A laptop costs ₹50,000. It is discounted by 20%, then by a further 10% at checkout. What is the final price?',
      options: ['₹35,000', '₹36,000', '₹37,500', '₹40,000'],
      multi: false,
      correct: [1],
    },
    {
      prompt:
        'A support team closed 45 tickets in week 1 and 60 in week 2. Roughly what was the percentage increase?',
      options: ['15%', '25%', '33%', '40%'],
      multi: false,
      correct: [2],
    },
    {
      prompt:
        '3 engineers review 36 pull requests in 4 hours. At the same rate, how many can 5 engineers review in 6 hours?',
      options: ['60', '75', '90', '108'],
      multi: false,
      correct: [2],
    },
  ],
  logical: [
    {
      prompt: 'What number comes next: 2, 6, 12, 20, 30, ?',
      options: ['40', '42', '44', '48'],
      multi: false,
      correct: [1],
    },
    {
      prompt:
        'All senior engineers do code reviews. Priya does code reviews. Which statement must be true?',
      options: [
        'Priya is a senior engineer',
        'Priya is not a senior engineer',
        'Priya may or may not be a senior engineer',
        'Only senior engineers do code reviews',
      ],
      multi: false,
      correct: [2],
    },
    {
      prompt:
        'Asha finished before Ben. Chen finished after Ben but before Dev. Who finished last?',
      options: ['Asha', 'Ben', 'Chen', 'Dev'],
      multi: false,
      correct: [3],
    },
  ],
  verbal: [
    {
      prompt:
        'Passage: "The support team moved to a four-day week in March. Ticket response times stayed the same, and staff survey scores went up."\n\nStatement: Response times got worse after the change.',
      options: VERBAL_OPTIONS,
      multi: false,
      correct: [1],
    },
    {
      prompt:
        'Passage: "The new office opens in June. In the first phase, only the design and sales teams will move there."\n\nStatement: Engineers will move to the new office in the second phase.',
      options: VERBAL_OPTIONS,
      multi: false,
      correct: [2],
    },
    {
      prompt:
        'Passage: "Every invoice above ₹1 lakh needs sign-off from a finance manager. This invoice is for ₹2 lakh."\n\nStatement: This invoice needs a finance manager\'s sign-off.',
      options: VERBAL_OPTIONS,
      multi: false,
      correct: [0],
    },
  ],
  critical: [
    {
      prompt:
        'Sales rose 30% the month after a new website launched, so the manager says the website caused the rise. What is the manager assuming?',
      options: [
        'Nothing else that month could explain the rise',
        'The website cost too much to build',
        'Customers disliked the old website',
        'Sales will keep rising every month',
      ],
      multi: false,
      correct: [0],
    },
    {
      prompt:
        'A team wants to show that a new onboarding process gets new hires productive faster. Which evidence is strongest?',
      options: [
        'Compare new hires on the new process with a similar group on the old one, over the same period',
        'Ask the people who designed the process whether it works',
        'Count how many pages the new onboarding guide has',
        'Check whether new hires enjoyed the welcome lunch',
      ],
      multi: false,
      correct: [0],
    },
    {
      prompt:
        '"We should not hire remote engineers, because one remote hire last year missed deadlines." What is the main weakness of this argument?',
      options: [
        'It generalises from a single example',
        'It is about engineers rather than managers',
        'It talks about deadlines',
        'It refers to something that happened last year',
      ],
      multi: false,
      correct: [0],
    },
  ],
};

function fallbackFor(section: McqSection): McqQuestion[] {
  const bank = section === 'role' ? ROLE_FALLBACK : APTITUDE_FALLBACK[section];
  return bank.map(q => ({
    ...q,
    section,
    skill: q.skill ?? MCQ_SECTION_META[section].label,
  }));
}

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
    .order('desc')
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

// Candidate-facing: starts a new attempt and kicks off generation.
// Reuses the latest attempt only while it hasn't started yet (e.g. double effects).
export const prepare = mutation({
  args: { candidateId: v.id('candidates') },
  handler: async (ctx, { candidateId }) => {
    const existing = await attemptFor(ctx, candidateId);
    if (
      existing &&
      (existing.status === 'generating' ||
        (existing.status === 'ready' && existing.startedAt === undefined))
    ) {
      return existing._id;
    }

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
      sections: attempt.settings.sections ?? (['role'] as McqSection[]),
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

    const quotas = sectionQuotas(context.sections, context.count);
    const sectionBriefs = quotas
      .map(
        q =>
          `- section "${q.section}": exactly ${q.count} question(s) on ${MCQ_SECTION_META[q.section].brief}`
      )
      .join('\n');

    let generated: McqQuestion[] = [];
    try {
      const prompt = `Write ${context.count} multiple-choice questions for a screening test,
split into these sections:
${sectionBriefs}
Role-knowledge questions use the job's required skills and are pitched at the candidate's
level from their resume summary; test understanding and practical judgement, not trivia.
Aptitude questions (numerical, logical, verbal, critical) must NOT depend on the job's tech
stack: anyone could answer them. Keep them unambiguous with exactly one correct option, and
set them in everyday workplace situations.
Rules:
- 4 options each (verbal: exactly "True", "False", "Cannot say"), plausible distractors,
  no "all of the above" / "none of the above".
- In the role section only, about one in four questions has multiple correct answers
  (multi = true, 2-3 correct). Every other question has exactly one (multi = false).
- "correct" lists the 0-based indexes of the correct options. Double-check any arithmetic.
- "section" is the section name. "skill" is a 1-3 word label; "explanation" is one sentence.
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
                section: { type: 'STRING', enum: [...MCQ_SECTIONS] },
                skill: { type: 'STRING' },
                explanation: { type: 'STRING' },
              },
              required: ['prompt', 'options', 'multi', 'correct', 'section'],
            },
          },
        },
        required: ['questions'],
      });
      generated = (result.questions ?? []).filter(isValidQuestion).map(q => ({
        prompt: q.prompt,
        options: q.options,
        multi: q.multi,
        correct: [...new Set(q.correct)],
        section:
          q.section && context.sections.includes(q.section)
            ? q.section
            : quotas[0].section,
        skill: q.skill,
        explanation: q.explanation,
      }));
    } catch (error) {
      console.error('MCQ generation failed, using fallback bank:', error);
    }

    // Keep each section at its quota; top up any shortfall from the fallback bank.
    const questions: McqQuestion[] = [];
    let fromFallback = 0;
    for (const quota of quotas) {
      const picked = generated
        .filter(q => q.section === quota.section)
        .slice(0, quota.count);
      const topUp = fallbackFor(quota.section).slice(
        0,
        quota.count - picked.length
      );
      fromFallback += topUp.length;
      questions.push(...picked, ...topUp);
    }
    const source =
      fromFallback === 0
        ? 'gemini'
        : fromFallback === questions.length
          ? 'fallback'
          : 'mixed';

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
        section: q.section ?? null,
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

    const bySection: Record<string, { correct: number; total: number }> = {};
    attempt.questions.forEach((q, i) => {
      const key = q.section ?? 'role';
      bySection[key] ??= { correct: 0, total: 0 };
      bySection[key].total += 1;
      if (points[i] === 1) bySection[key].correct += 1;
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
        bySection,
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
      .collect();
    for (const a of attempts) await ctx.db.delete(a._id);
    await ctx.db.patch(candidateId, {
      mcqScore: undefined,
      mcqReport: undefined,
    });
    return { removed: attempts.length };
  },
});
