export type LexiconSource = 'ry' | 'iw' | '84000' | 'tcm' | 'verb' | 'dm';

interface EwtsConverter {
  to_ewts(input: string): string;
}

const TIBETAN_REGEX = /[\u0F00-\u0FFF]/;

export function containsTibetan(input: string): boolean {
  return TIBETAN_REGEX.test(input);
}

export function cleanWylieKey(raw: string): string {
  return raw
    .trim()
    .replace(/\uFEFF/g, '')
    .replace(/\s+/g, ' ')
    .replace(/[/_]+$/g, '')
    .trim();
}

export function normalizeForLookup(raw: string): string {
  return cleanWylieKey(raw)
    .replace(/^\/+\s*/, '')
    .replace(/^\*|\*$/g, '')
    .replace(/[;,.:]+$/g, '')
    .trim();
}

export function toWylieFromInput(input: string, converter: EwtsConverter): string {
  const trimmed = input.trim();
  if (!trimmed) return '';
  if (containsTibetan(trimmed)) {
    try {
      return cleanWylieKey(converter.to_ewts(trimmed).replace(/[/_]+/g, ' ').replace(/\s+/g, ' '));
    } catch {
      return trimmed;
    }
  }
  return cleanWylieKey(trimmed);
}

export function getLetterBucket(wylieLower: string): string {
  if (!wylieLower) return 'other';
  const ch = wylieLower[0];
  if (ch === "'" || ch === '’' || ch === '`') return "'";
  if (ch >= 'a' && ch <= 'z') return ch;
  return 'other';
}

export const TIBETAN_ALPHABET = [
  'ཀ', 'ཁ', 'ག', 'ང',
  'ཅ', 'ཆ', 'ཇ', 'ཉ',
  'ཏ', 'ཐ', 'ད', 'ན',
  'པ', 'ཕ', 'བ', 'མ',
  'ཙ', 'ཚ', 'ཛ', 'ཝ',
  'ཞ', 'ཟ', 'འ', 'ཡ',
  'ར', 'ལ', 'ཤ', 'ས',
  'ཧ', 'ཨ',
] as const;

export const TIBETAN_LETTER_TO_WYLIE_BUCKETS: Readonly<Record<string, string[]>> = {
  'ཀ': ['k'],
  'ཁ': ['k'],
  'ག': ['g'],
  'ང': ['n'],
  'ཅ': ['c'],
  'ཆ': ['c'],
  'ཇ': ['j'],
  'ཉ': ['n'],
  'ཏ': ['t'],
  'ཐ': ['t'],
  'ད': ['d'],
  'ན': ['n'],
  'པ': ['p'],
  'ཕ': ['p'],
  'བ': ['b'],
  'མ': ['m'],
  'ཙ': ['t'],
  'ཚ': ['t'],
  'ཛ': ['d'],
  'ཝ': ['w', 'v'],
  'ཞ': ['z'],
  'ཟ': ['z'],
  'འ': ["'"],
  'ཡ': ['y'],
  'ར': ['r'],
  'ལ': ['l'],
  'ཤ': ['s'],
  'ས': ['s'],
  'ཧ': ['h'],
  'ཨ': ['a', 'e', 'i', 'o', 'u'],
};

export function isTibetanAlphabetLetter(letter: string): boolean {
  return Object.prototype.hasOwnProperty.call(TIBETAN_LETTER_TO_WYLIE_BUCKETS, letter);
}

export function extractCrossRefTerms(definitions: string[]): string[] {
  const found = new Set<string>();
  const crossRefRegex = /\{([^}]+)\}/g;
  for (const def of definitions) {
    let match: RegExpExecArray | null;
    while ((match = crossRefRegex.exec(def)) !== null) {
      const cleaned = normalizeForLookup(match[1]);
      if (cleaned && cleaned.length <= 80 && !cleaned.includes('http')) {
        found.add(cleaned);
      }
    }
    crossRefRegex.lastIndex = 0;
  }
  return Array.from(found);
}

export function parseActiveDicts(raw: string): Set<LexiconSource> {
  const result = new Set<LexiconSource>();
  for (const part of raw.toLowerCase().split(',')) {
    const trimmed = part.trim();
    if (
      trimmed === 'ry' ||
      trimmed === 'iw' ||
      trimmed === '84000' ||
      trimmed === 'tcm' ||
      trimmed === 'verb' ||
      trimmed === 'dm'
    ) {
      result.add(trimmed);
    }
  }
  if (result.size === 0) {
    result.add('ry');
    result.add('iw');
    result.add('84000');
    result.add('tcm');
    result.add('verb');
    result.add('dm');
  }
  return result;
}
