import {
  addMonths, monthNumber, monthsOfYear, periodEnd, periodOf, periodStart, yearOf,
} from './dates.ts';
import { permilles, sum } from './money.ts';
import { firstMonth, monthsAround, occurrence, periodOfDue } from './rules.ts';
import type { AppData, Cent, Category, DateStr, Kind, MonthStr } from './types.ts';

/** `offen`: im laufenden Monat noch nicht fällig. `geplant`: künftiger Monat. */
export type Status = 'gebucht' | 'offen' | 'geplant';

/** Sparen ist weder Ausgabe noch Einnahme: Das Geld gehört einem weiterhin. */
export type PostenKind = Kind | 'sparen';

/** Eine Zeile jeder Auswertung, egal ob erfasst oder aus einer Regel berechnet. */
export interface Posten {
  key: string;
  kind: PostenKind;
  fix: boolean;
  /** Nur beim Sparen kann er negativ sein: Entnahme. */
  amount: Cent;
  date: DateStr;
  categoryId: string | null;
  title: string;
  status: Status;
  createdAt: number;
  entryId?: string;
  ruleId?: string;
  /** Monat der Regel, zu dem die Zahlung gehört. */
  ruleMonth?: MonthStr;
  /** Fixkosten, die nicht zum Monatsbudget zählen. */
  offBudget?: boolean;
  potId?: string;
}

/** Tag, an dem ein Monat in den Auswertungen beginnt. */
export const monthStartOf = (data: AppData): number => data.settings.monthStart ?? 1;

/** Alle Einnahmen und Ausgaben eines Zeitraums. Jede Regel zählt je Monat höchstens einmal. */
export function postenBetween(data: AppData, from: DateStr, to: DateStr, today: DateStr): Posten[] {
  const start = monthStartOf(data);
  const thisMonth = periodOf(today, start);
  const result: Posten[] = [];

  for (const e of data.entries) {
    if (e.date < from || e.date > to) continue;
    result.push({
      key: e.id, kind: e.potId ? 'sparen' : e.kind, fix: false, potId: e.potId,
      amount: e.potId && e.kind === 'einnahme' ? -e.amount : e.amount, date: e.date,
      categoryId: e.categoryId, title: e.note, createdAt: e.createdAt, entryId: e.id,
      status: periodOf(e.date, start) > thisMonth ? 'geplant' : 'gebucht',
    });
  }

  for (const rule of data.rules) {
    for (const m of monthsAround(rule, from, to)) {
      const occ = occurrence(rule, m);
      if (!occ || occ.date < from || occ.date > to) continue;
      result.push({
        key: `${rule.id}:${m}`, kind: rule.potId ? 'sparen' : rule.kind === 'gehalt' ? 'einnahme' : 'ausgabe', fix: true, potId: rule.potId,
        amount: occ.amount, date: occ.date, categoryId: occ.categoryId, title: rule.name,
        createdAt: rule.createdAt, ruleId: rule.id, ruleMonth: m, offBudget: !occ.inBudget,
        status: periodOf(occ.date, start) > thisMonth ? 'geplant' : occ.date > today ? 'offen' : 'gebucht',
      });
    }
  }
  return result.sort((a, b) => (a.date === b.date ? b.createdAt - a.createdAt : a.date < b.date ? 1 : -1));
}

export const postenOfMonth = (data: AppData, m: MonthStr, today: DateStr): Posten[] =>
  postenBetween(data, periodStart(m, monthStartOf(data)), periodEnd(m, monthStartOf(data)), today);

export interface Figures {
  income: Cent;
  fixed: Cent;
  variable: Cent;
  expenses: Cent;
  /** Raten und Einzahlungen − Entnahmen. Negativ, wenn mehr entnommen wurde. */
  saved: Cent;
  /** Einnahmen − Fixkosten − variable Ausgaben − Gespartes, darf negativ sein. */
  left: Cent;
}

export function figures(posten: Posten[]): Figures {
  const income = sum(posten.filter((p) => p.kind === 'einnahme').map((p) => p.amount));
  const fixed = sum(posten.filter((p) => p.kind === 'ausgabe' && p.fix).map((p) => p.amount));
  const variable = sum(posten.filter((p) => p.kind === 'ausgabe' && !p.fix).map((p) => p.amount));
  const saved = sum(posten.filter((p) => p.kind === 'sparen').map((p) => p.amount));
  return { income, fixed, variable, expenses: fixed + variable, saved, left: income - fixed - variable - saved };
}

export interface Filter {
  categories: string[];
  art: 'alle' | 'fix' | 'variabel';
  kind: 'alle' | Kind;
}

export const NO_FILTER: Filter = { categories: [], art: 'alle', kind: 'alle' };

export const isFiltered = (f: Filter): boolean =>
  f.categories.length > 0 || f.art !== 'alle' || f.kind !== 'alle';

