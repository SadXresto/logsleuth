import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  type Dispatch,
  type ReactNode,
} from 'react';
import type {
  Dataset,
  DatasetFile,
  Filters,
  NormalizedEvent,
  ParseError,
  RuleSettings,
  CaseInfo,
} from '../lib/types';
import { DEFAULT_SETTINGS, uniqueSorted } from '../lib/format';
import { EMPTY_FILTERS, applyFilters } from '../lib/filter';
import { buildEvidenceIndex, detectLeads } from '../lib/detect';
import { MAX_EVENTS, parseLogText } from '../lib/parse';
import {
  defaultCaseInfo,
  loadPersisted,
  savePersisted,
  clearPersisted,
} from '../lib/storage';

export interface Toast {
  id: number;
  message: string;
  kind: 'ok' | 'error' | 'info';
}

interface LoadingState {
  active: boolean;
  label: string;
  progress: number;
  detail?: string;
}

interface State {
  dataset: Dataset | null;
  filters: Filters;
  activeLeadId: string | null;
  selectedEventId: string | null;
  bookmarks: string[];
  notes: Record<string, string>;
  caseInfo: CaseInfo;
  caseEvidence: string[];
  settings: RuleSettings;
  loading: LoadingState;
  importError: string | null;
  reportOpen: boolean;
  assistantOpen: boolean;
  settingsOpen: boolean;
  walkthroughOpen: boolean;
  walkthroughStep: number;
  inspectorOpen: boolean;
  toast: Toast | null;
}

type Action =
  | { type: 'loading'; loading: LoadingState }
  | { type: 'import-error'; message: string }
  | { type: 'import-done'; events: NormalizedEvent[]; errors: ParseError[]; files: DatasetFile[]; name: string }
  | { type: 'clear-data' }
  | { type: 'filters'; patch: Partial<Filters> }
  | { type: 'reset-filters' }
  | { type: 'select-event'; id: string | null }
  | { type: 'focus-lead'; id: string | null }
  | { type: 'bookmark'; id: string }
  | { type: 'note'; id: string; text: string }
  | { type: 'case-info'; patch: Partial<CaseInfo> }
  | { type: 'case-evidence'; id: string }
  | { type: 'case-remove'; id: string }
  | { type: 'settings'; patch: Partial<RuleSettings> }
  | { type: 'reset-settings' }
  | { type: 'report'; open: boolean }
  | { type: 'assistant'; open: boolean }
  | { type: 'settings-open'; open: boolean }
  | { type: 'walkthrough'; open: boolean; step?: number }
  | { type: 'toast'; toast: Toast | null }
  | { type: 'inspector'; open: boolean };

function uniqueById(events: NormalizedEvent[], existing: Set<string>): NormalizedEvent[] {
  const out: NormalizedEvent[] = [];
  for (const event of events) {
    if (!existing.has(event.id)) {
      existing.add(event.id);
      out.push(event);
    }
  }
  return out;
}

function initialState(): State {
  const persisted = loadPersisted();
  return {
    dataset: null,
    filters: EMPTY_FILTERS,
    activeLeadId: null,
    selectedEventId: null,
    bookmarks: persisted.bookmarks ?? [],
    notes: persisted.notes ?? {},
    caseInfo: persisted.caseInfo ?? defaultCaseInfo(),
    caseEvidence: persisted.caseEvidence ?? [],
    settings: persisted.settings ?? DEFAULT_SETTINGS,
    loading: { active: false, label: '', progress: 0 },
    importError: null,
    reportOpen: false,
    assistantOpen: false,
    settingsOpen: false,
    walkthroughOpen: false,
    walkthroughStep: 0,
    inspectorOpen: false,
    toast: null,
  };
}

