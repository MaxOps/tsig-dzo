import {useEffect, useMemo, useRef, useState, type ReactNode} from 'react';
import {
  ArrowRight,
  Bookmark,
  BookmarkCheck,
  BookmarkPlus,
  BookOpenText,
  Check,
  Loader2,
  RefreshCw,
  RotateCcw,
  X,
} from 'lucide-react';
import type {
  AnalysisSegment,
  AnalyzeResponse,
  EntryDetail,
  ExplainResponse,
  SavedExplanation,
  SavedPassage,
  ScriptDisplay,
} from '../types';
import {formatCompactSource} from '../lib/textParser';
import {apiFetch} from '../lib/api';
import {loadRecentPhrases, saveRecentPhrases} from '../lib/storage';
import {buildPhraseRankingContext, rankSegmentSenses} from '../lib/contextRanking';
import {EntryCanvas} from './EntryCanvas';
import {DesktopPhraseScanner} from './DesktopPhraseScanner';
import {PhraseScrollspyBanner} from './PhraseScrollspyBanner';

type LexiconId = 'ry' | 'iw' | '84000' | 'tcm' | 'verb' | 'dm';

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
  {
    id: 'tcm',
    label: 'Tshig Mdzod Chen Mo',
    activeClass:
      'bg-[#7C4A03]/10 text-[#7C4A03] border-[#7C4A03]/40 dark:bg-[#E5B567]/15 dark:text-[#E5B567] dark:border-[#E5B567]/45',
  },
  {
    id: 'verb',
    label: 'Verbinator',
    activeClass:
      'bg-[#5B3E6B]/10 text-[#5B3E6B] border-[#5B3E6B]/40 dark:bg-[#C9A7DB]/15 dark:text-[#C9A7DB] dark:border-[#C9A7DB]/45',
  },
  {
    id: 'dm',
    label: 'Dharmamitra',
    activeClass:
      'bg-[#2F5D50]/10 text-[#2F5D50] border-[#2F5D50]/40 dark:bg-[#7EB8A6]/15 dark:text-[#7EB8A6] dark:border-[#7EB8A6]/45',
  },
];

const EXAMPLE_PASSAGES = [
  {
    label: 'Heart Sutra opening',
    tibetan: 'འདི་སྐད་བདག་གིས་ཐོས་པ་དུས་གཅིག་ན།',
    wylie: "'di skad bdag gis thos pa dus gcig na/",
  },
  {
    label: 'The best guide',
    tibetan: 'དགེ་བའི་བཤེས་གཉེན་གྱི་མཆོག་མཚང་ལ་རྒོལ་བ་ཡིན། །གདམས་ངག་གི་མཆོག་མཚང་ཐོག་ཏུ་འབེབས་པ་ཡིན།',
    wylie: "dge ba'i bshes gnyen gyi mchog mtshang la rgol ba yin/_/gdams ngag gi mchog mtshang thog tu 'bebs pa yin/_/",
  },
];

interface PhraseReaderViewProps {
  scriptDisplay: ScriptDisplay;
  bookmarkedSet: Set<string>;
  savedExplanationIds: Set<string>;
  savedPassageIds?: Set<string>;
  initialExplanation?: SavedExplanation | null;
  initialPassage?: SavedPassage | null;
  onClearInitialExplanation?: () => void;
  onClearInitialPassage?: () => void;
  onOpenInDictionary: (wylie: string) => void;
  onToggleBookmark: (entry: EntryDetail) => void;
  onToggleSaveExplanation: (item: ExplainResponse) => void;
  onToggleSavePassage?: (analysis: AnalyzeResponse) => void;
  onCustomEntriesChanged?: (dmHeadwords: number) => void;
  isAdmin?: boolean;
  onRequireAdmin?: () => void;
  onAuthExpired?: () => void;
  isActive?: boolean;
  headerVisible?: boolean;
}

function normalizeWylieLookup(raw: string): string {
  return raw.trim().replace(/[/_.,;:!?]+$/g, '').replace(/\s+/g, ' ').toLowerCase();
}

const NON_TERM_ITALICS = new Set([
  'lit',
  'lit.',
  'note',
  'notes',
  'i.e.',
  'e.g.',
  'cf.',
  'etc.',
  'meaning',
  'translation',
  'literally',
  'grammar',
  'context',
  'example',
  'emphasis',
  'tibetan',
  'sanskrit',
  'english',
]);

