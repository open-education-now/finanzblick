import { describe, expect, it } from 'vitest';
import { budgetsOf } from '../src/domain/budget.ts';
import { addDays, addMonths, monthsBetween, periodEnd, periodOf, periodStart } from '../src/domain/dates.ts';
import { mergeRecords } from '../src/domain/merge.ts';
import { figures, NO_FILTER, postenBetween, postenOfMonth, previousYear, yearMonths } from '../src/domain/posten.ts';
import { changeOnly, dueMonth, changeInPeriod, movePayday, nextDue, occurrence, occurrenceIn, setSalaryFrom, averagePerMonth } from '../src/domain/rules.ts';
import type { AppData, Rule } from '../src/domain/types.ts';
import { isRecord } from '../src/domain/validate.ts';
import { buy, data, fix, salary } from './helpers.ts';

const from = (d: AppData, monthStart: number): AppData => ({ ...d, settings: { ...d.settings, monthStart } });
const on = (rule: Rule, dueDay: number): Rule => ({ ...rule, versions: rule.versions.map((v) => ({ ...v, dueDay })) });
const left = (d: AppData, m: string, today: string) => figures(postenOfMonth(d, m, today)).left;

describe('Zeiträume', () => {
  it('benannt nach dem Monat mit den meisten Tagen', () => {
    expect([periodStart('2027-04', 26), periodEnd('2027-04', 26)]).toEqual(['2027-03-26', '2027-04-25']);
    expect([periodStart('2027-04', 10), periodEnd('2027-04', 10)]).toEqual(['2027-04-10', '2027-05-09']);
    expect([periodStart('2027-01', 28), periodEnd('2027-01', 28)]).toEqual(['2026-12-28', '2027-01-27']);
    expect(['2027-03-25', '2027-03-26', '2027-12-26'].map((d) => periodOf(d, 26))).toEqual(['2027-03', '2027-04', '2028-01']);
  });
  it('jeder Tag gehört bei jedem Beginn zu genau einem Zeitraum', () => {
    for (let start = 1; start <= 28; start++) {
      for (let d = '2027-01-01'; d < '2028-04-01'; d = addDays(d, 1)) {
        const m = periodOf(d, start);
        if (!(periodStart(m, start) <= d && d <= periodEnd(m, start))) throw new Error(`${start} ${d}`);
      }
      for (const m of monthsBetween('2027-01', '2028-12')) expect(addDays(periodEnd(m, start), 1)).toBe(periodStart(addMonths(m, 1), start));
    }
  });
  it('monatliche Fixkosten zählen je Zeitraum genau einmal, auch am 31.', () => {
    for (let start = 1; start <= 28; start++) for (let day = 1; day <= 31; day++) {
      const rule = fix('Miete', 100, { dueDay: day, start: '2026-01-01' });
      const d = from(data([rule]), start);
      for (const m of monthsBetween('2027-01', '2028-03')) {
        const list = postenOfMonth(d, m, '2027-03-20');
        if (list.length !== 1) throw new Error(`Beginn ${start}, fällig ${day}, ${m}: ${list.length}`);
        if (occurrence(rule, dueMonth(rule, m, start))?.date !== list[0]?.date) throw new Error(`dueMonth ${start} ${day} ${m}`);
      }
    }
  });
});

