import {useEffect, useId, useRef, useState} from 'react';
import {Check, ChevronDown} from 'lucide-react';
import type {DictFilter} from '../types';

export const DICT_SOURCE_OPTIONS: ReadonlyArray<{
  id: DictFilter;
  shortLabel: string;
  label: string;
  pillClass: string;
  menuSelectedClass: string;
  textClass: string;
  dotClass?: string;
}> = [
  {
    id: 'all',
    shortLabel: 'All',
    label: 'All Sources',
    pillClass:
      'bg-[#1C1917] text-[#FBF9F5] border-[#1C1917] hover:bg-[#2E2A26] dark:bg-[#F2EFE9] dark:text-[#141210] dark:border-[#F2EFE9] dark:hover:bg-[#E5E0D7] focus-visible:outline-[#1C1917] dark:focus-visible:outline-[#F2EFE9]',
    menuSelectedClass: 'bg-[#1C1917]/6 text-[#1C1917] dark:bg-[#F2EFE9]/10 dark:text-[#F2EFE9]',
    textClass: 'text-[#1C1917] dark:text-[#F2EFE9]',
    dotClass: 'bg-[#1C1917] dark:bg-[#F2EFE9]',
  },
  {
    id: 'shared',
    shortLabel: 'All 4',
    label: 'In All 4',
    pillClass:
      'bg-[#F2EFE9] text-[#44403C] border-stone-300 hover:bg-[#EAE5DC] hover:border-stone-400 dark:bg-[#24201C] dark:text-[#D6CFC5] dark:border-stone-600 dark:hover:bg-[#2C2723] dark:hover:border-stone-500 focus-visible:outline-[#57534E] dark:focus-visible:outline-[#C8C0B4]',
    menuSelectedClass: 'bg-stone-200/70 text-[#1C1917] dark:bg-stone-800/80 dark:text-[#F2EFE9]',
    textClass: 'text-[#57534E] dark:text-[#C8C0B4]',
  },
  {
    id: 'ry',
    shortLabel: 'RY',
    label: 'Rangjung Yeshe',
    pillClass:
      'bg-[#8B261D]/10 text-[#8B261D] border-[#8B261D]/40 hover:bg-[#8B261D]/15 hover:border-[#8B261D]/55 dark:bg-[#D97062]/15 dark:text-[#E28376] dark:border-[#D97062]/45 dark:hover:bg-[#D97062]/22 dark:hover:border-[#D97062]/60 focus-visible:outline-[#8B261D] dark:focus-visible:outline-[#D97062]',
    menuSelectedClass: 'bg-[#8B261D]/8 text-[#8B261D] dark:bg-[#D97062]/14 dark:text-[#E28376]',
    textClass: 'text-[#8B261D] dark:text-[#E28376]',
    dotClass: 'bg-[#8B261D] dark:bg-[#E28376]',
  },
  {
    id: 'iw',
    shortLabel: 'IW',
    label: 'Ives Waldo',
    pillClass:
      'bg-[#1C1917]/8 text-[#1C1917] border-[#1C1917]/35 hover:bg-[#1C1917]/12 hover:border-[#1C1917]/50 dark:bg-[#F2EFE9]/12 dark:text-[#F2EFE9] dark:border-[#F2EFE9]/35 dark:hover:bg-[#F2EFE9]/18 dark:hover:border-[#F2EFE9]/50 focus-visible:outline-[#1C1917] dark:focus-visible:outline-[#F2EFE9]',
    menuSelectedClass: 'bg-[#1C1917]/8 text-[#1C1917] dark:bg-[#F2EFE9]/12 dark:text-[#F2EFE9]',
    textClass: 'text-[#1C1917] dark:text-[#F2EFE9]',
    dotClass: 'bg-[#1C1917] dark:bg-[#F2EFE9]',
  },
  {
    id: '84000',
    shortLabel: '84000',
    label: '84000',
    pillClass:
      'bg-[#1E3A5F]/10 text-[#1E3A5F] border-[#1E3A5F]/40 hover:bg-[#1E3A5F]/15 hover:border-[#1E3A5F]/55 dark:bg-[#93B5E1]/15 dark:text-[#93B5E1] dark:border-[#93B5E1]/45 dark:hover:bg-[#93B5E1]/22 dark:hover:border-[#93B5E1]/60 focus-visible:outline-[#1E3A5F] dark:focus-visible:outline-[#93B5E1]',
    menuSelectedClass: 'bg-[#1E3A5F]/8 text-[#1E3A5F] dark:bg-[#93B5E1]/14 dark:text-[#93B5E1]',
    textClass: 'text-[#1E3A5F] dark:text-[#93B5E1]',
    dotClass: 'bg-[#1E3A5F] dark:bg-[#93B5E1]',
  },
  {
    id: 'tcm',
    shortLabel: 'TCM',
    label: 'Tshig Mdzod Chen Mo',
    pillClass:
      'bg-[#7C4A03]/10 text-[#7C4A03] border-[#7C4A03]/40 hover:bg-[#7C4A03]/15 hover:border-[#7C4A03]/55 dark:bg-[#E5B567]/15 dark:text-[#E5B567] dark:border-[#E5B567]/45 dark:hover:bg-[#E5B567]/22 dark:hover:border-[#E5B567]/60 focus-visible:outline-[#7C4A03] dark:focus-visible:outline-[#E5B567]',
    menuSelectedClass: 'bg-[#7C4A03]/8 text-[#7C4A03] dark:bg-[#E5B567]/14 dark:text-[#E5B567]',
    textClass: 'text-[#7C4A03] dark:text-[#E5B567]',
    dotClass: 'bg-[#7C4A03] dark:bg-[#E5B567]',
  },
  {
    id: 'verb',
    shortLabel: 'VN',
    label: 'Verbinator',
    pillClass:
      'bg-[#5B3E6B]/10 text-[#5B3E6B] border-[#5B3E6B]/40 hover:bg-[#5B3E6B]/15 hover:border-[#5B3E6B]/55 dark:bg-[#C9A7DB]/15 dark:text-[#C9A7DB] dark:border-[#C9A7DB]/45 dark:hover:bg-[#C9A7DB]/22 dark:hover:border-[#C9A7DB]/60 focus-visible:outline-[#5B3E6B] dark:focus-visible:outline-[#C9A7DB]',
    menuSelectedClass: 'bg-[#5B3E6B]/8 text-[#5B3E6B] dark:bg-[#C9A7DB]/14 dark:text-[#C9A7DB]',
    textClass: 'text-[#5B3E6B] dark:text-[#C9A7DB]',
    dotClass: 'bg-[#5B3E6B] dark:bg-[#C9A7DB]',
  },
  {
    id: 'dm',
    shortLabel: 'DM',
    label: 'Dharmamitra',
    pillClass:
      'bg-[#2F5D50]/10 text-[#2F5D50] border-[#2F5D50]/40 hover:bg-[#2F5D50]/15 hover:border-[#2F5D50]/55 dark:bg-[#7EB8A6]/15 dark:text-[#7EB8A6] dark:border-[#7EB8A6]/45 dark:hover:bg-[#7EB8A6]/22 dark:hover:border-[#7EB8A6]/60 focus-visible:outline-[#2F5D50] dark:focus-visible:outline-[#7EB8A6]',
    menuSelectedClass: 'bg-[#2F5D50]/8 text-[#2F5D50] dark:bg-[#7EB8A6]/14 dark:text-[#7EB8A6]',
    textClass: 'text-[#2F5D50] dark:text-[#7EB8A6]',
    dotClass: 'bg-[#2F5D50] dark:bg-[#7EB8A6]',
  },
];

