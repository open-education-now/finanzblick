import { addDays, addMonths, dateInMonth, lastDay, monthOf, monthsBetween } from './dates.ts';
import { sum } from './money.ts';
import { type Posten, postenBetween } from './posten.ts';
import { monthsAround, occurrence } from './rules.ts';
import type { AppData, Cent, DateStr, Entry, Pot, Rec, Rule } from './types.ts';

/** Weiter als 50 Jahre rechnet die Vorschau nicht. */
const HORIZON = 600;

export const ratesOf = (data: AppData, pot: Pot): Rule[] => data.rules.filter((r) => r.potId === pot.id);

/** Raten, Einzahlungen und Entnahmen eines Topfs, neueste zuerst. */
export function movements(data: AppData, pot: Pot, to: DateStr, today: DateStr, from?: DateStr): Posten[] {
  const own = { ...data, entries: data.entries.filter((e) => e.potId === pot.id), rules: ratesOf(data, pot) };
  const first = [...own.entries.map((e) => e.date), ...own.rules.map((r) => r.start)].reduce((a, b) => (a < b ? a : b), to);
  return postenBetween(own, from ?? first, to, today);
}

/** Stand am Ende eines Tages. Darf negativ sein und wird dann auch so gezeigt. */
export const balanceOn = (data: AppData, pot: Pot, day: DateStr): Cent =>
  pot.opening + sum(movements(data, pot, day, day).map((p) => p.amount));

/** Höchste mögliche Entnahme an einem Tag: der niedrigste Stand von dort bis heute. */
export function withdrawable(data: AppData, pot: Pot, day: DateStr, today: DateStr, except?: string): Cent {
  const rest = except === undefined ? data : { ...data, entries: data.entries.filter((e) => e.id !== except) };
  let balance = balanceOn(rest, pot, day);
  let lowest = balance;
  const later = movements(rest, pot, today, today, addDays(day, 1)).reverse();
  later.forEach((p, i) => {
    balance += p.amount;
    // Was am selben Tag ein- und ausgeht, zählt zusammen.
    if (later[i + 1]?.date !== p.date) lowest = Math.min(lowest, balance);
  });
  return Math.max(0, lowest);
}

/** Neue monatliche Rate ab heute, mit der ein Betrag bis zum Zieldatum zusammenkommt. `null`, wenn keine mehr fällig würde. */
export function monthlyNeeded(missing: Cent, today: DateStr, until: DateStr, dueDay: number): Cent | null {
  const count = until < today ? 0 : monthsBetween(monthOf(today), monthOf(until))
    .map((m) => dateInMonth(m, dueDay)).filter((d) => d >= today && d <= until).length;
  return count === 0 || missing <= 0 ? null : Math.ceil(missing / count);
}

export interface PotState {
  pot: Pot;
  balance: Cent;
  /** Was zum Ziel noch fehlt, nie negativ. 0 ohne Ziel. */
  missing: Cent;
  reached: boolean;
  /** Raten, die nach heute noch fällig werden. */
  active: Rule[];
  next: Posten | null;
  /** An diesem Tag ist das Ziel mit den geplanten Raten und Einzahlungen erreicht. */
  reachedOn: DateStr | null;
  /** Fehlbetrag am Zieldatum mit den geplanten Raten. */
  gap: Cent;
  /** Betrag je Rate, mit dem es bis zum Zieldatum klappt. Nur bei genau einer Rate. */
  needed: Cent | null;
}

export function potState(data: AppData, pot: Pot, today: DateStr): PotState {
  const balance = balanceOn(data, pot, today);
  const horizon = lastDay(addMonths(monthOf(today), HORIZON));
  const coming = pot.closed ? [] : movements(data, pot, horizon, today, addDays(today, 1)).reverse();
  const active = ratesOf(data, pot).filter((r) => coming.some((p) => p.ruleId === r.id));
  const missing = pot.goal === null ? 0 : Math.max(0, pot.goal - balance);
  const state: PotState = {
    pot, balance, missing, reached: pot.goal !== null && missing === 0, active,
    next: coming.find((p) => p.fix) ?? null, reachedOn: null, gap: 0, needed: null,
  };
  if (missing === 0) return state;

  let total = 0;
  state.reachedOn = coming.find((p) => (total += p.amount) >= missing)?.date ?? null;
  const { until } = pot;
  if (until !== null) {
    const before = coming.filter((p) => p.date <= until);
    state.gap = Math.max(0, missing - sum(before.map((p) => p.amount)));
    const rates = before.filter((p) => p.fix);
    if (state.gap > 0 && active.length === 1 && rates.length > 0) {
      state.needed = Math.ceil((missing - sum(before.filter((p) => !p.fix).map((p) => p.amount))) / rates.length);
    }
  }
  return state;
}

/** Löst einen Topf auf: Der Rest geht zurück ins Budget, künftige Raten und Einzahlungen entfallen. Die Vergangenheit bleibt. */
export function closePot(data: AppData, pot: Pot, today: DateStr, entry: Pick<Entry, 'id' | 'createdAt'>): { put: Rec[]; del: string[]; paid: Cent } {
  const balance = balanceOn(data, pot, today);
  const paid = Math.max(0, balance);
  // Ein negativer Stand ist ein Erfassungsfehler und wird berichtigt, nicht gebucht.
  const put: Rec[] = [{ ...pot, closed: true, opening: pot.opening - Math.min(0, balance) }];
  const del = data.entries.filter((e) => e.potId === pot.id && e.date > today).map((e) => e.id);
  for (const rule of ratesOf(data, pot)) {
    const paidBefore = monthsAround(rule, rule.start, today).some((m) => (occurrence(rule, m)?.date ?? '9999') <= today);
    if (!paidBefore) del.push(rule.id);
    else if (rule.end === null || rule.end > today) put.push({ ...rule, end: today });
  }
  if (paid > 0) {
    put.push({ ...entry, type: 'entry', kind: 'einnahme', amount: paid, date: today, categoryId: null, note: 'Topf aufgelöst', potId: pot.id, updatedAt: entry.createdAt });
  }
  return { put, del, paid };
}