/** Alle Bedingungen gelten gleichzeitig. Einnahmen und Sparen haben keine Kategorie, Sparen ist weder fix noch variabel. */
export function applyFilter(posten: Posten[], f: Filter): Posten[] {
  return posten.filter(
    (p) =>
      (f.categories.length === 0 || (p.categoryId !== null && f.categories.includes(p.categoryId))) &&
      (f.art === 'alle' || (p.kind !== 'sparen' && p.fix === (f.art === 'fix'))) &&
      (f.kind === 'alle' || p.kind === f.kind),
  );
}

export interface Slice {
  id: string;
  name: string;
  color: string;
  icon: string;
  amount: Cent;
  /** Anteil in Promille, alle zusammen ergeben 1000. */
  share: number;
  posten: Posten[];
}

const UNKNOWN = { name: 'Ohne Kategorie', color: 'grau', icon: 'dots' };

/** Ausgaben nach Kategorie in fester Kategorie-Reihenfolge, damit Segmente nicht springen. */
export function slicesOf(posten: Posten[], categories: Category[], kind: Kind = 'ausgabe'): Slice[] {
  const groups = new Map<string, Posten[]>();
  for (const p of posten) {
    if (p.kind !== kind) continue;
    const id = kind === 'einnahme' ? (p.fix ? 'gehalt' : 'sonstige') : (p.categoryId ?? 'ohne');
    const list = groups.get(id);
    if (list) list.push(p);
    else groups.set(id, [p]);
  }
  const look = new Map<string, { name: string; color: string; icon: string }>(
    kind === 'einnahme'
      ? [
          ['gehalt', { name: 'Gehalt', color: 'gruen', icon: 'wallet' }],
          ['sonstige', { name: 'Sonstige Einnahmen', color: 'blau', icon: 'gift' }],
        ]
      : [...categories].sort((a, b) => a.order - b.order).map((c) => [c.id, c]),
  );
  const ids = [...look.keys(), ...[...groups.keys()].filter((id) => !look.has(id))];
  const found = ids.flatMap((id) => {
    const list = groups.get(id);
    const amount = list ? sum(list.map((p) => p.amount)) : 0;
    if (!list || amount <= 0) return [];
    const { name, color, icon } = look.get(id) ?? UNKNOWN;
    return [{ id, name, color, icon, amount, posten: list }];
  });
  const shares = permilles(found.map((s) => s.amount));
  return found.map((s, i) => ({ ...s, share: shares[i] ?? 0 }));
}

export interface YearMonth {
  month: MonthStr;
  planned: boolean;
  posten: Posten[];
  figures: Figures;
}

export function yearMonths(data: AppData, year: number, today: DateStr, filter: Filter): YearMonth[] {
  return monthsOfYear(year).map((month) => {
    const posten = applyFilter(postenOfMonth(data, month, today), filter);
    return { month, planned: month > periodOf(today, monthStartOf(data)), posten, figures: figures(posten) };
  });
}

/** Trennt Bisheriges (bis einschließlich laufender Monat) von Geplantem. */
export function splitPlanned(posten: Posten[]): { actual: Posten[]; planned: Posten[] } {
  return {
    actual: posten.filter((p) => p.status !== 'geplant'),
    planned: posten.filter((p) => p.status === 'geplant'),
  };
}

/** Frühester Monat mit Daten, für „keine Daten im Vormonat“. */
export function firstDataMonth(data: AppData): MonthStr | null {
  const start = monthStartOf(data);
  const months = [...data.entries.map((e) => periodOf(e.date, start)), ...data.rules.map((r) => periodOfDue(r, firstMonth(r), start))];
  return months.length ? months.reduce((a, b) => (a < b ? a : b)) : null;
}

/** Vormonat, sofern dort schon Daten liegen können. */
export function previousMonth(data: AppData, m: MonthStr, today: DateStr, filter: Filter): Posten[] | null {
  const prev = addMonths(m, -1);
  const first = firstDataMonth(data);
  if (first === null || prev < first) return null;
  return applyFilter(postenOfMonth(data, prev, today), filter);
}

/** Dieselben Monate des Vorjahres; im laufenden Jahr nur bis zum aktuellen Monat. */
export function previousYear(
  data: AppData, year: number, today: DateStr, filter: Filter,
): { posten: Posten[]; until: number } | null {
  const first = firstDataMonth(data);
  if (first === null || year - 1 < yearOf(first)) return null;
  const start = monthStartOf(data);
  const now = periodOf(today, start);
  const until = year === yearOf(now) ? monthNumber(now) : 12;
  const from = periodStart(`${year - 1}-01`, start);
  const to = periodEnd(`${year - 1}-${String(until).padStart(2, '0')}`, start);
  return { posten: applyFilter(postenBetween(data, from, to, today), filter), until };
}
