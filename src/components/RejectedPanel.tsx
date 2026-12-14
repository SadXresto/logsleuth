import { useStore } from '../state/store';
import { formatNumber } from '../lib/format';
import { rejectedRowsCsv } from '../lib/parse';
import { downloadText } from '../lib/report';

export function RejectedPanel() {
  const { dataset, notify } = useStore();
  const errors = dataset?.errors ?? [];

  return (
    <div className="side-scroll rejected-panel">
      <div className="rejected-head">
        <div>
          <h3>{formatNumber(errors.length)} rejected row(s)</h3>
          <p>Rows that could not be normalized are listed here. They do not appear in the timeline.</p>
        </div>
        {errors.length > 0 && (
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => {
              downloadText(`logsleuth-rejected-${Date.now()}.csv`, rejectedRowsCsv(errors), 'text/csv');
              notify('Rejected rows downloaded as CSV.');
            }}
          >
            Download CSV
          </button>
        )}
      </div>

      {errors.length === 0 ? (
        <div className="panel-empty compact">
          <p>No rejected rows. All parsed records had a readable timestamp.</p>
        </div>
      ) : (
        <ul className="rejected-list">
          {errors.slice(0, 200).map((error, index) => (
            <li key={`${error.file}-${error.row}-${index}`}>
              <span className="rejected-loc">
                {error.file} · row {error.row || '—'}
              </span>
              <span className="rejected-reason">{error.reason}</span>
              {error.preview && <code className="rejected-preview">{error.preview}</code>}
            </li>
          ))}
        </ul>
      )}
      {errors.length > 200 && (
        <p className="muted small">Showing the first 200. Download the CSV for the full list.</p>
      )}

      <p className="side-footer">
        Common causes: no timestamp column, a malformed JSON line, or a CSV row with the wrong number of
        columns. Check the timestamp formats in the README.
      </p>
    </div>
  );
}
