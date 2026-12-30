import {useEffect, useState} from 'react';
import {ChevronLeft, ChevronRight} from 'lucide-react';
import type {BrowseResponse, DictFilter, LexiconMeta, ScriptDisplay} from '../types';
import {formatCompactSource} from '../lib/textParser';
import {TIBETAN_ALPHABET} from '../lib/lookup';
import {apiFetch} from '../lib/api';
import {LexiconSourcePill} from './LexiconSourcePill';

interface BrowseViewProps {
  meta: LexiconMeta | null;
  scriptDisplay: ScriptDisplay;
  onSelectTerm: (wylie: string) => void;
}

type AlphabetMode = 'english' | 'tibetan';

const EXCLUDED_LETTERS = new Set(['e', 'f', 'i', 'v']);
const LETTERS = ["'", ...'abcdefghijklmnopqrstuvwxyz'.split('').filter((l) => !EXCLUDED_LETTERS.has(l))];
const PAGE_SIZE = 48;

export function BrowseView({meta, scriptDisplay, onSelectTerm}: BrowseViewProps) {
  const [alphabetMode, setAlphabetMode] = useState<AlphabetMode>('english');
  const [englishLetter, setEnglishLetter] = useState<string>('r');
  const [tibetanLetter, setTibetanLetter] = useState<string>('ཀ');
  const [dict, setDict] = useState<DictFilter>('shared');
  const [prefix, setPrefix] = useState('');
  const [offset, setOffset] = useState(0);
  const [data, setData] = useState<BrowseResponse | null>(null);
  const [loading, setLoading] = useState(false);

  const letter = alphabetMode === 'tibetan' ? tibetanLetter : englishLetter;

  const handleModeChange = (nextMode: AlphabetMode) => {
    if (nextMode === alphabetMode) return;
    setAlphabetMode(nextMode);
    setPrefix('');
    setOffset(0);
  };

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
      <div className="pb-6 border-b border-stone-200 dark:border-stone-800 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs tracking-wide text-[#6E655D] dark:text-[#A8A095] mb-2">
            {alphabetMode === 'tibetan'
              ? 'Tibetan script alphabet index · གསལ་བྱེད་སུམ་ཅུ'
              : 'Alphabetical Wylie index'}
          </p>
          <h1 className="font-display text-[clamp(2rem,3.5vw,2.75rem)] leading-[1.15] text-[#1C1917] dark:text-[#F2EFE9]">
            Browse all lexicons
          </h1>
        </div>

        {/* English / Tibetan Alphabet Toggle */}
        <div
          role="group"
          aria-label="Alphabet script"
          className="inline-flex items-center self-start sm:self-auto p-1 rounded-lg bg-stone-100 dark:bg-[#1B1815] border border-stone-200 dark:border-stone-800"
        >
          <button
            type="button"
            aria-pressed={alphabetMode === 'english'}
            onClick={() => handleModeChange('english')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
              alphabetMode === 'english'
                ? 'bg-white dark:bg-[#2A2520] text-[#1C1917] dark:text-[#F2EFE9] shadow-xs'
                : 'text-[#6E655D] dark:text-[#A8A095] hover:text-[#1C1917] dark:hover:text-[#F2EFE9]'
            }`}
          >
            English
          </button>
          <button
            type="button"
            aria-pressed={alphabetMode === 'tibetan'}
            onClick={() => handleModeChange('tibetan')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
              alphabetMode === 'tibetan'
                ? 'bg-white dark:bg-[#2A2520] text-[#1C1917] dark:text-[#F2EFE9] shadow-xs'
                : 'text-[#6E655D] dark:text-[#A8A095] hover:text-[#1C1917] dark:hover:text-[#F2EFE9]'
            }`}
          >
            <span>Tibetan</span>
          </button>
        </div>
      </div>

      {/* Letter Rail */}
      <div className="py-5 border-b border-stone-200 dark:border-stone-800 flex flex-wrap items-center gap-1">
        {alphabetMode === 'english'
          ? LETTERS.map((ltr) => {
              const count = meta?.letterCounts?.[ltr] ?? 0;
              if (count === 0 && meta) return null;
              const active = englishLetter === ltr;
              return (
                <button
                  key={ltr}
                  type="button"
                  onClick={() => {
                    setEnglishLetter(ltr);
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
            })
          : TIBETAN_ALPHABET.map((ltr) => {
              const active = tibetanLetter === ltr;
              return (
                <button
                  key={ltr}
                  type="button"
                  onClick={() => {
                    setTibetanLetter(ltr);
                    setPrefix('');
                    setOffset(0);
                  }}
                  className={`w-10 h-10 font-tibetan text-[19px] leading-none flex items-center justify-center rounded transition-colors cursor-pointer ${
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
      <div className="sticky top-0 z-20 -mx-6 px-6 py-3.5 bg-[#FBF9F5]/95 dark:bg-[#141210]/95 backdrop-blur-sm border-b border-stone-200 dark:border-stone-800 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 flex-1 min-w-0">
          <div className="relative flex items-center gap-2 pl-3 pr-1.5 bg-white dark:bg-[#1B1815] border border-stone-200 dark:border-stone-800 rounded-md focus-within:border-[#8B261D] dark:focus-within:border-[#D97062] transition-colors w-full sm:w-100">
            <input
              type="text"
              value={prefix}
              onChange={(e) => {
                setPrefix(e.target.value);
                setOffset(0);
              }}
              placeholder={
                alphabetMode === 'tibetan'
                  ? `Filter under "${letter}" (Tibetan or Wylie)…`
                  : `Filter prefix under "${letter}"…`
              }
              aria-label={
                alphabetMode === 'tibetan'
                  ? `Filter under "${letter}" (Tibetan or Wylie)`
                  : `Filter prefix under "${letter}"`
              }
              className="flex-1 min-w-0 py-2 text-sm bg-transparent border-0 text-[#1C1917] dark:text-[#F2EFE9] placeholder:text-stone-400 focus:outline-none"
            />
            <LexiconSourcePill
              value={dict}
              onChange={(next) => {
                setDict(next);
                setOffset(0);
              }}
            />
          </div>
          <span className="text-xs text-[#6E655D] dark:text-[#A8A095] tabular-nums whitespace-nowrap">
            <span className="font-medium text-[#44403C] dark:text-[#D6CFC5]">
              {total.toLocaleString()}
            </span>{' '}
            {total === 1 ? 'headword' : 'headwords'}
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
        <div className={`grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-x-8 divide-y md:divide-y-0 transition-opacity ${loading ? 'opacity-60' : 'opacity-100'}`}>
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
                  {formatCompactSource(item.inRy, item.inIw, item.in84000, item.inTcm, item.inDm, item.inVerb)}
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
