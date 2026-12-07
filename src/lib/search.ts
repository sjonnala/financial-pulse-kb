import type { Concept, Dossier, Fact, ModuleKey, Playbook, Resource, SearchDoc } from '../types';
import { mbaConceptById } from './data';

export const MODULE_LABELS: Record<ModuleKey, string> = {
  playbooks: 'Playbooks',
  concepts: 'Metric Matrix',
  dossiers: 'Dossiers',
  resources: 'Resources',
};

export const MODULE_ORDER: ModuleKey[] = ['playbooks', 'concepts', 'dossiers', 'resources'];

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9&/%.+-]+/g, ' ')
    .trim();

const join = (parts: Array<string | null | undefined | string[]>) =>
  norm(parts.flat().filter(Boolean).join(' '));

export function playbookDoc(p: Playbook): SearchDoc {
  return {
    id: p.id,
    module: 'playbooks',
    title: p.title,
    subtitle: p.summary,
    tags: p.tags,
    facets: {},
    titleText: norm(p.title),
    bodyText: join([
      p.summary,
      p.timeBudget,
      p.tags,
      ...p.steps.map((s) => [s.title, s.where, s.focus, ...s.checks].join(' ')),
    ]),
  };
}

export function conceptDoc(c: Concept): SearchDoc {
  return {
    id: c.id,
    module: 'concepts',
    title: c.name,
    subtitle: c.category,
    tags: c.tags,
    facets: { category: [c.category] },
    titleText: norm(c.name),
    bodyText: join([
      c.category,
      c.formula,
      c.whereToFind,
      c.investorLens,
      c.executiveLens,
      c.redFlags,
      c.footnoteTraps,
      c.tags,
      c.mbaConceptIds.map((id) => `${id} ${mbaConceptById.get(id)?.title ?? ''}`),
    ]),
  };
}

export function dossierDoc(d: Dossier): SearchDoc {
  const facts = (fs: Fact[]) => fs.map((f) => `${f.label} ${f.period} ${f.tag}`);
  return {
    id: d.ticker.toLowerCase(),
    module: 'dossiers',
    title: `${d.ticker}: ${d.name}`,
    subtitle: d.archetype,
    tags: [d.ticker, d.status],
    facets: { status: [d.status] },
    titleText: norm(`${d.ticker} ${d.name}`),
    bodyText: join([
      d.archetype,
      d.whyThisCompany,
      d.fiscalYearEnd,
      d.focusConcepts,
      d.latestFilings.map((f) => `${f.form} ${f.period}`),
      d.hook.headline,
      d.hook.body,
      facts(d.hook.facts),
      ...d.drivers.map((x) => [x.title, x.why, ...facts(x.facts)].join(' ')),
      ...d.forensics.map((x) => [x.title, x.finding, ...facts(x.facts)].join(' ')),
      [d.snapshot.annual, d.snapshot.quarter, d.snapshot.balance].flatMap((t) => t.rows.map((r) => r.metric)),
      d.takeaways.investor,
      d.takeaways.executive,
      d.openQuestions,
      d.sources.map((s) => s.label),
      'forecast driver simulator bull base bear scenario sensitivity',
    ]),
  };
}

export function resourceDoc(r: Resource): SearchDoc {
  return {
    id: r.id,
    module: 'resources',
    title: r.title,
    subtitle: [r.type, r.author].filter(Boolean).join(' · '),
    tags: r.domains,
    facets: { domain: r.domains, status: [r.status] },
    titleText: norm(r.title),
    bodyText: join([r.type, r.author, r.notes, r.domains, r.status, r.cost, r.url ?? '']),
  };
}

export function buildIndex(data: {
  playbooks: Playbook[];
  concepts: Concept[];
  dossiers: Dossier[];
  resources: Resource[];
}): SearchDoc[] {
  return [
    ...data.playbooks.map(playbookDoc),
    ...data.concepts.map(conceptDoc),
    ...data.dossiers.map(dossierDoc),
    ...data.resources.map(resourceDoc),
  ];
}

export interface SearchOptions {
  module?: ModuleKey | 'all';
  /** Facet filters: every listed facet must match at least one of its selected values. */
  facets?: Record<string, string[]>;
}

/**
 * Instant client-side search. Every query term must appear in the title or body (AND match);
 * results are ranked by title hits, then by whole-word hits, then by original order.
 */
export function search(index: SearchDoc[], query: string, opts: SearchOptions = {}): SearchDoc[] {
  const terms = norm(query).split(' ').filter(Boolean);
  const module = opts.module ?? 'all';
  const facets = opts.facets ?? {};

  const scored: Array<{ doc: SearchDoc; score: number; order: number }> = [];
  index.forEach((doc, order) => {
    if (module !== 'all' && doc.module !== module) return;
    for (const [facet, wanted] of Object.entries(facets)) {
      if (wanted.length === 0) continue;
      const have = doc.facets[facet] ?? [];
      if (!wanted.some((w) => have.includes(w))) return;
    }
    let score = 0;
    for (const t of terms) {
      const inTitle = doc.titleText.includes(t);
      const inBody = doc.bodyText.includes(t);
      if (!inTitle && !inBody) return;
      if (inTitle) score += 10;
      if (new RegExp(`(^| )${escapeRe(t)}( |$)`).test(doc.titleText + ' ' + doc.bodyText)) score += 2;
      score += 1;
    }
    scored.push({ doc, score, order });
  });

  scored.sort((a, b) => b.score - a.score || a.order - b.order);
  return scored.map((s) => s.doc);
}

function escapeRe(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
