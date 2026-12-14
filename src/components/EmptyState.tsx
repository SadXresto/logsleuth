import { useRef, useState, type DragEvent } from 'react';
import { useStore } from '../state/store';

export function EmptyState() {
  const { importFiles, loadDemo, state } = useStore();
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
    if (event.dataTransfer.files.length > 0) void importFiles(event.dataTransfer.files);
  };

  return (
    <main className="empty-shell">
      <section className="hero">
        <div className="hero-copy">
          <span className="eyebrow">Incident workbench</span>
          <h2>Turn raw logs into leads you can defend.</h2>
          <p>
            Drop in JSON Lines or CSV security logs. LogSleuth normalizes the records, builds a
            filterable timeline, and shows hypotheses that always link back to the exact events behind
            them. Nothing leaves this tab.
          </p>
          <div className="hero-actions">
            <button type="button" className="btn btn-primary btn-lg" onClick={() => inputRef.current?.click()}>
              Import log files
            </button>
            <button type="button" className="btn btn-secondary btn-lg" onClick={() => void loadDemo()}>
              Explore the demo case
            </button>
          </div>
          <p className="hero-note">
            Start with the demo if you are new. It contains synthetic normal activity and a plausible
            investigation you can walk through in about five minutes.
          </p>
          {state.importError && <div className="inline-error">{state.importError}</div>}
        </div>

        <div
          className={`dropzone ${dragging ? 'is-dragging' : ''}`}
          onDragOver={(event) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
          onClick={() => inputRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ' ') inputRef.current?.click();
          }}
          aria-label="Drop log files here or press Enter to browse"
        >
          <input
            ref={inputRef}
            type="file"
            multiple
            accept=".jsonl,.ndjson,.json,.csv,.log,.txt,text/csv,application/json"
            hidden
            onChange={(event) => {
              if (event.target.files) void importFiles(event.target.files);
              event.target.value = '';
            }}
          />
          <svg viewBox="0 0 48 48" width="46" height="46" aria-hidden="true">
            <path
              d="M24 8v22m0-22-8 8m8-8 8 8"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M10 30v6a4 4 0 0 0 4 4h20a4 4 0 0 0 4-4v-6"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
          </svg>
          <strong>{dragging ? 'Release to parse locally' : 'Drop log files here'}</strong>
          <span>JSON Lines or CSV · up to 150,000 events</span>
          <span className="dropzone-hint">or click to choose files</span>
        </div>
      </section>

      <section className="feature-grid">
        <article className="info-card">
          <span className="info-kicker">01 · Normalize</span>
          <h3>Keep the original record</h3>
          <p>
            Each row becomes a common event: time, host, account, IPs, process, type and severity. The
            untouched record stays attached for inspection and export.
          </p>
        </article>
        <article className="info-card">
          <span className="info-kicker">02 · Investigate</span>
          <h3>Evidence-to-lead, both ways</h3>
          <p>
            Every lead cites the events that produced it. Every cited event shows which leads reference
            it. Filter the timeline by time, host, account, IP, type, severity, or free text.
          </p>
        </article>
        <article className="info-card">
          <span className="info-kicker">03 · Report</span>
          <h3>Export the case</h3>
          <p>
            Bookmark events, add notes and group evidence. Export a self-contained Markdown or JSON
            report with hypotheses, exact evidence and rule limits.
          </p>
        </article>
      </section>

      <section className="empty-bottom">
        <div className="privacy-note">
          <strong>Local by design.</strong> Parsing and rules run in this browser tab. LogSleuth makes no
          uploads, no telemetry and no external AI calls. Imported content is treated as untrusted text
          and never executed.
        </div>
        <div className="sample-links">
          <span>Sample files:</span>
          <a href={`${import.meta.env.BASE_URL}samples/demo-incident.jsonl`} download>
            demo-incident.jsonl
          </a>
          <a href={`${import.meta.env.BASE_URL}samples/vpn-sample.csv`} download>
            vpn-sample.csv (has rejected rows)
          </a>
        </div>
      </section>
    </main>
  );
}
