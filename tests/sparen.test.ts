import { describe, expect, it } from 'vitest';
import { savingsToPots } from '../src/data/savings-v2.ts';
import { createCsv } from '../src/data/csv.ts';
import { defaultSettings } from '../src/domain/defaults.ts';
import { mergeRecords } from '../src/domain/merge.ts';
import { applyFilter, figures, NO_FILTER, postenOfMonth, slicesOf } from '../src/domain/posten.ts';
import { changeFrom, changeOnly, endBefore, fitRule, skipMonth } from '../src/domain/rules.ts';
import { balanceOn, closePot, monthlyNeeded, potState, withdrawable } from '../src/domain/savings.ts';
import type { AppData, Category, Entry, Pot, Rec, Rule } from '../src/domain/types.ts';
import { isRecord } from '../src/domain/validate.ts';
import { buy, cat, data, fix, salary, uuid } from './helpers.ts';

const pot = (p: Partial<Pot> = {}): Pot => ({
  type: 'pot', id: uuid(), name: 'Urlaub', color: 'gruen', icon: 'plane', goal: null, until: null, opening: 0, closed: false, createdAt: 1, updatedAt: 1, ...p,
});
const rate = (p: Pot, amount: number, opts: Parameters<typeof fix>[2] = {}): Rule => {
  const r = fix(p.name, amount, { ...opts, category: 'Miete' });
  return { ...r, potId: p.id, versions: r.versions.map((v) => ({ ...v, categoryId: null })) };
};
const move = (p: Pot, amount: number, date: string): Entry =>
  ({ type: 'entry', id: uuid(), kind: amount < 0 ? 'einnahme' : 'ausgabe', amount: Math.abs(amount), date, categoryId: null, note: '', potId: p.id, createdAt: 1, updatedAt: 1 });
const apply = (d: AppData, c: { put: Rec[]; del: string[] }): AppData => {
  const all = new Map<string, Rec>([...d.entries, ...d.rules, ...d.pots].map((r) => [r.id, r]));
  for (const r of c.put) all.set(r.id, r);
  for (const id of c.del) all.delete(id);
  const list = [...all.values()];
  return { ...d, entries: list.filter((r) => r.type === 'entry'), rules: list.filter((r) => r.type === 'rule'), pots: list.filter((r) => r.type === 'pot') };
};

describe('Referenz der Finanzfachkraft', () => {
  const p = pot({ opening: 50000 });
  const ref = data(
    [salary(250000, '2026-01'), fix('Miete', 80000, { start: '2026-01-01' }), rate(p, 10000, { start: '2026-01-01', dueDay: 15 })],
    [buy(30000, '2026-01-10'), buy(32550, '2026-02-05'), move(p, 5000, '2026-02-08'), buy(28000, '2026-03-06'), move(p, -40000, '2026-03-20'), buy(45000, '2026-03-20')],
    [p],
  );
  it.each([
    ['2026-01', 30000, 10000, 130000, 60000],
    ['2026-02', 32550, 15000, 122450, 75000],
    ['2026-03', 73000, -30000, 127000, 45000],
  ])('%s', (m, variable, saved, left, balance) => {
    expect(figures(postenOfMonth(ref, m, '2026-03-31'))).toEqual({ income: 250000, fixed: 80000, variable, expenses: 80000 + variable, saved, left });
    expect(balanceOn(ref, p, `${m}-31`)).toBe(balance);
  });
  it('am 10. Februar ist die Rate schon eingeplant, aber noch nicht im Topf', () => {
    expect(figures(postenOfMonth(ref, '2026-02', '2026-02-10')).left).toBe(122450);
    expect(balanceOn(ref, p, '2026-02-10')).toBe(65000);
    expect(balanceOn(ref, p, '2026-02-15')).toBe(75000);
  });
  it('Auflösen am 10. Februar', () => {
    const march = ref.entries.filter((e) => e.date > '2026-02-28').map((e) => e.id);
    const d = { ...ref, entries: ref.entries.filter((e) => !march.includes(e.id)) };
    const closed = apply(d, closePot(d, p, '2026-02-10', { id: uuid(), createdAt: 2 }));
    expect(figures(postenOfMonth(closed, '2026-02', '2026-02-10'))).toMatchObject({ saved: -60000, left: 197450 });
    expect(figures(postenOfMonth(closed, '2026-01', '2026-02-10')).left).toBe(130000);
    expect(figures(postenOfMonth(closed, '2026-03', '2026-02-10')).saved).toBe(0);
    expect(balanceOn(closed, closed.pots[0]!, '2026-12-31')).toBe(0);
    expect([...closed.entries, ...closed.rules, ...closed.pots].every(isRecord)).toBe(true);
  });
  it('Sparen taucht weder im Kreisdiagramm noch bei Fix, Variabel oder Kategorien auf', () => {
    const posten = postenOfMonth(ref, '2026-02', '2026-02-28');
    expect(slicesOf(posten, ref.categories).reduce((s, x) => s + x.amount, 0)).toBe(112550);
    for (const art of ['fix', 'variabel'] as const) expect(applyFilter(posten, { ...NO_FILTER, art }).some((x) => x.kind === 'sparen')).toBe(false);
  });
  it('die Summe der CSV-Datei ist die Summe von „Noch übrig“', () => {
    const rows = createCsv(ref, '2026-03-31').trim().split('\r\n').slice(1).map((l) => l.split(';'));
    expect(rows.reduce((s, r) => s + Math.round(Number(r[5]!.replace(',', '.')) * 100), 0)).toBe(379450);
    expect(rows.filter((r) => r[1] === 'Entnahme')).toEqual([['20.03.2026', 'Entnahme', 'variabel', 'Urlaub', '', '400,00', 'gebucht']]);
  });
});

