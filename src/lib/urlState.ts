import type { ModuleKey } from '../types';

export type Tab = ModuleKey | 'all';
const TABS: Tab[] = ['all', 'playbooks', 'concepts', 'dossiers', 'resources'];

export interface UrlState {
  tab: Tab;
  q: string;
}

/** Reads state from a hash like "#/resources?q=edgar". */
export function readHash(hash: string): UrlState {
  const raw = hash.replace(/^#\/?/, '');
  const [path, query = ''] = raw.split('?');
  const tab = (TABS as string[]).includes(path) ? (path as Tab) : 'all';
  const q = new URLSearchParams(query).get('q') ?? '';
  return { tab, q };
}

export function writeHash({ tab, q }: UrlState): string {
  const params = q ? `?${new URLSearchParams({ q }).toString()}` : '';
  return `#/${tab}${params}`;
}
