import fs from 'fs';
import path from 'path';
import {fileURLToPath} from 'url';
import {EwtsConverter} from 'tibetan-ewts-converter';
import {buildVerbinatorStemIndex, parseVerbinatorEntry, formatVerbinatorPreview} from '../src/lib/verbinator.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

const DATA_DIR = path.join(ROOT_DIR, 'data');
const SEED_DIR = path.join(ROOT_DIR, 'cloudflare', 'seed');
const META_OUT = path.join(ROOT_DIR, 'worker', 'meta.ts');

const GITHUB_RAW_BASE =
  'https://raw.githubusercontent.com/christiansteinert/tibetan-dictionary/master/_input/dictionaries/public';

const SOURCES = {
  ry: {file: path.join(DATA_DIR, '02-RangjungYeshe'), url: `${GITHUB_RAW_BASE}/02-RangjungYeshe`, label: 'Rangjung Yeshe'},
  iw: {file: path.join(DATA_DIR, '08-IvesWaldo'), url: `${GITHUB_RAW_BASE}/08-IvesWaldo`, label: 'Ives Waldo'},
  e84Dict: {file: path.join(DATA_DIR, '43-84000Dict'), url: `${GITHUB_RAW_BASE}/43-84000Dict`, label: '84000 Glossary'},
  e84Defs: {file: path.join(DATA_DIR, '44-84000Definitions'), url: `${GITHUB_RAW_BASE}/44-84000Definitions`, label: '84000 Definitions'},
  e84Syn: {file: path.join(DATA_DIR, '45-84000Synonyms'), url: `${GITHUB_RAW_BASE}/45-84000Synonyms`, label: '84000 Synonyms'},
  e84Skt: {file: path.join(DATA_DIR, '46-84000Skt'), url: `${GITHUB_RAW_BASE}/46-84000Skt`, label: '84000 Sanskrit'},
  tcm: {file: path.join(DATA_DIR, '25-tshig-mdzod-chen-mo-Tib'), url: `${GITHUB_RAW_BASE}/25-tshig-mdzod-chen-mo-Tib`, label: 'Tshig Mdzod Chen Mo'},
  verb: {file: path.join(DATA_DIR, '26-Verbinator'), url: `${GITHUB_RAW_BASE}/26-Verbinator`, label: 'Verbinator'},
} as const;

type DictKey = keyof typeof SOURCES;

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

const ewts = new EwtsConverter();
const CROSS_REF_REGEX = /\{([^}]+)\}/g;

interface Parsed84000Entry {
  category: string | null;
  text: string;
  sourceUrl: string | null;
}

interface RecordBuilder {
  wylie: string;
  wylieLower: string;
  ry: string[];
  iw: string[];
  e84Dict: string[];
  e84Defs: string[];
  e84Syn: string[];
  e84Skt: string[];
  tcm: string[];
  verb: string[];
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
    ? text.replace(/\s+/g, ' ').trim()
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

function toTibetan(wylie: string): string {
  try {
    return ewts.to_unicode(wylie).replace(/་$/g, '').trim();
  } catch {
    return '';
  }
}

function getLetterBucket(wylieLower: string): string {
  if (!wylieLower) return 'other';
  const ch = wylieLower[0];
  if (ch === "'" || ch === '’' || ch === '`') return "'";
  if (ch >= 'a' && ch <= 'z') return ch;
  return 'other';
}

function parse84000Entry(raw: string): Parsed84000Entry {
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

function sqlString(value: string): string {
  return `'${value.replace(/'/g, "''").replace(/\0/g, '')}'`;
}

function toPlainSearchText(items: string[]): string {
  if (items.length === 0) return '';
  return items
    .map((s) =>
      strip84000CategoryTag(s)
        .replace(/\{([^}]+)\}/g, '$1')
        .replace(/\s+/g, ' ')
        .trim()
    )
    .filter(Boolean)
    .join('\n');
}

async function ensureFile(filePath: string, url: string, label: string): Promise<void> {
  if (fs.existsSync(filePath) && fs.statSync(filePath).size > 50000) {
    return;
  }
  fs.mkdirSync(path.dirname(filePath), {recursive: true});
  console.log(`Downloading ${label}...`);
  const resp = await fetch(url);
  if (!resp.ok) {
    throw new Error(`Failed to fetch ${label} (${resp.status})`);
  }
  fs.writeFileSync(filePath, Buffer.from(await resp.arrayBuffer()));
}

async function main() {
  const t0 = Date.now();
  await Promise.all(
    Object.values(SOURCES).map((s) => ensureFile(s.file, s.url, s.label))
  );

  const byKey = new Map<string, RecordBuilder>();
  const rawCounts: Record<DictKey, number> = {
    ry: 0,
    iw: 0,
    e84Dict: 0,
    e84Defs: 0,
    e84Syn: 0,
    e84Skt: 0,
    tcm: 0,
    verb: 0,
  };

  for (const key of Object.keys(SOURCES) as DictKey[]) {
    const content = fs.readFileSync(SOURCES[key].file, 'utf8');
    const lines = content.split('\n');
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (!line || line[0] === '#') continue;
      const pipeIdx = line.indexOf('|');
      if (pipeIdx <= 0) continue;

      const wylie = cleanWylieKey(line.slice(0, pipeIdx));
      const def = cleanDefinition(line.slice(pipeIdx + 1));
      if (!wylie || !def) continue;

      rawCounts[key]++;
      let rec = byKey.get(wylie);
      if (!rec) {
        rec = {
          wylie,
          wylieLower: wylie.toLowerCase(),
          ry: [],
          iw: [],
          e84Dict: [],
          e84Defs: [],
          e84Syn: [],
          e84Skt: [],
          tcm: [],
          verb: [],
        };
        byKey.set(wylie, rec);
      }
      if (!rec[key].includes(def)) {
        rec[key].push(def);
      }
    }
  }

