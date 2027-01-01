import { formatNumeric, periodEnd, periodOf } from '../domain/dates.ts';
import { monthStartOf, postenBetween } from '../domain/posten.ts';
import type { AppData, Cent, DateStr } from '../domain/types.ts';

/** Dezimalkomma ohne Tausenderpunkt, Ausgaben negativ. */
function csvAmount(cents: Cent, negative: boolean): string {
  const text = `${Math.floor(cents / 100)},${String(cents % 100).padStart(2, '0')}`;
  return negative && cents > 0 ? `-${text}` : text;
}

function csvText(value: string): string {
  // Excel würde Texte wie „=…“ als Formel ausführen.
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[";\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

/** Alle Buchungen bis Ende des laufenden Monats, dazu bereits erfasste künftige. */
export function createCsv(data: AppData, today: DateStr): string {
  const dates = [...data.entries.map((e) => e.date), ...data.rules.map((r) => r.start)].sort();
  const start = monthStartOf(data);
  const end = periodEnd(periodOf(today, start), start);
  const names = new Map(data.categories.map((c) => [c.id, c.name]));
  const pots = new Map(data.pots.map((p) => [p.id, p.name]));
  const rows = [
    ...postenBetween(data, dates[0] ?? today, end, today),
    ...postenBetween({ ...data, rules: [] }, end, '9999-12-31', today).filter((p) => p.date > end),
  ].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));

  const lines = rows.map((p) => [
    formatNumeric(p.date),
    { einnahme: 'Einnahme', ausgabe: 'Ausgabe', sparen: p.amount < 0 ? 'Entnahme' : 'Sparen' }[p.kind],
    p.fix ? 'fix' : 'variabel',
    csvText(p.kind === 'sparen' ? (pots.get(p.potId ?? '') ?? '') : p.kind === 'einnahme' ? (p.fix ? 'Gehalt' : 'Sonstiges') : (names.get(p.categoryId ?? '') ?? '')),
    csvText(p.title),
    csvAmount(Math.abs(p.amount), p.kind !== 'einnahme' && p.amount > 0),
    p.status,
  ].join(';'));
  return `\uFEFF${['Datum;Art;Fix/Variabel;Kategorie;Bezeichnung;Betrag;Status', ...lines].join('\r\n')}\r\n`;
}
