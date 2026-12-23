import { afterEach, describe, expect, it } from 'vitest';
import { addDays, addMonths, dateInMonth, isDate, monthsBetween, today, weekday } from '../src/domain/dates.ts';

const zone = process.env.TZ;
afterEach(() => {
  if (zone === undefined) delete process.env.TZ;
  else process.env.TZ = zone;
});

describe('Datum', () => {
  it('nutzt das lokale Datum, nicht UTC', () => {
    // Kurz nach und kurz vor Mitternacht lokaler Zeit.
    expect(today(new Date(2027, 2, 1, 0, 5))).toBe('2027-03-01');
    expect(today(new Date(2027, 2, 31, 23, 55))).toBe('2027-03-31');
  });
  it('weicht auf den letzten Tag des Monats aus', () => {
    expect(dateInMonth('2027-02', 31)).toBe('2027-02-28');
    expect(dateInMonth('2028-02', 30)).toBe('2028-02-29');
    expect(dateInMonth('2027-04', 31)).toBe('2027-04-30');
  });
  it('rechnet über Monate, Jahre und Zeitumstellung', () => {
    expect(addMonths('2027-11', 3)).toBe('2028-02');
    expect(addMonths('2027-01', -1)).toBe('2026-12');
    expect(addDays('2027-03-28', 1)).toBe('2027-03-29');
    expect(addDays('2027-10-31', 1)).toBe('2027-11-01');
    expect(addDays('2027-01-01', -1)).toBe('2026-12-31');
    expect(monthsBetween('2026-11', '2027-02')).toEqual(['2026-11', '2026-12', '2027-01', '2027-02']);
    expect(weekday('2027-03-01')).toBe('Montag');
  });
  it('erkennt unmögliche Daten', () => {
    expect(isDate('2027-02-28')).toBe(true);
    for (const d of ['2027-02-29', '2027-13-01', '2027-1-1', '', null, '2027-00-10', '2027-01-00']) expect(isDate(d)).toBe(false);
  });
});
