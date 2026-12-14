export type Severity = 'info' | 'low' | 'medium' | 'high' | 'critical';

export type EventAction =
  | 'login_success'
  | 'login_failure'
  | 'logout'
  | 'process_start'
  | 'network'
  | 'group_change'
  | 'privilege'
  | 'file_access'
  | 'audit'
  | 'other';

export type Outcome = 'success' | 'failure' | 'unknown';

export interface RawRecord {
  [key: string]: unknown;
}

/** A record after normalization. The original record is kept in `raw`. */
export interface NormalizedEvent {
  id: string;
  timestamp: number;
  timestampRaw: string;
  host: string;
  account: string;
  sourceIp: string;
  destIp: string;
  process: string;
  parentProcess: string;
  action: EventAction;
  outcome: Outcome;
  severity: Severity;
  message: string;
  raw: RawRecord;
  source: {
    file: string;
    row: number;
  };
}

export interface ParseError {
  file: string;
  row: number;
  reason: string;
  preview: string;
}

export type LogFormat = 'jsonl' | 'csv';

export interface ParseResult {
  events: NormalizedEvent[];
  errors: ParseError[];
  format: LogFormat;
}

export interface DatasetFile {
  name: string;
  size: number;
  format: LogFormat;
  events: number;
  errors: number;
}

export interface Dataset {
  name: string;
  files: DatasetFile[];
  events: NormalizedEvent[];
  errors: ParseError[];
  importedAt: number;
}

export type LeadSeverity = 'low' | 'medium' | 'high' | 'critical';

export type RuleId =
  | 'login-burst'
  | 'password-spray'
  | 'failure-then-success'
  | 'new-privilege'
  | 'rare-process'
  | 'off-hours';

export interface RuleMeta {
  id: RuleId;
  name: string;
  short: string;
  description: string;
  limits: string;
}

export interface LeadEntities {
  accounts: string[];
  hosts: string[];
  ips: string[];
  processes: string[];
}

export interface Lead {
  id: string;
  ruleId: RuleId;
  title: string;
  hypothesis: string;
  severity: LeadSeverity;
  eventIds: string[];
  timeStart: number;
  timeEnd: number;
  rationale: string;
  nextChecks: string[];
  entities: LeadEntities;
}

export interface RuleSettings {
  workStart: number;
  workEnd: number;
  workDays: number[];
  burstThreshold: number;
  burstWindowMinutes: number;
  failureThenSuccessThreshold: number;
}

export interface CaseInfo {
  title: string;
  analyst: string;
  summary: string;
  createdAt: number;
}

export interface Filters {
  q: string;
  severity: Severity | 'all';
  type: EventAction | 'all';
  host: string;
  account: string;
  ip: string;
  from: string;
  to: string;
  preset: 'all' | '1h' | '6h' | '24h' | 'custom';
}

export interface ReportInput {
  dataset: Dataset;
  caseInfo: CaseInfo;
  leads: Lead[];
  bookmarks: string[];
  notes: Record<string, string>;
  caseEvidence: string[];
  settings: RuleSettings;
  generatedAt?: number;
}
