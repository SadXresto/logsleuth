import type {
  EventAction,
  LogFormat,
  NormalizedEvent,
  Outcome,
  ParseError,
  ParseResult,
  RawRecord,
  Severity,
} from './types';

const TIME_ALIASES = [
  'timestamp',
  'time',
  'ts',
  'date',
  'datetime',
  'event_time',
  'eventtime',
  'timegenerated',
  'utctime',
  'occurred_at',
  'created_at',
];
const HOST_ALIASES = [
  'host',
  'hostname',
  'host_name',
  'computername',
  'computer',
  'device',
  'device_name',
  'workstation',
  'sourcehost',
  'src_host',
];
const ACCOUNT_ALIASES = [
  'user',
  'username',
  'user_name',
  'account',
  'account_name',
  'accountname',
  'subjectusername',
  'subject_user_name',
  'targetusername',
  'target_user_name',
  'src_user',
  'userid',
];
const IP_ALIASES = [
  'ip',
  'src_ip',
  'source_ip',
  'srcip',
  'sourceip',
  'client_ip',
  'clientip',
  'remote_ip',
  'remoteip',
  'srcaddr',
  'sourceaddress',
  'ipaddress',
  'address',
];
const DEST_IP_ALIASES = [
  'dest_ip',
  'dst_ip',
  'destination_ip',
  'destip',
  'dstip',
  'destinationip',
  'dstaddr',
  'destaddress',
  'remote_addr',
];
const PROCESS_ALIASES = [
  'process',
  'process_name',
  'processname',
  'image',
  'proc',
  'exe',
  'program',
  'executable',
];
const PARENT_ALIASES = [
  'parent_process',
  'parentprocess',
  'parent_process_name',
  'parent',
  'parent_image',
  'parentimage',
];
const ACTION_ALIASES = [
  'action',
  'event',
  'event_type',
  'eventtype',
  'event_name',
  'eventname',
  'activity',
  'operation',
  'type',
];
const STATUS_ALIASES = ['status', 'outcome', 'result', 'event_outcome', 'eventoutcome', 'success'];
const SEVERITY_ALIASES = ['severity', 'level', 'priority', 'syslog_severity'];
const MESSAGE_ALIASES = ['message', 'msg', 'description', 'details', 'detail', 'summary', 'event_message'];

/** Hard cap for one import. The dataset cap is the same value. */
export const MAX_EVENTS = 150_000;
const PROGRESS_BATCH = 1_500;

export interface ParseOptions {
  fileName?: string;
  format?: LogFormat;
  maxEvents?: number;
  onProgress?: (processed: number, total: number) => void;
}

