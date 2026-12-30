export type DictFilter = 'all' | 'ry' | 'iw' | '84000' | 'tcm' | 'verb' | 'dm' | 'shared';
export type SearchMode = 'auto' | 'wylie' | 'english';
export type ActiveView = 'dictionary' | 'reader' | 'browse' | 'saved' | 'sources';
export type ScriptDisplay = 'both' | 'tibetan' | 'wylie';

export interface VerbInfo {
  present: string[];
  past: string[];
  future: string[];
  imperative: string[];
  transitivity?: 'transitive' | 'intransitive' | 'both';
  volition?: 'voluntary' | 'involuntary' | 'both';
  syntaxFrames: string[];
  meaning?: string;
  isAuxiliary?: boolean;
  crossRefLemma?: string;
  crossRefTense?: string;
}

export interface SegmentVerbInfo {
  lemma: string;
  tenses: string[];
  transitivity?: 'transitive' | 'intransitive' | 'both';
  volition?: 'voluntary' | 'involuntary' | 'both';
  syntaxFrames: string[];
  isInflectedStem?: boolean;
}

export interface SearchHit {
  wylie: string;
  tibetan: string;
  inRy: boolean;
  inIw: boolean;
  in84000: boolean;
  inTcm: boolean;
  inVerb?: boolean;
  inDm?: boolean;
  inAll: boolean;
  ryCount: number;
  iwCount: number;
  e84Count: number;
  tcmCount: number;
  verbCount?: number;
  dmCount?: number;
  preview: string;
  previewSource: 'ry' | 'iw' | '84000' | 'tcm' | 'verb' | 'dm';
  matchType: 'exact' | 'prefix' | 'substring' | 'definition';
}

export interface SearchResponse {
  query: string;
  normalizedQuery: string;
  detectedMode: 'wylie' | 'tibetan' | 'english';
  total: number;
  results: SearchHit[];
}

export interface CrossRefInfo {
  wylie: string;
  tibetan: string;
  exists: boolean;
  inAll: boolean;
}

export interface ComponentTerm {
  wylie: string;
  tibetan: string;
  inRy: boolean;
  inIw: boolean;
  in84000: boolean;
  inTcm: boolean;
  inVerb?: boolean;
  inDm?: boolean;
  preview: string;
}

export interface E84Entry {
  category: string | null;
  text: string;
  sourceUrl: string | null;
}

export interface E84SynonymLink {
  wylie: string;
  tibetan: string;
  exists: boolean;
}

export interface EntryDetail {
  wylie: string;
  tibetan: string;
  inRy: boolean;
  inIw: boolean;
  in84000: boolean;
  inTcm: boolean;
  inVerb?: boolean;
  inDm?: boolean;
  inAll: boolean;
  ry: string[];
  iw: string[];
  e84Entries: E84Entry[];
  e84Sanskrit: string[];
  e84Synonyms: E84SynonymLink[];
  tcm: string[];
  verb?: string[];
  verbInfo?: VerbInfo[];
  dm?: string[];
  dmCreatedAt?: string;
  syllableCount: number;
  crossRefs: Record<string, CrossRefInfo>;
  relatedCompounds: SearchHit[];
  componentTerms: ComponentTerm[];
}

export interface LexiconMeta {
  totalHeadwords: number;
  ryEntries: number;
  ryHeadwords: number;
  iwEntries: number;
  iwHeadwords: number;
  e84DictEntries: number;
  e84DefEntries: number;
  e84SktEntries: number;
  e84SynEntries: number;
  e84Headwords: number;
  tcmEntries: number;
  tcmHeadwords: number;
  verbEntries?: number;
  verbHeadwords?: number;
  dmHeadwords?: number;
  sharedHeadwords: number;
  letterCounts: Record<string, number>;
  featured: SearchHit[];
}

export interface BrowseResponse {
  letter: string;
  dict: DictFilter;
  total: number;
  offset: number;
  limit: number;
  results: SearchHit[];
}

