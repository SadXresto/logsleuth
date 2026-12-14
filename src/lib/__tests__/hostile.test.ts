import { describe, expect, it } from 'vitest';
import { parseLogText, rejectedRowsCsv } from '../parse';
import { detectLeads } from '../detect';
import { buildJsonReport, buildMarkdownReport } from '../report';
import { DEFAULT_SETTINGS } from '../format';
import type { Dataset, NormalizedEvent, ReportInput } from '../types';

/**
 * Hostile fixtures: HTML tags, pipes, quotes and a broken row in each format.
 * The app must keep this text as inert data in every export.
 */
const HOSTILE_JSONL = [
  '{"timestamp":"2026-12-10T02:01:00Z","host":"<img src=x onerror=alert(\'host-json\')>","user":"svc|backup<img src=x onerror=alert(2)>","src_ip":"203.0.113.99","action":"login","status":"failure","message":"Failed password for svc|backup <script>alert(\'fail\')</script>"}',
  '{"timestamp":"2026-12-10T02:02:00Z","host":"<img src=x onerror=alert(\'host-json\')>","user":"svc|backup<img src=x onerror=alert(2)>","src_ip":"203.0.113.99","action":"login","status":"failure","message":"Failed password for svc|backup <script>alert(\'fail\')</script>"}',
  '{"timestamp":"2026-12-10T02:03:00Z","host":"<img src=x onerror=alert(\'host-json\')>","user":"svc|backup<img src=x onerror=alert(2)>","src_ip":"203.0.113.99","action":"login","status":"failure","message":"Failed password for svc|backup <script>alert(\'fail\')</script>"}',
  '{"timestamp":"2026-12-10T02:04:00Z","host":"<img src=x onerror=alert(\'host-json\')>","user":"svc|backup<img src=x onerror=alert(2)>","src_ip":"203.0.113.99","action":"login","status":"success","message":"Accepted password <b>for</b> svc|backup"}',
  '{"timestamp":"2026-12-10T03:10:00Z","host":"WS|01","user":"night|ops<b>bold</b>","src_ip":"198.51.100.7","action":"login","status":"success","message":"Off-hours logon <iframe src=javascript:alert(3)> a|b"}',
  '{"timestamp":"2026-12-10T04:00:00Z","host":"srv|01","user":"root","action":"process start","process":"<script>alert(\'proc\')</script>","message":"Process started | with pipe"}',
  'this is not json <script>alert(\'rejected-json\')</script> | "quoted" tail',
].join('\n');

const HOSTILE_CSV = [
  'Timestamp,Computer,UserName,SourceIP,EventType,Status,Severity,Message',
  '2026-12-10T08:02:11Z,<img src=x onerror=alert(\'host-csv\')>,alice,"10.0.0.1|10.0.0.2",login,success,info,"<b>bold</b> | pipe | <script>alert(\'csv\')</script>"',
  '2026-12-10T08:03:11Z,WS-1,bob,10.0.0.3,login,failure,medium,"quoted ""<iframe src=javascript:alert(1)>"" text | a | b"',
  '2026-12-10T08:04:11Z,WS-1,carol,10.0.0.4,login,success',
  'n/a,<svg onload=alert("bad-time")>,dave,"10.0.0.5|10.0.0.6",login,success,info,"<script>alert(\'timestamp\')</script>"',
].join('\n');

const CASE_EVENT_ID = 'e7';

const trimTrailingNewline = (value: string) => value.replace(/\n+$/, '');

/** Remove fenced code blocks, where raw text is inert. */
function outsideFences(markdown: string): string {
  return markdown.replace(/```[\s\S]*?```/g, '');
}

function tableRows(markdown: string): string[] {
  return markdown.split('\n').filter((line) => line.startsWith('|'));
}

/** Count pipes that are not escaped as `\|`. */
function unescapedPipes(line: string): number {
  const withoutEscaped = line.replace(/\\\|/g, '');
  return withoutEscaped.split('|').length - 1;
}