function reducer(state: State, action: Action): State {
  switch (action.type) {
    case 'loading':
      return { ...state, loading: action.loading, importError: action.loading.active ? null : state.importError };
    case 'import-error':
      return { ...state, loading: { active: false, label: '', progress: 0 }, importError: action.message };
    case 'import-done': {
      const base = state.dataset;
      const existing = new Set((base?.events ?? []).map((event) => event.id));
      let nextId = (base?.events.length ?? 0) + 1;
      const incoming = action.events.map((event) => ({ ...event, id: `e${nextId++}` }));
      const capped = incoming.slice(0, Math.max(0, MAX_EVENTS - (base?.events.length ?? 0)));
      const errors = [...(base?.errors ?? []), ...action.errors];
      if (capped.length < incoming.length) {
        errors.push({
          file: action.name,
          row: 0,
          reason: `Dataset limit of ${MAX_EVENTS.toLocaleString('en-US')} events reached. Some events were not added.`,
          preview: '',
        });
      }
      const events = [...(base?.events ?? []), ...uniqueById(capped, existing)].sort(
        (a, b) => a.timestamp - b.timestamp,
      );
      const files = [...(base?.files ?? []), ...action.files];
      return {
        ...state,
        dataset: {
          name: base ? `${base.files.length + action.files.length} files` : action.name,
          files,
          events,
          errors,
          importedAt: Date.now(),
        },
        loading: { active: false, label: '', progress: 0 },
        importError: null,
        activeLeadId: null,
        selectedEventId: null,
        inspectorOpen: false,
      };
    }
    case 'clear-data':
      return {
        ...state,
        dataset: null,
        filters: EMPTY_FILTERS,
        activeLeadId: null,
        selectedEventId: null,
        bookmarks: [],
        notes: {},
        caseEvidence: [],
        reportOpen: false,
        assistantOpen: false,
        inspectorOpen: false,
        importError: null,
      };
    case 'filters':
      return { ...state, filters: { ...state.filters, ...action.patch } };
    case 'reset-filters':
      return { ...state, filters: EMPTY_FILTERS };
    case 'select-event':
      return {
        ...state,
        selectedEventId: action.id,
        inspectorOpen: action.id !== null || state.inspectorOpen,
      };
    case 'focus-lead':
      return {
        ...state,
        activeLeadId: action.id,
        selectedEventId: null,
        inspectorOpen: false,
      };
    case 'bookmark': {
      const has = state.bookmarks.includes(action.id);
      return {
        ...state,
        bookmarks: has ? state.bookmarks.filter((id) => id !== action.id) : [...state.bookmarks, action.id],
      };
    }
    case 'note': {
      const text = action.text.slice(0, 4_000);
      const notes = { ...state.notes };
      if (text.trim()) notes[action.id] = text;
      else delete notes[action.id];
      return { ...state, notes };
    }
    case 'case-info':
      return { ...state, caseInfo: { ...state.caseInfo, ...action.patch } };
    case 'case-evidence':
      return state.caseEvidence.includes(action.id)
        ? { ...state, caseEvidence: state.caseEvidence.filter((id) => id !== action.id) }
        : { ...state, caseEvidence: [...state.caseEvidence, action.id] };
    case 'case-remove':
      return { ...state, caseEvidence: state.caseEvidence.filter((id) => id !== action.id) };
    case 'settings':
      return { ...state, settings: { ...state.settings, ...action.patch } };
    case 'reset-settings':
      return { ...state, settings: { ...DEFAULT_SETTINGS } };
    case 'report':
      return { ...state, reportOpen: action.open };
    case 'assistant':
      return { ...state, assistantOpen: action.open };
    case 'settings-open':
      return { ...state, settingsOpen: action.open };
    case 'walkthrough':
      return {
        ...state,
        walkthroughOpen: action.open,
        walkthroughStep: action.step ?? (action.open ? state.walkthroughStep : 0),
      };
    case 'inspector':
      return { ...state, inspectorOpen: action.open };
    case 'toast':
      return { ...state, toast: action.toast };
    default:
      return state;
  }
}

