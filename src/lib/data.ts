import playbooksJson from '../data/playbooks.json';
import conceptsJson from '../data/concepts.json';
import resourcesJson from '../data/resources.json';
import type { Concept, Dossier, Playbook, Resource } from '../types';

const dossierModules = import.meta.glob<{ default: Dossier }>('../data/dossiers/*.json', { eager: true });

export const playbooks = playbooksJson as Playbook[];
export const concepts = conceptsJson as Concept[];
export const resources = resourcesJson as Resource[];
export const dossiers: Dossier[] = Object.values(dossierModules)
  .map((m) => m.default)
  .sort((a, b) => a.ticker.localeCompare(b.ticker));

export const conceptById = new Map(concepts.map((c) => [c.id, c]));
