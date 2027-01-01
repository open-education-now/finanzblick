import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { addExpense, setup } from './helpers.ts';

const ROUTES = ['uebersicht', 'ausgaben', 'einnahmen/gehalt', 'einnahmen/sonstiges', 'fixkosten', 'berichte/tag/2027-03-06', 'berichte/monat/2027-03', 'berichte/jahr/2027', 'berichte/frei/2027-02-01/2027-03-31', 'einstellungen', 'einstellungen/backup', 'einstellungen/farben', 'einstellungen/kategorien', 'einstellungen/monatsbeginn', 'einstellungen/sicherheit', 'einstellungen/installation'];

/** Findet Überläufe, zu kleine Tippflächen und Felder, die das iPhone zum Zoomen bringen. */
async function layoutProblems(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const found: string[] = [];
    const width = document.documentElement.clientWidth;
    if (document.documentElement.scrollWidth > width) found.push(`Seite ist ${document.documentElement.scrollWidth} statt ${width} breit`);
    const root = document.querySelector('dialog[open]') ?? document.body;
    for (const el of root.querySelectorAll<HTMLElement>('*')) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0 || el.closest('.nur-vorlesen') || el.closest('svg')) continue;
      const name = `${el.tagName}.${el.className} „${(el.textContent ?? '').slice(0, 25)}“`;
      if (r.right > width + 0.5 || r.left < -0.5) found.push(`ragt hinaus: ${name}`);
      if (el.childElementCount === 0 && el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 1 && !el.matches('input, .datei-name')) found.push(`Text läuft über: ${name}`);
      if (el.matches('button, a, select, input:not([type=checkbox], [type=radio]), summary') && (r.height < 43.5 || r.width < 43.5)) found.push(`zu klein (${Math.round(r.width)}×${Math.round(r.height)}): ${name}`);
      if (el.matches('input, select') && parseFloat(getComputedStyle(el).fontSize) < 16) found.push(`Schrift unter 16 px: ${name}`);
    }
    return [...new Set(found)];
  });
}

async function savings(page: Page, check: (where: string) => Promise<void>): Promise<void> {
  await page.goto('./#/sparen');
  await check('Sparen, leer');
  const create = async (fields: Record<string, string>) => {
    await page.getByRole('button', { name: 'Neuer Spartopf' }).click();
    const form = page.getByRole('dialog', { name: 'Neuer Spartopf' });
    for (const [label, value] of Object.entries(fields)) await form.getByLabel(label).fill(value);
    return form;
  };
  const form = await create({ Name: 'Anschaffungen und Notgroschen für später', 'Ziel in Euro': '123.456,78', 'Bis wann': '2028-09-30', 'Schon gespart': '45.678,90' });
  await expect(form.getByText(/brauchst du/)).toBeVisible();
  await check('Neuer Spartopf');
  await form.getByRole('button', { name: 'Speichern' }).click();
  const more: Array<Record<string, string>> = [{ Name: 'Urlaub', 'Ziel in Euro': '1.500', 'Bis wann': '2027-08-31', 'Rate im Monat': '120' }, { Name: 'Notgroschen', 'Ziel in Euro': '500', 'Schon gespart': '500' }];
  for (const fields of more) {
    await (await create(fields)).getByRole('button', { name: 'Speichern' }).click();
    await expect(page.getByRole('dialog')).toBeHidden();
  }
  await check('Sparen');
  await page.getByRole('link', { name: /^Urlaub/ }).click();
  await check('Spartopf');
  for (const name of ['Einzahlen', 'Entnehmen', 'Topf bearbeiten', 'Topf auflösen', 'Topf löschen']) {
    await page.getByRole('button', { name }).click();
    await check(name);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toBeHidden();
  }
  await page.getByRole('button', { name: /^monatlich/ }).click();
  await check('Sparrate bearbeiten');
  await page.keyboard.press('Escape');
  for (const route of ['uebersicht', 'fixkosten', 'berichte/monat/2027-03']) {
    await page.goto(`./#/${route}`);
    await check(`${route} mit Spartöpfen`);
  }
}

