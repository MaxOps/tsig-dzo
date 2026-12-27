export type DictFilter = 'all' | 'ry' | 'iw' | '84000' | 'tcm' | 'shared';
export type SearchMode = 'auto' | 'wylie' | 'english';
export type ActiveView = 'dictionary' | 'reader' | 'browse' | 'saved' | 'sources';
export type ScriptDisplay = 'both' | 'tibetan' | 'wylie';

export interface SearchHit {
  wylie: string;
  tibetan: string;
  inRy: boolean;
  inIw: boolean;
  in84000: boolean;
  inTcm: boolean;
  inAll: boolean;
  ryCount: number;
  iwCount: number;
  e84Count: number;
  tcmCount: number;
  preview: string;
  previewSource: 'ry' | 'iw' | '84000' | 'tcm';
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
  inAll: boolean;
  ry: string[];
  iw: string[];
  e84Entries: E84Entry[];
  e84Sanskrit: string[];
  e84Synonyms: E84SynonymLink[];
  tcm: string[];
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
  inAll: boolean;
  ryPreview: string;
  iwPreview: string;
  e84Preview: string;
  tcmPreview: string;
}

export interface AnalyzeResponse {
  original: string;
  normalizedWylie: string;
  fullTibetan: string;
  isTibetanInput: boolean;
  exactMatch?: AnalysisSegment | null;
  segments: AnalysisSegment[];
}

export interface SavedBookmark {
  wylie: string;
  tibetan: string;
  inRy: boolean;
  inIw: boolean;
  in84000?: boolean;
  inTcm?: boolean;
  ryPreview: string;
  iwPreview: string;
  e84Preview?: string;
  tcmPreview?: string;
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

