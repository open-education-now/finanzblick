import { expect, type Page } from '@playwright/test';

export const PIN = '482915';
export const MARCH = new Date('2027-03-21T10:00:00+01:00');

interface Options {
  now?: Date;
  salary?: string;
  fix?: Record<string, string>;
  start?: { month: number; year: number };
  /** Zusätzlich zur Vorauswahl angetippte Kategorien. */
  categories?: string[];
  /** Rundgang stehen lassen statt überspringen. */
  tour?: boolean;
}

const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];

export async function pickMonth(page: Page, year: number, month: number): Promise<void> {
  await page.getByRole('button', { name: /Monat wählen/ }).click();
  const dialog = page.getByRole('dialog', { name: 'Monat wählen' });
  for (;;) {
    const shown = Number(await dialog.locator('strong').textContent());
    if (shown === year) break;
    await dialog.getByRole('button', { name: shown > year ? 'Vorheriges Jahr' : 'Nächstes Jahr' }).click();
  }
  await dialog.getByRole('button', { name: `${MONTHS[month - 1]} ${year}` }).click();
  await expect(dialog).toBeHidden();
}

/** Durchläuft den ersten Start über die Oberfläche. Gibt den Wiederherstellungscode zurück. */
export async function setup(page: Page, { now = MARCH, salary, fix = {}, start, categories = ['Auto'], tour = false }: Options = {}): Promise<string> {
  await page.clock.setFixedTime(now);
  await page.goto('./');
  await page.getByLabel('Neue PIN').fill(PIN);
  await page.getByLabel('PIN wiederholen').fill(PIN);
  await page.getByRole('button', { name: 'Weiter' }).click();
  await expect(page.getByTestId('code')).toBeVisible();
  const blocks = await page.getByTestId('code').locator('span').allTextContents();
  await page.getByLabel('Zur Kontrolle').fill(blocks.at(-1)!);
  await page.getByRole('button', { name: 'Ich habe den Code notiert' }).click();
  await expect(page.getByRole('heading', { name: 'Dein Einkommen' })).toBeVisible();
  if (start) await pickMonth(page, start.year, start.month);
  if (salary) {
    await page.getByLabel('Betrag (netto)').fill(salary);
    await page.getByRole('button', { name: 'Weiter', exact: true }).click();
  } else await page.getByRole('button', { name: 'Überspringen' }).click();
  await expect(page.getByRole('heading', { name: 'Deine Kategorien' })).toBeVisible();
  for (const name of categories) await page.getByRole('button', { name, exact: true }).click();
  await page.getByRole('button', { name: 'Weiter', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Deine Fixkosten' })).toBeVisible();
  for (const [name, amount] of Object.entries(fix)) await page.getByLabel(`${name}, Betrag in Euro`).fill(amount);
  await page.getByRole('button', { name: 'Fertig' }).click();
  if (!tour) await skipTour(page);
  await expect(page.getByRole('heading', { name: 'Übersicht' })).toBeVisible();
  return blocks.join('-');
}

export async function skipTour(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Überspringen' }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
}

export async function unlock(page: Page, pin = PIN): Promise<void> {
  await page.getByLabel('PIN oder Passwort').fill(pin);
  await page.getByRole('button', { name: 'Entsperren' }).click();
}

export async function addExpense(page: Page, amount: string, category: string, extra: { date?: string; note?: string } = {}): Promise<void> {
  await page.getByRole('button', { name: 'Neuer Eintrag' }).click();
  const dialog = page.getByRole('dialog', { name: 'Neuer Eintrag' });
  await dialog.getByLabel('Betrag in Euro').fill(amount);
  await dialog.getByRole('button', { name: category, exact: true }).click();
  if (extra.date) await dialog.getByLabel('Datum').fill(extra.date);
  if (extra.note) await dialog.getByLabel('Notiz').fill(extra.note);
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await expect(dialog).toBeHidden();
}

export async function goTo(page: Page, tab: string): Promise<void> {
  await page.getByRole('navigation', { name: 'Hauptbereiche' }).getByRole('link', { name: tab }).click();
  await expect(page.locator('h1')).toHaveText(tab === 'Berichte' ? 'Zusammenfassungen' : tab);
}
/** Betrag in der App-Schreibweise mit geschütztem Leerzeichen. */
export const euro = (s: string) => `${s}\u00a0€`;
