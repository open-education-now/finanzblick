import { describe, expect, it } from 'vitest';
import { formatDelta, formatEuro, formatPermille, parseAmount, permilles } from '../src/domain/money.ts';

describe('Beträge lesen', () => {
  it.each([
    ['12,5', 1250], ['12.50', 1250], ['1.234,56', 123456], ['12', 1200], ['0,01', 1], [',5', 50],
    ['12,', 1200], ['12.5', 1250], ['1.234', 123400], ['1.234.567', 123456700], ['1234,56', 123456],
    ['1234.56', 123456], ['1,234.56', 123456], [' 62,35 € ', 6235], ['0', 0], ['007,10', 710],
    ['9.999.999,99', 999999999], ['1,10', 110], ['19.99', 1999], ['0.5', 50],
  ])('%s', (input, cents) => expect(parseAmount(input)).toBe(cents));

  it.each(['', 'abc', '-5', '1,234', '12,345', '1,2,3', '1.2.3', '12.34,5', '0.123', '.', ',', '1e5', '99999999999', '10.000.000'])(
    'lehnt „%s“ ab', (input) => expect(parseAmount(input)).toBeNull(),
  );
});

describe('Beträge ausgeben', () => {
  it('nutzt deutsches Format', () => {
    expect(formatEuro(123456)).toBe('1.234,56\u00a0€');
    expect(formatEuro(-5)).toBe('−0,05\u00a0€');
    expect(formatEuro(100000000)).toBe('1.000.000,00\u00a0€');
    expect(formatDelta(1250)).toBe('+12,50\u00a0€');
    expect(formatDelta(0)).toBe('0,00\u00a0€');
  });
  it('liest jede Ausgabe wieder ein', () => {
    for (let c = 0; c < 3_000_000; c += 977) expect(parseAmount(formatEuro(c))).toBe(c);
  });
});

describe('Anteile', () => {
  it('ergeben zusammen immer 100 %', () => {
    for (const v of [[1, 1, 1], [80000, 4500, 7500, 5508], [1, 999999], [7]]) {
      expect(permilles(v).reduce((a, b) => a + b, 0)).toBe(1000);
    }
    expect(permilles([0, 0])).toEqual([0, 0]);
    expect(formatPermille(333)).toBe('33,3\u00a0%');
  });
});
