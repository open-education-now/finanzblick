import { addMonths, dateInMonth } from '../domain/dates.ts';
import { endBefore } from '../domain/rules.ts';
import type { Category, Entry, Pot, Rule } from '../domain/types.ts';
import { isRecord } from '../domain/validate.ts';

const OLD_CATEGORY = '00000000-0000-4000-8000-000000000018';
/** Topf für alles, was nur „Sparen“ hieß. Feste Kennung, damit zwei Geräte denselben Topf bekommen. */
const SAVINGS_POT = '00000000-0000-4000-8000-000000000902';

const norm = (s: string) => s.trim().toLocaleLowerCase('de');
/** Aus derselben Kennung wird immer dieselbe neue. So bleibt das Zusammenführen mit alten Backups eindeutig. */
const derived = (id: string, mark: 'a' | 'b') => id.slice(0, 14) + mark + id.slice(15);

/**
 * Stufe 1 → 2: Aus der Kategorie „Sparen“ werden Spartöpfe. Auch selbst angelegte mit genau diesem Namen zählen dazu.
 * Trägt die Startkategorie heute einen Namen, der nichts mit Sparen zu tun hat, bleibt sie eine gewöhnliche Kategorie.
 * „Noch übrig“ bleibt in jedem Monat gleich.
 */
export function savingsToPots(records: unknown[]): unknown[] {
  // Defektes unverändert weiterreichen, die Prüfung danach meldet es.
  const valid = records.filter(isRecord);
  const isSaving = (c: Category) => norm(c.name) === 'sparen' || (c.id === OLD_CATEGORY && /spar/i.test(c.name));
  const categories = new Map(valid.filter((r): r is Category => r.type === 'category' && isSaving(r)).map((c) => [c.id, c]));
  if (categories.size === 0) return records;
  const category = (id: string | null) => (id === null ? undefined : categories.get(id));

  const pots = new Map<string, Pot>();
  const potFor = (c: Category, name: string, source: Rule | null): string => {
    const own = source !== null && norm(name) !== norm(c.name) && norm(name) !== 'sparen' && norm(name) !== '';
    const key = own ? norm(name) : '';
    const known = pots.get(key);
    if (known) return known.id;
    const id = own ? derived(source.id, 'a') : SAVINGS_POT;
    // `updatedAt: 0`: Beim Zusammenführen gewinnt immer die von Hand bearbeitete Fassung.
    pots.set(key, {
      type: 'pot', id, name: own ? name.trim() : c.name, color: c.color, icon: c.icon, goal: null, until: null, opening: 0, closed: false,
      createdAt: own ? source.createdAt : c.createdAt, updatedAt: 0,
    });
    return id;
  };

  const convertRule = (r: Rule): Rule[] => {
    const i = r.versions.findLastIndex((v) => !category(v.categoryId)) + 1;
    const first = r.versions[i];
    const c = category(first?.categoryId ?? null);
    if (r.kind !== 'fix' || !first || !c) return [r];
    const rate: Rule = {
      ...r, potId: potFor(c, r.name, r),
      versions: r.versions.slice(i).map(({ inBudget: _old, ...v }) => ({ ...v, categoryId: null })),
    };
    if (i === 0) return [rate];
    // Erst Fixkosten, später Sparen: Die Regel endet dort, wo die Rate beginnt.
    const before = endBefore(r, first.from);
    const overrides = (keep: (m: string) => boolean) => Object.fromEntries(Object.entries(r.overrides).filter(([m]) => keep(m)));
    const since = dateInMonth(addMonths(first.from, first.shift ?? 0), first.dueDay);
    rate.start = since > r.start ? since : r.start;
    rate.overrides = overrides((m) => m >= first.from);
    if (!before) return [rate];
    return [
      { ...before, versions: r.versions.slice(0, i), overrides: overrides((m) => m < first.from) },
      { ...rate, id: derived(r.id, 'b') },
    ];
  };

  const rules = new Map(valid.filter((r) => r.type === 'rule')
    .sort((a, b) => a.createdAt - b.createdAt || (a.id < b.id ? -1 : 1)).map((r) => [r.id, convertRule(r)]));
  const result = records.flatMap((r): unknown[] => {
    if (!isRecord(r)) return [r];
    if (r.type === 'rule') return rules.get(r.id) ?? [r];
    const c = r.type === 'entry' ? category(r.categoryId) : undefined;
    if (r.type !== 'entry' || !c || r.kind !== 'ausgabe') return [r];
    return [{ ...r, categoryId: null, potId: potFor(c, '', null) } satisfies Entry];
  });

  // Nur behalten, wenn noch alte Fixkosten daran hängen.
  const used = new Set(result.filter(isRecord).flatMap((r) =>
    r.type === 'rule' ? r.versions.map((v) => v.categoryId) : r.type === 'entry' ? [r.categoryId] : []));
  const rest = result.flatMap((r): unknown[] => {
    if (!isRecord(r) || r.type !== 'category' || !categories.has(r.id)) return [r];
    const { budgets: _old, ...c } = r;
    return used.has(r.id) ? [{ ...c, archived: true }] : [];
  });
  return [...rest, ...pots.values()];
}
