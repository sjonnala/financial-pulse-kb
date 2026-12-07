import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import App from '../App';
import { concepts, dossiers, playbooks, resources } from '../lib/data';
import { THEME_STORAGE_KEY } from '../lib/theme';

const TOTAL = playbooks.length + concepts.length + dossiers.length + resources.length;

function tab(name: RegExp) {
  return screen.getByRole('button', { name });
}

function resultCount() {
  return screen.getByText(/^\d+ results?/).textContent ?? '';
}

let consoleError: MockInstance;
let consoleWarn: MockInstance;

beforeEach(() => {
  consoleError = vi.spyOn(console, 'error');
  consoleWarn = vi.spyOn(console, 'warn');
  window.localStorage.clear();
  window.history.replaceState(null, '', '/');
  delete document.documentElement.dataset.theme;
});

afterEach(() => {
  cleanup();
  // React key, prop-type and act() problems surface as console errors or warnings.
  expect(consoleError).not.toHaveBeenCalled();
  expect(consoleWarn).not.toHaveBeenCalled();
  vi.restoreAllMocks();
});

describe('App: search and filtering', () => {
  it('shows every record and all four module groups by default', () => {
    render(<App />);
    expect(resultCount()).toMatch(new RegExp(`^${TOTAL} results`));
    for (const name of ['Playbooks', 'Metric Matrix', 'Dossiers', 'Resources']) {
      expect(screen.getByRole('heading', { level: 2, name })).toBeTruthy();
    }
  });

  it('filters instantly as the user types and updates tab counts', () => {
    render(<App />);
    fireEvent.change(screen.getByLabelText('Search the knowledge base'), { target: { value: 'edgartools' } });
    expect(screen.getByRole('heading', { level: 3, name: /edgartools \(Python library\)/ })).toBeTruthy();
    expect(screen.queryByRole('heading', { level: 3, name: 'Gross margin' })).toBeNull();
    expect(within(tab(/^Resources/)).getByText(/\d+/).textContent).not.toBe('0');
  });

  it('shows an empty state when nothing matches', () => {
    render(<App />);
    fireEvent.change(screen.getByLabelText('Search the knowledge base'), { target: { value: 'zzqxnotaword' } });
    expect(screen.getByText(/No matches/)).toBeTruthy();
    expect(resultCount()).toMatch(/^0 results/);
  });

  it('switches to one module and filters concepts by category', () => {
    render(<App />);
    fireEvent.click(tab(/^Metric Matrix/));
    expect(resultCount()).toMatch(new RegExp(`^${concepts.length} results`));

    fireEvent.click(screen.getByRole('button', { name: 'Working Capital' }));
    const wc = concepts.filter((c) => c.category === 'Working Capital').length;
    expect(resultCount()).toMatch(new RegExp(`^${wc} result`));
    expect(screen.getByRole('heading', { level: 3, name: /Days sales outstanding/ })).toBeTruthy();
    expect(screen.queryByRole('heading', { level: 3, name: 'Gross margin' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    expect(resultCount()).toMatch(new RegExp(`^${concepts.length} results`));
  });

  it('shows both lenses on metric cards', () => {
    render(<App />);
    fireEvent.click(tab(/^Metric Matrix/));
    expect(screen.getAllByText('Investor / Trader Lens')).toHaveLength(concepts.length);
    expect(screen.getAllByText('Executive Career Lens')).toHaveLength(concepts.length);
  });

  it('filters resources by domain and status', () => {
    render(<App />);
    fireEvent.click(tab(/^Resources/));
    fireEvent.click(screen.getByRole('button', { name: 'forensics' }));
    const forensics = resources.filter((r) => r.domains.includes('forensics')).length;
    expect(resultCount()).toMatch(new RegExp(`^${forensics} result`));

    fireEvent.click(screen.getByRole('button', { name: 'Distilled' }));
    const distilled = resources.filter((r) => r.domains.includes('forensics') && r.status === 'Distilled').length;
    expect(resultCount()).toMatch(new RegExp(`^${distilled} result`));
  });

  it('renders live, evidence-tagged dossiers with the legend', () => {
    render(<App />);
    fireEvent.click(tab(/^Dossiers/));
    expect(screen.queryByText(/Placeholder/)).toBeNull();
    expect(screen.getAllByText(/Figures as of/)).toHaveLength(dossiers.length);
    const legend = screen.getByRole('complementary', { name: 'Evidence tag legend' });
    for (const t of ['[V]', '[V2]', '[Calc]', '[Est]']) {
      expect(within(legend).getByText(t)).toBeTruthy();
    }
    for (const d of dossiers) {
      const card = screen.getByRole('article', { name: new RegExp(`${d.ticker}`) });
      for (const heading of ['10-K / 10-Q hook', '20/80 drivers', 'Reality check and forensic flags', 'Historical 3-statement snapshot', 'Dual-lens takeaways']) {
        expect(within(card).getByRole('heading', { level: 4, name: heading })).toBeTruthy();
      }
      expect(within(card).getByRole('region', { name: `${d.ticker} forecast driver simulator` })).toBeTruthy();
      expect(within(card).getByRole('table', { name: new RegExp(`${d.ticker} Fiscal years ended`) })).toBeTruthy();
    }
  });

  it('keeps the tab and query in the URL hash and restores them on load', () => {
    render(<App />);
    fireEvent.click(tab(/^Resources/));
    fireEvent.change(screen.getByLabelText('Search the knowledge base'), { target: { value: 'sec' } });
    expect(window.location.hash).toBe('#/resources?q=sec');
    cleanup();

    window.history.replaceState(null, '', '/#/concepts?q=margin');
    render(<App />);
    expect((screen.getByLabelText('Search the knowledge base') as HTMLInputElement).value).toBe('margin');
    expect(tab(/^Metric Matrix/).getAttribute('aria-pressed')).toBe('true');
  });

  it('focuses search when "/" is pressed outside a field', () => {
    render(<App />);
    act(() => {
      fireEvent.keyDown(document.body, { key: '/' });
    });
    expect(document.activeElement).toBe(screen.getByLabelText('Search the knowledge base'));
  });
});

describe('App: theme toggle', () => {
  it('defaults to Archival Light and toggles to Obsidian Dark and back', () => {
    render(<App />);
    expect(document.documentElement.dataset.theme).toBe('light');
    fireEvent.click(screen.getByRole('button', { name: 'Switch to Obsidian Dark theme' }));
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');
    fireEvent.click(screen.getByRole('button', { name: 'Switch to Archival Light theme' }));
    expect(document.documentElement.dataset.theme).toBe('light');
  });

  it('restores a saved theme on load', () => {
    window.localStorage.setItem(THEME_STORAGE_KEY, 'dark');
    render(<App />);
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(screen.getByRole('button', { name: 'Switch to Archival Light theme' })).toBeTruthy();
  });
});
