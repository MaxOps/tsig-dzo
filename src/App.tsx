import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {Moon, Search, Shuffle, Sun, X} from 'lucide-react';
import type {
  ActiveView,
  DictFilter,
  EntryDetail,
  LexiconMeta,
  SavedBookmark,
  ScriptDisplay,
  SearchMode,
  SearchResponse,
} from './types';
import {formatCompactSource, stripMarkupForExport} from './lib/textParser';
import {
  loadBookmarks,
  loadRecentTerms,
  loadScriptDisplay,
  loadTheme,
  saveBookmarks,
  saveRecentTerms,
  saveScriptDisplay,
  saveTheme,
} from './lib/storage';
import {EntryCanvas} from './components/EntryCanvas';
import {PhraseReaderView} from './components/PhraseReaderView';
import {BrowseView} from './components/BrowseView';
import {SavedView} from './components/SavedView';
import {SourcesView} from './components/SourcesView';

const DEFAULT_ENTRY = 'rig pa';

export default function App() {
  const [activeView, setActiveView] = useState<ActiveView>('dictionary');
  const [meta, setMeta] = useState<LexiconMeta | null>(null);

  // Preferences
  const [theme, setTheme] = useState<'light' | 'dark'>(() => loadTheme());
  const [scriptDisplay, setScriptDisplay] = useState<ScriptDisplay>(() => loadScriptDisplay());

  // Search state
  const [query, setQuery] = useState('');
  const [dictFilter, setDictFilter] = useState<DictFilter>('all');
  const [searchMode, setSearchMode] = useState<SearchMode>('auto');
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
  const [recentTerms, setRecentTerms] = useState<string[]>(() => loadRecentTerms());

  const searchInputRef = useRef<HTMLInputElement | null>(null);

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
    saveScriptDisplay(scriptDisplay);
  }, [scriptDisplay]);

  useEffect(() => {
    saveBookmarks(bookmarks);
  }, [bookmarks]);

  useEffect(() => {
    saveRecentTerms(recentTerms);
  }, [recentTerms]);

  const bookmarkedSet = useMemo(
    () => new Set(bookmarks.map((b) => b.wylie)),
    [bookmarks]
  );

  // Load corpus metadata
  useEffect(() => {
    fetch('/api/meta')
      .then((r) => (r.ok ? r.json() : null))
      .then((data: LexiconMeta | null) => {
        if (data) setMeta(data);
      })
      .catch(() => {
        // Silent retry unavailable on initial load
      });
  }, []);

  const fetchEntry = useCallback(async (wylie: string) => {
    setLoadingEntry(true);
    setEntryError(null);
    setMissingTerm(null);
    try {
      const resp = await fetch(`/api/entry?wylie=${encodeURIComponent(wylie)}`);
      if (!resp.ok) {
        const err = await resp.json().catch(() => ({}));
        setEntry(null);
        setMissingTerm(err.wylie || wylie);
        setEntryError(err.error || 'No exact entry found in Rangjung Yeshe or Ives Waldo.');
      } else {
        const data: EntryDetail = await resp.json();
        setEntry(data);
        setRecentTerms((prev) => [data.wylie, ...prev.filter((t) => t !== data.wylie)].slice(0, 12));
      }
    } catch {
      setEntry(null);
      setMissingTerm(wylie);
      setEntryError('Could not reach the dictionary server.');
    } finally {
      setLoadingEntry(false);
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
      return;
    }

    const controller = new AbortController();
    setSearching(true);
    const timer = window.setTimeout(async () => {
      try {
        const params = new URLSearchParams({
          q: trimmed,
          mode: searchMode,
          dict: dictFilter,
          limit: '50',
        });
        const resp = await fetch(`/api/search?${params.toString()}`, {
          signal: controller.signal,
        });
        if (resp.ok) {
          const data: SearchResponse = await resp.json();
          setSearchData(data);
        }
      } catch {
        // Request aborted
      } finally {
        setSearching(false);
      }
    }, 140);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query, searchMode, dictFilter]);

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

  const handleRandomTerm = async () => {
    try {
      const targetDict = dictFilter === 'all' ? 'shared' : dictFilter;
      const resp = await fetch(`/api/random?dict=${targetDict}`);
      if (resp.ok) {
        const data: {wylie: string} = await resp.json();
        if (data.wylie) {
          selectTerm(data.wylie, {switchToDictionary: true});
        }
      }
    } catch {
      // ignore network issue
    }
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
        ryPreview: item.ry[0] ? stripMarkupForExport(item.ry[0]).slice(0, 260) : '',
        iwPreview: item.iw[0] ? stripMarkupForExport(item.iw[0]).slice(0, 260) : '',
        note: '',
        savedAt: new Date().toISOString(),
      };
      return [next, ...prev];
    });
  };

  const handleRemoveBookmark = (wylie: string) => {
    setBookmarks((prev) => prev.filter((b) => b.wylie !== wylie));
  };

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
    {id: 'dictionary', label: 'Dictionary'},
    {id: 'reader', label: 'Phrase Reader'},
    {id: 'browse', label: 'Browse'},
    {id: 'saved', label: 'Saved'},
    {id: 'sources', label: 'Sources'},
  ];

  const showingSearchResults = Boolean(query.trim());

  return (
    <div className="min-h-screen flex flex-col bg-[#FBF9F5] text-[#1C1917] dark:bg-[#141210] dark:text-[#F2EFE9]">
      {/* Strict 3-Zone Top Bar */}
      <header className="sticky top-0 z-30 bg-[#FBF9F5]/95 dark:bg-[#141210]/95 backdrop-blur-sm border-b border-stone-200 dark:border-stone-800">
        <div className="max-w-[1380px] mx-auto px-5 sm:px-6 h-[60px] flex items-center justify-between gap-8">
          {/* Zone 1: Brand wordmark (single text element) */}
          <button
            type="button"
            onClick={() => setActiveView('dictionary')}
            className="font-display text-[22px] font-semibold tracking-[-0.015em] text-[#1C1917] dark:text-[#F2EFE9] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#8B261D]"
          >
            Tsig Dzöd
          </button>

          {/* Zone 2: 5 concise single-line nav links */}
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

          {/* Zone 3: 1 primary action */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => void handleRandomTerm()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#1C1917] dark:bg-[#F2EFE9] text-[#FBF9F5] dark:text-[#141210] rounded hover:bg-[#8B261D] dark:hover:bg-[#E28376] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#8B261D]"
            >
              <Shuffle className="w-3.5 h-3.5" />
              <span>Random Term</span>
            </button>
          </div>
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
          <div className="max-w-[1380px] mx-auto px-5 sm:px-6">
            {/* Search & Workspace Toolbar */}
            <section className="pt-6 pb-5 border-b border-stone-200 dark:border-stone-800">
              <form onSubmit={handleSearchSubmit} className="relative max-w-4xl">
                <Search
                  className="w-4.5 h-4.5 text-[#6E655D] dark:text-[#A8A095] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search Wylie (rig pa), Tibetan Unicode (རིག་པ), or English (emptiness)…"
                  aria-label="Search Rangjung Yeshe and Ives Waldo dictionaries"
                  className="w-full pl-11 pr-20 py-3.5 text-[16px] bg-white dark:bg-[#1B1815] border border-stone-300 dark:border-stone-700 rounded-md text-[#1C1917] dark:text-[#F2EFE9] placeholder:text-[#8A8076] dark:placeholder:text-[#78716C] focus:outline-none focus:border-[#8B261D] dark:focus:border-[#D97062] transition-colors"
                />
                {query ? (
                  <button
                    type="button"
                    onClick={() => {
                      setQuery('');
                      searchInputRef.current?.focus();
                    }}
                    aria-label="Clear search"
                    className="absolute right-3 top-1/2 -translate-y-1/2 p-1.5 text-[#6E655D] dark:text-[#A8A095] hover:text-[#1C1917] dark:hover:text-[#F2EFE9] cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                ) : (
                  <kbd
                    aria-hidden="true"
                    className="hidden sm:inline-block absolute right-3.5 top-1/2 -translate-y-1/2 px-1.5 py-0.5 text-[11px] font-mono-ref text-[#6E655D] dark:text-[#A8A095] border border-stone-200 dark:border-stone-700 rounded"
                  >
                    /
                  </kbd>
                )}
              </form>

              {/* Workspace Controls Row */}
              <div className="flex flex-wrap items-center justify-between gap-4 mt-4">
                <div className="flex flex-wrap items-center gap-3">
                  {/* Dictionary Source Selector */}
                  <div
                    role="tablist"
                    aria-label="Dictionary source filter"
                    className="flex items-center gap-1 p-1 bg-[#F2EFE9] dark:bg-[#1E1B18] rounded-md"
                  >
                    {(
                      [
                        {id: 'all', label: 'All Sources'},
                        {id: 'shared', label: 'Shared'},
                        {id: 'ry', label: 'Rangjung Yeshe'},
                        {id: 'iw', label: 'Ives Waldo'},
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        role="tab"
                        aria-selected={dictFilter === opt.id}
                        onClick={() => setDictFilter(opt.id)}
                        className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          dictFilter === opt.id
                            ? 'bg-white dark:bg-[#2A2622] text-[#1C1917] dark:text-[#F2EFE9] shadow-xs'
                            : 'text-[#6E655D] dark:text-[#A8A095] hover:text-[#1C1917] dark:hover:text-[#F2EFE9]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  {/* Search Mode Selector */}
                  <div
                    role="tablist"
                    aria-label="Search mode"
                    className="flex items-center gap-1 p-1 bg-[#F2EFE9] dark:bg-[#1E1B18] rounded-md"
                  >
                    {(
                      [
                        {id: 'auto', label: 'Auto'},
                        {id: 'wylie', label: 'Wylie'},
                        {id: 'english', label: 'English'},
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        role="tab"
                        aria-selected={searchMode === opt.id}
                        onClick={() => setSearchMode(opt.id)}
                        className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          searchMode === opt.id
                            ? 'bg-white dark:bg-[#2A2622] text-[#1C1917] dark:text-[#F2EFE9] shadow-xs'
                            : 'text-[#6E655D] dark:text-[#A8A095] hover:text-[#1C1917] dark:hover:text-[#F2EFE9]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Display Preferences: Script Mode + Reading Theme */}
                <div className="flex items-center gap-3 shrink-0">
                  <div
                    role="group"
                    aria-label="Script display"
                    className="flex items-center gap-1 p-1 bg-[#F2EFE9] dark:bg-[#1E1B18] rounded-md"
                  >
                    {(
                      [
                        {id: 'both', label: 'Both'},
                        {id: 'tibetan', label: 'Tibetan'},
                        {id: 'wylie', label: 'Wylie'},
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setScriptDisplay(opt.id)}
                        className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          scriptDisplay === opt.id
                            ? 'bg-white dark:bg-[#2A2622] text-[#1C1917] dark:text-[#F2EFE9] shadow-xs'
                            : 'text-[#6E655D] dark:text-[#A8A095] hover:text-[#1C1917] dark:hover:text-[#F2EFE9]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'))}
                    aria-label={theme === 'light' ? 'Switch to dark reading mode' : 'Switch to light reading mode'}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#57534E] dark:text-[#C8C0B4] hover:text-[#1C1917] dark:hover:text-[#F2EFE9] border border-stone-200 dark:border-stone-800 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {theme === 'light' ? (
                      <>
                        <Moon className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">Dark</span>
                      </>
                    ) : (
                      <>
                        <Sun className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">Light</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Quiet Corpus Metadata Line */}
              {meta && (
                <p className="mt-3.5 text-xs text-[#6E655D] dark:text-[#A8A095] tabular-nums">
                  <span>{meta.ryEntries.toLocaleString()} Rangjung Yeshe entries</span>
                  <span aria-hidden="true" className="mx-2">·</span>
                  <span>{meta.iwEntries.toLocaleString()} Ives Waldo entries</span>
                  <span aria-hidden="true" className="mx-2">·</span>
                  <span>{meta.sharedHeadwords.toLocaleString()} shared headwords</span>
                </p>
              )}
            </section>

            {/* Two-Column Asymmetric Reading Workspace */}
            <div className="grid grid-cols-1 lg:grid-cols-12 min-h-[calc(100vh-230px)]">
              {/* Left Rail: Results or Foundational Index */}
              <aside className="lg:col-span-4 lg:border-r border-b lg:border-b-0 border-stone-200 dark:border-stone-800 py-5 lg:pr-5">
                {showingSearchResults ? (
                  <div>
                    <div className="flex items-baseline justify-between gap-2 pb-3 mb-1 border-b border-stone-200/80 dark:border-stone-800/80 text-xs text-[#6E655D] dark:text-[#A8A095]">
                      <span className="tabular-nums">
                        {searching
                          ? 'Searching…'
                          : searchData
                          ? `${searchData.total.toLocaleString()} ${
                              searchData.total === 1 ? 'match' : 'matches'
                            } · ${searchData.detectedMode}`
                          : 'Waiting…'}
                      </span>
                      {searchData && searchMode === 'auto' && searchData.detectedMode === 'wylie' && (
                        <button
                          type="button"
                          onClick={() => setSearchMode('english')}
                          className="text-[#8B261D] dark:text-[#E28376] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          Search English
                        </button>
                      )}
                      {searchData && searchMode === 'auto' && searchData.detectedMode === 'english' && (
                        <button
                          type="button"
                          onClick={() => setSearchMode('wylie')}
                          className="text-[#8B261D] dark:text-[#E28376] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          Search Wylie
                        </button>
                      )}
                    </div>

                    {searchData && searchData.results.length === 0 && !searching && (
                      <div className="py-8 text-xs text-[#6E655D] dark:text-[#A8A095] leading-relaxed">
                        No headwords matched <span className="font-medium text-[#1C1917] dark:text-[#F2EFE9]">{query}</span> under the current filter. Try switching to All Sources or English mode.
                      </div>
                    )}

                    <ul className="divide-y divide-stone-200/70 dark:divide-stone-800/70 lg:max-h-[calc(100vh-290px)] lg:overflow-y-auto quiet-scroll pr-1">
                      {searchData?.results.map((hit) => {
                        const active = entry?.wylie === hit.wylie;
                        return (
                          <li key={hit.wylie}>
                            <button
                              type="button"
                              onClick={() => selectTerm(hit.wylie)}
                              className={`w-full text-left py-3 px-2.5 -mx-1 rounded transition-colors cursor-pointer ${
                                active
                                  ? 'bg-[#8B261D]/7 dark:bg-[#D97062]/14'
                                  : 'hover:bg-stone-100/80 dark:hover:bg-stone-800/45'
                              }`}
                            >
                              <div className="flex items-baseline justify-between gap-2">
                                {scriptDisplay !== 'wylie' && hit.tibetan ? (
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
                                  {formatCompactSource(hit.inRy, hit.inIw)}
                                </span>
                              </div>
                              {scriptDisplay === 'both' && (
                                <p className="text-xs font-medium text-[#57534E] dark:text-[#C8C0B4] truncate">
                                  {hit.wylie}
                                </p>
                              )}
                              <p className="text-xs text-[#6E655D] dark:text-[#A8A095] line-clamp-2 mt-1 leading-snug">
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
                    <div>
                      <h2 className="text-xs font-medium tracking-wide text-[#6E655D] dark:text-[#A8A095] pb-2.5 mb-1 border-b border-stone-200/80 dark:border-stone-800/80">
                        Foundational terms
                      </h2>
                      <ul className="divide-y divide-stone-200/70 dark:divide-stone-800/70">
                        {(meta?.featured ?? []).map((item) => {
                          const active = entry?.wylie === item.wylie;
                          return (
                            <li key={item.wylie}>
                              <button
                                type="button"
                                onClick={() => selectTerm(item.wylie)}
                                className={`w-full text-left py-2.5 px-2.5 -mx-1 rounded transition-colors cursor-pointer ${
                                  active
                                    ? 'bg-[#8B261D]/7 dark:bg-[#D97062]/14'
                                    : 'hover:bg-stone-100/80 dark:hover:bg-stone-800/45'
                                }`}
                              >
                                <div className="flex items-baseline justify-between gap-2">
                                  {scriptDisplay !== 'wylie' && item.tibetan ? (
                                    <span
                                      className={`font-tibetan text-[16px] leading-snug truncate ${
                                        active
                                          ? 'text-[#8B261D] dark:text-[#E28376]'
                                          : 'text-[#1C1917] dark:text-[#F2EFE9]'
                                      }`}
                                    >
                                      {item.tibetan}
                                    </span>
                                  ) : (
                                    <span
                                      className={`font-display text-lg font-medium truncate ${
                                        active
                                          ? 'text-[#8B261D] dark:text-[#E28376]'
                                          : 'text-[#1C1917] dark:text-[#F2EFE9]'
                                      }`}
                                    >
                                      {item.wylie}
                                    </span>
                                  )}
                                  <span className="text-[11px] text-[#6E655D] dark:text-[#A8A095] whitespace-nowrap shrink-0">
                                    {formatCompactSource(item.inRy, item.inIw)}
                                  </span>
                                </div>
                                {scriptDisplay === 'both' && (
                                  <p className="text-xs text-[#6E655D] dark:text-[#A8A095] truncate">
                                    {item.wylie}
                                  </p>
                                )}
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    </div>

                    {recentTerms.length > 1 && (
                      <div>
                        <h2 className="text-xs font-medium tracking-wide text-[#6E655D] dark:text-[#A8A095] pb-2 mb-2 border-b border-stone-200/80 dark:border-stone-800/80">
                          Recently viewed
                        </h2>
                        <div className="flex flex-wrap gap-x-4 gap-y-2 text-xs">
                          {recentTerms.slice(0, 8).map((term) => (
                            <button
                              key={term}
                              type="button"
                              onClick={() => selectTerm(term)}
                              className="text-[#44403C] dark:text-[#C8C0B4] hover:text-[#8B261D] dark:hover:text-[#E28376] underline decoration-stone-300 dark:decoration-stone-700 underline-offset-4 transition-colors cursor-pointer"
                            >
                              {term}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </aside>

              {/* Right Reading Canvas */}
              <div className="lg:col-span-8">
                <EntryCanvas
                  entry={entry}
                  loading={loadingEntry}
                  error={entryError}
                  missingTerm={missingTerm}
                  scriptDisplay={scriptDisplay}
                  isBookmarked={entry ? bookmarkedSet.has(entry.wylie) : false}
                  canGoBack={navIndex > 0}
                  canGoForward={navIndex < navHistory.length - 1}
                  onBack={handleBack}
                  onForward={handleForward}
                  onSelectTerm={(wylie) => selectTerm(wylie)}
                  onToggleBookmark={handleToggleBookmark}
                />
              </div>
            </div>
          </div>
        )}

        {activeView === 'reader' && (
          <PhraseReaderView
            scriptDisplay={scriptDisplay}
            bookmarkedSet={bookmarkedSet}
            onOpenInDictionary={(wylie) => selectTerm(wylie, {switchToDictionary: true})}
            onToggleBookmark={handleToggleBookmark}
          />
        )}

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
            scriptDisplay={scriptDisplay}
            onSelectTerm={(wylie) => selectTerm(wylie, {switchToDictionary: true})}
            onRemoveBookmark={handleRemoveBookmark}
            onUpdateNote={handleUpdateNote}
          />
        )}

        {activeView === 'sources' && <SourcesView meta={meta} />}
      </main>

      {/* Quiet Archival Footer */}
      <footer className="border-t border-stone-200 dark:border-stone-800 mt-10">
        <div className="max-w-[1380px] mx-auto px-5 sm:px-6 py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-[#6E655D] dark:text-[#A8A095]">
          <p>
            Tsig Dzöd · Rangjung Yeshe &amp; Ives Waldo lexicons · Copyright remains with
            respective authors and editors.
          </p>
          <div className="flex items-center gap-5 shrink-0">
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
    </div>
  );
}
