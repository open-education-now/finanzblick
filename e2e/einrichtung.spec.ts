import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { euro, MARCH, PIN, skipTour, unlock } from './helpers.ts';

async function toCategories(page: Page) {
  await page.clock.setFixedTime(MARCH);
  await page.goto('./');
  await page.getByLabel('Neue PIN').fill(PIN);
  await page.getByLabel('PIN wiederholen').fill(PIN);
  await page.getByRole('button', { name: 'Weiter' }).click();
  await page.getByLabel('Zur Kontrolle').fill((await page.getByTestId('code').locator('span').last().textContent())!);
  await page.getByRole('button', { name: 'Ich habe den Code notiert' }).click();
  await page.getByRole('button', { name: 'Überspringen' }).click();
  await expect(page.getByRole('heading', { name: 'Deine Kategorien' })).toBeVisible();
}
const chip = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

test('Einrichtung: Kategorien abwählen, dazuwählen, eigene anlegen', async ({ page }) => {
  await toCategories(page);
  await expect(chip(page, 'Yoga')).toHaveCount(0);
  await expect(chip(page, 'Miete')).toHaveAttribute('aria-pressed', 'true');
  await chip(page, 'Miete').click();
  await chip(page, 'Baufinanzierung').click();
  await page.getByLabel('Name').fill('sonstiges');
  await chip(page, 'Hinzufügen').click();
  await expect(page.getByText('„Sonstiges“ ist immer dabei.').first()).toBeVisible();
  await page.getByLabel('Name').fill('Garten');
  await chip(page, 'Hinzufügen').click();
  await expect(chip(page, 'Garten')).toHaveAttribute('aria-pressed', 'true');
  // Nur eingetippt, nicht hinzugefügt: geht trotzdem nicht verloren.
  await page.getByLabel('Name').fill('Tennisverein');
  await chip(page, 'Jeden Monat').click();
  await chip(page, 'Weiter').click();

  await expect(page.getByLabel('Miete, Betrag in Euro')).toHaveCount(0);
  await expect(page.getByLabel('Garten, Betrag in Euro')).toHaveCount(0);
  await page.getByLabel('Baufinanzierung, Betrag in Euro').fill('900');
  await page.getByLabel('Tennisverein, Betrag in Euro').fill('30');
  // Zurück und wieder vor: Auswahl und Beträge bleiben.
  await chip(page, 'Zurück zu den Kategorien').click();
  await expect(chip(page, 'Tennisverein')).toHaveAttribute('aria-pressed', 'true');
  await chip(page, 'Handy').click();
  await chip(page, 'Weiter').click();
  await expect(page.getByLabel('Baufinanzierung, Betrag in Euro')).toHaveValue('900');
  await expect(page.getByLabel('Handy, Betrag in Euro')).toBeVisible();
  await chip(page, 'Fertig').click();
  await skipTour(page);
  await expect(page.getByTestId('donut-summe')).toHaveText(euro('930,00'));

  await page.reload();
  await unlock(page);
  await page.getByRole('button', { name: 'Neuer Eintrag' }).click();
  const form = page.getByRole('dialog');
  for (const name of ['Baufinanzierung', 'Garten', 'Tennisverein', 'Handy', 'Sonstiges']) await expect(form.getByRole('button', { name, exact: true })).toBeVisible();
  for (const name of ['Miete', 'Yoga', 'Wimpern']) await expect(form.getByRole('button', { name, exact: true })).toHaveCount(0);
});

test('Einrichtung: ganz ohne Auswahl und nach einer Unterbrechung', async ({ page }) => {
  await toCategories(page);
  await page.reload();
  await unlock(page);
  await chip(page, 'Überspringen').click();
  for (const name of ['Miete', 'Strom', 'Internet', 'GEZ', 'Verträge', 'Lebensmittel', 'Freizeit']) await chip(page, name).click();
  await chip(page, 'Weiter').click();
  await expect(page.getByText(/ist keine für Fixkosten/)).toBeVisible();
  await chip(page, 'Fertig').click();
  await skipTour(page);
  await page.getByRole('button', { name: 'Neuer Eintrag' }).click();
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Sonstiges', exact: true })).toBeVisible();
});

for (const colorScheme of ['light', 'dark'] as const) {
  test(`Kategorienauswahl ist lesbar und antippbar, ${colorScheme === 'dark' ? 'dunkel' : 'hell'} @nur-chromium`, async ({ page }) => {
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    await toCategories(page);
    await page.getByLabel('Name').fill('Ein recht langer eigener Kategoriename XY');
    await chip(page, 'Hinzufügen').click();
    await page.getByLabel('Name').fill('x');
    for (const width of [360, 430]) {
      await page.setViewportSize({ width, height: 740 });
      const problems = await page.evaluate(() => {
        const w = document.documentElement.clientWidth;
        return [...document.querySelectorAll<HTMLElement>('main *')].filter((el) => {
          const r = el.getBoundingClientRect();
          return r.width > 0 && (r.right > w + 0.5 || (el.matches('button, input') && r.height < 43.5));
        }).map((el) => el.outerHTML.slice(0, 100));
      });
      expect.soft(problems, `${width} px`).toEqual([]);
    }
    const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
    expect(violations.map((v) => `${v.id}: ${v.nodes[0]?.html.slice(0, 120)}`)).toEqual([]);
  });
}
