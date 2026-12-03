'use client';

import { LivePanel } from '@/components/copilot/live-panel';
import { PreBriefPanel } from '@/components/copilot/pre-brief-panel';
import { ScorecardPanel } from '@/components/copilot/scorecard-panel';
import {
  type SessionMode,
  useCopilotSession,
} from '@/components/copilot/use-copilot-session';
import { Badge } from '@/components/ui/badge';
import { api } from '@/convex/_generated/api';
import { buildCandidateContext } from '@/lib/copilot/context';
import { DEMO_CANDIDATE_ID, DEMO_CONTEXT } from '@/lib/copilot/demo';
import type {
  CandidateContext,
  PreBrief,
  Scorecard,
} from '@/lib/copilot/types';
import { cn } from '@/lib/utils';

import { Suspense, useEffect, useMemo, useState } from 'react';

import { useSearchParams } from 'next/navigation';

import { useQuery } from 'convex/react';
import { Sparkles } from 'lucide-react';

type Tab = 'brief' | 'live' | 'scorecard';

const BRIEF_CACHE_PREFIX = 'copilot-brief:';

function readCachedBrief(
  id: string
): { brief: PreBrief; savedAt: number } | null {
  try {
    const raw = localStorage.getItem(BRIEF_CACHE_PREFIX + id);
    return raw
      ? (JSON.parse(raw) as { brief: PreBrief; savedAt: number })
      : null;
  } catch {
    return null;
  }
}

function writeCachedBrief(id: string, brief: PreBrief) {
  try {
    localStorage.setItem(
      BRIEF_CACHE_PREFIX + id,
      JSON.stringify({ brief, savedAt: Date.now() })
    );
  } catch {
    // Storage unavailable: the brief just won't survive a reload.
  }
}

function RecordingIndicator({
  mode,
  paused,
}: {
  mode: SessionMode;
  paused: boolean;
}) {
  if (mode === 'live') {
    return (
      <Badge
        className={cn(
          'gap-2 px-3 py-1 text-sm',
          paused ? 'bg-amber-100 text-amber-900' : 'bg-red-600 text-white'
        )}
      >
        <span
          className={cn(
            'h-2 w-2 rounded-full',
            paused ? 'bg-amber-500' : 'animate-pulse bg-white'
          )}
        />
        {paused ? 'Paused · not recording' : 'REC · consent confirmed'}
      </Badge>
    );
  }
  if (mode === 'demo') {
    return (
      <Badge className="gap-2 bg-violet-600 px-3 py-1 text-sm text-white">
        <span className="h-2 w-2 animate-pulse rounded-full bg-white" />
        {paused ? 'Demo paused' : 'Demo replay · no audio captured'}
      </Badge>
    );
  }
  return (
    <Badge variant="outline" className="gap-2 px-3 py-1 text-sm">
      <span className="bg-muted-foreground h-2 w-2 rounded-full" />
      Not recording
    </Badge>
  );
}

