// Deterministic protected-attribute filter (doc 08, section 8). Runs on every
// model output before it reaches the interviewer, on top of the prompt rules.

const PROTECTED_PATTERNS: { topic: string; pattern: RegExp }[] = [
  {
    topic: 'caste',
    pattern:
      /\b(caste|jati|surname origin|reservation category|sc\/st|obc|community background)\b/i,
  },
  {
    topic: 'religion',
    pattern:
      /\b(religio\w*|faith|pray\w*|temple|mosque|church|gurudwara|fasting|halal|religious beliefs)\b/i,
  },
  {
    topic: 'home town',
    pattern:
      /\b(home ?town|native place|native state|originally from|where (are|were) you (born|from)|place of birth|birthplace|which village|pin ?code|zip ?code)\b/i,
  },
  {
    topic: 'marriage',
    pattern:
      /\b(married|marriage|marital|spouse|husband|wife|fianc\w*|wedding|boyfriend|girlfriend)\b/i,
  },
  {
    topic: 'family',
    pattern:
      /\b(kids|your children|have children|child ?care|pregnan\w*|maternity|paternity|family plans?|start a family|your parents|in-laws)\b/i,
  },
  {
    topic: 'age',
    pattern:
      /\b(your age|how old|years old|date of birth|birth ?year|graduation year|year (you|she|he|they) graduated|when did (you|she|he|they) graduate|passing[- ]out year|batch year|retirement age|until retirement)\b/i,
  },
  {
    topic: 'health',
    pattern:
      /\b(disabilit\w*|medical (history|condition)|health condition|mental health|illness|hiv)\b/i,
  },
  {
    topic: 'gender',
    pattern:
      /\b(gender identity|sexual orientation|gender transition|pronouns)\b/i,
  },
  {
    topic: 'face or emotion',
    pattern:
      /\b(facial|face looked|eye contact|body language|seemed (nervous|anxious|emotional)|tone of voice|emotion\w*)\b/i,
  },
];

export function protectedTopic(text: string): string | null {
  for (const { topic, pattern } of PROTECTED_PATTERNS) {
    if (pattern.test(text)) return topic;
  }
  return null;
}

export const GUARDRAIL_PROMPT = `FAIRNESS RULES (non-negotiable):
- Never suggest or mention questions about caste, religion, home town / native place / place of birth, marriage or relationships, children or family plans, pregnancy, age or graduation year, health or disability, gender identity or sexual orientation.
- Never comment on the candidate's face, appearance, eye contact, body language, tone of voice or emotions. Judge only job-related answers.
- Never accuse the candidate of lying or cheating. Phrase gaps or mismatches as neutral clarification questions.
- Never invent facts. Every claim must be backed by a verbatim quote from the inputs.`;

function tokens(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter(w => w.length > 2 && !STOPWORDS.has(w))
  );
}

const STOPWORDS = new Set([
  'the',
  'she',
  'her',
  'his',
  'him',
  'and',
  'for',
  'you',
  'your',
  'how',
  'what',
  'why',
  'did',
  'does',
  'ask',
  'them',
  'they',
  'their',
  'with',
  'that',
  'this',
  'about',
  'would',
  'can',
  'could',
  'when',
  'which',
  'tell',
  'more',
  'were',
  'was',
  'have',
  'has',
  'from',
  'into',
  'any',
  'there',
  'walk',
  'through',
  'describe',
]);

/** Jaccard similarity on content words; 1 = same topic words. */
export function similarity(a: string, b: string): number {
  const ta = tokens(a);
  const tb = tokens(b);
  if (ta.size === 0 || tb.size === 0) return 0;
  let shared = 0;
  for (const t of ta) if (tb.has(t)) shared++;
  return shared / (ta.size + tb.size - shared);
}

/** True if most content words of `quote` appear in `haystack` (lenient grounding check). */
export function isGrounded(quote: string, haystack: string): boolean {
  const words = [...tokens(quote)];
  if (words.length === 0) return false;
  const hay = haystack.toLowerCase();
  const found = words.filter(w => hay.includes(w)).length;
  return found / words.length >= 0.6;
}
