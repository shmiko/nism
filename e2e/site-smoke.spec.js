const { test, expect } = require('@playwright/test');

test('health endpoint is available', async ({ request }) => {
  const response = await request.get('/nism/v1/health');
  expect(response.ok()).toBeTruthy();
  expect(await response.json()).toEqual({ status: 'healthy' });
});

test('main UI loads and navigation activates the ISM panel', async ({ page }) => {
  await page.goto('/nism/ui');
  await expect(page).toHaveTitle('GRC Command Center');
  await expect(page.locator('.tab-btn[data-tab="home"]')).toHaveClass(/active/);

  await expect.poll(() => page.evaluate(() => typeof window.switchGrcTab)).toBe('function');
  await page.locator('.tab-btn[data-tab="explorer"]').click();
  await expect(page.locator('.tab-btn[data-tab="explorer"]')).toHaveClass(/active/);
  await expect(page.locator('#tab-explorer')).toBeVisible();
});
