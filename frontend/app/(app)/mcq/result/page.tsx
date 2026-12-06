'use client';

import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { api } from '@/convex/_generated/api';
import { Id } from '@/convex/_generated/dataModel';
import { nextRoundPath } from '@/lib/rounds';

import { useRouter, useSearchParams } from 'next/navigation';

import { useQuery } from 'convex/react';
import {
  ArrowRight,
  CheckCircle,
  Clock,
  Home,
  Loader2,
  XCircle,
} from 'lucide-react';

export default function McqResultPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const candidateId = searchParams.get(
    'candidateId'
  ) as Id<'candidates'> | null;
  const status = searchParams.get('status');

  const attempt = useQuery(
    api.mcq.getAttempt,
    candidateId ? { candidateId } : 'skip'
  );

  if (attempt === undefined) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950">
        <Loader2 className="h-8 w-8 animate-spin text-blue-400" />
      </div>
    );
  }

  const result = attempt?.result;
  if (!candidateId || !result) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950 p-4 text-slate-300">
        No submitted MCQ round found for this candidate.
      </div>
    );
  }

  const terminated = status === 'VIOLATIONS';
  const canContinue = result.passed && !terminated;

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-950 p-4">
      <Card className="w-full max-w-xl border-slate-800 bg-slate-900 text-slate-100">
        <CardContent className="space-y-6 pt-8 text-center">
          {terminated ? (
            <XCircle className="mx-auto h-16 w-16 text-red-400" />
          ) : status === 'TIME_UP' ? (
            <Clock className="mx-auto h-16 w-16 text-yellow-400" />
          ) : (
            <CheckCircle className="mx-auto h-16 w-16 text-green-400" />
          )}
          <div>
            <h1 className="text-2xl font-bold">
              {terminated
                ? 'Assessment Terminated'
                : status === 'TIME_UP'
                  ? 'Time Up: Answers Submitted'
                  : 'MCQ Round Submitted'}
            </h1>
            <p className="mt-1 text-slate-400">
              Graded on the server. Your result has been sent to the hiring
              team.
            </p>
          </div>

          <div className="space-y-2 rounded-lg bg-slate-800/70 p-4">
            <div className="flex items-center justify-between">
              <span className="text-slate-300">Score</span>
              <span className="text-2xl font-bold">{result.score}/100</span>
            </div>
            <Progress value={result.score} className="h-2" />
            <p className="text-left text-sm text-slate-400">
              {result.correctCount} of {result.total} fully correct · pass mark{' '}
              {attempt.settings.passMark}
            </p>
          </div>

          {canContinue ? (
            <Button
              size="lg"
              className="bg-blue-600 hover:bg-blue-700"
              onClick={() => router.push(nextRoundPath('mcq', candidateId))}
            >
              Continue
              <ArrowRight className="ml-2 h-4 w-4" />
            </Button>
          ) : (
            <div className="space-y-4">
              <p className="text-sm text-slate-400">
                {terminated
                  ? 'Due to policy violations you cannot continue to the next round.'
                  : 'This score is below the pass mark for this role, so the process ends here. Thank you for your time.'}
              </p>
              <Button variant="secondary" onClick={() => router.push('/')}>
                <Home className="mr-2 h-4 w-4" />
                Return to Home
              </Button>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
