import type {SavedBookmark, SavedExplanation, ScriptDisplay} from '../types';

const BOOKMARKS_KEY = 'tsig_dzod_bookmarks_v1';
const EXPLANATIONS_KEY = 'tsig_dzod_explanations_v1';
const HISTORY_KEY = 'tsig_dzod_history_v1';
const THEME_KEY = 'tsig_dzod_theme_v1';
const SCRIPT_KEY = 'tsig_dzod_script_v1';

export function loadBookmarks(): SavedBookmark[] {
  try {
    const raw = localStorage.getItem(BOOKMARKS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveBookmarks(items: SavedBookmark[]): void {
  try {
    localStorage.setItem(BOOKMARKS_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadSavedExplanations(): SavedExplanation[] {
  try {
    const raw = localStorage.getItem(EXPLANATIONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveSavedExplanations(items: SavedExplanation[]): void {
  try {
    localStorage.setItem(EXPLANATIONS_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadRecentTerms(): string[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, 16) : [];
  } catch {
    return [];
  }
}

export function saveRecentTerms(terms: string[]): void {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(terms.slice(0, 16)));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadTheme(): 'light' | 'dark' {
  try {
    const stored = localStorage.getItem(THEME_KEY);
    if (stored === 'dark' || stored === 'light') return stored;
  } catch {
    // ignore
  }
  return 'light';
}

export function saveTheme(theme: 'light' | 'dark'): void {
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // ignore
  }
}

export function loadScriptDisplay(): ScriptDisplay {
  try {
    const stored = localStorage.getItem(SCRIPT_KEY);
    if (stored === 'both' || stored === 'tibetan' || stored === 'wylie') return stored;
  } catch {
    // ignore
  }
  return 'both';
}

export function saveScriptDisplay(mode: ScriptDisplay): void {
  try {
    localStorage.setItem(SCRIPT_KEY, mode);
  } catch {
    // ignore
  }
}
