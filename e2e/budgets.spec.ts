import { expect, test, type Page } from '@playwright/test';
import { addExpense, euro, PIN, pickMonth, setup, unlock } from './helpers.ts';

const block = (page: Page) => page.getByRole('list', { name: 'Budgets' });
const row = (page: Page, name: string) => block(page).getByRole('button', { name: new RegExp(`^${name}`) });

async function setFirst(page: Page, name: string, amount: string) {
  await page.getByRole('button', { name: /^(Monatsbudget festlegen|Budgets bearbeiten)$/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: new RegExp(`^${name}`) }).click();
  await page.getByLabel('Budget pro Monat in Euro').fill(amount);
  await page.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
}

test('Budget festlegen, verbrauchen, überschreiten, ändern, entfernen', async ({ page }) => {
  await setup(page, { salary: '2500', fix: { Miete: '800' } });
  await expect(block(page)).toBeHidden();
  await setFirst(page, 'Lebensmittel', '300');
  await expect(row(page, 'Lebensmittel')).toContainText(`noch ${euro('300,00')} von ${euro('300,00')}`);
  await expect(page.getByRole('button', { name: 'Monatsbudget festlegen' })).toBeHidden();
  await expect(row(page, 'Lebensmittel')).toBeInViewport();
  await expect(page.getByRole('button', { name: 'Budgets bearbeiten' })).toBeFocused();

  await addExpense(page, '220', 'Lebensmittel');
  await expect(row(page, 'Lebensmittel')).toContainText(`noch ${euro('80,00')} von ${euro('300,00')}`);
  await expect(page.locator('.kopf-zahl')).toHaveText(euro('1.480,00'));

  // Hinweis beim Eintragen, vor und nach dem Betrag
  await page.getByRole('button', { name: 'Neuer Eintrag' }).click();
  const form = page.getByRole('dialog');
  await form.getByRole('button', { name: 'Lebensmittel', exact: true }).click();
  await expect(form.locator('.budget-hinweis')).toHaveText(`Budget: noch ${euro('80,00')} von ${euro('300,00')}`);
  await form.getByLabel('Betrag in Euro').fill('80');
  await expect(form.locator('.budget-hinweis')).toHaveText('Budget: danach aufgebraucht');
  await form.getByLabel('Betrag in Euro').fill('80,01');
  await expect(form.locator('.budget-hinweis')).toContainText(`danach ${euro('0,01')} darüber`);
  await form.getByRole('button', { name: 'Auto', exact: true }).click();
  await expect(form.locator('.budget-hinweis')).toBeHidden();
  await form.getByRole('button', { name: 'Lebensmittel', exact: true }).click();
  await form.getByRole('button', { name: 'Speichern' }).click();
  await expect(row(page, 'Lebensmittel')).toContainText('Überschritten');
  await expect(row(page, 'Lebensmittel')).toContainText(`${euro('0,01')} über dem Budget von ${euro('300,00')}`);

  // Eine vorhandene Buchung zählt beim Bearbeiten nicht doppelt
  await page.getByRole('button', { name: /220,00/ }).first().click();
  await expect(page.getByRole('dialog')).toContainText(`danach ${euro('0,01')} darüber`);
  await page.getByRole('button', { name: 'Schließen' }).click();

  await row(page, 'Lebensmittel').click();
  await page.getByRole('button', { name: 'Budget ändern' }).click();
  await expect(page.getByLabel('Budget pro Monat in Euro')).toHaveValue('300,00');
  await page.getByLabel('Budget pro Monat in Euro').fill('0');
  await page.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByText('Der Betrag muss größer als 0 sein.')).toBeVisible();
  await page.getByLabel('Budget pro Monat in Euro').fill('350');
  await page.getByRole('button', { name: 'Speichern' }).click();
  await expect(row(page, 'Lebensmittel')).toContainText(`noch ${euro('49,99')} von ${euro('350,00')}`);

  await page.reload();
  await unlock(page, PIN);
  await row(page, 'Lebensmittel').click();
  await page.getByRole('button', { name: 'Budget ändern' }).click();
  await page.getByRole('button', { name: 'Budget entfernen' }).click();
  await expect(block(page)).toBeHidden();
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(row(page, 'Lebensmittel')).toBeVisible();
});

