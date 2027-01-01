import { CATALOG, createCategories, defaultSettings, SALARY_ID } from '../src/domain/defaults.ts';
import type { AppData, Entry, Interval, Pot, Rule } from '../src/domain/types.ts';

let counter = 0;
export const uuid = () => `10000000-0000-4000-8000-${String(++counter).padStart(12, '0')}`;

const categories = createCategories(new Set(CATALOG.flatMap(([, list]) => list.map((t) => t.id))), [], 1);
export const cat = (name: string): string => {
  const found = categories.find((c) => c.name === name);
  if (!found) throw new Error(name);
  return found.id;
};

export function fix(
  name: string, amount: number,
  opts: { interval?: Interval; start?: string; dueDay?: number; anchor?: string; end?: string; category?: string } = {},
): Rule {
  const { interval = 1, start = '2027-01-01', dueDay = 1, end = null, category = name } = opts;
  const from = start.slice(0, 7);
  return {
    type: 'rule', kind: 'fix', id: uuid(), name, start, end, overrides: {}, createdAt: 1, updatedAt: 1,
    versions: [{ from, amount, interval, dueDay, anchor: opts.anchor ?? from, categoryId: cat(category) }],
  };
}

export function salary(amount: number, from = '2027-01'): Rule {
  return {
    type: 'rule', kind: 'gehalt', id: SALARY_ID, name: 'Gehalt', start: `${from}-01`, end: null, overrides: {},
    createdAt: 1, updatedAt: 1,
    versions: [{ from, amount, interval: 1, dueDay: 1, anchor: from, categoryId: null }],
  };
}

export function buy(amount: number, date: string, category = 'Lebensmittel', note = ''): Entry {
  return { type: 'entry', kind: 'ausgabe', id: uuid(), amount, date, categoryId: cat(category), note, createdAt: 1, updatedAt: 1 };
}

export const data = (rules: Rule[], entries: Entry[] = [], pots: Pot[] = []): AppData => ({
  pots,
  categories, entries, rules, settings: defaultSettings(1),
});
