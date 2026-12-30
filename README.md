# Tsig Dzöd

A Tibetan–English and Tibetan dictionary workbench uniting the **Rangjung Yeshe**, **Ives Waldo**, **84000**, **Bod Rgya Tshig Mdzod Chen Mo**, and **Verbinator** lexicons. It combines these source dictionaries into a single fast, searchable interface with bidirectional EWTS Wylie ↔ Tibetan Unicode conversion, Sanskrit equivalents, inline cross-reference navigation, side-by-side comparison, and Tibetan phrase segmentation.

See it in action at: [tsig.dzodchenmo.workers.dev/](https://tsig.dzodchenmo.workers.dev/)

## Corpus Scope

- **Rangjung Yeshe Dictionary** (`data/02-RangjungYeshe`) — 73,729 entries
- **Ives Waldo Dictionary** (`data/08-IvesWaldo`) — 120,919 entries
- **84000 Glossary** — 33,512 headwords across four files:
  - `data/43-84000Dict` — 35,323 glossary equivalent entries
  - `data/44-84000Definitions` — 40,787 full glossary definitions with authority links
  - `data/45-84000Synonyms` — 11,273 synonym entries
  - `data/46-84000Skt` — 24,141 Sanskrit equivalent entries
- **Bod Rgya Tshig Mdzod Chen Mo** (`data/25-tshig-mdzod-chen-mo-Tib`) — 52,432 Tibetan-language entries (52,431 headwords), converted to Tibetan Unicode script
- **Verbinator** (`data/26-Verbinator`) — 5,469 entries (4,305 headwords) of Tibetan verb forms, meanings, transitivity, and syntax data
- **Combined index** — 178,352 unique headwords (2,939 shared across all four core lexicons)

Dictionary data files are loaded into memory by the Express server at startup. If any file is missing in `data/`, the server automatically downloads it from [christiansteinert/tibetan-dictionary](https://github.com/christiansteinert/tibetan-dictionary) on boot.

## Running Locally

### Prerequisites

- **Node.js** 22+
- **npm**

### Install & Start

```bash
npm install
npm run dev
```

Open `http://localhost:3000` in your browser.

### Available Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Starts the Express dictionary server with Vite middleware on port 3000 |
| `npm run build` | Builds the production frontend bundle (`dist/`) and server bundle (`server.js`) |
| `npm run build:server` | Bundles `server.ts` into `server.js` using esbuild |
| `npm start` | Runs `node server.js` (set `NODE_ENV=production` to serve `dist/`) |
| `npm run lint` | Runs TypeScript type checking (`tsc --noEmit`) |
| `npm test` | Runs segmentation, grammar rule, and Verbinator tests |
| `npm run clean` | Removes `dist` and `server.js` |

### Environment Variables

No API keys are required for dictionary lookup, search, or phrase segmentation. Optional variables:

- `PORT` — server port (defaults to `3000`)
- `NODE_ENV` — set to `production` to serve static files from `dist/` instead of Vite dev middleware
- `ACTIB_SEGMENTER=1` — prefer deterministic ACTIB-inspired rules on Express `/api/analyze` requests when no `segmenter` query parameter is supplied

## Using the Application

### Dictionary Search

- Press **`/`** anywhere outside an input field to jump to the search bar.
- Enter **Wylie** (e.g., `rig pa`, `rdzogs pa chen po`), **Tibetan Unicode** (e.g., `སྟོང་པ་ཉིད`), or **English** (e.g., `emptiness`, `compassion`).
- Use the **source filter** (`All Sources`, `In All 4`, `Rangjung Yeshe`, `Ives Waldo`, `84000`, `Tshig Mdzod Chen Mo`) tabs to narrow results; input type (Tibetan, Wylie, or English) is detected automatically.
- Toggle **Script display** (`Both`, `Tibetan`, `Wylie`) and **Light / Dark reading mode** from the toolbar.

### Reading & Cross-References

- Entries present in both lexicons can be viewed **Stacked** or **Side by Side**.
- Click any inline cross-reference (parsed from `{wylie}` markup) to follow it directly, and use the **Back / Forward** arrows to step through your lookup trail.
- Use **Component terms** and **Compounds beginning with …** below each entry to explore related vocabulary.
- Click **Save** to store a term in your browser's local study glossary.

### Phrase Reader

- Paste a Tibetan Unicode sentence or Wylie passage (or click an example passage) and choose **Analyze Phrase**.
- Use the lexicon scope chips (**All**, **Rangjung Yeshe**, **Ives Waldo**, **84000**, **Tshig Mdzod Chen Mo**) to select all, any single dictionary, or any combination.
- The server splits clauses on shad/punctuation and runs **dynamic-programming segmentation** (up to 8 syllables per compound) against the selected lexicons.
- Optional **ACTIB-inspired rule segmentation**: pass `segmenter=actib` on `/api/analyze`. It runs in both Express and Cloudflare Workers without Python, Botok, or model weights. See [docs/actib-segmentation.md](docs/actib-segmentation.md).
- A deterministic, model-free grammar pass then assigns POS candidates and applies contextual particle/converb rules using existing dictionary and Verbinator evidence. It runs in both Express and Cloudflare Worker deployments; see [the grammar-layer notes](docs/tibetan-grammar-rules.md).
- Click any matched segment to inspect its full entries below, or click **Open in Dictionary** to continue browsing there.
- Click **English Explained** to request a translation and key-term breakdown via Dharmamitra's public API (italicized Wylie terms matching your segmented passage link straight back to your local entries).

### Browse & Saved Glossary

- **Browse** indexes headwords alphabetically by initial Wylie letter (`'`, `a`–`z`) with source filtering, prefix narrowing, and pagination.
- **Saved** keeps bookmarked entries and personal translation notes in `localStorage`. Export your list at any time as **CSV** or **Markdown**.

## Backend API

All endpoints are served by `server.ts`:

| Endpoint | Description |
| --- | --- |
| `GET /api/meta` | Returns exact corpus counts (including Verbinator), per-letter counts, and featured terms |
| `GET /api/search?q=&mode=&dict=&limit=&offset=` | Searches by auto-detected mode, Wylie/Tibetan, or English (`dict`: `all`, `ry`, `iw`, `84000`, `tcm`, `verb`, `shared`) |
| `GET /api/entry?wylie=` | Returns full RY, IW, 84000, TCM (Tibetan script), and Verbinator definitions, parsed verb forms and syntax data, Sanskrit equivalents, Tibetan Unicode, resolved cross-references, component terms, and related compounds |
| `GET /api/analyze?text=&dicts=&segmenter=` | Segments a Tibetan Unicode or Wylie phrase against selected lexicons (`dicts`: comma-separated `ry`, `iw`, `84000`, `tcm`, `verb`). Optional `segmenter=actib` uses deterministic ACTIB-inspired segmentation and grammar rules in both Express and Workers |
| `GET /api/browse?letter=&dict=&prefix=&limit=&offset=` | Paginated alphabetical browse |
| `POST /api/explain` | Proxies Dharmamitra's public translation API for passage translations and key-term explanations (requires no API key) |

## Deploying to Cloudflare Workers + D1

- `wrangler.toml` — configures Workers Static Assets (`./dist`), SPA routing, and the DB D1 binding
- `cloudflare/schema.sql` — creates the indexed `entries` table and `entries_fts` (FTS5) virtual table (~145 MB total once populated, well under D1's 500 MB free database limit)
- `worker/index.ts` — implements `/api/meta`, `/api/search`, `/api/entry`, `/api/browse`, `/api/analyze`, and `/api/explain` using D1 (including Verbinator search and phrase-analysis data), batched `IN (...)` queries, and outbound `fetch()`
- `worker/meta.ts` — precomputed corpus stats and featured terms (0 D1 reads per load)
- `scripts/build-d1-seed.ts` — builds chunked SQL seed files in `cloudflare/seed/` (~3.5 MB each), including Verbinator forms and stem metadata, and regenerates `worker/meta.ts`

### Deployment Steps

```bash
# 1. Authenticate with Cloudflare
npx wrangler login

# 2. Create the D1 database and copy the returned database_id into wrangler.toml
npx wrangler d1 create tsig-dzod-db

# 3. Generate SQL seed chunks + worker/meta.ts (34 files, ~112.5 MB total)
npm run cf:prepare

# 4. (Optional) Seed and test locally with Wrangler
npm run cf:seed:local
npm run cf:dev

# 5. Upload schema, chunks, and FTS5 index to remote D1
npm run cf:seed:remote

# 6. Build the React frontend and deploy Worker + Static Assets
npm run cf:deploy
```

## Adding More Dictionaries Later

Both dictionaries use Christian Steinert's UTF-8 pipe-delimited format (`wylie|definition`, one entry per line, `#` lines ignored). To layer in additional lexicons (for example `01-Hopkins2015`, `07-JimValby`, `09-DanMartin`, or `43-84000Dict`):

1. Add the raw file under `data/` and its source URL in `server.ts` (and `scripts/build-d1-seed.ts` for D1).
2. Extend `DictKey` / `DictFilter`, `LexiconRecord`, and `loadLexicon()` in `server.ts` to ingest the new file.
3. Add the corresponding section and filter option in `src/types.ts`, `src/components/EntryCanvas.tsx`, and `src/App.tsx`.

## Attribution & Sources

- **Rangjung Yeshe Tibetan-English Dharma Dictionary** — compiled and edited by Erik Pema Kunsang and contributors at Rangjung Yeshe Publications and the Tsadra Foundation.
- **Ives Waldo Tibetan-English Glossary** — compiled by Ives Waldo.
- **84000 Glossary** — from *84000: Translating the Words of the Buddha*, including authority types (`term`, `person`, `place`, `text`), Sanskrit equivalents, synonyms, and links to original authority entries.
- **Bod Rgya Tshig Mdzod Chen Mo** — Tibetan-language definitions from the Great Tibetan–Chinese Dictionary, edited by Zhang Yisun and scholars in Lhasa and Beijing, rendered in Tibetan Unicode script.
- Raw pipe-delimited source editions sourced from Christian Steinert's open-source repository: [christiansteinert/tibetan-dictionary](https://github.com/christiansteinert/tibetan-dictionary).
- Wylie / Tibetan Unicode conversion powered by [tibetan-ewts-converter](https://github.com/rogerespel/ewts-js).
- Optional **English Explained** mode powered by [Dharmamitra](https://dharmamitra.org)'s public translation API.
- `segmenter=actib` selects the deterministic TypeScript segmentation and grammar rules described in [docs/actib-segmentation.md](docs/actib-segmentation.md).

Copyright of each dictionary remains with its respective authors and editors.
