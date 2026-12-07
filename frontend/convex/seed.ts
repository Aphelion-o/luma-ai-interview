// Mock data for this proof-of-concept demo.
// seed:run wipes the whole database (except the coding question bank, which it
// re-seeds) and loads mock jobs and candidates. Every round can be retaken any
// number of times: results update the recruiter dashboard, nothing gets locked.
// Run: npx convex run seed:run   |   Wipe only: npx convex run seed:clear
import { v } from 'convex/values';

import { internal } from './_generated/api';
import { Doc, Id } from './_generated/dataModel';
import {
  type ActionCtx,
  internalAction,
  internalMutation,
  internalQuery,
} from './_generated/server';
import {
  PERSONALITY_ITEMS,
  type PersonalityReport,
  TRAIT_KEYS,
  ruleBasedSummary,
  scorePersonality,
} from './assessmentData';
import { Round } from './rounds';

const DEMO_EMAIL_DOMAIN = '@demo.luma.example';

const MCQ = { questionCount: 8, timeLimitMinutes: 10, passMark: 60 };

// Round pipelines: Frontend runs MCQ (role + aptitude) and the personality round before
// coding, Backend runs MCQ after coding,
// ML keeps no pipeline so it shows the legacy resume -> coding -> interview fallback.
const PIPELINES: (Round[] | undefined)[] = [
  [
    { type: 'resume' },
    {
      type: 'mcq',
      mcq: { ...MCQ, sections: ['role', 'logical', 'numerical'] },
      reason:
        'Quick check of React, TypeScript and web fundamentals at volume.',
    },
    {
      type: 'personality',
      reason: 'Mentoring role: understand how they like to work with others.',
    },
    { type: 'coding', reason: 'Builds UI logic daily, so test real code.' },
    {
      type: 'interview',
      reason: 'Senior role: probe ownership and mentoring.',
    },
  ],
  [
    { type: 'resume' },
    { type: 'coding', reason: 'API work is code-heavy; test it first.' },
    {
      type: 'mcq',
      mcq: { ...MCQ, questionCount: 6 },
      reason: 'Checks SQL, async Python and HTTP knowledge.',
    },
    { type: 'interview', reason: 'Discuss system design and scaling choices.' },
  ],
  undefined,
];

const JOBS = [
  {
    title: 'Senior Frontend Engineer',
    description:
      'Own the candidate-facing web app: build fast, accessible React/Next.js interfaces, partner with design, and mentor two mid-level engineers.',
    requirements:
      '5+ years with React and TypeScript; Next.js App Router; Tailwind CSS; web performance and accessibility; testing with Playwright or Vitest.',
  },
  {
    title: 'Backend Engineer (Python)',
    description:
      'Design and scale the APIs behind resume scoring and AI interviews. Work with FastAPI, async Python, and event-driven pipelines.',
    requirements:
      '3+ years of Python; FastAPI or Django; PostgreSQL; async programming; REST API design; Docker; exposure to LLM APIs is a plus.',
  },
  {
    title: 'Machine Learning Engineer',
    description:
      'Improve the models that evaluate resumes and interviews: build evaluation sets, fine-tune ranking models, and ship them to production.',
    requirements:
      'Strong Python; PyTorch; NLP and LLM evaluation; experiment tracking; deploying models behind APIs; solid statistics fundamentals.',
  },
];

type Stage = 'applied' | 'scored' | 'coding' | 'interviewed' | 'violations';

interface DemoCandidate {
  name: string;
  slug: string;
  phone: string;
  job: number;
  stage: Stage;
  score?: number;
  summary?: string;
  skills?: string[];
  experience?: { title: string; company: string; duration: string }[];
  reasoning?: string;
  coding?: {
    language: string;
    passed: number;
    total: number;
    warnings: number;
    minutes: number;
  };
  interview?: { minutes: number; summary: string; transcript: string[] };
}