interface LexiconSourcePillProps {
  value: DictFilter;
  onChange: (value: DictFilter) => void;
}

export function LexiconSourcePill({value, onChange}: LexiconSourcePillProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(() =>
    Math.max(
      0,
      DICT_SOURCE_OPTIONS.findIndex((opt) => opt.id === value)
    )
  );

  const containerRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const listboxId = useId();

  const activeIndex = Math.max(
    0,
    DICT_SOURCE_OPTIONS.findIndex((opt) => opt.id === value)
  );
  const activeOption = DICT_SOURCE_OPTIONS[activeIndex];

  useEffect(() => {
    if (!isOpen) return;

    const handlePointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, [isOpen]);

  useEffect(() => {
    if (isOpen) {
      optionRefs.current[highlightedIndex]?.focus();
    }
  }, [isOpen, highlightedIndex]);

  const openMenu = (startIndex = activeIndex) => {
    setHighlightedIndex(startIndex);
    setIsOpen(true);
  };

  const closeMenu = (restoreFocus = false) => {
    setIsOpen(false);
    if (restoreFocus) {
      triggerRef.current?.focus();
    }
  };

  const selectOption = (id: DictFilter) => {
    onChange(id);
    closeMenu(true);
  };

  const handleTriggerKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      openMenu(activeIndex);
    } else if (e.key === 'Escape' && isOpen) {
      e.preventDefault();
      closeMenu(true);
    }
  };

  const handleMenuKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const last = DICT_SOURCE_OPTIONS.length - 1;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedIndex((prev) => (prev >= last ? 0 : prev + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedIndex((prev) => (prev <= 0 ? last : prev - 1));
    } else if (e.key === 'Home') {
      e.preventDefault();
      setHighlightedIndex(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      setHighlightedIndex(last);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      closeMenu(true);
    } else if (e.key === 'Tab') {
      setIsOpen(false);
    }
  };

  return (
    <div ref={containerRef} className="relative shrink-0">
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-controls={listboxId}
        aria-label={`Lexicon source: ${activeOption.label}`}
        title={activeOption.label}
        onClick={() => (isOpen ? closeMenu(false) : openMenu(activeIndex))}
        onKeyDown={handleTriggerKeyDown}
        className={`inline-flex items-center gap-1 pl-2.5 pr-1.5 py-1.5 rounded-full border text-xs font-medium whitespace-nowrap transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 ${activeOption.pillClass}`}
      >
        <span>{activeOption.shortLabel}</span>
        <ChevronDown
          className={`w-3.5 h-3.5 shrink-0 transition-transform duration-150 ${
            isOpen ? 'rotate-180' : ''
          }`}
          aria-hidden="true"
        />
      </button>

      {isOpen && (
        <div
          id={listboxId}
          role="listbox"
          aria-label="Lexicon source"
          onKeyDown={handleMenuKeyDown}
          className="absolute right-0 top-[calc(100%+8px)] z-40 min-w-[248px] py-1 bg-white dark:bg-[#1E1B18] border border-stone-200 dark:border-stone-700 rounded-lg shadow-lg"
        >
          {DICT_SOURCE_OPTIONS.map((opt, idx) => {
            const selected = opt.id === value;
            return (
              <button
                key={opt.id}
                ref={(el) => {
                  optionRefs.current[idx] = el;
                }}
                type="button"
                role="option"
                aria-selected={selected}
                onMouseEnter={() => setHighlightedIndex(idx)}
                onClick={() => selectOption(opt.id)}
                className={`w-full flex items-center justify-between gap-3 px-3 py-2 text-left text-xs transition-colors whitespace-nowrap cursor-pointer focus:outline-none ${
                  selected
                    ? `font-medium ${opt.menuSelectedClass}`
                    : 'text-[#44403C] dark:text-[#D6CFC5]'
                } ${
                  highlightedIndex === idx && !selected
                    ? 'bg-[#F2EFE9] dark:bg-[#2A2622]'
                    : ''
                } hover:bg-[#F2EFE9] dark:hover:bg-[#2A2622]`}
              >
                <span className="inline-flex items-center gap-2 min-w-0">
                  {opt.dotClass ? (
                    <span
                      aria-hidden="true"
                      className={`w-2 h-2 rounded-full shrink-0 ${opt.dotClass}`}
                    />
                  ) : (
                    <span
                      aria-hidden="true"
                      className="grid grid-cols-2 gap-px w-2 h-2 shrink-0"
                    >
                      <span className="rounded-full bg-[#8B261D] dark:bg-[#E28376]" />
                      <span className="rounded-full bg-[#1C1917] dark:bg-[#F2EFE9]" />
                      <span className="rounded-full bg-[#1E3A5F] dark:bg-[#93B5E1]" />
                      <span className="rounded-full bg-[#7C4A03] dark:bg-[#E5B567]" />
                    </span>
                  )}
                  <span className="truncate">{opt.label}</span>
                </span>
                <span className="inline-flex items-center gap-1.5 shrink-0">
                  {opt.shortLabel !== opt.label && (
                    <span className={`text-[11px] font-medium opacity-80 ${opt.textClass}`}>
                      {opt.shortLabel}
                    </span>
                  )}
                  <span className="w-3.5 flex justify-end">
                    {selected && <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
