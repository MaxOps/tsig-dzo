import {EwtsConverter} from 'tibetan-ewts-converter';
import {LEXICON_META} from './meta';
import type {
  AnalysisSegment,
  DictFilter,
  E84Entry,
  MorphologyTag,
  SearchHit,
  SearchMode,
  SegmentVerbInfo,
  VerbInfo,
} from '../src/types';
import {
  ANALYZE_MAX_LOOKAHEAD,
  annotateClauseSyntax,
  getFusedCandidates,
  getStandaloneMorphology,
  segmentClauseDP,
  type DpMatchInfo,
} from '../src/lib/tibetanAnalysis';
import {applyTibetanGrammarRules} from '../src/lib/tibetanGrammar';
import {applyActibGrammarRules, segmentClauseActib} from '../src/lib/actibRules';
import {formatVerbinatorPreview} from '../src/lib/verbinator';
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
} from '../src/lib/lookup';

// Minimal Cloudflare Worker binding types so tsc --noEmit passes without extra packages
interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  all<T = Record<string, unknown>>(): Promise<{results: T[]}>;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  run(): Promise<unknown>;
}

interface D1Database {
  prepare(query: string): D1PreparedStatement;
}

interface Fetcher {
  fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response>;
}

export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  ADMIN_PASSCODE?: string;
  SESSION_SECRET?: string;
}

interface DbCustomEntry {
  wylie: string;
  wylie_lower: string;
  tibetan: string;
  letter: string;
  syllable_count: number;
  source: string;
  definition: string;
  preview: string;
  created_at: string;
}

interface DbEntrySummary {
  wylie: string;
  tibetan: string;
  syllable_count: number;
  in_ry: number;
  in_iw: number;
  in_84000: number;
  in_tcm: number;
  in_verb: number;
  in_all: number;
  source_count: number;
  preview_ry: string;
  preview_iw: string;
  preview_84000: string;
  preview_tcm: string;
  preview_verb: string;
  ry_count: number;
  iw_count: number;
  e84_count: number;
  tcm_count: number;
  verb_count: number;
  verb_stem_json: string;
}

interface DbEntryFull extends DbEntrySummary {
  ry_json: string;
  iw_json: string;
  e84_entries_json: string;
  e84_skt_json: string;
  e84_syn_json: string;
  tcm_json: string;
  verb_json: string;
  verb_info_json: string;
}

const SUMMARY_COLS =
  'e.wylie, e.tibetan, e.syllable_count, e.in_ry, e.in_iw, e.in_84000, e.in_tcm, e.in_verb, e.in_all, e.source_count, e.preview_ry, e.preview_iw, e.preview_84000, e.preview_tcm, e.preview_verb, e.ry_count, e.iw_count, e.e84_count, e.tcm_count, e.verb_count, e.verb_stem_json';

const FULL_COLS =
  `${SUMMARY_COLS}, e.ry_json, e.iw_json, e.e84_entries_json, e.e84_skt_json, e.e84_syn_json, e.tcm_json, e.verb_json, e.verb_info_json`;

const ewts = new EwtsConverter();
const CACHE_LONG = {'Cache-Control': 'public, max-age=86400'};
const CACHE_SHORT = {'Cache-Control': 'public, max-age=3600'};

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

function jsonResponse(data: unknown, status = 200, extraHeaders?: Record<string, string>): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...extraHeaders,
    },
  });
}

function toTibetan(wylie: string): string {
  try {
    return ewts.to_unicode(wylie).replace(/་$/g, '').trim();
  } catch {
    return '';
  }
}

function dictWhereClause(dict: DictFilter, alias = 'e'): string {
  if (dict === 'dm') return '1 = 0';
  if (dict === 'ry') return `${alias}.in_ry = 1`;
  if (dict === 'iw') return `${alias}.in_iw = 1`;
  if (dict === '84000') return `${alias}.in_84000 = 1`;
  if (dict === 'tcm') return `${alias}.in_tcm = 1`;
  if (dict === 'verb') return `${alias}.in_verb = 1`;
  if (dict === 'shared') return `${alias}.in_all = 1`;
  return '1 = 1';
}

function truncateDmPreview(raw: string, maxLen = 135): string {
  const flat = raw.replace(/\s+/g, ' ').trim();
  if (flat.length <= maxLen) return flat;
  const sliced = flat.slice(0, maxLen);
  const lastSpace = sliced.lastIndexOf(' ');
  return (lastSpace > maxLen * 0.55 ? sliced.slice(0, lastSpace) : sliced).trimEnd() + '…';
}

let customTableEnsured = false;

