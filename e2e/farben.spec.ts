import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { contrast, schemeColors } from '../src/domain/colors.ts';
import { addExpense, setup, unlock } from './helpers.ts';

const rgb = (hex: string) => `rgb(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(', ')})`;
const hex = (color: string) => `#${color.match(/\d+/g)!.slice(0, 3).map((n) => Number(n).toString(16).padStart(2, '0')).join('')}`;
const background = (page: Page, selector: string) => page.locator(selector).evaluate((el) => getComputedStyle(el).backgroundColor);

test('Farbschema: Vorlage, Komplementärfarbe, bleibt nach Neustart, Standard', async ({ page }) => {
  await setup(page);
  const plus = await background(page, '.plus');
  await page.goto('./#/einstellungen');
  await page.getByRole('link', { name: /Farbschema/ }).click();
  await page.getByRole('button', { name: 'Blau', exact: true }).click();
  await page.getByRole('button', { name: 'Komplementär', exact: true }).click();
  await expect(page.getByText(/Gold liegt im Farbkreis genau gegenüber/)).toBeVisible();
  const blue = schemeColors({ hue: 258, pair: 'komplementaer' }, 'hell');
  await expect.poll(() => background(page, '.kopf')).toBe(rgb(blue.tanne!));
  await expect(page.locator('meta[name=theme-color]')).toHaveAttribute('content', blue.tanne!);

  // Auch der Sperrbildschirm und der nächste Start nutzen das Schema.
  await page.reload();
  await expect(page.getByLabel('PIN oder Passwort')).toBeVisible();
  expect(await background(page, '.einstieg-kopf')).toBe(rgb(blue.tanne!));
  await unlock(page);
  await expect(page.getByRole('button', { name: 'Blau', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.goto('./#/uebersicht');
  expect(await background(page, '.plus')).toBe(rgb(blue.kontrast!));

  await page.goto('./#/einstellungen/farben');
  await page.getByRole('button', { name: 'Standard wiederherstellen' }).click();
  await expect(page.getByRole('button', { name: 'Tanne', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.goto('./#/uebersicht');
  expect(await background(page, '.plus')).toBe(plus);
});

test('Farbregler zeigt sofort und speichert', async ({ page }) => {
  await setup(page);
  await page.goto('./#/einstellungen/farben');
  const slider = page.getByRole('slider', { name: 'Eigener Farbton' });
  await slider.focus();
  await page.keyboard.press('End');
  await expect(page.getByText('Gewählt: Pink')).toBeVisible();
  const pink = rgb(schemeColors({ hue: 359, pair: 'ton' }, 'hell').tanne!);
  await expect.poll(() => background(page, '.kopf')).toBe(pink);
  await page.reload();
  await unlock(page);
  await expect(slider).toHaveValue('359');
  expect(await background(page, '.kopf')).toBe(pink);
});

for (const colorScheme of ['light', 'dark'] as const) {
  test(`Farbschemata sind lesbar, ${colorScheme === 'dark' ? 'dunkel' : 'hell'} @nur-chromium`, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    await setup(page, { salary: '2500', fix: { Miete: '800' } });
    await addExpense(page, '20', 'Lebensmittel');
    for (const name of ['Violett', 'Rubin', 'Olive']) {
      await page.goto('./#/einstellungen/farben');
      await page.getByRole('button', { name, exact: true }).click();
      await page.getByRole('button', { name: 'Komplementär', exact: true }).click();
      await expect(page.getByRole('button', { name: 'Standard wiederherstellen' })).toBeVisible();
      for (const route of ['einstellungen/farben', 'uebersicht', 'berichte/monat/2027-03']) {
        await page.goto(`./#/${route}`);
        const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
        expect.soft(violations.map((v) => `${v.id}: ${v.nodes[0]?.html.slice(0, 120)}`), `${name}, ${route}`).toEqual([]);
      }
      // Gefüllte Knöpfe: im Formular und auf dem Sperrbildschirm.
      const button = async (label: string) => {
        const [text, fill] = await page.getByRole('button', { name: label }).evaluate((el) => [getComputedStyle(el).color, getComputedStyle(el).backgroundColor]);
        expect.soft(contrast(hex(text!), hex(fill!)), `${name}: ${label}`).toBeGreaterThan(4.5);
      };
      await page.getByRole('button', { name: 'Neuer Eintrag' }).click();
      await button('Speichern');
      await page.reload();
      await button('Entsperren');
      await unlock(page);
      await expect(page.locator('h1')).toHaveText('Zusammenfassungen');
    }
  });
}
