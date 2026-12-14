import type { EventAction, Lead, LeadSeverity, NormalizedEvent, RuleSettings } from './types';

export const DEFAULT_SETTINGS: RuleSettings = {
  workStart: 8,
  workEnd: 18,
  workDays: [1, 2, 3, 4, 5],
  burstThreshold: 5,
  burstWindowMinutes: 10,
  failureThenSuccessThreshold: 3,
};

export const ACTION_LABELS: Record<EventAction, string> = {
  login_success: 'Login success',
  login_failure: 'Login failure',
  logout: 'Logout',
  process_start: 'Process start',
  network: 'Network',
  group_change: 'Group change',
  privilege: 'Privilege',
  file_access: 'File access',
  audit: 'Audit',
  other: 'Other',
};

const pad = (value: number) => String(value).padStart(2, '0');

/** Format an epoch time in UTC. Compressed to seconds for tables. */
export function formatTime(ms: number, withDate = false, withSeconds = true): string {
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return 'invalid time';
  const date = `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
  const time = `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}${
    withSeconds ? `:${pad(d.getUTCSeconds())}` : ''
  }`;
  return withDate ? `${date} ${time}` : time;
}

export function formatDate(ms: number): string {
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return 'invalid date';
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

export function formatNumber(n: number): string {
  return new Intl.NumberFormat('en-US').format(n);
}

export function formatDuration(fromMs: number, toMs: number): string {
  const seconds = Math.max(0, Math.round((toMs - fromMs) / 1000));
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `${hours}h` : `${hours}h ${rest}m`;
}

/** Value for a UTC datetime-local input. */
export function toUtcInput(ms: number): string {
  return new Date(ms).toISOString().slice(0, 16);
}

/** Parse a datetime-local value as UTC. */
export function fromUtcInput(value: string): number {
  if (!value) return NaN;
  const normalized = value.length === 16 ? `${value}:00Z` : `${value}Z`;
  return Date.parse(normalized);
}

export function timestampRange(events: NormalizedEvent[]): { min: number; max: number } | null {
  if (events.length === 0) return null;
  let min = events[0].timestamp;
  let max = events[0].timestamp;
  for (const event of events) {
    if (event.timestamp < min) min = event.timestamp;
    if (event.timestamp > max) max = event.timestamp;
  }
  return { min, max };
}

export function uniqueSorted(values: Array<string | undefined>): string[] {
  return Array.from(new Set(values.filter((v): v is string => Boolean(v && v.trim())))).sort((a, b) =>
    a.localeCompare(b),
  );
}

export const LEAD_SEVERITY_ORDER: Record<LeadSeverity, number> = {
  critical: 0,
  high: 1,
  medium: 2,
  low: 3,
};

export function sortLeads(leads: Lead[]): Lead[] {
  return [...leads].sort(
    (a, b) =>
      LEAD_SEVERITY_ORDER[a.severity] - LEAD_SEVERITY_ORDER[b.severity] ||
      a.timeStart - b.timeStart ||
      a.id.localeCompare(b.id),
  );
}

/** Short, human-readable one-line summary used in tables and reports. */
export function eventSummary(event: NormalizedEvent): string {
  if (event.message) return event.message;
  const parts = [ACTION_LABELS[event.action]];
  if (event.account) parts.push(`account ${event.account}`);
  if (event.host) parts.push(`host ${event.host}`);
  if (event.sourceIp) parts.push(`from ${event.sourceIp}`);
  return parts.join(' · ');
}

