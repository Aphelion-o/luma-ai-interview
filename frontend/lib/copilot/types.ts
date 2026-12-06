// Shared types for the interviewer copilot (client and API routes).

export type Speaker = 'Interviewer' | 'Candidate';

export type GroundingSource =
  'resume' | 'coding_report' | 'jd' | 'prior_interview' | 'transcript';

/** Everything FindNeo already knows about the candidate, flattened for prompts. */
export interface CandidateContext {
  candidateName: string;
  jobTitle: string;
  jobDescription: string;
  jobRequirements: string;
  resumeScore: number | null;
  resumeSummary: string | null;
  resumeSkills: string[];
  resumeExperience: string[];
  resumeReasoning: string | null;
  codingReport: string | null;
  priorInterviewSummary: string | null;
}

export interface Competency {
  id: string;
  name: string;
  /** Lowercase words that mark the topic as touched when they come up live. */
  keywords: string[];
  /** What earlier rounds already showed, or what is still open. */
  priorSignal: string;
}

export interface EvidencedPoint {
  point: string;
  source: GroundingSource;
  evidence: string;
}

export interface OpeningQuestion {
  question: string;
  competencyId: string;
  source: GroundingSource;
  evidence: string;
}

export interface PreBrief {
  snapshot: string;
  strengths: EvidencedPoint[];
  gapsToProbe: EvidencedPoint[];
  competencies: Competency[];
  openingQuestions: OpeningQuestion[];
  model: string;
}

export interface TranscriptTurn {
  id: string;
  speaker: Speaker;
  text: string;
  /** Seconds since the interview started. */
  at: number;
}

export interface Suggestion {
  id: string;
  suggestion: string;
  followUpType: string;
  competencyId: string;
  rationale: string;
  source: GroundingSource;
  evidence: string;
  forTurnId: string;
  status: 'new' | 'used' | 'dismissed';
  latencyMs?: number;
}

export type CoverageStatus = 'open' | 'probed' | 'evidenced';

export interface CoverageState {
  status: CoverageStatus;
  evidence: string[];
}

export interface SuggestResponse {
  suggestions: Omit<Suggestion, 'id' | 'forTurnId' | 'status'>[];
  coverage: {
    competencyId: string;
    status: CoverageStatus;
    evidence: string;
  }[];
  blocked: number;
  model: string;
  latencyMs: number;
}

export interface ScorecardRating {
  competencyId: string;
  competency: string;
  rating: number; // 1-4, 0 = not assessed
  evidence: string[];
  notes: string;
}

export interface Scorecard {
  summary: string;
  ratings: ScorecardRating[];
  recommendation: 'strong_hire' | 'hire' | 'lean_no' | 'no_hire' | 'undecided';
  followUps: string[];
  model: string;
}
