'use client';

import type { CodingReportData as BaseCodingReportData } from '@/components/recruiter/IntegrityProctoringSection';
import { Badge } from '@/components/ui/badge';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { Separator } from '@/components/ui/separator';
import {
  MCQ_SECTION_META,
  type PersonalityReport,
  TRAITS,
  TRAIT_KEYS,
  type TraitKey,
  isMcqSection,
} from '@/convex/assessmentData';
import {
  type CodingTimeComparison,
  formatCodingDuration,
} from '@/lib/codingTime';

import {
  AlertTriangle,
  Award,
  Calendar,
  CheckCircle,
  Clock,
  Code,
  Heart,
  ListChecks,
  Mail,
  MessageSquare,
  Phone,
  Shield,
  User,
  XCircle,
} from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

export interface CodingReportTestCase {
  name: string;
  input?: string;
  expectedOutput?: string;
  hidden?: boolean;
  status: string;
}

export interface CodingReportGrading {
  source: 'server' | 'unavailable';
  passed?: number;
  total?: number;
  score?: number;
  samplePassed?: number;
  sampleTotal?: number;
  hiddenPassed?: number;
  hiddenTotal?: number;
  gradedAt?: number;
  late?: boolean;
  submissionId?: string;
}

export interface CodingReportData extends BaseCodingReportData {
  testCases?: CodingReportTestCase[];
  grading?: CodingReportGrading;
}

export interface McqReportData {
  score: number;
  correctCount: number;
  total: number;
  passMark: number;
  passed: boolean;
  reason?: string;
  late?: boolean;
  source?: string;
  durationSeconds?: number | null;
  bySkill?: Record<string, { correct: number; total: number }>;
  bySection?: Record<string, { correct: number; total: number }>;
  proctoring?: {
    violations?: number;
    flags?: number;
    events?: {
      type: string;
      timestamp: number;
      details?: string;
      severity?: 'flag' | 'violation';
    }[];
  } | null;
}

export interface DashboardCandidate {
  id: string;
  name: string;
  email: string;
  phone: string;
  position: string;
  skills: string[];
  resumeScore: number | null;
  resumeSummaryText: string | null;
  resumeReasoning: string | null;
  hasCodingReport: boolean;
  codingPassRate: number | null;
  codingSummaryText: string | null;
  codingGrading: CodingReportGrading | null;
  codingTestCases: CodingReportTestCase[];
  codingTimeComparison: CodingTimeComparison | null;
  proctoringLogs: {
    violations: number;
    durationSeconds: number;
    status: 'clean' | 'minor_issues' | 'major_issues';
  };
  interviewSummaryText: string | null;
  interviewTranscript: string | null;
  interviewDurationMinutes: number | null;
  rounds: string[];
  mcq: McqReportData | null;
  personality: PersonalityReport | null;
  appliedDate: string;
  status: 'pending' | 'coding_completed' | 'interviewed' | 'rejected';
}

interface CandidateProfileProps {
  candidate: DashboardCandidate;
}

