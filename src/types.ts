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
}

export type EvidenceTag = '[V]' | '[V2]' | '[Calc]' | '[Est]';

export interface DossierSection {
  id: string;
  title: string;
  status: 'planned' | 'drafted' | 'verified';
  expectedEvidence: EvidenceTag[];
  prompts: string[];
}

export interface Dossier {
  ticker: string;
  name: string;
  status: 'placeholder' | 'draft' | 'live';
  plannedFor: string;
  archetype: string;
  fiscalYearEnd: string;
  secCik: string;
  whyThisCompany: string;
  focusConcepts: string[];
  sections: DossierSection[];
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