/** Minimal RFC 4180 reader, to prove the escaped CSV still splits into the right fields. */
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (inQuotes) {
      if (char === '"') {
        if (text[index + 1] === '"') {
          field += '"';
          index += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += char;
      }
      continue;
    }
    if (char === '"') {
      inQuotes = true;
    } else if (char === ',') {
      row.push(field);
      field = '';
    } else if (char === '\r' && text[index + 1] === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
      index += 1;
    } else {
      field += char;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

async function buildHostileInputs(): Promise<{ markdown: string; json: string; dataset: Dataset }> {
  const jsonl = await parseLogText(HOSTILE_JSONL, { fileName: 'hostile.jsonl' });
  const csv = await parseLogText(HOSTILE_CSV, { fileName: 'hostile.csv' });

  // The app renumbers events when files merge. Do the same so IDs stay unique.
  let nextId = 1;
  const events: NormalizedEvent[] = [...jsonl.events, ...csv.events].map((event) => ({
    ...event,
    id: `e${nextId++}`,
  }));
  const errors = [...jsonl.errors, ...csv.errors];
  const dataset: Dataset = {
    name: '2 files',
    files: [
      {
        name: 'hostile.jsonl',
        size: HOSTILE_JSONL.length,
        format: 'jsonl',
        events: jsonl.events.length,
        errors: jsonl.errors.length,
      },
      {
        name: 'hostile.csv',
        size: HOSTILE_CSV.length,
        format: 'csv',
        events: csv.events.length,
        errors: csv.errors.length,
      },
    ],
    events,
    errors,
    importedAt: Date.UTC(2026, 11, 10, 9, 0, 0),
  };

  const input: ReportInput = {
    dataset,
    caseInfo: {
      title: "<script>alert('title')</script> Case | pipe",
      analyst: '<b>analyst</b> | name',
      summary: "<img src=x onerror=alert('summary')> summary | pipe",
      createdAt: Date.UTC(2026, 11, 10, 9, 0, 0),
    },
    leads: detectLeads(events, DEFAULT_SETTINGS),
    bookmarks: [CASE_EVENT_ID],
    notes: { [CASE_EVENT_ID]: "<img src=x onerror=alert('note')> note | pipe" },
    caseEvidence: [CASE_EVENT_ID],
    settings: DEFAULT_SETTINGS,
    generatedAt: Date.UTC(2026, 11, 10, 9, 30, 0),
  };

  return {
    markdown: buildMarkdownReport(input),
    json: buildJsonReport(input),
    dataset,
  };
}

describe('hostile log content in exports', () => {
  it('parses the hostile fixtures and produces leads from them', async () => {
    const { dataset } = await buildHostileInputs();
    expect(dataset.files.map((file) => [file.format, file.events, file.errors])).toEqual([
      ['jsonl', 6, 1],
      ['csv', 2, 2],
    ]);
    expect(dataset.errors.map((error) => error.reason)).toEqual([
      'Invalid JSON',
      'Column count 6 does not match header count 8',
      'Unreadable timestamp: n/a',
    ]);
    expect(detectLeads(dataset.events, DEFAULT_SETTINGS).length).toBeGreaterThan(0);
  });

  it('escapes HTML outside Markdown code fences', async () => {
    const { markdown } = await buildHostileInputs();
    const outside = outsideFences(markdown);
    expect(outside).not.toMatch(/<script/i);
    expect(outside).not.toMatch(/<img/i);
    expect(outside).not.toMatch(/<iframe/i);
    expect(outside).not.toMatch(/<svg/i);
    expect(outside).toContain('&lt;script&gt;');
    expect(outside).toContain('&lt;img src=x onerror=alert(2)&gt;');
    expect(outside).not.toContain("<script>alert('title')</script>");
  });

  it('escapes pipes so every Markdown table row keeps its column count', async () => {
    const { markdown } = await buildHostileInputs();
    const rows = tableRows(outsideFences(markdown));
    expect(rows.length).toBeGreaterThan(4);
    expect(new Set(rows.map(unescapedPipes))).toEqual(new Set([10]));
    expect(outsideFences(markdown)).toContain('svc\\|backup');
    expect(outsideFences(markdown)).toContain('note \\| pipe');
  });

  it('keeps the raw record inside a fenced block only', async () => {
    const { markdown } = await buildHostileInputs();
    expect(markdown.match(/```json/g)).toHaveLength(1);
    expect(markdown.match(/```/g)).toHaveLength(2);
    expect(markdown).toContain("<img src=x onerror=alert('host-csv')>");
  });

  it('keeps the JSON report valid and hostile text as data', async () => {
    const { json, dataset } = await buildHostileInputs();
    const parsed = JSON.parse(json) as {
      format: string;
      case: { title: string };
      dataset: { eventCount: number; rejectedCount: number };
      leads: { title: string }[];
      evidence: NormalizedEvent[];
      caseEvidence: NormalizedEvent[];
      bookmarks: NormalizedEvent[];
      notes: Record<string, string>;
    };
    expect(parsed.format).toBe('logsleuth-report');
    expect(parsed.dataset.eventCount).toBe(dataset.events.length);
    expect(parsed.dataset.rejectedCount).toBe(3);
    expect(parsed.leads.length).toBeGreaterThan(0);
    expect(parsed.evidence.length).toBeGreaterThan(0);
    expect(parsed.caseEvidence.map((event) => event.id)).toEqual([CASE_EVENT_ID]);
    expect(parsed.bookmarks.map((event) => event.id)).toEqual([CASE_EVENT_ID]);
    expect(parsed.case.title).toBe("<script>alert('title')</script> Case | pipe");
    expect(parsed.notes[CASE_EVENT_ID]).toContain("<img src=x onerror=alert('note')>");
    expect(parsed.caseEvidence[0].host).toBe("<img src=x onerror=alert('host-csv')>");
    expect(parsed.caseEvidence[0].message).toContain("<script>alert('csv')</script>");
  });

  it('quotes every rejected CSV field and keeps HTML as inert text', async () => {
    const jsonl = await parseLogText(HOSTILE_JSONL, { fileName: 'hostile.jsonl' });
    const csv = await parseLogText(HOSTILE_CSV, { fileName: 'hostile.csv' });
    const errors = [...jsonl.errors, ...csv.errors];
    const output = rejectedRowsCsv(errors);

    expect(output.replace(/\r\n/g, '')).not.toContain('\n');
    for (const line of trimTrailingNewline(output).split('\r\n')) {
      expect(line.startsWith('"')).toBe(true);
      expect(line.endsWith('"')).toBe(true);
    }

    const rows = parseCsv(output);
    expect(rows).toHaveLength(errors.length + 1);
    expect(rows.every((row) => row.length === 4)).toBe(true);
    expect(rows[0]).toEqual(['file', 'row', 'reason', 'preview']);

    const invalidJson = rows.find((row) => row[2] === 'Invalid JSON');
    expect(invalidJson?.[3]).toContain("<script>alert('rejected-json')</script>");
    expect(invalidJson?.[3]).toContain('|');
    expect(invalidJson?.[3]).toContain('"quoted"');

    const badTimestamp = rows.find((row) => row[2].startsWith('Unreadable timestamp'));
    expect(badTimestamp?.[3]).toContain('<svg onload=alert(bad-time)>');
    expect(badTimestamp?.[3]).toContain('10.0.0.5|10.0.0.6');
    expect(badTimestamp?.[3]).toContain("<script>alert('timestamp')</script>");
  });
});
