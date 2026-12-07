import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChipGroup } from './components/Chips';
import { ConceptCard, DossierCard, EvidenceLegend, PlaybookCard, ResourceCard } from './components/Cards';
import { ThemeToggle } from './components/ThemeToggle';
import { concepts, dossiers, playbooks, resources } from './lib/data';
import { buildIndex, MODULE_LABELS, MODULE_ORDER, search } from './lib/search';
import { applyTheme, initialTheme, type Theme } from './lib/theme';
import { historyMode, readHash, sameState, writeHash, type ChangeKind, type Tab, type UrlState } from './lib/urlState';
import type { ConceptCategory, ModuleKey, ResourceDomain, ResourceStatus, SearchDoc } from './types';

const CATEGORY_OPTIONS: ConceptCategory[] = [
  'Revenue & Backlog',
  'Profitability',
  'Earnings Quality',
  'Working Capital',
  'Capital Allocation',
  'Balance Sheet & Liquidity',
  'Returns & Valuation',
];
const DOMAIN_OPTIONS: ResourceDomain[] = ['filings', 'transcripts', 'modeling', 'forensics', 'exec-strategy'];
const STATUS_OPTIONS: ResourceStatus[] = ['Queued', 'In Progress', 'Distilled'];

const MODULE_BLURBS: Record<ModuleKey, string> = {
  playbooks: 'Reading orders and checklists for 10-K and 10-Q work.',
  concepts: 'Each metric read twice: as an investor signal and as an executive lever.',
  dossiers: 'Evidence-tagged 10-K and 10-Q teardowns with a Bull/Base/Bear driver simulator.',
  resources: 'Curated sources, tagged by domain and learning status. Append-only.',
};

const playbookById = new Map(playbooks.map((p) => [p.id, p]));
const conceptMap = new Map(concepts.map((c) => [c.id, c]));
const dossierById = new Map(dossiers.map((d) => [d.ticker.toLowerCase(), d]));
const resourceById = new Map(resources.map((r) => [r.id, r]));

function renderDoc(doc: SearchDoc) {
  switch (doc.module) {
    case 'playbooks':
      return <PlaybookCard key={doc.id} p={playbookById.get(doc.id)!} />;
    case 'concepts':
      return <ConceptCard key={doc.id} c={conceptMap.get(doc.id)!} />;
    case 'dossiers':
      return <DossierCard key={doc.id} d={dossierById.get(doc.id)!} />;
    case 'resources':
      return <ResourceCard key={doc.id} r={resourceById.get(doc.id)!} />;
  }
}

