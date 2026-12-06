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
    description: 'Timed multiple-choice questions written from the JD.',
  },
  coding: {
    label: 'Coding round',
    description: 'Timed coding problem graded on hidden tests.',
  },
  interview: {
    label: 'AI interview',
    description: 'Voice interview with the AI interviewer.',
  },
};

export const ADDABLE_ROUNDS: RoundType[] = ['mcq', 'coding', 'interview'];

export const DEFAULT_MCQ_SETTINGS = {
  questionCount: 8,
  timeLimitMinutes: 10,
  passMark: 60,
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
    case 'resume':
      return '/resume';
  }
}

export function nextRoundPath(after: RoundType, candidateId: string): string {
  return `/next-round?candidateId=${candidateId}&after=${after}`;
}
