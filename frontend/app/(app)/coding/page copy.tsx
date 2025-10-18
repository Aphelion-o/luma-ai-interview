'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Activity,
  AlertTriangle,
  Clock,
  Code,
  Eye,
  EyeOff,
  Loader2,
  Play,
  Send,
  Terminal,
  User,
  Zap,
} from 'lucide-react';
import Editor, { OnChange } from '@monaco-editor/react';
import { Alert, AlertDescription } from '@/components/ui/alert';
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

// Typing Analysis Types
interface KeystrokeData {
  key: string;
  timestamp: number;
  position: number;
  action: 'insert' | 'delete' | 'replace';
  language: string;
}

interface TypingPattern {
  averageTypingSpeed: number;
  keystrokeInterval: number;
  deletionRate: number;
  burstTyping: number;
  suspiciousPatterns: string[];
}

interface TypingStats {
  currentWPM: number;
  totalCharacters: number;
  activeTime: number;
  suspiciousActivity: boolean;
}

// Simple Typing Analyzer (avoiding external dependencies)
class TypingAnalyzer {
  private keystrokes: KeystrokeData[] = [];
  private startTime: number = Date.now();
  private language: string;

  constructor(language: string) {
    this.language = language;
  }

  public recordKeystroke(key: string, action: 'insert' | 'delete' | 'replace', position: number) {
    this.keystrokes.push({
      key,
      timestamp: Date.now(),
      position,
      action,
      language: this.language,
    });

    // Keep only last 1000 keystrokes for performance
    if (this.keystrokes.length > 1000) {
      this.keystrokes = this.keystrokes.slice(-1000);
    }
  }

  public analyzePatterns(): TypingPattern {
    if (this.keystrokes.length < 10) {
      return {
        averageTypingSpeed: 0,
        keystrokeInterval: 0,
        deletionRate: 0,
        burstTyping: 0,
        suspiciousPatterns: [],
      };
    }

    const suspiciousPatterns = [];
    const typingSpeed = this.calculateTypingSpeed();
    const intervals = this.calculateIntervals();
    const deletionRate = this.calculateDeletionRate();
    const burstCount = this.detectBursts();

    // Detect suspicious patterns
    if (typingSpeed > 150) suspiciousPatterns.push('Extremely high typing speed');
    if (typingSpeed > 0 && typingSpeed < 10) suspiciousPatterns.push('Unusually low typing speed');
    if (intervals.some((i) => i < 20)) suspiciousPatterns.push('Inhuman typing intervals detected');
    if (deletionRate > 50) suspiciousPatterns.push('Excessive deletion rate');
    if (burstCount > 10) suspiciousPatterns.push('Suspicious burst patterns');

    return {
      averageTypingSpeed: typingSpeed,
      keystrokeInterval:
        intervals.length > 0 ? intervals.reduce((a, b) => a + b, 0) / intervals.length : 0,
      deletionRate,
      burstTyping: burstCount,
      suspiciousPatterns,
    };
  }

  public getStats(): TypingStats {
    const patterns = this.analyzePatterns();
    const totalTime = (Date.now() - this.startTime) / 1000;

    return {
      currentWPM: patterns.averageTypingSpeed,
      totalCharacters: this.keystrokes.reduce((sum, k) => sum + k.key.length, 0),
      activeTime: Math.round(totalTime),
      suspiciousActivity: patterns.suspiciousPatterns.length > 0,
    };
  }

  private calculateTypingSpeed(): number {
    const recentTime = Math.min(300000, Date.now() - this.startTime); // Last 5 minutes
    const insertions = this.keystrokes.filter((k) => k.action === 'insert');
    const characterCount = insertions.reduce((sum, k) => sum + k.key.length, 0);
    const minutes = recentTime / 1000 / 60;
    const wordCount = characterCount / 5;

    return minutes > 0 ? Math.round(wordCount / minutes) : 0;
  }

  private calculateIntervals(): number[] {
    const intervals = [];
    for (let i = 1; i < this.keystrokes.length; i++) {
      const interval = this.keystrokes[i].timestamp - this.keystrokes[i - 1].timestamp;
      if (interval < 5000) intervals.push(interval); // Ignore very long pauses
    }
    return intervals;
  }

