'use client';

import CameraComponent from '@/app/components/CameraComponent';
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

const twoSumJs = `/**
 * Problem: Two Sum
 *
 * Given an array of integers nums and an integer target, return indices of the two numbers such that they add up to target.
 * You may assume that each input would have exactly one solution, and you may not use the same element twice.
 *
 * Input is provided via stdin:
 * - The first line is a comma-separated string of numbers (e.g., "2,7,11,15").
 * - The second line is the target number (e.g., "9").
 *
 * Output the result as a comma-separated string of indices (e.g., "0,1").
 */

function twoSum(nums, target) {
  // TODO: Implement your solution here
  return [];
}

function solve() {
  const fs = require('fs');
  const lines = fs.readFileSync(0, 'utf-8').trim().split(/\\r?\\n/);
  if (lines.length < 2) return;

  const nums = lines[0].split(',').map(Number);
  const target = Number(lines[1]);
  const result = twoSum(nums, target);
  console.log(result.join(','));
}

solve();
`;

const twoSumPy = `"""
Problem: Two Sum

Given an array of integers nums and an integer target, return indices of the two numbers such that they add up to target.
Input via stdin:
- Line 1: comma-separated integers (e.g., "2,7,11,15")
- Line 2: target integer (e.g., "9")
Output: comma-separated indices (e.g., "0,1")
"""
import sys


def two_sum(nums, target):
    # TODO: Implement your solution here
    return []


def solve():
    lines = sys.stdin.read().strip().splitlines()
    if len(lines) < 2:
        return

    nums = list(map(int, lines[0].split(',')))
    target = int(lines[1])
    result = two_sum(nums, target)
    print(','.join(map(str, result)))


if __name__ == "__main__":
    solve()
`;

const twoSumJava = `import java.util.Arrays;
import java.util.Scanner;
import java.util.stream.Collectors;

public class Main {
    public static int[] twoSum(int[] nums, int target) {
        // TODO: Implement your solution here
        return new int[] {};
    }

    public static void main(String[] args) {
        Scanner scanner = new Scanner(System.in);
        if (!scanner.hasNextLine()) return;
        String numsLine = scanner.nextLine().trim();
        if (!scanner.hasNextLine()) return;
        String targetLine = scanner.nextLine().trim();
        scanner.close();

        int[] nums = Arrays.stream(numsLine.split(","))
                           .mapToInt(Integer::parseInt)
                           .toArray();
        int target = Integer.parseInt(targetLine);

        int[] result = twoSum(nums, target);
        System.out.println(Arrays.stream(result)
                                 .mapToObj(String::valueOf)
                                 .collect(Collectors.joining(",")));
    }
}
`;

const languageOptions = {
  javascript: twoSumJs,
  python: twoSumPy,
  java: twoSumJava,
};

