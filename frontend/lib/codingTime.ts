export const MUCH_FASTER_THAN_AVERAGE_RATIO = 0.4;
export const SLOWER_THAN_AVERAGE_RATIO = 1.6;

export type CodingTimeComparisonBasis = 'same problem' | 'same job';
export type CodingTimeLabel =
  'much faster than average' | 'slower than average' | 'about average';

export interface CodingTimeCandidate {
  _id: string;
  jobId: string;
  codingQuestionId?: string;
  codingReport?: string;
  isTest?: boolean;
}

export interface CodingTimeComparison {
  durationSeconds: number;
  averageDurationSeconds: number;
  groupSize: number;
  basis: CodingTimeComparisonBasis;
  ratio: number;
  label: CodingTimeLabel;
}

function getDurationSeconds(candidate: CodingTimeCandidate): number | null {
  if (!candidate.codingReport) return null;

  try {
    const report = JSON.parse(candidate.codingReport) as { duration?: unknown };
    return typeof report.duration === 'number' &&
      Number.isFinite(report.duration) &&
      report.duration > 0
      ? report.duration
      : null;
  } catch {
    return null;
  }
}

export function getCodingTimeComparisons(
  candidates: readonly CodingTimeCandidate[]
): Map<string, CodingTimeComparison> {
  const durations = new Map<string, number>();
  for (const candidate of candidates) {
    const duration = getDurationSeconds(candidate);
    if (duration !== null) durations.set(candidate._id, duration);
  }

  const comparisons = new Map<string, CodingTimeComparison>();

  for (const candidate of candidates) {
    const durationSeconds = durations.get(candidate._id);
    if (durationSeconds === undefined) continue;

    const eligiblePeers = candidates.filter(
      peer =>
        peer._id !== candidate._id && !peer.isTest && durations.has(peer._id)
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

    const averageDurationSeconds =
      peers.reduce((sum, peer) => sum + durations.get(peer._id)!, 0) /
      peers.length;
    const ratio = durationSeconds / averageDurationSeconds;
    const label: CodingTimeLabel =
      ratio < MUCH_FASTER_THAN_AVERAGE_RATIO
        ? 'much faster than average'
        : ratio > SLOWER_THAN_AVERAGE_RATIO
          ? 'slower than average'
          : 'about average';

    comparisons.set(candidate._id, {
      durationSeconds,
      averageDurationSeconds,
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
