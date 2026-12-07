import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { ForecastSimulator } from '../components/ForecastSimulator';
import { dossiers } from '../lib/data';
import { project, scenarioResults } from '../lib/forecast';
import { usdM } from '../lib/format';

let consoleError: MockInstance;
beforeEach(() => {
  consoleError = vi.spyOn(console, 'error');
});
afterEach(() => {
  cleanup();
  expect(consoleError).not.toHaveBeenCalled();
  vi.restoreAllMocks();
});

const fcfCell = (ticker: string) => screen.getByTestId(`${ticker}-out-Free cash flow`).textContent;

describe('ForecastSimulator', () => {
  for (const d of dossiers) {
    const spec = d.simulator;
    const results = scenarioResults(spec);

    it(`${d.ticker}: starts on the base case and switches scenarios`, () => {
      render(<ForecastSimulator spec={spec} ticker={d.ticker} />);
      const group = screen.getByRole('group', { name: `${d.ticker} scenario` });
      expect(within(group).getByRole('button', { name: 'Base' }).getAttribute('aria-pressed')).toBe('true');
      expect(fcfCell(d.ticker)).toBe(usdM(results.base.freeCashFlow));

      fireEvent.click(within(group).getByRole('button', { name: 'Bull' }));
      expect(within(group).getByRole('button', { name: 'Bull' }).getAttribute('aria-pressed')).toBe('true');
      expect(fcfCell(d.ticker)).toBe(usdM(results.bull.freeCashFlow));
      expect(screen.getByText(spec.scenarios.bull.rationale)).toBeTruthy();

      fireEvent.click(within(group).getByRole('button', { name: 'Bear' }));
      expect(fcfCell(d.ticker)).toBe(usdM(results.bear.freeCashFlow));
    });

    it(`${d.ticker}: a slider change recomputes outputs and marks the case custom`, () => {
      render(<ForecastSimulator spec={spec} ticker={d.ticker} />);
      const capex = screen.getByRole('slider', { name: /Capital spending, % of revenue/ }) as HTMLInputElement;
      const next = spec.scenarios.base.capexPct + 2;
      fireEvent.change(capex, { target: { value: String(next) } });
      const expected = project(spec.baseline, { ...spec.scenarios.base, capexPct: next });
      expect(fcfCell(d.ticker)).toBe(usdM(expected.freeCashFlow));
      expect(expected.freeCashFlow).toBeLessThan(results.base.freeCashFlow);
      const group = screen.getByRole('group', { name: `${d.ticker} scenario` });
      for (const name of ['Bull', 'Base', 'Bear']) {
        expect(within(group).getByRole('button', { name }).getAttribute('aria-pressed')).toBe('false');
      }
      expect(screen.getByRole('columnheader', { name: new RegExp(`Custom ${spec.projectedYear}`) })).toBeTruthy();

      fireEvent.click(screen.getByRole('button', { name: 'Reset to base' }));
      expect(fcfCell(d.ticker)).toBe(usdM(results.base.freeCashFlow));
    });

    it(`${d.ticker}: labels every slider and shows sensitivity and the scenario spread`, () => {
      render(<ForecastSimulator spec={spec} ticker={d.ticker} />);
      expect(screen.getAllByRole('slider')).toHaveLength(4);
      const sens = screen.getByRole('table', { name: `${d.ticker} sensitivity` });
      expect(within(sens).getAllByRole('row')).toHaveLength(5);
      const spread = screen.getByRole('table', { name: `${d.ticker} scenario spread` });
      expect(within(spread).getByText(usdM(results.bear.freeCashFlow))).toBeTruthy();
    });
  }

  it('MSFT: holds each case against the Street consensus and the company outlook', () => {
    const d = dossiers.find((x) => x.ticker === 'MSFT')!;
    render(<ForecastSimulator spec={d.simulator} ticker="MSFT" sources={d.sources} />);
    const table = screen.getByRole('table', { name: 'MSFT Street benchmark' });
    expect(within(table).getAllByRole('row')).toHaveLength(1 + d.simulator.street.length);
    // Base case growth sits below the consensus point and inside the open-ended outlook.
    expect(screen.getByTestId('MSFT-street-consensus').textContent).toMatch(/^Below by 2\.3 pts \(-\$/);
    expect(screen.getByTestId('MSFT-street-guidance').textContent).toBe('Within');
    fireEvent.click(screen.getByRole('button', { name: 'Bull' }));
    expect(screen.getByTestId('MSFT-street-consensus').textContent).toMatch(/^Above by 1\.7 pts/);
    const spread = screen.getByRole('table', { name: 'MSFT scenario spread' });
    expect(within(spread).getByRole('columnheader', { name: /Revenue vs street revenue consensus/ })).toBeTruthy();
    expect(screen.getByRole('link', { name: /24\/7 Wall St\./ })).toBeTruthy();
  });

  it('CAT: shows the guidance range and the EPS consensus with its source', () => {
    const d = dossiers.find((x) => x.ticker === 'CAT')!;
    render(<ForecastSimulator spec={d.simulator} ticker="CAT" sources={d.sources} />);
    expect(screen.getByTestId('CAT-street-guidance').textContent).toBe('Within');
    fireEvent.click(screen.getByRole('button', { name: 'Bear' }));
    expect(screen.getByTestId('CAT-street-guidance').textContent).toMatch(/^Below by 4\.0 pts/);
    expect(screen.getByText(/14\.0% to 19\.0%/)).toBeTruthy();
    expect(screen.getByText(/\$27\.33/)).toBeTruthy();
    expect(screen.getByRole('link', { name: /Barchart via Yahoo Finance/ })).toBeTruthy();
  });
});
