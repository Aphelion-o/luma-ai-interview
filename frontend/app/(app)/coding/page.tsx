'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useMutation, useQuery } from 'convex/react';
import { Camera, Clock, FileText, Loader2, Play, Send, Terminal } from 'lucide-react';
import Editor, { OnChange } from '@monaco-editor/react';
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

// Solution:
function solve() {
    const readline = require('readline');
    const rl = readline.createInterface({
        input: process.stdin,
        output: process.stdout,
        terminal: false
    });

    let lines = [];
    rl.on('line', (line) => {
        lines.push(line);
    });

    rl.on('close', () => {
        if (lines.length < 2) return;
        const nums = lines[0].split(',').map(Number);
        const target = Number(lines[1]);

        const twoSum = (nums, target) => {
            const map = new Map();
            for (let i = 0; i < nums.length; i++) {
                const complement = target - nums[i];
                if (map.has(complement)) {
                    return [map.get(complement), i];
                }
                map.set(nums[i], i);
            }
            return [];
        };

        const result = twoSum(nums, target);
        console.log(result.join(','));
    });
}

solve();
`;

const twoSumPy = `import sys

def solve():
    lines = sys.stdin.readlines()
    if len(lines) < 2:
        return

    nums_str = lines[0].strip()
    target_str = lines[1].strip()

    nums = list(map(int, nums_str.split(',')))
    target = int(target_str)

    def two_sum(nums, target):
        num_map = {}
        for i, num in enumerate(nums):
            complement = target - num
            if complement in num_map:
                return [num_map[complement], i]
            num_map[num] = i
        return []

    result = two_sum(nums, target)
    print(','.join(map(str, result)))

solve()
`;

const twoSumJava = `import java.util.Arrays;
import java.util.HashMap;
import java.util.Map;
import java.util.Scanner;
import java.util.stream.Collectors;

public class Main {
    public static void main(String[] args) {
        Scanner scanner = new Scanner(System.in);
        if (!scanner.hasNextLine()) {
            return;
        }
        String numsLine = scanner.nextLine();
        if (!scanner.hasNextLine()) {
            return;
        }
        String targetLine = scanner.nextLine();
        scanner.close();

        int[] nums = Arrays.stream(numsLine.split(","))
                           .mapToInt(Integer::parseInt)
                           .toArray();
        int target = Integer.parseInt(targetLine);

        int[] result = twoSum(nums, target);

        System.out.println(Arrays.stream(result)
                                 .mapToObj(String::valueOf)
                                 .collect(Collectors.joining(',')));
    }