describe('Rechenbeispiel Gehalt am 26.', () => {
  const pay = changeOnly(on(salary(250000), 26), '2027-03', 280000);
  const d = data([pay, fix('Miete', 93500)], [
    buy(10000, '2027-02-27'), buy(50000, '2027-03-10'), buy(20000, '2027-03-28'), buy(60000, '2027-04-10'),
  ]);
  it('Kalendermonat und Beginn am 26. im Vergleich', () => {
    const own = from(d, 26);
    expect([left(d, '2027-03', '2027-04-25'), left(d, '2027-04', '2027-04-25')]).toEqual([116500, 96500]);
    expect([left(own, '2027-03', '2027-04-25'), left(own, '2027-04', '2027-04-25')]).toEqual([96500, 106500]);
  });
  it('„geplant“ richtet sich nach dem Zeitraum', () => {
    const status = (today: string) => postenOfMonth(from(d, 26), '2027-04', today).find((p) => p.date === '2027-03-28')?.status;
    expect([status('2027-03-25'), status('2027-03-26')]).toEqual(['geplant', 'gebucht']);
  });
  it('Budgets und Jahre folgen dem Zeitraum, nichts zählt doppelt', () => {
    const own = from(d, 26);
    const food = { ...own, categories: own.categories.map((c) => (c.name === 'Lebensmittel' ? { ...c, budgets: [{ from: '2027-04', amount: 90000 }] } : c)) };
    expect(budgetsOf(food, '2027-04', postenOfMonth(food, '2027-04', '2027-04-25'))).toMatchObject([{ used: 80000, rest: 10000 }]);
    const sumOfMonths = yearMonths(own, 2027, '2027-04-25', NO_FILTER).reduce((s, m) => s + m.figures.expenses, 0);
    expect(sumOfMonths).toBe(figures(postenBetween(own, '2026-12-26', '2027-12-25', '2027-04-25')).expenses);
    const prev = previousYear(own, 2028, '2028-03-27', NO_FILTER);
    expect(prev?.until).toBe(4);
    expect(prev?.posten.every((p) => p.date >= '2026-12-26' && p.date <= '2027-04-25')).toBe(true);
  });
});

describe('Zahltag umstellen', () => {
  const old: Rule = changeOnly(setSalaryFrom(salary(250000), '2027-03', 260000, 1), '2027-02', 300000);
  it.each([2, 10, 15, 16, 26, 28])('auf den %i.: jeder Monat behält sein Gehalt', (start) => {
    const moved = movePayday(old, 1, start);
    expect(isRecord(moved)).toBe(true);
    for (const m of monthsBetween('2027-01', '2028-02')) {
      const list = postenOfMonth(from(data([moved]), start), m, '2027-03-20');
      expect(list.map((p) => p.amount)).toEqual([occurrence(old, m)?.amount]);
      expect(list[0]?.date).toBe(periodStart(m, start));
    }
    // Ein älteres Backup bringt den 1. nicht zurück.
    expect(mergeRecords([{ ...moved, updatedAt: 9 }], [old]).put).toEqual([]);
  });
  it('Gehaltsänderung ab einem Zeitraum trifft genau diesen und die folgenden', () => {
    const pay = on(salary(250000), 26);
    const amounts = (r: Rule) => ['2027-03', '2027-04', '2027-05'].map((m) => figures(postenOfMonth(from(data([r]), 26), m, '2027-03-20')).income);
    expect(amounts(setSalaryFrom(pay, '2027-04', 260000, 26, 26))).toEqual([250000, 260000, 260000]);
    expect(amounts(setSalaryFrom(pay, '2027-04', 260000, 1, 26))).toEqual([250000, 260000, 260000]);
  });
  it('zurück auf den 1. ergibt wieder denselben Stand, auch über Umwege', () => {
    expect(movePayday(movePayday(old, 1, 26), 26, 1)).toEqual(old);
    expect(movePayday(movePayday(movePayday(old, 1, 25), 25, 26), 26, 1)).toEqual(old);
    const later = setSalaryFrom(movePayday(old, 1, 26), '2027-05', 270000, 28, 26);
    const back = data([movePayday(later, 26, 1)]);
    expect(monthsBetween('2026-12', '2027-06').map((m) => figures(postenOfMonth(back, m, '2027-03-20')).income))
      .toEqual([0, 250000, 300000, 260000, 260000, 270000, 270000]);
  });
  it('Zusammenführen bei verschiedenem Beginn verschiebt kein Gehalt', () => {
    const at = (monthStart?: number) => ({ ...data([]).settings, monthStart });
    const moved = { ...movePayday(old, 1, 26), updatedAt: 9 };
    expect(mergeRecords([at(), old], [at(26), moved]).put.map((r) => ({ ...r, updatedAt: 0 }))).toEqual([{ ...old, updatedAt: 0 }]);
    expect(mergeRecords([at()], [at(26), moved]).put).toMatchObject([{ start: old.start, versions: old.versions }]);
    expect(mergeRecords([at(26), moved], [at(), old]).put).toEqual([]);
  });
  it('Prüfung lässt nur den 1. bis 28. zu', () => {
    const s = data([]).settings;
    expect([undefined, 1, 28].every((monthStart) => isRecord({ ...s, monthStart }))).toBe(true);
    expect([0, 29, 1.5, '26', null].some((monthStart) => isRecord({ ...s, monthStart }))).toBe(false);
  });
});

