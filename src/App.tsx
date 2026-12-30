import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {Github, PanelLeft, Search, X} from 'lucide-react';
import type {
  ActiveView,
  AnalyzeResponse,
  AuthStatus,
  DictFilter,
  EntryDetail,
  ExplainResponse,
  LexiconMeta,
  SavedBookmark,
  SavedExplanation,
  SavedPassage,
  ScriptDisplay,
  SearchResponse,
} from './types';
import {formatCompactSource, stripMarkupForExport} from './lib/textParser';
import {formatVerbinatorPreview} from './lib/verbinator';
import {
  loadBookmarks,
  loadRecentTerms,
  loadSavedExplanations,
  loadSavedPassages,
  loadTheme,
  saveBookmarks,
  saveRecentTerms,
  saveSavedExplanations,
  saveSavedPassages,
  saveTheme,
} from './lib/storage';
import {EntryCanvas} from './components/EntryCanvas';
import {PhraseReaderView} from './components/PhraseReaderView';
import {BrowseView} from './components/BrowseView';
import {SavedView} from './components/SavedView';
import {SourcesView} from './components/SourcesView';
import {LexiconSourcePill} from './components/LexiconSourcePill';
import {AdminAuthModal} from './components/AdminAuthModal';
import {apiFetch, setAdminToken} from './lib/api';

const DEFAULT_ENTRY = 'ka la ping ka';