  const records = Array.from(byKey.values()).sort((a, b) => {
    if (a.wylieLower < b.wylieLower) return -1;
    if (a.wylieLower > b.wylieLower) return 1;
    return a.wylie < b.wylie ? -1 : a.wylie > b.wylie ? 1 : 0;
  });

  // Clean and recreate seed directory
  fs.rmSync(SEED_DIR, {recursive: true, force: true});
  fs.mkdirSync(SEED_DIR, {recursive: true});

  const letterCounts: Record<string, number> = {};
  let ryHeadwords = 0;
  let iwHeadwords = 0;
  let e84Headwords = 0;
  let tcmHeadwords = 0;
  let verbHeadwords = 0;
  let sharedHeadwords = 0;
  const parsedVerbInfoByKey = new Map(
    records
      .filter((rec) => rec.verb.length > 0)
      .map((rec) => [rec.wylie, rec.verb.map(parseVerbinatorEntry)])
  );
  const verbStemIndex = buildVerbinatorStemIndex(
    Array.from(parsedVerbInfoByKey, ([wylie, info]) => ({wylie, info}))
  );

  const MAX_CHUNK_BYTES = 3.5 * 1024 * 1024; // ~3.5 MB per file for safe D1 upload
  const ROWS_PER_INSERT = 10;
  const MAX_INSERT_BYTES = 64 * 1024;
  const INSERT_PREFIX =
    'INSERT INTO entries (id, wylie, wylie_lower, tibetan, letter, syllable_count, in_ry, in_iw, in_84000, in_tcm, in_verb, in_all, source_count, preview_ry, preview_iw, preview_84000, preview_tcm, preview_verb, ry_count, iw_count, e84_count, tcm_count, verb_count, ry_json, iw_json, e84_entries_json, e84_skt_json, e84_syn_json, tcm_json, verb_json, verb_info_json, verb_stem_json, ry_text, iw_text, e84_text, verb_text) VALUES\n';
  const INSERT_SUFFIX = ';\n';
  const INSERT_OVERHEAD = Buffer.byteLength(INSERT_PREFIX + INSERT_SUFFIX, 'utf8');

  let chunkIdx = 1;
  let chunkLines: string[] = [];
  let chunkBytes = 0;
  let batchValues: string[] = [];
  let batchBytes = INSERT_OVERHEAD;

  const flushBatch = () => {
    if (batchValues.length === 0) return;
    const stmt = INSERT_PREFIX + batchValues.join(',\n') + INSERT_SUFFIX;
    chunkLines.push(stmt);
    chunkBytes += Buffer.byteLength(stmt, 'utf8');
    batchValues = [];
    batchBytes = INSERT_OVERHEAD;
  };

