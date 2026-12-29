/**
 * Deterministic ACTIB-inspired Tibetan segmentation and grammar rules.
 *
 * This module implements the lexical-boundary and grammatical principles
 * documented in Faggionato, Meelen & Hill (2023), Classical Tibetan Annotation
 * Manual Part II (CC BY 4.0), and Garrett & Hill (2017) (CC BY 4.0).
 *
 * The existing Tsig Dzöd D1 lexicons provide the lexical inventory at runtime.
 * No neural model, remote service, or ACTIB model weights are required.
 *
 * ACTIB's published corpus data is not bundled here. Closed-class forms below
 * are curated from the published annotation rules; open-class headwords are
 * resolved against the application's existing D1 dictionaries.
 */
import type {AnalysisSegment} from '../types';
import {
  ANALYZE_MAX_LOOKAHEAD,
  segmentClauseDP,
  type DpMatchInfo,
  type DpSegmentChoice,
} from './tibetanAnalysis';

const norm = (value: string | undefined): string =>
  (value ?? '').trim().toLowerCase().replace(/_/g, ' ').replace(/\s+/g, ' ');

const CASE_PARTICLES = new Set([
  'kyi', 'gyi', 'gi', 'yi', "'i", 'kyis', 'gyis', 'gis', 'yis', 's',
  'la', 'na', 'nas', 'las', 'du', 'tu', 'su', 'ru', 'r', 'dang',
]);

const CONVERB_FORMS = new Set([
  'kyi', 'gyi', 'gi', 'yi', "'i", 'kyis', 'gyis', 'gis', 'yis', 's',
  'la', 'na', 'nas', 'las', 'du', 'tu', 'su', 'ru', 'r', 'dang',
  'te', 'ste', 'de', 'zhing', 'cing', 'shing', 'rung', 'kyin', 'gyin',
  'gin', 'pas', 'bas',
]);

const CLOSED_CLASS_BOUNDARIES = new Set([
  ...CASE_PARTICLES,
  'ni', 'kyang', 'yang', "'ang", "'am", "'o", 'ces', 'zhes', 'shes', 'shog',
  'ma', 'mi', 'med', 'min', 'pa', 'ba', 'mkhan', 'tshul', 'sa', 'rgyu', 'thabs', 'lugs',
  'rnams', 'dag', 'tsho', 'nyid', 'kho', 'tsam', 'cig', 'shig', 'zhig',
  'te', 'ste', 'de', 'zhing', 'cing', 'shing', 'rung', 'kyin', 'gyin', 'gin', 'pas', 'bas',
  'sam', 'nam', 'dam', 'gam', 'ngam', 'tam', 'ram', 'lam', 'bam', 'mam',
  'so', 'to', 'do', 'no', 'ngo', 'ro', 'lo', 'go', 'bo', 'mo',
]);

// Multi-syllable grammatical/adverbial expressions which are lexical units
// in the annotation convention and should not be split merely because their
// final syllable resembles a particle.
const LEXICALIZED_FUNCTION_WORDS = new Set([
  'rab tu', 'shin tu', 'cung zad', 'cung zad tsam', 'ha cang',
  'de nas', 'des na', 'de bas na', 'de lta bas na', 'de bzhin du',
  'gal te', 'gal te na', "'o na", "'on kyang", "'on te",
  'lta bu', 'lta bar', 'ji srid', 'ci srid', 'ji snyed', 'ga re',
  'la la', 'so so', 're re', 'gnyi ga', 'thams cad', 'kho na',
]);

/**
 * Apply the published dictionary-lexeme boundary convention before DP:
 * particles, case markers, clitics and nominalisers are separate tokens unless
 * the complete expression is a recognized lexicalized function-word phrase.
 * Open-class compounds remain controlled by the D1 lexicon and DP scoring.
 */
export function segmentClauseActib<T>(
  syllables: ReadonlyArray<string>,
  lookupExact: (candidate: string) => DpMatchInfo<T> | null,
  maxLookahead: number = ANALYZE_MAX_LOOKAHEAD
): DpSegmentChoice<T>[] {
  const ruleAwareLookup = (candidate: string): DpMatchInfo<T> | null => {
    const key = norm(candidate);
    if (LEXICALIZED_FUNCTION_WORDS.has(key)) return lookupExact(candidate);
    const parts = key.split(' ');
    if (parts.length > 1 && parts.some((part, index) =>
      index > 0 && CLOSED_CLASS_BOUNDARIES.has(part)
    )) {
      return null;
    }
    return lookupExact(candidate);
  };
  return segmentClauseDP(syllables, ruleAwareLookup, maxLookahead);
}

