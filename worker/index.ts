import {EwtsConverter} from 'tibetan-ewts-converter';
import {LEXICON_META} from './meta';
import type {
  AnalysisSegment,
  DictFilter,
  E84Entry,
  SearchHit,
  SearchMode,
} from '../src/types';

// Minimal Cloudflare Worker binding types so tsc --noEmit passes without extra packages
interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  all<T = Record<string, unknown>>(): Promise<{results: T[]}>;
  first<T = Record<string, unknown>>(): Promise<T | null>;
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
}

type LexiconSource = 'ry' | 'iw' | '84000' | 'tcm';

interface DbEntrySummary {
  wylie: string;
  tibetan: string;
  syllable_count: number;
  in_ry: number;
  in_iw: number;
  in_84000: number;
  in_tcm: number;
  in_all: number;
  source_count: number;
  preview_ry: string;
  preview_iw: string;
  preview_84000: string;
  preview_tcm: string;
  ry_count: number;
  iw_count: number;
  e84_count: number;
  tcm_count: number;
}

interface DbEntryFull extends DbEntrySummary {
  ry_json: string;
  iw_json: string;
  e84_entries_json: string;
  e84_skt_json: string;
  e84_syn_json: string;
  tcm_json: string;
}

const SUMMARY_COLS =
  'e.wylie, e.tibetan, e.syllable_count, e.in_ry, e.in_iw, e.in_84000, e.in_tcm, e.in_all, e.source_count, e.preview_ry, e.preview_iw, e.preview_84000, e.preview_tcm, e.ry_count, e.iw_count, e.e84_count, e.tcm_count';

const FULL_COLS =
  `${SUMMARY_COLS}, e.ry_json, e.iw_json, e.e84_entries_json, e.e84_skt_json, e.e84_syn_json, e.tcm_json`;

const ewts = new EwtsConverter();
const TIBETAN_REGEX = /[\u0F00-\u0FFF]/;
const CROSS_REF_REGEX = /\{([^}]+)\}/g;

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
  try {
    return ewts.to_unicode(wylie).replace(/་$/g, '').trim();
  } catch {
    return '';
  }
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

