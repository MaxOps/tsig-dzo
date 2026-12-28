import type {AnalysisSegment, EntryDetail} from '../types';
import {stripMarkupForExport} from './textParser';
import {formatVerbinatorPreview} from './verbinator';

export type RankingLexiconId = 'ry' | 'iw' | '84000' | 'tcm' | 'verb' | 'dm';

export interface RankedSense {
  id: string;
  source: RankingLexiconId;
  rawText: string;
  displayText: string;
  isTibetanOnly: boolean;
  category?: string | null;
  sourceUrl?: string | null;
  score: number;
  originalIndex: number;
  reasons: string[];
}

export interface PhraseRankingContext {
  domainTermCount: number;
  neighborKeywords: Set<string>;
}

const STOPWORDS = new Set([
  'the', 'and', 'for', 'that', 'this', 'with', 'from', 'into', 'upon', 'over',
  'under', 'also', 'such', 'have', 'has', 'had', 'are', 'was', 'were', 'been',
  'being', 'will', 'would', 'could', 'should', 'which', 'what', 'when', 'where',
  'who', 'whom', 'whose', 'than', 'then', 'they', 'them', 'their', 'there',
  'here', 'some', 'many', 'more', 'most', 'only', 'very', 'just', 'like',
  'same', 'other', 'each', 'about', 'after', 'before', 'between', 'through',
  'during', 'without', 'within', 'along', 'across', 'behind', 'beyond', 'plus',
  'except', 'does', 'done', 'make', 'made', 'term', 'word', 'used', 'means',
  'meaning', 'sense', 'literal', 'literally', 'tibetan', 'sanskrit', 'english',
  'synonym', 'synonyms', 'similar', 'same', 'kind', 'type', 'form', 'one',
  'two', 'three', 'four', 'five', 'see', 'abbrev', 'abbreviation', 'short',
  'particle', 'marker', 'case', 'noun', 'verb', 'adj', 'adv', 'etc', 'e.g',
]);

const BUDDHIST_DOMAIN_TERMS = new Set([
  'buddha', 'bodhisattva', 'dharma', 'sangha', 'emptiness', 'wisdom', 'compassion',
  'awareness', 'enlightenment', 'awakening', 'nirvana', 'samsara', 'karma',
  'meditation', 'contemplation', 'tantra', 'sutra', 'mandala', 'vajra', 'mantra',
  'dharmakaya', 'sambhogakaya', 'nirmanakaya', 'dharmadhatu', 'tathagata',
  'phenomena', 'nondual', 'primordial', 'liberation', 'realization', 'insight',
  'concentration', 'mindfulness', 'virtue', 'merit', 'gnosis', 'jnana', 'prajna',
  'sunyata', 'bodhi', 'bodhicitta', 'samadhi', 'kaya', 'mind', 'nature', 'bliss',
  'luminosity', 'clarity', 'intrinsic', 'ultimate', 'relative', 'truth',
  'suffering', 'attachment', 'aversion', 'ignorance', 'delusion', 'affliction',
  'deity', 'lineage', 'teaching', 'doctrine', 'treatise', 'commentary', 'path',
  'fruition', 'view', 'conduct', 'practice', 'yogin', 'lama', 'guru', 'monk',
]);

const PARTICLE_GLOSS_TERMS: Readonly<Record<string, string[]>> = {
  genitive: ['of', 'genitive', 'possessive', 'connective'],
  ergative: ['by', 'ergative', 'instrumental', 'agentive', 'means', 'with'],
  locative: ['to', 'in', 'at', 'on', 'into', 'for', 'toward', 'locative', 'dative', 'terminative'],
  ablative: ['from', 'after', 'having', 'ablative', 'out of', 'than', 'since'],
  associative: ['and', 'with', 'together', 'associative', 'comitative'],
  topic: ['topic', 'as for', 'marker', 'emphasizes', 'particle'],
  additive: ['also', 'even', 'too', 'though', 'although', 'and', 'still'],
  alternative: ['or', 'whether', 'question', 'interrogative'],
  declarative: ['sentence', 'final', 'completes', 'terminates', 'declarative', 'closing'],
  converb: ['converb', 'continuative', 'and', 'while', 'having', 'after', 'then'],
  negation: ['not', 'without', 'no', 'never', 'non-', 'negative', 'negation'],
  nominalizer: ['nominalizer', 'the one who', 'suffix', 'ending', 'makes a noun'],
};