type Pos =
  | 'verb'
  | 'noun'
  | 'pronoun'
  | 'particle'
  | 'negation'
  | 'nominalizer'
  | 'adverb'
  | 'unknown';

const PRONOUNS = new Set([
  'nga', 'nged', 'khyod', 'khyed', 'khyed cag', 'bdag cag', 'kho', 'kho bo',
  'kho mo', 'khong', 'mo', 'rang', 'rang nyid', 'su', 'gang', 'ci', 'ji',
  'nam', 'ga', 'ga re', 'ji srid', 'ci srid', 'ji snyed', 'la la', 'so so',
  're re', 'gnyi ga',
]);
const NEGATION = new Set(['ma', 'mi', 'med', 'min']);
const PLURAL_MARKERS = new Set(['rnams', 'dag', 'tsho']);
const EMPHASIS_MARKERS = new Set(['nyid', 'kho na']);
const QUANTIFIERS = new Set([
  'kun', 'thams cad', 'gzhan', 're', 're re', 'sha stag', 'kha',
  'mang po', 'spyi', 'cung zad', 'du ma', 'shas', "mtha' dag",
  'sna tshogs', "'ga'", 'la la', 'so so',
]);
const LIMITING_DETERMINERS = new Set(['tsam', 'snyed', 'tsam pa']);
const NOMINALIZERS = new Set(['pa', 'ba', 'mkhan', 'tshul', 'sa', 'rgyu', 'thabs', 'lugs']);
const ADVERBS = new Set([
  'rab', 'shin', 'ches', 'cung', 'cung zad', 'rab tu', 'shin tu',
  'de nas', 'des na', 'de bas na', 'de lta bas na', 'de bzhin du',
  'sngon', 'phyis', 'deng', 'da', 'da lta', 'da ltar', 'da ltar na',
  'da dung', 'ding sang', 'de ring', 'yan chad', 'man chad',
  'phyin chad', 'tshun chad', 'sngon chad', 'slan chad', 'phan chad',
  'phan cad', 'phan tshun', 'yan', 'tshun', 'slar', "'o na", 'gal te',
  "'on kyang", "'on te", 'yongs su', 'rjes su', 'mthar thug',
]);

const RELATOR_NOUNS: Readonly<Record<string, string>> = {
  phyir: 'for the sake of; because of',
  phyi: 'after; outside',
  bzhin: 'in accordance with; like',
  tshe: 'at the time when',
  dus: 'at the time of',
  nang: 'inside; within',
  rjes: 'after',
  drung: 'in the presence of; before',
  "'og": 'under; below',
  steng: 'on; above',
  ched: 'for the sake of',
  skabs: 'on the occasion of; when',
  "mtha'": 'the end or limit of',
  sgo: 'by way of; by means of',
  don: 'for the purpose of',
  ngang: 'in the state of; while',
  bar: 'between; until',
  lta: 'like; as',
  'lta bu': 'like; such as',
  skad: 'the words of; introduces speech',
  "'dra": 'like',
  slad: 'for the sake of; after',
  phyogs: 'the side or direction of',
  sgang: 'on top of',
  thog: 'on; at the point of',
  gong: 'above; before',
  mdun: 'in front of',
  rgyab: 'behind',
  khrod: 'among; amidst',
  dkyil: 'in the middle of',
  dbus: 'in the centre of',
  mjug: 'at the end of',
  thad: 'concerning; opposite',
  gan: 'near',
  sngon: 'before',
  "'phral": 'immediately after',
  mgo: 'at the head of',
  rtsa: 'at the foot of; near',
  logs: 'at the side of',
};

