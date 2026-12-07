import type { ModuleKey } from '../types';

export type Tab = ModuleKey | 'all';
const TABS: Tab[] = ['all', 'playbooks', 'concepts', 'dossiers', 'resources'];

/** Everything a visitor can change that should survive a reload and Back/Forward. */
export interface UrlState {
  tab: Tab;
  q: string;
  /** Metric Matrix category chips. */
  category: string[];
  /** Resource domain chips. */
  domain: string[];
  /** Resource status chips. */
  status: string[];
}

export const EMPTY_STATE: UrlState = { tab: 'all', q: '', category: [], domain: [], status: [] };

/** Filter keys, in the order they are written to the hash. */
const LIST_KEYS = ['category', 'domain', 'status'] as const;
type ListKey = (typeof LIST_KEYS)[number];

/**
 * Reads state from a hash like "#/resources?q=edgar&domain=forensics&status=Distilled".
 * Repeated keys carry multiple values. Unknown tabs fall back to "all".
 */
export function readHash(hash: string): UrlState {
  const raw = hash.replace(/^#\/?/, '');
  const qIndex = raw.indexOf('?');
  const path = qIndex === -1 ? raw : raw.slice(0, qIndex);
  const params = new URLSearchParams(qIndex === -1 ? '' : raw.slice(qIndex + 1));
  const tab = (TABS as string[]).includes(path) ? (path as Tab) : 'all';
  const lists = Object.fromEntries(
    LIST_KEYS.map((k) => [k, uniq(params.getAll(k).filter((v) => v.length > 0))]),
  ) as Record<ListKey, string[]>;
  return { tab, q: params.get('q') ?? '', ...lists };
}

/** Writes state as a hash. Empty values are omitted so the default view is just "#/all". */
export function writeHash(state: UrlState): string {
  const params = new URLSearchParams();
  if (state.q) params.set('q', state.q);
  for (const k of LIST_KEYS) state[k].forEach((v) => params.append(k, v));
  const qs = params.toString();
  return `#/${state.tab}${qs ? `?${qs}` : ''}`;
}

export function sameState(a: UrlState, b: UrlState): boolean {
  return writeHash(a) === writeHash(b);
}

/** How a state change should land in browser history. */
export type ChangeKind = 'nav' | 'typing';

/**
 * Decides whether a change gets its own history entry.
 * Tab and filter changes always push, so Back steps through them one at a time.
 * A run of keystrokes collapses into one entry: the first keystroke pushes, the rest replace.
 */
export function historyMode(kind: ChangeKind, previous: ChangeKind | null): 'push' | 'replace' {
  return kind === 'typing' && previous === 'typing' ? 'replace' : 'push';
}

function uniq(values: string[]): string[] {
  return Array.from(new Set(values));
}
