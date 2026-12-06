// Plain data and pure functions shared by Convex functions and the UI.
// No server imports here, so client components can import it directly.

// ---------------------------------------------------------------- MCQ sections

export const MCQ_SECTIONS = [
  'role',
  'numerical',
  'logical',
  'verbal',
  'critical',
] as const;
export type McqSection = (typeof MCQ_SECTIONS)[number];

export const MCQ_SECTION_META: Record<
  McqSection,
  { label: string; short: string; brief: string }
> = {
  role: {
    label: 'Role knowledge',
    short: 'Role',
    brief:
      "the job's required skills and tools, pitched at the candidate's level",
  },
  numerical: {
    label: 'Numerical reasoning',
    short: 'Numerical',
    brief:
      'percentages, ratios, rates and reading numbers from a short table or chart described in text; solvable without a calculator',
  },
  logical: {
    label: 'Logical reasoning',
    short: 'Logical',
    brief:
      'number or letter sequences, patterns, ordering puzzles and if-then deductions',
  },
  verbal: {
    label: 'Verbal reasoning',
    short: 'Verbal',
    brief:
      'a 2-4 sentence workplace passage followed by a statement; options are "True", "False", "Cannot say"',
  },
  critical: {
    label: 'Critical thinking',
    short: 'Critical',
    brief:
      'short workplace scenarios: spot the hidden assumption, the strongest evidence, or the weakest argument',
  },
};

export function isMcqSection(value: unknown): value is McqSection {
  return MCQ_SECTIONS.includes(value as McqSection);
}

// Split `count` questions as evenly as possible across sections (first ones get the remainder).
export function sectionQuotas(
  sections: McqSection[],
  count: number
): { section: McqSection; count: number }[] {
  const list = sections.length > 0 ? sections : (['role'] as McqSection[]);
  const base = Math.floor(count / list.length);
  const extra = count % list.length;
  return list
    .map((section, i) => ({ section, count: base + (i < extra ? 1 : 0) }))
    .filter(q => q.count > 0);
}

// ------------------------------------------------------------ Personality round

export const LIKERT = [
  'Strongly disagree',
  'Disagree',
  'Neutral',
  'Agree',
  'Strongly agree',
] as const;

export type TraitKey =
  | 'extraversion'
  | 'agreeableness'
  | 'conscientiousness'
  | 'stability'
  | 'openness'
  | 'autonomy'
  | 'teamwork'
  | 'structure'
  | 'learning';

export interface TraitMeta {
  label: string;
  group: 'personality' | 'values';
  low: string;
  high: string;
}

export const TRAITS: Record<TraitKey, TraitMeta> = {
  extraversion: {
    label: 'Extraversion',
    group: 'personality',
    low: 'Reserved',
    high: 'Outgoing',
  },
  agreeableness: {
    label: 'Agreeableness',
    group: 'personality',
    low: 'Tough-minded',
    high: 'Cooperative',
  },
  conscientiousness: {
    label: 'Conscientiousness',
    group: 'personality',
    low: 'Flexible',
    high: 'Organised',
  },
  stability: {
    label: 'Emotional stability',
    group: 'personality',
    low: 'Reactive',
    high: 'Even-tempered',
  },
  openness: {
    label: 'Openness to ideas',
    group: 'personality',
    low: 'Practical',
    high: 'Curious',
  },
  autonomy: {
    label: 'Autonomy',
    group: 'values',
    low: 'Likes guidance',
    high: 'Likes autonomy',
  },
  teamwork: {
    label: 'Teamwork',
    group: 'values',
    low: 'Independent',
    high: 'Team-oriented',
  },
  structure: {
    label: 'Structure',
    group: 'values',
    low: 'Likes variety',
    high: 'Likes structure',
  },
  learning: {
    label: 'Learning',
    group: 'values',
    low: 'Depth-focused',
    high: 'Learning-driven',
  },
};

export const TRAIT_KEYS = Object.keys(TRAITS) as TraitKey[];

export interface PersonalityItem {
  id: string;
  text: string;
  trait: TraitKey | 'check';
  reverse?: boolean;
}

