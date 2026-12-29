import express, {type NextFunction, type Request, type Response} from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import {fileURLToPath} from 'url';
import {EwtsConverter} from 'tibetan-ewts-converter';
import {
  ANALYZE_MAX_LOOKAHEAD,
  annotateClauseSyntax,
  getFusedCandidates,
  getStandaloneMorphology,
  segmentClauseDP,
  type DpMatchInfo,
} from './src/lib/tibetanAnalysis.ts';
import {applyTibetanGrammarRules} from './src/lib/tibetanGrammar.ts';
import {applyActibGrammarRules, segmentClauseActib} from './src/lib/actibRules.ts';
import {
  buildVerbinatorStemIndex,
  formatVerbinatorPreview,
  parseVerbinatorEntry,
} from './src/lib/verbinator.ts';
import {
  cleanWylieKey,
  containsTibetan,
  extractCrossRefTerms,
  getLetterBucket,
  isTibetanAlphabetLetter,
  normalizeForLookup,
  parseActiveDicts,
  TIBETAN_LETTER_TO_WYLIE_BUCKETS,
  toWylieFromInput,
  type LexiconSource,
} from './src/lib/lookup.ts';
import type {
  MorphologyTag,
  SegmentVerbInfo,
  SyntaxHint,
  VerbInfo,
} from './src/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATA_DIR = path.resolve(__dirname, 'data');
const RY_FILE = path.join(DATA_DIR, '02-RangjungYeshe');
const IW_FILE = path.join(DATA_DIR, '08-IvesWaldo');
const E84_DICT_FILE = path.join(DATA_DIR, '43-84000Dict');
const E84_DEFS_FILE = path.join(DATA_DIR, '44-84000Definitions');
const E84_SYN_FILE = path.join(DATA_DIR, '45-84000Synonyms');
const E84_SKT_FILE = path.join(DATA_DIR, '46-84000Skt');
const TCM_FILE = path.join(DATA_DIR, '25-tshig-mdzod-chen-mo-Tib');
const VERB_FILE = path.join(DATA_DIR, '26-Verbinator');
const CUSTOM_DM_FILE = path.join(DATA_DIR, 'custom-dharmamitra.json');
const ADMIN_AUTH_FILE = path.join(DATA_DIR, 'admin-auth.json');

const GITHUB_RAW_BASE =
  'https://raw.githubusercontent.com/christiansteinert/tibetan-dictionary/master/_input/dictionaries/public';

const RY_SOURCE_URL = `${GITHUB_RAW_BASE}/02-RangjungYeshe`;
const IW_SOURCE_URL = `${GITHUB_RAW_BASE}/08-IvesWaldo`;
const E84_DICT_SOURCE_URL = `${GITHUB_RAW_BASE}/43-84000Dict`;
const E84_DEFS_SOURCE_URL = `${GITHUB_RAW_BASE}/44-84000Definitions`;
const E84_SYN_SOURCE_URL = `${GITHUB_RAW_BASE}/45-84000Synonyms`;
const E84_SKT_SOURCE_URL = `${GITHUB_RAW_BASE}/46-84000Skt`;
const TCM_SOURCE_URL = `${GITHUB_RAW_BASE}/25-tshig-mdzod-chen-mo-Tib`;
const VERB_SOURCE_URL = `${GITHUB_RAW_BASE}/26-Verbinator`;

type DictKey = 'ry' | 'iw' | 'e84Dict' | 'e84Defs' | 'e84Syn' | 'e84Skt' | 'tcm' | 'verb';
type DictFilter = 'all' | 'ry' | 'iw' | '84000' | 'tcm' | 'verb' | 'dm' | 'shared';
type SearchMode = 'auto' | 'wylie' | 'english';

interface CustomDmEntry {
  wylie: string;
  wylieLower: string;
  tibetan: string;
  letter: string;
  syllableCount: number;
  definition: string;
  preview: string;
  createdAt: string;
}

interface LexiconRecord {
  wylie: string;
  wylieLower: string;
  tibetan?: string;
  ry: string[];
  iw: string[];
  e84Dict: string[];
  e84Defs: string[];
  e84Syn: string[];
  e84Skt: string[];
  tcm: string[];
  verb: string[];
  ryLower: string;
  iwLower: string;
  e84Lower: string;
  verbLower: string;
  inRy: boolean;
  inIw: boolean;
  in84000: boolean;
  inTcm: boolean;
  inVerb: boolean;
  inAll: boolean;
  syllableCount: number;
}

interface SearchHit {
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

interface AnalysisSegment {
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
  sentenceBoundaryAfter?: boolean;
  sentenceBoundaryRule?: string;
}

const ewts = new EwtsConverter();
const unicodeCache = new Map<string, string>();

const DHARMAMITRA_TRANSLATE_URL =
  'https://dharmamitra.org/api-search/cat-translate/v1/translate';
const EXPLAIN_STYLE_INSTRUCTION =
  'Provide a clear English translation followed by a brief explanation of key terms and grammar.';

const CJK_SCRIPT_REGEX = /[\u3000-\u303F\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF]/;

interface CachedExplainPayload {
  tibetan: string;
  wylie: string;
  translation: string;
  explanation: string;
  rawText: string;
  source: 'dharmamitra';
  cached: boolean;
}

const explainCache = new Map<string, CachedExplainPayload>();

function sanitizeExplainOutput(raw: string): string {
  let text = raw.replace(/\r/g, '');

  // Unwrap markdown links so raw external URLs are rendered cleanly as text
  text = text.replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/gi, (_m, label: string) => label);