test('Budgets: Fixkosten, andere Monate, Umbenennen und Archivieren', async ({ page }) => {
  await setup(page, { salary: '2500', fix: { Miete: '800' }, start: { year: 2027, month: 1 } });
  await setFirst(page, 'Miete', '700');
  await expect(row(page, 'Miete')).toContainText(`davon Fixkosten ${euro('800,00')}`);
  await setFirst(page, 'Freizeit', '50');

  await page.getByRole('button', { name: 'Nächster Monat' }).click();
  await expect(row(page, 'Miete')).toContainText(`geplant ${euro('800,00')} von ${euro('700,00')}`);
  await expect(row(page, 'Miete')).not.toContainText('Überschritten');
  await pickMonth(page, 2027, 2);
  await expect(block(page)).toBeHidden();
  await page.getByRole('list', { name: 'Legende' }).getByRole('button', { name: /^Miete/ }).click();
  await expect(page.getByRole('button', { name: 'Budget ab März 2027 ändern' })).toBeVisible();
  await page.getByRole('button', { name: 'Schließen' }).click();
  await pickMonth(page, 2027, 3);

  await page.getByRole('button', { name: 'Neuer Eintrag' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Freizeit', exact: true }).click();
  await page.getByLabel('Datum').fill('2027-04-02');
  await expect(page.locator('.budget-hinweis')).toContainText('Budget April: geplant');
  await page.getByRole('button', { name: 'Schließen' }).click();

  await row(page, 'Freizeit').click();
  await expect(page.getByRole('dialog')).toContainText('noch keine Ausgaben');
  await page.getByRole('button', { name: 'Schließen' }).click();

  // Umbenennen behält das Budget, Archivieren beendet es
  await page.goto('./#/einstellungen/kategorien');
  await page.getByRole('button', { name: /^Freizeit.*bearbeiten$/ }).click();
  await page.getByLabel('Name').fill('Hobby');
  await page.getByRole('button', { name: 'Speichern' }).click();
  await page.goto('./#/uebersicht');
  await expect(row(page, 'Hobby')).toContainText(`von ${euro('50,00')}`);
  await page.goto('./#/einstellungen/kategorien');
  await page.getByRole('button', { name: /^Miete.*bearbeiten$/ }).click();
  await page.getByRole('button', { name: 'Archivieren' }).click();
  await page.goto('./#/uebersicht');
  await expect(row(page, 'Hobby')).toBeVisible();
  await expect(row(page, 'Miete')).toBeHidden();
});

test('Budget über die Zahlentastatur: die erste Ziffer ersetzt den alten Betrag', async ({ page, isMobile }) => {
  test.skip(!isMobile);
  await setup(page);
  await setFirst(page, 'Lebensmittel', '300');
  await row(page, 'Lebensmittel').click();
  await page.getByRole('button', { name: 'Budget ändern' }).click();
  for (const key of ['2', '5', '0']) await page.getByRole('button', { name: key, exact: true }).click();
  await expect(page.getByLabel('Budget pro Monat in Euro')).toHaveValue('250');
  await page.getByLabel('Budget pro Monat in Euro').click();
  await page.getByRole('button', { name: '4', exact: true }).click();
  await expect(page.getByLabel('Budget pro Monat in Euro')).toHaveValue('4');
});

test('Erstes Budget aus einem früheren Monat: der Fokus bleibt beim Blättern stehen', async ({ page }) => {
  await setup(page, { fix: { Miete: '800' }, start: { year: 2027, month: 1 } });
  await pickMonth(page, 2027, 2);
  await page.getByRole('list', { name: 'Legende' }).getByRole('button', { name: /^Miete/ }).click();
  await page.getByRole('button', { name: 'Schließen' }).click();
  await setFirst(page, 'Lebensmittel', '300');
  const next = page.getByRole('button', { name: 'Nächster Monat' });
  await next.focus();
  await page.keyboard.press('Enter');
  await expect(row(page, 'Lebensmittel')).toBeVisible();
  await expect(next).toBeFocused();
});

test('Schalter an den Fixkosten: zählt zum Budget oder nicht', async ({ page }) => {
  await setup(page, { salary: '2500' });
  await setFirst(page, 'Auto', '200');
  await page.getByRole('button', { name: 'Neuer Eintrag' }).click();
  const form = page.getByRole('dialog');
  const toggle = form.getByLabel('Ins Monatsbudget einrechnen');
  await form.getByLabel('Betrag in Euro').fill('144');
  await form.getByRole('button', { name: 'Auto', exact: true }).click();
  await form.getByRole('button', { name: 'Fixkosten', exact: true }).click();
  await expect(toggle).toBeChecked();
  await form.getByLabel('Rhythmus').selectOption('12');
  await expect(toggle).not.toBeChecked();
  await form.getByLabel('Bezeichnung').fill('Steuer');
  await form.getByRole('button', { name: 'Speichern' }).click();
  await expect(row(page, 'Auto')).toContainText(`noch ${euro('200,00')} von ${euro('200,00')}`);
  await expect(row(page, 'Auto')).toContainText(`${euro('144,00')} Fixkosten nicht eingerechnet`);
  await expect(page.locator('.kopf-zahl')).toHaveText(euro('2.356,00'));

  await page.goto('./#/fixkosten');
  await page.getByRole('button', { name: /Steuer/ }).first().click();
  await expect(toggle).not.toBeChecked();
  await toggle.check();
  await form.getByLabel('Rhythmus').selectOption('6');
  await expect(toggle).toBeChecked();
  await form.getByLabel('Rhythmus').selectOption('12');
  await form.getByRole('button', { name: 'Speichern' }).click();
  await page.getByRole('button', { name: /^Ab diesem Monat/ }).click();
  await page.goto('./#/uebersicht');
  await expect(row(page, 'Auto')).toContainText(`noch ${euro('56,00')} von ${euro('200,00')}`);
  await expect(page.locator('.kopf-zahl')).toHaveText(euro('2.356,00'));
});