// Big Five items are the public-domain Mini-IPIP (Donnellan et al., 2006),
// with neuroticism reported the other way round as emotional stability.
// Work-values items are our own. One attention-check item is mixed in.
export const PERSONALITY_ITEMS: PersonalityItem[] = [
  { id: 'e1', text: 'I am the life of the party.', trait: 'extraversion' },
  {
    id: 'a1',
    text: "I sympathize with others' feelings.",
    trait: 'agreeableness',
  },
  {
    id: 'c1',
    text: 'I get chores done right away.',
    trait: 'conscientiousness',
  },
  {
    id: 's1',
    text: 'I have frequent mood swings.',
    trait: 'stability',
    reverse: true,
  },
  { id: 'o1', text: 'I have a vivid imagination.', trait: 'openness' },
  {
    id: 'v1',
    text: 'I do my best work when I can decide how to approach a task.',
    trait: 'autonomy',
  },
  {
    id: 'e2',
    text: "I don't talk a lot.",
    trait: 'extraversion',
    reverse: true,
  },
  {
    id: 'a2',
    text: "I am not interested in other people's problems.",
    trait: 'agreeableness',
    reverse: true,
  },
  {
    id: 'c2',
    text: 'I often forget to put things back in their proper place.',
    trait: 'conscientiousness',
    reverse: true,
  },
  { id: 's2', text: 'I am relaxed most of the time.', trait: 'stability' },
  {
    id: 'v2',
    text: 'I would rather work through a hard problem with others than on my own.',
    trait: 'teamwork',
  },
  {
    id: 'o2',
    text: 'I am not interested in abstract ideas.',
    trait: 'openness',
    reverse: true,
  },
  {
    id: 'e3',
    text: 'I talk to a lot of different people at parties.',
    trait: 'extraversion',
  },
  { id: 'a3', text: "I feel others' emotions.", trait: 'agreeableness' },
  {
    id: 'v3',
    text: 'I like knowing what my week will look like in advance.',
    trait: 'structure',
  },
  { id: 'c3', text: 'I like order.', trait: 'conscientiousness' },
  {
    id: 's3',
    text: 'I get upset easily.',
    trait: 'stability',
    reverse: true,
  },
  {
    id: 'chk',
    text: 'To show you are reading carefully, please choose "Agree" for this statement.',
    trait: 'check',
  },
  {
    id: 'o3',
    text: 'I have difficulty understanding abstract ideas.',
    trait: 'openness',
    reverse: true,
  },
  {
    id: 'v4',
    text: 'Learning new skills matters more to me than a bigger job title.',
    trait: 'learning',
  },
  {
    id: 'e4',
    text: 'I keep in the background.',
    trait: 'extraversion',
    reverse: true,
  },
  {
    id: 'a4',
    text: 'I am not really interested in others.',
    trait: 'agreeableness',
    reverse: true,
  },
  {
    id: 'v5',
    text: 'I prefer clear step-by-step instructions before I start something new.',
    trait: 'autonomy',
    reverse: true,
  },
  {
    id: 'c4',
    text: 'I make a mess of things.',
    trait: 'conscientiousness',
    reverse: true,
  },
  { id: 's4', text: 'I seldom feel blue.', trait: 'stability' },
  {
    id: 'v6',
    text: 'I get more done when I work alone than in a group.',
    trait: 'teamwork',
    reverse: true,
  },
  {
    id: 'o4',
    text: 'I do not have a good imagination.',
    trait: 'openness',
    reverse: true,
  },
  {
    id: 'v7',
    text: 'I enjoy work where priorities change often.',
    trait: 'structure',
    reverse: true,
  },
  {
    id: 'v8',
    text: 'I would rather master the tools I know than keep picking up new ones.',
    trait: 'learning',
    reverse: true,
  },
];

const ATTENTION_CHECK_ANSWER = 4; // "Agree"
const FAST_SECONDS_PER_ITEM = 2;

export interface PersonalityQuality {
  consistency: number; // 0-100, agreement between paired items of the same trait
  attentionCheckPassed: boolean;
  straightLined: boolean; // same answer to almost every item
  tooFast: boolean;
  flags: string[]; // plain-language notes for the recruiter
}

export interface PersonalityReport {
  traits: Record<TraitKey, number>; // 0-100
  quality: PersonalityQuality;
  durationSeconds: number | null;
  answeredAt: number;
  summary?: string;
  strengths?: string[];
  probe?: string[];
  summarySource?: 'gemini' | 'rules' | 'pending' | 'seed';
}

