import { createContext, useContext, useEffect, useState } from 'react';
import type { Change, Store } from '../data/store.ts';
import { monthOf, periodOf, today as readToday } from '../domain/dates.ts';
import { monthStartOf, type Posten } from '../domain/posten.ts';
import type { AppData, DateStr, Entry, Kind, MonthStr, Rule } from '../domain/types.ts';

/** Was das Formular gerade bearbeitet. */
export type EditorTarget =
  | { mode: 'neu'; kind: Kind; fix?: boolean; date?: DateStr; potId?: string }
  | { mode: 'entry'; entry: Entry }
  | { mode: 'rule'; rule: Rule; month: MonthStr }
  | { mode: 'gehalt'; month: MonthStr };

export interface AppContextValue {
  store: Store;
  data: AppData;
  today: DateStr;
  /** Tag, an dem ein Monat beginnt. */
  monthStart: number;
  /** Laufender Monat, nach dem eingestellten Beginn. */
  thisMonth: MonthStr;
  /** Angezeigter Monat. */
  month: MonthStr;
  setMonth: (m: MonthStr) => void;
  /** Speichert, zeigt einen Hinweis mit „Rückgängig“ und meldet, ob es geklappt hat. */
  save: (change: Change, message: string) => Promise<boolean>;
  notify: (message: string) => void;
  edit: (target: EditorTarget) => void;
  editPosten: (p: Posten) => void;
  lock: () => void;
}

export const AppContext = createContext<AppContextValue | null>(null);

export function useApp(): AppContextValue {
  const value = useContext(AppContext);
  if (!value) throw new Error('AppContext fehlt');
  return value;
}

/** Heutiges Datum, das auch über Mitternacht hinweg stimmt. */
export function useToday(): DateStr {
  const [day, setDay] = useState(readToday);
  useEffect(() => {
    const update = () => setDay(readToday());
    const timer = setInterval(update, 30_000);
    document.addEventListener('visibilitychange', update);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', update);
    };
  }, []);
  return day;
}

/** Ziel des Formulars zu einer Zeile. */
export function targetFor(p: Posten, data: AppData): EditorTarget | null {
  if (p.entryId) {
    const entry = data.entries.find((e) => e.id === p.entryId);
    return entry ? { mode: 'entry', entry } : null;
  }
  const rule = data.rules.find((r) => r.id === p.ruleId);
  if (!rule) return null;
  return rule.kind === 'gehalt' ? { mode: 'gehalt', month: periodOf(p.date, monthStartOf(data)) } : { mode: 'rule', rule, month: p.ruleMonth ?? monthOf(p.date) };
}
