'use client';

import CameraComponent from '@/app/components/CameraComponent';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { api } from '@/convex/_generated/api';
import { Id } from '@/convex/_generated/dataModel';
import { MCQ_SECTION_META } from '@/convex/assessmentData';

import React, { useCallback, useEffect, useRef, useState } from 'react';

import { useRouter, useSearchParams } from 'next/navigation';

import { useMutation, useQuery } from 'convex/react';
import {
  AlertTriangle,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Clock,
  ListChecks,
  Loader2,
  Send,
  Sparkles,
} from 'lucide-react';
import { toast } from 'sonner';

type EndReason = 'SUBMITTED' | 'TIME_UP' | 'VIOLATIONS';
type Severity = 'flag' | 'violation';

interface ProctorEvent {
  type: string;
  timestamp: number;
  severity: Severity;
  details?: string;
}

const MAX_WARNINGS = 5;

const formatTime = (seconds: number) => {
  const s = Math.max(0, seconds);
  return `${Math.floor(s / 60)
    .toString()
    .padStart(2, '0')}:${(s % 60).toString().padStart(2, '0')}`;
};

const storageKey = (candidateId: string) => `mcq-answers:${candidateId}`;

// Answers saved in this browser, so a refresh doesn't lose them.
const readSavedAnswers = (candidateId: string | null): number[][] => {
  if (!candidateId) return [];
  try {
    const saved = JSON.parse(
      localStorage.getItem(storageKey(candidateId)) ?? '[]'
    ) as unknown;
    return Array.isArray(saved)
      ? saved.map(a => (Array.isArray(a) ? (a as number[]) : []))
      : [];
  } catch {
    return [];
  }
};

