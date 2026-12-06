'use client';

import {
  type AudioSegment,
  DualChannelCapture,
} from '@/lib/copilot/audio-capture';
import { DEMO_SCRIPT, demoLineDurationMs } from '@/lib/copilot/demo';
import type {
  CandidateContext,
  CoverageState,
  CoverageStatus,
  PreBrief,
  Speaker,
  SuggestResponse,
  Suggestion,
  TranscriptTurn,
} from '@/lib/copilot/types';

import { useCallback, useEffect, useRef, useState } from 'react';

export type SessionMode = 'idle' | 'live' | 'demo' | 'ended';

const MIN_CANDIDATE_WORDS = 8;
const LIVE_COOLDOWN_MS = 6_000;
const MERGE_GAP_SECONDS = 2.5;
const DEMO_MAX_WAIT_MS = 25_000;

function wordCount(text: string) {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

function keywordHit(text: string, keyword: string): boolean {
  const escaped = keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`\\b${escaped}`, 'i').test(text);
}

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(
      (data as { message?: string }).message ?? `Request failed (${res.status})`
    );
  }
  return data as T;
}

export function useCopilotSession(
  context: CandidateContext | null,
  brief: PreBrief | null
) {
  const [mode, setMode] = useState<SessionMode>('idle');
  const [paused, setPaused] = useState(false);
  const [turns, setTurns] = useState<TranscriptTurn[]>([]);
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [coverage, setCoverage] = useState<Record<string, CoverageState>>({});
  const [thinking, setThinking] = useState(false);
  const [transcribing, setTranscribing] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [blocked, setBlocked] = useState(0);
  const [lastModel, setLastModel] = useState<string | null>(null);
  const [demoIndex, setDemoIndex] = useState(0);
  const [demoSpeed, setDemoSpeed] = useState(1.5);

  // Refs mirror state for async callbacks.
  const turnsRef = useRef<TranscriptTurn[]>([]);
  const suggestionsRef = useRef<Suggestion[]>([]);
  const coverageRef = useRef<Record<string, CoverageState>>({});
  const askedRef = useRef<string[]>([]);
  const inFlightRef = useRef(false);
  const pendingTurnRef = useRef<string | null>(null);
  const lastRequestAtRef = useRef(0);
  const captureRef = useRef<DualChannelCapture | null>(null);
  const demoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const demoClockRef = useRef(0);
  const modeRef = useRef<SessionMode>('idle');
  const contextRef = useRef(context);
  const briefRef = useRef(brief);
  const pausedRef = useRef(false);
  const demoIndexRef = useRef(0);
  const idleWaitersRef = useRef<(() => void)[]>([]);
  const demoGenerationRef = useRef(0);

  useEffect(() => {
    contextRef.current = context;
    briefRef.current = brief;
  }, [context, brief]);

  const updateMode = (next: SessionMode) => {
    modeRef.current = next;
    setMode(next);
  };

  const setTurnsBoth = (next: TranscriptTurn[]) => {
    turnsRef.current = next;
    setTurns(next);
  };
  const setSuggestionsBoth = (next: Suggestion[]) => {
    suggestionsRef.current = next;
    setSuggestions(next);
  };
  const setCoverageBoth = (next: Record<string, CoverageState>) => {
    coverageRef.current = next;
    setCoverage(next);
  };

  const bumpCoverage = useCallback(
    (competencyId: string, status: CoverageStatus, evidence: string) => {
      const current = coverageRef.current[competencyId] ?? {
        status: 'open',
        evidence: [],
      };
      const rank = { open: 0, probed: 1, evidenced: 2 } as const;
      const nextStatus =
        rank[status] > rank[current.status] ? status : current.status;
      const nextEvidence =
        evidence && !current.evidence.includes(evidence)
          ? [...current.evidence, evidence].slice(-3)
          : current.evidence;
      setCoverageBoth({
        ...coverageRef.current,
        [competencyId]: { status: nextStatus, evidence: nextEvidence },
      });
    },
    []
  );

  const requestSuggestions = useCallback(
    async (forTurnId: string) => {
      const ctx = contextRef.current;
      const b = briefRef.current;
      if (!ctx || !b) return;
      if (inFlightRef.current) {
        // Only the newest candidate turn matters once this call returns.
        pendingTurnRef.current = forTurnId;
        return;
      }
      inFlightRef.current = true;
      lastRequestAtRef.current = Date.now();
      setThinking(true);
      try {
        const alreadyAsked = [
          ...turnsRef.current
            .filter(t => t.speaker === 'Interviewer')
            .map(t => t.text),
          ...askedRef.current,
          ...suggestionsRef.current.map(s => s.suggestion),
        ];
        const res = await postJson<SuggestResponse>('/api/copilot/suggest', {
          context: ctx,
          competencies: b.competencies.map(c => ({
            id: c.id,
            name: c.name,
            status: coverageRef.current[c.id]?.status ?? 'open',
          })),
          transcript: turnsRef.current.slice(-14),
          alreadyAsked,
        });
        setError(null);
        setLastModel(res.model);
        if (res.blocked) setBlocked(n => n + res.blocked);
        for (const c of res.coverage) {
          bumpCoverage(c.competencyId, c.status, c.evidence);
        }
        if (res.suggestions.length) {
          const stamp = Date.now();
          const fresh: Suggestion[] = res.suggestions.map((s, i) => ({
            ...s,
            latencyMs: res.latencyMs,
            id: `sug_${stamp}_${i}`,
            forTurnId,
            status: 'new',
          }));
          // Older unanswered cards are superseded by the newest ones.
          setSuggestionsBoth([
            ...suggestionsRef.current.map(s =>
              s.status === 'new' ? { ...s, status: 'dismissed' as const } : s
            ),
            ...fresh,
          ]);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Suggestion failed');
      } finally {
        inFlightRef.current = false;
        setThinking(false);
        const pending = pendingTurnRef.current;
        pendingTurnRef.current = null;
        if (pending && modeRef.current !== 'ended') {
          void requestSuggestions(pending);
        } else {
          const waiters = idleWaitersRef.current;
          idleWaitersRef.current = [];
          waiters.forEach(resolve => resolve());
        }
      }
    },
    [bumpCoverage]
  );

  const addTurn = useCallback(
    (speaker: Speaker, text: string, at: number) => {
      const clean = text.trim();
      if (!clean) return;
      const list = turnsRef.current;
      const last = list[list.length - 1];
      let turn: TranscriptTurn;
      let next: TranscriptTurn[];
      // Live VAD splits long answers; glue consecutive pieces back together.
      if (
        last &&
        last.speaker === speaker &&
        at >= last.at &&
        at - last.at < 60 &&
        modeRef.current === 'live' &&
        at - (last.at + wordCount(last.text) / 2.5) < MERGE_GAP_SECONDS
      ) {
        turn = { ...last, text: `${last.text} ${clean}` };
        next = [...list.slice(0, -1), turn];
      } else {
        turn = {
          id: `t_${Date.now()}_${list.length}`,
          speaker,
          text: clean,
          at,
        };
        next = [...list, turn].sort((a, b) => a.at - b.at);
      }
      setTurnsBoth(next);

      if (speaker !== 'Candidate') return;

      // Instant, local skill ticking from the brief's keywords.
      for (const c of briefRef.current?.competencies ?? []) {
        if (c.keywords.some(k => keywordHit(clean, k))) {
          bumpCoverage(c.id, 'probed', '');
        }
      }

      if (wordCount(turn.text) < MIN_CANDIDATE_WORDS) return;
      const sinceLast = Date.now() - lastRequestAtRef.current;
      if (modeRef.current === 'live' && sinceLast < LIVE_COOLDOWN_MS) {
        pendingTurnRef.current = turn.id;
        setTimeout(() => {
          if (pendingTurnRef.current === turn.id && !inFlightRef.current) {
            pendingTurnRef.current = null;
            void requestSuggestions(turn.id);
          }
        }, LIVE_COOLDOWN_MS - sinceLast);
        return;
      }
      void requestSuggestions(turn.id);
    },
    [bumpCoverage, requestSuggestions]
  );

  const reset = useCallback(() => {
    setTurnsBoth([]);
    setSuggestionsBoth([]);
    setCoverageBoth({});
    askedRef.current = [];
    pendingTurnRef.current = null;
    setBlocked(0);
    setError(null);
    setDemoIndex(0);
    demoIndexRef.current = 0;
    demoClockRef.current = 0;
  }, []);

  // ---- Demo replay -------------------------------------------------------

  /** Resolves once no suggestion call is running (or after maxMs). */
  const waitForSuggestions = (maxMs: number) =>
    new Promise<void>(resolve => {
      if (!inFlightRef.current && !pendingTurnRef.current) return resolve();
      const timer = setTimeout(resolve, maxMs);
      idleWaitersRef.current.push(() => {
        clearTimeout(timer);
        resolve();
      });
    });

  const stopDemoTimer = () => {
    if (demoTimerRef.current) clearTimeout(demoTimerRef.current);
    demoTimerRef.current = null;
  };

  const playDemoFrom = useCallback(
    (index: number, speed: number) => {
      stopDemoTimer();
      // A newer replay (e.g. after pause/resume) supersedes this one.
      const generation = ++demoGenerationRef.current;
      const step = (i: number) => {
        if (i >= DEMO_SCRIPT.length) return;
        const line = DEMO_SCRIPT[i];
        demoTimerRef.current = setTimeout(
          async () => {
            addTurn(line.speaker, line.text, demoClockRef.current);
            // Advance the fake meeting clock at real speaking pace.
            demoClockRef.current += demoLineDurationMs(line.text, 1) / 1000 + 2;
            demoIndexRef.current = i + 1;
            setDemoIndex(i + 1);
            // Like a real interviewer glancing at the panel: let the copilot
            // answer each candidate turn before the next question.
            if (line.speaker === 'Candidate') {
              await waitForSuggestions(DEMO_MAX_WAIT_MS);
            }
            if (
              generation !== demoGenerationRef.current ||
              modeRef.current !== 'demo' ||
              pausedRef.current
            ) {
              return;
            }
            step(i + 1);
          },
          demoLineDurationMs(line.text, speed)
        );
      };
      step(index);
    },
    [addTurn]
  );

  const startDemo = useCallback(() => {
    reset();
    pausedRef.current = false;
    setPaused(false);
    updateMode('demo');
    // First line arrives quickly so the demo starts immediately.
    demoTimerRef.current = setTimeout(() => playDemoFrom(0, demoSpeed), 0);
  }, [demoSpeed, playDemoFrom, reset]);

  // ---- Live capture ------------------------------------------------------

  const handleSegment = useCallback(
    async (segment: AudioSegment) => {
      setTranscribing(n => n + 1);
      try {
        const form = new FormData();
        form.append('audio', segment.wav, 'segment.wav');
        const res = await fetch('/api/copilot/transcribe', {
          method: 'POST',
          body: form,
        });
        const data = (await res.json().catch(() => ({}))) as {
          text?: string;
          message?: string;
        };
        if (!res.ok) throw new Error(data.message ?? 'Transcription failed');
        if (data.text)
          addTurn(segment.speaker, data.text, segment.startedAtMs / 1000);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Transcription failed');
      } finally {
        setTranscribing(n => n - 1);
      }
    },
    [addTurn]
  );

  const startLive = useCallback(async () => {
    reset();
    const capture = new DualChannelCapture(seg => void handleSegment(seg));
    try {
      await capture.start(() => {
        // The shared tab stopped (user clicked "Stop sharing").
        if (modeRef.current === 'live') {
          captureRef.current?.stop();
          captureRef.current = null;
          updateMode('ended');
        }
      });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not start audio capture'
      );
      return false;
    }
    captureRef.current = capture;
    pausedRef.current = false;
    setPaused(false);
    updateMode('live');
    return true;
  }, [handleSegment, reset]);

  const togglePause = useCallback(() => {
    const next = !pausedRef.current;
    pausedRef.current = next;
    setPaused(next);
    captureRef.current?.setPaused(next);
    if (modeRef.current === 'demo') {
      if (next) stopDemoTimer();
      else playDemoFrom(demoIndexRef.current, demoSpeed);
    }
  }, [demoSpeed, playDemoFrom]);

  const end = useCallback(() => {
    stopDemoTimer();
    captureRef.current?.stop();
    captureRef.current = null;
    updateMode('ended');
  }, []);

  useEffect(
    () => () => {
      stopDemoTimer();
      captureRef.current?.stop();
    },
    []
  );

  const levels = useCallback(
    () => captureRef.current?.levels() ?? ([0, 0] as [number, number]),
    []
  );

  // ---- Suggestion actions ------------------------------------------------

  const markUsed = useCallback((id: string) => {
    const s = suggestionsRef.current.find(x => x.id === id);
    if (s) askedRef.current.push(s.suggestion);
    setSuggestionsBoth(
      suggestionsRef.current.map(x =>
        x.id === id ? { ...x, status: 'used' as const } : x
      )
    );
  }, []);

  const dismiss = useCallback((id: string) => {
    setSuggestionsBoth(
      suggestionsRef.current.map(x =>
        x.id === id ? { ...x, status: 'dismissed' as const } : x
      )
    );
  }, []);

  /** Record a question asked outside the live cards (e.g. from the brief). */
  const noteAsked = useCallback((question: string) => {
    askedRef.current.push(question);
  }, []);

  const refresh = useCallback(() => {
    const lastCandidate = [...turnsRef.current]
      .reverse()
      .find(t => t.speaker === 'Candidate');
    if (lastCandidate) void requestSuggestions(lastCandidate.id);
  }, [requestSuggestions]);

  return {
    mode,
    paused,
    turns,
    suggestions,
    coverage,
    thinking,
    transcribing,
    error,
    blocked,
    lastModel,
    demoIndex,
    demoTotal: DEMO_SCRIPT.length,
    demoSpeed,
    setDemoSpeed,
    startDemo,
    startLive,
    togglePause,
    end,
    reset: () => {
      end();
      reset();
      updateMode('idle');
    },
    levels,
    markUsed,
    dismiss,
    noteAsked,
    refresh,
  };
}

export type CopilotSession = ReturnType<typeof useCopilotSession>;
