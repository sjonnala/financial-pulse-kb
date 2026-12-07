import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import App from '../App';
import { concepts } from '../lib/data';

function tab(name: RegExp) {
  return screen.getByRole('button', { name });
}

function pressed(name: RegExp | string) {
  return screen.getByRole('button', { name }).getAttribute('aria-pressed');
}

function searchBox() {
  return screen.getByLabelText('Search the knowledge base') as HTMLInputElement;
}

/** Runs history.back()/forward() and waits for the browser's popstate, as a real Back press would. */
async function traverse(direction: 'back' | 'forward') {
  await act(async () => {
    const popped = new Promise<void>((resolve) => window.addEventListener('popstate', () => resolve(), { once: true }));
    window.history[direction]();
    await popped;
  });
}

let consoleError: MockInstance;
let consoleWarn: MockInstance;

beforeEach(() => {
  consoleError = vi.spyOn(console, 'error');
  consoleWarn = vi.spyOn(console, 'warn');
  window.localStorage.clear();
  window.history.replaceState(null, '', '/');
});

afterEach(() => {
  cleanup();
  expect(consoleError).not.toHaveBeenCalled();
  expect(consoleWarn).not.toHaveBeenCalled();
  vi.restoreAllMocks();
});

describe('App: Back and Forward', () => {
  it('normalizes the address on load without adding a history entry', () => {
    const pushSpy = vi.spyOn(window.history, 'pushState');
    render(<App />);
    expect(window.location.hash).toBe('#/all');
    expect(pushSpy).not.toHaveBeenCalled();
  });

  it('steps back and forward through tab changes', async () => {
    render(<App />);
    fireEvent.click(tab(/^Metric Matrix/));
    fireEvent.click(tab(/^Resources/));
    expect(window.location.hash).toBe('#/resources');

    await traverse('back');
    expect(window.location.hash).toBe('#/concepts');
    expect(tab(/^Metric Matrix/).getAttribute('aria-pressed')).toBe('true');

    await traverse('back');
    expect(window.location.hash).toBe('#/all');
    expect(tab(/^All/).getAttribute('aria-pressed')).toBe('true');

    await traverse('forward');
    expect(tab(/^Metric Matrix/).getAttribute('aria-pressed')).toBe('true');
    await traverse('forward');
    expect(tab(/^Resources/).getAttribute('aria-pressed')).toBe('true');
  });

  it('records each filter chip in history and restores it on Back', async () => {
    render(<App />);
    fireEvent.click(tab(/^Metric Matrix/));
    fireEvent.click(screen.getByRole('button', { name: 'Working Capital' }));
    fireEvent.click(screen.getByRole('button', { name: 'Profitability' }));
    expect(window.location.hash).toBe('#/concepts?category=Working+Capital&category=Profitability');

    await traverse('back');
    expect(pressed('Working Capital')).toBe('true');
    expect(pressed('Profitability')).toBe('false');
    const wc = concepts.filter((c) => c.category === 'Working Capital').length;
    expect(screen.getByText(/^\d+ results?/).textContent).toMatch(new RegExp(`^${wc} result`));

    await traverse('back');
    expect(pressed('Working Capital')).toBe('false');
    expect(screen.getByText(/^\d+ results?/).textContent).toMatch(new RegExp(`^${concepts.length} results`));
  });

  it('collapses a run of keystrokes into one entry, so one Back clears the search', async () => {
    const pushSpy = vi.spyOn(window.history, 'pushState');
    render(<App />);
    fireEvent.click(tab(/^Resources/));
    for (const value of ['s', 'se', 'sec']) fireEvent.change(searchBox(), { target: { value } });
    expect(window.location.hash).toBe('#/resources?q=sec');
    // One entry for the tab, one for the whole search.
    expect(pushSpy).toHaveBeenCalledTimes(2);

    await traverse('back');
    expect(searchBox().value).toBe('');
    expect(tab(/^Resources/).getAttribute('aria-pressed')).toBe('true');

    await traverse('forward');
    expect(searchBox().value).toBe('sec');
  });

  it('starts a new entry for a new search after a tab change', async () => {
    render(<App />);
    fireEvent.change(searchBox(), { target: { value: 'dso' } });
    fireEvent.click(tab(/^Metric Matrix/));
    fireEvent.change(searchBox(), { target: { value: 'margin' } });

    await traverse('back');
    expect(searchBox().value).toBe('dso');
    expect(tab(/^Metric Matrix/).getAttribute('aria-pressed')).toBe('true');

    await traverse('back');
    expect(tab(/^All/).getAttribute('aria-pressed')).toBe('true');
    expect(searchBox().value).toBe('dso');
  });

  it('follows a hand-edited address without writing back or looping', () => {
    render(<App />);
    const pushSpy = vi.spyOn(window.history, 'pushState');
    const replaceSpy = vi.spyOn(window.history, 'replaceState');
    act(() => {
      window.location.hash = '#/resources?domain=forensics';
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
    expect(tab(/^Resources/).getAttribute('aria-pressed')).toBe('true');
    expect(pressed('forensics')).toBe('true');
    expect(pushSpy).not.toHaveBeenCalled();
    expect(replaceSpy).not.toHaveBeenCalled();
  });

  it('pushes nothing when a click does not change the view', () => {
    render(<App />);
    const pushSpy = vi.spyOn(window.history, 'pushState');
    fireEvent.click(tab(/^All/));
    expect(pushSpy).not.toHaveBeenCalled();
  });
});
