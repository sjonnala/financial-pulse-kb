import { useId, useMemo, useState } from 'react';
import {
  baselineResult,
  clampDrivers,
  DRIVER_KEYS,
  DRIVER_LABELS,
  driverRanges,
  project,
  SCENARIO_ORDER,
  scenarioResults,
  sensitivity,
  type DriverKey,
  type ForecastResult,
} from '../lib/forecast';
import { pct, signedPts, signedUsdM, usdM } from '../lib/format';
import type { ForecastDrivers, ScenarioKey, SimulatorSpec } from '../types';

const SCENARIO_LABELS: Record<ScenarioKey, string> = { bull: 'Bull', base: 'Base', bear: 'Bear' };

type Selection = ScenarioKey | 'custom';

function driversOf(spec: SimulatorSpec, key: ScenarioKey): ForecastDrivers {
  const { revenueGrowthPct, grossMarginPct, opexPct, capexPct } = spec.scenarios[key];
  return { revenueGrowthPct, grossMarginPct, opexPct, capexPct };
}

export function ForecastSimulator({ spec, ticker }: { spec: SimulatorSpec; ticker: string }) {
  const uid = useId();
  const ranges = useMemo(() => driverRanges(spec), [spec]);
  const [selection, setSelection] = useState<Selection>('base');
  const [drivers, setDrivers] = useState<ForecastDrivers>(() => driversOf(spec, 'base'));

  const actual = useMemo(() => baselineResult(spec.baseline), [spec]);
  const scenarios = useMemo(() => scenarioResults(spec), [spec]);
  const result = useMemo(() => project(spec.baseline, drivers), [spec, drivers]);
  const sens = useMemo(() => sensitivity(spec.baseline, drivers), [spec, drivers]);

  const choose = (key: ScenarioKey) => {
    setSelection(key);
    setDrivers(driversOf(spec, key));
  };

  const setDriver = (key: DriverKey, value: number) => {
    setSelection('custom');
    setDrivers((d) => clampDrivers({ ...d, [key]: value }, ranges));
  };

  const outputs: Array<{ label: string; pick: (r: ForecastResult) => number; kind: 'usd' | 'pct' }> = [
    { label: 'Revenue', pick: (r) => r.revenue, kind: 'usd' },
    { label: 'Operating income', pick: (r) => r.operatingIncome, kind: 'usd' },
    { label: 'Operating margin', pick: (r) => r.operatingMarginPct, kind: 'pct' },
    { label: 'Cash from operations', pick: (r) => r.operatingCashFlow, kind: 'usd' },
    { label: 'Capital spending', pick: (r) => r.capex, kind: 'usd' },
    { label: 'Free cash flow', pick: (r) => r.freeCashFlow, kind: 'usd' },
    { label: 'FCF margin', pick: (r) => r.fcfMarginPct, kind: 'pct' },
  ];
  const show = (v: number, kind: 'usd' | 'pct') => (kind === 'usd' ? usdM(v) : pct(v));
  const delta = (a: number, b: number, kind: 'usd' | 'pct') => (kind === 'usd' ? signedUsdM(a - b) : signedPts(a - b));

  const scenarioLabel = selection === 'custom' ? 'Custom' : SCENARIO_LABELS[selection];

  return (
    <section className="simulator" aria-label={`${ticker} forecast driver simulator`}>
      <div className="simulator__head">
        <h4>
          Bull / Base / Bear driver simulator: {spec.projectedYear} from {spec.baseYear}{' '}
          <code className="evidence">[Est]</code> <code className="evidence">[Calc]</code>
        </h4>
        <p className="muted small">{spec.note}</p>
      </div>

      <div className="scenario-buttons" role="group" aria-label={`${ticker} scenario`}>
        {SCENARIO_ORDER.map((key) => (
          <button
            key={key}
            type="button"
            className="chip"
            aria-pressed={selection === key}
            onClick={() => choose(key)}
          >
            {SCENARIO_LABELS[key]}
          </button>
        ))}
        <button type="button" className="chip chip--clear" onClick={() => choose('base')}>
          Reset to base
        </button>
      </div>
      {selection !== 'custom' && <p className="small rationale">{spec.scenarios[selection].rationale}</p>}

      <div className="drivers">
        {DRIVER_KEYS.map((key) => {
          const id = `${uid}-${key}`;
          const range = ranges[key];
          return (
            <div key={key} className="driver">
              <label htmlFor={id} className="driver__label">
                <span>{DRIVER_LABELS[key]}</span>
                <output htmlFor={id} className="driver__value">
                  {pct(drivers[key])}
                </output>
              </label>
              <input
                id={id}
                type="range"
                min={range.min}
                max={range.max}
                step={range.step}
                value={drivers[key]}
                onChange={(e) => setDriver(key, Number(e.target.value))}
              />
            </div>
          );
        })}
      </div>

      <div className="table-scroll">
        <table className="data-table" aria-label={`${ticker} projected outcome`}>
          <caption className="sr-only">
            {scenarioLabel} case for {spec.projectedYear} against {spec.baseYear} actuals and the base case
          </caption>
          <thead>
            <tr>
              <th scope="col">Output</th>
              <th scope="col">
                {spec.baseYear} actual <code className="evidence">{spec.baselineTag}</code>
              </th>
              <th scope="col">{scenarioLabel} {spec.projectedYear}</th>
              <th scope="col">vs actual</th>
              <th scope="col">vs base case</th>
            </tr>
          </thead>
          <tbody>
            {outputs.map((o) => (
              <tr key={o.label}>
                <th scope="row">{o.label}</th>
                <td>{show(o.pick(actual), o.kind)}</td>
                <td data-testid={`${ticker}-out-${o.label}`}>{show(o.pick(result), o.kind)}</td>
                <td>{delta(o.pick(result), o.pick(actual), o.kind)}</td>
                <td>{delta(o.pick(result), o.pick(scenarios.base), o.kind)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="sim-grid">
        <div className="table-scroll">
          <table className="data-table" aria-label={`${ticker} sensitivity`}>
            <caption className="table-caption">Sensitivity: one point higher</caption>
            <thead>
              <tr>
                <th scope="col">Driver</th>
                <th scope="col">Operating income</th>
                <th scope="col">Free cash flow</th>
              </tr>
            </thead>
            <tbody>
              {sens.map((s) => (
                <tr key={s.driver}>
                  <th scope="row">{DRIVER_LABELS[s.driver]}</th>
                  <td>{signedUsdM(s.operatingIncomePerPoint)}</td>
                  <td>{signedUsdM(s.fcfPerPoint)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="table-scroll">
          <table className="data-table" aria-label={`${ticker} scenario spread`}>
            <caption className="table-caption">Scenario spread</caption>
            <thead>
              <tr>
                <th scope="col">Case</th>
                <th scope="col">Operating income</th>
                <th scope="col">Free cash flow</th>
                <th scope="col">FCF margin</th>
              </tr>
            </thead>
            <tbody>
              {SCENARIO_ORDER.map((key) => (
                <tr key={key}>
                  <th scope="row">{SCENARIO_LABELS[key]}</th>
                  <td>{usdM(scenarios[key].operatingIncome)}</td>
                  <td>{usdM(scenarios[key].freeCashFlow)}</td>
                  <td>{pct(scenarios[key].fcfMarginPct)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <p className="muted small">
        Baseline: {spec.baselineNotes} Cash from operations scales with operating income at the {spec.baseYear} ratio
        and adds depreciation at the {spec.baseYear} share of revenue.
      </p>
    </section>
  );
}
