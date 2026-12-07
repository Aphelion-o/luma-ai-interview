'use client';

import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { api } from '@/convex/_generated/api';
import { Id } from '@/convex/_generated/dataModel';
import {
  MCQ_SECTIONS,
  MCQ_SECTION_META,
  type McqSection,
} from '@/convex/assessmentData';
import {
  ADDABLE_ROUNDS,
  DEFAULT_MCQ_SETTINGS,
  ROUND_META,
  ROUND_WEIGHTS,
  type Round,
  type RoundWeight,
  isWeighted,
  weightShares,
} from '@/lib/rounds';

import { useState } from 'react';

import Link from 'next/link';
import { useParams } from 'next/navigation';

import { useAction, useMutation, useQuery } from 'convex/react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Loader2,
  Lock,
  Plus,
  Save,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';

type McqSettings = typeof DEFAULT_MCQ_SETTINGS;

function McqSettingsFields({
  settings,
  onChange,
}: {
  settings: McqSettings;
  onChange: (next: McqSettings) => void;
}) {
  const fields: {
    key: 'questionCount' | 'timeLimitMinutes' | 'passMark';
    label: string;
    suffix: string;
  }[] = [
    { key: 'questionCount', label: 'Questions', suffix: '' },
    { key: 'timeLimitMinutes', label: 'Time limit', suffix: 'min' },
    { key: 'passMark', label: 'Pass mark', suffix: '%' },
  ];
  const sections = settings.sections ?? ['role'];
  const toggleSection = (section: McqSection) => {
    const next = sections.includes(section)
      ? sections.filter(s => s !== section)
      : MCQ_SECTIONS.filter(s => s === section || sections.includes(s));
    if (next.length > 0) onChange({ ...settings, sections: next });
  };
  return (
    <div className="mt-3 space-y-3">
      <div className="grid grid-cols-3 gap-3">
        {fields.map(f => (
          <div key={f.key} className="space-y-1">
            <Label className="text-muted-foreground text-xs">
              {f.label}
              {f.suffix && ` (${f.suffix})`}
            </Label>
            <Input
              type="number"
              min={0}
              value={settings[f.key]}
              onChange={e =>
                onChange({ ...settings, [f.key]: Number(e.target.value) })
              }
            />
          </div>
        ))}
      </div>
      <div className="space-y-1.5">
        <Label className="text-muted-foreground text-xs">
          Sections (questions are split evenly)
        </Label>
        <div className="flex flex-wrap gap-1.5">
          {MCQ_SECTIONS.map(section => {
            const on = sections.includes(section);
            return (
              <button
                key={section}
                type="button"
                aria-pressed={on}
                onClick={() => toggleSection(section)}
                className={`rounded-full border px-3 py-1 text-xs transition-colors ${
                  on
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'hover:bg-muted'
                }`}
              >
                {MCQ_SECTION_META[section].label}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function WeightPicker({
  weight,
  share,
  onChange,
}: {
  weight: RoundWeight;
  share: number;
  onChange: (next: RoundWeight) => void;
}) {
  return (
    <div className="mt-3 flex flex-wrap items-center gap-2">
      <Label className="text-muted-foreground text-xs">Weightage</Label>
      <div className="inline-flex rounded-md border p-0.5" role="radiogroup">
        {ROUND_WEIGHTS.map(w => {
          const on = w.value === weight;
          return (
            <button
              key={w.value}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => onChange(w.value)}
              className={`rounded px-3 py-1 text-xs transition-colors ${
                on
                  ? 'bg-primary text-primary-foreground'
                  : 'text-muted-foreground hover:bg-muted'
              }`}
            >
              {w.label}
            </button>
          );
        })}
      </div>
      <span className="text-muted-foreground text-xs tabular-nums">
        {share}% of overall score
      </span>
    </div>
  );
}

export default function JobRoundsPage() {
  const params = useParams<{ jobId: string }>();
  const jobId = params.jobId as Id<'jobs'>;

  const data = useQuery(api.rounds.getJobRounds, { jobId });
  const saveRounds = useMutation(api.rounds.setJobRounds);
  const suggestRounds = useAction(api.rounds.suggestRounds);

  // Local edits; null means "show what's saved".
  const [edited, setEdited] = useState<Round[] | null>(null);
  const rounds = edited ?? data?.rounds ?? null;
  const [dirty, setDirty] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isSuggesting, setIsSuggesting] = useState(false);

  if (data === undefined) {
    return (
      <div className="flex h-64 items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin" />
      </div>
    );
  }

  if (data === null || rounds === null) {
    return <p className="text-muted-foreground">Job not found.</p>;
  }

  const update = (next: Round[]) => {
    setEdited(next);
    setDirty(true);
  };

  const move = (index: number, delta: number) => {
    const target = index + delta;
    if (target < 1 || target >= rounds.length) return;
    const next = [...rounds];
    [next[index], next[target]] = [next[target], next[index]];
    update(next);
  };

  const shares = weightShares(rounds);

  const missing = ADDABLE_ROUNDS.filter(t => !rounds.some(r => r.type === t));

  const handleSuggest = async () => {
    setIsSuggesting(true);
    try {
      const suggested = await suggestRounds({
        title: data.job.title,
        description: data.job.description,
        requirements: data.job.requirements,
      });
      update(suggested);
      toast.success('Suggested a pipeline from the job description.');
    } catch (error) {
      console.error('Suggest from JD failed:', error);
      toast.error('Could not get a suggestion. Please try again.');
    } finally {
      setIsSuggesting(false);
    }
  };

  const handleSave = async () => {
    setIsSaving(true);
    try {
      await saveRounds({ jobId, rounds });
      setEdited(null);
      setDirty(false);
      toast.success('Round pipeline saved.');
    } catch (error) {
      console.error('Saving rounds failed:', error);
      toast.error(
        error instanceof Error ? error.message : 'Failed to save rounds.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <Link
          href="/recruiter/dashboard"
          className="text-muted-foreground mb-2 inline-flex items-center text-sm hover:underline"
        >
          <ArrowLeft className="mr-1 h-4 w-4" />
          Back to dashboard
        </Link>
        <h1 className="text-3xl font-bold tracking-tight">Interview rounds</h1>
        <p className="text-muted-foreground mt-1">
          {data.job.title}: choose which rounds candidates go through, and in
          what order.
        </p>
      </div>

      {data.isDefault && !dirty && (
        <Alert>
          <AlertDescription>
            This job uses the default pipeline (resume, coding, interview).
            Changes apply to candidates who apply after you save.
          </AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader className="flex flex-row items-start justify-between gap-4 space-y-0">
          <div>
            <CardTitle>Pipeline</CardTitle>
            <CardDescription>
              Each round is scored 0–100 and weighted into the overall score.
              The resume screen always runs first.
            </CardDescription>
          </div>
          <Button
            variant="outline"
            onClick={handleSuggest}
            disabled={isSuggesting}
          >
            {isSuggesting ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <Sparkles className="mr-2 h-4 w-4" />
            )}
            Suggest from JD
          </Button>
        </CardHeader>
        <CardContent className="space-y-3">
          {rounds.map((round, index) => {
            const meta = ROUND_META[round.type];
            const pinned = round.type === 'resume';
            return (
              <div key={round.type} className="rounded-lg border p-4">
                <div className="flex items-start gap-3">
                  <span className="bg-primary text-primary-foreground flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm font-semibold">
                    {index + 1}
                  </span>
                  <div className="flex-1">
                    <div className="flex items-center gap-2">
                      <p className="font-medium">{meta.label}</p>
                      {pinned && (
                        <Badge variant="secondary">
                          <Lock className="mr-1 h-3 w-3" />
                          Always first
                        </Badge>
                      )}
                    </div>
                    <p className="text-muted-foreground text-sm">
                      {meta.description}
                    </p>
                    {round.reason && (
                      <p className="mt-2 flex items-start gap-1.5 rounded-md bg-violet-50 p-2 text-xs text-violet-800 dark:bg-violet-950/40 dark:text-violet-200">
                        <Sparkles className="mt-0.5 h-3 w-3 shrink-0" />
                        {round.reason}
                      </p>
                    )}
                    {isWeighted(round) ? (
                      <WeightPicker
                        weight={round.weight ?? 'medium'}
                        share={shares.get(round.type) ?? 0}
                        onChange={weight =>
                          update(
                            rounds.map((r, i) =>
                              i === index ? { ...r, weight } : r
                            )
                          )
                        }
                      />
                    ) : (
                      <p className="text-muted-foreground mt-3 text-xs">
                        Not part of the overall score.
                      </p>
                    )}
                    {round.type === 'mcq' && (
                      <McqSettingsFields
                        settings={round.mcq ?? DEFAULT_MCQ_SETTINGS}
                        onChange={mcq =>
                          update(
                            rounds.map((r, i) =>
                              i === index ? { ...r, mcq } : r
                            )
                          )
                        }
                      />
                    )}
                  </div>
                  {!pinned && (
                    <div className="flex gap-1">
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label="Move up"
                        disabled={index <= 1}
                        onClick={() => move(index, -1)}
                      >
                        <ArrowUp className="h-4 w-4" />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label="Move down"
                        disabled={index === rounds.length - 1}
                        onClick={() => move(index, 1)}
                      >
                        <ArrowDown className="h-4 w-4" />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label="Remove round"
                        onClick={() =>
                          update(rounds.filter((_, i) => i !== index))
                        }
                      >
                        <Trash2 className="h-4 w-4 text-red-500" />
                      </Button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}

          {missing.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 pt-2">
              <span className="text-muted-foreground text-sm">Add round:</span>
              {missing.map(type => (
                <Button
                  key={type}
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    update([
                      ...rounds,
                      type === 'mcq'
                        ? { type, mcq: { ...DEFAULT_MCQ_SETTINGS } }
                        : { type },
                    ])
                  }
                >
                  <Plus className="mr-1 h-3 w-3" />
                  {ROUND_META[type].label}
                </Button>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <div className="flex justify-end gap-2">
        <Button onClick={handleSave} disabled={!dirty || isSaving}>
          {isSaving ? (
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          ) : (
            <Save className="mr-2 h-4 w-4" />
          )}
          Save pipeline
        </Button>
      </div>
    </div>
  );
}
