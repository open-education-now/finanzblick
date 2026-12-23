import { APP_NAME } from '../config.ts';
import source from '../widget/scriptable.js?raw';
import { schemeColors } from './colors.ts';
import type { AppData, DateStr, Entry, Rec, Scheme } from './types.ts';

export type WidgetStatus = 'erledigt' | 'offen';

/** So muss das Script in Scriptable heißen, sonst findet der Aufruf es nicht. */
export const SCRIPT_NAME = APP_NAME;

/** Einmalige Ausgabe mit diesem Datum. Fixkosten sind Regeln und zählen nicht. */
export const isExpenseOn = (r: Rec, day: DateStr): r is Entry =>
  r.type === 'entry' && r.kind === 'ausgabe' && r.date === day;

export const statusOn = (data: AppData, day: DateStr): WidgetStatus =>
  data.entries.some((e) => isExpenseOn(e, day)) ? 'erledigt' : 'offen';

/** Übergibt nur Tag und Status, niemals Beträge. Der Name steht doppelt, weil Scriptable beide Formen kennt. */
export function widgetUrl(day: DateStr, status: WidgetStatus): string {
  const name = encodeURIComponent(SCRIPT_NAME);
  return `scriptable:///run/${name}?scriptName=${name}&status=${status}&tag=${day}`;
}

/** Fertiges Script in den Farben des gewählten Farbschemas. */
export function widgetScript(scheme: Scheme): string {
  const c = schemeColors(scheme, 'hell');
  const colors = {
    offen: c['ring-2'], offenText: '#0c1412',
    erledigt: c.tanne, erledigtText: '#ffffff', erledigtLeise: c['tanne-leise'], erledigtSymbol: c['ring-1'],
  };
  return `const NAME = ${JSON.stringify(SCRIPT_NAME)};\nconst FARBEN = ${JSON.stringify(colors)};\n\n${source}`;
}
