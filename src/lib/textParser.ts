export interface DefinitionToken {
  type: 'text' | 'ref' | 'note';
  value: string;
  lookupKey?: string;
}

/**
 * Splits a Rangjung Yeshe / Ives Waldo definition into plain prose,
 * inline `{wylie}` cross-references, and `[editorial notes]` while
 * keeping everything safe for declarative React rendering.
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

export function formatSourceLabel(inRy: boolean, inIw: boolean): string {
  if (inRy && inIw) return 'Rangjung Yeshe · Ives Waldo';
  if (inRy) return 'Rangjung Yeshe';
  if (inIw) return 'Ives Waldo';
  return 'Unindexed';
}

export function formatCompactSource(inRy: boolean, inIw: boolean): string {
  if (inRy && inIw) return 'RY · IW';
  if (inRy) return 'RY';
  if (inIw) return 'IW';
  return '—';
}

export function stripMarkupForExport(text: string): string {
  return text.replace(/\{([^}]+)\}/g, '$1').replace(/\s+/g, ' ').trim();
}
