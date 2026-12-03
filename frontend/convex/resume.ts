import { v } from 'convex/values';

import { mutation, query } from './_generated/server';
import { roundsForJob } from './rounds';

export const getJobs = query({
  handler: async ctx => {
    return await ctx.db.query('jobs').collect();
  },
});

export const createJob = mutation({
  args: {
    title: v.string(),
    description: v.string(),
    requirements: v.string(),
    resumeThreshold: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const title = args.title.trim();
    const description = args.description.trim();
    const requirements = args.requirements.trim();

    if (!title || !description || !requirements) {
      throw new Error('Job title, description, and requirements are required.');
    }

    const rawThreshold = args.resumeThreshold ?? 70;
    if (!Number.isFinite(rawThreshold)) {
      throw new Error('Resume threshold must be a valid number.');
    }
    const resumeThreshold = Math.min(100, Math.max(0, rawThreshold));

    return await ctx.db.insert('jobs', {
      title,
      description,
      requirements,
      resumeThreshold,
    });
  },
});

export const generateUploadUrl = mutation({
  handler: async ctx => {
    return await ctx.storage.generateUploadUrl();
  },
});

export const get = query({
  args: { id: v.id('candidates') },
  handler: async (ctx, { id }) => {
    const candidate = await ctx.db.get(id);
    return candidate; // Returns a single object or null
  },
});

export const getCandidates = query({
  handler: async ctx => {
    return await ctx.db.query('candidates').order('desc').collect();
  },
});

export const updateScoreAndSummary = mutation({
  args: {
    id: v.id('candidates'),
    score: v.number(),
    summary: v.string(),
  },
  handler: async (ctx, { id, score, summary }) => {
    await ctx.db.patch(id, {
      resumeScore: score,
      resumeSummary: summary,
    });
  },
});

export const getPendingScoring = query({
  handler: async ctx => {
    return await ctx.db
      .query('candidates')
      .filter(q => q.eq(q.field('resumeScore'), undefined))
      .collect();
  },
});

export const addCandidate = mutation({
  args: {
    storageId: v.id('_storage'),
    name: v.string(),
    email: v.string(),
    phone: v.string(),
    jobId: v.id('jobs'),
  },
  handler: async (ctx, args) => {
    // Validate jobId exists in jobs table
    const job = await ctx.db.get(args.jobId);
    if (!job) {
      throw new Error(`Invalid jobId: ${args.jobId}`);
    }
    const candidateId = await ctx.db.insert('candidates', {
      name: args.name,
      email: args.email,
      phone: args.phone,
      resumeScore: undefined,
      resumeId: args.storageId,
      jobId: args.jobId,
      rounds: roundsForJob(job),
    });
    return candidateId;
  },
});

export const getJob = query({
  args: { id: v.id('jobs') },
  handler: async (ctx, { id }) => {
    const job = await ctx.db.get(id);
    return job; // Returns a single object or null
  },
});

export const inspectCandidate = query({
  args: { id: v.id('candidates') },
  handler: async (ctx, { id }) => {
    const candidate = await ctx.db.get(id);
    return candidate; // For debugging
  },
});

export const fixCandidateJobId = mutation({
  args: { id: v.id('candidates'), jobId: v.id('jobs') },
  handler: async (ctx, { id, jobId }) => {
    const job = await ctx.db.get(jobId);
    if (!job) {
      throw new Error(`Invalid jobId: ${jobId}`);
    }
    await ctx.db.patch(id, { jobId });
  },
});

export const getResumeUrl = query({
  args: { storageId: v.id('_storage') },
  handler: async (ctx, { storageId }) => {
    const url = await ctx.storage.getUrl(storageId);
    return url; // Returns the URL for the stored file or null
  },
});

export const saveSummary = mutation({
  args: {
    candidateId: v.id('candidates'),
    summary: v.string(),
    transcript: v.string(),
    duration: v.number(),
    totalExchanges: v.number(),
    completedAt: v.number(),
    // JSON from the agent's VisionProctor.summary(): attention %, counts, per-event list.
    videoProctoring: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const candidate = await ctx.db.get(args.candidateId);
    if (candidate?.isTest) {
      // Keep test candidates reusable: never mark their interview as done.
      return { success: true, candidateId: args.candidateId, skipped: true };
    }

    // Update the existing candidate record with interview summary
    await ctx.db.patch(args.candidateId, {
      interviewSummary: JSON.stringify({
        summary: args.summary,
        transcript: args.transcript,
        duration: args.duration,
        totalExchanges: args.totalExchanges,
        completedAt: args.completedAt,
        videoProctoring: args.videoProctoring
          ? JSON.parse(args.videoProctoring)
          : undefined,
      }),
    });

    return { success: true, candidateId: args.candidateId };
  },
});

export const addCodingReport = mutation({
  args: {
    candidateId: v.id('candidates'),
    report: v.string(),
  },
  handler: async (ctx, { candidateId, report }) => {
    const candidate = await ctx.db.get(candidateId);
    if (candidate?.codingReport) {
      try {
        const existing = JSON.parse(candidate.codingReport) as {
          grading?: { source?: string };
        };
        if (existing?.grading?.source === 'server') {
          return;
        }
      } catch {
        // Ignore malformed legacy codingReport and allow overwrite.
      }
    }
    await ctx.db.patch(candidateId, {
      codingReport: report,
    });
  },
});
