import type {AnalysisSegment, MorphologyTag, SyntaxHint} from '../types.ts';

export const ANALYZE_MAX_LOOKAHEAD = 8;

const STANDALONE_MORPHOLOGY: Readonly<Record<string, MorphologyTag>> = {
  // Genitive ('brel sgra)
  gi: {role: 'genitive', label: 'Genitive', kind: 'particle'},
  kyi: {role: 'genitive', label: 'Genitive', kind: 'particle'},
  gyi: {role: 'genitive', label: 'Genitive', kind: 'particle'},
  yi: {role: 'genitive', label: 'Genitive', kind: 'particle'},

  // Ergative / Instrumental (byed sgra)
  gis: {role: 'ergative', label: 'Ergative / Inst.', kind: 'particle'},
  kyis: {role: 'ergative', label: 'Ergative / Inst.', kind: 'particle'},
  gyis: {role: 'ergative', label: 'Ergative / Inst.', kind: 'particle'},
  yis: {role: 'ergative', label: 'Ergative / Inst.', kind: 'particle'},

  // Locative / Dative / Terminative (la don)
  la: {role: 'locative', label: 'Locative / Dat.', kind: 'particle'},
  tu: {role: 'locative', label: 'Locative / Dat.', kind: 'particle'},
  du: {role: 'locative', label: 'Locative / Dat.', kind: 'particle'},
  ru: {role: 'locative', label: 'Locative / Dat.', kind: 'particle'},
  su: {role: 'locative', label: 'Locative / Dat.', kind: 'particle'},

  // Ablative ('byung khungs)
  nas: {role: 'ablative', label: 'Ablative', kind: 'particle'},
  las: {role: 'ablative', label: 'Ablative', kind: 'particle'},

  // Associative / Comitative
  dang: {role: 'associative', label: 'Associative', kind: 'particle'},

  // Topic marker
  ni: {role: 'topic', label: 'Topic', kind: 'particle'},

  // Additive / Concessive (rgyan sdud)
  kyang: {role: 'additive', label: 'Additive / Even', kind: 'particle'},
  yang: {role: 'additive', label: 'Additive / Even', kind: 'particle'},

  // Alternative / Interrogative ('byed sdud)
  gam: {role: 'alternative', label: 'Or / Question', kind: 'particle'},
  ngam: {role: 'alternative', label: 'Or / Question', kind: 'particle'},
  dam: {role: 'alternative', label: 'Or / Question', kind: 'particle'},
  nam: {role: 'alternative', label: 'Or / Question', kind: 'particle'},
  bam: {role: 'alternative', label: 'Or / Question', kind: 'particle'},
  mam: {role: 'alternative', label: 'Or / Question', kind: 'particle'},
  ram: {role: 'alternative', label: 'Or / Question', kind: 'particle'},
  lam: {role: 'alternative', label: 'Or / Question', kind: 'particle'},
  sam: {role: 'alternative', label: 'Or / Question', kind: 'particle'},
  tam: {role: 'alternative', label: 'Or / Question', kind: 'particle'},

  // Sentence-final declarative (slar bsdu) — omitting ambiguous nouns (ro, lo, mo, so)
  go: {role: 'declarative', label: 'Final particle', kind: 'particle'},
  ngo: {role: 'declarative', label: 'Final particle', kind: 'particle'},
  do: {role: 'declarative', label: 'Final particle', kind: 'particle'},
  no: {role: 'declarative', label: 'Final particle', kind: 'particle'},
  bo: {role: 'declarative', label: 'Final particle', kind: 'particle'},
  to: {role: 'declarative', label: 'Final particle', kind: 'particle'},

  // Converbs / Continuatives (lhag bcas & simultaneous) — omitting demonstrative 'de'
  ste: {role: 'converb', label: 'Converb', kind: 'particle'},
  te: {role: 'converb', label: 'Converb', kind: 'particle'},
  cing: {role: 'converb', label: 'Converb', kind: 'particle'},
  zhing: {role: 'converb', label: 'Converb', kind: 'particle'},
  shing: {role: 'converb', label: 'Converb', kind: 'particle'},

  // Negation
  med: {role: 'negation', label: 'Negation', kind: 'negation'},
  min: {role: 'negation', label: 'Negation', kind: 'negation'},

  // Nominalizers (when standalone after a verb / clause)
  pa: {role: 'nominalizer', label: 'Nominalizer', kind: 'nominalizer'},
  ba: {role: 'nominalizer', label: 'Nominalizer', kind: 'nominalizer'},
  po: {role: 'nominalizer', label: 'Nominalizer', kind: 'nominalizer'},
};

