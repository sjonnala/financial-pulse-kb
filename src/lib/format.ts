import type { FactUnit } from '../types';

const nf = (digits: number) =>
  new Intl.NumberFormat('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });

/** USD millions as $B with one decimal, or $M below one billion. Negative values carry a minus sign. */
export function usdM(v: number): string {
  const sign = v < 0 ? '-' : '';
  const a = Math.abs(v);
  return a >= 1000 ? `${sign}$${nf(1).format(a / 1000)}B` : `${sign}$${nf(0).format(a)}M`;
}

export function signedUsdM(v: number): string {
  const rounded = Math.abs(v) >= 1000 ? Math.round(v / 100) * 100 : Math.round(v);
  if (rounded === 0) return '$0.0B';
  return `${rounded > 0 ? '+' : ''}${usdM(rounded)}`;
}

export function pct(v: number, digits = 1): string {
  return `${nf(digits).format(v)}%`;
}

export function signedPts(v: number): string {
  const r = Math.round(v * 10) / 10;
  return `${r > 0 ? '+' : ''}${nf(1).format(r === 0 ? 0 : r)} pts`;
}

/** Display a fact or table value in its unit. */
export function formatValue(v: number | null, unit: FactUnit): string {
  if (v === null) return 'n/a';
  switch (unit) {
    case 'usd_m':
      return usdM(v);
    case 'usd_b':
      return `${v < 0 ? '-' : ''}$${nf(1).format(Math.abs(v))}B`;
    case 'pct':
      return pct(v);
    case 'usd_per_share':
      return `$${nf(2).format(v)}`;
    case 'shares_m':
      return `${nf(0).format(v)}M`;
    case 'days':
      return `${nf(1).format(v)} days`;
    case 'ratio':
      return `${nf(2).format(v)}x`;
  }
}

/** Table cells stay in the table's stated unit (USD millions), not rescaled. */
export function formatCell(v: number | null, unit: FactUnit): string {
  if (v === null) return 'n/a';
  if (unit === 'usd_m') return nf(0).format(v);
  if (unit === 'shares_m') return nf(0).format(v);
  if (unit === 'pct') return nf(1).format(v);
  if (unit === 'usd_per_share') return nf(2).format(v);
  return formatValue(v, unit);
}
