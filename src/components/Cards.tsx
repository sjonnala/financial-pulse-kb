import { conceptById } from '../lib/data';
import type { Concept, Dossier, EvidenceTag, Playbook, Resource } from '../types';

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

export function DossierCard({ d }: { d: Dossier }) {
  return (
    <article className="card card--dossier" aria-labelledby={`d-${d.ticker}`}>
      <header className="card__head">
        <p className="eyebrow">
          Living dossier · <span className="badge badge--placeholder">Placeholder, data arrives in {d.plannedFor}</span>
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
      </dl>
      <h4>Planned sections</h4>
      <ul className="sections">
        {d.sections.map((s) => (
          <li key={s.id} className="section-row">
            <div className="section-row__head">
              <span>{s.title}</span>
              <span className="evidence-set">
                {s.expectedEvidence.map((e) => (
                  <code key={e} className="evidence">
                    {e}
                  </code>
                ))}
              </span>
            </div>
            <ul className="prompts">
              {s.prompts.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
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
