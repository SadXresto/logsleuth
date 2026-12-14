import { useStore } from '../state/store';
import { ACTION_LABELS, formatNumber, timestampRange, toUtcInput } from '../lib/format';
import type { EventAction, Severity } from '../lib/types';
import { hasActiveFilters } from '../lib/filter';

const SEVERITIES: Array<Severity | 'all'> = ['all', 'critical', 'high', 'medium', 'low', 'info'];

export function FilterBar() {
  const { state, dataset, hosts, accounts, ips, setFilter, dispatch, visibleEvents, leads } = useStore();
  const filters = state.filters;
  const range = dataset ? timestampRange(dataset.events) : null;
  const activeLead = state.activeLeadId ? leads.find((lead) => lead.id === state.activeLeadId) : null;

  const applyPreset = (preset: 'all' | '1h' | '6h' | '24h') => {
    if (!range) return;
    if (preset === 'all') {
      setFilter({ preset, from: '', to: '' });
      return;
    }
    const hours = preset === '1h' ? 1 : preset === '6h' ? 6 : 24;
    const from = Math.max(range.min, range.max - hours * 3_600_000);
    setFilter({ preset, from: toUtcInput(from), to: toUtcInput(range.max) });
  };

  return (
    <section className="filterbar" aria-label="Timeline filters">
      <div className="filter-row">
        <label className="search-field">
          <span className="search-icon" aria-hidden="true">
            ⌕
          </span>
          <input
            type="search"
            placeholder="Search messages, accounts, hosts, IPs, raw records…"
            value={filters.q}
            onChange={(event) => setFilter({ q: event.target.value })}
            aria-label="Search events"
          />
        </label>

        <label className="select-field">
          <span>Severity</span>
          <select
            value={filters.severity}
            onChange={(event) => setFilter({ severity: event.target.value as Severity | 'all' })}
          >
            {SEVERITIES.map((severity) => (
              <option key={severity} value={severity}>
                {severity === 'all' ? 'All severities' : severity}
              </option>
            ))}
          </select>
        </label>

        <label className="select-field">
          <span>Type</span>
          <select
            value={filters.type}
            onChange={(event) => setFilter({ type: event.target.value as EventAction | 'all' })}
          >
            <option value="all">All types</option>
            {(Object.keys(ACTION_LABELS) as EventAction[]).map((type) => (
              <option key={type} value={type}>
                {ACTION_LABELS[type]}
              </option>
            ))}
          </select>
        </label>

        <label className="select-field">
          <span>Host</span>
          <select value={filters.host} onChange={(event) => setFilter({ host: event.target.value })}>
            <option value="">All hosts</option>
            {hosts.map((host) => (
              <option key={host} value={host}>
                {host}
              </option>
            ))}
          </select>
        </label>

        <label className="select-field">
          <span>Account</span>
          <select value={filters.account} onChange={(event) => setFilter({ account: event.target.value })}>
            <option value="">All accounts</option>
            {accounts.map((account) => (
              <option key={account} value={account}>
                {account}
              </option>
            ))}
          </select>
        </label>

        <label className="select-field">
          <span>IP</span>
          <select value={filters.ip} onChange={(event) => setFilter({ ip: event.target.value })}>
            <option value="">All IPs</option>
            {ips.map((ip) => (
              <option key={ip} value={ip}>
                {ip}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="filter-row secondary">
        <div className="time-range">
          <span className="time-label">Time (UTC)</span>
          <input
            type="datetime-local"
            value={filters.from}
            max={filters.to || undefined}
            onChange={(event) => setFilter({ from: event.target.value, preset: 'custom' })}
            aria-label="From time in UTC"
          />
          <span className="dash">→</span>
          <input
            type="datetime-local"
            value={filters.to}
            min={filters.from || undefined}
            onChange={(event) => setFilter({ to: event.target.value, preset: 'custom' })}
            aria-label="To time in UTC"
          />
          {filters.from && (
            <button
              type="button"
              className="mini-btn"
              onClick={() => setFilter({ from: '', to: '', preset: 'all' })}
            >
              clear time
            </button>
          )}
        </div>

        <div className="presets" role="group" aria-label="Quick time ranges">
          {(['all', '1h', '6h', '24h'] as const).map((preset) => (
            <button
              key={preset}
              type="button"
              className={`preset ${filters.preset === preset ? 'is-active' : ''}`}
              onClick={() => applyPreset(preset)}
            >
              {preset === 'all' ? 'Full span' : `Last ${preset}`}
            </button>
          ))}
        </div>

        <div className="filter-summary">
          <strong>{formatNumber(visibleEvents.length)}</strong>
          <span>matching events</span>
          {(hasActiveFilters(filters) || activeLead) && (
            <button
              type="button"
              className="mini-btn"
              onClick={() => {
                dispatch({ type: 'reset-filters' });
                dispatch({ type: 'focus-lead', id: null });
              }}
            >
              Reset filters
            </button>
          )}
        </div>
      </div>

      {activeLead && (
        <div className="focus-banner">
          <div>
            <span className="focus-label">Evidence focus</span>
            <strong>{activeLead.title}</strong>
            <span className="focus-sub">
              Timeline is limited to the {activeLead.eventIds.length} event(s) cited by this lead. Other
              filters are paused.
            </span>
          </div>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => dispatch({ type: 'focus-lead', id: null })}>
            Exit focus
          </button>
        </div>
      )}
    </section>
  );
}
