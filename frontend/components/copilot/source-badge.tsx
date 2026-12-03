import { Badge } from '@/components/ui/badge';
import type { GroundingSource } from '@/lib/copilot/types';

const LABELS: Record<GroundingSource, string> = {
  resume: 'Résumé',
  coding_report: 'Coding round',
  jd: 'Job description',
  prior_interview: 'AI interview',
  transcript: 'Transcript',
};

export function SourceBadge({ source }: { source: GroundingSource }) {
  return (
    <Badge variant="outline" className="text-muted-foreground font-normal">
      {LABELS[source] ?? source}
    </Badge>
  );
}

/** A verbatim quote with where it came from. */
export function Evidence({
  source,
  quote,
}: {
  source: GroundingSource;
  quote: string;
}) {
  if (!quote) return null;
  return (
    <div className="text-muted-foreground mt-1 flex flex-wrap items-start gap-2 text-xs">
      <SourceBadge source={source} />
      <q className="italic">{quote}</q>
    </div>
  );
}