// answers: 1-5 per item, in PERSONALITY_ITEMS order.
export function scorePersonality(
  answers: number[],
  durationSeconds: number | null
): Omit<PersonalityReport, 'answeredAt'> {
  const byTrait = new Map<TraitKey, number[]>();
  const pairGaps: number[] = [];
  let check = 0;

  PERSONALITY_ITEMS.forEach((item, i) => {
    const raw = answers[i];
    if (item.trait === 'check') {
      check = raw;
      return;
    }
    const value = item.reverse ? 6 - raw : raw;
    const list = byTrait.get(item.trait) ?? [];
    list.push(value);
    byTrait.set(item.trait, list);
  });

  const traits = {} as Record<TraitKey, number>;
  for (const key of TRAIT_KEYS) {
    const values = byTrait.get(key) ?? [];
    const mean = values.reduce((a, b) => a + b, 0) / (values.length || 1);
    traits[key] = Math.round(((mean - 1) / 4) * 100);
    // Spread within a trait: forward and reversed items should roughly agree.
    if (values.length >= 2) {
      pairGaps.push(Math.max(...values) - Math.min(...values));
    }
  }

  const avgGap = pairGaps.reduce((a, b) => a + b, 0) / (pairGaps.length || 1);
  const consistency = Math.round(100 - (avgGap / 4) * 100);

  const scored = answers.filter(
    (_, i) => PERSONALITY_ITEMS[i].trait !== 'check'
  );
  const counts = new Map<number, number>();
  for (const a of scored) counts.set(a, (counts.get(a) ?? 0) + 1);
  const mostCommon = Math.max(...counts.values());
  const straightLined = mostCommon / scored.length >= 0.8;

  const attentionCheckPassed = check === ATTENTION_CHECK_ANSWER;
  const tooFast =
    durationSeconds !== null &&
    durationSeconds < PERSONALITY_ITEMS.length * FAST_SECONDS_PER_ITEM;

  const flags: string[] = [];
  if (!attentionCheckPassed) flags.push('Missed the attention-check statement');
  if (straightLined)
    flags.push('Gave the same answer to almost every statement');
  if (tooFast)
    flags.push('Finished faster than it takes to read the statements');
  if (consistency < 50) {
    flags.push('Answers to similar statements often contradicted each other');
  }

  return {
    traits,
    quality: {
      consistency,
      attentionCheckPassed,
      straightLined,
      tooFast,
      flags,
    },
    durationSeconds,
  };
}

// Used when Gemini is unavailable, and for seeded demo candidates.
export function ruleBasedSummary(traits: Record<TraitKey, number>): {
  summary: string;
  strengths: string[];
  probe: string[];
} {
  const describe = (key: TraitKey) => {
    const t = TRAITS[key];
    const v = traits[key];
    return v >= 50 ? t.high.toLowerCase() : t.low.toLowerCase();
  };
  const personality = TRAIT_KEYS.filter(k => TRAITS[k].group === 'personality');
  const sorted = [...personality].sort(
    (a, b) => Math.abs(traits[b] - 50) - Math.abs(traits[a] - 50)
  );
  const [first, second] = sorted;
  // Values within 40-60 are "no strong preference", so leave them out of the sentence.
  const leanings = (['teamwork', 'structure', 'autonomy', 'learning'] as const)
    .filter(k => Math.abs(traits[k] - 50) > 10)
    .map(k => (traits[k] > 50 ? TRAITS[k].high : TRAITS[k].low).toLowerCase());
  const values =
    leanings.length > 0
      ? `Work style: ${leanings.join(', ').replace(/, ([^,]*)$/, ' and $1')}.`
      : 'They show no strong preference on autonomy, teamwork or structure.';
  const summary = `Comes across as mostly ${describe(first)} and ${describe(second)}. ${values}`;

  const strengths: string[] = [];
  if (traits.conscientiousness >= 65)
    strengths.push('Likely to follow through and keep work organised');
  if (traits.agreeableness >= 65)
    strengths.push('Likely to collaborate smoothly and support teammates');
  if (traits.stability >= 65)
    strengths.push('Likely to stay calm under deadline pressure');
  if (traits.openness >= 65)
    strengths.push('Open to new ideas and unfamiliar problems');
  if (traits.extraversion >= 65)
    strengths.push('Comfortable speaking up and working with many people');
  if (traits.learning >= 65) strengths.push('Motivated by learning new skills');
  if (strengths.length === 0)
    strengths.push('Balanced profile with no strong extremes');

  const probe: string[] = [];
  if (traits.conscientiousness < 40)
    probe.push('Ask how they keep track of deadlines and loose ends');
  if (traits.stability < 40)
    probe.push('Ask about a stressful week and how they handled it');
  if (traits.agreeableness < 40)
    probe.push('Ask about a disagreement with a teammate and how it ended');
  if (traits.autonomy >= 70)
    probe.push('Check how much direction the team will actually give');
  if (traits.structure >= 70)
    probe.push('Check how they cope when priorities change mid-sprint');
  if (traits.teamwork < 35)
    probe.push('Ask how they like to collaborate and share context');
  if (probe.length === 0)
    probe.push('Ask for a recent example that shows how they prefer to work');

  return {
    summary,
    strengths: strengths.slice(0, 3),
    probe: probe.slice(0, 3),
  };
}
