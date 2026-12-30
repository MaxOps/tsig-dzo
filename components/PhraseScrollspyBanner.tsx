import {useEffect, useMemo, useRef} from 'react';
import {EwtsConverter} from 'tibetan-ewts-converter';
import type {AnalysisSegment, ScriptDisplay} from '../src/types';

const ewts = new EwtsConverter();

function toSurfaceTibetan(seg: AnalysisSegment): string {
  if (seg.surfaceText) {
    try {
      const converted = ewts.to_unicode(seg.surfaceText).replace(/་$/g, '').trim();
      if (converted) return converted;
    } catch {
      // Fall back to seg.tibetan
    }
  }
  return seg.tibetan;
}

interface PhraseScrollspyBannerProps {
  visible: boolean;
  segments: AnalysisSegment[];
  activeSegIdx: number | null;
  scriptDisplay: ScriptDisplay;
  bannerRef?: React.RefObject<HTMLDivElement | null>;
  onSelectSegment?: (seg: AnalysisSegment, idx: number) => void;
}

export function PhraseScrollspyBanner({
  visible,
  segments,
  activeSegIdx,
  scriptDisplay,
  bannerRef,
  onSelectSegment,
}: PhraseScrollspyBannerProps) {
  const activeItemRef = useRef<HTMLButtonElement | null>(null);

  const renderedSegments = useMemo(() => {
    return segments.map((seg, idx) => {
      if (seg.isPunctuation) {
        return {
          idx,
          seg,
          display: scriptDisplay === 'wylie' ? `${seg.wylie} ` : seg.tibetan,
        };
      }

      if (scriptDisplay === 'wylie') {
        const nextSeg = segments[idx + 1];
        const needsSpace = Boolean(nextSeg && !nextSeg.isPunctuation);
        const raw = seg.surfaceText || seg.wylie;
        return {
          idx,
          seg,
          display: needsSpace ? `${raw} ` : raw,
        };
      }

      const tib = toSurfaceTibetan(seg);
      const nextSeg = segments[idx + 1];
      let suffix = '';
      if (tib && !/[་།༎༔]$/.test(tib)) {
        if (nextSeg && !nextSeg.isPunctuation) {
          suffix = '་';
        } else if (nextSeg?.isPunctuation && tib.endsWith('ང')) {
          suffix = '་';
        }
      }

      return {
        idx,
        seg,
        display: `${tib}${suffix}`,
      };
    });
  }, [segments, scriptDisplay]);

  // Keep the active segment visible if the banner overflows vertically on long passages
  useEffect(() => {
    if (!visible || !activeItemRef.current) return;
    activeItemRef.current.scrollIntoView({block: 'nearest', behavior: 'smooth'});
  }, [visible, activeSegIdx]);

  if (segments.length === 0) return null;

  return (
    <div
      ref={bannerRef}
      aria-label="Phrase scrollspy"
      aria-hidden={!visible}
      className={`fixed inset-x-0 top-0 z-30 hidden border-b border-stone-200 bg-white transition-transform duration-300 ease-in-out motion-reduce:transition-none md:block dark:border-stone-800 dark:bg-stone-950 ${
        visible
          ? 'translate-y-0'
          : '-translate-y-full pointer-events-none'
      }`}
    >
      <div className="mx-auto max-h-24 max-w-6xl overflow-y-auto px-6 pb-0 pt-4 text-center">
        <p
          className={
            scriptDisplay === 'wylie'
              ? 'text-xs tracking-wide'
              : 'font-tibetan text-[16px] leading-normal tracking-wide sm:text-[17px]'
          }
        >
          {renderedSegments.map(({idx, seg, display}) => {
            if (seg.isPunctuation) {
              return (
                <span
                  key={idx}
                  className="text-sm text-stone-500 dark:text-stone-400"
                >
                  {display}
                </span>
              );
            }

            const isActive = idx === activeSegIdx;
            return (
              <button
                key={idx}
                ref={isActive ? activeItemRef : undefined}
                type="button"
                tabIndex={visible ? 0 : -1}
                onClick={() => onSelectSegment?.(seg, idx)}
                title={seg.wylie}
                aria-current={isActive ? 'true' : undefined}
                className={`inline cursor-pointer border-0 bg-transparent p-0 font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stone-500 ${
                  isActive
                    ? 'bg-[linear-gradient(180deg,rgba(255,255,255,0)_68%,rgba(255,208,0,0.5)_68%)] text-stone-900 dark:text-stone-100'
                    : 'text-stone-400 hover:text-stone-600 dark:text-stone-500 dark:hover:text-stone-300'
                }`}
              >
                {display}
              </button>
            );
          })}
        </p>
      </div>
    </div>
  );
}
