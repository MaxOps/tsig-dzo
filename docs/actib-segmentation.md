# Deterministic ACTIB-inspired segmentation

`segmenter=actib` selects a deterministic TypeScript implementation of the published Classical Tibetan segmentation conventions. It is available in both the Express server and Cloudflare Worker.

## What it does

1. Normalizes Tibetan Unicode to Wylie using the existing EWTS converter.
2. Uses the active Tsig Dzöd dictionary headwords (including Verbinator and user-added entries where enabled) as the open-class lexical inventory.
3. Uses dynamic programming to select multi-syllable lexical units, but prevents a candidate from swallowing internal closed-class boundaries such as genitive, agentive, locative, converb, topic, and nominalizer forms.
4. Preserves recognized lexicalized function-word expressions such as `rab tu`, `shin tu`, `de nas`, `gal te`, and `de bzhin du`.
5. Applies deterministic contextual grammar rules and then the existing syntax annotation.

The implementation is intentionally model-free: no Python process, Botok installation, neural weights, external segmentation service, or `ACTIB_URL` binding is required.

## API

```
GET /api/analyze?text=...&dicts=all&segmenter=actib
```

- omitted or `segmenter=dp`: existing dictionary-coverage DP segmenter and grammar layer.
- `segmenter=actib`: dictionary-backed segmentation with published ACTIB/annotation-manual boundary conventions and the extended rule layer.

The response includes `segmenter: "actib"` when this path is selected. If the client omits `segmenter`, Express can default to this path with `ACTIB_SEGMENTER=1`; Workers use the explicit query parameter.

## Lexical data

The ACTIB project publishes annotated corpus material and lexical conventions, but its full corpus lexicon is not bundled as a standalone runtime package in this application. The rule path therefore uses:

- Existing Tsig Dzöd dictionaries and Verbinator data for open-class lexical headwords and verb evidence.
- Closed-class inventories and contextual rules informed by the published Classical Tibetan Annotation Manual Part II and the documented ACTIB/Mitra rule layer.
- The ACTIB lexical categories (pronouns, adverbs, quantifiers, relator nouns, and verb forms) where they are available in the published rule resources.

This keeps lexical matching traceable to the selected dictionary sources instead of silently adding unversioned corpus data. The implementation does not claim to reproduce the complete ACTIB corpus tagger or its original MBT pipeline.

## Implemented rule families

- Lexical-lexeme boundaries: keep dictionary compounds intact while separating grammatical particles and clitics.
- Case particle versus converb: the 13 documented morpheme groups are interpreted using the preceding token's verbal evidence.
- Fused forms: demonstrative plus case endings and fused genitive, agentive, terminative, additive, question, and final particles.
- Pronouns, demonstratives, plural and emphatic markers, quantifiers, focus and topic particles, question/final particles, quotatives, and imperatives.
- Contextual disambiguations: `de` as semi-final only after a d-final form; `su` as terminative after an s-final form; `gyis` before `shig` as the imperative of `bgyid`.
- Negation and verbal nominalizers, relator nouns, special verbs, and adverbial expressions.

Rules record a grammatical function, rule identifier, and confidence on the relevant analysis segment. Final and question particles also receive a sentence-boundary hint. Ambiguous cases remain tentative rather than being treated as certain.

## Sources and attribution

- Faggionato, Christian, Marieke Meelen & Nathan Hill (2023), *Classical Tibetan Annotation Manual Part II: Segmentation & POS tagging*, Zenodo, DOI [10.5281/zenodo.7880130](https://doi.org/10.5281/zenodo.7880130), CC BY 4.0.
- Garrett, Edward & Nathan Hill (2017), *A rule-based Tibetan part-of-speech tagger for the creation of gold-standard training data*, Zenodo, DOI [10.5281/zenodo.574882](https://doi.org/10.5281/zenodo.574882), CC BY 4.0.
- [ACTib: Annotated Corpus of Classical Tibetan](https://github.com/mariekemeelen/actib).
- [dharmamitra/mitra-bo-zh-tagger](https://github.com/dharmamitra/mitra-bo-zh-tagger), used as an implementation reference for the published rule families.

This is an independent TypeScript implementation of selected published conventions. It does not vendor the Mitra model or claim full output equivalence with ACTIB's corpus pipeline.
