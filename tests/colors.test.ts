import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BASE, complement, contrast, isStandard, type Mode, PRESETS, schemeColors, STANDARD_SCHEME, withHue } from '../src/domain/colors.ts';
import { defaultSettings } from '../src/domain/defaults.ts';
import type { Scheme } from '../src/domain/types.ts';
import { isRecord } from '../src/domain/validate.ts';

const MODES: Mode[] = ['hell', 'dunkel'];

describe('Farbschema', () => {
  it('Grundwerte stimmen mit styles.css überein', () => {
    const [light, dark] = readFileSync('src/styles.css', 'utf8').split(":root[data-theme='dunkel'] {");
    const find = (css: string, name: string) => new RegExp(`--${name}: (#[0-9a-f]{6});`).exec(css)?.[1];
    for (const [name, hex] of Object.entries(BASE.hell)) expect(find(light!, name), name).toBe(hex);
    for (const [name, hex] of Object.entries(BASE.dunkel)) expect(find(dark!, name) ?? find(light!, name), name).toBe(hex);
  });

  it('beide Modi setzen dieselben Variablen', () => {
    const [light, dark] = MODES.map((m) => Object.keys(schemeColors({ hue: 20, pair: 'ton' }, m)).sort());
    expect(light).toEqual(dark);
  });

  it('der Standard bleibt unverändert', () => {
    for (const mode of MODES) expect(schemeColors(STANDARD_SCHEME, mode)).toMatchObject(BASE[mode]);
    expect(isStandard(STANDARD_SCHEME)).toBe(true);
  });

  it('Komplementärfarbe liegt genau gegenüber', () => {
    expect([0, 90, 180, 258].map(complement)).toEqual([180, 270, 0, 78]);
  });

  it('jeder Farbton hält die Kontraste ein, hell und dunkel, in beiden Paarungen', () => {
    const rules: Array<[string, string, number]> = [
      ['text', 'grund', 7], ['text', 'akzent-zart', 7], ['text', 'kontrast-zart', 7],
      ['text-leise', 'grund', 4.5], ['text-leise', 'flaeche', 4.5], ['text-leise', 'leer', 4.5], ['text-leise', 'akzent-zart', 4.5],
      ['akzent', 'flaeche', 4.5], ['akzent', 'grund', 4.5], ['akzent-text', 'akzent', 4.5], ['tanne-leise', 'tanne', 4.5],
      ['kontrast', 'flaeche', 3], ['kontrast', 'grund', 3], ['kontrast-text', 'kontrast', 3], ['variabel', 'flaeche', 3], ['rand', 'flaeche', 3],
    ];
    const problems: string[] = [];
    for (const mode of MODES) for (const pair of ['ton', 'komplementaer'] as const) for (let hue = 0; hue < 360; hue++) {
      const c = schemeColors({ hue, pair }, mode);
      for (const [a, b, min] of rules) {
        const value = contrast(c[a]!, c[b]!);
        if (!(value >= min)) problems.push(`${mode} ${pair} ${hue}: ${a} auf ${b} nur ${value.toFixed(2)}`);
      }
      // Fix und variabel unterscheiden sich im Diagramm auch ohne Farbsehen.
      if (contrast(c.akzent!, c.variabel!) < 1.55) problems.push(`${mode} ${hue}: Balken zu ähnlich`);
    }
    expect(problems).toEqual([]);
  });

  it('Farbwechsel behält die Helligkeit', () => {
    expect(contrast(withHue('#146356', 258, 0.17), '#146356')).toBeLessThan(1.03);
  });

  it('Vorlagen sind eindeutig', () => {
    expect(new Set(PRESETS.map(([, h]) => h)).size).toBe(PRESETS.length);
  });

  it('Daten ohne Farbschema bleiben gültig, unsinnige Werte nicht', () => {
    const settings = defaultSettings(1);
    expect(isRecord(settings)).toBe(true);
    expect(isRecord({ ...settings, scheme: { hue: 258, pair: 'komplementaer' } })).toBe(true);
    for (const scheme of [{ hue: 360, pair: 'ton' }, { hue: 1.5, pair: 'ton' }, { hue: 1, pair: 'x' }, 'blau', null] as unknown as Scheme[]) {
      expect(isRecord({ ...settings, scheme })).toBe(false);
    }
  });
});