interface FusedRule {
  suffix: string;
  allowAChungStem: boolean;
  morphology: MorphologyTag;
}

const FUSED_SUFFIX_RULES: ReadonlyArray<FusedRule> = [
  {
    suffix: "'ang",
    allowAChungStem: true,
    morphology: {role: 'additive', label: 'Additive / Even', kind: 'fused', suffix: "'ang"},
  },
  {
    suffix: "'am",
    allowAChungStem: true,
    morphology: {role: 'alternative', label: 'Or / Question', kind: 'fused', suffix: "'am"},
  },
  {
    suffix: "'is",
    allowAChungStem: true,
    morphology: {role: 'ergative', label: 'Ergative / Inst.', kind: 'fused', suffix: "'is"},
  },
  {
    suffix: "'i",
    allowAChungStem: true,
    morphology: {role: 'genitive', label: 'Genitive', kind: 'fused', suffix: "'i"},
  },
  {
    suffix: "'o",
    allowAChungStem: true,
    morphology: {role: 'declarative', label: 'Final particle', kind: 'fused', suffix: "'o"},
  },
  {
    suffix: 's',
    allowAChungStem: false,
    morphology: {role: 'ergative', label: 'Ergative / Inst.', kind: 'fused', suffix: 's'},
  },
  {
    suffix: 'r',
    allowAChungStem: false,
    morphology: {role: 'locative', label: 'Locative / Dat.', kind: 'fused', suffix: 'r'},
  },
];

const APOSTROPHE_FUSED_SUFFIXES: ReadonlySet<string> = new Set(
  FUSED_SUFFIX_RULES.filter((r) => r.allowAChungStem).map((r) => r.suffix)
);

// Standalone case, topic, ablative, and sentence-final particles that should
// not be swallowed as the tail of a multi-syllable dictionary gloss.
// Adverbializers (tu/du/ru/su) and converb 'te' are intentionally excluded so
// established forms like "rab tu", "bar du", "rtag tu", and "gal te" stay intact.
const TRAILING_STANDALONE_PARTICLES: ReadonlySet<string> = new Set([
  'gi',
  'kyi',
  'gyi',
  'yi',
  'gis',
  'kyis',
  'gyis',
  'yis',
  'la',
  'na',
  'nas',
  'las',
  'ni',
  'ro',
  'lo',
]);

function hasTrailingApostropheFusedSuffix(text: string): boolean {
  const lower = text.trim().toLowerCase();
  for (const suffix of APOSTROPHE_FUSED_SUFFIXES) {
    if (lower.endsWith(suffix)) return true;
  }
  return false;
}

