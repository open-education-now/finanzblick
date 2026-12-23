import type { Category, Interval, Preset, Settings } from './types.ts';

// Feste, bedeutungslose IDs: So erkennt „Zusammenführen“ die Startkategorien auf
// einem neuen Gerät wieder, und in der Datenbank steht trotzdem kein Name.
const fixedId = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
export const SETTINGS_ID = fixedId(900);
export const SALARY_ID = fixedId(901);

type Row = [name: string, color: string, icon: string, preset: Preset, interval: Interval, hint?: string];

// Farben in dieser Reihenfolge sind auch bei Farbsehschwäche nebeneinander unterscheidbar.
const ROWS: Row[] = [
  ['Miete', 'violett', 'house', 'fix', 1],
  ['Strom', 'orange', 'zap', 'fix', 1, 'Abschlag als Fixkosten, Nachzahlung als einmalige Ausgabe.'],
  ['Internet', 'tuerkis', 'wifi', 'fix', 1],
  ['GEZ', 'braun', 'radio', 'fix', 3, 'Rundfunkbeitrag, meist vierteljährlich.'],
  ['Verträge', 'blau', 'file', 'fix', 1, 'Zum Beispiel Handy, Streaming oder Versicherungen.'],
  ['Yoga', 'oliv', 'flower', 'fix', 1, 'Mitgliedschaft als Fixkosten, Einzelstunden als einmalige Ausgabe.'],
  ['Lebensmittel', 'pink', 'basket', 'variabel', 1],
  ['Wimpern', 'himmel', 'eye', 'variabel', 1],
  ['Auto', 'gruen', 'car', 'gemischt', 1, 'Fix: Versicherung, Steuer, Rate. Einmalig: Tanken, Reparatur.'],
  ['Motorrad', 'magenta', 'motorbike', 'gemischt', 1, 'Fix: Versicherung, Steuer, Rate. Einmalig: Tanken, Reparatur.'],
  ['Sonstiges', 'grau', 'dots', 'variabel', 1],
];

export const CATEGORY_HINTS: Record<string, string> = Object.fromEntries(
  ROWS.flatMap((r, i) => (r[5] ? [[fixedId(i + 1), r[5]]] : [])),
);

export function defaultCategories(now: number): Category[] {
  return ROWS.map(([name, color, icon, preset, presetInterval], i) => ({
    type: 'category', id: fixedId(i + 1), name, color, icon, preset, presetInterval,
    order: i, archived: false, createdAt: now, updatedAt: now,
  }));
}

export function defaultSettings(now: number): Settings {
  return {
    type: 'settings', id: SETTINGS_ID, theme: 'system', lockAfter: 120, backupEvery: 7,
    lastBackupAt: null, backupPassword: null, onboarded: false, createdAt: now, updatedAt: now,
  };
}

/** Palette für Kategorien. Die Farbwerte stehen in styles.css als --k-<name>. */
export const COLORS: Array<[key: string, label: string]> = [
  ['violett', 'Violett'], ['orange', 'Orange'], ['tuerkis', 'Türkis'], ['braun', 'Braun'],
  ['blau', 'Blau'], ['oliv', 'Oliv'], ['pink', 'Pink'], ['himmel', 'Himmelblau'],
  ['gruen', 'Grün'], ['magenta', 'Magenta'], ['rot', 'Rot'], ['gelb', 'Gelb'], ['grau', 'Grau'],
];
