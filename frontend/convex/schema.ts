import { defineSchema, defineTable } from 'convex/server';
import { v } from 'convex/values';

// Round types a job's pipeline can contain. Add new plugin types here.
export const roundTypeValidator = v.union(
  v.literal('resume'),
  v.literal('mcq'),
  v.literal('coding'),
  v.literal('interview'),
  v.literal('personality')
);

export const mcqSectionValidator = v.union(
  v.literal('role'),
  v.literal('numerical'),
  v.literal('logical'),
  v.literal('verbal'),
  v.literal('critical')
);

export const mcqSettingsValidator = v.object({
  questionCount: v.number(),
  timeLimitMinutes: v.number(),
  passMark: v.number(), // 0-100
  // Which sections to draw questions from. Missing = role knowledge only.
  sections: v.optional(v.array(mcqSectionValidator)),
});

// How much a round counts toward the overall score. Missing = medium.
export const roundWeightValidator = v.union(
  v.literal('low'),
  v.literal('medium'),
  v.literal('high')
);

export const roundValidator = v.object({
  type: roundTypeValidator,
  mcq: v.optional(mcqSettingsValidator),
  weight: v.optional(roundWeightValidator),
  reason: v.optional(v.string()), // why this round (from "Suggest from JD")
});

export const mcqQuestionValidator = v.object({
  prompt: v.string(),
  options: v.array(v.string()),
  multi: v.boolean(),
  correct: v.array(v.number()), // option indexes, never sent to the client
  skill: v.optional(v.string()),
  section: v.optional(mcqSectionValidator),
  explanation: v.optional(v.string()),
});

export default defineSchema({
  candidates: defineTable({
    name: v.string(),
    email: v.string(),
    phone: v.string(),
    jobId: v.id('jobs'), // reference to applied job terminal not working bro
    resumeId: v.id('_storage'), // uploaded resume file
    resumeScore: v.optional(v.number()), // AI score vs a specific job
    resumeSummary: v.optional(v.string()),
    codingReport: v.optional(v.string()),
    interviewSummary: v.optional(v.string()),
    // Test candidates can take the interview repeatedly: results are never saved.
    isTest: v.optional(v.boolean()),
    codingQuestionId: v.optional(v.id('questions')),
    codingStartedAt: v.optional(v.number()),
    // Pipeline copied from the job when the candidate applied, so later
    // recruiter edits don't change the rounds of someone already in flight.
    rounds: v.optional(v.array(roundValidator)),
    mcqScore: v.optional(v.number()), // 0-100, set on MCQ submit
    mcqReport: v.optional(v.string()), // JSON summary for the dashboard
    personalityStartedAt: v.optional(v.number()),
    personalityReport: v.optional(v.string()), // JSON: traits, quality, AI notes
  }).index('by_email', ['email']),

  jobs: defineTable({
    title: v.string(),
    description: v.string(),
    requirements: v.string(), // plain text or JSON of skills
    resumeThreshold: v.optional(v.number()),
    // Ordered rounds. Missing = legacy resume -> coding -> interview.
    rounds: v.optional(v.array(roundValidator)),
  }),

  mcqAttempts: defineTable({
    candidateId: v.id('candidates'),
    jobId: v.id('jobs'),
    status: v.union(
      v.literal('generating'),
      v.literal('ready'),
      v.literal('submitted')
    ),
    settings: mcqSettingsValidator,
    questions: v.array(mcqQuestionValidator),
    source: v.optional(v.string()), // "gemini" | "fallback"
    startedAt: v.optional(v.number()),
    submittedAt: v.optional(v.number()),
    answers: v.optional(v.array(v.array(v.number()))),
    score: v.optional(v.number()),
    correctCount: v.optional(v.number()),
    late: v.optional(v.boolean()),
    proctoring: v.optional(v.string()), // JSON: events + counts
  }).index('by_candidate', ['candidateId']),

  codingSubmissions: defineTable({
    candidateId: v.id('candidates'),
    questionId: v.id('questions'),
    code: v.string(),
    language: v.string(),
    reason: v.string(),
    passed: v.number(),
    total: v.number(),
    score: v.number(), // 0-100
    results: v.string(), // JSON
    submittedAt: v.number(),
    late: v.boolean(),
  }).index('by_candidate', ['candidateId']),

  interviewSessions: defineTable({
    candidateId: v.id('candidates'),
    transcript: v.string(),
    score: v.number(),
    startedAt: v.number(),
    endedAt: v.number(),
  }),

  results: defineTable({
    candidateId: v.id('candidates'),
    resumeScore: v.number(),
    codingScore: v.number(),
    interviewScore: v.number(),
    totalScore: v.number(),
    status: v.string(), // "qualified" | "not_qualified"
  }),

  questions: defineTable({
    title: v.string(),
    description: v.string(),
    difficulty: v.string(),
    sampleTests: v.string(), // JSON string of sample test cases
    hiddenTests: v.string(), // JSON string of hidden test cases
    starterCode: v.optional(v.string()), // JSON string: { javascript, python, java }
    functionHint: v.optional(v.string()),
  }).index('by_title', ['title']),
});