export default function CandidateProfile({ candidate }: CandidateProfileProps) {
  const getStatusIcon = (status: DashboardCandidate['status']) => {
    switch (status) {
      case 'interviewed':
        return <CheckCircle className="h-4 w-4 text-green-600" />;
      case 'rejected':
        return <XCircle className="h-4 w-4 text-red-600" />;
      case 'coding_completed':
        return <Code className="h-4 w-4 text-blue-600" />;
      default:
        return <Clock className="h-4 w-4 text-yellow-600" />;
    }
  };

  const getStatusColor = (status: DashboardCandidate['status']) => {
    switch (status) {
      case 'interviewed':
        return 'bg-green-100 text-green-800';
      case 'coding_completed':
        return 'bg-blue-100 text-blue-800';
      case 'pending':
        return 'bg-yellow-100 text-yellow-800';
      case 'rejected':
        return 'bg-red-100 text-red-800';
    }
  };

  const getProctoringStatusIcon = (status: string) => {
    switch (status) {
      case 'clean':
        return <CheckCircle className="h-4 w-4 text-green-600" />;
      case 'minor_issues':
        return <AlertTriangle className="h-4 w-4 text-yellow-600" />;
      case 'major_issues':
        return <XCircle className="h-4 w-4 text-red-600" />;
      default:
        return <Shield className="h-4 w-4 text-gray-600" />;
    }
  };

  const getScoreColor = (score: number) => {
    if (score >= 70) return 'text-green-600';
    if (score >= 50) return 'text-yellow-600';
    return 'text-red-600';
  };

  const initials = candidate.name
    .split(' ')
    .filter(Boolean)
    .map(n => n[0])
    .join('')
    .toUpperCase();

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center space-x-4">
              <div className="w-16 h-16 bg-primary rounded-full flex items-center justify-center shrink-0">
                <span className="text-xl font-bold text-primary-foreground">
                  {initials || '?'}
                </span>
              </div>
              <div>
                <CardTitle className="text-2xl">{candidate.name}</CardTitle>
                <CardDescription className="flex items-center gap-2 mt-1">
                  <User className="h-4 w-4" />
                  {candidate.position}
                </CardDescription>
                <CardDescription className="flex items-center gap-2 mt-1">
                  <Mail className="h-4 w-4" />
                  {candidate.email}
                </CardDescription>
                <CardDescription className="flex items-center gap-2 mt-1">
                  <Phone className="h-4 w-4" />
                  {candidate.phone}
                </CardDescription>
                <CardDescription className="flex items-center gap-2 mt-1">
                  <Calendar className="h-4 w-4" />
                  Applied:{' '}
                  {new Date(candidate.appliedDate).toLocaleDateString()}
                </CardDescription>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {getStatusIcon(candidate.status)}
              <Badge className={getStatusColor(candidate.status)}>
                {candidate.status.replace('_', ' ')}
              </Badge>
            </div>
          </div>
        </CardHeader>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Award className="h-5 w-5" />
              Resume Screening & Skills
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <div className="flex items-center justify-between mb-2">
                <h4 className="font-medium">Resume Score</h4>
                <span
                  className={`font-bold text-lg ${
                    candidate.resumeScore !== null
                      ? getScoreColor(candidate.resumeScore)
                      : 'text-muted-foreground'
                  }`}
                >
                  {candidate.resumeScore !== null
                    ? `${candidate.resumeScore}/100`
                    : 'Pending'}
                </span>
              </div>
              <Progress value={candidate.resumeScore ?? 0} className="h-2" />
            </div>

            {candidate.resumeSummaryText && (
              <p className="text-sm text-muted-foreground">
                {candidate.resumeSummaryText}
              </p>
            )}

            {candidate.resumeReasoning && (
              <div className="rounded-md border bg-muted/50 p-3 text-xs text-muted-foreground">
                {candidate.resumeReasoning}
              </div>
            )}

            <Separator />

            <div>
              <h4 className="font-medium mb-2">Extracted Skills</h4>
              {candidate.skills.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {candidate.skills.map((skill, index) => (
                    <Badge key={index} variant="secondary">
                      {skill}
                    </Badge>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">
                  No skills extracted yet.
                </p>
              )}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Shield className="h-5 w-5" />
              Coding & Proctoring
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium">Coding Result</span>
                <span className="text-right text-sm">
                  {candidate.codingSummaryText ?? 'Not submitted yet'}
                  {candidate.codingPassRate !== null &&
                    ` (${candidate.codingPassRate}%)`}
                </span>
              </div>
              {candidate.hasCodingReport && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {candidate.codingGrading?.source === 'server' ? (
                    <Badge
                      variant="outline"
                      className="border-green-200 bg-green-50 text-green-700"
                    >
                      Graded on server
                    </Badge>
                  ) : candidate.codingGrading?.source === 'unavailable' ? (
                    <Badge
                      variant="outline"
                      className="border-amber-200 bg-amber-50 text-amber-800"
                    >
                      Not graded (runner unavailable)
                    </Badge>
                  ) : (
                    <Badge
                      variant="outline"
                      className="border-border bg-muted/50 text-muted-foreground"
                    >
                      Self-reported (legacy)
                    </Badge>
                  )}
                  {candidate.codingGrading?.late && (
                    <Badge
                      variant="outline"
                      className="border-red-200 bg-red-50 text-red-700"
                    >
                      Late
                    </Badge>
                  )}
                </div>
              )}
            </div>

            {candidate.codingPassRate !== null && (
              <Progress value={candidate.codingPassRate} className="h-2" />
            )}

            {candidate.codingTimeComparison && (
              <div className="space-y-2">
                <p className="text-sm text-muted-foreground">
                  Finished in{' '}
                  {formatCodingDuration(
                    candidate.codingTimeComparison.durationSeconds
                  )}{' '}
                  · typical{' '}
                  {formatCodingDuration(
                    candidate.codingTimeComparison.medianDurationSeconds
                  )}{' '}
                  across {candidate.codingTimeComparison.groupSize} candidates
                  on the {candidate.codingTimeComparison.basis}
                </p>
                {candidate.codingTimeComparison.label ===
                  'much faster than usual' && (
                  <Badge
                    variant="outline"
                    className="border-amber-200 bg-amber-50 text-amber-800"
                  >
                    Much faster than usual
                  </Badge>
                )}
                {candidate.codingTimeComparison.label ===
                  'slower than usual' && (
                  <Badge variant="outline">Slower than usual</Badge>
                )}
              </div>
            )}

            {candidate.codingTestCases.length > 0 && (
              <div className="space-y-2">
                <h4 className="text-sm font-medium">Test Cases</h4>
                <div className="max-h-48 space-y-1.5 overflow-y-auto pr-1">
                  {candidate.codingTestCases.map((tc, index) => (
                    <div
                      key={`${tc.name}-${index}`}
                      className="rounded-md border bg-muted/30 px-3 py-2 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 font-medium">
                          {tc.status === 'passed' ? (
                            <CheckCircle className="h-3.5 w-3.5 shrink-0 text-green-600" />
                          ) : tc.status === 'failed' ? (
                            <XCircle className="h-3.5 w-3.5 shrink-0 text-red-600" />
                          ) : (
                            <Clock className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                          )}
                          <span>{tc.name}</span>
                        </div>
                        {tc.hidden ? (
                          <Badge variant="secondary" className="text-[10px]">
                            Hidden
                          </Badge>
                        ) : (
                          <span className="capitalize text-muted-foreground">
                            {tc.status}
                          </span>
                        )}
                      </div>
                      {tc.hidden ? (
                        <p className="mt-1 text-muted-foreground">Hidden</p>
                      ) : (
                        (tc.input !== undefined ||
                          tc.expectedOutput !== undefined) && (
                          <div className="mt-1.5 grid grid-cols-2 gap-2 text-[11px] text-muted-foreground">
                            <div>
                              <span className="font-medium">Input: </span>
                              <code className="font-mono break-all">
                                {tc.input ?? 'Hidden'}
                              </code>
                            </div>
                            <div>
                              <span className="font-medium">Expected: </span>
                              <code className="font-mono break-all">
                                {tc.expectedOutput ?? 'Hidden'}
                              </code>
                            </div>
                          </div>
                        )
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            <Separator />

            <div className="flex items-center justify-between">
              <span className="font-medium">Proctoring Status</span>
              <div className="flex items-center gap-2">
                {getProctoringStatusIcon(candidate.proctoringLogs.status)}
                <span className="capitalize">
                  {candidate.proctoringLogs.status.replace('_', ' ')}
                </span>
              </div>
            </div>

            <div className="flex items-center justify-between">
              <span className="font-medium">Coding Duration</span>
              <span>{candidate.proctoringLogs.durationSeconds}s</span>
            </div>

            <div className="flex items-center justify-between">
              <span className="font-medium">Anti-Cheat Warnings</span>
              <span
                className={
                  candidate.proctoringLogs.violations === 0
                    ? 'text-green-600'
                    : 'text-yellow-600'
                }
              >
                {candidate.proctoringLogs.violations}
              </span>
            </div>
          </CardContent>
        </Card>
      </div>

      {(candidate.mcq || candidate.rounds.includes('mcq')) && (
        <McqCard mcq={candidate.mcq} getScoreColor={getScoreColor} />
      )}

      {(candidate.personality || candidate.rounds.includes('personality')) && (
        <PersonalityCard report={candidate.personality} />
      )}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <MessageSquare className="h-5 w-5" />
            AI Voice Interview Assessment
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {candidate.interviewSummaryText ? (
            <>
              <div className="prose prose-sm dark:prose-invert max-w-none rounded-md border bg-muted p-4">
                <ReactMarkdown remarkPlugins={[remarkGfm]}>
                  {candidate.interviewSummaryText}
                </ReactMarkdown>
              </div>
              {candidate.interviewTranscript && (
                <div>
                  <h4 className="font-medium mb-2">
                    Transcript
                    {candidate.interviewDurationMinutes !== null
                      ? ` (${candidate.interviewDurationMinutes.toFixed(1)} min)`
                      : ''}
                  </h4>
                  <div className="max-h-64 overflow-y-auto rounded-md border bg-muted p-3 text-sm">
                    <pre className="whitespace-pre-wrap font-sans">
                      {candidate.interviewTranscript}
                    </pre>
                  </div>
                </div>
              )}
            </>
          ) : (
            <p className="text-sm text-muted-foreground">
              Voice interview has not been completed yet.
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function McqCard({
  mcq,
  getScoreColor,
}: {
  mcq: McqReportData | null;
  getScoreColor: (score: number) => string;
}) {
  const skills = Object.entries(mcq?.bySkill ?? {});
  const sections = Object.entries(mcq?.bySection ?? {}).filter(([key]) =>
    isMcqSection(key)
  );
  const showSections =
    sections.length > 1 || sections.some(([key]) => key !== 'role');
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <ListChecks className="h-5 w-5" />
          MCQ Round
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {!mcq ? (
          <p className="text-sm text-muted-foreground">Not taken yet.</p>
        ) : (
          <>
            <div>
              <div className="flex items-center justify-between mb-2">
                <h4 className="font-medium">MCQ Score</h4>
                <span
                  className={`font-bold text-lg ${getScoreColor(mcq.score)}`}
                >
                  {mcq.score}/100
                </span>
              </div>
              <Progress value={mcq.score} className="h-2" />
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <Badge
                variant="outline"
                className={
                  mcq.passed
                    ? 'border-green-200 bg-green-50 text-green-700'
                    : 'border-red-200 bg-red-50 text-red-700'
                }
              >
                {mcq.passed ? 'Passed' : 'Below pass mark'} ({mcq.passMark}%)
              </Badge>
              <Badge variant="outline">
                {mcq.correctCount}/{mcq.total} fully correct
              </Badge>
              {mcq.source && mcq.source !== 'seed' && (
                <Badge variant="outline">
                  {mcq.source === 'gemini'
                    ? 'AI-generated questions'
                    : 'Fallback question bank'}
                </Badge>
              )}
              {mcq.reason && mcq.reason !== 'SUBMITTED' && (
                <Badge
                  variant="outline"
                  className="border-amber-200 bg-amber-50 text-amber-800"
                >
                  {mcq.reason === 'TIME_UP'
                    ? 'Auto-submitted at time up'
                    : 'Ended for violations'}
                </Badge>
              )}
              {mcq.late && (
                <Badge
                  variant="outline"
                  className="border-red-200 bg-red-50 text-red-700"
                >
                  Late
                </Badge>
              )}
              {mcq.proctoring && (
                <Badge variant="outline">
                  <Shield className="mr-1 h-3 w-3" />
                  {mcq.proctoring.violations ?? 0} violations ·{' '}
                  {(mcq.proctoring.flags ?? 0) +
                    (mcq.proctoring.events?.filter(
                      event => event.type === 'PHONE_DETECTED'
                    ).length ?? 0)}{' '}
                  flags
                </Badge>
              )}
            </div>
            {showSections && (
              <div className="space-y-2">
                <h4 className="text-sm font-medium">By section</h4>
                {sections.map(([key, s]) => {
                  const pct =
                    s.total > 0 ? Math.round((s.correct / s.total) * 100) : 0;
                  return (
                    <div key={key} className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span>
                          {isMcqSection(key)
                            ? MCQ_SECTION_META[key].label
                            : key}
                        </span>
                        <span className="text-muted-foreground">
                          {s.correct}/{s.total}
                        </span>
                      </div>
                      <Progress value={pct} className="h-1.5" />
                    </div>
                  );
                })}
              </div>
            )}
            {skills.length > 0 && (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {skills.map(([skill, s]) => (
                  <div
                    key={skill}
                    className="flex items-center justify-between rounded-md border bg-muted/30 px-3 py-2 text-xs"
                  >
                    <span className="font-medium">{skill}</span>
                    <span className="text-muted-foreground">
                      {s.correct}/{s.total}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}

function TraitBar({ trait, value }: { trait: TraitKey; value: number }) {
  const meta = TRAITS[trait];
  return (
    <div className="space-y-1">
      <div className="flex justify-between text-xs">
        <span className={value < 50 ? 'font-medium' : 'text-muted-foreground'}>
          {meta.low}
        </span>
        <span className="text-muted-foreground">{meta.label}</span>
        <span className={value >= 50 ? 'font-medium' : 'text-muted-foreground'}>
          {meta.high}
        </span>
      </div>
      <div className="bg-muted relative h-2 rounded-full">
        <div className="bg-border absolute top-0 left-1/2 h-2 w-px" />
        <div
          className="bg-primary absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow"
          style={{ left: `${value}%` }}
          title={`${value}/100`}
        />
      </div>
    </div>
  );
}

function PersonalityCard({ report }: { report: PersonalityReport | null }) {
  const personality = TRAIT_KEYS.filter(k => TRAITS[k].group === 'personality');
  const values = TRAIT_KEYS.filter(k => TRAITS[k].group === 'values');
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Heart className="h-5 w-5" />
          Personality &amp; Work Values
        </CardTitle>
        <CardDescription>
          Self-reported work style. No right answers; not used to pass or fail.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        {!report ? (
          <p className="text-sm text-muted-foreground">Not taken yet.</p>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <Badge
                variant="outline"
                className={
                  report.quality.flags.length === 0
                    ? 'border-green-200 bg-green-50 text-green-700'
                    : 'border-amber-200 bg-amber-50 text-amber-800'
                }
              >
                {report.quality.flags.length === 0
                  ? 'Answers look genuine'
                  : 'Read with care'}
              </Badge>
              <Badge variant="outline">
                Consistency {report.quality.consistency}%
              </Badge>
              {report.durationSeconds !== null && (
                <Badge variant="outline">
                  <Clock className="mr-1 h-3 w-3" />
                  {Math.max(1, Math.round(report.durationSeconds / 60))} min
                </Badge>
              )}
            </div>
            {report.quality.flags.length > 0 && (
              <ul className="space-y-1 rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
                {report.quality.flags.map(flag => (
                  <li key={flag} className="flex items-start gap-1.5">
                    <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
                    {flag}
                  </li>
                ))}
              </ul>
            )}

            <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
              <div className="space-y-3">
                <h4 className="text-sm font-medium">Personality</h4>
                {personality.map(k => (
                  <TraitBar key={k} trait={k} value={report.traits[k]} />
                ))}
              </div>
              <div className="space-y-3">
                <h4 className="text-sm font-medium">Work values</h4>
                {values.map(k => (
                  <TraitBar key={k} trait={k} value={report.traits[k]} />
                ))}
              </div>
            </div>

            <Separator />

            {report.summarySource === 'pending' || !report.summary ? (
              <p className="text-sm text-muted-foreground">
                Writing the summary…
              </p>
            ) : (
              <div className="space-y-3 text-sm">
                <p>{report.summary}</p>
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  {report.strengths && report.strengths.length > 0 && (
                    <div>
                      <h4 className="mb-1 font-medium">
                        Where this style helps
                      </h4>
                      <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
                        {report.strengths.map(s => (
                          <li key={s}>{s}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {report.probe && report.probe.length > 0 && (
                    <div>
                      <h4 className="mb-1 font-medium">Ask in the interview</h4>
                      <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
                        {report.probe.map(p => (
                          <li key={p}>{p}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
