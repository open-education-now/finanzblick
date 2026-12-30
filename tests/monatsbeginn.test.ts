import { describe, expect, it } from 'vitest';
import { newSalary } from '../src/ui/SalaryEditor.tsx';
import { budgetFor, budgetsOf, setBudget } from '../src/domain/budget.ts';
import { addDays, addMonths, monthsBetween, periodEnd, periodOf, periodStart } from '../src/domain/dates.ts';
import { mergeRecords } from '../src/domain/merge.ts';
import { figures, NO_FILTER, postenBetween, postenOfMonth, previousYear, yearMonths } from '../src/domain/posten.ts';
import { changeOnly, changeStart, fitRule, editFrom, endBefore, hasEnded, firstMonth, versionFor, dueMonth, changeInPeriod, movePayday, nextDue, occurrence, occurrenceIn, setSalaryFrom, averagePerMonth } from '../src/domain/rules.ts';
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
    expect(mergeRecords([{ ...data([]).settings, monthStart: start }, { ...moved, updatedAt: 9 }], [data([]).settings, old]).put).toEqual([]);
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

describe('Beginn und Ende einer Regel wandern mit', () => {
  const sums = (r: Rule, start: number, a: string, b: string) =>
    monthsBetween(a, b).map((m) => postenOfMonth(from(data([r]), start), m, '2027-03-20').reduce((x, p) => x + p.amount, 0));
  const change = (r: Rule, period: string, start: number, dueDay: number) => {
    const next = editFrom(r, dueMonth(r, period, start), start, { dueDay }, r);
    expect(isRecord(next)).toBe(true);
    return next;
  };
  it('mehrmals im ersten Monat geändert: gültig und jede Zahlung bleibt', () => {
    const pay = movePayday(salary(250000, '2027-03'), 1, 26);
    const back = setSalaryFrom(pay, '2027-03', 250000, 1, 26);
    expect(isRecord(back)).toBe(true);
    expect(sums(back, 26, '2027-02', '2027-04')).toEqual([0, 250000, 250000]);
    const rent = change(change(fix('Miete', 800), '2027-01', 26, 28), '2027-01', 26, 3);
    expect(sums(rent, 26, '2026-12', '2027-02')).toEqual([0, 800, 800]);
    const same = change(change(fix('Miete', 800), '2026-12', 10, 20), '2026-12', 10, 15);
    expect(sums(same, 10, '2026-11', '2027-01')).toEqual([0, 800, 800]);
  });
  it('erneutes Speichern ohne Änderung am Beginn erzeugt keine Zahlung davor', () => {
    const rent = change(fix('Miete', 800, { dueDay: 28 }), '2027-02', 26, 1);
    const saved = editFrom(rent, dueMonth(rent, '2027-03', 26), 26, { amount: 900 }, rent);
    expect(sums(saved, 26, '2027-01', '2027-04')).toEqual([0, 800, 900, 900]);
  });
  it('beendete Fixkosten behalten ihre letzte Zahlung', () => {
    const rent = fix('Miete', 800, { dueDay: 20 });
    const ended = endBefore(rent, dueMonth(rent, '2027-06', 10))!;
    expect(sums(ended, 10, '2027-04', '2027-07')).toEqual([800, 800, 0, 0]);
    expect(sums(change(ended, '2027-04', 10, 5), 10, '2027-03', '2027-07')).toEqual([800, 800, 800, 0, 0]);
    const first = fix('Miete', 800);
    const over = endBefore(first, dueMonth(first, '2027-04', 26))!;
    expect(['2027-03', '2027-04'].map((m) => hasEnded(over, m, 26))).toEqual([false, true]);
  });
  it('ein eingegebener Beginn gilt genau so', () => {
    const rent = editFrom(fix('Miete', 800), '2027-03', 1, { dueDay: 5 }, { start: '2027-05-01', end: null });
    expect(rent.start).toBe('2027-05-01');
    expect(sums(rent, 1, '2027-03', '2027-06')).toEqual([0, 0, 800, 800]);
  });
  it('Zufallsfolgen: immer gültig, je Zeitraum eine Zahlung, Früheres bleibt', () => {
    let seed = 11;
    const int = (a: number, b: number) => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      return a + Math.floor((seed / 0x80000000) * (b - a + 1));
    };
    for (let run = 0; run < 400; run++) {
      const start = int(2, 28);
      const months = monthsBetween('2026-12', '2027-12');
      let rule = int(0, 1) ? fix('Miete', 100, { dueDay: int(1, 31) }) : movePayday(salary(100), 1, start);
      const log: string[] = [];
      for (let i = 0; i < 6; i++) {
        const p = months[int(0, 8)]!;
        const before = months.map((m) => occurrenceIn(rule, m, start)?.date);
        const m = dueMonth(rule, p, start);
        if (m < firstMonth(rule)) continue;
        const dueDay = int(1, 31);
        log.push(`${p} → ${dueDay}`);
        rule = changeInPeriod(rule, m, start, { dueDay });
        const after = months.map((x) => postenOfMonth(from(data([rule]), start), x, '2027-03-20').map((q) => q.date));
        const at = months.indexOf(p);
        const ok = isRecord(rule) && versionFor(rule, m).dueDay === dueDay
          && after.every((l, j) => l.length === (before[j] ? 1 : 0) && (j >= at || l[0] === before[j]));
        if (!ok) throw new Error(`Beginn ${start}: ${log.join(', ')}`);
      }
    }
  });
});

