import { describe, expect, it } from 'vitest';
import { EMPTY_STATE, historyMode, readHash, sameState, writeHash } from '../lib/urlState';

describe('urlState: hash round trip', () => {
  it('writes the default view as a bare tab path', () => {
    expect(writeHash(EMPTY_STATE)).toBe('#/all');
  });

  it('round-trips tab, query and every filter, including repeated values', () => {
    const state = {
      tab: 'resources' as const,
      q: 'cash flow & capex',
      category: [],
      domain: ['forensics', 'filings'],
      status: ['Distilled'],
    };
    const hash = writeHash(state);
    expect(hash).toBe('#/resources?q=cash+flow+%26+capex&domain=forensics&domain=filings&status=Distilled');
    expect(readHash(hash)).toEqual(state);
  });

  it('keeps category names with spaces and ampersands intact', () => {
    const state = { ...EMPTY_STATE, tab: 'concepts' as const, category: ['Revenue & Backlog', 'Working Capital'] };
    expect(readHash(writeHash(state))).toEqual(state);
  });

  it('falls back to "all" for unknown tabs and ignores empty or duplicate values', () => {
    expect(readHash('#/nope?q=x').tab).toBe('all');
    expect(readHash('').tab).toBe('all');
    expect(readHash('#/concepts?category=&category=Profitability&category=Profitability').category).toEqual([
      'Profitability',
    ]);
  });

  it('reads the older "#/tab?q=" links unchanged', () => {
    expect(readHash('#/resources?q=sec')).toEqual({ ...EMPTY_STATE, tab: 'resources', q: 'sec' });
  });

  it('compares states by their canonical hash', () => {
    expect(sameState(readHash('#/all'), EMPTY_STATE)).toBe(true);
    expect(sameState(readHash('#/all?q=a'), EMPTY_STATE)).toBe(false);
  });
});

describe('urlState: history mode', () => {
  it('pushes navigation and the first keystroke, replaces later keystrokes', () => {
    expect(historyMode('nav', null)).toBe('push');
    expect(historyMode('nav', 'typing')).toBe('push');
    expect(historyMode('typing', 'nav')).toBe('push');
    expect(historyMode('typing', null)).toBe('push');
    expect(historyMode('typing', 'typing')).toBe('replace');
  });
});
