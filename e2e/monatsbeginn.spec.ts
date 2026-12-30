import { expect, test, type Page } from '@playwright/test';
import { addExpense, euro, goTo, PIN, setup, unlock } from './helpers.ts';

const left = (page: Page) => page.locator('.kopf-zahl');

async function beginOn(page: Page, day: string) {
  await page.goto('./#/einstellungen/monatsbeginn');
  await page.getByLabel('Beginn').selectOption(day);
  await page.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByText(`Monat beginnt am ${day}.`)).toBeVisible();
}

test('Monat beginnt am Zahltag, bleibt nach dem Neustart und lässt sich rückgängig machen', async ({ page }) => {
  await setup(page, { salary: '2500', fix: { Miete: '800' }, start: { year: 2027, month: 1 } });
  await addExpense(page, '100', 'Lebensmittel', { date: '2027-02-27' });
  await addExpense(page, '50', 'Lebensmittel', { date: '2027-03-10' });
  await expect(left(page)).toHaveText(euro('1.650,00'));

  await beginOn(page, '26');
  await page.goto('./#/uebersicht');
  await expect(page.getByRole('button', { name: /Monat wählen/ })).toContainText('26. Februar – 25. März');
  await expect(left(page)).toHaveText(euro('1.550,00'));
  await page.getByRole('button', { name: 'Nächster Monat' }).click();
  await expect(left(page)).toHaveText(euro('1.700,00'));
  await expect(page.locator('.kopf')).toContainText('Geplant');

  await goTo(page, 'Einnahmen');
  await expect(page.locator('main').getByRole('button', { name: /^April/ })).toContainText('am 26. März');
  await page.locator('main').getByRole('button', { name: /^April/ }).click();
  await page.getByLabel('Betrag (netto)').fill('2600');
  await page.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.locator('main').getByRole('button', { name: /^März/ })).toContainText(euro('2.500,00'));
  await expect(page.locator('main').getByRole('button', { name: /^April/ })).toContainText(euro('2.600,00'));

  await page.goto('./#/berichte/monat/2027-03');
  await expect(page.locator('.zeitwahl')).toContainText('März 2027');
  await expect(left(page)).toHaveText(euro('950,00'));
  await page.getByRole('link', { name: 'Vor', exact: true }).click();
  await expect(page.locator('.zeitwahl')).toContainText('April 2027');
  await page.getByRole('button', { name: 'Jahr', exact: true }).click();
  await expect(page.locator('.zeitwahl')).toContainText('26. Dezember 2026 – 25. Dezember 2027');

  await page.reload();
  await unlock(page, PIN);
  await page.goto('./#/uebersicht');
  await expect(left(page)).toHaveText(euro('1.550,00'));
});

test('Monatsbeginn: Rückgängig stellt Beginn und Zahltag wieder her', async ({ page }) => {
  await setup(page, { salary: '2500' });
  await beginOn(page, '26');
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await page.goto('./#/einnahmen/gehalt');
  await expect(page.locator('main').getByRole('button', { name: /^März/ })).toContainText('aktueller Monat');
  await expect(page.locator('main').getByRole('button', { name: /^März/ })).not.toContainText('26.');
  await page.goto('./#/einstellungen');
  await expect(page.getByRole('link', { name: /Monatsbeginn/ })).toContainText('wie im Kalender');
});

test('Fixkosten vor dem Monatswechsel heißen nach dem Monat, für den sie zählen', async ({ page }) => {
  await setup(page, { fix: { Miete: '800' }, start: { year: 2027, month: 1 } });
  await beginOn(page, '26');
  await page.goto('./#/fixkosten');
  await page.getByRole('button', { name: /^Miete/ }).click();
  await page.getByLabel('Fälligkeitstag').selectOption('28');
  await page.getByRole('button', { name: 'Speichern' }).click();
  await page.getByRole('button', { name: /^Ab diesem Monat/ }).click();
  await page.getByRole('button', { name: 'Nächster Monat' }).click();
  await page.getByRole('button', { name: /^Miete/ }).click();
  await page.getByRole('button', { name: 'Im April 2027 aussetzen' }).click();
  await expect(page.locator('main')).toContainText('ausgesetzt');
  await expect(left(page)).toHaveText(euro('0,00'));
  await page.getByRole('button', { name: 'Nächster Monat' }).click();
  await expect(left(page)).toHaveText(euro('800,00'));
});

