# Financial Pulse KB

A searchable static knowledge base for reading 10-K, 10-Q and earnings-call material through two lenses: the **investor/trader lens** (earnings quality, cash conversion, valuation drivers) and the **executive career lens** (operating levers, capital allocation, board narrative).

Live site (after the first deploy): https://sjonnala.github.io/financial-pulse-kb/

## Modules

| Module | Data file | What it holds |
| --- | --- | --- |
| Playbooks | `src/data/playbooks.json` | 45-Minute 10-K/10-Q Pulse Method, Forensic and Quality-of-Earnings Checklist, 3-Statement and Forecasting Driver Guide |
| Dual-Lens Metric Matrix | `src/data/concepts.json` | Each metric with formula, where to find it, investor lens, executive lens, red flags and footnote traps |
| Living Dossiers | `src/data/dossiers/*.json` | Evidence-tagged 10-K/10-Q teardowns of `MSFT` and `CAT`: hook, 20/80 drivers, forensic flags, 3-statement snapshot, dual-lens takeaways and a Bull/Base/Bear driver simulator |
| Resource Registry | `src/data/resources.json` | Curated sources tagged by domain and learning status |

Search is instant and fully client-side: every term must match, title hits rank first, and the tab and query live in the URL hash (for example `#/resources?q=edgar`) so views can be bookmarked.

### Evidence tags (dossiers)

- `[V]` verified against a primary source (SEC filing or company investor relations)
- `[V2]` secondary source (earnings call transcript or a filing mirror)
- `[Calc]` derived arithmetic from tagged inputs
- `[Est]` explicit forecast assumption

### Forecast driver simulator

Each dossier carries a one-year driver model (`src/lib/forecast.ts`). Four sliders set revenue growth, gross margin, operating expenses as a share of revenue and capital spending as a share of revenue. Outputs are operating income, cash from operations, free cash flow and FCF margin, compared with the latest fiscal year's actuals and with the base case, plus a one-point sensitivity table and the bull/base/bear spread.

- Operating cash flow = operating income x k + revenue x (baseline depreciation / baseline revenue), where k = (baseline CFO - baseline depreciation) / baseline operating income. With the baseline year's own ratios and zero growth the model reproduces the reported CFO and FCF exactly (tested).
- Scenario drivers are `[Est]` assumptions written in the dossier JSON with a rationale; they are not guidance or consensus.

## SEC EDGAR pull (`scripts/fetch_edgar.py`)

A standard-library Python script (3.10+, no API key, no third-party packages) that pulls a company's filing index (`data.sec.gov/submissions`) and XBRL company facts (`data.sec.gov/api/xbrl/companyfacts`) and normalizes annual, quarterly and balance-sheet metrics to JSON, with `[Calc]` ratios (margins, FCF, FCF conversion) and their formulas.

SEC's fair-access policy requires a User-Agent that names the client and gives a contact email. The script ships no contact of its own: it reads `SEC_USER_AGENT` from the environment and refuses to make a live request without one.

```bash
export SEC_USER_AGENT="financial-pulse-kb research (you@example.com)"   # your own contact
python scripts/fetch_edgar.py MSFT CAT --out data/edgar                  # live pull
python scripts/fetch_edgar.py MSFT CAT --dry-run                         # print requests, no network
python scripts/fetch_edgar.py MSFT --companyfacts-file facts.json \
  --verify-dossier src/data/dossiers/msft.json                          # re-check dossier figures
```

`--verify-dossier` compares every annual snapshot row that names an `edgarMetric` with the SEC value (rounded to the displayed USD millions) and exits non-zero on any mismatch. Offline tests use excerpt fixtures in `scripts/tests/fixtures/`:

```bash
python -m unittest discover -s scripts/tests -t . -v
```

Fiscal-year labels come from each period's end date, not XBRL's `fy` field (which names the filing's year); within a period the latest filing wins, so restatements replace originals, and annual values are taken only from 10-K/20-F/40-F forms.

## Adding content

- **A resource:** append an object to `src/data/resources.json` with a unique kebab-case `id`, `type`, `url` (https, or `null` for books with an `author`), `domains` (`filings`, `transcripts`, `modeling`, `forensics`, `exec-strategy`), `status` (`Queued`, `In Progress`, `Distilled`), `cost`, `notes` and `addedOn` (`YYYY-MM-DD`). Move `status` forward as you work through it.
- **A metric:** append to `src/data/concepts.json`; both lenses, at least one red flag and one footnote trap are required.
- **A dossier:** add `src/data/dossiers/<ticker>.json` following `Dossier` in `src/types.ts`; it is picked up automatically. Every figure needs an evidence tag and a source id, every `[Calc]` figure a formula, and every narrative sentence that states a figure an inline tag (all enforced by tests).

`npm test` validates every data file against its schema, so a malformed entry fails CI.

## Development

```bash
npm ci
npm run dev        # local dev server
npm test           # Vitest: search, filters, theme, schema, content-quality checks
npm run build      # type-check and production build into dist/
python -m unittest discover -s scripts/tests -t .   # EDGAR script tests (offline)
```

## Design rules

- Two themes, Archival Light and Obsidian Dark, driven only by CSS custom properties in `src/styles/tokens.css`. A test fails if a raw color appears in any other stylesheet.
- No emoji anywhere in source or data (enforced by a test).
- No runtime backend and no external requests: fonts are system stacks and all data ships in the bundle.
- Layout targets zero horizontal overflow at 1440x900, 1024x768 and 390x844.

## Deployment

`.github/workflows/deploy-pages.yml` builds and deploys `dist/` to GitHub Pages on every push to `main`. Vite's `base` is `/financial-pulse-kb/`. Pages must be set to deploy from **GitHub Actions** in the repository settings (Settings > Pages > Build and deployment > Source).

Content is educational, not investment advice.
