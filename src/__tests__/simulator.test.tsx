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
});
