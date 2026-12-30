import { addMonths, dateInMonth, firstDay, lastDay, monthIndex, monthOf, monthsOfYear, periodOf, periodStart } from './dates.ts';
import { sum } from './money.ts';
import type { Cent, DateStr, Interval, MonthStr, Rule, RuleTerms, RuleVersion } from './types.ts';

export const INTERVAL_LABEL: Record<Interval, string> = {
  1: 'monatlich',
  3: 'vierteljährlich',
  6: 'halbjährlich',
  12: 'jährlich',
};
export const INTERVALS: Interval[] = [1, 3, 6, 12];

/** Monate, in denen eine Regel mit diesem Rhythmus erstmals fällig sein kann. */
export const anchorOptions = (from: MonthStr, interval: Interval): MonthStr[] =>
  Array.from({ length: interval }, (_, i) => addMonths(from, i));

export interface Occurrence {
  date: DateStr;
  amount: Cent;
  categoryId: string | null;
  /** Der Betrag weicht nur in diesem Monat ab. */
  overridden: boolean;
  inBudget: boolean;
}

/** Ohne eigene Wahl zählt nur Monatliches zum Budget. Eine Jahreszahlung würde es in ihrem Monat sprengen. */
export const countsInBudget = (terms: Pick<RuleTerms, 'interval' | 'inBudget'>): boolean => terms.inBudget ?? terms.interval === 1;

/** Die in einem Monat gültige Fassung. */
export function versionFor(rule: Rule, m: MonthStr): RuleVersion {
  let current = rule.versions[0];
  if (!current) throw new Error('Regel ohne Fassung');
  for (const v of rule.versions) if (v.from <= m) current = v;
  return current;
}

/** Fälligkeitsdatum im Monat laut Regel, ohne Aussetzer zu beachten. */
export function dueDate(rule: Rule, m: MonthStr): DateStr | null {
  const v = versionFor(rule, m);
  if ((monthIndex(m) - monthIndex(v.anchor)) % v.interval !== 0) return null;
  const date = dateInMonth(m, v.dueDay);
  if (date < rule.start || (rule.end !== null && date > rule.end)) return null;
  return date;
}

/** Berechnet die eine Buchung einer Regel in einem Monat, oder `null`. */
export function occurrence(rule: Rule, m: MonthStr): Occurrence | null {
  const date = dueDate(rule, m);
  const override = rule.overrides[m];
  if (date === null || override?.skipped) return null;
  const v = versionFor(rule, m);
  return {
    date,
    amount: override?.amount ?? v.amount,
    categoryId: v.categoryId,
    overridden: override?.amount !== undefined,
    inBudget: countsInBudget(v),
  };
}

/** Zeitraum, für den eine Fälligkeit im Kalendermonat `m` zählt. */
export const periodOfDue = (rule: Rule, m: MonthStr, start: number): MonthStr =>
  periodOf(dateInMonth(m, versionFor(rule, m).dueDay), start);

/** Kalendermonat, dessen Fälligkeit in den Zeitraum `period` fällt. Fassungen und Abweichungen stehen immer am Kalendermonat. */
export function dueMonth(rule: Rule, period: MonthStr, start: number): MonthStr {
  const first = monthOf(periodStart(period, start));
  const candidates = [addMonths(first, 1), first];
  return candidates.find((m) => periodOfDue(rule, m, start) === period) ?? period;
}

/** Nächste Fälligkeit ab einem Tag (einschließlich). */
export function nextDue(rule: Rule, from: DateStr): DateStr | null {
  const first = from > rule.start ? monthOf(from) : monthOf(rule.start);
  for (let i = 0; i <= 24; i++) {
    const occ = occurrence(rule, addMonths(first, i));
    if (occ && occ.date >= from) return occ.date;
  }
  return null;
}

export function ruleTotalInYear(rule: Rule, year: number): Cent {
  return sum(monthsOfYear(year).map((m) => occurrence(rule, m)?.amount ?? 0));
}

/** Durchschnitt pro Monat über das Kalenderjahr. */
export function averagePerMonth(rules: Rule[], year: number): Cent {
  return Math.round(sum(rules.map((r) => ruleTotalInYear(r, year))) / 12);
}

export function hasEnded(rule: Rule, m: MonthStr): boolean {
  return rule.end !== null && rule.end < firstDay(m);
}

function withoutOverrideAmount(rule: Rule, m: MonthStr): Rule['overrides'] {
  const { [m]: _removed, ...rest } = rule.overrides;
  return rest;
}

/**
 * Ändert Konditionen ab einem Monat. Frühere Monate bleiben unberührt.
 * Bereits geplante spätere Beträge bleiben bestehen; andere Angaben
 * (Kategorie, Rhythmus, Tag) gelten auch für spätere Fassungen.
 */