export interface MorphologyTag {
  role:
    | 'genitive'
    | 'ergative'
    | 'locative'
    | 'ablative'
    | 'associative'
    | 'topic'
    | 'additive'
    | 'alternative'
    | 'declarative'
    | 'converb'
    | 'negation'
    | 'nominalizer';
  label: string;
  kind: 'particle' | 'fused' | 'negation' | 'nominalizer';
  suffix?: string;
}

export interface SyntaxHint {
  role:
    | 'topic'
    | 'agent'
    | 'object'
    | 'oblique'
    | 'source'
    | 'modifier'
    | 'coordinated'
    | 'predicate'
    | 'converb-verb';
  label: string;
  confidence: 'high' | 'likely' | 'tentative';
}

export interface AnalysisSegment {
  text: string;
  wylie: string;
  tibetan: string;
  isPunctuation: boolean;
  found: boolean;
  inRy: boolean;
  inIw: boolean;
  in84000: boolean;
  inTcm: boolean;
  inVerb?: boolean;
  inDm?: boolean;
  inAll: boolean;
  ryPreview: string;
  iwPreview: string;
  e84Preview: string;
  tcmPreview: string;
  verbPreview?: string;
  dmPreview?: string;
  surfaceText?: string;
  fusedSuffix?: string;
  isCompound?: boolean;
  isDomainTerm?: boolean;
  domainCategory?: string;
  sanskrit?: string;
  morphology?: MorphologyTag;
  syntax?: SyntaxHint;
  verbInfo?: SegmentVerbInfo;
  posCandidates?: Array<'verb' | 'noun' | 'pronoun' | 'particle' | 'negation' | 'nominalizer' | 'adverb' | 'unknown'>;
  sentenceBoundaryAfter?: boolean;
  sentenceBoundaryRule?: string;
  grammarAnalysis?: {
    posCandidates: Array<'verb' | 'noun' | 'pronoun' | 'particle' | 'negation' | 'nominalizer' | 'adverb' | 'unknown'>;
    selectedPos?: 'verb' | 'noun' | 'pronoun' | 'particle' | 'negation' | 'nominalizer' | 'adverb' | 'unknown';
    grammaticalFunction?: string;
    rule?: string;
    confidence?: 'high' | 'likely' | 'tentative';
  };
}

export interface AnalyzeResponse {
  segmenter?: 'dp' | 'actib';
  original: string;
  normalizedWylie: string;
  fullTibetan: string;
  isTibetanInput: boolean;
  exactMatch?: AnalysisSegment | null;
  segments: AnalysisSegment[];
  alternativeHeadwords?: AnalysisSegment[];
}

export interface SavedBookmark {
  wylie: string;
  tibetan: string;
  inRy: boolean;
  inIw: boolean;
  in84000?: boolean;
  inTcm?: boolean;
  inVerb?: boolean;
  inDm?: boolean;
  ryPreview: string;
  iwPreview: string;
  e84Preview?: string;
  tcmPreview?: string;
  verbPreview?: string;
  dmPreview?: string;
  note: string;
  savedAt: string;
}

export interface ExplainResponse {
  tibetan: string;
  wylie: string;
  translation: string;
  explanation: string;
  rawText: string;
  source: 'dharmamitra';
  cached: boolean;
}

export interface SavedExplanation {
  id: string;
  tibetan: string;
  wylie: string;
  translation: string;
  explanation: string;
  note: string;
  savedAt: string;
}

export interface SavedPassage {
  id: string;
  original: string;
  tibetan: string;
  wylie: string;
  segmenter: 'dp' | 'actib';
  segmentCount: number;
  matchedCount: number;
  note: string;
  savedAt: string;
}

export interface AuthStatus {
  configured: boolean;
  needsSetup: boolean;
  authenticated: boolean;
  source: 'env' | 'claimed' | 'none';
}
