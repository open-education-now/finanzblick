import { describe, expect, it } from 'vitest';
import { budgetFor, budgetsOf, setBudget } from '../src/domain/budget.ts';
import { mergeRecords } from '../src/domain/merge.ts';
import { figures, postenOfMonth } from '../src/domain/posten.ts';
import { changeFrom, occurrence } from '../src/domain/rules.ts';
import type { BudgetFrom, Category, Entry } from '../src/domain/types.ts';
import { isRecord } from '../src/domain/validate.ts';
import { buy, cat, data, fix, salary, uuid } from './helpers.ts';

const TODAY = '2027-03-20';
const b = (from: string, amount: number | null): BudgetFrom => ({ from, amount });
const base = (name: string): Category => data([]).categories.find((c) => c.id === cat(name))!;
const refund: Entry = { ...buy(1500, '2027-03-18'), kind: 'einnahme', categoryId: null };

// Zahlenbeispiel der Finanzfachkraft, verbindliche Referenz für Budgets.
const example = data(
  [
    salary(250000), fix('Miete', 150000),
    fix('Versicherung', 6000, { category: 'Auto', dueDay: 31 }),
    fix('Steuer', 14400, { category: 'Auto', interval: 12, anchor: '2027-03', dueDay: 10 }),
  ],
  [
    buy(25000, '2027-01-15'), buy(18050, '2027-02-06'), buy(11950, '2027-02-28'), buy(7001, '2027-02-10', 'Auto'), buy(5001, '2027-02-14', 'Freizeit'),
    buy(4000, '2027-03-01'), buy(18999, '2027-03-13'), buy(1001, '2027-03-27'), buy(4500, '2027-03-05', 'Auto'), buy(3000, '2027-03-12', 'Freizeit'),
    buy(45000, '2027-03-15', 'Reisen'), refund, buy(2500, '2027-04-02'),
  ],
);
const lists: Record<string, BudgetFrom[]> = {
  Lebensmittel: [b('2027-02', 30000), b('2027-03', 32000)], Auto: [b('2027-02', 20000)], Freizeit: [b('2027-02', 5000), b('2027-03', null)],
};
const withBudgets = { ...example, categories: example.categories.map((c) => (lists[c.name] ? { ...c, budgets: lists[c.name] } : c)) };
const states = (m: string) => budgetsOf(withBudgets, m, postenOfMonth(withBudgets, m, TODAY));
const table = (m: string) => Object.fromEntries(states(m).map((s) => [s.category.name, [s.budget, s.used, s.rest]]));

describe('Budgets rechnen', () => {
  it('Zahlenbeispiel über vier Monate', () => {
    expect(table('2027-01')).toEqual({});
    expect(table('2027-02')).toEqual({ Lebensmittel: [30000, 30000, 0], Auto: [20000, 13001, 6999], Freizeit: [5000, 5001, -1] });
    expect(table('2027-03')).toEqual({ Lebensmittel: [32000, 24000, 8000], Auto: [20000, 10500, 9500] });
    expect(table('2027-04')).toEqual({ Lebensmittel: [32000, 2500, 29500], Auto: [20000, 6000, 14000] });
  });
  it('nennt Fixkosten und davon noch offene', () => {
    expect(states('2027-03').find((s) => s.category.name === 'Auto')).toMatchObject({ fixed: 6000, open: 6000, excluded: 14400 });
  });
  it('der Schalter an den Fixkosten entscheidet, ohne Wahl zählt nur Monatliches', () => {
    const auto = (interval: 1 | 12, inBudget?: boolean) => {
      const rule = fix('Steuer', 14400, { category: 'Auto', interval, anchor: '2027-03', dueDay: 10 });
      rule.versions = rule.versions.map((v) => (inBudget === undefined ? v : { ...v, inBudget }));
      expect(isRecord(rule)).toBe(true);
      const d = { ...data([rule]), categories: withBudgets.categories };
      const s = budgetsOf(d, '2027-03', postenOfMonth(d, '2027-03', TODAY)).find((x) => x.category.name === 'Auto');
      return [s?.used, s?.excluded];
    };
    expect([auto(1), auto(1, false), auto(12), auto(12, true)]).toEqual([[14400, 0], [0, 14400], [0, 14400], [14400, 0]]);
  });
  it('den Schalter umzulegen ändert frühere Monate nicht', () => {
    const rule = changeFrom(fix('Miete', 1000), '2027-03', { inBudget: false });
    expect(['2027-02', '2027-03', '2027-04'].map((m) => occurrence(rule, m)?.inBudget)).toEqual([true, false, false]);
    expect(isRecord({ ...rule, versions: [{ ...rule.versions[0], inBudget: 'ja' }] })).toBe(false);
  });
  it('Überschrittenes steht vorn', () => {
    expect(states('2027-02').map((s) => s.category.name)).toEqual(['Freizeit', 'Lebensmittel', 'Auto']);
  });
  it('„Noch übrig“ ändert sich durch Budgets nicht', () => {
    for (const [m, left] of [['2027-01', 69000], ['2027-02', 51998], ['2027-03', 4600], ['2027-04', 91500]] as const) {
      expect(figures(postenOfMonth(withBudgets, m, TODAY)).left).toBe(left);
      expect(figures(postenOfMonth(example, m, TODAY)).left).toBe(left);
    }
  });
});

