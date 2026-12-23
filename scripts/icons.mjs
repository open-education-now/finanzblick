// Erzeugt die PNG-Icons aus public/icon.svg. Aufruf: npm run icons
import { readFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

const svg = readFileSync('public/icon.svg', 'utf8');
// Maskable und Apple schneiden selbst zu: voller Hintergrund, Motiv in der sicheren Zone.
const full = svg.replace('rx="112"', '').replace('<g ', '<g transform="translate(51.2 51.2) scale(.8)" ');
const targets = [
  ['icon-192.png', 192, svg], ['icon-512.png', 512, svg],
  ['icon-maskable-192.png', 192, full], ['icon-maskable-512.png', 512, full],
  ['apple-touch-icon.png', 180, svg.replace('rx="112"', '')],
];
const browser = await chromium.launch();
const page = await browser.newPage();
for (const [name, size, source] of targets) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<style>body{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${source}`);
  await page.screenshot({ path: `public/${name}`, omitBackground: true });
}
await browser.close();
