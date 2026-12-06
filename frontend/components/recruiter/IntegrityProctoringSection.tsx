'use client';

import { Badge } from '@/components/ui/badge';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';

import {
  AlertTriangle,
  CheckCircle,
  Code,
  Shield,
  Video,
  XCircle,
} from 'lucide-react';

export type ProctoringSeverity = 'flag' | 'violation';

export interface CodingAntiCheatEvent {
  type: string;
  timestamp: number;
  details?: string;
  severity?: ProctoringSeverity;
}

export interface CodingReportData {
  duration?: number;
  reason?: string;
  language?: string;
  code?: string;
  warningCount?: number;
  completedAt?: number;
  testCases?: { name: string; status: string }[];
  antiCheatEvents?: CodingAntiCheatEvent[];
}

export interface InterviewProctorEvent {
  kind: string;
  phase?: string;
  startedAt: number;
  endedAt?: number | null;
  duration?: number;
  detail?: string;
  severity?: ProctoringSeverity;
}

export interface VideoProctoringData {
  attentionPct?: number;
  secondsObserved?: number;
  eventCounts?: Record<string, number>;
  eventSeconds?: Record<string, number>;
  events?: InterviewProctorEvent[];
}

export interface McqProctoringData {
  flags?: number;
  violations?: number;
  events?: CodingAntiCheatEvent[];
}

export interface InterviewSummaryData {
  summary?: string;
  transcript?: string;
  duration?: number;
  totalExchanges?: number;
  completedAt?: number;
  videoProctoring?: VideoProctoringData | string;
}

