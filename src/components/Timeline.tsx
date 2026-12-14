import { useEffect, useState } from 'react';
import { useStore } from '../state/store';
import { ACTION_LABELS, eventSummary, formatDate, formatNumber, formatTime } from '../lib/format';
import type { NormalizedEvent } from '../lib/types';

const PAGE = 300;

export function Timeline() {
  const { state, visibleEvents, evidenceIndex, dispatch, leads } = useStore();
  const [limit, setLimit] = useState(PAGE);

  useEffect(() => {
    setLimit(PAGE);
  }, [state.filters, state.activeLeadId]);

  const shown = visibleEvents.slice(0, limit);
  const activeLead = state.activeLeadId ? leads.find((lead) => lead.id === state.activeLeadId) : null;
  let currentDay = '';

  return (
    <section className="timeline" aria-label="Incident timeline">
      <header className="panel-head timeline-head">
        <div>
          <h2>Timeline</h2>
          <p>
            {formatNumber(visibleEvents.length)} events
            {activeLead ? ' in the selected lead' : ' after filters'} · times shown in UTC
          </p>
        </div>
        <div className="timeline-legend" aria-hidden="true">
          <span className="legend-item">
            <i className="lead-mark" /> cited by lead
          </span>
          <span className="legend-item">
            <i className="case-mark" /> in case
          </span>
        </div>
      </header>

      {visibleEvents.length === 0 ? (
        <div className="panel-empty">
          <h3>No events match these filters</h3>
          <p>Clear or widen the filters. The imported events are still in memory.</p>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => {
              dispatch({ type: 'reset-filters' });
              dispatch({ type: 'focus-lead', id: null });
            }}
          >
            Clear all filters
          </button>
        </div>
      ) : (
        <div className="timeline-scroll">
          <div className="timeline-table" role="table" aria-label="Event table">
            {shown.map((event) => {
              const day = formatDate(event.timestamp);
              const showDay = day !== currentDay;
              currentDay = day;
              return (
                <div key={event.id}>
                  {showDay && (
                    <div className="day-divider" role="row">
                      <span>{day}</span>
                    </div>
                  )}
                  <TimelineRow
                    event={event}
                    leadCount={evidenceIndex[event.id]?.length ?? 0}
                    selected={state.selectedEventId === event.id}
                    inCase={state.caseEvidence.includes(event.id)}
                    bookmarked={state.bookmarks.includes(event.id)}
                    onSelect={() => dispatch({ type: 'select-event', id: event.id })}
                  />
                </div>
              );
            })}
          </div>
          {visibleEvents.length > shown.length && (
            <div className="load-more">
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setLimit((value) => value + PAGE)}>
                Show {formatNumber(Math.min(PAGE, visibleEvents.length - shown.length))} more
              </button>
              <span>
                Showing {formatNumber(shown.length)} of {formatNumber(visibleEvents.length)}
              </span>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

function TimelineRow({
  event,
  leadCount,
  selected,
  inCase,
  bookmarked,
  onSelect,
}: {
  event: NormalizedEvent;
  leadCount: number;
  selected: boolean;
  inCase: boolean;
  bookmarked: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      className={`event-row sev-${event.severity} ${selected ? 'is-selected' : ''}`}
      onClick={onSelect}
      aria-pressed={selected}
      title="Open the event inspector"
    >
      <span className="event-time">{formatTime(event.timestamp)}</span>
      <span className={`sev-dot sev-${event.severity}`} title={`Severity: ${event.severity}`} />
      <span className="event-main">
        <span className="event-title">
          <span className="action-tag">{ACTION_LABELS[event.action]}</span>
          <span className="event-message">{eventSummary(event)}</span>
        </span>
        <span className="event-meta">
          {event.account && <span className="meta-user">{event.account}</span>}
          {event.host && <span className="meta-host">{event.host}</span>}
          {event.sourceIp && <span className="meta-ip">{event.sourceIp}</span>}
          {event.process && <span className="meta-proc">{event.process}</span>}
        </span>
      </span>
      <span className="event-badges">
        {leadCount > 0 && <span className="badge badge-lead">{leadCount} lead{leadCount > 1 ? 's' : ''}</span>}
        {bookmarked && <span className="badge badge-bookmark" title="Bookmarked">★</span>}
        {inCase && <span className="badge badge-case" title="In case evidence">case</span>}
      </span>
    </button>
  );
}
