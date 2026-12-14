import type { Dataset, Lead, NormalizedEvent } from './types';
import {
  ACTION_LABELS,
  LEAD_SEVERITY_ORDER,
  formatDate,
  formatDuration,
  formatNumber,
  formatTime,
  timestampRange,
} from './format';
import { RULE_META } from './detect';

/**
 * The local assistant writes short, professional text from the parsed events and
 * rule output. It is deterministic, has no trained model, and never uses the network.
 */
export type AssistantIntent = 'overview' | 'leads' | 'evidence' | 'quality';

export const ASSISTANT_INTENTS: Array<{ id: AssistantIntent; label: string }> = [
  { id: 'overview', label: 'Overview' },
  { id: 'leads', label: 'Leads' },
  { id: 'evidence', label: 'Evidence' },
  { id: 'quality', label: 'Data quality' },
];

export const ASSISTANT_DISCLAIMER =
  'Local assistant: this answer is built on your device from the parsed events and rule output. ' +
  'It has no trained model and makes no network request. Every finding is a hypothesis; confirm it ' +
  'against the cited events.';

export interface AssistantInput {
  dataset: Dataset;
  leads: Lead[];
  bookmarks: string[];
  notes: Record<string, string>;
  caseEvidence: string[];
}

export interface AssistantSection {
  heading: string;
  lines: string[];
}

export interface AssistantAnswer {
  title: string;
  paragraphs: string[];
  sections: AssistantSection[];
  disclaimer: string;
}

const plural = (count: number, word: string, pluralWord = `${word}s`) =>
  `${formatNumber(count)} ${count === 1 ? word : pluralWord}`;

function severityBreakdown(leads: Lead[]): string {
  const order: Array<Lead['severity']> = ['critical', 'high', 'medium', 'low'];
  const parts = order
    .map((severity) => [severity, leads.filter((lead) => lead.severity === severity).length] as const)
    .filter(([, count]) => count > 0)
    .map(([severity, count]) => `${count} ${severity}`);
  return parts.length > 0 ? parts.join(', ') : 'none';
}

function eventLine(event: NormalizedEvent): string {
  const parts = [
    `${formatDate(event.timestamp)} ${formatTime(event.timestamp)} UTC`,
    event.host || 'no host',
    event.account ? `account ${event.account}` : 'no account',
    ACTION_LABELS[event.action].toLowerCase(),
  ];
  if (event.sourceIp) parts.push(`from ${event.sourceIp}`);
  parts.push(`(${event.source.file} row ${event.source.row})`);
  return parts.join(' · ');
}

function leadHeading(lead: Lead): string {
  return `${lead.severity.toUpperCase()} · ${lead.title}`;
}

