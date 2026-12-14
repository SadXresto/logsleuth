import { describe, expect, it } from 'vitest';
import {
  classifyAction,
  deriveSeverity,
  normalizeRecord,
  parseCsvRows,
  parseLogText,
  parseTimestamp,
  rejectedRowsCsv,
} from '../parse';

const jsonl = [
  '{"@timestamp":"2026-12-09T08:01:12Z","Computer":"WS-204","TargetUserName":"alice","IpAddress":"10.10.2.20","EventType":"logon","Status":"success","Message":"Interactive logon succeeded"}',
  '{"timestamp":"2026-12-09T11:14:03Z","host":"VPN-GW01","user":"svc_backup","src_ip":"203.0.113.45","action":"logon_failure","status":"failure","severity":"warning","message":"VPN logon failed"}',
  '{"ts":1765271640000,"host":"SRV-DC01","user":"svc_backup","process":"rclone.exe","action":"process_created","message":"Process created: rclone.exe"}',
  'this is not json',
  '{"host":"NO-TIME","user":"ghost"}',
  '{"ts":"2026-12-09 09:00:00","host":"SRV-1","user":"bob","event":{"outcome":"success"},"message":"Connected to host"}',
].join('\n');

describe('parseTimestamp', () => {
  it('parses ISO, space-separated UTC, and epoch values', () => {
    expect(parseTimestamp('2026-12-09T08:01:12Z')).toBe(Date.UTC(2026, 11, 9, 8, 1, 12));
    expect(parseTimestamp('2026-12-09 08:01:12')).toBe(Date.UTC(2026, 11, 9, 8, 1, 12));
    expect(parseTimestamp('1765271640')).toBe(1765271640000);
    expect(parseTimestamp('1765271640000')).toBe(1765271640000);
  });

  it('rejects unreadable values', () => {
    expect(Number.isNaN(parseTimestamp('not-a-time'))).toBe(true);
    expect(Number.isNaN(parseTimestamp('12'))).toBe(true);
  });
});

describe('JSONL parsing', () => {
  it('normalizes aliases and keeps the original record', async () => {
    const result = await parseLogText(jsonl, { fileName: 'sample.jsonl' });
    expect(result.format).toBe('jsonl');
    expect(result.events).toHaveLength(4);
    expect(result.events[0]).toMatchObject({
      host: 'WS-204',
      account: 'alice',
      sourceIp: '10.10.2.20',
      action: 'login_success',
      outcome: 'success',
      severity: 'info',
    });
    expect(result.events[1]).toMatchObject({
      action: 'login_failure',
      outcome: 'failure',
      severity: 'medium',
    });
    expect(result.events[2]).toMatchObject({ process: 'rclone.exe', action: 'process_start' });
    expect(result.events[3].outcome).toBe('success');
    expect(result.events[0].raw['Computer']).toBe('WS-204');
    expect(result.events[0].source).toEqual({ file: 'sample.jsonl', row: 1 });
  });

  it('reports bad lines and missing timestamps without dropping good events', async () => {
    const result = await parseLogText(jsonl, { fileName: 'sample.jsonl' });
    expect(result.errors).toHaveLength(2);
    expect(result.errors.map((error) => error.row)).toEqual([4, 5]);
    expect(result.errors[0].reason).toBe('Invalid JSON');
    expect(result.errors[1].reason).toBe('Missing timestamp field');
  });

  it('reads nested one-level fields such as event.outcome', async () => {
    const result = await parseLogText('{"ts":"2026-12-09T09:00:00Z","host":"SRV-1","event":{"outcome":"success"}}', {
      fileName: 'nested.jsonl',
    });
    expect(result.errors).toHaveLength(0);
    expect(result.events[0].outcome).toBe('success');
  });

  it('accepts a single JSON array of records', async () => {
    const text = JSON.stringify([
      { ts: '2026-12-09T09:00:00Z', host: 'A', user: 'u1' },
      { ts: '2026-12-09T09:01:00Z', host: 'B', user: 'u2' },
    ]);
    const result = await parseLogText(text, { fileName: 'array.json' });
    expect(result.events.map((event) => event.host)).toEqual(['A', 'B']);
  });

  it('stops at the event cap and says how many rows were skipped', async () => {
    const lines = Array.from({ length: 6 }, (_, index) =>
      JSON.stringify({ ts: `2026-12-09T08:0${index}:00Z`, host: 'H', user: 'u' }),
    );
    const progress: number[] = [];
    const result = await parseLogText(lines.join('\n'), {
      fileName: 'cap.jsonl',
      maxEvents: 2,
      onProgress: (processed) => progress.push(processed),
    });
    expect(result.events).toHaveLength(2);
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0].reason).toContain('Event limit reached');
    expect(result.errors[0].reason).toContain('4 more row(s) were not read');
    expect(result.errors[0].row).toBe(3);
    expect(progress.at(-1)).toBe(6);
  });

  it('reports progress even when the file is small', async () => {
    const seen: Array<[number, number]> = [];
    await parseLogText(jsonl, {
      fileName: 'sample.jsonl',
      onProgress: (processed, total) => seen.push([processed, total]),
    });
    expect(seen.at(-1)).toEqual([6, 6]);
  });
});

