import { expect, test } from '@playwright/test';
import { addExpense, euro, goTo, pickMonth, setup, unlock } from './helpers.ts';

const FIX = { Miete: '800', Internet: '45', Strom: '75' };

test('Rechenbeispiel über die Oberfläche, samt Mieterhöhung ab April', async ({ page }) => {
  await setup(page, { salary: '2.500,00', fix: FIX, start: { year: 2027, month: 1 }, now: new Date('2027-04-30T10:00:00+02:00') });

  // GEZ: vierteljährlich, erstmals am 15.02.2027
  await goTo(page, 'Fixkosten');
  await pickMonth(page, 2027, 1);
  await page.getByRole('button', { name: 'Neuer Eintrag' }).click();
  const form = page.getByRole('dialog', { name: 'Neuer Eintrag' });
  await form.getByLabel('Betrag in Euro').fill('55,08');
  await form.getByRole('button', { name: 'GEZ', exact: true }).click();
  await expect(form.getByLabel('Rhythmus')).toHaveValue('3');
  await form.getByLabel('Fälligkeitstag').selectOption('15');
  await form.getByLabel('Erstmals fällig im').selectOption('2027-02');
  await form.getByRole('button', { name: 'Speichern' }).click();
  await expect(form).toBeHidden();

  // Ab April steigt die Miete
  await pickMonth(page, 2027, 4);
  await page.getByRole('button', { name: /Miete/ }).click();
  await page.getByLabel('Betrag in Euro').fill('850');
  await page.getByRole('button', { name: 'Speichern' }).click();
  await page.getByRole('button', { name: /Ab diesem Monat/ }).click();
  await expect(page.getByText('Ab April 2027 geändert')).toBeVisible();

  await goTo(page, 'Übersicht');
  await addExpense(page, '62,35', 'Lebensmittel', { date: '2027-03-06' });
  await addExpense(page, '18.90', 'Lebensmittel', { date: '2027-03-20' });
  const kopf = page.getByRole('banner');
  for (const [month, fixed, variable, left] of [
    [2, '975,08', '0,00', '1.524,92'], [3, '920,00', '81,25', '1.498,75'], [4, '970,00', '0,00', '1.530,00'],
  ] as const) {
    await pickMonth(page, 2027, month);
    await expect(kopf.locator('.kopf-zahl')).toHaveText(euro(left));
    await expect(kopf.locator('dd')).toHaveText([euro('2.500,00'), euro(fixed), euro(variable)]);
  }
});

test('Kreisdiagramm ist immer sichtbar und reagiert sofort auf Eintrag, Änderung, Löschung', async ({ page }) => {
  await setup(page);
  const donut = page.getByTestId('donut');
  const sum = page.getByTestId('donut-summe');
  await expect(donut).toBeInViewport({ ratio: 1 });
  await expect(sum).toHaveText(euro('0,00'));
  await page.evaluate(() => Object.assign(window, { nichtNeuGeladen: true }));

  await addExpense(page, '12,5', 'Lebensmittel', { note: 'Brot' });
  await expect(sum).toHaveText(euro('12,50'));
  await addExpense(page, '7,50', 'Auto');
  await expect(sum).toHaveText(euro('20,00'));
  await expect(donut.getByRole('button', { name: /^Lebensmittel:.*62,5/ })).toBeVisible();

  await donut.getByRole('button', { name: /^Lebensmittel/ }).press('Enter');
  const detail = page.getByRole('dialog', { name: 'Lebensmittel' });
  await expect(detail.getByText('62,5')).toBeVisible();
  await detail.getByRole('button', { name: /Brot/ }).click();
  await page.getByLabel('Betrag in Euro').fill('30');
  await page.getByRole('button', { name: 'Speichern' }).click();
  await expect(sum).toHaveText(euro('37,50'));

  await page.getByRole('main').getByRole('button', { name: /Brot/ }).click();
  await page.getByRole('button', { name: 'Ausgabe löschen' }).click();
  await expect(sum).toHaveText(euro('7,50'));
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(sum).toHaveText(euro('37,50'));
  expect(await page.evaluate(() => 'nichtNeuGeladen' in window)).toBe(true);
  await page.evaluate(() => { window.scrollTo(0, 0); });
  await expect(donut).toBeInViewport({ ratio: 1 });
});

test('Eintragen mit der Zahlentastatur in fünf Griffen', async ({ page }) => {
  await setup(page);
  await page.getByRole('button', { name: 'Neuer Eintrag' }).tap();
  for (const key of ['4', 'Komma', '2', '9']) await page.getByRole('button', { name: key, exact: true }).tap();
  await page.getByRole('button', { name: 'Lebensmittel', exact: true }).tap();
  await page.getByRole('button', { name: 'Speichern' }).tap();
  await expect(page.getByTestId('donut-summe')).toHaveText(euro('4,29'));
});