const SPECIAL_VERBS: Readonly<Record<string, string>> = {
  yin: 'copula: is; am; are',
  yod: 'existential: there is; exists; has',
  "'dug": 'existential: is; exists',
  med: 'negative existential: there is not',
  min: 'negative copula: is not',
  lags: 'honorific copula: is',
  mchis: 'humble existential: exists',
  "gda'": 'existential: to be; to be there',
  red: 'copula: is',
  dgos: 'modal: must; need to',
  srid: 'modal: may; be possible',
  chog: 'modal: may; be permitted; be enough',
  thub: 'modal: can; be able',
  nus: 'modal: can; be able (after a verb)',
  shes: 'know; understand; know how to (context-dependent)',
  byed: 'do; make (present stem)',
  byas: 'do; make (past stem)',
  bya: 'do; make (future stem)',
  byos: 'do; make (imperative stem)',
  bgyid: 'humble verb: do',
  bgyis: 'humble verb: do (past stem)',
  "'gro": 'go',
  song: 'go (past stem)',
  phyin: 'go (past stem)',
  "'gyur": 'become',
  gyur: 'become (past stem)',
  sgyur: 'change; transform',
  "'byung": 'arise; occur',
  byung: 'arise; occur (past stem)',
  "'ong": 'come',
  "'ongs": 'come (past stem)',
  "dka'": 'be difficult; hard to do',
  ran: 'be proper; be due',
  grags: 'be known as; be famed',
  bzhag: 'place; set; establish (past stem)',
  phod: 'dare; be able to bear',
  "'phod": 'dare; be able to bear',
  myangs: 'experience; taste (past stem)',
  myang: 'experience; taste (future stem)',
  yong: 'come; will (auxiliary)',
  mdzad: 'honorific do; perform',
  "'dod": 'wish; want',
  myong: 'experience; taste',
};

const GENITIVE = new Set(['kyi', 'gyi', 'gi', 'yi', "'i"]);
const SPATIAL_CASE = new Set(['la', 'na', 'nas', 'du', 'tu', 'su', 'ru', 'r', 'las']);
const QUESTION_PARTICLES = new Set(["'am", 'sam', 'nam', 'dam', 'gam', 'ngam', 'tam', 'ram', 'lam', 'bam', 'mam']);
const FINAL_PARTICLES = new Set(["'o", 'so', 'to', 'do', 'no', 'ngo', 'ro', 'lo', 'go', 'bo', 'mo']);
const IMPERATIVE_PARTICLES = new Set(['shig', 'cig', 'zhig']);
const FOCUS_PARTICLES = new Set(['kyang', 'yang', "'ang", 'cang']);
const QUOTATIVES = new Set(['ces', 'zhes', 'ce', 'zhe', 'she']);
const DEMONSTRATIVE_FUSED: Readonly<Record<string, string>> = {
  "'dir": "'di + r: here; in this",
  der: 'de + r: there; to that',
  "'dis": "'di + s: by this",
  des: 'de + s: by that',
  "'di'i": "'di + 'i: of this",
  "de'i": "de + 'i: of that",
};

function inferPos(segment: AnalysisSegment): Pos[] {
  const key = norm(segment.wylie);
  if (segment.verbInfo || segment.inVerb || SPECIAL_VERBS[key]) return ['verb'];
  if (NEGATION.has(key)) return ['negation'];
  if (NOMINALIZERS.has(key) || segment.morphology?.kind === 'nominalizer') return ['nominalizer'];
  if (PRONOUNS.has(key)) return ['pronoun'];
  if (ADVERBS.has(key)) return ['adverb'];
  if (CLOSED_CLASS_BOUNDARIES.has(key) || segment.morphology?.kind === 'particle') return ['particle'];
  if (segment.found) return ['noun', 'verb'];
  return ['unknown'];
}

function setAnalysis(
  segment: AnalysisSegment,
  posCandidates: Pos[],
  grammaticalFunction?: string,
  rule?: string,
  confidence: 'high' | 'likely' | 'tentative' = 'tentative'
): void {
  segment.posCandidates = posCandidates;
  segment.grammarAnalysis = {
    posCandidates: [...posCandidates],
    ...(posCandidates.length === 1 ? {selectedPos: posCandidates[0]} : {}),
    ...(grammaticalFunction ? {grammaticalFunction} : {}),
    ...(rule ? {rule} : {}),
    confidence,
  };
}

function contentBefore(items: AnalysisSegment[], index: number): AnalysisSegment | undefined {
  for (let i = index - 1; i >= 0; i--) {
    const item = items[i];
    const pos = item.posCandidates?.[0];
    if (item.isPunctuation || pos === 'particle' || pos === 'negation') continue;
    return item;
  }
  return undefined;
}

function isVerb(segment: AnalysisSegment | undefined): boolean {
  return Boolean(segment && (segment.verbInfo || segment.inVerb || segment.grammarAnalysis?.selectedPos === 'verb' || (segment.posCandidates?.length === 1 && segment.posCandidates[0] === 'verb')));
}

