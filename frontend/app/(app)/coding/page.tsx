'use client';

import CameraComponent from '@/app/components/CameraComponent';
import CustomInputPanel from '@/app/components/CustomInputPanel';
import ResizablePanels from '@/app/components/ResizeablePanels';
import TestCases from '@/app/components/TestCases';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { api } from '@/convex/_generated/api';
import { Id } from '@/convex/_generated/dataModel';
import { useMultiMonitor } from '@/hooks/useMultiMonitor';

import React, { useCallback, useEffect, useRef, useState } from 'react';

import { useRouter, useSearchParams } from 'next/navigation';

import Editor from '@monaco-editor/react';
import type { OnChange } from '@monaco-editor/react';
import { useMutation, useQuery } from 'convex/react';
import {
  Camera,
  Clock,
  FileText,
  Loader2,
  Play,
  Send,
  Terminal,
} from 'lucide-react';
import { toast } from 'sonner';

type Language = 'javascript' | 'python' | 'java';

// Render `inline code` spans from the question description.
const renderDescription = (text: string) =>
  text.split('`').map((part, i) =>
    i % 2 === 1 ? (
      <code
        key={i}
        className="rounded bg-slate-800 px-1 py-0.5 font-mono text-[0.85em] text-sky-300"
      >
        {part}
      </code>
    ) : (
      <React.Fragment key={i}>{part}</React.Fragment>
    )
  );

interface ExecutionResult {
  stdout: string;
  stderr: string;
  exitCode?: number | null;
  timedOut?: boolean;
}

interface TestCaseItem {
  name: string;
  input: string;
  expectedOutput: string;
  status: 'pending' | 'passed' | 'failed';
}

type Severity = 'flag' | 'violation';

interface AntiCheatEvent {
  type: string;
  timestamp: number;
  details?: string;
  severity: Severity;
}

const EVENT_LABELS: Record<string, string> = {
  PHONE_DETECTED: 'Phone visible on camera',
  MULTIPLE_FACES: 'Multiple faces',
  NO_FACE_DETECTED: 'No face detected',
  LOOKING_AWAY: 'Looking away',
  CAMERA_ACCESS_DENIED: 'Camera access denied',
  TAB_SWITCH: 'Tab switch',
  WINDOW_BLUR: 'Left window',
  FULLSCREEN_EXIT: 'Exited fullscreen',
  PASTE_BLOCKED: 'Paste blocked',
  COPY_BLOCKED: 'Copy blocked',
  DROP_BLOCKED: 'Drag-drop blocked',
  MAX_WARNINGS_EXCEEDED: 'Max violations',
  MULTIPLE_MONITORS: 'Second display connected',
};

const eventLabel = (e: AntiCheatEvent) =>
  EVENT_LABELS[e.type === 'CAMERA_VIOLATION' ? (e.details ?? '') : e.type] ??
  e.type;

