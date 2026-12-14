import { useEffect, useState } from 'react';
import { useStore } from '../state/store';
import { ACTION_LABELS, eventSummary, formatNumber, formatTime, timestampRange } from '../lib/format';
import { RULE_META } from '../lib/detect';

export function Inspector() {
  const {
    state,
    dataset,
    selectedEvent,
    leads,
    visibleEvents,
    dispatch,
    notify,
  } = useStore();
  const [showRaw, setShowRaw] = useState(false);

  useEffect(() => {
    setShowRaw(false);
  }, [selectedEvent?.id]);

  if (!dataset) return null;

  if (!selectedEvent) {
    const range = timestampRange(dataset.events);
    return (
      <aside className="inspector" aria-label="Event inspector">
        <header className="panel-head">
          <div>
            <h2>Inspector</h2>
            <p>Select an event from the timeline</p>
          </div>
        </header>
        <div className="inspector-empty">
          <div className="dataset-summary">
            <div className="summary-item">
              <span>Events</span>
              <strong>{formatNumber(dataset.events.length)}</strong>
            </div>
            <div className="summary-item">
              <span>Leads</span>
              <strong>{formatNumber(leads.length)}</strong>
            </div>
            <div className="summary-item">
              <span>Rejected</span>
              <strong>{formatNumber(dataset.errors.length)}</strong>
            </div>
            <div className="summary-item">
              <span>Files</span>
              <strong>{formatNumber(dataset.files.length)}</strong>
            </div>
          </div>
          {range && (
            <p className="summary-range">
              {formatTime(range.min, true)} → {formatTime(range.max, true)} UTC
            </p>
          )}
          <p className="hint-copy">
            Open an event to see its normalized fields, linked leads, your notes and the untouched
            original record. Evidence counts appear on every row.
          </p>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => dispatch({ type: 'walkthrough', open: true, step: 0 })}
          >
            Open the guided walkthrough
          </button>
          {state.notes && Object.keys(state.notes).length > 0 && (
            <p className="hint-copy">{formatNumber(Object.keys(state.notes).length)} event note(s) saved locally.</p>
          )}
        </div>
      </aside>
    );
  }

  const event = selectedEvent;
  const linkedLeads = leads.filter((lead) => lead.eventIds.includes(event.id));
  const visibleIndex = visibleEvents.findIndex((item) => item.id === event.id);
  const move = (delta: number) => {
    if (visibleIndex < 0) return;
    const next = visibleEvents[visibleIndex + delta];
    if (next) dispatch({ type: 'select-event', id: next.id });
  };
  const bookmarked = state.bookmarks.includes(event.id);
  const inCase = state.caseEvidence.includes(event.id);

  return (
    <aside className="inspector has-event" aria-label="Event inspector">
      <header className="panel-head">
        <div>
          <h2>Event {event.id}</h2>
          <p>
            {formatTime(event.timestamp, true)} UTC · {event.source.file} row {event.source.row}
          </p>
        </div>
        <div className="head-tools">
          <button
            type="button"
            className="icon-btn"
            onClick={() => move(-1)}
            disabled={visibleIndex <= 0}
            aria-label="Previous visible event"
          >
            ←
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={() => move(1)}
            disabled={visibleIndex < 0 || visibleIndex >= visibleEvents.length - 1}
            aria-label="Next visible event"
          >
            →
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={() => dispatch({ type: 'select-event', id: null })}
            aria-label="Close inspector"
          >
            ✕
          </button>
        </div>
      </header>

      <div className="inspector-body">
        <div className="event-heading">
          <span className={`sev-pill sev-${event.severity}`}>{event.severity}</span>
          <span className="action-tag">{ACTION_LABELS[event.action]}</span>
          <span className="timestamp-raw">{event.timestampRaw}</span>
        </div>
        <p className="event-full-message">{eventSummary(event)}</p>

        <div className="inspector-actions">
          <button
            type="button"
            className={`btn btn-sm ${bookmarked ? 'btn-warn' : 'btn-secondary'}`}
            onClick={() => dispatch({ type: 'bookmark', id: event.id })}
            aria-pressed={bookmarked}
          >
            {bookmarked ? '★ Bookmarked' : '☆ Bookmark'}
          </button>
          <button
            type="button"
            className={`btn btn-sm ${inCase ? 'btn-warn' : 'btn-secondary'}`}
            onClick={() => dispatch({ type: 'case-evidence', id: event.id })}
            aria-pressed={inCase}
          >
            {inCase ? '✓ In case' : '+ Add to case'}
          </button>
        </div>

        <dl className="field-grid">
          <Field label="Host" value={event.host} />
          <Field label="Account" value={event.account} />
          <Field label="Source IP" value={event.sourceIp} />
          <Field label="Dest IP" value={event.destIp} />
          <Field label="Process" value={event.process} />
          <Field label="Parent" value={event.parentProcess} />
          <Field label="Outcome" value={event.outcome} />
          <Field label="Type" value={event.action} />
        </dl>

        <section className="inspector-section">
          <h3>
            Referenced by {linkedLeads.length} lead{linkedLeads.length === 1 ? '' : 's'}
          </h3>
          {linkedLeads.length === 0 ? (
            <p className="muted small">
              No rule cites this event. It is still available as evidence for your case.
            </p>
          ) : (
            <ul className="linked-leads">
              {linkedLeads.map((lead) => (
                <li key={lead.id}>
                  <button
                    type="button"
                    className="linked-lead"
                    onClick={() => dispatch({ type: 'focus-lead', id: lead.id })}
                  >
                    <span className={`sev-pill sev-${lead.severity}`}>{lead.severity}</span>
                    <span>
                      <strong>{lead.title}</strong>
                      <em>{RULE_META[lead.ruleId].name} · hypothesis</em>
                    </span>
                    <span aria-hidden="true">→</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="inspector-section">
          <h3>Analyst note</h3>
          <textarea
            className="note-input"
            value={state.notes[event.id] ?? ''}
            onChange={(input) => dispatch({ type: 'note', id: event.id, text: input.target.value })}
            placeholder="Why does this event matter? What did you check? Notes stay local and appear in the report."
            rows={4}
            maxLength={4000}
          />
        </section>

        <section className="inspector-section">
          <div className="section-head">
            <h3>Original record</h3>
            <div className="head-tools">
              <button
                type="button"
                className="mini-btn"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(JSON.stringify(event.raw, null, 2));
                    notify('Original JSON copied to the clipboard.');
                  } catch {
                    notify('Clipboard access was blocked by the browser.', 'error');
                  }
                }}
              >
                Copy JSON
              </button>
              <button type="button" className="mini-btn" onClick={() => setShowRaw((value) => !value)}>
                {showRaw ? 'Hide' : 'Show'}
              </button>
            </div>
          </div>
          <p className="muted small">Imported content is shown as text. It is never executed.</p>
          {showRaw && <pre className="raw-json">{JSON.stringify(event.raw, null, 2)}</pre>}
        </section>
      </div>
    </aside>
  );
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div className="field">
      <dt>{label}</dt>
      <dd>{value || <span className="muted">—</span>}</dd>
    </div>
  );
}
