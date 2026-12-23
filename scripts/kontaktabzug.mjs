// Setzt Screenshots nebeneinander. Aufruf: node scripts/kontaktabzug.mjs <ordner> <ziel.png> <name> …
import { existsSync, readFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

const [dir, target, ...names] = process.argv.slice(2);
const browser = await chromium.launch();
const page = await browser.newPage();
const images = names.filter((n) => existsSync(`${dir}/${n}.png`))
  .map((n) => `<img src="data:image/png;base64,${readFileSync(`${dir}/${n}.png`).toString('base64')}">`);
await page.setContent(`<style>body{margin:0;padding:16px;display:inline-flex;gap:16px;align-items:start;background:#8a9490}img{width:360px;display:block}</style>${images.join('')}`);
await page.locator('body').screenshot({ path: target });
await browser.close();