test('Betrag bearbeiten: die erste Taste ersetzt ihn, weitere hängen an', async ({ page }) => {
  await setup(page, { fix: { Miete: '800' } });
  await addExpense(page, '12,50', 'Lebensmittel');
  const amount = page.getByLabel('Betrag in Euro');
  const press = async (...keys: string[]) => {
    for (const key of keys) await page.getByRole('button', { name: key, exact: true }).tap();
  };
  await page.getByRole('button', { name: /12,50/ }).last().tap();
  await expect(amount).toHaveValue('12,50');
  await page.getByRole('dialog').getByRole('button', { name: 'Auto', exact: true }).tap();
  await press('3', '4');
  await expect(amount).toHaveValue('34');
  await amount.tap();
  await press('5', 'Komma', '5');
  await expect(amount).toHaveValue('5,5');
  await press('Letzte Ziffer löschen');
  await expect(amount).toHaveValue('5,');
  await amount.tap();
  await press('Letzte Ziffer löschen');
  await expect(amount).toHaveValue('');
  await press('7');
  await page.getByRole('button', { name: 'Speichern' }).tap();
  await expect(page.getByTestId('donut-summe')).toHaveText(euro('807,00'));
});

test('Formular erklärt Fehler und verliert nichts', async ({ page }) => {
  await setup(page);
  await page.getByRole('button', { name: 'Neuer Eintrag' }).click();
  const form = page.getByRole('dialog', { name: 'Neuer Eintrag' });
  await form.getByRole('button', { name: 'Speichern' }).click();
  await expect(form.getByText('Bitte gib einen Betrag ein.')).toBeVisible();
  await expect(form.getByText('Bitte wähle eine Kategorie.')).toBeVisible();
  await form.getByLabel('Betrag in Euro').fill('12,345');
  await form.getByRole('button', { name: 'Speichern' }).click();
  await expect(form.getByText(/verstehe ich nicht/)).toBeVisible();
  await expect(form.getByLabel('Betrag in Euro')).toHaveValue('12,345');
});

test('Kategorie gibt nur die Voreinstellung vor', async ({ page }) => {
  await setup(page);
  await page.getByRole('button', { name: 'Neuer Eintrag' }).click();
  const form = page.getByRole('dialog');
  const fix = form.getByRole('button', { name: 'Fixkosten', exact: true });
  await form.getByRole('button', { name: 'Miete' }).click();
  await expect(fix).toHaveAttribute('aria-pressed', 'true');
  await form.getByRole('button', { name: 'Auto' }).click();
  await expect(fix).toHaveAttribute('aria-pressed', 'false');
  await fix.click();
  await form.getByRole('button', { name: 'Lebensmittel' }).click();
  await expect(fix).toHaveAttribute('aria-pressed', 'true');
});

test('Fixkosten: nur ein Monat, aussetzen, beenden', async ({ page }) => {
  await setup(page, { fix: { Miete: '800' }, start: { year: 2027, month: 1 } });
  await goTo(page, 'Fixkosten');
  const value = page.locator('.kopf-zahl');
  await page.getByRole('button', { name: /Miete/ }).click();
  await page.getByLabel('Betrag in Euro').fill('700');
  await page.getByRole('button', { name: 'Speichern' }).click();
  await page.getByRole('button', { name: /Nur dieser Monat/ }).click();
  await expect(value).toHaveText(euro('700,00'));
  await page.getByRole('button', { name: 'Nächster Monat' }).click();
  await expect(value).toHaveText(euro('800,00'));
  await page.getByRole('button', { name: /Miete/ }).click();
  await page.getByRole('button', { name: 'Im April 2027 aussetzen' }).click();
  await expect(value).toHaveText(euro('0,00'));
  await page.getByRole('button', { name: 'Nächster Monat' }).click();
  await page.getByRole('button', { name: /Miete/ }).click();
  await page.getByRole('button', { name: 'Ab Mai 2027 beenden' }).click();
  await page.getByRole('button', { name: 'Beenden', exact: true }).click();
  await expect(value).toHaveText(euro('0,00'));
  await pickMonth(page, 2027, 2);
  await expect(value).toHaveText(euro('800,00'));
});

test('Gehalt: Sonderzahlung und Erhöhung lassen die Vergangenheit stehen', async ({ page }) => {
  await setup(page, { salary: '2500', start: { year: 2027, month: 1 } });
  await goTo(page, 'Einnahmen');
  await page.getByRole('main').getByRole('button', { name: /^März/ }).click();
  await page.getByLabel('Betrag (netto)').fill('4000');
  await page.getByRole('radio', { name: /Nur dieser Monat/ }).check();
  await page.getByRole('button', { name: 'Speichern' }).click();
  await page.getByRole('main').getByRole('button', { name: /^April/ }).click();
  await page.getByLabel('Betrag (netto)').fill('2600');
  await page.getByRole('button', { name: 'Speichern' }).click();
  for (const [m, v] of [['Februar', '2.500,00'], ['März', '4.000,00'], ['April', '2.600,00'], ['Dezember', '2.600,00']]) {
    await expect(page.getByRole('main').getByRole('button', { name: new RegExp(`^${m}`) })).toContainText(euro(v!));
  }
  await page.getByRole('link', { name: 'Sonstiges' }).click();
  await page.getByRole('button', { name: 'Einnahme eintragen' }).click();
  await page.getByLabel('Betrag in Euro').fill('50');
  await page.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.locator('.kopf-zahl')).toHaveText(euro('4.050,00'));
});

