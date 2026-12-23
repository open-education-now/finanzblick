import { describe, expect, it } from 'vitest';
import { CATALOG, CATEGORY_HINTS, createCategories, defaultCategories, MISC, type Template } from '../src/domain/defaults.ts';
import { mergeRecords } from '../src/domain/merge.ts';
import { isRecord } from '../src/domain/validate.ts';

const all = CATALOG.flatMap(([, list]) => list);
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

describe('Startkategorien', () => {
  it('Vorauswahl ist neutral und enthält immer „Sonstiges“', () => {
    const names = defaultCategories(1).map((c) => c.name);
    expect(names).toEqual(['Miete', 'Strom', 'Internet', 'GEZ', 'Verträge', 'Lebensmittel', 'Freizeit', 'Sonstiges']);
    expect(createCategories(new Set(), [], 1).map((c) => c.name)).toEqual(['Sonstiges']);
  });

  it('Kennungen der ersten Fassung behalten ihre Bedeutung', () => {
    const first: Record<number, string> = { 1: 'Miete', 2: 'Strom', 3: 'Internet', 4: 'GEZ', 5: 'Verträge', 7: 'Lebensmittel', 9: 'Auto', 10: 'Motorrad', 11: 'Sonstiges' };
    for (const [n, name] of Object.entries(first)) expect([...all, MISC].find((t) => t.id === id(Number(n)))?.name).toBe(name);
    // Yoga und Wimpern stecken noch in vorhandenen Daten: nie neu vergeben.
    for (const n of [6, 8]) expect(all.some((t) => t.id === id(n))).toBe(false);
    expect(CATEGORY_HINTS[id(6)]).toContain('Mitgliedschaft');
  });

  it('Kennungen und Namen sind eindeutig, alle Datensätze gültig', () => {
    const list = createCategories(new Set(all.map((t) => t.id)), [], 1);
    expect(new Set(list.map((c) => c.id)).size).toBe(all.length + 1);
    expect(new Set(list.map((c) => c.name)).size).toBe(all.length + 1);
    expect(list.every(isRecord)).toBe(true);
  });

  it('bis zwölf Kategorien haben jede eine eigene Farbe, eigene stehen vor „Sonstiges“', () => {
    const own: Template = { id: crypto.randomUUID(), name: 'Garten', icon: 'wallet', preset: 'variabel', interval: 1 };
    const list = createCategories(new Set([...all.slice(-11).map((t) => t.id), own.id]), [own], 1);
    expect(new Set(list.map((c) => c.color)).size).toBe(13);
    expect(list.slice(-2).map((c) => c.name)).toEqual(['Garten', 'Sonstiges']);
    expect(list.map((c) => c.order)).toEqual(list.map((_, i) => i));
  });

  it('ein altes Backup bringt seine eigenen Kategorien mit', () => {
    const yoga = { ...defaultCategories(1)[0]!, id: id(6), name: 'Yoga', icon: 'flower' };
    expect(mergeRecords(defaultCategories(2), [yoga]).put).toEqual([yoga]);
  });
});
