import type {LexiconMeta} from '../types';

interface SourcesViewProps {
  meta: LexiconMeta | null;
}

const ARCHIVE_IMAGE = '/src/assets/images/tibetan_pecha_archive_1798213571238.jpg';

export function SourcesView({meta}: SourcesViewProps) {
  return (
    <div className="max-w-5xl mx-auto px-6 py-8">
      <div className="max-w-2xl mb-8">
        <p className="text-xs tracking-wide text-[#6E655D] dark:text-[#A8A095] mb-2">
          Lexicon scope &amp; attribution
        </p>
        <h1 className="font-display text-[clamp(2rem,3.5vw,3rem)] leading-[1.12] text-[#1C1917] dark:text-[#F2EFE9] text-balance">
          Focused on Rangjung Yeshe and Ives Waldo
        </h1>
        <p className="text-[15px] text-[#57534E] dark:text-[#A8A095] mt-3 leading-relaxed">
          This workspace deliberately begins with two foundational Tibetan-English Dharma
          lexicons, loaded directly from their complete pipe-delimited source editions so
          searches and cross-references resolve immediately against every authentic entry.
        </p>
      </div>

      {/* Archival Photography */}
      <figure className="mb-10">
        <div className="relative overflow-hidden rounded-md bg-stone-200 dark:bg-stone-900 aspect-[16/9]">
          <img
            src={ARCHIVE_IMAGE}
            alt="Antique hand-carved Tibetan wooden pecha printing blocks beside handmade daphne paper folios on a scholar's walnut desk"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
        </div>
        <figcaption className="text-xs font-display italic text-[#6E655D] dark:text-[#A8A095] mt-2.5">
          Fig. 1 — Woodblock printing blocks and unbound daphne paper folios in the traditional
          pecha format.
        </figcaption>
      </figure>

      {/* Real Exact Corpus Figures */}
      {meta && (
        <section className="grid grid-cols-2 md:grid-cols-4 gap-6 py-6 border-y border-stone-200 dark:border-stone-800 mb-10">
          <div>
            <div className="font-display text-3xl font-medium text-[#1C1917] dark:text-[#F2EFE9] tabular-nums">
              {meta.totalHeadwords.toLocaleString()}
            </div>
            <div className="text-xs text-[#6E655D] dark:text-[#A8A095] mt-1">
              Unique headwords
            </div>
          </div>
          <div>
            <div className="font-display text-3xl font-medium text-[#8B261D] dark:text-[#E28376] tabular-nums">
              {meta.ryEntries.toLocaleString()}
            </div>
            <div className="text-xs text-[#6E655D] dark:text-[#A8A095] mt-1">
              Rangjung Yeshe entries
            </div>
          </div>
          <div>
            <div className="font-display text-3xl font-medium text-[#1C1917] dark:text-[#F2EFE9] tabular-nums">
              {meta.iwEntries.toLocaleString()}
            </div>
            <div className="text-xs text-[#6E655D] dark:text-[#A8A095] mt-1">
              Ives Waldo entries
            </div>
          </div>
          <div>
            <div className="font-display text-3xl font-medium text-[#1C1917] dark:text-[#F2EFE9] tabular-nums">
              {meta.sharedHeadwords.toLocaleString()}
            </div>
            <div className="text-xs text-[#6E655D] dark:text-[#A8A095] mt-1">
              Shared in both lexicons
            </div>
          </div>
        </section>
      )}

      {/* Lexicon Descriptions */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-10 mb-12">
        <section>
          <h2 className="font-display text-2xl font-semibold text-[#8B261D] dark:text-[#E28376] pb-2 border-b border-[#8B261D]/25 dark:border-[#D97062]/30 mb-4">
            Rangjung Yeshe Dictionary
          </h2>
          <p className="text-sm leading-relaxed text-[#292524] dark:text-[#E7E2D9] mb-3">
            The <em>Rangjung Yeshe Tibetan-English Dharma Dictionary</em>, compiled and edited by
            Erik Pema Kunsang and contributors at Rangjung Yeshe Publications and the Tsadra
            Foundation, emphasizes clear translation equivalents used across Nyingma, Kagyu, and
            classical Mahayana/Vajrayana literature.
          </p>
          <p className="text-xs text-[#6E655D] dark:text-[#A8A095] tabular-nums">
            Source file: 02-RangjungYeshe ·{' '}
            {meta ? `${meta.ryHeadwords.toLocaleString()} headwords` : ''}
            {meta ? ` (${meta.ryOnlyHeadwords.toLocaleString()} exclusive to RY)` : ''}
          </p>
        </section>

        <section>
          <h2 className="font-display text-2xl font-semibold text-[#1C1917] dark:text-[#F2EFE9] pb-2 border-b border-stone-300 dark:border-stone-700 mb-4">
            Ives Waldo Dictionary
          </h2>
          <p className="text-sm leading-relaxed text-[#292524] dark:text-[#E7E2D9] mb-3">
            Ives Waldo&apos;s comprehensive glossary compilation draws widely on both classical
            Buddhist terminology and modern Tibetan usage, incorporating Tibetan-language glosses,
            cross-references, and layered editorial notes.
          </p>
          <p className="text-xs text-[#6E655D] dark:text-[#A8A095] tabular-nums">
            Source file: 08-IvesWaldo ·{' '}
            {meta ? `${meta.iwHeadwords.toLocaleString()} headwords` : ''}
            {meta ? ` (${meta.iwOnlyHeadwords.toLocaleString()} exclusive to IW)` : ''}
          </p>
        </section>
      </div>

      {/* Notation Guide & Open Source Credit */}
      <section className="pt-8 border-t border-stone-200 dark:border-stone-800 grid grid-cols-1 md:grid-cols-2 gap-10">
        <div>
          <h3 className="font-display text-xl text-[#1C1917] dark:text-[#F2EFE9] mb-3">
            Reading notation
          </h3>
          <dl className="space-y-3 text-sm">
            <div className="flex gap-4">
              <dt className="font-mono-ref text-xs text-[#8B261D] dark:text-[#E28376] w-24 shrink-0 pt-0.5">
                &#123;wylie&#125;
              </dt>
              <dd className="text-[#44403C] dark:text-[#C8C0B4]">
                Inline cross-references rendered as clickable links in Tibetan script, Wylie, or
                both.
              </dd>
            </div>
            <div className="flex gap-4">
              <dt className="font-mono-ref text-xs text-[#6E655D] dark:text-[#A8A095] w-24 shrink-0 pt-0.5">
                [notes]
              </dt>
              <dd className="text-[#44403C] dark:text-[#C8C0B4]">
                Contextual qualifications, source abbreviations, grammatical notes, or Tibetan
                source definitions.
              </dd>
            </div>
            <div className="flex gap-4">
              <dt className="font-mono-ref text-xs text-[#6E655D] dark:text-[#A8A095] w-24 shrink-0 pt-0.5">
                EWTS
              </dt>
              <dd className="text-[#44403C] dark:text-[#C8C0B4]">
                Extended Wylie Transliteration Scheme used for bidirectional conversion between
                Latin input and Unicode Tibetan script (Uchen).
              </dd>
            </div>
          </dl>
        </div>

        <div>
          <h3 className="font-display text-xl text-[#1C1917] dark:text-[#F2EFE9] mb-3">
            Source compilation &amp; expansion
          </h3>
          <p className="text-sm text-[#44403C] dark:text-[#C8C0B4] leading-relaxed mb-3">
            Raw lexicon files are drawn from Christian Steinert&apos;s open-source Tibetan
            Dictionary repository (<span className="font-mono-ref text-xs">christiansteinert/tibetan-dictionary</span>).
            Copyright of each dictionary remains with its respective authors and editors.
          </p>
          <p className="text-sm text-[#44403C] dark:text-[#C8C0B4] leading-relaxed">
            Additional lexicons—such as 84000, Hopkins, Jim Valby, Dan Martin, Mahāvyutpatti, or
            <em> Bod rgya tshig mdzod chen mo</em>—can be layered into the same unified index
            whenever you are ready to expand beyond these first two sources.
          </p>
        </div>
      </section>
    </div>
  );
}
