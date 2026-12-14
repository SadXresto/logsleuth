import { describe, expect, it } from 'vitest';
import { buildJsonReport, buildMarkdownReport, escapeText, slugify } from '../report';
import { DEFAULT_SETTINGS } from '../format';
import { detectLeads } from '../detect';
import type { Dataset, Lead, NormalizedEvent, ReportInput } from '../types';

const ts = Date.UTC(2026, 11, 9, 11, 14, 3);

function event(partial: Partial<NormalizedEvent> & { id: string }): NormalizedEvent {
  return {
    timestamp: ts,
    timestampRaw: new Date(ts).toISOString(),
    host: 'VPN-GW01',
    account: 'alice',
    sourceIp: '203.0.113.45',
    destIp: '',
    process: '',
    parentProcess: '',
    action: 'login_failure',
    outcome: 'failure',
    severity: 'medium',
    message: 'VPN logon failed',
    raw: { note: 'raw record', nested: { pipe: 'a|b' } },
    source: { file: 'demo.jsonl', row: 1 },
    ...partial,
  };
}

const events = [
  event({ id: 'e1', account: 'svc_backup' }),
  event({ id: 'e2', account: 'svc_backup', timestamp: ts + 60_000 }),
  event({ id: 'e4', account: 'svc_backup', timestamp: ts + 30_000 }),
  event({
    id: 'e3',
    account: 'svc_backup',
    action: 'login_success',
    outcome: 'success',
    severity: 'high',
    message: 'Remote logon succeeded',
    timestamp: ts + 120_000,
  }),
];

const dataset: Dataset = {
  name: 'demo-incident.jsonl',
  files: [{ name: 'demo-incident.jsonl', size: 2048, format: 'jsonl', events: 4, errors: 1 }],
  events,
  errors: [{ file: 'demo-incident.jsonl', row: 9, reason: 'Invalid JSON', preview: 'x' }],
  importedAt: ts,
};

function reportInput(overrides: Partial<ReportInput> = {}): ReportInput {
  const leads = detectLeads(events, DEFAULT_SETTINGS);
  return {
    dataset,
    caseInfo: {
      title: 'Demo case | <script>alert(1)</script>',
      analyst: 'Analyst A',
      summary: 'Suspicious VPN logins.\nSecond line.',
      createdAt: ts,
    },
    leads,
    bookmarks: ['e2'],
    notes: { e1: 'Check with the owner | urgently' },
    caseEvidence: ['e1', 'e2', 'e3'],
    settings: DEFAULT_SETTINGS,
    generatedAt: ts,
    ...overrides,
  };
}

