import { expect, test } from '@playwright/test';
import { addExpense, euro, goTo, setup, unlock } from './helpers.ts';

const left = (page: import('@playwright/test').Page) => page.locator('.kopf-zahl');

test('Spartopf: anlegen, einzahlen, entnehmen, auflösen', async ({ page }) => {
  await setup(page, { salary: '2000', fix: { Miete: '800' }, start: { year: 2027, month: 3 } });
  await expect(left(page)).toHaveText(euro('1.200,00'));
  await page.getByRole('link', { name: /Spartopf anlegen/ }).click();
  await page.getByRole('button', { name: 'Neuer Spartopf' }).click();
  const form = page.getByRole('dialog', { name: 'Neuer Spartopf' });
  await form.getByRole('button', { name: 'Speichern' }).click();
  await expect(form.getByText('Bitte gib einen Namen ein.')).toBeVisible();
  await form.getByLabel('Name').fill('Urlaub');
  await form.getByLabel('Ziel in Euro').fill('1.500');
  await form.getByLabel('Bis wann').fill('2027-08-31');
  await form.getByLabel('Schon gespart').fill('300');
  await expect(form.getByText(`brauchst du ${euro('200,00')} im Monat`)).toBeVisible();
  await form.getByRole('button', { name: 'Übernehmen' }).click();
  await form.getByRole('button', { name: 'Speichern' }).click();
  await expect(form).toBeHidden();

  // Am 21. März ist die heutige Rate schon im Topf.
  await expect(left(page)).toHaveText(euro('500,00'));
  await page.getByRole('link', { name: /Urlaub/ }).click();
  await expect(page.getByText('Ziel voraussichtlich am 21. August 2027 erreicht.')).toBeVisible();

  await page.getByRole('button', { name: 'Einzahlen' }).click();
  const pay = page.getByRole('dialog', { name: 'Einzahlung' });
  await pay.getByLabel('Betrag in Euro').fill('50');
  await pay.getByRole('button', { name: 'Speichern' }).click();
  await expect(left(page)).toHaveText(euro('550,00'));

  await page.getByRole('button', { name: 'Entnehmen' }).click();
  const take = page.getByRole('dialog', { name: 'Entnahme' });
  await take.getByLabel('Betrag in Euro').fill('551');
  await take.getByRole('button', { name: 'Speichern' }).click();
  await expect(take.getByText(`Im Topf sind nur ${euro('550,00')}.`)).toBeVisible();
  await take.getByLabel('Betrag in Euro').fill('100');
  await take.getByRole('button', { name: 'Speichern' }).click();
  await expect(left(page)).toHaveText(euro('450,00'));

  // 2000 − 800 − 200 − 50 + 100
  await goTo(page, 'Übersicht');
  await expect(left(page)).toHaveText(euro('1.050,00'));
  await expect(page.locator('.kennzahlen')).toContainText(`Gespart${euro('150,00')}`);
  await addExpense(page, '100', 'Lebensmittel');
  await expect(left(page)).toHaveText(euro('950,00'));
  await goTo(page, 'Fixkosten');
  await expect(left(page)).toHaveText(euro('800,00'));
  await expect(page.getByRole('link', { name: /Sparraten/ })).toContainText('200,00');

  await page.getByRole('link', { name: /Sparraten/ }).click();
  await page.getByRole('link', { name: /Urlaub/ }).click();
  await page.getByRole('button', { name: 'Topf auflösen' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Auflösen' }).click();
  await expect(left(page)).toHaveText(euro('0,00'));
  await goTo(page, 'Übersicht');
  await expect(left(page)).toHaveText(euro('1.400,00'));
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(left(page)).toHaveText(euro('950,00'));
});

test('Sparrate ändern und Stand berichtigen', async ({ page }) => {
  await setup(page, { salary: '2000', start: { year: 2027, month: 3 } });
  await page.goto('#/sparen');
  await page.getByRole('button', { name: 'Neuer Spartopf' }).click();
  const form = page.getByRole('dialog', { name: 'Neuer Spartopf' });
  await form.getByLabel('Name').fill('Notgroschen');
  await form.getByLabel('Rate im Monat').fill('100');
  await form.getByLabel('Fälligkeitstag').selectOption('25');
  await form.getByRole('button', { name: 'Speichern' }).click();
  await page.getByRole('link', { name: /Notgroschen/ }).click();
  await expect(left(page)).toHaveText(euro('0,00'));

  await page.getByRole('button', { name: /monatlich/ }).click();
  const rate = page.getByRole('dialog', { name: 'Sparrate bearbeiten' });
  await expect(rate.getByText('Ins Monatsbudget einrechnen')).toBeHidden();
  await rate.getByLabel('Betrag in Euro').fill('150');
  await rate.getByRole('button', { name: 'Speichern' }).click();
  await page.getByRole('button', { name: /Ab diesem Monat/ }).click();
  await expect(page.getByRole('button', { name: /monatlich/ })).toContainText('150,00');

  await page.getByRole('button', { name: 'Topf bearbeiten' }).click();
  const edit = page.getByRole('dialog', { name: 'Topf bearbeiten' });
  await edit.getByLabel('Stand heute').fill('512,34');
  await edit.getByRole('button', { name: 'Speichern' }).click();
  await expect(left(page)).toHaveText(euro('512,34'));
  await goTo(page, 'Übersicht');
  await expect(left(page)).toHaveText(euro('1.850,00'));
  await expect(page.getByRole('link', { name: /1 Spartopf/ })).toContainText('512,34');
});

test('Nachträgliche Rate bucht nichts rückwirkend, leerer Stand wird abgelehnt, Sperre behält die Eingabe', async ({ page }) => {
  await setup(page, { salary: '1000', start: { year: 2027, month: 3 } });
  await page.goto('#/sparen');
  await page.getByRole('button', { name: 'Neuer Spartopf' }).click();
  await page.getByLabel('Name').fill('Auto');
  await page.getByLabel('Schon gespart').fill('100');
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.clock.setFixedTime(new Date('2027-03-21T10:30:00+01:00'));
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await unlock(page);
  await expect(page.getByLabel('Name')).toHaveValue('Auto');
  await expect(page.getByLabel('Schon gespart')).toHaveValue('100');
  await page.getByRole('button', { name: 'Speichern' }).click();

  await page.getByRole('link', { name: /Auto/ }).click();
  await page.getByRole('button', { name: 'Rate festlegen' }).click();
  const rate = page.getByRole('dialog', { name: 'Neue Sparrate' });
  await rate.getByLabel('Betrag in Euro').fill('30');
  await rate.getByLabel('Fälligkeitstag').selectOption('1');
  await expect(rate.getByText('Nächste Fälligkeit: 1. April 2027')).toBeVisible();
  await rate.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByText('Nächstes Mal am 1. April 2027')).toBeVisible();
  await expect(left(page)).toHaveText(euro('100,00'));

  await page.getByRole('button', { name: 'Topf bearbeiten' }).click();
  await page.getByLabel('Stand heute').fill('');
  await page.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByText('Bitte gib den Stand ein.')).toBeVisible();
  await page.getByRole('button', { name: 'Schließen' }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
  await goTo(page, 'Übersicht');
  await expect(left(page)).toHaveText(euro('1.000,00'));
});
