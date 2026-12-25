export type DictFilter = 'all' | 'ry' | 'iw' | 'shared';
export type SearchMode = 'auto' | 'wylie' | 'english';
export type ActiveView = 'dictionary' | 'reader' | 'browse' | 'saved' | 'sources';
export type ScriptDisplay = 'both' | 'tibetan' | 'wylie';

export interface SearchHit {
  wylie: string;
  tibetan: string;
  inRy: boolean;
  inIw: boolean;
  inBoth: boolean;
  ryCount: number;
  iwCount: number;
  preview: string;
  previewSource: 'ry' | 'iw';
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
  inBoth: boolean;
}

export interface ComponentTerm {
  wylie: string;
  tibetan: string;
  inBoth: boolean;
  preview: string;
}

export interface EntryDetail {
  wylie: string;
  tibetan: string;
  inRy: boolean;
  inIw: boolean;
  inBoth: boolean;
  ry: string[];
  iw: string[];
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
  sharedHeadwords: number;
  ryOnlyHeadwords: number;
  iwOnlyHeadwords: number;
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
  inBoth: boolean;
  ryPreview: string;
  iwPreview: string;
}

export interface AnalyzeResponse {
  original: string;
  normalizedWylie: string;
  fullTibetan: string;
  isTibetanInput: boolean;
  segments: AnalysisSegment[];
}

export interface SavedBookmark {
  wylie: string;
  tibetan: string;
  inRy: boolean;
  inIw: boolean;
  ryPreview: string;
  iwPreview: string;
  note: string;
  savedAt: string;
}
