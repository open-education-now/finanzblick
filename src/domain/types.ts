/** Ganze Cent. Niemals Kommazahlen. */
export type Cent = number;
/** Lokales Datum `JJJJ-MM-TT`. */
export type DateStr = string;
/** Monat `JJJJ-MM`. */
export type MonthStr = string;

export type Interval = 1 | 3 | 6 | 12;
export type Kind = 'ausgabe' | 'einnahme';
export type Preset = 'fix' | 'variabel' | 'gemischt';
export type Theme = 'system' | 'hell' | 'dunkel';
/** Farbschema: Hauptfarbton (0 bis 359) und ob der Akzent die Komplementärfarbe ist. */
export interface Scheme {
  hue: number;
  pair: 'ton' | 'komplementaer';
}

interface Base {
  id: string;
  createdAt: number;
  updatedAt: number;
}

/** Monatsbudget. `null` heißt: ab hier keins mehr. */
export interface BudgetFrom {
  /**
   * Tag, an dem es festgelegt wurde. Es gilt ab dem Zeitraum, in dem dieser Tag liegt, bei jedem Monatsbeginn.
   * Ein Monat ohne Tag steht für seinen Ersten.
   */
  from: DateStr | MonthStr;
  amount: Cent | null;
}

export interface Category extends Base {
  type: 'category';
  name: string;
  color: string;
  icon: string;
  preset: Preset;
  presetInterval: Interval;
  order: number;
  archived: boolean;
  /** Aufsteigend nach `from`. Fehlt, solange es nie ein Budget gab. */
  budgets?: BudgetFrom[];
}

/** Spartopf. Raten sind Regeln, Einzahlungen und Entnahmen sind Einträge, beide mit `potId`. */
export interface Pot extends Base {
  type: 'pot';
  name: string;
  color: string;
  icon: string;
  goal: Cent | null;
  /** Zieldatum. Ohne Ziel bedeutungslos. */
  until: DateStr | null;
  /** Schon Gespartes und spätere Berichtigungen. Zählt nur zum Stand, nie zu „Noch übrig“. Darf negativ sein. */
  opening: Cent;
  closed: boolean;
}

/** Einmalige Ausgabe oder einmalige Einnahme. Mit `potId`: Einzahlung (`ausgabe`) oder Entnahme (`einnahme`). */
export interface Entry extends Base {
  type: 'entry';
  kind: Kind;
  amount: Cent;
  date: DateStr;
  /** Bei Einnahmen `null`. */
  categoryId: string | null;
  note: string;
  potId?: string;
}

/** Konditionen einer Regel, gültig ab einem Monat bis zur nächsten Fassung. */
export interface RuleTerms {
  amount: Cent;
  categoryId: string | null;
  interval: Interval;
  dueDay: number;
  /** Ein Monat, in dem die Regel fällig ist. Legt den Takt fest. */
  anchor: MonthStr;
  /** Zählt zum Monatsbudget der Kategorie. Fehlt, solange niemand gewählt hat, siehe `countsInBudget`. */
  inBudget?: boolean;
}

export interface RuleVersion extends RuleTerms {
  from: MonthStr;
  /** Die Zahlung liegt so viele Kalendermonate nach dem Monat, für den sie zählt (negativ: davor). */
  shift?: number;
}

/** Abweichung eines einzelnen Monats. */
export interface RuleOverride {
  amount?: Cent;
  skipped?: boolean;
}

/** Wiederkehrende Fixkosten oder das Gehalt. Buchungen werden daraus berechnet. */
export interface Rule extends Base {
  type: 'rule';
  kind: 'fix' | 'gehalt';
  name: string;
  start: DateStr;
  end: DateStr | null;
  /** Aufsteigend nach `from`, mindestens eine. */
  versions: RuleVersion[];
  overrides: Record<MonthStr, RuleOverride>;
  /** Monatsbeginn, unter dem die Regel zuletzt geändert wurde. Fehlt: am 1. Umgerechnet wird erst beim Anzeigen, siehe `fitRule`. */
  monthStart?: number;
  /** Sparrate für diesen Topf. Dann keine Fixkosten. */
  potId?: string;
}

export interface Settings extends Base {
  type: 'settings';
  theme: Theme;
  /** Fehlt bei Daten aus der Zeit vor der Farbwahl. Dann gilt der Standard. */
  scheme?: Scheme;
  /** Sekunden im Hintergrund bis zur Sperre. */
  lockAfter: number;
  /** Tage zwischen Backup-Erinnerungen, 0 = aus. */
  backupEvery: number;
  /** Tag, an dem ein Monat in allen Auswertungen beginnt. Fehlt: am 1. */
  monthStart?: number;
  lastBackupAt: number | null;
  /** Gemerktes Backup-Passwort. Liegt nur verschlüsselt auf diesem Gerät, nie im Backup. */
  backupPassword: string | null;
  onboarded: boolean;
  /** Der Rundgang steht noch aus. Fehlt bei Daten aus der Zeit davor, dann startet er nicht von selbst. */
  tour?: boolean;
}

export type Rec = Category | Entry | Rule | Pot | Settings;

export interface AppData {
  categories: Category[];
  entries: Entry[];
  rules: Rule[];
  pots: Pot[];
  settings: Settings;
}
