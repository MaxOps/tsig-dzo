# Rule-based Tibetan grammar layer

Tsig Dzöd now applies a deterministic grammatical pass after its existing
lexicon-backed phrase segmentation. It runs in both the Express server and
Cloudflare Worker; it does not download model weights, call an inference API,
or add a Python runtime dependency.

## Processing order

1. Existing DP segmentation selects lexical units using the active dictionaries
   and Verbinator data.
2. `src/lib/tibetanGrammar.ts` assigns conservative part-of-speech candidates
   using Verbinator membership, existing morphology, and small closed-class
   inventories.
3. Contextual rules inspect punctuation-delimited clauses. In the first
   implemented rule, a known verbal segment followed by an ambiguous connector
   such as `nas`, `las`, `na`, `te`, or `zhing` licenses a converb reading.
   The rule records its name and confidence on the segment.
4. Existing syntax annotation runs after the grammatical pass.

The output is additive: `posCandidates` and `grammarAnalysis` are optional
fields on `AnalysisSegment`. Existing Phrase Reader fields and segmentation
remain available. A rule only makes a contextual choice when there is positive
lexical evidence; otherwise the existing morphology is retained.

## Scope and limitations

This is an initial model-free port of the *rule-layer approach*, not a complete
port of Mitra's rule inventory or a claim of equivalent accuracy. In
particular, the current POS candidates are heuristic: Verbinator provides
positive verb evidence, while dictionary matches without verb evidence remain
noun/verb candidates. More detailed noun, pronoun, determiner, relator,
nominalizer, auxiliary, and special-verb rules should be added in separately
tested increments.

Do not use this layer to re-segment raw text. It expects the existing
Tsig Dzöd segmenter to supply tokens and lexical evidence. Keep ambiguous
analyses visible rather than silently treating a heuristic result as certain.

## Research and attribution

The implementation is informed by the grammatical categories and
disambiguation approach described in:

- Faggionato, Meelen & Hill (2023), *Classical Tibetan Annotation Manual,
  Part II*, especially the sections on case particles/converbs, clitics,
  determiners, relator nouns, nominalizers, negation, pronouns, and special
  verbs. DOI: [10.5281/zenodo.7880130](https://doi.org/10.5281/zenodo.7880130).
- Garrett & Hill (2017), *A rule-based part-of-speech tagger for Classical
  Tibetan*. DOI: [10.5281/zenodo.574882](https://doi.org/10.5281/zenodo.574882).
- The implementation reference: [dharmamitra/mitra-bo-zh-tagger](https://github.com/dharmamitra/mitra-bo-zh-tagger).

This file describes an independent TypeScript implementation and does not
vendor Mitra's model or copy its complete rule tables. Before porting any
additional rule lists or data, verify the source file's license and retain
required attribution. The cited annotation resources are published under
Creative Commons Attribution 4.0 (CC BY 4.0).