const CANDIDATES: DemoCandidate[] = [
  {
    name: 'Priya Raman',
    slug: 'priya.raman',
    phone: '+91 98450 11223',
    job: 0,
    stage: 'interviewed',
    score: 91,
    summary:
      'Frontend engineer with 7 years building large React applications. Led a design-system migration at a fintech scale-up and cut page load times by 40%.',
    skills: [
      'React',
      'TypeScript',
      'Next.js',
      'Tailwind CSS',
      'Playwright',
      'Web Performance',
    ],
    experience: [
      {
        title: 'Senior Frontend Engineer',
        company: 'Northwind Pay',
        duration: '2021 – Present',
      },
      {
        title: 'Frontend Engineer',
        company: 'Brightlane',
        duration: '2018 – 2021',
      },
    ],
    reasoning:
      'Exceeds every listed requirement. Direct experience with Next.js App Router and measurable performance wins. Mentoring experience matches the role.',
    coding: {
      language: 'typescript',
      passed: 5,
      total: 5,
      warnings: 0,
      minutes: 22,
    },
    interview: {
      minutes: 18.5,
      summary:
        'Strong Hire. Priya explained a design-system migration end to end, including how she sequenced the rollout to avoid regressions. She reasoned clearly about React rendering costs and proposed concrete fixes for a slow list view. Communication was crisp and structured. Area to probe further: backend integration and API design trade-offs.',
      transcript: [
        'Interviewer: Hi Priya, thanks for joining. Could you walk me through a project you are proud of?',
        'Candidate: Sure. At Northwind Pay I led our migration from a legacy component library to a new design system across 40 screens.',
        'Interviewer: How did you avoid breaking things during that migration?',
        'Candidate: We shipped it behind feature flags, screen by screen, with visual regression tests in Playwright gating every merge.',
        'Interviewer: Your coding solution passed all tests. How would you scale it to a million items?',
        'Candidate: I would avoid re-sorting on every insert, use a heap for the top-k, and virtualize the list on the frontend.',
        'Interviewer: Great. What would you improve first if you joined us?',
        'Candidate: I would profile the candidate flow, since the coding page loads Monaco eagerly and that hurts time to interactive.',
      ],
    },
  },
  {
    name: 'Daniel Okafor',
    slug: 'daniel.okafor',
    phone: '+44 7700 900412',
    job: 1,
    stage: 'interviewed',
    score: 84,
    summary:
      'Backend engineer with 4 years of Python, mostly FastAPI services on PostgreSQL. Built an async ingestion pipeline processing 2M events per day.',
    skills: ['Python', 'FastAPI', 'PostgreSQL', 'asyncio', 'Docker', 'Redis'],
    experience: [
      {
        title: 'Backend Engineer',
        company: 'Cobalt Logistics',
        duration: '2022 – Present',
      },
      {
        title: 'Software Engineer',
        company: 'Fernhill Labs',
        duration: '2020 – 2022',
      },
    ],
    reasoning:
      'Solid match on Python, FastAPI and async work. No direct LLM API experience, which is listed only as a plus.',
    coding: {
      language: 'python',
      passed: 4,
      total: 5,
      warnings: 1,
      minutes: 31,
    },
    interview: {
      minutes: 21.0,
      summary:
        'Hire. Daniel gave a thorough account of designing an async ingestion pipeline and handling back-pressure with bounded queues. He identified the failing edge case in his coding solution (empty input) without prompting. Slightly less confident on database indexing strategy. Recommend a follow-up system design round.',
      transcript: [
        'Interviewer: Hello Daniel. Tell me about the ingestion pipeline on your resume.',
        'Candidate: It takes shipment events from partners, validates them, and writes them to Postgres. We handle about two million a day.',
        'Interviewer: What happens when a downstream service slows down?',
        'Candidate: We use bounded asyncio queues, so producers back off instead of exhausting memory, and we retry with jitter.',
        'Interviewer: One of your test cases failed. Do you know why?',
        'Candidate: Yes, I did not handle the empty list case. I would add a guard clause and return early.',
      ],
    },
  },
  {
    name: 'Meera Iyer',
    slug: 'meera.iyer',
    phone: '+91 99001 44556',
    job: 2,
    stage: 'interviewed',
    score: 76,
    summary:
      'ML engineer with 3 years in NLP. Built an LLM evaluation harness and fine-tuned ranking models for search relevance.',
    skills: ['Python', 'PyTorch', 'NLP', 'LLM Evaluation', 'MLflow', 'FastAPI'],
    experience: [
      {
        title: 'ML Engineer',
        company: 'Quillmark',
        duration: '2022 – Present',
      },
      {
        title: 'Data Scientist',
        company: 'Tessellate AI',
        duration: '2021 – 2022',
      },
    ],
    reasoning:
      'Good fit on NLP and evaluation. Production deployment experience is lighter than ideal, but she has shipped models behind FastAPI.',
    coding: {
      language: 'python',
      passed: 3,
      total: 5,
      warnings: 2,
      minutes: 40,
    },
    interview: {
      minutes: 16.0,
      summary:
        'Needs More Info. Meera showed strong understanding of evaluation methodology and was candid about the limits of LLM-as-judge scoring. Answers on deploying and monitoring models in production were brief. Two proctoring warnings were recorded during the coding round; worth reviewing before a decision.',
      transcript: [
        'Interviewer: Hi Meera. How did you evaluate the ranking models you built?',
        'Candidate: We built a labelled set of about five thousand queries and tracked NDCG, plus pairwise human judgements for the top results.',
        'Interviewer: Have you used LLMs as judges?',
        'Candidate: Yes, but we calibrated them against human labels first, because they tend to prefer longer answers.',
        'Interviewer: How would you monitor a model after deployment?',
        'Candidate: I would log inputs and scores and alert on drift, though I have mostly relied on the platform team for that.',
      ],
    },
  },
  {
    name: 'Arjun Mehta',
    slug: 'arjun.mehta',
    phone: '+91 98111 22334',
    job: 0,
    stage: 'coding',
    score: 79,
    summary:
      'Full-stack developer with 4 years of React and Node.js. Recently moved to TypeScript and Next.js on an e-commerce storefront.',
    skills: ['React', 'TypeScript', 'Node.js', 'Next.js', 'CSS'],
    experience: [
      {
        title: 'Software Engineer',
        company: 'Basketly',
        duration: '2020 – Present',
      },
    ],
    reasoning:
      'Meets the React and TypeScript bar. Slightly under the 5-year requirement and limited accessibility experience.',
    coding: {
      language: 'javascript',
      passed: 4,
      total: 5,
      warnings: 0,
      minutes: 35,
    },
  },
  {
    name: 'Sofia Lindqvist',
    slug: 'sofia.lindqvist',
    phone: '+46 70 123 45 67',
    job: 1,
    stage: 'scored',
    score: 72,
    summary:
      'Python developer with 3 years in Django REST services. Comfortable with PostgreSQL and Docker, new to async frameworks.',
    skills: ['Python', 'Django', 'PostgreSQL', 'Docker', 'REST APIs'],
    experience: [
      {
        title: 'Python Developer',
        company: 'Lumen Health',
        duration: '2021 – Present',
      },
    ],
    reasoning:
      'Meets the core Python and API requirements. Async and FastAPI experience is limited, which the coding round should test.',
  },
  {
    name: 'Kevin Tran',
    slug: 'kevin.tran',
    phone: '+1 415 555 0142',
    job: 0,
    stage: 'violations',
    score: 81,
    summary:
      'Frontend engineer with 5 years of React. Strong portfolio of dashboards and data-visualization work.',
    skills: ['React', 'TypeScript', 'D3.js', 'Redux', 'Jest'],
    experience: [
      {
        title: 'Frontend Engineer',
        company: 'Gridline Analytics',
        duration: '2019 – Present',
      },
    ],
    reasoning:
      'Strong React background. Next.js and accessibility experience not shown on the resume.',
    coding: {
      language: 'typescript',
      passed: 2,
      total: 5,
      warnings: 5,
      minutes: 12,
    },
  },
  {
    name: 'Rahul Verma',
    slug: 'rahul.verma',
    phone: '+91 90000 12345',
    job: 2,
    stage: 'scored',
    score: 54,
    summary:
      'Recent graduate with internship experience in data analysis. Coursework in machine learning; no production ML experience yet.',
    skills: ['Python', 'pandas', 'scikit-learn', 'SQL'],
    experience: [
      {
        title: 'Data Analyst Intern',
        company: 'Orbit Retail',
        duration: '2025',
      },
    ],
    reasoning:
      'Below the bar for this role: no PyTorch, NLP or deployment experience. Could be a fit for a junior data role instead.',
  },
  {
    name: 'Aisha Khan',
    slug: 'aisha.khan',
    phone: '+971 50 123 4567',
    job: 1,
    stage: 'applied',
  },
];

