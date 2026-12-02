'use client';

import { useEffect, useRef, useState } from 'react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Loader2, Play } from 'lucide-react';

export interface CustomInputPanelProps {
  onRun: (stdin: string) => Promise<{
    stdout: string;
    stderr: string;
    exitCode?: number | null;
    timedOut?: boolean;
  }>;
  disabled?: boolean;
  /** Prefill with the first sample test input. */
  defaultInput?: string;
}

type RunResult = {
  stdout: string;
  stderr: string;
  exitCode?: number | null;
  timedOut?: boolean;
  elapsedMs: number;
};

export default function CustomInputPanel({
  onRun,
  disabled = false,
  defaultInput = '',
}: CustomInputPanelProps): React.JSX.Element {
  const [stdin, setStdin] = useState(defaultInput);
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<RunResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const edited = useRef(false);

  useEffect(() => {
    if (!edited.current) {
      setStdin(defaultInput);
    }
  }, [defaultInput]);

  const resetToSample = () => {
    edited.current = false;
    setStdin(defaultInput);
  };

  const handleRun = async () => {
    setRunning(true);
    setError(null);
    const started = performance.now();
    try {
      const output = await onRun(stdin);
      setResult({
        ...output,
        elapsedMs: Math.round(performance.now() - started),
      });
    } catch (err) {
      setResult(null);
      setError(err instanceof Error ? err.message : 'Run failed');
    } finally {
      setRunning(false);
    }
  };

  const busy = disabled || running;

  const status = result
    ? [
        result.timedOut
          ? 'Timed out'
          : `Exit ${result.exitCode ?? '—'}`,
        `${result.elapsedMs} ms`,
      ].join(' · ')
    : null;

  return (
    <Card className="flex h-full flex-col rounded-none border-r-0 border-b-0 border-slate-800 bg-slate-900">
      <CardHeader className="border-b border-slate-800 px-3 py-2">
        <div className="flex items-center justify-between gap-2">
          <CardTitle className="text-sm text-white">Custom Input</CardTitle>
          <button
            type="button"
            onClick={resetToSample}
            disabled={busy}
            className="text-xs text-slate-400 underline-offset-2 hover:text-white hover:underline disabled:pointer-events-none disabled:opacity-50"
          >
            Reset to sample
          </button>
        </div>
      </CardHeader>
      <CardContent className="flex min-h-0 flex-1 flex-col gap-2 p-3">
        <label className="sr-only" htmlFor="custom-stdin">
          Standard input
        </label>
        <textarea
          id="custom-stdin"
          value={stdin}
          spellCheck={false}
          disabled={busy}
          placeholder="Type stdin for a single run…"
          onChange={event => {
            edited.current = true;
            setStdin(event.target.value);
          }}
          className="min-h-16 w-full flex-1 resize-none rounded-md border border-slate-700 bg-slate-950 px-2 py-1.5 font-mono text-xs text-slate-200 outline-none placeholder:text-slate-500 focus-visible:border-slate-500 disabled:opacity-50"
        />
        <Button
          type="button"
          size="sm"
          onClick={handleRun}
          disabled={busy}
          className="w-full"
        >
          {running ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Running…
            </>
          ) : (
            <>
              <Play className="h-4 w-4" />
              Run with custom input
            </>
          )}
        </Button>
        <div className="max-h-28 min-h-16 overflow-auto rounded-md border border-slate-800 bg-slate-950 p-2 font-mono text-xs">
          {error ? (
            <pre className="whitespace-pre-wrap text-red-400">{error}</pre>
          ) : result ? (
            <>
              <pre className="whitespace-pre-wrap text-slate-300">
                {result.stdout || '(no stdout)'}
              </pre>
              {result.stderr ? (
                <pre className="mt-1 whitespace-pre-wrap text-red-400">
                  {result.stderr}
                </pre>
              ) : null}
            </>
          ) : (
            <p className="text-slate-500">Output appears here after a run.</p>
          )}
          {status ? (
            <p className="mt-1 text-[11px] text-slate-500">{status}</p>
          ) : null}
        </div>
      </CardContent>
    </Card>
  );
}
