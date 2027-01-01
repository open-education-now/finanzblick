import { CATALOG, SALARY_ID } from './defaults.ts';
import { mergeBudgets } from './budget.ts';
import { fitRule, followsStart, movePayday, salaryByPeriod } from './rules.ts';
import { addMonths, firstDay } from './dates.ts';
import type { Category, Rec, Rule } from './types.ts';

export interface MergeResult {
  /** Nur diese Datensätze müssen geschrieben werden. */
  put: Rec[];
  added: number;
  updated: number;
  /** Fixkosten, die es mit gleichem Namen schon gibt. */
  similar: string[];
}

const norm = (s: string) => s.trim().toLocaleLowerCase('de');

/** Startnamen: Daran ist zu erkennen, welche Seite eine Startkategorie umbenannt hat. */
const START_NAMES = new Map(CATALOG.flatMap(([, list]) => list.map((t) => [t.id, norm(t.name)] as const)));

/** Schlüsselreihenfolge spielt beim Vergleich keine Rolle. */
function stable(v: unknown): string {
  return JSON.stringify(v, (_k, x: unknown) =>
    typeof x === 'object' && x !== null && !Array.isArray(x)
      ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1)))
      : x,
  );
}

/** Inhalt ohne ID und Zeitstempel. */
function content(r: Rule): string {
  return stable({ ...r, id: '', createdAt: 0, updatedAt: 0 });
}

/**
 * Das Gehalt gibt es nur einmal. Beide Verläufe werden vereinigt, damit ein neu
 * eingetragenes Gehalt die früheren Monate aus dem Backup nicht verdrängt.
 * Verglichen wird nach Zeiträumen. So bekommt jeder genau ein Gehalt, auch wenn die Zahltage verschieden sind.
 */
function mergeSalary(mine: Rule, theirs: Rule, start: number): Rule {
  const a = salaryByPeriod(fitRule(mine, start), start);
  const b = salaryByPeriod(theirs, start);
  const [older, newer] = a.updatedAt <= b.updatedAt ? [a, b] : [b, a];
  const versions = new Map([...older.versions, ...newer.versions].map((v) => [v.from, v]));
  const sorted = [...versions.values()].sort((x, y) => (x.from < y.from ? -1 : 1));
  const [first] = sorted;
  const merged: Rule = {
    ...newer,
    start: first ? firstDay(addMonths(first.from, first.shift ?? 0)) : newer.start,
    versions: sorted,
    overrides: { ...older.overrides, ...newer.overrides },
    createdAt: Math.min(a.createdAt, b.createdAt),
  };
  return stable({ ...merged, start: a.start }) === stable(a) ? mine : merged;
}

/**
 * Führt ein Backup mit dem Bestand zusammen. Gleiche Einträge entstehen nie doppelt.
 * Die Kennung hat Vorrang vor dem Namen: Was das Backup selbst unterscheidet, bleibt getrennt.
 */
