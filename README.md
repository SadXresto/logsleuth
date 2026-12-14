# LogSleuth

LogSleuth is a local-first incident investigation workbench for blue-team analysts and authorized
red-team exercises. Import JSON Lines or CSV security logs, follow explainable leads, and export a
report that shows the exact evidence behind every hypothesis.

![LogSleuth workbench](docs/logsleuth.png)

**Core promise:** answer what happened, in what order; which accounts, hosts, IPs and processes are
involved; which events deserve attention and why; what evidence supports each finding; and what to
check next.

LogSleuth is not a SIEM. It is a focused analysis surface for a set of exported logs.

**Run it now:** <https://logsleuth-p9igwo-preview.freebuff.site>. Read new updates in the
[commit history](https://github.com/SadXresto/logsleuth/commits/main) and the
[releases](https://github.com/SadXresto/logsleuth/releases) on the
[public project page](https://github.com/SadXresto/logsleuth).

## Quick start

Requirements: Node.js 20 or newer.

```bash
npm install
npm run dev
```

Open <http://localhost:3000>. Then either:

- Click **Load demo case** and follow **Guide**, or
- Drop `public/samples/demo-incident.jsonl` and/or `public/samples/vpn-sample.csv` into the page.

All parsing and analysis run in your browser. Logs are not uploaded.

### Production build

```bash
npm run build
npm run preview
```

## What the workbench does

1. **Import** JSON Lines, NDJSON, a JSON array of objects, or CSV by drag-and-drop or file picker.
   Multiple files merge into one dataset. The hard limit is 150,000 events, and the parser reports
   when it hits it.
2. **Normalize** each row into a common event: UTC time, host, account, source and destination IP,
   process, parent process, action, outcome, severity, and message. The untouched record is kept and
   can be viewed or copied in the inspector.
3. **Reject with detail.** Rows that cannot be parsed are listed with file, row, reason and a preview.
   Download the rejected rows as CSV.
4. **Investigate on a timeline.** Filter by time range and preset, host, account, IP, event type,
   severity and free text. Click any row to inspect normalized fields, linked leads, notes and the
   original record.
5. **Follow leads, both ways.** Every lead lists the rule that produced it, a hypothesis, its
   rationale, next checks, rule limits, and the exact event IDs. Every cited event shows which leads
   reference it.
6. **Record the case.** Bookmark events, add notes, build an ordered evidence list, and export a
   self-contained Markdown or JSON report with raw records. The report starts with the local
   assistant summary and a note that it was generated locally from the events and rules.
7. **Use the demo.** A synthetic shift with normal activity plus a plausible incident, and a
   seven-step guided walkthrough.
8. **Ask the local assistant.** A short professional answer for the overview, the leads, the case
   evidence or the data quality. It writes from the parsed events and rule output already on the
   page, cites event IDs, and states the limits. It has no trained model and no network calls. The
   Markdown and JSON reports include the overview summary, with a note that it was generated locally
   from the events and rules.

## Evidence-to-lead view

![Evidence focus: one lead, its seven events, and the leads that cite the selected event](docs/evidence-view.png)

Leads are shown in the left panel. Select a lead to:

- focus the timeline on exactly the events that produced it;
- see the rule, threshold, rationale, next checks and limits in the expanded card;
- jump to the first evidence event in the inspector.

The inspector then lists every lead that cites the selected event. This two-way link is the core of
the tool: a pattern is never separated from its evidence.

## Rules and what they can conclude

All rules run locally over the imported data. Thresholds are configurable in **Settings**.

| Rule | Fires when | Default | What it cannot tell you |
| --- | --- | --- | --- |
| Failure burst | Failed logins from one source within a window | 5 failures / 10 min | Shared NAT, broken automation and typos look the same |
| Failures across accounts | One source fails three or more accounts in a window | 3 accounts | A proxy or SSO front end can group unrelated users |
| Failures then success | Repeated failures for one account, then a success in the same window | 3 failures / 10 min | Users forget passwords; context decides |
| Privilege change | Group, role or privilege change events | Any | Planned admin work and onboarding look the same |
| Rare process | A process name appears exactly once in the dataset | Any | Rarity is relative to this dataset, not the fleet |
| Off-hours login | Successful login outside the configured UTC window | 08:00–18:00, Mon–Fri | Time zones, on-call and travel cause this |

**Leads are hypotheses.** They are labelled as such in the UI and in every export. They can miss
attacks, and they can flag benign activity. LogSleuth has no threat intelligence, no external
enrichment and no detection signatures. Use it to organize an investigation, not to replace one.

Time handling: timestamps without a zone, and the work window, are treated as UTC. The timeline is
displayed in UTC everywhere.

## Supported formats

### JSON Lines / NDJSON

One JSON object per line. A single JSON array of objects is also accepted. Field names are matched
case-insensitively and ignore punctuation, so `TargetUserName`, `target_user_name` and
`targetUserName` are the same field. One level of nesting is flattened, so `event.outcome` maps to the
outcome field.

Example:

```json
{"@timestamp":"2026-12-09T11:18:02Z","Computer":"SRV-DC01","TargetUserName":"svc_backup","IpAddress":"203.0.113.45","EventType":"logon","Status":"success","Severity":"high","Message":"Remote interactive logon succeeded"}
```

### CSV

The first row must be a header. Standard quoting, doubled quotes, CRLF and embedded newlines are
supported. Rows with the wrong column count are rejected individually.

Example:

```csv
Timestamp,Computer,UserName,SourceIP,EventType,Status,Severity,Message
2026-12-10T08:02:11Z,VPN-GW01,alice,10.10.2.20,login,success,info,"VPN session opened, MFA accepted"
```

### Recognized column names

| Field | Example aliases |
| --- | --- |
| Time | `timestamp`, `@timestamp`, `time`, `ts`, `datetime`, `TimeGenerated`, `event_time` |
| Host | `host`, `hostname`, `Computer`, `device`, `workstation` |
| Account | `user`, `username`, `TargetUserName`, `SubjectUserName`, `account` |
| Source IP | `src_ip`, `source_ip`, `IpAddress`, `client_ip`, `remote_ip` |
| Dest IP | `dst_ip`, `dest_ip`, `destination_ip` |
| Process | `process`, `process_name`, `Image`, `exe` |
| Parent | `parent_process`, `ParentImage`, `parent` |
| Action | `action`, `event_type`, `EventType`, `activity`, `operation` |
| Status | `status`, `outcome`, `result`, `event_outcome` |
| Severity | `severity`, `level`, `priority` |
| Message | `message`, `msg`, `description`, `details` |

Accepted time values: ISO 8601, `YYYY-MM-DD HH:MM:SS` (UTC when no zone is present), and epoch seconds
or milliseconds. A row without a readable timestamp is rejected. If action and status fields are
missing, the parser infers a type and outcome from the message text.

## Privacy and safety

- Parsing, rules, evidence links and reports run in the browser. There are no uploads, telemetry, analytics
  or external AI calls.
- Imported and pasted content is treated as untrusted data. It is rendered as React text, never as HTML,
  and is never executed. Markdown exports escape HTML and table characters.
- The local assistant is text built from your parsed data and rule output. It has no trained model, no
  downloaded weights and no network request. It cannot see logs that were not imported.
- Logs are held in memory for the tab. Settings, bookmarks, notes, case details and evidence IDs are saved
  in this browser's `localStorage`; the log records themselves are not. Export before you close the tab.
- The tool has no scanning, exploitation, persistence or credential-collection features. Use it only on
  logs and systems you are authorized to analyze.
- The demo data is synthetic.

## Demo walkthrough

1. Select **Load demo case**. The set contains a normal morning shift, a spray-like burst from one IP, a
   burst against `svc_backup` followed by a success, an unexplained privileged group change, a rare
   process, and an off-hours login.
2. Open **Guide** and step through the investigation. Each step can focus the relevant lead or evidence.
3. Compare the unexplained group change with the planned change carrying ticket `CHG-1042`.
4. Bookmark events, write notes, add evidence to the case, then open **Report** and export.

The demo also includes `vpn-sample.csv` with three intentionally bad rows to show rejected-row
handling. Loading the demo replaces the current in-memory logs and clears case items.

## Tests and checks

```bash
npm run typecheck   # TypeScript
npm test            # Vitest: parsing, rules, evidence links, filters, report export
npm run build       # production build
```

Parsing tests cover JSONL, CSV, aliases, timestamps, rejection reasons and rejected-row export. Rule
tests cover each heuristic and its boundaries. Report tests cover escaping, evidence inclusion and
valid JSON, and the local assistant summary with its local-only note. Assistant tests cover scope
counts, event citations, hostile text as plain data and the data-quality report.

## Project structure

```
src/
  lib/          parsing, normalization, rules, filters, report, storage
  lib/__tests__/
  state/        reducer and derived evidence index
  components/   workbench UI
public/samples/ demo and CSV sample logs
```

## Known limitations

- Heuristics only. No correlation across long time ranges, no baselining over days, no anomaly models.
- No live ingestion, agent, database, or multi-user case sharing.
- 150,000 events per browser session; very large files are parsed in batches but still use tab memory.
  At the cap the tab keeps every original record, so memory goes up with the number of fields and the
  file size. In a test with a 21 MB, 152,000-row JSON Lines file, the app stopped at 150,000 events and
  the tab used about 214 MB of JavaScript heap. A reload after that took about 2 seconds on a fast
  machine. Expect more memory and a slower reload with wider records or a slower computer. Close the tab
  after a large import to release the memory.
- Re-importing logs creates a new dataset in the same tab. New events get new event IDs, so old bookmarks
  or notes for those exact events will not attach to them.
- Timestamps are treated as UTC; time zone conversion is not applied.
- The evidence list is ordered by the analyst, not by causal inference.
- The local assistant is not an AI model. It writes fixed, professional text from your data and the
  rules. It adds no new facts, no threat intelligence and no severity of its own.

## Updates

Changes land on `main` as commits, and tagged releases describe larger changes. Every push and pull
request to `main` must pass the CI workflow in `.github/workflows/ci.yml`, which runs `npm ci`,
the typecheck, the tests and the build.

- Commit history: <https://github.com/SadXresto/logsleuth/commits/main>
- Releases: <https://github.com/SadXresto/logsleuth/releases>

Follow the repository to get new updates.

## License

MIT. Copyright (c) 2026 SadXresto and LogSleuth contributors. See [LICENSE](LICENSE).

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## Security

Please report vulnerabilities privately. See [SECURITY.md](SECURITY.md).
