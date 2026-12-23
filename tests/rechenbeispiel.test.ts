import { describe, expect, it } from 'vitest';
import { formatEuro } from '../src/domain/money.ts';
import { figures, postenBetween, postenOfMonth, splitPlanned, slicesOf } from '../src/domain/posten.ts';
import { averagePerMonth, changeFrom, ruleTotalInYear } from '../src/domain/rules.ts';
import { buy, data, fix, salary } from './helpers.ts';

/** Rechenbeispiel aus Abschnitt 6 des Auftrags. */
const gez = fix('GEZ', 5508, { interval: 3, anchor: '2027-02', dueDay: 15 });
const miete = fix('Miete', 80000);
const example = data(
  [salary(250000), changeFrom(miete, '2027-04', { amount: 85000 }), fix('Internet', 4500), fix('Strom', 7500), gez],
  [buy(6235, '2027-03-06'), buy(1890, '2027-03-20')],
);
const TODAY = '2027-04-30';
const month = (m: string) => figures(postenOfMonth(example, m, TODAY));

describe('Rechenbeispiel', () => {
  it.each([
    ['2027-02', '975,08', '0,00', '1.524,92'],
    ['2027-03', '920,00', '81,25', '1.498,75'],
    ['2027-04', '970,00', '0,00', '1.530,00'],
  ])('%s', (m, fixed, variable, left) => {
    const f = month(m);
    expect([f.fixed, f.variable, f.left].map(formatEuro)).toEqual([fixed, variable, left].map((s) => `${s}\u00a0€`));
    expect(f.income).toBe(250000);
  });

  it('GEZ: 220,32 € im Jahr, 18,36 € pro Monat', () => {
    expect(ruleTotalInYear(gez, 2027)).toBe(22032);
    expect(averagePerMonth([gez], 2027)).toBe(1836);
  });

  it('Kreisdiagramm, Tage und Jahr ergeben dieselbe Summe', () => {
    const march = postenOfMonth(example, '2027-03', TODAY);
    expect(slicesOf(march, example.categories).reduce((s, x) => s + x.amount, 0)).toBe(100125);
    const days = Array.from({ length: 31 }, (_, i) => `2027-03-${String(i + 1).padStart(2, '0')}`);
    expect(days.reduce((s, d) => s + figures(postenBetween(example, d, d, TODAY)).expenses, 0)).toBe(100125);
    const year = splitPlanned(postenBetween(example, '2027-01-01', '2027-12-31', TODAY));
    expect(figures(year.actual).expenses).toBe(92000 + 97508 + 100125 + 97000);
    // Mai bis Dezember geplant: 8 × 970,00 € und drei Mal GEZ.
    expect(figures(year.planned).expenses).toBe(8 * 97000 + 3 * 5508);
  });
});