  private calculateDeletionRate(): number {
    const total = this.keystrokes.length;
    const deletions = this.keystrokes.filter((k) => k.action === 'delete').length;
    return total > 0 ? (deletions / total) * 100 : 0;
  }

  private detectBursts(): number {
    let burstCount = 0;
    let currentBurst = 0;

    for (let i = 1; i < this.keystrokes.length; i++) {
      const interval = this.keystrokes[i].timestamp - this.keystrokes[i - 1].timestamp;
      if (interval < 100) {
        // Very fast typing
        currentBurst++;
      } else {
        if (currentBurst > 5) burstCount++;
        currentBurst = 0;
      }
    }

    return burstCount;
  }

  public updateLanguage(language: string) {
    this.language = language;
  }

  public exportData() {
    return {
      patterns: this.analyzePatterns(),
      stats: this.getStats(),
      keystrokeCount: this.keystrokes.length,
    };
  }
}

// Define the supported languages and their default code snippets
const languageOptions = {
  javascript: `// Welcome to your JavaScript assessment!
console.log("Hello, World!");`,
  python: `# Welcome to your Python assessment! 
def greet(name):
    print(f"Hello, {name}!")

greet("World")`,
  java: `// Welcome to your Java assessment!
class HelloWorld {
    public static void main(String[] args) {
        System.out.println("Hello, World!"); 
    }
}`,
};

type Language = keyof typeof languageOptions;

interface AntiCheatEvent {
  type: string;
  timestamp: number;
  details?: string;
}

interface CandidateInfo {
  name: string;
  email: string;
  startTime: string;
  systemChecks: {
    camera: boolean;
    microphone: boolean;
    fullscreen: boolean;
    javascript: boolean;
  };
}

