// convex/candidates.ts
import { query } from "./_generated/server";
import { v } from "convex/values";

export const getAll = query({
  args: {},
  handler: async (ctx) => {
    // Fetch all candidates from the database
    const candidates = await ctx.db.query("candidates").collect();
    
    return candidates.map(candidate => ({
      _id: candidate._id,
      name: candidate.name,
      email: candidate.email,
      phone: candidate.phone,
      jobId: candidate.jobId,
      resumeScore: candidate.resumeScore,
      resumeSummary: candidate.resumeSummary,
      codingReport: candidate.codingReport,
      interviewSummary: candidate.interviewSummary,
    }));
  },
});

export const getById = query({
  args: { candidateId: v.id("candidates") },
  handler: async (ctx, args) => {
    const candidate = await ctx.db.get(args.candidateId);
    return candidate;
  },
});

export const getByJobId = query({
  args: { jobId: v.id("jobs") },
  handler: async (ctx, args) => {
    const candidates = await ctx.db
      .query("candidates")
      .filter((q) => q.eq(q.field("jobId"), args.jobId))
      .collect();
    
    return candidates.map(candidate => ({
      _id: candidate._id,
      name: candidate.name,
      email: candidate.email,
      phone: candidate.phone,
      jobId: candidate.jobId,
      resumeScore: candidate.resumeScore,
      resumeSummary: candidate.resumeSummary,
      codingReport: candidate.codingReport,
      interviewSummary: candidate.interviewSummary,
    }));
  },
});