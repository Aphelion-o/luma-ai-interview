'use client';

import { cn } from '@/lib/utils';

import { useCallback, useEffect, useRef, useState } from 'react';

import { useDataChannel } from '@livekit/components-react';
import { toast } from 'sonner';

// Published by the agent (backend/src/proctoring/livekit_bridge.py) on topic "proctoring".
// Flag names match the coding test's MediaPipe proctoring where they overlap.
export type ProctoringKind =
  'NO_FACE_DETECTED' | 'MULTIPLE_FACES' | 'LOOKING_AWAY' | 'FREQUENT_GLANCING';

interface ProctoringMessage {
  type: 'proctoring';
  kind: ProctoringKind;
  phase: 'start' | 'end' | 'instant';
  detail: string;
}

const MESSAGES: Record<ProctoringKind, string> = {
  MULTIPLE_FACES: 'Multiple faces detected. Please ensure you are alone.',
  NO_FACE_DETECTED: 'No face detected. Please stay in front of the camera.',
  LOOKING_AWAY: 'Please look at the screen.',
  FREQUENT_GLANCING:
    'Frequent glances away detected. Please look at the screen.',
};

const LABELS: Record<ProctoringKind, string> = {
  MULTIPLE_FACES: 'Multiple faces',
  NO_FACE_DETECTED: 'No face',
  LOOKING_AWAY: 'Looking away',
  FREQUENT_GLANCING: 'Frequent glancing',
};

// One-off flags have no end event; keep them on the badge this long.
const INSTANT_FLAG_MS = 5000;

const decoder = new TextDecoder();

export function useProctoringFlags() {
  const [active, setActive] = useState<Partial<Record<ProctoringKind, string>>>(
    {}
  );
  const [warningCount, setWarningCount] = useState(0);
  const countRef = useRef(0);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const onMessage = useCallback((msg: { payload: Uint8Array }) => {
    let data: ProctoringMessage;
    try {
      data = JSON.parse(decoder.decode(msg.payload));
    } catch {
      return;
    }
    if (data.type !== 'proctoring' || !(data.kind in MESSAGES)) return;

    const remove = () =>
      setActive(prev => {
        const next = { ...prev };
        delete next[data.kind];
        return next;
      });

    if (data.phase === 'end') {
      remove();
      return;
    }

    countRef.current += 1;
    setWarningCount(countRef.current);
    setActive(prev => ({ ...prev, [data.kind]: data.detail }));
    // Same toast pattern as the coding test (no hard limit in the interview).
    toast.error(`${MESSAGES[data.kind]} (Warning ${countRef.current})`, {
      id: `proctoring-${data.kind}`,
    });
    if (data.phase === 'instant') {
      timers.current.push(setTimeout(remove, INSTANT_FLAG_MS));
    }
  }, []);

  useDataChannel('proctoring', onMessage);

  return { active, warningCount };
}

interface ProctoringBadgeProps {
  active: Partial<Record<ProctoringKind, string>>;
  warningCount: number;
  className?: string;
}

export function ProctoringBadge({
  active,
  warningCount,
  className,
}: ProctoringBadgeProps) {
  const kinds = Object.keys(active) as ProctoringKind[];
  if (kinds.length === 0 && warningCount === 0) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="proctoring-badge"
      className={cn('flex flex-col items-end gap-1', className)}
    >
      {kinds.map(kind => (
        <span
          key={kind}
          className="bg-destructive animate-pulse rounded-full px-2 py-0.5 text-xs font-semibold whitespace-nowrap text-white"
        >
          {LABELS[kind]}
          {active[kind] && kind !== 'FREQUENT_GLANCING'
            ? ` · ${active[kind]}`
            : ''}
        </span>
      ))}
      {warningCount > 0 && (
        <span className="bg-background/80 text-destructive border-destructive rounded-full border px-2 py-0.5 text-xs font-semibold whitespace-nowrap">
          {warningCount} {warningCount > 1 ? 'warnings' : 'warning'}
        </span>
      )}
    </div>
  );
}
