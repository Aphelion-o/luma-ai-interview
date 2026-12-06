'use client';

import CandidateProfile, {
  type CodingReportData,
  type DashboardCandidate,
  type McqReportData,
} from '@/app/components/CandidateProfile';
import IntegrityProctoringSection, {
  type InterviewSummaryData,
  computeOverallProctoringStatus,
  safeJsonParse,
} from '@/components/recruiter/IntegrityProctoringSection';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { api } from '@/convex/_generated/api';
import { Doc } from '@/convex/_generated/dataModel';
import type { PersonalityReport } from '@/convex/assessmentData';
import {
  type CodingTimeComparison,
  getCodingTimeComparisons,
} from '@/lib/codingTime';
import { ROUND_META, type RoundType } from '@/lib/rounds';

import { useMemo, useState } from 'react';

import Link from 'next/link';

import { useQuery } from 'convex/react';
import {
  Briefcase,
  Clock,
  FilePlus2,
  Search,
  Settings2,
  TrendingUp,
  Users,
} from 'lucide-react';

interface ParsedResumeSummary {
  summary?: string;
  skills?: string[];
  reasoning?: string;
}

interface MappedCandidate {
  profile: DashboardCandidate;
  codingReport: CodingReportData | null;
  interviewSummary: InterviewSummaryData | null;
}

const DEFAULT_ROUNDS: { type: RoundType }[] = [
  { type: 'resume' },
  { type: 'coding' },
  { type: 'interview' },
];

function mapCandidate(
  candidate: Doc<'candidates'>,
  jobMap: Map<string, Doc<'jobs'>>,
  codingTimeComparison: CodingTimeComparison | null
): MappedCandidate {
  const resumeSummary = safeJsonParse<ParsedResumeSummary>(
    candidate.resumeSummary
  );
  const codingReport = safeJsonParse<CodingReportData>(candidate.codingReport);
  const interviewSummary = safeJsonParse<InterviewSummaryData>(
    candidate.interviewSummary
  );
  const job = jobMap.get(candidate.jobId);
  const mcq = safeJsonParse<McqReportData>(candidate.mcqReport);
  const personality = safeJsonParse<PersonalityReport>(
    candidate.personalityReport
  );
  const rounds = (candidate.rounds ?? job?.rounds ?? DEFAULT_ROUNDS).map(
    r => r.type
  );

  const testCases = Array.isArray(codingReport?.testCases)
    ? codingReport.testCases
    : [];
  const passedTests = testCases.filter(tc => tc.status === 'passed').length;
  const grading = codingReport?.grading ?? null;

  let codingPassRate: number | null = null;
  let codingSummaryText: string | null = null;

  if (codingReport) {
    const lang = codingReport.language ?? 'N/A';
    if (grading?.source === 'server') {
      const passed = grading.passed ?? passedTests;
      const total = grading.total ?? testCases.length;
      codingPassRate =
        typeof grading.score === 'number'
          ? grading.score
          : total > 0
            ? Math.round((passed / total) * 100)
            : null;
      const hiddenSummary =
        typeof grading.hiddenTotal === 'number' && grading.hiddenTotal > 0
          ? ` (hidden ${grading.hiddenPassed ?? 0}/${grading.hiddenTotal})`
          : '';
      codingSummaryText = `${passed}/${total} tests passed${hiddenSummary} · ${lang}`;
    } else if (grading?.source === 'unavailable') {
      codingSummaryText =
        testCases.length > 0
          ? `${passedTests}/${testCases.length} sample tests · ${lang}`
          : `Submitted · ${lang}`;
    } else if (testCases.length > 0) {
      codingPassRate = Math.round((passedTests / testCases.length) * 100);
      codingSummaryText = `${passedTests}/${testCases.length} tests passed · ${lang}`;
    }
  }

  const { status: proctoringStatus, totalIssues } =
    computeOverallProctoringStatus(
      codingReport,
      interviewSummary,
      mcq?.proctoring
    );

  let status: DashboardCandidate['status'] = 'pending';
  if (codingReport?.reason === 'VIOLATIONS') {
    status = 'rejected';
  } else if (interviewSummary?.summary) {
    status = 'interviewed';
  } else if (codingReport) {
    status = 'coding_completed';
  }

  return {
    profile: {
      id: candidate._id,
      name: candidate.name,
      email: candidate.email,
      phone: candidate.phone,
      position: job?.title ?? 'Unknown Position',
      skills: resumeSummary?.skills ?? [],
      resumeScore: candidate.resumeScore ?? null,
      resumeSummaryText: resumeSummary?.summary ?? null,
      resumeReasoning: resumeSummary?.reasoning ?? null,
      hasCodingReport: codingReport !== null,
      codingPassRate,
      codingSummaryText,
      codingGrading: grading,
      codingTestCases: testCases,
      codingTimeComparison,
      proctoringLogs: {
        violations: totalIssues,
        durationSeconds: codingReport?.duration ?? 0,
        status: proctoringStatus,
      },
      interviewSummaryText: interviewSummary?.summary ?? null,
      interviewTranscript: interviewSummary?.transcript ?? null,
      interviewDurationMinutes: interviewSummary?.duration ?? null,
      rounds,
      mcq,
      personality,
      appliedDate: new Date(candidate._creationTime).toISOString(),
      status,
    },
    codingReport,
    interviewSummary,
  };
}

