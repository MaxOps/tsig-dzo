import {useEffect, useMemo, useRef, useState} from 'react';
import {
  ArrowRight,
  Bookmark,
  BookmarkCheck,
  BookmarkPlus,
  ChevronDown,
  ExternalLink,
  Loader2,
  Trash2,
} from 'lucide-react';
import type {
  AnalysisSegment,
  AnalyzeResponse,
  EntryDetail,
  ScriptDisplay,
} from '../types';
import {apiFetch} from '../lib/api';
import {stripMarkupForExport} from '../lib/textParser';
import {
  buildPhraseRankingContext,
  rankSegmentSenses,
} from '../lib/contextRanking';
import {RichDefinition} from './RichDefinition';

type ScannerLexiconId = 'ry' | 'iw' | '84000' | 'tcm' | 'verb' | 'dm';

interface DesktopPhraseScannerProps {
  analysis: AnalyzeResponse;
  selectedDicts: ReadonlyArray<ScannerLexiconId>;
  scriptDisplay: ScriptDisplay;
  rankingMode: 'contextual' | 'lexicon';
  onRankingModeChange: (mode: 'contextual' | 'lexicon') => void;
  bookmarkedSet: Set<string>;
  isPassageSaved?: boolean;
  onToggleSavePassage?: () => void;
  isAdmin: boolean;
  refreshKey?: number;
  onOpenInDictionary: (wylie: string) => void;
  onToggleBookmark: (entry: EntryDetail) => void;
  onRequestSaveCustomEntry?: (wylie: string) => void;
  onDeleteCustomEntry?: (wylie: string) => void;
}

interface ScannerRow {
  id: string;
  seg: AnalysisSegment;
  segIdx: number;
  isExact: boolean;
}

const SOURCE_CODE_CLASSES: Record<ScannerLexiconId, string> = {
  ry: 'text-[#8B261D] dark:text-[#E28376]',
  iw: 'text-[#1C1917] dark:text-[#F2EFE9]',
  '84000': 'text-[#1E3A5F] dark:text-[#93B5E1]',
  tcm: 'text-[#7C4A03] dark:text-[#E5B567]',
  verb: 'text-[#5B3E6B] dark:text-[#C9A7DB]',
  dm: 'text-[#2F5D50] dark:text-[#7EB8A6]',
};

const SOURCE_ABBR: Record<ScannerLexiconId, string> = {
  ry: 'RY',
  iw: 'IW',
  '84000': '84000',
  tcm: 'TCM',
  verb: 'VN',
  dm: 'DM',
};

const SOURCE_FULL: Record<ScannerLexiconId, string> = {
  ry: 'Rangjung Yeshe',
  iw: 'Ives Waldo',
  '84000': '84000',
  tcm: 'Tshig Mdzod Chen Mo',
  verb: 'Verbinator',
  dm: 'Dharmamitra',
};

const PREFETCH_LIMIT = 25;
const PREFETCH_CONCURRENCY = 5;

function scopeEntry(
  entry: EntryDetail,
  active: Set<ScannerLexiconId>
): EntryDetail {
  const inRy = active.has('ry') && entry.inRy;
  const inIw = active.has('iw') && entry.inIw;
  const in84000 = active.has('84000') && entry.in84000;
  const inTcm = active.has('tcm') && entry.inTcm;
  const inVerb = active.has('verb') && Boolean(entry.inVerb);
  const inDm = active.has('dm') && Boolean(entry.inDm);
  return {
    ...entry,
    inRy,
    inIw,
    in84000,
    inTcm,
    inVerb,
    inDm,
    ry: inRy ? entry.ry : [],
    iw: inIw ? entry.iw : [],
    tcm: inTcm ? entry.tcm : [],
    verb: inVerb ? entry.verb ?? [] : [],
    verbInfo: inVerb ? entry.verbInfo ?? [] : [],
    dm: inDm ? entry.dm ?? [] : [],
    e84Entries: in84000 ? entry.e84Entries : [],
    e84Sanskrit: in84000 ? entry.e84Sanskrit : [],
    e84Synonyms: in84000 ? entry.e84Synonyms : [],
  };
}

function getScopedTotalSenses(entry: EntryDetail): number {
  return (
    entry.ry.length +
    entry.iw.length +
    entry.e84Entries.length +
    entry.tcm.length +
    (entry.verb?.length ?? 0) +
    (entry.dm?.length ?? 0)
  );
}

function getFirstDefinition(
  seg: AnalysisSegment,
  scoped: EntryDetail | null,
  active: Set<ScannerLexiconId>
): {text: string; isTibetanOnly: boolean} {
  if (scoped) {
    if (scoped.ry.length > 0) {
      return {text: stripMarkupForExport(scoped.ry[0]), isTibetanOnly: false};
    }
    if (scoped.iw.length > 0) {
      return {text: stripMarkupForExport(scoped.iw[0]), isTibetanOnly: false};
    }
    if (scoped.e84Entries.length > 0) {
      return {
        text: stripMarkupForExport(scoped.e84Entries[0].text),
        isTibetanOnly: false,
      };
    }
    if (scoped.tcm.length > 0) {
      return {text: scoped.tcm[0].trim(), isTibetanOnly: true};
    }
    if (scoped.verb && scoped.verb.length > 0) {
      const meaning = scoped.verbInfo?.[0]?.meaning;
      return {
        text: meaning || stripMarkupForExport(scoped.verb[0]),
        isTibetanOnly: false,
      };
    }
    if (scoped.dm && scoped.dm.length > 0) {
      return {text: stripMarkupForExport(scoped.dm[0]), isTibetanOnly: false};
    }
  }

  const ryP = active.has('ry') ? seg.ryPreview : '';
  const iwP = active.has('iw') ? seg.iwPreview : '';
  const e84P = active.has('84000') ? seg.e84Preview : '';
  const tcmP = active.has('tcm') ? seg.tcmPreview : '';
  const verbP = active.has('verb') ? seg.verbPreview ?? '' : '';
  const dmP = active.has('dm') ? seg.dmPreview ?? '' : '';

  if (ryP) return {text: ryP, isTibetanOnly: false};
  if (iwP) return {text: iwP, isTibetanOnly: false};
  if (e84P) return {text: e84P, isTibetanOnly: false};
  if (tcmP) return {text: tcmP, isTibetanOnly: true};
  if (verbP) return {text: verbP, isTibetanOnly: false};
  if (dmP) return {text: dmP, isTibetanOnly: false};
  return {text: '', isTibetanOnly: false};
}