function dictWhereClause(dict: DictFilter, alias = 'e'): string {
  if (dict === 'ry') return `${alias}.in_ry = 1`;
  if (dict === 'iw') return `${alias}.in_iw = 1`;
  if (dict === '84000') return `${alias}.in_84000 = 1`;
  if (dict === 'tcm') return `${alias}.in_tcm = 1`;
  if (dict === 'shared') return `${alias}.in_all = 1`;
  return '1 = 1';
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
  let previewSource: 'ry' | 'iw' | '84000' | 'tcm' = 'ry';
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
  } else if (!inRy) {
    if (inIw) {
      previewSource = 'iw';
      preview = row.preview_iw;
    } else if (in84000) {
      previewSource = '84000';
      preview = row.preview_84000;
    } else {
      previewSource = 'tcm';
      preview = row.preview_tcm;
    }
  }

  return {
    wylie: row.wylie,
    tibetan: row.tibetan,
    inRy,
    inIw,
    in84000,
    inTcm,
    inAll: row.in_all === 1,
    ryCount: row.ry_count,
    iwCount: row.iw_count,
    e84Count: row.e84_count,
    tcmCount: row.tcm_count,
    preview,
    previewSource,
    matchType,
  };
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
  return `{ry_text iw_text e84_text}: (${phrase})`;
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
  const dictClause = dictWhereClause(dict, 'e');
  const upperBound = queryLower + '\uffff';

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

  let combined: SearchHit[] = prefixRows.map((row) =>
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
  const ftsQuery = buildFtsQuery(rawQuery, dict);
  if (!ftsQuery) return {total: 0, results: []};

  const dictClause = dictWhereClause(dict, 'e');
  const queryLower = rawQuery.toLowerCase().trim();

  const {results} = await db
    .prepare(
      `SELECT ${SUMMARY_COLS}, bm25(entries_fts, 0.0, 2.0, 1.5, 1.8) AS rank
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
  return {
    total: scored.length,
    results: scored.slice(offset, offset + limit).map((s) => s.hit),
  };
}

function parseActiveDicts(raw: string): Set<LexiconSource> {
  const result = new Set<LexiconSource>();
  for (const part of raw.toLowerCase().split(',')) {
    const trimmed = part.trim();
    if (trimmed === 'ry' || trimmed === 'iw' || trimmed === '84000' || trimmed === 'tcm') {
      result.add(trimmed);
    }
  }
  if (result.size === 0) {
    result.add('ry');
    result.add('iw');
    result.add('84000');
    result.add('tcm');
  }
  return result;
}

function rowInSources(row: DbEntrySummary, sources: Set<LexiconSource>): boolean {
  return (
    (sources.has('ry') && row.in_ry === 1) ||
    (sources.has('iw') && row.in_iw === 1) ||
    (sources.has('84000') && row.in_84000 === 1) ||
    (sources.has('tcm') && row.in_tcm === 1)
  );
}

async function handleAnalyze(
  db: D1Database,
  inputText: string,
  sources: Set<LexiconSource>
): Promise<{
  original: string;
  normalizedWylie: string;
  fullTibetan: string;
  isTibetanInput: boolean;
  exactMatch: AnalysisSegment | null;
  segments: AnalysisSegment[];
}> {
  const isTibetanInput = TIBETAN_REGEX.test(inputText);
  const fullWylie = isTibetanInput
    ? ewts.to_ewts(inputText).replace(/\u0F0B/g, ' ').replace(/\s+/g, ' ').trim()
    : inputText.trim().replace(/\s+/g, ' ');

  const clauseParts = fullWylie.split(/(\/\/|\/|[;,.:!?()[\]]+)/);

  // Collect exact phrase, full clauses (>7 syllables), and every 1..7 syllable candidate for ONE batched D1 lookup
  const allCandidates = new Set<string>();
  const fullNoShad = fullWylie.replace(/^[\s/]+|[\s/]+$/g, '').replace(/\s+/g, ' ').trim();
  const fullStripped = fullWylie.replace(/[/;,.:!?()[\]]+/g, ' ').replace(/\s+/g, ' ').trim();
  const exactCandidates = Array.from(new Set([fullNoShad, fullStripped].filter(Boolean)));
  for (const cand of exactCandidates) {
    allCandidates.add(cand.toLowerCase());
  }

  for (const part of clauseParts) {
    const trimmed = part?.trim();
    if (!trimmed || /^(\/\/|\/|[;,.:!?()[\]]+)$/.test(trimmed)) continue;
    const syllables = trimmed.split(/\s+/).filter(Boolean);
    if (syllables.length > 7) {
      allCandidates.add(syllables.join(' ').toLowerCase());
    }
    for (let i = 0; i < syllables.length; i++) {
      const maxLen = Math.min(7, syllables.length - i);
      for (let len = maxLen; len >= 1; len--) {
        allCandidates.add(syllables.slice(i, i + len).join(' ').toLowerCase());
      }
    }
  }

  const foundMap = await fetchByWylieLowerBatch(db, Array.from(allCandidates));

  const toMatchedSegment = (matchedRow: DbEntrySummary, wylieText: string): AnalysisSegment => {
    const showRy = sources.has('ry') && matchedRow.in_ry === 1;
    const showIw = sources.has('iw') && matchedRow.in_iw === 1;
    const show84 = sources.has('84000') && matchedRow.in_84000 === 1;
    const showTcm = sources.has('tcm') && matchedRow.in_tcm === 1;
    return {
      text: wylieText,
      wylie: matchedRow.wylie,
      tibetan: matchedRow.tibetan,
      isPunctuation: false,
      found: true,
      inRy: showRy,
      inIw: showIw,
      in84000: show84,
      inTcm: showTcm,
      inAll: matchedRow.in_all === 1,
      ryPreview: showRy ? matchedRow.preview_ry : '',
      iwPreview: showIw ? matchedRow.preview_iw : '',
      e84Preview: show84 ? matchedRow.preview_84000 : '',
      tcmPreview: showTcm ? matchedRow.preview_tcm : '',
    };
  };

  let exactMatch: AnalysisSegment | null = null;
  for (const cand of exactCandidates) {
    const row = foundMap.get(cand.toLowerCase());
    if (row && rowInSources(row, sources)) {
      exactMatch = toMatchedSegment(row, cand);
      break;
    }
  }

  const segments: AnalysisSegment[] = [];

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
        inAll: false,
        ryPreview: '',
        iwPreview: '',
        e84Preview: '',
        tcmPreview: '',
      });
      continue;
    }

    const syllables = trimmed.split(/\s+/).filter(Boolean);
    if (syllables.length > 7) {
      const fullClause = syllables.join(' ');
      const fullClauseRow = foundMap.get(fullClause.toLowerCase());
      if (fullClauseRow && rowInSources(fullClauseRow, sources)) {
        segments.push(toMatchedSegment(fullClauseRow, fullClause));
        continue;
      }
    }

    let idx = 0;
    while (idx < syllables.length) {
      let matchedRow: DbEntrySummary | null = null;
      let matchedLen = 0;
      const maxLookahead = Math.min(7, syllables.length - idx);

      for (let len = maxLookahead; len >= 1; len--) {
        const candidateLower = syllables.slice(idx, idx + len).join(' ').toLowerCase();
        const row = foundMap.get(candidateLower);
        if (row && rowInSources(row, sources)) {
          matchedRow = row;
          matchedLen = len;
          break;
        }
      }

      if (matchedRow) {
        const wylieText = syllables.slice(idx, idx + matchedLen).join(' ');
        segments.push(toMatchedSegment(matchedRow, wylieText));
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
          in84000: false,
          inTcm: false,
          inAll: false,
          ryPreview: '',
          iwPreview: '',
          e84Preview: '',
          tcmPreview: '',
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
    exactMatch,
    segments,
  };
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const {pathname, searchParams} = url;

    if (!pathname.startsWith('/api/')) {
      return env.ASSETS.fetch(request);
    }

    try {
      if (pathname === '/api/meta') {
        return jsonResponse(LEXICON_META, 200, {'Cache-Control': 'no-store'});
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

        const isTibetan = TIBETAN_REGEX.test(rawQ);
        const normalizedQuery = isTibetan ? toWylieFromInput(rawQ) : cleanWylieKey(rawQ);
        const queryLower = normalizedQuery.toLowerCase();

        if (mode === 'english' && !isTibetan) {
          const data = await searchEnglish(env.DB, rawQ, dict, limit, offset);
          return jsonResponse(
            {query: rawQ, normalizedQuery, detectedMode: 'english', ...data},
            200,
            CACHE_SHORT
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
            CACHE_SHORT
          );
        }

        const wylieData = await searchWylie(env.DB, queryLower, dict, limit, offset);
        if (wylieData.results.some((r) => r.matchType === 'exact' || r.matchType === 'prefix')) {
          return jsonResponse(
            {query: rawQ, normalizedQuery, detectedMode: 'wylie', ...wylieData},
            200,
            CACHE_SHORT
          );
        }

        const englishData = await searchEnglish(env.DB, rawQ, dict, limit, offset);
        if (englishData.total > 0) {
          return jsonResponse(
            {query: rawQ, normalizedQuery, detectedMode: 'english', ...englishData},
            200,
            CACHE_SHORT
          );
        }

        return jsonResponse(
          {query: rawQ, normalizedQuery, detectedMode: 'wylie', ...wylieData},
          200,
          CACHE_SHORT
        );
      }

      if (pathname === '/api/entry') {
        const rawWylie = (searchParams.get('wylie') ?? '').trim();
        if (!rawWylie) {
          return jsonResponse({error: 'Missing wylie query parameter.'}, 400);
        }
        const queryWylie = TIBETAN_REGEX.test(rawWylie) ? toWylieFromInput(rawWylie) : cleanWylieKey(rawWylie);
        const row = await env.DB.prepare(
          `SELECT ${FULL_COLS} FROM entries e WHERE e.wylie = ? OR e.wylie_lower = ? ORDER BY (e.wylie = ?) DESC, e.source_count DESC LIMIT 1`
        )
          .bind(queryWylie, queryWylie.toLowerCase(), queryWylie)
          .first<DbEntryFull>();

        if (!row) {
          return jsonResponse(
            {
              error: 'Term not found in Rangjung Yeshe, Ives Waldo, 84000, or Tshig Mdzod Chen Mo.',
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
            preview: r.preview_ry || r.preview_iw || r.preview_84000 || r.preview_tcm,
          }));

        return jsonResponse(
          {
            wylie: row.wylie,
            tibetan: row.tibetan,
            inRy: row.in_ry === 1,
            inIw: row.in_iw === 1,
            in84000: row.in_84000 === 1,
            inTcm: row.in_tcm === 1,
            inAll: row.in_all === 1,
            ry,
            iw,
            tcm,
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
        const letter = (searchParams.get('letter') ?? 'a').toLowerCase();
        const dict = ((searchParams.get('dict') ?? 'all') as DictFilter) || 'all';
        const prefix = (searchParams.get('prefix') ?? '').trim().toLowerCase();
        const limit = Math.min(120, Math.max(1, Number(searchParams.get('limit')) || 48));
        const offset = Math.max(0, Number(searchParams.get('offset')) || 0);

        const dictClause = dictWhereClause(dict, 'e');
        const whereParts = ['e.letter = ?', dictClause];
        const params: unknown[] = [letter];

        if (prefix) {
          whereParts.push('e.wylie_lower >= ? AND e.wylie_lower < ?');
          params.push(prefix, prefix + '\uffff');
        }
        const whereSql = whereParts.join(' AND ');

        const [countRow, pageRes] = await Promise.all([
          env.DB.prepare(`SELECT COUNT(*) AS total FROM entries e WHERE ${whereSql}`)
            .bind(...params)
            .first<{total: number}>(),
          env.DB.prepare(
            `SELECT ${SUMMARY_COLS} FROM entries e WHERE ${whereSql} ORDER BY e.wylie_lower ASC LIMIT ? OFFSET ?`
          )
            .bind(...params, limit, offset)
            .all<DbEntrySummary>(),
        ]);

        return jsonResponse(
          {
            letter,
            dict,
            total: Number(countRow?.total ?? 0),
            offset,
            limit,
            results: pageRes.results.map((r) => rowToSearchHit(r, dict, 'exact')),
          },
          200,
          CACHE_LONG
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
        const data = await handleAnalyze(env.DB, text, sources);
        return jsonResponse(data, 200, CACHE_SHORT);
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
        if (CJK_SCRIPT_REGEX.test(rawText) && !TIBETAN_REGEX.test(rawText)) {
          return jsonResponse(
            {
              error:
                'Only Tibetan Unicode or Wylie input is supported for English Explained mode.',
            },
            400
          );
        }

        const isTibetan = TIBETAN_REGEX.test(rawText);
        const tibetanText = isTibetan ? rawText : toTibetan(rawText);
        const wylieText = isTibetan ? toWylieFromInput(rawText) : cleanWylieKey(rawText);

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