describe('Zusammenführen: Gehalt je Zeitraum genau einmal', () => {
  const at = (monthStart: number) => ({ ...data([]).settings, monthStart });
  const incomes = (r: Rule) => ['2027-02', '2027-03', '2027-04'].map((m) => figures(postenOfMonth(data([r]), m, '2027-03-20')).income);
  const merged = (mine: Rule, theirs: Rule) => mergeRecords([at(1), mine], [at(26), theirs]).put.find((r) => r.type === 'rule') ?? mine;
  const moved = movePayday(salary(260000, '2027-03'), 1, 26);
  it('älteres Backup mit anderem Beginn bleibt lesbar', () => {
    const mine = { ...setSalaryFrom(salary(250000, '2027-03'), '2027-03', 250000, 15), updatedAt: 9 };
    const result = merged(mine, moved);
    expect(isRecord(result)).toBe(true);
    expect(incomes(result)).toEqual([0, 250000, 250000]);
  });
  it('neueres Backup verschiebt das Gehalt nicht', () => {
    const mine = setSalaryFrom(salary(250000, '2027-03'), '2027-03', 250000, 15);
    expect(incomes(merged(mine, { ...moved, updatedAt: 9 }))).toEqual([0, 260000, 260000]);
  });
  it('neues Gehalt im verschobenen Zeitraum', () => {
    expect(newSalary('2027-03', 1, 26, 26)).toMatchObject({ start: '2027-02-01', versions: [{ from: '2027-03', shift: -1 }] });
  });
});