export function safeJsonParse<T>(raw?: string | null): T | null {
  if (!raw || typeof raw !== 'string') return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function parseVideoProctoring(
  raw: VideoProctoringData | string | undefined | null
): VideoProctoringData | null {
  if (!raw) return null;
  const obj = typeof raw === 'string' ? safeJsonParse<unknown>(raw) : raw;
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null;

  const record = obj as Record<string, unknown>;
  const attentionPct =
    typeof record.attentionPct === 'number' &&
    Number.isFinite(record.attentionPct)
      ? record.attentionPct
      : undefined;
  const secondsObserved =
    typeof record.secondsObserved === 'number' &&
    Number.isFinite(record.secondsObserved)
      ? record.secondsObserved
      : undefined;

  const eventCounts: Record<string, number> = {};
  if (
    record.eventCounts &&
    typeof record.eventCounts === 'object' &&
    !Array.isArray(record.eventCounts)
  ) {
    for (const [k, v] of Object.entries(record.eventCounts)) {
      if (typeof v === 'number' && Number.isFinite(v)) {
        eventCounts[k] = v;
      }
    }
  }

  const eventSeconds: Record<string, number> = {};
  if (
    record.eventSeconds &&
    typeof record.eventSeconds === 'object' &&
    !Array.isArray(record.eventSeconds)
  ) {
    for (const [k, v] of Object.entries(record.eventSeconds)) {
      if (typeof v === 'number' && Number.isFinite(v)) {
        eventSeconds[k] = v;
      }
    }
  }

  const events: InterviewProctorEvent[] = Array.isArray(record.events)
    ? record.events
        .filter(
          (item): item is Record<string, unknown> =>
            Boolean(item) && typeof item === 'object'
        )
        .map(item => ({
          kind: typeof item.kind === 'string' ? item.kind : 'UNKNOWN',
          phase: typeof item.phase === 'string' ? item.phase : undefined,
          startedAt:
            typeof item.startedAt === 'number' &&
            Number.isFinite(item.startedAt)
              ? item.startedAt
              : 0,
          endedAt:
            typeof item.endedAt === 'number' && Number.isFinite(item.endedAt)
              ? item.endedAt
              : null,
          duration:
            typeof item.duration === 'number' && Number.isFinite(item.duration)
              ? item.duration
              : undefined,
          detail: typeof item.detail === 'string' ? item.detail : undefined,
          severity:
            item.severity === 'flag' || item.severity === 'violation'
              ? item.severity
              : undefined,
        }))
    : [];

  return {
    attentionPct,
    secondsObserved,
    eventCounts,
    eventSeconds,
    events,
  };
}

const EVENT_LABELS: Record<string, string> = {
  CAMERA_VIOLATION: 'Camera violation',
  MULTIPLE_FACES: 'Multiple faces',
  NO_FACE_DETECTED: 'No face detected',
  NO_FACE: 'No face detected',
  LOOKING_AWAY: 'Looking away',
  CAMERA_ACCESS_DENIED: 'Camera access denied',
  FREQUENT_GLANCING: 'Frequent glancing',
  TAB_SWITCH: 'Tab switch',
  WINDOW_BLUR: 'Window blur',
  FULLSCREEN_EXIT: 'Fullscreen exit',
  MAX_WARNINGS_EXCEEDED: 'Max warnings exceeded',
  PASTE_BLOCKED: 'Paste blocked',
  COPY_BLOCKED: 'Copy blocked',
  DROP_BLOCKED: 'Drop blocked',
  MULTIPLE_MONITORS: 'Second display connected',
  PHONE_DETECTED: 'Phone visible on camera',
};

const REASON_LABELS: Record<
  string,
  { label: string; tone: 'neutral' | 'warning' | 'danger' }
> = {
  SUBMITTED: { label: 'Submitted', tone: 'neutral' },
  TIME_UP: { label: 'Time up', tone: 'warning' },
  VIOLATIONS: { label: 'Terminated for violations', tone: 'danger' },
  SYSTEM_ERROR: { label: 'System error', tone: 'warning' },
};

export function formatEventLabel(type: string): string {
  if (EVENT_LABELS[type]) return EVENT_LABELS[type];
  return type
    .toLowerCase()
    .split('_')
    .filter(Boolean)
    .map((word, idx) =>
      idx === 0 ? word.charAt(0).toUpperCase() + word.slice(1) : word
    )
    .join(' ');
}

export function classifyEventSeverity(
  type: string,
  details?: string,
  explicitSeverity?: ProctoringSeverity
): ProctoringSeverity {
  if (explicitSeverity === 'flag' || explicitSeverity === 'violation') {
    return explicitSeverity;
  }
  const upperType = type.toUpperCase();
  const upperDetails = (details ?? '').toUpperCase();
  if (
    upperType === 'MAX_WARNINGS_EXCEEDED' ||
    upperType === 'MULTIPLE_FACES' ||
    upperType === 'NO_FACE_DETECTED' ||
    upperType === 'NO_FACE' ||
    upperDetails.includes('MULTIPLE_FACES') ||
    upperDetails.includes('NO_FACE')
  ) {
    return 'violation';
  }
  return 'flag';
}

export function computeOverallProctoringStatus(
  codingReport: CodingReportData | null,
  interviewSummary: InterviewSummaryData | null,
  mcqProctoring?: McqProctoringData | null
): {
  status: 'clean' | 'minor_issues' | 'major_issues';
  totalIssues: number;
} {
  const warnings = codingReport?.warningCount ?? 0;
  const codingEvents = Array.isArray(codingReport?.antiCheatEvents)
    ? codingReport.antiCheatEvents
    : [];
  const codingViolations = codingEvents.filter(
    e => classifyEventSeverity(e.type, e.details, e.severity) === 'violation'
  ).length;

  const vp = parseVideoProctoring(interviewSummary?.videoProctoring);
  const interviewEvents = vp?.events ?? [];
  const interviewViolations = interviewEvents.filter(
    e => classifyEventSeverity(e.kind, e.detail, e.severity) === 'violation'
  ).length;
  const attentionPct = vp?.attentionPct ?? null;

  const mcqPhoneFlags =
    mcqProctoring?.events?.filter(event => event.type === 'PHONE_DETECTED')
      .length ?? 0;
  const mcqViolations = mcqProctoring?.violations ?? 0;
  const totalIssues =
    warnings +
    interviewEvents.length +
    mcqViolations +
    (mcqProctoring?.flags ?? 0) +
    mcqPhoneFlags;

  let status: 'clean' | 'minor_issues' | 'major_issues' = 'clean';
  if (
    codingReport?.reason === 'VIOLATIONS' ||
    warnings >= 5 ||
    codingViolations >= 2 ||
    interviewViolations >= 2 ||
    mcqViolations >= 2 ||
    (attentionPct !== null && attentionPct < 70)
  ) {
    status = 'major_issues';
  } else if (
    warnings > 0 ||
    codingEvents.length > 0 ||
    interviewEvents.length > 0 ||
    mcqViolations > 0 ||
    (attentionPct !== null && attentionPct < 90) ||
    totalIssues > warnings + interviewEvents.length
  ) {
    status = 'minor_issues';
  }

  return { status, totalIssues };
}

function formatOffsetMmSs(offsetSeconds: number | null): string {
  if (offsetSeconds === null || !Number.isFinite(offsetSeconds)) return '--:--';
  const clamped = Math.max(0, Math.round(offsetSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function formatCodingDetails(type: string, details?: string): string | null {
  if (!details) return null;
  if (EVENT_LABELS[details]) return EVENT_LABELS[details];
  if (
    (type === 'PASTE_BLOCKED' ||
      type === 'COPY_BLOCKED' ||
      type === 'DROP_BLOCKED') &&
    /^\d+$/.test(details.trim())
  ) {
    return `${details.trim()} chars`;
  }
  return details;
}

interface TimelineEntry {
  id: string;
  offsetLabel: string;
  label: string;
  details: string | null;
  severity: ProctoringSeverity;
}

interface IntegrityProctoringSectionProps {
  codingReport: CodingReportData | null;
  interviewSummary: InterviewSummaryData | null;
  mcqProctoring?: McqProctoringData | null;
}

export default function IntegrityProctoringSection({
  codingReport,
  interviewSummary,
  mcqProctoring,
}: IntegrityProctoringSectionProps) {
  const codingEvents = Array.isArray(codingReport?.antiCheatEvents)
    ? codingReport.antiCheatEvents
    : [];
  const mcqEvents = mcqProctoring?.events ?? [];
  const mcqFlags =
    (mcqProctoring?.flags ?? 0) +
    mcqEvents.filter(event => event.type === 'PHONE_DETECTED').length;
  const mcqViolations = mcqProctoring?.violations ?? 0;
  const mcqTimeline: TimelineEntry[] = mcqEvents.map((event, idx) => ({
    id: `mcq-${idx}`,
    offsetLabel: '--:--',
    label: formatEventLabel(event.type),
    details: event.type === 'PHONE_DETECTED' ? null : (event.details ?? null),
    severity: classifyEventSeverity(event.type, event.details, event.severity),
  }));

  const codingStartMs =
    typeof codingReport?.completedAt === 'number' &&
    typeof codingReport?.duration === 'number'
      ? codingReport.completedAt - codingReport.duration * 1000
      : codingEvents.length > 0 && typeof codingEvents[0].timestamp === 'number'
        ? codingEvents[0].timestamp
        : null;

  const codingTimeline: TimelineEntry[] = codingEvents.map((ev, idx) => {
    const severity = classifyEventSeverity(ev.type, ev.details, ev.severity);
    const offsetSec =
      codingStartMs !== null && typeof ev.timestamp === 'number'
        ? (ev.timestamp - codingStartMs) / 1000
        : null;
    const label =
      ev.type === 'CAMERA_VIOLATION' && ev.details && EVENT_LABELS[ev.details]
        ? `Camera: ${EVENT_LABELS[ev.details]}`
        : formatEventLabel(ev.type);
    const formattedDetails =
      ev.type === 'CAMERA_VIOLATION' && ev.details && EVENT_LABELS[ev.details]
        ? null
        : formatCodingDetails(ev.type, ev.details);

    return {
      id: `coding-${idx}`,
      offsetLabel: formatOffsetMmSs(offsetSec),
      label,
      details: formattedDetails,
      severity,
    };
  });

  const codingCounts: Record<string, number> = {};
  let codingFlags = 0;
  let codingViolations = 0;
  for (const ev of codingEvents) {
    const key =
      ev.type === 'CAMERA_VIOLATION' && ev.details ? ev.details : ev.type;
    codingCounts[key] = (codingCounts[key] ?? 0) + 1;
    if (
      classifyEventSeverity(ev.type, ev.details, ev.severity) === 'violation'
    ) {
      codingViolations += 1;
    } else {
      codingFlags += 1;
    }
  }

  const vp = parseVideoProctoring(interviewSummary?.videoProctoring);
  const interviewEvents = vp?.events ?? [];

  const firstInterviewTs =
    interviewEvents.length > 0 ? interviewEvents[0].startedAt : null;
  const isEpochSeconds = firstInterviewTs !== null && firstInterviewTs > 1e9;
  const interviewDurationSec =
    vp?.secondsObserved ??
    (typeof interviewSummary?.duration === 'number'
      ? interviewSummary.duration * 60
      : null);
  const interviewStartSec = isEpochSeconds
    ? typeof interviewSummary?.completedAt === 'number' &&
      interviewDurationSec !== null
      ? interviewSummary.completedAt / 1000 - interviewDurationSec
      : firstInterviewTs
    : 0;

  const interviewTimeline: TimelineEntry[] = interviewEvents.map((ev, idx) => {
    const severity = classifyEventSeverity(ev.kind, ev.detail, ev.severity);
    const offsetSec =
      interviewStartSec !== null ? ev.startedAt - interviewStartSec : null;
    const durationPart =
      typeof ev.duration === 'number' && ev.duration > 0
        ? `${ev.duration.toFixed(1)}s`
        : ev.phase === 'start' && ev.endedAt === null
          ? 'ongoing'
          : null;
    const detailParts = [ev.detail || null, durationPart].filter(Boolean);

    return {
      id: `interview-${idx}`,
      offsetLabel: formatOffsetMmSs(offsetSec),
      label: formatEventLabel(ev.kind),
      details: detailParts.length > 0 ? detailParts.join(' · ') : null,
      severity,
    };
  });

  const interviewCounts: Record<string, number> = {
    ...(vp?.eventCounts ?? {}),
  };
  let interviewFlags = 0;
  let interviewViolations = 0;
  for (const ev of interviewEvents) {
    if (!vp?.eventCounts || Object.keys(vp.eventCounts).length === 0) {
      interviewCounts[ev.kind] = (interviewCounts[ev.kind] ?? 0) + 1;
    }
    if (
      classifyEventSeverity(ev.kind, ev.detail, ev.severity) === 'violation'
    ) {
      interviewViolations += 1;
    } else {
      interviewFlags += 1;
    }
  }

  const reasonInfo = codingReport?.reason
    ? (REASON_LABELS[codingReport.reason] ?? {
        label: formatEventLabel(codingReport.reason),
        tone: 'neutral' as const,
      })
    : null;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Shield className="h-5 w-5" />
          Integrity / Proctoring
        </CardTitle>
        <CardDescription>
          Combined anti-cheat and video proctoring signals across both
          assessment rounds
        </CardDescription>
      </CardHeader>
      <CardContent className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Coding Round */}
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h4 className="flex items-center gap-2 font-semibold">
              <Code className="h-4 w-4 text-muted-foreground" />
              Coding round
            </h4>
            {reasonInfo && (
              <Badge
                variant="outline"
                className={
                  reasonInfo.tone === 'danger'
                    ? 'border-red-200 bg-red-50 text-red-700'
                    : reasonInfo.tone === 'warning'
                      ? 'border-amber-200 bg-amber-50 text-amber-800'
                      : 'border-border bg-muted/50 text-muted-foreground'
                }
              >
                {reasonInfo.label}
              </Badge>
            )}
          </div>

          {!codingReport ? (
            <p className="text-sm text-muted-foreground">
              Coding assessment has not been completed yet.
            </p>
          ) : (
            <>
              <div className="flex flex-wrap gap-2">
                <Badge
                  variant="outline"
                  className={
                    codingViolations > 0
                      ? 'border-red-200 bg-red-50 text-red-700'
                      : 'border-green-200 bg-green-50 text-green-700'
                  }
                >
                  {codingViolations}{' '}
                  {codingViolations === 1 ? 'violation' : 'violations'}
                </Badge>
                <Badge
                  variant="outline"
                  className={
                    codingFlags > 0
                      ? 'border-amber-200 bg-amber-50 text-amber-800'
                      : 'border-border bg-muted/50 text-muted-foreground'
                  }
                >
                  {codingFlags} {codingFlags === 1 ? 'flag' : 'flags'}
                </Badge>
                {typeof codingReport.warningCount === 'number' && (
                  <Badge variant="secondary">
                    {codingReport.warningCount} warnings
                  </Badge>
                )}
                {Object.entries(codingCounts).map(([key, count]) => (
                  <Badge key={key} variant="secondary">
                    {formatEventLabel(key)} × {count}
                  </Badge>
                ))}
              </div>

              <Separator />

              {codingTimeline.length === 0 ? (
                <div className="flex items-center gap-2 rounded-md border bg-muted/30 p-3 text-sm text-muted-foreground">
                  <CheckCircle className="h-4 w-4 text-green-600" />
                  No anti-cheat events recorded during the coding round.
                </div>
              ) : (
                <div className="max-h-60 space-y-2 overflow-y-auto pr-1">
                  {codingTimeline.map(item => (
                    <TimelineRow key={item.id} item={item} />
                  ))}
                </div>
              )}
            </>
          )}
        </div>

        {mcqProctoring && (
          <div className="space-y-4">
            <h4 className="flex items-center gap-2 font-semibold">
              <Shield className="h-4 w-4 text-muted-foreground" />
              MCQ round
            </h4>
            <div className="flex flex-wrap gap-2">
              <Badge variant="outline">
                {mcqViolations}{' '}
                {mcqViolations === 1 ? 'violation' : 'violations'}
              </Badge>
              <Badge variant="outline">
                {mcqFlags} {mcqFlags === 1 ? 'flag' : 'flags'}
              </Badge>
            </div>
            {mcqTimeline.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No anti-cheat events recorded during the MCQ round.
              </p>
            ) : (
              <div className="max-h-60 space-y-2 overflow-y-auto pr-1">
                {mcqTimeline.map(item => (
                  <TimelineRow key={item.id} item={item} />
                ))}
              </div>
            )}
          </div>
        )}

        {/* AI Interview */}
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h4 className="flex items-center gap-2 font-semibold">
              <Video className="h-4 w-4 text-muted-foreground" />
              AI interview
            </h4>
            {vp?.attentionPct !== undefined && (
              <Badge
                variant="outline"
                className={
                  vp.attentionPct >= 90
                    ? 'border-green-200 bg-green-50 text-green-700'
                    : vp.attentionPct >= 70
                      ? 'border-amber-200 bg-amber-50 text-amber-800'
                      : 'border-red-200 bg-red-50 text-red-700'
                }
              >
                {vp.attentionPct.toFixed(1)}% attention
              </Badge>
            )}
          </div>

          {!interviewSummary ? (
            <p className="text-sm text-muted-foreground">
              AI interview has not been completed yet.
            </p>
          ) : !vp ? (
            <p className="text-sm text-muted-foreground">
              No video proctoring telemetry recorded for this interview.
            </p>
          ) : (
            <>
              <div className="flex flex-wrap gap-2">
                <Badge
                  variant="outline"
                  className={
                    interviewViolations > 0
                      ? 'border-red-200 bg-red-50 text-red-700'
                      : 'border-green-200 bg-green-50 text-green-700'
                  }
                >
                  {interviewViolations}{' '}
                  {interviewViolations === 1 ? 'violation' : 'violations'}
                </Badge>
                <Badge
                  variant="outline"
                  className={
                    interviewFlags > 0
                      ? 'border-amber-200 bg-amber-50 text-amber-800'
                      : 'border-border bg-muted/50 text-muted-foreground'
                  }
                >
                  {interviewFlags} {interviewFlags === 1 ? 'flag' : 'flags'}
                </Badge>
                {vp.secondsObserved !== undefined && (
                  <Badge variant="secondary">
                    {Math.round(vp.secondsObserved)}s observed
                  </Badge>
                )}
                {Object.entries(interviewCounts).map(([key, count]) => (
                  <Badge key={key} variant="secondary">
                    {formatEventLabel(key)} × {count}
                  </Badge>
                ))}
              </div>

              <Separator />

              {interviewTimeline.length === 0 ? (
                <div className="flex items-center gap-2 rounded-md border bg-muted/30 p-3 text-sm text-muted-foreground">
                  <CheckCircle className="h-4 w-4 text-green-600" />
                  No video proctoring events recorded during the AI interview.
                </div>
              ) : (
                <div className="max-h-60 space-y-2 overflow-y-auto pr-1">
                  {interviewTimeline.map(item => (
                    <TimelineRow key={item.id} item={item} />
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

function TimelineRow({ item }: { item: TimelineEntry }) {
  const isViolation = item.severity === 'violation';
  return (
    <div
      className={`flex items-start justify-between gap-3 rounded-md border px-3 py-2 text-sm ${
        isViolation
          ? 'border-red-200 bg-red-50/70 text-red-950'
          : 'border-amber-200 bg-amber-50/70 text-amber-950'
      }`}
    >
      <div className="flex min-w-0 items-start gap-2">
        {isViolation ? (
          <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
        ) : (
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
        )}
        <div className="min-w-0">
          <div className="font-medium leading-tight">{item.label}</div>
          {item.details && (
            <div className="mt-0.5 truncate text-xs opacity-80">
              {item.details}
            </div>
          )}
        </div>
      </div>
      <span className="shrink-0 font-mono text-xs opacity-75">
        {item.offsetLabel}
      </span>
    </div>
  );
}