type Language = keyof typeof languageOptions;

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

  const [language, setLanguage] = useState<Language>('javascript');
  const [codeByLanguage, setCodeByLanguage] = useState<
    Record<Language, string>
  >({
    javascript: languageOptions.javascript,
    python: languageOptions.python,
    java: languageOptions.java,
  });
  const [output, setOutput] = useState<string[]>([]);
  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [assessmentTimer, setAssessmentTimer] = useState<number>(0);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [isLocked, setIsLocked] = useState<boolean>(false);
  const [assessmentStartTime] = useState<number>(() => Date.now());
  const [warningCount, setWarningCount] = useState<number>(0);
  const [flagCount, setFlagCount] = useState<number>(0);
  const [recentEvents, setRecentEvents] = useState<AntiCheatEvent[]>([]);

  const [testCases, setTestCases] = useState<TestCaseItem[]>([
    {
      name: 'Test Case 1',
      input: '2,7,11,15\n9',
      expectedOutput: '0,1',
      status: 'pending',
    },
    {
      name: 'Test Case 2',
      input: '3,2,4\n6',
      expectedOutput: '1,2',
      status: 'pending',
    },
  ]);

  const code = codeByLanguage[language];
  const latestStateRef = useRef({
    isLocked,
    language,
    code,
    testCases,
    antiCheatEvents: [] as AntiCheatEvent[],
    warningCount,
  });

  useEffect(() => {
    latestStateRef.current.isLocked = isLocked;
    latestStateRef.current.language = language;
    latestStateRef.current.code = code;
    latestStateRef.current.testCases = testCases;
    latestStateRef.current.warningCount = warningCount;
  }, [isLocked, language, code, testCases, warningCount]);

  const endAssessment = useCallback(
    async (
      reason: 'SUBMITTED' | 'TIME_UP' | 'VIOLATIONS' | 'SYSTEM_ERROR',
      overrideWarningCount?: number
    ) => {
      if (latestStateRef.current.isLocked || !candidateId) return;
      latestStateRef.current.isLocked = true;
      setIsLocked(true);
      setIsSubmitting(true);

      const report = {
        candidateId,
        completedAt: Date.now(),
        duration: Math.round((Date.now() - assessmentStartTime) / 1000),
        reason,
        code: latestStateRef.current.code,
        language: latestStateRef.current.language,
        testCases: latestStateRef.current.testCases,
        antiCheatEvents: latestStateRef.current.antiCheatEvents,
        warningCount:
          overrideWarningCount ?? latestStateRef.current.warningCount,
      };

      try {
        await addCodingReport({ candidateId, report: JSON.stringify(report) });
        if (document.fullscreenElement) {
          await document.exitFullscreen().catch(() => undefined);
        }
        router.push(`/test-ended?status=${reason}&candidateId=${candidateId}`);
      } catch (error) {
        console.error('Failed to submit assessment report:', error);
        toast.error('Failed to submit assessment report. Please try again.');
        latestStateRef.current.isLocked = false;
        setIsSubmitting(false);
        setIsLocked(false);
      }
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
    if (isLocked) return;
    const interval = setInterval(() => {
      setAssessmentTimer(prev => {
        if (prev >= TIME_LIMIT - 1) {
          clearInterval(interval);
          void endAssessment('TIME_UP');
        }
        return prev + 1;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [isLocked, endAssessment]);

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
        const response = await fetch('/api/execute', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            language: language,
            version: '*',
            files: [{ content: code }],
            stdin: testCase.input,
          }),
        });
        if (!response.ok) {
          throw new Error(`Execution API returned ${response.status}`);
        }
        const result = await response.json();
        const runOutput = (
          result.compile?.stderr ||
          result.run?.stderr ||
          result.run?.stdout ||
          result.message ||
          ''
        ).trim();

        if (runOutput === testCase.expectedOutput) {
          newTestCases[i] = { ...testCase, status: 'passed' };
          allOutputs.push(` -> Status: Passed`);
        } else {
          newTestCases[i] = { ...testCase, status: 'failed' };
          allOutputs.push(
            ` -> Status: Failed\n   - Expected: ${testCase.expectedOutput}\n   - Got: ${runOutput}`
          );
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
      'Are you sure you want to submit your assessment?'
    );
    // The blur from the dialog can arrive just after it closes.
    setTimeout(() => {
      suppressFocusLossRef.current = false;
    }, 200);
    if (confirmed) void endAssessment('SUBMITTED');
  };

  const formatTime = (seconds: number) => {
    const remaining = Math.max(0, TIME_LIMIT - seconds);
    return `${Math.floor(remaining / 60)
      .toString()
      .padStart(2, '0')}:${(remaining % 60).toString().padStart(2, '0')}`;
  };

  if (candidate === undefined) {
    return (
      <div className="flex h-screen items-center justify-center bg-slate-950">
        <Loader2 className="h-8 w-8 animate-spin" />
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
                  ? 'Submitting your report...'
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
              <h1 className="text-lg font-semibold text-white">
                Two Sum Problem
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
              <Send className="mr-2 h-4 w-4" />
              Submit
            </Button>
          </div>
        </CardContent>
      </Card>

      <div className="flex flex-1 overflow-hidden">
        <div className="flex-1 border-r border-slate-800">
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
            testCases={<TestCases testCases={testCases} />}
          />
        </div>
      </div>
    </div>
  );
};

export default CodingAssessmentPage;
