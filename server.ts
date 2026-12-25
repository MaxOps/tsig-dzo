import express from 'express';
import fs from 'fs';
import path from 'path';
import {fileURLToPath} from 'url';
import {EwtsConverter} from 'tibetan-ewts-converter';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATA_DIR = path.resolve(__dirname, 'data');
const RY_FILE = path.join(DATA_DIR, '02-RangjungYeshe');
const IW_FILE = path.join(DATA_DIR, '08-IvesWaldo');

const RY_SOURCE_URL =
  'https://raw.githubusercontent.com/christiansteinert/tibetan-dictionary/master/_input/dictionaries/public/02-RangjungYeshe';
const IW_SOURCE_URL =
  'https://raw.githubusercontent.com/christiansteinert/tibetan-dictionary/master/_input/dictionaries/public/08-IvesWaldo';

type DictKey = 'ry' | 'iw';
type DictFilter = 'all' | 'ry' | 'iw' | 'shared';
type SearchMode = 'auto' | 'wylie' | 'english';

interface LexiconRecord {
  wylie: string;
  wylieLower: string;
  ry: string[];
  iw: string[];
  ryLower: string;
  iwLower: string;
  inRy: boolean;
  inIw: boolean;
  inBoth: boolean;
  syllableCount: number;
}

interface SearchHit {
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

interface AnalysisSegment {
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

const ewts = new EwtsConverter();
const unicodeCache = new Map<string, string>();

const TIBETAN_REGEX = /[\u0F00-\u0FFF]/;
const CROSS_REF_REGEX = /\{([^}]+)\}/g;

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
  'rten cing \'brel bar \'byung ba',
  'tshad med bzhi',
  'chos dbyings',
];

function cleanWylieKey(raw: string): string {
  return raw
    .trim()
    .replace(/\uFEFF/g, '')
    .replace(/\s+/g, ' ')
    .replace(/[/_]+$/g, '')
    .trim();
}

function normalizeForLookup(raw: string): string {
  return cleanWylieKey(raw)
    .replace(/^\/+\s*/, '')
    .replace(/^\*|\*$/g, '')
    .replace(/[;,.:]+$/g, '')
    .trim();
}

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
  if (unicodeCache.size < 60000) {
    unicodeCache.set(key, result);
  }
  return result;
}