describe('Fälligkeitstag bei verschobenem Beginn ändern', () => {
  it('jeder Zeitraum hat genau eine Zahlung, frühere bleiben, Geplantes bleibt am Monat', () => {
    const months = monthsBetween('2027-02', '2027-12');
    for (let start = 1; start <= 28; start++) for (const a of [1, 10, 15, 16, 26, 28, 31]) for (const b of [1, 2, 14, 15, 25, 27, 28, 29, 31]) {
      const rule = fix('Miete', 100, { dueDay: a, start: '2026-01-01' });
      const planned = changeOnly(rule, dueMonth(rule, '2027-07', start), 700);
      let next = changeInPeriod(planned, dueMonth(planned, '2027-04', start), start, { dueDay: b, amount: 200 });
      const check = (r: Rule, amounts: number[]) => {
        if (!isRecord(r)) throw new Error(`Ungültig ${start}: ${a} → ${b}`);
        const got = months.map((m) => postenOfMonth(from(data([r]), start), m, '2027-03-20'));
        if (JSON.stringify(got.map((l) => l.map((p) => p.amount))) !== JSON.stringify(amounts.map((x) => [x]))) throw new Error(`Beginn ${start}: ${a} → ${b}`);
        if (months.some((m, i) => occurrenceIn(r, m, start)?.date !== got[i]?.[0]?.date)) throw new Error(`Liste ${start}: ${a} → ${b}`);
        return got.map((l) => l[0]?.date);
      };
      const before = months.slice(0, 2).map((m) => occurrenceIn(rule, m, start)?.date);
      expect(check(next, [100, 100, 200, 200, 200, 700, 200, 200, 200, 200, 200]).slice(0, 2)).toEqual(before);
      next = changeInPeriod(next, dueMonth(next, '2027-04', start), start, { dueDay: a });
      check(next, [100, 100, 200, 200, 200, 700, 200, 200, 200, 200, 200]);
    }
  });
  it('Zahlung im ersten Monat geht nicht verloren', () => {
    const rule = fix('Miete', 100);
    const next = changeInPeriod(rule, dueMonth(rule, '2027-01', 26), 26, { dueDay: 28 });
    expect(postenOfMonth(from(data([next]), 26), '2027-01', '2027-03-20').map((p) => p.date)).toEqual(['2026-12-28']);
    expect(nextDue(next, '2027-03-20')).toBe('2027-03-28');
  });
  it('Jahresschnitt und Jahresbericht zählen dieselben Zeiträume', () => {
    const rule = fix('Strom', 120000, { interval: 12, anchor: '2026-12', dueDay: 28, start: '2026-01-01', end: '2027-06-30' });
    expect(averagePerMonth([rule], 2027, 26)).toBe(10000);
    expect(figures(yearMonths(from(data([rule]), 26), 2027, '2027-03-20', NO_FILTER).flatMap((m) => m.posten)).fixed).toBe(120000);
  });
});
