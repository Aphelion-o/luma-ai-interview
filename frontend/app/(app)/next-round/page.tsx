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
import { ROUND_META, type RoundType, roundPath } from '@/lib/rounds';

import { useRouter, useSearchParams } from 'next/navigation';

import { useQuery } from 'convex/react';
import { ArrowRight, CheckCircle, Home, Loader2 } from 'lucide-react';

const ROUND_TYPES = Object.keys(ROUND_META) as RoundType[];

// Pipeline resolver: shows the candidate's next round from their job's pipeline.
export default function NextRoundPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const candidateId = searchParams.get(
    'candidateId'
  ) as Id<'candidates'> | null;
  const afterParam = searchParams.get('after') as RoundType | null;
  const after =
    afterParam && ROUND_TYPES.includes(afterParam) ? afterParam : 'resume';

  const state = useQuery(
    api.rounds.getCandidateRounds,
    candidateId ? { candidateId, after } : 'skip'
  );

  if (!candidateId || state === null) {
    return (
      <Card className="mx-auto mt-16 w-full max-w-md text-center">
        <CardHeader>
          <CardTitle className="text-red-500">Candidate Not Found</CardTitle>
        </CardHeader>
        <CardContent>
          <Button onClick={() => router.push('/')}>Back to Home</Button>
        </CardContent>
      </Card>
    );
  }

  if (state === undefined) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin" />
      </div>
    );
  }

  const currentIndex = state.rounds.indexOf(after);

  return (
    <Card className="mx-auto mt-8 w-full max-w-2xl">
      <CardHeader className="text-center">
        <CardTitle className="text-2xl">
          {state.next ? 'Next Round' : 'All Rounds Complete'}
        </CardTitle>
        <CardDescription>
          {state.next
            ? `Up next: ${ROUND_META[state.next].label}`
            : 'Thank you. The hiring team will review your results and be in touch.'}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <ol className="space-y-2">
          {state.rounds.map((type, i) => {
            const done = i <= currentIndex;
            const isNext = type === state.next;
            return (
              <li
                key={type}
                className={`flex items-center gap-3 rounded-md border p-3 ${
                  isNext ? 'border-primary bg-primary/5' : ''
                }`}
              >
                <span className="bg-muted flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm font-medium">
                  {done ? (
                    <CheckCircle className="h-4 w-4 text-green-600" />
                  ) : (
                    i + 1
                  )}
                </span>
                <div className="flex-1">
                  <p className="font-medium">{ROUND_META[type].label}</p>
                  <p className="text-muted-foreground text-sm">
                    {ROUND_META[type].description}
                  </p>
                </div>
                {done && (
                  <span className="text-xs text-green-600">Completed</span>
                )}
              </li>
            );
          })}
        </ol>

        <div className="flex justify-center">
          {state.next ? (
            <Button
              size="lg"
              onClick={() => router.push(roundPath(state.next!, candidateId))}
            >
              Start {ROUND_META[state.next].label}
              <ArrowRight className="ml-2 h-4 w-4" />
            </Button>
          ) : (
            <Button variant="secondary" onClick={() => router.push('/')}>
              <Home className="mr-2 h-4 w-4" />
              Back to Home
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
