import type { DateStr, MonthStr } from './types.ts';

export const MONTHS = [
  'Januar', 'Februar', 'März', 'April', 'Mai', 'Juni',
  'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember',
] as const;
export const MONTHS_SHORT = [
  'Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez',
] as const;
const WEEKDAYS = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'] as const;

const pad = (n: number, len = 2) => String(n).padStart(len, '0');

/** Heutiges Datum in der Zeitzone des Geräts, ohne Umweg über UTC. */
export function today(now: Date = new Date()): DateStr {
  return makeDate(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

export function makeDate(year: number, month: number, day: number): DateStr {
  return `${pad(year, 4)}-${pad(month)}-${pad(day)}`;
}

export const yearOf = (d: DateStr | MonthStr): number => Number(d.slice(0, 4));
export const monthNumber = (d: DateStr | MonthStr): number => Number(d.slice(5, 7));
export const dayOf = (d: DateStr): number => Number(d.slice(8, 10));
export const monthOf = (d: DateStr): MonthStr => d.slice(0, 7);

export function daysInMonth(m: MonthStr): number {
  return new Date(yearOf(m), monthNumber(m), 0).getDate();
}

/** Tag im Monat; gibt es ihn nicht (z. B. den 31.), gilt der letzte Tag. */
export function dateInMonth(m: MonthStr, day: number): DateStr {
  return `${m}-${pad(Math.min(day, daysInMonth(m)))}`;
}

export const firstDay = (m: MonthStr): DateStr => `${m}-01`;
export const lastDay = (m: MonthStr): DateStr => dateInMonth(m, 31);

/**
 * Zeitraum, der an einem anderen Tag als dem 1. beginnt. Beginnt er in der zweiten Monatshälfte,
 * trägt er den Namen des Folgemonats: Der 26. März bis 25. April heißt „April“.
 * Höchstens der 28. ist erlaubt. So liegt jeder Fälligkeitstag in jedem Zeitraum genau einmal.
 */
export const MAX_MONTH_START = 28;
const named = (start: number): number => (start > 15 ? 1 : 0);

/** Zeitraum, zu dem ein Tag gehört. */
export const periodOf = (d: DateStr, start: number): MonthStr =>
  addMonths(monthOf(d), named(start) - (dayOf(d) < start ? 1 : 0));
export const periodStart = (m: MonthStr, start: number): DateStr => dateInMonth(addMonths(m, -named(start)), start);
export const periodEnd = (m: MonthStr, start: number): DateStr => addDays(periodStart(addMonths(m, 1), start), -1);

/** Fortlaufende Monatsnummer zum Rechnen. */
export const monthIndex = (m: MonthStr): number => yearOf(m) * 12 + monthNumber(m) - 1;

export function monthFromIndex(i: number): MonthStr {
  return `${pad(Math.floor(i / 12), 4)}-${pad((i % 12) + 1)}`;
}

export const addMonths = (m: MonthStr, n: number): MonthStr => monthFromIndex(monthIndex(m) + n);

export function addDays(d: DateStr, n: number): DateStr {
  // Mittags gerechnet, damit die Zeitumstellung keinen Tag verschluckt.
  return today(new Date(yearOf(d), monthNumber(d) - 1, dayOf(d) + n, 12));
}

export function monthsBetween(from: MonthStr, to: MonthStr): MonthStr[] {
  const result: MonthStr[] = [];
  for (let i = monthIndex(from); i <= monthIndex(to); i++) result.push(monthFromIndex(i));
  return result;
}

export const monthsOfYear = (year: number): MonthStr[] =>
  monthsBetween(`${pad(year, 4)}-01`, `${pad(year, 4)}-12`);

export function isDate(s: unknown): s is DateStr {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  return isMonth(s.slice(0, 7)) && dayOf(s) >= 1 && dayOf(s) <= daysInMonth(s);
}

export function isMonth(s: unknown): s is MonthStr {
  return (
    typeof s === 'string' && /^\d{4}-\d{2}$/.test(s) &&
    monthNumber(s) >= 1 && monthNumber(s) <= 12 && yearOf(s) >= 1970
  );
}

/** `März 2027` */
export const formatMonth = (m: MonthStr): string => `${MONTHS[monthNumber(m) - 1]} ${yearOf(m)}`;
/** `5. März` */
export const formatDay = (d: DateStr): string => `${dayOf(d)}. ${MONTHS[monthNumber(d) - 1]}`;
/** `5. März 2027` */
export const formatDate = (d: DateStr): string => `${formatDay(d)} ${yearOf(d)}`;
/** `05.03.2027` */
export const formatNumeric = (d: DateStr): string => `${d.slice(8, 10)}.${d.slice(5, 7)}.${d.slice(0, 4)}`;

/** `26. März – 25. April` */
export const formatRange = (from: DateStr, to: DateStr): string => `${formatDay(from)} – ${formatDay(to)}`;

export function weekday(d: DateStr): string {
  return WEEKDAYS[new Date(yearOf(d), monthNumber(d) - 1, dayOf(d), 12).getDay()] ?? '';
}
