import { conceptById, mbaConceptById, mbaTree, shortMbaTitle } from '../lib/data';
import { formatCell, formatValue } from '../lib/format';
import type {
  Concept,
  Dossier,
  DossierSource,
  EvidenceTag,
  Fact,
  ForensicSeverity,
  Playbook,
  Resource,
  SnapshotTable,
} from '../types';
import { ForecastSimulator } from './ForecastSimulator';

export const EVIDENCE_LEGEND: Record<EvidenceTag, string> = {
  '[V]': 'Verified against a primary source: SEC filing or company investor relations.',
  '[V2]': 'Secondary source: earnings call transcript or a mirror of the filing.',
  '[Calc]': 'Derived arithmetic from tagged inputs.',
  '[Est]': 'Explicit forecast assumption, not a reported fact.',
};

function ConceptRefs({ ids }: { ids: string[] }) {
  return (
    <ul className="tag-list" aria-label="Related metrics">
      {ids.map((id) => (
        <li key={id} className="tag">
          {conceptById.get(id)?.name ?? id}
        </li>
      ))}
    </ul>
  );
}

/** Labelled pills that open the MBA Business OS portal for each cross-linked course concept. */
function MbaConceptLinks({ ids, metric }: { ids: string[]; metric: string }) {
  const linked = ids.map((id) => mbaConceptById.get(id)).filter((c) => c !== undefined);
  if (linked.length === 0) return null;
  return (
    <section className="mba-links" aria-label={`MBA Business OS concepts for ${metric}`}>
      <h4 className="flag-title">MBA Business OS</h4>
      <ul className="tag-list">
        {linked.map((c) => (
          <li key={c.id}>
            <a
              className="tag tag--link"
              href={mbaTree.portalUrl}
              target="_blank"
              rel="noopener noreferrer"
              title={`${c.title} (${c.id}). Opens the MBA Business OS portal.`}
              data-concept-id={c.id}
            >
              <span className="tag__course">{c.courseCode}</span> {shortMbaTitle(c.title)}
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function PlaybookCard({ p }: { p: Playbook }) {
  return (
    <article className="card card--playbook" aria-labelledby={`pb-${p.id}`}>
      <header className="card__head">
        <p className="eyebrow">Playbook · {p.timeBudget}</p>
        <h3 id={`pb-${p.id}`}>{p.title}</h3>
      </header>
      <p className="card__summary">{p.summary}</p>
      <ol className="steps">
        {p.steps.map((s) => (
          <li key={s.id} className="step">
            <details>
              <summary>
                <span className="step__title">{s.title}</span>
                {s.minutes !== undefined && <span className="badge">{s.minutes} min</span>}
              </summary>
              <p className="step__where">{s.where}</p>
              <p>{s.focus}</p>
              <ul className="checklist">
                {s.checks.map((c) => (
                  <li key={c}>{c}</li>
                ))}
              </ul>
            </details>
          </li>
        ))}
      </ol>
      <ConceptRefs ids={p.relatedConcepts} />
    </article>
  );
}

export function ConceptCard({ c }: { c: Concept }) {
  return (
    <article className="card card--concept" aria-labelledby={`c-${c.id}`}>
      <header className="card__head">
        <p className="eyebrow">{c.category}</p>
        <h3 id={`c-${c.id}`}>{c.name}</h3>
      </header>
      <p className="formula">{c.formula}</p>
      <p className="muted small">Where to find it: {c.whereToFind}</p>
      <div className="lens-grid">
        <section className="lens lens--investor" aria-label="Investor and trader lens">
          <h4>Investor / Trader Lens</h4>
          <p>{c.investorLens}</p>
        </section>
        <section className="lens lens--exec" aria-label="Executive career lens">
          <h4>Executive Career Lens</h4>
          <p>{c.executiveLens}</p>
        </section>
      </div>
      <div className="flag-grid">
        <section aria-label="Red flags">
          <h4 className="flag-title">Red flags</h4>
          <ul className="flags">
            {c.redFlags.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
        </section>
        <section aria-label="Footnote traps">
          <h4 className="flag-title">Footnote traps</h4>
          <ul className="flags">
            {c.footnoteTraps.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
        </section>
      </div>
      <MbaConceptLinks ids={c.mbaConceptIds} metric={c.name} />
    </article>
  );
}

export function EvidenceLegend() {
  return (
    <dl className="legend" aria-label="Evidence tags">
      {(Object.keys(EVIDENCE_LEGEND) as EvidenceTag[]).map((t) => (
        <div key={t} className="legend__row">
          <dt>
            <code className="evidence">{t}</code>
          </dt>
          <dd>{EVIDENCE_LEGEND[t]}</dd>
        </div>
      ))}
    </dl>
  );
}

const SEVERITY_LABEL: Record<ForensicSeverity, string> = { ok: 'OK', watch: 'Watch', flag: 'Flag' };

function Tag({ t }: { t: EvidenceTag }) {
  return (
    <code className="evidence" title={EVIDENCE_LEGEND[t]}>
      {t}
    </code>
  );
}

function FactList({ facts, sources }: { facts: Fact[]; sources: Map<string, DossierSource> }) {
  return (
    <dl className="fact-list">
      {facts.map((f) => {
        const src = sources.get(f.source);
        return (
          <div key={f.id} className="fact">
            <dt>
              {f.label} <span className="muted">· {f.period}</span>
            </dt>
            <dd>
              <span className="fact__value">{formatValue(f.value, f.unit)}</span> <Tag t={f.tag} />
              {f.formula && <span className="fact__formula">= {f.formula}</span>}
              {f.note && <span className="fact__note">{f.note}</span>}
              {src && (
                <a className="fact__source" href={src.url} target="_blank" rel="noopener noreferrer">
                  {src.label}
                </a>
              )}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}

function SnapshotTableView({ table, ticker }: { table: SnapshotTable; ticker: string }) {
  return (
    <div className="table-scroll">
      <table className="data-table" aria-label={`${ticker} ${table.title}`}>
        <caption className="table-caption">{table.title}</caption>
        <thead>
          <tr>
            <th scope="col">Metric</th>
            {table.periods.map((p) => (
              <th key={p} scope="col">
                {p}
              </th>
            ))}
            <th scope="col">Tag</th>
          </tr>
        </thead>
        <tbody>
          {table.rows.map((r) => (
            <tr key={r.metric}>
              <th scope="row" title={r.formula}>
                {r.metric}
              </th>
              {r.values.map((v, i) => (
                <td key={table.periods[i]}>{formatCell(v, r.unit)}</td>
              ))}
              <td>
                <Tag t={r.tag} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function DossierCard({ d }: { d: Dossier }) {
  const sources = new Map(d.sources.map((s) => [s.id, s]));
  const filing = (id: string) => sources.get(id);
  return (
    <article className="card card--dossier" aria-labelledby={`d-${d.ticker}`}>
      <header className="card__head">
        <p className="eyebrow">
          Living dossier · <span className="badge badge--live">Figures as of {d.asOf}</span>
        </p>
        <h3 id={`d-${d.ticker}`}>
          <span className="ticker">{d.ticker}</span> {d.name}
        </h3>
      </header>
      <p className="card__summary">{d.archetype}</p>
      <p>{d.whyThisCompany}</p>
      <dl className="facts">
        <div>
          <dt>Fiscal year ends</dt>
          <dd>{d.fiscalYearEnd}</dd>
        </div>
        <div>
          <dt>SEC CIK</dt>
          <dd>{d.secCik}</dd>
        </div>
        {d.latestFilings.map((f) => (
          <div key={f.accession}>
            <dt>Latest {f.form}</dt>
            <dd>
              <a href={filing(f.source)?.url} target="_blank" rel="noopener noreferrer">
                {f.period}
              </a>
              , filed {f.filed}
            </dd>
          </div>
        ))}
      </dl>

      <section className="dossier-section" aria-labelledby={`${d.ticker}-hook`}>
        <h4 id={`${d.ticker}-hook`}>10-K / 10-Q hook</h4>
        <p className="hook__headline">{d.hook.headline}</p>
        <p>{d.hook.body}</p>
        <FactList facts={d.hook.facts} sources={sources} />
      </section>

      <section className="dossier-section" aria-labelledby={`${d.ticker}-drivers`}>
        <h4 id={`${d.ticker}-drivers`}>20/80 drivers</h4>
        <div className="item-list">
          {d.drivers.map((item) => (
            <details key={item.id} className="item" open>
              <summary className="item__title">{item.title}</summary>
              <p>{item.why}</p>
              <FactList facts={item.facts} sources={sources} />
            </details>
          ))}
        </div>
      </section>

      <section className="dossier-section" aria-labelledby={`${d.ticker}-forensics`}>
        <h4 id={`${d.ticker}-forensics`}>Reality check and forensic flags</h4>
        <div className="item-list">
          {d.forensics.map((item) => (
            <details key={item.id} className="item">
              <summary className="item__title">
                <span className={`severity severity--${item.severity}`}>{SEVERITY_LABEL[item.severity]}</span>{' '}
                {item.title}
              </summary>
              <p>{item.finding}</p>
              <FactList facts={item.facts} sources={sources} />
            </details>
          ))}
        </div>
      </section>

      <section className="dossier-section" aria-labelledby={`${d.ticker}-snapshot`}>
        <h4 id={`${d.ticker}-snapshot`}>Historical 3-statement snapshot</h4>
        <details className="item">
          <summary className="item__title">Annual, latest quarter and balance sheet tables</summary>
          <SnapshotTableView table={d.snapshot.annual} ticker={d.ticker} />
          <SnapshotTableView table={d.snapshot.quarter} ticker={d.ticker} />
          <SnapshotTableView table={d.snapshot.balance} ticker={d.ticker} />
          <p className="muted small">{d.snapshot.note}</p>
        </details>
      </section>

      <section className="dossier-section" aria-labelledby={`${d.ticker}-takeaways`}>
        <h4 id={`${d.ticker}-takeaways`}>Dual-lens takeaways</h4>
        <div className="lens-grid">
          <section className="lens lens--investor" aria-label={`${d.ticker} investor and trader takeaways`}>
            <h4>Investor / Trader Lens</h4>
            <ul className="flags">
              {d.takeaways.investor.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          </section>
          <section className="lens lens--exec" aria-label={`${d.ticker} executive takeaways`}>
            <h4>Executive Career Lens</h4>
            <ul className="flags">
              {d.takeaways.executive.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          </section>
        </div>
      </section>

      <ForecastSimulator spec={d.simulator} ticker={d.ticker} sources={d.sources} />

      <section className="dossier-section" aria-labelledby={`${d.ticker}-sources`}>
        <h4 id={`${d.ticker}-sources`}>Open questions and sources</h4>
        <ul className="flags">
          {d.openQuestions.map((q) => (
            <li key={q}>{q}</li>
          ))}
        </ul>
        <ul className="source-list">
          {d.sources.map((s) => (
            <li key={s.id}>
              <Tag t={s.tag} />{' '}
              <a href={s.url} target="_blank" rel="noopener noreferrer">
                {s.label}
              </a>
              {s.accession && <span className="muted small"> · accession {s.accession}</span>}
            </li>
          ))}
        </ul>
      </section>

      <ConceptRefs ids={d.focusConcepts} />
    </article>
  );
}

export function ResourceCard({ r }: { r: Resource }) {
  return (
    <article className="card card--resource" aria-labelledby={`r-${r.id}`}>
      <header className="card__head">
        <p className="eyebrow">
          {r.type} · {r.cost}
        </p>
        <h3 id={`r-${r.id}`}>
          {r.url ? (
            <a href={r.url} target="_blank" rel="noopener noreferrer">
              {r.title}
            </a>
          ) : (
            r.title
          )}
        </h3>
        {r.author && <p className="muted small">{r.author}</p>}
      </header>
      <p>{r.notes}</p>
      <div className="resource-meta">
        <span className={`status status--${r.status.toLowerCase().replace(/\s+/g, '-')}`}>{r.status}</span>
        <ul className="tag-list" aria-label="Domains">
          {r.domains.map((d) => (
            <li key={d} className="tag">
              {d}
            </li>
          ))}
        </ul>
      </div>
    </article>
  );
}
