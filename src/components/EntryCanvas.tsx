import {useState} from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  BookmarkCheck,
  Check,
  Columns2,
  Copy,
  ExternalLink,
  Rows2,
} from 'lucide-react';
import type {EntryDetail, ScriptDisplay} from '../types';
import {formatCompactSource, formatSourceLabel} from '../lib/textParser';
import {RichDefinition} from './RichDefinition';

interface EntryCanvasProps {
  entry: EntryDetail | null;
  loading: boolean;
  error: string | null;
  missingTerm: string | null;
  scriptDisplay: ScriptDisplay;
  isBookmarked: boolean;
  canGoBack: boolean;
  canGoForward: boolean;
  onBack: () => void;
  onForward: () => void;
  onSelectTerm: (wylie: string) => void;
  onToggleBookmark: (entry: EntryDetail) => void;
}

export function EntryCanvas({
  entry,
  loading,
  error,
  missingTerm,
  scriptDisplay,
  isBookmarked,
  canGoBack,
  canGoForward,
  onBack,
  onForward,
  onSelectTerm,
  onToggleBookmark,
}: EntryCanvasProps) {
  const [copiedField, setCopiedField] = useState<'tibetan' | 'wylie' | null>(null);
  const [compareLayout, setCompareLayout] = useState<'stacked' | 'parallel'>('stacked');

  const handleCopy = async (value: string, field: 'tibetan' | 'wylie') => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(field);
      window.setTimeout(() => setCopiedField((prev) => (prev === field ? null : prev)), 1500);
    } catch {
      // Clipboard API unavailable in restricted contexts
    }
  };

  if (loading) {
    return (
      <article className="py-8 px-6 lg:px-10">
        <div className="animate-pulse space-y-5 max-w-2xl">
          <div className="h-3 w-40 bg-stone-200 dark:bg-stone-800 rounded" />
          <div className="h-12 w-72 bg-stone-200 dark:bg-stone-800 rounded" />
          <div className="h-6 w-56 bg-stone-200 dark:bg-stone-800 rounded" />
          <div className="pt-6 border-t border-stone-200 dark:border-stone-800 space-y-3">
            <div className="h-4 w-full bg-stone-200 dark:bg-stone-800 rounded" />
            <div className="h-4 w-11/12 bg-stone-200 dark:bg-stone-800 rounded" />
            <div className="h-4 w-4/5 bg-stone-200 dark:bg-stone-800 rounded" />
          </div>
        </div>
      </article>
    );
  }

  if (error) {
    return (
      <article className="py-12 px-6 lg:px-10">
        <p className="text-xs tracking-wide text-[#6E655D] dark:text-[#A8A095] mb-2">
          Entry lookup
        </p>
        <h2 className="font-display text-3xl text-[#1C1917] dark:text-[#F2EFE9] mb-2">
          {missingTerm || 'No matching headword'}
        </h2>
        <p className="text-sm text-[#6E655D] dark:text-[#A8A095] max-w-lg leading-relaxed">
          {error} Try checking your spelling (for example, aspiration, prefix letters, or
          apostrophe for <span className="font-mono-ref">'a</span>).
        </p>
      </article>
    );
  }

  if (!entry) {
    return (
      <article className="py-16 px-6 lg:px-10">
        <p className="text-sm text-[#6E655D] dark:text-[#A8A095]">
          Select a headword from the index to inspect Rangjung Yeshe, Ives Waldo, 84000, and
          Tshig Mdzod Chen Mo definitions.
        </p>
      </article>
    );
  }

  const activeSourceCount =
    Number(entry.inRy) + Number(entry.inIw) + Number(entry.in84000) + Number(entry.inTcm);
  const totalSenses =
    entry.ry.length + entry.iw.length + entry.e84Entries.length + entry.tcm.length;
  const lastActiveSource = entry.inTcm
    ? 'tcm'
    : entry.in84000
    ? '84000'
    : entry.inIw
    ? 'iw'
    : 'ry';

  return (
    <article className="py-6 px-6 lg:px-10 max-w-5xl">
      {/* Quiet Entry Action & History Row */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-5 mb-6 border-b border-stone-200 dark:border-stone-800">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#6E655D] dark:text-[#A8A095]">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onBack}
              disabled={!canGoBack}
              aria-label="Previous entry"
              className="p-1.5 rounded hover:bg-stone-200/70 dark:hover:bg-stone-800 disabled:opacity-30 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onForward}
              disabled={!canGoForward}
              aria-label="Next entry"
              className="p-1.5 rounded hover:bg-stone-200/70 dark:hover:bg-stone-800 disabled:opacity-30 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <span aria-hidden="true">·</span>
          <span>{formatSourceLabel(entry.inRy, entry.inIw, entry.in84000, entry.inTcm)}</span>
          <span aria-hidden="true">·</span>
          <span className="tabular-nums">
            {totalSenses} {totalSenses === 1 ? 'definition' : 'definitions'}
          </span>
          <span aria-hidden="true" className="hidden sm:inline">
            ·
          </span>
          <span className="hidden sm:inline tabular-nums">
            {entry.syllableCount} {entry.syllableCount === 1 ? 'syllable' : 'syllables'}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {activeSourceCount >= 2 && (
            <button
              type="button"
              onClick={() =>
                setCompareLayout((prev) => (prev === 'stacked' ? 'parallel' : 'stacked'))
              }
              className="hidden sm:inline-flex items-center justify-center p-1.5 text-[#57534E] dark:text-[#C8C0B4] hover:text-[#1C1917] dark:hover:text-[#F2EFE9] border border-stone-200 dark:border-stone-800 rounded transition-colors shrink-0 cursor-pointer"
              aria-label={
                compareLayout === 'stacked'
                  ? 'Switch to side-by-side comparison'
                  : 'Switch to stacked comparison'
              }
              title={
                compareLayout === 'stacked'
                  ? 'Switch to side-by-side comparison'
                  : 'Switch to stacked comparison'
              }
            >
              {compareLayout === 'stacked' ? (
                <Columns2 className="w-3.5 h-3.5" />
              ) : (
                <Rows2 className="w-3.5 h-3.5" />
              )}
            </button>
          )}
          <button
            type="button"
            onClick={() => onToggleBookmark(entry)}
            aria-label={isBookmarked ? 'Remove saved entry' : 'Save entry'}
            title={isBookmarked ? 'Remove saved entry' : 'Save entry'}
            className={`inline-flex items-center justify-center p-1.5 rounded border transition-colors shrink-0 cursor-pointer ${
              isBookmarked
                ? 'border-[#8B261D]/40 bg-[#8B261D]/8 text-[#8B261D] dark:border-[#D97062]/45 dark:bg-[#D97062]/12 dark:text-[#E28376]'
                : 'border-stone-200 dark:border-stone-800 text-[#44403C] dark:text-[#D6CFC5] hover:border-stone-300 dark:hover:border-stone-700'
            }`}
          >
            {isBookmarked ? (
              <BookmarkCheck className="w-3.5 h-3.5" />
            ) : (
              <Bookmark className="w-3.5 h-3.5" />
            )}
          </button>
        </div>
      </div>

      {/* Headword Block */}
      <header className="mb-8">
        {scriptDisplay !== 'wylie' && entry.tibetan && (
          <div className="flex items-start justify-between gap-4">
            <h1 className="font-tibetan text-[clamp(2rem,4vw,3.15rem)] leading-[1.45] font-normal text-[#1C1917] dark:text-[#F2EFE9] break-words">
              {entry.tibetan}
            </h1>
            <button
              type="button"
              onClick={() => handleCopy(entry.tibetan, 'tibetan')}
              title="Copy Tibetan script"
              className="mt-2 inline-flex items-center gap-1 px-2 py-1 text-xs text-[#6E655D] dark:text-[#A8A095] hover:text-[#1C1917] dark:hover:text-[#F2EFE9] transition-colors shrink-0 cursor-pointer"
            >
              {copiedField === 'tibetan' ? (
                <>
                  <Check className="w-3.5 h-3.5 text-[#8B261D] dark:text-[#E28376]" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Tibetan</span>
                </>
              )}
            </button>
          </div>
        )}

        <div className="flex items-baseline justify-between gap-4 mt-1">
          <p
            className={`font-display text-[#44403C] dark:text-[#D6CFC5] tracking-[-0.01em] ${
              scriptDisplay === 'wylie'
                ? 'text-[clamp(2rem,3.6vw,2.75rem)] text-[#1C1917] dark:text-[#F2EFE9]'
                : 'text-2xl lg:text-[26px]'
            }`}
          >
            {entry.wylie}
          </p>
          <button
            type="button"
            onClick={() => handleCopy(entry.wylie, 'wylie')}
            title="Copy Wylie transliteration"
            className="inline-flex items-center gap-1 px-2 py-1 text-xs text-[#6E655D] dark:text-[#A8A095] hover:text-[#1C1917] dark:hover:text-[#F2EFE9] transition-colors shrink-0 cursor-pointer"
          >
            {copiedField === 'wylie' ? (
              <>
                <Check className="w-3.5 h-3.5 text-[#8B261D] dark:text-[#E28376]" />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Wylie</span>
              </>
            )}
          </button>
        </div>

        {/* Quiet Sanskrit equivalent line from 84000 */}
        {entry.e84Sanskrit.length > 0 && (
          <p className="text-sm text-[#6E655D] dark:text-[#A8A095] mt-2">
            <span className="text-xs tracking-wide mr-2">Sanskrit</span>
            <span className="italic text-[#44403C] dark:text-[#D6CFC5]">
              {entry.e84Sanskrit.join('; ')}
            </span>
          </p>
        )}
      </header>

      {/* Lexicon Definitions */}
      <div
        className={
          activeSourceCount >= 2 && compareLayout === 'parallel'
            ? 'grid grid-cols-1 xl:grid-cols-2 gap-8 xl:gap-10 pb-8'
            : 'space-y-9 pb-8'
        }
      >
        {entry.inRy && (
          <section aria-labelledby="ry-heading">
            <div className="flex items-baseline justify-between gap-4 pb-2.5 mb-4 border-b border-[#8B261D]/25 dark:border-[#D97062]/30">
              <h2
                id="ry-heading"
                className="font-display text-xl font-semibold text-[#8B261D] dark:text-[#E28376]"
              >
                Rangjung Yeshe Dictionary
              </h2>
              <span className="text-xs text-[#6E655D] dark:text-[#A8A095] tabular-nums whitespace-nowrap shrink-0">
                {entry.ry.length} {entry.ry.length === 1 ? 'entry' : 'entries'}
              </span>
            </div>

            <div className="space-y-4">
              {entry.ry.map((def, idx) => (
                <div key={idx} className={entry.ry.length > 1 ? 'flex gap-3.5' : ''}>
                  {entry.ry.length > 1 && (
                    <span className="text-xs font-medium text-[#6E655D] dark:text-[#A8A095] tabular-nums pt-[5px] shrink-0 w-5">
                      {idx + 1}.
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <RichDefinition
                      text={def}
                      crossRefs={entry.crossRefs}
                      scriptDisplay={scriptDisplay}
                      onSelectTerm={onSelectTerm}
                    />
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {entry.inIw && (
          <section aria-labelledby="iw-heading">
            <div className="flex items-baseline justify-between gap-4 pb-2.5 mb-4 border-b border-stone-300 dark:border-stone-700">
              <h2
                id="iw-heading"
                className="font-display text-xl font-semibold text-[#1C1917] dark:text-[#F2EFE9]"
              >
                Ives Waldo Dictionary
              </h2>
              <span className="text-xs text-[#6E655D] dark:text-[#A8A095] tabular-nums whitespace-nowrap shrink-0">
                {entry.iw.length} {entry.iw.length === 1 ? 'entry' : 'entries'}
              </span>
            </div>

            <div className="space-y-4">
              {entry.iw.map((def, idx) => (
                <div key={idx} className={entry.iw.length > 1 ? 'flex gap-3.5' : ''}>
                  {entry.iw.length > 1 && (
                    <span className="text-xs font-medium text-[#6E655D] dark:text-[#A8A095] tabular-nums pt-[5px] shrink-0 w-5">
                      {idx + 1}.
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <RichDefinition
                      text={def}
                      crossRefs={entry.crossRefs}
                      scriptDisplay={scriptDisplay}
                      onSelectTerm={onSelectTerm}
                    />
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {entry.in84000 && (
          <section
            aria-labelledby="e84-heading"
            className={
              activeSourceCount === 3 &&
              compareLayout === 'parallel' &&
              lastActiveSource === '84000'
                ? 'xl:col-span-2'
                : undefined
            }
          >
            <div className="flex items-baseline justify-between gap-4 pb-2.5 mb-4 border-b border-[#1E3A5F]/25 dark:border-[#93B5E1]/30">
              <h2
                id="e84-heading"
                className="font-display text-xl font-semibold text-[#1E3A5F] dark:text-[#93B5E1]"
              >
                84000 Glossary
              </h2>
              <span className="text-xs text-[#6E655D] dark:text-[#A8A095] tabular-nums whitespace-nowrap shrink-0">
                {entry.e84Entries.length > 0
                  ? `${entry.e84Entries.length} ${
                      entry.e84Entries.length === 1 ? 'entry' : 'entries'
                    }`
                  : 'Reference'}
              </span>
            </div>

            {entry.e84Entries.length > 0 && (
              <div className="space-y-5">
                {entry.e84Entries.map((item, idx) => (
                  <div key={idx} className={entry.e84Entries.length > 1 ? 'flex gap-3.5' : ''}>
                    {entry.e84Entries.length > 1 && (
                      <span className="text-xs font-medium text-[#6E655D] dark:text-[#A8A095] tabular-nums pt-[5px] shrink-0 w-5">
                        {idx + 1}.
                      </span>
                    )}
                    <div className="min-w-0 flex-1 space-y-1.5">
                      {(item.category || item.sourceUrl) && (
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#6E655D] dark:text-[#A8A095]">
                          {item.category && (
                            <span className="capitalize italic">{item.category}</span>
                          )}
                          {item.category && item.sourceUrl && (
                            <span aria-hidden="true">·</span>
                          )}
                          {item.sourceUrl && (
                            <a
                              href={item.sourceUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-[#1E3A5F] dark:text-[#93B5E1] hover:underline"
                            >
                              <span>84000 authority</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                        </div>
                      )}
                      <RichDefinition
                        text={item.text}
                        crossRefs={entry.crossRefs}
                        scriptDisplay={scriptDisplay}
                        onSelectTerm={onSelectTerm}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}

            {entry.e84Synonyms.length > 0 && entry.e84Entries.length === 0 && (
              <div className="text-sm text-[#44403C] dark:text-[#D6CFC5] leading-relaxed">
                <span className="text-xs text-[#6E655D] dark:text-[#A8A095] mr-2">
                  Synonyms
                </span>
                {entry.e84Synonyms.map((syn, i) => (
                  <span key={syn.wylie}>
                    {i > 0 && <span className="text-[#6E655D] dark:text-[#A8A095]">, </span>}
                    {syn.exists ? (
                      <button
                        type="button"
                        onClick={() => onSelectTerm(syn.wylie)}
                        className="underline decoration-[#1E3A5F]/40 dark:decoration-[#93B5E1]/40 underline-offset-[3px] text-[#1E3A5F] dark:text-[#93B5E1] hover:decoration-current cursor-pointer"
                      >
                        {scriptDisplay === 'tibetan' && syn.tibetan ? (
                          <span className="font-tibetan">{syn.tibetan}</span>
                        ) : scriptDisplay === 'both' && syn.tibetan ? (
                          <>
                            <span className="font-tibetan">{syn.tibetan}</span>
                            <span className="text-xs opacity-80 ml-1">({syn.wylie})</span>
                          </>
                        ) : (
                          syn.wylie
                        )}
                      </button>
                    ) : (
                      <span className="italic">{syn.wylie}</span>
                    )}
                  </span>
                ))}
              </div>
            )}
          </section>
        )}

        {entry.inTcm && (
          <section
            aria-labelledby="tcm-heading"
            className={
              activeSourceCount === 3 &&
              compareLayout === 'parallel' &&
              lastActiveSource === 'tcm'
                ? 'xl:col-span-2'
                : undefined
            }
          >
            <div className="flex items-baseline justify-between gap-4 pb-2.5 mb-4 border-b border-[#7C4A03]/25 dark:border-[#E5B567]/30">
              <h2
                id="tcm-heading"
                className="font-display text-xl font-semibold text-[#7C4A03] dark:text-[#E5B567]"
              >
                Tshig Mdzod Chen Mo
                <span className="font-tibetan text-base font-normal opacity-85 ml-2.5">
                  ཚིག་མཛོད་ཆེན་མོ།
                </span>
              </h2>
              <span className="text-xs text-[#6E655D] dark:text-[#A8A095] tabular-nums whitespace-nowrap shrink-0">
                {entry.tcm.length} {entry.tcm.length === 1 ? 'entry' : 'entries'}
              </span>
            </div>

            <div className="space-y-4">
              {entry.tcm.map((def, idx) => (
                <div key={idx} className={entry.tcm.length > 1 ? 'flex gap-3.5' : ''}>
                  {entry.tcm.length > 1 && (
                    <span className="text-xs font-medium text-[#6E655D] dark:text-[#A8A095] tabular-nums pt-[8px] shrink-0 w-5">
                      {idx + 1}.
                    </span>
                  )}
                  <div className="min-w-0 flex-1 font-tibetan text-[18.5px] leading-[1.95] text-[#1C1917] dark:text-[#F2EFE9] whitespace-pre-line">
                    {def}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>

      {/* Component / Root Terms */}
      {entry.componentTerms.length > 0 && (
        <section className="pt-7 pb-6 border-t border-stone-200 dark:border-stone-800">
          <h3 className="text-xs font-medium tracking-wide text-[#6E655D] dark:text-[#A8A095] mb-4">
            Component terms
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-4">
            {entry.componentTerms.map((comp) => (
              <button
                key={comp.wylie}
                type="button"
                onClick={() => onSelectTerm(comp.wylie)}
                className="text-left group cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#8B261D]"
              >
                <div className="flex items-baseline justify-between gap-2">
                  {scriptDisplay !== 'wylie' && comp.tibetan ? (
                    <span className="font-tibetan text-[16px] text-[#1C1917] dark:text-[#F2EFE9] group-hover:text-[#8B261D] dark:group-hover:text-[#E28376] transition-colors truncate">
                      {comp.tibetan}
                    </span>
                  ) : (
                    <span className="font-display text-lg font-medium text-[#1C1917] dark:text-[#F2EFE9] group-hover:text-[#8B261D] dark:group-hover:text-[#E28376] transition-colors truncate">
                      {comp.wylie}
                    </span>
                  )}
                  <span className="text-[11px] text-[#6E655D] dark:text-[#A8A095] whitespace-nowrap shrink-0">
                    {formatCompactSource(comp.inRy, comp.inIw, comp.in84000, comp.inTcm)}
                  </span>
                </div>
                {scriptDisplay === 'both' && (
                  <p className="text-xs text-[#6E655D] dark:text-[#A8A095]">{comp.wylie}</p>
                )}
                <p className="text-xs text-[#57534E] dark:text-[#A8A095] line-clamp-1 mt-0.5">
                  {comp.preview}
                </p>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Related Compounds */}
      {entry.relatedCompounds.length > 0 && (
        <section className="pt-7 border-t border-stone-200 dark:border-stone-800">
          <div className="flex items-baseline justify-between gap-4 mb-4">
            <h3 className="text-xs font-medium tracking-wide text-[#6E655D] dark:text-[#A8A095]">
              Compounds beginning with {entry.wylie}
            </h3>
            <span className="text-xs text-[#6E655D] dark:text-[#A8A095] tabular-nums">
              {entry.relatedCompounds.length} shown
            </span>
          </div>
          <div className="divide-y divide-stone-200/75 dark:divide-stone-800/80">
            {entry.relatedCompounds.map((rel) => (
              <button
                key={rel.wylie}
                type="button"
                onClick={() => onSelectTerm(rel.wylie)}
                className="w-full py-2.5 text-left flex flex-col sm:flex-row sm:items-baseline gap-1 sm:gap-4 group hover:bg-stone-100/70 dark:hover:bg-stone-800/40 px-2 -mx-2 rounded transition-colors cursor-pointer"
              >
                <div className="sm:w-[36%] shrink-0 flex flex-col">
                  {scriptDisplay !== 'wylie' && rel.tibetan && (
                    <span className="font-tibetan text-[15.5px] text-[#1C1917] dark:text-[#F2EFE9] group-hover:text-[#8B261D] dark:group-hover:text-[#E28376] transition-colors">
                      {rel.tibetan}
                    </span>
                  )}
                  {scriptDisplay !== 'tibetan' && (
                    <span className="text-xs text-[#6E655D] dark:text-[#A8A095]">{rel.wylie}</span>
                  )}
                </div>
                <div className="min-w-0 flex-1 flex items-baseline justify-between gap-3">
                  <span className="text-xs text-[#44403C] dark:text-[#C8C0B4] truncate">
                    {rel.preview}
                  </span>
                  <span className="text-[11px] text-[#6E655D] dark:text-[#A8A095] whitespace-nowrap shrink-0">
                    {formatCompactSource(rel.inRy, rel.inIw, rel.in84000, rel.inTcm)}
                  </span>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}
    </article>
  );
}