test('Anderer Fälligkeitstag zählt je Monat genau einmal', async ({ page }) => {
  await setup(page, { fix: { Miete: '800' }, start: { year: 2027, month: 1 } });
  await beginOn(page, '26');
  await page.goto('./#/fixkosten');
  await page.getByRole('button', { name: 'Nächster Monat' }).click();
  for (const day of ['28', '1']) {
    await page.getByRole('button', { name: /^Miete/ }).click();
    await page.getByLabel('Fälligkeitstag').selectOption(day);
    await page.getByRole('button', { name: 'Speichern' }).click();
    await expect(page.getByRole('button', { name: /^Ab diesem Monat/ })).toContainText('Gilt ab April 2027');
    await page.getByRole('button', { name: /^Ab diesem Monat/ }).click();
    await expect(page.locator('main')).toContainText('Fällig im April');
    for (const step of ['Vorheriger Monat', 'Nächster Monat', 'Nächster Monat', 'Vorheriger Monat']) {
      await expect(left(page)).toHaveText(euro('800,00'));
      await page.getByRole('button', { name: step }).click();
    }
  }
});

test('Beginn korrigieren und zurückstellen lässt jedem Monat sein Gehalt', async ({ page }) => {
  await setup(page, { salary: '2500', start: { year: 2027, month: 1 } });
  await page.goto('./#/einnahmen/gehalt');
  await page.locator('main').getByRole('button', { name: /^März/ }).click();
  await page.getByLabel('Betrag (netto)').fill('2600');
  await page.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
  for (const day of ['25', '26', '1']) {
    await beginOn(page, day);
    await page.goto('./#/einnahmen/gehalt');
    await expect(page.locator('main').getByRole('button', { name: /^Februar/ })).toContainText(euro('2.500,00'));
    await expect(page.locator('main').getByRole('button', { name: /^März/ })).toContainText(euro('2.600,00'));
    await expect(left(page)).toHaveText(euro('2.600,00'));
  }
});

test('Gehalt: Zahltag erst später auf den Monatsbeginn stellen', async ({ page }) => {
  await setup(page, { salary: '2500' });
  await page.goto('./#/einstellungen/monatsbeginn');
  await page.getByLabel('Beginn').selectOption('26');
  await page.getByLabel(/Zahltag auch/).uncheck();
  await page.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByText('Monat beginnt am 26.')).toBeVisible();
  await page.goto('./#/einnahmen/gehalt');
  await page.locator('main').getByRole('button', { name: /^April/ }).click();
  await page.getByLabel('Zahltag').selectOption('26');
  await expect(page.getByText('Zahlung am 26. März, zählt für April 2027.')).toBeVisible();
  await page.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.locator('main').getByRole('button', { name: /^April/ })).toContainText('am 26. März');
  await expect(page.locator('main').getByRole('button', { name: /^Mai/ })).toContainText('am 26. April');
  await page.getByRole('button', { name: 'Nächster Monat' }).click();
  await expect(left(page)).toHaveText(euro('2.500,00'));
});

test('Neue jährliche Fixkosten: erste Fälligkeit liegt nicht vor dem Beginn', async ({ page }) => {
  await setup(page);
  await beginOn(page, '10');
  await page.goto('./#/fixkosten');
  await page.getByRole('button', { name: 'Fixkosten eintragen' }).click();
  await page.getByLabel('Rhythmus').selectOption('12');
  await expect(page.getByLabel('Erstmals fällig im')).toHaveValue('2027-04');
  await expect(page.getByText('Nächste Fälligkeit: 1. April 2027')).toBeVisible();
});

