
import { savingsToPots } from './savings-v2.ts';

/**
 * Version des Datenformats. Bei jeder Änderung an types.ts erhöhen und unten eine Stufe ergänzen.
 * Ausnahme: Ein neues Feld, das fehlen darf, braucht keine Umwandlung.
 */
export const DATA_VERSION = 2;

/**
 * Stufe n macht aus Datensätzen der Version n solche der Version n + 1.
 * Alte Stufen bleiben für immer bestehen, damit alte Backups lesbar bleiben.
 */
export const MIGRATIONS: Record<number, (records: unknown[]) => unknown[]> = { 1: savingsToPots };

export function migrate(
  records: unknown[], from: number, target = DATA_VERSION, steps = MIGRATIONS,
): unknown[] {
  let result = records;
  for (let v = from; v < target; v++) {
    const step = steps[v];
    if (!step) throw new Error(`Umwandlung von Version ${v} fehlt`);
    result = step(result);
  }
  return result;
}

