import { describe, expect, it } from 'vitest';
import { applyFilters, EMPTY_FILTERS, hasActiveFilters } from '../filter';
import { fromUtcInput, toUtcInput } from '../format';
import type { NormalizedEvent } from '../types';

const ts = Date.UTC(2026, 11, 9, 11, 14, 3);

function event(partial: Partial<NormalizedEvent> & { id: string }): NormalizedEvent {
  return {
    timestamp: ts,
    timestampRaw: '2026-12-09T11:14:03Z',
    host: 'VPN-GW01',
    account: 'svc_backup',
    sourceIp: '203.0.113.45',
    destIp: '',
    process: '',
    parentProcess: '',
    action: 'login_failure',
    outcome: 'failure',
    severity: 'medium',
    message: 'VPN logon failed',
    raw: { detail: 'secret-marker' },
    source: { file: 'demo.jsonl', row: 1 },
    ...partial,
  };
}

const events = [
  event({ id: 'a' }),
  event({ id: 'b', host: 'SRV-DC01', severity: 'high', action: 'login_success', account: 'j.ops' }),
  event({ id: 'c', process: 'rclone.exe', message: 'Process created: rclone.exe', account: 'svc_backup' }),
];

describe('applyFilters', () => {
  it('returns all events with empty filters', () => {
    expect(applyFilters(events, EMPTY_FILTERS)).toHaveLength(3);
  });

  it('filters by severity, type, host, account and ip', () => {
    expect(applyFilters(events, { ...EMPTY_FILTERS, severity: 'high' }).map((e) => e.id)).toEqual(['b']);
    expect(applyFilters(events, { ...EMPTY_FILTERS, type: 'login_success' }).map((e) => e.id)).toEqual(['b']);
    expect(applyFilters(events, { ...EMPTY_FILTERS, host: 'SRV-DC01' }).map((e) => e.id)).toEqual(['b']);
    expect(applyFilters(events, { ...EMPTY_FILTERS, account: 'j.ops' }).map((e) => e.id)).toEqual(['b']);
    expect(applyFilters(events, { ...EMPTY_FILTERS, ip: '203.0.113' }).map((e) => e.id)).toEqual(['a', 'b', 'c']);
  });

  it('searches normalized fields and raw records', () => {
    expect(applyFilters(events, { ...EMPTY_FILTERS, q: 'rclone' }).map((e) => e.id)).toEqual(['c']);
    expect(applyFilters(events, { ...EMPTY_FILTERS, q: 'secret-marker' }).map((e) => e.id)).toEqual([
      'a',
      'b',
      'c',
    ]);
  });

  it('applies an inclusive UTC time range', () => {
    const from = toUtcInput(ts);
    const to = toUtcInput(ts);
    expect(applyFilters(events, { ...EMPTY_FILTERS, from, to })).toHaveLength(3);
    expect(applyFilters(events, { ...EMPTY_FILTERS, from: toUtcInput(ts + 60_000) })).toHaveLength(0);
  });

  it('treats datetime-local input as UTC', () => {
    expect(fromUtcInput('2026-12-09T11:14')).toBe(Date.UTC(2026, 11, 9, 11, 14, 0));
  });

  it('reports whether filters are active', () => {
    expect(hasActiveFilters(EMPTY_FILTERS)).toBe(false);
    expect(hasActiveFilters({ ...EMPTY_FILTERS, q: 'x' })).toBe(true);
  });
});
