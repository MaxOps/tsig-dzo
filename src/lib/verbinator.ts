import type {VerbInfo} from '../types.ts';

function extractBracedTerms(line: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const re = /\{([^}]+)\}/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(line)) !== null) {
    const term = match[1].replace(/\s+/g, ' ').trim();
    if (!term || term === '-' || term.length > 48) continue;
    const key = term.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(term);
  }
  return out;
}

/**
 * Unescapes literal `\n` sequences used in Christian Steinert's Verbinator file.
 */
export function unescapeVerbinatorText(raw: string): string {
  return raw.replace(/\\n/g, '\n').trim();
}

/**
 * Parses a single Nathan Hill Verbinator entry into structured stems,
 * transitivity, volition, syntactic frames, meaning, and stem cross-references.
 */
export function parseVerbinatorEntry(raw: string): VerbInfo {
  const text = unescapeVerbinatorText(raw);
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);

  const info: VerbInfo = {
    present: [],
    past: [],
    future: [],
    imperative: [],
    syntaxFrames: [],
  };

  let hasTrans = false;
  let hasIntrans = false;
  let hasVol = false;
  let hasInvol = false;
  const syntaxSeen = new Set<string>();

  for (const line of lines) {
    if (/^Present:/i.test(line)) {
      info.present.push(...extractBracedTerms(line.replace(/^Present:\s*/i, '')));
    } else if (/^Past:/i.test(line)) {
      info.past.push(...extractBracedTerms(line.replace(/^Past:\s*/i, '')));
    } else if (/^Future:/i.test(line)) {
      info.future.push(...extractBracedTerms(line.replace(/^Future:\s*/i, '')));
    } else if (/^Imperative:/i.test(line)) {
      info.imperative.push(...extractBracedTerms(line.replace(/^Imperative:\s*/i, '')));
    } else if (/^Meaning:/i.test(line)) {
      const m = line.replace(/^Meaning:\s*/i, '').trim();
      if (m) info.meaning = info.meaning ? `${info.meaning} ${m}` : m;
    } else if (/^Auxil+ary:/i.test(line)) {
      info.isAuxiliary = true;
    } else if (/^Syntax:/i.test(line)) {
      const re = /\[([^\]]+)\]/g;
      let m: RegExpExecArray | null;
      while ((m = re.exec(line)) !== null) {
        const frame = m[1].trim();
        if (frame && !syntaxSeen.has(frame.toLowerCase())) {
          syntaxSeen.add(frame.toLowerCase());
          info.syntaxFrames.push(frame);
        }
      }
    }

    if (/\bTransitive:/i.test(line)) hasTrans = true;
    if (/\bIntransitive:/i.test(line)) hasIntrans = true;
    if (/\bVoluntary:/i.test(line)) hasVol = true;
    if (/\bInvoluntary:/i.test(line)) hasInvol = true;

    const xrefMatch = line.match(
      /gives?\s+as\s+(?:the\s+|a\s+)?(present|past|future|imperative)\s+(?:of|to)\s+\{([^}]+)\}/i
    );
    if (xrefMatch && !info.crossRefLemma) {
      info.crossRefTense = xrefMatch[1].toLowerCase();
      info.crossRefLemma = xrefMatch[2].replace(/\s+/g, ' ').trim();
    }
  }

  // Deduplicate stems preserving order
  info.present = Array.from(new Set(info.present));
  info.past = Array.from(new Set(info.past));
  info.future = Array.from(new Set(info.future));
  info.imperative = Array.from(new Set(info.imperative));

  if (hasTrans && hasIntrans) info.transitivity = 'both';
  else if (hasTrans) info.transitivity = 'transitive';
  else if (hasIntrans) info.transitivity = 'intransitive';

  if (hasVol && hasInvol) info.volition = 'both';
  else if (hasVol) info.volition = 'voluntary';
  else if (hasInvol) info.volition = 'involuntary';

  return info;
}

/**
 * Produces a concise readable preview from a raw Verbinator entry,
 * preferring the Meaning line or cross-reference over raw stem citations.
 */
export function formatVerbinatorPreview(raw: string): string {
  const info = parseVerbinatorEntry(raw);
  if (info.meaning) {
    return info.meaning;
  }
  if (info.crossRefLemma && info.crossRefTense) {
    return `${info.crossRefTense} stem of ${info.crossRefLemma}`;
  }
  const firstLine = unescapeVerbinatorText(raw).split('\n').find(Boolean) ?? '';
  return firstLine.replace(/\{([^}]+)\}/g, '$1').trim();
}
