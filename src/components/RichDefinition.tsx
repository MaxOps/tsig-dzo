import type {CrossRefInfo, ScriptDisplay} from '../types';
import {tokenizeDefinition} from '../lib/textParser';

type LexiconSourceCode = 'RY' | 'IW' | '84000' | 'TCM' | 'VN' | 'DM';

const sourceBadgeClasses: Record<LexiconSourceCode, string> = {
  RY: 'border-[#8B261D]/40 bg-[#8B261D]/10 text-[#8B261D] dark:border-[#D97062]/45 dark:bg-[#D97062]/15 dark:text-[#E28376]',
  IW: 'border-[#1C1917]/35 bg-[#1C1917]/8 text-[#1C1917] dark:border-[#F2EFE9]/35 dark:bg-[#F2EFE9]/12 dark:text-[#F2EFE9]',
  '84000':
    'border-[#1E3A5F]/40 bg-[#1E3A5F]/10 text-[#1E3A5F] dark:border-[#93B5E1]/45 dark:bg-[#93B5E1]/15 dark:text-[#93B5E1]',
  TCM: 'border-[#7C4A03]/40 bg-[#7C4A03]/10 text-[#7C4A03] dark:border-[#E5B567]/45 dark:bg-[#E5B567]/15 dark:text-[#E5B567]',
  VN: 'border-[#5B3E6B]/40 bg-[#5B3E6B]/10 text-[#5B3E6B] dark:border-[#C9A7DB]/45 dark:bg-[#C9A7DB]/15 dark:text-[#C9A7DB]',
  DM: 'border-[#2F5D50]/40 bg-[#2F5D50]/10 text-[#2F5D50] dark:border-[#7EB8A6]/45 dark:bg-[#7EB8A6]/15 dark:text-[#7EB8A6]',
};

export function LexiconSourceBadge({source}: {source: LexiconSourceCode}) {
  return (
    <span
      aria-hidden="true"
      className={`mr-1.5 inline-flex align-top rounded-full border px-1.5 py-0.5 font-sans text-[10px] font-semibold leading-none sm:hidden ${sourceBadgeClasses[source]}`}
    >
      {source}
    </span>
  );
}

interface RichDefinitionProps {
  text: string;
  crossRefs: Record<string, CrossRefInfo>;
  scriptDisplay: ScriptDisplay;
  onSelectTerm: (wylie: string) => void;
  sourceBadge?: LexiconSourceCode;
}

export function RichDefinition({
  text,
  crossRefs,
  scriptDisplay,
  onSelectTerm,
  sourceBadge,
}: RichDefinitionProps) {
  const paragraphs = text.split('\n').filter((p) => p.trim().length > 0);

  return (
    <div className="space-y-2.5 text-[15px] leading-[1.72] text-[#292524] dark:text-[#E7E2D9]">
      {paragraphs.map((paragraph, pIdx) => {
        const tokens = tokenizeDefinition(paragraph);
        return (
          <p key={pIdx} className="max-w-[70ch] break-words">
            {pIdx === 0 && sourceBadge && (
              <LexiconSourceBadge source={sourceBadge} />
            )}
            {tokens.map((tok, tIdx) => {
              if (tok.type === 'text') {
                return <span key={tIdx}>{tok.value}</span>;
              }
              if (tok.type === 'note') {
                return (
                  <span
                    key={tIdx}
                    className="text-[#6E655D] dark:text-[#A8A095]"
                  >
                    {tok.value}
                  </span>
                );
              }
              const lookupKey = tok.lookupKey || tok.value;
              const info = crossRefs[lookupKey];
              const canLink = info?.exists ?? false;
              const tibetan = info?.tibetan || '';

              if (!canLink) {
                return (
                  <span
                    key={tIdx}
                    className="italic text-[#44403C] dark:text-[#D6CFC5]"
                  >
                    {scriptDisplay === 'tibetan' && tibetan ? (
                      <span className="font-tibetan not-italic text-[16px]">{tibetan}</span>
                    ) : (
                      tok.value
                    )}
                  </span>
                );
              }

              return (
                <button
                  key={tIdx}
                  type="button"
                  onClick={() => onSelectTerm(info.wylie)}
                  title={`Look up ${info.wylie}${tibetan ? ` (${tibetan})` : ''}`}
                  className="inline items-baseline underline decoration-[#8B261D]/40 dark:decoration-[#D97062]/45 underline-offset-[3px] text-[#8B261D] dark:text-[#E28376] hover:decoration-[#8B261D] dark:hover:decoration-[#E28376] hover:bg-[#8B261D]/6 dark:hover:bg-[#D97062]/12 rounded-[2px] px-[2px] -mx-[2px] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#8B261D]"
                >
                  {scriptDisplay === 'tibetan' && tibetan ? (
                    <span className="font-tibetan text-[16px]">{tibetan}</span>
                  ) : scriptDisplay === 'both' && tibetan ? (
                    <>
                      <span className="font-tibetan text-[15.5px]">{tibetan}</span>
                      <span className="text-[13px] opacity-80 ml-1">({info.wylie})</span>
                    </>
                  ) : (
                    <span>{info.wylie}</span>
                  )}
                </button>
              );
            })}
          </p>
        );
      })}
    </div>
  );
}
