import { addDays, addMonths, dateInMonth, dayOf, firstDay, lastDay, monthIndex, monthOf, monthsBetween, periodEnd, periodOf, periodStart } from './dates.ts';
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

/**
 * Datum der Zahlung für einen Monat, ohne Rhythmus und Laufzeit. Fassungen und Abweichungen stehen am Monat,
 * das Datum kann bei verschobenem Monatsbeginn im Kalendermonat davor oder danach liegen.
 */
const dateFor = (rule: Rule, m: MonthStr): DateStr => {
  const v = versionFor(rule, m);
  return dateInMonth(addMonths(m, v.shift ?? 0), v.dueDay);
};

/** Erster Monat, für den die Regel gilt. */
export function firstMonth(rule: Rule): MonthStr {
  const v = versionFor(rule, '0000-01');
  const m = addMonths(monthOf(rule.start), -(v.shift ?? 0));
  return m > v.from ? m : v.from;
}

/** Fälligkeitsdatum für einen Monat laut Regel, ohne Aussetzer zu beachten. */
export function dueDate(rule: Rule, m: MonthStr): DateStr | null {
  const v = versionFor(rule, m);
  if ((monthIndex(m) - monthIndex(v.anchor)) % v.interval !== 0) return null;
  if (m < v.from) return null;
  const date = dateFor(rule, m);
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

/** Tag `day` im Zeitraum `period`. Es gibt ihn dort immer genau einmal. */
export function dayInPeriod(period: MonthStr, day: number, start: number): DateStr {
  const first = monthOf(periodStart(period, start));
  const date = dateInMonth(first, day);
  return periodOf(date, start) === period ? date : dateInMonth(addMonths(first, 1), day);
}

/** Verschiebung, mit der die Zahlung für `m` auf `date` fällt. 0 wird nicht gespeichert. */
const shiftTo = (m: MonthStr, date: DateStr): number | undefined => monthIndex(monthOf(date)) - monthIndex(m) || undefined;

/** Zeitraum, in dem die Zahlung für `m` liegt. */
export const periodOfDue = (rule: Rule, m: MonthStr, start: number): MonthStr => periodOf(dateFor(rule, m), start);

/** Monat der Regel, dessen Zahlung in den Zeitraum fällt, sonst der nächste danach. */
export function dueMonth(rule: Rule, period: MonthStr, start: number): MonthStr {
  const from = periodStart(period, start);
  return monthsAround(rule, addMonths(period, -2) + '-01', addMonths(period, 2) + '-28').find((m) => dateFor(rule, m) >= from) ?? period;
}

/** Buchung einer Regel in einem Zeitraum, oder `null`. */
export function occurrenceIn(rule: Rule, period: MonthStr, start: number): Occurrence | null {
  const occ = occurrence(rule, dueMonth(rule, period, start));
  return occ && periodOf(occ.date, start) === period ? occ : null;
}

/** Monate, deren Zahlung in einer Zeitspanne liegen kann. */
export function monthsAround(rule: Rule, from: DateStr, to: DateStr): MonthStr[] {
  if (from > to) return [];
  const shifts = rule.versions.map((v) => v.shift ?? 0);
  return monthsBetween(addMonths(monthOf(from), -Math.max(0, ...shifts)), addMonths(monthOf(to), -Math.min(0, ...shifts)));
}

/** Nächste Fälligkeit ab einem Tag (einschließlich). */
export function nextDue(rule: Rule, from: DateStr): DateStr | null {
  const first = from > rule.start ? from : rule.start;
  for (const m of monthsAround(rule, first, addMonths(monthOf(first), 24) + '-28')) {
    const occ = occurrence(rule, m);
    if (occ && occ.date >= from) return occ.date;
  }
  return null;
}

/** Summe im Jahr. Beginnt der Monat nicht am 1., zählen die zwölf Zeiträume des Jahres. */
export function ruleTotalInYear(rule: Rule, year: number, start = 1): Cent {
  const from = periodStart(`${year}-01`, start);
  const to = periodEnd(`${year}-12`, start);
  return sum(monthsAround(rule, from, to).map((m) => occurrence(rule, m))
    .map((occ) => (occ && occ.date >= from && occ.date <= to ? occ.amount : 0)));
}

/** Durchschnitt pro Monat über das Jahr. */
export function averagePerMonth(rules: Rule[], year: number, start = 1): Cent {
  return Math.round(sum(rules.map((r) => ruleTotalInYear(r, year, start))) / 12);
}

export function hasEnded(rule: Rule, period: MonthStr, start = 1): boolean {
  if (rule.end === null) return false;
  return rule.end < (start === 1 ? firstDay(period) : dateFor(rule, dueMonth(rule, period, start)));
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
export function changeFrom(rule: Rule, month: MonthStr, patch: Partial<Omit<RuleVersion, 'from'>>): Rule {
  const m = month < firstMonth(rule) ? firstMonth(rule) : month;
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

/**
 * Wie `changeFrom`. Ein neuer Fälligkeitstag bleibt im selben Zeitraum, so zählt jede Zahlung genau einmal.
 * Beginn und Ende der Regel wandern mit, damit weder die erste noch die letzte Zahlung verloren geht.
 */
export function changeInPeriod(
  rule: Rule, month: MonthStr, start: number, patch: Partial<RuleTerms>, period = periodOfDue(rule, month, start),
): Rule {
  if (patch.dueDay === undefined) return changeFrom(rule, month, patch);
  const next = changeFrom(rule, month, { ...patch, shift: shiftTo(month, dayInPeriod(period, patch.dueDay, start)) });
  if (start === 1) return next;
  const m = month < firstMonth(rule) ? firstMonth(rule) : month;

  let first = firstMonth(rule);
  while (dateFor(rule, first) < rule.start) first = addMonths(first, 1);
  if (first >= m && dateFor(next, first) < rule.start) {
    const date = dateFor(next, first);
    next.start = first === firstMonth(rule) ? firstDay(monthOf(date)) : date;
  }
  if (rule.end !== null) {
    let last = addMonths(monthOf(rule.end), 1 - (versionFor(rule, '9999-12').shift ?? 0));
    while (dateFor(rule, last) > rule.end) last = addMonths(last, -1);
    const after = dateFor(next, addMonths(last, 1));
    if (last >= m && (dateFor(next, last) > rule.end || after <= rule.end)) {
      const monthEnd = lastDay(monthOf(dateFor(next, last)));
      next.end = monthEnd < after ? monthEnd : addDays(after, -1);
    }
  }
  return next;
}

/** Änderung aus dem Formular. Ein dort eingegebener Beginn oder ein Ende gilt genau so. */
export function editFrom(
  rule: Rule, m: MonthStr, start: number, patch: Partial<RuleTerms>, frame: Pick<Rule, 'start' | 'end'>,
): Rule {
  const next = changeInPeriod({ ...withStart(rule, frame.start), end: frame.end }, m, start, patch);
  return {
    ...next,
    start: frame.start === rule.start ? next.start : frame.start,
    end: frame.end === rule.end ? next.end : frame.end,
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

/** Verschiebt den Beginn. Liegt er früher, gilt die erste Fassung entsprechend länger zurück. */
export function withStart(rule: Rule, start: DateStr): Rule {
  const [first, ...rest] = rule.versions;
  if (!first || start === rule.start) return rule;
  const month = addMonths(monthOf(start), -(first.shift ?? 0));
  const from = first.from < month ? first.from : month;
  return { ...rule, start, versions: [{ ...first, from }, ...rest] };
}

/** Entfernt eine geplante Fassung; die vorherige gilt dann weiter. */
export function removeVersion(rule: Rule, from: MonthStr): Rule {
  if (rule.versions.length < 2 || rule.versions[0]?.from === from) return rule;
  return { ...rule, versions: rule.versions.filter((v) => v.from !== from) };
}

/** Beendet eine Regel vor einem Monat. `null`, wenn sie dann nie gegolten hätte. */
export function endBefore(rule: Rule, m: MonthStr): Rule | null {
  const before = dateFor(rule, addMonths(m, -1));
  const due = dateFor(rule, m);
  const monthEnd = lastDay(monthOf(before));
  const end = monthEnd < due ? monthEnd : addDays(due, -1);
  return end < rule.start ? null : { ...rule, end };
}

/** Gehalt ab einem Zeitraum; darf auch vor dem bisherigen Beginn liegen. */
export function setSalaryFrom(rule: Rule, period: MonthStr, amount: Cent, dueDay: number, start = 1): Rule {
  const m = dueMonth(rule, period, start);
  if (m >= firstMonth(rule)) return changeInPeriod(rule, m, start, { amount, dueDay }, period);
  const date = dayInPeriod(period, dueDay, start);
  const shift = shiftTo(m, date);
  return {
    ...rule,
    start: firstDay(monthOf(date)),
    versions: [{ ...versionFor(rule, m), from: m, amount, dueDay, shift }, ...rule.versions.map((v) => ({ ...v, dueDay, shift }))],
  };
}

/** Der Zahltag einer Fassung liegt genau auf dem Monatsbeginn. */
const onStart = (v: RuleVersion, start: number) => v.dueDay === start && periodStart(v.from, start) === dateInMonth(addMonths(v.from, v.shift ?? 0), v.dueDay);
export const followsStart = (rule: Rule, start: number): boolean => rule.versions.some((v) => onStart(v, start));

/**
 * Nimmt den Zahltag beim Wechsel des Monatsbeginns mit, auch rückwirkend. Jeder Monat behält dabei sein Gehalt.
 * Die Monate der Fassungen bleiben, deshalb bringt ein älteres Backup den alten Zahltag nicht zurück.
 */
export function movePayday(rule: Rule, from: number, to: number): Rule {
  const versions = rule.versions.map((v) => {
    const period = periodOf(dateInMonth(addMonths(v.from, v.shift ?? 0), v.dueDay), from);
    const dueDay = onStart(v, from) ? to : v.dueDay;
    return { ...v, dueDay, shift: shiftTo(v.from, dayInPeriod(period, dueDay, to)) };
  });
  const [first] = versions;
  return marked({ ...rule, versions, start: first ? firstDay(addMonths(first.from, first.shift ?? 0)) : rule.start }, to);
}

/**
 * Passt eine Regel an einen anderen Monatsbeginn an. Meist ist nichts zu tun: Die Daten bleiben, nur die Einteilung wechselt.
 * Wurde der Fälligkeitstag aber einmal geändert, könnten an der Nahtstelle zwei Zahlungen in einen Zeitraum fallen oder keine.
 * Dann behält jeder Zeitraum die Zahlung, die er vorher hatte, und das Datum rückt in den passenden Kalendermonat.
 */
export function changeStart(rule: Rule, from: number, to: number): Rule {
  const offset = (v: RuleVersion, start: number) =>
    monthIndex(periodOf(dateInMonth(addMonths(v.from, v.shift ?? 0), v.dueDay), start)) - monthIndex(v.from);
  if (from === to || new Set(rule.versions.map((v) => offset(v, to))).size < 2) return rule;
  const next: Rule = {
    ...rule,
    versions: rule.versions.map(({ shift: _old, ...v }, i) => {
      const period = addMonths(v.from, offset(rule.versions[i]!, from));
      const shift = shiftTo(v.from, dayInPeriod(period, v.dueDay, to));
      return shift === undefined ? v : { ...v, shift };
    }),
  };

  // Beginn und Ende rücken mit, damit genau dieselben Zahlungen übrig bleiben.
  const moved = (d: DateStr, m: MonthStr) =>
    dateInMonth(addMonths(monthOf(d), (versionFor(next, m).shift ?? 0) - (versionFor(rule, m).shift ?? 0)), dayOf(d));
  let first = rule.versions[0]!.from;
  while (dateFor(rule, first) < rule.start) first = addMonths(first, 1);
  next.start = moved(rule.start, first);
  if (dateFor(next, first) < next.start || dateFor(next, addMonths(first, -1)) >= next.start) next.start = dateFor(next, first);
  if (rule.end !== null) {
    let last = addMonths(monthOf(rule.end), 1 - (versionFor(rule, '9999-12').shift ?? 0));
    while (dateFor(rule, last) > rule.end) last = addMonths(last, -1);
    const end = moved(rule.end, last);
    const after = dateFor(next, addMonths(last, 1));
    next.end = dateFor(next, last) > end ? dateFor(next, last) : after <= end ? addDays(after, -1) : end;
  }
  return next;
}

const marked = ({ monthStart: _old, ...rule }: Rule, start: number): Rule => (start === 1 ? rule : { ...rule, monthStart: start });

/**
 * Die Regel, wie sie beim Monatsbeginn `start` gilt. Immer aus der gespeicherten Fassung berechnet und beim Umstellen nicht
 * gespeichert: So hängt nichts von früheren Umstellungen ab, und die Regel gilt beim Zusammenführen nicht als neuer.
 */
export function fitRule(rule: Rule, start: number): Rule {
  const from = rule.monthStart ?? 1;
  return from === start ? rule : marked(changeStart(rule, from, start), start);
}

/** Führt jede Fassung und Abweichung des Gehalts unter dem Zeitraum, in dem die Zahlung liegt. Die Zahlungen bleiben gleich. */
export function salaryByPeriod(rule: Rule, start: number): Rule {
  const move = (m: MonthStr) => monthIndex(periodOfDue(rule, m, start)) - monthIndex(m);
  const versions = new Map(rule.versions.map((v) => {
    const by = move(v.from);
    const from = addMonths(v.from, by);
    return [from, { ...v, from, anchor: addMonths(v.anchor, by), shift: (v.shift ?? 0) - by || undefined }];
  }));
  return {
    ...rule, versions: [...versions.values()],
    overrides: Object.fromEntries(Object.entries(rule.overrides).map(([m, o]) => [addMonths(m, move(m)), o])),
  };
}
