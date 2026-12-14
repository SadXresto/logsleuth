import type { Lead, NormalizedEvent, ReportInput, RuleSettings } from './types';
import {
  ACTION_LABELS,
  DEFAULT_SETTINGS,
  eventSummary,
  formatTime,
  formatNumber,
  timestampRange,
} from './format';
import { RULE_META } from './detect';
import { buildAssistantAnswer, type AssistantAnswer } from './assistant';

/** Fixed note that marks the assistant summary as local text, not a model output. */
export const ASSISTANT_REPORT_NOTE =
  'Generated locally on your device from the parsed events and the rule output. No trained model, ' +
  'no downloaded weights and no network request. The summary repeats facts that appear in this report ' +
  'and adds no new findings.';

export function assistantSummary(input: ReportInput): AssistantAnswer {
  return buildAssistantAnswer(
    {
      dataset: input.dataset,
      leads: input.leads,
      bookmarks: input.bookmarks,
      notes: input.notes,
      caseEvidence: input.caseEvidence,
    },
    'overview',
  );
}

function assistantMarkdown(answer: AssistantAnswer): string[] {
  return [
    '## Local assistant summary',
    '',
    `> ${escapeText(ASSISTANT_REPORT_NOTE)}`,
    '',
    `### ${escapeText(answer.title)}`,
    '',
    ...answer.paragraphs.flatMap((paragraph) => [escapeText(paragraph), '']),
    ...answer.sections.flatMap((section) => [
      `**${escapeText(section.heading)}**`,
      '',
      ...section.lines.map((line) => `- ${escapeText(line, true)}`),
      '',
    ]),
    `Assistant limits: ${escapeText(answer.disclaimer)}`,
    '',
  ];
}

/** Remove control characters and escape Markdown/HTML metacharacters in untrusted text. */
export function escapeText(value: string, tableCell = false): string {
  let text = String(value ?? '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n');
  if (tableCell) text = text.replace(/\n+/g, ' ');
  text = text.replace(/\\/g, '\\\\').replace(/\|/g, '\\|').replace(/`/g, "'");
  text = text.replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return text;
}

function cell(value: string, max = 0): string {
  const escaped = escapeText(value, true);
  return max > 0 && escaped.length > max ? `${escaped.slice(0, max)}…` : escaped;
}

export function eventLabel(event: NormalizedEvent): string {
  return `${formatTime(event.timestamp, true)} ${event.severity} ${event.host || '-'} ${event.account || '-'}`;
}

function evidenceTable(events: NormalizedEvent[], notes: Record<string, string>): string {
  const rows = [
    '| Event ID | Time (UTC) | Severity | Type | Account | Host | Source IP | Message | Note |',
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- |',
  ];
  for (const event of events) {
    rows.push(
      `| ${cell(event.id, 40)} | ${formatTime(event.timestamp, true)} | ${event.severity} | ${
        ACTION_LABELS[event.action]
      } | ${cell(event.account || '-')} | ${cell(event.host || '-')} | ${cell(event.sourceIp || '-')} | ${cell(
        eventSummary(event),
        160,
      )} | ${cell(notes[event.id] ?? '')} |`,
    );
  }
  if (events.length === 0) rows.push('| – | – | – | – | – | – | – | No events selected | – |');
  return rows.join('\n');
}

function ruleSettingsLine(settings: RuleSettings): string {
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
    .filter((_, index) => settings.workDays.includes(index))
    .join(', ');
  return `Work window: ${String(settings.workStart).padStart(2, '0')}:00–${String(
    settings.workEnd,
  ).padStart(2, '0')}:00 UTC (${days || 'no days'}); burst ${settings.burstThreshold} failures / ${
    settings.burstWindowMinutes
  } min; failures-then-success ${settings.failureThenSuccessThreshold}.`;
}

function leadSection(lead: Lead, events: NormalizedEvent[], notes: Record<string, string>): string {
  const meta = RULE_META[lead.ruleId];
  const supporting = lead.eventIds
    .map((id) => events.find((event) => event.id === id))
    .filter((event): event is NormalizedEvent => Boolean(event));
  return [
    `### ${escapeText(lead.title)}`,
    '',
    `- **Lead ID:** ${escapeText(lead.id)}`,
    `- **Rule:** ${meta.name} (\`${lead.ruleId}\`)`,
    `- **Severity of hypothesis:** ${lead.severity}`,
    `- **Window:** ${formatTime(lead.timeStart, true)} → ${formatTime(lead.timeEnd, true)} UTC`,
    `- **Evidence events:** ${lead.eventIds.length}`,
    '',
    `**Hypothesis (not a confirmed incident):** ${escapeText(lead.hypothesis)}`,
    '',
    `**Why this lead exists:** ${escapeText(lead.rationale)}`,
    '',
    '**What to check next:**',
    ...lead.nextChecks.map((check) => `- ${escapeText(check)}`),
    '',
    evidenceTable(supporting, notes),
    '',
    `> Rule limits: ${escapeText(meta.limits)}`,
    '',
  ].join('\n');
}