function normalizeKey(key: string): string {
  return key.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/** Flatten one-level objects into alias keys, for example `event.outcome`. */
function flattenRecord(record: RawRecord): Map<string, unknown> {
  const flat = new Map<string, unknown>();
  for (const [key, value] of Object.entries(record)) {
    if (value === null || value === undefined) continue;
    if (typeof value === 'object') {
      if (Array.isArray(value)) {
        if (value.every((v) => typeof v !== 'object' || v === null)) {
          flat.set(normalizeKey(key), value.join(', '));
        }
        continue;
      }
      for (const [childKey, childValue] of Object.entries(value as RawRecord)) {
        if (childValue === null || childValue === undefined) continue;
        if (typeof childValue === 'object') continue;
        flat.set(normalizeKey(`${key}${childKey}`), childValue);
      }
      continue;
    }
    flat.set(normalizeKey(key), value);
  }
  return flat;
}

/** Look up the first alias that has a non-empty scalar value. */
function pick(flat: Map<string, unknown>, aliases: string[]): string {
  for (const alias of aliases) {
    const value = flat.get(normalizeKey(alias));
    if (value === undefined || value === null) continue;
    if (typeof value === 'boolean') return String(value);
    const text = String(value).trim();
    if (text) return text;
  }
  return '';
}

function safeStringify(value: unknown): string {
  try {
    const seen = new WeakSet<object>();
    return JSON.stringify(value, (_k, v) => {
      if (typeof v === 'object' && v !== null) {
        if (seen.has(v as object)) return '[circular]';
        seen.add(v as object);
      }
      return v;
    });
  } catch {
    return '"[unserializable record]"';
  }
}

export function parseTimestamp(value: string): number {
  const trimmed = value.trim();
  if (!trimmed) return NaN;
  if (/^\d+(\.\d+)?$/.test(trimmed)) {
    const numeric = Number(trimmed);
    if (!Number.isFinite(numeric)) return NaN;
    // Milliseconds, or seconds with optional fractions.
    if (numeric > 1e12) return Math.round(numeric);
    if (numeric > 1e6) return Math.round(numeric * 1000);
    return NaN;
  }
  // Accept "2026-12-09 08:01:12" and "2026/12/09 08:01:12" as UTC.
  const normalized = trimmed
    .replace(/^(\d{4})\/(\d{2})\/(\d{2})/, '$1-$2-$3')
    .replace(' ', 'T');
  const hasZone = /(Z|[+-]\d{2}:?\d{2})$/i.test(normalized);
  const parsed = Date.parse(hasZone ? normalized : `${normalized}Z`);
  return Number.isNaN(parsed) ? NaN : parsed;
}

export function deriveSeverity(action: EventAction, raw: string): Severity {
  const text = raw.toLowerCase().trim();
  if (text) {
    if (/^(critical|crit|fatal|emergency|5)$/.test(text)) return 'critical';
    if (/^(high|error|err|4)$/.test(text)) return 'high';
    if (/^(medium|warning|warn|3)$/.test(text)) return 'medium';
    if (/^(low|notice|2)$/.test(text)) return 'low';
    if (/^(info|information|informational|debug|verbose|1|0)$/.test(text)) return 'info';
  }
  if (action === 'group_change' || action === 'privilege') return 'high';
  if (action === 'login_failure') return 'medium';
  if (action === 'file_access') return 'low';
  return 'info';
}

export function classifyAction(rawAction: string, message: string, status: string): EventAction {
  const action = rawAction.toLowerCase();
  const msg = message.toLowerCase();
  const st = status.toLowerCase();
  const combined = `${action} ${msg}`;

  if (/(logout|logoff|logged off|logged out|signout|sign out|session closed)/.test(combined)) return 'logout';
  if (
    /(group|role|privileg|sudo)/.test(action) &&
    /(add|chang|grant|assign|modif)/.test(action)
  ) {
    return 'group_change';
  }
  if (
    /(added to (the )?(domain )?admins|added to .*group|group membership|member added|sudoers|admin group|granted .*privilege|privilege escalation)/.test(
      combined,
    )
  ) {
    return 'group_change';
  }
  const loginLike = /(login|logon|signin|sign in|authenticat|session opened|password)/.test(combined);
  if (loginLike) {
    const failure =
      /(fail|denied|invalid|unsuccess|reject|incorrect|error)/.test(combined) ||
      /^(fail|failure|failed|denied|false|0)$/.test(st);
    const success =
      /(success|succeeded|accepted|granted|true|1)/.test(st) ||
      /(success|succeeded|accepted)/.test(msg);
    if (failure) return 'login_failure';
    if (success) return 'login_success';
    return 'login_success';
  }
  if (/(process|command|exec|program|image)/.test(combined) && /(creat|start|launch|exec|run)/.test(combined)) {
    return 'process_start';
  }
  if (/(connect|network|dns|socket|tcp|udp|flow|egress|download|upload)/.test(combined)) return 'network';
  if (/(file|share|read|write)/.test(combined) && /(access|open|read|write|modif)/.test(combined)) {
    return 'file_access';
  }
  if (/(audit|policy|config)/.test(combined)) return 'audit';
  return 'other';
}

function deriveOutcome(action: EventAction, status: string): Outcome {
  const text = status.toLowerCase().trim();
  if (/^(fail|failure|failed|denied|false|0|error|blocked)$/.test(text)) return 'failure';
  if (/^(success|succeeded|accepted|true|1|ok|allowed)$/.test(text)) return 'success';
  if (action === 'login_failure') return 'failure';
  if (action === 'login_success') return 'success';
  return 'unknown';
}

interface NormalizeContext {
  fileName: string;
  row: number;
  baseId: number;
}

/** Turn one untrusted record into a normalized event. Never executes content. */
export function normalizeRecord(
  record: RawRecord,
  ctx: NormalizeContext,
): { event: NormalizedEvent } | { error: ParseError } {
  const flat = flattenRecord(record);
  const timestampRaw = pick(flat, TIME_ALIASES);
  const timestamp = parseTimestamp(timestampRaw);
  if (!timestampRaw) {
    return {
      error: {
        file: ctx.fileName,
        row: ctx.row,
        reason: 'Missing timestamp field',
        preview: previewRecord(record),
      },
    };
  }
  if (Number.isNaN(timestamp)) {
    return {
      error: {
        file: ctx.fileName,
        row: ctx.row,
        reason: `Unreadable timestamp: ${truncate(timestampRaw, 60)}`,
        preview: previewRecord(record),
      },
    };
  }

  const host = pick(flat, HOST_ALIASES);
  const account = pick(flat, ACCOUNT_ALIASES);
  const message = pick(flat, MESSAGE_ALIASES);
  const rawAction = pick(flat, ACTION_ALIASES);
  const status = pick(flat, STATUS_ALIASES);
  const processName = pick(flat, PROCESS_ALIASES);

  const action = classifyAction(rawAction, message, status);
  const outcome = deriveOutcome(action, status);
  const severity = deriveSeverity(action, pick(flat, SEVERITY_ALIASES));

  return {
    event: {
      id: `e${ctx.baseId + ctx.row}`,
      timestamp,
      timestampRaw: truncate(timestampRaw, 80),
      host,
      account,
      sourceIp: pick(flat, IP_ALIASES),
      destIp: pick(flat, DEST_IP_ALIASES),
      process: processName,
      parentProcess: pick(flat, PARENT_ALIASES),
      action,
      outcome,
      severity,
      message,
      raw: record,
      source: { file: ctx.fileName, row: ctx.row },
    },
  };
}

function truncate(text: string, length: number): string {
  return text.length > length ? `${text.slice(0, length)}…` : text;
}

function previewRecord(record: RawRecord): string {
  return truncate(safeStringify(record), 240);
}

/** RFC 4180-style CSV rows. Handles quotes, doubled quotes and newlines in fields. */
export function* csvRows(text: string): Generator<string[]> {
  const input = text.replace(/^\uFEFF/, '');
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  let i = 0;

  const commit = (): string[] | null => {
    const cells = [...row, field];
    row = [];
    field = '';
    return cells.some((cell) => cell.trim() !== '') ? cells : null;
  };

  while (i < input.length) {
    const char = input[i];
    if (inQuotes) {
      if (char === '"') {
        if (input[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        i += 1;
        continue;
      }
      field += char;
      i += 1;
      continue;
    }
    if (char === '"') {
      inQuotes = true;
      i += 1;
      continue;
    }
    if (char === ',') {
      row.push(field);
      field = '';
      i += 1;
      continue;
    }
    if (char === '\r' || char === '\n') {
      const cells = commit();
      if (cells) yield cells;
      if (char === '\r' && input[i + 1] === '\n') i += 1;
      i += 1;
      continue;
    }
    field += char;
    i += 1;
  }
  const last = commit();
  if (last) yield last;
}

export function parseCsvRows(text: string): string[][] {
  return Array.from(csvRows(text));
}

export function detectFormat(fileName: string, text: string): LogFormat {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.csv')) return 'csv';
  if (lower.endsWith('.jsonl') || lower.endsWith('.ndjson') || lower.endsWith('.json')) return 'jsonl';
  const firstLine = text.trimStart().split(/\r?\n/, 1)[0] ?? '';
  if (firstLine.startsWith('{') || firstLine.startsWith('[')) return 'jsonl';
  return 'csv';
}

/** One parsed row, or a row-level error. Errors keep the row number. */
type Candidate = { row: number; record: RawRecord } | { row: number; error: ParseError };

function* csvCandidates(text: string, fileName: string): Generator<Candidate> {
  const rows = csvRows(text);
  const headerRow = rows.next();
  if (headerRow.done) {
    yield { row: 1, error: { file: fileName, row: 1, reason: 'File is empty', preview: '' } };
    return;
  }
  const header = headerRow.value.map((cell) => cell.trim());
  const normalizedHeader = header.map(normalizeKey);
  const hasTime = TIME_ALIASES.some((alias) => normalizedHeader.includes(normalizeKey(alias)));
  if (!hasTime) {
    yield {
      row: 1,
      error: {
        file: fileName,
        row: 1,
        reason: 'CSV header has no timestamp column (try timestamp, time, ts or @timestamp)',
        preview: header.join(','),
      },
    };
    return;
  }
  let row = 1;
  for (const cells of rows) {
    row += 1;
    if (cells.length !== header.length) {
      yield {
        row,
        error: {
          file: fileName,
          row,
          reason: `Column count ${cells.length} does not match header count ${header.length}`,
          preview: truncate(cells.join(','), 240),
        },
      };
      continue;
    }
    const record: RawRecord = {};
    header.forEach((name, index) => {
      record[name || `column_${index + 1}`] = cells[index];
    });
    yield { row, record };
  }
}

function* jsonlCandidates(text: string, fileName: string): Generator<Candidate> {
  const trimmed = text.replace(/^\uFEFF/, '').trim();
  if (!trimmed) {
    yield { row: 1, error: { file: fileName, row: 1, reason: 'File is empty', preview: '' } };
    return;
  }

  // Tolerate a single JSON array of objects, which some exports use.
  if (trimmed.startsWith('[')) {
    try {
      const parsed: unknown = JSON.parse(trimmed);
      if (!Array.isArray(parsed)) throw new Error('not an array');
      for (let index = 0; index < parsed.length; index += 1) {
        const entry = parsed[index];
        if (entry === null || typeof entry !== 'object' || Array.isArray(entry)) {
          yield {
            row: index + 1,
            error: {
              file: fileName,
              row: index + 1,
              reason: 'Array entry is not an object',
              preview: truncate(safeStringify(entry), 240),
            },
          };
          continue;
        }
        yield { row: index + 1, record: entry as RawRecord };
      }
      return;
    } catch {
      // Fall through to line parsing so one broken line does not hide the rest.
    }
  }

  const lines = trimmed.split(/\r?\n/);
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index].trim();
    if (!line) continue;
    const row = index + 1;
    try {
      const parsed: unknown = JSON.parse(line);
      if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
        yield {
          row,
          error: { file: fileName, row, reason: 'Line is not a JSON object', preview: truncate(line, 240) },
        };
        continue;
      }
      yield { row, record: parsed as RawRecord };
    } catch {
      yield { row, error: { file: fileName, row, reason: 'Invalid JSON', preview: truncate(line, 240) } };
    }
  }
}

