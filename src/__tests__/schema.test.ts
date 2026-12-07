import { describe, expect, it } from 'vitest';
import { concepts, conceptById, dossiers, playbooks, resources } from '../lib/data';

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
  it('scaffolds MSFT and CAT as clearly marked placeholders for F-102', () => {
    expect(dossiers.map((d) => d.ticker)).toEqual(['CAT', 'MSFT']);
    for (const d of dossiers) {
      expect(d.status).toBe('placeholder');
      expect(d.plannedFor).toBe('F-102');
      expect(d.secCik).toMatch(/^\d{10}$/);
      d.focusConcepts.forEach((id) => expect(conceptById.has(id), id).toBe(true));
    }
  });

  it('uses only the four evidence tags and keeps sections planned', () => {
    for (const d of dossiers) {
      expect(allUnique(d.sections.map((s) => s.id))).toBe(true);
      for (const s of d.sections) {
        expect(s.status).toBe('planned');
        expect(s.expectedEvidence.length).toBeGreaterThan(0);
        s.expectedEvidence.forEach((e) => expect(EVIDENCE).toContain(e));
      }
    }
  });

  it('contains no reported figures yet (placeholders only)', () => {
    const text = JSON.stringify(dossiers);
    expect(text).not.toMatch(/\$\s?\d/);
    expect(text).not.toMatch(/\d+(\.\d+)?\s?(billion|million|%)/i);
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
