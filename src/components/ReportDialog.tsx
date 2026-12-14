import { useMemo, useState } from 'react';
import { useStore } from '../state/store';
import { Modal } from './Modal';
import { buildJsonReport, buildMarkdownReport, downloadText, slugify } from '../lib/report';
import { formatNumber } from '../lib/format';

export function ReportDialog() {
  const { state, dataset, leads, dispatch, notify } = useStore();
  const [mode, setMode] = useState<'markdown' | 'json'>('markdown');

  const content = useMemo(() => {
    if (!dataset) return '';
    const input = {
      dataset,
      caseInfo: state.caseInfo,
      leads,
      bookmarks: state.bookmarks,
      notes: state.notes,
      caseEvidence: state.caseEvidence,
      settings: state.settings,
    };
    return mode === 'markdown' ? buildMarkdownReport(input) : buildJsonReport(input);
  }, [dataset, state.caseInfo, state.bookmarks, state.notes, state.caseEvidence, state.settings, leads, mode]);

  if (!state.reportOpen || !dataset) return null;

  const base = slugify(state.caseInfo.title);
  const fileName = `logsleuth-${base}.${mode === 'markdown' ? 'md' : 'json'}`;
  const evidenceCount = new Set(leads.flatMap((lead) => lead.eventIds)).size;

  return (
    <Modal
      title="Export investigation report"
      subtitle={`${leads.length} lead(s), ${formatNumber(evidenceCount)} cited events, ${formatNumber(
        state.caseEvidence.length,
      )} case evidence events.`}
      onClose={() => dispatch({ type: 'report', open: false })}
      wide
      footer={
        <>
          <span className="modal-foot-note">
            All text is escaped for Markdown/HTML. Original records are included for case evidence.
          </span>
          <div className="modal-foot-actions">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(content);
                  notify(`${mode === 'markdown' ? 'Markdown' : 'JSON'} report copied.`);
                } catch {
                  notify('Clipboard access was blocked by the browser.', 'error');
                }
              }}
            >
              Copy
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                downloadText(fileName, content, mode === 'markdown' ? 'text/markdown' : 'application/json');
                notify(`Downloaded ${fileName}.`);
              }}
            >
              Download {mode === 'markdown' ? '.md' : '.json'}
            </button>
          </div>
        </>
      }
    >
      <div className="report-toolbar">
        <div className="segmented" role="tablist" aria-label="Report format">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'markdown'}
            className={mode === 'markdown' ? 'is-active' : ''}
            onClick={() => setMode('markdown')}
          >
            Markdown
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'json'}
            className={mode === 'json' ? 'is-active' : ''}
            onClick={() => setMode('json')}
          >
            JSON
          </button>
        </div>
        <span className="muted small">
          Preview. Hypotheses are labelled and include rule limits.
        </span>
      </div>
      <pre className="report-preview">{content}</pre>
    </Modal>
  );
}