async function ensureCustomEntriesTable(db: D1Database): Promise<void> {
  if (customTableEnsured) return;
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS custom_entries (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        wylie TEXT NOT NULL UNIQUE,
        wylie_lower TEXT NOT NULL UNIQUE,
        tibetan TEXT NOT NULL,
        letter TEXT NOT NULL,
        syllable_count INTEGER NOT NULL,
        source TEXT NOT NULL DEFAULT 'dharmamitra',
        definition TEXT NOT NULL,
        preview TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`
    )
    .run();
  await db
    .prepare(
      'CREATE INDEX IF NOT EXISTS idx_custom_entries_wylie_lower ON custom_entries(wylie_lower)'
    )
    .run();
  await db
    .prepare(
      'CREATE INDEX IF NOT EXISTS idx_custom_entries_letter_wylie ON custom_entries(letter, wylie_lower)'
    )
    .run();
  customTableEnsured = true;
}

function customRowToSearchHit(
  row: DbCustomEntry,
  matchType: SearchHit['matchType']
): SearchHit {
  return {
    wylie: row.wylie,
    tibetan: row.tibetan,
    inRy: false,
    inIw: false,
    in84000: false,
    inTcm: false,
    inVerb: false,
    inDm: true,
    inAll: false,
    ryCount: 0,
    iwCount: 0,
    e84Count: 0,
    tcmCount: 0,
    dmCount: 1,
    preview: row.preview,
    previewSource: 'dm',
    matchType,
  };
}

async function fetchCustomByWylieLowerBatch(
  db: D1Database,
  keysLower: string[]
): Promise<Map<string, DbCustomEntry>> {
  const resultMap = new Map<string, DbCustomEntry>();
  if (keysLower.length === 0) return resultMap;
  const unique = Array.from(new Set(keysLower.map((k) => k.toLowerCase())));
  const CHUNK = 80;
  try {
    for (let i = 0; i < unique.length; i += CHUNK) {
      const slice = unique.slice(i, i + CHUNK);
      const placeholders = slice.map(() => '?').join(',');
      const {results} = await db
        .prepare(
          `SELECT wylie, wylie_lower, tibetan, letter, syllable_count, source, definition, preview, created_at
           FROM custom_entries WHERE wylie_lower IN (${placeholders})`
        )
        .bind(...slice)
        .all<DbCustomEntry>();
      for (const row of results) {
        resultMap.set(row.wylie_lower, row);
      }
    }
  } catch {
    // Table may not exist yet before first write
  }
  return resultMap;
}

async function getCustomEntryCount(db: D1Database): Promise<number> {
  try {
    const row = await db
      .prepare('SELECT COUNT(*) AS total FROM custom_entries')
      .first<{total: number}>();
    return Number(row?.total ?? 0);
  } catch {
    return 0;
  }
}

function rowToSearchHit(
  row: DbEntrySummary,
  dict: DictFilter,
  matchType: SearchHit['matchType']
): SearchHit {
  const inRy = row.in_ry === 1;
  const inIw = row.in_iw === 1;
  const in84000 = row.in_84000 === 1;
  const inTcm = row.in_tcm === 1;
  const inVerb = row.in_verb === 1;
  let previewSource: 'ry' | 'iw' | '84000' | 'tcm' | 'verb' = 'ry';
  let preview = row.preview_ry;

  if (dict === 'iw' && inIw) {
    previewSource = 'iw';
    preview = row.preview_iw;
  } else if (dict === '84000' && in84000) {
    previewSource = '84000';
    preview = row.preview_84000;
  } else if (dict === 'tcm' && inTcm) {
    previewSource = 'tcm';
    preview = row.preview_tcm;
  } else if (dict === 'verb' && inVerb) {
    previewSource = 'verb';
    preview = row.preview_verb;
  } else if (!inRy) {
    if (inIw) {
      previewSource = 'iw';
      preview = row.preview_iw;
    } else if (in84000) {
      previewSource = '84000';
      preview = row.preview_84000;
    } else if (inTcm) {
      previewSource = 'tcm';
      preview = row.preview_tcm;
    } else {
      previewSource = 'verb';
      preview = row.preview_verb;
    }
  }

  return {
    wylie: row.wylie,
    tibetan: row.tibetan,
    inRy,
    inIw,
    in84000,
    inTcm,
    inVerb,
    inAll: row.in_all === 1,
    ryCount: row.ry_count,
    iwCount: row.iw_count,
    e84Count: row.e84_count,
    tcmCount: row.tcm_count,
    verbCount: row.verb_count,
    preview,
    previewSource,
    matchType,
  };
}

function buildFtsQuery(rawQuery: string, dict: DictFilter): string | null {
  const tokens = rawQuery
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s'-]/gu, ' ')
    .split(/\s+/)
    .map((t) => t.replace(/"/g, '').trim())
    .filter((t) => t.length > 0);
  if (tokens.length === 0) return null;

  const phrase = tokens.map((t) => `"${t}"`).join(' ');
  if (dict === 'ry') return `{ry_text}: (${phrase})`;
  if (dict === 'iw') return `{iw_text}: (${phrase})`;
  if (dict === '84000') return `{e84_text}: (${phrase})`;
  if (dict === 'verb') return `{verb_text}: (${phrase})`;
  return `{ry_text iw_text e84_text verb_text}: (${phrase})`;
}

async function fetchByWylieLowerBatch(
  db: D1Database,
  keysLower: string[]
): Promise<Map<string, DbEntrySummary>> {
  const resultMap = new Map<string, DbEntrySummary>();
  if (keysLower.length === 0) return resultMap;

  const unique = Array.from(new Set(keysLower.map((k) => k.toLowerCase())));
  const CHUNK = 80; // Safely below SQLite's bind parameter limit on D1

  for (let i = 0; i < unique.length; i += CHUNK) {
    const slice = unique.slice(i, i + CHUNK);
    const placeholders = slice.map(() => '?').join(',');
    const {results} = await db
      .prepare(
        `SELECT ${SUMMARY_COLS} FROM entries e WHERE e.wylie_lower IN (${placeholders}) ORDER BY e.source_count DESC`
      )
      .bind(...slice)
      .all<DbEntrySummary>();

    for (const row of results) {
      const key = row.wylie.toLowerCase();
      const existing = resultMap.get(key);
      if (!existing || row.source_count > existing.source_count) {
        resultMap.set(key, row);
      }
    }
  }

  return resultMap;
}

async function searchWylie(
  db: D1Database,
  queryLower: string,
  dict: DictFilter,
  limit: number,
  offset: number
): Promise<{results: SearchHit[]; total: number}> {
  const upperBound = queryLower + '\uffff';
  let combined: SearchHit[] = [];
  if (dict !== 'dm') {
    const dictClause = dictWhereClause(dict, 'e');
    const {results: prefixRows} = await db
      .prepare(
        `SELECT ${SUMMARY_COLS}
         FROM entries e
         WHERE e.wylie_lower >= ? AND e.wylie_lower < ? AND ${dictClause}
         ORDER BY (e.wylie_lower = ?) DESC, e.syllable_count ASC, e.source_count DESC, LENGTH(e.wylie_lower) ASC
         LIMIT 250`
      )
      .bind(queryLower, upperBound, queryLower)
      .all<DbEntrySummary>();

    combined = prefixRows.map((row) =>
      rowToSearchHit(row, dict, row.wylie.toLowerCase() === queryLower ? 'exact' : 'prefix')
    );

    // Fall back to substring match only when prefix hits are sparse
    if (combined.length < 25 && queryLower.length >= 2) {
      const seen = new Set(combined.map((r) => r.wylie));
      const {results: subRows} = await db
        .prepare(
          `SELECT ${SUMMARY_COLS}
           FROM entries e
           WHERE INSTR(e.wylie_lower, ?) > 0 AND ${dictClause}
           ORDER BY e.source_count DESC, e.syllable_count ASC, LENGTH(e.wylie_lower) ASC
           LIMIT 80`
        )
        .bind(queryLower)
        .all<DbEntrySummary>();

      for (const row of subRows) {
        if (!seen.has(row.wylie)) {
          seen.add(row.wylie);
          combined.push(rowToSearchHit(row, dict, 'substring'));
        }
      }
    }
  }

  if (dict === 'all' || dict === 'dm') {
    try {
      const seen = new Set(combined.map((r) => r.wylie.toLowerCase()));
      const {results: dmPrefix} = await db
        .prepare(
          `SELECT wylie, wylie_lower, tibetan, letter, syllable_count, source, definition, preview, created_at
           FROM custom_entries
           WHERE wylie_lower >= ? AND wylie_lower < ?
           ORDER BY (wylie_lower = ?) DESC, wylie_lower ASC
           LIMIT 80`
        )
        .bind(queryLower, upperBound, queryLower)
        .all<DbCustomEntry>();
      const dmExactHits: SearchHit[] = [];
      const dmPrefixHits: SearchHit[] = [];
      for (const row of dmPrefix) {
        if (seen.has(row.wylie_lower)) continue;
        seen.add(row.wylie_lower);
        if (row.wylie_lower === queryLower) {
          dmExactHits.push(customRowToSearchHit(row, 'exact'));
        } else {
          dmPrefixHits.push(customRowToSearchHit(row, 'prefix'));
        }
      }
      let dmSubHits: SearchHit[] = [];
      if (queryLower.length >= 2 && (dict === 'dm' || combined.length < 25)) {
        const {results: dmSub} = await db
          .prepare(
            `SELECT wylie, wylie_lower, tibetan, letter, syllable_count, source, definition, preview, created_at
             FROM custom_entries
             WHERE INSTR(wylie_lower, ?) > 0
             ORDER BY wylie_lower ASC
             LIMIT 40`
          )
          .bind(queryLower)
          .all<DbCustomEntry>();
        for (const row of dmSub) {
          if (seen.has(row.wylie_lower)) continue;
          seen.add(row.wylie_lower);
          dmSubHits.push(customRowToSearchHit(row, 'substring'));
        }
      }
      const firstNonExactIdx = combined.findIndex((h) => h.matchType !== 'exact');
      const insertAt = firstNonExactIdx === -1 ? combined.length : firstNonExactIdx;
      combined.splice(insertAt, 0, ...dmExactHits);
      combined.push(...dmPrefixHits, ...dmSubHits);
    } catch {
      // custom_entries may not exist yet
    }
  }

  return {
    total: combined.length,
    results: combined.slice(offset, offset + limit),
  };
}

async function searchEnglish(
  db: D1Database,
  rawQuery: string,
  dict: DictFilter,
  limit: number,
  offset: number
): Promise<{results: SearchHit[]; total: number}> {
  // Tshig Mdzod Chen Mo is Tibetan-only and excluded from English FTS5 search
  if (dict === 'tcm') return {total: 0, results: []};
  const queryLower = rawQuery.toLowerCase().trim();

  if (dict === 'dm') {
    try {
      const {results: dmRows} = await db
        .prepare(
          `SELECT wylie, wylie_lower, tibetan, letter, syllable_count, source, definition, preview, created_at
           FROM custom_entries
           WHERE INSTR(LOWER(definition), ?) > 0 OR INSTR(wylie_lower, ?) > 0
           ORDER BY wylie_lower ASC
           LIMIT 100`
        )
        .bind(queryLower, queryLower)
        .all<DbCustomEntry>();
      const hits = dmRows.map((r) => customRowToSearchHit(r, 'definition'));
      return {total: hits.length, results: hits.slice(offset, offset + limit)};
    } catch {
      return {total: 0, results: []};
    }
  }

  const ftsQuery = buildFtsQuery(rawQuery, dict);
  if (!ftsQuery) return {total: 0, results: []};

  const dictClause = dictWhereClause(dict, 'e');

  const {results} = await db
    .prepare(
      `      SELECT ${SUMMARY_COLS}, bm25(entries_fts, 0.0, 2.0, 1.5, 1.8, 2.0) AS rank
       FROM entries_fts
       JOIN entries e ON e.id = entries_fts.rowid
       WHERE entries_fts MATCH ? AND ${dictClause}
       ORDER BY rank ASC, e.source_count DESC, e.syllable_count ASC
       LIMIT 300`
    )
    .bind(ftsQuery)
    .all<DbEntrySummary & {rank: number}>();

  // Lightweight re-ranking so exact leading gloss equivalents float to the top
  const scored = results.map((row) => {
    const hit = rowToSearchHit(row, dict, 'definition');
    const previewLower = hit.preview.toLowerCase();
    const firstSense = previewLower.split(/[;\n,()]/)[0]?.trim() ?? '';
    const firstToken = firstSense.split(/[\s/]+/)[0]?.trim() ?? '';

    let boost = 0;
    if (previewLower === queryLower || firstSense === queryLower) boost += 80;
    else if (
      previewLower.startsWith(queryLower + ';') ||
      previewLower.startsWith(queryLower + ',') ||
      previewLower.startsWith(queryLower + '/') ||
      previewLower.startsWith(queryLower + ' ') ||
      firstToken === queryLower
    ) {
      boost += 45;
    }
    boost += row.source_count * 6;
    boost -= Math.min(18, row.syllable_count * 2);
    boost += Math.max(-20, -row.rank * 2);
    return {hit, boost};
  });

  scored.sort((a, b) => b.boost - a.boost);
  const sliced = scored.slice(offset, offset + limit).map((s) => s.hit);
  let total = scored.length;

  if (dict === 'all') {
    try {
      const {results: dmRows} = await db
        .prepare(
          `SELECT wylie, wylie_lower, tibetan, letter, syllable_count, source, definition, preview, created_at
           FROM custom_entries
           WHERE INSTR(LOWER(definition), ?) > 0 OR INSTR(wylie_lower, ?) > 0
           ORDER BY wylie_lower ASC
           LIMIT 40`
        )
        .bind(queryLower, queryLower)
        .all<DbCustomEntry>();
      if (dmRows.length > 0) {
        total += dmRows.length;
        const existing = new Set(sliced.map((h) => h.wylie.toLowerCase()));
        for (const r of dmRows) {
          if (!existing.has(r.wylie_lower) && sliced.length < limit) {
            sliced.push(customRowToSearchHit(r, 'definition'));
          }
        }
      }
    } catch {
      // custom_entries may not exist yet
    }
  }

  return {
    total,
    results: sliced,
  };
}

function rowInSources(row: DbEntrySummary, sources: Set<LexiconSource>): boolean {
  return (
    (sources.has('ry') && row.in_ry === 1) ||
    (sources.has('iw') && row.in_iw === 1) ||
    (sources.has('84000') && row.in_84000 === 1) ||
    (sources.has('tcm') && row.in_tcm === 1) ||
    (sources.has('verb') && row.in_verb === 1)
  );
}

async function handleAnalyze(
  db: D1Database,
  inputText: string,
  sources: Set<LexiconSource>,
  segmenter: 'dp' | 'actib' = 'dp'
): Promise<{
  original: string;
  normalizedWylie: string;
  fullTibetan: string;
  isTibetanInput: boolean;
  exactMatch: AnalysisSegment | null;
  segments: AnalysisSegment[];
  alternativeHeadwords: AnalysisSegment[];
  segmenter: 'dp' | 'actib';
}> {
  const isTibetanInput = containsTibetan(inputText);
  const fullWylie = isTibetanInput
    ? ewts.to_ewts(inputText).replace(/\u0F0B/g, ' ').replace(/_+/g, ' ').replace(/\s+/g, ' ').trim()
    : inputText.trim().replace(/_+/g, ' ').replace(/\s+/g, ' ');

  const clauseParts = fullWylie.split(/(\/\/|\/|[;,.:!?()[\]]+)/);

  const addWithFused = (set: Set<string>, candidate: string) => {
    set.add(candidate.toLowerCase());
    for (const fused of getFusedCandidates(candidate)) {
      set.add(fused.stem.toLowerCase());
    }
  };

  // Collect exact phrase, full clauses (>8 syllables), and every 1..8 syllable candidate (+ fused stems) for ONE batched D1 lookup
  const allCandidates = new Set<string>();
  const fullNoShad = fullWylie.replace(/^[\s/]+|[\s/]+$/g, '').replace(/\s+/g, ' ').trim();
  const fullStripped = fullWylie.replace(/[/;,.:!?()[\]]+/g, ' ').replace(/\s+/g, ' ').trim();
  const exactCandidates = Array.from(new Set([fullNoShad, fullStripped].filter(Boolean)));
  for (const cand of exactCandidates) {
    addWithFused(allCandidates, cand);
  }

  for (const part of clauseParts) {
    const trimmed = part?.trim();
    if (!trimmed || /^(\/\/|\/|[;,.:!?()[\]]+)$/.test(trimmed)) continue;
    const syllables = trimmed.split(/\s+/).filter(Boolean);
    if (syllables.length > ANALYZE_MAX_LOOKAHEAD) {
      addWithFused(allCandidates, syllables.join(' '));
    }
    for (let i = 0; i < syllables.length; i++) {
      const maxLen = Math.min(ANALYZE_MAX_LOOKAHEAD, syllables.length - i);
      for (let len = maxLen; len >= 1; len--) {
        addWithFused(allCandidates, syllables.slice(i, i + len).join(' '));
      }
    }
  }

  const candArray = Array.from(allCandidates);
  const [foundMap, customMap] = await Promise.all([
    fetchByWylieLowerBatch(db, candArray),
    sources.has('dm')
      ? fetchCustomByWylieLowerBatch(db, candArray)
      : Promise.resolve(new Map<string, DbCustomEntry>()),
  ]);

  const toMatchedSegment = (
    matchedRow: DbEntrySummary,
    surfaceText: string,
    opts?: {fusedSuffix?: string; morphology?: MorphologyTag}
  ): AnalysisSegment => {
    const showRy = sources.has('ry') && matchedRow.in_ry === 1;
    const showIw = sources.has('iw') && matchedRow.in_iw === 1;
    const show84 = sources.has('84000') && matchedRow.in_84000 === 1;
    const showTcm = sources.has('tcm') && matchedRow.in_tcm === 1;
    const showVerb = sources.has('verb') && matchedRow.in_verb === 1;
    const morph =
      opts?.morphology ??
      (matchedRow.syllable_count === 1 ? getStandaloneMorphology(matchedRow.wylie) : undefined);
    const stemVerbInfo =
      showVerb && matchedRow.syllable_count === 1
        ? (JSON.parse(matchedRow.verb_stem_json) as SegmentVerbInfo | null)
        : null;

    return {
      text: surfaceText,
      wylie: matchedRow.wylie,
      tibetan: matchedRow.tibetan,
      isPunctuation: false,
      found: true,
      inRy: showRy,
      inIw: showIw,
      in84000: show84,
      inTcm: showTcm,
      inVerb: showVerb,
      inDm: false,
      inAll: matchedRow.in_all === 1,
      ryPreview: showRy ? matchedRow.preview_ry : '',
      iwPreview: showIw ? matchedRow.preview_iw : '',
      e84Preview: show84 ? matchedRow.preview_84000 : '',
      tcmPreview: showTcm ? matchedRow.preview_tcm : '',
      verbPreview: showVerb ? matchedRow.preview_verb : '',
      dmPreview: '',
      ...(opts?.fusedSuffix ? {surfaceText, fusedSuffix: opts.fusedSuffix} : {}),
      ...(matchedRow.syllable_count >= 2 ? {isCompound: true} : {}),
      ...(show84 ? {isDomainTerm: true} : {}),
      ...(stemVerbInfo ? {verbInfo: stemVerbInfo} : {}),
      ...(morph ? {morphology: morph} : {}),
    };
  };

  const toDmMatchedSegment = (
    dm: DbCustomEntry,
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
    dmPreview: truncateDmPreview(dm.definition, 95),
    ...(opts?.fusedSuffix ? {surfaceText, fusedSuffix: opts.fusedSuffix} : {}),
    ...(dm.syllable_count >= 2 ? {isCompound: true} : {}),
    ...(opts?.morphology ? {morphology: opts.morphology} : {}),
  });

  type SegmentPayload =
    | {kind: 'row'; row: DbEntrySummary}
    | {kind: 'dm'; dm: DbCustomEntry};

  const extractPrimary84000Category = (entriesJson: string): string | undefined => {
    try {
      const entries = JSON.parse(entriesJson || '[]') as E84Entry[];
      let firstCat: string | undefined;
      let hasTermCat = false;
      for (const ent of entries) {
        if (!ent?.category) continue;
        if (!firstCat) firstCat = ent.category;
        if (ent.category === 'term') {
          hasTermCat = true;
          break;
        }
      }
      return hasTermCat ? 'term' : firstCat;
    } catch {
      return undefined;
    }
  };

  // Pre-fetch 84000 category only for 84000-only candidates so DP can soft-demote
  // proper names (<person>/<place>/<text>) without inflating SUMMARY_COLS.
  const e84OnlyCategoryMap = new Map<string, string>();
  if (sources.has('84000')) {
    const e84OnlyKeys: string[] = [];
    for (const [key, row] of foundMap.entries()) {
      if (row.in_84000 === 1 && row.source_count === 1) {
        e84OnlyKeys.push(key);
      }
    }
    if (e84OnlyKeys.length > 0) {
      try {
        const CHUNK = 80;
        for (let i = 0; i < e84OnlyKeys.length; i += CHUNK) {
          const slice = e84OnlyKeys.slice(i, i + CHUNK);
          const placeholders = slice.map(() => '?').join(',');
          const {results} = await db
            .prepare(
              `SELECT wylie_lower, e84_entries_json FROM entries WHERE wylie_lower IN (${placeholders})`
            )
            .bind(...slice)
            .all<{wylie_lower: string; e84_entries_json: string}>();
          for (const r of results) {
            const category = extractPrimary84000Category(r.e84_entries_json);
            if (category) e84OnlyCategoryMap.set(r.wylie_lower, category);
          }
        }
      } catch {
        // Non-fatal: DP falls back without category demotion
      }
    }
  }

  const lookupForDp = (candidate: string): DpMatchInfo<SegmentPayload> | null => {
    const candLower = candidate.toLowerCase();
    const row = foundMap.get(candLower);
    if (row && rowInSources(row, sources)) {
      const domainCategory = e84OnlyCategoryMap.get(candLower);
      return {
        payload: {kind: 'row', row},
        matchedWylie: row.wylie,
        sourceCount: row.source_count,
        in84000: sources.has('84000') && row.in_84000 === 1,
        hasSanskritOrCategory: sources.has('84000') && row.e84_count > 0,
        ...(domainCategory ? {domainCategory} : {}),
        isVerb: sources.has('verb') && row.in_verb === 1,
      };
    }
    const dm = customMap.get(candLower);
    if (dm) {
      return {
        payload: {kind: 'dm', dm},
        matchedWylie: dm.wylie,
        sourceCount: 1,
        in84000: false,
        hasSanskritOrCategory: false,
      };
    }
    return null;
  };

  let exactMatch: AnalysisSegment | null = null;
  for (const cand of exactCandidates) {
    const hit = lookupForDp(cand);
    if (hit) {
      exactMatch =
        hit.payload.kind === 'row'
          ? toMatchedSegment(hit.payload.row, cand)
          : toDmMatchedSegment(hit.payload.dm, cand);
      break;
    }
    for (const fused of getFusedCandidates(cand)) {
      const stemHit = lookupForDp(fused.stem);
      if (stemHit) {
        exactMatch =
          stemHit.payload.kind === 'row'
            ? toMatchedSegment(stemHit.payload.row, cand, {
                fusedSuffix: fused.suffix,
                morphology: fused.morphology,
              })
            : toDmMatchedSegment(stemHit.payload.dm, cand, {
                fusedSuffix: fused.suffix,
                morphology: fused.morphology,
              });
        break;
      }
    }
    if (exactMatch) break;
  }

  const segments: AnalysisSegment[] = [];
  const alternativeHeadwords: AnalysisSegment[] = [];
  const seenAlternativeHeadwords = new Set<string>();

  for (const part of clauseParts) {
    const trimmed = part?.trim();
    if (!trimmed) continue;

    if (/^(\/\/|\/|[;,.:!?()[\]]+)$/.test(trimmed)) {
      segments.push({
        text: trimmed,
        wylie: trimmed,
        tibetan: trimmed === '//' ? '༎' : trimmed === '/' ? '།' : trimmed,
        isPunctuation: true,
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
      });
      continue;
    }

    const syllables = trimmed.split(/\s+/).filter(Boolean);
    const choices = segmenter === 'actib'
      ? segmentClauseActib(syllables, lookupForDp, ANALYZE_MAX_LOOKAHEAD)
      : segmentClauseDP(syllables, lookupForDp, ANALYZE_MAX_LOOKAHEAD);
    const choicesByStart = new Map(choices.map((choice) => [choice.start, choice]));
    for (let start = 0; start < syllables.length; start++) {
      for (let len = 2; len <= Math.min(ANALYZE_MAX_LOOKAHEAD, syllables.length - start); len++) {
        const end = start + len;
        if (choicesByStart.get(start)?.end === end) continue;

        const phrase = syllables.slice(start, end).join(' ');
        const phraseKey = phrase.toLowerCase();
        if (seenAlternativeHeadwords.has(phraseKey)) continue;
        const phraseHit = lookupForDp(phrase);
        if (!phraseHit) continue;
        seenAlternativeHeadwords.add(phraseKey);
        alternativeHeadwords.push(
          phraseHit.payload.kind === 'row'
            ? toMatchedSegment(phraseHit.payload.row, phrase)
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
          choice.match.payload.kind === 'row'
            ? toMatchedSegment(choice.match.payload.row, choice.surfaceText, opts)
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

  // Enrich winning 84000 segments with primary category & Sanskrit in one tiny batched lookup
  if (sources.has('84000')) {
    const domainTargets: AnalysisSegment[] = [
      ...(exactMatch && exactMatch.in84000 ? [exactMatch] : []),
      ...segments.filter((s) => s.found && s.in84000),
    ];
    const domainKeys = Array.from(new Set(domainTargets.map((s) => s.wylie.toLowerCase())));
    if (domainKeys.length > 0) {
      try {
        const metaMap = new Map<string, {category?: string; sanskrit?: string}>();
        const CHUNK = 80;
        for (let i = 0; i < domainKeys.length; i += CHUNK) {
          const slice = domainKeys.slice(i, i + CHUNK);
          const placeholders = slice.map(() => '?').join(',');
          const {results} = await db
            .prepare(
              `SELECT wylie_lower, e84_entries_json, e84_skt_json FROM entries WHERE wylie_lower IN (${placeholders})`
            )
            .bind(...slice)
            .all<{wylie_lower: string; e84_entries_json: string; e84_skt_json: string}>();
          for (const r of results) {
            const category = extractPrimary84000Category(r.e84_entries_json);
            let sanskrit: string | undefined;
            try {
              const skt = JSON.parse(r.e84_skt_json || '[]') as string[];
              if (skt[0]?.trim()) sanskrit = skt[0].trim();
            } catch {
              // ignore malformed JSON
            }
            if (category || sanskrit) {
              metaMap.set(r.wylie_lower, {category, sanskrit});
            }
          }
        }
        for (const seg of domainTargets) {
          const meta = metaMap.get(seg.wylie.toLowerCase());
          if (!meta) continue;
          if (meta.category) seg.domainCategory = meta.category;
          if (meta.sanskrit) seg.sanskrit = meta.sanskrit;
        }
      } catch {
        // Non-fatal: segments remain valid without optional enrichment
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

const ADMIN_SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const PBKDF2_ITERATIONS = 100_000;

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function hexToBytes(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToBytes(input: string): Uint8Array {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(input.length / 4) * 4, '=');
  const binary = atob(padded);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function timingSafeEqualBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

async function sha256Bytes(value: string): Promise<Uint8Array> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return new Uint8Array(buf);
}

async function derivePbkdf2Hex(passcode: string, salt: Uint8Array): Promise<string> {
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(passcode),
    {name: 'PBKDF2'},
    false,
    ['deriveBits']
  );
  const saltCopy = new Uint8Array(salt.byteLength);
  saltCopy.set(salt);
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltCopy,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  return bytesToHex(new Uint8Array(bits));
}

async function ensureAdminConfigTable(db: D1Database): Promise<void> {
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS admin_config (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`
    )
    .run();
}

