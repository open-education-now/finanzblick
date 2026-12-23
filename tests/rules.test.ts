import { describe, expect, it } from 'vitest';
import { addMonths, monthsBetween } from '../src/domain/dates.ts';
import { applyFilter, figures, NO_FILTER, postenOfMonth, previousMonth, previousYear, slicesOf } from '../src/domain/posten.ts';
import {
  averagePerMonth, changeFrom, changeOnly, clearOverride, endBefore, nextDue, occurrence,
  removeVersion, setSalaryFrom, skipMonth, withStart,
} from '../src/domain/rules.ts';
import type { Rule } from '../src/domain/types.ts';
import { buy, cat, data, fix, salary } from './helpers.ts';

const amounts = (r: Rule, from: string, to: string) => monthsBetween(from, to).map((m) => occurrence(r, m)?.amount ?? 0);
const dues = (r: Rule, year: number) =>
  monthsBetween(`${year}-01`, `${year}-12`).flatMap((m) => occurrence(r, m)?.date ?? []);

describe('Fälligkeit', () => {
  it('monatlich genau einmal in jedem Monat', () => {
    const r = fix('Miete', 80000);
    expect(amounts(r, '2027-01', '2036-12')).toEqual(Array(120).fill(80000));
    expect(postenOfMonth(data([r]), '2027-08', '2027-08-10')).toHaveLength(1);
  });
  it('viertel-, halb- und jährlich', () => {
    expect(dues(fix('GEZ', 1, { interval: 3, anchor: '2027-02', dueDay: 15 }), 2028)).toEqual(['2028-02-15', '2028-05-15', '2028-08-15', '2028-11-15']);
    expect(dues(fix('Auto', 1, { interval: 6, anchor: '2027-03' }), 2027)).toEqual(['2027-03-01', '2027-09-01']);
    expect(dues(fix('Auto', 1, { interval: 12, anchor: '2027-12' }), 2027)).toEqual(['2027-12-01']);
  });
  it('31. fällt auf den letzten Tag', () => {
    expect(dues(fix('Sport', 1, { dueDay: 31 }), 2028).slice(0, 4)).toEqual(['2028-01-31', '2028-02-29', '2028-03-31', '2028-04-30']);
  });
  it('beachtet Start und Ende auf den Tag genau', () => {
    const r = fix('Sport', 1000, { start: '2027-01-20', dueDay: 15, end: '2027-04-14' });
    expect(dues(r, 2027)).toEqual(['2027-02-15', '2027-03-15']);
  });
  it('nennt die nächste Fälligkeit', () => {
    const r = fix('GEZ', 5508, { interval: 3, anchor: '2027-02', dueDay: 15 });
    expect(nextDue(r, '2027-02-15')).toBe('2027-02-15');
    expect(nextDue(r, '2027-02-16')).toBe('2027-05-15');
    expect(nextDue(skipMonth(r, '2027-05'), '2027-02-16')).toBe('2027-08-15');
    expect(nextDue({ ...r, end: '2027-03-01' }, '2027-02-16')).toBeNull();
    expect(nextDue(r, '2025-06-01')).toBe('2027-02-15');
  });
});

