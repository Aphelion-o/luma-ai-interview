// Demo mode: a fictional sample candidate and a scripted mock interview, so the
// live copilot can be shown without a second person on a call.
import type { CandidateContext, Speaker } from './types';

export const DEMO_CANDIDATE_ID = 'demo-sample';

export const DEMO_CONTEXT: CandidateContext = {
  candidateName: 'Neha Iyer (sample)',
  jobTitle: 'Backend Engineer (Python)',
  jobDescription:
    'Design and scale the APIs behind resume scoring and AI interviews. Work with FastAPI, async Python, and event-driven pipelines.',
  jobRequirements:
    '3+ years of Python; FastAPI or Django; PostgreSQL; async programming; REST API design; Docker; exposure to LLM APIs is a plus.',
  resumeScore: 78,
  resumeSummary:
    'Backend engineer with 4 years of Python. Built order and payments APIs with FastAPI and PostgreSQL at a quick-commerce startup; claims to have cut p99 latency by 60% with Redis caching. Some Docker and Kafka; no LLM API work listed.',
  resumeSkills: [
    'Python',
    'FastAPI',
    'PostgreSQL',
    'Redis',
    'Docker',
    'Kafka',
    'Celery',
  ],
  resumeExperience: [
    'Backend Engineer · QuickBasket · 2023 – Present',
    'Software Engineer · Finlytics · 2021 – 2023',
  ],
  resumeReasoning:
    'Strong match on Python, FastAPI and PostgreSQL. Async programming and LLM API exposure are not evidenced.',
  codingReport: [
    'Problem: Two Sum · Language: python',
    'Ended because: SUBMITTED',
    'Time spent: 1260 seconds',
    'Server grading: 3/5 tests passed (score 60/100, hidden 1/3)',
    'Proctoring warnings: 1',
    'Proctoring events: tab_switch ×1',
    'Submitted code:',
    'def two_sum(nums, target):',
    '    for i in range(len(nums)):',
    '        for j in range(i + 1, len(nums)):',
    '            if nums[i] + nums[j] == target:',
    '                return [i, j]',
    '    return []',
  ].join('\n'),
  priorInterviewSummary:
    'AI screening interview: clear communicator. Explained a payments retry queue built with Celery. Answers on database indexing were general and lacked specifics.',
};

export interface DemoLine {
  speaker: Speaker;
  text: string;
}

export const DEMO_SCRIPT: DemoLine[] = [
  {
    speaker: 'Interviewer',
    text: "Hi Neha, thanks for joining. Let's start with what you're working on at QuickBasket right now.",
  },
  {
    speaker: 'Candidate',
    text: "Sure. I'm on the orders team. We own the order placement API, it's FastAPI on Postgres, and during sale days traffic goes up maybe ten times. Last year we put Redis in front of the catalogue reads and latency dropped by sixty percent.",
  },
  {
    speaker: 'Interviewer',
    text: 'Nice. What was your part in that Redis work?',
  },
  {
    speaker: 'Candidate',
    text: 'I mean, it was a team effort. We added the cache layer and we tuned the TTLs, and the dashboards looked much better after that. I also moved back to my home town around then, so I was working remotely for most of the project.',
  },
  {
    speaker: 'Interviewer',
    text: 'Okay. How do you keep the cache consistent when a price changes?',
  },
  {
    speaker: 'Candidate',
    text: "We mostly rely on a short TTL, like thirty seconds. For price changes the admin service publishes an event on Kafka and a consumer deletes the key. Sometimes there's a small window where users see the old price, but it's usually fine.",
  },
  {
    speaker: 'Interviewer',
    text: "Let's talk about the coding round. You solved two sum in Python. Can you walk me through your approach?",
  },
  {
    speaker: 'Candidate',
    text: 'I used two loops, checking every pair. It passed the sample tests. I think a couple of the hidden ones failed, maybe because of time limits on the bigger inputs.',
  },
  {
    speaker: 'Interviewer',
    text: 'Have you used async Python in production?',
  },
  {
    speaker: 'Candidate',
    text: "Yes, our FastAPI endpoints are async def. Honestly most of the heavy work goes to Celery workers, so I haven't had to deal much with the event loop directly.",
  },
];

/** Rough reading time for a scripted line at a natural-but-quick pace. */
export function demoLineDurationMs(text: string, speed: number): number {
  const words = text.split(/\s+/).length;
  return Math.max(1800, (words / 3.2) * 1000) / speed;
}