function testCases(passed: number, total: number) {
  return Array.from({ length: total }, (_, i) => ({
    name: `Test Case ${i + 1}`,
    input: `case_${i + 1}`,
    expectedOutput: 'expected',
    status: i < passed ? 'passed' : 'failed',
  }));
}

function codingReport(c: DemoCandidate) {
  if (!c.coding) return undefined;
  return JSON.stringify({
    duration: c.coding.minutes * 60,
    reason: c.stage === 'violations' ? 'VIOLATIONS' : 'SUBMITTED',
    language: c.coding.language,
    code: '// demo submission\nfunction topK(items, k) {\n  return [...items].sort((a, b) => b - a).slice(0, k);\n}',
    testCases: testCases(c.coding.passed, c.coding.total),
    warningCount: c.coding.warnings,
  });
}

// Demo MCQ results for candidates who are already past the MCQ round.
function mcqResult(c: DemoCandidate, index: number) {
  const rounds = PIPELINES[c.job];
  const mcq = rounds?.find(r => r.type === 'mcq')?.mcq;
  if (!rounds || !mcq || c.score === undefined) return undefined;
  const mcqAt = rounds.findIndex(r => r.type === 'mcq');
  const codingAt = rounds.findIndex(r => r.type === 'coding');
  const reached =
    c.stage === 'interviewed' ||
    ((c.stage === 'coding' || c.stage === 'violations') && mcqAt < codingAt);
  if (!reached) return undefined;
  const total = mcq.questionCount;
  const correctCount = Math.max(
    1,
    Math.min(
      total,
      Math.round((total * (c.score - 10 + (index % 3) * 8)) / 100)
    )
  );
  const score = Math.round((correctCount / total) * 100);
  return {
    score,
    correctCount,
    total,
    passMark: mcq.passMark,
    passed: score >= mcq.passMark,
    reason: 'SUBMITTED',
    late: false,
    source: 'seed',
    durationSeconds: mcq.timeLimitMinutes * 45,
    bySkill: {},
    bySection: sectionSplit(mcq.sections ?? ['role'], total, correctCount),
    proctoring: { flags: index % 2, events: [] },
    submittedAt: Date.now(),
  };
}

