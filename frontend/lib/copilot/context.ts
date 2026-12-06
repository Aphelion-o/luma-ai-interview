// Builds the prompt-ready CandidateContext from Convex candidate + job docs.
// resumeSummary, codingReport and interviewSummary are JSON strings with loose
// shapes, so every field is read defensively.
import type { CandidateContext } from './types';

const MAX_CODE_CHARS = 2500;
const MAX_SUMMARY_CHARS = 2500;

function parse(raw: string | undefined | null): Record<string, unknown> | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw);
    return value && typeof value === 'object' ? value : null;
  } catch {
    return null;
  }
}

function str(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function describeExperience(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map(item => {
      if (typeof item === 'string') return item;
      if (!item || typeof item !== 'object') return '';
      const e = item as Record<string, unknown>;
      return [str(e.title), str(e.company), str(e.duration)]
        .filter(Boolean)
        .join(' · ');
    })
    .filter(Boolean)
    .slice(0, 8);
}

function describeCodingReport(raw: string | undefined): string | null {
  const report = parse(raw);
  if (!report) return null;

  const lines: string[] = [];
  const title = str(report.questionTitle);
  const language = str(report.language);
  if (title || language) {
    lines.push(`Problem: ${title ?? 'unknown'} · Language: ${language ?? '?'}`);
  }
  const reason = str(report.reason);
  if (reason) lines.push(`Ended because: ${reason}`);
  if (typeof report.duration === 'number') {
    lines.push(`Time spent: ${Math.round(report.duration)} seconds`);
  }

  const grading = report.grading as Record<string, unknown> | undefined;
  if (grading && typeof grading.total === 'number') {
    lines.push(
      `Server grading: ${grading.passed}/${grading.total} tests passed (score ${grading.score}/100, hidden ${grading.hiddenPassed ?? '?'}/${grading.hiddenTotal ?? '?'})`
    );
  } else if (Array.isArray(report.testCases)) {
    const cases = report.testCases as { status?: string }[];
    const passed = cases.filter(c => c.status === 'passed').length;
    lines.push(`Tests: ${passed}/${cases.length} passed`);
  }

  if (typeof report.warningCount === 'number') {
    lines.push(`Proctoring warnings: ${report.warningCount}`);
  }
  if (Array.isArray(report.antiCheatEvents) && report.antiCheatEvents.length) {
    const kinds = new Map<string, number>();
    for (const e of report.antiCheatEvents as Record<string, unknown>[]) {
      const kind = str(e?.type) ?? str(e?.event) ?? 'event';
      kinds.set(kind, (kinds.get(kind) ?? 0) + 1);
    }
    lines.push(
      `Proctoring events: ${[...kinds].map(([k, n]) => `${k} ×${n}`).join(', ')}`
    );
  }

  const code = str(report.code);
  if (code) {
    const trimmed =
      code.length > MAX_CODE_CHARS
        ? `${code.slice(0, MAX_CODE_CHARS)}\n… (truncated)`
        : code;
    lines.push(`Submitted code:\n${trimmed}`);
  }
  return lines.join('\n');
}

export function buildCandidateContext(
  candidate: {
    name: string;
    resumeScore?: number;
    resumeSummary?: string;
    codingReport?: string;
    interviewSummary?: string;
  },
  job: { title: string; description: string; requirements: string } | null
): CandidateContext {
  const resume = parse(candidate.resumeSummary);
  const interview = parse(candidate.interviewSummary);
  const interviewText = str(interview?.summary);

  return {
    candidateName: candidate.name,
    jobTitle: job?.title ?? 'Unknown role',
    jobDescription: job?.description ?? '',
    jobRequirements: job?.requirements ?? '',
    resumeScore: candidate.resumeScore ?? null,
    resumeSummary: str(resume?.summary) ?? str(candidate.resumeSummary),
    resumeSkills: Array.isArray(resume?.skills)
      ? (resume.skills as unknown[]).filter(
          (s): s is string => typeof s === 'string'
        )
      : [],
    resumeExperience: describeExperience(resume?.experience),
    resumeReasoning: str(resume?.reasoning),
    codingReport: describeCodingReport(candidate.codingReport),
    priorInterviewSummary: interviewText
      ? interviewText.slice(0, MAX_SUMMARY_CHARS)
      : null,
  };
}

/** Renders the context as a labelled block for prompts. */
export function contextToPrompt(ctx: CandidateContext): string {
  const section = (label: string, body: string | null | undefined) =>
    `<${label}>\n${body && body.trim() ? body.trim() : '(none on file)'}\n</${label}>`;

  return [
    section(
      'JOB',
      `Title: ${ctx.jobTitle}\nDescription: ${ctx.jobDescription}\nRequirements: ${ctx.jobRequirements}`
    ),
    section(
      'RESUME',
      [
        ctx.resumeScore !== null ? `Resume score: ${ctx.resumeScore}/100` : '',
        ctx.resumeSummary ? `Summary: ${ctx.resumeSummary}` : '',
        ctx.resumeSkills.length ? `Skills: ${ctx.resumeSkills.join(', ')}` : '',
        ctx.resumeExperience.length
          ? `Experience:\n- ${ctx.resumeExperience.join('\n- ')}`
          : '',
        ctx.resumeReasoning ? `Screening notes: ${ctx.resumeReasoning}` : '',
      ]
        .filter(Boolean)
        .join('\n')
    ),
    section('CODING_REPORT', ctx.codingReport),
    section('PRIOR_AI_INTERVIEW', ctx.priorInterviewSummary),
  ].join('\n\n');
}

/** Clamp untrusted client-provided context so prompts stay bounded. */
export function sanitizeContext(value: unknown): CandidateContext | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Record<string, unknown>;
  const s = (x: unknown, max = 4000) =>
    typeof x === 'string' ? x.slice(0, max) : '';
  const list = (x: unknown, max = 40) =>
    Array.isArray(x)
      ? x.filter((i): i is string => typeof i === 'string').slice(0, max)
      : [];
  if (!s(v.candidateName)) return null;
  return {
    candidateName: s(v.candidateName, 200),
    jobTitle: s(v.jobTitle, 200),
    jobDescription: s(v.jobDescription),
    jobRequirements: s(v.jobRequirements),
    resumeScore: typeof v.resumeScore === 'number' ? v.resumeScore : null,
    resumeSummary: s(v.resumeSummary) || null,
    resumeSkills: list(v.resumeSkills),
    resumeExperience: list(v.resumeExperience, 10),
    resumeReasoning: s(v.resumeReasoning) || null,
    codingReport: s(v.codingReport, 6000) || null,
    priorInterviewSummary: s(v.priorInterviewSummary) || null,
  };
}
