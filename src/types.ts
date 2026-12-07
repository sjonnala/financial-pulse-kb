export type ModuleKey = 'playbooks' | 'concepts' | 'dossiers' | 'resources';

export interface PlaybookStep {
  id: string;
  title: string;
  minutes?: number;
  where: string;
  focus: string;
  checks: string[];
}

export interface Playbook {
  id: string;
  title: string;
  summary: string;
  timeBudget: string;
  tags: string[];
  steps: PlaybookStep[];
  relatedConcepts: string[];
}

export type ConceptCategory =
  | 'Revenue & Backlog'
  | 'Profitability'
  | 'Earnings Quality'
  | 'Working Capital'
  | 'Capital Allocation'
  | 'Balance Sheet & Liquidity'
  | 'Returns & Valuation';

export interface Concept {
  id: string;
  name: string;
  category: ConceptCategory;
  formula: string;
  whereToFind: string;
  investorLens: string;
  executiveLens: string;
  redFlags: string[];
  footnoteTraps: string[];
  tags: string[];
  /** Cross-links to concept ids in the pinned mba-business-os skill tree (src/data/mba-skill-tree.json). */
  mbaConceptIds: string[];
}

/** One concept in the pinned mba-business-os catalog. */
export interface MbaConcept {
  id: string;
  pillarId: string;
  courseCode: string;
  title: string;
}

export interface MbaSkillTree {
  source: string;
  repo: string;
  commit: string;
  portalUrl: string;
  hashAlgorithm: string;
  conceptSetHash: string;
  count: number;
  concepts: MbaConcept[];
}

export type EvidenceTag = '[V]' | '[V2]' | '[Calc]' | '[Est]';

export type FactUnit = 'usd_m' | 'usd_b' | 'pct' | 'usd_per_share' | 'shares_m' | 'days' | 'ratio';

/** One reported or derived figure. Every figure names its evidence tag and its source. */
export interface Fact {
  id: string;
  label: string;
  value: number;
  unit: FactUnit;
  period: string;
  tag: EvidenceTag;
  /** Id of an entry in the dossier's sources list. */
  source: string;
  /** Required for [Calc]: the arithmetic, with its inputs. */
  formula?: string;
  note?: string;
}

export interface DossierSource {
  id: string;
  label: string;
  url: string;
  tag: EvidenceTag;
  accession?: string;
}

export interface DossierHook {
  headline: string;
  body: string;
  facts: Fact[];
}

export interface DriverItem {
  id: string;
  title: string;
  why: string;
  facts: Fact[];
}

export type ForensicSeverity = 'ok' | 'watch' | 'flag';

export interface ForensicFlag {
  id: string;
  title: string;
  severity: ForensicSeverity;
  finding: string;
  facts: Fact[];
}

export interface SnapshotRow {
  metric: string;
  unit: FactUnit;
  values: Array<number | null>;
  tag: EvidenceTag;
  source: string;
  /** Metric key in scripts/fetch_edgar.py, so the row can be re-checked against SEC company facts. */
  edgarMetric?: string;
  formula?: string;
}

export interface SnapshotTable {
  title: string;
  periods: string[];
  rows: SnapshotRow[];
}

export type ScenarioKey = 'bull' | 'base' | 'bear';

export interface ForecastDrivers {
  revenueGrowthPct: number;
  grossMarginPct: number;
  opexPct: number;
  capexPct: number;
}

export interface ScenarioSpec extends ForecastDrivers {
  rationale: string;
}

/** Baseline fiscal year actuals in USD millions. */
export interface ForecastBaseline {
  revenue: number;
  grossProfit: number;
  opex: number;
  operatingIncome: number;
  operatingCashFlow: number;
  depreciation: number;
  capex: number;
}

/** A published per-share figure shown beside a Street benchmark. */
export interface StreetEps {
  value: number;
  basis: string;
  tag: EvidenceTag;
  source: string;
}

/**
 * An outside revenue expectation to hold the scenarios against.
 * consensus: a sell-side average reported by a third party. guidance: the company's own outlook.
 * A point estimate has equal low and high; an open-ended outlook ("double digits") has a null high.
 */
export interface StreetBenchmark {
  kind: 'consensus' | 'guidance';
  label: string;
  period: string;
  revenueGrowthLowPct: number;
  revenueGrowthHighPct: number | null;
  tag: EvidenceTag;
  source: string;
  /** Date the figure was published or stated, YYYY-MM-DD. */
  asOf: string;
  note: string;
  eps?: StreetEps;
}

export interface SimulatorSpec {
  baseYear: string;
  projectedYear: string;
  baseline: ForecastBaseline;
  baselineTag: EvidenceTag;
  baselineSource: string;
  baselineNotes: string;
  scenarios: Record<ScenarioKey, ScenarioSpec>;
  /** Street and company benchmarks for the projected year. The first is the primary comparison. */
  street: StreetBenchmark[];
  note: string;
}

export interface FilingRef {
  form: string;
  period: string;
  accession: string;
  filed: string;
  source: string;
}

export interface Dossier {
  ticker: string;
  name: string;
  status: 'draft' | 'live';
  asOf: string;
  archetype: string;
  fiscalYearEnd: string;
  secCik: string;
  whyThisCompany: string;
  focusConcepts: string[];
  latestFilings: FilingRef[];
  hook: DossierHook;
  drivers: DriverItem[];
  forensics: ForensicFlag[];
  snapshot: {
    annual: SnapshotTable;
    quarter: SnapshotTable;
    balance: SnapshotTable;
    note: string;
  };
  takeaways: { investor: string[]; executive: string[] };
  simulator: SimulatorSpec;
  openQuestions: string[];
  sources: DossierSource[];
}

export type ResourceDomain = 'filings' | 'transcripts' | 'modeling' | 'forensics' | 'exec-strategy';
export type ResourceStatus = 'Queued' | 'In Progress' | 'Distilled';
export type ResourceType = 'Primary source' | 'API' | 'Library' | 'Website' | 'Course' | 'Book';

export interface Resource {
  id: string;
  title: string;
  type: ResourceType;
  url: string | null;
  author?: string;
  domains: ResourceDomain[];
  status: ResourceStatus;
  cost: 'Free' | 'Freemium' | 'Paid';
  notes: string;
  addedOn: string;
}

export interface SearchDoc {
  id: string;
  module: ModuleKey;
  title: string;
  subtitle: string;
  tags: string[];
  facets: Record<string, string[]>;
  titleText: string;
  bodyText: string;
}
