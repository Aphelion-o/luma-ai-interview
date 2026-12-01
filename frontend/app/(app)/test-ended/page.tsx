'use client';

import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { api } from '@/convex/_generated/api';
import { Id } from '@/convex/_generated/dataModel';

import React from 'react';

import { useRouter, useSearchParams } from 'next/navigation';

import { useQuery } from 'convex/react';
import {
  CheckCircle,
  Clock,
  FileText,
  Home,
  Loader2,
  Mic,
  XCircle,
} from 'lucide-react';

// Simplified report structure for the frontend
interface CodingReport {
  completedAt: number;
  duration: number;
  reason: 'SUBMITTED' | 'TIME_UP' | 'VIOLATIONS' | 'SYSTEM_ERROR';
  testCases: {
    name: string;
    status: 'passed' | 'failed' | 'pending';
  }[];
  warningCount: number;
}

const TestEndedPage: React.FC = () => {
  const router = useRouter();
  const searchParams = useSearchParams();
  const candidateId = searchParams.get(
    'candidateId'
  ) as Id<'candidates'> | null;
  const status = searchParams.get('status') as CodingReport['reason'] | null;

  const candidate = useQuery(
    api.resume.get,
    candidateId ? { id: candidateId } : 'skip'
  );

  let report: CodingReport | null = null;
  if (candidate?.codingReport) {
    try {
      report = JSON.parse(candidate.codingReport) as CodingReport;
    } catch (error) {
      console.error('Failed to parse codingReport:', error);
    }
  }

  const getStatusInfo = (reason: CodingReport['reason'] | null) => {
    switch (reason) {
      case 'SUBMITTED':
        return {
          title: 'Assessment Completed',
          subtitle: 'Your coding assessment has been submitted successfully.',
          icon: CheckCircle,
          variant: 'success' as const,
        };
      case 'TIME_UP':
        return {
          title: 'Time Limit Reached',
          subtitle:
            'Your assessment was automatically submitted as the time expired.',
          icon: Clock,
          variant: 'warning' as const,
        };
      case 'VIOLATIONS':
        return {
          title: 'Assessment Terminated',
          subtitle: 'The assessment was terminated due to policy violations.',
          icon: XCircle,
          variant: 'destructive' as const,
        };
      default:
        return {
          title: 'Assessment Ended',
          subtitle: 'Your assessment session has concluded.',
          icon: FileText,
          variant: 'secondary' as const,
        };
    }
  };

  const handleNextStep = () => {
    if (!candidateId) return;
    router.push(`/interview?candidateId=${candidateId}`);
  };

  if (candidate === undefined) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950">
        <Loader2 className="h-8 w-8 animate-spin text-blue-400" />
      </div>
    );
  }

  if (candidate === null || !report) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950 p-4">
        <Card className="max-w-md border-slate-800 bg-slate-900 text-center">
          <CardHeader>
            <CardTitle className="flex items-center justify-center gap-2 text-red-400">
              <XCircle className="h-5 w-5" />
              Error Loading Report
            </CardTitle>
            <CardDescription>
              Could not load the assessment report. Please return to the home
              page.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button onClick={() => router.push('/')} className="w-full">
              <Home className="mr-2 h-4 w-4" />
              Return to Home
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const statusInfo = getStatusInfo(status);
  const StatusIcon = statusInfo.icon;
  const passedTestCases = report.testCases.filter(
    tc => tc.status === 'passed'
  ).length;
  const totalTestCases = report.testCases.length;

  const getVariantClasses = (variant: string) => {
    switch (variant) {
      case 'success':
        return 'text-green-400 bg-green-400/10 border-green-400/20';
      case 'warning':
        return 'text-yellow-400 bg-yellow-400/10 border-yellow-400/20';
      case 'destructive':
        return 'text-red-400 bg-red-400/10 border-red-400/20';
      default:
        return 'text-slate-400 bg-slate-400/10 border-slate-400/20';
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-950 p-4">
      <div className="mx-auto w-full max-w-4xl">
        <Card
          className={`mb-8 ${getVariantClasses(statusInfo.variant)} border-2`}
        >
          <CardContent className="pt-8 pb-6 text-center">
            <StatusIcon className="mx-auto mb-4 h-16 w-16" />
            <h1 className="mb-2 text-3xl font-bold">{statusInfo.title}</h1>
            <p className="mb-4 text-lg opacity-80">{statusInfo.subtitle}</p>
          </CardContent>
        </Card>

        <Card className="border-slate-800 bg-slate-900">
          <CardHeader>
            <CardTitle className="text-white">Assessment Summary</CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-6 md:grid-cols-3">
            <div className="rounded-lg bg-slate-800 p-4 text-center">
              <div className="text-3xl font-bold text-white">
                {totalTestCases}
              </div>
              <div className="text-sm text-slate-400">Total Test Cases</div>
            </div>
            <div className="rounded-lg bg-green-800/50 p-4 text-center">
              <div className="text-3xl font-bold text-green-400">
                {passedTestCases}
              </div>
              <div className="text-sm text-green-400/80">Passed</div>
            </div>
            <div className="rounded-lg bg-red-800/50 p-4 text-center">
              <div className="text-3xl font-bold text-red-400">
                {totalTestCases - passedTestCases}
              </div>
              <div className="text-sm text-red-400/80">Failed</div>
            </div>
          </CardContent>
        </Card>

        {status !== 'VIOLATIONS' && (
          <div className="mt-8 text-center">
            <p className="mb-4 text-slate-300">
              Congratulations on completing the coding assessment. The final
              step is a short, automated interview.
            </p>
            <Button
              onClick={handleNextStep}
              size="lg"
              className="bg-blue-600 hover:bg-blue-700"
            >
              <Mic className="mr-2 h-5 w-5" />
              Proceed to Interview
            </Button>
          </div>
        )}

        {status === 'VIOLATIONS' && (
          <div className="mt-8 text-center">
            <p className="mb-4 text-red-400">
              Unfortunately, due to policy violations, you cannot proceed to the
              interview stage.
            </p>
            <Button onClick={() => router.push('/')} variant="secondary">
              <Home className="mr-2 h-5 w-5" />
              Return to Home
            </Button>
          </div>
        )}
      </div>
    </div>
  );
};

export default TestEndedPage;