describe('escapeText', () => {
  it('escapes HTML, pipes and backslashes', () => {
    expect(escapeText('<script>alert(1)</script>')).toBe('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(escapeText('a|b')).toBe('a\\|b');
    expect(escapeText('a\\b')).toBe('a\\\\b');
    expect(escapeText('line1\nline2', true)).toBe('line1 line2');
    expect(escapeText('`code`')).toBe("'code'");
  });
});

describe('markdown report', () => {
  it('contains case, leads, exact evidence and limitations', () => {
    const markdown = buildMarkdownReport(reportInput());
    expect(markdown).toContain('# LogSleuth report');
    expect(markdown).toContain('Analyst A');
    expect(markdown).toContain('3 failures then success for svc_backup');
    expect(markdown).toContain('Evidence events:** 4');
    expect(markdown).toContain('| e1 |');
    expect(markdown).toContain('| e2 |');
    expect(markdown).toContain('| e3 |');
    expect(markdown).toContain('| e4 |');
    expect(markdown).toContain('Case evidence');
    expect(markdown).toContain('not a confirmed incident');
    expect(markdown).toContain('simple heuristics');
    expect(markdown).toContain('```json');
  });

  it('escapes untrusted titles, messages and notes', () => {
    const markdown = buildMarkdownReport(reportInput());
    expect(markdown).not.toContain('<script>alert(1)</script>');
    expect(markdown).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(markdown).toContain('Check with the owner \\| urgently');
  });

  it('includes rejected count and imported files', () => {
    const markdown = buildMarkdownReport(reportInput());
    expect(markdown).toContain('Rejected rows:** 1');
    expect(markdown).toContain('demo-incident.jsonl (jsonl, 4 events)');
  });

  it('includes the local assistant summary with a local-only note', () => {
    const markdown = buildMarkdownReport(reportInput());
    expect(markdown).toContain('## Local assistant summary');
    expect(markdown).toContain('Generated locally on your device from the parsed events and the rule output.');
    expect(markdown).toContain('No trained model');
    expect(markdown).toContain('Case overview');
    expect(markdown).toContain('4 events from 1 file');
    expect(markdown).toContain('Assistant limits: Local assistant:');
    // The summary comes before the leads, so it reads as an overview.
    expect(markdown.indexOf('## Local assistant summary')).toBeLessThan(
      markdown.indexOf('## Investigation leads'),
    );
  });

  it('escapes hostile text inside the assistant summary', () => {
    const hostile = '<b>x</b>|ops';
    const hostileEvents = [
      event({ id: 'h1', account: hostile }),
      event({ id: 'h2', account: hostile, timestamp: ts + 60_000 }),
      event({ id: 'h3', account: hostile, timestamp: ts + 120_000 }),
      event({
        id: 'h4',
        account: hostile,
        action: 'login_success',
        outcome: 'success',
        timestamp: ts + 180_000,
      }),
    ];
    const markdown = buildMarkdownReport(
      reportInput({
        dataset: { ...dataset, events: hostileEvents },
        leads: detectLeads(hostileEvents, DEFAULT_SETTINGS),
        bookmarks: [],
        notes: {},
        caseEvidence: [],
      }),
    );
    const summary = markdown.slice(
      markdown.indexOf('## Local assistant summary'),
      markdown.indexOf('## Investigation leads'),
    );
    expect(summary).not.toContain('<b>x</b>');
    expect(summary).toContain('&lt;b&gt;x&lt;/b&gt;\\|ops');
  });

  it('does not break when there are no leads or evidence', () => {
    const markdown = buildMarkdownReport(
      reportInput({ leads: [], bookmarks: [], notes: {}, caseEvidence: [] }),
    );
    expect(markdown).toContain('No leads were produced');
    expect(markdown).toContain('No bookmarks.');
    expect(markdown).toContain('No notes.');
  });
});

describe('JSON report', () => {
  it('is valid JSON with lead evidence only', () => {
    const input = reportInput();
    const parsed = JSON.parse(buildJsonReport(input)) as {
      format: string;
      leads: Lead[];
      evidence: NormalizedEvent[];
      bookmarks: NormalizedEvent[];
      caseEvidence: NormalizedEvent[];
      limitations: string[];
      notes: Record<string, string>;
    };
    expect(parsed.format).toBe('logsleuth-report');
    expect(parsed.leads.length).toBeGreaterThan(0);
    expect(parsed.evidence).toHaveLength(4);
    expect(parsed.bookmarks.map((e) => e.id)).toEqual(['e2']);
    expect(parsed.caseEvidence).toHaveLength(3);
    expect(parsed.notes.e1).toContain('owner');
    expect(parsed.limitations.join(' ')).toContain('Heuristics');
    expect(parsed.evidence[0].raw).toEqual({ note: 'raw record', nested: { pipe: 'a|b' } });
  });

  it('carries the local assistant summary and its local-only note', () => {
    const parsed = JSON.parse(buildJsonReport(reportInput())) as {
      assistant: {
        title: string;
        paragraphs: string[];
        sections: Array<{ heading: string; lines: string[] }>;
        disclaimer: string;
        generatedLocally: boolean;
        model: string;
        note: string;
      };
    };
    expect(parsed.assistant.title).toBe('Case overview');
    expect(parsed.assistant.generatedLocally).toBe(true);
    expect(parsed.assistant.model).toContain('none');
    expect(parsed.assistant.note).toContain('Generated locally on your device');
    expect(parsed.assistant.disclaimer).toContain('no trained model');
    expect(parsed.assistant.paragraphs.join(' ')).toContain('4 events from 1 file');
    expect(parsed.assistant.sections.some((section) => section.heading === 'Leads by severity')).toBe(true);
  });

  it('keeps raw records out of the top level', () => {
    const parsed = JSON.parse(buildJsonReport(reportInput())) as Record<string, unknown>;
    expect(parsed.events).toBeUndefined();
    expect(parsed.dataset).toBeDefined();
  });
});

describe('slugify', () => {
  it('makes safe filenames', () => {
    expect(slugify('Demo Case / Incident #1')).toBe('demo-case-incident-1');
    expect(slugify('***')).toBe('case');
  });
});
