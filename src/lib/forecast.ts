import type { ForecastBaseline, ForecastDrivers, ScenarioKey, SimulatorSpec } from '../types';

/**
 * One-year driver forecast, in USD millions.
 *
 *   revenue          = baseline revenue x (1 + growth)
 *   gross profit     = revenue x gross margin
 *   operating income = gross profit - revenue x opex %
 *   cash from ops    = operating income x k + revenue x (baseline depreciation / baseline revenue)
 *   free cash flow   = cash from ops - revenue x capex %
 *
 * k = (baseline CFO - baseline depreciation) / baseline operating income, so a run with the
 * baseline year's own ratios and zero growth reproduces the reported CFO and FCF exactly.
 */
export interface ForecastResult {
  revenue: number;
  grossProfit: number;
  opex: number;
  operatingIncome: number;
  operatingMarginPct: number;
  depreciation: number;
  operatingCashFlow: number;
  capex: number;
  freeCashFlow: number;
  fcfMarginPct: number;
}

export const DRIVER_KEYS = ['revenueGrowthPct', 'grossMarginPct', 'opexPct', 'capexPct'] as const;
export type DriverKey = (typeof DRIVER_KEYS)[number];

export const DRIVER_LABELS: Record<DriverKey, string> = {
  revenueGrowthPct: 'Revenue growth',
  grossMarginPct: 'Gross margin',
  opexPct: 'Operating expenses, % of revenue',
  capexPct: 'Capital spending, % of revenue',
};

/** How much FCF moves when a driver rises by one point; the sign says whether that helps or hurts. */
export const DRIVER_DIRECTION: Record<DriverKey, 1 | -1> = {
  revenueGrowthPct: 1,
  grossMarginPct: 1,
  opexPct: -1,
  capexPct: -1,
};

export function cashConversion(b: ForecastBaseline): number {
  return (b.operatingCashFlow - b.depreciation) / b.operatingIncome;
}

export function baselineDrivers(b: ForecastBaseline): ForecastDrivers {
  return {
    revenueGrowthPct: 0,
    grossMarginPct: (b.grossProfit / b.revenue) * 100,
    opexPct: (b.opex / b.revenue) * 100,
    capexPct: (b.capex / b.revenue) * 100,
  };
}

export function baselineResult(b: ForecastBaseline): ForecastResult {
  const fcf = b.operatingCashFlow - b.capex;
  return {
    revenue: b.revenue,
    grossProfit: b.grossProfit,
    opex: b.opex,
    operatingIncome: b.operatingIncome,
    operatingMarginPct: (b.operatingIncome / b.revenue) * 100,
    depreciation: b.depreciation,
    operatingCashFlow: b.operatingCashFlow,
    capex: b.capex,
    freeCashFlow: fcf,
    fcfMarginPct: (fcf / b.revenue) * 100,
  };
}

export function project(b: ForecastBaseline, d: ForecastDrivers): ForecastResult {
  const revenue = b.revenue * (1 + d.revenueGrowthPct / 100);
  const grossProfit = revenue * (d.grossMarginPct / 100);
  const opex = revenue * (d.opexPct / 100);
  const operatingIncome = grossProfit - opex;
  const depreciation = revenue * (b.depreciation / b.revenue);
  const operatingCashFlow = operatingIncome * cashConversion(b) + depreciation;
  const capex = revenue * (d.capexPct / 100);
  const freeCashFlow = operatingCashFlow - capex;
  return {
    revenue,
    grossProfit,
    opex,
    operatingIncome,
    operatingMarginPct: revenue === 0 ? 0 : (operatingIncome / revenue) * 100,
    depreciation,
    operatingCashFlow,
    capex,
    freeCashFlow,
    fcfMarginPct: revenue === 0 ? 0 : (freeCashFlow / revenue) * 100,
  };
}

export interface SensitivityRow {
  driver: DriverKey;
  /** Change in projected FCF, USD millions, when the driver rises by one point. */
  fcfPerPoint: number;
  /** Change in projected operating income, USD millions, when the driver rises by one point. */
  operatingIncomePerPoint: number;
}

export function sensitivity(b: ForecastBaseline, d: ForecastDrivers): SensitivityRow[] {
  const at = project(b, d);
  return DRIVER_KEYS.map((driver) => {
    const bumped = project(b, { ...d, [driver]: d[driver] + 1 });
    return {
      driver,
      fcfPerPoint: bumped.freeCashFlow - at.freeCashFlow,
      operatingIncomePerPoint: bumped.operatingIncome - at.operatingIncome,
    };
  });
}

export const SCENARIO_ORDER: ScenarioKey[] = ['bull', 'base', 'bear'];

export function scenarioResults(spec: SimulatorSpec): Record<ScenarioKey, ForecastResult> {
  return {
    bull: project(spec.baseline, spec.scenarios.bull),
    base: project(spec.baseline, spec.scenarios.base),
    bear: project(spec.baseline, spec.scenarios.bear),
  };
}

export interface DriverRange {
  min: number;
  max: number;
  step: number;
}

/** Slider bounds wide enough to cover every scenario with room either side. */
export function driverRanges(spec: SimulatorSpec): Record<DriverKey, DriverRange> {
  const base = baselineDrivers(spec.baseline);
  const values = (k: DriverKey) => [base[k], ...SCENARIO_ORDER.map((s) => spec.scenarios[s][k])];
  const span = (k: DriverKey, pad: number, floor: number, ceil: number): DriverRange => ({
    min: Math.max(floor, Math.floor(Math.min(...values(k)) - pad)),
    max: Math.min(ceil, Math.ceil(Math.max(...values(k)) + pad)),
    step: 0.5,
  });
  return {
    revenueGrowthPct: span('revenueGrowthPct', 15, -50, 100),
    grossMarginPct: span('grossMarginPct', 8, 0, 100),
    opexPct: span('opexPct', 6, 0, 100),
    capexPct: span('capexPct', 8, 0, 100),
  };
}

export function clampDrivers(d: ForecastDrivers, ranges: Record<DriverKey, DriverRange>): ForecastDrivers {
  const out = { ...d };
  for (const k of DRIVER_KEYS) out[k] = Math.min(ranges[k].max, Math.max(ranges[k].min, d[k]));
  return out;
}
