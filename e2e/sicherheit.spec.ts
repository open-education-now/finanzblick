import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { addExpense, euro, PIN, setup, unlock } from './helpers.ts';

const PASSWORD = 'blaue lampe im garten';

/** Tut so, als käme die App in den Hinter- oder Vordergrund. */
async function setHidden(page: Page, hidden: boolean) {
  await page.evaluate((h) => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => h });
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);
}

async function createBackup(page: Page): Promise<string> {
  await page.goto('./#/einstellungen/backup');
  await page.getByLabel('Backup-Passwort', { exact: true }).fill(PASSWORD);
  await page.getByLabel('Backup-Passwort wiederholen').fill(PASSWORD);
  await page.getByRole('button', { name: 'Backup vorbereiten' }).click();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Herunterladen' }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/backup-2027-03-21\.json$/);
  return readFileSync((await download.path())!, 'utf8');
}

const upload = async (page: Page, text: string, password = PASSWORD) => {
  await page.getByLabel('Backup-Datei').setInputFiles({ name: 'sicherung.json', mimeType: 'application/json', buffer: Buffer.from(text) });
  await page.getByLabel('Passwort der Datei').fill(password);
  await page.getByRole('button', { name: 'Datei prüfen' }).click();
};

async function deleteAll(page: Page) {
  await page.goto('./#/einstellungen');
  await page.getByRole('button', { name: 'Alle Daten löschen' }).click();
  await page.getByLabel(/Tippe zur Bestätigung/).fill('löschen');
  await page.getByRole('button', { name: 'Endgültig löschen' }).click();
  await expect(page.getByRole('heading', { name: 'Schütze deine Daten' })).toBeVisible();
}

test('Backup stellt nach dem Löschen aller Daten alles wieder her', async ({ page }) => {
  await setup(page, { salary: '2500', fix: { Miete: '800' } });
  await addExpense(page, '62,35', 'Lebensmittel', { note: 'Wochenmarkt' });
  const file = await createBackup(page);
  expect(file).not.toContain('Wochenmarkt');
  await expect(page.locator('.kopf-zahl')).toHaveText('21. März 2027');

  await deleteAll(page);

  await setup(page);
  await page.goto('./#/einstellungen/backup');
  await upload(page, file, 'falsches passwort');
  await expect(page.getByText('Das Passwort stimmt nicht')).toBeVisible();
  await upload(page, file.slice(0, 200));
  await expect(page.getByText('keine Backup-Datei')).toBeVisible();
  await upload(page, file);
  await expect(page.getByTestId('vorschau')).toContainText('1 Buchung, 2 Regeln');
  await page.getByRole('button', { name: /^Ersetzen/ }).click();
  await expect(page.getByText('Backup wiederhergestellt')).toBeVisible();
  await expect(page.getByText('vor einem Import')).toBeVisible();
  await page.goto('./#/uebersicht');
  await expect(page.locator('.kopf-zahl')).toHaveText(euro('1.637,65'));
  await expect(page.getByRole('main').getByRole('button', { name: /Wochenmarkt/ })).toBeVisible();
});

test('Zusammenführen erzeugt keine Doppelungen', async ({ page }) => {
  await setup(page, { fix: { Miete: '800' } });
  await addExpense(page, '10', 'Lebensmittel');
  const file = await createBackup(page);
  await page.goto('./#/uebersicht');
  await addExpense(page, '5', 'Auto');
  await page.goto('./#/einstellungen/backup');
  await upload(page, file);
  await expect(page.getByText('Es ist schon alles vorhanden.')).toBeVisible();
  await page.getByRole('button', { name: /^Zusammenführen/ }).click();
  await expect(page.getByText('Backup zusammengeführt')).toBeVisible();
  await page.goto('./#/uebersicht');
  await expect(page.getByTestId('donut-summe')).toHaveText(euro('815,00'));
});

test('Backup direkt beim ersten Start', async ({ page }) => {
  await setup(page, { fix: { Miete: '800' } });
  const file = await createBackup(page);
  await deleteAll(page);
  await page.getByLabel('Neue PIN').fill(PIN);
  await page.getByLabel('PIN wiederholen').fill(PIN);
  await page.getByRole('button', { name: 'Weiter' }).click();
  await expect(page.getByTestId('code')).toBeVisible();
  const last = await page.getByTestId('code').locator('span').last().textContent();
  await page.getByLabel('Zur Kontrolle').fill(last!);
  await page.getByRole('button', { name: 'Ich habe den Code notiert' }).click();
  await page.getByRole('button', { name: /Ich habe schon ein Backup/ }).click();
  await upload(page, file);
  await page.getByRole('button', { name: /^Ersetzen/ }).click();
  await expect(page.getByTestId('donut-summe')).toHaveText(euro('800,00'));
});

