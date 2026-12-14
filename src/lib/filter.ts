import type { Filters, NormalizedEvent } from './types';
import { fromUtcInput } from './format';

export const EMPTY_FILTERS: Filters = {
  q: '',
  severity: 'all',
  type: 'all',
  host: '',
  account: '',
  ip: '',
  from: '',
  to: '',
  preset: 'all',
};

export function haystackFor(event: NormalizedEvent, includeRaw: boolean): string {
  const parts = [
    event.message,
    event.host,
    event.account,
    event.sourceIp,
    event.destIp,
    event.process,
    event.parentProcess,
    event.action,
    event.timestampRaw,
    event.id,
    event.source.file,
  ];
  if (includeRaw) parts.push(JSON.stringify(event.raw));
  return parts.join(' ').toLowerCase();
}

export function applyFilters(events: NormalizedEvent[], filters: Filters): NormalizedEvent[] {
  const query = filters.q.trim().toLowerCase();
  const includeRaw = events.length <= 30_000;
  const from = filters.from ? fromUtcInput(filters.from) : NaN;
  // A datetime-local value has minute precision. Include the whole final minute.
  const to = filters.to ? fromUtcInput(filters.to) + 59_999 : NaN;
  const hasFrom = Number.isFinite(from);
  const hasTo = Number.isFinite(to);
  const ip = filters.ip.trim().toLowerCase();

  return events.filter((event) => {
    if (filters.severity !== 'all' && event.severity !== filters.severity) return false;
    if (filters.type !== 'all' && event.action !== filters.type) return false;
    if (filters.host && event.host !== filters.host) return false;
    if (filters.account && event.account !== filters.account) return false;
    if (ip) {
      const source = event.sourceIp.toLowerCase();
      const dest = event.destIp.toLowerCase();
      if (!source.includes(ip) && !dest.includes(ip)) return false;
    }
    if (hasFrom && event.timestamp < from) return false;
    if (hasTo && event.timestamp > to) return false;
    if (query && !haystackFor(event, includeRaw).includes(query)) return false;
    return true;
  });
}

export function hasActiveFilters(filters: Filters): boolean {
  return (
    filters.q.trim() !== '' ||
    filters.severity !== 'all' ||
    filters.type !== 'all' ||
    filters.host !== '' ||
    filters.account !== '' ||
    filters.ip !== '' ||
    filters.from !== '' ||
    filters.to !== ''
  );
}
