export interface DefinitionToken {
  type: 'text' | 'ref' | 'note';
  value: string;
  lookupKey?: string;
}

/**
 * Splits a dictionary definition into plain prose, inline `{wylie}`
 * cross-references, and `[editorial notes]` for safe React rendering.
 */
export function tokenizeDefinition(text: string): DefinitionToken[] {
  const tokens: DefinitionToken[] = [];
  let i = 0;
  let buffer = '';

  const flush = () => {
    if (buffer) {
      tokens.push({type: 'text', value: buffer});
      buffer = '';
    }
  };

  while (i < text.length) {
    const ch = text[i];

    if (ch === '{') {
      const end = text.indexOf('}', i + 1);
      if (end !== -1 && end - i <= 90) {
        flush();
        const rawInner = text.slice(i + 1, end);
        const lookupKey = rawInner
          .trim()
          .replace(/^\/+\s*/, '')
          .replace(/^\*|\*$/g, '')
          .replace(/[/_;,.:]+$/g, '')
          .trim();
        tokens.push({
          type: 'ref',
          value: rawInner.trim(),
          lookupKey,
        });
        i = end + 1;
        continue;
      }
    }

    if (ch === '[') {
      const end = text.indexOf(']', i + 1);
      if (end !== -1 && end - i <= 260 && !text.slice(i + 1, end).includes('{')) {
        flush();
        tokens.push({
          type: 'note',
          value: text.slice(i, end + 1),
        });
        i = end + 1;
        continue;
      }
    }

    buffer += ch;
    i++;
  }

  flush();
  return tokens;
}

export function formatSourceLabel(
  inRy: boolean,
  inIw: boolean,
  in84000 = false,
  inTcm = false,
  inDm = false,
  inVerb = false
): string {
  const parts: string[] = [];
  if (inRy) parts.push('Rangjung Yeshe');
  if (inIw) parts.push('Ives Waldo');
  if (in84000) parts.push('84000');
  if (inTcm) parts.push('Tshig Mdzod Chen Mo');
  if (inVerb) parts.push('Verbinator');
  if (inDm) parts.push('Dharmamitra');
  return parts.length > 0 ? parts.join(' · ') : 'Unindexed';
}

export function formatCompactSource(
  inRy: boolean,
  inIw: boolean,
  in84000 = false,
  inTcm = false,
  inDm = false,
  inVerb = false
): string {
  const parts: string[] = [];
  if (inRy) parts.push('RY');
  if (inIw) parts.push('IW');
  if (in84000) parts.push('84000');
  if (inTcm) parts.push('TCM');
  if (inVerb) parts.push('VN');
  if (inDm) parts.push('DM');
  return parts.length > 0 ? parts.join(' · ') : '—';
}

export function stripMarkupForExport(text: string): string {
  return text
    .replace(/^<(person|place|term|text)>\s*/i, '')
    .replace(/\{([^}]+)\}/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}
