import { describe, expect, it } from 'vitest';
import { parseLogText } from '../parse';
import { detectLeads } from '../detect';
import {
  ASSISTANT_DISCLAIMER,
  assistantAnswerText,
  buildAssistantAnswer,
  type AssistantInput,
} from '../assistant';
import { DEFAULT_SETTINGS } from '../format';
import type { Dataset, NormalizedEvent } from '../types';

const JSONL = [
  '{"timestamp":"2026-12-10T02:01:00Z","host":"SRV-DC01","user":"svc_backup","src_ip":"203.0.113.45","action":"login","status":"failure","message":"Failed logon"}',
  '{"timestamp":"2026-12-10T02:02:00Z","host":"SRV-DC01","user":"svc_backup","src_ip":"203.0.113.45","action":"login","status":"failure","message":"Failed logon"}',
  '{"timestamp":"2026-12-10T02:03:00Z","host":"SRV-DC01","user":"svc_backup","src_ip":"203.0.113.45","action":"login","status":"failure","message":"Failed logon"}',
  '{"timestamp":"2026-12-10T02:04:00Z","host":"SRV-DC01","user":"svc_backup","src_ip":"203.0.113.45","action":"login","status":"success","message":"Logon succeeded"}',
  '{"timestamp":"2026-12-10T03:10:00Z","host":"<img src=x onerror=alert(1)>","user":"night|ops","src_ip":"198.51.100.7","action":"login","status":"success","message":"Off-hours <script>alert(\'msg\')</script>"}',
  'not json at all <b>bad</b>',
].join('\n');

async function buildInput(): Promise<AssistantInput> {
  const parsed = await parseLogText(JSONL, { fileName: 'hostile.jsonl' });
  const events: NormalizedEvent[] = parsed.events.map((event, index) => ({
    ...event,
    id: `e${index + 1}`,
  }));
  const dataset: Dataset = {
    name: 'hostile.jsonl',
    files: [
      {
        name: 'hostile.jsonl',
        size: JSONL.length,
        format: 'jsonl',
        events: events.length,
        errors: parsed.errors.length,
      },
    ],
    events,
    errors: parsed.errors,
    importedAt: Date.UTC(2026, 11, 10, 9, 0, 0),
  };
  return {
    dataset,
    leads: detectLeads(events, DEFAULT_SETTINGS),
    bookmarks: ['e5'],
    notes: { e5: "<img src=x onerror=alert('note')> note | pipe" },
    caseEvidence: ['e4', 'e5'],
  };
}

describe('local assistant', () => {
  it('summarizes the dataset with counts and no model claim', async () => {
    const input = await buildInput();
    const answer = buildAssistantAnswer(input, 'overview');
    const text = assistantAnswerText(answer);
    expect(text).toContain('5 events');
    expect(text).toContain('1 row rejected');
    expect(text).toContain('2 hosts');
    expect(text).toContain('2 accounts');
    expect(answer.sections[0]?.heading).toBe('Leads by severity');
    expect(answer.disclaimer).toBe(ASSISTANT_DISCLAIMER);
    expect(answer.disclaimer).toContain('no trained model');
    expect(answer.disclaimer).toContain('no network request');
  });

  it('cites only real event IDs for each lead', async () => {
    const input = await buildInput();
    const answer = buildAssistantAnswer(input, 'leads');
    const ids = new Set(input.dataset.events.map((event) => event.id));
    expect(answer.sections.length).toBe(input.leads.length);
    for (const lead of input.leads) {
      const section = answer.sections.find((item) => item.heading.endsWith(lead.title));
      expect(section).toBeTruthy();
      expect(lead.eventIds.every((id) => ids.has(id))).toBe(true);
      expect(section?.lines.some((line) => line.startsWith(`Evidence (${lead.eventIds.length})`))).toBe(true);
      expect(section?.lines.some((line) => line.startsWith('Rule limit:'))).toBe(true);
    }
  });

  it('keeps hostile text as plain data in the evidence summary', async () => {
    const input = await buildInput();
    const answer = buildAssistantAnswer(input, 'evidence');
    const text = assistantAnswerText(answer);
    expect(text).toContain('<img src=x onerror=alert(1)>');
    expect(text).toContain("<img src=x onerror=alert('note')> note | pipe");
    expect(text).toContain('Case evidence (2)');
    expect(text.indexOf('2026-12-10 02:04')).toBeLessThan(text.indexOf('2026-12-10 03:10'));
  });

  it('reports rejected rows and missing fields without inventing facts', async () => {
    const input = await buildInput();
    const answer = buildAssistantAnswer(input, 'quality');
    const text = assistantAnswerText(answer);
    expect(text).toContain('1 × Invalid JSON');
    expect(text).toContain('0 events without a host');
    expect(answer.sections.some((section) => section.heading === 'Checks before you report')).toBe(true);
  });
});
