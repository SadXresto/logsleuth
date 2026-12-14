import { describe, expect, it } from 'vitest';
import { buildEvidenceIndex, detectLeads, leadsForEvent } from '../detect';
import { DEFAULT_SETTINGS, sortLeads } from '../format';
import type { NormalizedEvent, RuleSettings } from '../types';

let counter = 0;

function ev(partial: Partial<NormalizedEvent> & { timestamp: number }): NormalizedEvent {
  counter += 1;
  const { timestamp, ...rest } = partial;
  return {
    id: `ev${counter}`,
    timestamp,
    timestampRaw: new Date(timestamp).toISOString(),
    host: 'WS-1',
    account: 'alice',
    sourceIp: '10.0.0.5',
    destIp: '',
    process: '',
    parentProcess: '',
    action: 'login_success',
    outcome: 'success',
    severity: 'info',
    message: '',
    raw: {},
    source: { file: 'test.jsonl', row: counter },
    ...rest,
  };
}

const base = 1_765_000_000_000;

function failure(id: string, offsetMin: number, account = 'alice', ip = '203.0.113.45') {
  return ev({
    id,
    timestamp: base + offsetMin * 60_000,
    account,
    sourceIp: ip,
    action: 'login_failure',
    outcome: 'failure',
    severity: 'medium',
    host: 'VPN-GW01',
  });
}

function success(id: string, offsetMin: number, account = 'alice', ip = '203.0.113.45') {
  return ev({
    id,
    timestamp: base + offsetMin * 60_000,
    account,
    sourceIp: ip,
    host: 'SRV-1',
  });
}

const settings: RuleSettings = { ...DEFAULT_SETTINGS };