  return text
    .split('\n')
    .map((line) => line.replace(/[ \t]{2,}/g, ' ').trimEnd())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

const EXPLAIN_HEADING_LINE_REGEX =
  /^\s*(?:#{1,6}\s*|\*{1,2}\s*)?(?:terminology(?:\s+and\s+grammar)?|explanation(?:\s+of\s+(?:key\s+)?terms(?:\s+and\s+grammar)?)?|(?:key\s+)?terms(?:\s+and\s+grammar)?|grammar(?:\s+(?:notes?|explanation|breakdown))?|breakdown|notes?)\s*[:.]?\s*\*{0,2}\s*$/i;

function splitExplainSections(cleaned: string): {translation: string; explanation: string} {
  let translation = cleaned;
  let explanation = '';

  const hrMatch = cleaned.split(/\n\s*(?:\*{3,}|-{3,}|_{3,})\s*\n/);
  if (hrMatch.length >= 2) {
    translation = hrMatch[0].trim();
    explanation = hrMatch.slice(1).join('\n\n').trim();
  } else {
    const headingMatch = cleaned.match(
      /\n\s*(?:#{1,6}\s*)?\*{0,2}(?:Terminology|Explanation|Key Terms|Terms and Grammar|Breakdown|Grammar|Notes?)\b/i
    );
    if (headingMatch && headingMatch.index !== undefined && headingMatch.index > 0) {
      translation = cleaned.slice(0, headingMatch.index).trim();
      explanation = cleaned.slice(headingMatch.index).trim();
    }
  }

  if (explanation) {
    explanation = explanation
      .split('\n')
      .filter((line) => !EXPLAIN_HEADING_LINE_REGEX.test(line))
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  translation = translation
    .replace(/^(?:#{1,6}\s*)?\*{0,2}\s*translation\s*\*{0,2}\s*:\s*\*{0,2}\s*/i, '')
    .replace(/^(?:#{1,6}\s*)?\*{0,2}\s*translation\s*\*{0,2}\s*\n+\s*/i, '')
    .trim();

  return {translation, explanation};
}

const FEATURED_WYLIE_TERMS = [
  'rig pa',
  'stong pa nyid',
  'rdzogs pa chen po',
  'byang chub sems',
  'snying rje',
  'ye shes',
  "'od gsal",
  'sku gsum',
  'bden pa gnyis',
  "rten cing 'brel bar 'byung ba",
  'tshad med bzhi',
  'chos dbyings',
];

function toTibetan(wylie: string): string {
  const key = wylie.trim();
  if (!key) return '';
  const cached = unicodeCache.get(key);
  if (cached !== undefined) return cached;
  let result = '';
  try {
    result = ewts.to_unicode(key).replace(/་$/g, '').trim();
  } catch {
    result = '';
  }
  if (unicodeCache.size < 80000) {
    unicodeCache.set(key, result);
  }
  return result;
}

function cleanDefinition(raw: string): string {
  return raw
    .replace(/\\n/g, '\n')
    .replace(/\r/g, '')
    .replace(/\s+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function strip84000CategoryTag(raw: string): string {
  return raw
    .replace(/^<(person|place|term|text)>\s*/i, '')
    .replace(/\s*\(Original glossary entry:\s*https?:\/\/[^)]+\)\s*/gi, ' ')
    .trim();
}

function convertTcmToTibetan(raw: string): string {
  return raw
    .replace(/\{([^}]*)\}/g, (_m, inner: string) => {
      const normalized = inner.replace(/,/g, ' / ').replace(/\s+/g, ' ').trim();
      try {
        return ' ' + ewts.to_unicode(normalized).trim() + ' ';
      } catch {
        return ' ' + normalized + ' ';
      }
    })
    .replace(/་\s*།/g, '།')
    .replace(/།\s*་/g, '། ')
    .replace(/([གཤ])\s*།/g, '$1 ')
    .replace(/།\s*།/g, '།')
    .replace(/།(?=[\u0F00-\u0FFF])/g, '། ')
    .replace(/\s+([.,;:])/g, '$1')
    .replace(/(\d\))\s+/g, '$1 ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function truncatePreview(text: string, maxLen = 135, isTcm = false): string {
  const flat = isTcm
    ? convertTcmToTibetan(text).replace(/\s+/g, ' ').trim()
    : strip84000CategoryTag(text)
        .replace(/\{([^}]+)\}/g, '$1')
        .replace(/\s+/g, ' ')
        .trim();
  if (flat.length <= maxLen) return flat;
  const sliced = flat.slice(0, maxLen);
  const lastSpace = sliced.lastIndexOf(' ');
  const lastTsek = isTcm ? sliced.lastIndexOf('་') : -1;
  const cut = Math.max(lastSpace, lastTsek);
  return (cut > maxLen * 0.55 ? sliced.slice(0, cut) : sliced).trimEnd() + '…';
}

function matchesDictFilter(rec: LexiconRecord, dict: DictFilter): boolean {
  if (dict === 'dm') return false;
  if (dict === 'ry') return rec.inRy;
  if (dict === 'iw') return rec.inIw;
  if (dict === '84000') return rec.in84000;
  if (dict === 'tcm') return rec.inTcm;
  if (dict === 'verb') return rec.inVerb;
  if (dict === 'shared') return rec.inAll;
  return true;
}

const customDmEntries = new Map<string, CustomDmEntry>();

function loadCustomDmEntries(): void {
  customDmEntries.clear();
  try {
    if (!fs.existsSync(CUSTOM_DM_FILE)) return;
    const raw = fs.readFileSync(CUSTOM_DM_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return;
    for (const item of parsed) {
      if (!item || typeof item.wylie !== 'string' || typeof item.definition !== 'string') continue;
      const wylie = cleanWylieKey(item.wylie);
      const definition = item.definition.trim();
      if (!wylie || !definition) continue;
      const wylieLower = wylie.toLowerCase();
      customDmEntries.set(wylieLower, {
        wylie,
        wylieLower,
        tibetan: typeof item.tibetan === 'string' && item.tibetan ? item.tibetan : toTibetan(wylie),
        letter: getLetterBucket(wylieLower),
        syllableCount: wylie.split(/\s+/).filter(Boolean).length || 1,
        definition,
        preview: truncatePreview(definition, 135),
        createdAt: typeof item.createdAt === 'string' ? item.createdAt : new Date().toISOString(),
      });
    }
  } catch (err) {
    console.warn('Could not load custom Dharmamitra entries:', err);
  }
}

function saveCustomDmEntries(): void {
  fs.mkdirSync(path.dirname(CUSTOM_DM_FILE), {recursive: true});
  const tmpFile = `${CUSTOM_DM_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(Array.from(customDmEntries.values()), null, 2), 'utf8');
  fs.renameSync(tmpFile, CUSTOM_DM_FILE);
}

function findCustomDmEntry(rawWylie: string): CustomDmEntry | null {
  const cleaned = cleanWylieKey(rawWylie);
  if (!cleaned) return null;
  const direct = customDmEntries.get(cleaned.toLowerCase());
  if (direct) return direct;
  const normalized = normalizeForLookup(cleaned);
  if (normalized && normalized !== cleaned) {
    return customDmEntries.get(normalized.toLowerCase()) ?? null;
  }
  return null;
}

function customDmToSearchHit(
  entry: CustomDmEntry,
  matchType: SearchHit['matchType']
): SearchHit {
  return {
    wylie: entry.wylie,
    tibetan: entry.tibetan,
    inRy: false,
    inIw: false,
    in84000: false,
    inTcm: false,
    inDm: true,
    inAll: false,
    ryCount: 0,
    iwCount: 0,
    e84Count: 0,
    tcmCount: 0,
    dmCount: 1,
    preview: entry.preview,
    previewSource: 'dm',
    matchType,
  };
}

function sourcePresenceCount(rec: LexiconRecord): number {
  return (
    Number(rec.inRy) +
    Number(rec.inIw) +
    Number(rec.in84000) +
    Number(rec.inTcm) +
    Number(rec.inVerb)
  );
}

function get84000PrimaryEntries(rec: LexiconRecord): string[] {
  return rec.e84Defs.length > 0 ? rec.e84Defs : rec.e84Dict;
}

function getAnyPreview(
  rec: LexiconRecord,
  preferred: 'ry' | 'iw' | '84000' | 'tcm' | 'verb' | 'all' = 'all'
): {
  text: string;
  source: 'ry' | 'iw' | '84000' | 'tcm' | 'verb';
} {
  if (preferred === 'ry' && rec.inRy) {
    return {text: rec.ry[0] ?? '', source: 'ry'};
  }
  if (preferred === 'iw' && rec.inIw) {
    return {text: rec.iw[0] ?? '', source: 'iw'};
  }
  if (preferred === '84000' && rec.in84000) {
    const src = rec.e84Dict[0] ?? rec.e84Defs[0] ?? rec.e84Skt[0] ?? rec.e84Syn[0] ?? '';
    return {text: src, source: '84000'};
  }
  if (preferred === 'tcm' && rec.inTcm) {
    return {text: rec.tcm[0] ?? '', source: 'tcm'};
  }
  if (preferred === 'verb' && rec.inVerb) {
    return {text: formatVerbinatorPreview(rec.verb[0] ?? ''), source: 'verb'};
  }
  if (rec.inRy) return {text: rec.ry[0] ?? '', source: 'ry'};
  if (rec.inIw) return {text: rec.iw[0] ?? '', source: 'iw'};
  if (rec.in84000) {
    const src = rec.e84Dict[0] ?? rec.e84Defs[0] ?? rec.e84Skt[0] ?? rec.e84Syn[0] ?? '';
    return {text: src, source: '84000'};
  }
  if (rec.inTcm) return {text: rec.tcm[0] ?? '', source: 'tcm'};
  return {text: formatVerbinatorPreview(rec.verb[0] ?? ''), source: 'verb'};
}

async function ensureDictionaryFile(filePath: string, url: string, label: string): Promise<void> {
  if (fs.existsSync(filePath) && fs.statSync(filePath).size > 50000) {
    return;
  }
  fs.mkdirSync(path.dirname(filePath), {recursive: true});
  console.log(`Downloading ${label} dictionary data...`);
  const resp = await fetch(url);
  if (!resp.ok) {
    throw new Error(`Failed to fetch ${label} (${resp.status})`);
  }
  const buf = Buffer.from(await resp.arrayBuffer());
  fs.writeFileSync(filePath, buf);
}

interface LexiconStore {
  ready: boolean;
  ryRawCount: number;
  iwRawCount: number;
  e84DictRawCount: number;
  e84DefsRawCount: number;
  e84SynRawCount: number;
  e84SktRawCount: number;
  tcmRawCount: number;
  verbRawCount: number;
  ryHeadwordCount: number;
  iwHeadwordCount: number;
  e84HeadwordCount: number;
  tcmHeadwordCount: number;
  verbHeadwordCount: number;
  sharedHeadwordCount: number;
  totalHeadwords: number;
  byKey: Map<string, LexiconRecord>;
  byLower: Map<string, string[]>;
  verbInfoByKey: Map<string, VerbInfo[]>;
  verbStemIndex: Map<string, SegmentVerbInfo>;
  allRecords: LexiconRecord[];
  sortedLowerKeys: string[];
  sortedKeyToRecord: LexiconRecord[];
  sharedKeys: string[];
  letterBuckets: Map<string, LexiconRecord[]>;
  letterCounts: Record<string, number>;
}

const store: LexiconStore = {
  ready: false,
  ryRawCount: 0,
  iwRawCount: 0,
  e84DictRawCount: 0,
  e84DefsRawCount: 0,
  e84SynRawCount: 0,
  e84SktRawCount: 0,
  tcmRawCount: 0,
  verbRawCount: 0,
  ryHeadwordCount: 0,
  iwHeadwordCount: 0,
  e84HeadwordCount: 0,
  tcmHeadwordCount: 0,
  verbHeadwordCount: 0,
  sharedHeadwordCount: 0,
  totalHeadwords: 0,
  byKey: new Map(),
  byLower: new Map(),
  verbInfoByKey: new Map(),
  verbStemIndex: new Map(),
  allRecords: [],
  sortedLowerKeys: [],
  sortedKeyToRecord: [],
  sharedKeys: [],
  letterBuckets: new Map(),
  letterCounts: {},
};

function ingestFile(filePath: string, dict: DictKey): number {
  const content = fs.readFileSync(filePath, 'utf8');
  const lines = content.split('\n');
  let rawCount = 0;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line || line[0] === '#') continue;
    const pipeIdx = line.indexOf('|');
    if (pipeIdx <= 0) continue;

    const wylie = cleanWylieKey(line.slice(0, pipeIdx));
    const def = cleanDefinition(line.slice(pipeIdx + 1));
    if (!wylie || !def) continue;

    rawCount++;
    let rec = store.byKey.get(wylie);
    if (!rec) {
      const wylieLower = wylie.toLowerCase();
      rec = {
        wylie,
        wylieLower,
        ry: [],
        iw: [],
        e84Dict: [],
        e84Defs: [],
        e84Syn: [],
        e84Skt: [],
        tcm: [],
        verb: [],
        ryLower: '',
        iwLower: '',
        e84Lower: '',
        verbLower: '',
        inRy: false,
        inIw: false,
        in84000: false,
        inTcm: false,
        inVerb: false,
        inAll: false,
        syllableCount: wylie.split(' ').length,
      };
      store.byKey.set(wylie, rec);
      let lowerList = store.byLower.get(wylieLower);
      if (!lowerList) {
        lowerList = [];
        store.byLower.set(wylieLower, lowerList);
      }
      lowerList.push(wylie);
    }

    const bucket = rec[dict];
    if (!bucket.includes(def)) {
      bucket.push(def);
    }
    if (dict === 'ry') rec.inRy = true;
    else if (dict === 'iw') rec.inIw = true;
    else if (dict === 'tcm') rec.inTcm = true;
    else if (dict === 'verb') rec.inVerb = true;
    else rec.in84000 = true;
  }

  return rawCount;
}

async function loadLexicon(): Promise<void> {
  const t0 = Date.now();
  await Promise.all([
    ensureDictionaryFile(RY_FILE, RY_SOURCE_URL, 'Rangjung Yeshe'),
    ensureDictionaryFile(IW_FILE, IW_SOURCE_URL, 'Ives Waldo'),
    ensureDictionaryFile(E84_DICT_FILE, E84_DICT_SOURCE_URL, '84000 Glossary'),
    ensureDictionaryFile(E84_DEFS_FILE, E84_DEFS_SOURCE_URL, '84000 Definitions'),
    ensureDictionaryFile(E84_SYN_FILE, E84_SYN_SOURCE_URL, '84000 Synonyms'),
    ensureDictionaryFile(E84_SKT_FILE, E84_SKT_SOURCE_URL, '84000 Sanskrit'),
    ensureDictionaryFile(TCM_FILE, TCM_SOURCE_URL, 'Tshig Mdzod Chen Mo'),
    ensureDictionaryFile(VERB_FILE, VERB_SOURCE_URL, 'Verbinator'),
  ]);

  store.ryRawCount = ingestFile(RY_FILE, 'ry');
  store.iwRawCount = ingestFile(IW_FILE, 'iw');
  store.e84DictRawCount = ingestFile(E84_DICT_FILE, 'e84Dict');
  store.e84DefsRawCount = ingestFile(E84_DEFS_FILE, 'e84Defs');
  store.e84SynRawCount = ingestFile(E84_SYN_FILE, 'e84Syn');
  store.e84SktRawCount = ingestFile(E84_SKT_FILE, 'e84Skt');
  store.tcmRawCount = ingestFile(TCM_FILE, 'tcm');
  store.verbRawCount = ingestFile(VERB_FILE, 'verb');

  const records = Array.from(store.byKey.values());
  let ryHeadwords = 0;
  let iwHeadwords = 0;
  let e84Headwords = 0;
  let tcmHeadwords = 0;
  let verbHeadwords = 0;
  let sharedHeadwords = 0;

  for (const rec of records) {
    rec.inAll = rec.inRy && rec.inIw && rec.in84000 && rec.inTcm;
    if (rec.inRy) {
      ryHeadwords++;
      rec.ryLower = rec.ry.join('\n').toLowerCase();
    }
    if (rec.inIw) {
      iwHeadwords++;
      rec.iwLower = rec.iw.join('\n').toLowerCase();
    }
    if (rec.in84000) {
      e84Headwords++;
      rec.e84Lower = [...rec.e84Dict, ...rec.e84Defs, ...rec.e84Skt].join('\n').toLowerCase();
    }
    if (rec.inTcm) {
      tcmHeadwords++;
    }
    if (rec.inVerb) {
      verbHeadwords++;
      const parsedList = rec.verb.map(parseVerbinatorEntry);
      store.verbInfoByKey.set(rec.wylie, parsedList);
      rec.verbLower = parsedList
        .map((v) => v.meaning ?? '')
        .filter(Boolean)
        .join('\n')
        .toLowerCase();

    }
    if (rec.inAll) {
      sharedHeadwords++;
      store.sharedKeys.push(rec.wylie);
    }

    const letter = getLetterBucket(rec.wylieLower);
    let bucket = store.letterBuckets.get(letter);
    if (!bucket) {
      bucket = [];
      store.letterBuckets.set(letter, bucket);
    }
    bucket.push(rec);
  }

  records.sort((a, b) => {
    if (a.wylieLower < b.wylieLower) return -1;
    if (a.wylieLower > b.wylieLower) return 1;
    return a.wylie < b.wylie ? -1 : a.wylie > b.wylie ? 1 : 0;
  });

  store.allRecords = records;
  store.verbStemIndex = buildVerbinatorStemIndex(
    records
      .filter((rec) => rec.inVerb)
      .map((rec) => ({wylie: rec.wylie, info: store.verbInfoByKey.get(rec.wylie) ?? []}))
  );
  store.sortedLowerKeys = records.map((r) => r.wylieLower);
  store.sortedKeyToRecord = records;
  store.ryHeadwordCount = ryHeadwords;
  store.iwHeadwordCount = iwHeadwords;
  store.e84HeadwordCount = e84Headwords;
  store.tcmHeadwordCount = tcmHeadwords;
  store.verbHeadwordCount = verbHeadwords;
  store.sharedHeadwordCount = sharedHeadwords;
  store.totalHeadwords = records.length;

  for (const [letter, bucket] of store.letterBuckets.entries()) {
    bucket.sort((a, b) => a.wylieLower.localeCompare(b.wylieLower));
    store.letterCounts[letter] = bucket.length;
  }

  store.ready = true;
  console.log(
    `Lexicon ready in ${Date.now() - t0}ms — ${store.totalHeadwords.toLocaleString()} unique headwords (RY ${store.ryRawCount.toLocaleString()}, IW ${store.iwRawCount.toLocaleString()}, 84000 ${store.e84HeadwordCount.toLocaleString()}, TCM ${store.tcmHeadwordCount.toLocaleString()} headwords; ${store.sharedHeadwordCount.toLocaleString()} shared in all 4).`
  );
}

function findRecordByWylie(rawWylie: string): LexiconRecord | null {
  const cleaned = cleanWylieKey(rawWylie);
  if (!cleaned) return null;
  const exact = store.byKey.get(cleaned);
  if (exact) return exact;

  const lowerMatches = store.byLower.get(cleaned.toLowerCase());
  if (lowerMatches && lowerMatches.length > 0) {
    const sorted = lowerMatches
      .map((k) => store.byKey.get(k)!)
      .filter(Boolean)
      .sort((a, b) => sourcePresenceCount(b) - sourcePresenceCount(a));
    return sorted[0] ?? null;
  }

  const normalized = normalizeForLookup(cleaned);
  if (normalized !== cleaned) {
    return findRecordByWylie(normalized);
  }
  return null;
}

function lowerBound(arr: string[], target: string): number {
  let lo = 0;
  let hi = arr.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (arr[mid] < target) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

function toSearchHit(
  rec: LexiconRecord,
  dict: DictFilter,
  matchType: SearchHit['matchType']
): SearchHit {
  const pref =
    dict === 'ry' || dict === 'iw' || dict === '84000' || dict === 'tcm' || dict === 'verb'
      ? dict
      : 'all';
  const {text, source} = getAnyPreview(rec, pref);
  return {
    wylie: rec.wylie,
    tibetan: toTibetan(rec.wylie),
    inRy: rec.inRy,
    inIw: rec.inIw,
    in84000: rec.in84000,
    inTcm: rec.inTcm,
    inVerb: rec.inVerb,
    inAll: rec.inAll,
    ryCount: rec.ry.length,
    iwCount: rec.iw.length,
    e84Count: get84000PrimaryEntries(rec).length,
    tcmCount: rec.tcm.length,
    verbCount: rec.verb.length,
    preview: truncatePreview(text, 135, source === 'tcm'),
    previewSource: source,
    matchType,
  };
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function searchWylie(
  queryLower: string,
  dict: DictFilter,
  limit: number,
  offset: number
): {results: SearchHit[]; total: number} {
  const exactHits: LexiconRecord[] = [];
  const prefixHits: LexiconRecord[] = [];
  const seen = new Set<string>();

  const exactKeys = store.byLower.get(queryLower);
  if (exactKeys) {
    for (const k of exactKeys) {
      const rec = store.byKey.get(k);
      if (rec && matchesDictFilter(rec, dict) && !seen.has(rec.wylie)) {
        seen.add(rec.wylie);
        exactHits.push(rec);
      }
    }
  }

  const startIdx = lowerBound(store.sortedLowerKeys, queryLower);
  const MAX_PREFIX_COLLECT = 600;
  for (
    let i = startIdx;
    i < store.sortedLowerKeys.length && prefixHits.length < MAX_PREFIX_COLLECT;
    i++
  ) {
    const keyLower = store.sortedLowerKeys[i];
    if (!keyLower.startsWith(queryLower)) break;
    const rec = store.sortedKeyToRecord[i];
    if (!matchesDictFilter(rec, dict) || seen.has(rec.wylie)) continue;
    seen.add(rec.wylie);
    prefixHits.push(rec);
  }

  prefixHits.sort((a, b) => {
    if (a.syllableCount !== b.syllableCount) return a.syllableCount - b.syllableCount;
    const diff = sourcePresenceCount(b) - sourcePresenceCount(a);
    if (diff !== 0) return diff;
    return a.wylieLower.length - b.wylieLower.length;
  });

  const subHits: LexiconRecord[] = [];
  if (exactHits.length + prefixHits.length < 30 && queryLower.length >= 2) {
    const MAX_SUB = 150;
    for (let i = 0; i < store.allRecords.length && subHits.length < MAX_SUB; i++) {
      const rec = store.allRecords[i];
      if (!matchesDictFilter(rec, dict) || seen.has(rec.wylie)) continue;
      if (rec.wylieLower.includes(queryLower)) {
        seen.add(rec.wylie);
        subHits.push(rec);
      }
    }
    subHits.sort((a, b) => {
      const diff = sourcePresenceCount(b) - sourcePresenceCount(a);
      if (diff !== 0) return diff;
      if (a.syllableCount !== b.syllableCount) return a.syllableCount - b.syllableCount;
      return a.wylieLower.length - b.wylieLower.length;
    });
  }

  const combined: SearchHit[] = [];
  for (const r of exactHits) combined.push(toSearchHit(r, dict, 'exact'));
  if (dict === 'all' || dict === 'dm') {
    const dmExact = customDmEntries.get(queryLower);
    if (dmExact && !seen.has(dmExact.wylie)) {
      seen.add(dmExact.wylie);
      combined.push(customDmToSearchHit(dmExact, 'exact'));
    }
  }
  for (const r of prefixHits) combined.push(toSearchHit(r, dict, 'prefix'));
  if (dict === 'all' || dict === 'dm') {
    const dmPrefix: CustomDmEntry[] = [];
    for (const dm of customDmEntries.values()) {
      if (seen.has(dm.wylie)) continue;
      if (dm.wylieLower.startsWith(queryLower)) {
        seen.add(dm.wylie);
        dmPrefix.push(dm);
      }
    }
    dmPrefix.sort((a, b) => a.wylieLower.localeCompare(b.wylieLower));
    for (const dm of dmPrefix) combined.push(customDmToSearchHit(dm, 'prefix'));
  }
  for (const r of subHits) combined.push(toSearchHit(r, dict, 'substring'));
  if ((dict === 'all' || dict === 'dm') && queryLower.length >= 2) {
    for (const dm of customDmEntries.values()) {
      if (seen.has(dm.wylie)) continue;
      if (dm.wylieLower.includes(queryLower)) {
        seen.add(dm.wylie);
        combined.push(customDmToSearchHit(dm, 'substring'));
      }
    }
  }

  return {
    total: combined.length,
    results: combined.slice(offset, offset + limit),
  };
}

function searchEnglish(
  queryLower: string,
  dict: DictFilter,
  limit: number,
  offset: number
): {results: SearchHit[]; total: number} {
  // Tshig Mdzod Chen Mo is Tibetan-only and excluded from English full-text search
  if (dict === 'tcm') {
    return {total: 0, results: []};
  }
  const scored: Array<{rec: LexiconRecord; score: number}> = [];
  const wordRegex = new RegExp(`\\b${escapeRegExp(queryLower)}\\b`, 'i');

  for (let i = 0; i < store.allRecords.length; i++) {
    const rec = store.allRecords[i];
    if (!matchesDictFilter(rec, dict)) continue;

    const ryText = dict === 'iw' || dict === '84000' || dict === 'verb' ? '' : rec.ryLower;
    const iwText = dict === 'ry' || dict === '84000' || dict === 'verb' ? '' : rec.iwLower;
    const e84Text = dict === 'ry' || dict === 'iw' || dict === 'verb' ? '' : rec.e84Lower;
    const verbText = dict === 'ry' || dict === 'iw' || dict === '84000' ? '' : rec.verbLower;

    const inRy = ryText.includes(queryLower);
    const inIw = iwText.includes(queryLower);
    const inE84 = e84Text.includes(queryLower);
    const inVerb = verbText.includes(queryLower);
    if (!inRy && !inIw && !inE84 && !inVerb) continue;

    let score = 0;
    const matchedSources = Number(inRy) + Number(inIw) + Number(inE84) + Number(inVerb);
    score += matchedSources * 22;
    score += sourcePresenceCount(rec) * 8;

    const target = inRy
      ? ryText
      : inIw
      ? iwText
      : inE84
      ? e84Text.replace(/^<(person|place|term|text)>\s*/i, '')
      : verbText;
    const firstSense = target.split(/[;\n,()]/)[0]?.trim() ?? '';
    const firstToken = firstSense.split(/[\s/]+/)[0]?.trim() ?? '';

    if (target === queryLower || firstSense === queryLower) {
      score += 120;
    } else if (
      target.startsWith(queryLower + ';') ||
      target.startsWith(queryLower + ',') ||
      target.startsWith(queryLower + '/') ||
      target.startsWith(queryLower + ' ') ||
      firstToken === queryLower
    ) {
      score += 75;
    } else if (wordRegex.test(target)) {
      score += 35;
    }

    const shortestDef = Math.min(
      inRy ? rec.ry[0]?.length ?? 999 : 999,
      inIw ? rec.iw[0]?.length ?? 999 : 999,
      inE84 ? rec.e84Dict[0]?.length ?? rec.e84Defs[0]?.length ?? 999 : 999,
      inVerb ? verbText.length : 999
    );
    score += Math.max(0, 30 - Math.floor(shortestDef / 15));
    score -= Math.min(20, rec.syllableCount * 2);

    scored.push({rec, score});
    if (scored.length >= 3000) break;
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.rec.wylieLower.length - b.rec.wylieLower.length;
  });

  const sliced = scored
    .slice(offset, offset + limit)
    .map(({rec}) => toSearchHit(rec, dict, 'definition'));

  if (dict === 'all' || dict === 'dm') {
    const dmMatches: SearchHit[] = [];
    for (const dm of customDmEntries.values()) {
      if (dm.definition.toLowerCase().includes(queryLower) || dm.wylieLower.includes(queryLower)) {
        dmMatches.push(customDmToSearchHit(dm, 'definition'));
      }
    }
    if (dmMatches.length > 0 && dict === 'dm') {
      return {
        total: dmMatches.length,
        results: dmMatches.slice(offset, offset + limit),
      };
    }
    if (dmMatches.length > 0) {
      const merged = [
        ...sliced,
        ...dmMatches.filter((h) => !sliced.some((s) => s.wylie === h.wylie)),
      ];
      return {
        total: scored.length + dmMatches.length,
        results: merged.slice(0, limit),
      };
    }
  }

  return {
    total: scored.length,
    results: sliced,
  };
}

function getRelatedCompounds(wylie: string, limit = 18): SearchHit[] {
  const prefix = wylie.toLowerCase() + ' ';
  const startIdx = lowerBound(store.sortedLowerKeys, prefix);
  const candidates: LexiconRecord[] = [];
  for (let i = startIdx; i < store.sortedLowerKeys.length && candidates.length < 200; i++) {
    const keyLower = store.sortedLowerKeys[i];
    if (!keyLower.startsWith(prefix)) break;
    candidates.push(store.sortedKeyToRecord[i]);
  }
  candidates.sort((a, b) => {
    if (a.syllableCount !== b.syllableCount) return a.syllableCount - b.syllableCount;
    const diff = sourcePresenceCount(b) - sourcePresenceCount(a);
    if (diff !== 0) return diff;
    return a.wylieLower.length - b.wylieLower.length;
  });
  return candidates.slice(0, limit).map((r) => toSearchHit(r, 'all', 'prefix'));
}

function getComponentTerms(wylie: string): Array<{
  wylie: string;
  tibetan: string;
  inRy: boolean;
  inIw: boolean;
  in84000: boolean;
  inTcm: boolean;
  inVerb: boolean;
  preview: string;
}> {
  const syllables = wylie.split(' ').filter(Boolean);
  if (syllables.length <= 1) return [];
  const seen = new Set<string>([wylie.toLowerCase()]);
  const components: Array<{
    wylie: string;
    tibetan: string;
    inRy: boolean;
    inIw: boolean;
    in84000: boolean;
    inTcm: boolean;
    inVerb: boolean;
    preview: string;
  }> = [];

  for (let len = Math.min(syllables.length - 1, 3); len >= 1; len--) {
    for (let start = 0; start + len <= syllables.length; start++) {
      const phrase = syllables.slice(start, start + len).join(' ');
      if (seen.has(phrase.toLowerCase())) continue;
      const rec = findRecordByWylie(phrase);
      if (rec) {
        seen.add(phrase.toLowerCase());
        const {text, source} = getAnyPreview(rec, 'all');
        components.push({
          wylie: rec.wylie,
          tibetan: toTibetan(rec.wylie),
          inRy: rec.inRy,
          inIw: rec.inIw,
          in84000: rec.in84000,
          inTcm: rec.inTcm,
          inVerb: rec.inVerb,
          preview: truncatePreview(text, 85, source === 'tcm'),
        });
      }
      if (components.length >= 12) return components;
    }
  }
  return components;
}

function recordInSources(rec: LexiconRecord, sources: Set<LexiconSource>): boolean {
  return (
    (sources.has('ry') && rec.inRy) ||
    (sources.has('iw') && rec.inIw) ||
    (sources.has('84000') && rec.in84000) ||
    (sources.has('tcm') && rec.inTcm) ||
    (sources.has('verb') && rec.inVerb)
  );
}

function analyzePhrase(
  inputText: string,
  sources: Set<LexiconSource> = new Set(['ry', 'iw', '84000', 'tcm', 'verb', 'dm']),
  segmenter: 'dp' | 'actib' = 'dp'
): {
  original: string;
  normalizedWylie: string;
  fullTibetan: string;
  isTibetanInput: boolean;
  exactMatch: AnalysisSegment | null;
  segments: AnalysisSegment[];
  alternativeHeadwords: AnalysisSegment[];
  segmenter: 'dp' | 'actib';
} {
  const isTibetanInput = containsTibetan(inputText);
  const fullWylie = isTibetanInput
    ? ewts.to_ewts(inputText).replace(/\u0F0B/g, ' ').replace(/_+/g, ' ').replace(/\s+/g, ' ').trim()
    : inputText.trim().replace(/_+/g, ' ').replace(/\s+/g, ' ');

  const get84000Meta = (
    rec: LexiconRecord
  ): {category?: string; sanskrit?: string; hasAny: boolean} => {
    const allRaw = [...rec.e84Defs, ...rec.e84Dict];
    let firstCat: string | undefined;
    let hasTermCat = false;
    for (const raw of allRaw) {
      const cat = parse84000Entry(raw).category;
      if (!cat) continue;
      if (!firstCat) firstCat = cat;
      if (cat === 'term') {
        hasTermCat = true;
        break;
      }
    }
    const category = hasTermCat ? 'term' : firstCat;
    const firstSktRaw = rec.e84Skt[0] ?? '';
    const sanskrit = firstSktRaw ? strip84000CategoryTag(firstSktRaw).trim() : '';
    return {
      category,
      sanskrit: sanskrit || undefined,
      hasAny: Boolean(category || sanskrit),
    };
  };

  const toMatchedSegment = (
    matchedRec: LexiconRecord,
    surfaceText: string,
    opts?: {fusedSuffix?: string; morphology?: MorphologyTag}
  ): AnalysisSegment => {
    const showRy = sources.has('ry') && matchedRec.inRy;
    const showIw = sources.has('iw') && matchedRec.inIw;
    const show84 = sources.has('84000') && matchedRec.in84000;
    const showTcm = sources.has('tcm') && matchedRec.inTcm;
    const showVerb = sources.has('verb') && matchedRec.inVerb;
    const e84Primary = matchedRec.e84Dict[0] ?? matchedRec.e84Defs[0] ?? matchedRec.e84Skt[0] ?? '';
    const e84Meta = show84 ? get84000Meta(matchedRec) : {hasAny: false};
    const morph =
      opts?.morphology ??
      (matchedRec.syllableCount === 1 ? getStandaloneMorphology(matchedRec.wylie) : undefined);
    const stemVerbInfo =
      matchedRec.syllableCount === 1
        ? store.verbStemIndex.get(matchedRec.wylieLower)
        : undefined;

    return {
      text: surfaceText,
      wylie: matchedRec.wylie,
      tibetan: toTibetan(matchedRec.wylie),
      isPunctuation: false,
      found: true,
      inRy: showRy,
      inIw: showIw,
      in84000: show84,
      inTcm: showTcm,
      inVerb: showVerb,
      inDm: false,
      inAll: matchedRec.inAll,
      ryPreview: showRy && matchedRec.ry[0] ? truncatePreview(matchedRec.ry[0], 95) : '',
      iwPreview: showIw && matchedRec.iw[0] ? truncatePreview(matchedRec.iw[0], 95) : '',
      e84Preview: show84 && e84Primary ? truncatePreview(e84Primary, 95) : '',
      tcmPreview: showTcm && matchedRec.tcm[0] ? truncatePreview(matchedRec.tcm[0], 95, true) : '',
      verbPreview:
        showVerb && matchedRec.verb[0]
          ? truncatePreview(formatVerbinatorPreview(matchedRec.verb[0]), 95)
          : '',
      dmPreview: '',
      ...(opts?.fusedSuffix ? {surfaceText, fusedSuffix: opts.fusedSuffix} : {}),
      ...(matchedRec.syllableCount >= 2 ? {isCompound: true} : {}),
      ...(show84 ? {isDomainTerm: true} : {}),
      ...(e84Meta.category ? {domainCategory: e84Meta.category} : {}),
      ...(e84Meta.sanskrit ? {sanskrit: e84Meta.sanskrit} : {}),
      ...(morph ? {morphology: morph} : {}),
      ...(stemVerbInfo ? {verbInfo: stemVerbInfo} : {}),
    };
  };

  const toDmMatchedSegment = (
    dm: CustomDmEntry,
    surfaceText: string,
    opts?: {fusedSuffix?: string; morphology?: MorphologyTag}
  ): AnalysisSegment => ({
    text: surfaceText,
    wylie: dm.wylie,
    tibetan: dm.tibetan,
    isPunctuation: false,
    found: true,
    inRy: false,
    inIw: false,
    in84000: false,
    inTcm: false,
    inDm: true,
    inAll: false,
    ryPreview: '',
    iwPreview: '',
    e84Preview: '',
    tcmPreview: '',
    dmPreview: truncatePreview(dm.definition, 95),
    ...(opts?.fusedSuffix ? {surfaceText, fusedSuffix: opts.fusedSuffix} : {}),
    ...(dm.syllableCount >= 2 ? {isCompound: true} : {}),
    ...(opts?.morphology ? {morphology: opts.morphology} : {}),
  });

  type SegmentPayload =
    | {kind: 'record'; rec: LexiconRecord}
    | {kind: 'dm'; dm: CustomDmEntry};

  const lookupForDp = (candidate: string): DpMatchInfo<SegmentPayload> | null => {
    const rec = findRecordByWylie(candidate);
    if (rec && recordInSources(rec, sources)) {
      const e84Meta = sources.has('84000') && rec.in84000 ? get84000Meta(rec) : {hasAny: false};
      return {
        payload: {kind: 'record', rec},
        matchedWylie: rec.wylie,
        sourceCount: sourcePresenceCount(rec),
        in84000: sources.has('84000') && rec.in84000,
        hasSanskritOrCategory: e84Meta.hasAny,
        ...(e84Meta.category ? {domainCategory: e84Meta.category} : {}),
        isVerb: sources.has('verb') && rec.inVerb,
      };
    }
    if (sources.has('dm')) {
      const dm = findCustomDmEntry(candidate);
      if (dm) {
        return {
          payload: {kind: 'dm', dm},
          matchedWylie: dm.wylie,
          sourceCount: 1,
          in84000: false,
          hasSanskritOrCategory: false,
          isVerb: false,
        };
      }
    }
    return null;
  };

  let exactMatch: AnalysisSegment | null = null;
  const fullNoShad = fullWylie.replace(/^[\s/]+|[\s/]+$/g, '').replace(/\s+/g, ' ').trim();
  const fullStripped = fullWylie.replace(/[/;,.:!?()[\]]+/g, ' ').replace(/\s+/g, ' ').trim();
  const exactCandidates = Array.from(new Set([fullNoShad, fullStripped].filter(Boolean)));
  for (const candidate of exactCandidates) {
    const hit = lookupForDp(candidate);
    if (hit) {
      exactMatch =
        hit.payload.kind === 'record'
          ? toMatchedSegment(hit.payload.rec, candidate)
          : toDmMatchedSegment(hit.payload.dm, candidate);
      break;
    }
    for (const fused of getFusedCandidates(candidate)) {
      const stemHit = lookupForDp(fused.stem);
      if (stemHit) {
        exactMatch =
          stemHit.payload.kind === 'record'
            ? toMatchedSegment(stemHit.payload.rec, candidate, {
                fusedSuffix: fused.suffix,
                morphology: fused.morphology,
              })
            : toDmMatchedSegment(stemHit.payload.dm, candidate, {
                fusedSuffix: fused.suffix,
                morphology: fused.morphology,
              });
        break;
      }
    }
    if (exactMatch) break;
  }

  const clauseParts = fullWylie.split(/(\/\/|\/|[;,.:!?()[\]]+)/);
  const segments: AnalysisSegment[] = [];
  const alternativeHeadwords: AnalysisSegment[] = [];
  const seenAlternativeHeadwords = new Set<string>();

  for (const part of clauseParts) {
    if (!part || !part.trim()) continue;
    const trimmedPart = part.trim();

    if (/^(\/\/|\/|[;,.:!?()[\]]+)$/.test(trimmedPart)) {
      segments.push({
        text: trimmedPart,
        wylie: trimmedPart,
        tibetan: trimmedPart === '//' ? '༎' : trimmedPart === '/' ? '།' : trimmedPart,
        isPunctuation: true,
        found: false,
        inRy: false,
        inIw: false,
        in84000: false,
        inTcm: false,
        inAll: false,
        ryPreview: '',
        iwPreview: '',
        e84Preview: '',
        tcmPreview: '',
      });
      continue;
    }

    const syllables = trimmedPart.split(/\s+/).filter(Boolean);
    const choices = segmenter === 'actib'
      ? segmentClauseActib(syllables, lookupForDp, ANALYZE_MAX_LOOKAHEAD)
      : segmentClauseDP(syllables, lookupForDp, ANALYZE_MAX_LOOKAHEAD);
    const choicesByStart = new Map(choices.map((choice) => [choice.start, choice]));
    for (let start = 0; start < syllables.length; start++) {
      for (let len = 2; len <= Math.min(ANALYZE_MAX_LOOKAHEAD, syllables.length - start); len++) {
        const end = start + len;
        if (choicesByStart.get(start)?.end === end) continue;

        const phrase = syllables.slice(start, start + len).join(' ');
        const phraseKey = phrase.toLowerCase();
        if (seenAlternativeHeadwords.has(phraseKey)) continue;
        const phraseHit = lookupForDp(phrase);
        if (!phraseHit) continue;
        seenAlternativeHeadwords.add(phraseKey);
        alternativeHeadwords.push(
          phraseHit.payload.kind === 'record'
            ? toMatchedSegment(phraseHit.payload.rec, phrase)
            : toDmMatchedSegment(phraseHit.payload.dm, phrase)
        );
      }
    }

    for (const choice of choices) {
      if (choice.match) {
        const opts = choice.match.fusedSuffix
          ? {fusedSuffix: choice.match.fusedSuffix, morphology: choice.match.morphology}
          : undefined;
        segments.push(
          choice.match.payload.kind === 'record'
            ? toMatchedSegment(choice.match.payload.rec, choice.surfaceText, opts)
            : toDmMatchedSegment(choice.match.payload.dm, choice.surfaceText, opts)
        );
      } else {
        segments.push({
          text: choice.surfaceText,
          wylie: choice.surfaceText,
          tibetan: toTibetan(choice.surfaceText),
          isPunctuation: false,
          found: false,
          inRy: false,
          inIw: false,
          in84000: false,
          inTcm: false,
          inDm: false,
          inAll: false,
          ryPreview: '',
          iwPreview: '',
          e84Preview: '',
          tcmPreview: '',
          dmPreview: '',
          ...(choice.fallbackMorphology ? {morphology: choice.fallbackMorphology} : {}),
        });
      }
    }
  }

  if (segmenter === 'actib') {
    applyActibGrammarRules(segments);
  } else {
    applyTibetanGrammarRules(segments);
  }
  annotateClauseSyntax(segments);

  return {
    original: inputText,
    normalizedWylie: fullWylie,
    fullTibetan: isTibetanInput ? inputText : toTibetan(fullWylie),
    isTibetanInput,
    exactMatch,
    segments,
    alternativeHeadwords,
    segmenter,
  };
}

function parse84000Entry(raw: string): {
  category: string | null;
  text: string;
  sourceUrl: string | null;
} {
  let text = raw.trim();
  let category: string | null = null;
  const catMatch = text.match(/^<(person|place|term|text)>\s*/i);
  if (catMatch) {
    category = catMatch[1].toLowerCase();
    text = text.slice(catMatch[0].length);
  }

  let sourceUrl: string | null = null;
  const urlMatch = text.match(/\(Original glossary entry:\s*(https?:\/\/[^)\s]+)\)/i);
  if (urlMatch) {
    sourceUrl = urlMatch[1];
    text = text.replace(urlMatch[0], '').replace(/\s+\n/g, '\n').trim();
  }

  return {category, text, sourceUrl};
}

interface AdminAuthRecord {
  algorithm: 'scrypt';
  salt: string;
  hash: string;
  createdAt: string;
}

const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const SESSION_SIGNING_KEY = process.env.SESSION_SECRET?.trim()
  ? Buffer.from(process.env.SESSION_SECRET.trim(), 'utf8')
  : crypto.randomBytes(32);

let adminAuthRecord: AdminAuthRecord | null = null;
const revokedTokenIds = new Map<string, number>();
const loginAttempts = new Map<string, {count: number; resetAt: number}>();

function getEnvAdminPasscode(): string {
  return process.env.ADMIN_PASSCODE?.trim() || '';
}

function loadAdminAuthRecord(): void {
  adminAuthRecord = null;
  try {
    if (!fs.existsSync(ADMIN_AUTH_FILE)) return;
    const raw = fs.readFileSync(ADMIN_AUTH_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<AdminAuthRecord>;
    if (
      parsed.algorithm === 'scrypt' &&
      typeof parsed.salt === 'string' &&
      typeof parsed.hash === 'string' &&
      parsed.salt.length > 0 &&
      parsed.hash.length > 0
    ) {
      adminAuthRecord = {
        algorithm: 'scrypt',
        salt: parsed.salt,
        hash: parsed.hash,
        createdAt: typeof parsed.createdAt === 'string' ? parsed.createdAt : new Date().toISOString(),
      };
    }
  } catch (err) {
    console.error('Could not load admin auth record:', err);
  }
}

function getAuthState(): {configured: boolean; needsSetup: boolean; source: 'env' | 'claimed' | 'none'} {
  if (getEnvAdminPasscode()) {
    return {configured: true, needsSetup: false, source: 'env'};
  }
  if (adminAuthRecord) {
    return {configured: true, needsSetup: false, source: 'claimed'};
  }
  return {configured: false, needsSetup: true, source: 'none'};
}

function hashPasscodeScrypt(passcode: string): Promise<AdminAuthRecord> {
  return new Promise((resolve, reject) => {
    const salt = crypto.randomBytes(16).toString('hex');
    crypto.scrypt(passcode, salt, 64, (err, derived) => {
      if (err) {
        reject(err);
        return;
      }
      resolve({
        algorithm: 'scrypt',
        salt,
        hash: derived.toString('hex'),
        createdAt: new Date().toISOString(),
      });
    });
  });
}

function verifyPasscodeScrypt(passcode: string, record: AdminAuthRecord): Promise<boolean> {
  return new Promise((resolve) => {
    crypto.scrypt(passcode, record.salt, 64, (err, derived) => {
      if (err) {
        resolve(false);
        return;
      }
      const expected = Buffer.from(record.hash, 'hex');
      if (expected.length !== derived.length) {
        resolve(false);
        return;
      }
      resolve(crypto.timingSafeEqual(expected, derived));
    });
  });
}

function verifyEnvPasscode(supplied: string, configured: string): boolean {
  const a = crypto.createHash('sha256').update(supplied, 'utf8').digest();
  const b = crypto.createHash('sha256').update(configured, 'utf8').digest();
  return crypto.timingSafeEqual(a, b);
}

function pruneRevokedTokens(): void {
  const now = Date.now();
  for (const [jti, exp] of revokedTokenIds.entries()) {
    if (exp <= now) revokedTokenIds.delete(jti);
  }
}

function issueAdminToken(source: 'env' | 'claimed'): {token: string; expiresAt: number} {
  const expiresAt = Date.now() + SESSION_TTL_MS;
  const payloadObj = {
    role: 'admin',
    src: source,
    exp: expiresAt,
    jti: crypto.randomUUID(),
  };
  const payloadB64 = Buffer.from(JSON.stringify(payloadObj), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SIGNING_KEY)
    .update(payloadB64)
    .digest('base64url');
  return {token: `${payloadB64}.${sig}`, expiresAt};
}

const ADMIN_COOKIE_NAME = 'tsig_admin_session';

function parseCookieValue(cookieHeader: string | undefined, name: string): string | null {
  if (!cookieHeader) return null;
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const eqIdx = part.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = part.slice(0, eqIdx).trim();
    if (key !== name) continue;
    const rawVal = part.slice(eqIdx + 1).trim();
    try {
      return decodeURIComponent(rawVal);
    } catch {
      return null;
    }
  }
  return null;
}

function buildAdminCookieHeader(token: string, maxAgeSeconds: number): string {
  return `${ADMIN_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; Max-Age=${maxAgeSeconds}; HttpOnly; Secure; SameSite=None; Partitioned`;
}

function isSameOriginOrCustomHeader(req: Request): boolean {
  if (req.headers['x-requested-with']) return true;
  const origin = req.headers.origin;
  if (typeof origin !== 'string' || !origin) return false;
  try {
    const originHost = new URL(origin).host.toLowerCase();
    const forwardedHost = String(req.headers['x-forwarded-host'] ?? '')
      .split(',')[0]
      .trim()
      .toLowerCase();
    const host = String(req.headers.host ?? '').trim().toLowerCase();
    return Boolean(originHost && (originHost === forwardedHost || originHost === host));
  } catch {
    return false;
  }
}

function verifyAdminTokenValue(
  token: string
): {jti: string; exp: number; src: 'env' | 'claimed'} | null {
  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0) return null;
  const payloadB64 = token.slice(0, dotIdx);
  const sigB64 = token.slice(dotIdx + 1);
  if (!payloadB64 || !sigB64) return null;

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SIGNING_KEY)
    .update(payloadB64)
    .digest();
  const actualSig = Buffer.from(sigB64, 'base64url');
  if (expectedSig.length !== actualSig.length) return null;
  if (!crypto.timingSafeEqual(expectedSig, actualSig)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
      role?: string;
      src?: string;
      exp?: number;
      jti?: string;
    };
    if (parsed.role !== 'admin') return null;
    if (typeof parsed.exp !== 'number' || parsed.exp <= Date.now()) return null;
    if (typeof parsed.jti !== 'string' || !parsed.jti) return null;
    pruneRevokedTokens();
    if (revokedTokenIds.has(parsed.jti)) return null;
    const src = parsed.src === 'env' ? 'env' : 'claimed';
    return {jti: parsed.jti, exp: parsed.exp, src};
  } catch {
    return null;
  }
}

function verifyAdminRequest(
  req: Request
): {jti: string; exp: number; src: 'env' | 'claimed'; via: 'bearer' | 'cookie'} | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    const verified = verifyAdminTokenValue(token);
    if (verified) return {...verified, via: 'bearer'};
  }
  const cookieToken = parseCookieValue(req.headers.cookie, ADMIN_COOKIE_NAME);
  if (cookieToken) {
    const verified = verifyAdminTokenValue(cookieToken);
    if (verified) return {...verified, via: 'cookie'};
  }
  return null;
}

function checkLoginRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = loginAttempts.get(ip);
  if (!entry || entry.resetAt <= now) return true;
  return entry.count < 10;
}

function recordLoginFailure(ip: string): void {
  const now = Date.now();
  const windowMs = 15 * 60 * 1000;
  const entry = loginAttempts.get(ip);
  if (!entry || entry.resetAt <= now) {
    loginAttempts.set(ip, {count: 1, resetAt: now + windowMs});
  } else {
    entry.count += 1;
  }
}

function clearLoginFailures(ip: string): void {
  loginAttempts.delete(ip);
}

function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  const verified = verifyAdminRequest(req);
  if (!verified) {
    res.setHeader('Cache-Control', 'no-store');
    res.status(401).json({error: 'Admin sign-in required.'});
    return;
  }
  if (verified.via === 'cookie' && !isSameOriginOrCustomHeader(req)) {
    res.setHeader('Cache-Control', 'no-store');
    res.status(403).json({error: 'Cross-site request blocked.'});
    return;
  }
  next();
}

async function startServer() {
  const app = express();
  app.use(express.json());

  // Load persisted user/admin data without blocking the HTTP listener.
  loadCustomDmEntries();
  loadAdminAuthRecord();

  app.get('/health', (_req, res) => {
    res.status(200).json({status: 'ok'});
  });

  app.get('/ready', (_req, res) => {
    if (!store.ready) {
      res.status(503).json({status: 'loading', message: 'Dictionary data is not ready yet.'});
      return;
    }
    res.status(200).json({status: 'ready'});
  });

  app.get('/api/auth/status', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const state = getAuthState();
    const verified = verifyAdminRequest(req);
    res.json({
      configured: state.configured,
      needsSetup: state.needsSetup,
      authenticated: Boolean(verified),
      source: state.source,
    });
  });

  app.post('/api/auth/setup', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (getEnvAdminPasscode()) {
      res.status(409).json({error: 'Admin access is already configured via server secret.'});
      return;
    }
    if (adminAuthRecord) {
      res.status(409).json({error: 'Admin password has already been claimed.'});
      return;
    }
    const rawPasscode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
    if (rawPasscode.length < 8) {
      res.status(400).json({error: 'Choose a password with at least 8 characters.'});
      return;
    }
    if (rawPasscode.length > 128) {
      res.status(400).json({error: 'Password exceeds 128 characters.'});
      return;
    }
    try {
      const record = await hashPasscodeScrypt(rawPasscode);
      fs.mkdirSync(path.dirname(ADMIN_AUTH_FILE), {recursive: true});
      // Exclusive create guarantees atomic one-time claiming
      fs.writeFileSync(ADMIN_AUTH_FILE, JSON.stringify(record, null, 2), {
        flag: 'wx',
        mode: 0o600,
      });
      adminAuthRecord = record;
      const {token, expiresAt} = issueAdminToken('claimed');
      res.setHeader('Set-Cookie', buildAdminCookieHeader(token, Math.floor(SESSION_TTL_MS / 1000)));
      res.status(201).json({expiresAt, source: 'claimed'});
    } catch (err) {
      const code = (err as NodeJS.ErrnoException)?.code;
      if (code === 'EEXIST') {
        loadAdminAuthRecord();
        res.status(409).json({error: 'Admin password has already been claimed.'});
        return;
      }
      console.error('Failed to persist admin auth record:', err);
      res.status(500).json({error: 'Could not save admin password.'});
    }
  });

  app.post('/api/auth/login', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkLoginRateLimit(ip)) {
      res.status(429).json({error: 'Too many failed attempts. Try again later.'});
      return;
    }
    const state = getAuthState();
    if (!state.configured) {
      res.status(409).json({error: 'No admin password is set yet. Complete setup first.'});
      return;
    }
    const rawPasscode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
    if (!rawPasscode) {
      res.status(400).json({error: 'Enter the admin password.'});
      return;
    }
    const envPasscode = getEnvAdminPasscode();
    let ok = false;
    let source: 'env' | 'claimed' = 'claimed';
    if (envPasscode) {
      ok = verifyEnvPasscode(rawPasscode, envPasscode);
      source = 'env';
    } else if (adminAuthRecord) {
      ok = await verifyPasscodeScrypt(rawPasscode, adminAuthRecord);
      source = 'claimed';
    }
    if (!ok) {
      recordLoginFailure(ip);
      res.status(401).json({error: 'Invalid admin password.'});
      return;
    }
    clearLoginFailures(ip);
    const {token, expiresAt} = issueAdminToken(source);
    res.setHeader('Set-Cookie', buildAdminCookieHeader(token, Math.floor(SESSION_TTL_MS / 1000)));
    res.json({expiresAt, source});
  });

  app.post('/api/auth/logout', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const verified = verifyAdminRequest(req);
    if (verified?.via === 'cookie' && !isSameOriginOrCustomHeader(req)) {
      res.status(403).json({error: 'Cross-site request blocked.'});
      return;
    }
    if (verified) {
      revokedTokenIds.set(verified.jti, verified.exp);
    }
    res.setHeader('Set-Cookie', buildAdminCookieHeader('', 0));
    res.json({ok: true});
  });

  // Keep dictionary-dependent endpoints unavailable until the lexicon is loaded.
  // Auth endpoints above this middleware remain available during initialization.
  app.use('/api', (req, res, next) => {
    if (req.path.startsWith('/auth/')) {
      next();
      return;
    }
    if (!store.ready) {
      res.status(503).json({
        error: 'Dictionary data is still loading. Please retry shortly.',
        retryable: true,
      });
      return;
    }
    next();
  });

  app.get('/api/meta', (_req, res) => {
    const featured = FEATURED_WYLIE_TERMS.map((t) => {
      const rec = findRecordByWylie(t);
      if (!rec) return null;
      return toSearchHit(rec, 'all', 'exact');
    }).filter(Boolean);

    res.json({
      totalHeadwords: store.totalHeadwords,
      ryEntries: store.ryRawCount,
      ryHeadwords: store.ryHeadwordCount,
      iwEntries: store.iwRawCount,
      iwHeadwords: store.iwHeadwordCount,
      e84DictEntries: store.e84DictRawCount,
      e84DefEntries: store.e84DefsRawCount,
      e84SktEntries: store.e84SktRawCount,
      e84SynEntries: store.e84SynRawCount,
      e84Headwords: store.e84HeadwordCount,
      tcmEntries: store.tcmRawCount,
      tcmHeadwords: store.tcmHeadwordCount,
      verbEntries: store.verbRawCount,
      verbHeadwords: store.verbHeadwordCount,
      dmHeadwords: customDmEntries.size,
      sharedHeadwords: store.sharedHeadwordCount,
      letterCounts: store.letterCounts,
      featured,
    });
  });

  app.get('/api/custom-entries', (_req, res) => {
    const entries = Array.from(customDmEntries.values()).sort((a, b) =>
      a.wylieLower.localeCompare(b.wylieLower)
    );
    res.json({entries, total: entries.length});
  });

  app.post('/api/custom-entries', requireAdmin, (req, res) => {
    const rawWylie = typeof req.body?.wylie === 'string' ? req.body.wylie.trim() : '';
    const rawDef = typeof req.body?.definition === 'string' ? req.body.definition.trim() : '';

    if (!rawWylie) {
      res.status(400).json({error: 'Enter a Tibetan or Wylie term to save.'});
      return;
    }
    if (rawWylie.length > 240) {
      res.status(400).json({error: 'Term exceeds 240 characters.'});
      return;
    }
    if (!rawDef) {
      res.status(400).json({error: 'Enter a Dharmamitra definition before saving.'});
      return;
    }
    if (rawDef.length > 4000) {
      res.status(400).json({error: 'Definition exceeds 4,000 characters.'});
      return;
    }

    const wylie = cleanWylieKey(
      containsTibetan(rawWylie) ? toWylieFromInput(rawWylie, ewts) : rawWylie
    ).replace(/[/;,.:!?()[\]]+$/g, '').trim();

    if (!wylie) {
      res.status(400).json({error: 'Could not normalize term to Wylie.'});
      return;
    }

    // Strict check across ALL 4 built-in lexicons regardless of active scope filters
    const existingBuiltIn = findRecordByWylie(wylie);
    if (existingBuiltIn) {
      res.status(409).json({
        error: `"${existingBuiltIn.wylie}" already exists in the built-in dictionaries.`,
        existsInBuiltIn: true,
        wylie: existingBuiltIn.wylie,
      });
      return;
    }

    const wylieLower = wylie.toLowerCase();
    if (customDmEntries.has(wylieLower)) {
      res.status(409).json({
        error: `"${wylie}" is already saved under Dharmamitra.`,
        alreadySaved: true,
        wylie,
      });
      return;
    }

    const created: CustomDmEntry = {
      wylie,
      wylieLower,
      tibetan: toTibetan(wylie),
      letter: getLetterBucket(wylieLower),
      syllableCount: wylie.split(/\s+/).filter(Boolean).length || 1,
      definition: rawDef,
      preview: truncatePreview(rawDef, 135),
      createdAt: new Date().toISOString(),
    };

    customDmEntries.set(wylieLower, created);
    try {
      saveCustomDmEntries();
    } catch (err) {
      customDmEntries.delete(wylieLower);
      console.error('Failed to persist custom Dharmamitra entry:', err);
      res.status(500).json({error: 'Could not save entry to disk.'});
      return;
    }

    res.status(201).json({
      entry: created,
      dmHeadwords: customDmEntries.size,
    });
  });

  app.delete('/api/custom-entries', requireAdmin, (req, res) => {
    const rawWylie = String(req.query.wylie ?? '').trim();
    if (!rawWylie) {
      res.status(400).json({error: 'Missing wylie query parameter.'});
      return;
    }
    const queryWylie = containsTibetan(rawWylie) ? toWylieFromInput(rawWylie, ewts) : cleanWylieKey(rawWylie);
    const existing = findCustomDmEntry(queryWylie);
    if (!existing) {
      res.status(404).json({error: 'Dharmamitra entry not found.'});
      return;
    }
    customDmEntries.delete(existing.wylieLower);
    try {
      saveCustomDmEntries();
    } catch (err) {
      customDmEntries.set(existing.wylieLower, existing);
      console.error('Failed to delete custom Dharmamitra entry:', err);
      res.status(500).json({error: 'Could not update saved entries.'});
      return;
    }
    res.json({deleted: existing.wylie, dmHeadwords: customDmEntries.size});
  });

  app.get('/api/search', (req, res) => {
    const rawQ = String(req.query.q ?? '').trim();
    const mode = (String(req.query.mode ?? 'auto') as SearchMode) || 'auto';
    const dict = (String(req.query.dict ?? 'all') as DictFilter) || 'all';
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 40));
    const offset = Math.max(0, Number(req.query.offset) || 0);

    if (!rawQ) {
      res.json({
        query: '',
        normalizedQuery: '',
        detectedMode: 'wylie',
        total: 0,
        results: [],
      });
      return;
    }

    const isTibetan = containsTibetan(rawQ);
    const normalizedQuery = isTibetan ? toWylieFromInput(rawQ, ewts) : cleanWylieKey(rawQ);
    const queryLower = normalizedQuery.toLowerCase();

    if (mode === 'english' && !isTibetan) {
      const data = searchEnglish(queryLower, dict, limit, offset);
      res.json({
        query: rawQ,
        normalizedQuery,
        detectedMode: 'english',
        ...data,
      });
      return;
    }

    if (mode === 'wylie' || isTibetan) {
      const data = searchWylie(queryLower, dict, limit, offset);
      res.json({
        query: rawQ,
        normalizedQuery,
        detectedMode: isTibetan ? 'tibetan' : 'wylie',
        ...data,
      });
      return;
    }

    const wylieData = searchWylie(queryLower, dict, limit, offset);
    if (wylieData.total > 0) {
      const hasExactOrPrefix = wylieData.results.some(
        (r) => r.matchType === 'exact' || r.matchType === 'prefix'
      );
      if (hasExactOrPrefix) {
        res.json({
          query: rawQ,
          normalizedQuery,
          detectedMode: 'wylie',
          ...wylieData,
        });
        return;
      }
    }

    const englishData = searchEnglish(queryLower, dict, limit, offset);
    if (englishData.total > 0) {
      res.json({
        query: rawQ,
        normalizedQuery,
        detectedMode: 'english',
        ...englishData,
      });
      return;
    }

    res.json({
      query: rawQ,
      normalizedQuery,
      detectedMode: 'wylie',
      ...wylieData,
    });
  });

  app.get('/api/entry', (req, res) => {
    const rawWylie = String(req.query.wylie ?? '').trim();
    if (!rawWylie) {
      res.status(400).json({error: 'Missing wylie query parameter.'});
      return;
    }

    const queryWylie = containsTibetan(rawWylie) ? toWylieFromInput(rawWylie, ewts) : rawWylie;
    const rec = findRecordByWylie(queryWylie);
    if (!rec) {
      const dm = findCustomDmEntry(queryWylie);
      if (dm) {
        res.json({
          wylie: dm.wylie,
          tibetan: dm.tibetan,
          inRy: false,
          inIw: false,
          in84000: false,
          inTcm: false,
          inDm: true,
          inAll: false,
          ry: [],
          iw: [],
          tcm: [],
          dm: [dm.definition],
          dmCreatedAt: dm.createdAt,
          e84Entries: [],
          e84Sanskrit: [],
          e84Synonyms: [],
          syllableCount: dm.syllableCount,
          crossRefs: {},
          relatedCompounds: getRelatedCompounds(dm.wylie, 18),
          componentTerms: getComponentTerms(dm.wylie),
        });
        return;
      }
      res.status(404).json({
        error: 'Term not found in Rangjung Yeshe, Ives Waldo, 84000, Tshig Mdzod Chen Mo, or Dharmamitra.',
        wylie: queryWylie,
        tibetan: toTibetan(queryWylie),
      });
      return;
    }

    const e84Entries = get84000PrimaryEntries(rec).map(parse84000Entry);
    const e84Sanskrit = rec.e84Skt.map((s) => strip84000CategoryTag(s)).filter(Boolean);
    const e84SynonymsRaw = rec.e84Syn.join('\n');

    const crossRefTerms = extractCrossRefTerms([
      ...rec.ry,
      ...rec.iw,
      ...e84Entries.map((e) => e.text),
      e84SynonymsRaw,
      ...rec.verb,
    ]);
    const crossRefs: Record<
      string,
      {wylie: string; tibetan: string; exists: boolean; inAll: boolean}
    > = {};
    for (const term of crossRefTerms) {
      const target = findRecordByWylie(term);
      crossRefs[term] = {
        wylie: target ? target.wylie : term,
        tibetan: toTibetan(target ? target.wylie : term),
        exists: Boolean(target),
        inAll: Boolean(target?.inAll),
      };
    }

    const e84SynonymKeys = extractCrossRefTerms(rec.e84Syn);

    res.json({
      wylie: rec.wylie,
      tibetan: toTibetan(rec.wylie),
      inRy: rec.inRy,
      inIw: rec.inIw,
      in84000: rec.in84000,
      inTcm: rec.inTcm,
      inVerb: rec.inVerb,
      inAll: rec.inAll,
      ry: rec.ry,
      iw: rec.iw,
      tcm: rec.tcm.map(convertTcmToTibetan),
      verb: rec.verb,
      verbInfo: store.verbInfoByKey.get(rec.wylie) ?? [],
      e84Entries,
      e84Sanskrit,
      e84Synonyms: e84SynonymKeys.map((k) => {
        const target = findRecordByWylie(k);
        return {
          wylie: target ? target.wylie : k,
          tibetan: toTibetan(target ? target.wylie : k),
          exists: Boolean(target),
        };
      }),
      syllableCount: rec.syllableCount,
      crossRefs,
      relatedCompounds: getRelatedCompounds(rec.wylie, 18),
      componentTerms: getComponentTerms(rec.wylie),
    });
  });

  app.get('/api/browse', (req, res) => {
    const rawLetter = String(req.query.letter ?? 'a').trim();
    const isTibetanLetter = isTibetanAlphabetLetter(rawLetter);
    const letter = isTibetanLetter ? rawLetter : rawLetter.toLowerCase();
    const dict = (String(req.query.dict ?? 'all') as DictFilter) || 'all';
    const rawPrefix = String(req.query.prefix ?? '').trim();
    const prefixIsTibetan = containsTibetan(rawPrefix);
    const prefixLower = rawPrefix.toLowerCase();
    const prefixWylieLower = prefixIsTibetan
      ? toWylieFromInput(rawPrefix, ewts).toLowerCase()
      : prefixLower;
    const limit = Math.min(120, Math.max(1, Number(req.query.limit) || 48));
    const offset = Math.max(0, Number(req.query.offset) || 0);

    const getRecordTibetan = (rec: LexiconRecord): string => {
      if (rec.tibetan === undefined) {
        rec.tibetan = toTibetan(rec.wylie);
      }
      return rec.tibetan;
    };

    const matchesPrefix = (wylieLower: string, tibetan: string): boolean => {
      if (!rawPrefix) return true;
      if (prefixIsTibetan) {
        return (
          tibetan.startsWith(rawPrefix) ||
          (Boolean(prefixWylieLower) && wylieLower.startsWith(prefixWylieLower))
        );
      }
      return wylieLower.startsWith(prefixLower);
    };

    const bucket: LexiconRecord[] = isTibetanLetter
      ? (TIBETAN_LETTER_TO_WYLIE_BUCKETS[letter] ?? []).flatMap(
          (b) => store.letterBuckets.get(b) ?? []
        )
      : store.letterBuckets.get(letter) ?? [];

    const builtInHits =
      dict === 'dm'
        ? []
        : bucket
            .filter((rec) => {
              if (!matchesDictFilter(rec, dict)) return false;
              if (isTibetanLetter) {
                const tib = getRecordTibetan(rec);
                if (!tib.startsWith(letter)) return false;
                return matchesPrefix(rec.wylieLower, tib);
              }
              if (rawPrefix) {
                const tib = prefixIsTibetan ? getRecordTibetan(rec) : '';
                return matchesPrefix(rec.wylieLower, tib);
              }
              return true;
            })
            .map((rec) => toSearchHit(rec, dict, 'exact'));

    let combined: SearchHit[] = builtInHits;
    if (isTibetanLetter && combined.length > 1) {
      combined.sort((a, b) =>
        a.tibetan < b.tibetan
          ? -1
          : a.tibetan > b.tibetan
          ? 1
          : a.wylie.toLowerCase().localeCompare(b.wylie.toLowerCase())
      );
    }

    if (dict === 'all' || dict === 'dm') {
      const dmHits = Array.from(customDmEntries.values())
        .filter((dm) => {
          if (isTibetanLetter) {
            if (!dm.tibetan.startsWith(letter)) return false;
          } else if (dm.letter !== letter) {
            return false;
          }
          return matchesPrefix(dm.wylieLower, dm.tibetan);
        })
        .map((dm) => customDmToSearchHit(dm, 'exact'));
      if (dmHits.length > 0) {
        combined = [...builtInHits, ...dmHits].sort((a, b) =>
          isTibetanLetter
            ? a.tibetan < b.tibetan
              ? -1
              : a.tibetan > b.tibetan
              ? 1
              : a.wylie.toLowerCase().localeCompare(b.wylie.toLowerCase())
            : a.wylie.toLowerCase().localeCompare(b.wylie.toLowerCase())
        );
      }
    }

    res.json({
      letter,
      dict,
      total: combined.length,
      offset,
      limit,
      results: combined.slice(offset, offset + limit),
    });
  });

  app.get('/api/analyze', (req, res) => {
    const text = String(req.query.text ?? '').trim();
    if (!text) {
      res.json({
        original: '',
        normalizedWylie: '',
        fullTibetan: '',
        isTibetanInput: false,
        exactMatch: null,
        segments: [],
      });
      return;
    }
    if (text.length > 2000) {
      res.status(400).json({error: 'Input text exceeds 2,000 characters.'});
      return;
    }
    const sources = parseActiveDicts(String(req.query.dicts ?? ''));
    const requestedSegmenter =
      req.query.segmenter === 'actib' || (!req.query.segmenter && process.env.ACTIB_SEGMENTER === '1')
        ? 'actib'
        : 'dp';
    res.json(analyzePhrase(text, sources, requestedSegmenter));
  });

  app.post('/api/explain', async (req, res) => {
    const rawText = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
    const rawContext = typeof req.body?.context === 'string' ? req.body.context.trim() : '';

    if (!rawText) {
      res.status(400).json({error: 'Enter a Tibetan or Wylie passage to explain.'});
      return;
    }
    if (rawText.length > 1500) {
      res.status(400).json({error: 'Passage exceeds the 1,500-character limit.'});
      return;
    }
    if (CJK_SCRIPT_REGEX.test(rawText) && !containsTibetan(rawText)) {
      res.status(400).json({
        error: 'Only Tibetan Unicode or Wylie input is supported for English Explained mode.',
      });
      return;
    }

    const isTibetan = containsTibetan(rawText);
    const tibetanText = isTibetan ? rawText : toTibetan(rawText);
    const wylieText = isTibetan ? toWylieFromInput(rawText, ewts) : cleanWylieKey(rawText);

    if (!tibetanText) {
      res.status(400).json({error: 'Could not interpret the passage as Tibetan or Wylie.'});
      return;
    }

    const safeContext = rawContext ? rawContext.slice(0, 600) : '';
    const cacheKey = `${tibetanText}||${safeContext}`;
    const cached = explainCache.get(cacheKey);
    if (cached) {
      res.json({...cached, cached: true});
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 25000);
    try {
      const upstream = await fetch(DHARMAMITRA_TRANSLATE_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          input_tibetan: tibetanText,
          input_chinese: '',
          input_pali: '',
          input_sanskrit: '',
          focus: 'tibetan',
          target_language: 'english',
          context: safeContext,
          style_instruction: EXPLAIN_STYLE_INSTRUCTION,
        }),
        signal: controller.signal,
      });

      if (upstream.status === 429) {
        res.status(429).json({
          error:
            'Dharmamitra’s public rate limit was reached (about 10 requests/minute). Please wait a moment and try again.',
        });
        return;
      }
      if (!upstream.ok) {
        res.status(502).json({
          error: `Dharmamitra explanation service returned status ${upstream.status}.`,
        });
        return;
      }

      const data = (await upstream.json()) as {translation?: string};
      const rawTranslation = typeof data?.translation === 'string' ? data.translation : '';
      if (!rawTranslation.trim()) {
        res.status(502).json({error: 'Dharmamitra returned an empty explanation.'});
        return;
      }

      const cleaned = sanitizeExplainOutput(rawTranslation);
      const {translation, explanation} = splitExplainSections(cleaned);
      const payload = {
        tibetan: tibetanText,
        wylie: wylieText,
        translation,
        explanation,
        rawText: cleaned,
        source: 'dharmamitra' as const,
        cached: false,
      };

      if (explainCache.size >= 80) {
        const oldestKey = explainCache.keys().next().value;
        if (oldestKey !== undefined) explainCache.delete(oldestKey);
      }
      explainCache.set(cacheKey, payload);
      res.json(payload);
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        res.status(504).json({error: 'The explanation request timed out. Please try again.'});
        return;
      }
      res.status(502).json({error: 'Could not reach Dharmamitra’s public explanation service.'});
    } finally {
      clearTimeout(timer);
    }
  });

  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(__dirname, 'dist');

  if (isProd && fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (req, res) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({error: 'API route not found.'});
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const {createServer: createViteServer} = await import('vite');
    const vite = await createViteServer({
      server: {middlewareMode: true},
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const PORT = Number(process.env.PORT) || 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Tsig Dzöd server listening on 0.0.0.0:${PORT}`);
  });

  // Dictionary downloads and indexing happen after the server is accepting
  // connections, so Cloud Run's startup probe is not held hostage by upstreams.
  void loadLexicon()
    .then(() => {
      console.log('Dictionary initialization completed.');
    })
    .catch((err) => {
      console.error('Dictionary initialization failed; API remains in not-ready state:', err);
    });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
