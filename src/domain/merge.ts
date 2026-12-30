import { SALARY_ID } from './defaults.ts';
import { mergeBudgets } from './budget.ts';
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
 */
function mergeSalary(a: Rule, b: Rule): Rule {
  const [older, newer] = a.updatedAt <= b.updatedAt ? [a, b] : [b, a];
  const versions = new Map([...older.versions, ...newer.versions].map((v) => [v.from, v]));
  return {
    ...newer,
    start: older.start < newer.start ? older.start : newer.start,
    versions: [...versions.values()].sort((x, y) => (x.from < y.from ? -1 : 1)),
    overrides: { ...older.overrides, ...newer.overrides },
    createdAt: Math.min(a.createdAt, b.createdAt),
  };
}

/** Führt ein Backup mit dem Bestand zusammen. Gleiche Einträge entstehen nie doppelt. */
export function mergeRecords(local: Rec[], incoming: Rec[]): MergeResult {
  const byId = new Map(local.map((r) => [r.id, r]));
  const localCategories = new Map(local.flatMap((r) => (r.type === 'category' ? [[norm(r.name), r.id]] : [])));
  const localRules = local.filter((r): r is Rule => r.type === 'rule' && r.kind === 'fix');

  // Eigene Kategorie gleichen Namens, aber anderer ID: auf die vorhandene umleiten.
  const redirect = new Map<string, string>();
  for (const r of incoming) {
    if (r.type !== 'category' || byId.has(r.id)) continue;
    const existing = localCategories.get(norm(r.name));
    if (existing) redirect.set(r.id, existing);
  }
  const mapped = <T extends string | null>(id: T) => (id === null ? id : ((redirect.get(id) ?? id) as T));

  const result: MergeResult = { put: [], added: 0, updated: 0, similar: [] };
  /** Kategorien können zweimal getroffen werden, über die Kennung und über den Namen. */
  const updateCategory = (next: Category) => {
    if (stable(next) === stable(byId.get(next.id))) return;
    const again = result.put.findIndex((r) => r.id === next.id);
    if (again >= 0) result.put[again] = next;
    else {
      result.put.push(next);
      result.updated += 1;
    }
    byId.set(next.id, next);
  };
  for (const raw of incoming) {
    if (raw.type === 'settings') continue;
    if (raw.type === 'category') {
      const mine = byId.get(redirect.get(raw.id) ?? raw.id);
      if (mine?.type === 'category') {
        const [older, newer] = raw.updatedAt > mine.updatedAt ? [mine, raw] : [raw, mine];
        // Bei gleichem Namen bleibt die eigene Kategorie, nur der Budgetverlauf kommt dazu.
        updateCategory(mergeBudgets(redirect.has(raw.id) ? mine : newer, older, newer));
        continue;
      }
    }
    let r: Rec = raw;
    if (r.type === 'entry') r = { ...r, categoryId: mapped(r.categoryId) };
    if (r.type === 'rule') {
      r = { ...r, versions: r.versions.map((v) => ({ ...v, categoryId: mapped(v.categoryId) })) };
    }

    const mine = byId.get(r.id);
    if (!mine) {
      if (r.type === 'rule' && r.kind === 'fix') {
        const rule = r;
        if (localRules.some((l) => content(l) === content(rule))) continue;
        if (localRules.some((l) => norm(l.name) === norm(rule.name))) result.similar.push(r.name);
      }
      result.put.push(r);
      result.added += 1;
      continue;
    }
    if (r.id === SALARY_ID && r.type === 'rule' && mine.type === 'rule') r = mergeSalary(mine, r);
    else if (r.updatedAt <= mine.updatedAt) continue;
    if (stable(r) !== stable(mine)) {
      result.put.push(r);
      result.updated += 1;
    }
  }
  return result;
}
