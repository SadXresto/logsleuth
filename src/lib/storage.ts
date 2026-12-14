import type { CaseInfo, RuleSettings } from './types';
import { DEFAULT_SETTINGS } from './format';

const KEY = 'logsleuth:v1';

export interface PersistedState {
  settings: RuleSettings;
  bookmarks: string[];
  notes: Record<string, string>;
  caseInfo: CaseInfo;
  caseEvidence: string[];
}

export function defaultCaseInfo(): CaseInfo {
  return {
    title: 'Untitled investigation',
    analyst: '',
    summary: '',
    createdAt: Date.now(),
  };
}

export function loadPersisted(): Partial<PersistedState> {
  if (typeof localStorage === 'undefined') return {};
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Partial<PersistedState>;
    const result: Partial<PersistedState> = {};
    if (parsed.settings && typeof parsed.settings === 'object') {
      result.settings = { ...DEFAULT_SETTINGS, ...parsed.settings };
      result.settings.workDays = Array.isArray(parsed.settings.workDays)
        ? parsed.settings.workDays.filter((day) => Number.isInteger(day) && day >= 0 && day <= 6)
        : DEFAULT_SETTINGS.workDays;
    }
    if (Array.isArray(parsed.bookmarks)) {
      result.bookmarks = parsed.bookmarks.filter((id): id is string => typeof id === 'string');
    }
    if (parsed.notes && typeof parsed.notes === 'object') {
      result.notes = Object.fromEntries(
        Object.entries(parsed.notes).filter(
          ([key, value]) => typeof key === 'string' && typeof value === 'string',
        ),
      );
    }
    if (parsed.caseInfo && typeof parsed.caseInfo === 'object') {
      result.caseInfo = {
        ...defaultCaseInfo(),
        ...parsed.caseInfo,
        createdAt: Number(parsed.caseInfo.createdAt) || Date.now(),
      };
    }
    if (Array.isArray(parsed.caseEvidence)) {
      result.caseEvidence = parsed.caseEvidence.filter((id): id is string => typeof id === 'string');
    }
    return result;
  } catch {
    return {};
  }
}

export function savePersisted(state: PersistedState): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    // Storage can be full or blocked. Session state still works.
  }
}

export function clearPersisted(): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.removeItem(KEY);
  } catch {
    // Ignore.
  }
}