// Spread a seeded MCQ result across its sections (aptitude a little weaker).
function sectionSplit(sections: string[], total: number, correct: number) {
  const out: Record<string, { correct: number; total: number }> = {};
  let left = correct;
  sections.forEach((section, i) => {
    const n =
      Math.floor(total / sections.length) +
      (i < total % sections.length ? 1 : 0);
    const c = Math.min(
      n,
      i === sections.length - 1 ? left : Math.ceil(left * (n / total) + 0.5)
    );
    out[section] = { correct: Math.max(0, Math.min(n, c)), total: n };
    left -= out[section].correct;
  });
  return out;
}

// Demo personality results for candidates who are past that round.
function personalityResult(
  c: DemoCandidate,
  index: number
): PersonalityReport | undefined {
  const rounds = PIPELINES[c.job];
  if (!rounds || c.score === undefined) return undefined;
  const at = rounds.findIndex(r => r.type === 'personality');
  if (at < 0) return undefined;
  const codingAt = rounds.findIndex(r => r.type === 'coding');
  const reached =
    c.stage === 'interviewed' ||
    ((c.stage === 'coding' || c.stage === 'violations') && at < codingAt);
  if (!reached) return undefined;

  // Each seeded candidate gets a stable, different profile.
  const target = Object.fromEntries(
    TRAIT_KEYS.map((k, t) => [k, 1 + ((index * 7 + t * 5) % 5)])
  );
  const answers = PERSONALITY_ITEMS.map((item, i) => {
    if (item.trait === 'check') return 4;
    const base = Math.min(
      5,
      Math.max(1, target[item.trait] + ((i % 3) - 1) * (i % 2))
    );
    return item.reverse ? 6 - base : base;
  });
  const scored = scorePersonality(answers, 240 + index * 35);
  return {
    ...scored,
    ...ruleBasedSummary(scored.traits),
    answeredAt: Date.now(),
    summarySource: 'seed',
  };
}

