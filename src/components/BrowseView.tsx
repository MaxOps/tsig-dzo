import {useEffect, useState} from 'react';
import {ChevronLeft, ChevronRight} from 'lucide-react';
import type {BrowseResponse, DictFilter, LexiconMeta, ScriptDisplay} from '../types';
import {formatCompactSource} from '../lib/textParser';
import {apiFetch} from '../lib/api';

interface BrowseViewProps {
  meta: LexiconMeta | null;
  scriptDisplay: ScriptDisplay;
  onSelectTerm: (wylie: string) => void;
}

const LETTERS = ["'", ...'abcdefghijklmnopqrstuvwxyz'.split('')];
const PAGE_SIZE = 48;

export function BrowseView({meta, scriptDisplay, onSelectTerm}: BrowseViewProps) {
  const [letter, setLetter] = useState<string>('r');
  const [dict, setDict] = useState<DictFilter>('shared');
  const [prefix, setPrefix] = useState('');
  const [offset, setOffset] = useState(0);
  const [data, setData] = useState<BrowseResponse | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoading(true);
      try {
        const params = new URLSearchParams({
          letter,
          dict,
          prefix: prefix.trim(),
          limit: String(PAGE_SIZE),
          offset: String(offset),
        });
        const resp = await apiFetch(`/api/browse?${params.toString()}`, {
          signal: controller.signal,
        });
        if (resp.ok) {
          const json: BrowseResponse = await resp.json();
          setData(json);
        }
      } catch {
        // ignore abort
      } finally {
        setLoading(false);
      }
    }, 100);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [letter, dict, prefix, offset]);

  const total = data?.total ?? 0;
  const pageStart = total === 0 ? 0 : offset + 1;
  const pageEnd = Math.min(total, offset + PAGE_SIZE);

  return (
    <div className="max-w-6xl mx-auto px-6 py-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 pb-6 border-b border-stone-200 dark:border-stone-800">
        <div>
          <p className="text-xs tracking-wide text-[#6E655D] dark:text-[#A8A095] mb-2">
            Alphabetical Wylie index
          </p>
          <h1 className="font-display text-[clamp(2rem,3.5vw,2.75rem)] leading-[1.15] text-[#1C1917] dark:text-[#F2EFE9]">
            Browse all four lexicons
          </h1>
        </div>

        {/* Dictionary Filter Segmented Control */}
        <div
          role="tablist"
          aria-label="Filter lexicon source"
          className="flex flex-wrap items-center gap-1 p-1 bg-[#F2EFE9] dark:bg-[#1E1B18] rounded-md self-start"
        >
          {(
            [
              {id: 'all', label: 'All Sources'},
              {id: 'shared', label: 'In All 4'},
              {id: 'ry', label: 'Rangjung Yeshe'},
              {id: 'iw', label: 'Ives Waldo'},
              {id: '84000', label: '84000'},
              {id: 'tcm', label: 'Tshig Mdzod Chen Mo'},
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              role="tab"
              aria-selected={dict === opt.id}
              onClick={() => {
                setDict(opt.id);
                setOffset(0);
              }}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                dict === opt.id
                  ? 'bg-white dark:bg-[#2A2622] text-[#1C1917] dark:text-[#F2EFE9] shadow-xs'
                  : 'text-[#6E655D] dark:text-[#A8A095] hover:text-[#1C1917] dark:hover:text-[#F2EFE9]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Letter Rail */}
      <div className="py-5 border-b border-stone-200 dark:border-stone-800 flex flex-wrap items-center gap-1">
        {LETTERS.map((ltr) => {
          const count = meta?.letterCounts?.[ltr] ?? 0;
          if (count === 0 && meta) return null;
          const active = letter === ltr;
          return (
            <button
              key={ltr}
              type="button"
              onClick={() => {
                setLetter(ltr);
                setPrefix('');
                setOffset(0);
              }}
              title={`${count.toLocaleString()} headwords`}
              className={`w-9 h-9 text-sm font-display font-semibold rounded transition-colors uppercase cursor-pointer ${
                active
                  ? 'bg-[#8B261D] text-white dark:bg-[#D97062] dark:text-[#141210]'
                  : 'text-[#44403C] dark:text-[#C8C0B4] hover:bg-stone-200/70 dark:hover:bg-stone-800'
              }`}
            >
              {ltr}
            </button>
          );
        })}
      </div>

      {/* Narrow Prefix & Pagination Summary */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 py-4">
        <div className="flex items-center gap-3">
          <input
            type="text"
            value={prefix}
            onChange={(e) => {
              setPrefix(e.target.value);
              setOffset(0);
            }}
            placeholder={`Filter prefix under "${letter}"…`}
            className="px-3 py-1.5 text-sm bg-white dark:bg-[#1B1815] border border-stone-200 dark:border-stone-800 rounded text-[#1C1917] dark:text-[#F2EFE9] placeholder:text-stone-400 focus:outline-none focus:border-[#8B261D] dark:focus:border-[#D97062] w-60"
          />
          <span className="text-xs text-[#6E655D] dark:text-[#A8A095] tabular-nums">
            {total.toLocaleString()} {total === 1 ? 'headword' : 'headwords'}
          </span>
        </div>

        <div className="flex items-center gap-2 text-xs text-[#6E655D] dark:text-[#A8A095] tabular-nums">
          <span>
            {pageStart.toLocaleString()}–{pageEnd.toLocaleString()} of {total.toLocaleString()}
          </span>
          <button
            type="button"
            disabled={offset === 0}
            onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}
            aria-label="Previous page"
            className="p-1.5 rounded border border-stone-200 dark:border-stone-800 hover:bg-stone-100 dark:hover:bg-stone-800 disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={offset + PAGE_SIZE >= total}
            onClick={() => setOffset(offset + PAGE_SIZE)}
            aria-label="Next page"
            className="p-1.5 rounded border border-stone-200 dark:border-stone-800 hover:bg-stone-100 dark:hover:bg-stone-800 disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Results List */}
      {loading && !data ? (
        <div className="py-16 text-sm text-[#6E655D] dark:text-[#A8A095]">Loading index…</div>
      ) : data && data.results.length === 0 ? (
        <div className="py-16 text-sm text-[#6E655D] dark:text-[#A8A095]">
          No headwords match this letter and prefix filter.
        </div>
      ) : (
        <div className={`grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-x-8 divide-y md:divide-y-0 border-t border-stone-200 dark:border-stone-800 transition-opacity ${loading ? 'opacity-60' : 'opacity-100'}`}>
          {data?.results.map((item) => (
            <button
              key={item.wylie}
              type="button"
              onClick={() => onSelectTerm(item.wylie)}
              className="py-3.5 border-b border-stone-200/80 dark:border-stone-800/80 text-left group cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#8B261D]"
            >
              <div className="flex items-baseline justify-between gap-2">
                {scriptDisplay !== 'wylie' && item.tibetan ? (
                  <span className="font-tibetan text-[17px] text-[#1C1917] dark:text-[#F2EFE9] group-hover:text-[#8B261D] dark:group-hover:text-[#E28376] transition-colors truncate">
                    {item.tibetan}
                  </span>
                ) : (
                  <span className="font-display text-lg font-medium text-[#1C1917] dark:text-[#F2EFE9] group-hover:text-[#8B261D] dark:group-hover:text-[#E28376] transition-colors truncate">
                    {item.wylie}
                  </span>
                )}
                <span className="text-[11px] text-[#6E655D] dark:text-[#A8A095] whitespace-nowrap shrink-0">
                  {formatCompactSource(item.inRy, item.inIw, item.in84000, item.inTcm)}
                </span>
              </div>
              {scriptDisplay === 'both' && (
                <p className="text-xs font-medium text-[#57534E] dark:text-[#C8C0B4] truncate">
                  {item.wylie}
                </p>
              )}
              <p
                className={
                  item.previewSource === 'tcm'
                    ? 'font-tibetan text-[13.5px] leading-[1.65] text-[#6E655D] dark:text-[#A8A095] line-clamp-2 mt-1'
                    : 'text-xs text-[#6E655D] dark:text-[#A8A095] line-clamp-2 mt-1 leading-relaxed'
                }
              >
                {item.preview}
              </p>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