function toWylieFromInput(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return '';
  if (TIBETAN_REGEX.test(trimmed)) {
    try {
      return cleanWylieKey(ewts.to_ewts(trimmed).replace(/\//g, ' ').replace(/\s+/g, ' '));
    } catch {
      return trimmed;
    }
  }
  return cleanWylieKey(trimmed);
}

function cleanDefinition(raw: string): string {
  return raw
    .replace(/\\n/g, '\n')
    .replace(/\r/g, '')
    .replace(/\s+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function truncatePreview(text: string, maxLen = 135): string {
  const flat = text
    .replace(/\{([^}]+)\}/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
  if (flat.length <= maxLen) return flat;
  const sliced = flat.slice(0, maxLen);
  const lastSpace = sliced.lastIndexOf(' ');
  return (lastSpace > 80 ? sliced.slice(0, lastSpace) : sliced).trimEnd() + '…';
}

function matchesDictFilter(rec: LexiconRecord, dict: DictFilter): boolean {
  if (dict === 'ry') return rec.inRy;
  if (dict === 'iw') return rec.inIw;
  if (dict === 'shared') return rec.inBoth;
  return true;
}

function extractCrossRefTerms(definitions: string[]): string[] {
  const found = new Set<string>();
  for (const def of definitions) {
    CROSS_REF_REGEX.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = CROSS_REF_REGEX.exec(def)) !== null) {
      const cleaned = normalizeForLookup(m[1]);
      if (cleaned && cleaned.length <= 80 && !cleaned.includes('http')) {
        found.add(cleaned);
      }
    }
  }
  return Array.from(found);
}

function getLetterBucket(wylieLower: string): string {
  if (!wylieLower) return 'other';
  const ch = wylieLower[0];
  if (ch === "'" || ch === '’' || ch === '`') return "'";
  if (ch >= 'a' && ch <= 'z') return ch;
  return 'other';
}

async function ensureDictionaryFile(filePath: string, url: string, label: string): Promise<void> {
  if (fs.existsSync(filePath) && fs.statSync(filePath).size > 100000) {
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
  ryHeadwordCount: number;
  iwHeadwordCount: number;
  sharedHeadwordCount: number;
  totalHeadwords: number;
  byKey: Map<string, LexiconRecord>;
  byLower: Map<string, string[]>;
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
  ryHeadwordCount: 0,
  iwHeadwordCount: 0,
  sharedHeadwordCount: 0,
  totalHeadwords: 0,
  byKey: new Map(),
  byLower: new Map(),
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
        ryLower: '',
        iwLower: '',
        inRy: false,
        inIw: false,
        inBoth: false,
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

    const bucket = dict === 'ry' ? rec.ry : rec.iw;
    if (!bucket.includes(def)) {
      bucket.push(def);
    }
    if (dict === 'ry') {
      rec.inRy = true;
    } else {
      rec.inIw = true;
    }
  }

  return rawCount;
}

async function loadLexicon(): Promise<void> {
  const t0 = Date.now();
  await ensureDictionaryFile(RY_FILE, RY_SOURCE_URL, 'Rangjung Yeshe');
  await ensureDictionaryFile(IW_FILE, IW_SOURCE_URL, 'Ives Waldo');

  store.ryRawCount = ingestFile(RY_FILE, 'ry');
  store.iwRawCount = ingestFile(IW_FILE, 'iw');

  const records = Array.from(store.byKey.values());
  let ryHeadwords = 0;
  let iwHeadwords = 0;
  let sharedHeadwords = 0;

  for (const rec of records) {
    rec.inBoth = rec.inRy && rec.inIw;
    if (rec.inRy) {
      ryHeadwords++;
      rec.ryLower = rec.ry.join('\n').toLowerCase();
    }
    if (rec.inIw) {
      iwHeadwords++;
      rec.iwLower = rec.iw.join('\n').toLowerCase();
    }
    if (rec.inBoth) {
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

  // Sort records alphabetically by lowercased Wylie for binary-search prefix queries
  records.sort((a, b) => {
    if (a.wylieLower < b.wylieLower) return -1;
    if (a.wylieLower > b.wylieLower) return 1;
    return a.wylie < b.wylie ? -1 : a.wylie > b.wylie ? 1 : 0;
  });

  store.allRecords = records;
  store.sortedLowerKeys = records.map((r) => r.wylieLower);
  store.sortedKeyToRecord = records;
  store.ryHeadwordCount = ryHeadwords;
  store.iwHeadwordCount = iwHeadwords;
  store.sharedHeadwordCount = sharedHeadwords;
  store.totalHeadwords = records.length;

  for (const [letter, bucket] of store.letterBuckets.entries()) {
    bucket.sort((a, b) => a.wylieLower.localeCompare(b.wylieLower));
    store.letterCounts[letter] = bucket.length;
  }

  store.ready = true;
  console.log(
    `Lexicon ready in ${Date.now() - t0}ms — ${store.totalHeadwords.toLocaleString()} unique headwords (${store.ryRawCount.toLocaleString()} RY + ${store.iwRawCount.toLocaleString()} IW entries, ${store.sharedHeadwordCount.toLocaleString()} shared).`
  );
}

function findRecordByWylie(rawWylie: string): LexiconRecord | null {
  const cleaned = cleanWylieKey(rawWylie);
  if (!cleaned) return null;
  const exact = store.byKey.get(cleaned);
  if (exact) return exact;

  const lowerMatches = store.byLower.get(cleaned.toLowerCase());
  if (lowerMatches && lowerMatches.length > 0) {
    // Prefer entry present in both dictionaries if multiple case variants exist
    const sorted = lowerMatches
      .map((k) => store.byKey.get(k)!)
      .filter(Boolean)
      .sort((a, b) => Number(b.inBoth) - Number(a.inBoth));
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
  const preferRy = dict === 'ry' || (dict !== 'iw' && rec.inRy);
  const previewSource: 'ry' | 'iw' = preferRy ? 'ry' : 'iw';
  const rawPreview = previewSource === 'ry' ? rec.ry[0] ?? '' : rec.iw[0] ?? '';
  return {
    wylie: rec.wylie,
    tibetan: toTibetan(rec.wylie),
    inRy: rec.inRy,
    inIw: rec.inIw,
    inBoth: rec.inBoth,
    ryCount: rec.ry.length,
    iwCount: rec.iw.length,
    preview: truncatePreview(rawPreview),
    previewSource,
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

  // 1. Exact (case-insensitive)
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

  // 2. Prefix via binary search
  const startIdx = lowerBound(store.sortedLowerKeys, queryLower);
  const MAX_PREFIX_COLLECT = 600;
  for (let i = startIdx; i < store.sortedLowerKeys.length && prefixHits.length < MAX_PREFIX_COLLECT; i++) {
    const keyLower = store.sortedLowerKeys[i];
    if (!keyLower.startsWith(queryLower)) break;
    const rec = store.sortedKeyToRecord[i];
    if (!matchesDictFilter(rec, dict) || seen.has(rec.wylie)) continue;
    seen.add(rec.wylie);
    prefixHits.push(rec);
  }

  prefixHits.sort((a, b) => {
    if (a.syllableCount !== b.syllableCount) return a.syllableCount - b.syllableCount;
    if (a.inBoth !== b.inBoth) return Number(b.inBoth) - Number(a.inBoth);
    return a.wylieLower.length - b.wylieLower.length;
  });

  // 3. Substring if very few results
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
      if (a.inBoth !== b.inBoth) return Number(b.inBoth) - Number(a.inBoth);
      if (a.syllableCount !== b.syllableCount) return a.syllableCount - b.syllableCount;
      return a.wylieLower.length - b.wylieLower.length;
    });
  }

  const combined: SearchHit[] = [];
  for (const r of exactHits) combined.push(toSearchHit(r, dict, 'exact'));
  for (const r of prefixHits) combined.push(toSearchHit(r, dict, 'prefix'));
  for (const r of subHits) combined.push(toSearchHit(r, dict, 'substring'));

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
  const scored: Array<{rec: LexiconRecord; score: number}> = [];
  const wordRegex = new RegExp(`\\b${escapeRegExp(queryLower)}\\b`, 'i');
  const MAX_SCAN_MATCHES = 800;

  for (let i = 0; i < store.allRecords.length; i++) {
    const rec = store.allRecords[i];
    if (!matchesDictFilter(rec, dict)) continue;

    const ryText = dict === 'iw' ? '' : rec.ryLower;
    const iwText = dict === 'ry' ? '' : rec.iwLower;

    const inRy = ryText.includes(queryLower);
    const inIw = iwText.includes(queryLower);
    if (!inRy && !inIw) continue;

    let score = 0;
    if (inRy && inIw) score += 40;
    if (rec.inBoth) score += 15;

    const target = inRy ? ryText : iwText;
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

    // Prefer concise, crisp core equivalents
    const shortestDef = Math.min(
      inRy ? rec.ry[0]?.length ?? 999 : 999,
      inIw ? rec.iw[0]?.length ?? 999 : 999
    );
    score += Math.max(0, 30 - Math.floor(shortestDef / 15));
    score -= Math.min(20, rec.syllableCount * 2);

    scored.push({rec, score});
    if (scored.length >= MAX_SCAN_MATCHES && score > 70) {
      // Keep scanning but avoid runaway arrays on ultra-common words
    }
    if (scored.length >= 2500) break;
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.rec.wylieLower.length - b.rec.wylieLower.length;
  });

  const sliced = scored.slice(offset, offset + limit).map(({rec}) => toSearchHit(rec, dict, 'definition'));
  return {
    total: scored.length,
    results: sliced,
  };
}

function getRelatedCompounds(wylie: string, limit = 18): SearchHit[] {
  const prefix = wylie.toLowerCase() + ' ';
  const startIdx = lowerBound(store.sortedLowerKeys, prefix);
  const candidates: LexiconRecord[] = [];
  for (let i = startIdx; i < store.sortedLowerKeys.length && candidates.length < 180; i++) {
    const keyLower = store.sortedLowerKeys[i];
    if (!keyLower.startsWith(prefix)) break;
    candidates.push(store.sortedKeyToRecord[i]);
  }
  candidates.sort((a, b) => {
    if (a.syllableCount !== b.syllableCount) return a.syllableCount - b.syllableCount;
    if (a.inBoth !== b.inBoth) return Number(b.inBoth) - Number(a.inBoth);
    return a.wylieLower.length - b.wylieLower.length;
  });
  return candidates.slice(0, limit).map((r) => toSearchHit(r, 'all', 'prefix'));
}

function getComponentTerms(wylie: string): Array<{wylie: string; tibetan: string; inBoth: boolean; preview: string}> {
  const syllables = wylie.split(' ').filter(Boolean);
  if (syllables.length <= 1) return [];
  const seen = new Set<string>([wylie.toLowerCase()]);
  const components: Array<{wylie: string; tibetan: string; inBoth: boolean; preview: string}> = [];

  for (let len = Math.min(syllables.length - 1, 3); len >= 1; len--) {
    for (let start = 0; start + len <= syllables.length; start++) {
      const phrase = syllables.slice(start, start + len).join(' ');
      if (seen.has(phrase.toLowerCase())) continue;
      const rec = findRecordByWylie(phrase);
      if (rec) {
        seen.add(phrase.toLowerCase());
        const raw = rec.ry[0] ?? rec.iw[0] ?? '';
        components.push({
          wylie: rec.wylie,
          tibetan: toTibetan(rec.wylie),
          inBoth: rec.inBoth,
          preview: truncatePreview(raw, 85),
        });
      }
      if (components.length >= 12) return components;
    }
  }
  return components;
}

function analyzePhrase(inputText: string): {
  original: string;
  normalizedWylie: string;
  fullTibetan: string;
  isTibetanInput: boolean;
  segments: AnalysisSegment[];
} {
  const isTibetanInput = TIBETAN_REGEX.test(inputText);
  const fullWylie = isTibetanInput
    ? ewts.to_ewts(inputText).replace(/\u0F0B/g, ' ').replace(/\s+/g, ' ').trim()
    : inputText.trim().replace(/\s+/g, ' ');

  // Split into clauses by shad / punctuation so compounds never cross clause boundaries
  const clauseParts = fullWylie.split(/(\/\/|\/|[;,.:!?()[\]]+)/);
  const segments: AnalysisSegment[] = [];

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
        inBoth: false,
        ryPreview: '',
        iwPreview: '',
      });
      continue;
    }

    const syllables = trimmedPart.split(/\s+/).filter(Boolean);
    let idx = 0;
    while (idx < syllables.length) {
      let matchedRec: LexiconRecord | null = null;
      let matchedLen = 0;
      const maxLookahead = Math.min(7, syllables.length - idx);

      for (let len = maxLookahead; len >= 1; len--) {
        const candidate = syllables.slice(idx, idx + len).join(' ');
        const rec = findRecordByWylie(candidate);
        if (rec) {
          matchedRec = rec;
          matchedLen = len;
          break;
        }
      }

      if (matchedRec) {
        const wylieText = syllables.slice(idx, idx + matchedLen).join(' ');
        segments.push({
          text: wylieText,
          wylie: matchedRec.wylie,
          tibetan: toTibetan(matchedRec.wylie),
          isPunctuation: false,
          found: true,
          inRy: matchedRec.inRy,
          inIw: matchedRec.inIw,
          inBoth: matchedRec.inBoth,
          ryPreview: matchedRec.ry[0] ? truncatePreview(matchedRec.ry[0], 95) : '',
          iwPreview: matchedRec.iw[0] ? truncatePreview(matchedRec.iw[0], 95) : '',
        });
        idx += matchedLen;
      } else {
        const single = syllables[idx];
        segments.push({
          text: single,
          wylie: single,
          tibetan: toTibetan(single),
          isPunctuation: false,
          found: false,
          inRy: false,
          inIw: false,
          inBoth: false,
          ryPreview: '',
          iwPreview: '',
        });
        idx += 1;
      }
    }
  }

  return {
    original: inputText,
    normalizedWylie: fullWylie,
    fullTibetan: isTibetanInput ? inputText : toTibetan(fullWylie),
    isTibetanInput,
    segments,
  };
}