export function buildMarkdownReport(input: ReportInput): string {
  const { dataset, caseInfo, leads, bookmarks, notes, caseEvidence, settings } = input;
  const generatedAt = input.generatedAt ?? Date.now();
  const range = timestampRange(dataset.events);
  const byId = new Map(dataset.events.map((event) => [event.id, event]));
  const caseEvents = caseEvidence
    .map((id) => byId.get(id))
    .filter((event): event is NormalizedEvent => Boolean(event));
  const bookmarkedEvents = bookmarks
    .map((id) => byId.get(id))
    .filter((event): event is NormalizedEvent => Boolean(event));
  const eventNotes = Object.entries(notes).filter(([id, note]) => note.trim() && byId.has(id));

  const lines: string[] = [
    `# LogSleuth report: ${escapeText(caseInfo.title || 'Untitled case')}`,
    '',
    '> This report contains hypotheses and their supporting events. A heuristic lead is not a confirmed incident. Verify each item before you act on it.',
    '',
    '## Case',
    '',
    `- **Analyst:** ${escapeText(caseInfo.analyst || 'Not set')}`,
    `- **Case title:** ${escapeText(caseInfo.title || 'Untitled case')}`,
    `- **Generated (UTC):** ${formatTime(generatedAt, true)}`,
    `- **Case opened (UTC):** ${formatTime(caseInfo.createdAt, true)}`,
    `- **Summary:** ${escapeText(caseInfo.summary || 'No summary written yet.')}`,
    '',
    '## Data scope',
    '',
    `- **Dataset:** ${escapeText(dataset.name)}`,
    `- **Events:** ${formatNumber(dataset.events.length)}`,
    `- **Rejected rows:** ${formatNumber(dataset.errors.length)}`,
    ...(range
      ? [`- **Time span:** ${formatTime(range.min, true)} → ${formatTime(range.max, true)} UTC`]
      : ['- **Time span:** no events']),
    `- **Files:** ${
      dataset.files.map((file) => `${escapeText(file.name)} (${file.format}, ${formatNumber(file.events)} events)`).join('; ') ||
      'none'
    }`,
    '',
    '### Processing notes',
    '',
    '- All parsing and analysis ran in the browser. No log data was uploaded.',
    '- Imported timestamps without a zone are treated as UTC.',
    `- ${escapeText(ruleSettingsLine(settings || DEFAULT_SETTINGS))}`,
    '',
    ...assistantMarkdown(assistantSummary(input)),
    '## Investigation leads',
    '',
    leads.length === 0
      ? 'No leads were produced by the current rules and settings.'
      : `${leads.length} lead(s) from ${new Set(leads.map((lead) => lead.ruleId)).size} rule(s). Each lead lists the exact events that produced it.`,
    '',
    ...leads.map((lead) => leadSection(lead, dataset.events, notes)),
    '## Case evidence',
    '',
    `Ordered evidence selected by the analyst (${caseEvents.length} event(s)).`,
    '',
    evidenceTable(caseEvents, notes),
    '',
    '## Bookmarked events',
    '',
    bookmarkedEvents.length === 0
      ? 'No bookmarks.'
      : evidenceTable(bookmarkedEvents, notes),
    '',
    '## Analyst notes',
    '',
    eventNotes.length === 0
      ? 'No notes.'
      : eventNotes
          .map(([id, note]) => {
            const event = byId.get(id)!;
            return `- **${escapeText(eventLabel(event))}** (\`${escapeText(id)}\`): ${escapeText(note).replace(
              /\n/g,
              ' ',
            )}`;
          })
          .join('\n'),
    '',
    '## Limits',
    '',
    '- The rules in this report are simple heuristics. They can miss attacks and they can flag normal activity.',
    '- Rarity and bursts are relative to the imported data only. This is not a full SIEM and has no threat intelligence.',
    '- A lead is a hypothesis. Confirm with asset owners, change records, identity logs, EDR data and network telemetry.',
    '- Logs can be incomplete, altered, or time-shifted. Preserve originals and record the chain of custody.',
    '',
    '## Reproduction',
    '',
    'Open LogSleuth, import the same files, use the same settings, and compare the lead IDs and evidence event IDs.',
    '',
    '## Appendix: raw evidence records',
    '',
    ...(caseEvents.length === 0
      ? ['No case evidence selected.', '']
      : caseEvents.map(
          (event) =>
            `### ${escapeText(event.id)} — ${escapeText(event.source.file)} row ${event.source.row}\n\n\`\`\`json\n${JSON.stringify(
              event.raw,
              null,
              2,
            ).replace(/```/g, "'''")}\n\`\`\`\n`,
        )),
    '---',
    `Generated by LogSleuth ${escapeText(new Date(generatedAt).toISOString())}. Local processing only.`,
    '',
  ];
  return lines.join('\n');
}