describe('CSV parsing', () => {
  const csv = [
    'TimeGenerated,Computer,TargetUserName,IpAddress,EventType,Status,Severity,Message,Process',
    '2026-12-10T08:02:11Z,VPN-GW01,alice,10.10.2.20,login,success,info,"VPN session opened, MFA accepted",',
    '2026-12-10T09:21:18Z,VPN-GW01,dave,10.10.2.77,login,failed,medium,"VPN logon failed: invalid credentials",',
    'n/a,VPN-GW01,eve,198.51.100.55,login,failed,medium,bad time,',
    '2026-12-10T10:22:10Z,VPN-GW01,bob,10.10.2.51,login,success,info,row missing a column',
  ].join('\r\n');

  it('handles quoted commas and CRLF', () => {
    const rows = parseCsvRows(csv);
    expect(rows).toHaveLength(5);
    expect(rows[1][7]).toBe('VPN session opened, MFA accepted');
  });

  it('maps CSV columns, errors on bad time, and counts rows', async () => {
    const result = await parseLogText(csv, { fileName: 'vpn.csv' });
    expect(result.format).toBe('csv');
    expect(result.events).toHaveLength(2);
    expect(result.errors).toHaveLength(2);
    const reasons = result.errors.map((error) => `${error.row}: ${error.reason}`).join(' | ');
    expect(reasons).toContain('Unreadable timestamp');
    expect(reasons).toContain('Column count');
    expect(result.errors.find((error) => error.row === 4)?.reason).toContain('Unreadable timestamp');
    expect(result.events[0].account).toBe('alice');
  });

  it('rejects a CSV with no timestamp column', async () => {
    const result = await parseLogText('host,user\nA,b', { fileName: 'bad.csv' });
    expect(result.events).toHaveLength(0);
    expect(result.errors[0].reason).toContain('no timestamp column');
  });

  it('reports an empty file instead of failing', async () => {
    const result = await parseLogText('', { fileName: 'empty.csv' });
    expect(result.events).toHaveLength(0);
    expect(result.errors[0].reason).toBe('File is empty');
  });
});

describe('normalization helpers', () => {
  it('classifies common actions', () => {
    expect(classifyAction('', 'Logon failed: bad password', 'failure')).toBe('login_failure');
    expect(classifyAction('logon', 'Logon succeeded', 'success')).toBe('login_success');
    expect(classifyAction('', 'User svc added to group Domain Admins', 'success')).toBe('group_change');
    expect(classifyAction('', 'Process created: rclone.exe', '')).toBe('process_start');
    expect(classifyAction('', 'Outbound connection to 198.51.100.77:443', '')).toBe('network');
    expect(classifyAction('', 'User logged off', '')).toBe('logout');
  });

  it('derives severity only when no explicit level exists', () => {
    expect(deriveSeverity('login_failure', '')).toBe('medium');
    expect(deriveSeverity('group_change', '')).toBe('high');
    expect(deriveSeverity('login_failure', 'warning')).toBe('medium');
    expect(deriveSeverity('login_failure', 'critical')).toBe('critical');
  });

  it('quotes rejected rows safely', () => {
    const csvOut = rejectedRowsCsv([
      { file: 'a.csv', row: 3, reason: 'bad "quote"', preview: 'x,y' },
    ]);
    expect(csvOut.split('\r\n')).toHaveLength(2);
    expect(csvOut).toContain('"bad ""quote"""');
  });

  it('rejects a record with no usable timestamp', () => {
    const result = normalizeRecord({ host: 'A' }, { fileName: 'f.jsonl', row: 7, baseId: 0 });
    expect('error' in result && result.error.row).toBe(7);
  });
});