  const flushChunk = () => {
    flushBatch();
    if (chunkLines.length === 0) return;
    const fileName = `${String(chunkIdx).padStart(3, '0')}.sql`;
    fs.writeFileSync(path.join(SEED_DIR, fileName), chunkLines.join('\n'), 'utf8');
    chunkIdx++;
    chunkLines = [];
    chunkBytes = 0;
  };

  const featuredHits: Array<{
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
    inVerb: boolean;
    verbCount: number;
    preview: string;
    previewSource: 'ry' | 'iw' | '84000' | 'tcm' | 'verb';
    matchType: 'exact';
  }> = [];
  const featuredSet = new Set(FEATURED_WYLIE_TERMS);

  for (let i = 0; i < records.length; i++) {
    const rec = records[i];
    const id = i + 1;
    const inRy = rec.ry.length > 0;
    const inIw = rec.iw.length > 0;
    const in84000 =
      rec.e84Dict.length > 0 ||
      rec.e84Defs.length > 0 ||
      rec.e84Syn.length > 0 ||
      rec.e84Skt.length > 0;
    const tcmEntries = rec.tcm.map(convertTcmToTibetan);
    const inTcm = tcmEntries.length > 0;
    const inVerb = rec.verb.length > 0;
    const inAll = inRy && inIw && in84000 && inTcm;
    const sourceCount =
      Number(inRy) + Number(inIw) + Number(in84000) + Number(inTcm) + Number(inVerb);

    if (inRy) ryHeadwords++;
    if (inIw) iwHeadwords++;
    if (in84000) e84Headwords++;
    if (inTcm) tcmHeadwords++;
    if (inVerb) verbHeadwords++;
    if (inAll) sharedHeadwords++;

    const letter = getLetterBucket(rec.wylieLower);
    letterCounts[letter] = (letterCounts[letter] ?? 0) + 1;

    const tibetan = toTibetan(rec.wylie);
    const syllableCount = rec.wylie.split(' ').length;

    const e84Primary = rec.e84Defs.length > 0 ? rec.e84Defs : rec.e84Dict;
    const e84Entries = e84Primary.map(parse84000Entry);
    const e84Skt = rec.e84Skt.map(strip84000CategoryTag).filter(Boolean);
    const e84SynKeys = extractCrossRefTerms(rec.e84Syn);

    const previewRy = inRy ? truncatePreview(rec.ry[0]) : '';
    const previewIw = inIw ? truncatePreview(rec.iw[0]) : '';
    const e84PreviewSrc =
      rec.e84Dict[0] ?? rec.e84Defs[0] ?? rec.e84Skt[0] ?? rec.e84Syn[0] ?? '';
    const preview84000 = in84000 ? truncatePreview(e84PreviewSrc) : '';
    const previewTcm = inTcm ? truncatePreview(tcmEntries[0], 135, true) : '';
    const previewVerb = inVerb ? truncatePreview(formatVerbinatorPreview(rec.verb[0]), 135) : '';

    const ryText = toPlainSearchText(rec.ry);
    const iwText = toPlainSearchText(rec.iw);
    const e84Text = toPlainSearchText([...rec.e84Dict, ...rec.e84Defs, ...e84Skt]);
    const verbInfo = parsedVerbInfoByKey.get(rec.wylie) ?? [];
    const verbStemInfo = verbStemIndex.get(rec.wylieLower) ?? null;
    const verbText = verbInfo
      .map((info) => info.meaning ?? '')
      .filter(Boolean)
      .join('\n')
      .toLowerCase();

    if (featuredSet.has(rec.wylie)) {
      const previewSource: 'ry' | 'iw' | '84000' | 'tcm' | 'verb' = inRy
        ? 'ry'
        : inIw
        ? 'iw'
        : in84000
        ? '84000'
        : inTcm
        ? 'tcm'
        : 'verb';
      featuredHits.push({
        wylie: rec.wylie,
        tibetan,
        inRy,
        inIw,
        in84000,
        inTcm,
        inVerb,
        inAll,
        ryCount: rec.ry.length,
        iwCount: rec.iw.length,
        e84Count: e84Entries.length,
        tcmCount: tcmEntries.length,
        verbCount: rec.verb.length,
        preview:
          previewSource === 'ry'
            ? previewRy
            : previewSource === 'iw'
            ? previewIw
            : previewSource === '84000'
            ? preview84000
            : previewSource === 'tcm'
            ? previewTcm
            : previewVerb,
        previewSource,
        matchType: 'exact',
      });
    }

    const row = `(${id},${sqlString(rec.wylie)},${sqlString(rec.wylieLower)},${sqlString(tibetan)},${sqlString(letter)},${syllableCount},${inRy ? 1 : 0},${inIw ? 1 : 0},${in84000 ? 1 : 0},${inTcm ? 1 : 0},${inVerb ? 1 : 0},${inAll ? 1 : 0},${sourceCount},${sqlString(previewRy)},${sqlString(previewIw)},${sqlString(preview84000)},${sqlString(previewTcm)},${sqlString(previewVerb)},${rec.ry.length},${rec.iw.length},${e84Entries.length},${tcmEntries.length},${rec.verb.length},${sqlString(JSON.stringify(rec.ry))},${sqlString(JSON.stringify(rec.iw))},${sqlString(JSON.stringify(e84Entries))},${sqlString(JSON.stringify(e84Skt))},${sqlString(JSON.stringify(e84SynKeys))},${sqlString(JSON.stringify(tcmEntries))},${sqlString(JSON.stringify(rec.verb))},${sqlString(JSON.stringify(verbInfo))},${sqlString(JSON.stringify(verbStemInfo))},${sqlString(ryText)},${sqlString(iwText)},${sqlString(e84Text)},${sqlString(verbText)})`;
    const rowBytes = Buffer.byteLength(row, 'utf8');
    const separatorBytes = batchValues.length > 0 ? Buffer.byteLength(',\n', 'utf8') : 0;
    if (rowBytes + INSERT_OVERHEAD > MAX_INSERT_BYTES) {
      throw new Error(`Entry "${rec.wylie}" exceeds the D1 insert statement size limit.`);
    }
    if (
      batchValues.length > 0 &&
      (batchValues.length >= ROWS_PER_INSERT ||
        batchBytes + separatorBytes + rowBytes > MAX_INSERT_BYTES)
    ) {
      flushBatch();
    }
    batchValues.push(row);
    batchBytes +=
      (batchValues.length > 1 ? Buffer.byteLength(',\n', 'utf8') : 0) + rowBytes;

    if (batchValues.length >= ROWS_PER_INSERT) {
      flushBatch();
      if (chunkBytes >= MAX_CHUNK_BYTES) {
        flushChunk();
      }
    }
  }