interface StoreValue {
  state: State;
  dataset: Dataset | null;
  events: NormalizedEvent[];
  leads: ReturnType<typeof detectLeads>;
  evidenceIndex: Record<string, string[]>;
  visibleEvents: NormalizedEvent[];
  hosts: string[];
  accounts: string[];
  ips: string[];
  selectedEvent: NormalizedEvent | null;
  dispatch: Dispatch<Action>;
  importFiles: (files: FileList | File[]) => Promise<void>;
  loadDemo: () => Promise<void>;
  notify: (message: string, kind?: Toast['kind']) => void;
  resetAll: () => void;
  setFilter: (patch: Partial<Filters>) => void;
}

const StoreContext = createContext<StoreValue | null>(null);
let toastSeq = 1;

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, undefined, initialState);
  const stateRef = useRef(state);
  stateRef.current = state;

  const events = state.dataset?.events ?? [];
  const { settings } = state;
  const leads = useMemo(() => detectLeads(events, settings), [events, settings]);
  const evidenceIndex = useMemo(() => buildEvidenceIndex(leads), [leads]);

  const visibleEvents = useMemo(() => {
    if (!state.activeLeadId) return applyFilters(events, state.filters);
    const lead = leads.find((item) => item.id === state.activeLeadId);
    if (!lead) return applyFilters(events, state.filters);
    const ids = new Set(lead.eventIds);
    return events
      .filter((event) => ids.has(event.id))
      .sort((a, b) => a.timestamp - b.timestamp);
  }, [events, state.filters, state.activeLeadId, leads]);

  const hosts = useMemo(() => uniqueSorted(events.map((event) => event.host)), [events]);
  const accounts = useMemo(() => uniqueSorted(events.map((event) => event.account)), [events]);
  const ips = useMemo(
    () => uniqueSorted(events.flatMap((event) => [event.sourceIp, event.destIp])),
    [events],
  );
  const selectedEvent = useMemo(
    () => events.find((event) => event.id === state.selectedEventId) ?? null,
    [events, state.selectedEventId],
  );

  const notify = useCallback((message: string, kind: Toast['kind'] = 'ok') => {
    dispatch({ type: 'toast', toast: { id: toastSeq++, message, kind } });
  }, []);

  useEffect(() => {
    if (!state.toast) return;
    const timer = window.setTimeout(() => dispatch({ type: 'toast', toast: null }), 4_500);
    return () => window.clearTimeout(timer);
  }, [state.toast]);

  useEffect(() => {
    savePersisted({
      settings: state.settings,
      bookmarks: state.bookmarks,
      notes: state.notes,
      caseInfo: state.caseInfo,
      caseEvidence: state.caseEvidence,
    });
  }, [state.settings, state.bookmarks, state.notes, state.caseInfo, state.caseEvidence]);

  const importFiles = useCallback(
    async (fileList: FileList | File[]) => {
      const files = Array.from(fileList).slice(0, 20);
      if (files.length === 0) return;
      dispatch({ type: 'loading', loading: { active: true, label: 'Reading files…', progress: 0 } });
      const allEvents: NormalizedEvent[] = [];
      const allErrors: ParseError[] = [];
      const fileMeta: DatasetFile[] = [];

      try {
        for (let index = 0; index < files.length; index += 1) {
          const file = files[index];
          const capacity =
            MAX_EVENTS - (stateRef.current.dataset?.events.length ?? 0) - allEvents.length;
          if (capacity <= 0) {
            allErrors.push({
              file: file.name,
              row: 0,
              reason: `Dataset limit of ${MAX_EVENTS.toLocaleString('en-US')} events reached. This file was not read.`,
              preview: '',
            });
            continue;
          }
          dispatch({
            type: 'loading',
            loading: { active: true, label: `Parsing ${file.name} (${index + 1}/${files.length})`, progress: 0 },
          });
          const text = await file.text();
          const result = await parseLogText(text, {
            fileName: file.name,
            maxEvents: capacity,
            onProgress: (processed, total) => {
              dispatch({
                type: 'loading',
                loading: {
                  active: true,
                  label: `Parsing ${file.name} (${index + 1}/${files.length})`,
                  progress: total > 0 ? Math.round((processed / total) * 100) : 0,
                  detail: `${processed.toLocaleString('en-US')} of ${total.toLocaleString('en-US')} rows`,
                },
              });
            },
          });
          // Push one at a time: spreading a 150k-item array overflows the call stack.
          for (const event of result.events) allEvents.push(event);
          for (const error of result.errors) allErrors.push(error);
          fileMeta.push({
            name: file.name,
            size: file.size,
            format: result.format,
            events: result.events.length,
            errors: result.errors.length,
          });
        }
        const currentEvents = stateRef.current.dataset?.events.length ?? 0;
        dispatch({
          type: 'import-done',
          events: allEvents,
          errors: allErrors,
          files: fileMeta,
          name: files.length === 1 ? files[0].name : `${files.length} files`,
        });
        const rejected = allErrors.length;
        if (allEvents.length === 0) {
          notify(
            rejected > 0
              ? `No events imported. ${rejected} row(s) rejected — see the rejected rows tab.`
              : 'No events found in the selected file(s).',
            'error',
          );
        } else {
          notify(
            `Imported ${allEvents.length.toLocaleString()} events${
              rejected ? `, rejected ${rejected} row(s)` : ''
            }. Total ${(currentEvents + allEvents.length).toLocaleString()}.`,
          );
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Could not read the file.';
        dispatch({ type: 'import-error', message });
        notify(`Import failed: ${message}`, 'error');
      }
    },
    [notify],
  );

  const loadDemo = useCallback(async () => {
    try {
      dispatch({ type: 'loading', loading: { active: true, label: 'Loading the demo case…', progress: 20 } });
      const response = await fetch(`${import.meta.env.BASE_URL}samples/demo-incident.jsonl`);
      if (!response.ok) throw new Error(`Demo file returned HTTP ${response.status}`);
      const text = await response.text();
      const result = await parseLogText(text, { fileName: 'demo-incident.jsonl' });
      dispatch({ type: 'clear-data' });
      dispatch({
        type: 'import-done',
        events: result.events,
        errors: result.errors,
        files: [
          {
            name: 'demo-incident.jsonl',
            size: text.length,
            format: 'jsonl',
            events: result.events.length,
            errors: result.errors.length,
          },
        ],
        name: 'Guided demo case',
      });
      dispatch({
        type: 'case-info',
        patch: {
          title: 'Demo: suspicious backup account',
          analyst: stateRef.current.caseInfo.analyst,
          createdAt: Date.now(),
          summary:
            'Demo dataset. Review the explainable leads, open the evidence behind each one, and export a report. All events are synthetic.',
        },
      });
      dispatch({ type: 'reset-filters' });
      notify('Demo case loaded. Open the guide and follow the steps.', 'info');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      dispatch({ type: 'import-error', message: `Demo data could not load: ${message}` });
      notify('Demo data could not load. Try importing a file instead.', 'error');
    }
  }, [notify]);

  const resetAll = useCallback(() => {
    dispatch({ type: 'clear-data' });
    clearPersisted();
    dispatch({ type: 'reset-settings' });
    notify('Local session data cleared.');
  }, [notify]);

  const setFilter = useCallback((patch: Partial<Filters>) => {
    dispatch({ type: 'filters', patch });
  }, []);

  const value: StoreValue = {
    state,
    dataset: state.dataset,
    events,
    leads,
    evidenceIndex,
    visibleEvents,
    hosts,
    accounts,
    ips,
    selectedEvent,
    dispatch,
    importFiles,
    loadDemo,
    notify,
    resetAll,
    setFilter,
  };

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore(): StoreValue {
  const value = useContext(StoreContext);
  if (!value) throw new Error('useStore must be used inside StoreProvider');
  return value;
}
