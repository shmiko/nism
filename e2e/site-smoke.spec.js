const { test, expect } = require('@playwright/test');

test('health endpoint is available', async ({ request }) => {
  const response = await request.get('/nism/v1/health');
  expect(response.ok()).toBeTruthy();
  expect(await response.json()).toMatchObject({ status: 'healthy' });
});

test('main UI loads and navigation activates the ISM panel', async ({ page }) => {
  await page.goto('/nism/ui');
  await expect(page).toHaveTitle('GRC Command Center');
  await expect(page.locator('.tab-btn[data-tab="home"]')).toHaveClass(/active/);

  await expect.poll(() => page.evaluate(() => typeof window.switchGrcTab)).toBe('function');
  // ISM is no longer a top-level tab button: it lives in the "AU Core" menu.
  await page.locator('#auCoreBtn').click();
  await expect(page.locator('#auCoreBtn')).toHaveAttribute('aria-expanded', 'true');
  await page.locator('.au-menu-item[data-au-id="asd-ism"]').click();
  await expect(page.locator('#tab-explorer')).toBeVisible();
  await expect(page.locator('.tab-btn[data-tab="home"]')).not.toHaveClass(/active/);
  await expect(page.locator('#auCoreActiveTag')).toHaveText('ISM');
});
