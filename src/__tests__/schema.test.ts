import { describe, expect, it } from 'vitest';
import { concepts, conceptById, dossiers, playbooks, resources } from '../lib/data';
import type { Dossier, Fact } from '../types';

const CATEGORIES = [
  'Revenue & Backlog',
  'Profitability',
  'Earnings Quality',
  'Working Capital',
  'Capital Allocation',
  'Balance Sheet & Liquidity',
  'Returns & Valuation',
];
const DOMAINS = ['filings', 'transcripts', 'modeling', 'forensics', 'exec-strategy'];
const STATUSES = ['Queued', 'In Progress', 'Distilled'];
const TYPES = ['Primary source', 'API', 'Library', 'Website', 'Course', 'Book'];
const COSTS = ['Free', 'Freemium', 'Paid'];
const EVIDENCE = ['[V]', '[V2]', '[Calc]', '[Est]'];
const ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;

const nonEmpty = (s: unknown) => typeof s === 'string' && s.trim().length > 0;
const allUnique = (xs: string[]) => new Set(xs).size === xs.length;

describe('playbooks.json', () => {
  it('has the three F-101 playbooks', () => {
    expect(playbooks.map((p) => p.id)).toEqual(['pulse-45', 'forensic-qoe', 'three-statement-forecast']);
  });

  it('has valid, unique ids and complete fields', () => {
    expect(allUnique(playbooks.map((p) => p.id))).toBe(true);
    const stepIds = playbooks.flatMap((p) => p.steps.map((s) => s.id));
    expect(allUnique(stepIds)).toBe(true);
    for (const p of playbooks) {
      expect(p.id).toMatch(ID);
      expect(nonEmpty(p.title) && nonEmpty(p.summary) && nonEmpty(p.timeBudget)).toBe(true);
      expect(p.steps.length).toBeGreaterThan(0);
      for (const s of p.steps) {
        expect(s.id).toMatch(ID);
        expect(nonEmpty(s.title) && nonEmpty(s.where) && nonEmpty(s.focus)).toBe(true);
        expect(s.checks.length).toBeGreaterThan(0);
        s.checks.forEach((c) => expect(nonEmpty(c)).toBe(true));
      }
    }
  });

  it('keeps the Pulse Method at 45 minutes in MD&A, financials, risk diff, business order', () => {
    const pulse = playbooks.find((p) => p.id === 'pulse-45')!;
    expect(pulse.steps.reduce((n, s) => n + (s.minutes ?? 0), 0)).toBe(45);
    expect(pulse.steps.map((s) => s.id)).toEqual(['pulse-mdna', 'pulse-financials', 'pulse-risk-diff', 'pulse-business']);
  });

  it('only references concepts that exist', () => {
    playbooks.flatMap((p) => p.relatedConcepts).forEach((id) => expect(conceptById.has(id), id).toBe(true));
  });
});

describe('concepts.json', () => {
  it('has unique ids and both lenses on every card', () => {
    expect(allUnique(concepts.map((c) => c.id))).toBe(true);
    for (const c of concepts) {
      expect(c.id).toMatch(ID);
      expect(CATEGORIES).toContain(c.category);
      for (const field of [c.name, c.formula, c.whereToFind, c.investorLens, c.executiveLens]) {
        expect(nonEmpty(field), `${c.id} field`).toBe(true);
      }
      expect(c.redFlags.length, `${c.id} redFlags`).toBeGreaterThan(0);
      expect(c.footnoteTraps.length, `${c.id} footnoteTraps`).toBeGreaterThan(0);
    }
  });

  it('covers every category', () => {
    expect(new Set(concepts.map((c) => c.category))).toEqual(new Set(CATEGORIES));
  });
});