export function buildJsonReport(input: ReportInput): string {
  const { dataset, caseInfo, leads, bookmarks, notes, caseEvidence, settings } = input;
  const generatedAt = input.generatedAt ?? Date.now();
  const byId = new Map(dataset.events.map((event) => [event.id, event]));
  const supportingIds = new Set(leads.flatMap((lead) => lead.eventIds));
  const report = {
    format: 'logsleuth-report',
    version: 1,
    generatedAt: new Date(generatedAt).toISOString(),
    disclaimer:
      'Leads are hypotheses from local heuristics, not confirmed incidents. This tool is not a SIEM and does not detect every attack.',
    case: caseInfo,
    dataset: {
      name: dataset.name,
      importedAt: new Date(dataset.importedAt).toISOString(),
      files: dataset.files,
      eventCount: dataset.events.length,
      rejectedCount: dataset.errors.length,
    },
    settings,
    assistant: {
      ...assistantSummary(input),
      generatedLocally: true,
      model: 'none (deterministic text from the parsed events and rule output)',
      note: ASSISTANT_REPORT_NOTE,
    },
    leads: leads.map((lead) => ({ ...lead, ruleName: RULE_META[lead.ruleId].name })),
    caseEvidence: caseEvidence
      .map((id) => byId.get(id))
      .filter((event): event is NormalizedEvent => Boolean(event)),
    bookmarks: bookmarks
      .map((id) => byId.get(id))
      .filter((event): event is NormalizedEvent => Boolean(event)),
    notes,
    // Include lead evidence and case evidence, with original records. Everything else stays out.
    evidence: Array.from(supportingIds)
      .map((id) => byId.get(id))
      .filter((event): event is NormalizedEvent => Boolean(event)),
    limitations: [
      'Heuristics can miss attacks and can flag normal activity.',
      'Rarity is measured only against the imported dataset.',
      'No threat intelligence or external enrichment is used.',
      'Timestamps without a zone are treated as UTC.',
    ],
  };
  return JSON.stringify(report, null, 2);
}

export function downloadText(filename: string, content: string, mime = 'text/plain'): void {
  const blob = new Blob([content], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = 'noopener';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2_000);
}

export function slugify(value: string): string {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'case'
  );
}
