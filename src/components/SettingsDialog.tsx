import { useStore } from '../state/store';
import { Modal } from './Modal';
import { DEFAULT_SETTINGS } from '../lib/format';
import { RULE_META } from '../lib/detect';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function SettingsDialog() {
  const { state, dispatch, notify } = useStore();
  if (!state.settingsOpen) return null;
  const settings = state.settings;

  const toggleDay = (day: number) => {
    const days = settings.workDays.includes(day)
      ? settings.workDays.filter((value) => value !== day)
      : [...settings.workDays, day].sort();
    dispatch({ type: 'settings', patch: { workDays: days } });
  };

  return (
    <Modal
      title="Detection settings"
      subtitle="Thresholds apply immediately to the imported events. They are saved in this browser."
      onClose={() => dispatch({ type: 'settings-open', open: false })}
      footer={
        <>
          <span className="modal-foot-note">These are heuristics, not detection signatures.</span>
          <div className="modal-foot-actions">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                dispatch({ type: 'reset-settings' });
                notify('Rule thresholds reset to defaults.');
              }}
            >
              Reset defaults
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => dispatch({ type: 'settings-open', open: false })}
            >
              Done
            </button>
          </div>
        </>
      }
    >
      <div className="settings-grid">
        <section>
          <h3>Work window</h3>
          <p className="muted small">Successful logins outside this UTC window become off-hours leads.</p>
          <div className="inline-fields">
            <label>
              <span>Start (UTC hour)</span>
              <input
                type="number"
                min={0}
                max={23}
                value={settings.workStart}
                onChange={(event) =>
                  dispatch({
                    type: 'settings',
                    patch: { workStart: Math.min(23, Math.max(0, Number(event.target.value) || 0)) },
                  })
                }
              />
            </label>
            <label>
              <span>End (UTC hour)</span>
              <input
                type="number"
                min={0}
                max={23}
                value={settings.workEnd}
                onChange={(event) =>
                  dispatch({
                    type: 'settings',
                    patch: { workEnd: Math.min(23, Math.max(0, Number(event.target.value) || 0)) },
                  })
                }
              />
            </label>
          </div>
          <div className="day-row">
            {DAYS.map((label, day) => (
              <button
                key={label}
                type="button"
                className={`day-toggle ${settings.workDays.includes(day) ? 'is-on' : ''}`}
                onClick={() => toggleDay(day)}
                aria-pressed={settings.workDays.includes(day)}
              >
                {label}
              </button>
            ))}
          </div>
        </section>

        <section>
          <h3>Failure burst</h3>
          <p className="muted small">
            A source needs at least this many failures within the window. Three or more accounts makes it
            a spray-pattern lead.
          </p>
          <div className="inline-fields">
            <label>
              <span>Failures</span>
              <input
                type="number"
                min={2}
                max={100}
                value={settings.burstThreshold}
                onChange={(event) =>
                  dispatch({
                    type: 'settings',
                    patch: { burstThreshold: Math.max(2, Math.min(100, Number(event.target.value) || 2)) },
                  })
                }
              />
            </label>
            <label>
              <span>Window (minutes)</span>
              <input
                type="number"
                min={1}
                max={1440}
                value={settings.burstWindowMinutes}
                onChange={(event) =>
                  dispatch({
                    type: 'settings',
                    patch: {
                      burstWindowMinutes: Math.max(1, Math.min(1440, Number(event.target.value) || 1)),
                    },
                  })
                }
              />
            </label>
          </div>
        </section>

        <section>
          <h3>Failures then success</h3>
          <p className="muted small">
            Minimum failures for one account before a success in the same window. The default is{' '}
            {DEFAULT_SETTINGS.failureThenSuccessThreshold}.
          </p>
          <label className="full">
            <span>Failure threshold</span>
            <input
              type="number"
              min={2}
              max={100}
              value={settings.failureThenSuccessThreshold}
              onChange={(event) =>
                dispatch({
                  type: 'settings',
                  patch: {
                    failureThenSuccessThreshold: Math.max(2, Math.min(100, Number(event.target.value) || 2)),
                  },
                })
              }
            />
          </label>
        </section>
      </div>

      <div className="settings-rules">
        <h3>What the rules can and cannot say</h3>
        <ul>
          {Object.values(RULE_META).map((rule) => (
            <li key={rule.id}>
              <strong>{rule.name}:</strong> {rule.limits}
            </li>
          ))}
        </ul>
      </div>
    </Modal>
  );
}
