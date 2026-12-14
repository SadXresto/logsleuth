import { useMemo, useState } from 'react';
import { useStore } from '../state/store';
import { Modal } from './Modal';
import {
  ASSISTANT_INTENTS,
  assistantAnswerText,
  buildAssistantAnswer,
  type AssistantIntent,
} from '../lib/assistant';
import { formatNumber } from '../lib/format';

export function AssistantDialog() {
  const { state, dataset, leads, dispatch, notify } = useStore();
  const [intent, setIntent] = useState<AssistantIntent>('overview');

  const answer = useMemo(() => {
    if (!dataset) return null;
    return buildAssistantAnswer(
      {
        dataset,
        leads,
        bookmarks: state.bookmarks,
        notes: state.notes,
        caseEvidence: state.caseEvidence,
      },
      intent,
    );
  }, [dataset, leads, state.bookmarks, state.notes, state.caseEvidence, intent]);

  if (!state.assistantOpen || !dataset || !answer) return null;

  return (
    <Modal
      title="Local assistant"
      subtitle="Reads the parsed events and rules on this device. No trained model, no network."
      onClose={() => dispatch({ type: 'assistant', open: false })}
      wide
      footer={
        <>
          <span className="modal-foot-note">
            The assistant repeats your data and rule output. It does not add facts or severity on its own.
          </span>
          <div className="modal-foot-actions">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(assistantAnswerText(answer));
                  notify('Assistant answer copied.');
                } catch {
                  notify('Clipboard access was blocked by the browser.', 'error');
                }
              }}
            >
              Copy
            </button>
          </div>
        </>
      }
    >
      <div className="report-toolbar">
        <div className="segmented" role="tablist" aria-label="Assistant answer">
          {ASSISTANT_INTENTS.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={intent === item.id}
              className={intent === item.id ? 'is-active' : ''}
              onClick={() => setIntent(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>
        <span className="muted small">
          {formatNumber(dataset.events.length)} events · {formatNumber(leads.length)} leads
        </span>
      </div>

      <div className="assistant-answer">
        <h3 className="assistant-title">{answer.title}</h3>
        {answer.paragraphs.map((paragraph) => (
          <p key={paragraph}>{paragraph}</p>
        ))}
        {answer.sections.map((section) => (
          <section key={section.heading} className="assistant-section">
            <h4>{section.heading}</h4>
            <ul>
              {section.lines.map((line, index) => (
                <li key={`${section.heading}-${index}`}>{line}</li>
              ))}
            </ul>
          </section>
        ))}
        <p className="assistant-note">{answer.disclaimer}</p>
      </div>
    </Modal>
  );
}
