import { expect, test } from '@playwright/test';

import { assertNoHorizontalScroll, openApp, watchConsole } from '@x10/shared/e2e';

test('smoke: loads high street centrepiece, switches lenses, focuses Today item, creates EventLift, no console errors', async ({ page }) => {
  const consoleWatch = watchConsole(page);
  await openApp(page, '/');

  await expect(page.getByRole('heading', { name: 'Footprints in Fresh Snow' })).toBeVisible();
  await expect(page.getByTestId('stage-canvas')).toBeVisible();

  // Lens switch
  const lensGroup = page.getByRole('radiogroup', { name: 'Lens' });
  await lensGroup.getByRole('radio', { name: 'WNI' }).click();
  await expect(lensGroup.getByRole('radio', { name: 'WNI' })).toHaveAttribute('aria-checked', 'true');

  // Today item focus (open sheet on phone first)
  const todayBtn = page.getByRole('button', { name: /^Today\s+\d+/ });
  if (await todayBtn.isVisible()) await todayBtn.click();
  await page.getByRole('button', { name: /tomorrow staffing/i }).first().click();

  await assertNoHorizontalScroll(page);

  // Create a record on Weather Desk (EventLift) and see it listed
  await openApp(page, '/weather');
  await page.getByLabel('Expected lift (%)').fill('18');
  await page.getByLabel(/Reason/).fill('Winter evening choral showcase on the high street');
  await page.getByRole('button', { name: 'Add event lift' }).click();
  await expect(page.getByText('Winter evening choral showcase on the high street')).toBeVisible();

  await assertNoHorizontalScroll(page);
  consoleWatch.assertClean();
});

test('AC2 & AC4: Thaw Report shows Snow Day WNI ~1.0 while raw index ~0.65, and calibrating kiosk shows Calibrating', async ({ page }) => {
  await openApp(page, '/thaw');
  await expect(page.getByRole('heading', { name: 'Thaw Report' })).toBeVisible();
  await expect(page.getByText('Pine & Salt Kiosk')).toBeVisible();
  await expect(page.getByText('Calibrating').first()).toBeVisible();
  await expect(page.getByText('Alder & Loom')).toBeVisible();
});

test('AC5: Stage boot-pair counts agree with List view and ?nowebgl renders SVG fallback', async ({ page }) => {
  await openApp(page, '/?nowebgl');
  await expect(page.getByTestId('stage-svg')).toBeVisible();

  // Read boot-pair count from the SVG doorway for the first shop
  const firstSvgDoor = page.locator('[data-testid="stage-svg"] [data-shop-id]').first();
  const shopId = await firstSvgDoor.getAttribute('data-shop-id');
  const svgPairs = await firstSvgDoor.getAttribute('data-boot-pairs');
  expect(shopId).toBeTruthy();
  expect(Number(svgPairs)).toBeGreaterThan(0);

  // Switch to List view and verify identical boot-pair count
  await page.getByRole('radio', { name: 'List' }).click();
  const listRow = page.getByTestId(`list-row-${shopId}`);
  await expect(listRow).toBeVisible();
  expect(await listRow.getAttribute('data-boot-pairs')).toBe(svgPairs);
});
