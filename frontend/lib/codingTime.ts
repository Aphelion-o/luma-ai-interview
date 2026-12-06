export const MUCH_FASTER_THAN_USUAL_RATIO = 0.4;
export const SLOWER_THAN_USUAL_RATIO = 1.6;
// Runs shorter than this are throwaway tests, not real attempts, so they never set the norm.
export const MIN_PEER_DURATION_SECONDS = 60;
// A session that was ended early is not a solve time, for the candidate or as a peer.
const ENDED_EARLY_REASONS = new Set(['VIOLATIONS', 'SYSTEM_ERROR']);

export type CodingTimeComparisonBasis = 'same problem' | 'same job';
export type CodingTimeLabel =
  'much faster than usual' | 'slower than usual' | 'about usual';

export interface CodingTimeCandidate {
  _id: string;
  jobId: string;
  codingQuestionId?: string;
  codingReport?: string;
  isTest?: boolean;
}

export interface CodingTimeComparison {
  durationSeconds: number;
  medianDurationSeconds: number;
  groupSize: number;
  basis: CodingTimeComparisonBasis;
  ratio: number;
  label: CodingTimeLabel;
}

interface CodingTiming {
  durationSeconds: number;
  endedEarly: boolean;
}

function parseCodingTiming(
  candidate: CodingTimeCandidate
): CodingTiming | null {
  if (!candidate.codingReport) return null;
  try {
    const report: unknown = JSON.parse(candidate.codingReport);
    if (!report || typeof report !== 'object') return null;
    const { duration, reason } = report as {
      duration?: unknown;
      reason?: unknown;
    };
    if (
      typeof duration !== 'number' ||
      !Number.isFinite(duration) ||
      duration <= 0
    ) {
      return null;
    }
    return {
      durationSeconds: duration,
      endedEarly: typeof reason === 'string' && ENDED_EARLY_REASONS.has(reason),
    };
  } catch {
    return null;
  }
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sorted[mid]
    : (sorted[mid - 1] + sorted[mid]) / 2;
}

export function getCodingTimeComparisons(
  candidates: readonly CodingTimeCandidate[]
): Map<string, CodingTimeComparison> {
  const timings = new Map<string, CodingTiming>();
  for (const candidate of candidates) {
    const timing = parseCodingTiming(candidate);
    if (timing) timings.set(candidate._id, timing);
  }

  const isValidPeer = (peer: CodingTimeCandidate) => {
    const timing = timings.get(peer._id);
    return (
      !peer.isTest &&
      timing !== undefined &&
      !timing.endedEarly &&
      timing.durationSeconds >= MIN_PEER_DURATION_SECONDS
    );
  };

  const comparisons = new Map<string, CodingTimeComparison>();

  for (const candidate of candidates) {
    const timing = timings.get(candidate._id);
    if (!timing || timing.endedEarly) continue;

    const eligiblePeers = candidates.filter(
      peer => peer._id !== candidate._id && isValidPeer(peer)
    );
    const problemPeers = candidate.codingQuestionId
      ? eligiblePeers.filter(
          peer => peer.codingQuestionId === candidate.codingQuestionId
        )
      : [];
    const useProblemGroup = problemPeers.length >= 2;
    const peers = useProblemGroup
      ? problemPeers
      : eligiblePeers.filter(peer => peer.jobId === candidate.jobId);

    if (peers.length < 2) continue;

    const medianDurationSeconds = median(
      peers.map(peer => timings.get(peer._id)!.durationSeconds)
    );
    const ratio = timing.durationSeconds / medianDurationSeconds;
    const label: CodingTimeLabel =
      ratio < MUCH_FASTER_THAN_USUAL_RATIO
        ? 'much faster than usual'
        : ratio > SLOWER_THAN_USUAL_RATIO
          ? 'slower than usual'
          : 'about usual';

    comparisons.set(candidate._id, {
      durationSeconds: timing.durationSeconds,
      medianDurationSeconds,
      groupSize: peers.length,
      basis: useProblemGroup ? 'same problem' : 'same job',
      ratio,
      label,
    });
  }

  return comparisons;
}

export function formatCodingDuration(seconds: number): string {
  const roundedSeconds = Math.round(seconds);
  const minutes = Math.floor(roundedSeconds / 60);
  const remainingSeconds = roundedSeconds % 60;

  if (minutes === 0) return `${remainingSeconds}s`;
  if (remainingSeconds === 0) return `${minutes}m`;
  return `${minutes}m ${remainingSeconds}s`;
}
