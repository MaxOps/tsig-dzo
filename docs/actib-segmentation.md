# ACTib / Botok segmentation (optional)

tsig-dzo’s default phrase analyzer uses **dynamic programming** against the loaded dictionaries (up to 8 syllables per compound), then applies the local grammar rules.

This branch adds an optional second path that cuts words the same way **ACTib** does — with **Botok** (Esukhia / OpenPecha), the lexicon tokenizer used by [mariekemeelen/actib](https://github.com/mariekemeelen/actib).

## Why

- DP cuts optimise for *dictionary headword coverage*.
- Botok/ACTib cuts follow classical word-segmentation conventions (including particle splits when `--split-affixes` is on).
- You can compare both on the same passage without replacing the existing analyzer.

## Requirements (Express / local server only)

```bash
pip install botok pyewts
```

Cloudflare Workers **cannot** run this path (no Python). Use the Express server (`npm run dev` / `npm start`).

## Usage

### API

```
GET /api/analyze?text=...&dicts=all&segmenter=actib
```

| `segmenter` | Behaviour |
|-------------|-----------|
| omitted / `dp` | Default dynamic-programming segmentation |
| `actib` or `botok` | Botok/ACTib word cuts, then same lexicon lookup + grammar rules |

Response includes `segmenter: "actib"` when that path was used, and falls back to DP with `segmenterFallback: true` if Python/botok is missing.

### Environment

```bash
# Always prefer actib when segmenter is not specified
export ACTIB_SEGMENTER=1

# Optional: Python binary
export ACTIB_PYTHON=python3
```

### CLI smoke test

```bash
python scripts/actib_segment.py --text "བཅོམ་ལདན་འདས་ཀྱིས་བཀའ་སྚལ་པ།"
```

## Pipeline

1. `scripts/actib_segment.py` → Botok tokens (Unicode + Wylie per token)
2. Express `analyzePhrase(..., { segmenter: 'actib' })` looks up each token in the same lexicon index as DP
3. `applyTibetanGrammarRules` + `annotateClauseSyntax` run unchanged

## Full ACTib POS pipeline

Word segmentation here is **Botok-only**. For ACTib’s full Memory-Based Tagger POS stack, clone [mariekemeelen/actib](https://github.com/mariekemeelen/actib) and run `pos-directory.py` on your texts; that is outside the dictionary workbench process.

## Credits

- Botok — Esukhia / OpenPecha  
- ACTib pipeline conventions — Meelen, Hill, Faggionato et al.  
- Classical Tibetan Annotation Manual Part II (Zenodo)