describe('dossiers', () => {
  const TAGGED = /\[(V|V2|Calc|Est)\]/;
  const UNITS = ['usd_m', 'usd_b', 'pct', 'usd_per_share', 'shares_m', 'days', 'ratio'];
  const allFacts = (d: Dossier): Fact[] => [
    ...d.hook.facts,
    ...d.drivers.flatMap((x) => x.facts),
    ...d.forensics.flatMap((x) => x.facts),
  ];
  const narrative = (d: Dossier): string[] => [
    d.hook.headline,
    d.hook.body,
    ...d.drivers.map((x) => x.why),
    ...d.forensics.map((x) => x.finding),
    ...d.takeaways.investor,
    ...d.takeaways.executive,
    ...Object.values(d.simulator.scenarios).map((s) => s.rationale),
    d.simulator.note,
    ...d.simulator.street.map((b) => b.note),
  ];
  // Labels that contain digits but are not figures: form names, fiscal periods, years and the 20/80 rule.
  const stripLabels = (s: string) =>
    s.replace(/\b(10-K|10-Q|8-K|FY\d{2,4}|Q[1-4]|9M|20\/80|(19|20)\d{2})\b/g, '').replace(/\[(V|V2|Calc|Est)\]/g, '');

  it('ships live MSFT and CAT dossiers with filings and CIKs', () => {
    expect(dossiers.map((d) => d.ticker)).toEqual(['CAT', 'MSFT']);
    const cik = { MSFT: '0000789019', CAT: '0000018230' } as Record<string, string>;
    for (const d of dossiers) {
      expect(d.status).toBe('live');
      expect(d.secCik).toBe(cik[d.ticker]);
      expect(d.asOf).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(d.latestFilings.map((f) => f.form)).toEqual(['10-K', '10-Q']);
      for (const f of d.latestFilings) {
        expect(f.accession).toMatch(/^\d{10}-\d{2}-\d{6}$/);
        expect(f.filed).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      }
      d.focusConcepts.forEach((id) => expect(conceptById.has(id), id).toBe(true));
    }
  });

  it('has every required section filled in', () => {
    for (const d of dossiers) {
      expect(nonEmpty(d.hook.headline) && nonEmpty(d.hook.body)).toBe(true);
      expect(d.hook.facts.length).toBeGreaterThan(2);
      expect(d.drivers.length).toBeGreaterThanOrEqual(3);
      expect(d.forensics.length).toBeGreaterThanOrEqual(3);
      expect(d.takeaways.investor.length).toBeGreaterThan(0);
      expect(d.takeaways.executive.length).toBeGreaterThan(0);
      for (const t of [d.snapshot.annual, d.snapshot.quarter, d.snapshot.balance]) {
        expect(t.rows.length).toBeGreaterThan(3);
        t.rows.forEach((r) => expect(r.values, `${d.ticker} ${r.metric}`).toHaveLength(t.periods.length));
      }
      expect(d.snapshot.annual.periods).toHaveLength(5);
      expect(Object.keys(d.simulator.scenarios).sort()).toEqual(['base', 'bear', 'bull']);
    }
  });

  it('tags every figure with evidence and a known source', () => {
    for (const d of dossiers) {
      const sourceIds = new Set(d.sources.map((s) => s.id));
      expect(allUnique(d.sources.map((s) => s.id))).toBe(true);
      d.sources.forEach((s) => {
        expect(s.url).toMatch(/^https:\/\/[^\s]+$/);
        expect(EVIDENCE).toContain(s.tag);
      });
      const facts = allFacts(d);
      expect(allUnique(facts.map((f) => f.id))).toBe(true);
      for (const f of facts) {
        expect(EVIDENCE, f.id).toContain(f.tag);
        expect(UNITS, f.id).toContain(f.unit);
        expect(sourceIds.has(f.source), `${f.id} source ${f.source}`).toBe(true);
        expect(Number.isFinite(f.value), f.id).toBe(true);
        expect(nonEmpty(f.label) && nonEmpty(f.period), f.id).toBe(true);
        if (f.tag === '[Calc]') expect(nonEmpty(f.formula), `${f.id} needs a formula`).toBe(true);
        if (f.tag === '[V2]') expect(d.sources.find((s) => s.id === f.source)?.tag, f.id).toBe('[V2]');
      }
      const rows = [d.snapshot.annual, d.snapshot.quarter, d.snapshot.balance].flatMap((t) => t.rows);
      for (const r of rows) {
        expect(EVIDENCE).toContain(r.tag);
        expect(sourceIds.has(r.source), r.metric).toBe(true);
        if (r.tag === '[Calc]') expect(nonEmpty(r.formula), `${r.metric} needs a formula`).toBe(true);
      }
      d.latestFilings.forEach((f) => expect(sourceIds.has(f.source)).toBe(true));
      expect(sourceIds.has(d.simulator.baselineSource)).toBe(true);
    }
  });

  it('puts an evidence tag on every narrative sentence that states a figure', () => {
    for (const d of dossiers) {
      for (const text of narrative(d)) {
        if (/\d/.test(stripLabels(text))) expect(text, `${d.ticker}: ${text}`).toMatch(TAGGED);
      }
    }
  });

  it('marks every scenario driver as an [Est] assumption', () => {
    for (const d of dossiers) {
      for (const s of Object.values(d.simulator.scenarios)) {
        expect(s.rationale.startsWith('[Est]')).toBe(true);
        for (const v of [s.revenueGrowthPct, s.grossMarginPct, s.opexPct, s.capexPct]) {
          expect(Number.isFinite(v)).toBe(true);
        }
      }
      expect(d.simulator.note).toContain('[Est]');
    }
  });

  it('keeps [Calc] facts consistent with the snapshot inputs', () => {
    const msft = dossiers.find((d) => d.ticker === 'MSFT')!;
    const row = (name: string) => msft.snapshot.annual.rows.find((r) => r.metric === name)!.values;
    const cfo = row('Cash from operations');
    const capex = row('Additions to property and equipment');
    const fcf = row('Free cash flow');
    fcf.forEach((v, i) => expect(v).toBe((cfo[i] as number) - (capex[i] as number)));
    const fact = allFacts(msft).find((f) => f.id === 'msft-fcf-fy26')!;
    expect(fact.value).toBe(fcf[4]);
  });

  it('gives every simulator a sourced, dated Street benchmark', () => {
    for (const d of dossiers) {
      const sourceIds = new Set(d.sources.map((s) => s.id));
      expect(d.simulator.street.length, d.ticker).toBeGreaterThan(0);
      expect(allUnique(d.simulator.street.map((b) => b.label))).toBe(true);
      for (const b of d.simulator.street) {
        expect(['consensus', 'guidance']).toContain(b.kind);
        expect(EVIDENCE).toContain(b.tag);
        // An outside expectation is never a filed fact.
        expect(['[V2]', '[Est]'], `${d.ticker} ${b.label}`).toContain(b.tag);
        expect(sourceIds.has(b.source), `${d.ticker} ${b.label} source`).toBe(true);
        expect(b.asOf).toMatch(/^\d{4}-\d{2}-\d{2}$/);
        expect(b.asOf <= d.asOf, `${b.label} dated after the dossier`).toBe(true);
        expect(b.period).toBe(d.simulator.projectedYear);
        expect(Number.isFinite(b.revenueGrowthLowPct)).toBe(true);
        if (b.revenueGrowthHighPct !== null) expect(b.revenueGrowthHighPct).toBeGreaterThanOrEqual(b.revenueGrowthLowPct);
        if (b.kind === 'consensus') expect(b.tag).toBe('[V2]');
        if (b.eps) {
          expect(sourceIds.has(b.eps.source)).toBe(true);
          expect(b.eps.tag).toBe('[V2]');
          expect(d.sources.find((s) => s.id === b.eps!.source)?.tag).toBe('[V2]');
          expect(b.eps.value).toBeGreaterThan(0);
        }
      }
    }
  });

  it('reconciles the F-103 MSFT capex and buyback figures to their inputs', () => {
    const msft = dossiers.find((d) => d.ticker === 'MSFT')!;
    const facts = new Map(allFacts(msft).map((f) => [f.id, f.value]));
    const v = (id: string) => {
      expect(facts.has(id), id).toBe(true);
      return facts.get(id)!;
    };
    const capexRow = msft.snapshot.annual.rows.find((r) => r.metric === 'Additions to property and equipment')!.values;
    expect(v('msft-capex-fl-fy26')).toBe((capexRow[4] as number) + v('msft-fl-rou-fy26'));
    expect(v('msft-buyback-recon-fy26')).toBe(v('msft-buybacks') - v('msft-buybacks-mdna'));
    // The residual matches the disclosed tax-withholding repurchases to within rounding of the $B figure.
    expect(Math.abs(v('msft-buyback-recon-fy26') / 1000 - v('msft-buyback-tax-fy26'))).toBeLessThan(0.05);
    expect(Math.abs((v('msft-buyback-q1-cf') - v('msft-buyback-q1-program')) / 1000 - v('msft-buyback-q1-tax'))).toBeLessThan(0.05);
  });

  it('sizes the CAT Q3 2026 dealer inventory change', () => {
    const cat = dossiers.find((d) => d.ticker === 'CAT')!;
    const facts = new Map(allFacts(cat).map((f) => [f.id, f]));
    const q3 = facts.get('cat-dealer-ci-q3-26')!;
    expect(q3.unit).toBe('usd_b');
    expect(['[V]', '[V2]']).toContain(q3.tag);
    expect(facts.get('cat-dealer-ci-q3-yoy')!.value).toBeCloseTo(q3.value - facts.get('cat-dealer-ci-q3-25')!.value, 6);
  });

  it('matches the simulator baseline to the snapshot', () => {
    for (const d of dossiers) {
      const b = d.simulator.baseline;
      expect(b.grossProfit - b.opex).toBe(b.operatingIncome);
      const rev = d.snapshot.annual.rows[0].values.at(-1);
      expect(rev).toBe(b.revenue);
    }
  });
});

