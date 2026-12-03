'use client';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import type { PreBrief, Suggestion } from '@/lib/copilot/types';
import { cn } from '@/lib/utils';

import { useEffect, useRef, useState } from 'react';

import {
  Check,
  CheckCircle2,
  Circle,
  CircleDot,
  Headphones,
  Loader2,
  Mic,
  MonitorSpeaker,
  Pause,
  Play,
  RefreshCw,
  ShieldCheck,
  Square,
  X,
} from 'lucide-react';

import { Evidence } from './source-badge';
import type { CopilotSession } from './use-copilot-session';

function stamp(at: number) {
  return `${String(Math.floor(at / 60)).padStart(2, '0')}:${String(Math.floor(at % 60)).padStart(2, '0')}`;
}

const TYPE_LABELS: Record<string, string> = {
  probe_depth: 'Probe depth',
  verify_claim: 'Verify claim',
  clarify_ownership: 'Their part',
  competency_pivot: 'Pivot',
  coding_followup: 'Coding round',
};

function LevelMeter({
  level,
  label,
  icon,
}: {
  level: number;
  label: string;
  icon: React.ReactNode;
}) {
  const pct = Math.min(100, Math.round(Math.sqrt(level) * 250));
  return (
    <div className="flex items-center gap-2 text-xs">
      {icon}
      <span className="w-20">{label}</span>
      <div className="bg-muted h-1.5 flex-1 overflow-hidden rounded-full">
        <div
          className="h-full bg-green-500 transition-[width] duration-100"
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

function SuggestionCard({
  suggestion,
  index,
  skillName,
  onUse,
  onDismiss,
}: {
  suggestion: Suggestion;
  index: number;
  skillName?: string;
  onUse: () => void;
  onDismiss: () => void;
}) {
  return (
    <div className="border-primary/40 bg-primary/5 animate-in fade-in rounded-lg border p-4 duration-300">
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Badge>
            {TYPE_LABELS[suggestion.followUpType] ?? suggestion.followUpType}
          </Badge>
          {skillName && <Badge variant="secondary">{skillName}</Badge>}
        </div>
        <div className="flex gap-1">
          <Button
            size="sm"
            variant="outline"
            onClick={onUse}
            title={`Mark as asked (Alt+${index + 1})`}
          >
            <Check className="h-4 w-4" /> Asked
            <kbd className="text-muted-foreground ml-1 text-[10px]">
              Alt+{index + 1}
            </kbd>
          </Button>
          <Button
            size="icon"
            variant="ghost"
            onClick={onDismiss}
            title="Dismiss (Alt+D)"
          >
            <X className="h-4 w-4" />
          </Button>
        </div>
      </div>
      <p className="text-[15px] leading-snug font-medium">
        {suggestion.suggestion}
      </p>
      {suggestion.rationale && (
        <p className="text-muted-foreground mt-1 text-xs">
          Because: {suggestion.rationale}
        </p>
      )}
      <Evidence source={suggestion.source} quote={suggestion.evidence} />
      {suggestion.latencyMs !== undefined && (
        <p className="text-muted-foreground mt-2 text-right text-[10px]">
          {(suggestion.latencyMs / 1000).toFixed(1)}s after the answer
        </p>
      )}
    </div>
  );
}

interface LivePanelProps {
  session: CopilotSession;
  brief: PreBrief | null;
  onEnd: () => void;
}

export function LivePanel({ session, brief, onEnd }: LivePanelProps) {
  const [consent, setConsent] = useState(false);
  const [levels, setLevels] = useState<[number, number]>([0, 0]);
  const transcriptRef = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);

  const {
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
    levels: readLevels,
  } = session;
  const running = mode === 'live' || mode === 'demo';
  const active = suggestions.filter(s => s.status === 'new').slice(-2);
  const used = suggestions.filter(s => s.status === 'used');
  const competencies = brief?.competencies ?? [];
  const touched = competencies.filter(
    c => (coverage[c.id]?.status ?? 'open') !== 'open'
  ).length;

  // Level meters while capturing.
  useEffect(() => {
    if (mode !== 'live') return;
    const id = setInterval(() => setLevels(readLevels()), 120);
    return () => clearInterval(id);
  }, [mode, readLevels]);

  // Follow the transcript only if the reader is already at the bottom.
  useEffect(() => {
    const el = transcriptRef.current;
    if (el && stickToBottom.current) el.scrollTop = el.scrollHeight;
  }, [turns]);

  // Keyboard shortcuts from the design doc.
  useEffect(() => {
    if (!running) return;
    const onKey = (e: KeyboardEvent) => {
      if (!e.altKey) return;
      const key = e.key.toLowerCase();
      if (key === '1' && active[0]) session.markUsed(active[0].id);
      else if (key === '2' && active[1]) session.markUsed(active[1].id);
      else if (key === 'd' && active[0]) session.dismiss(active[0].id);
      else if (key === 'n') session.refresh();
      else if (key === 'm') session.togglePause();
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [running, active, session]);

  if (!brief) {
    return (
      <Card>
        <CardContent className="text-muted-foreground py-12 text-center text-sm">
          Generate the pre-brief first: live suggestions use its skills and
          evidence.
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <div className="space-y-4 lg:col-span-2">
        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <CardTitle className="text-base">Suggested next</CardTitle>
              <div className="flex items-center gap-2">
                {thinking && (
                  <span className="text-muted-foreground flex items-center gap-1 text-xs">
                    <Loader2 className="h-3 w-3 animate-spin" /> thinking
                  </span>
                )}
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={session.refresh}
                  disabled={!running || thinking}
                  title="Suggest now (Alt+N)"
                >
                  <RefreshCw className="h-4 w-4" />
                </Button>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            {active.length === 0 ? (
              <p className="text-muted-foreground py-6 text-center text-sm">
                {running
                  ? 'Suggestions appear after the candidate finishes an answer.'
                  : 'Start live mode or the demo to get follow-up suggestions.'}
              </p>
            ) : (
              active.map((s, i) => (
                <SuggestionCard
                  key={s.id}
                  suggestion={s}
                  index={i}
                  skillName={
                    competencies.find(c => c.id === s.competencyId)?.name
                  }
                  onUse={() => session.markUsed(s.id)}
                  onDismiss={() => session.dismiss(s.id)}
                />
              ))
            )}
            {used.length > 0 && (
              <div className="pt-2">
                <p className="text-muted-foreground mb-1 text-xs font-semibold tracking-wide uppercase">
                  Asked
                </p>
                <ul className="text-muted-foreground space-y-1 text-sm">
                  {used.map(s => (
                    <li key={s.id} className="flex gap-2">
                      <Check className="mt-0.5 h-4 w-4 shrink-0 text-green-600" />
                      {s.suggestion}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {error && <p className="text-destructive text-xs">{error}</p>}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <CardTitle className="text-base">Live transcript</CardTitle>
              {transcribing > 0 && (
                <span className="text-muted-foreground flex items-center gap-1 text-xs">
                  <Loader2 className="h-3 w-3 animate-spin" /> transcribing
                </span>
              )}
            </div>
          </CardHeader>
          <CardContent>
            <div
              ref={transcriptRef}
              onScroll={e => {
                const el = e.currentTarget;
                stickToBottom.current =
                  el.scrollHeight - el.scrollTop - el.clientHeight < 40;
              }}
              className="max-h-80 space-y-2 overflow-y-auto pr-2"
            >
              {turns.length === 0 ? (
                <p className="text-muted-foreground py-6 text-center text-sm">
                  Nothing yet.
                </p>
              ) : (
                turns.map(t => (
                  <div key={t.id} className="flex gap-3 text-sm">
                    <span className="text-muted-foreground w-11 shrink-0 font-mono text-xs leading-5">
                      {stamp(t.at)}
                    </span>
                    <p>
                      <span
                        className={cn(
                          'font-semibold',
                          t.speaker === 'Candidate'
                            ? 'text-blue-600 dark:text-blue-400'
                            : 'text-muted-foreground'
                        )}
                      >
                        {t.speaker}:
                      </span>{' '}
                      {t.text}
                    </p>
                  </div>
                ))
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="space-y-4">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Session</CardTitle>
            <CardDescription>
              Two channels: your mic is the interviewer, the Meet tab is the
              candidate.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {!running && mode !== 'ended' && (
              <>
                <div className="flex items-start gap-2">
                  <Checkbox
                    id="consent"
                    checked={consent}
                    onCheckedChange={v => setConsent(v === true)}
                  />
                  <Label
                    htmlFor="consent"
                    className="text-sm leading-snug font-normal"
                  >
                    The candidate was told this call is transcribed with AI
                    question help, and agreed.
                  </Label>
                </div>
                <Button
                  variant="primary"
                  className="w-full"
                  disabled={!consent}
                  onClick={() => void session.startLive()}
                >
                  <Mic className="h-4 w-4" /> Start live capture
                </Button>
                <p className="text-muted-foreground flex items-start gap-2 text-xs">
                  <Headphones className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  Use headphones. In Chrome&apos;s picker choose the Meet tab
                  and keep &ldquo;Share tab audio&rdquo; on.
                </p>
                <div className="border-t pt-4">
                  <Button
                    variant="outline"
                    className="w-full"
                    onClick={session.startDemo}
                  >
                    <Play className="h-4 w-4" /> Run demo interview
                  </Button>
                  <p className="text-muted-foreground mt-2 text-xs">
                    Replays a scripted mock interview. No audio is captured.
                  </p>
                </div>
              </>
            )}

            {running && (
              <>
                {mode === 'live' && (
                  <div className="space-y-2">
                    <LevelMeter
                      level={levels[0]}
                      label="You"
                      icon={<Mic className="h-3.5 w-3.5" />}
                    />
                    <LevelMeter
                      level={levels[1]}
                      label="Candidate"
                      icon={<MonitorSpeaker className="h-3.5 w-3.5" />}
                    />
                  </div>
                )}
                {mode === 'demo' && (
                  <div className="space-y-2 text-sm">
                    <p>
                      Demo line {session.demoIndex} of {session.demoTotal}
                    </p>
                    <div className="flex gap-1">
                      {[1, 1.5, 2].map(speed => (
                        <Button
                          key={speed}
                          size="sm"
                          variant={
                            session.demoSpeed === speed ? 'primary' : 'outline'
                          }
                          onClick={() => session.setDemoSpeed(speed)}
                          disabled={session.demoIndex > 0 && !paused}
                        >
                          {speed}×
                        </Button>
                      ))}
                    </div>
                  </div>
                )}
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    className="flex-1"
                    onClick={session.togglePause}
                    title="Alt+M"
                  >
                    {paused ? (
                      <Play className="h-4 w-4" />
                    ) : (
                      <Pause className="h-4 w-4" />
                    )}
                    {paused ? 'Resume' : 'Pause'}
                  </Button>
                  <Button
                    variant="destructive"
                    className="flex-1"
                    onClick={onEnd}
                  >
                    <Square className="h-4 w-4" /> End &amp; score
                  </Button>
                </div>
                <p className="text-muted-foreground text-xs">
                  Alt+1/2 asked · Alt+D dismiss · Alt+N suggest · Alt+M pause
                </p>
              </>
            )}

            {mode === 'ended' && (
              <Button
                variant="outline"
                className="w-full"
                onClick={session.reset}
              >
                Start over
              </Button>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">
              Skill coverage{' '}
              <span className="text-muted-foreground font-normal">
                {touched}/{competencies.length}
              </span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="space-y-2">
              {competencies.map(c => {
                const state = coverage[c.id]?.status ?? 'open';
                return (
                  <li key={c.id} className="flex items-start gap-2 text-sm">
                    {state === 'evidenced' ? (
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-green-600" />
                    ) : state === 'probed' ? (
                      <CircleDot className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
                    ) : (
                      <Circle className="text-muted-foreground mt-0.5 h-4 w-4 shrink-0" />
                    )}
                    <div>
                      <span
                        className={
                          state === 'open' ? 'text-muted-foreground' : ''
                        }
                      >
                        {c.name}
                      </span>
                      <span className="text-muted-foreground ml-1 text-xs">
                        {state === 'evidenced'
                          ? 'concrete example'
                          : state === 'probed'
                            ? 'discussed'
                            : ''}
                      </span>
                    </div>
                  </li>
                );
              })}
            </ul>
          </CardContent>
        </Card>

        <p className="text-muted-foreground flex items-start gap-2 px-1 text-xs">
          <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          Never suggests questions on caste, religion, home town, marriage,
          family, age or health. No face, voice-tone or emotion analysis.
          {blocked > 0 && ` ${blocked} suggestion(s) blocked this session.`}
          {lastModel && ` Model: ${lastModel}.`}
        </p>
      </div>
    </div>
  );
}
