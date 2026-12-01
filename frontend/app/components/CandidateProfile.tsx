'use client';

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
  AlertTriangle,
  Award,
  Calendar,
  CheckCircle,
  Clock,
  Code,
  Mail,
  MessageSquare,
  Phone,
  Shield,
  User,
  XCircle,
} from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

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
  codingPassRate: number | null;
  codingSummaryText: string | null;
  proctoringLogs: {
    violations: number;
    durationSeconds: number;
    status: 'clean' | 'minor_issues' | 'major_issues';
  };
  interviewSummaryText: string | null;
  interviewTranscript: string | null;
  interviewDurationMinutes: number | null;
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
            <div className="flex items-center justify-between">
              <span className="font-medium">Coding Result</span>
              <span className="text-sm">
                {candidate.codingSummaryText ?? 'Not submitted yet'}
              </span>
            </div>

            {candidate.codingPassRate !== null && (
              <Progress value={candidate.codingPassRate} className="h-2" />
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