const VERB_LEAD_RE = /^(?:to\s+[a-z]{2,}|\d+\)\s*to\s+|(?:v\.|vt\.|vi\.|vb\.)\b)/i;
const VERB_TAG_RE = /\b(?:v\.|vt\.|vi\.|vb\.|verb|pf\.|imp\.|ft\.|pres\.|past|fut\.|transitive|intransitive)\b/i;
const NOUN_TAG_RE = /\b(?:n\.|noun|adj\.|concept|quality|state|nature|faculty|person|place|text)\b/i;
const CROSS_REF_ONLY_RE = /^(?:see|cf\.?|syn\.?|same as|abbrev\.?(?: of)?|short for)\b/i;
const PROPER_NOUN_CUE_RE = /\b(?:name of|a king|a lama|a monastery|a place|a river|a mountain|a master|a translator|a region|a district|a text)\b/i;

function extractKeywords(text: string): Set<string> {
  const words = text
    .toLowerCase()
    .replace(/['’\-/(),.;:!?[\]{}]+/g, ' ')
    .split(/\s+/);
  const out = new Set<string>();
  for (const w of words) {
    if (w.length < 4 || STOPWORDS.has(w)) continue;
    if (/^\d+$/.test(w)) continue;
    out.add(w);
  }
  return out;
}

/**
 * Builds phrase-wide context cues (count of 84000 domain terms and neighboring
 * English gloss keywords) for contextual definition ranking.
 */
export function buildPhraseRankingContext(
  segments: ReadonlyArray<AnalysisSegment>,
  excludeIdx: number
): PhraseRankingContext {
  let domainTermCount = 0;
  const neighborKeywords = new Set<string>();

  segments.forEach((seg, idx) => {
    if (idx === excludeIdx || seg.isPunctuation || !seg.found) return;
    if (seg.isDomainTerm) domainTermCount++;

    const combined = [
      seg.ryPreview,
      seg.iwPreview,
      seg.e84Preview,
      seg.verbPreview ?? '',
      seg.dmPreview ?? '',
    ]
      .filter(Boolean)
      .join(' ');
    if (!combined) return;
    for (const kw of extractKeywords(combined)) {
      neighborKeywords.add(kw);
    }
  });

  return {domainTermCount, neighborKeywords};
}

function collectRawSenses(scoped: EntryDetail): RankedSense[] {
  const senses: RankedSense[] = [];
  let order = 0;

  scoped.ry.forEach((raw) => {
    const displayText = stripMarkupForExport(raw);
    if (!displayText) return;
    senses.push({
      id: `ry-${order}`,
      source: 'ry',
      rawText: raw,
      displayText,
      isTibetanOnly: false,
      score: 0,
      originalIndex: order++,
      reasons: [],
    });
  });

  scoped.iw.forEach((raw) => {
    const displayText = stripMarkupForExport(raw);
    if (!displayText) return;
    senses.push({
      id: `iw-${order}`,
      source: 'iw',
      rawText: raw,
      displayText,
      isTibetanOnly: false,
      score: 0,
      originalIndex: order++,
      reasons: [],
    });
  });

  scoped.e84Entries.forEach((item) => {
    const displayText = stripMarkupForExport(item.text);
    if (!displayText) return;
    senses.push({
      id: `84000-${order}`,
      source: '84000',
      rawText: item.text,
      displayText,
      isTibetanOnly: false,
      category: item.category,
      sourceUrl: item.sourceUrl,
      score: 0,
      originalIndex: order++,
      reasons: [],
    });
  });

  scoped.tcm.forEach((raw) => {
    const displayText = raw.trim();
    if (!displayText) return;
    senses.push({
      id: `tcm-${order}`,
      source: 'tcm',
      rawText: raw,
      displayText,
      isTibetanOnly: true,
      score: 0,
      originalIndex: order++,
      reasons: [],
    });
  });

  (scoped.verb ?? []).forEach((raw) => {
    const displayText = formatVerbinatorPreview(raw);
    if (!displayText) return;
    senses.push({
      id: `verb-${order}`,
      source: 'verb',
      rawText: raw,
      displayText,
      isTibetanOnly: false,
      score: 0,
      originalIndex: order++,
      reasons: [],
    });
  });

  (scoped.dm ?? []).forEach((raw) => {
    const displayText = stripMarkupForExport(raw);
    if (!displayText) return;
    senses.push({
      id: `dm-${order}`,
      source: 'dm',
      rawText: raw,
      displayText,
      isTibetanOnly: false,
      score: 0,
      originalIndex: order++,
      reasons: [],
    });
  });

  return senses;
}

/**
 * Re-ranks all loaded definitions for a segment using:
 * 1) Grammatical slot (morphology particle role & syntax hint)
 * 2) Cross-lexicon keyword agreement across RY / IW / 84000 / DM
 * 3) Buddhist domain cues when neighboring words are 84000/doctrinal terms
 * 4) Neighboring gloss keyword co-occurrence
 */
export function rankSegmentSenses(
  seg: AnalysisSegment,
  scoped: EntryDetail,
  ctx: PhraseRankingContext
): RankedSense[] {
  const senses = collectRawSenses(scoped);
  if (senses.length <= 1) return senses;

  // Precompute English keywords per sense for cross-lexicon agreement
  const senseKeywords = senses.map((s) =>
    s.isTibetanOnly ? new Set<string>() : extractKeywords(s.displayText)
  );

  // Map each keyword to the set of distinct lexicons that mention it
  const keywordSources = new Map<string, Set<RankingLexiconId>>();
  senses.forEach((s, i) => {
    if (s.isTibetanOnly) return;
    for (const kw of senseKeywords[i]) {
      let set = keywordSources.get(kw);
      if (!set) {
        set = new Set();
        keywordSources.set(kw, set);
      }
      set.add(s.source);
    }
  });

  const isStandaloneParticle =
    Boolean(seg.morphology && seg.morphology.kind === 'particle') &&
    !seg.fusedSuffix &&
    !seg.wylie.includes(' ');
  const isVerbSlot =
    seg.syntax?.role === 'predicate' || seg.syntax?.role === 'converb-verb';
  const isNominalSlot =
    seg.syntax?.role === 'topic' ||
    seg.syntax?.role === 'agent' ||
    seg.syntax?.role === 'object' ||
    seg.syntax?.role === 'modifier' ||
    seg.syntax?.role === 'oblique' ||
    seg.syntax?.role === 'source';

  const hasDomainContext = ctx.domainTermCount >= 1;
  const particleTerms = isStandaloneParticle && seg.morphology
    ? PARTICLE_GLOSS_TERMS[seg.morphology.role] ?? []
    : [];

  senses.forEach((sense, i) => {
    let score = 0;
    const reasons: string[] = [];
    const lower = sense.displayText.toLowerCase();
    const kws = senseKeywords[i];

    // Gentle preference for keeping original lexicon priority on exact ties
    if (sense.source === 'ry') score += 1.5;
    else if (sense.source === 'iw') score += 1.2;
    else if (sense.source === '84000') score += 1.0;
    else if (sense.source === 'dm') score += 0.8;

    // Demote stub cross-references
    if (!sense.isTibetanOnly && CROSS_REF_ONLY_RE.test(sense.displayText) && sense.displayText.length < 90) {
      score -= 6;
    }

    // Readability / conciseness tie-breaker
    if (!sense.isTibetanOnly && sense.displayText.length >= 6 && sense.displayText.length <= 220) {
      score += 2;
    }

    // 1. Standalone particle role matching
    if (isStandaloneParticle && !sense.isTibetanOnly && particleTerms.length > 0) {
      let particleHits = 0;
      for (const pt of particleTerms) {
        if (pt.includes(' ')) {
          if (lower.includes(pt)) particleHits++;
        } else {
          const re = new RegExp(`\\b${pt}\\b`, 'i');
          if (re.test(lower)) particleHits++;
        }
      }
      if (particleHits > 0) {
        score += Math.min(18, particleHits * 7);
        reasons.push('Particle sense');
      } else if (sense.category === 'term' && sense.displayText.length < 40) {
        // e.g., "barley" for ablative particle 'nas'
        score -= 5;
      }
    }

    // 2. Syntactic slot matching (verb vs noun), strengthened by Verbinator
    if (!isStandaloneParticle && !sense.isTibetanOnly) {
      if (isVerbSlot) {
        if (sense.source === 'verb') {
          score += seg.verbInfo ? 12 : 8;
          reasons.push(seg.verbInfo?.transitivity ? `Verb (${seg.verbInfo.transitivity})` : 'Verb slot');
        } else if (VERB_LEAD_RE.test(sense.displayText) || VERB_TAG_RE.test(sense.displayText)) {
          score += seg.verbInfo ? 11 : 9;
          reasons.push('Matches verb slot');
        } else if (sense.category === 'person' || sense.category === 'place') {
          score -= 7;
        }
      } else if (isNominalSlot) {
        if (sense.category === 'term' || NOUN_TAG_RE.test(sense.displayText)) {
          score += 5;
          if (sense.category === 'term') reasons.push('Term sense');
        }
        if (
          (sense.source === 'verb' || VERB_LEAD_RE.test(sense.displayText)) &&
          !NOUN_TAG_RE.test(sense.displayText)
        ) {
          score -= 4;
        }
      }
    }

    // 3. Cross-lexicon keyword agreement
    if (!sense.isTibetanOnly && kws.size > 0) {
      const agreedSources = new Set<RankingLexiconId>();
      for (const kw of kws) {
        const srcs = keywordSources.get(kw);
        if (!srcs) continue;
        for (const src of srcs) {
          if (src !== sense.source) agreedSources.add(src);
        }
      }
      if (agreedSources.size > 0) {
        score += Math.min(16, agreedSources.size * 6);
        reasons.push('Cross-lexicon match');
      }
    }

    // 4. Buddhist domain alignment when phrase contains 84000 terms
    if (hasDomainContext) {
      if (sense.source === '84000' && sense.category === 'term') {
        score += 10;
        if (!reasons.includes('Term sense')) reasons.push('Buddhist term');
      } else if (
        (sense.category === 'person' || sense.category === 'place') &&
        !isStandaloneParticle
      ) {
        score -= 8;
      } else if (
        !sense.isTibetanOnly &&
        PROPER_NOUN_CUE_RE.test(lower) &&
        !reasons.includes('Buddhist term')
      ) {
        score -= 5;
      }

      if (!sense.isTibetanOnly && kws.size > 0) {
        let domainHits = 0;
        for (const kw of kws) {
          if (BUDDHIST_DOMAIN_TERMS.has(kw)) domainHits++;
        }
        if (domainHits > 0) {
          score += Math.min(9, domainHits * 3);
          if (!reasons.includes('Buddhist term')) reasons.push('Buddhist context');
        }
      }
    }

    // 5. Neighboring segment gloss keyword co-occurrence
    if (!sense.isTibetanOnly && ctx.neighborKeywords.size > 0 && kws.size > 0) {
      let overlap = 0;
      for (const kw of kws) {
        if (ctx.neighborKeywords.has(kw)) overlap++;
      }
      if (overlap > 0) {
        score += Math.min(12, overlap * 4);
        reasons.push('Context match');
      }
    }

    sense.score = score;
    sense.reasons = reasons.slice(0, 2);
  });

  return [...senses].sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.originalIndex - b.originalIndex;
  });
}
