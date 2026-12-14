import { useState, type DragEvent } from 'react';
import { useStore } from './state/store';
import { Header } from './components/Header';
import { EmptyState } from './components/EmptyState';
import { FilterBar } from './components/FilterBar';
import { LeadsPanel } from './components/LeadsPanel';
import { Timeline } from './components/Timeline';
import { Inspector } from './components/Inspector';
import { ReportDialog } from './components/ReportDialog';
import { AssistantDialog } from './components/AssistantDialog';
import { SettingsDialog } from './components/SettingsDialog';
import { Walkthrough } from './components/Walkthrough';

export default function App() {
  const { dataset, state, importFiles, dispatch } = useStore();
  const [dragging, setDragging] = useState(false);

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    if (!event.dataTransfer.types.includes('Files')) return;
    event.preventDefault();
    if (dataset) setDragging(true);
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
    if (event.dataTransfer.files.length > 0) void importFiles(event.dataTransfer.files);
  };

  return (
    <div
      className="app"
      onDragOver={handleDragOver}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false);
      }}
      onDrop={handleDrop}
    >
      <Header />
      {dataset ? (
        <>
          <FilterBar />
          <div className="workbench">
            <LeadsPanel />
            <Timeline />
            <Inspector />
          </div>
        </>
      ) : (
        <EmptyState />
      )}

      <footer className="app-footer">
        <span>Local processing only · no uploads, telemetry or external AI</span>
        <span>JSONL + CSV · 150,000 event limit · UTC timestamps</span>
        <span>Heuristics are hypotheses, not a SIEM</span>
      </footer>

      <Walkthrough />
      <ReportDialog />
      <AssistantDialog />
      <SettingsDialog />

      {state.loading.active && (
        <div className="loading-overlay" role="status" aria-live="polite">
          <div className="loading-card">
            <span className="spinner" aria-hidden="true" />
            <strong>{state.loading.label}</strong>
            <div className="progress-track">
              <div className="progress-bar" style={{ width: `${Math.max(6, state.loading.progress)}%` }} />
            </div>
            {state.loading.detail && <span className="muted small">{state.loading.detail}</span>}
            <span className="muted small">{state.loading.progress}% — parsed in this tab, not uploaded</span>
          </div>
        </div>
      )}

      {dragging && (
        <div className="drag-overlay" aria-hidden="true">
          <div>
            <strong>Drop to import logs</strong>
            <span>Files are parsed locally. Current data is kept and new events are merged.</span>
          </div>
        </div>
      )}

      {state.toast && (
        <div className={`toast toast-${state.toast.kind}`} role="status">
          <span>{state.toast.message}</span>
          <button
            type="button"
            className="icon-btn small"
            onClick={() => dispatch({ type: 'toast', toast: null })}
            aria-label="Dismiss message"
          >
            ✕
          </button>
        </div>
      )}
    </div>
  );
}
