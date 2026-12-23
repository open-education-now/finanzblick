import type { Scheme } from './types.ts';

/** Farbton der ausgelieferten Farbwelt (OKLCH-Farbkreis, 0 bis 359). */
export const STANDARD_HUE = 180;
export const STANDARD_SCHEME: Scheme = { hue: STANDARD_HUE, pair: 'ton' };

export const PRESETS: Array<[name: string, hue: number]> = [
  ['Tanne', STANDARD_HUE], ['Ozean', 225], ['Blau', 258], ['Violett', 295],
  ['Beere', 345], ['Rubin', 20], ['Kupfer', 52], ['Olive', 118],
];

/**
 * Geprüfte Standardfarben, gleich wie in styles.css (ein Test vergleicht beide).
 * Andere Farbtöne übernehmen daraus exakt die Helligkeit. Weil der Kontrast nur
 * von der Helligkeit abhängt, bleibt Text in jedem Farbschema gleich gut lesbar.
 */
export const BASE = {
  hell: {
    grund: '#f2f6f4', flaeche: '#ffffff', text: '#14211e', 'text-leise': '#53635e', linie: '#dde6e2', rand: '#83948e',
    tanne: '#123f39', 'tanne-leise': '#b9d5cd', akzent: '#146356', 'akzent-text': '#ffffff', 'akzent-zart': '#dcece7', neutral: '#b4c1bc',
    leer: '#e4ebe8', gewaehlt: '#ffffff', 'ring-1': '#7cc8b6', 'ring-2': '#e77412', variabel: '#de6f0e',
  },
  dunkel: {
    grund: '#0e1513', flaeche: '#18211f', text: '#ecf2ef', 'text-leise': '#a3b5af', linie: '#2a3633', rand: '#71837d',
    tanne: '#10332e', 'tanne-leise': '#a9c9c0', akzent: '#7cc8b6', 'akzent-text': '#06231d', 'akzent-zart': '#1f3d37',
    neutral: '#52625d', leer: '#26322f', gewaehlt: '#3b4c47', 'ring-1': '#7cc8b6', 'ring-2': '#e77412', variabel: '#e77412',
  },
} satisfies Record<string, Record<string, string>>;

export type Mode = keyof typeof BASE;

/** Helligkeit der Komplementärfarbe: mindestens 3:1 auf jedem Hintergrund. */
const ACCENT: Record<Mode, string> = { hell: '#d56a0d', dunkel: '#cf650d' };

type Triple = [number, number, number];
const toLinear = (x: number) => (x > 0.04045 ? ((x + 0.055) / 1.055) ** 2.4 : x / 12.92);
const toGamma = (x: number) => (x > 0.0031308 ? 1.055 * x ** (1 / 2.4) - 0.055 : 12.92 * x);
const parse = (hex: string) => [1, 3, 5].map((i) => toLinear(parseInt(hex.slice(i, i + 2), 16) / 255)) as Triple;
const format = (rgb: Triple) =>
  `#${rgb.map((x) => Math.round(255 * toGamma(Math.min(1, Math.max(0, x)))).toString(16).padStart(2, '0')).join('')}`;
const lightness = ([r, g, b]: Triple) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

function toOklch([r, g, b]: Triple): Triple {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const bb = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, Math.hypot(a, bb), turn((Math.atan2(bb, a) * 180) / Math.PI)];
}

function fromOklch([L, C, h]: Triple): Triple {
  const a = C * Math.cos((h * Math.PI) / 180);
  const b = C * Math.sin((h * Math.PI) / 180);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

export const turn = (hue: number) => ((hue % 360) + 360) % 360;
/** Komplementärfarbe: der gegenüberliegende Ton im wahrnehmungsgleichen Farbkreis. */
export const complement = (hue: number) => turn(hue + 180);

export function contrast(a: string, b: string): number {
  const [x, y] = [lightness(parse(a)), lightness(parse(b))];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/** Gleiche Helligkeit wie `reference`, anderer Farbton, höchstens die Sättigung `chroma`. */
export function withHue(reference: string, hue: number, chroma: number): string {
  const target = lightness(parse(reference));
  const inside = (rgb: Triple) => rgb.every((x) => x >= -1e-4 && x <= 1.0001);
  // Je Sättigung gibt es genau eine passende Helligkeit L.
  const at = (c: number): Triple => {
    let low = 0;
    let high = 1.2;
    for (let i = 0; i < 24; i++) {
      const mid = (low + high) / 2;
      if (lightness(fromOklch([mid, c, hue])) < target) low = mid;
      else high = mid;
    }
    return fromOklch([low, c, hue]);
  };
  if (inside(at(chroma))) return format(at(chroma));
  let low = 0;
  let high = chroma;
  for (let i = 0; i < 12; i++) {
    const mid = (low + high) / 2;
    if (inside(at(mid))) low = mid;
    else high = mid;
  }
  return format(at(low));
}

const NAMES: Array<[until: number, name: string]> = [
  [10, 'Pink'], [38, 'Rot'], [70, 'Orange'], [100, 'Gold'], [130, 'Oliv'], [172, 'Grün'], [202, 'Türkis'],
  [240, 'Petrol'], [275, 'Blau'], [312, 'Violett'], [340, 'Magenta'], [360, 'Pink'],
];
export const hueName = (hue: number) => NAMES.find(([until]) => turn(hue) < until)?.[1] ?? 'Pink';
export const schemeName = (hue: number) => PRESETS.find(([, h]) => h === hue)?.[0] ?? hueName(hue);

export const isStandard = (s: Scheme) => s.hue === STANDARD_HUE && s.pair === 'ton';

/** Alle CSS-Variablen eines Farbschemas. Die Kategoriefarben gehören bewusst nicht dazu. */
export function schemeColors({ hue, pair }: Scheme, mode: Mode): Record<string, string> {
  const base = BASE[mode];
  const shift = hue - STANDARD_HUE;
  // Andere Töne vertragen etwas mehr Sättigung als Tannengrün. Nahe am Standard ohne Sprung.
  const boost = 1 + 0.45 * Math.min(1, Math.abs(shift) / 40);
  const colors: Record<string, string> = {};
  for (const [name, hex] of Object.entries(base)) {
    const [, c, h] = toOklch(parse(hex));
    colors[name] = shift === 0 || c < 0.002 ? hex : withHue(hex, turn(h + shift), c * boost);
  }
  if (!isStandard({ hue, pair })) {
    colors['ring-2'] = withHue(base['ring-2'], complement(hue), 0.17);
    colors.variabel = withHue(ACCENT[mode], complement(hue), 0.17);
  }
  const accented = pair === 'komplementaer';
  colors.kontrast = accented ? colors.variabel! : colors.akzent!;
  colors['kontrast-text'] = mode === 'hell' ? '#ffffff' : accented ? '#0c1412' : colors['akzent-text']!;
  colors['kontrast-zart'] = accented ? withHue(base['akzent-zart'], complement(hue), 0.05) : colors['akzent-zart']!;
  return colors;
}