    public static int[] twoSum(int[] nums, int target) {
        Map<Integer, Integer> map = new HashMap<>();
        for (int i = 0; i < nums.length; i++) {
            int complement = target - nums[i];
            if (map.containsKey(complement)) {
                return new int[] { map.get(complement), i };
            }
            map.put(nums[i], i);
        }
        return new int[] {};
    }
}
`;

const languageOptions = {
  javascript: twoSumJs,
  python: twoSumPy,
  java: twoSumJava,
};

type Language = keyof typeof languageOptions;

interface AntiCheatEvent {
  type: string;
  timestamp: number;
  details?: string;
}

const CodingAssessmentPage: React.FC = () => {
  const router = useRouter();
  const searchParams = useSearchParams();
  const candidateId = searchParams.get('candidateId') as Id<'candidates'> | null;

  const candidate = useQuery(api.resume.get, candidateId ? { id: candidateId } : 'skip');
  const addCodingReport = useMutation(api.resume.addCodingReport);

  const [language, setLanguage] = useState<Language>('javascript');
  const [code, setCode] = useState<string>(languageOptions[language]);
  const [output, setOutput] = useState<string[]>([]);
  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [assessmentTimer, setAssessmentTimer] = useState<number>(0);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [isLocked, setIsLocked] = useState<boolean>(false);
  const [assessmentStartTime] = useState<number>(Date.now());
  const [antiCheatEvents, setAntiCheatEvents] = useState<AntiCheatEvent[]>([]);
  const [warningCount, setWarningCount] = useState<number>(0);
  const [cameraWarning, setCameraWarning] = useState<string | null>(null);

  const [testCases, setTestCases] = useState([
    {
      name: 'Test Case 1',
      input: '2,7,11,15\n9',
      expectedOutput: '0,1',
      status: 'pending' as const,
    },
    {
      name: 'Test Case 2',
      input: '3,2,4\n6',
      expectedOutput: '1,2',
      status: 'pending' as const,
    },
  ]);

  useEffect(() => {
    setCode(languageOptions[language]);
  }, [language]);

  const TIME_LIMIT = 30 * 60;
  const MAX_WARNINGS = 5;

  const endAssessment = useCallback(
    async (reason: 'SUBMITTED' | 'TIME_UP' | 'VIOLATIONS' | 'SYSTEM_ERROR') => {
      if (isLocked || !candidateId) return;
      setIsLocked(true);
      setIsSubmitting(true);

      const report = {
        candidateId,
        completedAt: Date.now(),
        duration: Math.round((Date.now() - assessmentStartTime) / 1000),
        reason,
        code,
        language,
        testCases,
        antiCheatEvents,
        warningCount,
      };

      try {
        await addCodingReport({ candidateId, report: JSON.stringify(report) });
        router.push(`/test-ended?status=${reason}&candidateId=${candidateId}`);
      } catch (error) {
        console.error('Failed to submit assessment report:', error);
        setIsSubmitting(false);
        setIsLocked(false);
      }
    },
    [
      isLocked,
      candidateId,
      assessmentStartTime,
      code,
      language,
      testCases,
      antiCheatEvents,
      warningCount,
      addCodingReport,
      router,
    ]
  );

  const logAntiCheatEvent = useCallback((type: string, details?: string) => {
    setAntiCheatEvents((prev) => [...prev, { type, timestamp: Date.now(), details }]);
  }, []);

  const showWarning = useCallback(
    (message: string, isTerminating: boolean = false) => {
      setWarningCount((prev) => {
        const newCount = prev + 1;
        if (newCount >= MAX_WARNINGS && isTerminating) {
          logAntiCheatEvent('MAX_WARNINGS_EXCEEDED', `Warning count: ${newCount}`);
          endAssessment('VIOLATIONS');
        }
        return newCount;
      });

      const toast = document.createElement('div');
      toast.className =
        'fixed top-4 right-4 bg-red-500 text-white px-4 py-3 rounded-lg shadow-lg z-50';
      toast.innerText = message;
      document.body.appendChild(toast);
      setTimeout(() => {
        if (document.body.contains(toast)) {
          document.body.removeChild(toast);
        }
      }, 5000);
    },
    [endAssessment, logAntiCheatEvent]
  );

  const handleCheatingDetected = useCallback(
    (event: string) => {
      logAntiCheatEvent('CAMERA_VIOLATION', event);
      setCameraWarning(event);
    },
    [logAntiCheatEvent]
  );

  useEffect(() => {
    if (cameraWarning) {
      let message = '';
      switch (cameraWarning) {
        case 'MULTIPLE_FACES':
          message = 'Multiple faces detected. Please ensure you are alone.';
          break;
        case 'NO_FACE_DETECTED':
          message = 'No face detected. Please stay in front of the camera.';
          break;
        case 'LOOKING_AWAY':
          message = 'Please look at the screen.';
          break;
      }
      if (message) {
        showWarning(message, true);
      }
      setCameraWarning(null);
    }
  }, [cameraWarning, showWarning]);

  useEffect(() => {
    if (isLocked) return;
    const interval = setInterval(() => {
      setAssessmentTimer((prev) => {
        if (prev >= TIME_LIMIT - 1) {
          clearInterval(interval);
          endAssessment('TIME_UP');
        }
        return prev + 1;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [isLocked, endAssessment]);

  useEffect(() => {
    if (isLocked) return;
    const handleVisibilityChange = () => {
      if (document.hidden) {
        logAntiCheatEvent('TAB_SWITCH');
        showWarning('Tab switching is not allowed.', true);
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, [isLocked, logAntiCheatEvent, showWarning]);

  const handleEditorChange: OnChange = (value) => {
    if (isLocked) return;
    setCode(value || '');
  };

  const handleRunCode = async () => {
    if (isLocked || isRunning) return;
    setIsRunning(true);
    setOutput(['Running test cases...']);

    const newTestCases = [...testCases];
    const allOutputs = [];

    for (let i = 0; i < newTestCases.length; i++) {
      const testCase = newTestCases[i];
      allOutputs.push(`Running ${testCase.name}...`);
      try {
        const response = await fetch('https://emkc.org/api/v2/piston/execute', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            language: language,
            version: '*',
            files: [{ content: code }],
            stdin: testCase.input,
          }),
        });
        const result = await response.json();
        const runOutput = (result.run.stderr || result.run.stdout || '').trim();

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
    if (window.confirm('Are you sure you want to submit your assessment?')) {
      endAssessment('SUBMITTED');
    }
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
  if (candidate === null) {
    return (
      <div className="flex h-screen items-center justify-center bg-slate-950 text-red-400">
        Candidate not found.
      </div>
    );
  }

  return (
    <div className="flex h-screen flex-col bg-slate-950 select-none">
      {isLocked && (
        <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/80">
          <Card className="border-slate-800 bg-slate-900 p-8 text-center">
            <CardTitle className="text-2xl text-red-400">Assessment Terminated</CardTitle>
            <CardContent className="mt-4">
              <p className="mb-6 text-slate-400">
                {isSubmitting
                  ? 'Submitting your report...'
                  : 'Your session has been locked due to policy violations.'}
              </p>
              {isSubmitting && <Loader2 className="mx-auto h-8 w-8 animate-spin" />}
            </CardContent>
          </Card>
        </div>
      )}
      <Card className="rounded-none border-x-0 border-t-0 border-slate-800 bg-slate-900">
        <CardContent className="flex items-center justify-between p-4">
          <div className="flex items-center space-x-3">
            <FileText className="h-5 w-5 text-slate-400" />
            <div>
              <h1 className="text-lg font-semibold text-white">Two Sum Problem</h1>
              <p className="text-sm text-slate-400">{candidate.name}</p>
            </div>
            <div className="pl-4">
              <Select value={language} onValueChange={(value) => setLanguage(value as Language)}>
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
            <div className="font-mono text-lg font-bold">{formatTime(assessmentTimer)}</div>
          </div>

          <div className="flex items-center space-x-4">
            {warningCount > 0 && (
              <Badge variant="destructive">
                {warningCount} {warningCount > 1 ? 'warnings' : 'warning'}
              </Badge>
            )}
            <Button onClick={handleRunCode} disabled={isLocked || isRunning} size="sm">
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
            options={{ readOnly: isLocked, fontSize: 14, minimap: { enabled: false } }}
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
                <CardContent className="h-full p-0">
                  <CameraComponent onCheatingDetected={handleCheatingDetected} />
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
