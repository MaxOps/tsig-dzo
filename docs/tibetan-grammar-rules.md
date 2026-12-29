# Rule-based Tibetan grammar layer

Tsig Dzöd supports two deterministic analysis paths:

- `dp`: dictionary-coverage dynamic programming followed by the original conservative grammar pass.
- `actib`: dictionary-backed lexical segmentation with explicit closed-class boundaries, followed by the expanded ACTIB-inspired grammar rules.

Both paths run in Express and Cloudflare Workers. Neither downloads model weights, calls an inference API, or requires Python/Botok.

## Processing order

1. Normalize Tibetan Unicode to Wylie with the existing EWTS converter.
2. Collect candidate headwords from the selected dictionary sources and Verbinator.
3. In `actib` mode, enforce published dictionary-lexeme boundaries around grammatical particles and clitics while preserving known lexicalized expressions; the existing DP algorithm still selects open-class compounds.
4. Attach dictionary and Verbinator evidence to each segment.
5. Apply grammatical rules within punctuation-delimited clauses.
6. Run the existing clause syntax annotation.

## Implemented rule families

The expanded rules live in `src/lib/actibRules.ts`.

- **Case particles and converbs:** the 13 morpheme groups in the annotation manual are interpreted according to preceding verbal evidence. After a positively identified verb they receive a converb reading; after nominal material they retain a case-particle reading.
- **Clitics and particles:** topic `ni`, focus/additive forms, quotatives, alternative/question forms, sentence-final particles, and imperative/indefinite forms.
- **Fused forms:** demonstrative plus case endings and fused genitive, agentive, terminative, additive, question, and sentence-final endings.
- **Context-sensitive forms:** `de` is treated as a semi-final connector only after a d-final form; `su` is terminative after an s-final form and otherwise an interrogative pronoun; `gyis` before `shig` is treated as the imperative of `bgyid`.
- **Nominal categories:** personal, reflexive, interrogative, and indefinite pronouns; demonstratives; negation; verbal nominalizers; adverbs; and relator nouns when supported by a preceding genitive or following spatial case.
- **Special verbs:** copulas, existentials, negative existentials, modals, and selected light/special verb forms.

Each rule stores its identifier, grammatical function, and confidence in `grammarAnalysis`. Final and question particles can also set `sentenceBoundaryAfter` with a rule explaining the boundary. Where context is insufficient, the implementation retains a tentative interpretation instead of claiming a definitive parse.

## Lexical evidence

Open-class headwords are not copied from an unversioned ACTIB dump. They are resolved through the application's selected dictionary data and Verbinator. The closed-class inventories and rule descriptions are informed by the ACTIB annotation conventions and published rule resources. The ACTIB repository describes the original corpus pipeline and links to its corpus releases; the full annotated corpus is not bundled in this application.

This is an independent, model-free implementation of selected published conventions, not a complete port of ACTIB's original Botok + syllable-classifier + MBT pipeline and not a claim of equivalent accuracy.

## Research and attribution

- Faggionato, Meelen & Hill (2023), *Classical Tibetan Annotation Manual Part II: Segmentation & POS tagging*, especially the sections on case particles/converbs, clitics, determiners, relator nouns, nominalizers, negation, pronouns, and special verbs. DOI: [10.5281/zenodo.7880130](https://doi.org/10.5281/zenodo.7880130), CC BY 4.0.
- Garrett & Hill (2017), *A rule-based part-of-speech tagger for Classical Tibetan*. DOI: [10.5281/zenodo.574882](https://doi.org/10.5281/zenodo.574882), CC BY 4.0.
- [ACTib](https://github.com/mariekemeelen/actib).
- [Mitra Tibetan tagger](https://github.com/dharmamitra/mitra-bo-zh-tagger), consulted as an implementation reference.

The implementation retains attribution to the source publications and does not vendor model code or weights.