async function getAdminConfigValue(db: D1Database, key: string): Promise<string | null> {
  try {
    const row = await db
      .prepare('SELECT value FROM admin_config WHERE key = ? LIMIT 1')
      .bind(key)
      .first<{value: string}>();
    return row?.value ?? null;
  } catch {
    return null;
  }
}

async function getWorkerSigningKey(env: Env): Promise<CryptoKey> {
  let rawKey: Uint8Array;
  const envSecret = env.SESSION_SECRET?.trim();
  if (envSecret) {
    rawKey = new TextEncoder().encode(envSecret);
  } else {
    await ensureAdminConfigTable(env.DB);
    let storedHex = await getAdminConfigValue(env.DB, 'session_secret');
    if (!storedHex) {
      const generated = new Uint8Array(32);
      crypto.getRandomValues(generated);
      const candidateHex = bytesToHex(generated);
      await env.DB.prepare(
        `INSERT OR IGNORE INTO admin_config (key, value, updated_at) VALUES ('session_secret', ?, ?)`
      )
        .bind(candidateHex, new Date().toISOString())
        .run();
      storedHex = (await getAdminConfigValue(env.DB, 'session_secret')) || candidateHex;
    }
    rawKey = hexToBytes(storedHex);
  }
  const keyCopy = new Uint8Array(rawKey.byteLength);
  keyCopy.set(rawKey);
  return crypto.subtle.importKey('raw', keyCopy, {name: 'HMAC', hash: 'SHA-256'}, false, [
    'sign',
    'verify',
  ]);
}