describe('Beginn umstellen, nachdem ein Fälligkeitstag geändert wurde', () => {
  const months = monthsBetween('2026-12', '2027-12');
  const perPeriod = (rule: Rule, start: number) => months.map((m) => postenOfMonth(from(data([rule]), start), m, '2027-03-21').map((p) => p.amount));

  it('jeder Monat behält sein Gehalt und seine Miete', () => {
    const pay = changeInPeriod(on(salary(250000), 15), '2027-03', 1, { dueDay: 26 });
    const early = changeInPeriod(fix('Miete', 80000), '2027-03', 1, { dueDay: 26 });
    const twice = changeInPeriod(changeInPeriod(fix('Miete', 80000), '2027-01', 1, { dueDay: 28 }), '2027-03', 1, { dueDay: 3 });
    for (const rule of [pay, early, twice]) {
      const moved = changeStart(rule, 1, 26);
      expect(perPeriod(moved, 26)).toEqual(perPeriod(rule, 1));
      expect(isRecord(moved)).toBe(true);
      expect(changeStart(moved, 26, 1)).toEqual(rule);
    }
    expect(occurrenceIn(changeStart(pay, 1, 26), '2027-03', 26)?.date).toBe('2027-02-26');
  });
  it('ohne geänderten Tag bleibt jedes Datum, wie es ist', () => {
    for (const day of [1, 15, 26, 31]) {
      const rule = fix('Miete', 100, { dueDay: day });
      expect(changeStart(rule, 1, 26)).toBe(rule);
    }
  });
  it('Zufall: nie eine Zahlung doppelt oder ausgefallen, auch über mehrere Umstellungen, mit Beginn und Ende', () => {
    let seed = 7;
    const int = (a: number, b: number) => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return a + Math.floor((seed / 4294967296) * (b - a + 1));
    };
    for (let n = 0; n < 1500; n++) {
      const day = String(int(1, 28)).padStart(2, '0');
      let start = int(1, 28);
      let rule = fix('Miete', 100, { dueDay: int(1, 31), start: `2027-0${int(1, 3)}-${day}`, ...(int(0, 1) ? { end: `2027-1${int(0, 1)}-${String(int(1, 30))}`.replace(/-(\d)$/, '-0$1') } : {}) });
      for (let i = 0; i < 3; i++) {
        rule = changeInPeriod(rule, dueMonth(rule, `2027-0${int(3, 9)}`, start), start, { dueDay: int(1, 31), amount: int(1, 999) });
        const next = int(1, 28);
        const moved = changeStart(rule, start, next);
        const count = (r: Rule, s: number) => postenBetween(from(data([r]), s), '2025-01-01', '2029-12-31', '2027-03-21').map((p) => p.amount).slice(0, r.end ? undefined : 15);
        const list = perPeriod(moved, next);
        const text = JSON.stringify([start, next, rule, moved]);
        if (!isRecord(moved)) throw new Error(`nicht lesbar ${text}`);
        if (JSON.stringify(count(moved, next)) !== JSON.stringify(count(rule, start))) throw new Error(`andere Zahlungen ${text}`);
        // Zwischen erster und letzter Zahlung hat jeder Zeitraum genau eine.
        const used = list.map((l) => l.length);
        const inner = used.slice(used.findIndex((x) => x > 0), used.findLastIndex((x) => x > 0) + 1);
        if (inner.some((x) => x !== 1)) throw new Error(`doppelt oder ausgefallen ${used} ${text}`);
        rule = moved;
        start = next;
      }
    }
  });
  it('Zusammenführen: Fixkosten von einem Gerät mit anderem Beginn zählen je Monat einmal', () => {
    const mine = data([fix('Miete', 80000)]);
    const theirs = changeInPeriod(fitRule(mine.rules[0]!, 26), '2027-03', 26, { dueDay: 28 });
    const other = { ...from(mine, 26).settings, updatedAt: 9 };
    const { put } = mergeRecords([mine.settings, ...mine.rules], [other, { ...theirs, updatedAt: 9 }]);
    expect(perPeriod(fitRule(put[0] as Rule, 1), 1).slice(1)).toEqual(months.slice(1).map(() => [80000]));
    // Umgekehrt, und beim zweiten Mal gibt es nichts mehr zu tun.
    expect(mergeRecords([mine.settings, ...put], [other, { ...theirs, updatedAt: 9 }]).put).toEqual([]);
    const back = mergeRecords([other, { ...theirs, updatedAt: 9 }], [mine.settings, { ...fix('Miete', 1), id: theirs.id, updatedAt: 1 }]);
    expect(back.put).toEqual([]);
  });
  it('gleiche Fixkosten werden auch bei verschiedenem Beginn erkannt', () => {
    const mine = data([changeInPeriod(fix('Miete', 80000), '2027-03', 1, { dueDay: 26 })]);
    const twin = { ...fitRule(mine.rules[0]!, 26), id: '20000000-0000-4000-8000-000000000001' };
    expect(isRecord(twin)).toBe(true);
    expect(isRecord({ ...twin, monthStart: 29 })).toBe(false);
    expect(mergeRecords([mine.settings, ...mine.rules], [from(mine, 26).settings, twin]).put).toEqual([]);
  });
  it('zurück auf dem Ausgangstag gilt genau die gespeicherte Regel, egal wie umgestellt wurde', () => {
    const rule = changeOnly(changeInPeriod(fix('Miete', 80000), '2027-03', 1, { dueDay: 28 }), '2027-04', 5000);
    for (const start of [26, 10, 15, 16]) expect(perPeriod(fitRule(rule, start), start)).toEqual(perPeriod(rule, 1));
    expect(fitRule(rule, 1)).toBe(rule);
  });
});

describe('Budgets beim Umstellen des Beginns', () => {
  const food = data([]).categories.find((c) => c.name === 'Lebensmittel')!;
  it('das Budget gilt im laufenden Zeitraum weiter, frühere bleiben ohne', () => {
    for (let start = 1; start <= 28; start++) for (const today of ['2027-03-05', '2027-03-28', '2027-12-31', '2028-02-29']) {
      const c = setBudget(food, today, 30000);
      expect(isRecord(c)).toBe(true);
      expect(budgetFor(c, periodOf(today, start), start)).toBe(30000);
      expect(budgetFor(c, addMonths(periodOf(today, start), -1), start)).toBeNull();
    }
  });
  it('mehrere Änderungen: im Zeitraum gilt die letzte', () => {
    const c = setBudget(setBudget(food, '2027-03-05', 30000), '2027-03-12', 20000);
    expect(['2027-02', '2027-03'].map((m) => budgetFor(c, m))).toEqual([null, 20000]);
    expect(['2027-01', '2027-02', '2027-03'].map((m) => budgetFor(c, m, 10))).toEqual([null, 30000, 20000]);
  });
});