describe('resources.json', () => {
  it('has unique ids and valid enums', () => {
    expect(allUnique(resources.map((r) => r.id))).toBe(true);
    for (const r of resources) {
      expect(r.id).toMatch(ID);
      expect(TYPES).toContain(r.type);
      expect(STATUSES).toContain(r.status);
      expect(COSTS).toContain(r.cost);
      expect(r.domains.length).toBeGreaterThan(0);
      r.domains.forEach((d) => expect(DOMAINS).toContain(d));
      expect(nonEmpty(r.title) && nonEmpty(r.notes)).toBe(true);
      expect(r.addedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });

  it('uses https links, or null for books', () => {
    for (const r of resources) {
      if (r.type === 'Book') {
        expect(r.url).toBeNull();
        expect(nonEmpty(r.author)).toBe(true);
      } else {
        expect(r.url).toMatch(/^https:\/\/[^\s]+$/);
      }
    }
  });

  it('seeds the curated F-101 resource stack', () => {
    const want = [
      'sec-edgar',
      'sec-edgar-api',
      'edgartools',
      'last10k',
      'capedge',
      'seeking-alpha',
      'motley-fool-transcripts',
      'stock-analysis',
      'koyfin',
      'investor-gov-10k',
      'cfi',
      'wall-street-prep',
      'wall-street-oasis',
      'book-financial-shenanigans',
      'book-fsav',
      'book-interpretation-fs',
    ];
    const have = new Set(resources.map((r) => r.id));
    want.forEach((id) => expect(have.has(id), id).toBe(true));
  });
});