export default function RecruiterDashboard() {
  const rawCandidates = useQuery(api.resume.getCandidates);
  const jobs = useQuery(api.resume.getJobs);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCandidateId, setSelectedCandidateId] = useState<string | null>(
    null
  );

  const candidates = useMemo(() => {
    if (!rawCandidates) return [];
    const jobMap = new Map<string, Doc<'jobs'>>();
    for (const job of jobs ?? []) {
      jobMap.set(job._id, job);
    }
    const codingTimeComparisons = getCodingTimeComparisons(rawCandidates);
    return rawCandidates.map(c =>
      mapCandidate(c, jobMap, codingTimeComparisons.get(c._id) ?? null)
    );
  }, [rawCandidates, jobs]);

  const filteredCandidates = candidates.filter(
    ({ profile }) =>
      profile.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      profile.position.toLowerCase().includes(searchTerm.toLowerCase()) ||
      profile.skills.some(skill =>
        skill.toLowerCase().includes(searchTerm.toLowerCase())
      )
  );

  const selectedCandidate =
    candidates.find(c => c.profile.id === selectedCandidateId) ??
    filteredCandidates[0] ??
    null;

  const stats = {
    totalCandidates: candidates.length,
    interviewed: candidates.filter(c => c.profile.status === 'interviewed')
      .length,
    codingCompleted: candidates.filter(
      c => c.profile.status === 'coding_completed'
    ).length,
    pending: candidates.filter(c => c.profile.status === 'pending').length,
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

  if (rawCandidates === undefined || jobs === undefined) {
    return (
      <div className="flex h-64 items-center justify-center">
        <div className="text-center">
          <div className="border-primary mx-auto h-12 w-12 animate-spin rounded-full border-b-2"></div>
          <p className="text-muted-foreground mt-4">Loading candidates...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">
            Recruiter Dashboard
          </h1>
          <p className="text-muted-foreground">
            Live candidate pipeline across resume screening, coding, and AI
            interviews
          </p>
        </div>
        <Link href="/recruiter/jobs/create">
          <Button>
            <FilePlus2 className="mr-2 h-4 w-4" />
            Create Job Opening
          </Button>
        </Link>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              Total Candidates
            </CardTitle>
            <Users className="text-muted-foreground h-4 w-4" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats.totalCandidates}</div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Interviewed</CardTitle>
            <Briefcase className="text-muted-foreground h-4 w-4" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats.interviewed}</div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              Coding Completed
            </CardTitle>
            <TrendingUp className="text-muted-foreground h-4 w-4" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats.codingCompleted}</div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">In Screening</CardTitle>
            <Clock className="text-muted-foreground h-4 w-4" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats.pending}</div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Jobs & interview rounds</CardTitle>
          <CardDescription>
            The rounds each job&apos;s candidates go through, in order.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {jobs.map(job => (
            <div
              key={job._id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3"
            >
              <div className="space-y-1.5">
                <p className="font-medium">{job.title}</p>
                <div className="flex flex-wrap items-center gap-1.5">
                  {(job.rounds ?? DEFAULT_ROUNDS).map((r, i) => (
                    <Badge key={r.type} variant="secondary">
                      {i + 1}. {ROUND_META[r.type].label}
                    </Badge>
                  ))}
                  {!job.rounds && (
                    <span className="text-muted-foreground text-xs">
                      (default)
                    </span>
                  )}
                </div>
              </div>
              <Link href={`/recruiter/jobs/${job._id}/rounds`}>
                <Button variant="outline" size="sm">
                  <Settings2 className="mr-2 h-4 w-4" />
                  Configure rounds
                </Button>
              </Link>
            </div>
          ))}
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-1">
          <Card>
            <CardHeader>
              <CardTitle>Candidates</CardTitle>
              <CardDescription>
                {jobs.length} active job{' '}
                {jobs.length === 1 ? 'opening' : 'openings'}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                <div className="relative">
                  <Search className="text-muted-foreground absolute top-3 left-3 h-4 w-4" />
                  <Input
                    placeholder="Search candidates..."
                    value={searchTerm}
                    onChange={e => setSearchTerm(e.target.value)}
                    className="pl-10"
                  />
                </div>

                <div className="max-h-96 space-y-2 overflow-y-auto">
                  {filteredCandidates.length === 0 ? (
                    <p className="text-muted-foreground py-8 text-center text-sm">
                      No candidates found.
                    </p>
                  ) : (
                    filteredCandidates.map(({ profile: candidate }) => (
                      <div
                        key={candidate.id}
                        onClick={() => setSelectedCandidateId(candidate.id)}
                        className={`cursor-pointer rounded-lg border p-3 transition-colors ${
                          selectedCandidate?.profile.id === candidate.id
                            ? 'border-primary bg-primary/5'
                            : 'hover:bg-muted/50'
                        }`}
                      >
                        <div className="flex items-start justify-between">
                          <div className="flex-1">
                            <h4 className="font-medium">{candidate.name}</h4>
                            <p className="text-muted-foreground text-sm">
                              {candidate.position}
                            </p>
                            <div className="mt-1 flex flex-wrap items-center gap-2">
                              <Badge
                                className={getStatusColor(candidate.status)}
                              >
                                {candidate.status.replace('_', ' ')}
                              </Badge>
                              <span className="text-muted-foreground text-xs">
                                Resume:{' '}
                                {candidate.resumeScore !== null
                                  ? `${candidate.resumeScore}%`
                                  : 'Pending'}
                              </span>
                              {candidate.mcq && (
                                <span className="text-muted-foreground text-xs">
                                  MCQ: {candidate.mcq.score}%
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        <div className="lg:col-span-2">
          {selectedCandidate ? (
            <div className="space-y-6">
              <CandidateProfile candidate={selectedCandidate.profile} />
              <IntegrityProctoringSection
                codingReport={selectedCandidate.codingReport}
                interviewSummary={selectedCandidate.interviewSummary}
                mcqProctoring={selectedCandidate.profile.mcq?.proctoring}
              />
            </div>
          ) : (
            <Card className="h-full">
              <CardContent className="flex h-64 items-center justify-center">
                <div className="text-center">
                  <Users className="text-muted-foreground mx-auto mb-4 h-12 w-12" />
                  <p className="text-muted-foreground">
                    Select a candidate to view their profile
                  </p>
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
