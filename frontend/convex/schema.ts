import { defineSchema, defineTable } from 'convex/server';
import { v } from 'convex/values';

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
  }).index('by_email', ['email']),

  jobs: defineTable({
    title: v.string(),
    description: v.string(),
    requirements: v.string(), // plain text or JSON of skills
    resumeThreshold: v.optional(v.number()),
  }),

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