function getSourceCodes(
  seg: AnalysisSegment,
  active: Set<ScannerLexiconId>
): ScannerLexiconId[] {
  const out: ScannerLexiconId[] = [];
  if (active.has('ry') && seg.inRy) out.push('ry');
  if (active.has('iw') && seg.inIw) out.push('iw');
  if (active.has('84000') && seg.in84000) out.push('84000');
  if (active.has('tcm') && seg.inTcm) out.push('tcm');
  if (active.has('verb') && seg.inVerb) out.push('verb');
  if (active.has('dm') && seg.inDm) out.push('dm');
  return out;
}

export function DesktopPhraseScanner({
  analysis,
  selectedDicts,
  scriptDisplay,
  rankingMode,
  onRankingModeChange,
  bookmarkedSet,
  isPassageSaved = false,
  onToggleSavePassage,
  isAdmin,
  refreshKey = 0,
  onOpenInDictionary,
  onToggleBookmark,
  onRequestSaveCustomEntry,
  onDeleteCustomEntry,
}: DesktopPhraseScannerProps) {
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());
  const [entriesMap, setEntriesMap] = useState<Record<string, EntryDetail>>({});
  const [loadingKeys, setLoadingKeys] = useState<Set<string>>(() => new Set());
  const [errorKeys, setErrorKeys] = useState<Record<string, string>>({});
  const cacheRef = useRef<Map<string, EntryDetail>>(new Map());
  const inflightRef = useRef<Map<string, Promise<void>>>(new Map());
  const generationRef = useRef(0);

  const activeSet = useMemo(() => new Set<ScannerLexiconId>(selectedDicts), [selectedDicts]);

  const wordCount = useMemo(
    () => analysis.segments.filter((s) => !s.isPunctuation).length,
    [analysis]
  );

  const matchedCount = useMemo(
    () => analysis.segments.filter((s) => !s.isPunctuation && s.found).length,
    [analysis]
  );

  const hasSyntaxHints = useMemo(
    () => analysis.segments.some((s) => Boolean(s.syntax)),
    [analysis]
  );

  const rows = useMemo<ScannerRow[]>(() => {
    const list: ScannerRow[] = [];

    if (analysis.exactMatch && wordCount > 1) {
      list.push({id: 'exact', seg: analysis.exactMatch, segIdx: -1, isExact: true});
    }
    analysis.segments.forEach((seg, idx) => {
      if (!seg.isPunctuation) {
        list.push({id: `seg-${idx}`, seg, segIdx: idx, isExact: false});
      }
    });
    return list;
  }, [analysis, wordCount]);

  // Clear cached entries when Dharmamitra custom entries change
  useEffect(() => {
    if (refreshKey === 0) return;
    generationRef.current++;
    cacheRef.current.clear();
    inflightRef.current.clear();
    setEntriesMap({});
    setErrorKeys({});
    setLoadingKeys(new Set());
  }, [refreshKey]);

  // Reset expanded accordions when a new phrase is analyzed
  useEffect(() => {
    setExpandedIds(new Set());
  }, [analysis.original]);

  const fetchEntry = (wylie: string, gen: number): Promise<void> => {
    const key = wylie.trim().toLowerCase();
    if (!key) return Promise.resolve();
    if (cacheRef.current.has(key)) return Promise.resolve();
    const existing = inflightRef.current.get(key);
    if (existing) return existing;

    setLoadingKeys((prev) => {
      const next = new Set(prev);
      next.add(key);
      return next;
    });

    const promise = apiFetch(`/api/entry?wylie=${encodeURIComponent(wylie)}`)
      .then(async (resp) => {
        if (gen !== generationRef.current) return;
        if (!resp.ok) {
          const data = (await resp.json().catch(() => ({}))) as {error?: string};
          if (gen !== generationRef.current) return;
          setErrorKeys((prev) => ({
            ...prev,
            [key]: data.error || 'Could not load dictionary entry.',
          }));
          return;
        }
        const detail = (await resp.json()) as EntryDetail;
        if (gen !== generationRef.current) return;
        cacheRef.current.set(key, detail);
        setEntriesMap((prev) => ({...prev, [key]: detail}));
        setErrorKeys((prev) => {
          if (!(key in prev)) return prev;
          const copy = {...prev};
          delete copy[key];
          return copy;
        });
      })
      .catch(() => {
        if (gen !== generationRef.current) return;
        setErrorKeys((prev) => ({
          ...prev,
          [key]: 'Could not load dictionary entry.',
        }));
      })
      .finally(() => {
        inflightRef.current.delete(key);
        if (gen === generationRef.current) {
          setLoadingKeys((prev) => {
            if (!prev.has(key)) return prev;
            const next = new Set(prev);
            next.delete(key);
            return next;
          });
        }
      });

    inflightRef.current.set(key, promise);
    return promise;
  };

  // Prefetch entries for unique found segments so Sanskrit equivalents & accordions load immediately
  useEffect(() => {
    const gen = generationRef.current;
    const seen = new Set<string>();
    const queue: string[] = [];
    for (const row of rows) {
      if (!row.seg.found) continue;
      const key = row.seg.wylie.trim().toLowerCase();
      if (!key || seen.has(key) || cacheRef.current.has(key)) continue;
      seen.add(key);
      queue.push(row.seg.wylie);
      if (queue.length >= PREFETCH_LIMIT) break;
    }
    if (queue.length === 0) return;

    let cursor = 0;
    let cancelled = false;
    const workers = Array.from(
      {length: Math.min(PREFETCH_CONCURRENCY, queue.length)},
      async () => {
        while (!cancelled && cursor < queue.length) {
          const nextWylie = queue[cursor++];
          await fetchEntry(nextWylie, gen);
        }
      }
    );
    void Promise.all(workers);

    return () => {
      cancelled = true;
    };
  }, [rows, refreshKey]);

  const toggleRow = (row: ScannerRow) => {
    if (!row.seg.found) return;
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(row.id)) {
        next.delete(row.id);
      } else {
        next.add(row.id);
        void fetchEntry(row.seg.wylie, generationRef.current);
      }
      return next;
    });
  };

  const foundRowIds = useMemo(
    () => rows.filter((r) => r.seg.found).map((r) => r.id),
    [rows]
  );

  const allExpanded =
    foundRowIds.length > 0 && foundRowIds.every((id) => expandedIds.has(id));

  const handleToggleAll = () => {
    if (allExpanded) {
      setExpandedIds(new Set());
      return;
    }
    setExpandedIds(new Set(foundRowIds));
    const gen = generationRef.current;
    for (const row of rows) {
      if (row.seg.found) {
        void fetchEntry(row.seg.wylie, gen);
      }
    }
  };

  return (
    <section
      aria-label="Full phrase breakdown"
      className="hidden lg:block border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#1B1815] rounded-md"
    >
      {/* Table Top Bar */}
      <div className="flex items-center justify-between gap-4 px-6 py-3 border-b border-stone-200 dark:border-stone-800 bg-[#FBF9F5]/70 dark:bg-[#141210]/50 rounded-t-md">
        <div className="flex items-baseline gap-3">
          <h2 className="text-xs font-medium tracking-wide text-[#1C1917] dark:text-[#F2EFE9]">
            Phrase breakdown
          </h2>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="text-xs text-[#6E655D] dark:text-[#A8A095] tabular-nums">
              {matchedCount} of {wordCount} {wordCount === 1 ? 'segment' : 'segments'} matched
              {hasSyntaxHints && (
                <span
                  title="Syntactic role labels are rule-based heuristics over Classical Tibetan particles and word order."
                  className="ml-2 text-[#7C4A03]/85 dark:text-[#E5B567]/85"
                >
                  · Heuristic syntax hints
                </span>
              )}
            </span>
            <span
              role="status"
              aria-label={
                analysis.segmenter === 'actib'
                  ? 'Segmentation mode: ACTIB-inspired rules'
                  : analysis.segmenter === 'dp'
                    ? 'Segmentation mode: Dictionary DP'
                    : 'Segmentation mode unavailable'
              }
              title={
                analysis.segmenter === 'actib'
                  ? 'Deterministic, dictionary-backed segmentation using ACTIB-inspired boundary and grammar rules.'
                  : analysis.segmenter === 'dp'
                    ? 'Dictionary-coverage dynamic-programming segmentation.'
                    : 'The server response did not identify which segmentation mode produced this analysis.'
              }
              className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10.5px] font-medium whitespace-nowrap ${
                analysis.segmenter === 'actib'
                  ? 'border-[#2F5D50]/35 bg-[#2F5D50]/8 text-[#2F5D50] dark:border-[#7EB8A6]/35 dark:bg-[#7EB8A6]/10 dark:text-[#7EB8A6]'
                  : analysis.segmenter === 'dp'
                    ? 'border-stone-300 bg-stone-100/70 text-[#57534E] dark:border-stone-700 dark:bg-stone-800/50 dark:text-[#C8C0B4]'
                    : 'border-[#7C4A03]/35 bg-[#7C4A03]/8 text-[#7C4A03] dark:border-[#E5B567]/35 dark:bg-[#E5B567]/10 dark:text-[#E5B567]'
              }`}
            >
              {analysis.segmenter === 'actib'
                ? 'ACTIB-inspired rules'
                : analysis.segmenter === 'dp'
                  ? 'Dictionary DP'
                  : 'Mode unavailable'}
            </span>
          </div>
        </div>
        <div className="flex items-center gap-4 text-xs">
          {foundRowIds.length > 0 && (
            <div
              role="group"
              aria-label="Definition ordering"
              className="inline-flex items-center gap-1.5 text-[#6E655D] dark:text-[#A8A095]"
            >
              <button
                type="button"
                aria-pressed={rankingMode === 'contextual'}
                title="Rank definitions using grammar slot, cross-lexicon agreement, and surrounding context"
                onClick={() => onRankingModeChange('contextual')}
                className={`transition-colors cursor-pointer ${
                  rankingMode === 'contextual'
                    ? 'font-medium text-[#1C1917] dark:text-[#F2EFE9] underline decoration-[#8B261D] dark:decoration-[#D97062] underline-offset-4'
                    : 'hover:text-[#1C1917] dark:hover:text-[#F2EFE9]'
                }`}
              >
                Contextual
              </button>
              <span aria-hidden="true" className="text-stone-300 dark:text-stone-700">
                /
              </span>
              <button
                type="button"
                aria-pressed={rankingMode === 'lexicon'}
                title="Show definitions in original lexicon order"
                onClick={() => onRankingModeChange('lexicon')}
                className={`transition-colors cursor-pointer ${
                  rankingMode === 'lexicon'
                    ? 'font-medium text-[#1C1917] dark:text-[#F2EFE9] underline decoration-[#8B261D] dark:decoration-[#D97062] underline-offset-4'
                    : 'hover:text-[#1C1917] dark:hover:text-[#F2EFE9]'
                }`}
              >
                Lexicon
              </button>
            </div>
          )}
          {onToggleSavePassage && (
            <button
              type="button"
              onClick={onToggleSavePassage}
              className={`inline-flex items-center gap-1 text-xs transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                isPassageSaved
                  ? 'text-[#8B261D] dark:text-[#E28376]'
                  : 'text-[#6E655D] dark:text-[#A8A095] hover:text-[#8B261D] dark:hover:text-[#E28376]'
              }`}
            >
              {isPassageSaved ? (
                <BookmarkCheck className="w-3.5 h-3.5" />
              ) : (
                <Bookmark className="w-3.5 h-3.5" />
              )}
              <span>{isPassageSaved ? 'Saved' : 'Save passage'}</span>
            </button>
          )}
          {foundRowIds.length > 0 && (
            <button
              type="button"
              onClick={handleToggleAll}
              className="text-xs text-[#6E655D] dark:text-[#A8A095] hover:text-[#8B261D] dark:hover:text-[#E28376] transition-colors cursor-pointer"
            >
              {allExpanded ? 'Collapse all' : 'Expand all'}
            </button>
          )}
        </div>
      </div>

      {/* Column Headers */}
      <div className="grid grid-cols-[minmax(190px,240px)_88px_minmax(0,1fr)] xl:grid-cols-[minmax(210px,265px)_96px_minmax(0,1fr)] gap-x-5 px-6 py-2 border-b border-stone-200/80 dark:border-stone-800/80 text-[11px] font-medium tracking-wide text-[#6E655D] dark:text-[#A8A095]">
        <div>Tibetan &amp; Sanskrit</div>
        <div>Source</div>
        <div>Definition</div>
      </div>

      {/* Rows */}
      <div className="divide-y divide-stone-200/80 dark:divide-stone-800/80">
        {rows.map((row) => {
          const {seg, isExact} = row;
          const key = seg.wylie.trim().toLowerCase();
          const rawEntry = entriesMap[key] ?? null;
          const scoped = rawEntry ? scopeEntry(rawEntry, activeSet) : null;
          const isLoading = loadingKeys.has(key);
          const loadError = errorKeys[key];
          const isExpanded = expandedIds.has(row.id);
          const sourceCodes = getSourceCodes(seg, activeSet);
          const firstDef = getFirstDefinition(seg, scoped, activeSet);
          const rankedSenses =
            scoped && rankingMode === 'contextual'
              ? rankSegmentSenses(
                  seg,
                  scoped,
                  buildPhraseRankingContext(analysis.segments, row.segIdx)
                )
              : [];
          const topRanked = rankedSenses[0] ?? null;
          const summaryDef = topRanked
            ? {text: topRanked.displayText, isTibetanOnly: topRanked.isTibetanOnly}
            : firstDef;
          const totalSenses = scoped ? getScopedTotalSenses(scoped) : 0;
          const extraCount = totalSenses > 1 ? totalSenses - 1 : 0;
          const sanskritList = scoped?.e84Sanskrit ?? [];
          const isBookmarked = rawEntry ? bookmarkedSet.has(rawEntry.wylie) : false;

          return (
            <div
              key={row.id}
              data-phrase-seg-idx={!isExact ? row.segIdx : undefined}
              className={
                isExact
                  ? 'bg-[#8B261D]/3 dark:bg-[#D97062]/5'
                  : !seg.found
                  ? 'bg-[#FBF9F5]/40 dark:bg-[#141210]/30'
                  : ''
              }
            >
              {/* Summary Row */}
              <div
                onClick={seg.found ? () => toggleRow(row) : undefined}
                className={`grid grid-cols-[minmax(190px,240px)_88px_minmax(0,1fr)] xl:grid-cols-[minmax(210px,265px)_96px_minmax(0,1fr)] gap-x-5 items-start px-6 py-4 transition-colors ${
                  seg.found
                    ? 'cursor-pointer hover:bg-[#FBF9F5]/80 dark:hover:bg-[#141210]/40'
                    : ''
                }`}
              >
                {/* Column 1: Tibetan + Wylie + Sanskrit + Phase 1 linguistic cues */}
                <div className="min-w-0">
                  {isExact && (
                    <div className="text-[10.5px] font-medium tracking-wide text-[#8B261D] dark:text-[#E28376] mb-1">
                      Exact phrase match
                    </div>
                  )}
                  {scriptDisplay !== 'wylie' && seg.tibetan && (
                    <div className="font-tibetan text-[21px] leading-[1.75] text-[#1C1917] dark:text-[#F2EFE9] wrap-break-word">
                      {seg.tibetan}
                    </div>
                  )}
                  {scriptDisplay !== 'tibetan' && (
                    <div className="text-xs font-medium text-[#6E655D] dark:text-[#A8A095] mt-0.5 wrap-break-word">
                      {seg.wylie}
                      {seg.fusedSuffix && (
                        <span
                          title={seg.surfaceText ? `Surface form: ${seg.surfaceText}` : undefined}
                          className="ml-1.5 font-normal text-[#8B261D] dark:text-[#E28376]"
                        >
                          + {seg.fusedSuffix}
                        </span>
                      )}
                    </div>
                  )}
                  {(sanskritList.length > 0 || (activeSet.has('84000') && seg.sanskrit)) && (
                    <div className="text-xs italic text-[#1E3A5F] dark:text-[#93B5E1] mt-1 wrap-break-word">
                      Skt.{' '}
                      {sanskritList.length > 0
                        ? `${sanskritList.slice(0, 3).join(', ')}${sanskritList.length > 3 ? '…' : ''}`
                        : seg.sanskrit}
                    </div>
                  )}
                  {(() => {
                    const cues: Array<{
                      key: string;
                      text: string;
                      className: string;
                      title?: string;
                    }> = [];
                    if (seg.syntax) {
                      const confTitle =
                        seg.syntax.confidence === 'high'
                          ? 'Rule-based syntax role (high confidence from particle)'
                          : seg.syntax.confidence === 'likely'
                          ? 'Likely syntactic role (rule-based heuristic)'
                          : 'Tentative syntactic hint (rule-based heuristic)';
                      cues.push({
                        key: `syntax-${seg.syntax.role}`,
                        text:
                          seg.syntax.confidence === 'tentative'
                            ? `${seg.syntax.label}?`
                            : seg.syntax.label,
                        className:
                          seg.syntax.confidence === 'tentative'
                            ? 'italic text-[#7C4A03]/75 dark:text-[#E5B567]/75'
                            : 'font-medium text-[#7C4A03] dark:text-[#E5B567]',
                        title: confTitle,
                      });
                    }
                    if (seg.morphology) {
                      cues.push({
                        key: `morph-${seg.morphology.role}`,
                        text: seg.morphology.label,
                        className:
                          seg.morphology.kind === 'fused'
                            ? 'text-[#8B261D] dark:text-[#E28376]'
                            : 'text-[#57534E] dark:text-[#C8C0B4]',
                      });
                    }
                    if (seg.isCompound) {
                      cues.push({
                        key: 'compound',
                        text: 'Compound',
                        className: 'text-[#6E655D] dark:text-[#A8A095]',
                      });
                    }
                    if (activeSet.has('verb') && seg.verbInfo) {
                      const vi = seg.verbInfo;
                      const parts: string[] = [];
                      if (vi.isInflectedStem && vi.tenses.length > 0) {
                        parts.push(`${vi.tenses.join('/')} stem of ${vi.lemma}`);
                      } else if (vi.tenses.length > 0) {
                        parts.push(`Verb (${vi.tenses.join('/')})`);
                      } else {
                        parts.push('Verb');
                      }
                      if (vi.transitivity === 'transitive') parts.push('trans.');
                      else if (vi.transitivity === 'intransitive') parts.push('intrans.');
                      else if (vi.transitivity === 'both') parts.push('trans./intrans.');
                      if (vi.syntaxFrames.length > 0) {
                        parts.push(`[${vi.syntaxFrames[0]}]`);
                      }
                      cues.push({
                        key: 'verb',
                        text: parts.join(' '),
                        className: 'text-[#5B3E6B] dark:text-[#C9A7DB]',
                        title: `Verbinator lemma: ${vi.lemma}`,
                      });
                    }
                    if (activeSet.has('84000') && seg.isDomainTerm) {
                      const catLabel = seg.domainCategory
                        ? `84000 ${seg.domainCategory}`
                        : 'Buddhist term';
                      cues.push({
                        key: 'domain',
                        text: catLabel,
                        className: 'text-[#1E3A5F] dark:text-[#93B5E1]',
                      });
                    }
                    const selPos = seg.grammarAnalysis?.selectedPos;
                    if (
                      selPos &&
                      selPos !== 'unknown' &&
                      selPos !== 'particle' &&
                      !(selPos === 'verb' && activeSet.has('verb') && seg.verbInfo) &&
                      !(selPos === 'negation' && seg.morphology?.kind === 'negation') &&
                      !(selPos === 'nominalizer' && seg.morphology?.kind === 'nominalizer')
                    ) {
                      cues.push({
                        key: `pos-${selPos}`,
                        text: selPos.charAt(0).toUpperCase() + selPos.slice(1),
                        className: 'text-[#2F5D50] dark:text-[#7EB8A6]',
                        title: seg.grammarAnalysis?.grammaticalFunction || `Grammar POS: ${selPos}`,
                      });
                    }
                    if (seg.sentenceBoundaryAfter) {
                      cues.push({
                        key: 'boundary',
                        text: 'Sentence end',
                        className: 'text-[#8B261D] dark:text-[#E28376] font-medium',
                        title: seg.sentenceBoundaryRule
                          ? `Boundary rule: ${seg.sentenceBoundaryRule}`
                          : 'Detected sentence boundary',
                      });
                    }
                    if (cues.length === 0) return null;
                    return (
                      <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[10.5px] leading-snug">
                        {cues.map((cue, cIdx) => (
                          <span key={cue.key} className="inline-flex items-center gap-1.5">
                            {cIdx > 0 && (
                              <span
                                aria-hidden="true"
                                className="text-stone-300 dark:text-stone-700"
                              >
                                ·
                              </span>
                            )}
                            <span title={cue.title} className={cue.className}>
                              {cue.text}
                            </span>
                          </span>
                        ))}
                      </div>
                    );
                  })()}
                </div>

                {/* Column 2: Up to 2 abbreviated lexicon sources + +N pill */}
                <div className="pt-1 text-[11px] font-semibold tracking-wide leading-relaxed">
                  {seg.found && sourceCodes.length > 0 ? (
                    (() => {
                      const visibleSources = sourceCodes.slice(0, 2);
                      const hiddenSources = sourceCodes.slice(2);
                      const hiddenLabel = hiddenSources.map((c) => SOURCE_FULL[c]).join(', ');
                      return (
                        <div className="flex flex-wrap items-center gap-x-1 gap-y-1">
                          {visibleSources.map((code, cIdx) => (
                            <span key={code} className="inline-flex items-center gap-1">
                              {cIdx > 0 && (
                                <span
                                  aria-hidden="true"
                                  className="text-stone-300 dark:text-stone-700 font-normal"
                                >
                                  ·
                                </span>
                              )}
                              <span className={SOURCE_CODE_CLASSES[code]}>{SOURCE_ABBR[code]}</span>
                            </span>
                          ))}
                          {hiddenSources.length > 0 && (
                            <span
                              title={hiddenLabel}
                              aria-label={`Also in: ${hiddenLabel}`}
                              className="relative group inline-flex items-center px-1.5 py-0.5 text-[10px] font-medium leading-none rounded-full border border-stone-200 dark:border-stone-700 bg-stone-100/80 dark:bg-stone-800/80 text-[#57534E] dark:text-[#C8C0B4] tabular-nums cursor-default"
                            >
                              +{hiddenSources.length}
                              <span
                                role="tooltip"
                                className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-150 absolute left-0 bottom-full mb-1.5 z-20 whitespace-nowrap rounded border border-stone-200 dark:border-stone-700 bg-[#1C1917] dark:bg-[#F2EFE9] px-2 py-1 text-[11px] font-normal tracking-normal text-[#FBF9F5] dark:text-[#141210] shadow-sm"
                              >
                                {hiddenLabel}
                              </span>
                            </span>
                          )}
                        </div>
                      );
                    })()
                  ) : (
                    <span className="text-stone-400 dark:text-stone-600 font-normal">—</span>
                  )}
                </div>

                {/* Column 3: First definition + accordion toggle */}
                <div className="flex items-start justify-between gap-4 min-w-0 pt-0.5">
                  {seg.found ? (
                    <>
                      <div className="min-w-0 flex-1">
                        <div
                          className={
                            summaryDef.isTibetanOnly
                              ? 'font-tibetan text-[16px] leading-[2.05] pt-2 -mt-2 text-[#292524] dark:text-[#E7E2D9] line-clamp-2'
                              : /[\u0F00-\u0FFF]/.test(summaryDef.text)
                              ? 'text-[14.5px] leading-[1.95] pt-2 -mt-2 text-[#292524] dark:text-[#E7E2D9] line-clamp-2'
                              : 'text-[14.5px] leading-[1.6] text-[#292524] dark:text-[#E7E2D9] line-clamp-2'
                          }
                        >
                          {summaryDef.text || 'Loading definition…'}
                        </div>
                        {rankingMode === 'contextual' &&
                          topRanked &&
                          rankedSenses.length > 1 &&
                          topRanked.reasons.length > 0 && (
                            <div className="mt-1 flex flex-wrap items-center gap-x-1.5 text-[10.5px] text-[#6E655D] dark:text-[#A8A095]">
                              <span
                                className={`font-medium ${SOURCE_CODE_CLASSES[topRanked.source]}`}
                              >
                                {SOURCE_ABBR[topRanked.source]}
                              </span>
                              <span aria-hidden="true" className="text-stone-300 dark:text-stone-700">
                                ·
                              </span>
                              <span>{topRanked.reasons.join(' · ')}</span>
                            </div>
                          )}
                      </div>
                      <button
                        type="button"
                        aria-expanded={isExpanded}
                        aria-label={
                          isExpanded
                            ? `Hide definitions for ${seg.wylie}`
                            : extraCount > 0
                            ? `Show ${extraCount} more definitions for ${seg.wylie}`
                            : `Show definitions for ${seg.wylie}`
                        }
                        title={
                          isExpanded
                            ? 'Hide definitions'
                            : extraCount > 0
                            ? `${extraCount} more ${extraCount === 1 ? 'definition' : 'definitions'}`
                            : 'Show definitions'
                        }
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleRow(row);
                        }}
                        className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium rounded border border-stone-200 dark:border-stone-700 text-[#57534E] dark:text-[#C8C0B4] hover:border-[#8B261D]/50 hover:text-[#8B261D] dark:hover:border-[#D97062]/55 dark:hover:text-[#E28376] transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums"
                      >
                        {!isExpanded && extraCount > 0 && <span>+{extraCount}</span>}
                        <ChevronDown
                          className={`w-3.5 h-3.5 transition-transform duration-200 ${
                            isExpanded ? 'rotate-180' : ''
                          }`}
                        />
                      </button>
                    </>
                  ) : (
                    <>
                      <span className="text-sm text-[#6E655D] dark:text-[#A8A095]">
                        No match in selected scope
                      </span>
                      {isAdmin && onRequestSaveCustomEntry && (
                        <button
                          type="button"
                          onClick={() => onRequestSaveCustomEntry(seg.wylie)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded border border-[#2F5D50]/40 dark:border-[#7EB8A6]/45 text-[#2F5D50] dark:text-[#7EB8A6] hover:bg-[#2F5D50]/8 dark:hover:bg-[#7EB8A6]/12 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <BookmarkPlus className="w-3.5 h-3.5" />
                          <span>Save to Dharmamitra</span>
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>

              {/* Expanded Accordion Panel */}
              {seg.found && isExpanded && (
                <div className="border-t border-stone-200/80 dark:border-stone-800/80 bg-[#FBF9F5]/80 dark:bg-[#141210]/50 px-6 py-5 space-y-5">
                  {isLoading && !scoped && (
                    <div className="flex items-center gap-2 text-xs text-[#6E655D] dark:text-[#A8A095]">
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-[#8B261D] dark:text-[#E28376]" />
                      <span>Loading definitions…</span>
                    </div>
                  )}

                  {loadError && !scoped && (
                    <p className="text-xs text-[#8B261D] dark:text-[#E28376]">{loadError}</p>
                  )}

                  {scoped && (
                    <>
                      {rankingMode === 'contextual' && rankedSenses.length > 1 ? (
                        <ol className="space-y-4">
                          {rankedSenses.map((item, rIdx) => (
                            <li
                              key={item.id}
                              className="grid grid-cols-[minmax(190px,240px)_minmax(0,1fr)] xl:grid-cols-[minmax(210px,265px)_minmax(0,1fr)] gap-x-6 items-start pt-3.5 border-t border-stone-200/70 dark:border-stone-800/70 first:pt-0 first:border-t-0"
                            >
                              <div className="pt-0.5 space-y-0.5">
                                <div className="flex items-baseline gap-1.5 text-xs">
                                  <span className="text-[#6E655D] dark:text-[#A8A095] tabular-nums w-4">
                                    {rIdx + 1}.
                                  </span>
                                  <span
                                    className={`font-medium ${SOURCE_CODE_CLASSES[item.source]}`}
                                  >
                                    {SOURCE_FULL[item.source]}
                                  </span>
                                </div>
                                {(item.category || item.reasons.length > 0) && (
                                  <div className="pl-5.5 text-[11px] text-[#6E655D] dark:text-[#A8A095]">
                                    {[
                                      item.category,
                                      ...item.reasons,
                                    ]
                                      .filter(Boolean)
                                      .join(' · ')}
                                  </div>
                                )}
                              </div>
                              <div className="min-w-0 space-y-1">
                                {item.source === 'tcm' ? (
                                  <p className="font-tibetan text-[18px] leading-[1.95] text-[#292524] dark:text-[#E7E2D9] wrap-break-word">
                                    {item.rawText}
                                  </p>
                                ) : item.source === 'dm' ? (
                                  <p className="text-[15px] leading-[1.72] text-[#292524] dark:text-[#E7E2D9] whitespace-pre-wrap wrap-break-word">
                                    {item.rawText}
                                  </p>
                                ) : (
                                  <RichDefinition
                                    text={item.rawText}
                                    crossRefs={scoped.crossRefs}
                                    scriptDisplay={scriptDisplay}
                                    onSelectTerm={onOpenInDictionary}
                                  />
                                )}
                                {item.source === '84000' &&
                                  item.sourceUrl &&
                                  /^https?:\/\//i.test(item.sourceUrl) && (
                                    <a
                                      href={item.sourceUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1 text-xs text-[#1E3A5F] dark:text-[#93B5E1] hover:underline"
                                    >
                                      <span>Original glossary entry</span>
                                      <ExternalLink className="w-3 h-3" />
                                    </a>
                                  )}
                              </div>
                            </li>
                          ))}
                        </ol>
                      ) : (
                        <>
                      {/* Rangjung Yeshe */}
                      {scoped.inRy && scoped.ry.length > 0 && (
                        <div className="grid grid-cols-[minmax(190px,240px)_minmax(0,1fr)] xl:grid-cols-[minmax(210px,265px)_minmax(0,1fr)] gap-x-6 items-start">
                          <div className="text-xs font-medium text-[#8B261D] dark:text-[#E28376] pt-0.5">
                            Rangjung Yeshe{' '}
                            <span className="text-[#6E655D] dark:text-[#A8A095] font-normal tabular-nums">
                              ({scoped.ry.length})
                            </span>
                          </div>
                          <ol className="space-y-2.5 min-w-0">
                            {scoped.ry.map((sense, sIdx) => (
                              <li key={sIdx} className="flex items-start gap-2.5">
                                {scoped.ry.length > 1 && (
                                  <span className="text-xs text-[#6E655D] dark:text-[#A8A095] tabular-nums pt-1 shrink-0 w-4">
                                    {sIdx + 1}.
                                  </span>
                                )}
                                <div className="min-w-0 flex-1">
                                  <RichDefinition
                                    text={sense}
                                    crossRefs={scoped.crossRefs}
                                    scriptDisplay={scriptDisplay}
                                    onSelectTerm={onOpenInDictionary}
                                  />
                                </div>
                              </li>
                            ))}
                          </ol>
                        </div>
                      )}

                      {/* Ives Waldo */}
                      {scoped.inIw && scoped.iw.length > 0 && (
                        <div className="grid grid-cols-[minmax(190px,240px)_minmax(0,1fr)] xl:grid-cols-[minmax(210px,265px)_minmax(0,1fr)] gap-x-6 items-start pt-4 border-t border-stone-200/70 dark:border-stone-800/70 first:pt-0 first:border-t-0">
                          <div className="text-xs font-medium text-[#1C1917] dark:text-[#F2EFE9] pt-0.5">
                            Ives Waldo{' '}
                            <span className="text-[#6E655D] dark:text-[#A8A095] font-normal tabular-nums">
                              ({scoped.iw.length})
                            </span>
                          </div>
                          <ol className="space-y-2.5 min-w-0">
                            {scoped.iw.map((sense, sIdx) => (
                              <li key={sIdx} className="flex items-start gap-2.5">
                                {scoped.iw.length > 1 && (
                                  <span className="text-xs text-[#6E655D] dark:text-[#A8A095] tabular-nums pt-1 shrink-0 w-4">
                                    {sIdx + 1}.
                                  </span>
                                )}
                                <div className="min-w-0 flex-1">
                                  <RichDefinition
                                    text={sense}
                                    crossRefs={scoped.crossRefs}
                                    scriptDisplay={scriptDisplay}
                                    onSelectTerm={onOpenInDictionary}
                                  />
                                </div>
                              </li>
                            ))}
                          </ol>
                        </div>
                      )}

                      {/* 84000 */}
                      {scoped.in84000 && scoped.e84Entries.length > 0 && (
                        <div className="grid grid-cols-[minmax(190px,240px)_minmax(0,1fr)] xl:grid-cols-[minmax(210px,265px)_minmax(0,1fr)] gap-x-6 items-start pt-4 border-t border-stone-200/70 dark:border-stone-800/70 first:pt-0 first:border-t-0">
                          <div className="text-xs font-medium text-[#1E3A5F] dark:text-[#93B5E1] pt-0.5 space-y-1">
                            <div>
                              84000{' '}
                              <span className="text-[#6E655D] dark:text-[#A8A095] font-normal tabular-nums">
                                ({scoped.e84Entries.length})
                              </span>
                            </div>
                            {scoped.e84Sanskrit.length > 0 && (
                              <div className="text-[11.5px] font-normal italic text-[#6E655D] dark:text-[#A8A095] wrap-break-word">
                                Sanskrit: {scoped.e84Sanskrit.join(', ')}
                              </div>
                            )}
                          </div>
                          <div className="space-y-3 min-w-0">
                            {scoped.e84Entries.map((item, sIdx) => (
                              <div key={sIdx} className="space-y-1">
                                {item.category && (
                                  <div className="text-[11px] font-medium text-[#6E655D] dark:text-[#A8A095]">
                                    {item.category}
                                  </div>
                                )}
                                <RichDefinition
                                  text={item.text}
                                  crossRefs={scoped.crossRefs}
                                  scriptDisplay={scriptDisplay}
                                  onSelectTerm={onOpenInDictionary}
                                />
                                {item.sourceUrl && /^https?:\/\//i.test(item.sourceUrl) && (
                                  <a
                                    href={item.sourceUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 text-xs text-[#1E3A5F] dark:text-[#93B5E1] hover:underline"
                                  >
                                    <span>Original glossary entry</span>
                                    <ExternalLink className="w-3 h-3" />
                                  </a>
                                )}
                              </div>
                            ))}
                            {scoped.e84Synonyms.length > 0 && (
                              <div className="text-xs text-[#6E655D] dark:text-[#A8A095] pt-1">
                                <span className="font-medium">Synonyms: </span>
                                {scoped.e84Synonyms.map((syn, idx) => (
                                  <span key={`${syn.wylie}-${idx}`}>
                                    {idx > 0 && ', '}
                                    {syn.exists ? (
                                      <button
                                        type="button"
                                        onClick={() => onOpenInDictionary(syn.wylie)}
                                        className="text-[#1E3A5F] dark:text-[#93B5E1] hover:underline cursor-pointer"
                                      >
                                        {syn.wylie}
                                      </button>
                                    ) : (
                                      <span>{syn.wylie}</span>
                                    )}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>
                      )}

                      {/* Tshig Mdzod Chen Mo */}
                      {scoped.inTcm && scoped.tcm.length > 0 && (
                        <div className="grid grid-cols-[minmax(190px,240px)_minmax(0,1fr)] xl:grid-cols-[minmax(210px,265px)_minmax(0,1fr)] gap-x-6 items-start pt-4 border-t border-stone-200/70 dark:border-stone-800/70 first:pt-0 first:border-t-0">
                          <div className="text-xs font-medium text-[#7C4A03] dark:text-[#E5B567] pt-0.5">
                            Tshig Mdzod Chen Mo{' '}
                            <span className="text-[#6E655D] dark:text-[#A8A095] font-normal tabular-nums">
                              ({scoped.tcm.length})
                            </span>
                          </div>
                          <ol className="space-y-2.5 min-w-0">
                            {scoped.tcm.map((sense, sIdx) => (
                              <li key={sIdx} className="flex items-start gap-2.5">
                                {scoped.tcm.length > 1 && (
                                  <span className="text-xs text-[#6E655D] dark:text-[#A8A095] tabular-nums pt-1 shrink-0 w-4">
                                    {sIdx + 1}.
                                  </span>
                                )}
                                <p className="font-tibetan text-[18px] leading-[1.95] text-[#292524] dark:text-[#E7E2D9] wrap-break-word">
                                  {sense}
                                </p>
                              </li>
                            ))}
                          </ol>
                        </div>
                      )}

                      {/* Verbinator */}
                      {scoped.inVerb && scoped.verb && scoped.verb.length > 0 && (
                        <div className="grid grid-cols-[minmax(190px,240px)_minmax(0,1fr)] xl:grid-cols-[minmax(210px,265px)_minmax(0,1fr)] gap-x-6 items-start pt-4 border-t border-stone-200/70 dark:border-stone-800/70 first:pt-0 first:border-t-0">
                          <div className="text-xs font-medium text-[#5B3E6B] dark:text-[#C9A7DB] pt-0.5 space-y-1">
                            <div>
                              Verbinator{' '}
                              <span className="text-[#6E655D] dark:text-[#A8A095] font-normal tabular-nums">
                                ({scoped.verb.length})
                              </span>
                            </div>
                            {scoped.verbInfo?.[0] && (
                              <div className="text-[11px] font-normal text-[#6E655D] dark:text-[#A8A095] space-y-0.5">
                                {scoped.verbInfo[0].transitivity && (
                                  <div className="capitalize italic text-[#5B3E6B] dark:text-[#C9A7DB]">
                                    {scoped.verbInfo[0].transitivity === 'both'
                                      ? 'trans. / intrans.'
                                      : scoped.verbInfo[0].transitivity}
                                    {scoped.verbInfo[0].volition
                                      ? ` · ${
                                          scoped.verbInfo[0].volition === 'both'
                                            ? 'vol. / invol.'
                                            : scoped.verbInfo[0].volition
                                        }`
                                      : ''}
                                  </div>
                                )}
                                {scoped.verbInfo[0].syntaxFrames.length > 0 && (
                                  <div className="font-mono-ref text-[11px]">
                                    {scoped.verbInfo[0].syntaxFrames.map((f) => `[${f}]`).join(' ')}
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                          <ol className="space-y-2.5 min-w-0">
                            {scoped.verb.map((sense, sIdx) => (
                              <li key={sIdx} className="flex items-start gap-2.5">
                                {scoped.verb!.length > 1 && (
                                  <span className="text-xs text-[#6E655D] dark:text-[#A8A095] tabular-nums pt-1 shrink-0 w-4">
                                    {sIdx + 1}.
                                  </span>
                                )}
                                <div className="min-w-0 flex-1">
                                  <RichDefinition
                                    text={sense}
                                    crossRefs={scoped.crossRefs}
                                    scriptDisplay={scriptDisplay}
                                    onSelectTerm={onOpenInDictionary}
                                  />
                                </div>
                              </li>
                            ))}
                          </ol>
                        </div>
                      )}

                      {/* Dharmamitra */}
                      {scoped.inDm && scoped.dm && scoped.dm.length > 0 && (
                        <div className="grid grid-cols-[minmax(190px,240px)_minmax(0,1fr)] xl:grid-cols-[minmax(210px,265px)_minmax(0,1fr)] gap-x-6 items-start pt-4 border-t border-stone-200/70 dark:border-stone-800/70 first:pt-0 first:border-t-0">
                          <div className="text-xs font-medium text-[#2F5D50] dark:text-[#7EB8A6] pt-0.5">
                            Dharmamitra
                          </div>
                          <div className="space-y-2 min-w-0">
                            {scoped.dm.map((sense, sIdx) => (
                              <p
                                key={sIdx}
                                className="text-[15px] leading-[1.72] text-[#292524] dark:text-[#E7E2D9] whitespace-pre-wrap wrap-break-word"
                              >
                                {sense}
                              </p>
                            ))}
                          </div>
                        </div>
                      )}
                        </>
                      )}

                      {/* Grammar analysis details */}
                      {(seg.grammarAnalysis?.grammaticalFunction ||
                        seg.grammarAnalysis?.rule ||
                        (seg.grammarAnalysis?.posCandidates &&
                          seg.grammarAnalysis.posCandidates.length > 0) ||
                        seg.sentenceBoundaryAfter) && (
                        <div className="grid grid-cols-[minmax(190px,240px)_minmax(0,1fr)] xl:grid-cols-[minmax(210px,265px)_minmax(0,1fr)] gap-x-6 items-start pt-4 border-t border-stone-200/70 dark:border-stone-800/70 text-xs">
                          <div className="font-medium text-[#2F5D50] dark:text-[#7EB8A6]">
                            Grammar analysis
                            {seg.grammarAnalysis?.confidence && (
                              <span className="ml-1.5 font-normal text-[#6E655D] dark:text-[#A8A095]">
                                ({seg.grammarAnalysis.confidence})
                              </span>
                            )}
                          </div>
                          <div className="space-y-1 text-[#44403C] dark:text-[#D6CFC5]">
                            {seg.grammarAnalysis?.grammaticalFunction && (
                              <div>{seg.grammarAnalysis.grammaticalFunction}</div>
                            )}
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[#6E655D] dark:text-[#A8A095]">
                              {seg.grammarAnalysis?.posCandidates &&
                                seg.grammarAnalysis.posCandidates.length > 0 && (
                                  <span>
                                    POS:{' '}
                                    {seg.grammarAnalysis.selectedPos ??
                                      seg.grammarAnalysis.posCandidates.join(' / ')}
                                  </span>
                                )}
                              {seg.grammarAnalysis?.rule && (
                                <span>
                                  · Rule: <span className="font-mono-ref">{seg.grammarAnalysis.rule}</span>
                                </span>
                              )}
                              {seg.sentenceBoundaryAfter && (
                                <span className="text-[#8B261D] dark:text-[#E28376]">
                                  · Sentence boundary
                                  {seg.sentenceBoundaryRule ? ` (${seg.sentenceBoundaryRule})` : ''}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      )}

                      {/* Footer action row inside expanded panel */}
                      <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-stone-200/80 dark:border-stone-800/80 text-xs">
                        <div className="flex items-center gap-4">
                          <button
                            type="button"
                            onClick={() => onToggleBookmark(rawEntry ?? scoped)}
                            className={`inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                              isBookmarked
                                ? 'text-[#8B261D] dark:text-[#E28376]'
                                : 'text-[#6E655D] dark:text-[#A8A095] hover:text-[#1C1917] dark:hover:text-[#F2EFE9]'
                            }`}
                          >
                            {isBookmarked ? (
                              <BookmarkCheck className="w-3.5 h-3.5" />
                            ) : (
                              <Bookmark className="w-3.5 h-3.5" />
                            )}
                            <span>{isBookmarked ? 'Saved' : 'Save entry'}</span>
                          </button>
                          {isAdmin && scoped.inDm && onDeleteCustomEntry && (
                            <button
                              type="button"
                              onClick={() => onDeleteCustomEntry(scoped.wylie)}
                              className="inline-flex items-center gap-1.5 text-[#6E655D] dark:text-[#A8A095] hover:text-[#8B261D] dark:hover:text-[#E28376] transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Remove Dharmamitra entry</span>
                            </button>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => onOpenInDictionary(scoped.wylie)}
                          className="inline-flex items-center gap-1 text-[#8B261D] dark:text-[#E28376] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <span>Open in Dictionary</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
      {analysis.alternativeHeadwords && analysis.alternativeHeadwords.length > 0 && (
        <details className="border-t border-stone-200 dark:border-stone-800 px-6 py-3 bg-[#FBF9F5]/50 dark:bg-[#141210]/40 rounded-b-md">
          <summary className="text-xs font-medium text-[#6E655D] dark:text-[#A8A095] hover:text-[#1C1917] dark:hover:text-[#F2EFE9] cursor-pointer select-none">
            Alternate dictionary groupings ({analysis.alternativeHeadwords.length})
          </summary>
          <div className="mt-3 flex flex-wrap gap-2">
            {analysis.alternativeHeadwords.map((alt) => (
              <button
                key={alt.wylie}
                type="button"
                onClick={() => onOpenInDictionary(alt.wylie)}
                title={alt.ryPreview || alt.iwPreview || alt.e84Preview || alt.tcmPreview || alt.verbPreview || alt.dmPreview || alt.wylie}
                className="inline-flex items-baseline gap-1.5 px-2.5 py-2 rounded border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#1B1815] text-xs hover:border-[#8B261D]/50 dark:hover:border-[#D97062]/50 transition-colors cursor-pointer"
              >
                {scriptDisplay !== 'wylie' && alt.tibetan && (
                  <span className="font-tibetan text-[14px] translate-y-1 text-[#1C1917] dark:text-[#F2EFE9]">
                    {alt.tibetan}
                  </span>
                )}
                {scriptDisplay !== 'tibetan' && (
                  <span className="text-[#57534E] dark:text-[#C8C0B4]">{alt.wylie}</span>
                )}
              </button>
            ))}
          </div>
        </details>
      )}
    </section>
  );
}
