import { defineConfig, devices } from '@playwright/test';

const url = 'http://localhost:4173/mein-repo/';

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  workers: 8,
  timeout: 25_000,
  expect: { timeout: 4_000 },
  reporter: [['list']],
  use: { baseURL: url, locale: 'de-DE', timezoneId: 'Europe/Berlin', trace: 'off', actionTimeout: 5_000 },
  webServer: { command: 'node scripts/serve.mjs', url, reuseExistingServer: true },
  projects: [
    // Handygrößen mit Touch, aber ohne Handy-Kennung: Sonst käme erst die Installationsseite.
    { name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 360, height: 640 }, hasTouch: true, isMobile: true, userAgent: 'Test' } },
    // Engine von Safari. Ersetzt keinen Test auf einem echten iPhone.
    { name: 'webkit', grepInvert: /@nur-chromium/, use: { ...devices['Desktop Safari'], viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, userAgent: 'Test' } },
  ],
});
