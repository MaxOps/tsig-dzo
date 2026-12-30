import {useState} from 'react';
import {ArrowRight, BookOpenText, Download, Trash2} from 'lucide-react';
import type {SavedBookmark, SavedExplanation, SavedPassage, ScriptDisplay} from '../types';
import {formatSourceLabel} from '../lib/textParser';

interface SavedViewProps {
  bookmarks: SavedBookmark[];
  savedExplanations: SavedExplanation[];
  savedPassages: SavedPassage[];
  scriptDisplay: ScriptDisplay;
  onSelectTerm: (wylie: string) => void;
  onOpenExplanation: (item: SavedExplanation) => void;
  onOpenPassage: (item: SavedPassage) => void;
  onRemoveBookmark: (wylie: string) => void;
  onUpdateNote: (wylie: string, note: string) => void;
  onRemoveExplanation: (id: string) => void;
  onUpdateExplanationNote: (id: string, note: string) => void;
  onRemovePassage: (id: string) => void;
  onUpdatePassageNote: (id: string, note: string) => void;
}

function downloadFile(content: string, filename: string, mime: string) {
  const blob = new Blob([content], {type: mime});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function escapeCsvCell(value: string): string {
  const safe = value.replace(/"/g, '""');
  return `"${safe}"`;
}

export function SavedView({
  bookmarks,
  savedExplanations,
  savedPassages,
  scriptDisplay,
  onSelectTerm,
  onOpenExplanation,
  onOpenPassage,
  onRemoveBookmark,
  onUpdateNote,
  onRemoveExplanation,
  onUpdateExplanationNote,
  onRemovePassage,
  onUpdatePassageNote,
}: SavedViewProps) {
  const [filterText, setFilterText] = useState('');
  const q = filterText.trim().toLowerCase();

  const filteredBookmarks = bookmarks.filter((b) => {
    if (!q) return true;
    return (
      b.wylie.toLowerCase().includes(q) ||
      b.tibetan.includes(q) ||
      b.ryPreview.toLowerCase().includes(q) ||
      b.iwPreview.toLowerCase().includes(q) ||
      (b.e84Preview || '').toLowerCase().includes(q) ||
      (b.tcmPreview || '').includes(q) ||
      (b.verbPreview || '').toLowerCase().includes(q) ||
      b.note.toLowerCase().includes(q)
    );
  });

  const filteredExplanations = savedExplanations.filter((ex) => {
    if (!q) return true;
    return (
      ex.wylie.toLowerCase().includes(q) ||
      ex.tibetan.includes(q) ||
      ex.translation.toLowerCase().includes(q) ||
      ex.explanation.toLowerCase().includes(q) ||
      ex.note.toLowerCase().includes(q)
    );
  });

  const filteredPassages = savedPassages.filter((p) => {
    if (!q) return true;
    return (
      p.original.toLowerCase().includes(q) ||
      p.wylie.toLowerCase().includes(q) ||
      p.tibetan.includes(q) ||
      p.note.toLowerCase().includes(q)
    );
  });

  const totalSaved = bookmarks.length + savedExplanations.length + savedPassages.length;

  const handleExportCsv = () => {
    const header = [
      'Type',
      'Tibetan',
      'Wylie',
      'Sources',
      'Rangjung Yeshe / Translation',
      'Ives Waldo / Explanation',
      '84000',
      'Tshig Mdzod Chen Mo',
      'Notes',
    ].join(',');
    const termRows = bookmarks.map((b) =>
      [
        escapeCsvCell('entry'),
        escapeCsvCell(b.tibetan),
        escapeCsvCell(b.wylie),
        escapeCsvCell(
          formatSourceLabel(
            b.inRy,
            b.inIw,
            Boolean(b.in84000),
            Boolean(b.inTcm),
            Boolean(b.inDm),
            Boolean(b.inVerb)
          )
        ),
        escapeCsvCell(b.ryPreview),
        escapeCsvCell(b.iwPreview),
        escapeCsvCell(b.e84Preview || ''),
        escapeCsvCell(b.tcmPreview || b.dmPreview || ''),
        escapeCsvCell(b.note),
      ].join(',')
    );
    const explainRows = savedExplanations.map((ex) =>
      [
        escapeCsvCell('explained'),
        escapeCsvCell(ex.tibetan),
        escapeCsvCell(ex.wylie),
        escapeCsvCell('Dharmamitra'),
        escapeCsvCell(ex.translation),
        escapeCsvCell(ex.explanation.replace(/\s+/g, ' ').trim()),
        escapeCsvCell(''),
        escapeCsvCell(''),
        escapeCsvCell(ex.note),
      ].join(',')
    );
    const passageRows = savedPassages.map((p) =>
      [
        escapeCsvCell('passage'),
        escapeCsvCell(p.tibetan),
        escapeCsvCell(p.wylie),
        escapeCsvCell(p.segmenter === 'actib' ? 'ACTIB-inspired' : 'Dictionary DP'),
        escapeCsvCell(`${p.matchedCount}/${p.segmentCount} segments matched`),
        escapeCsvCell(''),
        escapeCsvCell(''),
        escapeCsvCell(''),
        escapeCsvCell(p.note),
      ].join(',')
    );
    downloadFile(
      [header, ...passageRows, ...termRows, ...explainRows].join('\n'),
      'tsig-dzod-glossary.csv',
      'text/csv;charset=utf-8'
    );
  };

  const handleExportMarkdown = () => {
    const sections: string[] = ['# Saved Tibetan Glossary', ''];
    if (bookmarks.length > 0) {
      sections.push('## Dictionary Entries', '');
      for (const b of bookmarks) {
        sections.push(`### ${b.tibetan} (${b.wylie})`);
        sections.push(
          `Sources: ${formatSourceLabel(
            b.inRy,
            b.inIw,
            Boolean(b.in84000),
            Boolean(b.inTcm),
            Boolean(b.inDm),
            Boolean(b.inVerb)
          )}`
        );
        if (b.ryPreview) sections.push(`- **Rangjung Yeshe:** ${b.ryPreview}`);
        if (b.iwPreview) sections.push(`- **Ives Waldo:** ${b.iwPreview}`);
        if (b.e84Preview) sections.push(`- **84000:** ${b.e84Preview}`);
        if (b.tcmPreview) sections.push(`- **Tshig Mdzod Chen Mo:** ${b.tcmPreview}`);
        if (b.verbPreview) sections.push(`- **Verbinator:** ${b.verbPreview}`);
        if (b.dmPreview) sections.push(`- **Dharmamitra:** ${b.dmPreview}`);
        if (b.note) sections.push(`- **Notes:** ${b.note}`);
        sections.push('');
      }
    }
    if (savedExplanations.length > 0) {
      sections.push('## English Explained Passages', '');
      for (const ex of savedExplanations) {
        sections.push(`### ${ex.tibetan}${ex.wylie ? ` (${ex.wylie})` : ''}`);
        sections.push(`**Translation:** ${ex.translation}`);
        if (ex.explanation) sections.push('', ex.explanation);
        if (ex.note) sections.push('', `- **Notes:** ${ex.note}`);
        sections.push('');
      }
    }
    if (savedPassages.length > 0) {
      sections.push('## Saved Passages', '');
      for (const p of savedPassages) {
        sections.push(`### ${p.tibetan || p.original}`);
        if (p.wylie) sections.push(`Wylie: ${p.wylie}`);
        sections.push(
          `Segmentation: ${p.segmenter === 'actib' ? 'ACTIB-inspired' : 'Dictionary DP'} (${p.matchedCount}/${p.segmentCount} matched)`
        );
        if (p.note) sections.push(`- **Notes:** ${p.note}`);
        sections.push('');
      }
    }
    const cleaned = sections.filter((line, i, arr) => !(line === '' && arr[i - 1] === ''));
    downloadFile(cleaned.join('\n'), 'tsig-dzod-glossary.md', 'text/markdown;charset=utf-8');
  };

  return (
    <div className="max-w-5xl mx-auto px-6 py-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-stone-200 dark:border-stone-800">
        <div>
          <p className="text-xs tracking-wide text-[#6E655D] dark:text-[#A8A095] mb-2">
            Local study glossary
          </p>
          <h1 className="font-display text-[clamp(2rem,3.5vw,2.75rem)] leading-[1.15] text-[#1C1917] dark:text-[#F2EFE9]">
            Saved entries
          </h1>
          <p className="text-xs text-[#6E655D] dark:text-[#A8A095] mt-1.5 tabular-nums">
            {bookmarks.length} {bookmarks.length === 1 ? 'term' : 'terms'}
            {savedPassages.length > 0 && (
              <>
                {' · '}
                {savedPassages.length} {savedPassages.length === 1 ? 'passage' : 'passages'}
              </>
            )}
            {savedExplanations.length > 0 && (
              <>
                {' · '}
                {savedExplanations.length}{' '}
                {savedExplanations.length === 1 ? 'explained passage' : 'explained passages'}
              </>
            )}{' '}
            stored in this browser
          </p>
        </div>

        {totalSaved > 0 && (
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-stone-200 dark:border-stone-800 rounded hover:border-stone-400 dark:hover:border-stone-600 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </button>
            <button
              type="button"
              onClick={handleExportMarkdown}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-stone-200 dark:border-stone-800 rounded hover:border-stone-400 dark:hover:border-stone-600 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export Markdown</span>
            </button>
          </div>
        )}
      </div>

      {totalSaved === 0 ? (
        <div className="py-16 max-w-md">
          <p className="text-sm text-[#44403C] dark:text-[#C8C0B4] leading-relaxed">
            No saved items yet. Click <strong>Save</strong> on any Rangjung Yeshe, Ives Waldo,
            84000, Tshig Mdzod Chen Mo, or Verbinator entry—or click <strong>Save passage</strong>{' '}
            or save an <strong>English Explained</strong> passage in the Phrase Reader—to keep it
            here with your personal notes.
          </p>
        </div>
      ) : (
        <>
          <div className="py-4">
            <input
              type="text"
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              placeholder="Filter saved terms, passages, or notes…"
              className="px-3 py-2 text-sm bg-white dark:bg-[#1B1815] border border-stone-200 dark:border-stone-800 rounded text-[#1C1917] dark:text-[#F2EFE9] placeholder:text-stone-400 focus:outline-none focus:border-[#8B261D] dark:focus:border-[#D97062] w-full sm:w-80"
            />
          </div>

          {filteredPassages.length > 0 && (
            <section className="mb-10">
              <div className="flex items-center gap-2 text-xs font-medium tracking-wide text-[#6E655D] dark:text-[#A8A095] pb-2.5 border-b border-stone-200 dark:border-stone-800">
                <BookOpenText className="w-3.5 h-3.5 text-[#2F5D50] dark:text-[#7EB8A6]" />
                <span>Saved passages</span>
              </div>
              <div className="divide-y divide-stone-200 dark:divide-stone-800">
                {filteredPassages.map((p) => (
                  <div key={p.id} className="py-6 grid grid-cols-1 md:grid-cols-12 gap-5">
                    <div className="md:col-span-5">
                      <button
                        type="button"
                        onClick={() => onOpenPassage(p)}
                        className="text-left group cursor-pointer"
                      >
                        {scriptDisplay !== 'wylie' && p.tibetan && (
                          <div className="font-tibetan text-xl leading-relaxed text-[#1C1917] dark:text-[#F2EFE9] group-hover:text-[#8B261D] dark:group-hover:text-[#E28376] transition-colors">
                            {p.tibetan}
                          </div>
                        )}
                        {scriptDisplay !== 'tibetan' && p.wylie && (
                          <div className="text-sm text-[#44403C] dark:text-[#D6CFC5] mt-0.5 group-hover:text-[#8B261D] dark:group-hover:text-[#E28376] transition-colors">
                            {p.wylie}
                          </div>
                        )}
                      </button>
                      <p className="text-xs text-[#6E655D] dark:text-[#A8A095] mt-1.5 tabular-nums">
                        {p.segmenter === 'actib' ? 'ACTIB-inspired' : 'Dictionary DP'} ·{' '}
                        {p.matchedCount} of {p.segmentCount} matched
                      </p>
                      <div className="flex flex-wrap items-center gap-4 mt-3 text-xs">
                        <button
                          type="button"
                          onClick={() => onOpenPassage(p)}
                          className="inline-flex items-center gap-1 text-[#8B261D] dark:text-[#E28376] hover:underline cursor-pointer"
                        >
                          <span>Open in Phrase Reader</span>
                          <ArrowRight className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onRemovePassage(p.id)}
                          className="inline-flex items-center gap-1 text-[#6E655D] dark:text-[#A8A095] hover:text-[#8B261D] dark:hover:text-[#E28376] cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>Remove</span>
                        </button>
                      </div>
                    </div>

                    <div className="md:col-span-7 flex flex-col justify-center">
                      <textarea
                        value={p.note}
                        onChange={(e) => onUpdatePassageNote(p.id, e.target.value)}
                        rows={2}
                        placeholder="Add personal reading notes for this passage…"
                        className="w-full text-xs bg-[#F2EFE9]/60 dark:bg-[#1B1815] border border-stone-200 dark:border-stone-800 rounded px-3 py-2 text-[#292524] dark:text-[#E7E2D9] placeholder:text-stone-400 focus:outline-none focus:border-[#8B261D] dark:focus:border-[#D97062]"
                      />
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {filteredExplanations.length > 0 && (
            <section className="mb-10">
              <div className="flex items-center gap-2 text-xs font-medium tracking-wide text-[#6E655D] dark:text-[#A8A095] pb-2.5 border-b border-stone-200 dark:border-stone-800">
                <BookOpenText className="w-3.5 h-3.5 text-[#8B261D] dark:text-[#E28376]" />
                <span>English Explained passages</span>
              </div>
              <div className="divide-y divide-stone-200 dark:divide-stone-800">
                {filteredExplanations.map((ex) => (
                  <div key={ex.id} className="py-6 grid grid-cols-1 md:grid-cols-12 gap-5">
                    <div className="md:col-span-4">
                      <button
                        type="button"
                        onClick={() => onOpenExplanation(ex)}
                        className="text-left group cursor-pointer"
                      >
                        {scriptDisplay !== 'wylie' && ex.tibetan && (
                          <div className="font-tibetan text-xl leading-relaxed text-[#1C1917] dark:text-[#F2EFE9] group-hover:text-[#8B261D] dark:group-hover:text-[#E28376] transition-colors">
                            {ex.tibetan}
                          </div>
                        )}
                        {scriptDisplay !== 'tibetan' && ex.wylie && (
                          <div className="text-sm text-[#44403C] dark:text-[#D6CFC5] mt-0.5 group-hover:text-[#8B261D] dark:group-hover:text-[#E28376] transition-colors">
                            {ex.wylie}
                          </div>
                        )}
                      </button>
                      <p className="text-xs text-[#6E655D] dark:text-[#A8A095] mt-1.5">
                        via Dharmamitra
                      </p>
                      <div className="flex flex-wrap items-center gap-4 mt-3 text-xs">
                        <button
                          type="button"
                          onClick={() => onOpenExplanation(ex)}
                          className="inline-flex items-center gap-1 text-[#8B261D] dark:text-[#E28376] hover:underline cursor-pointer"
                        >
                          <span>Open in Phrase Reader</span>
                          <ArrowRight className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onRemoveExplanation(ex.id)}
                          className="inline-flex items-center gap-1 text-[#6E655D] dark:text-[#A8A095] hover:text-[#8B261D] dark:hover:text-[#E28376] cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>Remove</span>
                        </button>
                      </div>
                    </div>

                    <div className="md:col-span-8 space-y-3">
                      <p className="font-display text-2xl leading-snug text-[#1C1917] dark:text-[#F2EFE9]">
                        {ex.translation}
                      </p>
                      {ex.explanation && (
                        <ul className="list-disc list-outside pl-5 space-y-1.5 marker:text-[#8B261D]/60 dark:marker:text-[#E28376]/60 text-sm text-[#44403C] dark:text-[#D6CFC5] leading-relaxed">
                          {ex.explanation
                            .split('\n')
                            .map((line) => line.trim())
                            .filter(Boolean)
                            .map((line, i) => (
                              <li key={i}>
                                {line
                                  .replace(/^(?:[-*•]|\d+\.)\s+/, '')
                                  .replace(/\*\*([^*]+)\*\*/g, '$1')
                                  .replace(/\*([^*]+)\*/g, '$1')}
                              </li>
                            ))}
                        </ul>
                      )}
                      <textarea
                        value={ex.note}
                        onChange={(e) => onUpdateExplanationNote(ex.id, e.target.value)}
                        rows={2}
                        placeholder="Add personal translation notes…"
                        className="w-full text-xs bg-[#F2EFE9]/60 dark:bg-[#1B1815] border border-stone-200 dark:border-stone-800 rounded px-3 py-2 text-[#292524] dark:text-[#E7E2D9] placeholder:text-stone-400 focus:outline-none focus:border-[#8B261D] dark:focus:border-[#D97062]"
                      />
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {filteredBookmarks.length > 0 && (
            <section>
              {(savedExplanations.length > 0 || savedPassages.length > 0) && (
                <h2 className="text-xs font-medium tracking-wide text-[#6E655D] dark:text-[#A8A095] pb-2.5 border-b border-stone-200 dark:border-stone-800">
                  Dictionary entries
                </h2>
              )}
              <div className="divide-y divide-stone-200 dark:divide-stone-800 border-t border-stone-200 dark:border-stone-800">
                {filteredBookmarks.map((item) => (
                  <div key={item.wylie} className="py-6 grid grid-cols-1 md:grid-cols-12 gap-5">
                    <div className="md:col-span-4">
                      <button
                        type="button"
                        onClick={() => onSelectTerm(item.wylie)}
                        className="text-left group cursor-pointer"
                      >
                        {scriptDisplay !== 'wylie' && item.tibetan && (
                          <div className="font-tibetan text-2xl text-[#1C1917] dark:text-[#F2EFE9] group-hover:text-[#8B261D] dark:group-hover:text-[#E28376] transition-colors">
                            {item.tibetan}
                          </div>
                        )}
                        <div className="font-display text-xl text-[#44403C] dark:text-[#D6CFC5] group-hover:text-[#8B261D] dark:group-hover:text-[#E28376] transition-colors">
                          {item.wylie}
                        </div>
                      </button>
                      <p className="text-xs text-[#6E655D] dark:text-[#A8A095] mt-1">
                        {formatSourceLabel(
                          item.inRy,
                          item.inIw,
                          Boolean(item.in84000),
                          Boolean(item.inTcm),
                          Boolean(item.inDm),
                          Boolean(item.inVerb)
                        )}
                      </p>
                      <div className="flex items-center gap-4 mt-3 text-xs">
                        <button
                          type="button"
                          onClick={() => onSelectTerm(item.wylie)}
                          className="inline-flex items-center gap-1 text-[#8B261D] dark:text-[#E28376] hover:underline cursor-pointer"
                        >
                          <span>Open entry</span>
                          <ArrowRight className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onRemoveBookmark(item.wylie)}
                          className="inline-flex items-center gap-1 text-[#6E655D] dark:text-[#A8A095] hover:text-[#8B261D] dark:hover:text-[#E28376] cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>Remove</span>
                        </button>
                      </div>
                    </div>

                    <div className="md:col-span-8 space-y-3">
                      {item.ryPreview && (
                        <p className="text-sm text-[#292524] dark:text-[#E7E2D9] leading-relaxed">
                          <span className="text-xs font-medium text-[#8B261D] dark:text-[#E28376] mr-2">
                            RY
                          </span>
                          {item.ryPreview}
                        </p>
                      )}
                      {item.iwPreview && (
                        <p className="text-sm text-[#292524] dark:text-[#E7E2D9] leading-relaxed">
                          <span className="text-xs font-medium text-[#6E655D] dark:text-[#A8A095] mr-2">
                            IW
                          </span>
                          {item.iwPreview}
                        </p>
                      )}
                      {item.e84Preview && (
                        <p className="text-sm text-[#292524] dark:text-[#E7E2D9] leading-relaxed">
                          <span className="text-xs font-medium text-[#1E3A5F] dark:text-[#93B5E1] mr-2">
                            84000
                          </span>
                          {item.e84Preview}
                        </p>
                      )}
                      {item.tcmPreview && (
                        <p className="text-sm text-[#292524] dark:text-[#E7E2D9] leading-relaxed">
                          <span className="text-xs font-medium text-[#7C4A03] dark:text-[#E5B567] mr-2">
                            TCM
                          </span>
                          <span className="font-tibetan text-[16px] leading-[1.8]">
                            {item.tcmPreview}
                          </span>
                        </p>
                      )}
                      {item.verbPreview && (
                        <p className="text-sm text-[#292524] dark:text-[#E7E2D9] leading-relaxed">
                          <span className="text-xs font-medium text-[#5B3E6B] dark:text-[#C9A7DB] mr-2">
                            VN
                          </span>
                          {item.verbPreview}
                        </p>
                      )}
                      <textarea
                        value={item.note}
                        onChange={(e) => onUpdateNote(item.wylie, e.target.value)}
                        rows={2}
                        placeholder="Add personal translation notes…"
                        className="w-full text-xs bg-[#F2EFE9]/60 dark:bg-[#1B1815] border border-stone-200 dark:border-stone-800 rounded px-3 py-2 text-[#292524] dark:text-[#E7E2D9] placeholder:text-stone-400 focus:outline-none focus:border-[#8B261D] dark:focus:border-[#D97062]"
                      />
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
