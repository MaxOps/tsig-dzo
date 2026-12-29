import type {LexiconMeta} from '../types';

interface SourcesViewProps {
  meta: LexiconMeta | null;
}

export function SourcesView({meta}: SourcesViewProps) {
  return (
    <div className="max-w-5xl mx-auto px-6 py-8">
      <div className="max-w-2xl mb-8">
        <p className="text-xs tracking-wide text-[#6E655D] dark:text-[#A8A095] mb-2">
          Lexicon scope &amp; attribution
        </p>
        <h1 className="font-display text-[clamp(2rem,3.5vw,3rem)] leading-[1.12] text-[#1C1917] dark:text-[#F2EFE9] text-balance">
          Rangjung Yeshe, Ives Waldo, 84000, Tshig Mdzod Chen Mo, and Verbinator
        </h1>
        <p className="text-[15px] text-[#57534E] dark:text-[#A8A095] mt-3 leading-relaxed">
          This workspace unites four core Tibetan Buddhist lexicons—three Tibetan–English
          glossaries alongside the monolingual Tibetan <em>Bod rgya tshig mdzod chen mo</em>{' '}
          rendered directly in Tibetan script—together with Nathan Hill&apos;s{' '}
          <em>Verbinator</em> verb dictionary for stems, transitivity, volition, and syntactic
          frames.
        </p>
      </div>

      {/* Real Exact Corpus Figures */}
      {meta && (
        <section className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-6 py-6 border-y border-stone-200 dark:border-stone-800 mb-10">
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
            <div className="font-display text-3xl font-medium text-[#1E3A5F] dark:text-[#93B5E1] tabular-nums">
              {meta.e84Headwords.toLocaleString()}
            </div>
            <div className="text-xs text-[#6E655D] dark:text-[#A8A095] mt-1">
              84000 headwords
            </div>
          </div>
          <div>
            <div className="font-display text-3xl font-medium text-[#7C4A03] dark:text-[#E5B567] tabular-nums">
              {meta.tcmHeadwords.toLocaleString()}
            </div>
            <div className="text-xs text-[#6E655D] dark:text-[#A8A095] mt-1">
              Tshig Mdzod Chen Mo
            </div>
          </div>
          <div>
            <div className="font-display text-3xl font-medium text-[#5B3E6B] dark:text-[#C9A7DB] tabular-nums">
              {(meta.verbHeadwords ?? 0).toLocaleString()}
            </div>
            <div className="text-xs text-[#6E655D] dark:text-[#A8A095] mt-1">
              Verbinator verbs
            </div>
          </div>
          <div>
            <div className="font-display text-3xl font-medium text-[#1C1917] dark:text-[#F2EFE9] tabular-nums">
              {meta.sharedHeadwords.toLocaleString()}
            </div>
            <div className="text-xs text-[#6E655D] dark:text-[#A8A095] mt-1">
              Shared in all 4
            </div>
          </div>
        </section>
      )}

      {/* Lexicon Descriptions */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-9 mb-12">
        <section>
          <h2 className="font-display text-2xl font-semibold text-[#8B261D] dark:text-[#E28376] pb-2 border-b border-[#8B261D]/25 dark:border-[#D97062]/30 mb-4">
            Rangjung Yeshe
          </h2>
          <p className="text-sm leading-relaxed text-[#292524] dark:text-[#E7E2D9] mb-3">
            Compiled and edited by Erik Pema Kunsang and contributors at Rangjung Yeshe
            Publications and the Tsadra Foundation, emphasizing clear Dharma translation
            equivalents across Nyingma, Kagyu, and classical literature.
          </p>
          <p className="text-xs text-[#6E655D] dark:text-[#A8A095] tabular-nums">
            02-RangjungYeshe ·{' '}
            {meta ? `${meta.ryHeadwords.toLocaleString()} headwords` : ''}
          </p>
        </section>

        <section>
          <h2 className="font-display text-2xl font-semibold text-[#1C1917] dark:text-[#F2EFE9] pb-2 border-b border-stone-300 dark:border-stone-700 mb-4">
            Ives Waldo
          </h2>
          <p className="text-sm leading-relaxed text-[#292524] dark:text-[#E7E2D9] mb-3">
            Ives Waldo&apos;s comprehensive glossary compilation draws widely on both classical
            Buddhist terminology and modern Tibetan usage, incorporating Tibetan-language glosses,
            cross-references, and layered editorial notes.
          </p>
          <p className="text-xs text-[#6E655D] dark:text-[#A8A095] tabular-nums">
            08-IvesWaldo ·{' '}
            {meta ? `${meta.iwHeadwords.toLocaleString()} headwords` : ''}
          </p>
        </section>

        <section>
          <h2 className="font-display text-2xl font-semibold text-[#1E3A5F] dark:text-[#93B5E1] pb-2 border-b border-[#1E3A5F]/25 dark:border-[#93B5E1]/30 mb-4">
            84000 Glossary
          </h2>
          <p className="text-sm leading-relaxed text-[#292524] dark:text-[#E7E2D9] mb-3">
            From the 84000: Translating the Words of the Buddha project, combining standardized
            glossary equivalents, scholarly definitions, Sanskrit reconstructions, synonym sets,
            and direct links to 84000 authority entries.
          </p>
          <p className="text-xs text-[#6E655D] dark:text-[#A8A095] tabular-nums leading-relaxed">
            {meta
              ? `${meta.e84DefEntries.toLocaleString()} definitions · ${meta.e84SktEntries.toLocaleString()} Sanskrit · ${meta.e84SynEntries.toLocaleString()} synonym entries`
              : '43-84000Dict · 44-84000Definitions · 45-84000Synonyms · 46-84000Skt'}
          </p>
        </section>

        <section>
          <h2 className="font-display text-2xl font-semibold text-[#7C4A03] dark:text-[#E5B567] pb-2 border-b border-[#7C4A03]/25 dark:border-[#E5B567]/30 mb-4">
            Tshig Mdzod Chen Mo
            <span className="font-tibetan text-base font-normal opacity-85 ml-2.5">
              ཚིག་མཛོད་ཆེན་མོ།
            </span>
          </h2>
          <p className="text-sm leading-relaxed text-[#292524] dark:text-[#E7E2D9] mb-3">
            The Tibetan-language definitions from the landmark <em>Bod rgya tshig mdzod chen mo</em>{' '}
            (Great Tibetan–Chinese Dictionary), edited by Zhang Yisun and scholars in Lhasa and
            Beijing. Entries are converted from EWTS Wylie into Tibetan Unicode script for direct
            reading alongside English glossaries.
          </p>
          <p className="text-xs text-[#6E655D] dark:text-[#A8A095] tabular-nums">
            25-tshig-mdzod-chen-mo-Tib ·{' '}
            {meta ? `${meta.tcmHeadwords.toLocaleString()} headwords` : ''}
          </p>
        </section>

        <section className="md:col-span-2">
          <h2 className="font-display text-2xl font-semibold text-[#5B3E6B] dark:text-[#C9A7DB] pb-2 border-b border-[#5B3E6B]/25 dark:border-[#C9A7DB]/30 mb-4">
            Verbinator
          </h2>
          <p className="text-sm leading-relaxed text-[#292524] dark:text-[#E7E2D9] mb-3">
            Nathan Hill&apos;s Tibetan Verb Dictionary, compiling comparative verb stems
            (present, past, future, imperative), transitivity and volition classifications, and
            syntactic argument frames (such as <span className="font-mono-ref text-xs">[Erg. Abs.]</span>)
            from classical grammatical sources. Used across the Phrase Reader to resolve inflected
            stems back to their headword and sharpen syntax hints.
          </p>
          <p className="text-xs text-[#6E655D] dark:text-[#A8A095] tabular-nums">
            26-Verbinator ·{' '}
            {meta?.verbEntries
              ? `${meta.verbEntries.toLocaleString()} entries · ${(meta.verbHeadwords ?? 0).toLocaleString()} headwords`
              : 'Tibetan verb stems & syntax frames'}
          </p>
        </section>
      </div>

      {/* Segmentation & Grammar Attribution */}
      <section className="mb-12 pt-8 border-t border-stone-200 dark:border-stone-800">
        <h2 className="font-display text-2xl font-semibold text-[#1C1917] dark:text-[#F2EFE9] mb-3">
          Segmentation &amp; grammatical annotation
        </h2>
        <p className="text-sm leading-relaxed text-[#44403C] dark:text-[#C8C0B4] mb-3">
          The rule-based Tibetan segmentation and grammatical analysis in Phrase Reader is
          informed by the ACTIB (Automatic Classical Tibetan) project, including its published
          annotation conventions and corpus resources. Credit and thanks to Marieke Meelen and
          the ACTIB contributors for making this work and its research materials available.
        </p>
        <p className="text-sm leading-relaxed text-[#44403C] dark:text-[#C8C0B4] mb-3">
          <a
            href="https://github.com/mariekemeelen/actib"
            target="_blank"
            rel="noopener noreferrer"
            className="underline underline-offset-2 decoration-stone-400 hover:text-[#1C1917] dark:hover:text-[#F2EFE9]"
          >
            ACTIB project repository
          </a>
        </p>
        <p className="text-xs leading-relaxed text-[#6E655D] dark:text-[#A8A095]">
          Tsig Dzöd&apos;s ACTIB-inspired rule layer is an independent implementation of selected
          published conventions. It does not reproduce the complete ACTIB pipeline or include
          the full annotated corpus as a runtime dataset.
        </p>
      </section>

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
              <dt className="font-mono-ref text-xs text-[#1E3A5F] dark:text-[#93B5E1] w-24 shrink-0 pt-0.5">
                84000
              </dt>
              <dd className="text-[#44403C] dark:text-[#C8C0B4]">
                Tagged by authority type (<em>term</em>, <em>person</em>, <em>place</em>,{' '}
                <em>text</em>) with Sanskrit equivalents and direct authority links where provided.
              </dd>
            </div>
            <div className="flex gap-4">
              <dt className="font-mono-ref text-xs text-[#7C4A03] dark:text-[#E5B567] w-24 shrink-0 pt-0.5">
                TCM
              </dt>
              <dd className="text-[#44403C] dark:text-[#C8C0B4]">
                Monolingual Tibetan definitions from <em>Bod rgya tshig mdzod chen mo</em>,
                converted into Tibetan script and indexed by Tibetan/Wylie headword.
              </dd>
            </div>
            <div className="flex gap-4">
              <dt className="font-mono-ref text-xs text-[#5B3E6B] dark:text-[#C9A7DB] w-24 shrink-0 pt-0.5">
                VN
              </dt>
              <dd className="text-[#44403C] dark:text-[#C8C0B4]">
                Verbinator verb paradigms (Present, Past, Future, Imperative), transitivity,
                volition, and syntactic case frames from Nathan Hill&apos;s verb lexicon.
              </dd>
            </div>
            <div className="flex gap-4">
              <dt className="font-mono-ref text-xs text-[#2F5D50] dark:text-[#7EB8A6] w-24 shrink-0 pt-0.5">
                DM
              </dt>
              <dd className="text-[#44403C] dark:text-[#C8C0B4]">
                Saved Dharmamitra definitions for words or compounds not found in any of the four
                built-in lexicons
                {meta?.dmHeadwords
                  ? ` (${meta.dmHeadwords.toLocaleString()} saved)`
                  : ''}
                .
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
            Additional lexicons—such as Hopkins, Jim Valby, Dan Martin, or Mahāvyutpatti—can be
            layered into the same unified index whenever you are ready to expand further.
          </p>
        </div>
      </section>
    </div>
  );
}
