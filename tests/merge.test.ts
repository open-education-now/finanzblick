import { describe, expect, it } from 'vitest';
import { mergeRecords } from '../src/domain/merge.ts';
import type { Category, Entry, Rec, Rule } from '../src/domain/types.ts';
import { isRecord } from '../src/domain/validate.ts';
import { buy, cat, data, fix, uuid } from './helpers.ts';

const b = (from: string, amount: number | null) => ({ from, amount });
const base = (name: string): Category => data([]).categories.find((c) => c.id === cat(name))!;
const apply = (local: Rec[], put: Rec[]) => [...new Map([...local, ...put].map((r) => [r.id, r])).values()];
const get = <T extends Rec>(list: Rec[], r: T) => list.find((x) => x.id === r.id) as T;
const names = (l: Rec[]) => l.flatMap((r) => (r.type === 'category' ? [r.name] : [])).sort();
/** Führt zusammen und prüft gleich, dass die Wiederholung nichts ändert. */
const merge = (local: Rec[], incoming: Rec[]) => {
  const { put } = mergeRecords(local, incoming);
  const out = apply(local, put);
  expect(mergeRecords(out, incoming).put).toEqual([]);
  return out;
};

describe('umbenannt und alten Namen neu vergeben', () => {
  const sport: Category = { ...base('Freizeit'), name: 'Sport', icon: 'sport', updatedAt: 10, budgets: [b('2027-01', 5000)] };
  const neueFreizeit: Category = { ...base('Freizeit'), id: uuid(), createdAt: 11, updatedAt: 11, budgets: [b('2027-01', 9000)] };
  const e1: Entry = { ...buy(100, '2027-01-02'), categoryId: sport.id };
  const e2: Entry = { ...buy(200, '2027-01-03'), categoryId: neueFreizeit.id };
  const rule: Rule = { ...fix('Verein', 300, { category: 'Sport' }), versions: [
    { ...fix('Verein', 300, { category: 'Sport' }).versions[0]!, categoryId: sport.id },
    { ...fix('Verein', 300, { category: 'Sport' }).versions[0]!, from: '2027-02', categoryId: neueFreizeit.id }] };
  const a = [sport, neueFreizeit, e1, e2, rule];

  it.each([1, 99])('frisches Gerät, eingerichtet zum Zeitpunkt %i', (t) => {
    const fresh = [{ ...base('Freizeit'), createdAt: t, updatedAt: t }, base('Miete')];
    for (const out of [merge(fresh, a), merge(a, fresh)]) {
      expect(names(out)).toEqual(['Freizeit', 'Miete', 'Sport']);
      expect(get(out, sport)).toMatchObject({ name: 'Sport', icon: 'sport', budgets: sport.budgets });
      expect(get(out, neueFreizeit)).toEqual(neueFreizeit);
      expect([get(out, e1), get(out, e2), get(out, rule)]).toEqual([e1, e2, rule]);
      expect(out.every(isRecord)).toBe(true);
    }
  });
  it('archivierte Kategorie bleibt archiviert und getrennt', () => {
    const fresh = [{ ...base('Freizeit'), archived: true, updatedAt: 99 }];
    const out = merge(fresh, a);
    expect(get(out, sport)).toMatchObject({ name: 'Sport', archived: true });
    expect(get(out, neueFreizeit).archived).toBe(false);
  });
  it('der neue Name gehört auf dem anderen Gerät schon einer anderen Kategorie: die Umbenennung bleibt', () => {
    const own = [{ ...base('Freizeit'), createdAt: 9, updatedAt: 9 }, { ...base('Freizeit'), id: uuid(), name: 'Sport', createdAt: 9, updatedAt: 9 }];
    for (const incoming of [a, [sport]]) {
      for (const out of [merge(own, incoming), merge(incoming, own)]) {
        expect(get(out, sport)).toMatchObject({ name: 'Sport', icon: 'sport', budgets: sport.budgets });
        expect(names(out).filter((n) => n === 'Sport')).toHaveLength(2);
      }
      // Gleichnamige werden bei jedem Mal gemeldet, nicht nur beim ersten.
      expect(mergeRecords(merge(own, incoming), incoming).similar).toEqual(['Sport']);
    }
  });
  it('unabhängig angelegte gleichnamige werden weiter vereint, jede nur einmal', () => {
    const mine: Category = { ...base('Auto'), id: uuid(), name: 'Garten' };
    const x: Category = { ...mine, id: uuid(), name: ' garten' };
    const y: Category = { ...mine, id: uuid(), name: 'GARTEN' };
    const ex = { ...e1, id: uuid(), categoryId: x.id }, ey = { ...e1, id: uuid(), categoryId: y.id };
    const out = merge([mine], [x, y, ex, ey]);
    expect([get(out, ex).categoryId, get(out, ey).categoryId]).toEqual([mine.id, y.id]);
  });
  it('zwei gleiche Fixkosten einer Quelle bleiben zwei', () => {
    const r1 = { ...rule, versions: [rule.versions[0]!] }, r2 = { ...r1, id: uuid() };
    expect(merge([sport, r1], [sport, r1, r2]).filter((r) => r.type === 'rule')).toHaveLength(2);
    expect(merge([sport, { ...r1, id: uuid() }], [sport, r1, r2]).filter((r) => r.type === 'rule')).toHaveLength(2);
  });
});
