import {useState} from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  BookmarkCheck,
  Columns2,
  ExternalLink,
  Plus,
  Rows2,
  Trash2,
} from 'lucide-react';
import type {EntryDetail, ScriptDisplay} from '../types';
import {formatCompactSource} from '../lib/textParser';
import {LexiconSourceBadge, RichDefinition} from './RichDefinition';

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
  compactHeader?: boolean;
  onRequestSaveCustomEntry?: (wylie: string) => void;
  onDeleteCustomEntry?: (wylie: string) => void;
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
  compactHeader = false,
  onRequestSaveCustomEntry,
  onDeleteCustomEntry,
}: EntryCanvasProps) {
  const [compareLayout, setCompareLayout] = useState<'stacked' | 'parallel'>('stacked');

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
        {onRequestSaveCustomEntry && missingTerm && (
          <button
            type="button"
            onClick={() => onRequestSaveCustomEntry(missingTerm)}
            className="mt-5 inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-[#2F5D50]/45 dark:border-[#7EB8A6]/50 text-[#2F5D50] dark:text-[#7EB8A6] rounded hover:bg-[#2F5D50]/8 dark:hover:bg-[#7EB8A6]/12 transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Save to Dharmamitra</span>
          </button>
        )}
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
    Number(entry.inRy) +
    Number(entry.inIw) +
    Number(entry.in84000) +
    Number(entry.inTcm) +
    Number(Boolean(entry.inVerb)) +
    Number(Boolean(entry.inDm));
  const totalSenses =
    entry.ry.length +
    entry.iw.length +
    entry.e84Entries.length +
    entry.tcm.length +
    (entry.verb?.length ?? 0) +
    (entry.dm?.length ?? 0);
  const showTibetan = scriptDisplay !== 'wylie' && Boolean(entry.tibetan);
  const showWylie = !compactHeader || scriptDisplay === 'wylie' || !entry.tibetan;
  const lastActiveSource = entry.inDm
    ? 'dm'
    : entry.inVerb
    ? 'verb'
    : entry.inTcm
    ? 'tcm'
    : entry.in84000
    ? '84000'
    : entry.inIw
    ? 'iw'
    : 'ry';

  const metaCaption = (
    <>
      <span>
        {formatCompactSource(
          entry.inRy,
          entry.inIw,
          entry.in84000,
          entry.inTcm,
          entry.inDm,
          entry.inVerb
        )}
      </span>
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
    </>
  );

  const bookmarkButton = (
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
  );

  const actionButtons = (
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
      {bookmarkButton}
    </div>
  );

  return (
    <article className="py-6 px-0 max-w-5xl lg:px-10">
      {/* Quiet Entry Action & History Row */}
      {!compactHeader && (
        <div className="hidden md:flex flex-wrap items-center justify-between gap-4 pb-5 mb-6 border-b border-stone-200 dark:border-stone-800">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#6E655D] dark:text-[#A8A095]">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={onBack}
                disabled={!canGoBack}
                aria-label="Previous entry"
                className="py-1.5 px-3 rounded text-[#44403C] dark:text-[#D6CFC5] hover:bg-stone-200/70 dark:hover:bg-stone-800 disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#8B261D] dark:focus-visible:outline-[#D97062]"
              >
                <ArrowLeft className="w-4 h-4" strokeWidth={2.5} />
              </button>
              <button
                type="button"
                onClick={onForward}
                disabled={!canGoForward}
                aria-label="Next entry"
                className="py-1.5 px-3 rounded text-[#44403C] dark:text-[#D6CFC5] hover:bg-stone-200/70 dark:hover:bg-stone-800 disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#8B261D] dark:focus-visible:outline-[#D97062]"
              >
                <ArrowRight className="w-4 h-4" strokeWidth={2.5} />
              </button>
            </div>
            <span aria-hidden="true">·</span>
            {metaCaption}
          </div>

          {actionButtons}
        </div>
      )}

      {/* Headword Block */}
      <header className="mb-8 flex items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-baseline gap-x-3">
            {showTibetan && (
              <h1 style={{ lineHeight: "32px", fontSize: "32px" }}
                className={`font-tibetan font-tibetan-heading font-normal text-[#1C1917] dark:text-[#F2EFE9] wrap-break-word ${
                  compactHeader
                    ? 'text-[clamp(1.375rem,2vw,1.75rem)]'
                    : 'text-[clamp(1.75rem,3vw,2.5rem)]'
                }`}
              >
                {entry.tibetan}
              </h1>
            )}

            {showWylie && (
              <p style={{ position: "relative", paddingTop: "0px", top: "-12px" }}
                className={`font-display text-[#44403C] dark:text-[#D6CFC5] tracking-[-0.01em] ${
                  showTibetan ? '' : 'mt-1'
                } ${
                  scriptDisplay === 'wylie'
                    ? 'text-[clamp(2rem,3.6vw,2.75rem)] text-[#1C1917] dark:text-[#F2EFE9]'
                    : 'text-2xl lg:text-[26px]'
                }`}
              >
                {entry.wylie}
              </p>
            )}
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
        </div>

        {compactHeader ? (
          <div className="shrink-0">{actionButtons}</div>
        ) : (
          <div className="md:hidden shrink-0">{bookmarkButton}</div>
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
            <div className="hidden sm:flex items-baseline justify-between gap-4 pb-2.5 mb-4 border-b border-[#8B261D]/25 dark:border-[#D97062]/30">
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
                    <span className="text-xs font-medium text-[#6E655D] dark:text-[#A8A095] tabular-nums pt-1.25 shrink-0 w-5">
                      {idx + 1}.
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <RichDefinition
                      text={def}
                      crossRefs={entry.crossRefs}
                      scriptDisplay={scriptDisplay}
                      onSelectTerm={onSelectTerm}
                      sourceBadge="RY"
                    />
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {entry.inIw && (
          <section aria-labelledby="iw-heading">
            <div className="hidden sm:flex items-baseline justify-between gap-4 pb-2.5 mb-4 border-b border-stone-300 dark:border-stone-700">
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
                    <span className="text-xs font-medium text-[#6E655D] dark:text-[#A8A095] tabular-nums pt-1.25 shrink-0 w-5">
                      {idx + 1}.
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <RichDefinition
                      text={def}
                      crossRefs={entry.crossRefs}
                      scriptDisplay={scriptDisplay}
                      onSelectTerm={onSelectTerm}
                      sourceBadge="IW"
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
            <div className="hidden sm:flex items-baseline justify-between gap-4 pb-2.5 mb-4 border-b border-[#1E3A5F]/25 dark:border-[#93B5E1]/30">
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
                      <span className="text-xs font-medium text-[#6E655D] dark:text-[#A8A095] tabular-nums pt-1.25 shrink-0 w-5">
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
                        sourceBadge="84000"
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}

            {entry.e84Synonyms.length > 0 && entry.e84Entries.length === 0 && (
              <div className="text-sm text-[#44403C] dark:text-[#D6CFC5] leading-relaxed">
                <LexiconSourceBadge source="84000" />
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
            <div className="hidden sm:flex items-baseline justify-between gap-4 pb-2.5 mb-4 border-b border-[#7C4A03]/25 dark:border-[#E5B567]/30">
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
                    <span className="text-xs font-medium text-[#6E655D] dark:text-[#A8A095] tabular-nums pt-2 shrink-0 w-5">
                      {idx + 1}.
                    </span>
                  )}
                  <div className="min-w-0 flex-1 font-tibetan text-[18.5px] leading-[1.95] text-[#1C1917] dark:text-[#F2EFE9] whitespace-pre-line">
                    <LexiconSourceBadge source="TCM" />
                    {def}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {entry.inVerb && (entry.verb?.length ?? 0) > 0 && (
          <section
            aria-labelledby="verb-heading"
            className={
              activeSourceCount === 3 &&
              compareLayout === 'parallel' &&
              lastActiveSource === 'verb'
                ? 'xl:col-span-2'
                : undefined
            }
          >
            <div className="hidden sm:flex items-baseline justify-between gap-4 pb-2.5 mb-4 border-b border-[#5B3E6B]/25 dark:border-[#C9A7DB]/30">
              <h2
                id="verb-heading"
                className="font-display text-xl font-semibold text-[#5B3E6B] dark:text-[#C9A7DB]"
              >
                Verbinator
              </h2>
              <span className="text-xs text-[#6E655D] dark:text-[#A8A095] tabular-nums whitespace-nowrap shrink-0">
                {entry.verb!.length} {entry.verb!.length === 1 ? 'entry' : 'entries'}
              </span>
            </div>

            <div className="space-y-5">
              {entry.verb!.map((rawDef, idx) => {
                const info = entry.verbInfo?.[idx];
                const hasParadigm = Boolean(
                  info &&
                    (info.present.length > 0 ||
                      info.past.length > 0 ||
                      info.future.length > 0 ||
                      info.imperative.length > 0)
                );
                const metaParts: string[] = [];
                if (info?.transitivity) {
                  metaParts.push(
                    info.transitivity === 'both' ? 'trans. / intrans.' : info.transitivity
                  );
                }
                if (info?.volition) {
                  metaParts.push(
                    info.volition === 'both' ? 'vol. / invol.' : info.volition
                  );
                }
                if (info?.isAuxiliary) {
                  metaParts.push('auxiliary');
                }
                const stemRows = hasParadigm
                  ? ([
                      {label: 'Present', stems: info!.present},
                      {label: 'Past', stems: info!.past},
                      {label: 'Future', stems: info!.future},
                      {label: 'Imperative', stems: info!.imperative},
                    ] as const).filter((row) => row.stems.length > 0)
                  : [];

                return (
                  <div key={idx} className={entry.verb!.length > 1 ? 'flex gap-3.5' : ''}>
                    {entry.verb!.length > 1 && (
                      <span className="text-xs font-medium text-[#6E655D] dark:text-[#A8A095] tabular-nums pt-1.25 shrink-0 w-5">
                        {idx + 1}.
                      </span>
                    )}
                    <div className="min-w-0 flex-1 space-y-3">
                      {idx === 0 && (
                        <div className="sm:hidden">
                          <LexiconSourceBadge source="VN" />
                        </div>
                      )}
                      {(metaParts.length > 0 || (info?.syntaxFrames.length ?? 0) > 0) && (
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#6E655D] dark:text-[#A8A095]">
                          {metaParts.map((part, pIdx) => (
                            <span key={part} className="inline-flex items-center gap-2.5">
                              {pIdx > 0 && <span aria-hidden="true">·</span>}
                              <span className="capitalize italic text-[#5B3E6B] dark:text-[#C9A7DB]">
                                {part}
                              </span>
                            </span>
                          ))}
                          {info?.syntaxFrames.map((frame) => (
                            <span
                              key={frame}
                              className="inline-flex items-center gap-2.5"
                            >
                              {metaParts.length > 0 && <span aria-hidden="true">·</span>}
                              <span className="font-mono-ref text-[11.5px] text-[#44403C] dark:text-[#D6CFC5]">
                                [{frame}]
                              </span>
                            </span>
                          ))}
                        </div>
                      )}

                      {stemRows.length > 0 && (
                        <dl className="grid grid-cols-2 sm:grid-cols-4 gap-x-5 gap-y-3 py-3 border-y border-stone-200/80 dark:border-stone-800/80">
                          {stemRows.map((row) => (
                            <div key={row.label} className="min-w-0">
                              <dt className="text-[11px] font-medium tracking-wide text-[#6E655D] dark:text-[#A8A095] mb-1">
                                {row.label}
                              </dt>
                              <dd className="flex flex-wrap gap-x-2 gap-y-1 text-[14.5px]">
                                {row.stems.map((stem, sIdx) => {
                                  const refInfo = entry.crossRefs[stem];
                                  const canLink = refInfo?.exists ?? false;
                                  return (
                                    <span key={`${stem}-${sIdx}`}>
                                      {canLink ? (
                                        <button
                                          type="button"
                                          onClick={() => onSelectTerm(refInfo.wylie)}
                                          className="underline decoration-[#5B3E6B]/40 dark:decoration-[#C9A7DB]/45 underline-offset-[3px] text-[#5B3E6B] dark:text-[#C9A7DB] hover:decoration-current transition-colors cursor-pointer"
                                        >
                                          {scriptDisplay === 'tibetan' && refInfo.tibetan ? (
                                            <span className="font-tibetan text-[16px]">
                                              {refInfo.tibetan}
                                            </span>
                                          ) : scriptDisplay === 'both' && refInfo.tibetan ? (
                                            <>
                                              <span className="font-tibetan text-[16px]">
                                                {refInfo.tibetan}
                                              </span>
                                              <span className="text-xs opacity-80 ml-1">
                                                ({refInfo.wylie})
                                              </span>
                                            </>
                                          ) : (
                                            refInfo.wylie
                                          )}
                                        </button>
                                      ) : (
                                        <span className="text-[#1C1917] dark:text-[#F2EFE9]">
                                          {stem}
                                        </span>
                                      )}
                                      {sIdx < row.stems.length - 1 && (
                                        <span className="text-[#6E655D] dark:text-[#A8A095]">,</span>
                                      )}
                                    </span>
                                  );
                                })}
                              </dd>
                            </div>
                          ))}
                        </dl>
                      )}

                      <RichDefinition
                        text={rawDef}
                        crossRefs={entry.crossRefs}
                        scriptDisplay={scriptDisplay}
                        onSelectTerm={onSelectTerm}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {entry.inDm && (entry.dm?.length ?? 0) > 0 && (
          <section aria-labelledby="dm-heading">
            <div className="hidden sm:flex items-baseline justify-between gap-4 pb-2.5 mb-4 border-b border-[#2F5D50]/25 dark:border-[#7EB8A6]/30">
              <h2
                id="dm-heading"
                className="font-display text-xl font-semibold text-[#2F5D50] dark:text-[#7EB8A6]"
              >
                Dharmamitra
              </h2>
              <div className="flex items-center gap-3 text-xs text-[#6E655D] dark:text-[#A8A095]">
                <span>Saved from Dharmamitra</span>
                {onDeleteCustomEntry && (
                  <button
                    type="button"
                    onClick={() => onDeleteCustomEntry(entry.wylie)}
                    className="inline-flex items-center gap-1 hover:text-[#8B261D] dark:hover:text-[#E28376] transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Remove</span>
                  </button>
                )}
              </div>
            </div>

            <div className="space-y-4">
              {entry.dm!.map((def, idx) => (
                <div key={idx} className="min-w-0 flex-1">
                  <RichDefinition
                    text={def}
                    crossRefs={entry.crossRefs}
                    scriptDisplay={scriptDisplay}
                    onSelectTerm={onSelectTerm}
                    sourceBadge="DM"
                  />
                </div>
              ))}
              {onDeleteCustomEntry && (
                <div className="sm:hidden pt-1">
                  <button
                    type="button"
                    onClick={() => onDeleteCustomEntry(entry.wylie)}
                    className="inline-flex items-center gap-1 text-xs text-[#6E655D] dark:text-[#A8A095] hover:text-[#8B261D] dark:hover:text-[#E28376] transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Remove Dharmamitra entry</span>
                  </button>
                </div>
              )}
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
                    <span className="font-tibetan text-[16px] leading-[1.9] pt-1.5 -mt-1.5 text-[#1C1917] dark:text-[#F2EFE9] group-hover:text-[#8B261D] dark:group-hover:text-[#E28376] transition-colors truncate">
                      {comp.tibetan}
                    </span>
                  ) : (
                    <span className="font-display text-lg font-medium text-[#1C1917] dark:text-[#F2EFE9] group-hover:text-[#8B261D] dark:group-hover:text-[#E28376] transition-colors truncate">
                      {comp.wylie}
                    </span>
                  )}
                  <span className="text-[11px] text-[#6E655D] dark:text-[#A8A095] whitespace-nowrap shrink-0">
                    {formatCompactSource(
                      comp.inRy,
                      comp.inIw,
                      comp.in84000,
                      comp.inTcm,
                      comp.inDm,
                      comp.inVerb
                    )}
                  </span>
                </div>
                {scriptDisplay === 'both' && (
                  <p className="text-xs text-[#6E655D] dark:text-[#A8A095]">{comp.wylie}</p>
                )}
                <p
                  className={
                    /[\u0F00-\u0FFF]/.test(comp.preview)
                      ? comp.inTcm && !comp.inRy && !comp.inIw && !comp.in84000 && !comp.inDm && !comp.inVerb
                        ? 'font-tibetan text-[13.5px] leading-[1.95] pt-1.5 text-[#57534E] dark:text-[#A8A095] line-clamp-1'
                        : 'text-xs leading-[1.9] pt-1.5 text-[#57534E] dark:text-[#A8A095] line-clamp-1'
                      : 'text-xs text-[#57534E] dark:text-[#A8A095] line-clamp-1 mt-0.5'
                  }
                >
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
                  <span
                    className={
                      /[\u0F00-\u0FFF]/.test(rel.preview)
                        ? rel.inTcm && !rel.inRy && !rel.inIw && !rel.in84000 && !rel.inDm && !rel.inVerb
                          ? 'font-tibetan text-[13.5px] leading-[1.95] pt-1.5 -mt-1.5 text-[#44403C] dark:text-[#C8C0B4] truncate'
                          : 'text-xs leading-[1.9] pt-1.5 -mt-1.5 text-[#44403C] dark:text-[#C8C0B4] truncate'
                        : 'text-xs text-[#44403C] dark:text-[#C8C0B4] truncate'
                    }
                  >
                    {rel.preview}
                  </span>
                  <span className="text-[11px] text-[#6E655D] dark:text-[#A8A095] whitespace-nowrap shrink-0">
                    {formatCompactSource(
                      rel.inRy,
                      rel.inIw,
                      rel.in84000,
                      rel.inTcm,
                      rel.inDm,
                      rel.inVerb
                    )}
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