export default function App() {
  const [activeView, setActiveView] = useState<ActiveView>('dictionary');
  const [meta, setMeta] = useState<LexiconMeta | null>(null);

  // Preferences
  const [theme, setTheme] = useState<'light' | 'dark'>(() => loadTheme());
  const scriptDisplay: ScriptDisplay = 'both';

  // Search state
  const [query, setQuery] = useState('');
  const [dictFilter, setDictFilter] = useState<DictFilter>('all');
  const [searchData, setSearchData] = useState<SearchResponse | null>(null);
  const [searching, setSearching] = useState(false);

  // Active entry + back/forward navigation stack
  const [entry, setEntry] = useState<EntryDetail | null>(null);
  const [loadingEntry, setLoadingEntry] = useState(true);
  const [entryError, setEntryError] = useState<string | null>(null);
  const [missingTerm, setMissingTerm] = useState<string | null>(null);
  const [navHistory, setNavHistory] = useState<string[]>([]);
  const [navIndex, setNavIndex] = useState(-1);

  // Persistent local data
  const [bookmarks, setBookmarks] = useState<SavedBookmark[]>(() => loadBookmarks());
  const [savedExplanations, setSavedExplanations] = useState<SavedExplanation[]>(() =>
    loadSavedExplanations()
  );
  const [savedPassages, setSavedPassages] = useState<SavedPassage[]>(() =>
    loadSavedPassages()
  );
  const [explanationToOpen, setExplanationToOpen] = useState<SavedExplanation | null>(null);
  const [passageToOpen, setPassageToOpen] = useState<SavedPassage | null>(null);
  const [recentTerms, setRecentTerms] = useState<string[]>(() => loadRecentTerms());

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const entryRequestIdRef = useRef(0);
  const currentEntryWylieRef = useRef<string | null>(null);
  const hadQueryRef = useRef(false);
  const [headerVisible, setHeaderVisible] = useState(true);
  const lastScrollYRef = useRef(0);
  const [resultsDrawerOpen, setResultsDrawerOpen] = useState(false);

  // Admin auth state (session token kept strictly in JS memory)
  const [authStatus, setAuthStatus] = useState<AuthStatus>({
    configured: false,
    needsSetup: false,
    authenticated: false,
    source: 'none',
  });
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalNotice, setAuthModalNotice] = useState<string | null>(null);

  // Sync dark mode class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    saveTheme(theme);
  }, [theme]);

  useEffect(() => {
    saveBookmarks(bookmarks);
  }, [bookmarks]);

  useEffect(() => {
    saveSavedExplanations(savedExplanations);
  }, [savedExplanations]);

  useEffect(() => {
    saveSavedPassages(savedPassages);
  }, [savedPassages]);

  useEffect(() => {
    saveRecentTerms(recentTerms);
  }, [recentTerms]);

  const bookmarkedSet = useMemo(
    () => new Set(bookmarks.map((b) => b.wylie)),
    [bookmarks]
  );

  const savedExplanationIds = useMemo(
    () => new Set(savedExplanations.map((ex) => ex.id)),
    [savedExplanations]
  );

  const savedPassageIds = useMemo(
    () => new Set(savedPassages.map((p) => p.id)),
    [savedPassages]
  );

  const {scopedEntry, scopedEntryMissing} = useMemo<{
    scopedEntry: EntryDetail | null;
    scopedEntryMissing: boolean;
  }>(() => {
    if (!entry || dictFilter === 'all' || dictFilter === 'shared') {
      return {scopedEntry: entry, scopedEntryMissing: false};
    }

    const hasSource =
      (dictFilter === 'ry' && entry.inRy) ||
      (dictFilter === 'iw' && entry.inIw) ||
      (dictFilter === '84000' && entry.in84000) ||
      (dictFilter === 'tcm' && entry.inTcm) ||
      (dictFilter === 'verb' && Boolean(entry.inVerb) && (entry.verb?.length ?? 0) > 0) ||
      (dictFilter === 'dm' && Boolean(entry.inDm) && (entry.dm?.length ?? 0) > 0);

    if (!hasSource) {
      return {scopedEntry: null, scopedEntryMissing: true};
    }

    const matchesFilter = (item: {
      inRy: boolean;
      inIw: boolean;
      in84000: boolean;
      inTcm: boolean;
      inVerb?: boolean;
      inDm?: boolean;
    }) =>
      (dictFilter === 'ry' && item.inRy) ||
      (dictFilter === 'iw' && item.inIw) ||
      (dictFilter === '84000' && item.in84000) ||
      (dictFilter === 'tcm' && item.inTcm) ||
      (dictFilter === 'verb' && Boolean(item.inVerb)) ||
      (dictFilter === 'dm' && Boolean(item.inDm));

    const onlyFlags = {
      inRy: dictFilter === 'ry',
      inIw: dictFilter === 'iw',
      in84000: dictFilter === '84000',
      inTcm: dictFilter === 'tcm',
      inVerb: dictFilter === 'verb',
      inDm: dictFilter === 'dm',
    };

    return {
      scopedEntry: {
        ...entry,
        ...onlyFlags,
        inAll: false,
        ry: dictFilter === 'ry' ? entry.ry : [],
        iw: dictFilter === 'iw' ? entry.iw : [],
        e84Entries: dictFilter === '84000' ? entry.e84Entries : [],
        e84Sanskrit: dictFilter === '84000' ? entry.e84Sanskrit : [],
        e84Synonyms: dictFilter === '84000' ? entry.e84Synonyms : [],
        tcm: dictFilter === 'tcm' ? entry.tcm : [],
        verb: dictFilter === 'verb' ? entry.verb : [],
        verbInfo: dictFilter === 'verb' ? entry.verbInfo : [],
        dm: dictFilter === 'dm' ? entry.dm : [],
        componentTerms: entry.componentTerms.filter(matchesFilter),
        relatedCompounds: entry.relatedCompounds.filter(matchesFilter),
      },
      scopedEntryMissing: false,
    };
  }, [entry, dictFilter]);

  // Load corpus metadata and admin auth status
  useEffect(() => {
    apiFetch('/api/meta')
      .then((r) => (r.ok ? r.json() : null))
      .then((data: LexiconMeta | null) => {
        if (data) setMeta(data);
      })
      .catch(() => {
        // Silent retry unavailable on initial load
      });
    apiFetch('/api/auth/status')
      .then((r) => (r.ok ? r.json() : null))
      .then((data: AuthStatus | null) => {
        if (data) setAuthStatus(data);
      })
      .catch(() => {
        // Ignore initial auth status failure
      });
  }, []);

  const handleOpenAdminModal = useCallback((notice?: string) => {
    setAuthModalNotice(notice ?? null);
    setAuthModalOpen(true);
  }, []);

  const handleAuthExpired = useCallback(() => {
    setAdminToken(null);
    setAuthStatus((prev) => ({...prev, authenticated: false}));
    setAuthModalNotice('Your admin session ended. Sign in again to make changes.');
    setAuthModalOpen(true);
  }, []);

  const fetchEntry = useCallback(async (wylie: string) => {
    const reqId = ++entryRequestIdRef.current;
    setLoadingEntry(true);
    setEntryError(null);
    setMissingTerm(null);
    try {
      const resp = await apiFetch(`/api/entry?wylie=${encodeURIComponent(wylie)}`);
      if (reqId !== entryRequestIdRef.current) return;
      if (!resp.ok) {
        const err = await resp.json().catch(() => ({}));
        if (reqId !== entryRequestIdRef.current) return;
        currentEntryWylieRef.current = null;
        setEntry(null);
        setMissingTerm(err.wylie || wylie);
        setEntryError(
          err.error ||
            'No exact entry found in Rangjung Yeshe, Ives Waldo, 84000, Tshig Mdzod Chen Mo, Verbinator, or Dharmamitra.'
        );
      } else {
        const data: EntryDetail = await resp.json();
        if (reqId !== entryRequestIdRef.current) return;
        currentEntryWylieRef.current = data.wylie;
        setEntry(data);
        setRecentTerms((prev) => [data.wylie, ...prev.filter((t) => t !== data.wylie)].slice(0, 12));
      }
    } catch {
      if (reqId !== entryRequestIdRef.current) return;
      currentEntryWylieRef.current = null;
      setEntry(null);
      setMissingTerm(wylie);
      setEntryError('Could not reach the dictionary server.');
    } finally {
      if (reqId === entryRequestIdRef.current) {
        setLoadingEntry(false);
      }
    }
  }, []);

  const selectTerm = useCallback(
    (wylie: string, options?: {switchToDictionary?: boolean; skipHistory?: boolean}) => {
      const target = wylie.trim();
      if (!target) return;
      if (options?.switchToDictionary) {
        setActiveView('dictionary');
      }
      if (!options?.skipHistory) {
        setNavHistory((prev) => {
          const base = prev.slice(0, navIndex + 1);
          if (base[base.length - 1] === target) return base;
          const next = [...base, target].slice(-40);
          setNavIndex(next.length - 1);
          return next;
        });
      }
      void fetchEntry(target);
    },
    [fetchEntry, navIndex]
  );

  // Initial entry load
  useEffect(() => {
    setNavHistory([DEFAULT_ENTRY]);
    setNavIndex(0);
    void fetchEntry(DEFAULT_ENTRY);
  }, [fetchEntry]);

  // Debounced live search
  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setSearchData(null);
      setSearching(false);
      if (hadQueryRef.current) {
        hadQueryRef.current = false;
        entryRequestIdRef.current++;
        currentEntryWylieRef.current = null;
        setEntry(null);
        setEntryError(null);
        setMissingTerm(null);
        setLoadingEntry(false);
      }
      return;
    }

    hadQueryRef.current = true;

    const controller = new AbortController();
    setSearching(true);
    const timer = window.setTimeout(async () => {
      try {
        const params = new URLSearchParams({
          q: trimmed,
          mode: 'auto',
          dict: dictFilter,
          limit: '50',
        });
        const resp = await apiFetch(`/api/search?${params.toString()}`, {
          signal: controller.signal,
        });
        if (resp.ok) {
          const data: SearchResponse = await resp.json();
          if (controller.signal.aborted) return;
          setSearchData(data);
          const first = data.results[0];
          if (first && first.wylie !== currentEntryWylieRef.current) {
            void fetchEntry(first.wylie);
          }
        }
      } catch {
        // Request aborted
      } finally {
        if (!controller.signal.aborted) {
          setSearching(false);
        }
      }
    }, 140);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query, dictFilter, fetchEntry]);

  // In Phrases and Browse, keep the primary navigation tucked away while the
  // sticky toolbar/scrollspy takes over. Other views reveal on scroll up.
  useEffect(() => {
    lastScrollYRef.current = Math.max(window.scrollY, 0);
    const handleScroll = () => {
      const currentY = Math.max(window.scrollY, 0);
      if (currentY <= 60) {
        setHeaderVisible(true);
        lastScrollYRef.current = currentY;
        return;
      }
      if (activeView === 'reader' || activeView === 'browse') {
        setHeaderVisible(false);
        lastScrollYRef.current = currentY;
        return;
      }
      const delta = currentY - lastScrollYRef.current;
      if (Math.abs(delta) < 6) return;
      setHeaderVisible(delta < 0);
      lastScrollYRef.current = currentY;
    };
    window.addEventListener('scroll', handleScroll, {passive: true});
    return () => window.removeEventListener('scroll', handleScroll);
  }, [activeView]);

  useEffect(() => {
    setHeaderVisible(true);
    setResultsDrawerOpen(false);
    lastScrollYRef.current = Math.max(window.scrollY, 0);
  }, [activeView]);

  // Close mobile results drawer on Escape and lock body scroll while open
  useEffect(() => {
    if (!resultsDrawerOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setResultsDrawerOpen(false);
    };
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleEsc);
    };
  }, [resultsDrawerOpen]);

  // Keyboard shortcut: "/" focuses search input
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (
        e.key === '/' &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA'
      ) {
        e.preventDefault();
        setActiveView('dictionary');
        window.setTimeout(() => searchInputRef.current?.focus(), 0);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, []);

  const handleBack = () => {
    if (navIndex <= 0) return;
    const nextIdx = navIndex - 1;
    setNavIndex(nextIdx);
    void fetchEntry(navHistory[nextIdx]);
  };

  const handleForward = () => {
    if (navIndex >= navHistory.length - 1) return;
    const nextIdx = navIndex + 1;
    setNavIndex(nextIdx);
    void fetchEntry(navHistory[nextIdx]);
  };

  const handleToggleBookmark = (item: EntryDetail) => {
    setBookmarks((prev) => {
      const exists = prev.some((b) => b.wylie === item.wylie);
      if (exists) {
        return prev.filter((b) => b.wylie !== item.wylie);
      }
      const next: SavedBookmark = {
        wylie: item.wylie,
        tibetan: item.tibetan,
        inRy: item.inRy,
        inIw: item.inIw,
        in84000: item.in84000,
        inTcm: item.inTcm,
        inVerb: item.inVerb,
        inDm: item.inDm,
        ryPreview: item.ry[0] ? stripMarkupForExport(item.ry[0]).slice(0, 260) : '',
        iwPreview: item.iw[0] ? stripMarkupForExport(item.iw[0]).slice(0, 260) : '',
        e84Preview: item.e84Entries[0]
          ? stripMarkupForExport(item.e84Entries[0].text).slice(0, 260)
          : '',
        tcmPreview: item.tcm[0] ? item.tcm[0].slice(0, 260) : '',
        verbPreview: item.verb?.[0] ? formatVerbinatorPreview(item.verb[0]).slice(0, 260) : '',
        dmPreview: item.dm?.[0] ? item.dm[0].slice(0, 260) : '',
        note: '',
        savedAt: new Date().toISOString(),
      };
      return [next, ...prev];
    });
  };

  const refreshMetaCount = useCallback((dmHeadwords: number) => {
    setMeta((prev) => (prev ? {...prev, dmHeadwords} : prev));
  }, []);

  const handleDeleteCustomEntry = useCallback(
    async (wylie: string) => {
      try {
        const resp = await apiFetch(
          `/api/custom-entries?wylie=${encodeURIComponent(wylie)}`,
          {method: 'DELETE'}
        );
        if (resp.status === 401) {
          handleAuthExpired();
          return;
        }
        if (!resp.ok) return;
        const data = (await resp.json().catch(() => ({}))) as {dmHeadwords?: number};
        if (typeof data.dmHeadwords === 'number') {
          refreshMetaCount(data.dmHeadwords);
        }
        if (currentEntryWylieRef.current?.toLowerCase() === wylie.toLowerCase()) {
          setEntry(null);
          setEntryError('This Dharmamitra entry was removed.');
          setMissingTerm(wylie);
        }
      } catch {
        // Ignore network failure
      }
    },
    [handleAuthExpired, refreshMetaCount]
  );

  const handleRemoveBookmark = (wylie: string) => {
    setBookmarks((prev) => prev.filter((b) => b.wylie !== wylie));
  };

  const handleToggleSaveExplanation = (item: ExplainResponse) => {
    const id = item.tibetan || item.wylie;
    if (!id) return;
    setSavedExplanations((prev) => {
      if (prev.some((ex) => ex.id === id)) {
        return prev.filter((ex) => ex.id !== id);
      }
      const next: SavedExplanation = {
        id,
        tibetan: item.tibetan,
        wylie: item.wylie,
        translation: item.translation,
        explanation: item.explanation,
        note: '',
        savedAt: new Date().toISOString(),
      };
      return [next, ...prev];
    });
  };

  const handleRemoveExplanation = (id: string) => {
    setSavedExplanations((prev) => prev.filter((ex) => ex.id !== id));
  };

  const handleUpdateExplanationNote = (id: string, note: string) => {
    setSavedExplanations((prev) =>
      prev.map((ex) => (ex.id === id ? {...ex, note} : ex))
    );
  };

  const handleOpenExplanation = (item: SavedExplanation) => {
    setExplanationToOpen(item);
    setActiveView('reader');
  };

  const handleClearInitialExplanation = useCallback(() => {
    setExplanationToOpen(null);
  }, []);

  const handleToggleSavePassage = (analysis: AnalyzeResponse) => {
    const id = analysis.original.trim();
    if (!id) return;
    const words = analysis.segments.filter((s) => !s.isPunctuation);
    const matched = words.filter((s) => s.found).length;
    setSavedPassages((prev) => {
      if (prev.some((p) => p.id === id)) {
        return prev.filter((p) => p.id !== id);
      }
      const next: SavedPassage = {
        id,
        original: analysis.original,
        tibetan: analysis.fullTibetan,
        wylie: analysis.normalizedWylie,
        segmenter: analysis.segmenter === 'actib' ? 'actib' : 'dp',
        segmentCount: words.length,
        matchedCount: matched,
        note: '',
        savedAt: new Date().toISOString(),
      };
      return [next, ...prev];
    });
  };

  const handleRemovePassage = (id: string) => {
    setSavedPassages((prev) => prev.filter((p) => p.id !== id));
  };

  const handleUpdatePassageNote = (id: string, note: string) => {
    setSavedPassages((prev) => prev.map((p) => (p.id === id ? {...p, note} : p)));
  };

  const handleOpenPassage = (item: SavedPassage) => {
    setPassageToOpen(item);
    setActiveView('reader');
  };

  const handleClearInitialPassage = useCallback(() => {
    setPassageToOpen(null);
  }, []);

  const handleUpdateNote = (wylie: string, note: string) => {
    setBookmarks((prev) =>
      prev.map((b) => (b.wylie === wylie ? {...b, note} : b))
    );
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchData && searchData.results.length > 0) {
      selectTerm(searchData.results[0].wylie);
    } else if (query.trim()) {
      selectTerm(query.trim());
    }
  };

  const navItems: Array<{id: ActiveView; label: string}> = [
    {id: 'dictionary', label: 'Words'},
    {id: 'reader', label: 'Phrases'},
    {id: 'browse', label: 'Browse'},
    {id: 'saved', label: 'Saved'},
  ];

  const showingSearchResults = Boolean(query.trim());

  return (
    <div className="min-h-screen flex flex-col bg-[#FBF9F5] text-[#1C1917] dark:bg-[#141210] dark:text-[#F2EFE9]">
      {/* Strict 3-Zone Top Bar */}
      <header
        className={`sticky top-0 z-30 border-b border-stone-200 bg-[#FBF9F5]/95 transition-transform duration-300 ease-in-out motion-reduce:transition-none focus-within:translate-y-0 dark:border-stone-800 dark:bg-[#141210]/95 ${
          headerVisible ? 'translate-y-0' : '-translate-y-full'
        }`}
      >
        <div className="max-w-345 mx-auto px-5 sm:px-6 h-15 flex items-center justify-between gap-8">
          {/* Zone 1: Brand wordmark (single text element) */}
          <button
            type="button"
            onClick={() => setActiveView('dictionary')}
            className="font-display text-[22px] font-semibold tracking-[-0.015em] text-[#1C1917] dark:text-[#F2EFE9] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#8B261D]"
          >
            Tsig Dzöd
          </button>

          {/* Zone 2: Primary navigation */}
          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-6 text-[13.5px] font-medium"
          >
            {navItems.map((item) => {
              const active = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveView(item.id)}
                  className={`py-1 whitespace-nowrap shrink-0 border-b transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#8B261D] ${
                    active
                      ? 'border-[#8B261D] text-[#1C1917] dark:border-[#D97062] dark:text-[#F2EFE9]'
                      : 'border-transparent text-[#6E655D] dark:text-[#A8A095] hover:text-[#1C1917] dark:hover:text-[#F2EFE9]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Compact mobile navigation row */}
        <nav
          aria-label="Mobile navigation"
          className="md:hidden flex items-center gap-5 px-5 py-2 overflow-x-auto border-t border-stone-200/70 dark:border-stone-800/80 text-xs font-medium"
        >
          {navItems.map((item) => {
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveView(item.id)}
                className={`whitespace-nowrap shrink-0 pb-0.5 border-b cursor-pointer ${
                  active
                    ? 'border-[#8B261D] text-[#1C1917] dark:border-[#D97062] dark:text-[#F2EFE9]'
                    : 'border-transparent text-[#6E655D] dark:text-[#A8A095]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>
      </header>

      {/* Main Content */}
      <main className="flex-1">
        {activeView === 'dictionary' && (
          <div className="max-w-345 mx-auto px-5 sm:px-6">
            {/* Search & Workspace Toolbar */}
            <section className="pt-6 pb-5 border-b border-stone-200 dark:border-stone-800">
              <form
                onSubmit={handleSearchSubmit}
                className="relative max-w-4xl flex items-center gap-2.5 pl-4 pr-3 bg-white dark:bg-[#1B1815] border border-stone-300 dark:border-stone-700 rounded-md focus-within:border-[#8B261D] dark:focus-within:border-[#D97062] transition-colors"
              >
                <Search
                  className="w-4.5 h-4.5 text-[#6E655D] dark:text-[#A8A095] shrink-0 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search Wylie (rig pa), Tibetan Unicode (རིག་པ), or English (emptiness)…"
                  aria-label="Search Rangjung Yeshe, Ives Waldo, 84000, Tshig Mdzod Chen Mo, and Verbinator dictionaries"
                  className="flex-1 min-w-0 py-3.5 text-[16px] bg-transparent border-0 text-[#1C1917] dark:text-[#F2EFE9] placeholder:text-[#8A8076] dark:placeholder:text-[#78716C] focus:outline-none"
                />
                <LexiconSourcePill value={dictFilter} onChange={setDictFilter} />
                {query ? (
                  <button
                    type="button"
                    onClick={() => {
                      setQuery('');
                      searchInputRef.current?.focus();
                    }}
                    aria-label="Clear search"
                    className="p-1.5 -mr-1 shrink-0 text-[#6E655D] dark:text-[#A8A095] hover:text-[#1C1917] dark:hover:text-[#F2EFE9] cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                ) : (
                  <kbd
                    aria-hidden="true"
                    className="hidden sm:inline-block shrink-0 px-1.5 py-0.5 text-[11px] font-mono-ref text-[#6E655D] dark:text-[#A8A095] border border-stone-200 dark:border-stone-700 rounded"
                  >
                    /
                  </kbd>
                )}
              </form>

              {/* Quiet Corpus Metadata Line */}
              {meta && (
                <p className="mt-3.5 text-xs text-[#6E655D] dark:text-[#A8A095] tabular-nums">
                  {dictFilter === 'ry' ? (
                    <span>
                      <span className="font-medium text-[#44403C] dark:text-[#D6CFC5]">
                        {meta.ryEntries.toLocaleString()}
                      </span>{' '}
                      Rangjung Yeshe
                    </span>
                  ) : dictFilter === 'iw' ? (
                    <span>
                      <span className="font-medium text-[#44403C] dark:text-[#D6CFC5]">
                        {meta.iwEntries.toLocaleString()}
                      </span>{' '}
                      Ives Waldo
                    </span>
                  ) : dictFilter === '84000' ? (
                    <span>
                      <span className="font-medium text-[#44403C] dark:text-[#D6CFC5]">
                        {meta.e84Headwords.toLocaleString()}
                      </span>{' '}
                      84000
                    </span>
                  ) : dictFilter === 'tcm' ? (
                    <span>
                      <span className="font-medium text-[#44403C] dark:text-[#D6CFC5]">
                        {meta.tcmHeadwords.toLocaleString()}
                      </span>{' '}
                      Tshig Mdzod Chen Mo
                    </span>
                  ) : dictFilter === 'verb' ? (
                    <span>
                      <span className="font-medium text-[#44403C] dark:text-[#D6CFC5]">
                        {(meta.verbEntries ?? 0).toLocaleString()}
                      </span>{' '}
                      Verbinator
                    </span>
                  ) : dictFilter === 'dm' ? (
                    <span>
                      <span className="font-medium text-[#44403C] dark:text-[#D6CFC5]">
                        {(meta.dmHeadwords ?? 0).toLocaleString()}
                      </span>{' '}
                      Dharmamitra
                    </span>
                  ) : dictFilter === 'shared' ? (
                    <span>
                      <span className="font-medium text-[#44403C] dark:text-[#D6CFC5]">
                        {meta.sharedHeadwords.toLocaleString()}
                      </span>{' '}
                      in all four core lexicons
                    </span>
                  ) : (
                    <>
                      <span>
                        <span className="font-medium text-[#44403C] dark:text-[#D6CFC5]">
                          {meta.ryEntries.toLocaleString()}
                        </span>{' '}
                        Rangjung Yeshe
                      </span>
                      <span aria-hidden="true" className="mx-2">·</span>
                      <span>
                        <span className="font-medium text-[#44403C] dark:text-[#D6CFC5]">
                          {meta.iwEntries.toLocaleString()}
                        </span>{' '}
                        Ives Waldo
                      </span>
                      <span aria-hidden="true" className="mx-2">·</span>
                      <span>
                        <span className="font-medium text-[#44403C] dark:text-[#D6CFC5]">
                          {meta.e84Headwords.toLocaleString()}
                        </span>{' '}
                        84000
                      </span>
                      <span aria-hidden="true" className="mx-2">·</span>
                      <span>
                        <span className="font-medium text-[#44403C] dark:text-[#D6CFC5]">
                          {meta.tcmHeadwords.toLocaleString()}
                        </span>{' '}
                        Tshig Mdzod Chen Mo
                      </span>
                      {(meta.verbHeadwords ?? 0) > 0 && (
                        <>
                          <span aria-hidden="true" className="mx-2">·</span>
                          <span>
                            <span className="font-medium text-[#44403C] dark:text-[#D6CFC5]">
                              {(meta.verbHeadwords ?? 0).toLocaleString()}
                            </span>{' '}
                            Verbinator
                          </span>
                        </>
                      )}
                      <span aria-hidden="true" className="mx-2">·</span>
                      <span>
                        <span className="font-medium text-[#44403C] dark:text-[#D6CFC5]">
                          {meta.sharedHeadwords.toLocaleString()}
                        </span>{' '}
                        in core four
                      </span>
                    </>
                  )}
                </p>
              )}
            </section>

            {/* Mobile drawer trigger bar */}
            {(showingSearchResults || recentTerms.length > 0) && (
              <div className="lg:hidden flex items-center justify-between gap-3 py-2.5 border-b border-stone-200 dark:border-stone-800">
                <button
                  type="button"
                  onClick={() => setResultsDrawerOpen(true)}
                  aria-expanded={resultsDrawerOpen}
                  aria-controls="dictionary-aside-drawer"
                  className="inline-flex items-center gap-2 text-xs font-medium text-[#44403C] dark:text-[#D6CFC5] hover:text-[#8B261D] dark:hover:text-[#E28376] transition-colors cursor-pointer"
                >
                  <PanelLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span className="tabular-nums">
                    {showingSearchResults
                      ? searching
                        ? 'Searching…'
                        : searchData
                        ? `Results (${searchData.total.toLocaleString()})`
                        : 'Results'
                      : `Recently viewed (${Math.min(recentTerms.length, 8)})`}
                  </span>
                </button>
              </div>
            )}

            {/* Mobile drawer backdrop */}
            <div
              aria-hidden="true"
              onClick={() => setResultsDrawerOpen(false)}
              className={`fixed inset-0 z-40 bg-black/35 dark:bg-black/55 transition-opacity duration-300 ease-in-out motion-reduce:transition-none lg:hidden ${
                resultsDrawerOpen
                  ? 'opacity-100 pointer-events-auto'
                  : 'opacity-0 pointer-events-none'
              }`}
            />

            {/* Two-Column Asymmetric Reading Workspace */}
            <div className="grid grid-cols-1 lg:grid-cols-12 min-h-[calc(100vh-230px)]">
              {/* Left Rail: inline on lg+, slide-in drawer from left on < lg */}
              <aside
                id="dictionary-aside-drawer"
                aria-label={showingSearchResults ? 'Search results' : 'Recently viewed terms'}
                className={`fixed inset-y-0 left-0 z-50 w-[min(86vw,340px)] bg-[#FBF9F5] dark:bg-[#141210] border-r border-stone-200 dark:border-stone-800 shadow-xl px-5 py-5 overflow-y-auto quiet-scroll transition-[translate,transform,visibility] duration-300 ease-in-out motion-reduce:transition-none lg:static lg:inset-auto lg:z-auto lg:w-auto lg:bg-transparent lg:dark:bg-transparent lg:shadow-none lg:px-0 lg:pr-5 lg:overflow-visible lg:col-span-4 lg:translate-x-0 lg:visible ${
                  resultsDrawerOpen ? 'translate-x-0 visible' : '-translate-x-full invisible'
                }`}
              >
                {/* Drawer header (mobile only) */}
                <div className="lg:hidden flex items-center justify-between gap-3 pb-3 mb-4 border-b border-stone-200 dark:border-stone-800">
                  <span className="text-xs font-medium tracking-wide text-[#6E655D] dark:text-[#A8A095]">
                    {showingSearchResults ? 'Search results' : 'Recently viewed'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setResultsDrawerOpen(false)}
                    aria-label="Close drawer"
                    className="p-1.5 -mr-1.5 rounded text-[#6E655D] dark:text-[#A8A095] hover:text-[#1C1917] dark:hover:text-[#F2EFE9] hover:bg-stone-200/60 dark:hover:bg-stone-800 transition-colors cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {showingSearchResults ? (
                  <div>
                    <div className="flex items-baseline justify-between gap-2 pb-3 mb-1 border-b border-stone-200/80 dark:border-stone-800/80 text-xs text-[#6E655D] dark:text-[#A8A095]">
                      <span className="tabular-nums">
                        {searching ? (
                          'Searching…'
                        ) : searchData ? (
                          <>
                            <span className="font-medium text-[#44403C] dark:text-[#D6CFC5]">
                              {searchData.total.toLocaleString()}
                            </span>{' '}
                            {searchData.total === 1 ? 'match' : 'matches'} · {searchData.detectedMode}
                          </>
                        ) : (
                          'Waiting…'
                        )}
                      </span>
                    </div>

                    {searchData && searchData.results.length === 0 && !searching && (
                      <div className="py-8 text-xs text-[#6E655D] dark:text-[#A8A095] leading-relaxed">
                        No headwords matched <span className="font-medium text-[#1C1917] dark:text-[#F2EFE9]">{query}</span> under the current filter. Try switching to All Sources or adjusting your search term.
                      </div>
                    )}

                    <ul className="divide-y divide-stone-200/70 dark:divide-stone-800/70 lg:max-h-[calc(100vh-290px)] lg:overflow-y-auto quiet-scroll pr-1">
                      {searchData?.results.map((hit) => {
                        const active = entry?.wylie === hit.wylie;
                        return (
                          <li key={hit.wylie}>
                            <button
                              type="button"
                              onClick={() => {
                                selectTerm(hit.wylie);
                                setResultsDrawerOpen(false);
                              }}
                              className={`w-full text-left py-3 px-2.5 -mx-1 rounded transition-colors cursor-pointer ${
                                active
                                  ? 'bg-[#8B261D]/7 dark:bg-[#D97062]/14'
                                  : 'hover:bg-stone-100/80 dark:hover:bg-stone-800/45'
                              }`}
                            >
                              <div className="flex items-baseline justify-between gap-2">
                                {hit.tibetan ? (
                                  <span
                                    className={`font-tibetan text-[16.5px] leading-snug truncate ${
                                      active
                                        ? 'text-[#8B261D] dark:text-[#E28376]'
                                        : 'text-[#1C1917] dark:text-[#F2EFE9]'
                                    }`}
                                  >
                                    {hit.tibetan}
                                  </span>
                                ) : (
                                  <span
                                    className={`font-display text-lg font-medium truncate ${
                                      active
                                        ? 'text-[#8B261D] dark:text-[#E28376]'
                                        : 'text-[#1C1917] dark:text-[#F2EFE9]'
                                    }`}
                                  >
                                    {hit.wylie}
                                  </span>
                                )}
                                <span className="text-[11px] text-[#6E655D] dark:text-[#A8A095] whitespace-nowrap shrink-0">
                                  {formatCompactSource(
                                    hit.inRy,
                                    hit.inIw,
                                    hit.in84000,
                                    hit.inTcm,
                                    hit.inDm,
                                    hit.inVerb
                                  )}
                                </span>
                              </div>
                              <p className="text-xs font-medium text-[#57534E] dark:text-[#C8C0B4] truncate">
                                {hit.wylie}
                              </p>
                              <p
                                className={
                                  hit.previewSource === 'tcm'
                                    ? 'font-tibetan text-[13.5px] leading-[1.65] text-[#6E655D] dark:text-[#A8A095] line-clamp-2 mt-1'
                                    : 'text-xs text-[#6E655D] dark:text-[#A8A095] line-clamp-2 mt-1 leading-snug'
                                }
                              >
                                {hit.preview}
                              </p>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ) : (
                  <div className="space-y-7">
                    {recentTerms.length > 0 ? (
                      <div>
                        <h2 className="hidden lg:block text-xs font-medium tracking-wide text-[#6E655D] dark:text-[#A8A095] pb-2 mb-2 border-b border-stone-200/80 dark:border-stone-800/80">
                          Recently viewed
                        </h2>
                        <div className="flex flex-wrap gap-x-4 gap-y-2 text-xs">
                          {recentTerms.slice(0, 8).map((term) => (
                            <button
                              key={term}
                              type="button"
                              onClick={() => {
                                setQuery(term);
                                selectTerm(term);
                                setResultsDrawerOpen(false);
                              }}
                              className="text-[#44403C] dark:text-[#C8C0B4] hover:text-[#8B261D] dark:hover:text-[#E28376] underline decoration-stone-300 dark:decoration-stone-700 underline-offset-4 transition-colors cursor-pointer"
                            >
                              {term}
                            </button>
                          ))}
                        </div>
                      </div>
                    ) : (
                      <p className="py-2 text-xs text-[#6E655D] dark:text-[#A8A095]">
                        Start typing above to search Tibetan, Wylie, or English.
                      </p>
                    )}
                  </div>
                )}
              </aside>

              {/* Right Reading Canvas */}
              <div className="lg:col-span-8">
                <EntryCanvas
                  entry={scopedEntryMissing ? null : scopedEntry}
                  loading={loadingEntry}
                  error={
                    entryError ||
                    (scopedEntryMissing
                      ? 'No entry for this term in the selected lexicon.'
                      : null)
                  }
                  missingTerm={
                    missingTerm || (scopedEntryMissing ? entry?.wylie ?? null : null)
                  }
                  scriptDisplay={scriptDisplay}
                  isBookmarked={entry ? bookmarkedSet.has(entry.wylie) : false}
                  canGoBack={navIndex > 0}
                  canGoForward={navIndex < navHistory.length - 1}
                  onBack={handleBack}
                  onForward={handleForward}
                  onSelectTerm={(wylie) => selectTerm(wylie)}
                  onToggleBookmark={(target) => handleToggleBookmark(entry ?? target)}
                  onDeleteCustomEntry={
                    authStatus.authenticated
                      ? (wylie) => void handleDeleteCustomEntry(wylie)
                      : undefined
                  }
                />
              </div>
            </div>
          </div>
        )}

        <div className={activeView === 'reader' ? '' : 'hidden'}>
          <PhraseReaderView
            scriptDisplay={scriptDisplay}
            bookmarkedSet={bookmarkedSet}
            savedExplanationIds={savedExplanationIds}
            savedPassageIds={savedPassageIds}
            initialExplanation={explanationToOpen}
            initialPassage={passageToOpen}
            onClearInitialExplanation={handleClearInitialExplanation}
            onClearInitialPassage={handleClearInitialPassage}
            onOpenInDictionary={(wylie) => {
              setQuery(wylie);
              if (dictFilter !== 'all') {
                setDictFilter('all');
              }
              selectTerm(wylie, {switchToDictionary: true});
            }}
            onToggleBookmark={handleToggleBookmark}
            onToggleSaveExplanation={handleToggleSaveExplanation}
            onToggleSavePassage={handleToggleSavePassage}
            onCustomEntriesChanged={refreshMetaCount}
            isAdmin={authStatus.authenticated}
            onRequireAdmin={() => handleOpenAdminModal()}
            onAuthExpired={handleAuthExpired}
            isActive={activeView === 'reader'}
            headerVisible={headerVisible}
          />
        </div>

        {activeView === 'browse' && (
          <BrowseView
            meta={meta}
            scriptDisplay={scriptDisplay}
            onSelectTerm={(wylie) => selectTerm(wylie, {switchToDictionary: true})}
          />
        )}

        {activeView === 'saved' && (
          <SavedView
            bookmarks={bookmarks}
            savedExplanations={savedExplanations}
            savedPassages={savedPassages}
            scriptDisplay={scriptDisplay}
            onSelectTerm={(wylie) => selectTerm(wylie, {switchToDictionary: true})}
            onOpenExplanation={handleOpenExplanation}
            onOpenPassage={handleOpenPassage}
            onRemoveBookmark={handleRemoveBookmark}
            onUpdateNote={handleUpdateNote}
            onRemoveExplanation={handleRemoveExplanation}
            onUpdateExplanationNote={handleUpdateExplanationNote}
            onRemovePassage={handleRemovePassage}
            onUpdatePassageNote={handleUpdatePassageNote}
          />
        )}

        {activeView === 'sources' && <SourcesView meta={meta} />}
      </main>

      {/* Quiet Archival Footer */}
      <footer className="border-t border-stone-200 dark:border-stone-800 mt-10">
        <div className="max-w-345 mx-auto px-5 sm:px-6 py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-[#6E655D] dark:text-[#A8A095]">
          <p>
            <button
              type="button"
              onClick={() => handleOpenAdminModal()}
              className={`transition-colors cursor-pointer ${
                authStatus.authenticated
                  ? 'text-[#2F5D50] dark:text-[#7EB8A6] hover:underline'
                  : 'hover:text-[#1C1917] dark:hover:text-[#F2EFE9]'
              }`}
            >
              {authStatus.authenticated
                ? 'Admin (signed in)'
                : authStatus.needsSetup
                ? 'Admin setup'
                : 'Admin'}
            </button>
            <span aria-hidden="true" className="mx-2">·</span>
            Copyright remains with respective authors and editors.
          </p>
          <div className="flex items-center gap-5 shrink-0">
            <a
              href="https://github.com/MaxOps/tsig-dzo"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Source on GitHub"
              title="MaxOps/tsig-dzo on GitHub"
              className="inline-flex items-center gap-1.5 hover:text-[#1C1917] dark:hover:text-[#F2EFE9] transition-colors"
            >
              <Github className="w-3.5 h-3.5" aria-hidden="true" />
              <span>GitHub</span>
            </a>
            <button
              type="button"
              onClick={() => setActiveView('sources')}
              className="hover:text-[#1C1917] dark:hover:text-[#F2EFE9] transition-colors cursor-pointer"
            >
              Attribution &amp; Notes
            </button>
            <button
              type="button"
              onClick={() => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'))}
              className="hover:text-[#1C1917] dark:hover:text-[#F2EFE9] transition-colors cursor-pointer"
            >
              {theme === 'light' ? 'Dark reading mode' : 'Light reading mode'}
            </button>
          </div>
        </div>
      </footer>

      <AdminAuthModal
        open={authModalOpen}
        status={authStatus}
        notice={authModalNotice}
        onClose={() => {
          setAuthModalOpen(false);
          setAuthModalNotice(null);
        }}
        onAuthChange={(next) => {
          setAuthStatus(next);
          setAuthModalNotice(null);
        }}
      />
    </div>
  );
}