// Minimal single-page PDF so "view resume" works and the scorer can parse it.
function resumePdf(c: DemoCandidate, jobTitle: string): Blob {
  const esc = (s: string) =>
    s.replace(/[\\()]/g, m => '\\' + m).replace(/[^\x20-\x7e]/g, '-');
  const lines = [
    c.name,
    `${c.slug}${DEMO_EMAIL_DOMAIN}  |  ${c.phone}`,
    `Applying for: ${jobTitle}`,
    '',
    'SUMMARY',
    c.summary ?? 'Software engineer interested in this role.',
    '',
    'SKILLS',
    (c.skills ?? ['Python', 'JavaScript']).join(', '),
    '',
    'EXPERIENCE',
    ...(c.experience ?? []).map(
      e => `${e.title}, ${e.company} (${e.duration})`
    ),
  ];
  const text = lines
    .map((l, i) => `${i === 0 ? '' : 'T* '}(${esc(l)}) Tj`)
    .join('\n');
  const stream = `BT /F1 11 Tf 14 TL 50 790 Td\n${text}\nET`;
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [];
  objs.forEach((o, i) => {
    offsets.push(pdf.length);
    pdf += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  pdf += offsets.map(o => `${String(o).padStart(10, '0')} 00000 n \n`).join('');
  pdf += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new Blob([pdf], { type: 'application/pdf' });
}

// Every candidate row, built from a DemoCandidate. Mock results exist for each
// round the candidate's stage has reached.
function candidateDoc(
  c: DemoCandidate,
  index: number,
  email: string,
  jobId: Id<'jobs'>,
  resumeId: Id<'_storage'>
) {
  const mcq = mcqResult(c, index);
  const personality = personalityResult(c, index);
  return {
    name: c.name,
    email,
    phone: c.phone,
    jobId,
    resumeId,
    rounds: PIPELINES[c.job],
    resumeScore: c.score,
    resumeSummary:
      c.score === undefined
        ? undefined
        : JSON.stringify({
            summary: c.summary,
            skills: c.skills,
            experience: c.experience,
            education: [],
            reasoning: c.reasoning,
          }),
    mcqScore: mcq?.score,
    mcqReport: mcq ? JSON.stringify(mcq) : undefined,
    personalityReport: personality ? JSON.stringify(personality) : undefined,
    codingReport: codingReport(c),
    interviewSummary: c.interview
      ? JSON.stringify({
          summary: c.interview.summary,
          transcript: c.interview.transcript.join('\n'),
          duration: c.interview.minutes,
          totalExchanges: c.interview.transcript.length,
          completedAt: Date.now(),
        })
      : undefined,
  };
}

// Wipes everything except the coding question bank.
export const clear = internalMutation({
  args: {},
  handler: async ctx => {
    const candidates = await ctx.db.query('candidates').collect();
    for (const c of candidates) {
      await ctx.storage.delete(c.resumeId).catch(() => {});
      await ctx.db.delete(c._id);
    }
    const tables = [
      'mcqAttempts',
      'codingSubmissions',
      'interviewSessions',
      'results',
      'jobs',
    ] as const;
    for (const table of tables) {
      for (const row of await ctx.db.query(table).collect()) {
        await ctx.db.delete(row._id);
      }
    }
    return { removedCandidates: candidates.length };
  },
});

export const upsertJobs = internalMutation({
  args: {},
  handler: async ctx => {
    const existing = await ctx.db.query('jobs').collect();
    const ids: Id<'jobs'>[] = [];
    for (const [i, job] of JOBS.entries()) {
      const found = existing.find(j => j.title === job.title);
      const rounds = PIPELINES[i];
      if (found) {
        await ctx.db.patch(found._id, { rounds });
        ids.push(found._id);
      } else {
        ids.push(await ctx.db.insert('jobs', { ...job, rounds }));
      }
    }
    return ids;
  },
});

export const insertCandidate = internalMutation({
  args: { index: v.number(), jobId: v.id('jobs'), resumeId: v.id('_storage') },
  handler: async (ctx, { index, jobId, resumeId }) => {
    const c = CANDIDATES[index];
    return await ctx.db.insert(
      'candidates',
      candidateDoc(c, index, `${c.slug}${DEMO_EMAIL_DOMAIN}`, jobId, resumeId)
    );
  },
});

// The candidate to drive live in a demo: on the Frontend job (all five rounds),
// with mock results for every round so the dashboard is full before you start.
// Taking a round again just replaces that round's result.
const TEST_CANDIDATE: DemoCandidate = {
  name: 'Test Candidate',
  slug: 'tester',
  phone: '+91 90000 00000',
  job: 0,
  stage: 'interviewed',
  score: 85,
  summary:
    'Frontend engineer with 6 years of React and TypeScript. Built a Next.js candidate portal and an internal component library.',
  skills: ['React', 'TypeScript', 'Next.js', 'Tailwind CSS', 'Playwright'],
  experience: [
    {
      title: 'Frontend Engineer',
      company: 'Example Labs',
      duration: '2020 – Present',
    },
  ],
  reasoning:
    'Strong React and TypeScript match; Next.js App Router experience.',
  coding: {
    language: 'typescript',
    passed: 4,
    total: 5,
    warnings: 0,
    minutes: 25,
  },
  interview: {
    minutes: 14.0,
    summary:
      'Hire. Clear walkthrough of building a candidate portal in Next.js, including how they split server and client components. Good instincts on performance. Less depth on testing strategy; worth a follow-up question.',
    transcript: [
      'Interviewer: Hi, thanks for joining. Tell me about a project you are proud of.',
      'Candidate: I built our candidate portal in Next.js, from the job list to the application flow.',
      'Interviewer: How did you decide what runs on the server?',
      'Candidate: Anything that only reads data is a server component; forms and live updates stay on the client.',
      'Interviewer: How do you test a flow like that?',
      'Candidate: Mostly Playwright end-to-end tests on the main paths, plus a few unit tests.',
    ],
  },
};
const TEST_EMAIL = 'tester@test.luma.example';

// Optional label gives a separate test candidate, e.g. one per interviewer voice.
const testEmail = (label?: string) =>
  label ? TEST_EMAIL.replace('tester@', `tester-${label}@`) : TEST_EMAIL;

export const findTestCandidate = internalQuery({
  args: { label: v.optional(v.string()) },
  handler: async (ctx, { label }) => {
    return await ctx.db
      .query('candidates')
      .withIndex('by_email', q => q.eq('email', testEmail(label)))
      .first();
  },
});

export const insertTestCandidate = internalMutation({
  args: {
    jobId: v.id('jobs'),
    resumeId: v.id('_storage'),
    label: v.optional(v.string()),
  },
  handler: async (ctx, { jobId, resumeId, label }) => {
    const c = TEST_CANDIDATE;
    return await ctx.db.insert('candidates', {
      ...candidateDoc(c, 0, testEmail(label), jobId, resumeId),
      name: label ? `${c.name} (${label})` : c.name,
    });
  },
});

function roundLinks(candidateId: Id<'candidates'>) {
  const base = 'http://localhost:3000';
  return {
    rounds: `${base}/next-round?candidateId=${candidateId}&after=resume`,
    mcq: `${base}/start-test?candidateId=${candidateId}&round=mcq`,
    personality: `${base}/personality?candidateId=${candidateId}`,
    coding: `${base}/start-test?candidateId=${candidateId}&round=coding`,
    interview: `${base}/interview?candidateId=${candidateId}`,
  };
}

async function ensureTestCandidate(
  ctx: ActionCtx,
  label?: string
): Promise<Id<'candidates'>> {
  const existing: Doc<'candidates'> | null = await ctx.runQuery(
    internal.seed.findTestCandidate,
    { label }
  );
  if (existing) return existing._id;
  const jobIds: Id<'jobs'>[] = await ctx.runMutation(
    internal.seed.upsertJobs,
    {}
  );
  const resumeId = await ctx.storage.store(
    resumePdf(TEST_CANDIDATE, JOBS[TEST_CANDIDATE.job].title)
  );
  return await ctx.runMutation(internal.seed.insertTestCandidate, {
    jobId: jobIds[TEST_CANDIDATE.job],
    resumeId,
    label,
  });
}

export const run = internalAction({
  args: {},
  handler: async ctx => {
    await ctx.runMutation(internal.seed.clear, {});
    await ctx.runMutation(internal.coding.seedQuestions, {});
    const jobIds: Id<'jobs'>[] = await ctx.runMutation(
      internal.seed.upsertJobs,
      {}
    );
    for (let i = 0; i < CANDIDATES.length; i++) {
      const c = CANDIDATES[i];
      const resumeId = await ctx.storage.store(resumePdf(c, JOBS[c.job].title));
      await ctx.runMutation(internal.seed.insertCandidate, {
        index: i,
        jobId: jobIds[c.job],
        resumeId,
      });
    }
    const testId = await ensureTestCandidate(ctx);
    return {
      jobs: jobIds.length,
      candidates: CANDIDATES.length + 1,
      testCandidate: roundLinks(testId),
    };
  },
});

// Run: npx convex run seed:testCandidate '{"label":"cartesia"}'
export const testCandidate = internalAction({
  args: { label: v.optional(v.string()) },
  handler: async (ctx, { label }) => {
    const candidateId = await ensureTestCandidate(ctx, label);
    return { candidateId, ...roundLinks(candidateId) };
  },
});

// A fresh, resume-screened candidate on the Frontend job with no round results
// yet, for showing a candidate appear on the dashboard round by round.
// Optional name: npx convex run seed:roundsCandidate '{"name":"Arjun Mehta"}'
export const insertRoundsCandidate = internalMutation({
  args: {
    jobId: v.id('jobs'),
    resumeId: v.id('_storage'),
    name: v.optional(v.string()),
  },
  handler: async (ctx, { jobId, resumeId, name = 'Rhea Kapoor' }) => {
    const c = TEST_CANDIDATE;
    const job = await ctx.db.get(jobId);
    const first = name.split(' ')[0].toLowerCase();
    return await ctx.db.insert('candidates', {
      name,
      email: `${first}.${Date.now()}${DEMO_EMAIL_DOMAIN}`,
      phone: '+91 98111 22334',
      jobId,
      resumeId,
      resumeScore: c.score,
      resumeSummary: JSON.stringify({
        summary: c.summary,
        skills: c.skills,
        experience: c.experience,
        education: [],
        reasoning: c.reasoning,
      }),
      rounds: job?.rounds,
    });
  },
});

export const roundsCandidate = internalAction({
  args: { name: v.optional(v.string()) },
  handler: async (ctx, { name }) => {
    const jobIds: Id<'jobs'>[] = await ctx.runMutation(
      internal.seed.upsertJobs,
      {}
    );
    const resumeId = await ctx.storage.store(
      resumePdf(TEST_CANDIDATE, JOBS[0].title)
    );
    const candidateId: Id<'candidates'> = await ctx.runMutation(
      internal.seed.insertRoundsCandidate,
      { jobId: jobIds[0], resumeId, name }
    );
    return { candidateId, ...roundLinks(candidateId) };
  },
});