describe('detectLeads', () => {
  it('creates a login-burst lead with exact evidence', () => {
    const events = [failure('f1', 0), failure('f2', 1), failure('f3', 2), failure('f4', 3), failure('f5', 4)];
    const leads = detectLeads(events, settings);
    const burst = leads.find((lead) => lead.ruleId === 'login-burst');
    expect(burst).toBeDefined();
    expect(burst!.eventIds).toEqual(['f1', 'f2', 'f3', 'f4', 'f5']);
    expect(burst!.entities.ips).toContain('203.0.113.45');
    expect(burst!.rationale).toContain('threshold is 5');
  });

  it('does not create a burst below the threshold', () => {
    const events = [failure('f1', 0), failure('f2', 1), failure('f3', 2), failure('f4', 30)];
    const leads = detectLeads(events, settings);
    expect(leads.filter((lead) => lead.ruleId === 'login-burst')).toHaveLength(0);
  });

  it('labels failures across three accounts as a spray pattern, not a second burst lead', () => {
    const events = [
      failure('f1', 0, 'alice'),
      failure('f2', 1, 'bob'),
      failure('f3', 2, 'carol'),
    ];
    const leads = detectLeads(events, settings);
    const burst = leads.find((lead) => lead.ruleId === 'password-spray');
    expect(burst).toBeDefined();
    expect(burst!.eventIds).toHaveLength(3);
    expect(leads.filter((lead) => lead.ruleId === 'login-burst')).toHaveLength(0);
  });

  it('links failures followed by a success, and ignores a success outside the window', () => {
    const events = [failure('f1', 0), failure('f2', 1), failure('f3', 2), success('s1', 4)];
    const inside = detectLeads(events, settings).find((lead) => lead.ruleId === 'failure-then-success');
    expect(inside).toBeDefined();
    expect(inside!.eventIds).toEqual(['f1', 'f2', 'f3', 's1']);
    expect(inside!.severity).toBe('critical');

    const late = detectLeads(
      [failure('f1', 0), failure('f2', 1), failure('f3', 2), success('s1', 60)],
      settings,
    ).find((lead) => lead.ruleId === 'failure-then-success');
    expect(late).toBeUndefined();
  });

  it('does not connect a success from a different source IP', () => {
    const leads = detectLeads(
      [failure('f1', 0), failure('f2', 1), failure('f3', 2), success('s1', 3, 'alice', '10.9.9.9')],
      settings,
    );
    expect(leads.some((lead) => lead.ruleId === 'failure-then-success')).toBe(false);
  });

  it('creates a privilege-change lead from group events', () => {
    const leads = detectLeads(
      [
        ev({
          timestamp: base,
          account: 'svc_backup',
          host: 'SRV-DC01',
          action: 'group_change',
          severity: 'high',
          message: 'User svc_backup added to group Domain Admins by j.ops',
        }),
      ],
      settings,
    );
    const privilege = leads.find((lead) => lead.ruleId === 'new-privilege');
    expect(privilege).toBeDefined();
    expect(privilege!.eventIds).toHaveLength(1);
    expect(privilege!.hypothesis).toContain('svc_backup');
  });

  it('flags a process that appears once, and not a repeated process', () => {
    const rare = ev({ timestamp: base, process: 'rclone.exe' });
    const common = ev({ timestamp: base + 1000, process: 'chrome.exe' });
    const commonAgain = ev({ timestamp: base + 2000, process: 'chrome.exe' });
    const leads = detectLeads([rare, common, commonAgain], settings);
    const rareLeads = leads.filter((lead) => lead.ruleId === 'rare-process');
    expect(rareLeads).toHaveLength(1);
    expect(rareLeads[0].eventIds).toEqual([rare.id]);
    expect(rareLeads[0].title).toContain('rclone.exe');
  });

  it('flags off-hours successes using the configured window', () => {
    const offHours = new Date(Date.UTC(2026, 11, 9, 3, 10)).getTime();
    const workHours = new Date(Date.UTC(2026, 11, 9, 11, 0)).getTime();
    const leads = detectLeads(
      [
        success('night', 0),
        ev({ id: 'morning', timestamp: workHours, account: 'bob', host: 'WS-9' }),
        ev({ id: 'night2', timestamp: offHours, account: 'dave', host: 'WS-8' }),
      ],
      settings,
    );
    const off = leads.find(
      (lead) => lead.ruleId === 'off-hours' && lead.entities.accounts.includes('dave'),
    );
    expect(off).toBeDefined();
    expect(off!.entities.accounts).toContain('dave');
    expect(off!.eventIds).toContain('night2');
    expect(off!.eventIds).not.toContain('morning');
  });

  it('omits off-hours results when the account logs in inside the window', () => {
    const workHours = new Date(Date.UTC(2026, 11, 9, 11, 0)).getTime();
    const leads = detectLeads([ev({ timestamp: workHours, account: 'carol' })], settings);
    expect(leads.some((lead) => lead.ruleId === 'off-hours')).toBe(false);
  });

  it('sorts critical leads before low leads', () => {
    const leads = sortLeads(
      detectLeads(
        [
          success('off', 0),
          failure('f1', 1),
          failure('f2', 2),
          failure('f3', 3),
          success('s1', 4),
        ],
        settings,
      ),
    );
    expect(leads[0].severity).toBe('critical');
    expect(leads[leads.length - 1].severity).toBe('low');
  });
});

describe('evidence index', () => {
  it('maps each event to every lead that references it', () => {
    const events = [
      failure('f1', 0),
      failure('f2', 1),
      failure('f3', 2),
      success('s1', 3),
      ev({
        id: 'proc',
        timestamp: base + 5 * 60_000,
        process: 'rclone.exe',
        action: 'process_start',
      }),
    ];
    const leads = detectLeads(events, settings);
    const index = buildEvidenceIndex(leads);

    expect(index.f1).toHaveLength(1);
    expect(index.f1[0]).toContain('failure-then-success');
    expect(leadsForEvent(leads, 's1').map((lead) => lead.ruleId)).toContain('failure-then-success');
    expect(index.proc).toHaveLength(1);
    expect(index.proc[0]).toContain('rare-process');
  });

  it('cites only imported event ids', () => {
    const events = [failure('f1', 0), failure('f2', 1), failure('f3', 2), success('s1', 3)];
    const ids = new Set(events.map((event) => event.id));
    for (const lead of detectLeads(events, settings)) {
      for (const id of lead.eventIds) expect(ids.has(id)).toBe(true);
    }
  });
});
