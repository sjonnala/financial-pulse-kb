import { createHash } from 'node:crypto';
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { ConceptCard } from '../components/Cards';
import { concepts, mbaConceptById, mbaTree, shortMbaTitle } from '../lib/data';
import { buildIndex, search } from '../lib/search';
import { dossiers, playbooks, resources } from '../lib/data';

/** Pinned in WaveM9-KB-Skill-Tree-106.md: mba-business-os at the merge of PR #11 (35b6027). */
const PINNED_HASH = 'sha256:7009691036c5da76a356ecdfad7b53ce173c3bc73bbcb51f87543f56a7259904';
const ID = /^[a-z]+[0-9]+-[0-9]{2}-[a-z0-9]+(-[a-z0-9]+)*$/;

function conceptSetHash(rows: Array<{ id: string; pillarId: string; courseCode: string }>): string {
  const lines = rows.map((r) => `${r.id}|${r.pillarId}|${r.courseCode}\n`).sort();
  return `sha256:${createHash('sha256').update(lines.join(''), 'utf8').digest('hex')}`;
}

afterEach(cleanup);

describe('pinned MBA skill tree', () => {
  it('holds exactly the 106 pinned concepts, matching the published set hash', () => {
    expect(mbaTree.count).toBe(106);
    expect(mbaTree.concepts).toHaveLength(106);
    expect(new Set(mbaTree.concepts.map((c) => c.id)).size).toBe(106);
    expect(mbaTree.conceptSetHash).toBe(PINNED_HASH);
    expect(conceptSetHash(mbaTree.concepts)).toBe(PINNED_HASH);
  });

  it('records where the pin came from and links to the live portal', () => {
    expect(mbaTree.repo).toBe('sjonnala/mba-business-os');
    expect(mbaTree.commit).toMatch(/^[0-9a-f]{7,40}$/);
    expect(mbaTree.portalUrl).toBe('https://sjonnala.github.io/mba-business-os/');
    for (const c of mbaTree.concepts) {
      expect(c.id).toMatch(ID);
      expect(c.pillarId).toMatch(/^P[1-5]$/);
      expect(c.title.trim().length).toBeGreaterThan(0);
    }
  });
});

describe('concepts.json mbaConceptIds', () => {
  it('cross-links every metric to at least one valid, unique id from the 106-concept tree', () => {
    for (const c of concepts) {
      expect(Array.isArray(c.mbaConceptIds), c.id).toBe(true);
      expect(c.mbaConceptIds.length, c.id).toBeGreaterThan(0);
      expect(new Set(c.mbaConceptIds).size, `${c.id} duplicates`).toBe(c.mbaConceptIds.length);
      for (const id of c.mbaConceptIds) {
        expect(id, c.id).toMatch(ID);
        expect(mbaConceptById.has(id), `${c.id} -> ${id} is not in the pinned tree`).toBe(true);
      }
    }
  });

  it('rejects an id that is not in the tree', () => {
    expect(mbaConceptById.has('a500-99-not-a-concept')).toBe(false);
  });
});

describe('MBA concept pills', () => {
  it('renders a labelled pill per id that opens the portal', () => {
    const dso = concepts.find((c) => c.id === 'dso')!;
    render(<ConceptCard c={dso} />);
    const region = screen.getByRole('region', { name: `MBA Business OS concepts for ${dso.name}` });
    const links = within(region).getAllByRole('link');
    expect(links).toHaveLength(dso.mbaConceptIds.length);
    links.forEach((a, i) => {
      const id = dso.mbaConceptIds[i];
      const mba = mbaConceptById.get(id)!;
      expect(a.getAttribute('href')).toBe(mbaTree.portalUrl);
      expect(a.getAttribute('target')).toBe('_blank');
      expect(a.getAttribute('rel')).toBe('noopener noreferrer');
      expect(a.getAttribute('data-concept-id')).toBe(id);
      expect(a.getAttribute('title')).toContain(id);
      expect(a.textContent).toBe(`${mba.courseCode} ${shortMbaTitle(mba.title)}`);
    });
  });

  it('shortens long course titles at the first subtitle', () => {
    expect(shortMbaTitle('Statement of Cash Flows & Free Cash Flow (Why Profitable Companies Go Bankrupt)')).toBe(
      'Statement of Cash Flows & Free Cash Flow',
    );
    expect(shortMbaTitle('Forensic Distress and Manipulation Scores: Altman Z')).toBe('Forensic Distress and Manipulation Scores');
    expect(shortMbaTitle('Marginal Cost and Diminishing Returns')).toBe('Marginal Cost and Diminishing Returns');
  });

  it('makes metrics findable by the linked course concept', () => {
    const index = buildIndex({ playbooks, concepts, dossiers, resources });
    const ids = search(index, 'altman', { module: 'concepts' }).map((d) => d.id);
    expect(ids).toEqual(expect.arrayContaining(['dso', 'debt-maturity-wall']));
  });
});
