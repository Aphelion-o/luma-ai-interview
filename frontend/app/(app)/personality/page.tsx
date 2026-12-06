'use client';

import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { api } from '@/convex/_generated/api';
import { Id } from '@/convex/_generated/dataModel';
import { LIKERT, PERSONALITY_ITEMS } from '@/convex/assessmentData';
import { nextRoundPath } from '@/lib/rounds';

import { useEffect, useRef, useState } from 'react';

import { useRouter, useSearchParams } from 'next/navigation';

import { useMutation, useQuery } from 'convex/react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle,
  Heart,
  Loader2,
  Send,
} from 'lucide-react';
import { toast } from 'sonner';

const PAGE_SIZE = 6;
const PAGES = Math.ceil(PERSONALITY_ITEMS.length / PAGE_SIZE);

function storageKey(candidateId: string) {
  return `personality-answers:${candidateId}`;
}

function loadAnswers(candidateId: string): (number | null)[] {
  const empty = PERSONALITY_ITEMS.map(() => null);
  try {
    const saved = JSON.parse(
      sessionStorage.getItem(storageKey(candidateId)) ?? 'null'
    );
    return Array.isArray(saved) && saved.length === empty.length
      ? saved
      : empty;
  } catch {
    return empty;
  }
}

export default function PersonalityPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const candidateId = searchParams.get(
    'candidateId'
  ) as Id<'candidates'> | null;

  const state = useQuery(
    api.personality.getState,
    candidateId ? { candidateId } : 'skip'
  );
  const begin = useMutation(api.personality.begin);
  const submit = useMutation(api.personality.submit);

  const [started, setStarted] = useState(false);
  const [page, setPage] = useState(0);
  const [answers, setAnswers] = useState<(number | null)[]>(() =>
    PERSONALITY_ITEMS.map(() => null)
  );
  const [submitting, setSubmitting] = useState(false);
  const topRef = useRef<HTMLDivElement>(null);

  // Keep answers across reloads once the questionnaire has started.
  useEffect(() => {
    if (!candidateId || !started) return;
    try {
      sessionStorage.setItem(storageKey(candidateId), JSON.stringify(answers));
    } catch {
      // Storage can be unavailable (private mode); answers still live in state.
    }
  }, [answers, candidateId, started]);

  if (!candidateId || state === null) {
    return (
      <Card className="mx-auto mt-16 w-full max-w-md text-center">
        <CardHeader>
          <CardTitle className="text-red-500">Candidate Not Found</CardTitle>
        </CardHeader>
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

  if (state.submitted) {
    return (
      <Card className="mx-auto mt-16 w-full max-w-md text-center">
        <CardContent className="space-y-4 pt-8">
          <CheckCircle className="mx-auto h-12 w-12 text-green-600" />
          <p className="font-medium">You have already completed this round.</p>
          <Button
            onClick={() =>
              router.push(nextRoundPath('personality', candidateId))
            }
          >
            Continue
            <ArrowRight className="ml-2 h-4 w-4" />
          </Button>
        </CardContent>
      </Card>
    );
  }

  const answeredCount = answers.filter(a => a !== null).length;
  const pageItems = PERSONALITY_ITEMS.slice(
    page * PAGE_SIZE,
    (page + 1) * PAGE_SIZE
  );
  const pageComplete = pageItems.every(
    (_, i) => answers[page * PAGE_SIZE + i] !== null
  );
  const isLastPage = page === PAGES - 1;

  const handleStart = async () => {
    setAnswers(loadAnswers(candidateId));
    setStarted(true);
    try {
      await begin({ candidateId });
    } catch (error) {
      console.error('Failed to record start time:', error);
    }
  };

  const goTo = (next: number) => {
    setPage(next);
    topRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleSubmit = async () => {
    if (answers.some(a => a === null)) {
      toast.error('Please answer every statement before submitting.');
      return;
    }
    setSubmitting(true);
    try {
      await submit({ candidateId, answers: answers as number[] });
      try {
        sessionStorage.removeItem(storageKey(candidateId));
      } catch {
        // Ignore storage errors.
      }
      router.push(nextRoundPath('personality', candidateId));
    } catch (error) {
      console.error('Personality submit failed:', error);
      toast.error('Could not submit your answers. Please try again.');
      setSubmitting(false);
    }
  };

  if (!started) {
    return (
      <Card className="mx-auto mt-8 w-full max-w-2xl">
        <CardHeader>
          <div className="bg-primary/10 text-primary mb-2 flex h-10 w-10 items-center justify-center rounded-full">
            <Heart className="h-5 w-5" />
          </div>
          <CardTitle className="text-2xl">
            How you like to work, {state.firstName}
          </CardTitle>
          <CardDescription>
            {state.jobTitle
              ? `Part of your application for ${state.jobTitle}.`
              : 'Part of your application.'}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4 text-sm">
          <ul className="text-muted-foreground list-disc space-y-1.5 pl-5">
            <li>
              {PERSONALITY_ITEMS.length} short statements. Say how much each one
              sounds like you.
            </li>
            <li>
              There are no right or wrong answers, and no timer. It takes about
              5 minutes.
            </li>
            <li>
              Go with your first reaction. Describe how you usually are, not how
              you would like to be.
            </li>
            <li>
              This helps the hiring team understand your work style. It is not
              used to pass or fail you.
            </li>
          </ul>
          <Button size="lg" className="w-full sm:w-auto" onClick={handleStart}>
            Start
            <ArrowRight className="ml-2 h-4 w-4" />
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <div ref={topRef} className="mx-auto mt-4 w-full max-w-2xl space-y-4">
      <div className="space-y-2">
        <div className="text-muted-foreground flex justify-between text-sm">
          <span>
            Page {page + 1} of {PAGES}
          </span>
          <span>
            {answeredCount} of {PERSONALITY_ITEMS.length} answered
          </span>
        </div>
        <Progress
          value={(answeredCount / PERSONALITY_ITEMS.length) * 100}
          className="h-2"
        />
      </div>

      {pageItems.map((item, i) => {
        const index = page * PAGE_SIZE + i;
        const value = answers[index];
        return (
          <Card key={item.id}>
            <CardContent className="space-y-3 pt-5">
              <p className="font-medium" id={`stmt-${item.id}`}>
                {item.text}
              </p>
              <div
                role="radiogroup"
                aria-labelledby={`stmt-${item.id}`}
                className="grid grid-cols-5 gap-1.5"
              >
                {LIKERT.map((label, j) => {
                  const selected = value === j + 1;
                  return (
                    <button
                      key={label}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() =>
                        setAnswers(prev =>
                          prev.map((a, k) => (k === index ? j + 1 : a))
                        )
                      }
                      className={`min-h-12 rounded-md border px-1 py-2 text-[11px] leading-tight transition-colors sm:text-xs ${
                        selected
                          ? 'border-primary bg-primary text-primary-foreground'
                          : 'hover:bg-muted'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </CardContent>
          </Card>
        );
      })}

      <div className="flex justify-between pb-8">
        <Button
          variant="secondary"
          disabled={page === 0}
          onClick={() => goTo(page - 1)}
        >
          <ArrowLeft className="mr-1 h-4 w-4" />
          Back
        </Button>
        {isLastPage ? (
          <Button onClick={handleSubmit} disabled={!pageComplete || submitting}>
            {submitting ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <Send className="mr-2 h-4 w-4" />
            )}
            Submit
          </Button>
        ) : (
          <Button disabled={!pageComplete} onClick={() => goTo(page + 1)}>
            Next
            <ArrowRight className="ml-1 h-4 w-4" />
          </Button>
        )}
      </div>
    </div>
  );
}
