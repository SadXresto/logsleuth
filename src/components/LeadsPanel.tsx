import { useState } from 'react';
import { useStore } from '../state/store';
import { RULE_META } from '../lib/detect';
import { formatDuration, formatNumber, formatTime } from '../lib/format';
import { CasePanel } from './CasePanel';
import { RejectedPanel } from './RejectedPanel';

type Tab = 'leads' | 'case' | 'rejected';

export function LeadsPanel() {
  const { state, dataset, leads, dispatch } = useStore();
  const [tab, setTab] = useState<Tab>('leads');

  return (
    <aside className="side-panel" aria-label="Investigation leads and case">
      <div className="side-tabs" role="tablist" aria-label="Workbench sections">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'leads'}
          className={tab === 'leads' ? 'is-active' : ''}
          onClick={() => setTab('leads')}
        >
          Leads <span className="tab-count">{leads.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'case'}
          className={tab === 'case' ? 'is-active' : ''}
          onClick={() => setTab('case')}
        >
          Case <span className="tab-count">{state.caseEvidence.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'rejected'}
          className={tab === 'rejected' ? 'is-active' : ''}
          onClick={() => setTab('rejected')}
        >
          Rejected <span className="tab-count">{dataset?.errors.length ?? 0}</span>
        </button>
      </div>

      {tab === 'leads' && (
        <div className="side-scroll">
          <div className="hypothesis-note">
            <strong>Leads are hypotheses.</strong> Each one names its rule and cites the exact events.
            Confirm before you escalate.
          </div>

          {leads.length === 0 ? (
            <div className="panel-empty compact">
              <h3>No leads from the current data</h3>
              <p>
                The rules did not fire. That does not mean the data is clean: adjust thresholds in
                Settings, or inspect the timeline directly.
              </p>
            </div>
          ) : (
            <ul className="lead-list">
              {leads.map((lead) => {
                const isActive = state.activeLeadId === lead.id;
                const meta = RULE_META[lead.ruleId];
                return (
                  <li key={lead.id}>
                    <button
                      type="button"
                      className={`lead-card sev-border-${lead.severity} ${isActive ? 'is-active' : ''}`}
                      onClick={() => dispatch({ type: 'focus-lead', id: isActive ? null : lead.id })}
                      aria-pressed={isActive}
                    >
                      <span className="lead-card-top">
                        <span className={`sev-pill sev-${lead.severity}`}>{lead.severity}</span>
                        <span className="rule-chip" title={meta.description}>
                          {meta.name}
                        </span>
                        <span className="lead-count">{lead.eventIds.length} ev</span>
                      </span>
                      <span className="lead-title">{lead.title}</span>
                      <span className="lead-entities">
                        {[
                          lead.entities.accounts.slice(0, 2).join(', '),
                          lead.entities.hosts.slice(0, 2).join(', '),
                          lead.entities.ips.slice(0, 2).join(', '),
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                      <span className="lead-time">
                        {formatTime(lead.timeStart, true)} → {formatTime(lead.timeEnd)} ·{' '}
                        {formatDuration(lead.timeStart, lead.timeEnd)}
                      </span>
                    </button>

                    {isActive && (
                      <div className={`lead-detail sev-border-${lead.severity}`}>
                        <p>{lead.rationale}</p>
                        <div className="lead-checks">
                          <h4>Check next</h4>
                          <ol>
                            {lead.nextChecks.map((check) => (
                              <li key={check}>{check}</li>
                            ))}
                          </ol>
                        </div>
                        <p className="rule-limit">
                          <strong>Rule limit:</strong> {meta.limits}
                        </p>
                        <div className="lead-detail-actions">
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => dispatch({ type: 'select-event', id: lead.eventIds[0] })}
                          >
                            Inspect first evidence
                          </button>
                          <button
                            type="button"
                            className="mini-btn"
                            onClick={() => {
                              lead.eventIds.forEach((id) => {
                                if (!state.caseEvidence.includes(id)) dispatch({ type: 'case-evidence', id });
                              });
                            }}
                          >
                            Add evidence to case
                          </button>
                        </div>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}

          <p className="side-footer">
            Rules run locally over {formatNumber(dataset?.events.length ?? 0)} events. Rarity and burst
            thresholds are relative to this dataset only.
          </p>
        </div>
      )}

      {tab === 'case' && <CasePanel />}
      {tab === 'rejected' && <RejectedPanel />}
    </aside>
  );
}