describe('Änderungen', () => {
  const r = fix('Miete', 80000);
  it('ab einem Monat lässt frühere Monate unverändert', () => {
    const once = changeFrom(r, '2027-04', { amount: 85000 });
    const twice = changeFrom(once, '2027-07', { amount: 90000 });
    expect(amounts(twice, '2027-01', '2027-08')).toEqual([80000, 80000, 80000, 85000, 85000, 85000, 90000, 90000]);
    expect(amounts(r, '2027-01', '2027-08')).toEqual(Array(8).fill(80000));
  });
  it('erneut im selben Monat ersetzt die Fassung', () => {
    const c = changeFrom(changeFrom(r, '2027-04', { amount: 1 }), '2027-04', { amount: 85000 });
    expect(c.versions).toHaveLength(2);
    expect(amounts(c, '2027-03', '2027-05')).toEqual([80000, 85000, 85000]);
  });
  it('behält später geplante Beträge, überträgt aber die Kategorie', () => {
    const planned = changeFrom(r, '2027-09', { amount: 99000 });
    const c = changeFrom(planned, '2027-04', { amount: 85000, categoryId: cat('Sonstiges') });
    expect(amounts(c, '2027-08', '2027-09')).toEqual([85000, 99000]);
    expect(occurrence(c, '2027-03')?.categoryId).toBe(cat('Miete'));
    expect(occurrence(c, '2027-09')?.categoryId).toBe(cat('Sonstiges'));
    expect(amounts(removeVersion(c, '2027-09'), '2027-08', '2027-09')).toEqual([85000, 85000]);
  });
  it('nur ein Monat, aussetzen und zurücknehmen', () => {
    const o = changeOnly(r, '2027-05', 70000);
    expect(amounts(o, '2027-04', '2027-06')).toEqual([80000, 70000, 80000]);
    expect(amounts(skipMonth(r, '2027-05'), '2027-04', '2027-06')).toEqual([80000, 0, 80000]);
    expect(clearOverride(o, '2027-05').overrides).toEqual({});
    expect(amounts(changeFrom(o, '2027-05', { amount: 1 }), '2027-05', '2027-06')).toEqual([1, 1]);
    expect(amounts(changeFrom(o, '2027-04', { amount: 1 }), '2027-04', '2027-06')).toEqual([1, 70000, 1]);
  });
  it('Rhythmuswechsel verändert die Vergangenheit nicht', () => {
    const c = changeFrom(r, '2027-04', { interval: 3, anchor: '2027-05', amount: 240000 });
    expect(amounts(c, '2027-01', '2027-08')).toEqual([80000, 80000, 80000, 0, 240000, 0, 0, 240000]);
  });
  it('beenden behält bisherige Monate', () => {
    expect(amounts(endBefore(r, '2027-04')!, '2027-01', '2027-05')).toEqual([80000, 80000, 80000, 0, 0]);
    expect(endBefore(r, '2027-01')).toBeNull();
  });
  it('früherer Beginn verlängert nur nach vorn', () => {
    const c = withStart(changeFrom(r, '2027-04', { amount: 85000 }), '2026-11-01');
    expect(amounts(c, '2026-10', '2027-04')).toEqual([0, 80000, 80000, 80000, 80000, 80000, 85000]);
    expect(amounts(changeFrom(c, '2026-12', { amount: 5 }), '2026-11', '2027-01')).toEqual([80000, 5, 5]);
  });
  it('gilt genauso für das Gehalt', () => {
    let s = setSalaryFrom(salary(250000, '2027-03'), '2027-05', 260000, 1);
    s = changeOnly(s, '2027-11', 500000);
    expect(amounts(s, '2027-02', '2027-05')).toEqual([0, 250000, 250000, 260000]);
    expect(occurrence(s, '2027-11')?.amount).toBe(500000);
    expect(occurrence(s, '2027-12')?.amount).toBe(260000);
    const earlier = setSalaryFrom(s, '2027-01', 240000, 15);
    expect(amounts(earlier, '2026-12', '2027-05')).toEqual([0, 240000, 240000, 250000, 250000, 260000]);
  });
});

describe('Auswertung', () => {
  const rules = [salary(250000), fix('Miete', 80000), fix('Strom', 7500, { dueDay: 20 })];
  const d = data(rules, [buy(1000, '2027-03-05'), buy(500, '2027-05-02'), buy(200, '2027-03-05', 'Auto')]);

  it('laufender Monat: Fixkosten zählen ab dem Ersten, sind aber noch offen', () => {
    const posten = postenOfMonth(d, '2027-03', '2027-03-10');
    expect(figures(posten).fixed).toBe(87500);
    expect(posten.filter((p) => p.status === 'offen').map((p) => p.title)).toEqual(['Strom']);
    expect(postenOfMonth(d, '2027-03', '2027-03-20').some((p) => p.status === 'offen')).toBe(false);
  });
  it('künftige Monate sind geplant', () => {
    expect(postenOfMonth(d, '2027-05', '2027-03-10').every((p) => p.status === 'geplant')).toBe(true);
  });
  it('Übrig darf negativ sein', () => {
    expect(figures(postenOfMonth(data([fix('Miete', 80000)]), '2027-01', '2027-01-01')).left).toBe(-80000);
  });
  it('Filter lassen sich kombinieren', () => {
    const p = postenOfMonth(d, '2027-03', '2027-03-31');
    const f = (x: object) => applyFilter(p, { ...NO_FILTER, ...x }).reduce((s, y) => s + y.amount, 0);
    expect(f({ categories: [cat('Auto'), cat('Miete')] })).toBe(80200);
    expect(f({ categories: [cat('Auto'), cat('Miete')], art: 'variabel' })).toBe(200);
    expect(f({ kind: 'einnahme' })).toBe(250000);
    expect(f({ kind: 'ausgabe', art: 'fix' })).toBe(87500);
  });
  it('Anteile und Reihenfolge der Segmente', () => {
    const s = slicesOf(postenOfMonth(d, '2027-03', '2027-03-31'), d.categories);
    expect(s.map((x) => x.name)).toEqual(['Miete', 'Strom', 'Lebensmittel', 'Auto']);
    expect(s.reduce((a, x) => a + x.share, 0)).toBe(1000);
  });
  it('Vergleich nur, wenn es Vorgänger geben kann', () => {
    expect(previousMonth(d, '2027-01', '2027-03-10', NO_FILTER)).toBeNull();
    expect(figures(previousMonth(d, '2027-02', '2027-03-10', NO_FILTER)!).expenses).toBe(87500);
    expect(previousYear(d, 2027, '2027-03-10', NO_FILTER)).toBeNull();
    const y = previousYear(d, 2028, '2028-02-10', NO_FILTER)!;
    expect(y.until).toBe(2);
    expect(figures(y.posten).expenses).toBe(2 * 87500);
  });
  it('Jahresdurchschnitt über alle Fixkosten', () => {
    expect(averagePerMonth([fix('Auto', 60000, { interval: 12, anchor: '2027-06' })], 2027)).toBe(5000);
    expect(addMonths('2027-12', 1)).toBe('2028-01');
  });
});
