import { describe, expect, it } from 'vitest';
import { dossiers } from '../lib/data';
import {
  baselineDrivers,
  baselineResult,
  cashConversion,
  clampDrivers,
  DRIVER_DIRECTION,
  DRIVER_KEYS,
  driverRanges,
  project,
  scenarioResults,
  sensitivity,
} from '../lib/forecast';
import { formatValue, pct, signedPts, signedUsdM, usdM } from '../lib/format';
import type { ForecastBaseline } from '../types';

const toy: ForecastBaseline = {
  revenue: 1000,
  grossProfit: 600,
  opex: 300,
  operatingIncome: 300,
  operatingCashFlow: 340,
  depreciation: 100,
  capex: 150,
};

describe('forecast math', () => {
  it('reproduces the baseline year when drivers equal its own ratios and growth is zero', () => {
    const r = project(toy, baselineDrivers(toy));
    expect(r.revenue).toBeCloseTo(1000);
    expect(r.operatingIncome).toBeCloseTo(300);
    expect(r.operatingCashFlow).toBeCloseTo(340);
    expect(r.freeCashFlow).toBeCloseTo(190);
    expect(r.fcfMarginPct).toBeCloseTo(19);
    expect(baselineResult(toy).freeCashFlow).toBe(190);
  });

  it('computes each line from the drivers', () => {
    const r = project(toy, { revenueGrowthPct: 10, grossMarginPct: 50, opexPct: 20, capexPct: 10 });
    const k = cashConversion(toy); // (340 - 100) / 300 = 0.8
    expect(k).toBeCloseTo(0.8);
    expect(r.revenue).toBeCloseTo(1100);
    expect(r.grossProfit).toBeCloseTo(550);
    expect(r.opex).toBeCloseTo(220);
    expect(r.operatingIncome).toBeCloseTo(330);
    expect(r.operatingMarginPct).toBeCloseTo(30);
    expect(r.depreciation).toBeCloseTo(110);
    expect(r.operatingCashFlow).toBeCloseTo(330 * 0.8 + 110);
    expect(r.capex).toBeCloseTo(110);
    expect(r.freeCashFlow).toBeCloseTo(330 * 0.8 + 110 - 110);
  });

  it('moves FCF in the expected direction for each driver', () => {
    const d = { revenueGrowthPct: 10, grossMarginPct: 50, opexPct: 20, capexPct: 10 };
    for (const s of sensitivity(toy, d)) {
      expect(Math.sign(s.fcfPerPoint), s.driver).toBe(DRIVER_DIRECTION[s.driver]);
    }
    const byKey = Object.fromEntries(sensitivity(toy, d).map((s) => [s.driver, s]));
    // One point of capex on 1,100 of revenue is 11.
    expect(byKey.capexPct.fcfPerPoint).toBeCloseTo(-11);
    expect(byKey.capexPct.operatingIncomePerPoint).toBeCloseTo(0);
    // One point of gross margin adds 11 of operating income, converted at k = 0.8.
    expect(byKey.grossMarginPct.fcfPerPoint).toBeCloseTo(8.8);
  });

  it('keeps sliders inside their ranges', () => {
    const spec = dossiers[0].simulator;
    const ranges = driverRanges(spec);
    const c = clampDrivers({ revenueGrowthPct: 999, grossMarginPct: -5, opexPct: 10, capexPct: 10 }, ranges);
    expect(c.revenueGrowthPct).toBe(ranges.revenueGrowthPct.max);
    expect(c.grossMarginPct).toBe(ranges.grossMarginPct.min);
  });
});

describe('dossier simulators', () => {
  for (const d of dossiers) {
    const spec = d.simulator;
    it(`${d.ticker}: baseline drivers reproduce ${spec.baseYear} reported CFO and FCF`, () => {
      const r = project(spec.baseline, baselineDrivers(spec.baseline));
      expect(r.operatingIncome).toBeCloseTo(spec.baseline.operatingIncome, 6);
      expect(r.operatingCashFlow).toBeCloseTo(spec.baseline.operatingCashFlow, 6);
      expect(r.freeCashFlow).toBeCloseTo(spec.baseline.operatingCashFlow - spec.baseline.capex, 6);
    });

    it(`${d.ticker}: bull beats base beats bear on operating income and FCF`, () => {
      const s = scenarioResults(spec);
      expect(s.bull.operatingIncome).toBeGreaterThan(s.base.operatingIncome);
      expect(s.base.operatingIncome).toBeGreaterThan(s.bear.operatingIncome);
      expect(s.bull.freeCashFlow).toBeGreaterThan(s.base.freeCashFlow);
      expect(s.base.freeCashFlow).toBeGreaterThan(s.bear.freeCashFlow);
    });

    it(`${d.ticker}: every scenario and the baseline sit inside the slider ranges`, () => {
      const ranges = driverRanges(spec);
      const all = [baselineDrivers(spec.baseline), ...Object.values(spec.scenarios)];
      for (const drivers of all) {
        for (const k of DRIVER_KEYS) {
          expect(drivers[k]).toBeGreaterThanOrEqual(ranges[k].min);
          expect(drivers[k]).toBeLessThanOrEqual(ranges[k].max);
        }
      }
    });
  }
});

describe('formatting', () => {
  it('formats USD millions, percents and deltas', () => {
    expect(usdM(331839)).toBe('$331.8B');
    expect(usdM(663)).toBe('$663M');
    expect(usdM(-4901)).toBe('-$4.9B');
    expect(signedUsdM(3318)).toBe('+$3.3B');
    expect(signedUsdM(-110)).toBe('-$110M');
    expect(signedUsdM(0)).toBe('$0.0B');
    expect(pct(46.78)).toBe('46.8%');
    expect(signedPts(-0.04)).toBe('0.0 pts');
    expect(signedPts(1.25)).toBe('+1.3 pts');
    expect(formatValue(147.9, 'days')).toBe('147.9 days');
    expect(formatValue(9.03, 'ratio')).toBe('9.03x');
    expect(formatValue(17.95, 'usd_per_share')).toBe('$17.95');
    expect(formatValue(null, 'usd_m')).toBe('n/a');
  });
});
