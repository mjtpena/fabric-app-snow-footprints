/**
 * Capture the 6 high-signal screenshots for Snow Footprints.
 * Run: SCREENSHOTS=1 npx playwright test e2e/screenshots.spec.ts
 */
import { test, type Page } from '@playwright/test';

import { openApp } from '@x10/shared/e2e';

type Shot = {
  filename: string;
  project: 'desktop' | 'phone';
  scheme: 'light' | 'dark';
  path: string;
  act?: (page: Page) => Promise<void>;
};

const SHOTS: Shot[] = [
  { filename: 'desktop-light-stage.png', project: 'desktop', scheme: 'light', path: '/' },
  { filename: 'desktop-dark-stage.png', project: 'desktop', scheme: 'dark', path: '/' },
  {
    filename: 'desktop-lens.png',
    project: 'desktop',
    scheme: 'light',
    path: '/',
    act: async (page) => {
      await page.getByRole('radiogroup', { name: 'Lens' }).getByRole('radio', { name: 'WNI' }).click();
      await page.getByRole('button', { name: /Snow Day/ }).click();
    },
  },
  { filename: 'desktop-tool.png', project: 'desktop', scheme: 'light', path: '/thaw' },
  { filename: 'phone-light-stage.png', project: 'phone', scheme: 'light', path: '/' },
  { filename: 'phone-dark-stage.png', project: 'phone', scheme: 'dark', path: '/' },
];

for (const s of SHOTS) {
  test.describe(`${s.filename}`, () => {
    test.use({ colorScheme: s.scheme });
    test(`capture ${s.filename}`, async ({ page }, info) => {
      test.skip(!process.env.SCREENSHOTS, 'Set SCREENSHOTS=1 to capture screenshots.');
      test.skip(info.project.name !== s.project, `only for ${s.project}`);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await openApp(page, s.path);
      await page.getByTestId('demo-banner').getByRole('button').first().click().catch(() => undefined);
      if (s.act) await s.act(page);
      await page.waitForTimeout(700);
      await page.screenshot({ path: `docs/redesign/${s.filename}`, fullPage: false });
    });
  });
}
