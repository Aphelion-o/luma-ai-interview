'use client';

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Textarea } from '@/components/ui/textarea';
import type {
  CandidateContext,
  Scorecard,
  TranscriptTurn,
} from '@/lib/copilot/types';

import { useState } from 'react';

import {
  ClipboardCopy,
  Download,
  Loader2,
  RefreshCw,
  TriangleAlert,
} from 'lucide-react';
import { toast } from 'sonner';

const RATING_LABELS = [
  'Not assessed',
  '1 · Below bar',
  '2 · Partial',
  '3 · Solid',
  '4 · Exceptional',
];

const RECOMMENDATION_LABELS: Record<Scorecard['recommendation'], string> = {
  strong_hire: 'Strong hire',
  hire: 'Hire',
  lean_no: 'Lean no',
  no_hire: 'No hire',
  undecided: 'Undecided',
};

function stamp(at: number) {
  return `${String(Math.floor(at / 60)).padStart(2, '0')}:${String(Math.floor(at % 60)).padStart(2, '0')}`;
}

export function scorecardToMarkdown(
  card: Scorecard,
  context: CandidateContext,
  notes: string
): string {
  const lines = [
    `# Interview scorecard: ${context.candidateName}`,
    '',
    `Role: ${context.jobTitle}  `,
    `Date: ${new Date().toLocaleString()}  `,
    `Recommendation: **${RECOMMENDATION_LABELS[card.recommendation]}**`,
    '',
    '> Draft generated from the transcript by FindNeo Copilot and reviewed by the interviewer. FindNeo never auto-rejects candidates.',
    '',
    '## Summary',
    '',
    card.summary,
    '',
    '## Skills',
    '',
  ];
  for (const r of card.ratings) {
    lines.push(
      `### ${r.competency}: ${RATING_LABELS[r.rating] ?? r.rating}`,
      ''
    );
    if (r.notes) lines.push(r.notes, '');
    for (const e of r.evidence) lines.push(`- ${e}`);
    if (r.evidence.length) lines.push('');
  }
  if (card.followUps.length) {
    lines.push('## Follow up in the next round', '');
    for (const f of card.followUps) lines.push(`- ${f}`);
    lines.push('');
  }
  if (notes.trim()) lines.push('## Interviewer notes', '', notes.trim(), '');
  return lines.join('\n');
}

