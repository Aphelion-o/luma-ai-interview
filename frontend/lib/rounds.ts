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

export type RoundWeight = NonNullable<Round['weight']>;

export const ROUND_WEIGHTS: {
  value: RoundWeight;
  label: string;
  points: number;
}[] = [
  { value: 'low', label: 'Low', points: 1 },
  { value: 'medium', label: 'Medium', points: 2 },
  { value: 'high', label: 'High', points: 3 },
];

// Personality never counts toward the overall score.
export const isWeighted = (round: Round) => round.type !== 'personality';

const weightPoints = (round: Round) =>
  ROUND_WEIGHTS.find(w => w.value === (round.weight ?? 'medium'))!.points;

// Each weighted round's share of the overall score, in whole percent.
export function weightShares(rounds: Round[]): Map<Round['type'], number> {
  const weighted = rounds.filter(isWeighted);
  const total = weighted.reduce((sum, r) => sum + weightPoints(r), 0);
  return new Map(
    weighted.map(r => [r.type, Math.round((weightPoints(r) / total) * 100)])
  );
}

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
