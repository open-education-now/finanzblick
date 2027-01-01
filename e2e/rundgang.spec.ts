import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { setup, unlock } from './helpers.ts';

const TITLES = ['Was noch übrig ist', 'Etwas eintragen', 'Sparen', 'Fixkosten', 'Berichte', 'Einstellungen', 'Aussehen', 'Backup', 'Kategorien', 'PIN und Sperre'];
const TARGETS = ['.kopf-wert', '.plus', 'main .sparen-link', '.leiste a[href="#/fixkosten"]', '.leiste a[href="#/berichte"]', '.kopf a[href="#/einstellungen"]', 'main > .block:first-child',
  'main a[href="#/einstellungen/backup"]', 'main a[href="#/einstellungen/kategorien"]', 'main a[href="#/einstellungen/sicherheit"]'];
const tour = (page: Page) => page.getByRole('dialog');
const next = (page: Page) => tour(page).getByRole('button', { name: 'Weiter' }).click();

/** Liegt das Licht auf der richtigen Stelle, und ist die Karte ganz zu sehen, ohne sie zu verdecken? */
async function placement(page: Page, target: string): Promise<string[]> {
  return page.evaluate((selector) => {
    const box = (el: Element) => el.getBoundingClientRect();
    const el = document.querySelector(selector);
    if (!el) return ['Stelle fehlt'];
    const t = box(el);
    const l = box(document.querySelector('.tour-licht')!);
    const cardEl = document.querySelector<HTMLElement>('.tour-karte')!;
    const c = box(cardEl);
    const found: string[] = [];
    // Am Bildschirmrand bleiben 4 px frei, damit der Rahmen zu sehen ist.
    if (l.left > t.left + 5 || l.top > t.top + 5 || l.right < t.right - 5 || l.bottom < t.bottom - 5) found.push('Licht daneben');
    if (l.width > t.width + 60 || l.height > t.height + 130) found.push('Licht zu groß');
    if (c.left < 0 || c.top < 0 || c.right > innerWidth || c.bottom > innerHeight) found.push('Karte ragt hinaus');
    if (c.top < l.bottom && c.bottom > l.top) found.push('Karte verdeckt die Stelle');
    if (innerHeight > 500 && cardEl.scrollHeight > cardEl.clientHeight + 1) found.push('Karte muss rollen');
    for (const b of cardEl.querySelectorAll('button')) if (box(b).height < 43.5) found.push(`zu klein: ${b.textContent}`);
    return found;
  }, target);
}

test('Rundgang läuft nach der Einrichtung einmal durch', async ({ page }) => {
  await setup(page, { salary: '2500', fix: { Miete: '800' }, tour: true });
  for (const [i, title] of TITLES.entries()) {
    await expect(tour(page).getByRole('heading', { name: title, exact: true })).toBeVisible();
    await expect(tour(page)).toContainText(`${i + 1} von ${TITLES.length}`);
    if (i < TITLES.length - 1) await next(page);
  }
  await tour(page).getByRole('button', { name: 'Zurück' }).click();
  await expect(tour(page).getByRole('heading', { name: 'Kategorien' })).toBeVisible();
  await next(page);
  await tour(page).getByRole('button', { name: 'Fertig' }).click();
  await expect(tour(page)).toBeHidden();
  await expect(page.locator('h1')).toHaveText('Übersicht');
  await page.reload();
  await unlock(page);
  await expect(page.getByRole('button', { name: 'Neuer Eintrag' })).toBeVisible();
  await expect(tour(page)).toBeHidden();
});

test('Rundgang: Unterbrechung, Abbruch und Neustart aus den Einstellungen', async ({ page }) => {
  await setup(page, { tour: true });
  await next(page);
  await next(page);
  await page.reload();
  await unlock(page);
  await expect(tour(page).getByRole('heading', { name: TITLES[0]! })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(tour(page)).toBeHidden();
  await expect(page.locator('h1')).toHaveText('Übersicht');

  await page.goto('./#/einstellungen');
  await page.getByRole('button', { name: /^Einweisung/ }).click();
  await expect(tour(page).getByRole('heading', { name: TITLES[0]! })).toBeVisible();
  await next(page);
  await tour(page).getByRole('button', { name: 'Überspringen' }).click();
  await expect(tour(page)).toBeHidden();
  await expect(page.locator('h1')).toHaveText('Einstellungen');
  await page.getByRole('link', { name: /^Kategorien/ }).click();
  await expect(page.locator('h1')).toHaveText('Kategorien');
});

for (const colorScheme of ['light', 'dark'] as const) {
  test(`Rundgang zeigt auf die richtigen Stellen, ${colorScheme === 'dark' ? 'dunkel' : 'hell'} @nur-chromium`, async ({ page }) => {
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    await setup(page, { salary: '2500', fix: { Miete: '800' }, tour: true });
    for (const [i, title] of TITLES.entries()) {
      await expect(tour(page).getByRole('heading', { name: title, exact: true })).toBeVisible();
      for (const [width, height] of [[360, 640], [430, 932], [740, 360], [1280, 800]] as const) {
        await page.setViewportSize({ width, height });
        await expect.poll(() => placement(page, TARGETS[i]!), { message: `${title} bei ${width}×${height}`, timeout: 2000 }).toEqual([]);
      }
      const { violations } = await new AxeBuilder({ page }).include('.tour').withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
      expect.soft(violations.map((v) => v.id), title).toEqual([]);
      if (i < TITLES.length - 1) await next(page);
    }
  });
}