function CopilotWorkspace({
  candidateId,
  context,
}: {
  candidateId: string;
  context: CandidateContext;
}) {
  const [tab, setTab] = useState<Tab>('brief');
  const [brief, setBrief] = useState<PreBrief | null>(null);
  const [briefSavedAt, setBriefSavedAt] = useState<number | null>(null);
  const [briefLoading, setBriefLoading] = useState(false);
  const [briefError, setBriefError] = useState<string | null>(null);
  const [scorecard, setScorecard] = useState<Scorecard | null>(null);
  const [scoreLoading, setScoreLoading] = useState(false);
  const [scoreError, setScoreError] = useState<string | null>(null);

  const session = useCopilotSession(context, brief);

  // localStorage only exists in the browser, so restore after hydration.
  useEffect(() => {
    const cached = readCachedBrief(candidateId);
    if (cached) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setBrief(cached.brief);
      setBriefSavedAt(cached.savedAt);
    }
  }, [candidateId]);

  const generateBrief = async () => {
    setBriefLoading(true);
    setBriefError(null);
    try {
      const res = await fetch('/api/copilot/brief', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ context }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message ?? 'Could not build the brief');
      setBrief(data as PreBrief);
      setBriefSavedAt(Date.now());
      writeCachedBrief(candidateId, data as PreBrief);
    } catch (err) {
      setBriefError(
        err instanceof Error ? err.message : 'Could not build the brief'
      );
    } finally {
      setBriefLoading(false);
    }
  };

  const generateScorecard = async (notes = '') => {
    if (!brief) return;
    setScoreLoading(true);
    setScoreError(null);
    try {
      const res = await fetch('/api/copilot/scorecard', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          context,
          competencies: brief.competencies.map(c => ({
            id: c.id,
            name: c.name,
          })),
          transcript: session.turns,
          interviewerNotes: notes,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok)
        throw new Error(data.message ?? 'Could not draft the scorecard');
      setScorecard(data as Scorecard);
    } catch (err) {
      setScoreError(
        err instanceof Error ? err.message : 'Could not draft the scorecard'
      );
    } finally {
      setScoreLoading(false);
    }
  };

  const endInterview = () => {
    session.end();
    setTab('scorecard');
    if (session.turns.length > 0) void generateScorecard();
  };

  const tabs: { id: Tab; label: string }[] = [
    { id: 'brief', label: 'Pre-brief' },
    { id: 'live', label: 'Live' },
    { id: 'scorecard', label: 'Scorecard' },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="bg-muted inline-flex rounded-lg p-1">
          {tabs.map(t => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={cn(
                'rounded-md px-4 py-1.5 text-sm font-medium transition-colors',
                tab === t.id
                  ? 'bg-background shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              {t.label}
            </button>
          ))}
        </div>
        <RecordingIndicator mode={session.mode} paused={session.paused} />
      </div>

      {/* Panels stay mounted so their local state survives tab switches. */}
      <div className={tab === 'brief' ? '' : 'hidden'}>
        <PreBriefPanel
          context={context}
          brief={brief}
          loading={briefLoading}
          error={briefError}
          cachedAt={briefSavedAt}
          onGenerate={() => void generateBrief()}
          onAsked={session.noteAsked}
        />
      </div>
      <div className={tab === 'live' ? '' : 'hidden'}>
        <LivePanel
          session={{
            ...session,
            // A new interview starts with a blank scorecard.
            startDemo: () => {
              setScorecard(null);
              session.startDemo();
            },
            startLive: () => {
              setScorecard(null);
              return session.startLive();
            },
          }}
          brief={brief}
          onEnd={endInterview}
        />
      </div>
      <div className={tab === 'scorecard' ? '' : 'hidden'}>
        <ScorecardPanel
          context={context}
          turns={session.turns}
          scorecard={scorecard}
          setScorecard={setScorecard}
          loading={scoreLoading}
          error={scoreError}
          onGenerate={notes => void generateScorecard(notes)}
        />
      </div>
    </div>
  );
}

function CopilotPage() {
  const searchParams = useSearchParams();
  const candidates = useQuery(api.resume.getCandidates);
  const jobs = useQuery(api.resume.getJobs);
  const [selectedId, setSelectedId] = useState<string>(
    searchParams.get('candidate') ?? DEMO_CANDIDATE_ID
  );

  const context = useMemo<CandidateContext | null>(() => {
    if (selectedId === DEMO_CANDIDATE_ID) return DEMO_CONTEXT;
    const candidate = candidates?.find(c => c._id === selectedId);
    if (!candidate) return null;
    const job = jobs?.find(j => j._id === candidate.jobId) ?? null;
    return buildCandidateContext(candidate, job);
  }, [selectedId, candidates, jobs]);

  const jobTitle = (jobId: string) =>
    jobs?.find(j => j._id === jobId)?.title ?? 'Unknown role';

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-3xl font-bold tracking-tight">
            <Sparkles className="text-primary h-7 w-7" />
            Interviewer Copilot
          </h1>
          <p className="text-muted-foreground">
            A pre-brief before the call, grounded follow-ups during it, and a
            draft scorecard after.
          </p>
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="candidate" className="text-muted-foreground text-xs">
            Candidate
          </label>
          <select
            id="candidate"
            className="bg-background min-w-72 rounded-md border px-3 py-2 text-sm"
            value={selectedId}
            onChange={e => setSelectedId(e.target.value)}
          >
            <option value={DEMO_CANDIDATE_ID}>
              Neha Iyer (sample) · Backend Engineer (Python)
            </option>
            {candidates?.map(c => (
              <option key={c._id} value={c._id}>
                {c.name} · {jobTitle(c.jobId)}
                {c.resumeScore !== undefined ? ` · ${c.resumeScore}/100` : ''}
              </option>
            ))}
          </select>
        </div>
      </div>

      {context ? (
        <CopilotWorkspace
          key={selectedId}
          candidateId={selectedId}
          context={context}
        />
      ) : (
        <p className="text-muted-foreground py-12 text-center">
          Loading candidate…
        </p>
      )}
    </div>
  );
}

export default function InterviewerCopilotPage() {
  return (
    <Suspense>
      <CopilotPage />
    </Suspense>
  );
}
