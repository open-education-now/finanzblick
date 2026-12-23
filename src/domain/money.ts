import type { Cent } from './types.ts';

/** Höchstbetrag 9.999.999,99 €, schützt vor Tippfehlern. */
export const MAX_AMOUNT: Cent = 999_999_999;

const GROUPED = /^\d{1,3}(\.\d{3})+$/;

/**
 * Liest `12,5`, `12.50`, `1.234,56`, `1.234` (Tausenderpunkt) oder `1,234.56`.
 * Gibt `null` zurück, wenn die Eingabe kein eindeutiger Betrag ist.
 */
export function parseAmount(input: string): Cent | null {
  let s = input.replace(/[\s\u00a0\u202f€]/g, '');
  if (s === '' || !/^[\d.,]+$/.test(s) || !/\d/.test(s)) return null;

  const comma = s.lastIndexOf(',');
  const dot = s.lastIndexOf('.');
  if (comma >= 0 && dot >= 0) {
    // Das letzte Zeichen trennt die Cent, das andere die Tausender.
    if (dot > comma) s = s.replace(/[.,]/g, (c) => (c === '.' ? ',' : '.'));
    const [whole = '', cents = '', ...rest] = s.split(',');
    if (rest.length > 0 || !GROUPED.test(whole)) return null;
    s = `${whole.replaceAll('.', '')},${cents}`;
  } else if (dot >= 0) {
    if (GROUPED.test(s) && !s.startsWith('0')) s = s.replaceAll('.', '');
    else s = s.replace('.', ',');
  }

  const match = /^(\d*)(?:,(\d{0,2}))?$/.exec(s);
  if (!match) return null;
  const whole = match[1] || '0';
  const cents = (match[2] ?? '').padEnd(2, '0');
  if (whole.replace(/^0+/, '').length > 8) return null;
  const value = Number(whole) * 100 + Number(cents);
  return value <= MAX_AMOUNT ? value : null;
}

function group(digits: string): string {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

/** `123456` wird zu `1.234,56`. */
export function formatPlain(cents: Cent): string {
  const abs = Math.abs(cents);
  const text = `${group(String(Math.floor(abs / 100)))},${String(abs % 100).padStart(2, '0')}`;
  return cents < 0 ? `−${text}` : text;
}

/** `123456` wird zu `1.234,56 €`. */
export function formatEuro(cents: Cent): string {
  return `${formatPlain(cents)}\u00a0€`;
}

/** Für Unterschiede: immer mit Vorzeichen. */
export function formatDelta(cents: Cent): string {
  return cents > 0 ? `+${formatEuro(cents)}` : formatEuro(cents);
}

/** Achsenbeschriftung ohne Cent. */
export function formatAxis(cents: Cent): string {
  return group(String(Math.round(cents / 100)));
}

export function sum(values: Iterable<Cent>): Cent {
  let total = 0;
  for (const v of values) total += v;
  return total;
}

/** Anteile in Promille, die zusammen genau 1000 ergeben (größte Reste). */
export function permilles(values: Cent[]): number[] {
  const total = sum(values);
  if (total <= 0) return values.map(() => 0);
  const raw = values.map((v) => (v * 1000) / total);
  const result = raw.map(Math.floor);
  let missing = 1000 - sum(result);
  const order = raw.map((v, i) => ({ i, rest: v - Math.floor(v) })).sort((a, b) => b.rest - a.rest);
  for (const { i } of order) {
    if (missing <= 0) break;
    result[i] = (result[i] ?? 0) + 1;
    missing -= 1;
  }
  return result;
}

export function formatPermille(p: number): string {
  return `${Math.floor(p / 10)},${p % 10}\u00a0%`;
}