describe('Budgets ändern', () => {
  it('gilt ab dem Monat, frühere bleiben, die zweite Änderung ersetzt die erste', () => {
    let c = setBudget(base('Lebensmittel'), '2027-02', 30000);
    c = setBudget(setBudget(c, '2027-03', 40000), '2027-03', 32000);
    expect(c.budgets).toEqual([b('2027-02', 30000), b('2027-03', 32000)]);
    expect(['2027-01', '2027-02', '2027-03', '2028-01'].map((m) => budgetFor(c, m))).toEqual([null, 30000, 32000, 32000]);
    expect(setBudget(c, '2027-04', null).budgets?.at(-1)).toEqual(b('2027-04', null));
  });
  it('hält auch einen bestätigten Betrag und ein Ende ohne Vorgeschichte fest', () => {
    const c = setBudget(base('Lebensmittel'), '2027-03', 100);
    expect(setBudget(c, '2027-04', 100).budgets).toEqual([b('2027-03', 100), b('2027-04', 100)]);
    expect(setBudget(base('Lebensmittel'), '2027-03', null).budgets).toEqual([b('2027-03', null)]);
  });
  it('Prüfung lehnt defekte Budgets ab', () => {
    const c = base('Auto');
    const ok = (budgets: unknown) => isRecord({ ...c, budgets });
    expect(isRecord(c)).toBe(true);
    expect(ok([b('2027-01', 1), b('2027-02', null)])).toBe(true);
    for (const bad of [[], null, [b('2027-13', 1)], [b('2027-01', 0)], [b('2027-01', -5)], [b('2027-01', 1.5)], [b('2027-02', 1), b('2027-01', 1)], [b('2027-02', 1), b('2027-02', 2)], [{}], 'x']) {
      expect(ok(bad), JSON.stringify(bad)).toBe(false);
    }
  });
});

describe('Budgets zusammenführen', () => {
  const old: Category = { ...base('Auto'), updatedAt: 5, budgets: [b('2027-01', 25000), b('2027-03', 28000)] };
  const merged = [b('2027-01', 25000), b('2027-03', 32000)];
  it('vereinigt Verläufe, der neuere Stand gewinnt, zweimal ändert nichts', () => {
    const mine: Category = { ...base('Auto'), updatedAt: 9, name: 'Wagen', budgets: [b('2027-03', 32000)] };
    for (const [local, incoming] of [[mine, old], [old, mine]] as const) {
      const { put, updated } = mergeRecords([local], [incoming]);
      expect(put).toEqual([{ ...mine, budgets: merged }]);
      expect(updated).toBe(1);
      expect(mergeRecords(put, [incoming]).put).toEqual([]);
    }
  });
  it('ein älteres Backup bringt Zurückgesetztes und Archiviertes nicht zurück', () => {
    const food: Category = { ...base('Lebensmittel'), updatedAt: 5, budgets: [b('2027-02', 30000), b('2027-03', 32000)] };
    const car: Category = { ...base('Auto'), updatedAt: 5, budgets: [b('2027-03', 7000)] };
    const now = [{ ...setBudget(food, '2027-03', 30000), updatedAt: 9 }, { ...setBudget(car, '2027-03', null), archived: true, updatedAt: 9 }];
    expect(now.every(isRecord)).toBe(true);
    expect(now.map((c) => budgetFor(c, '2027-03'))).toEqual([30000, null]);
    expect(mergeRecords(now, [food, car]).put).toEqual([]);
  });
  it('hier archiviert, nie ein Budget gehabt: das laufende Budget aus dem Backup bleibt beendet', () => {
    const mine: Category = { ...setBudget(base('Auto'), '2027-03', null), archived: true, updatedAt: 9 };
    const car: Category = { ...base('Auto'), updatedAt: 5, budgets: [b('2027-02', 7000)] };
    const { put } = mergeRecords([mine], [car]);
    expect(['2027-02', '2027-03'].map((m) => budgetFor(put[0] as Category, m))).toEqual([7000, null]);
  });
  it('ein frisch eingerichtetes Gerät verliert keine Budgets', () => {
    const fresh: Category = { ...base('Auto'), updatedAt: 99 };
    expect(mergeRecords([fresh], [old]).put).toEqual([{ ...fresh, budgets: old.budgets }]);
  });
  it('gleicher Name mit anderer Kennung: eigene Kategorie bleibt, Budget kommt dazu', () => {
    const mine: Category = { ...base('Auto'), id: uuid(), updatedAt: 9, color: 'rot' };
    const { put, added } = mergeRecords([mine], [old]);
    expect(put).toEqual([{ ...mine, budgets: old.budgets }]);
    expect(added).toBe(0);
    expect(mergeRecords(put, [old]).put).toEqual([]);
  });
  it('kennt das Backup beide Kategorien, bleiben sie getrennt, mit je eigenem Budget', () => {
    const mine: Category = { ...base('Auto'), updatedAt: 1 };
    const twin: Category = { ...mine, id: uuid(), updatedAt: 3, budgets: [b('2027-02', 100)] };
    const renamed: Category = { ...old, name: 'Wagen' };
    const { put } = mergeRecords([mine], [renamed, twin]);
    expect(put).toEqual([renamed, twin]);
    expect(mergeRecords(put, [renamed, twin]).put).toEqual([]);
  });
  it('ohne Budgets bleibt alles beim Alten', () => {
    expect(mergeRecords([base('Auto')], [base('Auto')]).put).toEqual([]);
  });
});