  flushChunk();

  // Final FTS5 index rebuild chunk (faster & smaller than triggers during bulk upload)
  const ftsFile = path.join(SEED_DIR, '999-rebuild-fts.sql');
  fs.writeFileSync(
    ftsFile,
    "INSERT INTO entries_fts(entries_fts) VALUES('rebuild');\n",
    'utf8'
  );

  // Order featured terms to match curated sequence
  const orderedFeatured = FEATURED_WYLIE_TERMS.map((t) =>
    featuredHits.find((h) => h.wylie === t)
  ).filter(Boolean);

  const meta = {
    totalHeadwords: records.length,
    ryEntries: rawCounts.ry,
    ryHeadwords,
    iwEntries: rawCounts.iw,
    iwHeadwords,
    e84DictEntries: rawCounts.e84Dict,
    e84DefEntries: rawCounts.e84Defs,
    e84SktEntries: rawCounts.e84Skt,
    e84SynEntries: rawCounts.e84Syn,
    e84Headwords,
    tcmEntries: rawCounts.tcm,
    tcmHeadwords,
    verbEntries: rawCounts.verb,
    verbHeadwords,
    sharedHeadwords,
    letterCounts,
    featured: orderedFeatured,
  };

  fs.mkdirSync(path.dirname(META_OUT), {recursive: true});
  fs.writeFileSync(
    META_OUT,
    `// Generated by scripts/build-d1-seed.ts — do not edit manually.\n` +
      `import type {LexiconMeta} from '../src/types';\n\n` +
      `export const LEXICON_META: LexiconMeta = ${JSON.stringify(meta, null, 2)};\n`,
    'utf8'
  );

  const files = fs.readdirSync(SEED_DIR).sort();
  const totalBytes = files.reduce(
    (sum, f) => sum + fs.statSync(path.join(SEED_DIR, f)).size,
    0
  );
  console.log(
    `Generated ${files.length} SQL files (${(totalBytes / 1024 / 1024).toFixed(1)} MB total) + worker/meta.ts in ${Date.now() - t0}ms — ${records.length.toLocaleString()} unique headwords.`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