const VOWEL_END_RE = /[aeiou]$/i;
const HAS_CONSONANT_RE = /[bcdfghjklmnpqrstvwxyz']/i;

export interface FusedCandidate {
  stem: string;
  suffix: string;
  morphology: MorphologyTag;
}

/**
 * Generates candidate stem forms when a Tibetan Wylie phrase ends with a fused
 * vowel-final grammatical particle ('i, 'is, 'o, 'ang, 'am, r, s).
 * Preserves EWTS a-chung stems (e.g., "dpa'i" -> both "dpa" and "dpa'").
 */
export function getFusedCandidates(phrase: string): FusedCandidate[] {
  const trimmed = phrase.trim();
  if (!trimmed) return [];

  const lastSpace = trimmed.lastIndexOf(' ');
  const prefix = lastSpace === -1 ? '' : trimmed.slice(0, lastSpace + 1);
  const lastSyl = lastSpace === -1 ? trimmed : trimmed.slice(lastSpace + 1);
  const lastLower = lastSyl.toLowerCase();

  // These are complete standalone particles, not stems with a fused suffix.
  if (STANDALONE_MORPHOLOGY[lastLower]?.kind === 'particle') return [];

  const out: FusedCandidate[] = [];
  const seen = new Set<string>();

  for (const rule of FUSED_SUFFIX_RULES) {
    if (!lastLower.endsWith(rule.suffix)) continue;
    const rawStem = lastSyl.slice(0, lastSyl.length - rule.suffix.length);
    if (rawStem.length < 2) continue;
    if (!VOWEL_END_RE.test(rawStem) || !HAS_CONSONANT_RE.test(rawStem)) continue;

    // Avoid stripping plain 's'/'r' from single-syllable particles/pronouns
    const stems: string[] = [];
    if (rule.allowAChungStem) {
      // Try a-chung form first for common stems like dpa', mtha', bka'
      stems.push(`${rawStem}'`, rawStem);
    } else {
      stems.push(rawStem);
    }

    for (const s of stems) {
      const fullStem = `${prefix}${s}`;
      const key = `${fullStem.toLowerCase()}::${rule.suffix}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({
        stem: fullStem,
        suffix: rule.suffix,
        morphology: rule.morphology,
      });
    }
  }

  return out;
}

/**
 * Returns a conservative morphological tag for a standalone Tibetan Wylie syllable,
 * including lexicalized apostrophe-fused forms like "de'i", "de'ang", "la'ang", or "de'o".
 */
export function getStandaloneMorphology(wylie: string): MorphologyTag | undefined {
  const cleaned = wylie.trim().toLowerCase();
  if (!cleaned || cleaned.includes(' ')) return undefined;
  const direct = STANDALONE_MORPHOLOGY[cleaned];
  if (direct) return direct;

  for (const rule of FUSED_SUFFIX_RULES) {
    if (!rule.allowAChungStem) continue;
    if (!cleaned.endsWith(rule.suffix)) continue;
    const rawStem = cleaned.slice(0, cleaned.length - rule.suffix.length);
    if (rawStem.length >= 2 && VOWEL_END_RE.test(rawStem) && HAS_CONSONANT_RE.test(rawStem)) {
      return rule.morphology;
    }
  }
  return undefined;
}

export interface DpMatchInfo<T> {
  payload: T;
  matchedWylie: string;
  sourceCount: number;
  in84000: boolean;
  hasSanskritOrCategory: boolean;
  domainCategory?: string;
  isVerb?: boolean;
  fusedSuffix?: string;
  morphology?: MorphologyTag;
}

export interface DpSegmentChoice<T> {
  start: number;
  end: number; // exclusive
  surfaceText: string;
  match: DpMatchInfo<T> | null;
  fallbackMorphology?: MorphologyTag;
}

export function scoreMatchCandidate<T>(
  len: number,
  match: DpMatchInfo<T>
): number {
  let score = len === 1 ? 12 : 12 + len * len * 24 + (len - 1) * 16;

  // Prefer terms corroborated across multiple lexicons
  score += Math.min(4, match.sourceCount) * 5;

  if (len === 1 && match.isVerb) {
    score += 20;
  }

  // Prefer recognized Buddhist / 84000 glossary terminology
  if (match.in84000) {
    score += 14;
    if (match.hasSanskritOrCategory) {
      score += 6;
    }
  }

  // Slight bonus when a standalone match is a known Classical Tibetan particle
  if (len === 1 && !match.fusedSuffix && getStandaloneMorphology(match.matchedWylie)) {
    score += 8;
  }

  if (match.fusedSuffix) {
    // Apostrophe-fused particles ('i, 'is, 'o, 'ang, 'am) are unambiguous and split cleanly;
    // keep a penalty for bare -s/-r so unstripped headwords win ambiguous ties.
    if (!APOSTROPHE_FUSED_SUFFIXES.has(match.fusedSuffix)) {
      score -= 18;
    }
  } else if (hasTrailingApostropheFusedSuffix(match.matchedWylie)) {
    // Prefer separating a fused apostrophe particle when the stem is also indexed.
    score -= 40;
  }

  // Down-weight single-source non-84000 multi-syllable entries (often phrasebook glosses).
  if (len >= 2 && match.sourceCount === 1 && !match.in84000) {
    score -= 40;
  }

  // Soft-demote 84000-only proper names (<person>/<place>/<text>) so common words win ties.
  if (
    match.in84000 &&
    match.sourceCount === 1 &&
    match.domainCategory &&
    match.domainCategory !== 'term'
  ) {
    score -= 55;
  }

  // Penalize multi-syllable entries ending in a standalone case/topic/final particle.
  if (len >= 2 && !match.fusedSuffix) {
    const lower = match.matchedWylie.trim().toLowerCase();
    const lastSpace = lower.lastIndexOf(' ');
    const lastSyl = lastSpace === -1 ? lower : lower.slice(lastSpace + 1);
    if (TRAILING_STANDALONE_PARTICLES.has(lastSyl)) {
      score -= 80;
    }
  }

  return score;
}

/**
 * Dynamic-programming (Viterbi) optimal clause segmenter.
 * Evaluates all 1..maxLookahead syllable spans (exact + fused-particle stripped)
 * and selects the highest-scoring full-clause partition.
 */
export function segmentClauseDP<T>(
  syllables: ReadonlyArray<string>,
  lookupExact: (candidate: string) => DpMatchInfo<T> | null,
  maxLookahead: number = ANALYZE_MAX_LOOKAHEAD
): DpSegmentChoice<T>[] {
  const n = syllables.length;
  if (n === 0) return [];

  const dp = new Array<number>(n + 1).fill(-Infinity);
  const choiceAt = new Array<DpSegmentChoice<T> | null>(n).fill(null);
  dp[n] = 0;

  for (let i = n - 1; i >= 0; i--) {
    const maxLen = Math.min(maxLookahead, n - i);

    for (let len = maxLen; len >= 1; len--) {
      const surfaceText = syllables.slice(i, i + len).join(' ');

      // 1. Exact unstripped span
      const exactMatch = lookupExact(surfaceText);
      if (exactMatch) {
        const precedingParticle =
          i > 0 ? getStandaloneMorphology(syllables[i - 1]) : undefined;
        const finalSyllableMatch =
          len > 1 ? lookupExact(syllables[i + len - 1]) : null;
        const phraseVerbPenalty =
          len > 1 &&
          precedingParticle?.role === 'ergative' &&
          finalSyllableMatch?.isVerb &&
          !exactMatch.isVerb
            ? 100
            : 0;
        const candidateScore =
          scoreMatchCandidate(len, exactMatch) - phraseVerbPenalty + dp[i + len];
        if (candidateScore > dp[i]) {
          dp[i] = candidateScore;
          choiceAt[i] = {
            start: i,
            end: i + len,
            surfaceText,
            match: exactMatch,
          };
        }
      }

      // 2. Fused-particle stripped candidates:
      //    always test apostrophe-fused particles ('i, 'is, 'o, 'ang, 'am) even when the
      //    fused surface form is indexed; only test bare -s/-r when no exact match exists
      //    so past-tense verbs (e.g. skyes) and particles (kyis/nas/las) are not over-split.
      if (!exactMatch || hasTrailingApostropheFusedSuffix(surfaceText)) {
        const fusedList = getFusedCandidates(surfaceText);
        for (const fused of fusedList) {
          if (exactMatch && !APOSTROPHE_FUSED_SUFFIXES.has(fused.suffix)) continue;
          const stemMatch = lookupExact(fused.stem);
          if (!stemMatch) continue;
          const enriched: DpMatchInfo<T> = {
            ...stemMatch,
            fusedSuffix: fused.suffix,
            morphology: fused.morphology,
          };
          const candidateScore = scoreMatchCandidate(len, enriched) + dp[i + len];
          if (candidateScore > dp[i]) {
            dp[i] = candidateScore;
            choiceAt[i] = {
              start: i,
              end: i + len,
              surfaceText,
              match: enriched,
            };
          }
        }
      }
    }

    // 3. Fallback: unmatched single syllable (particle gets mild positive score over unknown)
    const single = syllables[i];
    const particleMorph = getStandaloneMorphology(single);
    const fallbackScore = (particleMorph ? 2 : -25) + dp[i + 1];
    if (choiceAt[i] === null || fallbackScore > dp[i]) {
      dp[i] = fallbackScore;
      choiceAt[i] = {
        start: i,
        end: i + 1,
        surfaceText: single,
        match: null,
        fallbackMorphology: particleMorph,
      };
    }
  }

  const result: DpSegmentChoice<T>[] = [];
  let cursor = 0;
  while (cursor < n) {
    const step = choiceAt[cursor];
    if (!step) break;
    result.push(step);
    cursor = step.end;
  }
  return result;
}

const TRAILING_COMPOUND_ROLE_MAP: Readonly<Record<string, {role: SyntaxHint['role']; label: string}>> = {
  gi: {role: 'modifier', label: 'Modifier'},
  kyi: {role: 'modifier', label: 'Modifier'},
  gyi: {role: 'modifier', label: 'Modifier'},
  yi: {role: 'modifier', label: 'Modifier'},
  gis: {role: 'agent', label: 'Agent / Means'},
  kyis: {role: 'agent', label: 'Agent / Means'},
  gyis: {role: 'agent', label: 'Agent / Means'},
  yis: {role: 'agent', label: 'Agent / Means'},
  la: {role: 'oblique', label: 'Object / Loc.'},
  tu: {role: 'oblique', label: 'Object / Loc.'},
  du: {role: 'oblique', label: 'Object / Loc.'},
  ru: {role: 'oblique', label: 'Object / Loc.'},
  su: {role: 'oblique', label: 'Object / Loc.'},
  nas: {role: 'source', label: 'Source / From'},
  las: {role: 'source', label: 'Source / From'},
  ni: {role: 'topic', label: 'Topic'},
};

function isStandaloneParticleSegment(seg: AnalysisSegment): boolean {
  if (seg.isPunctuation) return false;
  if (seg.fusedSuffix) return false; // A fused word carries its own stem + particle
  if (seg.wylie.includes(' ')) return false;
  return Boolean(seg.morphology && seg.morphology.kind === 'particle');
}

function getTrailingCompoundHint(seg: AnalysisSegment): SyntaxHint | undefined {
  if (!seg.wylie.includes(' ') || seg.fusedSuffix) return undefined;
  const parts = seg.wylie.trim().toLowerCase().split(/\s+/);
  if (parts.length < 2) return undefined;
  const last = parts[parts.length - 1];
  const hit = TRAILING_COMPOUND_ROLE_MAP[last];
  if (!hit) return undefined;
  return {role: hit.role, label: hit.label, confidence: 'likely'};
}

function annotateSingleClause(clause: AnalysisSegment[]): void {
  if (clause.length === 0) return;

  const findPrevContent = (idx: number): AnalysisSegment | null => {
    for (let j = idx - 1; j >= 0; j--) {
      const candidate = clause[j];
      if (isStandaloneParticleSegment(candidate)) continue;
      if (candidate.morphology?.kind === 'negation') continue;
      return candidate;
    }
    return null;
  };

  // Pass 1: Fused particles and compounds that absorbed a trailing case particle
  for (const seg of clause) {
    if (seg.syntax || isStandaloneParticleSegment(seg)) continue;

    if (seg.fusedSuffix && seg.morphology) {
      switch (seg.morphology.role) {
        case 'genitive':
          seg.syntax = {role: 'modifier', label: 'Modifier', confidence: 'high'};
          break;
        case 'ergative':
          seg.syntax = {role: 'agent', label: 'Agent / Means', confidence: 'high'};
          break;
        case 'locative':
          seg.syntax = {role: 'oblique', label: 'Object / Loc.', confidence: 'likely'};
          break;
        case 'declarative':
          seg.syntax = {role: 'predicate', label: 'Predicate', confidence: 'likely'};
          break;
        default:
          break;
      }
      continue;
    }

    const trailingHint = getTrailingCompoundHint(seg);
    if (trailingHint) {
      seg.syntax = trailingHint;
    }
  }

  // Pass 2: Standalone Classical Tibetan postpositional markers attach to preceding content head
  for (let i = 0; i < clause.length; i++) {
    const seg = clause[i];
    if (!isStandaloneParticleSegment(seg) || !seg.morphology) continue;

    const head = findPrevContent(i);
    if (!head || head.syntax) continue;

    switch (seg.morphology.role) {
      case 'topic':
        head.syntax = {role: 'topic', label: 'Topic', confidence: 'high'};
        break;
      case 'genitive':
        head.syntax = {role: 'modifier', label: 'Modifier', confidence: 'high'};
        break;
      case 'ergative':
        head.syntax = {role: 'agent', label: 'Agent / Means', confidence: 'high'};
        break;
      case 'locative':
        head.syntax = {role: 'oblique', label: 'Object / Loc.', confidence: 'likely'};
        break;
      case 'ablative':
        head.syntax = {
          role: 'source',
          label: 'Source / From',
          confidence: seg.isDomainTerm ? 'tentative' : 'likely',
        };
        break;
      case 'associative':
        head.syntax = {role: 'coordinated', label: 'With / And', confidence: 'likely'};
        break;
      case 'converb':
        head.syntax = {
          role: 'converb-verb',
          label: 'Clause verb',
          confidence: head.verbInfo ? 'high' : 'likely',
        };
        break;
      case 'declarative':
        head.syntax = {
          role: 'predicate',
          label: 'Predicate',
          confidence: head.verbInfo ? 'high' : 'likely',
        };
        break;
      default:
        break;
    }
  }

  // Pass 3: Clause-final verb / predicate candidate (only for multi-segment clauses)
  const contentIndices: number[] = [];
  for (let i = 0; i < clause.length; i++) {
    const seg = clause[i];
    if (isStandaloneParticleSegment(seg)) continue;
    contentIndices.push(i);
  }

  if (contentIndices.length >= 2) {
    const lastIdx = contentIndices[contentIndices.length - 1];
    const lastSeg = clause[lastIdx];
    const hasPredicateAlready = clause.some(
      (s) => s.syntax?.role === 'predicate' || s.syntax?.role === 'converb-verb'
    );
    if (!hasPredicateAlready && !lastSeg.syntax && lastSeg.morphology?.kind !== 'negation') {
      const prev = lastIdx > 0 ? clause[lastIdx - 1] : null;
      const precededByNegation = prev?.morphology?.kind === 'negation';
      const isKnownVerb = Boolean(lastSeg.verbInfo);
      lastSeg.syntax = {
        role: 'predicate',
        label: 'Predicate',
        confidence: isKnownVerb
          ? precededByNegation
            ? 'high'
            : 'likely'
          : precededByNegation
          ? 'likely'
          : 'tentative',
      };
    }

    // Pass 4: Unmarked Object / Absolutive between an Agent and a Predicate
    const agentIdx = clause.findIndex((s) => s.syntax?.role === 'agent');
    const predIdx = clause.findIndex((s) => s.syntax?.role === 'predicate');
    const predVerb = predIdx !== -1 ? clause[predIdx].verbInfo : undefined;
    const isExplicitlyIntransitive =
      predVerb?.transitivity === 'intransitive' &&
      !predVerb.syntaxFrames.some((f) => /erg/i.test(f));

    if (agentIdx !== -1 && predIdx !== -1 && agentIdx < predIdx && !isExplicitlyIntransitive) {
      const isConfirmedTransitive =
        predVerb?.transitivity === 'transitive' ||
        predVerb?.transitivity === 'both' ||
        Boolean(predVerb?.syntaxFrames.some((f) => /erg/i.test(f)));
      for (let k = agentIdx + 1; k < predIdx; k++) {
        const mid = clause[k];
        if (isStandaloneParticleSegment(mid)) continue;
        if (mid.syntax || mid.morphology?.kind === 'negation' || mid.morphology?.kind === 'nominalizer') {
          continue;
        }
        // Only mark the immediate object headword (don't over-tag multiple unmarked nouns)
        const nextIsGenitiveMod =
          k + 1 < predIdx &&
          clause[k + 1].morphology?.role === 'genitive';
        if (nextIsGenitiveMod) continue;
        mid.syntax = {
          role: 'object',
          label: 'Object',
          confidence: isConfirmedTransitive ? 'likely' : 'tentative',
        };
        break;
      }
    }
  }
}

/**
 * Adds conservative, rule-based Classical Tibetan syntactic role hints
 * (topic, agent/means, modifier, oblique, source, object, clause verb, predicate)
 * in-place across each punctuation-delimited clause.
 */
export function annotateClauseSyntax(segments: AnalysisSegment[]): void {
  let clause: AnalysisSegment[] = [];
  for (const seg of segments) {
    if (seg.isPunctuation) {
      if (clause.length > 0) {
        annotateSingleClause(clause);
        clause = [];
      }
      continue;
    }
    clause.push(seg);
  }
  if (clause.length > 0) {
    annotateSingleClause(clause);
  }
}
