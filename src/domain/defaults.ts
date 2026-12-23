import type { Category, Interval, Preset, Settings } from './types.ts';

// Feste, bedeutungslose IDs: So erkennt „Zusammenführen“ die Startkategorien auf
// einem neuen Gerät wieder, und in der Datenbank steht trotzdem kein Name.
const fixedId = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
export const SETTINGS_ID = fixedId(900);
export const SALARY_ID = fixedId(901);

export interface Template {
  id: string;
  name: string;
  icon: string;
  preset: Preset;
  interval: Interval;
  hint?: string;
}

type Row = [n: number, name: string, icon: string, preset: Preset, interval?: Interval, hint?: string];

// Vorrat für die Einrichtung. Die Nummer gehört für immer zu ihrer Kategorie:
// nie ändern und nie neu vergeben. 6 (Yoga) und 8 (Wimpern) stammen aus der ersten
// Fassung und stecken noch in vorhandenen Daten.
const ROWS: Array<[group: string, rows: Row[]]> = [
  ['Wohnen', [
    [1, 'Miete', 'house', 'fix'],
    [12, 'Baufinanzierung', 'bank', 'fix'],
    [13, 'Nebenkosten', 'water', 'fix', 1, 'Vorauszahlung als Fixkosten, Nachzahlung als einmalige Ausgabe.'],
    [2, 'Strom', 'zap', 'fix', 1, 'Abschlag als Fixkosten, Nachzahlung als einmalige Ausgabe.'],
    [14, 'Heizung', 'flame', 'fix', 1, 'Abschlag als Fixkosten, Nachzahlung als einmalige Ausgabe.'],
    [3, 'Internet', 'wifi', 'fix'],
    [4, 'GEZ', 'radio', 'fix', 3, 'Rundfunkbeitrag, meist vierteljährlich.'],
  ]],
  ['Verträge und Finanzen', [
    [5, 'Verträge', 'file', 'fix', 1, 'Zum Beispiel Handy, Streaming oder Versicherungen.'],
    [15, 'Handy', 'phone', 'fix'],
    [16, 'Versicherungen', 'shield', 'fix', 1, 'Der Rhythmus lässt sich bei jeder Versicherung einzeln wählen.'],
    [17, 'Kredit', 'card', 'fix'],
    [18, 'Sparen', 'piggy', 'fix', 1, 'Was du zur Seite legst, zählt als Ausgabe und fehlt bei „Noch übrig“.'],
  ]],
  ['Alltag', [
    [7, 'Lebensmittel', 'basket', 'variabel'],
    [19, 'Drogerie', 'sparkles', 'variabel'],
    [20, 'Haushalt', 'wrench', 'variabel'],
    [21, 'Kleidung', 'shirt', 'variabel'],
    [22, 'Gesundheit', 'health', 'variabel'],
    [23, 'Kosmetik', 'scissors', 'variabel', 1, 'Zum Beispiel Friseur, Nägel oder Pflege.'],
  ]],
  ['Unterwegs', [
    [9, 'Auto', 'car', 'gemischt', 1, 'Fix: Versicherung, Steuer, Rate. Einmalig: Tanken, Reparatur.'],
    [10, 'Motorrad', 'motorbike', 'gemischt', 1, 'Fix: Versicherung, Steuer, Rate. Einmalig: Tanken, Reparatur.'],
    [24, 'Bus und Bahn', 'train', 'gemischt', 1, 'Fix: Abo. Einmalig: einzelne Fahrkarten.'],
    [25, 'Fahrrad', 'bike', 'variabel'],
  ]],
  ['Freizeit und Familie', [
    [26, 'Freizeit', 'music', 'variabel'],
    [27, 'Essen gehen', 'utensils', 'variabel'],
    [28, 'Sport', 'sport', 'fix', 1, 'Mitgliedschaft als Fixkosten, einzelne Stunden als einmalige Ausgabe.'],
    [29, 'Reisen', 'plane', 'variabel'],
    [30, 'Geschenke', 'gift', 'variabel'],
    [31, 'Bildung', 'school', 'gemischt'],
    [32, 'Kinder', 'baby', 'gemischt', 1, 'Fix: Betreuung, Vereine. Einmalig: Anschaffungen.'],
    [33, 'Haustier', 'paw', 'gemischt', 1, 'Fix: Versicherung, Steuer. Einmalig: Futter, Tierarzt.'],
  ]],
];

const template = ([n, name, icon, preset, interval = 1, hint]: Row): Template => ({ id: fixedId(n), name, icon, preset, interval, hint });

export const CATALOG: Array<[group: string, templates: Template[]]> = ROWS.map(([group, rows]) => [group, rows.map(template)]);
/** Ist immer dabei, damit jede Ausgabe einen Platz findet. */
export const MISC: Template = template([11, 'Sonstiges', 'dots', 'variabel']);

/** Vorauswahl: was in den meisten Haushalten vorkommt. */
const START = [1, 2, 3, 4, 5, 7, 26].map(fixedId);

export const CATEGORY_HINTS: Record<string, string> = {
  [fixedId(6)]: 'Mitgliedschaft als Fixkosten, Einzelstunden als einmalige Ausgabe.',
  ...Object.fromEntries(CATALOG.flatMap(([, list]) => list.flatMap((t) => (t.hint ? [[t.id, t.hint]] : [])))),
};

// In dieser Reihenfolge sind Nachbarn auch bei Farbsehschwäche unterscheidbar.
// Grau bleibt „Sonstiges“ vorbehalten.
const COLOR_ORDER = ['violett', 'orange', 'tuerkis', 'braun', 'blau', 'oliv', 'pink', 'himmel', 'gruen', 'magenta', 'rot', 'gelb'];

/** Macht aus einer Auswahl fertige Kategorien: Reihenfolge des Vorrats, dann eigene, zuletzt „Sonstiges“. */
export function createCategories(chosen: ReadonlySet<string>, own: Template[], now: number): Category[] {
  const list = [...CATALOG.flatMap(([, templates]) => templates), ...own].filter((t) => chosen.has(t.id));
  return [...list, MISC].map((t, i) => ({
    type: 'category', id: t.id, name: t.name, icon: t.icon, preset: t.preset, presetInterval: t.interval,
    color: t === MISC ? 'grau' : (COLOR_ORDER[i % COLOR_ORDER.length] ?? 'grau'),
    order: i, archived: false, createdAt: now, updatedAt: now,
  }));
}

export const defaultCategories = (now: number): Category[] => createCategories(new Set(START), [], now);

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
