import {useMemo, useState} from 'react';
import {ArrowRight, Check, RotateCcw} from 'lucide-react';
import type {AnalysisSegment, AnalyzeResponse, EntryDetail, ScriptDisplay} from '../types';
import {formatCompactSource} from '../lib/textParser';
import {EntryCanvas} from './EntryCanvas';

type LexiconId = 'ry' | 'iw' | '84000';

const ALL_LEXICONS: ReadonlyArray<{
  id: LexiconId;
  label: string;
  activeClass: string;
}> = [
  {
    id: 'ry',
    label: 'Rangjung Yeshe',
    activeClass:
      'bg-[#8B261D]/10 text-[#8B261D] border-[#8B261D]/40 dark:bg-[#D97062]/15 dark:text-[#E28376] dark:border-[#D97062]/45',
  },
  {
    id: 'iw',
    label: 'Ives Waldo',
    activeClass:
      'bg-[#1C1917]/8 text-[#1C1917] border-[#1C1917]/35 dark:bg-[#F2EFE9]/12 dark:text-[#F2EFE9] dark:border-[#F2EFE9]/35',
  },
  {
    id: '84000',
    label: '84000',
    activeClass:
      'bg-[#1E3A5F]/10 text-[#1E3A5F] border-[#1E3A5F]/40 dark:bg-[#93B5E1]/15 dark:text-[#93B5E1] dark:border-[#93B5E1]/45',
  },
];

const EXAMPLE_PASSAGES = [
  {
    label: 'Heart Sutra opening',
    tibetan: 'འདི་སྐད་བདག་གིས་ཐོས་པ་དུས་གཅིག་ན།',
    wylie: "'di skad bdag gis thos pa dus gcig na/",
  },
  {
    label: 'Nature of mind',
    tibetan: 'སེམས་ཀྱི་རང་བཞིན་འོད་གསལ་བ།',
    wylie: "sems kyi rang bzhin 'od gsal ba/",
  },
  {
    label: 'Three kayas & union',
    tibetan: 'སྣང་སྟོང་ཟུང་དུ་འཇུག་པའི་རིག་པ།',
    wylie: "snang stong zung du 'jug pa'i rig pa/",
  },
];

interface PhraseReaderViewProps {
  scriptDisplay: ScriptDisplay;
  bookmarkedSet: Set<string>;
  onOpenInDictionary: (wylie: string) => void;
  onToggleBookmark: (entry: EntryDetail) => void;
}

