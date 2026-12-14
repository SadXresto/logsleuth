import { useStore } from '../state/store';
import { eventSummary, formatTime } from '../lib/format';

export function CasePanel() {
  const { state, dataset, dispatch } = useStore();
  const byId = new Map((dataset?.events ?? []).map((event) => [event.id, event]));
  const evidence = state.caseEvidence
    .map((id) => byId.get(id))
    .filter((event): event is NonNullable<typeof event> => Boolean(event));
  const notesCount = Object.keys(state.notes).length;

  return (
    <div className="side-scroll case-panel">
      <div className="case-form">
        <label>
          <span>Case title</span>
          <input
            value={state.caseInfo.title}
            maxLength={160}
            onChange={(event) => dispatch({ type: 'case-info', patch: { title: event.target.value } })}
            placeholder="For example: Suspicious VPN access, 9 Dec"
          />
        </label>
        <label>
          <span>Analyst</span>
          <input
            value={state.caseInfo.analyst}
            maxLength={80}
            onChange={(event) => dispatch({ type: 'case-info', patch: { analyst: event.target.value } })}
            placeholder="Your name or handle"
          />
        </label>
        <label>
          <span>Summary</span>
          <textarea
            value={state.caseInfo.summary}
            rows={3}
            maxLength={2000}
            onChange={(event) => dispatch({ type: 'case-info', patch: { summary: event.target.value } })}
            placeholder="What do you think happened, and what is still unknown?"
          />
        </label>
      </div>

      <div className="case-stats">
        <span>
          <strong>{evidence.length}</strong> evidence events
        </span>
        <span>
          <strong>{state.bookmarks.length}</strong> bookmarks
        </span>
        <span>
          <strong>{notesCount}</strong> notes
        </span>
      </div>

      <div className="case-actions">
        <button
          type="button"
          className="btn btn-primary btn-sm"
          onClick={() => dispatch({ type: 'report', open: true })}
          disabled={!dataset}
        >
          Export report
        </button>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => dispatch({ type: 'walkthrough', open: true, step: 0 })}
        >
          Investigate with the guide
        </button>
      </div>

      <h3 className="case-list-title">Evidence, in the order you added it</h3>
      {evidence.length === 0 ? (
        <div className="panel-empty compact">
          <p>
            No case evidence yet. Open an event in the timeline, then use <strong>Add to case</strong>.
            You can also add all evidence from a lead in the Leads tab.
          </p>
        </div>
      ) : (
        <ol className="case-list">
          {evidence.map((event) => (
            <li key={event.id}>
              <button
                type="button"
                className="case-event"
                onClick={() => dispatch({ type: 'select-event', id: event.id })}
              >
                <span className={`sev-dot sev-${event.severity}`} />
                <span>
                  <strong>{formatTime(event.timestamp, true)}</strong>
                  <em>{eventSummary(event)}</em>
                  <span className="case-event-meta">
                    {event.host || '—'} · {event.account || '—'}
                    {state.notes[event.id] ? ' · note' : ''}
                  </span>
                </span>
              </button>
              <button
                type="button"
                className="icon-btn small"
                onClick={() => dispatch({ type: 'case-remove', id: event.id })}
                aria-label={`Remove ${event.id} from case`}
              >
                ✕
              </button>
            </li>
          ))}
        </ol>
      )}

      <p className="side-footer">
        Case details, notes and evidence IDs are saved in this browser. Imported logs stay in memory for
        this tab only, so export the report before you close it.
      </p>
    </div>
  );
}