/**
 * Apply transparent rule outputs to already segmented lexical units.
 * Rules preserve uncertainty: where context is insufficient, the function
 * reports a tentative lexical reading rather than forcing a grammatical parse.
 */
export function applyActibGrammarRules(segments: AnalysisSegment[]): void {
  const clauses: AnalysisSegment[][] = [];
  let current: AnalysisSegment[] = [];
  for (const segment of segments) {
    if (segment.isPunctuation) {
      if (current.length) clauses.push(current);
      current = [];
    } else current.push(segment);
  }
  if (current.length) clauses.push(current);

  for (const clause of clauses) {
    for (const segment of clause) {
      const pos = inferPos(segment);
      setAnalysis(segment, pos);
    }

    for (let index = 0; index < clause.length; index++) {
      const segment = clause[index];
      const key = norm(segment.wylie);
      const prev = contentBefore(clause, index);
      const immediatePrevKey = norm(clause[index - 1]?.wylie);
      const immediateNextKey = norm(clause[index + 1]?.wylie);
      const prevIsVerb = isVerb(prev);

      if (segment.fusedSuffix) {
        const suffix = norm(segment.fusedSuffix);
        const fusedFunction = suffix === "'i" ? 'genitive particle' :
          suffix === "'is" || suffix === 's' ? 'agentive particle' :
          suffix === 'r' ? 'terminative particle' :
          suffix === "'o" ? 'sentence-final particle' :
          suffix === "'am" ? 'question particle' :
          suffix === "'ang" ? 'additive or concessive particle' : 'fused grammatical particle';
        setAnalysis(segment, ['particle'], fusedFunction, 'fused-suffix-rule', 'high');
        continue;
      }

      if (DEMONSTRATIVE_FUSED[key]) {
        setAnalysis(segment, ['particle'], DEMONSTRATIVE_FUSED[key], 'fused-demonstrative-case', 'high');
        continue;
      }

      if (key === 'de' || key === "'di") {
        if (key === 'de' && immediatePrevKey.endsWith('d')) {
          setAnalysis(segment, ['particle'], 'semi-final connector: and; having done', 'semi-final-de-after-d', 'likely');
        } else {
          setAnalysis(segment, ['pronoun'], 'demonstrative: this; that', 'demonstrative-context', 'likely');
        }
        continue;
      }

      if (key === 'su') {
        const prevSurface = norm(clause[index - 1]?.wylie);
        if (prevSurface.endsWith('s')) {
          setAnalysis(segment, ['particle'], 'terminative particle: to; into; as', 'su-after-s', 'likely');
        } else {
          setAnalysis(segment, ['pronoun'], 'interrogative pronoun: who', 'su-not-after-s', 'likely');
        }
        continue;
      }

      if (key === 'gyis' && immediateNextKey === 'shig') {
        setAnalysis(segment, ['verb'], 'imperative form of bgyid', 'gyis-before-shig', 'high');
        continue;
      }

      if (CONVERB_FORMS.has(key)) {
        if (prevIsVerb) {
          setAnalysis(segment, ['particle'], 'converb: links a verbal predicate to the following clause', 'case-converb-after-verb', 'likely');
        } else {
          const role = GENITIVE.has(key) ? 'genitive particle' :
            key === 'la' ? 'allative particle' :
            key === 'na' ? 'locative particle' :
            key === 'nas' ? 'elative particle' :
            key === 'las' ? 'ablative particle' :
            key === 'dang' ? 'associative particle' : 'case particle';
          setAnalysis(segment, ['particle'], role, 'case-particle-after-nominal', 'likely');
        }
        continue;
      }

      if (QUESTION_PARTICLES.has(key)) {
        setAnalysis(segment, ['particle'], 'question or alternative particle', 'question-particle', 'likely');
        if (index === clause.length - 1) {
          segment.sentenceBoundaryAfter = true;
          segment.sentenceBoundaryRule = 'question-particle';
        }
        continue;
      }
      if (FINAL_PARTICLES.has(key) && index === clause.length - 1) {
        setAnalysis(segment, ['particle'], 'sentence-final particle', 'final-particle', 'likely');
        segment.sentenceBoundaryAfter = true;
        segment.sentenceBoundaryRule = prevIsVerb ? 'finite-verb-final-particle' : 'nominal-final-particle';
        continue;
      }
      if (IMPERATIVE_PARTICLES.has(key)) {
        setAnalysis(segment, ['particle'], prevIsVerb ? 'imperative particle' : 'indefinite particle', 'imperative-particle-context', 'likely');
        continue;
      }
      if (FOCUS_PARTICLES.has(key)) {
        setAnalysis(segment, ['particle'], prevIsVerb ? 'concessive converb' : 'focus particle: also; even', 'focus-particle-context', 'likely');
        continue;
      }
      if (key === 'ni') {
        setAnalysis(segment, ['particle'], 'topic particle', 'topic-ni', 'high');
        continue;
      }
      if (key === 'shes' && (segment.inVerb || segment.verbInfo)) {
        setAnalysis(segment, ['verb'], SPECIAL_VERBS.shes, 'verb-lexicon-shes', 'high');
        continue;
      }
      if (QUOTATIVES.has(key)) {
        setAnalysis(segment, ['particle'], 'quotative particle: saying; thus', 'quotative-particle', 'likely');
        continue;
      }
      if ((key === 'med' || key === 'min') && (segment.inVerb || segment.verbInfo)) {
        setAnalysis(segment, ['verb'], SPECIAL_VERBS[key], 'negative-existential-or-copula', 'high');
        continue;
      }
      if (NEGATION.has(key)) {
        const following = clause[index + 1];
        const tense = key === 'ma' ? 'past or imperative predicate' : 'present or future predicate';
        setAnalysis(segment, ['negation'], `negation before ${tense}`, 'ma-mi-tense-selection', 'likely');
        if (following && (following.inVerb || following.verbInfo)) {
          following.grammarAnalysis = {
            posCandidates: ['verb'],
            selectedPos: 'verb',
            grammaticalFunction: key === 'ma' ? 'negated past/imperative verb' : 'negated present/future verb',
            rule: 'negation-verb-context',
            confidence: 'likely',
          };
        }
        continue;
      }

      if (PLURAL_MARKERS.has(key)) {
        setAnalysis(segment, ['particle'], 'plural marker', 'plural-marker-list', 'likely');
        continue;
      }
      if (EMPHASIS_MARKERS.has(key)) {
        setAnalysis(segment, ['particle'], 'emphasising determiner', 'emphasis-determiner-list', 'likely');
        continue;
      }
      if (QUANTIFIERS.has(key)) {
        setAnalysis(segment, ['pronoun', 'noun'], 'quantifier: all; other; each; some; many', 'quantifier-list', 'tentative');
        continue;
      }
      if (LIMITING_DETERMINERS.has(key)) {
        setAnalysis(segment, ['particle'], 'limiting determiner: merely; just; about', 'limiting-determiner-list', 'likely');
        continue;
      }

      if (PRONOUNS.has(key)) {
        setAnalysis(segment, ['pronoun'], 'personal, reflexive, interrogative or indefinite pronoun', 'pronoun-lexical-list', 'likely');
        continue;
      }

      if (NOMINALIZERS.has(key) &&
          (key === 'pa' || key === 'ba' || segment.morphology?.kind === 'nominalizer' || prevIsVerb)) {
        setAnalysis(segment, ['nominalizer'], 'nominalizer or verbal-noun suffix', 'nominalizer-list', 'likely');
        continue;
      }

      const relatorGloss = RELATOR_NOUNS[key];
      if (relatorGloss && ((index > 0 && GENITIVE.has(norm(clause[index - 1]?.wylie))) ||
          (index + 1 < clause.length && SPATIAL_CASE.has(norm(clause[index + 1]?.wylie))))) {
        setAnalysis(segment, ['noun'], `relator noun: ${relatorGloss}`, 'relator-noun-genitive-or-spatial-case', 'likely');
        continue;
      }

      const specialVerb = SPECIAL_VERBS[key];
      if (specialVerb && (segment.inVerb || segment.verbInfo || prevIsVerb || ['yin', 'yod', "'dug", 'med', 'min', 'lags', 'mchis', "gda'", 'red'].includes(key))) {
        setAnalysis(segment, ['verb'], specialVerb, 'special-verb-lexicon', 'likely');
        continue;
      }

      if (ADVERBS.has(key)) {
        setAnalysis(segment, ['adverb'], 'adverbial expression', 'adverb-lexical-list', 'likely');
        continue;
      }
    }
  }
}
