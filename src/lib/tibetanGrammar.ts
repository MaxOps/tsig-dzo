import type {AnalysisSegment, MorphologyTag} from '../types.ts';

/**
 * A lightweight, deterministic adaptation of the grammatical layer described
 * by Mitra's Tibetan tagger. It deliberately does not perform segmentation:
 * callers must provide already segmented lexical units.
 */
export type TibetanPos =
  | 'verb'
  | 'noun'
  | 'pronoun'
  | 'particle'
  | 'negation'
  | 'nominalizer'
  | 'adverb'
  | 'unknown';

export type GrammarConfidence = 'high' | 'likely' | 'tentative';

export interface GrammarRuleResult {
  posCandidates: TibetanPos[];
  selectedPos?: TibetanPos;
  grammaticalFunction?: string;
  rule?: string;
  confidence?: GrammarConfidence;
}

const PRONOUNS = new Set([
  'nga', 'nged', 'khyed', 'khyod', 'khong', 'de', 'di', "'di", "'dis",
  "'di la", 'de la', 'rang', 'rang nyid', 'tshos', 'kho', 'mo',
]);

const NEGATION_WORDS = new Set(['mi', 'ma', 'med', 'min']);
const ADVERBS = new Set([
  'shin', 'rab', 'mang', 'shin tu', 'yang', 'cing', 'thag', 'nges par',
]);

/**
 * These morphemes can be interpreted as case particles or verbal connectors.
 * The default lexical analysis is retained unless a preceding verbal unit
 * supplies positive contextual evidence for the converb reading.
 */
const CASE_CONVERB_MORPHEMES = new Set([
  'kyi', 'kyis', 'la', 'na', 'nas', 'las', 'du', 'dang',
  'te', 'ste', 'zhing', 'shing', 'cing', 'rung', 'kyin', 'pas',
  'gi', 'gyi', 'yi', 'gis', 'gyis', 'yis', 'tu', 'ru', 'su',
]);

const CONVERB_MORPHOLOGY: MorphologyTag = {
  role: 'converb',
  label: 'Converb',
  kind: 'particle',
};

function keyOf(segment: AnalysisSegment): string {
  return segment.wylie.trim().toLowerCase().replace(/\\s+/g, ' ');
}

function isContent(segment: AnalysisSegment): boolean {
  return !segment.isPunctuation && segment.morphology?.kind !== 'negation' &&
    segment.morphology?.kind !== 'particle' &&
    segment.morphology?.kind !== 'nominalizer';
}

function inferPos(segment: AnalysisSegment): TibetanPos[] {
  const key = keyOf(segment);
  if (segment.verbInfo || segment.inVerb) return ['verb'];
  if (NEGATION_WORDS.has(key) || segment.morphology?.kind === 'negation') return ['negation'];
  if (segment.morphology?.kind === 'nominalizer') return ['nominalizer'];
  if (PRONOUNS.has(key)) return ['pronoun'];
  if (segment.morphology?.kind === 'particle') return ['particle'];
  if (ADVERBS.has(key)) return ['adverb'];
  if (segment.found) return ['noun', 'verb'];
  return ['unknown'];
}

function previousContent(clause: AnalysisSegment[], index: number): AnalysisSegment | undefined {
  for (let cursor = index - 1; cursor >= 0; cursor--) {
    if (isContent(clause[cursor])) return clause[cursor];
  }
  return undefined;
}

/**
 * Assigns lexical POS candidates and applies contextual particle rules.
 * Results are attached to segments so the UI/API can expose the evidence
 * without forcing uncertain analyses into a single POS label.
 */
export function applyTibetanGrammarRules(segments: AnalysisSegment[]): void {
  let clause: AnalysisSegment[] = [];

  const analyzeClause = (items: AnalysisSegment[]) => {
    for (const segment of items) {
      segment.posCandidates = inferPos(segment);
      segment.grammarAnalysis = {
        posCandidates: [...segment.posCandidates],
        ...(segment.posCandidates.length === 1 ? {selectedPos: segment.posCandidates[0]} : {}),
      };
    }

    for (let index = 0; index < items.length; index++) {
      const segment = items[index];
      const key = keyOf(segment);
      if (!CASE_CONVERB_MORPHEMES.has(key)) continue;

      const previous = previousContent(items, index);
      if (!previous) continue;

      const previousIsVerb = Boolean(previous.verbInfo || previous.inVerb);
      if (!previousIsVerb) continue;

      // Mitra's case/converb distinction: after a positively identified verb,
      // prefer the verbal-connector reading over the nominal case reading.
      segment.morphology = {...CONVERB_MORPHOLOGY};
      segment.posCandidates = ['particle'];
      segment.grammarAnalysis = {
        posCandidates: ['particle'],
        selectedPos: 'particle',
        grammaticalFunction: 'converb',
        rule: 'case-converb-after-verb',
        confidence: 'likely',
      };
    }

    // Record a transparent default function for particles that were not
    // contextually reinterpreted. This preserves competing readings for UI use.
    for (const segment of items) {
      if (segment.grammarAnalysis?.rule || !segment.morphology) continue;
      const role = segment.morphology.role;
      segment.grammarAnalysis = {
        posCandidates: segment.posCandidates ?? inferPos(segment),
        ...(segment.posCandidates?.length === 1
          ? {selectedPos: segment.posCandidates[0]}
          : {}),
        grammaticalFunction: role,
        rule: 'lexical-morphology-default',
        confidence: 'tentative',
      };
    }
  };

  for (const segment of segments) {
    if (segment.isPunctuation) {
      analyzeClause(clause);
      clause = [];
    } else {
      clause.push(segment);
    }
  }
  analyzeClause(clause);
}
