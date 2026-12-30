import { postenOfMonth, type Posten } from './posten.ts';
import { sum } from './money.ts';
import type { AppData, BudgetFrom, Category, Cent, DateStr, MonthStr } from './types.ts';

/** Budget eines Monats, `null` ohne Budget. Vor dem ersten Eintrag gibt es keins. */
export function budgetFor(category: Category, month: MonthStr): Cent | null {
  return category.budgets?.findLast((b) => b.from <= month)?.amount ?? null;
}

function withBudgets(category: Category, list: BudgetFrom[]): Category {
  const { budgets: _old, ...rest } = category;
  return list.length > 0 ? { ...rest, budgets: list } : rest;
}

/** Neues Budget ab einem Monat, `null` beendet es. Frühere Monate bleiben unverändert. */
export function setBudget(category: Category, from: MonthStr, amount: Cent | null): Category {
  const earlier = (category.budgets ?? []).filter((b) => b.from < from);
  // Auch einen unveränderten Betrag festhalten. Sonst gewinnt beim Zusammenführen ein älteres Backup.
  return withBudgets(category, [...earlier, { from, amount }]);
}

/** Vereinigt zwei Verläufe derselben Kategorie. Beim selben Monat gilt der neuere. */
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
}

/** Alle Ausgaben der Kategorie zählen, auch noch offene Fixkosten. So passt die Zahl zum Kreisdiagramm. */
export function budgetState(category: Category, budget: Cent, monthPosten: Posten[]): BudgetState {
  const mine = monthPosten.filter((p) => p.kind === 'ausgabe' && p.categoryId === category.id);
  const total = (list: Posten[]) => sum(list.map((p) => p.amount));
  const used = total(mine);
  return {
    category, budget, used, rest: budget - used,
    fixed: total(mine.filter((p) => p.fix)), open: total(mine.filter((p) => p.status === 'offen')),
  };
}

/** Budgets eines Monats: überschrittene zuerst, danach nach Anteil des Verbrauchs. */
export function budgetsOf(data: AppData, month: MonthStr, monthPosten: Posten[]): BudgetState[] {
  return data.categories
    .flatMap((c) => {
      const budget = budgetFor(c, month);
      return budget === null ? [] : [budgetState(c, budget, monthPosten)];
    })
    .sort((a, b) => b.used / b.budget - a.used / a.budget || a.category.order - b.category.order);
}

/** Ausgaben einer Kategorie in einem Monat. */
export const spentIn = (data: AppData, categoryId: string, month: MonthStr, today: DateStr): Cent =>
  sum(postenOfMonth(data, month, today).filter((p) => p.kind === 'ausgabe' && p.categoryId === categoryId).map((p) => p.amount));