export function buildAssistantAnswer(input: AssistantInput, intent: AssistantIntent): AssistantAnswer {
  const { dataset, leads } = input;
  const events = dataset.events;
  const range = timestampRange(events);
  const sorted = [...leads].sort(
    (a, b) =>
      LEAD_SEVERITY_ORDER[a.severity] - LEAD_SEVERITY_ORDER[b.severity] || a.timeStart - b.timeStart,
  );
  const hosts = new Set(events.map((event) => event.host).filter(Boolean));
  const accounts = new Set(events.map((event) => event.account).filter(Boolean));
  const ips = new Set(events.flatMap((event) => [event.sourceIp, event.destIp]).filter(Boolean));
  const processes = new Set(events.map((event) => event.process).filter(Boolean));

  const scope = [
    `${plural(events.length, 'event')} from ${plural(dataset.files.length, 'file')}`,
    range
      ? `${formatDate(range.min)} ${formatTime(range.min)} to ${formatDate(range.max)} ${formatTime(range.max)} UTC (${formatDuration(range.min, range.max)})`
      : 'no time range',
    `${plural(hosts.size, 'host')}, ${plural(accounts.size, 'account')}, ${plural(
      ips.size,
      'IP address',
      'IP addresses',
    )}, ${plural(processes.size, 'process', 'processes')}`,
  ].join('. ');

  const byId = new Map(events.map((event) => [event.id, event] as const));

  if (intent === 'overview') {
    const top = sorted.slice(0, 5);
    const paragraphs = [
      `Scope: ${scope}.`,
      `${plural(leads.length, 'lead')} from the six rules${
        leads.length > 0 ? ` (${severityBreakdown(leads)})` : ''
      }. ${plural(dataset.errors.length, 'row')} rejected by the parser.`,
    ];
    if (leads.length === 0) {
      paragraphs.push(
        'No rule fired on this dataset. That does not clear the activity: check the timeline for accounts, hosts and IPs of interest, and lower the thresholds in Settings if the rules are too strict for this data.',
      );
    } else {
      paragraphs.push(
        `Start with the ${top[0].severity} lead, then work down the list. Each lead lists the exact events behind it so you can confirm or dismiss it.`,
      );
    }
    const sections: AssistantSection[] = [];
    if (top.length > 0) {
      sections.push({
        heading: 'Leads by severity',
        lines: top.map(
          (lead) =>
            `${leadHeading(lead)} — ${plural(lead.eventIds.length, 'event')}, ${formatTime(lead.timeStart)}–${formatTime(lead.timeEnd)} UTC. ${lead.hypothesis}`,
        ),
      });
      sections.push({
        heading: 'First checks',
        lines: top[0].nextChecks.slice(0, 3),
      });
    }
    return { title: 'Case overview', paragraphs, sections, disclaimer: ASSISTANT_DISCLAIMER };
  }

  if (intent === 'leads') {
    const shown = sorted.slice(0, 8);
    return {
      title: 'Explainable leads',
      paragraphs: [
        `Scope: ${scope}.`,
        shown.length === leads.length
          ? `All ${plural(leads.length, 'lead')} are listed with their evidence and limits.`
          : `The ${shown.length} highest-severity leads are listed. ${leads.length - shown.length} more are in the leads panel.`,
      ],
      sections: shown.map((lead) => {
        const meta = RULE_META[lead.ruleId];
        const evidence = lead.eventIds
          .slice(0, 6)
          .map((id) => byId.get(id))
          .filter((event): event is NormalizedEvent => Boolean(event))
          .map((event) => {
            const parts = [formatTime(event.timestamp), event.host, event.account, ACTION_LABELS[event.action]];
            return parts.filter(Boolean).join(' · ');
          });
        return {
          heading: leadHeading(lead),
          lines: [
            `Hypothesis: ${lead.hypothesis}`,
            `Why it fired: ${lead.rationale}`,
            `Evidence (${lead.eventIds.length}): ${lead.eventIds.slice(0, 8).join(', ')}${
              lead.eventIds.length > 8 ? ', …' : ''
            }`,
            ...evidence.map((line) => `  ${line}`),
            `Rule limit: ${meta.limits}`,
            `Next checks: ${lead.nextChecks.slice(0, 3).join(' ')}`,
          ],
        };
      }),
      disclaimer: ASSISTANT_DISCLAIMER,
    };
  }

  if (intent === 'evidence') {
    const caseEvents = input.caseEvidence
      .map((id) => byId.get(id))
      .filter((event): event is NormalizedEvent => Boolean(event))
      .sort((a, b) => a.timestamp - b.timestamp);
    const bookmarked = input.bookmarks
      .map((id) => byId.get(id))
      .filter((event): event is NormalizedEvent => Boolean(event))
      .sort((a, b) => a.timestamp - b.timestamp);
    const noteIds = Object.keys(input.notes).sort();
    const sections: AssistantSection[] = [];

    sections.push({
      heading: `Case evidence (${caseEvents.length})`,
      lines:
        caseEvents.length === 0
          ? ['No events have been added to the case yet.']
          : caseEvents.slice(0, 20).map(eventLine),
    });
    sections.push({
      heading: `Bookmarks (${bookmarked.length})`,
      lines:
        bookmarked.length === 0
          ? ['No events are bookmarked.']
          : bookmarked.slice(0, 20).map(eventLine),
    });
    sections.push({
      heading: `Notes (${noteIds.length})`,
      lines:
        noteIds.length === 0
          ? ['No analyst notes yet.']
          : noteIds.slice(0, 20).map((id) => {
              const event = byId.get(id);
              const note = input.notes[id];
              const leadTitles = leads.filter((lead) => lead.eventIds.includes(id)).map((lead) => lead.title);
              return `${event ? `${formatTime(event.timestamp)} UTC · ${event.host} · ` : `${id} · `}${note}${
                leadTitles.length > 0 ? ` (leads: ${leadTitles.join('; ')})` : ''
              }`;
            }),
    });

    const cited = leads.filter((lead) => lead.eventIds.some((id) => input.caseEvidence.includes(id)));
    return {
      title: 'Case evidence summary',
      paragraphs: [
        `${plural(caseEvents.length, 'event')} in the case, ${plural(bookmarked.length, 'bookmark')} and ${plural(noteIds.length, 'note')}.`,
        cited.length > 0
          ? `${plural(cited.length, 'lead')} cite at least one case event: ${cited.map((lead) => lead.title).join('; ')}.`
          : 'No lead cites a case event yet. Add the events behind a lead if you want the report to show that link.',
      ],
      sections,
      disclaimer: ASSISTANT_DISCLAIMER,
    };
  }

  const reasons = new Map<string, number>();
  for (const error of dataset.errors) {
    reasons.set(error.reason, (reasons.get(error.reason) ?? 0) + 1);
  }
  const missingHost = events.filter((event) => !event.host).length;
  const missingAccount = events.filter((event) => !event.account).length;
  const missingIp = events.filter((event) => !event.sourceIp && !event.destIp).length;
  const missingProcess = events.filter((event) => !event.process).length;
  const missingTime = events.filter((event) => !Number.isFinite(event.timestamp)).length;

  return {
    title: 'Data quality',
    paragraphs: [
      `Scope: ${scope}.`,
      dataset.errors.length === 0
        ? 'No rows were rejected. Parsing covered every row in the selected files.'
        : `${plural(dataset.errors.length, 'row')} rejected. Review the rejected rows before you draw conclusions; missing events can hide or inflate a pattern.`,
    ],
    sections: [
      {
        heading: 'Rejected rows',
        lines:
          reasons.size === 0
            ? ['None.']
            : [...reasons.entries()].map(([reason, count]) => `${count} × ${reason}`),
      },
      {
        heading: 'Missing fields',
        lines: [
          `${plural(missingHost, 'event')} without a host`,
          `${plural(missingAccount, 'event')} without an account`,
          `${plural(missingIp, 'event')} without a source or destination IP`,
          `${plural(missingProcess, 'event')} without a process name`,
          `${plural(missingTime, 'event')} without a readable timestamp`,
        ],
      },
      {
        heading: 'Checks before you report',
        lines: [
          'Confirm the time range matches the shift you were asked to review.',
          'Confirm the hosts and accounts you expected are present.',
          'Check the rejected rows for the accounts and hosts in your leads.',
          'State the rule thresholds and the UTC time basis in the case summary.',
        ],
      },
    ],
    disclaimer: ASSISTANT_DISCLAIMER,
  };
}

/** Plain-text form of an answer, for copying. */
export function assistantAnswerText(answer: AssistantAnswer): string {
  const parts = [answer.title, '', ...answer.paragraphs, ''];
  for (const section of answer.sections) {
    parts.push(`## ${section.heading}`, ...section.lines.map((line) => `- ${line}`), '');
  }
  parts.push(answer.disclaimer);
  return parts.join('\n');
}