const CodingAssessmentPage: React.FC = () => {
  const router = useRouter();

  // Existing state
  const [language, setLanguage] = useState<Language>('javascript');
  const [code, setCode] = useState<string>(languageOptions[language]);
  const [output, setOutput] = useState<string[]>([]);
  const [isRunning, setIsRunning] = useState<boolean>(false);
  const editorRef = useRef(null);

  // Candidate info
  const [candidateInfo, setCandidateInfo] = useState<CandidateInfo | null>(null);
  const [assessmentTimer, setAssessmentTimer] = useState<number>(0);

  // Anti-cheat state
  const [antiCheatEvents, setAntiCheatEvents] = useState<AntiCheatEvent[]>([]);
  const [tabSwitchCount, setTabSwitchCount] = useState<number>(0);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [mouseLeaveCount, setMouseLeaveCount] = useState<number>(0);
  const [keyboardShortcutAttempts, setKeyboardShortcutAttempts] = useState<number>(0);
  const [rightClickAttempts, setRightClickAttempts] = useState<number>(0);
  const [pasteAttempts, setPasteAttempts] = useState<number>(0);
  const [devToolsDetected, setDevToolsDetected] = useState<boolean>(false);
  const [assessmentStartTime] = useState<number>(Date.now());
  const [lastActivityTime, setLastActivityTime] = useState<number>(Date.now());
  const [warningCount, setWarningCount] = useState<number>(0);
  const [isAssessmentLocked, setIsAssessmentLocked] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  // Typing analysis state
  const [typingAnalyzer] = useState<TypingAnalyzer>(() => new TypingAnalyzer(language));
  const [typingStats, setTypingStats] = useState<TypingStats | null>(null);
  const [typingPattern, setTypingPattern] = useState<TypingPattern | null>(null);

  // Assessment time limit (30 minutes)
  const TIME_LIMIT = 30 * 60; // 30 minutes in seconds

  // Anti-cheat thresholds (excluding paste attempts from termination)
  const MAX_TAB_SWITCHES = 5;
  const MAX_MOUSE_LEAVES = 8;
  const MAX_KEYBOARD_ATTEMPTS = 5;
  const MAX_RIGHT_CLICKS = 5;
  const MAX_WARNINGS = 8;

  // Check if user came from start page
  useEffect(() => {
    // In production, you would check sessionStorage, but for this demo we'll use a fallback
    const storedCandidateInfo =
      typeof window !== 'undefined' ? sessionStorage?.getItem('candidateInfo') : null;

    if (storedCandidateInfo) {
      try {
        const info: CandidateInfo = JSON.parse(storedCandidateInfo);
        setCandidateInfo(info);
      } catch (error) {
        console.error('Invalid candidate info:', error);
        // Set fallback candidate info for demo
        setCandidateInfo({
          name: 'Demo User',
          email: 'demo@example.com',
          startTime: new Date().toISOString(),
          systemChecks: { camera: true, microphone: true, fullscreen: true, javascript: true },
        });
      }
    } else {
      // Set fallback candidate info for demo
      setCandidateInfo({
        name: 'Demo User',
        email: 'demo@example.com',
        startTime: new Date().toISOString(),
        systemChecks: { camera: true, microphone: true, fullscreen: true, javascript: true },
      });
    }
  }, []);

  // Assessment timer
  useEffect(() => {
    if (isAssessmentLocked || isSubmitting) return;

    const interval = setInterval(() => {
      setAssessmentTimer((prev) => {
        const newTime = prev + 1;
        if (newTime >= TIME_LIMIT) {
          handleTimeUp();
        }
        return newTime;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [isAssessmentLocked, isSubmitting]);

  // Typing analysis updates
  useEffect(() => {
    const interval = setInterval(() => {
      if (typingAnalyzer && !isSubmitting) {
        const stats = typingAnalyzer.getStats();
        const patterns = typingAnalyzer.analyzePatterns();

        setTypingStats(stats);
        setTypingPattern(patterns);

        // Log suspicious typing patterns
        if (patterns.suspiciousPatterns.length > 0) {
          patterns.suspiciousPatterns.forEach((pattern) => {
            logAntiCheatEvent('SUSPICIOUS_TYPING_PATTERN', pattern);
          });

          if (stats.suspiciousActivity) {
            showWarning('Unusual typing patterns detected.', false);
          }
        }
      }
    }, 3000); // Update every 3 seconds

    return () => clearInterval(interval);
  }, [typingAnalyzer, isSubmitting, logAntiCheatEvent, showWarning]);

  const handleTimeUp = useCallback(() => {
    if (isSubmitting) return;
    logAntiCheatEvent('TIME_LIMIT_EXCEEDED');
    endAssessment('TIME_UP');
  }, [isSubmitting]);

  const endAssessment = useCallback(
    (reason: 'SUBMITTED' | 'TIME_UP' | 'VIOLATIONS' | 'SYSTEM_ERROR') => {
      if (isSubmitting) return;
      setIsSubmitting(true);

      // Get final typing analysis
      const finalTypingData = typingAnalyzer.exportData();

      // Generate assessment report
      const report = {
        candidate: candidateInfo || {
          name: 'Unknown',
          email: 'unknown@example.com',
          startTime: new Date().toISOString(),
        },
        endTime: new Date().toISOString(),
        duration: Math.round((Date.now() - assessmentStartTime) / 1000),
        completionStatus: reason,
        code,
        language,
        antiCheatSummary: {
          tabSwitches: tabSwitchCount,
          mouseLeaves: mouseLeaveCount,
          keyboardAttempts: keyboardShortcutAttempts,
          rightClickAttempts,
          pasteAttempts,
          devToolsDetected,
          warnings: warningCount,
          totalEvents: antiCheatEvents.length,
        },
        typingAnalysis: {
          patterns: finalTypingData.patterns,
          stats: finalTypingData.stats,
          keystrokeCount: finalTypingData.keystrokeCount,
          suspiciousActivity: finalTypingData.stats.suspiciousActivity,
        },
        events: antiCheatEvents,
        submissionId: `SUB-${Date.now()}-${Math.random().toString(36).substr(2, 9).toUpperCase()}`,
      };

      // Store report in sessionStorage for the test-ended page
      sessionStorage.setItem('assessmentReport', JSON.stringify(report));

      // Navigate to test ended page with status
      router.push(`/test-ended?status=${reason}`);
    },
    [
      isSubmitting,
      candidateInfo,
      assessmentStartTime,
      code,
      language,
      tabSwitchCount,
      mouseLeaveCount,
      keyboardShortcutAttempts,
      rightClickAttempts,
      pasteAttempts,
      devToolsDetected,
      warningCount,
      antiCheatEvents,
    ]
  );

  const formatTime = (seconds: number) => {
    const remainingSeconds = Math.max(0, TIME_LIMIT - seconds);
    const minutes = Math.floor(remainingSeconds / 60);
    const secs = remainingSeconds % 60;
    return `${minutes.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  // Log anti-cheat events (not shown to user)
  const logAntiCheatEvent = useCallback((type: string, details?: string) => {
    const event: AntiCheatEvent = {
      type,
      timestamp: Date.now(),
      details,
    };

    setAntiCheatEvents((prev) => [...prev, event]);

    // In a real application, send this to your backend silently
    // sendAntiCheatEventToServer(event);
  }, []);

  // Show warning to user and handle violations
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

      // Show toast-like notification
      const toast = document.createElement('div');
      toast.className =
        'fixed top-4 right-4 bg-red-500 text-white px-4 py-3 rounded-lg shadow-lg z-50 text-sm max-w-sm';
      toast.innerHTML = `
      <div class="flex items-start gap-2">
        <svg class="w-5 h-5 mt-0.5 flex-shrink-0" fill="currentColor" viewBox="0 0 20 20">
          <path fill-rule="evenodd" d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z" clip-rule="evenodd"/>
        </svg>
        <span>${message}</span>
      </div>
    `;
      document.body.appendChild(toast);

      setTimeout(() => {
        if (document.body.contains(toast)) {
          toast.style.opacity = '0';
          toast.style.transform = 'translateX(100%)';
          setTimeout(() => document.body.removeChild(toast), 300);
        }
      }, 5000);
    },
    [logAntiCheatEvent, endAssessment]
  );

  // Handle visibility change (tab switching)
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (isSubmitting) return;

      if (document.hidden) {
        setTabSwitchCount((prev) => {
          const newCount = prev + 1;
          logAntiCheatEvent('TAB_SWITCH_AWAY', `Switch count: ${newCount}`);

          if (newCount >= MAX_TAB_SWITCHES) {
            showWarning(
              'Multiple tab switches detected. Please stay focused on the assessment.',
              true
            );
          }

          return newCount;
        });
      } else {
        logAntiCheatEvent('TAB_SWITCH_BACK');
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, [logAntiCheatEvent, showWarning, isSubmitting]);

  // Handle window focus/blur events
  useEffect(() => {
    const handleBlur = () => {
      if (isSubmitting) return;
      logAntiCheatEvent('WINDOW_BLUR');
    };

    const handleFocus = () => {
      if (isSubmitting) return;
      logAntiCheatEvent('WINDOW_FOCUS');
      setLastActivityTime(Date.now());
    };

    window.addEventListener('blur', handleBlur);
    window.addEventListener('focus', handleFocus);

    return () => {
      window.removeEventListener('blur', handleBlur);
      window.removeEventListener('focus', handleFocus);
    };
  }, [logAntiCheatEvent, isSubmitting]);

  // Handle mouse leave detection
  useEffect(() => {
    const handleMouseLeave = () => {
      if (isSubmitting) return;
      setMouseLeaveCount((prev) => {
        const newCount = prev + 1;
        logAntiCheatEvent('MOUSE_LEAVE', `Leave count: ${newCount}`);

        if (newCount >= MAX_MOUSE_LEAVES) {
          showWarning('Excessive movement outside the assessment area detected.', true);
        }

        return newCount;
      });
    };

    const handleMouseEnter = () => {
      if (isSubmitting) return;
      logAntiCheatEvent('MOUSE_ENTER');
      setLastActivityTime(Date.now());
    };

    document.addEventListener('mouseleave', handleMouseLeave);
    document.addEventListener('mouseenter', handleMouseEnter);

    return () => {
      document.removeEventListener('mouseleave', handleMouseLeave);
      document.removeEventListener('mouseenter', handleMouseEnter);
    };
  }, [logAntiCheatEvent, showWarning, isSubmitting]);

  // Detect suspicious keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (isSubmitting) return;
      setLastActivityTime(Date.now());

      // Detect paste attempts and block them
      if ((event.ctrlKey && event.key === 'v') || (event.metaKey && event.key === 'v')) {
        event.preventDefault();
        setPasteAttempts((prev) => {
          const newCount = prev + 1;
          logAntiCheatEvent('PASTE_BLOCKED', `Attempt ${newCount}`);
          showWarning('Paste is disabled during the assessment.', false);
          return newCount;
        });
        return;
      }

      // Detect other suspicious shortcuts (but allow some basic editing)
      const suspiciousShortcuts = [
        { key: 'F12', desc: 'Developer Tools' },
        { key: 'I', ctrl: true, shift: true, desc: 'Developer Tools' },
        { key: 'J', ctrl: true, shift: true, desc: 'Console' },
        { key: 'U', ctrl: true, desc: 'View Source' },
        { key: 'S', ctrl: true, desc: 'Save Page' },
        { key: 'Tab', alt: true, desc: 'Alt+Tab' },
        { key: 'F4', alt: true, desc: 'Alt+F4' },
      ];

      for (const shortcut of suspiciousShortcuts) {
        if (
          event.key === shortcut.key &&
          (!shortcut.ctrl || event.ctrlKey) &&
          (!shortcut.shift || event.shiftKey) &&
          (!shortcut.alt || event.altKey)
        ) {
          event.preventDefault();
          setKeyboardShortcutAttempts((prev) => {
            const newCount = prev + 1;
            logAntiCheatEvent('SUSPICIOUS_SHORTCUT', `${shortcut.desc} - Attempt ${newCount}`);

            if (newCount >= MAX_KEYBOARD_ATTEMPTS) {
              showWarning('Suspicious keyboard shortcuts detected.', true);
            }

            return newCount;
          });
          break;
        }
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [logAntiCheatEvent, showWarning, isSubmitting]);

  // Prevent right-click context menu
  useEffect(() => {
    const handleContextMenu = (event: MouseEvent) => {
      if (isSubmitting) return;
      event.preventDefault();
      setRightClickAttempts((prev) => {
        const newCount = prev + 1;
        logAntiCheatEvent('RIGHT_CLICK_ATTEMPT', `Attempt ${newCount}`);

        if (newCount >= MAX_RIGHT_CLICKS) {
          showWarning('Right-click is disabled during assessment.', true);
        }

        return newCount;
      });
    };

    document.addEventListener('contextmenu', handleContextMenu);
    return () => document.removeEventListener('contextmenu', handleContextMenu);
  }, [logAntiCheatEvent, showWarning, isSubmitting]);

  // Detect developer tools
  useEffect(() => {
    const detectDevTools = () => {
      if (isSubmitting) return;
      const threshold = 160;

      if (
        window.outerHeight - window.innerHeight > threshold ||
        window.outerWidth - window.innerWidth > threshold
      ) {
        if (!devToolsDetected) {
          setDevToolsDetected(true);
          logAntiCheatEvent('DEVTOOLS_DETECTED');
          showWarning('Developer tools detected. Please close them to continue.', false);
        }
      } else {
        if (devToolsDetected) {
          setDevToolsDetected(false);
          logAntiCheatEvent('DEVTOOLS_CLOSED');
        }
      }
    };

    const interval = setInterval(detectDevTools, 2000);
    return () => clearInterval(interval);
  }, [devToolsDetected, logAntiCheatEvent, showWarning, isSubmitting]);

  // Handle fullscreen change
  useEffect(() => {
    const handleFullscreenChange = () => {
      if (isSubmitting) return;
      const isCurrentlyFullscreen = !!document.fullscreenElement;
      setIsFullscreen(isCurrentlyFullscreen);

      if (!isCurrentlyFullscreen) {
        logAntiCheatEvent('FULLSCREEN_EXITED');
        showWarning('Please return to fullscreen mode.', false);
      }
    };

    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', handleFullscreenChange);
  }, [logAntiCheatEvent, showWarning, isSubmitting]);

  // Prevent navigation away from page
  useEffect(() => {
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      if (isSubmitting) return;
      const message = 'Are you sure you want to leave? Your assessment progress will be lost.';
      event.returnValue = message;
      return message;
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isSubmitting]);

  // Existing handlers
  const handleEditorChange: OnChange = (value, event) => {
    if (isAssessmentLocked || isSubmitting) return;
    setCode(value || '');
    setLastActivityTime(Date.now());
    logAntiCheatEvent('CODE_CHANGE');

    // Track typing patterns
    if (event && event.changes) {
      event.changes.forEach((change) => {
        const action =
          change.text === '' && change.rangeLength > 0
            ? 'delete'
            : change.text !== '' && change.rangeLength > 0
              ? 'replace'
              : 'insert';

        typingAnalyzer.recordKeystroke(change.text || '[DELETE]', action, change.rangeOffset);
      });
    }
  };

  const handleLanguageChange = (newLanguage: Language) => {
    if (isAssessmentLocked || isSubmitting) return;
    setLanguage(newLanguage);
    setCode(languageOptions[newLanguage]);
    setOutput([]);
    typingAnalyzer.updateLanguage(newLanguage);
    logAntiCheatEvent('LANGUAGE_CHANGE', newLanguage);
  };

  const handleRunCode = () => {
    if (isAssessmentLocked || isSubmitting) return;
    setIsRunning(true);
    setOutput(['Running code...']);
    logAntiCheatEvent('CODE_EXECUTION', language);

    setTimeout(() => {
      if (language === 'javascript') {
        try {
          const capturedLogs: string[] = [];
          const originalLog = console.log;

          console.log = (...args) => {
            capturedLogs.push(args.map((arg) => JSON.stringify(arg, null, 2)).join(' '));
          };

          new Function(code)();
          console.log = originalLog;

          setOutput(
            capturedLogs.length > 0 ? capturedLogs : ['Code executed successfully. No output.']
          );
        } catch (error) {
          if (error instanceof Error) {
            setOutput([`Error: ${error.message}`]);
          } else {
            setOutput(['An unknown error occurred.']);
          }
        }
      } else {
        setOutput([
          `Running ${language} code is not supported in this demo.`,
          'This would be executed on a server.',
        ]);
      }
      setIsRunning(false);
    }, 1000);
  };

  const handleSubmitAssessment = () => {
    if (isSubmitting) return;

    const confirmed = window.confirm(
      'Are you sure you want to submit your assessment? This action cannot be undone.'
    );
    if (confirmed) {
      logAntiCheatEvent('ASSESSMENT_SUBMITTED_BY_USER');
      endAssessment('SUBMITTED');
    }
  };

  if (!candidateInfo) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950">
        <Card className="border-slate-800 bg-slate-900">
          <CardContent className="flex items-center space-x-4 p-6">
            <Loader2 className="h-6 w-6 animate-spin text-blue-400" />
            <div>
              <h3 className="font-semibold text-white">Loading...</h3>
              <p className="text-slate-400">Preparing your assessment...</p>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (isSubmitting) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950">
        <Card className="border-slate-800 bg-slate-900">
          <CardContent className="flex flex-col items-center space-y-4 p-8">
            <Loader2 className="h-12 w-12 animate-spin text-blue-400" />
            <div className="text-center">
              <h3 className="text-lg font-semibold text-white">Submitting Assessment...</h3>
              <p className="text-slate-400">Please wait while we process your submission.</p>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  const timeRemaining = TIME_LIMIT - assessmentTimer;
  const isLowTime = timeRemaining <= 300; // Less than 5 minutes

  return (
    <div className="flex h-screen flex-col bg-slate-950 select-none">
      {/* Header */}
      <Card className="rounded-none border-x-0 border-t-0 border-slate-800 bg-slate-900">
        <CardContent className="flex items-center justify-between p-4">
          {/* Candidate Info */}
          <div className="flex items-center space-x-3">
            <User className="h-5 w-5 text-slate-400" />
            <div>
              <h1 className="text-lg font-semibold text-white">Coding Assessment</h1>
              <p className="text-sm text-slate-400">{candidateInfo.name}</p>
            </div>
          </div>

          {/* Timer */}
          <div className="flex items-center space-x-2">
            <Clock className={`h-5 w-5 ${isLowTime ? 'text-red-400' : 'text-green-400'}`} />
            <div
              className={`font-mono text-lg font-bold ${isLowTime ? 'text-red-400' : 'text-green-400'}`}
            >
              {formatTime(assessmentTimer)}
            </div>
          </div>

          {/* Controls */}
          <div className="flex items-center space-x-4">
            {/* Warning indicators */}
            <div className="flex items-center space-x-2 text-sm">
              {devToolsDetected && (
                <Badge variant="destructive" className="flex items-center gap-1">
                  <EyeOff className="h-3 w-3" />
                  DevTools
                </Badge>
              )}
              {typingStats?.suspiciousActivity && (
                <Badge variant="destructive" className="flex items-center gap-1">
                  <Activity className="h-3 w-3" />
                  Typing
                </Badge>
              )}
              {warningCount > 0 && (
                <Badge variant="secondary" className="flex items-center gap-1">
                  <AlertTriangle className="h-3 w-3" />
                  {warningCount} warnings
                </Badge>
              )}
              {typingStats && (
                <Badge variant="outline" className="flex items-center gap-1">
                  <Zap className="h-3 w-3" />
                  {typingStats.currentWPM} WPM
                </Badge>
              )}
            </div>

            {/* Language Selector */}
            <Select value={language} onValueChange={handleLanguageChange}>
              <SelectTrigger className="w-32 border-slate-700 bg-slate-800 text-white">
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="border-slate-700 bg-slate-800">
                <SelectItem value="javascript">JavaScript</SelectItem>
                <SelectItem value="python">Python</SelectItem>
                <SelectItem value="java">Java</SelectItem>
              </SelectContent>
            </Select>

            {/* Action Buttons */}
            <Button
              onClick={handleRunCode}
              disabled={isRunning}
              className="bg-blue-600 hover:bg-blue-700"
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
                  Run Code
                </>
              )}
            </Button>

            <Button
              onClick={handleSubmitAssessment}
              className="bg-green-600 hover:bg-green-700"
              size="sm"
            >
              <Send className="mr-2 h-4 w-4" />
              Submit
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Main Content */}
      <div className="flex flex-1 overflow-hidden">
        {/* Code Editor */}
        <div className="flex-1 border-r border-slate-800">
          <Editor
            height="100%"
            language={language}
            value={code}
            onChange={handleEditorChange}
            theme="vs-dark"
            options={{
              selectOnLineNumbers: true,
              fontSize: 14,
              minimap: { enabled: false },
              contextmenu: false,
              copyWithSyntaxHighlighting: false,
              scrollBeyondLastLine: false,
              automaticLayout: true,
            }}
          />
        </div>

        {/* Output Panel */}
        <div className="w-2/5 bg-slate-900">
          <Card className="h-full rounded-none border-r-0 border-b-0 border-slate-800 bg-slate-900">
            <CardHeader className="border-b border-slate-800 pb-3">
              <CardTitle className="flex items-center gap-2 text-white">
                <Terminal className="h-4 w-4" />
                Console Output
              </CardTitle>
            </CardHeader>
            <CardContent className="h-full">
              <pre className="h-full overflow-auto p-4 font-mono text-sm whitespace-pre-wrap text-slate-300">
                {output.join('\n') || 'No output yet. Run your code to see results.'}
              </pre>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Low time warning */}
      {isLowTime && (
        <Alert className="fixed bottom-4 left-4 max-w-sm">
          <AlertTriangle className="h-4-w text-red-400" />
          <AlertDescription className="text-red-200">
            Less than 5 minutes remaining!
          </AlertDescription>
        </Alert>
      )}
    </div>
  );
};

export default CodingAssessmentPage;