test('Berichte: Zeiträume, Balken und Filter', async ({ page }) => {
  await setup(page, { salary: '2500', fix: { Miete: '800' }, start: { year: 2027, month: 1 } });
  await addExpense(page, '20', 'Lebensmittel', { date: '2027-03-06' });
  await addExpense(page, '30', 'Auto', { date: '2027-03-06' });
  await goTo(page, 'Berichte');
  await expect(page.getByRole('heading', { name: 'Zusammenfassungen' })).toBeVisible();
  const value = page.locator('.kopf-zahl');
  await expect(value).toHaveText(euro('850,00'));
  await expect(page.getByRole('heading', { name: 'Vergleich mit Februar 2027' })).toBeVisible();

  await page.getByRole('button', { name: 'Filter', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Auto' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Lebensmittel' }).click();
  await page.getByRole('button', { name: 'Anzeigen' }).click();
  await expect(value).toHaveText(euro('50,00'));
  await page.getByRole('button', { name: 'Filter Auto entfernen' }).click();
  await expect(value).toHaveText(euro('20,00'));
  await page.getByRole('button', { name: 'Zurücksetzen' }).click();
  await expect(value).toHaveText(euro('850,00'));

  await page.getByRole('button', { name: 'Jahr', exact: true }).click();
  await expect(value).toHaveText(euro('2.450,00'));
  await expect(page.getByText(`Dazu geplant: ${euro('7.200,00')}`)).toBeVisible();
  await page.locator('a.spalte[aria-label^="März 2027"]').click();
  await expect(page).toHaveURL(/monat\/2027-03$/);
  await page.locator('a.spalte[aria-label^="6. März"]').click();
  await expect(page).toHaveURL(/tag\/2027-03-06$/);
  await expect(value).toHaveText(euro('50,00'));
  await page.getByRole('link', { name: 'Vor', exact: true }).click();
  await expect(value).toHaveText(euro('0,00'));
  await page.getByRole('button', { name: 'Frei', exact: true }).click();
  await page.getByLabel('Von').fill('2027-02-01');
  await expect(value).toHaveText(euro('1.650,00'));
});

test('Suche und Kategoriefilter in den Ausgaben', async ({ page }) => {
  await setup(page);
  await addExpense(page, '20', 'Lebensmittel', { note: 'Wochenmarkt' });
  await addExpense(page, '30', 'Auto', { note: 'Tanken' });
  await goTo(page, 'Ausgaben');
  await page.getByLabel('Ausgaben durchsuchen').fill('markt');
  await expect(page.getByRole('main').getByRole('button', { name: /Tanken/ })).toBeHidden();
  await expect(page.getByText('1 Treffer')).toBeVisible();
  await page.getByLabel('Ausgaben durchsuchen').fill('');
  await page.getByLabel('Nach Kategorie filtern').selectOption({ label: 'Auto' });
  await expect(page.getByRole('main').getByRole('button', { name: /Wochenmarkt/ })).toBeHidden();
});

test('Kategorien: anlegen, sortieren, archivieren statt löschen', async ({ page }) => {
  await setup(page, { categories: ['Kosmetik'] });
  await addExpense(page, '20', 'Kosmetik');
  await page.goto('./#/einstellungen/kategorien');
  await page.getByRole('button', { name: 'Neue Kategorie' }).click();
  await page.getByLabel('Name').fill('Garten');
  await page.getByRole('button', { name: 'Speichern' }).click();
  await page.getByRole('button', { name: 'Garten nach oben' }).click();
  await expect(page.getByRole('main').getByRole('listitem').nth(8)).toContainText('Garten');
  await page.getByRole('button', { name: /^Kosmetik.*bearbeiten$/ }).click();
  await expect(page.getByRole('button', { name: 'Löschen', exact: true })).toBeHidden();
  await page.getByRole('button', { name: 'Archivieren' }).click();
  await expect(page.getByRole('heading', { name: 'Archiviert' })).toBeVisible();
  await goTo(page, 'Übersicht');
  await expect(page.getByRole('list', { name: 'Legende' })).toContainText('Kosmetik');
  await page.getByRole('button', { name: 'Neuer Eintrag' }).click();
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Garten' })).toBeVisible();
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Kosmetik' })).toBeHidden();
});

test('bleibt nach dem Neuladen erhalten', async ({ page }) => {
  await setup(page);
  await addExpense(page, '19,99', 'Sonstiges');
  await page.reload();
  await unlock(page);
  await expect(page.getByTestId('donut-summe')).toHaveText(euro('19,99'));
});