export default function App() {
  const index = useMemo(() => buildIndex({ playbooks, concepts, dossiers, resources }), []);
  const initial = useMemo(() => readHash(typeof window === 'undefined' ? '' : window.location.hash), []);

  const [theme, setTheme] = useState<Theme>(() => initialTheme());
  const [view, setView] = useState<UrlState>(initial);
  const { tab, q: query, category: categories, domain: domains, status: statuses } = view;
  const inputRef = useRef<HTMLInputElement>(null);
  /** Kind of the last change this page wrote to history; null after Back/Forward or an address edit. */
  const lastKind = useRef<ChangeKind | null>(null);
  const viewRef = useRef(view);
  viewRef.current = view;

  useEffect(() => applyTheme(theme), [theme]);

  // Normalize the address on load without adding a history entry.
  useEffect(() => {
    const canonical = writeHash(viewRef.current);
    if (window.location.hash !== canonical) window.history.replaceState(null, '', canonical);
  }, []);

  // Back, Forward and hand-edited addresses: the URL is the source of truth, so read it and never write back.
  useEffect(() => {
    const sync = () => {
      const next = readHash(window.location.hash);
      lastKind.current = null;
      if (!sameState(next, viewRef.current)) setView(next);
    };
    window.addEventListener('popstate', sync);
    window.addEventListener('hashchange', sync);
    return () => {
      window.removeEventListener('popstate', sync);
      window.removeEventListener('hashchange', sync);
    };
  }, []);

  /** Applies a user change and records it in history (push for navigation, replace while typing). */
  const commit = useCallback((patch: Partial<UrlState>, kind: ChangeKind) => {
    const next = { ...viewRef.current, ...patch };
    if (sameState(next, viewRef.current)) return;
    const hash = writeHash(next);
    if (historyMode(kind, lastKind.current) === 'push') window.history.pushState(null, '', hash);
    else window.history.replaceState(null, '', hash);
    lastKind.current = kind;
    viewRef.current = next;
    setView(next);
  }, []);

  const setTab = (t: Tab) => commit({ tab: t }, 'nav');
  const setQuery = (q: string) => commit({ q }, 'typing');
  const setCategories = (category: string[]) => commit({ category }, 'nav');
  const setDomains = (domain: string[]) => commit({ domain }, 'nav');
  const setStatuses = (status: string[]) => commit({ status }, 'nav');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
      if (e.key === '/' && !typing) {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const facets = useMemo(() => {
    const f: Record<string, string[]> = {};
    if (tab === 'concepts') f.category = categories;
    if (tab === 'resources') {
      f.domain = domains;
      f.status = statuses;
    }
    return f;
  }, [tab, categories, domains, statuses]);

  const results = useMemo(() => search(index, query, { module: tab, facets }), [index, query, tab, facets]);

  const countsByModule = useMemo(() => {
    const all = search(index, query);
    const counts: Record<ModuleKey, number> = { playbooks: 0, concepts: 0, dossiers: 0, resources: 0 };
    all.forEach((d) => (counts[d.module] += 1));
    return { counts, total: all.length };
  }, [index, query]);

  const tabs: Array<{ key: Tab; label: string; count: number }> = [
    { key: 'all', label: 'All', count: countsByModule.total },
    ...MODULE_ORDER.map((m) => ({ key: m as Tab, label: MODULE_LABELS[m], count: countsByModule.counts[m] })),
  ];

  const grouped = MODULE_ORDER.map((m) => ({ module: m, docs: results.filter((d) => d.module === m) })).filter(
    (g) => g.docs.length > 0,
  );

  return (
    <div className="app">
      <a className="skip-link" href="#results">
        Skip to results
      </a>
      <header className="masthead">
        <div className="masthead__inner">
          <div className="brand">
            <p className="brand__kicker">10-K · 10-Q · Earnings calls</p>
            <h1 className="brand__title">Financial Pulse KB</h1>
            <p className="brand__tagline">Read filings through two lenses: the investor's signal and the executive's lever.</p>
          </div>
          <ThemeToggle theme={theme} onToggle={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))} />
        </div>
      </header>

      <main className="main">
        <section className="search-panel" aria-label="Search and filters">
          <label htmlFor="global-search" className="search-label">
            Search the knowledge base
          </label>
          <div className="search-box">
            <input
              id="global-search"
              ref={inputRef}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Try DSO, RPO, buybacks, risk factors, edgartools"
              autoComplete="off"
              spellCheck={false}
            />
            <kbd className="search-hint" aria-hidden="true">
              /
            </kbd>
          </div>

          <nav className="tabs" aria-label="Modules">
            {tabs.map((t) => (
              <button
                key={t.key}
                type="button"
                className="tab"
                aria-pressed={tab === t.key}
                onClick={() => setTab(t.key)}
              >
                {t.label}
                <span className="tab__count" aria-label={`${t.count} results`}>
                  {t.count}
                </span>
              </button>
            ))}
          </nav>

          {tab === 'concepts' && (
            <ChipGroup label="Category" options={CATEGORY_OPTIONS} selected={categories} onChange={setCategories} />
          )}
          {tab === 'resources' && (
            <div className="filter-row">
              <ChipGroup label="Domain" options={DOMAIN_OPTIONS} selected={domains} onChange={setDomains} />
              <ChipGroup label="Status" options={STATUS_OPTIONS} selected={statuses} onChange={setStatuses} />
            </div>
          )}
        </section>

        <section id="results" className="results" aria-live="polite" aria-label="Results">
          <p className="result-count">
            {results.length} {results.length === 1 ? 'result' : 'results'}
            {query && (
              <>
                {' '}
                for <q>{query}</q>
              </>
            )}
          </p>

          {results.length === 0 && (
            <div className="empty">
              <p>No matches. Try a shorter term, another module, or clear the filters.</p>
            </div>
          )}

          {tab === 'dossiers' && results.length > 0 && (
            <aside className="callout" aria-label="Evidence tag legend">
              <h2 className="callout__title">Evidence tags</h2>
              <EvidenceLegend />
            </aside>
          )}

          {tab === 'all'
            ? grouped.map((g) => (
                <section key={g.module} className="group" aria-labelledby={`g-${g.module}`}>
                  <header className="group__head">
                    <h2 id={`g-${g.module}`}>{MODULE_LABELS[g.module]}</h2>
                    <p className="muted">{MODULE_BLURBS[g.module]}</p>
                  </header>
                  <div className={`grid grid--${g.module}`}>{g.docs.map(renderDoc)}</div>
                </section>
              ))
            : results.length > 0 && (
                <section className="group">
                  <header className="group__head">
                    <h2>{MODULE_LABELS[tab]}</h2>
                    <p className="muted">{MODULE_BLURBS[tab]}</p>
                  </header>
                  <div className={`grid grid--${tab}`}>{results.map(renderDoc)}</div>
                </section>
              )}
        </section>
      </main>

      <footer className="footer">
        <p>
          Educational notes, not investment advice. Dossier figures carry evidence tags; scenario drivers are
          illustrative assumptions.
        </p>
        <p>
          <a href="https://github.com/sjonnala/financial-pulse-kb" target="_blank" rel="noopener noreferrer">
            Source on GitHub
          </a>
        </p>
      </footer>
    </div>
  );
}
