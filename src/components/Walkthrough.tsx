import { useStore } from '../state/store';
import { Modal } from './Modal';
import { RULE_META } from '../lib/detect';

const STEPS: Array<{ title: string; body: string[] }> = [
  {
    title: 'Load the synthetic demo case',
    body: [
      'The demo has about one shift of normal activity and a plausible incident. Load it to get one dataset with auth, process, group, network and file events.',
      'Everything is synthetic. No real hosts, accounts or people are in it. Loading the demo clears the current logs and case items in this tab.',
    ],
  },
  {
    title: 'Read the data before you chase alerts',
    body: [
      'Use the filter bar to see the shape of the shift: accounts, hosts, source IPs and event types. Search is plain text across normalized fields and (for smaller datasets) the original records.',
      'The timeline is chronological and shows UTC. Click any row to open the untouched original record in the inspector.',
    ],
  },
  {
    title: 'Start with the strongest lead',
    body: [
      'Find the “Failures then success” lead. The rule found repeated failures for one account followed by a successful login in the same window.',
      'This is a hypothesis, not an incident. The card states the rule, the threshold and the limits.',
    ],
  },
  {
    title: 'Move from lead to exact evidence',
    body: [
      'Selecting a lead focuses the timeline on the exact events it cites. Each row shows a lead badge when a rule references it.',
      'Inspect the successful login and the failures. Note the source IP, the host and the time. A success from an unfamiliar IP is the pivot.',
    ],
  },
  {
    title: 'Check what changed after the login',
    body: [
      'Look at the privilege-change lead for the same account. In the demo, the backup account is added to a privileged group shortly after the login.',
      'Then check the rare process lead. A one-off process is not proof of malice, but its parent, path and hash are worth checking.',
    ],
  },
  {
    title: 'Build a defensible case',
    body: [
      'Bookmark important events, add short notes, and add the events you rely on to the case. The case keeps your chosen order.',
      'The evidence-to-lead links work both ways: the inspector lists every lead that cites the selected event.',
    ],
  },
  {
    title: 'Export and state the limits',
    body: [
      'Open the report. Markdown is for a ticket or an incident document. JSON keeps the structured evidence and original records for tooling.',
      'The report labels each lead as a hypothesis and repeats what the rules cannot conclude. Keep the gaps visible.',
    ],
  },
];

export function Walkthrough() {
  const { state, dataset, leads, dispatch, loadDemo, notify } = useStore();
  if (!state.walkthroughOpen) return null;

  const step = Math.min(state.walkthroughStep, STEPS.length - 1);
  const current = STEPS[step];
  const findLead = (ruleId: string) => leads.find((lead) => lead.ruleId === ruleId);

  const runAction = () => {
    if (!dataset) {
      notify('Load the demo first so the walkthrough can show real events.', 'info');
      void loadDemo();
      return;
    }
    if (step <= 1) {
      dispatch({ type: 'walkthrough', open: true, step: step + 1 });
      return;
    }
    if (step === 2) {
      const lead = findLead('failure-then-success');
      if (lead) dispatch({ type: 'focus-lead', id: lead.id });
      else notify('The demo lead is not present. Check the detection settings.', 'error');
    }
    if (step === 3) {
      const lead = findLead('failure-then-success');
      if (lead) {
        dispatch({ type: 'focus-lead', id: lead.id });
        dispatch({ type: 'select-event', id: lead.eventIds[lead.eventIds.length - 1] });
      }
    }
    if (step === 4) {
      const lead = findLead('new-privilege');
      if (lead) dispatch({ type: 'focus-lead', id: lead.id });
    }
    if (step === 5) {
      const lead = findLead('rare-process');
      if (lead) dispatch({ type: 'focus-lead', id: lead.id });
    }
    if (step === 6) {
      const lead = findLead('failure-then-success');
      if (lead) {
        lead.eventIds.forEach((id) => {
          if (!state.caseEvidence.includes(id)) dispatch({ type: 'case-evidence', id });
        });
      }
      dispatch({ type: 'report', open: true });
    }
  };

  const actionLabel = !dataset
    ? 'Load demo and continue'
    : step === 0
      ? 'Next step'
      : step === 1
        ? 'Continue to the first lead'
        : step === 2
          ? 'Focus the top lead'
          : step === 3
            ? 'Inspect the successful login'
            : step === 4
              ? 'Focus the privilege change'
              : step === 5
                ? 'Focus the rare process'
                : 'Add top-lead evidence and open the report';

  return (
    <Modal
      title="Guided demo investigation"
      subtitle={`Step ${step + 1} of ${STEPS.length} · the demo case is synthetic`}
      onClose={() => dispatch({ type: 'walkthrough', open: false })}
      footer={
        <>
          <span className="modal-foot-note">Heuristics support an analyst. They do not replace one.</span>
          <div className="modal-foot-actions">
            <button
              type="button"
              className="btn btn-secondary"
              disabled={step === 0}
              onClick={() => dispatch({ type: 'walkthrough', open: true, step: step - 1 })}
            >
              Back
            </button>
            {step < STEPS.length - 1 && (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => dispatch({ type: 'walkthrough', open: true, step: step + 1 })}
              >
                Next step
              </button>
            )}
            {step === STEPS.length - 1 && (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => dispatch({ type: 'walkthrough', open: false })}
              >
                Finish
              </button>
            )}
          </div>
        </>
      }
    >
      <div className="walkthrough">
        <ol className="step-track" aria-label="Walkthrough progress">
          {STEPS.map((item, index) => (
            <li key={item.title}>
              <button
                type="button"
                className={`step-dot ${index === step ? 'is-current' : ''} ${index < step ? 'is-done' : ''}`}
                onClick={() => dispatch({ type: 'walkthrough', open: true, step: index })}
                aria-label={`Step ${index + 1}: ${item.title}`}
                aria-current={index === step}
              >
                {index + 1}
              </button>
            </li>
          ))}
        </ol>

        <h3>{current.title}</h3>
        {current.body.map((paragraph) => (
          <p key={paragraph.slice(0, 32)}>{paragraph}</p>
        ))}

        {dataset && step === 2 && (
          <div className="walkthrough-callout">
            <span>Demo expectation</span>
            <p>
              The account <code>svc_backup</code> fails six times from <code>203.0.113.45</code> and then
              logs in. The rule provides the exact event list.
            </p>
          </div>
        )}
        {dataset && step === 4 && (
          <div className="walkthrough-callout">
            <span>Two different changes</span>
            <p>
              The demo also contains a planned group change with a ticket reference (<code>CHG-1042</code>
              ). Compare it with the unexplained change for the backup account. Context changes the
              verdict.
            </p>
          </div>
        )}
        {dataset && step === 5 && (
          <div className="walkthrough-callout">
            <span>Rule limits</span>
            <p>{RULE_META['rare-process'].limits}</p>
          </div>
        )}

        <button type="button" className="btn btn-secondary" onClick={runAction}>
          {actionLabel}
        </button>
      </div>
    </Modal>
  );
}
