import { describe, expect, it, vi } from 'vitest';
import { contrast, PRESETS, STANDARD_SCHEME } from '../src/domain/colors.ts';
import type { Entry } from '../src/domain/types.ts';
import { isExpenseOn, widgetScript, widgetUrl } from '../src/domain/widget.ts';

/** Führt das Script mit nachgebautem Scriptable aus. Ersetzt keinen Test auf dem iPhone. */
async function run(disk: Map<string, string>, options: { query?: Record<string, string>; widget?: boolean; tap?: number } = {}) {
  const texts: string[] = [];
  let shown: any;
  class ListWidget {
    setPadding() {}
    addSpacer() {}
    addImage() { return {}; }
    addText(text: string) { texts.push(text); return {}; }
  }
  class Alert {
    addAction() {}
    addCancelAction() {}
    async presentAlert() { return options.tap ?? -1; }
  }
  const files = {
    documentsDirectory: () => '/d', joinPath: (a: string, b: string) => `${a}/${b}`, fileExists: (p: string) => disk.has(p),
    readString: (p: string) => disk.get(p), writeString: (p: string, s: string) => disk.set(p, s),
  };
  const env = {
    ListWidget, Alert, FileManager: { local: () => files }, Size: class {}, Color: class { constructor(readonly hex: string) {} },
    Font: { semiboldSystemFont() {}, boldSystemFont() {}, mediumSystemFont() {} }, SFSymbol: { named: () => ({ applyFont() {} }) },
    args: { queryParameters: options.query ?? {} }, config: { runsInWidget: options.widget ?? false },
    Script: { setWidget: (w: unknown) => { shown = w; }, complete() {} },
  };
  const AsyncFunction = (async () => {}).constructor as new (...a: string[]) => (...a: unknown[]) => Promise<void>;
  await new AsyncFunction(...Object.keys(env), widgetScript(STANDARD_SCHEME))(...Object.values(env));
  return { text: texts[0], color: shown.backgroundColor.hex as string, refresh: shown.refreshAfterDate as Date };
}

const OPEN = 'Heutige Ausgaben eintragen';
const DONE = 'Heute eingetragen';

describe('Widget', () => {
  it('wechselt nach der Meldung und ist am nächsten Tag wieder offen', async () => {
    vi.useFakeTimers();
    try {
      const disk = new Map<string, string>();
      vi.setSystemTime(new Date(2027, 2, 21, 10));
      const before = await run(disk, { widget: true });
      expect(before.text).toBe(OPEN);
      expect(before.refresh).toEqual(new Date(2027, 2, 21, 10, 15));
      await run(disk, { query: { status: 'erledigt', tag: '2027-03-21' } });
      vi.setSystemTime(new Date(2027, 2, 21, 23, 59));
      const after = await run(disk, { widget: true });
      expect(after.text).toBe(DONE);
      expect(after.color).not.toBe(before.color);
      expect(after.refresh).toEqual(new Date(2027, 2, 22, 0, 0, 5));
      vi.setSystemTime(new Date(2027, 2, 22, 0, 1));
      expect((await run(disk, { widget: true })).text).toBe(OPEN);
    } finally {
      vi.useRealTimers();
    }
  });

  it('lässt sich von Hand umstellen, und ungültige Aufrufe ändern nichts', async () => {
    const disk = new Map<string, string>();
    expect((await run(disk, { query: { status: 'erledigt', tag: 'quatsch' } })).text).toBe(OPEN);
    expect((await run(disk, { tap: 0 })).text).toBe(DONE);
    expect((await run(disk, { tap: -1 })).text).toBe(DONE);
    expect((await run(disk, { query: { status: 'offen' } })).text).toBe(OPEN);
  });

  it('zählt nur Ausgaben mit heutigem Datum und verrät keine Beträge', () => {
    const entry: Entry = { type: 'entry', id: 'a', kind: 'ausgabe', amount: 1234, date: '2027-03-21', categoryId: 'x', note: 'Geheim', createdAt: 0, updatedAt: 0 };
    expect(isExpenseOn(entry, '2027-03-21')).toBe(true);
    expect(isExpenseOn(entry, '2027-03-22')).toBe(false);
    expect(isExpenseOn({ ...entry, kind: 'einnahme' }, '2027-03-21')).toBe(false);
    expect(widgetUrl('2027-03-21', 'erledigt')).toBe('scriptable:///run/Finanzblick?scriptName=Finanzblick&status=erledigt&tag=2027-03-21');
  });

  it('bleibt in jedem Farbschema lesbar', () => {
    for (const [, hue] of PRESETS) for (const pair of ['ton', 'komplementaer'] as const) {
      const c = JSON.parse(/^const FARBEN = (.*);$/m.exec(widgetScript({ hue, pair }))![1]!);
      expect(contrast(c.offen, c.offenText)).toBeGreaterThan(4.5);
      expect(contrast(c.erledigt, c.erledigtText)).toBeGreaterThan(4.5);
      expect(contrast(c.erledigt, c.erledigtLeise)).toBeGreaterThan(4.5);
    }
  });
});
