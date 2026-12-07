import { describe, expect, it } from 'vitest';
import { concepts, dossiers, playbooks, resources } from '../lib/data';
import { buildIndex, search } from '../lib/search';

const index = buildIndex({ playbooks, concepts, dossiers, resources });
const ids = (docs: { id: string }[]) => docs.map((d) => d.id);

describe('search', () => {
  it('indexes every record from all four modules', () => {
    expect(index).toHaveLength(playbooks.length + concepts.length + dossiers.length + resources.length);
    expect(new Set(index.map((d) => d.module))).toEqual(new Set(['playbooks', 'concepts', 'dossiers', 'resources']));
  });

  it('returns everything for an empty or whitespace query', () => {
    expect(search(index, '')).toHaveLength(index.length);
    expect(search(index, '   ')).toHaveLength(index.length);
  });

  it('ranks title matches first', () => {
    const results = search(index, 'dso');
    expect(results[0].id).toBe('dso');
  });

  it('requires every term to match (AND)', () => {
    const results = search(index, 'inventory dealer');
    expect(results.length).toBeGreaterThan(0);
    for (const doc of results) {
      const text = `${doc.titleText} ${doc.bodyText}`;
      expect(text).toContain('inventory');
      expect(text).toContain('dealer');
    }
  });

  it('is case-insensitive and ignores punctuation', () => {
    expect(ids(search(index, 'RPO'))).toEqual(ids(search(index, 'rpo')));
    expect(ids(search(index, 'edgartools!'))).toContain('edgartools');
  });

  it('searches across modules: a ticker finds its dossier, a concept finds playbooks too', () => {
    expect(ids(search(index, 'MSFT'))).toContain('msft');
    const sbc = search(index, 'stock-based compensation');
    expect(sbc.some((d) => d.module === 'concepts')).toBe(true);
    expect(sbc.some((d) => d.module === 'playbooks')).toBe(true);
  });

  it('indexes dossier content: hook, drivers, forensic flags and takeaways', () => {
    const dossierIds = (q: string) => ids(search(index, q, { module: 'dossiers' }));
    expect(dossierIds('dealer inventory')).toEqual(['cat']);
    expect(dossierIds('Cat Financial past dues')).toEqual(['cat']);
    expect(dossierIds('remaining performance obligation unearned')).toContain('msft');
    expect(dossierIds('Azure')).toEqual(['msft']);
    expect(dossierIds('Power & Energy')).toEqual(['cat']);
    expect(dossierIds('Agents and Infra')).toEqual(['msft']);
    expect(dossierIds('bull bear simulator').sort()).toEqual(['cat', 'msft']);
    expect(dossierIds('[V2]').sort()).toEqual(['cat', 'msft']);
  });

  it('restricts results to one module', () => {
    const results = search(index, 'cash', { module: 'resources' });
    expect(results.every((d) => d.module === 'resources')).toBe(true);
  });

  it('applies facet filters with OR inside a facet and AND across facets', () => {
    const wc = search(index, '', { module: 'concepts', facets: { category: ['Working Capital'] } });
    expect(wc.length).toBe(concepts.filter((c) => c.category === 'Working Capital').length);

    const transcriptsQueued = search(index, '', {
      module: 'resources',
      facets: { domain: ['transcripts'], status: ['Queued'] },
    });
    expect(transcriptsQueued.length).toBe(
      resources.filter((r) => r.domains.includes('transcripts') && r.status === 'Queued').length,
    );

    const none = search(index, '', { module: 'resources', facets: { status: ['Distilled'] } });
    expect(none.length).toBe(resources.filter((r) => r.status === 'Distilled').length);
  });

  it('ignores empty facet selections', () => {
    expect(search(index, '', { module: 'concepts', facets: { category: [] } })).toHaveLength(concepts.length);
  });

  it('returns nothing for a term that appears nowhere', () => {
    expect(search(index, 'zzqxnotaword')).toEqual([]);
  });
});