async function startServer() {
  const app = express();
  app.use(express.json());

  await loadLexicon();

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
      sharedHeadwords: store.sharedHeadwordCount,
      ryOnlyHeadwords: store.ryHeadwordCount - store.sharedHeadwordCount,
      iwOnlyHeadwords: store.iwHeadwordCount - store.sharedHeadwordCount,
      letterCounts: store.letterCounts,
      featured,
    });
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

    const isTibetan = TIBETAN_REGEX.test(rawQ);
    const normalizedQuery = isTibetan ? toWylieFromInput(rawQ) : cleanWylieKey(rawQ);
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

    // Auto mode: prioritize Wylie matches when query looks Tibetan/Wylie,
    // fall back to or combine with English definition matches if Wylie yields few hits.
    const wylieData = searchWylie(queryLower, dict, limit, offset);
    if (wylieData.total > 0) {
      const hasExactOrPrefix = wylieData.results.some(
        (r) => r.matchType === 'exact' || r.matchType === 'prefix'
      );
      if (hasExactOrPrefix) {
        // Also check whether English has strong matches so user knows they can toggle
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

    const queryWylie = TIBETAN_REGEX.test(rawWylie) ? toWylieFromInput(rawWylie) : rawWylie;
    const rec = findRecordByWylie(queryWylie);
    if (!rec) {
      res.status(404).json({
        error: 'Term not found in Rangjung Yeshe or Ives Waldo.',
        wylie: queryWylie,
        tibetan: toTibetan(queryWylie),
      });
      return;
    }

    const crossRefTerms = extractCrossRefTerms([...rec.ry, ...rec.iw]);
    const crossRefs: Record<string, {wylie: string; tibetan: string; exists: boolean; inBoth: boolean}> = {};
    for (const term of crossRefTerms) {
      const target = findRecordByWylie(term);
      crossRefs[term] = {
        wylie: target ? target.wylie : term,
        tibetan: toTibetan(target ? target.wylie : term),
        exists: Boolean(target),
        inBoth: Boolean(target?.inBoth),
      };
    }

    res.json({
      wylie: rec.wylie,
      tibetan: toTibetan(rec.wylie),
      inRy: rec.inRy,
      inIw: rec.inIw,
      inBoth: rec.inBoth,
      ry: rec.ry,
      iw: rec.iw,
      syllableCount: rec.syllableCount,
      crossRefs,
      relatedCompounds: getRelatedCompounds(rec.wylie, 18),
      componentTerms: getComponentTerms(rec.wylie),
    });
  });

  app.get('/api/browse', (req, res) => {
    const letter = String(req.query.letter ?? 'a').toLowerCase();
    const dict = (String(req.query.dict ?? 'all') as DictFilter) || 'all';
    const prefix = String(req.query.prefix ?? '').trim().toLowerCase();
    const limit = Math.min(120, Math.max(1, Number(req.query.limit) || 48));
    const offset = Math.max(0, Number(req.query.offset) || 0);

    const bucket = store.letterBuckets.get(letter) ?? [];
    const filtered = bucket.filter((rec) => {
      if (!matchesDictFilter(rec, dict)) return false;
      if (prefix && !rec.wylieLower.startsWith(prefix)) return false;
      return true;
    });

    const page = filtered.slice(offset, offset + limit).map((rec) => toSearchHit(rec, dict, 'exact'));
    res.json({
      letter,
      dict,
      total: filtered.length,
      offset,
      limit,
      results: page,
    });
  });

  app.get('/api/random', (req, res) => {
    const dict = (String(req.query.dict ?? 'shared') as DictFilter) || 'shared';
    let pool: string[] = store.sharedKeys;
    if (dict === 'all') {
      const idx = Math.floor(Math.random() * store.allRecords.length);
      const rec = store.allRecords[idx];
      res.json({wylie: rec.wylie, tibetan: toTibetan(rec.wylie)});
      return;
    }
    if (dict === 'ry') {
      const ryRecords = store.allRecords.filter((r) => r.inRy);
      const rec = ryRecords[Math.floor(Math.random() * ryRecords.length)];
      res.json({wylie: rec.wylie, tibetan: toTibetan(rec.wylie)});
      return;
    }
    if (dict === 'iw') {
      const iwRecords = store.allRecords.filter((r) => r.inIw);
      const rec = iwRecords[Math.floor(Math.random() * iwRecords.length)];
      res.json({wylie: rec.wylie, tibetan: toTibetan(rec.wylie)});
      return;
    }

    // Prefer rich shared entries with moderate length for discovery
    for (let attempt = 0; attempt < 25; attempt++) {
      const key = pool[Math.floor(Math.random() * pool.length)];
      const rec = store.byKey.get(key);
      if (rec && rec.syllableCount <= 4 && (rec.ry[0]?.length ?? 0) >= 20) {
        res.json({wylie: rec.wylie, tibetan: toTibetan(rec.wylie)});
        return;
      }
    }
    const fallback = pool[Math.floor(Math.random() * pool.length)];
    res.json({wylie: fallback, tibetan: toTibetan(fallback)});
  });

  app.get('/api/analyze', (req, res) => {
    const text = String(req.query.text ?? '').trim();
    if (!text) {
      res.json({
        original: '',
        normalizedWylie: '',
        fullTibetan: '',
        isTibetanInput: false,
        segments: [],
      });
      return;
    }
    if (text.length > 2000) {
      res.status(400).json({error: 'Input text exceeds 2,000 characters.'});
      return;
    }
    res.json(analyzePhrase(text));
  });

  // Frontend serving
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
    console.log(`Tsig Dzöd server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