export function mergeRecords(local: Rec[], incoming: Rec[]): MergeResult {
  const byId = new Map(local.map((r) => [r.id, r]));
  const incomingIds = new Set(incoming.map((r) => r.id));
  const isCategory = (r: Rec): r is Category => r.type === 'category';
  const isFix = (r: Rec): r is Rule => r.type === 'rule' && r.kind === 'fix' && r.potId === undefined;
  const localRules = local.filter(isFix);

  // Gleicher Name, andere Kennung: auf die eigene Kategorie umleiten. Nur auf solche, die das
  // Backup nicht kennt, und jede höchstens einmal. Feste Reihenfolge, damit eine Wiederholung gleich ausgeht.
  const free = local.filter(isCategory).filter((c) => !incomingIds.has(c.id))
    .sort((a, b) => Number(a.archived) - Number(b.archived) || a.createdAt - b.createdAt || (a.id < b.id ? -1 : 1));
  const redirect = new Map<string, string>();
  for (const r of incoming) {
    if (!isCategory(r) || byId.has(r.id)) continue;
    const at = free.findIndex((c) => norm(c.name) === norm(r.name));
    if (at >= 0) redirect.set(r.id, free.splice(at, 1)[0]!.id);
  }
  const mapped = <T extends string | null>(id: T) => (id === null ? id : ((redirect.get(id) ?? id) as T));
  const taken = new Set(redirect.values());
  /** Kategorien, die nur eine Seite kennt. */
  const only = {
    local: local.filter(isCategory).filter((c) => !incomingIds.has(c.id) && !taken.has(c.id)),
    incoming: incoming.filter(isCategory).filter((c) => !byId.has(c.id) && !redirect.has(c.id)),
  };

  // Der Monatsbeginn bleibt der eigene. Ein Gehalt, das im Backup am dortigen Beginn kommt, wechselt deshalb auf den eigenen.
  const startOf = (list: Rec[]) => list.find((r) => r.type === 'settings')?.monthStart ?? 1;
  const start = startOf(local);
  const theirs = startOf(incoming);
  const fitSalary = (r: Rule): Rule => {
    const there = fitRule(r, theirs);
    return theirs !== start && followsStart(there, theirs) ? movePayday(there, theirs, start) : fitRule(r, start);
  };

  const result: MergeResult = { put: [], added: 0, updated: 0, similar: [] };
  const mergeCategory = (mine: Category, raw: Category): Category => {
    const [older, newer, others] = raw.updatedAt > mine.updatedAt ? [mine, raw, only.local] : [raw, mine, only.incoming];
    if (redirect.has(raw.id)) return mergeBudgets(mine, older, newer);
    // Die neuere Fassung trägt noch den Startnamen, die andere Seite hat umbenannt und ihn neu vergeben.
    // Dann gilt die Umbenennung. In jedem anderen Fall gewinnt der neuere Name.
    const start = START_NAMES.get(raw.id);
    const renamed = norm(newer.name) === start && norm(older.name) !== start && others.some((c) => norm(c.name) === start);
    return mergeBudgets(renamed ? { ...newer, name: older.name, icon: older.icon, color: older.color } : newer, older, newer);
  };

  // Gleiche Fixkosten nur überspringen, wenn das Backup die eigenen nicht schon selbst enthält.
  const freeRules = localRules.filter((l) => !incomingIds.has(l.id));
  for (const raw of incoming) {
    if (raw.type === 'settings') continue;
    let r: Rec = raw;
    if (r.type === 'entry') r = { ...r, categoryId: mapped(r.categoryId) };
    if (r.type === 'rule') {
      r = { ...r, versions: r.versions.map((v) => ({ ...v, categoryId: mapped(v.categoryId) })) };
      if (r.id === SALARY_ID) r = fitSalary(r);
    }

    const mine = byId.get(mapped(r.id));
    if (!mine) {
      if (isFix(r)) {
        const rule = r;
        const same = freeRules.findIndex((l) => content(fitRule(l, start)) === content(fitRule(rule, start)));
        if (same >= 0) {
          freeRules.splice(same, 1);
          continue;
        }
        if (localRules.some((l) => norm(l.name) === norm(rule.name))) result.similar.push(r.name);
      }
      if (r.type === 'pot') {
        const { name } = r;
        if (local.some((l) => l.type === 'pot' && norm(l.name) === norm(name))) result.similar.push(name);
      }
      result.put.push(r);
      result.added += 1;
      continue;
    }
    if (r.type === 'category' && mine.type === 'category') r = mergeCategory(mine, r);
    else if (r.id === SALARY_ID && r.type === 'rule' && mine.type === 'rule') r = mergeSalary(mine, r, start);
    else if (r.updatedAt <= mine.updatedAt) continue;
    if (stable(r) !== stable(mine)) {
      result.put.push(r);
      result.updated += 1;
    }
  }

  // Bleiben zwei verschiedene Kategorien mit gleichem Namen übrig, wird das gemeldet statt geraten.
  const all = [...new Map([...local, ...result.put].map((r) => [r.id, r])).values()].filter(isCategory);
  for (const c of all.filter((o) => incomingIds.has(o.id))) {
    if (all.some((o) => o.id !== c.id && norm(o.name) === norm(c.name))) result.similar.push(c.name);
  }
  return { ...result, similar: [...new Set(result.similar)] };
}
