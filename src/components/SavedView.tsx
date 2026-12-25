import {useState} from 'react';
import {ArrowRight, Download, Trash2} from 'lucide-react';
import type {SavedBookmark, ScriptDisplay} from '../types';
import {formatSourceLabel} from '../lib/textParser';

interface SavedViewProps {
  bookmarks: SavedBookmark[];
  scriptDisplay: ScriptDisplay;
  onSelectTerm: (wylie: string) => void;
  onRemoveBookmark: (wylie: string) => void;
  onUpdateNote: (wylie: string, note: string) => void;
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
  scriptDisplay,
  onSelectTerm,
  onRemoveBookmark,
  onUpdateNote,
}: SavedViewProps) {
  const [filterText, setFilterText] = useState('');

  const filtered = bookmarks.filter((b) => {
    const q = filterText.trim().toLowerCase();
    if (!q) return true;
    return (
      b.wylie.toLowerCase().includes(q) ||
      b.tibetan.includes(q) ||
      b.ryPreview.toLowerCase().includes(q) ||
      b.iwPreview.toLowerCase().includes(q) ||
      (b.e84Preview || '').toLowerCase().includes(q) ||
      b.note.toLowerCase().includes(q)
    );
  });

  const handleExportCsv = () => {
    const header = [
      'Tibetan',
      'Wylie',
      'Sources',
      'Rangjung Yeshe',
      'Ives Waldo',
      '84000',
      'Notes',
    ].join(',');
    const rows = bookmarks.map((b) =>
      [
        escapeCsvCell(b.tibetan),
        escapeCsvCell(b.wylie),
        escapeCsvCell(formatSourceLabel(b.inRy, b.inIw, Boolean(b.in84000))),
        escapeCsvCell(b.ryPreview),
        escapeCsvCell(b.iwPreview),
        escapeCsvCell(b.e84Preview || ''),
        escapeCsvCell(b.note),
      ].join(',')
    );
    downloadFile([header, ...rows].join('\n'), 'tsig-dzod-glossary.csv', 'text/csv;charset=utf-8');
  };

  const handleExportMarkdown = () => {
    const lines = [
      '# Saved Tibetan Glossary',
      '',
      ...bookmarks.flatMap((b) => [
        `## ${b.tibetan} (${b.wylie})`,
        `Sources: ${formatSourceLabel(b.inRy, b.inIw, Boolean(b.in84000))}`,
        b.ryPreview ? `- **Rangjung Yeshe:** ${b.ryPreview}` : '',
        b.iwPreview ? `- **Ives Waldo:** ${b.iwPreview}` : '',
        b.e84Preview ? `- **84000:** ${b.e84Preview}` : '',
        b.note ? `- **Notes:** ${b.note}` : '',
        '',
      ]),
    ].filter((line, i, arr) => !(line === '' && arr[i - 1] === ''));
    downloadFile(lines.join('\n'), 'tsig-dzod-glossary.md', 'text/markdown;charset=utf-8');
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
            {bookmarks.length} {bookmarks.length === 1 ? 'term' : 'terms'} stored in this browser
          </p>
        </div>

        {bookmarks.length > 0 && (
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

      {bookmarks.length === 0 ? (
        <div className="py-16 max-w-md">
          <p className="text-sm text-[#44403C] dark:text-[#C8C0B4] leading-relaxed">
            No saved terms yet. While reading any Rangjung Yeshe or Ives Waldo entry, click Save
            to add it to your personal study glossary and attach translation notes.
          </p>
        </div>
      ) : (
        <>
          <div className="py-4">
            <input
              type="text"
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              placeholder="Filter saved terms or notes…"
              className="px-3 py-2 text-sm bg-white dark:bg-[#1B1815] border border-stone-200 dark:border-stone-800 rounded text-[#1C1917] dark:text-[#F2EFE9] placeholder:text-stone-400 focus:outline-none focus:border-[#8B261D] dark:focus:border-[#D97062] w-full sm:w-80"
            />
          </div>

          <div className="divide-y divide-stone-200 dark:divide-stone-800 border-t border-stone-200 dark:border-stone-800">
            {filtered.map((item) => (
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
                    {formatSourceLabel(item.inRy, item.inIw, Boolean(item.in84000))}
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
        </>
      )}
    </div>
  );
}
