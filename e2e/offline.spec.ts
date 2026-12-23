import { spawn } from 'node:child_process';
import { appendFileSync, cpSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { STORAGE_PREFIX } from '../src/config.ts';
import { addExpense, euro, setup, unlock } from './helpers.ts';

test.describe('Offline @nur-chromium', () => {
  test('startet im Flugmodus und speichert Einträge', async ({ page, context }) => {
    await setup(page);
    await page.evaluate(async () => { await navigator.serviceWorker.ready; });
    await context.setOffline(true);
    await page.reload();
    await unlock(page);
    await addExpense(page, '4,20', 'Lebensmittel');
    await page.close();
    const restarted = await context.newPage();
    await restarted.clock.setFixedTime(new Date('2027-03-21T11:00:00+01:00'));
    await restarted.goto('./');
    await unlock(restarted);
    await expect(restarted.getByTestId('donut-summe')).toHaveText(euro('4,20'));
    expect(await restarted.evaluate(() => document.fonts.check('16px "Figtree Variable"'))).toBe(true);
  });

  test('bleibt auf den eigenen Pfad begrenzt und lässt fremde Caches in Ruhe', async ({ page }) => {
    await page.goto('./robots.txt');
    await page.evaluate(async () => { await (await caches.open('andere-app-v1')).put('/x', new Response('y')); });
    await page.goto('./');
    const result = await page.evaluate(async () => {
      const r = await navigator.serviceWorker.ready;
      return { scope: new URL(r.scope).pathname, caches: await caches.keys(), dbs: (await indexedDB.databases()).map((d) => d.name) };
    });
    expect(result.scope).toBe('/mein-repo/');
    expect(result.caches).toContain('andere-app-v1');
    for (const name of [...result.caches.filter((c) => c !== 'andere-app-v1'), ...result.dbs]) expect(name).toContain(STORAGE_PREFIX);
  });

  test('meldet eine neue Version und lädt erst auf Knopfdruck neu', async ({ browser }, info) => {
    // Eigener Server mit einer Kopie der App, damit wirklich eine neue Version ausgeliefert wird.
    const copy = info.outputPath('app');
    cpSync('dist', copy, { recursive: true });
    const server = spawn(process.execPath, ['scripts/serve.mjs', '4174', '/mein-repo/', copy]);
    const baseURL = 'http://localhost:4174/mein-repo/';
    const context = await browser.newContext({ ...info.project.use, baseURL });
    const page = await context.newPage();
    try {
      await expect.poll(() => fetch(baseURL).then((r) => r.ok, () => false)).toBe(true);
      await setup(page);
      await page.evaluate(async () => { await navigator.serviceWorker.ready; });
      await page.reload();
      await unlock(page);
      await page.getByRole('button', { name: 'Neuer Eintrag' }).click();
      await page.getByLabel('Betrag in Euro').fill('7');
      appendFileSync(`${copy}/sw.js`, '\n// neu');
      await page.evaluate(async () => { await (await navigator.serviceWorker.ready).update(); });
      await expect(page.getByText('Neue Version verfügbar')).toBeAttached();
      await expect(page.getByLabel('Betrag in Euro')).toHaveValue('7');
      await page.getByRole('dialog').getByRole('button', { name: 'Lebensmittel' }).click();
      await page.getByRole('button', { name: 'Speichern' }).click();
      await page.getByRole('button', { name: 'Aktualisieren' }).click();
      await unlock(page);
      await expect(page.getByTestId('donut-summe')).toHaveText(euro('7,00'));
      await expect(page.getByText('Neue Version verfügbar')).toBeHidden();
    } finally {
      await context.close();
      server.kill();
    }
  });
});

test('baut keine Verbindung zu fremden Servern auf und verbietet sie', async ({ page }) => {
  const foreign: string[] = [];
  const problems: string[] = [];
  page.on('request', (r) => { if (!/^(http:\/\/localhost:4173\/mein-repo\/|blob:|data:)/.test(r.url())) foreign.push(r.url()); });
  page.on('console', (m) => { // Safari kennt die Android-Angabe im Viewport nicht und meldet das harmlos.
    if (m.type() === 'error' && !m.text().includes('interactive-widget')) problems.push(m.text()); });
  page.on('pageerror', (e) => problems.push(e.message));
  await setup(page, { salary: '2500', fix: { Miete: '800' } });
  for (const tab of ['ausgaben', 'einnahmen', 'fixkosten', 'berichte/jahr/2027', 'einstellungen', 'einstellungen/backup', 'einstellungen/kategorien']) {
    await page.goto(`./#/${tab}`);
    await expect(page.locator('h1')).toBeVisible();
  }
  expect(foreign).toEqual([]);
  expect(problems).toEqual([]);
  expect(await page.evaluate(() => fetch('https://example.com').then(() => 'erlaubt', () => 'blockiert'))).toBe('blockiert');
  await expect(page.locator('meta[name=robots]')).toHaveAttribute('content', /noindex/);
});

test('Manifest ist vollständig', async ({ page, request }) => {
  await page.goto('./');
  const manifest = await (await request.get('manifest.webmanifest')).json();
  expect(manifest).toMatchObject({ lang: 'de', display: 'standalone', scope: './', start_url: './' });
  for (const icon of manifest.icons) expect((await request.get(icon.src)).ok()).toBe(true);
  expect(manifest.icons.some((i: { purpose: string }) => i.purpose === 'maskable')).toBe(true);
  expect((await request.get('apple-touch-icon.png')).ok()).toBe(true);
});