test('Zahltag im ersten Monat zurückstellen übersteht den Neustart', async ({ page }) => {
  await setup(page, { salary: '2500' });
  await beginOn(page, '26');
  await page.goto('./#/einnahmen/gehalt');
  await page.locator('main').getByRole('button', { name: /^März/ }).click();
  await page.getByLabel('Zahltag').selectOption('1');
  await page.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.locator('main').getByRole('button', { name: /^März/ })).toContainText('am 1. März');
  await page.reload();
  await unlock(page, PIN);
  await expect(left(page)).toHaveText(euro('2.500,00'));
  await expect(page.getByText(/nicht lesbar/)).toHaveCount(0);
});

test('Fälligkeitstag im ersten Monat zweimal ändern übersteht den Neustart', async ({ page }) => {
  await setup(page, { fix: { Miete: '800' } });
  await beginOn(page, '26');
  await page.goto('./#/fixkosten');
  for (const day of ['28', '3']) {
    await page.getByRole('button', { name: /^Miete/ }).click();
    await page.getByLabel('Fälligkeitstag').selectOption(day);
    await page.getByRole('button', { name: 'Speichern' }).click();
    await page.getByRole('button', { name: /^Ab diesem Monat/ }).click();
    await expect(page.getByRole('dialog')).toBeHidden();
    await expect(left(page)).toHaveText(euro('800,00'));
  }
  await page.reload();
  await unlock(page, PIN);
  await expect(left(page)).toHaveText(euro('800,00'));
});

test('Zahltag und Fälligkeitstag geändert, danach Beginn umgestellt: nichts fehlt, nichts zählt doppelt', async ({ page }) => {
  await setup(page, { salary: '2500', fix: { Miete: '800' }, start: { year: 2027, month: 1 } });
  await page.goto('./#/einnahmen/gehalt');
  await page.locator('main').getByRole('button', { name: /^März/ }).click();
  await page.getByLabel('Zahltag').selectOption('26');
  await page.getByLabel('Betrag (netto)').fill('2600');
  await page.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
  await page.goto('./#/fixkosten');
  await page.getByRole('button', { name: /^Miete/ }).click();
  await page.getByLabel('Fälligkeitstag').selectOption('28');
  await page.getByRole('button', { name: 'Speichern' }).click();
  await page.getByRole('button', { name: /^Ab diesem Monat/ }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
  for (const day of ['26', '10', '1']) {
    await beginOn(page, day);
    await page.goto('./#/uebersicht');
    // Verschiedene Beträge zeigen, ob eine Zahlung in einen anderen Monat gerutscht ist.
    for (const [amount, step] of [['1.800,00', 'Vorheriger Monat'], ['1.700,00', 'Nächster Monat'], ['1.800,00', 'Nächster Monat'], ['1.800,00', 'Vorheriger Monat']] as const) {
      await expect(left(page)).toHaveText(euro(amount));
      await page.getByRole('button', { name: step }).click();
    }
  }
  await page.reload();
  await unlock(page, PIN);
  await expect(left(page)).toHaveText(euro('1.800,00'));
  await expect(page.getByText(/nicht lesbar/)).toHaveCount(0);
});

test('Budget gilt nach dem Umstellen im laufenden Monat weiter', async ({ page }) => {
  await setup(page, { salary: '2500', now: new Date('2027-03-05T10:00:00+01:00') });
  await addExpense(page, '120', 'Lebensmittel');
  await page.getByRole('button', { name: 'Monatsbudget festlegen' }).click();
  await page.getByRole('dialog').getByRole('button', { name: /^Lebensmittel/ }).click();
  await page.getByLabel('Budget pro Monat in Euro').fill('300');
  await page.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
  const budget = page.getByRole('list', { name: 'Budgets' });
  for (const [day, month] of [['10', 'Februar'], ['26', 'März'], ['1', 'März']] as const) {
    await beginOn(page, day);
    await page.goto('./#/uebersicht');
    await expect(page.getByRole('button', { name: /Monat wählen/ })).toContainText(month);
    await expect(budget).toContainText(`noch ${euro('180,00')} von ${euro('300,00')}`);
    await page.getByRole('button', { name: 'Vorheriger Monat' }).click();
    await expect(budget).toBeHidden();
    await page.getByRole('button', { name: 'Nächster Monat' }).click();
  }
});
