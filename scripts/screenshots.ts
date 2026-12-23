// Bilder aller Ansichten mit künstlichen Daten. Aufruf: npm run screenshots
import { mkdirSync } from 'node:fs';
import { chromium, type Page } from '@playwright/test';
import { addExpense, goTo, setup } from '../e2e/helpers.ts';

const OUT = process.argv[2] ?? 'screenshots';
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch();
const sizes = [{ width: 360, height: 640 }, { width: 430, height: 932 }];

async function run(size: { width: number; height: number }, colorScheme: 'light' | 'dark') {
  const context = await browser.newContext({
    viewport: size, colorScheme, hasTouch: true, isMobile: true, deviceScaleFactor: 2, locale: 'de-DE',
    timezoneId: 'Europe/Berlin', baseURL: 'http://localhost:4173/mein-repo/', userAgent: 'Test',
  });
  context.setDefaultTimeout(6000);
  const page = await context.newPage();
  const shot = async (name: string, fullPage = false) => {
    await page.waitForTimeout(280);
    await page.screenshot({ path: `${OUT}/${size.width}-${colorScheme === 'dark' ? 'dunkel' : 'hell'}-${name}.png`, fullPage });
  };
  await setup(page, {
    salary: '2500', start: { year: 2027, month: 1 },
    fix: { Miete: '800', Strom: '75', Internet: '45', GEZ: '55,08', Verträge: '32,99', Sport: '49' }, categories: ['Auto', 'Motorrad', 'Kosmetik', 'Sport'],
  });
  await shot('01-uebersicht-ohne-ausgaben');
  const rows: Array<[string, string, string, string]> = [
    ['62,35', 'Lebensmittel', '2027-03-06', 'Wochenmarkt'], ['18,90', 'Lebensmittel', '2027-03-20', ''],
    ['54,20', 'Auto', '2027-03-12', 'Tanken'], ['45', 'Kosmetik', '2027-03-17', ''], ['12,50', 'Sonstiges', '2027-03-20', 'Geburtstagskarte'],
    ['120', 'Motorrad', '2027-02-11', 'Reifen'], ['88,40', 'Lebensmittel', '2027-02-05', ''], ['64,10', 'Lebensmittel', '2027-01-15', ''],
  ];
  for (const [amount, category, date, note] of rows) await addExpense(page, amount, category, { date, note });
  await page.reload();
  await shot('02-sperre');
  await page.getByLabel('PIN oder Passwort').fill('482915');
  await page.getByRole('button', { name: 'Entsperren' }).click();
  await shot('03-uebersicht');
  await shot('03-uebersicht-ganz', true);
  await goTo(page, 'Ausgaben');
  await shot('04-ausgaben', true);
  await goTo(page, 'Einnahmen');
  await shot('05-einnahmen', true);
  await page.getByRole('link', { name: 'Sonstiges' }).click();
  await shot('05-einnahmen-sonstiges');
  await goTo(page, 'Fixkosten');
  await shot('06-fixkosten', true);
  await page.getByRole('button', { name: /Miete/ }).click();
  await shot('06-fixkosten-bearbeiten');
  await page.getByRole('button', { name: 'Schließen' }).click();
  await goTo(page, 'Berichte');
  await shot('07-berichte-monat', true);
  await page.getByRole('button', { name: 'Jahr', exact: true }).click();
  await shot('08-berichte-jahr', true);
  await page.getByRole('button', { name: 'Tag', exact: true }).click();
  await shot('08-berichte-tag', true);
  await page.getByRole('button', { name: 'Filter' }).click();
  await shot('09-filter');
  await page.getByRole('button', { name: 'Schließen' }).click();
  await page.getByRole('button', { name: 'Neuer Eintrag' }).click();
  await shot('10-eintragen');
  await page.getByRole('dialog').getByRole('button', { name: 'GEZ' }).click();
  await shot('11-eintragen-fix');
  await page.getByRole('button', { name: 'Schließen' }).click();
  for (const [route, name] of [['', '12-einstellungen'], ['/backup', '13-backup'], ['/farben', '17-farben'], ['/kategorien', '14-kategorien'], ['/sicherheit', '15-sicherheit'], ['/installation', '16-installation']]) {
    await page.goto(`./#/einstellungen${route}`);
    await shot(name!, true);
  }
  await context.close();
}

const wide = async (page: Page) => page.screenshot({ path: `${OUT}/pc-uebersicht.png` });
await Promise.all(sizes.flatMap((s) => (['light', 'dark'] as const).map((c) => run(s, c))));
const pc = await browser.newPage({ viewport: { width: 1280, height: 800 }, locale: 'de-DE', baseURL: 'http://localhost:4173/mein-repo/' });
await setup(pc, { salary: '2500', fix: { Miete: '800', Strom: '75' } });
await addExpense(pc, '62,35', 'Lebensmittel');
await wide(pc);
await browser.close();
