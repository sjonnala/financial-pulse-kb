# Financial Pulse KB

A searchable static knowledge base for reading 10-K, 10-Q and earnings-call material through two lenses: the **investor/trader lens** (earnings quality, cash conversion, valuation drivers) and the **executive career lens** (operating levers, capital allocation, board narrative).

Live site (after the first deploy): https://sjonnala.github.io/financial-pulse-kb/

## Modules

| Module | Data file | What it holds |
| --- | --- | --- |
| Playbooks | `src/data/playbooks.json` | 45-Minute 10-K/10-Q Pulse Method, Forensic and Quality-of-Earnings Checklist, 3-Statement and Forecasting Driver Guide |
| Dual-Lens Metric Matrix | `src/data/concepts.json` | Each metric with formula, where to find it, investor lens, executive lens, red flags and footnote traps |
| Living Dossiers | `src/data/dossiers/*.json` | Evidence-tagged company teardowns. `MSFT` and `CAT` are placeholders until F-102 |
| Resource Registry | `src/data/resources.json` | Curated sources tagged by domain and learning status |

Search is instant and fully client-side: every term must match, title hits rank first, and the tab and query live in the URL hash (for example `#/resources?q=edgar`) so views can be bookmarked.

### Evidence tags (dossiers)

- `[V]` verified against a primary source (SEC filing or company investor relations)
- `[V2]` secondary source (earnings call transcript or a filing mirror)
- `[Calc]` derived arithmetic from tagged inputs
- `[Est]` explicit forecast assumption

## Adding content

- **A resource:** append an object to `src/data/resources.json` with a unique kebab-case `id`, `type`, `url` (https, or `null` for books with an `author`), `domains` (`filings`, `transcripts`, `modeling`, `forensics`, `exec-strategy`), `status` (`Queued`, `In Progress`, `Distilled`), `cost`, `notes` and `addedOn` (`YYYY-MM-DD`). Move `status` forward as you work through it.
- **A metric:** append to `src/data/concepts.json`; both lenses, at least one red flag and one footnote trap are required.
- **A dossier:** add `src/data/dossiers/<ticker>.json`; it is picked up automatically.

`npm test` validates every data file against its schema, so a malformed entry fails CI.

## Development

```bash
npm ci
npm run dev        # local dev server
npm test           # Vitest: search, filters, theme, schema, content-quality checks
npm run build      # type-check and production build into dist/
```

## Design rules

- Two themes, Archival Light and Obsidian Dark, driven only by CSS custom properties in `src/styles/tokens.css`. A test fails if a raw color appears in any other stylesheet.
- No emoji anywhere in source or data (enforced by a test).
- No runtime backend and no external requests: fonts are system stacks and all data ships in the bundle.
- Layout targets zero horizontal overflow at 1440x900, 1024x768 and 390x844.

## Deployment

`.github/workflows/deploy-pages.yml` builds and deploys `dist/` to GitHub Pages on every push to `main`. Vite's `base` is `/financial-pulse-kb/`. Pages must be set to deploy from **GitHub Actions** in the repository settings (Settings > Pages > Build and deployment > Source).

Content is educational, not investment advice.