/** Cheap row count for the progress bar. CSV fields with newlines can inflate it slightly. */
function countLines(text: string): number {
  let count = 0;
  for (let i = 0; i < text.length; i += 1) {
    if (text.charCodeAt(i) === 10) count += 1;
  }
  return count + 1;
}

/**
 * Parse and normalize an upload. Yields to the UI in batches so progress paints,
 * and stops at `maxEvents` with one clear error.
 */
export async function parseLogText(text: string, options: ParseOptions = {}): Promise<ParseResult> {
  const fileName = options.fileName ?? 'upload.log';
  const format = options.format ?? detectFormat(fileName, text);
  const maxEvents = options.maxEvents ?? MAX_EVENTS;
  const onProgress = options.onProgress;
  const total = Math.max(1, countLines(text));
  const events: NormalizedEvent[] = [];
  const errors: ParseError[] = [];
  let processed = 0;
  let skipped = 0;
  let firstSkippedRow = 0;

  for (const candidate of format === 'csv' ? csvCandidates(text, fileName) : jsonlCandidates(text, fileName)) {
    processed += 1;
    if ('error' in candidate) {
      if (!firstSkippedRow) errors.push(candidate.error);
    } else if (events.length < maxEvents) {
      const result = normalizeRecord(candidate.record, { fileName, row: candidate.row, baseId: 0 });
      if ('event' in result) events.push(result.event);
      else errors.push(result.error);
    } else {
      if (!firstSkippedRow) firstSkippedRow = candidate.row;
      skipped += 1;
    }
    if (processed % PROGRESS_BATCH === 0) {
      onProgress?.(Math.min(processed, total), total);
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  }

  if (skipped > 0) {
    errors.push({
      file: fileName,
      row: firstSkippedRow,
      reason: `Event limit reached (cap ${maxEvents.toLocaleString('en-US')} events per import). ${skipped.toLocaleString(
        'en-US',
      )} more row(s) were not read. Split the file and import the rest.`,
      preview: '',
    });
  }

  onProgress?.(total, total);
  return { events, errors, format };
}

/** Download rejected rows as CSV. All fields are quoted and escaped. */
export function rejectedRowsCsv(errors: ParseError[]): string {
  const cell = (value: string | number) => `"${String(value).replace(/"/g, '""')}"`;
  const header = ['file', 'row', 'reason', 'preview'].map(cell).join(',');
  const lines = errors.map((error) =>
    [cell(error.file), cell(error.row), cell(error.reason), cell(error.preview)].join(','),
  );
  return [header, ...lines].join('\r\n');
}