function isPlausibleCustomTerm(raw: string): boolean {
  const cleaned = raw.trim().replace(/[/_.,;:!?]+$/g, '').trim();
  if (!cleaned || cleaned.length > 80) return false;
  if (NON_TERM_ITALICS.has(cleaned.toLowerCase())) return false;
  if (/[?!]/.test(cleaned)) return false;
  const wordCount = cleaned.split(/\s+/).filter(Boolean).length;
  if (wordCount === 0 || wordCount > 7) return false;
  if (/[\u0F00-\u0FFF]/.test(cleaned)) return true;
  return /^[a-zA-Z'’\-/\s]+$/.test(cleaned);
}

function extractBulletGloss(lineText: string, term: string): string {
  const trimmedLine = lineText.trim();
  if (!trimmedLine) return '';
  const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const stripMd = (s: string) =>
    s
      .replace(/\*\*([^*]+)\*\*/g, '$1')
      .replace(/\*([^*]+)\*/g, '$1')
      .replace(/\s+/g, ' ')
      .trim();

  // Match pattern like "*term* (tibetan): gloss" or "*term* — gloss" or "*term* means gloss"
  const afterTermRegex = new RegExp(
    `\\*?${escaped}\\*?(?:\\s*\\([^)]*\\))?\\s*(?::|—|–|-|=|means|refers to|denotes|signifies|translates? as|is)\\s+(.+)$`,
    'i'
  );
  const matched = trimmedLine.match(afterTermRegex);
  if (matched?.[1]) {
    return stripMd(matched[1]);
  }
  const cleanedFull = stripMd(trimmedLine);
  if (cleanedFull.toLowerCase() === term.trim().toLowerCase()) {
    return '';
  }
  return cleanedFull;
}

function renderInlineMarkdown(
  text: string,
  segmentLookup: Map<string, AnalysisSegment>,
  onLookupTerm: (seg: AnalysisSegment | string) => void,
  keyPrefix: string,
  onSaveTerm?: (wylie: string, suggestedDef: string) => void,
  lineContext?: string
): ReactNode[] {
  const nodes: ReactNode[] = [];
  const tokenRegex = /(\*\*[^*]+\*\*|\*[^*]+\*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let partIdx = 0;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      const inner = token.slice(2, -2);
      nodes.push(
        <strong
          key={`${keyPrefix}-b-${partIdx++}`}
          className="font-semibold text-[#1C1917] dark:text-[#F2EFE9]"
        >
          {inner}
        </strong>
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      const inner = token.slice(1, -1);
      const norm = normalizeWylieLookup(inner);
      const matchedSeg = segmentLookup.get(norm);
      if (matchedSeg) {
        const isDmOnly =
          Boolean(matchedSeg.inDm) &&
          !matchedSeg.inRy &&
          !matchedSeg.inIw &&
          !matchedSeg.in84000 &&
          !matchedSeg.inTcm &&
          !matchedSeg.inVerb;
        nodes.push(
          <button
            key={`${keyPrefix}-i-${partIdx++}`}
            type="button"
            onClick={() => onLookupTerm(matchedSeg)}
            title={
              isDmOnly
                ? `Look up "${matchedSeg.wylie}" in Dharmamitra`
                : `Look up "${matchedSeg.wylie}" in selected lexicons`
            }
            className={`italic underline decoration-dotted underline-offset-4 hover:decoration-solid transition-colors cursor-pointer ${
              isDmOnly
                ? 'text-[#2F5D50] dark:text-[#7EB8A6] decoration-[#2F5D50]/45 dark:decoration-[#7EB8A6]/45'
                : 'text-[#8B261D] dark:text-[#E28376] decoration-[#8B261D]/40 dark:decoration-[#E28376]/40'
            }`}
          >
            {inner}
          </button>
        );
      } else if (onSaveTerm && isPlausibleCustomTerm(inner)) {
        const suggestedDef =
          lineContext !== undefined ? extractBulletGloss(lineContext, inner) : '';
        nodes.push(
          <button
            key={`${keyPrefix}-i-${partIdx++}`}
            type="button"
            onClick={() => onSaveTerm(inner, suggestedDef)}
            title={`Not in selected dictionaries — save "${inner}" to Dharmamitra`}
            className="italic text-[#2F5D50] dark:text-[#7EB8A6] underline decoration-[#2F5D50]/45 dark:decoration-[#7EB8A6]/45 decoration-dotted underline-offset-4 hover:decoration-solid transition-colors cursor-pointer"
          >
            {inner}
          </button>
        );
      } else {
        nodes.push(
          <em
            key={`${keyPrefix}-i-${partIdx++}`}
            className="italic text-[#44403C] dark:text-[#D6CFC5]"
          >
            {inner}
          </em>
        );
      }
    }
    lastIndex = tokenRegex.lastIndex;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }
  return nodes;
}

const EXPLAIN_HEADING_REGEX =
  /^\s*(?:#{1,6}\s*|\*{1,2}\s*)?(?:terminology(?:\s+and\s+grammar)?|explanation(?:\s+of\s+(?:key\s+)?terms(?:\s+and\s+grammar)?)?|(?:key\s+)?terms(?:\s+and\s+grammar)?|grammar(?:\s+(?:notes?|explanation|breakdown))?|breakdown|notes?)\s*[:.;]?\s*\*{0,2}\s*$/i;

function renderExplainMarkdown(
  content: string,
  segmentLookup: Map<string, AnalysisSegment>,
  onLookupTerm: (seg: AnalysisSegment | string) => void,
  onSaveTerm?: (wylie: string, suggestedDef: string) => void
): ReactNode {
  const rawLines = content.split('\n');
  const items: Array<{key: string; text: string}> = [];

  rawLines.forEach((rawLine, idx) => {
    const line = rawLine.trim();
    if (!line) return;
    if (/^(?:\*{3,}|-{3,}|_{3,})$/.test(line)) return;
    if (EXPLAIN_HEADING_REGEX.test(line)) return;

    const strippedHeading = line.replace(/^#{1,6}\s+/, '').trim();
    if (EXPLAIN_HEADING_REGEX.test(strippedHeading)) return;

    const bulletMatch = line.match(/^(?:[-*•]|\d+\.)\s+(.*)$/);
    if (bulletMatch) {
      items.push({key: `li-${idx}`, text: bulletMatch[1].trim()});
      return;
    }

    // If a plain prose line contains multiple sentences without bullet markers, keep them as separate list items
    if (!strippedHeading.includes('**:') && !strippedHeading.includes(':**')) {
      const parts = strippedHeading.split(/\s+(?=[A-Z*])/);
      const sentences: string[] = [];
      let current = '';
      for (const part of parts) {
        if (!current) {
          current = part;
          continue;
        }
        const prevEndsSentence =
          /[.!?]["')]*$/.test(current) &&
          !/(?:\be\.g|\bi\.e|\bcf|\blit|\bvs|\betc|\bSt|\bMr|\bDr)\.$/i.test(current);
        if (prevEndsSentence) {
          sentences.push(current.trim());
          current = part;
        } else {
          current += ' ' + part;
        }
      }
      if (current.trim()) sentences.push(current.trim());
      sentences.forEach((sentence, sIdx) => {
        items.push({key: `li-${idx}-${sIdx}`, text: sentence});
      });
    } else {
      items.push({key: `li-${idx}`, text: strippedHeading});
    }
  });

  if (items.length === 0) return null;

  return (
    <ul className="list-disc list-outside pl-5 space-y-2.5 marker:text-[#8B261D]/65 dark:marker:text-[#E28376]/65">
      {items.map((item) => (
        <li
          key={item.key}
          className="text-[14.5px] leading-relaxed text-[#44403C] dark:text-[#D6CFC5] pl-0.5"
        >
          {renderInlineMarkdown(
            item.text,
            segmentLookup,
            onLookupTerm,
            item.key,
            onSaveTerm,
            item.text
          )}
        </li>
      ))}
    </ul>
  );
}

export function PhraseReaderView({
  scriptDisplay,
  bookmarkedSet,
  savedExplanationIds,
  savedPassageIds,
  initialExplanation,
  initialPassage,
  onClearInitialExplanation,
  onClearInitialPassage,
  onOpenInDictionary,
  onToggleBookmark,
  onToggleSaveExplanation,
  onToggleSavePassage,
  onCustomEntriesChanged,
  isAdmin = false,
  onRequireAdmin,
  onAuthExpired,
  isActive = true,
  headerVisible = true,
}: PhraseReaderViewProps) {
  const [input, setInput] = useState(EXAMPLE_PASSAGES[1].tibetan);
  const [segmenter, setSegmenter] = useState<'dp' | 'actib'>('dp');
  const [selectedDicts, setSelectedDicts] = useState<LexiconId[]>([
    'ry',
    'iw',
    '84000',
    'tcm',
    'verb',
    'dm',
  ]);
  const [analysis, setAnalysis] = useState<AnalyzeResponse | null>(null);
  const [selectedSegment, setSelectedSegment] = useState<AnalysisSegment | null>(null);
  const [selectedSegmentIdx, setSelectedSegmentIdx] = useState<number | null>(null);
  const [rankingMode, setRankingMode] = useState<'contextual' | 'lexicon'>('contextual');
  const [entry, setEntry] = useState<EntryDetail | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [loadingEntry, setLoadingEntry] = useState(false);
  const [entryError, setEntryError] = useState<string | null>(null);
  const [analyzeError, setAnalyzeError] = useState<string | null>(null);
  const [explainResult, setExplainResult] = useState<ExplainResponse | null>(null);
  const [explaining, setExplaining] = useState(false);
  const [explainError, setExplainError] = useState<string | null>(null);
  const [saveDraft, setSaveDraft] = useState<{wylie: string; definition: string} | null>(null);
  const [savingCustom, setSavingCustom] = useState(false);
  const [saveCustomError, setSaveCustomError] = useState<string | null>(null);
  const [saveCustomNotice, setSaveCustomNotice] = useState<string | null>(null);
  const [dmRefreshKey, setDmRefreshKey] = useState(0);
  const [recentPhrases, setRecentPhrases] = useState<string[]>(() => loadRecentPhrases());
  const [scrolledPastInput, setScrolledPastInput] = useState(false);
  const [activeBannerSegIdx, setActiveBannerSegIdx] = useState<number | null>(null);
  const explainRequestIdRef = useRef(0);
  const entryRequestIdRef = useRef(0);
  const saveFormRef = useRef<HTMLFormElement | null>(null);
  const phraseInputRef = useRef<HTMLTextAreaElement | null>(null);
  const scannerWrapperRef = useRef<HTMLDivElement | null>(null);
  const scrollspyBannerRef = useRef<HTMLDivElement | null>(null);
  const breakdownScrollRef = useRef<HTMLDivElement | null>(null);
  const segmentBtnRefs = useRef<Map<number, HTMLButtonElement>>(new Map());
  const scrollSettleTimerRef = useRef<number | null>(null);
  const isProgrammaticScrollRef = useRef(false);
  const programmaticResetTimerRef = useRef<number | null>(null);
  const analysisRef = useRef<AnalyzeResponse | null>(null);
  const selectedSegmentIdxRef = useRef<number | null>(null);
  analysisRef.current = analysis;
  selectedSegmentIdxRef.current = selectedSegmentIdx;

  useEffect(() => {
    if (!isActive || !analysis) {
      setScrolledPastInput(false);
      setActiveBannerSegIdx(null);
      return;
    }

    const firstWordIdx = analysis.segments.findIndex((s) => !s.isPunctuation);
    if (firstWordIdx < 0) {
      setScrolledPastInput(false);
      setActiveBannerSegIdx(null);
      return;
    }

    const updateScrollspy = () => {
      const inputEl = phraseInputRef.current;
      const pastInput = inputEl ? inputEl.getBoundingClientRect().bottom <= 0 : false;
      setScrolledPastInput(pastInput);

      const scannerEl = scannerWrapperRef.current;
      const rowNodes = scannerEl
        ? Array.from(scannerEl.querySelectorAll<HTMLElement>('[data-phrase-seg-idx]')).filter(
            (el) => el.offsetParent !== null
          )
        : [];

      if (rowNodes.length > 0) {
        const bannerBottom = scrollspyBannerRef.current
          ? scrollspyBannerRef.current.getBoundingClientRect().bottom
          : 56;
        const threshold = Math.max(bannerBottom, 44) + 20;
        let currentIdx = firstWordIdx;
        for (const rowEl of rowNodes) {
          const idxAttr = rowEl.dataset.phraseSegIdx;
          if (idxAttr === undefined) continue;
          const rect = rowEl.getBoundingClientRect();
          if (rect.top <= threshold) {
            currentIdx = Number(idxAttr);
          } else {
            break;
          }
        }
        setActiveBannerSegIdx(currentIdx);
      } else {
        const selIdx = selectedSegmentIdxRef.current;
        setActiveBannerSegIdx(selIdx !== null && selIdx >= 0 ? selIdx : firstWordIdx);
      }
    };

    updateScrollspy();
    window.addEventListener('scroll', updateScrollspy, {passive: true});
    window.addEventListener('resize', updateScrollspy, {passive: true});
    return () => {
      window.removeEventListener('scroll', updateScrollspy);
      window.removeEventListener('resize', updateScrollspy);
    };
  }, [isActive, analysis, selectedSegmentIdx]);

  useEffect(() => {
    saveRecentPhrases(recentPhrases);
  }, [recentPhrases]);

  const recordRecentPhrase = (rawText: string) => {
    const trimmed = rawText.trim();
    if (!trimmed) return;
    setRecentPhrases((prev) => [trimmed, ...prev.filter((p) => p !== trimmed)].slice(0, 12));
  };

  const currentExplainKey = explainResult ? explainResult.tibetan || explainResult.wylie : '';
  const isExplainSaved = Boolean(currentExplainKey && savedExplanationIds.has(currentExplainKey));

  useEffect(() => {
    if (!initialExplanation) return;
    explainRequestIdRef.current++;
    const restoredText =
      scriptDisplay === 'wylie' && initialExplanation.wylie
        ? initialExplanation.wylie
        : initialExplanation.tibetan || initialExplanation.wylie;
    setInput(restoredText);
    setExplainResult({
      tibetan: initialExplanation.tibetan,
      wylie: initialExplanation.wylie,
      translation: initialExplanation.translation,
      explanation: initialExplanation.explanation,
      rawText: [initialExplanation.translation, initialExplanation.explanation]
        .filter(Boolean)
        .join('\n\n'),
      source: 'dharmamitra',
      cached: true,
    });
    setExplainError(null);
    setExplaining(false);
    setAnalysis(null);
    setSelectedSegment(null);
    setSelectedSegmentIdx(null);
    setEntry(null);
    onClearInitialExplanation?.();
  }, [initialExplanation, onClearInitialExplanation, scriptDisplay]);

  useEffect(() => {
    if (!initialPassage) return;
    const restoredText = initialPassage.original || initialPassage.tibetan || initialPassage.wylie;
    setInput(restoredText);
    setSegmenter(initialPassage.segmenter);
    onClearInitialPassage?.();
    if (restoredText.trim()) {
      void runAnalysis(restoredText, selectedDicts, {segmenter: initialPassage.segmenter});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialPassage]);

  const allSelected = selectedDicts.length === ALL_LEXICONS.length;

  const isMobileBreakdown = () =>
    typeof window !== 'undefined' && window.matchMedia('(max-width: 639px)').matches;

  const clearProgrammaticScrollGuard = () => {
    isProgrammaticScrollRef.current = false;
    if (programmaticResetTimerRef.current !== null) {
      window.clearTimeout(programmaticResetTimerRef.current);
      programmaticResetTimerRef.current = null;
    }
  };

  const scrollSegmentToLeft = (idx: number, behavior: ScrollBehavior = 'smooth') => {
    if (!isMobileBreakdown()) return;
    const container = breakdownScrollRef.current;
    const btn = segmentBtnRefs.current.get(idx);
    if (!container || !btn) return;
    const scrollPadLeft = parseFloat(window.getComputedStyle(container).scrollPaddingLeft) || 0;
    const anchorX = container.getBoundingClientRect().left + scrollPadLeft;
    const delta = btn.getBoundingClientRect().left - anchorX;
    if (Math.abs(delta) < 1) return;

    isProgrammaticScrollRef.current = true;
    if (programmaticResetTimerRef.current !== null) {
      window.clearTimeout(programmaticResetTimerRef.current);
    }
    container.scrollTo({
      left: Math.max(0, container.scrollLeft + delta),
      behavior,
    });
    programmaticResetTimerRef.current = window.setTimeout(() => {
      isProgrammaticScrollRef.current = false;
      programmaticResetTimerRef.current = null;
    }, behavior === 'auto' ? 120 : 500);
  };

  const loadSegmentEntry = async (wylie: string) => {
    const reqId = ++entryRequestIdRef.current;
    setLoadingEntry(true);
    setEntryError(null);
    try {
      const resp = await apiFetch(`/api/entry?wylie=${encodeURIComponent(wylie)}`);
      if (reqId !== entryRequestIdRef.current) return;
      if (!resp.ok) {
        const data = await resp.json().catch(() => ({}));
        if (reqId !== entryRequestIdRef.current) return;
        setEntry(null);
        setEntryError(data.error || 'Term not found in selected lexicons.');
      } else {
        const data: EntryDetail = await resp.json();
        if (reqId !== entryRequestIdRef.current) return;
        setEntry(data);
      }
    } catch {
      if (reqId !== entryRequestIdRef.current) return;
      setEntryError('Could not load dictionary entry.');
    } finally {
      if (reqId === entryRequestIdRef.current) {
        setLoadingEntry(false);
      }
    }
  };

  const selectLeftAlignedSegment = () => {
    if (!isMobileBreakdown() || isProgrammaticScrollRef.current) return;
    const currentAnalysis = analysisRef.current;
    const container = breakdownScrollRef.current;
    if (!currentAnalysis || !container) return;

    const scrollPadLeft = parseFloat(window.getComputedStyle(container).scrollPaddingLeft) || 0;
    const anchorX = container.getBoundingClientRect().left + scrollPadLeft;

    let bestIdx: number | null = null;
    let bestDist = Number.POSITIVE_INFINITY;

    currentAnalysis.segments.forEach((seg, idx) => {
      if (seg.isPunctuation) return;
      const btn = segmentBtnRefs.current.get(idx);
      if (!btn) return;
      const dist = Math.abs(btn.getBoundingClientRect().left - anchorX);
      if (dist < bestDist - 0.5) {
        bestDist = dist;
        bestIdx = idx;
      }
    });

    if (bestIdx !== null && bestIdx !== selectedSegmentIdxRef.current) {
      const targetSeg = currentAnalysis.segments[bestIdx];
      if (!targetSeg || targetSeg.isPunctuation) return;
      setSelectedSegment(targetSeg);
      setSelectedSegmentIdx(bestIdx);
      void loadSegmentEntry(targetSeg.wylie);
    }
  };

  const handleBreakdownScroll = () => {
    if (!isMobileBreakdown() || isProgrammaticScrollRef.current) return;
    if (scrollSettleTimerRef.current !== null) {
      window.clearTimeout(scrollSettleTimerRef.current);
    }
    scrollSettleTimerRef.current = window.setTimeout(() => {
      scrollSettleTimerRef.current = null;
      selectLeftAlignedSegment();
    }, 120);
  };

  useEffect(() => {
    const container = breakdownScrollRef.current;
    if (!container) return;
    const onScrollEnd = () => {
      if (scrollSettleTimerRef.current !== null) {
        window.clearTimeout(scrollSettleTimerRef.current);
        scrollSettleTimerRef.current = null;
      }
      if (isProgrammaticScrollRef.current) {
        clearProgrammaticScrollGuard();
        return;
      }
      selectLeftAlignedSegment();
    };
    container.addEventListener('scrollend', onScrollEnd);
    return () => {
      container.removeEventListener('scrollend', onScrollEnd);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [analysis]);

  useEffect(() => {
    return () => {
      if (scrollSettleTimerRef.current !== null) {
        window.clearTimeout(scrollSettleTimerRef.current);
      }
      if (programmaticResetTimerRef.current !== null) {
        window.clearTimeout(programmaticResetTimerRef.current);
      }
    };
  }, []);

  const runAnalysis = async (
    rawText: string,
    dicts: LexiconId[] = selectedDicts,
    options?: {preserveExplain?: boolean; selectWylie?: string; segmenter?: 'dp' | 'actib'}
  ) => {
    const trimmed = rawText.trim();
    if (!trimmed) return;
    const isNewPhrase = !analysis || analysis.original.trim() !== trimmed;
    if (isNewPhrase && !options?.preserveExplain) {
      explainRequestIdRef.current++;
      setExplainResult(null);
      setExplainError(null);
      setExplaining(false);
      setSaveDraft(null);
      setSaveCustomError(null);
      setSaveCustomNotice(null);
    }
    setAnalyzing(true);
    setAnalyzeError(null);
    setSelectedSegment(null);
    setSelectedSegmentIdx(null);
    setEntry(null);
    setEntryError(null);
    try {
      const params = new URLSearchParams({
        text: trimmed,
        dicts: dicts.join(','),
        segmenter: options?.segmenter ?? segmenter,
      });
      const resp = await apiFetch(`/api/analyze?${params.toString()}`);
      if (!resp.ok) {
        const data = await resp.json().catch(() => ({}));
        setAnalyzeError(data.error || 'Failed to segment phrase.');
        return;
      }
      const data: AnalyzeResponse = await resp.json();
      setAnalysis(data);
      recordRecentPhrase(trimmed);
      const resultWordCount = data.segments.filter((s) => !s.isPunctuation).length;
      const preferredLower = options?.selectWylie?.trim().toLowerCase();
      const preferredIdx = preferredLower
        ? data.segments.findIndex(
            (s) => !s.isPunctuation && s.wylie.toLowerCase() === preferredLower
          )
        : -1;
      const firstMatchIdx = data.segments.findIndex((s) => !s.isPunctuation && s.found);
      const firstMatch = firstMatchIdx >= 0 ? data.segments[firstMatchIdx] : undefined;
      window.requestAnimationFrame(() => {
        if (breakdownScrollRef.current) {
          breakdownScrollRef.current.scrollLeft = 0;
        }
        const scrollTarget =
          preferredIdx > 0
            ? preferredIdx
            : !(data.exactMatch && resultWordCount > 1) && firstMatchIdx > 0
            ? firstMatchIdx
            : -1;
        if (scrollTarget > 0) {
          scrollSegmentToLeft(scrollTarget, 'auto');
        }
      });
      if (preferredLower && data.exactMatch?.wylie.toLowerCase() === preferredLower) {
        setSelectedSegment(data.exactMatch);
        setSelectedSegmentIdx(-1);
        await loadSegmentEntry(data.exactMatch.wylie);
      } else if (preferredIdx >= 0) {
        const preferredSeg = data.segments[preferredIdx];
        setSelectedSegment(preferredSeg);
        setSelectedSegmentIdx(preferredIdx);
        await loadSegmentEntry(preferredSeg.wylie);
      } else if (data.exactMatch && resultWordCount > 1) {
        setSelectedSegment(data.exactMatch);
        setSelectedSegmentIdx(-1);
        await loadSegmentEntry(data.exactMatch.wylie);
      } else if (firstMatch) {
        setSelectedSegment(firstMatch);
        setSelectedSegmentIdx(firstMatchIdx);
        await loadSegmentEntry(firstMatch.wylie);
      } else if (data.exactMatch) {
        setSelectedSegment(data.exactMatch);
        setSelectedSegmentIdx(-1);
        await loadSegmentEntry(data.exactMatch.wylie);
      } else if (options?.selectWylie) {
        await loadSegmentEntry(options.selectWylie);
      }
    } catch {
      setAnalyzeError('Could not connect to the dictionary server.');
    } finally {
      setAnalyzing(false);
    }
  };

  const runExplain = async (rawText: string) => {
    const trimmed = rawText.trim();
    if (!trimmed) return;
    const reqId = ++explainRequestIdRef.current;
    const isNewPhrase = !analysis || analysis.original.trim() !== trimmed;
    if (isNewPhrase) {
      setExplainResult(null);
    }
    setExplaining(true);
    setExplainError(null);

    if (isNewPhrase) {
      void runAnalysis(trimmed, selectedDicts, {preserveExplain: true});
    }

    try {
      const resp = await apiFetch('/api/explain', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({text: trimmed}),
      });
      if (reqId !== explainRequestIdRef.current) return;
      const data = await resp.json().catch(() => ({}));
      if (reqId !== explainRequestIdRef.current) return;
      if (!resp.ok) {
        setExplainResult(null);
        setExplainError(data.error || 'Could not generate an English explanation.');
        return;
      }
      setExplainResult(data as ExplainResponse);
      recordRecentPhrase(trimmed);
    } catch {
      if (reqId !== explainRequestIdRef.current) return;
      setExplainResult(null);
      setExplainError('Could not connect to the explanation service.');
    } finally {
      if (reqId === explainRequestIdRef.current) {
        setExplaining(false);
      }
    }
  };

  const handleSelectAll = () => {
    const next: LexiconId[] = ['ry', 'iw', '84000', 'tcm', 'verb', 'dm'];
    setSelectedDicts(next);
    if (analysis && input.trim()) {
      void runAnalysis(input, next, {preserveExplain: true});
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
      void runAnalysis(input, next, {preserveExplain: true});
    }
  };

  const handleSegmentClick = (seg: AnalysisSegment, idx?: number) => {
    if (seg.isPunctuation) return;
    const resolvedIdx =
      idx ??
      analysis?.segments.findIndex((s) => !s.isPunctuation && s === seg) ??
      -1;
    setSelectedSegment(seg);
    setSelectedSegmentIdx(resolvedIdx >= 0 ? resolvedIdx : null);
    if (resolvedIdx >= 0) {
      scrollSegmentToLeft(resolvedIdx, 'smooth');
    }
    void loadSegmentEntry(seg.wylie);
  };

  const handleExplainTermClick = (target: AnalysisSegment | string) => {
    if (typeof target === 'string') {
      void loadSegmentEntry(target);
      return;
    }
    const idx = analysis?.segments.findIndex((s) => !s.isPunctuation && s === target) ?? -1;
    handleSegmentClick(target, idx >= 0 ? idx : undefined);
  };

  const handleOpenSaveDraft = (rawWylie: string, suggestedDef = '') => {
    if (!isAdmin) {
      onRequireAdmin?.();
      return;
    }
    const cleanedWylie = rawWylie.trim().replace(/[/_.,;:!?]+$/g, '').trim();
    setSaveDraft({wylie: cleanedWylie, definition: suggestedDef.trim()});
    setSaveCustomError(null);
    setSaveCustomNotice(null);
    window.requestAnimationFrame(() => {
      saveFormRef.current?.scrollIntoView({behavior: 'smooth', block: 'nearest'});
    });
  };

  const handleSubmitSaveCustom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!saveDraft) return;
    const wylie = saveDraft.wylie.trim();
    const definition = saveDraft.definition.trim();
    if (!wylie) {
      setSaveCustomError('Enter a Tibetan or Wylie term to save.');
      return;
    }
    if (!definition) {
      setSaveCustomError('Enter a Dharmamitra definition before saving.');
      return;
    }
    setSavingCustom(true);
    setSaveCustomError(null);
    try {
      const resp = await apiFetch('/api/custom-entries', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({wylie, definition}),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        error?: string;
        entry?: {wylie: string};
        dmHeadwords?: number;
      };
      if (resp.status === 401) {
        onAuthExpired?.();
        return;
      }
      if (!resp.ok) {
        setSaveCustomError(data.error || 'Could not save entry to Dharmamitra.');
        return;
      }
      const savedWylie = data.entry?.wylie || wylie;
      if (typeof data.dmHeadwords === 'number') {
        onCustomEntriesChanged?.(data.dmHeadwords);
      }
      setSaveDraft(null);
      setSaveCustomNotice(`Saved "${savedWylie}" to Dharmamitra.`);
      setDmRefreshKey((k) => k + 1);
      const nextDicts: LexiconId[] = selectedDicts.includes('dm')
        ? selectedDicts
        : [...selectedDicts, 'dm'];
      if (nextDicts.length !== selectedDicts.length) {
        setSelectedDicts(nextDicts);
      }
      if (input.trim()) {
        await runAnalysis(input, nextDicts, {
          preserveExplain: true,
          selectWylie: savedWylie,
        });
      } else {
        await loadSegmentEntry(savedWylie);
      }
    } catch {
      setSaveCustomError('Could not connect to the dictionary server.');
    } finally {
      setSavingCustom(false);
    }
  };

  const handleDeleteCustomEntry = async (wylie: string) => {
    try {
      const resp = await apiFetch(
        `/api/custom-entries?wylie=${encodeURIComponent(wylie)}`,
        {method: 'DELETE'}
      );
      if (resp.status === 401) {
        onAuthExpired?.();
        return;
      }
      if (!resp.ok) return;
      const data = (await resp.json().catch(() => ({}))) as {dmHeadwords?: number};
      if (typeof data.dmHeadwords === 'number') {
        onCustomEntriesChanged?.(data.dmHeadwords);
      }
      setSaveCustomNotice(`Removed "${wylie}" from Dharmamitra.`);
      setDmRefreshKey((k) => k + 1);
      if (entry?.wylie.toLowerCase() === wylie.toLowerCase()) {
        setEntry(null);
        setEntryError('This Dharmamitra entry was removed.');
      }
      if (analysis && input.trim()) {
        await runAnalysis(input, selectedDicts, {preserveExplain: true});
      }
    } catch {
      // Ignore network failure
    }
  };

  const segmentLookup = useMemo(() => {
    const map = new Map<string, AnalysisSegment>();
    if (!analysis) return map;
    if (analysis.exactMatch?.found) {
      map.set(normalizeWylieLookup(analysis.exactMatch.wylie), analysis.exactMatch);
      map.set(normalizeWylieLookup(analysis.exactMatch.text), analysis.exactMatch);
    }
    for (const seg of analysis.segments) {
      if (seg.isPunctuation || !seg.found) continue;
      map.set(normalizeWylieLookup(seg.wylie), seg);
      map.set(normalizeWylieLookup(seg.text), seg);
    }
    return map;
  }, [analysis]);

  const scopedEntry = useMemo<EntryDetail | null>(() => {
    if (!entry) return null;
    const active = new Set(selectedDicts);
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
  }, [entry, selectedDicts]);

  const scopedEntryMissing =
    Boolean(scopedEntry) &&
    !scopedEntry!.inRy &&
    !scopedEntry!.inIw &&
    !scopedEntry!.in84000 &&
    !scopedEntry!.inTcm &&
    !scopedEntry!.inVerb &&
    !scopedEntry!.inDm;

  const scopedTotalSenses = scopedEntry
    ? scopedEntry.ry.length +
      scopedEntry.iw.length +
      scopedEntry.e84Entries.length +
      scopedEntry.tcm.length +
      (scopedEntry.verb?.length ?? 0) +
      (scopedEntry.dm?.length ?? 0)
    : 0;

  const rankedSelectedSenses = useMemo(() => {
    if (!scopedEntry || !selectedSegment || selectedSegmentIdx === null || rankingMode !== 'contextual') {
      return [];
    }
    return rankSegmentSenses(
      selectedSegment,
      scopedEntry,
      buildPhraseRankingContext(analysis?.segments ?? [], selectedSegmentIdx)
    );
  }, [analysis, rankingMode, scopedEntry, selectedSegment, selectedSegmentIdx]);

  const matchedCount =
    analysis?.segments.filter((s) => !s.isPunctuation && s.found).length ?? 0;
  const wordCount = analysis?.segments.filter((s) => !s.isPunctuation).length ?? 0;

  const showScrollspyBanner = Boolean(
    isActive && analysis && scrolledPastInput && !headerVisible
  );

  const handleBannerSelectSegment = (seg: AnalysisSegment, idx: number) => {
    const scannerEl = scannerWrapperRef.current;
    const targetRow = scannerEl?.querySelector<HTMLElement>(
      `[data-phrase-seg-idx="${idx}"]`
    );
    if (targetRow && targetRow.offsetParent !== null) {
      const bannerHeight = scrollspyBannerRef.current?.offsetHeight ?? 56;
      const top =
        window.scrollY + targetRow.getBoundingClientRect().top - bannerHeight - 12;
      window.scrollTo({top: Math.max(0, top), behavior: 'smooth'});
      return;
    }
    handleSegmentClick(seg, idx);
  };

  return (
    <div className="max-w-6xl mx-auto px-6 py-8">
      <PhraseScrollspyBanner
        visible={showScrollspyBanner}
        segments={analysis?.segments ?? []}
        activeSegIdx={activeBannerSegIdx}
        scriptDisplay={scriptDisplay}
        bannerRef={scrollspyBannerRef}
        onSelectSegment={handleBannerSelectSegment}
      />

      {/* Input Form */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void runAnalysis(input);
        }}
        className="mb-8"
      >
        <div className="flex flex-wrap items-center justify-start gap-3 mb-3">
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
          <button
            type="button"
            role="switch"
            aria-label="Segmentation method"
            aria-checked={segmenter === 'actib'}
            title="Switch between DP and ACTIB segmentation"
            onClick={() => {
              const method = segmenter === 'dp' ? 'actib' : 'dp';
              setSegmenter(method);
              if (input.trim()) {
                void runAnalysis(input, selectedDicts, {segmenter: method, preserveExplain: true});
              }
            }}
            className="relative inline-flex h-7 w-27 shrink-0 items-center rounded-full border border-stone-300 bg-stone-100 p-0.5 text-[11px] font-medium transition-colors cursor-pointer dark:border-stone-600 dark:bg-stone-800"
          >
            <span
              aria-hidden="true"
              className={`absolute top-0.5 bottom-0.5 w-12.5 rounded-full bg-stone-500 shadow-sm transition-transform dark:bg-stone-500 ${
                segmenter === 'actib' ? 'translate-x-13.5' : 'translate-x-0'
              }`}
            />
            <span
              className={`relative z-10 w-12.5 text-center transition-colors ${
                segmenter === 'dp'
                  ? 'text-white dark:text-white'
                  : 'text-[#57534E] dark:text-[#C8C0B4]'
              }`}
            >
              DP
            </span>
            <span
              className={`relative z-10 w-13.5 text-center transition-colors ${
                segmenter === 'actib'
                  ? 'text-white dark:text-white'
                  : 'text-[#57534E] dark:text-[#C8C0B4]'
              }`}
            >
              ACTIB
            </span>
          </button>
        </div>

        <textarea
          ref={phraseInputRef}
          id="phrase-input"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          rows={1}
          aria-label="Tibetan Unicode or Wylie passage"
          placeholder="Paste Tibetan script (e.g. སེམས་ཀྱི་རང་བཞིན་འོད་གསལ་བ།) or Wylie..."
          className="block w-full min-h-13.5 field-sizing-content resize-y bg-white dark:bg-[#1B1815] border border-stone-300 dark:border-stone-700 rounded-md px-3.5 py-3.5 text-[16px] leading-normal font-tibetan text-[#1C1917] dark:text-[#F2EFE9] placeholder:font-sans placeholder:text-sm placeholder:text-stone-400 focus:outline-none focus:border-[#8B261D] dark:focus:border-[#D97062]"
        />


        <div className="flex flex-wrap items-center justify-between gap-4 mt-4">
          {!input.trim() && (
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
          )}

          <div className="flex items-center gap-2 shrink-0 ml-auto">
            {input.trim() && (
              <button
                type="button"
                onClick={() => {
                  explainRequestIdRef.current++;
                  setInput('');
                  setAnalysis(null);
                  setSelectedSegment(null);
                  setSelectedSegmentIdx(null);
                  setEntry(null);
                  setAnalyzeError(null);
                  setExplainResult(null);
                  setExplainError(null);
                  setExplaining(false);
                  setSaveDraft(null);
                  setSaveCustomError(null);
                  setSaveCustomNotice(null);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#57534E] dark:text-[#C8C0B4] hover:text-[#1C1917] dark:hover:text-[#F2EFE9] transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Clear</span>
              </button>
            )}
            <button
              type="button"
              disabled={explaining || !input.trim()}
              onClick={() => void runExplain(input)}
              aria-label={explaining ? 'Explaining' : 'English Explained'}
              title="English Explained"
              className="inline-flex items-center justify-center gap-1.5 w-8 h-8 sm:w-auto sm:h-auto sm:px-3.5 sm:py-2 text-xs font-medium border border-[#8B261D]/45 dark:border-[#D97062]/50 text-[#8B261D] dark:text-[#E28376] rounded hover:bg-[#8B261D]/8 dark:hover:bg-[#D97062]/12 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {explaining ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <BookOpenText className="w-3.5 h-3.5" />
              )}
              <span className="hidden sm:inline">
                {explaining ? 'Explaining…' : 'English Explained'}
              </span>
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

      {/* Recent Phrase Searches (shown when field is empty) */}
      {!input.trim() && recentPhrases.length > 0 && (
        <section
          aria-label="Recent searches"
          className="mb-8"
        >
          <div className="flex items-baseline justify-between gap-4 pb-2.5 border-b border-stone-200 dark:border-stone-800">
            <h2 className="text-xs font-medium tracking-wide text-[#6E655D] dark:text-[#A8A095]">
              Recent searches
            </h2>
            <button
              type="button"
              onClick={() => setRecentPhrases([])}
              className="text-xs text-[#6E655D] dark:text-[#A8A095] hover:text-[#1C1917] dark:hover:text-[#F2EFE9] transition-colors cursor-pointer"
            >
              Clear history
            </button>
          </div>
          <ul className="divide-y divide-stone-200/75 dark:divide-stone-800/80">
            {recentPhrases.map((phrase) => {
              const hasTibetan = /[\u0F00-\u0FFF]/.test(phrase);
              return (
                <li key={phrase}>
                  <button
                    type="button"
                    onClick={() => {
                      setInput(phrase);
                      void runAnalysis(phrase);
                    }}
                    className={`w-full py-2.5 px-2 -mx-2 rounded text-left text-[#44403C] dark:text-[#D6CFC5] hover:text-[#8B261D] dark:hover:text-[#E28376] hover:bg-stone-100/70 dark:hover:bg-stone-800/40 transition-colors cursor-pointer ${
                      hasTibetan ? 'font-tibetan text-[17px] leading-relaxed' : 'text-sm'
                    }`}
                  >
                    {phrase}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {/* English Explained Panel (Dharmamitra) */}
      {(explaining || explainError || explainResult) && (
        <section
          aria-label="English Explained translation"
          className="mb-8 border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#1B1815] rounded-md overflow-hidden"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 px-6 lg:px-8 py-3 border-b border-stone-200 dark:border-stone-800 bg-[#FBF9F5]/70 dark:bg-[#141210]/50">
            <div className="flex items-center gap-2 text-xs">
              <BookOpenText className="w-3.5 h-3.5 text-[#8B261D] dark:text-[#E28376]" />
              <span className="font-medium text-[#1C1917] dark:text-[#F2EFE9]">
                English Explained
              </span>
            </div>
            <div className="flex items-center gap-3 text-xs text-[#6E655D] dark:text-[#A8A095]">
              {explainResult && !explaining && (
                <>
                  <button
                    type="button"
                    onClick={() => onToggleSaveExplanation(explainResult)}
                    className={`inline-flex items-center gap-1 transition-colors cursor-pointer ${
                      isExplainSaved
                        ? 'text-[#8B261D] dark:text-[#E28376]'
                        : 'hover:text-[#8B261D] dark:hover:text-[#E28376]'
                    }`}
                  >
                    {isExplainSaved ? (
                      <BookmarkCheck className="w-3.5 h-3.5" />
                    ) : (
                      <Bookmark className="w-3.5 h-3.5" />
                    )}
                    <span>{isExplainSaved ? 'Saved' : 'Save'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void runExplain(input)}
                    className="inline-flex items-center gap-1 hover:text-[#8B261D] dark:hover:text-[#E28376] transition-colors cursor-pointer"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>Regenerate</span>
                  </button>
                </>
              )}
              <a
                href="https://dharmamitra.org"
                target="_blank"
                rel="noopener noreferrer"
                className="underline decoration-stone-300 dark:decoration-stone-700 underline-offset-4 hover:text-[#1C1917] dark:hover:text-[#F2EFE9] transition-colors"
              >
                via Dharmamitra
              </a>
            </div>
          </div>

          <div className="px-6 lg:px-8 py-5 sm:py-6">
            {explaining && !explainResult && (
              <div className="flex items-center gap-2.5 text-sm text-[#6E655D] dark:text-[#A8A095] py-2">
                <Loader2 className="w-4 h-4 animate-spin text-[#8B261D] dark:text-[#E28376]" />
                <span>Requesting an explanation from Dharmamitra…</span>
              </div>
            )}

            {explainError && (
              <p className="text-sm text-[#8B261D] dark:text-[#E28376]">{explainError}</p>
            )}

            {explainResult && (
              <div className={`space-y-5 ${explaining ? 'opacity-60 transition-opacity' : ''}`}>
                <div>
                  <div className="text-[11px] font-medium tracking-wide text-[#6E655D] dark:text-[#A8A095] mb-1.5">
                    Translation
                  </div>
                  <div className="font-display text-2xl sm:text-[26px] leading-snug text-[#1C1917] dark:text-[#F2EFE9]">
                    {renderInlineMarkdown(
                      explainResult.translation
                        .replace(/^(?:#{1,6}\s*)?\*{0,2}\s*translation\s*\*{0,2}\s*:\s*\*{0,2}\s*/i, '')
                        .replace(/^(?:#{1,6}\s*)?\*{0,2}\s*translation\s*\*{0,2}\s*\n+\s*/i, '')
                        .trim(),
                      segmentLookup,
                      handleExplainTermClick,
                      'tr',
                      isAdmin ? handleOpenSaveDraft : undefined
                    )}
                  </div>
                </div>

                {explainResult.explanation && (
                  <div className="pt-5 border-t border-stone-200 dark:border-stone-800 space-y-3">
                    {renderExplainMarkdown(
                      explainResult.explanation,
                      segmentLookup,
                      handleExplainTermClick,
                      isAdmin ? handleOpenSaveDraft : undefined
                    )}
                  </div>
                )}

                {isAdmin && analysis && !saveDraft && (
                  <div className="pt-4 border-t border-stone-200/80 dark:border-stone-800/80 flex flex-wrap items-center justify-between gap-2 text-xs text-[#6E655D] dark:text-[#A8A095]">
                    <span>
                      Click any dashed green term above to save words absent from the built-in dictionaries.
                    </span>
                    <button
                      type="button"
                      onClick={() => handleOpenSaveDraft('', '')}
                      className="inline-flex items-center gap-1.5 text-[#2F5D50] dark:text-[#7EB8A6] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <BookmarkPlus className="w-3.5 h-3.5" />
                      <span>Add Dharmamitra entry</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </section>
      )}

      {/* Save confirmation notice */}
      {saveCustomNotice && !saveDraft && (
        <div
          role="status"
          className="mb-6 flex items-center justify-between gap-3 px-4 py-2.5 text-xs rounded-md border border-[#2F5D50]/35 dark:border-[#7EB8A6]/40 bg-[#2F5D50]/8 dark:bg-[#7EB8A6]/12 text-[#2F5D50] dark:text-[#7EB8A6]"
        >
          <span>{saveCustomNotice}</span>
          <button
            type="button"
            onClick={() => setSaveCustomNotice(null)}
            aria-label="Dismiss message"
            className="p-0.5 hover:opacity-75 transition-opacity cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Inline Save to Dharmamitra Form */}
      {isAdmin && saveDraft && (
        <form
          ref={saveFormRef}
          onSubmit={(e) => void handleSubmitSaveCustom(e)}
          aria-label="Save entry to Dharmamitra"
          className="mb-8 border border-[#2F5D50]/35 dark:border-[#7EB8A6]/40 bg-white dark:bg-[#1B1815] rounded-md overflow-hidden"
        >
          <div className="flex items-center justify-between gap-3 px-5 py-3 border-b border-[#2F5D50]/20 dark:border-[#7EB8A6]/25 bg-[#2F5D50]/6 dark:bg-[#7EB8A6]/10">
            <div className="flex items-center gap-2 text-xs">
              <BookmarkPlus className="w-3.5 h-3.5 text-[#2F5D50] dark:text-[#7EB8A6]" />
              <span className="font-medium text-[#1C1917] dark:text-[#F2EFE9]">
                Save to Dharmamitra
              </span>
              <span className="text-[#6E655D] dark:text-[#A8A095] hidden sm:inline">
                · Only terms absent from the built-in dictionaries can be saved
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                setSaveDraft(null);
                setSaveCustomError(null);
              }}
              aria-label="Close save form"
              className="p-1 text-[#6E655D] dark:text-[#A8A095] hover:text-[#1C1917] dark:hover:text-[#F2EFE9] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="p-5 space-y-4">
            <div>
              <label
                htmlFor="dm-term-input"
                className="block text-xs font-medium text-[#57534E] dark:text-[#C8C0B4] mb-1.5"
              >
                Term (Wylie or Tibetan)
              </label>
              <input
                id="dm-term-input"
                type="text"
                value={saveDraft.wylie}
                onChange={(e) =>
                  setSaveDraft((prev) => (prev ? {...prev, wylie: e.target.value} : prev))
                }
                placeholder="e.g. rang bzhin 'od gsal"
                className="w-full bg-[#FBF9F5] dark:bg-[#141210] border border-stone-300 dark:border-stone-700 rounded px-3 py-2 text-sm text-[#1C1917] dark:text-[#F2EFE9] placeholder:text-stone-400 focus:outline-none focus:border-[#2F5D50] dark:focus:border-[#7EB8A6]"
              />
            </div>
            <div>
              <label
                htmlFor="dm-definition-input"
                className="block text-xs font-medium text-[#57534E] dark:text-[#C8C0B4] mb-1.5"
              >
                Dharmamitra definition
              </label>
              <textarea
                id="dm-definition-input"
                rows={3}
                value={saveDraft.definition}
                onChange={(e) =>
                  setSaveDraft((prev) => (prev ? {...prev, definition: e.target.value} : prev))
                }
                placeholder="Enter the English gloss or explanation from Dharmamitra..."
                className="w-full resize-y bg-[#FBF9F5] dark:bg-[#141210] border border-stone-300 dark:border-stone-700 rounded px-3 py-2 text-sm text-[#1C1917] dark:text-[#F2EFE9] placeholder:text-stone-400 focus:outline-none focus:border-[#2F5D50] dark:focus:border-[#7EB8A6]"
              />
            </div>
            {saveCustomError && (
              <p className="text-xs text-[#8B261D] dark:text-[#E28376]">{saveCustomError}</p>
            )}
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setSaveDraft(null);
                  setSaveCustomError(null);
                }}
                className="px-3 py-1.5 text-xs font-medium text-[#57534E] dark:text-[#C8C0B4] hover:text-[#1C1917] dark:hover:text-[#F2EFE9] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingCustom || !saveDraft.wylie.trim() || !saveDraft.definition.trim()}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-medium rounded bg-[#2F5D50] dark:bg-[#7EB8A6] text-[#FBF9F5] dark:text-[#141210] hover:opacity-90 disabled:opacity-40 transition-opacity cursor-pointer"
              >
                {savingCustom && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{savingCustom ? 'Saving…' : 'Save entry'}</span>
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Segmentation Output */}
      {analysis && (
        <div className="space-y-8">
          {/* Desktop Full-Phrase Scanner Table (lg+) */}
          <div ref={scannerWrapperRef}>
            <DesktopPhraseScanner
              analysis={analysis}
              selectedDicts={selectedDicts}
              scriptDisplay={scriptDisplay}
              rankingMode={rankingMode}
              onRankingModeChange={setRankingMode}
              bookmarkedSet={bookmarkedSet}
              isPassageSaved={Boolean(
                savedPassageIds?.has(analysis.original.trim())
              )}
              onToggleSavePassage={
                onToggleSavePassage ? () => onToggleSavePassage(analysis) : undefined
              }
              isAdmin={isAdmin}
              refreshKey={dmRefreshKey}
              onOpenInDictionary={onOpenInDictionary}
              onToggleBookmark={onToggleBookmark}
              onRequestSaveCustomEntry={
                isAdmin ? (wylie) => handleOpenSaveDraft(wylie, '') : undefined
              }
              onDeleteCustomEntry={
                isAdmin ? (wylie) => void handleDeleteCustomEntry(wylie) : undefined
              }
            />
          </div>

          {/* Mobile & Tablet Word-by-word Breakdown (unchanged below lg) */}
          <section className="lg:hidden pb-7 border-b border-stone-200 dark:border-stone-800">
            {analysis.exactMatch && wordCount > 1 && (
              <div className="mb-6">
                <div className="flex flex-wrap items-baseline justify-between gap-3 mb-3">
                  <h2 className="text-xs font-medium tracking-wide text-[#8B261D] dark:text-[#E28376]">
                    Exact phrase match
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const match = analysis.exactMatch!;
                    setSelectedSegment(match);
                    setSelectedSegmentIdx(-1);
                    void loadSegmentEntry(match.wylie);
                  }}
                  className={`w-full sm:w-auto sm:min-w-60 sm:max-w-xl text-left px-3.5 py-2.5 rounded border transition-colors cursor-pointer ${
                    selectedSegmentIdx === -1
                      ? 'border-[#8B261D] dark:border-[#D97062] bg-[#8B261D]/6 dark:bg-[#D97062]/12'
                      : 'border-stone-200 dark:border-stone-800 bg-white dark:bg-[#1B1815] hover:border-stone-400 dark:hover:border-stone-600'
                  }`}
                >
                  <div className="flex items-baseline gap-x-2">
                    {scriptDisplay !== 'wylie' && analysis.exactMatch.tibetan && (
                      <div className="font-tibetan text-base leading-snug text-[#1C1917] dark:text-[#F2EFE9]">
                        {analysis.exactMatch.tibetan}
                      </div>
                    )}
                    {scriptDisplay !== 'wylie' &&
                      analysis.exactMatch.tibetan &&
                      scriptDisplay !== 'tibetan' && (
                        <span aria-hidden="true" className="text-stone-400 dark:text-stone-500">
                          ·
                        </span>
                      )}
                    {scriptDisplay !== 'tibetan' && (
                      <div className="text-xs font-medium text-stone-400 dark:text-stone-500">
                        {analysis.exactMatch.wylie}
                      </div>
                    )}
                  </div>
                  {(() => {
                    const exactPreview =
                      analysis.exactMatch.ryPreview ||
                      analysis.exactMatch.iwPreview ||
                      analysis.exactMatch.e84Preview ||
                      analysis.exactMatch.tcmPreview ||
                      analysis.exactMatch.verbPreview ||
                      analysis.exactMatch.dmPreview;
                    const isTibetanOnly =
                      !analysis.exactMatch.ryPreview &&
                      !analysis.exactMatch.iwPreview &&
                      !analysis.exactMatch.e84Preview &&
                      !analysis.exactMatch.dmPreview &&
                      Boolean(analysis.exactMatch.tcmPreview);
                    const hasTibetan = isTibetanOnly || /[\u0F00-\u0FFF]/.test(exactPreview || '');
                    return (
                      <div
                        className={
                          isTibetanOnly
                            ? 'font-tibetan text-[13px] leading-[2.0] text-[#6E655D] dark:text-[#A8A095] pt-2 line-clamp-2'
                            : hasTibetan
                            ? 'text-[11px] leading-[1.9] text-[#6E655D] dark:text-[#A8A095] pt-2 line-clamp-2'
                            : 'text-[11px] text-[#6E655D] dark:text-[#A8A095] mt-1.5 line-clamp-2 leading-snug'
                        }
                      >
                        {exactPreview}
                      </div>
                    );
                  })()}
                  <div
                    className={`text-[10.5px] mt-1 ${
                      analysis.exactMatch.inDm &&
                      !analysis.exactMatch.inRy &&
                      !analysis.exactMatch.inIw &&
                      !analysis.exactMatch.in84000 &&
                      !analysis.exactMatch.inTcm &&
                      !analysis.exactMatch.inVerb
                        ? 'text-[#2F5D50] dark:text-[#7EB8A6]'
                        : 'text-[#8B261D] dark:text-[#E28376]'
                    }`}
                  >
                    {formatCompactSource(
                      analysis.exactMatch.inRy,
                      analysis.exactMatch.inIw,
                      analysis.exactMatch.in84000,
                      analysis.exactMatch.inTcm,
                      analysis.exactMatch.inDm,
                      analysis.exactMatch.inVerb
                    )}
                  </div>
                </button>
              </div>
            )}

            <div className="flex flex-wrap items-baseline justify-between gap-3 mb-4">
              <h2 className="text-xs font-medium tracking-wide text-[#6E655D] dark:text-[#A8A095]">
                Word-by-word breakdown
              </h2>
              <div className="flex flex-wrap items-center gap-3">
                {matchedCount > 0 && (
                  <div role="group" aria-label="Definition ordering" className="flex items-center gap-1.5 text-xs">
                    <button
                      type="button"
                      aria-pressed={rankingMode === 'contextual'}
                      onClick={() => setRankingMode('contextual')}
                      className={`cursor-pointer ${
                        rankingMode === 'contextual'
                          ? 'font-medium text-[#1C1917] dark:text-[#F2EFE9] underline decoration-[#8B261D] dark:decoration-[#D97062] underline-offset-4'
                          : 'text-[#6E655D] dark:text-[#A8A095]'
                      }`}
                    >
                      Contextual
                    </button>
                    <span aria-hidden="true" className="text-stone-300 dark:text-stone-700">/</span>
                    <button
                      type="button"
                      aria-pressed={rankingMode === 'lexicon'}
                      onClick={() => setRankingMode('lexicon')}
                      className={`cursor-pointer ${
                        rankingMode === 'lexicon'
                          ? 'font-medium text-[#1C1917] dark:text-[#F2EFE9] underline decoration-[#8B261D] dark:decoration-[#D97062] underline-offset-4'
                          : 'text-[#6E655D] dark:text-[#A8A095]'
                      }`}
                    >
                      Lexicon
                    </button>
                  </div>
                )}
                {onToggleSavePassage && (
                  <button
                    type="button"
                    onClick={() => onToggleSavePassage(analysis)}
                    className={`inline-flex items-center gap-1 text-xs transition-colors cursor-pointer ${
                      savedPassageIds?.has(analysis.original.trim())
                        ? 'text-[#8B261D] dark:text-[#E28376]'
                        : 'text-[#6E655D] dark:text-[#A8A095] hover:text-[#8B261D] dark:hover:text-[#E28376]'
                    }`}
                  >
                    {savedPassageIds?.has(analysis.original.trim()) ? (
                      <BookmarkCheck className="w-3.5 h-3.5" />
                    ) : (
                      <Bookmark className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {savedPassageIds?.has(analysis.original.trim()) ? 'Saved' : 'Save'}
                    </span>
                  </button>
                )}
                <span className="text-xs text-[#6E655D] dark:text-[#A8A095] tabular-nums">
                  {analysis.exactMatch && wordCount === 1
                    ? 'Exact match · '
                    : ''}
                  {matchedCount} of {wordCount} segments matched
                </span>
              </div>
            </div>

            <div
              ref={breakdownScrollRef}
              onScroll={handleBreakdownScroll}
              onTouchStart={clearProgrammaticScrollGuard}
              onPointerDown={clearProgrammaticScrollGuard}
              onWheel={clearProgrammaticScrollGuard}
              className="flex flex-nowrap sm:flex-wrap items-stretch gap-2.5 overflow-x-auto sm:overflow-visible snap-x snap-mandatory sm:snap-none -mx-6 px-6 scroll-pl-6 sm:mx-0 sm:px-0 sm:scroll-pl-0 pb-1 sm:pb-0 scrollbar-none [&::-webkit-scrollbar]:hidden"
            >
              {analysis.segments.map((seg, idx) => {
                if (seg.isPunctuation) {
                  return (
                    <span
                      key={idx}
                      className="flex shrink-0 items-center px-1 font-tibetan text-2xl text-[#6E655D] dark:text-[#A8A095]"
                    >
                      {seg.tibetan}
                    </span>
                  );
                }
                const isSelected =
                  selectedSegmentIdx !== null
                    ? selectedSegmentIdx === idx
                    : selectedSegment?.wylie === seg.wylie && selectedSegment?.text === seg.text;
                return (
                  <button
                    key={idx}
                    ref={(el) => {
                      if (el) {
                        segmentBtnRefs.current.set(idx, el);
                      } else {
                        segmentBtnRefs.current.delete(idx);
                      }
                    }}
                    type="button"
                    data-seg-idx={idx}
                    onClick={() => handleSegmentClick(seg, idx)}
                    className={`shrink-0 sm:shrink snap-start sm:snap-align-none text-left px-3.5 py-2.5 rounded border transition-colors min-w-24 max-w-65 cursor-pointer ${
                      isSelected
                        ? 'border-[#8B261D] dark:border-[#D97062] bg-[#8B261D]/6 dark:bg-[#D97062]/12'
                        : seg.found
                        ? 'border-stone-200 dark:border-stone-800 bg-white dark:bg-[#1B1815] hover:border-stone-400 dark:hover:border-stone-600'
                        : 'border-dashed border-stone-300 dark:border-stone-700 bg-transparent opacity-75'
                    }`}
                  >
                    <div className="flex items-baseline gap-x-2">
                      {scriptDisplay !== 'wylie' && seg.tibetan && (
                        <div className="font-tibetan text-base leading-snug text-[#1C1917] dark:text-[#F2EFE9]">
                          {seg.tibetan}
                        </div>
                      )}
                      {scriptDisplay !== 'wylie' && seg.tibetan && scriptDisplay !== 'tibetan' && (
                        <span aria-hidden="true" className="text-stone-400 dark:text-stone-500">·</span>
                      )}
                      {scriptDisplay !== 'tibetan' && (
                        <div className="text-xs font-medium text-stone-400 dark:text-stone-500">
                          {seg.text}
                        </div>
                      )}
                    </div>
                    {(() => {
                      const useRanked =
                        seg.found &&
                        isSelected &&
                        rankingMode === 'contextual' &&
                        rankedSelectedSenses.length > 0;
                      const previewText = seg.found
                        ? useRanked
                          ? rankedSelectedSenses[0].displayText
                          : seg.ryPreview ||
                            seg.iwPreview ||
                            seg.e84Preview ||
                            seg.tcmPreview ||
                            seg.verbPreview ||
                            seg.dmPreview
                        : 'No match in selected scope';
                      const isTibetanOnly = useRanked
                        ? rankedSelectedSenses[0].isTibetanOnly
                        : Boolean(
                            seg.found &&
                              !seg.ryPreview &&
                              !seg.iwPreview &&
                              !seg.e84Preview &&
                              !seg.dmPreview &&
                              seg.tcmPreview
                          );
                      const hasTibetan = isTibetanOnly || /[\u0F00-\u0FFF]/.test(previewText || '');
                      return (
                        <div
                          className={
                            isTibetanOnly
                              ? 'font-tibetan text-[13px] leading-[2.0] text-[#6E655D] dark:text-[#A8A095] pt-2 line-clamp-2'
                              : hasTibetan
                              ? 'text-[11px] leading-[1.9] text-[#6E655D] dark:text-[#A8A095] pt-2 line-clamp-2'
                              : 'text-[11px] text-[#6E655D] dark:text-[#A8A095] mt-1.5 line-clamp-2 leading-snug'
                          }
                        >
                          {previewText}
                        </div>
                      );
                    })()}
                    {seg.found && (
                      <div
                        className={`text-[10.5px] mt-1 ${
                          seg.inDm &&
                          !seg.inRy &&
                          !seg.inIw &&
                          !seg.in84000 &&
                          !seg.inTcm &&
                          !seg.inVerb
                            ? 'text-[#2F5D50] dark:text-[#7EB8A6]'
                            : 'text-[#8B261D] dark:text-[#E28376]'
                        }`}
                      >
                        {formatCompactSource(
                          seg.inRy,
                          seg.inIw,
                          seg.in84000,
                          seg.inTcm,
                          seg.inDm,
                          seg.inVerb
                        )}
                      </div>
                    )}
                  </button>
                );
              })}
              <div aria-hidden="true" className="shrink-0 w-[calc(100%-120px)] sm:hidden" />
            </div>
          </section>

          {/* Mobile & Tablet Selected Segment Monograph (unchanged below lg) */}
          {selectedSegment && (
            <section className="lg:hidden">
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 px-0 pb-3 border-b border-stone-200 dark:border-stone-800 text-xs text-[#6E655D] dark:text-[#A8A095]">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span>
                    Selected segment: {selectedSegment.wylie}
                    {selectedSegment.fusedSuffix && (
                      <span className="ml-1 text-[#8B261D] dark:text-[#E28376]">
                        + {selectedSegment.fusedSuffix}
                      </span>
                    )}
                  </span>
                  {selectedSegment.syntax && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span
                        title={
                          selectedSegment.syntax.confidence === 'high'
                            ? 'Rule-based syntax role (high confidence from particle)'
                            : selectedSegment.syntax.confidence === 'likely'
                            ? 'Likely syntactic role (rule-based heuristic)'
                            : 'Tentative syntactic hint (rule-based heuristic)'
                        }
                        className={
                          selectedSegment.syntax.confidence === 'tentative'
                            ? 'italic text-[#7C4A03]/75 dark:text-[#E5B567]/75'
                            : 'font-medium text-[#7C4A03] dark:text-[#E5B567]'
                        }
                      >
                        {selectedSegment.syntax.confidence === 'tentative'
                          ? `${selectedSegment.syntax.label}?`
                          : selectedSegment.syntax.label}
                      </span>
                    </>
                  )}
                  {selectedSegment.morphology && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-[#57534E] dark:text-[#C8C0B4]">
                        {selectedSegment.morphology.label}
                      </span>
                    </>
                  )}
                  {selectedSegment.isCompound && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>Compound</span>
                    </>
                  )}
                  {selectedSegment.verbInfo && selectedDicts.includes('verb') && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-[#5B3E6B] dark:text-[#C9A7DB]">
                        {selectedSegment.verbInfo.isInflectedStem &&
                        selectedSegment.verbInfo.tenses.length > 0
                          ? `${selectedSegment.verbInfo.tenses.join('/')} stem of ${selectedSegment.verbInfo.lemma}`
                          : selectedSegment.verbInfo.transitivity === 'transitive'
                          ? 'Verb (trans.)'
                          : selectedSegment.verbInfo.transitivity === 'intransitive'
                          ? 'Verb (intrans.)'
                          : 'Verb'}
                      </span>
                    </>
                  )}
                  {selectedSegment.isDomainTerm && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-[#1E3A5F] dark:text-[#93B5E1]">
                        {selectedSegment.domainCategory
                          ? `84000 ${selectedSegment.domainCategory}`
                          : 'Buddhist term'}
                      </span>
                    </>
                  )}
                  {selectedSegment.grammarAnalysis?.grammaticalFunction && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span
                        title={
                          selectedSegment.grammarAnalysis.rule
                            ? `Rule: ${selectedSegment.grammarAnalysis.rule}`
                            : undefined
                        }
                        className="text-[#2F5D50] dark:text-[#7EB8A6]"
                      >
                        {selectedSegment.grammarAnalysis.grammaticalFunction}
                      </span>
                    </>
                  )}
                  {selectedSegment.sentenceBoundaryAfter && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-[#8B261D] dark:text-[#E28376] font-medium">
                        Sentence end
                      </span>
                    </>
                  )}
                  {scopedEntry && !scopedEntryMissing && !loadingEntry && !entryError && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>
                        {formatCompactSource(
                          scopedEntry.inRy,
                          scopedEntry.inIw,
                          scopedEntry.in84000,
                          scopedEntry.inTcm,
                          scopedEntry.inDm,
                          scopedEntry.inVerb
                        )}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">
                        {scopedTotalSenses}{' '}
                        {scopedTotalSenses === 1 ? 'definition' : 'definitions'}
                      </span>
                      <span aria-hidden="true" className="hidden sm:inline">
                        ·
                      </span>
                      <span className="hidden sm:inline tabular-nums">
                        {scopedEntry.syllableCount}{' '}
                        {scopedEntry.syllableCount === 1 ? 'syllable' : 'syllables'}
                      </span>
                    </>
                  )}
                </div>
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
              {rankingMode === 'contextual' && rankedSelectedSenses.length > 0 && (
                <div className="px-0 py-3 border-b border-stone-200/80 dark:border-stone-800/80">
                  <div className="text-[10.5px] font-medium uppercase tracking-wide text-[#8B261D] dark:text-[#E28376] mb-1">
                    Context-ranked
                  </div>
                  <div
                    className={
                      rankedSelectedSenses[0].isTibetanOnly
                        ? 'font-tibetan text-[15px] leading-[1.95] pt-0.5 text-[#292524] dark:text-[#E7E2D9]'
                        : /[\u0F00-\u0FFF]/.test(rankedSelectedSenses[0].displayText)
                        ? 'text-sm leading-[1.85] pt-0.5 text-[#292524] dark:text-[#E7E2D9]'
                        : 'text-sm leading-[1.6] text-[#292524] dark:text-[#E7E2D9]'
                    }
                  >
                    {rankedSelectedSenses[0].displayText}
                  </div>
                  {rankedSelectedSenses[0].reasons.length > 0 && (
                    <div className="mt-1 text-[10.5px] text-[#6E655D] dark:text-[#A8A095]">
                      {rankedSelectedSenses[0].reasons.join(' · ')}
                    </div>
                  )}
                </div>
              )}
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
                onRequestSaveCustomEntry={
                  isAdmin ? (wylie) => handleOpenSaveDraft(wylie, '') : undefined
                }
                onDeleteCustomEntry={
                  isAdmin ? (wylie) => void handleDeleteCustomEntry(wylie) : undefined
                }
                compactHeader
              />
            </section>
          )}
        </div>
      )}
    </div>
  );
}
