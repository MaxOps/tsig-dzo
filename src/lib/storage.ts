import type {SavedBookmark, SavedExplanation, SavedPassage} from '../types';

const BOOKMARKS_KEY = 'tsig_dzod_bookmarks_v1';
const EXPLANATIONS_KEY = 'tsig_dzod_explanations_v1';
const PASSAGES_KEY = 'tsig_dzod_passages_v1';
const HISTORY_KEY = 'tsig_dzod_history_v1';
const PHRASES_HISTORY_KEY = 'tsig_dzod_phrases_history_v1';
const THEME_KEY = 'tsig_dzod_theme_v1';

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

export function loadSavedPassages(): SavedPassage[] {
  try {
    const raw = localStorage.getItem(PASSAGES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveSavedPassages(items: SavedPassage[]): void {
  try {
    localStorage.setItem(PASSAGES_KEY, JSON.stringify(items));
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

export function loadRecentPhrases(): string[] {
  try {
    const raw = localStorage.getItem(PHRASES_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === 'string' && Boolean(item.trim())).slice(0, 12)
      : [];
  } catch {
    return [];
  }
}

export function saveRecentPhrases(phrases: string[]): void {
  try {
    localStorage.setItem(PHRASES_HISTORY_KEY, JSON.stringify(phrases.slice(0, 12)));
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
