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
import type { CandidateContext, PreBrief } from '@/lib/copilot/types';

import { useState } from 'react';

import { Check, Copy, RefreshCw } from 'lucide-react';

import { Evidence } from './source-badge';

interface PreBriefPanelProps {
  context: CandidateContext;
  brief: PreBrief | null;
  loading: boolean;
  error: string | null;
  cachedAt: number | null;
  onGenerate: () => void;
  onAsked: (question: string) => void;
}

export function PreBriefPanel({
  context,
  brief,
  loading,
  error,
  cachedAt,
  onGenerate,
  onAsked,
}: PreBriefPanelProps) {
  const [asked, setAsked] = useState<Set<number>>(new Set());

  if (!brief) {
    return (
      <Card>
        <CardContent className="flex flex-col items-center gap-4 py-12 text-center">
          <p className="text-muted-foreground max-w-md text-sm">
            Builds a 60-second brief from {context.candidateName}&apos;s résumé,
            coding round and earlier AI interview, checked against the{' '}
            {context.jobTitle} job description.
          </p>
          <Button variant="primary" onClick={onGenerate} disabled={loading}>
            {loading ? (
              <RefreshCw className="h-4 w-4 animate-spin" />
            ) : (
              <RefreshCw className="h-4 w-4" />
            )}
            {loading ? 'Reading the file…' : 'Generate pre-brief'}
          </Button>
          {loading && (
            <p className="text-muted-foreground text-xs">
              Usually 5–20 seconds; longer if Gemini is busy.
            </p>
          )}
          {error && <p className="text-destructive text-sm">{error}</p>}
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <CardTitle>60-second brief</CardTitle>
              <CardDescription>
                {context.jobTitle}
                {context.resumeScore !== null &&
                  ` · Résumé score ${context.resumeScore}/100`}
              </CardDescription>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-muted-foreground text-xs">
                {brief.model}
                {cachedAt &&
                  ` · saved ${new Date(cachedAt).toLocaleTimeString()}`}
              </span>
              <Button
                size="sm"
                variant="outline"
                onClick={onGenerate}
                disabled={loading}
              >
                <RefreshCw
                  className={loading ? 'h-4 w-4 animate-spin' : 'h-4 w-4'}
                />
                Regenerate
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <p className="leading-relaxed">{brief.snapshot}</p>
          {error && <p className="text-destructive mt-2 text-sm">{error}</p>}
        </CardContent>
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Strengths</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {brief.strengths.map((s, i) => (
              <div key={i}>
                <p className="text-sm font-medium">{s.point}</p>
                <Evidence source={s.source} quote={s.evidence} />
              </div>
            ))}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Gaps to probe</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {brief.gapsToProbe.map((s, i) => (
              <div key={i}>
                <p className="text-sm font-medium">{s.point}</p>
                <Evidence source={s.source} quote={s.evidence} />
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Opening questions</CardTitle>
          <CardDescription>
            Tick the ones you ask so live suggestions won&apos;t repeat them.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ol className="space-y-4">
            {brief.openingQuestions.map((q, i) => {
              const skill = brief.competencies.find(
                c => c.id === q.competencyId
              );
              const done = asked.has(i);
              return (
                <li key={i} className="flex gap-3">
                  <span className="text-muted-foreground w-5 shrink-0 pt-0.5 text-sm font-semibold">
                    {i + 1}.
                  </span>
                  <div className="min-w-0 flex-1">
                    <p
                      className={
                        done ? 'text-muted-foreground line-through' : ''
                      }
                    >
                      {q.question}
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-2">
                      {skill && <Badge variant="secondary">{skill.name}</Badge>}
                    </div>
                    <Evidence source={q.source} quote={q.evidence} />
                  </div>
                  <div className="flex shrink-0 gap-1">
                    <Button
                      size="icon"
                      variant="ghost"
                      title="Copy question"
                      onClick={() =>
                        void navigator.clipboard.writeText(q.question)
                      }
                    >
                      <Copy className="h-4 w-4" />
                    </Button>
                    <Button
                      size="icon"
                      variant={done ? 'primary' : 'outline'}
                      title="Mark as asked"
                      disabled={done}
                      onClick={() => {
                        setAsked(new Set(asked).add(i));
                        onAsked(q.question);
                      }}
                    >
                      <Check className="h-4 w-4" />
                    </Button>
                  </div>
                </li>
              );
            })}
          </ol>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Skills to cover</CardTitle>
          <CardDescription>
            From the job description. The live checklist tracks these.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 md:grid-cols-2">
          {brief.competencies.map(c => (
            <div key={c.id} className="rounded-lg border p-3">
              <p className="text-sm font-medium">{c.name}</p>
              <p className="text-muted-foreground mt-1 text-xs">
                {c.priorSignal}
              </p>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
