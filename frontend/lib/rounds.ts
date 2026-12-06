import type { McqSection } from '@/convex/assessmentData';
import type { Round, RoundType } from '@/convex/rounds';

export type { Round, RoundType };

export const ROUND_META: Record<
  RoundType,
  { label: string; description: string }
> = {
  resume: {
    label: 'Resume screen',
    description: 'AI scores the resume against the job description.',
  },
  mcq: {
    label: 'MCQ test',
    description:
      'Timed multiple-choice questions: role knowledge and aptitude sections.',
  },
  coding: {
    label: 'Coding round',
    description: 'Timed coding problem graded on hidden tests.',
  },
  interview: {
    label: 'AI interview',
    description: 'Voice interview with the AI interviewer.',
  },
  personality: {
    label: 'Personality & values',
    description:
      'Untimed questionnaire on work style and values. No right answers, never pass/fail.',
  },
};

export const ADDABLE_ROUNDS: RoundType[] = [
  'mcq',
  'coding',
  'interview',
  'personality',
];

export const DEFAULT_MCQ_SETTINGS: {
  questionCount: number;
  timeLimitMinutes: number;
  passMark: number;
  sections?: McqSection[];
} = {
  questionCount: 8,
  timeLimitMinutes: 10,
  passMark: 60,
  sections: ['role'],
};

// Where a candidate goes to take a round.
export function roundPath(type: RoundType, candidateId: string): string {
  switch (type) {
    case 'mcq':
      return `/start-test?candidateId=${candidateId}&round=mcq`;
    case 'coding':
      return `/start-test?candidateId=${candidateId}&round=coding`;
    case 'interview':
      return `/interview?candidateId=${candidateId}`;
    case 'personality':
      return `/personality?candidateId=${candidateId}`;
    case 'resume':
      return '/resume';
  }
}

export function nextRoundPath(after: RoundType, candidateId: string): string {
  return `/next-round?candidateId=${candidateId}&after=${after}`;
}