it('Auflösen setzt einen negativen Stand auf 0, ohne zu buchen', () => {
  const p = pot({ opening: -2000 });
  const closed = apply(data([], [], [p]), closePot(data([], [], [p]), p, '2027-03-20', { id: uuid(), createdAt: 2 }));
  expect(balanceOn(closed, closed.pots[0]!, '2027-03-20')).toBe(0);
  expect(closed.entries).toHaveLength(0);
});

describe('Entnahme', () => {
  it('geht höchstens bis zum niedrigsten Stand seit diesem Tag', () => {
    const p = pot({ opening: 10000 });
    const out = move(p, -20000, '2027-03-12');
    const d = data([], [move(p, 50000, '2027-03-10'), out], [p]);
    expect(withdrawable(d, p, '2027-03-05', '2027-03-20')).toBe(10000);
    expect(withdrawable(d, p, '2027-03-11', '2027-03-20')).toBe(40000);
    expect(withdrawable(d, p, '2027-03-20', '2027-03-20', out.id)).toBe(60000);
  });
});

describe('Ziel', () => {
  const goal = { goal: 150000, until: '2027-08-31' };
  it('1.500 € von Januar bis August sind 187,50 € im Monat', () => {
    expect(monthlyNeeded(150000, '2027-01-10', '2027-08-31', 10)).toBe(18750);
    expect(monthlyNeeded(150000, '2027-01-10', '2027-08-31', 9)).toBe(Math.ceil(150000 / 7));
    expect(monthlyNeeded(100, '2027-01-10', '2027-01-20', 25)).toBeNull();
    expect(monthlyNeeded(100, '2027-01-10', '2026-01-20', 5)).toBeNull();
  });
  it('zählt die heutige Rate nicht doppelt und rechnet mit echten Terminen', () => {
    const p = pot(goal);
    const s = potState(data([rate(p, 18750, { dueDay: 10 })], [], [p]), p, '2027-01-10');
    expect(s).toMatchObject({ balance: 18750, missing: 131250, gap: 0, needed: null, reachedOn: '2027-08-10' });
    const skipped = potState(data([skipMonth(rate(p, 18750, { dueDay: 10 }), '2027-04')], [], [p]), p, '2027-01-10');
    expect(skipped).toMatchObject({ gap: 18750, needed: 21875, reachedOn: '2027-09-10' });
  });
  it('erreicht, abgelaufen und ohne Ziel', () => {
    const p = pot({ ...goal, opening: 150000 });
    expect(potState(data([rate(p, 100)], [], [p]), p, '2027-01-10')).toMatchObject({ reached: true, missing: 0 });
    const q = pot(goal);
    expect(potState(data([], [], [q]), q, '2028-01-01')).toMatchObject({ gap: 150000, needed: null, reachedOn: null });
    expect(potState(data([], [], [pot()]), pot(), '2028-01-01')).toMatchObject({ reached: false, missing: 0 });
  });
});

