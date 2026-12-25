import type {CrossRefInfo, ScriptDisplay} from '../types';
import {tokenizeDefinition} from '../lib/textParser';

interface RichDefinitionProps {
  text: string;
  crossRefs: Record<string, CrossRefInfo>;
  scriptDisplay: ScriptDisplay;
  onSelectTerm: (wylie: string) => void;
}

export function RichDefinition({
  text,
  crossRefs,
  scriptDisplay,
  onSelectTerm,
}: RichDefinitionProps) {
  const paragraphs = text.split('\n').filter((p) => p.trim().length > 0);

  return (
    <div className="space-y-2.5 text-[15px] leading-[1.72] text-[#292524] dark:text-[#E7E2D9]">
      {paragraphs.map((paragraph, pIdx) => {
        const tokens = tokenizeDefinition(paragraph);
        return (
          <p key={pIdx} className="max-w-[70ch] break-words">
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
