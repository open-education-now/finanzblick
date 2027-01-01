import { isDate, isMonth, MAX_MONTH_START } from './dates.ts';
import type { Rec } from './types.ts';

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown, max = 500): v is string => typeof v === 'string' && v.length <= max;
const isAmount = (v: unknown) => Number.isSafeInteger(v) && (v as number) >= 0 && (v as number) < 1e12;
/** Größere Verschiebungen kann die App nicht erzeugen. */
const MAX_SHIFT = 1200;

const isTime = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v >= 0;
const isCount = (v: unknown) => Number.isSafeInteger(v) && (v as number) >= 0;
const isMonthStart = (v: unknown) => isCount(v) && (v as number) >= 1 && (v as number) <= MAX_MONTH_START;
const isId = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f-]{36}$/.test(v);
const oneOf = (v: unknown, ...options: unknown[]) => options.includes(v);
const isPotId = (v: unknown) => v === undefined || isId(v);
const isRef = (v: unknown) => v === null || isId(v);

function isVersion(v: unknown): boolean {
  return (
    isObj(v) && isMonth(v.from) && isMonth(v.anchor) && isAmount(v.amount) && isRef(v.categoryId) &&
    oneOf(v.interval, 1, 3, 6, 12) && isCount(v.dueDay) && (v.dueDay as number) >= 1 && (v.dueDay as number) <= 31 &&
    (v.shift === undefined || (Number.isSafeInteger(v.shift) && Math.abs(v.shift as number) <= MAX_SHIFT)) &&
    (v.inBudget === undefined || typeof v.inBudget === 'boolean')
  );
}

function isOverride([month, o]: [string, unknown]): boolean {
  return (
    isMonth(month) && isObj(o) &&
    (o.amount === undefined || isAmount(o.amount)) &&
    (o.skipped === undefined || typeof o.skipped === 'boolean')
  );
}

function isBudgets(v: unknown): boolean {
  return (
    Array.isArray(v) && v.length > 0 &&
    v.every((b, i) => isObj(b) && (isMonth(b.from) || isDate(b.from)) && (b.amount === null || (isAmount(b.amount) && b.amount !== 0)) && (i === 0 || b.from > v[i - 1].from))
  );
}

const isScheme = (v: unknown) =>
  isObj(v) && isCount(v.hue) && (v.hue as number) < 360 && oneOf(v.pair, 'ton', 'komplementaer');

/** Prüft einen Datensatz vollständig. Schützt den Import vor defekten Dateien. */
export function isRecord(r: unknown): r is Rec {
  if (!isObj(r) || !isId(r.id) || !isTime(r.createdAt) || !isTime(r.updatedAt)) return false;
  switch (r.type) {
    case 'category':
      return (
        isStr(r.name, 60) && isStr(r.color, 20) && isStr(r.icon, 30) && isCount(r.order) &&
        typeof r.archived === 'boolean' && oneOf(r.preset, 'fix', 'variabel', 'gemischt') &&
        oneOf(r.presetInterval, 1, 3, 6, 12) && (r.budgets === undefined || isBudgets(r.budgets))
      );
    case 'entry':
      return (
        oneOf(r.kind, 'ausgabe', 'einnahme') && isAmount(r.amount) && isDate(r.date) &&
        isRef(r.categoryId) && isStr(r.note) && isPotId(r.potId)
      );
    case 'pot':
      return (
        isStr(r.name, 120) && isStr(r.color, 20) && isStr(r.icon, 30) && typeof r.closed === 'boolean' &&
        (r.goal === null || (isAmount(r.goal) && r.goal !== 0)) && (r.until === null || isDate(r.until)) &&
        Number.isSafeInteger(r.opening) && Math.abs(r.opening as number) < 1e12
      );
    case 'rule': {
      if (!Array.isArray(r.versions) || r.versions.length === 0 || !r.versions.every(isVersion)) return false;
      const froms = r.versions.map((v: { from: string }) => v.from);
      return (
        oneOf(r.kind, 'fix', 'gehalt') && isStr(r.name, 120) && isDate(r.start) &&
        (r.end === null || isDate(r.end)) &&
        froms.every((f, i) => i === 0 || f > (froms[i - 1] ?? '')) &&
        (r.monthStart === undefined || isMonthStart(r.monthStart)) &&
        isPotId(r.potId) && (r.potId === undefined || r.kind === 'fix') &&
        isObj(r.overrides) && Object.entries(r.overrides).every(isOverride)
      );
    }
    case 'settings':
      return (
        oneOf(r.theme, 'system', 'hell', 'dunkel') && (r.scheme === undefined || isScheme(r.scheme)) && isCount(r.lockAfter) && isCount(r.backupEvery) &&
        (r.lastBackupAt === null || isTime(r.lastBackupAt)) &&
        (r.backupPassword === null || isStr(r.backupPassword)) && typeof r.onboarded === 'boolean' &&
        (r.tour === undefined || typeof r.tour === 'boolean') &&
        (r.monthStart === undefined || isMonthStart(r.monthStart))
      );
    default:
      return false;
  }
}