describe('Umwandlung von „Sparen“', () => {
  const OLD = '00000000-0000-4000-8000-000000000018';
  const category = (over: Partial<Category> = {}): Category => ({
    type: 'category', id: OLD, name: 'Sparen', color: 'blau', icon: 'piggy', preset: 'fix', presetInterval: 1, order: 5, archived: false,
    createdAt: 1, updatedAt: 9, budgets: [{ from: '2027-01', amount: 100 }], ...over,
  });
  const saving = (name: string, amount: number, opts = {}): Rule => {
    const r = fix('Miete', amount, opts);
    return { ...r, name, versions: r.versions.map((v) => ({ ...v, categoryId: OLD })) };
  };
  const toData = (records: unknown[]): AppData => {
    const all = records as Rec[];
    return {
      categories: all.filter((r) => r.type === 'category'), entries: all.filter((r) => r.type === 'entry'), rules: all.filter((r) => r.type === 'rule'),
      pots: all.filter((r) => r.type === 'pot'), settings: defaultSettings(1),
    };
  };
  const base = data([salary(250000), fix('Miete', 80000)]);
  const months = Array.from({ length: 18 }, (_, i) => `${2027 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`);
  const check = (extra: Rec[], c = category()) => {
    const before: Rec[] = [...base.categories, c, ...base.rules, ...extra];
    const after = savingsToPots(before);
    expect(after.every(isRecord)).toBe(true);
    expect(new Set((after as Rec[]).map((r) => r.id)).size).toBe(after.length);
    for (const start of [1, 20]) {
      const left = (r: unknown[]) => {
        const d = toData(r);
        const fitted = { ...d, rules: d.rules.map((x) => fitRule(x, start)), settings: { ...d.settings, monthStart: start } };
        return months.map((m) => figures(postenOfMonth(fitted, m, '2027-06-15')).left);
      };
      expect(left(after)).toEqual(left(before));
    }
    expect(savingsToPots(after)).toEqual(after);
    return toData(after);
  };

  it('Rate und Einzelbuchung landen im Topf, die Kategorie verschwindet', () => {
    const d = check([saving('Sparen', 10000), { ...buy(5000, '2027-02-03'), categoryId: OLD }]);
    expect(d.pots).toHaveLength(1);
    expect(d.pots[0]).toMatchObject({ name: 'Sparen', color: 'blau' });
    expect(balanceOn(d, d.pots[0]!, '2027-03-31')).toBe(35000);
    expect(d.categories.some((c) => c.id === OLD)).toBe(false);
    expect(figures(postenOfMonth(d, '2027-02', '2027-06-15'))).toMatchObject({ fixed: 80000, variable: 0, saved: 15000 });
  });
  it('eigene Namen werden eigene Töpfe, gleiche Namen ein gemeinsamer', () => {
    const d = check([saving('Urlaub', 100), endBefore(saving('Notgroschen', 200), '2027-04')!, saving('Notgroschen', 300, { start: '2027-05-01' }), saving('Sparen', 5)]);
    expect(d.pots.map((p) => p.name).sort()).toEqual(['Notgroschen', 'Sparen', 'Urlaub']);
  });
  it('teilt eine Regel, die erst später zu Sparen wurde', () => {
    const r = changeOnly(skipMonth(changeFrom(fix('Miete', 7000, { dueDay: 15 }), '2027-04', { categoryId: OLD, amount: 9000 }), '2027-02'), '2027-05', 1234);
    const d = check([{ ...r, name: 'Vertrag' }]);
    expect(d.rules.filter((x) => x.name === 'Vertrag')).toHaveLength(2);
    expect(balanceOn(d, d.pots[0]!, '2027-05-31')).toBe(9000 + 1234);
  });
  it('war sie nur früher Sparen, bleibt alles stehen und die Kategorie archiviert', () => {
    const d = check([changeFrom(saving('Vertrag', 7000), '2027-04', { categoryId: cat('Miete') })]);
    expect(d.pots).toHaveLength(0);
    expect(d.categories.find((c) => c.id === OLD)).toMatchObject({ archived: true });
  });
  it('auch eine selbst angelegte Kategorie „sparen“, aber keine umbenannte Startkategorie', () => {
    const id = uuid();
    const own = { ...saving('Auto', 100), versions: saving('Auto', 100).versions.map((v) => ({ ...v, categoryId: id })) };
    expect(check([own], category({ id, name: ' sparen ' })).pots).toHaveLength(1);
    expect(check([saving('Kredit', 100)], category({ name: 'Kredit Oma' })).pots).toHaveLength(0);
  });
  it('reicht Defektes unverändert weiter', () => {
    const broken = { type: 'rule', id: 'x', versions: null };
    expect(savingsToPots([category(), broken, null])).toEqual(expect.arrayContaining([broken, null]));
  });
  it('ein altes Backup lässt sich danach ohne Doppelungen und ohne Rückschritt zusammenführen', () => {
    const old: Rec[] = [...base.categories, category(), ...base.rules, saving('Urlaub', 100), { ...buy(5000, '2027-02-03'), categoryId: OLD }];
    const mine = (savingsToPots(old) as Rec[]).map((r) => (r.type === 'pot' ? { ...r, goal: 5000, updatedAt: 50 } : r));
    expect(mergeRecords(mine, savingsToPots(old) as Rec[])).toMatchObject({ put: [], added: 0, updated: 0, similar: [] });
  });
});