test('sperrt nach Fehlversuchen und setzt die PIN mit dem Code zurück', async ({ page }) => {
  const code = await setup(page);
  await addExpense(page, '3', 'Auto');
  await page.reload();
  for (let i = 0; i < 5; i++) {
    await unlock(page, '000000');
    await expect(page.getByText(i < 4 ? 'Das war nicht richtig.' : /Zu viele Fehlversuche/)).toBeVisible();
    await expect(page.getByLabel('PIN oder Passwort')).toHaveValue('');
  }
  await expect(page.getByRole('button', { name: 'Entsperren' })).toBeDisabled();
  await page.getByRole('button', { name: 'PIN vergessen?' }).click();
  await page.getByLabel('Wiederherstellungscode').fill(code.toLowerCase());
  await page.getByLabel('Neue PIN').fill('730184');
  await page.getByLabel('PIN wiederholen').fill('730184');
  await page.getByRole('button', { name: 'PIN zurücksetzen' }).click();
  await expect(page.getByTestId('donut-summe')).toHaveText(euro('3,00'));
});

test('sperrt nach zwei Minuten im Hintergrund, Eingabe geht weiter', async ({ page }) => {
  await setup(page);
  await page.getByRole('button', { name: 'Neuer Eintrag' }).click();
  await page.getByLabel('Betrag in Euro').fill('8,8');
  await setHidden(page, true);
  await page.clock.setFixedTime(new Date('2027-03-21T10:01:30+01:00'));
  await setHidden(page, false);
  await expect(page.getByLabel('Betrag in Euro')).toBeVisible();
  await setHidden(page, true);
  await page.clock.setFixedTime(new Date('2027-03-21T10:04:00+01:00'));
  await setHidden(page, false);
  await expect(page.getByRole('button', { name: 'Entsperren' })).toBeVisible();
  await unlock(page);
  await expect(page.getByLabel('Betrag in Euro')).toHaveValue('8,8');
  await page.getByRole('button', { name: '0', exact: true }).click();
  await expect(page.getByLabel('Betrag in Euro')).toHaveValue('8,80');
});

test('erinnert an ein fälliges Backup', async ({ page }) => {
  await setup(page);
  await addExpense(page, '5', 'Auto');
  await expect(page.getByText('Zeit für ein Backup')).toBeHidden();
  await page.clock.setFixedTime(new Date('2027-03-29T10:00:00+02:00'));
  await page.reload();
  await unlock(page);
  await expect(page.getByText('Zeit für ein Backup')).toBeVisible();
});

test('CSV-Export warnt und passt zu Excel', async ({ page }) => {
  await setup(page);
  await addExpense(page, '1234,56', 'Auto', { note: 'Reparatur' });
  await page.goto('./#/einstellungen');
  await page.getByRole('button', { name: 'CSV-Datei erstellen' }).click();
  await expect(page.getByRole('dialog')).toContainText('nicht verschlüsselt');
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Trotzdem erstellen' }).click()]);
  const bytes = readFileSync((await download.path())!);
  expect([...bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
  expect(bytes.toString('utf8')).toContain('21.03.2027;Ausgabe;variabel;Auto;Reparatur;-1234,56;gebucht');
});

test('in der Datenbank steht nichts im Klartext', async ({ page }) => {
  await setup(page, { salary: '2500', fix: { Miete: '800' } });
  await addExpense(page, '62,35', 'Lebensmittel', { note: 'Wochenmarkt' });
  const dump = await page.evaluate(async () => {
    let text = JSON.stringify(localStorage);
    for (const { name } of await indexedDB.databases()) {
      const db = await new Promise<IDBDatabase>((ok) => { const r = indexedDB.open(name!); r.onsuccess = () => ok(r.result); });
      for (const store of db.objectStoreNames) {
        const rows = await new Promise<unknown[]>((ok) => { const r = db.transaction(store).objectStore(store).getAll(); r.onsuccess = () => ok(r.result as unknown[]); });
        const walk = (v: unknown): string => v instanceof Uint8Array ? new TextDecoder('latin1').decode(v) : v && typeof v === 'object' ? Object.entries(v).map(([k, x]) => k + ':' + walk(x)).join(' ') : String(v);
        text += rows.map(walk).join('\n');
      }
      db.close();
    }
    return text;
  });
  expect(dump).toContain('vault');
  for (const s of ['Wochenmarkt', 'Miete', 'Lebensmittel', 'Gehalt', '6235', '80000', '250000', PIN, 'amount']) expect(dump, s).not.toContain(s);
});