const formatElapsed = (ms: number) => {
  const total = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(total / 60)
    .toString()
    .padStart(2, '0')}:${(total % 60).toString().padStart(2, '0')}`;
};

const TIME_LIMIT = 30 * 60;
const MAX_WARNINGS = 5;

const CodingAssessmentPage: React.FC = () => {
  const router = useRouter();
  const searchParams = useSearchParams();
  const candidateId = searchParams.get(
    'candidateId'
  ) as Id<'candidates'> | null;

  const candidate = useQuery(
    api.resume.get,
    candidateId ? { id: candidateId } : 'skip'
  );
  const addCodingReport = useMutation(api.resume.addCodingReport);
  const startCodingSession = useMutation(api.coding.startCodingSession);
  const question = useQuery(
    api.coding.getCodingQuestion,
    candidateId ? { candidateId } : 'skip'
  );

  // Server-recorded start time, so reloading the page doesn't reset the clock.
  const [session, setSession] = useState<{
    startedAt: number;
    timeLimitSeconds: number;
    clockOffset: number;
  } | null>(null);
  const [showProblem, setShowProblem] = useState(true);
  const [rightTab, setRightTab] = useState<'tests' | 'custom'>('tests');

  useEffect(() => {
    if (!candidateId) return;
    let cancelled = false;
    startCodingSession({ candidateId })
      .then(res => {
        if (cancelled) return;
        setSession({
          startedAt: res.startedAt,
          timeLimitSeconds: res.timeLimitSeconds,
          clockOffset: res.serverNow - Date.now(),
        });
      })
      .catch(error => {
        console.error('Failed to start coding session:', error);
        toast.error('Could not start the assessment. Please reload.');
      });
    return () => {
      cancelled = true;
    };
  }, [candidateId, startCodingSession]);

  const [language, setLanguage] = useState<Language>('javascript');
  const [codeByLanguage, setCodeByLanguage] = useState<
    Record<Language, string>
  >({ javascript: '', python: '', java: '' });
  const [output, setOutput] = useState<string[]>([]);
  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [assessmentTimer, setAssessmentTimer] = useState<number>(0);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [isLocked, setIsLocked] = useState<boolean>(false);
  const assessmentStartTime = session?.startedAt ?? 0;
  const timeLimit = session?.timeLimitSeconds ?? TIME_LIMIT;
  const [warningCount, setWarningCount] = useState<number>(0);
  const [flagCount, setFlagCount] = useState<number>(0);
  const [recentEvents, setRecentEvents] = useState<AntiCheatEvent[]>([]);

  const [testCases, setTestCases] = useState<TestCaseItem[]>([]);

  // Load the assigned question's starter code and sample tests once.
  const loadedQuestionRef = useRef<string | null>(null);
  useEffect(() => {
    if (!question || loadedQuestionRef.current === question._id) return;
    loadedQuestionRef.current = question._id;
    setCodeByLanguage({ ...question.starterCode });
    setTestCases(
      question.sampleTests.map((t, i) => ({
        name: `Test Case ${i + 1}`,
        input: t.input,
        expectedOutput: t.expectedOutput,
        status: 'pending' as const,
      }))
    );
  }, [question]);

  const code = codeByLanguage[language];
  const questionTitleRef = useRef<string | null>(null);
  const latestStateRef = useRef({
    isLocked,
    language,
    code,
    testCases,
    antiCheatEvents: [] as AntiCheatEvent[],
    warningCount,
  });

  useEffect(() => {
    questionTitleRef.current = question?.title ?? null;
    latestStateRef.current.isLocked = isLocked;
    latestStateRef.current.language = language;
    latestStateRef.current.code = code;
    latestStateRef.current.testCases = testCases;
    latestStateRef.current.warningCount = warningCount;
  }, [question?.title, isLocked, language, code, testCases, warningCount]);

  const endAssessment = useCallback(
    async (
      reason: 'SUBMITTED' | 'TIME_UP' | 'VIOLATIONS' | 'SYSTEM_ERROR',
      overrideWarningCount?: number
    ) => {
      if (latestStateRef.current.isLocked || !candidateId) return;
      latestStateRef.current.isLocked = true;
      setIsLocked(true);
      setIsSubmitting(true);

      const { language: currentLanguage, code: currentCode } =
        latestStateRef.current;

      const clientReport = {
        candidateId,
        questionId: loadedQuestionRef.current,
        questionTitle: questionTitleRef.current,
        startedAt: assessmentStartTime,
        completedAt: Date.now(),
        duration: Math.round((Date.now() - assessmentStartTime) / 1000),
        reason,
        code: currentCode,
        language: currentLanguage,
        antiCheatEvents: latestStateRef.current.antiCheatEvents,
        warningCount:
          overrideWarningCount ?? latestStateRef.current.warningCount,
      };

      const finishAndNavigate = async () => {
        if (document.fullscreenElement) {
          await document.exitFullscreen().catch(() => undefined);
        }
        router.push(`/test-ended?status=${reason}&candidateId=${candidateId}`);
      };

      try {
        const response = await fetch('/api/coding/submit', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            candidateId,
            language: currentLanguage,
            code: currentCode,
            reason,
            clientReport,
          }),
        });

        if (response.ok || response.status === 409) {
          await finishAndNavigate();
          return;
        }

        const payload = (await response.json().catch(() => ({}))) as {
          message?: string;
        };
        const errorMessage =
          payload?.message ||
          `Submission failed (${response.status}). Please try again.`;

        if (reason === 'SUBMITTED') {
          toast.error(errorMessage);
          latestStateRef.current.isLocked = false;
          setIsSubmitting(false);
          setIsLocked(false);
          return;
        }

        console.error(
          'Server grading failed during auto-ending, falling back to addCodingReport:',
          errorMessage
        );
      } catch (error) {
        if (reason === 'SUBMITTED') {
          console.error('Failed to submit assessment:', error);
          toast.error(
            error instanceof Error
              ? error.message
              : 'Failed to submit assessment. Please try again.'
          );
          latestStateRef.current.isLocked = false;
          setIsSubmitting(false);
          setIsLocked(false);
          return;
        }
        console.error(
          'Server submit error during auto-ending, falling back to addCodingReport:',
          error
        );
      }

      // Auto-endings fall back to the client mutation so the candidate is never stuck.
      const fallbackReport = {
        ...clientReport,
        testCases: latestStateRef.current.testCases,
        grading: { source: 'unavailable' as const },
      };
      try {
        await addCodingReport({
          candidateId,
          report: JSON.stringify(fallbackReport),
        });
      } catch (fallbackError) {
        console.error('Fallback addCodingReport failed:', fallbackError);
      }
      await finishAndNavigate();
    },
    [candidateId, assessmentStartTime, addCodingReport, router]
  );

  const logAntiCheatEvent = useCallback(
    (type: string, severity: Severity, details?: string) => {
      const event: AntiCheatEvent = {
        type,
        timestamp: Date.now(),
        details,
        severity,
      };
      latestStateRef.current.antiCheatEvents = [
        ...latestStateRef.current.antiCheatEvents,
        event,
      ];
      setRecentEvents(prev => [event, ...prev].slice(0, 6));
    },
    []
  );

  // Flags are logged for the recruiter but never end the test (glances, focus loss, paste attempts).
  const raiseFlag = useCallback(
    (type: string, message: string, details?: string) => {
      if (latestStateRef.current.isLocked) return;
      logAntiCheatEvent(type, 'flag', details);
      setFlagCount(prev => prev + 1);
      toast.warning(message);
    },
    [logAntiCheatEvent]
  );

  // Violations count toward termination (multiple people, no face, tab switch, fullscreen exit).
  const raiseViolation = useCallback(
    (type: string, message: string, details?: string) => {
      if (latestStateRef.current.isLocked) return;
      logAntiCheatEvent(type, 'violation', details);

      const newCount = latestStateRef.current.warningCount + 1;
      latestStateRef.current.warningCount = newCount;
      setWarningCount(newCount);
      toast.error(`${message} (Violation ${newCount}/${MAX_WARNINGS})`);

      if (newCount >= MAX_WARNINGS) {
        logAntiCheatEvent(
          'MAX_WARNINGS_EXCEEDED',
          'violation',
          `Violation count: ${newCount}`
        );
        void endAssessment('VIOLATIONS', newCount);
      }
    },
    [endAssessment, logAntiCheatEvent]
  );

  const handleCheatingDetected = useCallback(
    (event: string) => {
      switch (event) {
        case 'PHONE_DETECTED':
          if (!latestStateRef.current.isLocked) {
            latestStateRef.current.antiCheatEvents = [
              ...latestStateRef.current.antiCheatEvents,
              {
                type: 'PHONE_DETECTED',
                timestamp: Date.now(),
                severity: 'flag',
              },
            ];
          }
          break;
        case 'MULTIPLE_FACES':
          raiseViolation(
            'CAMERA_VIOLATION',
            'Multiple faces detected. Please ensure you are alone.',
            event
          );
          break;
        case 'NO_FACE_DETECTED':
          raiseViolation(
            'CAMERA_VIOLATION',
            'No face detected. Please stay in front of the camera.',
            event
          );
          break;
        case 'LOOKING_AWAY':
          raiseFlag('CAMERA_VIOLATION', 'Please look at the screen.', event);
          break;
        case 'CAMERA_ACCESS_DENIED':
          raiseFlag(
            'CAMERA_VIOLATION',
            'Camera access is required for proctoring.',
            event
          );
          break;
      }
    },
    [raiseFlag, raiseViolation]
  );

  // Chromium only: flag a second display at start and whenever one is connected mid-test.
  const { isExtended } = useMultiMonitor();
  useEffect(() => {
    if (isExtended) {
      raiseFlag(
        'MULTIPLE_MONITORS',
        'A second display is connected. Please use a single screen.'
      );
    }
  }, [isExtended, raiseFlag]);

  useEffect(() => {
    if (isLocked || !session) return;
    const tick = () => {
      const elapsed = Math.floor(
        (Date.now() + session.clockOffset - session.startedAt) / 1000
      );
      setAssessmentTimer(elapsed);
      if (elapsed >= session.timeLimitSeconds) {
        clearInterval(interval);
        void endAssessment('TIME_UP');
      }
    };
    const interval = setInterval(tick, 1000);
    tick();
    return () => clearInterval(interval);
  }, [isLocked, session, endAssessment]);

  // Set while our own window.confirm() is open, since native dialogs blur the window.
  const suppressFocusLossRef = useRef(false);

  useEffect(() => {
    if (isLocked) return;
    // A tab switch fires both `blur` and `visibilitychange`; only warn once per departure.
    let isAway = false;
    const handleLeave = (type: 'TAB_SWITCH' | 'WINDOW_BLUR') => {
      if (isAway || suppressFocusLossRef.current) return;
      isAway = true;
      if (type === 'TAB_SWITCH') {
        raiseViolation(type, 'Tab switching is not allowed.');
      } else {
        raiseFlag(type, 'Please keep focus on the assessment window.');
      }
    };
    const handleVisibilityChange = () => {
      if (document.hidden) handleLeave('TAB_SWITCH');
      else isAway = false;
    };
    const handleBlur = () => handleLeave('WINDOW_BLUR');
    const handleFocus = () => {
      isAway = false;
    };
    const handleFullscreenChange = () => {
      if (!document.fullscreenElement) {
        raiseViolation('FULLSCREEN_EXIT', 'Please stay in fullscreen mode.');
      }
    };

    // Block clipboard and drag-drop everywhere. Capture phase runs before Monaco's own handlers.
    const blockClipboard = (e: Event) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.type === 'paste') {
        const text = (e as ClipboardEvent).clipboardData?.getData('text') ?? '';
        raiseFlag(
          'PASTE_BLOCKED',
          'Pasting is disabled during the assessment.',
          `${text.length} chars`
        );
      } else if (e.type === 'drop') {
        raiseFlag('DROP_BLOCKED', 'Drag and drop is disabled.');
      } else {
        raiseFlag('COPY_BLOCKED', 'Copying is disabled during the assessment.');
      }
    };
    const preventDragOver = (e: Event) => e.preventDefault();
    const clipboardEvents = ['paste', 'copy', 'cut', 'drop'] as const;
    clipboardEvents.forEach(t =>
      document.addEventListener(t, blockClipboard, true)
    );
    document.addEventListener('dragover', preventDragOver, true);

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('blur', handleBlur);
    window.addEventListener('focus', handleFocus);
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('blur', handleBlur);
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      clipboardEvents.forEach(t =>
        document.removeEventListener(t, blockClipboard, true)
      );
      document.removeEventListener('dragover', preventDragOver, true);
    };
  }, [isLocked, raiseFlag, raiseViolation]);

  const handleEditorChange: OnChange = value => {
    if (isLocked) return;
    setCodeByLanguage(prev => ({ ...prev, [language]: value ?? '' }));
  };

  // Runs the current code once against the given stdin via the Piston proxy.
  const executeCode = useCallback(
    async (stdin: string): Promise<ExecutionResult> => {
      const response = await fetch('/api/execute', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          language,
          version: '*',
          files: [{ content: code }],
          stdin,
        }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(
          result?.error ?? `Execution API returned ${response.status}`
        );
      }
      const compileFailed =
        result.compile &&
        result.compile.code !== 0 &&
        result.compile.code != null;
      const timedOut = Boolean(result.timedOut);
      const truncatedNote = result.outputTruncated
        ? 'Output limit exceeded (1 KB). Print less output.'
        : '';
      return {
        stdout: compileFailed ? '' : (result.run?.stdout ?? ''),
        stderr: compileFailed
          ? result.compile?.stderr || result.compile?.output || ''
          : [result.run?.stderr, truncatedNote].filter(Boolean).join('\n'),
        exitCode: compileFailed
          ? result.compile?.code
          : (result.run?.code ?? null),
        timedOut,
      };
    },
    [language, code]
  );

  const handleRunCode = async () => {
    if (isLocked || isRunning) return;
    setIsRunning(true);
    setOutput(['Running test cases...']);

    const newTestCases: TestCaseItem[] = [...testCases];
    const allOutputs: string[] = [];

    for (let i = 0; i < newTestCases.length; i++) {
      const testCase = newTestCases[i];
      allOutputs.push(`Running ${testCase.name}...`);
      try {
        const result = await executeCode(testCase.input);
        const got = result.stdout.trim();
        const passed =
          !result.timedOut && got === testCase.expectedOutput.trim();

        newTestCases[i] = { ...testCase, status: passed ? 'passed' : 'failed' };
        if (passed) {
          allOutputs.push(' -> Status: Passed');
        } else if (result.timedOut) {
          allOutputs.push(' -> Status: Time limit exceeded (3s)');
        } else {
          allOutputs.push(
            ` -> Status: Failed\n   - Expected: ${testCase.expectedOutput}\n   - Got: ${got || '(no output)'}`
          );
        }
        if (result.stderr.trim()) {
          allOutputs.push(`   - Error: ${result.stderr.trim()}`);
        }
      } catch (error) {
        newTestCases[i] = { ...testCase, status: 'failed' };
        allOutputs.push(
          ` -> Status: Error - ${error instanceof Error ? error.message : 'Unknown'}`
        );
      }
    }

    setTestCases(newTestCases);
    setOutput(allOutputs);
    setIsRunning(false);
  };

  const handleSubmitAssessment = () => {
    if (isLocked) return;
    suppressFocusLossRef.current = true;
    const confirmed = window.confirm(
      'Are you sure you want to submit your assessment? Your code will be checked against hidden test cases.'
    );
    // The blur from the dialog can arrive just after it closes.
    setTimeout(() => {
      suppressFocusLossRef.current = false;
    }, 200);
    if (confirmed) void endAssessment('SUBMITTED');
  };

  const formatTime = (seconds: number) => {
    const remaining = Math.max(0, timeLimit - seconds);
    return `${Math.floor(remaining / 60)
      .toString()
      .padStart(2, '0')}:${(remaining % 60).toString().padStart(2, '0')}`;
  };

  if (candidate === undefined || (candidate && question === undefined)) {
    return (
      <div className="flex h-screen items-center justify-center bg-slate-950">
        <Loader2 className="h-8 w-8 animate-spin" />
      </div>
    );
  }
  if (candidateId && candidate && question === null && session) {
    return (
      <div className="flex h-screen items-center justify-center bg-slate-950 text-red-400">
        No coding questions are available. Please contact the recruiter.
      </div>
    );
  }
  if (candidate === null || !candidateId) {
    return (
      <div className="flex h-screen items-center justify-center bg-slate-950 text-red-400">
        Candidate not found. Please start from the resume submission page.
      </div>
    );
  }

  return (
    <div className="flex h-screen flex-col bg-slate-950 select-none">
      {isLocked && (
        <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/80">
          <Card className="border-slate-800 bg-slate-900 p-8 text-center">
            <CardTitle className="text-2xl text-red-400">
              {isSubmitting ? 'Submitting Assessment' : 'Assessment Terminated'}
            </CardTitle>
            <CardContent className="mt-4">
              <p className="mb-6 text-slate-400">
                {isSubmitting
                  ? 'Grading against hidden tests…'
                  : 'Your session has been locked due to policy violations.'}
              </p>
              {isSubmitting && (
                <Loader2 className="mx-auto h-8 w-8 animate-spin" />
              )}
            </CardContent>
          </Card>
        </div>
      )}
      <Card className="rounded-none border-x-0 border-t-0 border-slate-800 bg-slate-900">
        <CardContent className="flex items-center justify-between p-4">
          <div className="flex items-center space-x-3">
            <FileText className="h-5 w-5 text-slate-400" />
            <div>
              <h1 className="flex items-center gap-2 text-lg font-semibold text-white">
                {question?.title ?? 'Loading question…'}
                {question?.difficulty && (
                  <Badge
                    variant="outline"
                    className="border-slate-600 text-xs text-slate-300"
                  >
                    {question.difficulty}
                  </Badge>
                )}
              </h1>
              <p className="text-sm text-slate-400">{candidate.name}</p>
            </div>
            <div className="pl-4">
              <Select
                value={language}
                onValueChange={value => setLanguage(value as Language)}
              >
                <SelectTrigger className="w-[180px] border-slate-700 bg-slate-800 text-white">
                  <SelectValue placeholder="Select language" />
                </SelectTrigger>
                <SelectContent className="border-slate-700 bg-slate-800 text-white">
                  <SelectItem value="javascript">JavaScript</SelectItem>
                  <SelectItem value="python">Python</SelectItem>
                  <SelectItem value="java">Java</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="flex items-center space-x-2">
            <Clock className="h-5 w-5" />
            <div className="font-mono text-lg font-bold">
              {formatTime(assessmentTimer)}
            </div>
          </div>

          <div className="flex items-center space-x-4">
            {flagCount > 0 && (
              <Badge className="bg-amber-500 text-black hover:bg-amber-500">
                {flagCount} {flagCount > 1 ? 'flags' : 'flag'}
              </Badge>
            )}
            {warningCount > 0 && (
              <Badge variant="destructive">
                {warningCount}/{MAX_WARNINGS} violations
              </Badge>
            )}
            <Button
              onClick={handleRunCode}
              disabled={isLocked || isRunning}
              size="sm"
            >
              {isRunning ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Running...
                </>
              ) : (
                <>
                  <Play className="mr-2 h-4 w-4" />
                  Run Tests
                </>
              )}
            </Button>
            <Button
              onClick={handleSubmitAssessment}
              disabled={isLocked || isRunning}
              size="sm"
              variant="secondary"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Grading against hidden tests…
                </>
              ) : (
                <>
                  <Send className="mr-2 h-4 w-4" />
                  Submit
                </>
              )}
            </Button>
          </div>
        </CardContent>
      </Card>

      <div className="flex flex-1 overflow-hidden">
        <div className="flex flex-1 flex-col border-r border-slate-800">
          {question && (
            <div className="border-b border-slate-800 bg-slate-900">
              <button
                type="button"
                onClick={() => setShowProblem(v => !v)}
                className="flex w-full items-center justify-between px-4 py-2 text-left text-sm font-medium text-slate-200 hover:bg-slate-800/60"
              >
                <span>Problem statement</span>
                <span className="text-xs text-slate-400">
                  {showProblem ? 'Hide' : 'Show'}
                </span>
              </button>
              {showProblem && (
                <div className="max-h-56 overflow-auto px-4 pb-3 text-sm leading-relaxed whitespace-pre-wrap text-slate-300">
                  {renderDescription(question.description)}
                </div>
              )}
            </div>
          )}
          <div className="min-h-0 flex-1">
            <Editor
              height="100%"
              language={language}
              value={code}
              onChange={handleEditorChange}
              theme="vs-dark"
              options={{
                readOnly: isLocked,
                fontSize: 14,
                minimap: { enabled: false },
                contextmenu: false,
                dragAndDrop: false,
              }}
            />
          </div>
        </div>

        <div className="flex w-2/5 flex-col bg-slate-900">
          <ResizablePanels
            cameraFeed={
              <Card className="h-full rounded-none border-r-0 border-b-0 border-slate-800 bg-slate-900">
                <CardHeader className="border-b border-slate-800 pb-3">
                  <CardTitle className="flex items-center gap-2 text-white">
                    <Camera className="h-4 w-4" />
                    Camera Feed
                  </CardTitle>
                </CardHeader>
                <CardContent className="relative h-full p-0">
                  <CameraComponent
                    onCheatingDetected={handleCheatingDetected}
                  />
                  {recentEvents.length > 0 && (
                    <div className="absolute right-2 bottom-14 left-2 space-y-1">
                      {recentEvents.slice(0, 3).map(e => (
                        <div
                          key={`${e.timestamp}-${e.type}-${e.details ?? ''}`}
                          className={`flex items-center justify-between rounded px-2 py-1 text-xs font-medium shadow ${
                            e.severity === 'violation'
                              ? 'bg-red-600/90 text-white'
                              : 'bg-amber-500/90 text-black'
                          }`}
                        >
                          <span>
                            {e.severity === 'violation' ? 'Violation' : 'Flag'}
                            {': '}
                            {eventLabel(e)}
                          </span>
                          <span className="font-mono opacity-80">
                            {formatElapsed(e.timestamp - assessmentStartTime)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            }
            console={
              <Card className="h-full rounded-none border-r-0 border-b-0 border-slate-800 bg-slate-900">
                <CardHeader className="border-b border-slate-800 pb-3">
                  <CardTitle className="flex items-center gap-2 text-white">
                    <Terminal className="h-4 w-4" />
                    Console Output
                  </CardTitle>
                </CardHeader>
                <CardContent className="h-full p-0">
                  <pre className="h-full overflow-auto p-4 font-mono text-sm whitespace-pre-wrap text-slate-300">
                    {output.join('\n')}
                  </pre>
                </CardContent>
              </Card>
            }
            testCases={
              <div className="flex h-full flex-col bg-slate-900">
                <div className="flex border-b border-slate-800 text-sm">
                  {(
                    [
                      ['tests', 'Test Cases'],
                      ['custom', 'Custom Input'],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setRightTab(key)}
                      className={`px-4 py-2 font-medium transition-colors ${
                        rightTab === key
                          ? 'border-b-2 border-sky-400 text-white'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <div className="min-h-0 flex-1 overflow-auto">
                  {rightTab === 'tests' ? (
                    <TestCases testCases={testCases} />
                  ) : (
                    <CustomInputPanel
                      onRun={executeCode}
                      disabled={isLocked}
                      defaultInput={testCases[0]?.input ?? ''}
                    />
                  )}
                </div>
              </div>
            }
          />
        </div>
      </div>
    </div>
  );
};

export default CodingAssessmentPage;