const PARTS: Array<[string, string[]]> = [['Reiter', ROUTES.slice(0, 5)], ['Berichte', ROUTES.slice(5, 9)], ['Einstellungen', ROUTES.slice(9)], ['Dialoge', []], ['Sparen', []]];

for (const scheme of ['light', 'dark'] as const) for (const [part, routes] of PARTS) {
  test(`${part} bei 360 und 430 px, ${scheme === 'dark' ? 'dunkel' : 'hell'} @nur-chromium`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
    await setup(page, { salary: '12500', fix: { Miete: '1.800', Strom: '75', GEZ: '55,08' }, start: { year: 2026, month: 1 } });
    await addExpense(page, '1234,56', 'Lebensmittel', { date: '2027-03-06', note: 'Ein ziemlich langer Notiztext für den Großeinkauf' });
    await addExpense(page, '3,10', 'Auto', { date: '2027-03-06' });
    const check = async (where: string) => {
      for (const width of [360, 430]) {
        await page.setViewportSize({ width, height: 740 });
        expect.soft(await layoutProblems(page), `${where} bei ${width} px`).toEqual([]);
      }
      const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
      expect.soft(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).slice(0, 4).join(' | ')}`), where).toEqual([]);
    };
    for (const route of routes) {
      await page.goto(`./#/${route}`);
      await check(route);
    }
    if (part === 'Sparen') return savings(page, check);
    if (part !== 'Dialoge') return;
    await page.goto('./#/uebersicht');
    await check('Übersicht ohne Budgets');
    const budget = async (name: string, amount: string) => {
      await page.getByRole('button', { name: /^(Monatsbudget festlegen|Budgets bearbeiten)$/ }).click();
      await page.getByRole('dialog').getByRole('button', { name: new RegExp(`^${name}`) }).click();
      await page.getByLabel('Budget pro Monat in Euro').fill(amount);
      await page.getByRole('button', { name: 'Speichern' }).click();
      await expect(page.getByRole('dialog')).toBeHidden();
    };
    for (const [name, amount] of [['Lebensmittel', '1.234,55'], ['Auto', '3,10'], ['Miete', '99.999,99'], ['Strom', '75000']] as const) await budget(name, amount);
    await check('Übersicht mit Budgets');
    await page.getByRole('button', { name: 'Budgets bearbeiten' }).click();
    await check('Budgetliste');
    await page.getByRole('button', { name: 'Schließen' }).click();
    await page.getByRole('list', { name: 'Budgets' }).getByRole('button', { name: /^Lebensmittel/ }).click();
    await check('Kategorie mit Budget');
    await page.getByRole('button', { name: 'Budget ändern' }).click();
    await check('Budget ändern');
    await page.getByRole('button', { name: 'Schließen' }).click();
    await page.getByRole('button', { name: 'Neuer Eintrag' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Lebensmittel', exact: true }).click();
    await page.getByLabel('Betrag in Euro').fill('12345,67');
    await check('Eintragen mit Budgethinweis');
    await page.getByRole('button', { name: 'Schließen' }).click();
    await page.getByRole('button', { name: 'Neuer Eintrag' }).click();
    await check('Eintragen');
    await page.getByRole('dialog').getByRole('button', { name: 'GEZ' }).click();
    await check('Eintragen, Fixkosten');
    await page.getByRole('button', { name: 'Schließen' }).click();
    await page.getByRole('button', { name: /Monat wählen/ }).click();
    await check('Monatswahl');
    await page.reload();
    await check('Sperre');
  });
}

test('lässt sich nur mit der Tastatur bedienen @nur-chromium', async ({ page }) => {
  await setup(page);
  await page.getByRole('button', { name: 'Neuer Eintrag' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByLabel('Betrag in Euro')).toBeFocused();
  await page.keyboard.type('9,99');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Space');
  await page.getByLabel('Betrag in Euro').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(page.getByRole('button', { name: 'Neuer Eintrag' })).toBeFocused();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();
});
