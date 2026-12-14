import { useRef } from 'react';
import { useStore } from '../state/store';
import { formatNumber } from '../lib/format';

export function Header() {
  const { dataset, dispatch, importFiles, loadDemo, resetAll, notify } = useStore();
  const inputRef = useRef<HTMLInputElement>(null);

  const chooseFiles = () => inputRef.current?.click();

  return (
    <header className="topbar">
      <div className="brand">
        <div className="brand-mark" aria-hidden="true">
          <svg viewBox="0 0 32 32" width="28" height="28">
            <circle cx="14" cy="14" r="8.5" fill="none" stroke="currentColor" strokeWidth="2" />
            <path d="M20.5 20.5 27 27" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
            <path d="M10 14h8M14 10v8" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
          </svg>
        </div>
        <div>
          <h1>LogSleuth</h1>
          <p>Local incident investigation</p>
        </div>
      </div>

      <div className="topbar-center">
        {dataset ? (
          <div className="dataset-chip" title={`${formatNumber(dataset.events.length)} events from ${dataset.files.length} file(s)`}>
            <span className="live-dot" aria-hidden="true" />
            <strong>{dataset.name}</strong>
            <span>{formatNumber(dataset.events.length)} events</span>
            {dataset.errors.length > 0 && (
              <span className="chip-warn">{formatNumber(dataset.errors.length)} rejected</span>
            )}
          </div>
        ) : (
          <span className="local-chip">All data stays in this browser tab</span>
        )}
      </div>

      <div className="topbar-actions">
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
        <button type="button" className="btn btn-ghost" onClick={() => dispatch({ type: 'walkthrough', open: true, step: 0 })}>
          Guide
        </button>
        {dataset && (
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => dispatch({ type: 'settings-open', open: true })}
          >
            Settings
          </button>
        )}
        <button
          type="button"
          className="btn btn-ghost"
          onClick={() => {
            if (!dataset) {
              notify('Load the demo or import logs before you ask the assistant.', 'info');
              return;
            }
            dispatch({ type: 'assistant', open: true });
          }}
        >
          Assistant
        </button>
        <button
          type="button"
          className="btn btn-ghost"
          onClick={() => {
            if (!dataset) {
              notify('Load the demo or import logs before you open the report.', 'info');
              return;
            }
            dispatch({ type: 'report', open: true });
          }}
        >
          Report
        </button>
        {dataset ? (
          <button type="button" className="btn btn-primary" onClick={chooseFiles}>
            Add logs
          </button>
        ) : (
          <button type="button" className="btn btn-primary" onClick={() => void loadDemo()}>
            Load demo case
          </button>
        )}
        {dataset && (
          <button
            type="button"
            className="btn btn-quiet"
            title="Remove all imported events and local case data"
            onClick={() => {
              if (window.confirm('Clear the imported logs, bookmarks, notes and case evidence?')) resetAll();
            }}
          >
            Clear
          </button>
        )}
      </div>
    </header>
  );
}