export function PhraseReaderView({
  scriptDisplay,
  bookmarkedSet,
  onOpenInDictionary,
  onToggleBookmark,
}: PhraseReaderViewProps) {
  const [input, setInput] = useState(EXAMPLE_PASSAGES[1].tibetan);
  const [selectedDicts, setSelectedDicts] = useState<LexiconId[]>(['ry', 'iw', '84000']);
  const [analysis, setAnalysis] = useState<AnalyzeResponse | null>(null);
  const [selectedSegment, setSelectedSegment] = useState<AnalysisSegment | null>(null);
  const [entry, setEntry] = useState<EntryDetail | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [loadingEntry, setLoadingEntry] = useState(false);
  const [entryError, setEntryError] = useState<string | null>(null);
  const [analyzeError, setAnalyzeError] = useState<string | null>(null);

  const allSelected = selectedDicts.length === ALL_LEXICONS.length;

  const loadSegmentEntry = async (wylie: string) => {
    setLoadingEntry(true);
    setEntryError(null);
    try {
      const resp = await fetch(`/api/entry?wylie=${encodeURIComponent(wylie)}`);
      if (!resp.ok) {
        const data = await resp.json().catch(() => ({}));
        setEntry(null);
        setEntryError(data.error || 'Term not found in selected lexicons.');
      } else {
        const data: EntryDetail = await resp.json();
        setEntry(data);
      }
    } catch {
      setEntryError('Could not load dictionary entry.');
    } finally {
      setLoadingEntry(false);
    }
  };

  const runAnalysis = async (rawText: string, dicts: LexiconId[] = selectedDicts) => {
    const trimmed = rawText.trim();
    if (!trimmed) return;
    setAnalyzing(true);
    setAnalyzeError(null);
    setSelectedSegment(null);
    setEntry(null);
    setEntryError(null);
    try {
      const params = new URLSearchParams({
        text: trimmed,
        dicts: dicts.join(','),
      });
      const resp = await fetch(`/api/analyze?${params.toString()}`);
      if (!resp.ok) {
        const data = await resp.json().catch(() => ({}));
        setAnalyzeError(data.error || 'Failed to segment phrase.');
        return;
      }
      const data: AnalyzeResponse = await resp.json();
      setAnalysis(data);
      const firstMatch = data.segments.find((s) => s.found);
      if (firstMatch) {
        setSelectedSegment(firstMatch);
        await loadSegmentEntry(firstMatch.wylie);
      }
    } catch {
      setAnalyzeError('Could not connect to the dictionary server.');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleSelectAll = () => {
    const next: LexiconId[] = ['ry', 'iw', '84000'];
    setSelectedDicts(next);
    if (analysis && input.trim()) {
      void runAnalysis(input, next);
    }
  };

  const handleToggleDict = (id: LexiconId) => {
    let next: LexiconId[];
    if (selectedDicts.includes(id)) {
      if (selectedDicts.length === 1) return; // Always keep at least one lexicon active
      next = selectedDicts.filter((d) => d !== id);
    } else {
      next = ALL_LEXICONS.map((l) => l.id).filter(
        (d) => d === id || selectedDicts.includes(d)
      );
    }
    setSelectedDicts(next);
    if (analysis && input.trim()) {
      void runAnalysis(input, next);
    }
  };

  const handleSegmentClick = (seg: AnalysisSegment) => {
    if (seg.isPunctuation) return;
    setSelectedSegment(seg);
    void loadSegmentEntry(seg.wylie);
  };

  const scopedEntry = useMemo<EntryDetail | null>(() => {
    if (!entry) return null;
    const active = new Set(selectedDicts);
    const inRy = active.has('ry') && entry.inRy;
    const inIw = active.has('iw') && entry.inIw;
    const in84000 = active.has('84000') && entry.in84000;
    return {
      ...entry,
      inRy,
      inIw,
      in84000,
      ry: inRy ? entry.ry : [],
      iw: inIw ? entry.iw : [],
      e84Entries: in84000 ? entry.e84Entries : [],
      e84Sanskrit: in84000 ? entry.e84Sanskrit : [],
      e84Synonyms: in84000 ? entry.e84Synonyms : [],
    };
  }, [entry, selectedDicts]);

  const scopedEntryMissing =
    Boolean(scopedEntry) &&
    !scopedEntry!.inRy &&
    !scopedEntry!.inIw &&
    !scopedEntry!.in84000;

  const matchedCount =
    analysis?.segments.filter((s) => !s.isPunctuation && s.found).length ?? 0;
  const wordCount = analysis?.segments.filter((s) => !s.isPunctuation).length ?? 0;

  return (
    <div className="max-w-6xl mx-auto px-6 py-8">
      {/* Input Form */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void runAnalysis(input);
        }}
        className="border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#1B1815] rounded-md p-4 sm:p-5 mb-8"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <label
            htmlFor="phrase-input"
            className="text-xs font-medium text-[#6E655D] dark:text-[#A8A095]"
          >
            Tibetan Unicode or Wylie passage
          </label>

          {/* Lexicon Scope Chips */}
          <div
            role="group"
            aria-label="Scope lexicons"
            className="flex flex-wrap items-center gap-1.5"
          >
            <button
              type="button"
              aria-pressed={allSelected}
              onClick={handleSelectAll}
              className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-full border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                allSelected
                  ? 'bg-[#1C1917] text-[#FBF9F5] border-[#1C1917] dark:bg-[#F2EFE9] dark:text-[#141210] dark:border-[#F2EFE9]'
                  : 'bg-transparent text-[#57534E] border-stone-200 hover:border-stone-400 dark:text-[#C8C0B4] dark:border-stone-700 dark:hover:border-stone-500'
              }`}
            >
              {allSelected && <Check className="w-3 h-3" />}
              <span>All</span>
            </button>

            {ALL_LEXICONS.map((lex) => {
              const isSelected = selectedDicts.includes(lex.id);
              const isOnlyOne = isSelected && selectedDicts.length === 1;
              return (
                <button
                  key={lex.id}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => handleToggleDict(lex.id)}
                  title={
                    isOnlyOne
                      ? 'At least one lexicon must remain selected'
                      : isSelected
                      ? `Remove ${lex.label} from scope`
                      : `Include ${lex.label} in scope`
                  }
                  className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-full border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isSelected
                      ? lex.activeClass
                      : 'bg-transparent text-[#6E655D] border-stone-200 hover:border-stone-400 dark:text-[#A8A095] dark:border-stone-700 dark:hover:border-stone-500'
                  }`}
                >
                  {isSelected && <Check className="w-3 h-3" />}
                  <span>{lex.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <textarea
          id="phrase-input"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          rows={3}
          placeholder="Paste Tibetan script (e.g. སེམས་ཀྱི་རང་བཞིན་འོད་གསལ་བ།) or Wylie..."
          className="w-full resize-y bg-[#FBF9F5] dark:bg-[#141210] border border-stone-200 dark:border-stone-800 rounded px-3.5 py-2.5 text-[17px] font-tibetan text-[#1C1917] dark:text-[#F2EFE9] placeholder:font-sans placeholder:text-sm placeholder:text-stone-400 focus:outline-none focus:border-[#8B261D] dark:focus:border-[#D97062]"
        />

        <div className="flex flex-wrap items-center justify-between gap-4 mt-4">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
            <span className="text-[#6E655D] dark:text-[#A8A095]">Examples:</span>
            {EXAMPLE_PASSAGES.map((ex) => (
              <button
                key={ex.label}
                type="button"
                onClick={() => {
                  const chosen = scriptDisplay === 'wylie' ? ex.wylie : ex.tibetan;
                  setInput(chosen);
                  void runAnalysis(chosen);
                }}
                className="text-[#44403C] dark:text-[#C8C0B4] hover:text-[#8B261D] dark:hover:text-[#E28376] underline decoration-stone-300 dark:decoration-stone-700 underline-offset-4 transition-colors cursor-pointer"
              >
                {ex.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setInput('');
                setAnalysis(null);
                setSelectedSegment(null);
                setEntry(null);
                setAnalyzeError(null);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#57534E] dark:text-[#C8C0B4] hover:text-[#1C1917] dark:hover:text-[#F2EFE9] transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Clear</span>
            </button>
            <button
              type="submit"
              disabled={analyzing || !input.trim()}
              className="px-4 py-2 text-xs font-medium bg-[#1C1917] dark:bg-[#F2EFE9] text-[#FBF9F5] dark:text-[#141210] rounded hover:bg-[#8B261D] dark:hover:bg-[#E28376] disabled:opacity-40 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {analyzing ? 'Segmenting…' : 'Analyze Phrase'}
            </button>
          </div>
        </div>

        {analyzeError && (
          <p className="mt-3 text-xs text-[#8B261D] dark:text-[#E28376]">{analyzeError}</p>
        )}
      </form>

      {/* Segmentation Output */}
      {analysis && (
        <div className="space-y-8">
          <section className="pb-7 border-b border-stone-200 dark:border-stone-800">
            <div className="flex flex-wrap items-baseline justify-between gap-3 mb-4">
              <h2 className="text-xs font-medium tracking-wide text-[#6E655D] dark:text-[#A8A095]">
                Word-by-word breakdown
              </h2>
              <span className="text-xs text-[#6E655D] dark:text-[#A8A095] tabular-nums">
                {matchedCount} of {wordCount} segments matched
              </span>
            </div>

            <div className="flex flex-wrap items-stretch gap-2.5">
              {analysis.segments.map((seg, idx) => {
                if (seg.isPunctuation) {
                  return (
                    <span
                      key={idx}
                      className="flex items-center px-1 font-tibetan text-2xl text-[#6E655D] dark:text-[#A8A095]"
                    >
                      {seg.tibetan}
                    </span>
                  );
                }
                const isSelected =
                  selectedSegment?.wylie === seg.wylie && selectedSegment?.text === seg.text;
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => handleSegmentClick(seg)}
                    className={`text-left px-3.5 py-2.5 rounded border transition-colors min-w-[96px] max-w-[260px] cursor-pointer ${
                      isSelected
                        ? 'border-[#8B261D] dark:border-[#D97062] bg-[#8B261D]/6 dark:bg-[#D97062]/12'
                        : seg.found
                        ? 'border-stone-200 dark:border-stone-800 bg-white dark:bg-[#1B1815] hover:border-stone-400 dark:hover:border-stone-600'
                        : 'border-dashed border-stone-300 dark:border-stone-700 bg-transparent opacity-75'
                    }`}
                  >
                    {scriptDisplay !== 'wylie' && seg.tibetan && (
                      <div className="font-tibetan text-lg leading-snug text-[#1C1917] dark:text-[#F2EFE9]">
                        {seg.tibetan}
                      </div>
                    )}
                    {scriptDisplay !== 'tibetan' && (
                      <div className="text-xs font-medium text-[#57534E] dark:text-[#C8C0B4] mt-0.5">
                        {seg.text}
                      </div>
                    )}
                    <div className="text-[11px] text-[#6E655D] dark:text-[#A8A095] mt-1.5 line-clamp-2 leading-snug">
                      {seg.found
                        ? seg.ryPreview || seg.iwPreview || seg.e84Preview
                        : 'No match in selected scope'}
                    </div>
                    {seg.found && (
                      <div className="text-[10.5px] text-[#8B261D] dark:text-[#E28376] mt-1">
                        {formatCompactSource(seg.inRy, seg.inIw, seg.in84000)}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>

            {analysis.normalizedWylie && (
              <p className="mt-5 text-xs text-[#6E655D] dark:text-[#A8A095]">
                Normalized Wylie:{' '}
                <span className="text-[#44403C] dark:text-[#D6CFC5]">
                  {analysis.normalizedWylie}
                </span>
              </p>
            )}
          </section>

          {/* Selected Segment Monograph */}
          {selectedSegment && (
            <section className="border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#1B1815] rounded-md">
              <div className="flex items-center justify-between gap-4 px-6 lg:px-10 py-3 border-b border-stone-200 dark:border-stone-800 text-xs text-[#6E655D] dark:text-[#A8A095]">
                <span>Selected segment: {selectedSegment.wylie}</span>
                {entry && (
                  <button
                    type="button"
                    onClick={() => onOpenInDictionary(entry.wylie)}
                    className="inline-flex items-center gap-1 text-[#8B261D] dark:text-[#E28376] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <span>Open in Dictionary</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <EntryCanvas
                entry={scopedEntryMissing ? null : scopedEntry}
                loading={loadingEntry}
                error={
                  entryError ||
                  (scopedEntryMissing
                    ? 'No entry for this term in the currently selected lexicons.'
                    : null)
                }
                missingTerm={selectedSegment.wylie}
                scriptDisplay={scriptDisplay}
                isBookmarked={entry ? bookmarkedSet.has(entry.wylie) : false}
                canGoBack={false}
                canGoForward={false}
                onBack={() => {}}
                onForward={() => {}}
                onSelectTerm={(wylie) => void loadSegmentEntry(wylie)}
                onToggleBookmark={(target) => onToggleBookmark(entry ?? target)}
              />
            </section>
          )}
        </div>
      )}
    </div>
  );
}