const McqAssessmentPage: React.FC = () => {
  const router = useRouter();
  const searchParams = useSearchParams();
  const candidateId = searchParams.get(
    'candidateId'
  ) as Id<'candidates'> | null;

  const attempt = useQuery(
    api.mcq.getAttempt,
    candidateId ? { candidateId } : 'skip'
  );
  const prepare = useMutation(api.mcq.prepare);
  const begin = useMutation(api.mcq.begin);
  const submit = useMutation(api.mcq.submit);

  const [session, setSession] = useState<{
    startedAt: number;
    timeLimitSeconds: number;
    clockOffset: number;
  } | null>(null);
  const [current, setCurrent] = useState(0);
  const [answers, setAnswers] = useState<number[][]>(() =>
    readSavedAnswers(candidateId)
  );
  const [remaining, setRemaining] = useState<number | null>(null);
  const [isLocked, setIsLocked] = useState(false);
  const [warningCount, setWarningCount] = useState(0);
  const [flagCount, setFlagCount] = useState(0);

  const stateRef = useRef({
    isLocked: false,
    answers,
    events: [] as ProctorEvent[],
    warningCount: 0,
    flagCount: 0,
  });

  // Create the attempt if the candidate came here directly.
  useEffect(() => {
    if (candidateId && attempt === null) {
      prepare({ candidateId }).catch(error => {
        console.error('Failed to prepare MCQ round:', error);
        toast.error('This job has no MCQ round.');
      });
    }
  }, [candidateId, attempt, prepare]);

  const isReady = attempt?.status === 'ready';
  const isSubmitted = attempt?.status === 'submitted';

  // Start (or resume) the server clock once questions exist.
  useEffect(() => {
    if (!candidateId || !isReady || session) return;
    begin({ candidateId })
      .then(res =>
        setSession({
          startedAt: res.startedAt,
          timeLimitSeconds: res.timeLimitSeconds,
          clockOffset: res.serverNow - Date.now(),
        })
      )
      .catch(error => console.error('Failed to start MCQ:', error));
  }, [candidateId, isReady, session, begin]);

  const endAssessment = useCallback(
    async (reason: EndReason) => {
      if (stateRef.current.isLocked || !candidateId) return;
      stateRef.current.isLocked = true;
      setIsLocked(true);
      try {
        await submit({
          candidateId,
          answers: stateRef.current.answers,
          reason,
          proctoring: JSON.stringify({
            violations: stateRef.current.warningCount,
            flags: stateRef.current.flagCount,
            events: stateRef.current.events,
          }),
        });
        try {
          localStorage.removeItem(storageKey(candidateId));
        } catch {
          // Storage can be unavailable; nothing to clean up then.
        }
        if (document.fullscreenElement) {
          await document.exitFullscreen().catch(() => undefined);
        }
        router.push(`/mcq/result?candidateId=${candidateId}&status=${reason}`);
      } catch (error) {
        console.error('Failed to submit MCQ:', error);
        toast.error('Submission failed. Please try again.');
        stateRef.current.isLocked = false;
        setIsLocked(false);
      }
    },
    [candidateId, submit, router]
  );

  // Already submitted (e.g. back button): go to the result page.
  useEffect(() => {
    if (isSubmitted && candidateId && !stateRef.current.isLocked) {
      router.replace(`/mcq/result?candidateId=${candidateId}`);
    }
  }, [isSubmitted, candidateId, router]);

  useEffect(() => {
    if (!session || isLocked) return;
    const tick = () => {
      const elapsed = Math.floor(
        (Date.now() + session.clockOffset - session.startedAt) / 1000
      );
      const left = session.timeLimitSeconds - elapsed;
      setRemaining(left);
      if (left <= 0) {
        clearInterval(interval);
        void endAssessment('TIME_UP');
      }
    };
    const interval = setInterval(tick, 1000);
    tick();
    return () => clearInterval(interval);
  }, [session, isLocked, endAssessment]);

  const logEvent = useCallback(
    (type: string, severity: Severity, message: string, details?: string) => {
      if (stateRef.current.isLocked) return;
      stateRef.current.events.push({
        type,
        severity,
        details,
        timestamp: Date.now(),
      });
      if (severity === 'flag') {
        stateRef.current.flagCount += 1;
        setFlagCount(stateRef.current.flagCount);
        toast.warning(message);
        return;
      }
      const count = stateRef.current.warningCount + 1;
      stateRef.current.warningCount = count;
      setWarningCount(count);
      toast.error(`${message} (Violation ${count}/${MAX_WARNINGS})`);
      if (count >= MAX_WARNINGS) void endAssessment('VIOLATIONS');
    },
    [endAssessment]
  );

  const handleCheatingDetected = useCallback(
    (event: string) => {
      if (event === 'PHONE_DETECTED') {
        if (!stateRef.current.isLocked) {
          stateRef.current.events.push({
            type: 'PHONE_DETECTED',
            severity: 'flag',
            details: event,
            timestamp: Date.now(),
          });
        }
      } else if (event === 'MULTIPLE_FACES') {
        logEvent(
          'CAMERA_VIOLATION',
          'violation',
          'Multiple faces detected.',
          event
        );
      } else if (event === 'NO_FACE_DETECTED') {
        logEvent('CAMERA_VIOLATION', 'violation', 'No face detected.', event);
      } else {
        logEvent(
          'CAMERA_VIOLATION',
          'flag',
          'Please look at the screen.',
          event
        );
      }
    },
    [logEvent]
  );

  const suppressFocusLossRef = useRef(false);

  // Same browser checks as the coding round: tab switch, focus, fullscreen, clipboard.
  useEffect(() => {
    if (!session || isLocked) return;
    let isAway = false;
    const leave = (type: 'TAB_SWITCH' | 'WINDOW_BLUR') => {
      if (isAway || suppressFocusLossRef.current) return;
      isAway = true;
      if (type === 'TAB_SWITCH') {
        logEvent(type, 'violation', 'Tab switching is not allowed.');
      } else {
        logEvent(type, 'flag', 'Please keep focus on the assessment window.');
      }
    };
    const onVisibility = () => {
      if (document.hidden) leave('TAB_SWITCH');
      else isAway = false;
    };
    const onBlur = () => leave('WINDOW_BLUR');
    const onFocus = () => {
      isAway = false;
    };
    const onFullscreen = () => {
      if (!document.fullscreenElement) {
        logEvent(
          'FULLSCREEN_EXIT',
          'violation',
          'Please stay in fullscreen mode.'
        );
      }
    };
    const blockClipboard = (e: Event) => {
      e.preventDefault();
      logEvent(
        e.type === 'paste' ? 'PASTE_BLOCKED' : 'COPY_BLOCKED',
        'flag',
        'Copy and paste are disabled during the assessment.'
      );
    };
    const clipboardEvents = ['copy', 'cut', 'paste'] as const;
    clipboardEvents.forEach(t =>
      document.addEventListener(t, blockClipboard, true)
    );
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('blur', onBlur);
    window.addEventListener('focus', onFocus);
    document.addEventListener('fullscreenchange', onFullscreen);
    return () => {
      clipboardEvents.forEach(t =>
        document.removeEventListener(t, blockClipboard, true)
      );
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('fullscreenchange', onFullscreen);
    };
  }, [session, isLocked, logEvent]);

  const toggleOption = (questionIndex: number, optionIndex: number) => {
    if (isLocked || !attempt) return;
    const question = attempt.questions[questionIndex];
    const picked = answers[questionIndex] ?? [];
    const nextPicked = question.multi
      ? picked.includes(optionIndex)
        ? picked.filter(i => i !== optionIndex)
        : [...picked, optionIndex].sort()
      : [optionIndex];
    const next = attempt.questions.map((_, i) =>
      i === questionIndex ? nextPicked : (answers[i] ?? [])
    );
    stateRef.current.answers = next;
    setAnswers(next);
    try {
      localStorage.setItem(storageKey(candidateId!), JSON.stringify(next));
    } catch {
      // Answers still live in memory if storage is blocked.
    }
  };

  const handleSubmit = () => {
    if (isLocked) return;
    const unanswered =
      (attempt?.questions.length ?? 0) - answers.filter(a => a?.length).length;
    suppressFocusLossRef.current = true;
    const confirmed = window.confirm(
      unanswered > 0
        ? `You have ${unanswered} unanswered question(s). Submit anyway?`
        : 'Submit your answers? You cannot change them afterwards.'
    );
    setTimeout(() => {
      suppressFocusLossRef.current = false;
    }, 200);
    if (confirmed) void endAssessment('SUBMITTED');
  };

  if (!candidateId) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950 text-slate-300">
        Missing candidate ID.
      </div>
    );
  }

  if (
    attempt === undefined ||
    attempt === null ||
    attempt.status === 'generating'
  ) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950 p-4">
        <Card className="w-full max-w-md border-slate-800 bg-slate-900 text-center">
          <CardContent className="flex flex-col items-center gap-4 py-10">
            <Sparkles className="h-10 w-10 animate-pulse text-blue-400" />
            <p className="text-lg font-semibold text-white">
              Preparing your questions
            </p>
            <p className="text-sm text-slate-400">
              We are writing questions for this role. This takes a few seconds.
              The timer starts once they are ready.
            </p>
            <Loader2 className="h-6 w-6 animate-spin text-slate-400" />
          </CardContent>
        </Card>
      </div>
    );
  }

  const question = attempt.questions[current];
  const picked = answers[current] ?? [];
  const answeredCount = answers.filter(a => a?.length).length;
  const lowTime = remaining !== null && remaining <= 60;

  return (
    <div className="min-h-screen bg-slate-950 p-4 text-slate-100">
      <div className="mx-auto max-w-6xl space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-800 bg-slate-900 px-4 py-3">
          <div className="flex items-center gap-2">
            <ListChecks className="h-5 w-5 text-blue-400" />
            <h1 className="text-lg font-semibold">MCQ Assessment</h1>
            <Badge variant="secondary">
              {answeredCount}/{attempt.questions.length} answered
            </Badge>
          </div>
          <div className="flex items-center gap-3">
            {(warningCount > 0 || flagCount > 0) && (
              <Badge
                variant="outline"
                className="border-amber-500/50 text-amber-300"
              >
                <AlertTriangle className="mr-1 h-3 w-3" />
                {warningCount}/{MAX_WARNINGS} violations · {flagCount} flags
              </Badge>
            )}
            <div
              role="timer"
              className={`flex items-center gap-1.5 rounded-md px-3 py-1 font-mono text-lg ${
                lowTime ? 'bg-red-500/20 text-red-300' : 'bg-slate-800'
              }`}
            >
              <Clock className="h-4 w-4" />
              {remaining === null ? '--:--' : formatTime(remaining)}
            </div>
            <Button
              onClick={handleSubmit}
              disabled={isLocked}
              className="bg-blue-600 hover:bg-blue-700"
            >
              {isLocked ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <Send className="mr-2 h-4 w-4" />
              )}
              Submit
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_280px]">
          <Card className="border-slate-800 bg-slate-900">
            <CardHeader>
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm text-slate-400">
                  Question {current + 1} of {attempt.questions.length}
                </span>
                <div className="flex gap-2">
                  {question.section && question.section !== 'role' ? (
                    <Badge
                      variant="outline"
                      className="border-sky-700 text-sky-300"
                    >
                      {MCQ_SECTION_META[question.section].label}
                    </Badge>
                  ) : (
                    question.skill && (
                      <Badge
                        variant="outline"
                        className="border-slate-700 text-slate-300"
                      >
                        {question.skill}
                      </Badge>
                    )
                  )}
                  {question.multi && (
                    <Badge className="bg-purple-600/80 text-white">
                      <CheckSquare className="mr-1 h-3 w-3" />
                      Select all that apply
                    </Badge>
                  )}
                </div>
              </div>
              <CardTitle className="pt-2 text-lg leading-relaxed whitespace-pre-line text-white">
                {question.prompt}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {question.options.map((option, i) => {
                const selected = picked.includes(i);
                return (
                  <button
                    key={i}
                    type="button"
                    disabled={isLocked}
                    onClick={() => toggleOption(current, i)}
                    className={`flex w-full items-start gap-3 rounded-lg border p-4 text-left transition-colors ${
                      selected
                        ? 'border-blue-500 bg-blue-500/10'
                        : 'border-slate-700 hover:border-slate-500 hover:bg-slate-800/60'
                    }`}
                  >
                    <span
                      className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center border text-xs ${
                        question.multi ? 'rounded' : 'rounded-full'
                      } ${
                        selected
                          ? 'border-blue-500 bg-blue-500 text-white'
                          : 'border-slate-500'
                      }`}
                    >
                      {selected && '✓'}
                    </span>
                    <span>
                      <span className="mr-2 font-semibold text-slate-400">
                        {String.fromCharCode(65 + i)}.
                      </span>
                      {option}
                    </span>
                  </button>
                );
              })}

              <div className="flex justify-between pt-4">
                <Button
                  variant="secondary"
                  disabled={current === 0}
                  onClick={() => setCurrent(c => c - 1)}
                >
                  <ChevronLeft className="mr-1 h-4 w-4" />
                  Previous
                </Button>
                {current < attempt.questions.length - 1 ? (
                  <Button
                    variant="secondary"
                    onClick={() => setCurrent(c => c + 1)}
                  >
                    Next
                    <ChevronRight className="ml-1 h-4 w-4" />
                  </Button>
                ) : (
                  <Button
                    onClick={handleSubmit}
                    disabled={isLocked}
                    className="bg-blue-600 hover:bg-blue-700"
                  >
                    Finish & Submit
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>

          <div className="space-y-4">
            <Card className="border-slate-800 bg-slate-900">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm text-slate-300">
                  Questions
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-5 gap-2">
                  {attempt.questions.map((_, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => setCurrent(i)}
                      className={`h-9 rounded-md border text-sm font-medium ${
                        i === current
                          ? 'border-blue-500 text-white'
                          : 'border-slate-700 text-slate-300'
                      } ${(answers[i]?.length ?? 0) > 0 ? 'bg-green-600/30' : 'bg-slate-800'}`}
                    >
                      {i + 1}
                    </button>
                  ))}
                </div>
                <p className="mt-3 text-xs text-slate-500">
                  Pass mark {attempt.settings.passMark}%. Multi-select questions
                  give partial credit, but any wrong pick scores zero.
                </p>
              </CardContent>
            </Card>
            <div className="relative overflow-hidden rounded-lg border border-slate-800">
              <CameraComponent
                onCheatingDetected={handleCheatingDetected}
                isActive={!isLocked}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default McqAssessmentPage;