async function getSessionEpoch(db: D1Database): Promise<number> {
  const val = await getAdminConfigValue(db, 'session_epoch');
  const parsed = Number(val);
  return Number.isFinite(parsed) && parsed >= 0 ? Math.floor(parsed) : 0;
}

async function bumpSessionEpoch(db: D1Database): Promise<void> {
  await ensureAdminConfigTable(db);
  const nextEpoch = (await getSessionEpoch(db)) + 1;
  await db
    .prepare(
      `INSERT INTO admin_config (key, value, updated_at) VALUES ('session_epoch', ?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
    )
    .bind(String(nextEpoch), new Date().toISOString())
    .run();
}

async function getWorkerAuthState(env: Env): Promise<{
  configured: boolean;
  needsSetup: boolean;
  source: 'env' | 'claimed' | 'none';
  storedHashJson: string | null;
}> {
  const envPasscode = env.ADMIN_PASSCODE?.trim() || '';
  if (envPasscode) {
    return {configured: true, needsSetup: false, source: 'env', storedHashJson: null};
  }
  const storedHashJson = await getAdminConfigValue(env.DB, 'admin_hash');
  if (storedHashJson) {
    return {configured: true, needsSetup: false, source: 'claimed', storedHashJson};
  }
  return {configured: false, needsSetup: true, source: 'none', storedHashJson: null};
}

async function issueWorkerAdminToken(
  env: Env,
  source: 'env' | 'claimed'
): Promise<{token: string; expiresAt: number}> {
  const key = await getWorkerSigningKey(env);
  const epoch = await getSessionEpoch(env.DB);
  const expiresAt = Date.now() + ADMIN_SESSION_TTL_MS;
  const payload = {role: 'admin', src: source, exp: expiresAt, epoch};
  const payloadB64 = bytesToBase64Url(new TextEncoder().encode(JSON.stringify(payload)));
  const sigBuf = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payloadB64));
  const sigB64 = bytesToBase64Url(new Uint8Array(sigBuf));
  return {token: `${payloadB64}.${sigB64}`, expiresAt};
}

const ADMIN_COOKIE_NAME = 'tsig_admin_session';

function parseCookieValue(cookieHeader: string | null, name: string): string | null {
  if (!cookieHeader) return null;
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const eqIdx = part.indexOf('=');
    if (eqIdx <= 0) continue;
    if (part.slice(0, eqIdx).trim() !== name) continue;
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

function isSameOriginOrCustomHeader(request: Request): boolean {
  if (request.headers.get('X-Requested-With')) return true;
  const origin = request.headers.get('Origin');
  if (!origin) return false;
  try {
    const originHost = new URL(origin).host.toLowerCase();
    const forwardedHost = (request.headers.get('X-Forwarded-Host') ?? '')
      .split(',')[0]
      .trim()
      .toLowerCase();
    const host = (request.headers.get('Host') ?? '').trim().toLowerCase();
    return Boolean(originHost && (originHost === forwardedHost || originHost === host));
  } catch {
    return false;
  }
}

async function verifyWorkerAdminTokenValue(token: string, env: Env): Promise<boolean> {
  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0) return false;
  const payloadB64 = token.slice(0, dotIdx);
  const sigB64 = token.slice(dotIdx + 1);
  if (!payloadB64 || !sigB64) return false;

  try {
    const key = await getWorkerSigningKey(env);
    const sigBytes = base64UrlToBytes(sigB64);
    const sigCopy = new Uint8Array(sigBytes.byteLength);
    sigCopy.set(sigBytes);
    const ok = await crypto.subtle.verify(
      'HMAC',
      key,
      sigCopy,
      new TextEncoder().encode(payloadB64)
    );
    if (!ok) return false;
    const payload = JSON.parse(new TextDecoder().decode(base64UrlToBytes(payloadB64))) as {
      role?: string;
      exp?: number;
      epoch?: number;
    };
    if (payload.role !== 'admin') return false;
    if (typeof payload.exp !== 'number' || payload.exp <= Date.now()) return false;
    const currentEpoch = await getSessionEpoch(env.DB);
    if (payload.epoch !== currentEpoch) return false;
    return true;
  } catch {
    return false;
  }
}

async function verifyWorkerAdminRequest(
  request: Request,
  env: Env
): Promise<'bearer' | 'cookie' | null> {
  const authHeader = request.headers.get('Authorization');
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (await verifyWorkerAdminTokenValue(token, env)) return 'bearer';
  }
  const cookieToken = parseCookieValue(request.headers.get('Cookie'), ADMIN_COOKIE_NAME);
  if (cookieToken && (await verifyWorkerAdminTokenValue(cookieToken, env))) return 'cookie';
  return null;
}

async function authorizeWorkerMutation(request: Request, env: Env): Promise<Response | null> {
  const via = await verifyWorkerAdminRequest(request, env);
  if (!via) {
    return jsonResponse({error: 'Admin sign-in required.'}, 401, {
      'Cache-Control': 'no-store',
    });
  }
  if (via === 'cookie' && !isSameOriginOrCustomHeader(request)) {
    return jsonResponse({error: 'Cross-site request blocked.'}, 403, {
      'Cache-Control': 'no-store',
    });
  }
  return null;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const {pathname, searchParams} = url;

    if (!pathname.startsWith('/api/')) {
      return env.ASSETS.fetch(request);
    }

    try {
      if (pathname === '/api/auth/status' && request.method === 'GET') {
        const state = await getWorkerAuthState(env);
        const via = await verifyWorkerAdminRequest(request, env);
        return jsonResponse(
          {
            configured: state.configured,
            needsSetup: state.needsSetup,
            authenticated: Boolean(via),
            source: state.source,
          },
          200,
          {'Cache-Control': 'no-store'}
        );
      }

      if (pathname === '/api/auth/setup' && request.method === 'POST') {
        if (env.ADMIN_PASSCODE?.trim()) {
          return jsonResponse(
            {error: 'Admin access is already configured via server secret.'},
            409,
            {'Cache-Control': 'no-store'}
          );
        }
        let body: {passcode?: unknown} = {};
        try {
          body = (await request.json()) as {passcode?: unknown};
        } catch {
          return jsonResponse({error: 'Invalid JSON request body.'}, 400, {
            'Cache-Control': 'no-store',
          });
        }
        const rawPasscode = typeof body.passcode === 'string' ? body.passcode.trim() : '';
        if (rawPasscode.length < 8) {
          return jsonResponse({error: 'Choose a password with at least 8 characters.'}, 400, {
            'Cache-Control': 'no-store',
          });
        }
        if (rawPasscode.length > 128) {
          return jsonResponse({error: 'Password exceeds 128 characters.'}, 400, {
            'Cache-Control': 'no-store',
          });
        }
        await ensureAdminConfigTable(env.DB);
        const salt = new Uint8Array(16);
        crypto.getRandomValues(salt);
        const hashHex = await derivePbkdf2Hex(rawPasscode, salt);
        const recordJson = JSON.stringify({
          algorithm: 'pbkdf2-sha256',
          iterations: PBKDF2_ITERATIONS,
          salt: bytesToHex(salt),
          hash: hashHex,
          createdAt: new Date().toISOString(),
        });
        const result = (await env.DB.prepare(
          `INSERT OR IGNORE INTO admin_config (key, value, updated_at) VALUES ('admin_hash', ?, ?)`
        )
          .bind(recordJson, new Date().toISOString())
          .run()) as {meta?: {changes?: number}};
        if (!result?.meta?.changes) {
          return jsonResponse({error: 'Admin password has already been claimed.'}, 409, {
            'Cache-Control': 'no-store',
          });
        }
        const {token, expiresAt} = await issueWorkerAdminToken(env, 'claimed');
        return jsonResponse({expiresAt, source: 'claimed'}, 201, {
          'Cache-Control': 'no-store',
          'Set-Cookie': buildAdminCookieHeader(token, Math.floor(ADMIN_SESSION_TTL_MS / 1000)),
        });
      }

      if (pathname === '/api/auth/login' && request.method === 'POST') {
        const state = await getWorkerAuthState(env);
        if (!state.configured) {
          return jsonResponse(
            {error: 'No admin password is set yet. Complete setup first.'},
            409,
            {'Cache-Control': 'no-store'}
          );
        }
        let body: {passcode?: unknown} = {};
        try {
          body = (await request.json()) as {passcode?: unknown};
        } catch {
          return jsonResponse({error: 'Invalid JSON request body.'}, 400, {
            'Cache-Control': 'no-store',
          });
        }
        const rawPasscode = typeof body.passcode === 'string' ? body.passcode.trim() : '';
        if (!rawPasscode) {
          return jsonResponse({error: 'Enter the admin password.'}, 400, {
            'Cache-Control': 'no-store',
          });
        }
        let ok = false;
        let source: 'env' | 'claimed' = 'claimed';
        const envPasscode = env.ADMIN_PASSCODE?.trim() || '';
        if (envPasscode) {
          const [a, b] = await Promise.all([sha256Bytes(rawPasscode), sha256Bytes(envPasscode)]);
          ok = timingSafeEqualBytes(a, b);
          source = 'env';
        } else if (state.storedHashJson) {
          try {
            const parsed = JSON.parse(state.storedHashJson) as {
              salt?: string;
              hash?: string;
            };
            if (parsed.salt && parsed.hash) {
              const derivedHex = await derivePbkdf2Hex(rawPasscode, hexToBytes(parsed.salt));
              ok = timingSafeEqualBytes(hexToBytes(derivedHex), hexToBytes(parsed.hash));
              source = 'claimed';
            }
          } catch {
            ok = false;
          }
        }
        if (!ok) {
          return jsonResponse({error: 'Invalid admin password.'}, 401, {
            'Cache-Control': 'no-store',
          });
        }
        const {token, expiresAt} = await issueWorkerAdminToken(env, source);
        return jsonResponse({expiresAt, source}, 200, {
          'Cache-Control': 'no-store',
          'Set-Cookie': buildAdminCookieHeader(token, Math.floor(ADMIN_SESSION_TTL_MS / 1000)),
        });
      }

      if (pathname === '/api/auth/logout' && request.method === 'POST') {
        const via = await verifyWorkerAdminRequest(request, env);
        if (via === 'cookie' && !isSameOriginOrCustomHeader(request)) {
          return jsonResponse({error: 'Cross-site request blocked.'}, 403, {
            'Cache-Control': 'no-store',
          });
        }
        if (via) {
          await bumpSessionEpoch(env.DB);
        }
        return jsonResponse({ok: true}, 200, {
          'Cache-Control': 'no-store',
          'Set-Cookie': buildAdminCookieHeader('', 0),
        });
      }

      if (pathname === '/api/meta') {
        const dmHeadwords = await getCustomEntryCount(env.DB);
        return jsonResponse({...LEXICON_META, dmHeadwords}, 200, {'Cache-Control': 'no-store'});
      }

      if (pathname === '/api/custom-entries') {
        if (request.method === 'GET') {
          try {
            const {results} = await env.DB.prepare(
              `SELECT wylie, wylie_lower, tibetan, letter, syllable_count, source, definition, preview, created_at
               FROM custom_entries ORDER BY wylie_lower ASC`
            ).all<DbCustomEntry>();
            return jsonResponse(
              {
                entries: results.map((r) => ({
                  wylie: r.wylie,
                  wylieLower: r.wylie_lower,
                  tibetan: r.tibetan,
                  letter: r.letter,
                  syllableCount: r.syllable_count,
                  definition: r.definition,
                  preview: r.preview,
                  createdAt: r.created_at,
                })),
                total: results.length,
              },
              200,
              {'Cache-Control': 'no-store'}
            );
          } catch {
            return jsonResponse({entries: [], total: 0}, 200, {'Cache-Control': 'no-store'});
          }
        }

        if (request.method === 'POST') {
          const authError = await authorizeWorkerMutation(request, env);
          if (authError) return authError;
          let body: {wylie?: unknown; definition?: unknown} = {};
          try {
            body = (await request.json()) as {wylie?: unknown; definition?: unknown};
          } catch {
            return jsonResponse({error: 'Invalid JSON request body.'}, 400);
          }

          const rawWylie = typeof body.wylie === 'string' ? body.wylie.trim() : '';
          const rawDef = typeof body.definition === 'string' ? body.definition.trim() : '';

          if (!rawWylie) {
            return jsonResponse({error: 'Enter a Tibetan or Wylie term to save.'}, 400);
          }
          if (rawWylie.length > 240) {
            return jsonResponse({error: 'Term exceeds 240 characters.'}, 400);
          }
          if (!rawDef) {
            return jsonResponse({error: 'Enter a Dharmamitra definition before saving.'}, 400);
          }
          if (rawDef.length > 4000) {
            return jsonResponse({error: 'Definition exceeds 4,000 characters.'}, 400);
          }

          const wylie = cleanWylieKey(
            containsTibetan(rawWylie) ? toWylieFromInput(rawWylie, ewts) : rawWylie
          )
            .replace(/[/;,.:!?()[\]]+$/g, '')
            .trim();
          if (!wylie) {
            return jsonResponse({error: 'Could not normalize term to Wylie.'}, 400);
          }
          const wylieLower = wylie.toLowerCase();

          // Strict check across ALL 4 built-in lexicons regardless of active scope filters
          const existingBuiltIn = await env.DB.prepare(
            'SELECT wylie FROM entries WHERE wylie = ? OR wylie_lower = ? LIMIT 1'
          )
            .bind(wylie, wylieLower)
            .first<{wylie: string}>();
          if (existingBuiltIn) {
            return jsonResponse(
              {
                error: `"${existingBuiltIn.wylie}" already exists in the built-in dictionaries.`,
                existsInBuiltIn: true,
                wylie: existingBuiltIn.wylie,
              },
              409
            );
          }

          await ensureCustomEntriesTable(env.DB);
          const existingDm = await env.DB.prepare(
            'SELECT wylie FROM custom_entries WHERE wylie_lower = ? LIMIT 1'
          )
            .bind(wylieLower)
            .first<{wylie: string}>();
          if (existingDm) {
            return jsonResponse(
              {
                error: `"${existingDm.wylie}" is already saved under Dharmamitra.`,
                alreadySaved: true,
                wylie: existingDm.wylie,
              },
              409
            );
          }

          const tibetan = toTibetan(wylie);
          const letter = getLetterBucket(wylieLower);
          const syllableCount = wylie.split(/\s+/).filter(Boolean).length || 1;
          const preview = truncateDmPreview(rawDef, 135);
          const createdAt = new Date().toISOString();

          await env.DB.prepare(
            `INSERT INTO custom_entries (wylie, wylie_lower, tibetan, letter, syllable_count, source, definition, preview, created_at)
             VALUES (?, ?, ?, ?, ?, 'dharmamitra', ?, ?, ?)`
          )
            .bind(wylie, wylieLower, tibetan, letter, syllableCount, rawDef, preview, createdAt)
            .run();

          const dmHeadwords = await getCustomEntryCount(env.DB);
          return jsonResponse(
            {
              entry: {
                wylie,
                wylieLower,
                tibetan,
                letter,
                syllableCount,
                definition: rawDef,
                preview,
                createdAt,
              },
              dmHeadwords,
            },
            201
          );
        }

        if (request.method === 'DELETE') {
          const authError = await authorizeWorkerMutation(request, env);
          if (authError) return authError;
          const rawWylie = (searchParams.get('wylie') ?? '').trim();
          if (!rawWylie) {
            return jsonResponse({error: 'Missing wylie query parameter.'}, 400);
          }
          const queryWylie = containsTibetan(rawWylie)
            ? toWylieFromInput(rawWylie, ewts)
            : cleanWylieKey(rawWylie);
          try {
            const existing = await env.DB.prepare(
              'SELECT wylie, wylie_lower FROM custom_entries WHERE wylie_lower = ? LIMIT 1'
            )
              .bind(queryWylie.toLowerCase())
              .first<{wylie: string; wylie_lower: string}>();
            if (!existing) {
              return jsonResponse({error: 'Dharmamitra entry not found.'}, 404);
            }
            await env.DB.prepare('DELETE FROM custom_entries WHERE wylie_lower = ?')
              .bind(existing.wylie_lower)
              .run();
            const dmHeadwords = await getCustomEntryCount(env.DB);
            return jsonResponse({deleted: existing.wylie, dmHeadwords}, 200);
          } catch {
            return jsonResponse({error: 'Dharmamitra entry not found.'}, 404);
          }
        }

        return jsonResponse({error: 'Method not allowed.'}, 405);
      }

      if (pathname === '/api/search') {
        const rawQ = (searchParams.get('q') ?? '').trim();
        const mode = ((searchParams.get('mode') ?? 'auto') as SearchMode) || 'auto';
        const dict = ((searchParams.get('dict') ?? 'all') as DictFilter) || 'all';
        const limit = Math.min(100, Math.max(1, Number(searchParams.get('limit')) || 40));
        const offset = Math.max(0, Number(searchParams.get('offset')) || 0);

        if (!rawQ) {
          return jsonResponse({
            query: '',
            normalizedQuery: '',
            detectedMode: 'wylie',
            total: 0,
            results: [],
          });
        }

        const isTibetan = containsTibetan(rawQ);
        const normalizedQuery = isTibetan ? toWylieFromInput(rawQ, ewts) : cleanWylieKey(rawQ);
        const queryLower = normalizedQuery.toLowerCase();

        const searchHeaders =
          dict === 'all' || dict === 'dm' ? {'Cache-Control': 'no-store'} : CACHE_SHORT;

        if (mode === 'english' && !isTibetan) {
          const data = await searchEnglish(env.DB, rawQ, dict, limit, offset);
          return jsonResponse(
            {query: rawQ, normalizedQuery, detectedMode: 'english', ...data},
            200,
            searchHeaders
          );
        }

        if (mode === 'wylie' || isTibetan) {
          const data = await searchWylie(env.DB, queryLower, dict, limit, offset);
          return jsonResponse(
            {
              query: rawQ,
              normalizedQuery,
              detectedMode: isTibetan ? 'tibetan' : 'wylie',
              ...data,
            },
            200,
            searchHeaders
          );
        }

        const wylieData = await searchWylie(env.DB, queryLower, dict, limit, offset);
        if (wylieData.results.some((r) => r.matchType === 'exact' || r.matchType === 'prefix')) {
          return jsonResponse(
            {query: rawQ, normalizedQuery, detectedMode: 'wylie', ...wylieData},
            200,
            searchHeaders
          );
        }

        const englishData = await searchEnglish(env.DB, rawQ, dict, limit, offset);
        if (englishData.total > 0) {
          return jsonResponse(
            {query: rawQ, normalizedQuery, detectedMode: 'english', ...englishData},
            200,
            searchHeaders
          );
        }

        return jsonResponse(
          {query: rawQ, normalizedQuery, detectedMode: 'wylie', ...wylieData},
          200,
          searchHeaders
        );
      }

      if (pathname === '/api/entry') {
        const rawWylie = (searchParams.get('wylie') ?? '').trim();
        if (!rawWylie) {
          return jsonResponse({error: 'Missing wylie query parameter.'}, 400);
        }
        const queryWylie = containsTibetan(rawWylie) ? toWylieFromInput(rawWylie, ewts) : cleanWylieKey(rawWylie);
        const row = await env.DB.prepare(
          `SELECT ${FULL_COLS} FROM entries e WHERE e.wylie = ? OR e.wylie_lower = ? ORDER BY (e.wylie = ?) DESC, e.source_count DESC LIMIT 1`
        )
          .bind(queryWylie, queryWylie.toLowerCase(), queryWylie)
          .first<DbEntryFull>();

        if (!row) {
          const dmMap = await fetchCustomByWylieLowerBatch(env.DB, [queryWylie.toLowerCase()]);
          const dm = dmMap.get(queryWylie.toLowerCase());
          if (dm) {
            const prefix = dm.wylie.toLowerCase() + ' ';
            const syllables = dm.wylie.toLowerCase().split(/\s+/).filter(Boolean);
            const compCandidates = syllables.length > 1 ? Array.from(new Set(syllables)) : [];
            const [compLookup, compoundsRes] = await Promise.all([
              compCandidates.length > 0
                ? fetchByWylieLowerBatch(env.DB, compCandidates)
                : Promise.resolve(new Map<string, DbEntrySummary>()),
              env.DB.prepare(
                `SELECT ${SUMMARY_COLS}
                 FROM entries e
                 WHERE e.wylie_lower >= ? AND e.wylie_lower < ?
                 ORDER BY e.syllable_count ASC, e.source_count DESC, LENGTH(e.wylie_lower) ASC
                 LIMIT 18`
              )
                .bind(prefix, prefix + '\uffff')
                .all<DbEntrySummary>(),
            ]);
            return jsonResponse(
              {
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
                verb: [],
                verbInfo: [],
                dm: [dm.definition],
                dmCreatedAt: dm.created_at,
                e84Entries: [],
                e84Sanskrit: [],
                e84Synonyms: [],
                syllableCount: dm.syllable_count,
                crossRefs: {},
                relatedCompounds: compoundsRes.results.map((r) =>
                  rowToSearchHit(r, 'all', 'prefix')
                ),
                componentTerms: compCandidates
                  .map((c) => compLookup.get(c))
                  .filter((r): r is DbEntrySummary => Boolean(r))
                  .slice(0, 12)
                  .map((r) => ({
                    wylie: r.wylie,
                    tibetan: r.tibetan,
                    inRy: r.in_ry === 1,
                    inIw: r.in_iw === 1,
                    in84000: r.in_84000 === 1,
                    inTcm: r.in_tcm === 1,
                    inVerb: r.in_verb === 1,
                    preview: r.preview_ry || r.preview_iw || r.preview_84000 || r.preview_tcm || r.preview_verb,
                  })),
              },
              200,
              {'Cache-Control': 'no-store'}
            );
          }
          return jsonResponse(
            {
              error: 'Term not found in Rangjung Yeshe, Ives Waldo, 84000, Tshig Mdzod Chen Mo, Verbinator, or Dharmamitra.',
              wylie: queryWylie,
              tibetan: toTibetan(queryWylie),
            },
            404
          );
        }

        const ry: string[] = JSON.parse(row.ry_json);
        const iw: string[] = JSON.parse(row.iw_json);
        const e84Entries: E84Entry[] = JSON.parse(row.e84_entries_json);
        const e84Sanskrit: string[] = JSON.parse(row.e84_skt_json);
        const e84SynKeys: string[] = JSON.parse(row.e84_syn_json);
        const tcm: string[] = JSON.parse(row.tcm_json);
        const verb: string[] = JSON.parse(row.verb_json);
        const verbInfo: VerbInfo[] = JSON.parse(row.verb_info_json);

        // Component sub-phrases
        const syllables = row.wylie.split(' ').filter(Boolean);
        const compCandidates: string[] = [];
        if (syllables.length > 1) {
          const seen = new Set<string>([row.wylie.toLowerCase()]);
          for (let len = Math.min(syllables.length - 1, 3); len >= 1; len--) {
            for (let start = 0; start + len <= syllables.length; start++) {
              const phrase = syllables.slice(start, start + len).join(' ').toLowerCase();
              if (!seen.has(phrase)) {
                seen.add(phrase);
                compCandidates.push(phrase);
              }
            }
          }
        }

        const crossRefTerms = extractCrossRefTerms([
          ...ry,
          ...iw,
          ...e84Entries.map((e) => e.text),
          ...verb,
        ]);
        const lookupKeys = Array.from(
          new Set([
            ...crossRefTerms.map((t) => t.toLowerCase()),
            ...e84SynKeys.map((t) => t.toLowerCase()),
            ...compCandidates,
          ])
        );

        const prefix = row.wylie.toLowerCase() + ' ';
        const [lookupMap, compoundsRes] = await Promise.all([
          fetchByWylieLowerBatch(env.DB, lookupKeys),
          env.DB.prepare(
            `SELECT ${SUMMARY_COLS}
             FROM entries e
             WHERE e.wylie_lower >= ? AND e.wylie_lower < ?
             ORDER BY e.syllable_count ASC, e.source_count DESC, LENGTH(e.wylie_lower) ASC
             LIMIT 18`
          )
            .bind(prefix, prefix + '\uffff')
            .all<DbEntrySummary>(),
        ]);

        const crossRefs: Record<
          string,
          {wylie: string; tibetan: string; exists: boolean; inAll: boolean}
        > = {};
        for (const term of crossRefTerms) {
          const target = lookupMap.get(term.toLowerCase());
          crossRefs[term] = {
            wylie: target ? target.wylie : term,
            tibetan: target ? target.tibetan : toTibetan(term),
            exists: Boolean(target),
            inAll: target?.in_all === 1,
          };
        }

        const componentTerms = compCandidates
          .map((c) => lookupMap.get(c))
          .filter((r): r is DbEntrySummary => Boolean(r))
          .slice(0, 12)
          .map((r) => ({
            wylie: r.wylie,
            tibetan: r.tibetan,
            inRy: r.in_ry === 1,
            inIw: r.in_iw === 1,
            in84000: r.in_84000 === 1,
            inTcm: r.in_tcm === 1,
            inVerb: r.in_verb === 1,
            preview: r.preview_ry || r.preview_iw || r.preview_84000 || r.preview_tcm || r.preview_verb,
          }));

        return jsonResponse(
          {
            wylie: row.wylie,
            tibetan: row.tibetan,
            inRy: row.in_ry === 1,
            inIw: row.in_iw === 1,
            in84000: row.in_84000 === 1,
            inTcm: row.in_tcm === 1,
            inVerb: row.in_verb === 1,
            inAll: row.in_all === 1,
            ry,
            iw,
            tcm,
            verb,
            verbInfo,
            e84Entries,
            e84Sanskrit,
            e84Synonyms: e84SynKeys.map((k) => {
              const target = lookupMap.get(k.toLowerCase());
              return {
                wylie: target ? target.wylie : k,
                tibetan: target ? target.tibetan : toTibetan(k),
                exists: Boolean(target),
              };
            }),
            syllableCount: row.syllable_count,
            crossRefs,
            relatedCompounds: compoundsRes.results.map((r) =>
              rowToSearchHit(r, 'all', 'prefix')
            ),
            componentTerms,
          },
          200,
          CACHE_LONG
        );
      }

      if (pathname === '/api/browse') {
        const rawLetter = (searchParams.get('letter') ?? 'a').trim();
        const isTibetanLetter = isTibetanAlphabetLetter(rawLetter);
        const letter = isTibetanLetter ? rawLetter : rawLetter.toLowerCase();
        const dict = ((searchParams.get('dict') ?? 'all') as DictFilter) || 'all';
        const rawPrefix = (searchParams.get('prefix') ?? '').trim();
        const prefixIsTibetan = containsTibetan(rawPrefix);
        const prefixLower = rawPrefix.toLowerCase();
        const prefixWylieLower = prefixIsTibetan
          ? toWylieFromInput(rawPrefix, ewts).toLowerCase()
          : prefixLower;
        const limit = Math.min(120, Math.max(1, Number(searchParams.get('limit')) || 48));
        const offset = Math.max(0, Number(searchParams.get('offset')) || 0);

        const nextTibetanChar = isTibetanLetter
          ? String.fromCharCode(letter.charCodeAt(0) + 1)
          : '';

        let builtInTotal = 0;
        let combined: SearchHit[] = [];
        if (dict !== 'dm') {
          const dictClause = dictWhereClause(dict, 'e');
          const whereParts: string[] = [];
          const params: unknown[] = [];

          if (isTibetanLetter) {
            const buckets = TIBETAN_LETTER_TO_WYLIE_BUCKETS[letter] ?? [];
            const placeholders = buckets.map(() => '?').join(',');
            whereParts.push(`e.letter IN (${placeholders})`);
            params.push(...buckets);
            whereParts.push('e.tibetan >= ? AND e.tibetan < ?');
            params.push(letter, nextTibetanChar);
          } else {
            whereParts.push('e.letter = ?');
            params.push(letter);
          }
          whereParts.push(dictClause);

          if (rawPrefix) {
            if (prefixIsTibetan) {
              if (prefixWylieLower) {
                whereParts.push(
                  '((e.tibetan >= ? AND e.tibetan < ?) OR (e.wylie_lower >= ? AND e.wylie_lower < ?))'
                );
                params.push(
                  rawPrefix,
                  rawPrefix + '\uffff',
                  prefixWylieLower,
                  prefixWylieLower + '\uffff'
                );
              } else {
                whereParts.push('e.tibetan >= ? AND e.tibetan < ?');
                params.push(rawPrefix, rawPrefix + '\uffff');
              }
            } else {
              whereParts.push('e.wylie_lower >= ? AND e.wylie_lower < ?');
              params.push(prefixLower, prefixLower + '\uffff');
            }
          }
          const whereSql = whereParts.join(' AND ');
          const orderSql = isTibetanLetter
            ? 'e.tibetan ASC, e.wylie_lower ASC'
            : 'e.wylie_lower ASC';

          const [countRow, pageRes] = await Promise.all([
            env.DB.prepare(`SELECT COUNT(*) AS total FROM entries e WHERE ${whereSql}`)
              .bind(...params)
              .first<{total: number}>(),
            env.DB.prepare(
              `SELECT ${SUMMARY_COLS} FROM entries e WHERE ${whereSql} ORDER BY ${orderSql} LIMIT ? OFFSET ?`
            )
              .bind(...params, limit, offset)
              .all<DbEntrySummary>(),
          ]);
          builtInTotal = Number(countRow?.total ?? 0);
          combined = pageRes.results.map((r) => rowToSearchHit(r, dict, 'exact'));
        }

        if (dict === 'all' || dict === 'dm') {
          try {
            const dmWhereParts: string[] = [];
            const dmParams: unknown[] = [];
            if (isTibetanLetter) {
              dmWhereParts.push('tibetan >= ? AND tibetan < ?');
              dmParams.push(letter, nextTibetanChar);
            } else {
              dmWhereParts.push('letter = ?');
              dmParams.push(letter);
            }
            if (rawPrefix) {
              if (prefixIsTibetan) {
                if (prefixWylieLower) {
                  dmWhereParts.push(
                    '((tibetan >= ? AND tibetan < ?) OR (wylie_lower >= ? AND wylie_lower < ?))'
                  );
                  dmParams.push(
                    rawPrefix,
                    rawPrefix + '\uffff',
                    prefixWylieLower,
                    prefixWylieLower + '\uffff'
                  );
                } else {
                  dmWhereParts.push('tibetan >= ? AND tibetan < ?');
                  dmParams.push(rawPrefix, rawPrefix + '\uffff');
                }
              } else {
                dmWhereParts.push('wylie_lower >= ? AND wylie_lower < ?');
                dmParams.push(prefixLower, prefixLower + '\uffff');
              }
            }
            const dmWhere = dmWhereParts.join(' AND ');
            const dmOrder = isTibetanLetter ? 'tibetan ASC, wylie_lower ASC' : 'wylie_lower ASC';
            const dmRes = await env.DB.prepare(
              `SELECT wylie, wylie_lower, tibetan, letter, syllable_count, source, definition, preview, created_at
               FROM custom_entries WHERE ${dmWhere} ORDER BY ${dmOrder} LIMIT ? OFFSET ?`
            )
              .bind(...dmParams, dict === 'dm' ? limit : 20, dict === 'dm' ? offset : 0)
              .all<DbCustomEntry>();
            const dmCountRow = await env.DB.prepare(
              `SELECT COUNT(*) AS total FROM custom_entries WHERE ${dmWhere}`
            )
              .bind(...dmParams)
              .first<{total: number}>();
            const dmTotal = Number(dmCountRow?.total ?? 0);
            if (dict === 'dm') {
              return jsonResponse(
                {
                  letter,
                  dict,
                  total: dmTotal,
                  offset,
                  limit,
                  results: dmRes.results.map((r) => customRowToSearchHit(r, 'exact')),
                },
                200,
                {'Cache-Control': 'no-store'}
              );
            }
            if (dmRes.results.length > 0 && offset === 0) {
              builtInTotal += dmTotal;
              combined = [
                ...combined,
                ...dmRes.results.map((r) => customRowToSearchHit(r, 'exact')),
              ]
                .sort((a, b) =>
                  isTibetanLetter
                    ? a.tibetan < b.tibetan
                      ? -1
                      : a.tibetan > b.tibetan
                      ? 1
                      : a.wylie.toLowerCase().localeCompare(b.wylie.toLowerCase())
                    : a.wylie.toLowerCase().localeCompare(b.wylie.toLowerCase())
                )
                .slice(0, limit);
            }
          } catch {
            // custom_entries may not exist yet
          }
        }

        return jsonResponse(
          {
            letter,
            dict,
            total: builtInTotal,
            offset,
            limit,
            results: combined,
          },
          200,
          dict === 'all' ? {'Cache-Control': 'no-store'} : CACHE_LONG
        );
      }

      if (pathname === '/api/analyze') {
        const text = (searchParams.get('text') ?? '').trim();
        if (!text) {
          return jsonResponse({
            original: '',
            normalizedWylie: '',
            fullTibetan: '',
            isTibetanInput: false,
            exactMatch: null,
            segments: [],
          });
        }
        if (text.length > 2000) {
          return jsonResponse({error: 'Input text exceeds 2,000 characters.'}, 400);
        }
        const sources = parseActiveDicts(searchParams.get('dicts') ?? '');
        const requestedSegmenter = searchParams.get('segmenter') === 'actib' ? 'actib' : 'dp';
        const data = await handleAnalyze(env.DB, text, sources, requestedSegmenter);
        return jsonResponse(
          data,
          200,
          sources.has('dm') ? {'Cache-Control': 'no-store'} : CACHE_SHORT
        );
      }

      if (pathname === '/api/explain') {
        if (request.method !== 'POST') {
          return jsonResponse({error: 'Method not allowed. Use POST.'}, 405);
        }

        let body: {text?: unknown; context?: unknown} = {};
        try {
          body = (await request.json()) as {text?: unknown; context?: unknown};
        } catch {
          return jsonResponse({error: 'Invalid JSON request body.'}, 400);
        }

        const rawText = typeof body.text === 'string' ? body.text.trim() : '';
        const rawContext = typeof body.context === 'string' ? body.context.trim() : '';

        if (!rawText) {
          return jsonResponse({error: 'Enter a Tibetan or Wylie passage to explain.'}, 400);
        }
        if (rawText.length > 1500) {
          return jsonResponse({error: 'Passage exceeds the 1,500-character limit.'}, 400);
        }
        if (CJK_SCRIPT_REGEX.test(rawText) && !containsTibetan(rawText)) {
          return jsonResponse(
            {
              error:
                'Only Tibetan Unicode or Wylie input is supported for English Explained mode.',
            },
            400
          );
        }

        const isTibetan = containsTibetan(rawText);
        const tibetanText = isTibetan ? rawText : toTibetan(rawText);
        const wylieText = isTibetan ? toWylieFromInput(rawText, ewts) : cleanWylieKey(rawText);

        if (!tibetanText) {
          return jsonResponse(
            {error: 'Could not interpret the passage as Tibetan or Wylie.'},
            400
          );
        }

        const safeContext = rawContext ? rawContext.slice(0, 600) : '';
        const cacheKey = `${tibetanText}||${safeContext}`;
        const cached = explainCache.get(cacheKey);
        if (cached) {
          return jsonResponse({...cached, cached: true}, 200);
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
            return jsonResponse(
              {
                error:
                  'Dharmamitra’s public rate limit was reached (about 10 requests/minute). Please wait a moment and try again.',
              },
              429
            );
          }
          if (!upstream.ok) {
            return jsonResponse(
              {error: `Dharmamitra explanation service returned status ${upstream.status}.`},
              502
            );
          }

          const data = (await upstream.json()) as {translation?: string};
          const rawTranslation = typeof data?.translation === 'string' ? data.translation : '';
          if (!rawTranslation.trim()) {
            return jsonResponse({error: 'Dharmamitra returned an empty explanation.'}, 502);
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

          if (explainCache.size >= 60) {
            const oldestKey = explainCache.keys().next().value;
            if (oldestKey !== undefined) explainCache.delete(oldestKey);
          }
          explainCache.set(cacheKey, payload);
          return jsonResponse(payload, 200);
        } catch (err) {
          if (err instanceof Error && err.name === 'AbortError') {
            return jsonResponse(
              {error: 'The explanation request timed out. Please try again.'},
              504
            );
          }
          return jsonResponse(
            {error: 'Could not reach Dharmamitra’s public explanation service.'},
            502
          );
        } finally {
          clearTimeout(timer);
        }
      }

      return jsonResponse({error: 'API route not found.'}, 404);
    } catch (err) {
      console.error('Worker API error:', err);
      return jsonResponse({error: 'Internal dictionary service error.'}, 500);
    }
  },
};