export function changeFrom(rule: Rule, month: MonthStr, patch: Partial<RuleTerms>): Rule {
  const m = month < monthOf(rule.start) ? monthOf(rule.start) : month;
  const { amount, ...others } = patch;
  const earlier = rule.versions.filter((v) => v.from < m);
  const later = rule.versions.filter((v) => v.from > m).map((v) => ({ ...v, ...others }));
  const changed: RuleVersion = { ...versionFor(rule, m), ...patch, from: m };
  return {
    ...rule,
    versions: [...earlier, changed, ...later],
    overrides: amount === undefined ? rule.overrides : withoutOverrideAmount(rule, m),
  };
}

/** Anderer Betrag in genau einem Monat. */
export function changeOnly(rule: Rule, m: MonthStr, amount: Cent): Rule {
  return { ...rule, overrides: { ...rule.overrides, [m]: { amount } } };
}

export function skipMonth(rule: Rule, m: MonthStr): Rule {
  return { ...rule, overrides: { ...rule.overrides, [m]: { skipped: true } } };
}

export function clearOverride(rule: Rule, m: MonthStr): Rule {
  return { ...rule, overrides: withoutOverrideAmount(rule, m) };
}

/** Verschiebt den Beginn. Die erste Fassung gilt immer ab dem Startmonat. */
export function withStart(rule: Rule, start: DateStr): Rule {
  const [first, ...rest] = rule.versions;
  if (!first) return rule;
  const from = first.from < monthOf(start) ? first.from : monthOf(start);
  return { ...rule, start, versions: [{ ...first, from }, ...rest] };
}

/** Entfernt eine geplante Fassung; die vorherige gilt dann weiter. */
export function removeVersion(rule: Rule, from: MonthStr): Rule {
  if (rule.versions.length < 2 || rule.versions[0]?.from === from) return rule;
  return { ...rule, versions: rule.versions.filter((v) => v.from !== from) };
}

/** Beendet eine Regel vor einem Monat. `null`, wenn sie dann nie gegolten hätte. */
export function endBefore(rule: Rule, m: MonthStr): Rule | null {
  const end = lastDay(addMonths(m, -1));
  return end < rule.start ? null : { ...rule, end };
}

/** Gehalt ab einem Monat; darf auch vor dem bisherigen Beginn liegen. */
export function setSalaryFrom(rule: Rule, m: MonthStr, amount: Cent, dueDay: number): Rule {
  if (m >= monthOf(rule.start)) return changeFrom(rule, m, { amount, dueDay });
  const first = versionFor(rule, m);
  return {
    ...rule,
    start: firstDay(m),
    versions: [{ ...first, from: m, amount, dueDay }, ...rule.versions.map((v) => ({ ...v, dueDay }))],
  };
}

/** Gehaltsänderung ab einem Zeitraum, der nicht am 1. beginnt. */
export function setSalaryInPeriod(rule: Rule, period: MonthStr, start: number, amount: Cent, dueDay: number): Rule {
  const old = dueMonth(rule, period, start);
  // Rückt der Zahltag in den Kalendermonat danach vor, entfällt die alte Zahlung desselben Zeitraums.
  const next = addMonths(old, 1);
  if (periodOf(dateInMonth(next, dueDay), start) !== period) return setSalaryFrom(rule, old, amount, dueDay);
  return skipMonth(setSalaryFrom(rule, next, amount, dueDay), old);
}

/** Der Zahltag wurde nie eingestellt und steht noch auf dem 1. */
export const hasDefaultPayday = (rule: Rule): boolean => rule.versions.every((v) => v.dueDay === 1);

/**
 * Stellt den Zahltag vom 1. auf den Beginn des Zeitraums um, auch rückwirkend. Jeder Monat behält dabei sein Gehalt.
 * Die alten Monate werden mitgeschrieben, sonst brächte ein älteres Backup beim Zusammenführen den 1. zurück.
 */
export function movePayday(rule: Rule, start: number): Rule {
  const back = monthIndex(periodStart('2000-02', start).slice(0, 7)) - monthIndex('2000-02');
  const from = (m: MonthStr) => addMonths(m, back);
  const versions = new Map(rule.versions.map((v) => [v.from, { ...v, dueDay: start }]));
  for (const v of rule.versions) versions.set(from(v.from), { ...v, from: from(v.from), dueDay: start });
  const sorted = [...versions.values()].sort((a, b) => (a.from < b.from ? -1 : 1));
  const amountIn = (m: MonthStr) => rule.versions.findLast((v) => v.from <= addMonths(m, -back))?.amount;
  const overrides: Rule['overrides'] = Object.fromEntries(Object.keys(rule.overrides).map((m) => [m, {}]));
  for (const [m, o] of Object.entries(rule.overrides)) overrides[from(m)] = o;
  return {
    ...rule, overrides,
    start: back === 0 ? rule.start : dateInMonth(from(monthOf(rule.start)), start),
    versions: sorted.map((v) => ({ ...v, amount: amountIn(v.from) ?? v.amount })),
  };
}
