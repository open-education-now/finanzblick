import { firstDay, isMonth, periodOf } from './dates.ts';
import { monthStartOf, type Posten } from './posten.ts';
import { sum } from './money.ts';
import type { AppData, BudgetFrom, Category, Cent, DateStr, MonthStr } from './types.ts';

/** Budget eines Zeitraums, `null` ohne Budget. Vor dem ersten Eintrag gibt es keins. */
export function budgetFor(category: Category, period: MonthStr, start = 1): Cent | null {
  const since = ({ from }: BudgetFrom) => periodOf(isMonth(from) ? firstDay(from) : from, start);
  return category.budgets?.findLast((b) => since(b) <= period)?.amount ?? null;
}

function withBudgets(category: Category, list: BudgetFrom[]): Category {
  const { budgets: _old, ...rest } = category;
  return list.length > 0 ? { ...rest, budgets: list } : rest;
}

/** Neues Budget ab dem Zeitraum, in dem `from` liegt, `null` beendet es. Frühere bleiben unverändert. */
export function setBudget(category: Category, from: DateStr | MonthStr, amount: Cent | null): Category {
  const earlier = (category.budgets ?? []).filter((b) => b.from < from);
  // Auch einen unveränderten Betrag festhalten. Sonst gewinnt beim Zusammenführen ein älteres Backup.
  return withBudgets(category, [...earlier, { from, amount }]);
}

/** Vereinigt zwei Verläufe derselben Kategorie. Beim selben Tag gilt der neuere. */
export function mergeBudgets(target: Category, older: Category, newer: Category): Category {
  const all = new Map([...(older.budgets ?? []), ...(newer.budgets ?? [])].map((b) => [b.from, b]));
  return withBudgets(target, [...all.values()].sort((a, b) => (a.from < b.from ? -1 : 1)));
}

export interface BudgetState {
  category: Category;
  budget: Cent;
  used: Cent;
  /** Budget − Ausgaben, darf negativ sein. */
  rest: Cent;
  fixed: Cent;
  /** Fixkosten, die in diesem Monat noch nicht fällig waren. */
  open: Cent;
  /** Fixkosten, die laut Schalter nicht zum Budget zählen. In `used` sind sie nicht enthalten. */
  excluded: Cent;
}

/** Alle Ausgaben der Kategorie zählen, auch noch offene Fixkosten, außer der Schalter an den Fixkosten ist aus. */
export function budgetState(category: Category, budget: Cent, monthPosten: Posten[]): BudgetState {
  const all = monthPosten.filter((p) => p.kind === 'ausgabe' && p.categoryId === category.id);
  const mine = all.filter((p) => !p.offBudget);
  const total = (list: Posten[]) => sum(list.map((p) => p.amount));
  const used = total(mine);
  return {
    category, budget, used, rest: budget - used,
    fixed: total(mine.filter((p) => p.fix)), open: total(mine.filter((p) => p.status === 'offen')),
    excluded: total(all) - used,
  };
}

/** Budgets eines Monats: überschrittene zuerst, danach nach Anteil des Verbrauchs. */
export function budgetsOf(data: AppData, month: MonthStr, monthPosten: Posten[]): BudgetState[] {
  return data.categories
    .flatMap((c) => {
      const budget = budgetFor(c, month, monthStartOf(data));
      return budget === null ? [] : [budgetState(c, budget, monthPosten)];
    })
    .sort((a, b) => b.used / b.budget - a.used / a.budget || a.category.order - b.category.order);
}