function download(filename: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

interface ScorecardPanelProps {
  context: CandidateContext;
  turns: TranscriptTurn[];
  scorecard: Scorecard | null;
  setScorecard: (card: Scorecard) => void;
  loading: boolean;
  error: string | null;
  onGenerate: (notes: string) => void;
}

export function ScorecardPanel({
  context,
  turns,
  scorecard,
  setScorecard,
  loading,
  error,
  onGenerate,
}: ScorecardPanelProps) {
  const [notes, setNotes] = useState('');

  const slug = context.candidateName.toLowerCase().replace(/[^a-z0-9]+/g, '-');

  const updateRating = (
    i: number,
    patch: Partial<Scorecard['ratings'][number]>
  ) => {
    if (!scorecard) return;
    const ratings = scorecard.ratings.map((r, j) =>
      j === i ? { ...r, ...patch } : r
    );
    setScorecard({ ...scorecard, ratings });
  };

  if (turns.length === 0) {
    return (
      <Card>
        <CardContent className="text-muted-foreground py-12 text-center text-sm">
          The scorecard is drafted from the interview transcript. Run live mode
          or the demo first.
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <Alert>
        <TriangleAlert className="h-4 w-4" />
        <AlertTitle>Draft: verify and edit before you share it</AlertTitle>
        <AlertDescription>
          Ratings come only from what the candidate said in this transcript,
          with quotes you can check. You make the decision; FindNeo never
          auto-rejects candidates. Saved only on this device for now.
        </AlertDescription>
      </Alert>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Your notes (optional)</CardTitle>
          <CardDescription>
            Added to the draft when you (re)generate it.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <Textarea
            value={notes}
            onChange={e => setNotes(e.target.value)}
            placeholder="Anything the transcript missed…"
            rows={3}
          />
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="primary"
              onClick={() => onGenerate(notes)}
              disabled={loading}
            >
              {loading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <RefreshCw className="h-4 w-4" />
              )}
              {scorecard ? 'Regenerate draft' : 'Draft scorecard'}
            </Button>
            <span className="text-muted-foreground text-xs">
              {turns.length} transcript turns
              {turns.length > 0 &&
                ` · ${stamp(turns[turns.length - 1].at)} long`}
            </span>
          </div>
          {error && <p className="text-destructive text-sm">{error}</p>}
        </CardContent>
      </Card>

      {scorecard && (
        <>
          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <CardTitle>Scorecard: {context.candidateName}</CardTitle>
                  <CardDescription>
                    {context.jobTitle} · drafted by {scorecard.model}
                  </CardDescription>
                </div>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      void navigator.clipboard
                        .writeText(
                          scorecardToMarkdown(scorecard, context, notes)
                        )
                        .then(() =>
                          toast.success('Scorecard copied as Markdown')
                        );
                    }}
                  >
                    <ClipboardCopy className="h-4 w-4" /> Copy
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      download(
                        `scorecard-${slug}.md`,
                        scorecardToMarkdown(scorecard, context, notes),
                        'text/markdown'
                      )
                    }
                  >
                    <Download className="h-4 w-4" /> .md
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      download(
                        `scorecard-${slug}.json`,
                        JSON.stringify(
                          {
                            candidate: context.candidateName,
                            job: context.jobTitle,
                            ...scorecard,
                            interviewerNotes: notes,
                            transcript: turns,
                            submittedByHuman: true,
                            exportedAt: new Date().toISOString(),
                          },
                          null,
                          2
                        ),
                        'application/json'
                      )
                    }
                  >
                    <Download className="h-4 w-4" /> .json
                  </Button>
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <label className="text-sm font-medium" htmlFor="sc-summary">
                  Summary
                </label>
                <Textarea
                  id="sc-summary"
                  className="mt-1"
                  rows={4}
                  value={scorecard.summary}
                  onChange={e =>
                    setScorecard({ ...scorecard, summary: e.target.value })
                  }
                />
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <label className="text-sm font-medium" htmlFor="sc-rec">
                  Your recommendation
                </label>
                <select
                  id="sc-rec"
                  className="bg-background rounded-md border px-2 py-1.5 text-sm"
                  value={scorecard.recommendation}
                  onChange={e =>
                    setScorecard({
                      ...scorecard,
                      recommendation: e.target
                        .value as Scorecard['recommendation'],
                    })
                  }
                >
                  {Object.entries(RECOMMENDATION_LABELS).map(
                    ([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    )
                  )}
                </select>
              </div>
            </CardContent>
          </Card>

          {scorecard.ratings.map((r, i) => (
            <Card key={r.competencyId}>
              <CardContent className="space-y-3 pt-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-medium">{r.competency}</p>
                  <select
                    aria-label={`Rating for ${r.competency}`}
                    className="bg-background rounded-md border px-2 py-1.5 text-sm"
                    value={r.rating}
                    onChange={e =>
                      updateRating(i, { rating: Number(e.target.value) })
                    }
                  >
                    {RATING_LABELS.map((label, value) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>
                {r.evidence.length > 0 && (
                  <ul className="text-muted-foreground space-y-1 border-l-2 pl-3 text-sm italic">
                    {r.evidence.map((e, j) => (
                      <li key={j}>{e}</li>
                    ))}
                  </ul>
                )}
                <Textarea
                  aria-label={`Notes for ${r.competency}`}
                  rows={2}
                  value={r.notes}
                  placeholder="Notes"
                  onChange={e => updateRating(i, { notes: e.target.value })}
                />
              </CardContent>
            </Card>
          ))}

          {scorecard.followUps.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">
                  Follow up in the next round
                </CardTitle>
              </CardHeader>
              <CardContent>
                <ul className="list-disc space-y-1 pl-5 text-sm">
                  {scorecard.followUps.map((f, i) => (
                    <li key={i}>{f}</li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          )}
        </>
      )}
    </div>
  );
}
