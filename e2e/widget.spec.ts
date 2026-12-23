import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { addExpense, setup } from './helpers.ts';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)';
test.use({ userAgent: IPHONE });

type Probe = Window & { links: string[]; clip: string };
const links = (page: Page) => page.evaluate(() => (window as unknown as Probe).links);

/** Installierte iPhone-App ohne echtes Scriptable: Aufrufe werden nur mitgeschrieben. */
async function start(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const w = window as unknown as Probe;
    w.links = [];
    Object.defineProperty(navigator, 'standalone', { value: true });
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (s: string) => { w.clip = s; } } });
    const click = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () {
      if (!this.href.startsWith('scriptable:')) return click.call(this);
      w.links.push(this.href);
      // iOS wechselt zu Scriptable und zurück.
      for (const hidden of [true, false]) {
        Object.defineProperty(document, 'hidden', { value: hidden, configurable: true });
        document.dispatchEvent(new Event('visibilitychange'));
      }
    };
  });
  await setup(page);
}

async function connect(page: Page): Promise<void> {
  await page.goto('./#/einstellungen');
  await page.getByRole('link', { name: /Widget für den Homebildschirm/ }).click();
  await page.getByRole('button', { name: 'Widget verbinden' }).click();
  await expect(page.getByRole('button', { name: 'Status erneut senden' })).toBeVisible();
}

test('Widget: einrichten, und nur die erste heutige Ausgabe meldet sich', async ({ page }) => {
  await start(page);
  await addExpense(page, '5', 'Lebensmittel');
  expect(await links(page)).toEqual([]); // nicht verbunden
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await connect(page);
  expect((await links(page)).at(-1)).toContain('status=offen');
  await page.getByRole('button', { name: 'Script kopieren' }).click();
  expect(await page.evaluate(() => (window as unknown as Probe).clip)).toContain('new ListWidget()');
  const axe = await new AxeBuilder({ page }).analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.html).join(' ')}`)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  await page.goto('./#/uebersicht');
  await addExpense(page, '7', 'Lebensmittel', { date: '2027-03-20' });
  expect(await links(page)).toHaveLength(1);
  await addExpense(page, '8', 'Lebensmittel');
  await addExpense(page, '9', 'Lebensmittel');
  const all = await links(page);
  expect(all).toHaveLength(2);
  expect(all[1]).toContain('status=erledigt&tag=2027-03-21');
  await expect(page.getByRole('button', { name: 'Widget aktualisieren' })).toBeHidden();
});

test('Widget: Tag ohne Ausgaben und Verbindung trennen', async ({ page }) => {
  await start(page);
  await expect(page.getByRole('button', { name: 'Heute nichts ausgegeben' })).toBeHidden();
  await connect(page);
  await page.goto('./#/uebersicht');
  await page.getByRole('button', { name: 'Heute nichts ausgegeben' }).click();
  await expect(page.getByRole('button', { name: 'Heute nichts ausgegeben' })).toBeHidden();
  expect((await links(page)).at(-1)).toContain('status=erledigt');
  await page.goto('./#/einstellungen/widget');
  await page.getByRole('button', { name: 'Verbindung trennen' }).click();
  await page.goto('./#/uebersicht');
  await expect(page.getByRole('button', { name: 'Heute nichts ausgegeben' })).toBeHidden();
});
