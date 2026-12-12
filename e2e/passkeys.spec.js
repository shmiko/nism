// Passkeys in a real browser, with Chromium's virtual authenticator (a platform
// passkey with user verification). The page is opened on localhost, because
// WebAuthn refuses an IP address as the RP ID.
const { test, expect } = require('@playwright/test');

const ORIGIN = 'http://localhost:3000';

test('a user with no second factor sets up a passkey at sign-in, then signs in with it alone', async ({ page, context, request }) => {
  const setup = await request.post(`${ORIGIN}/nism/v1/auth/setup`, { data: { username: 'pk-admin', password: 'violet-harbour-19-mint' } });
  let adminToken = setup.ok() ? (await setup.json()).token : null;
  test.skip(!adminToken, 'setup already done on a reused server');
  const user = `pk-user-${Date.now()}`;
  const created = await request.post(`${ORIGIN}/nism/v1/auth/users`, {
    headers: { authorization: `Bearer ${adminToken}` },
    data: { username: user, password: 'meadow-copper-44-fern', role: 'user' },
  });
  expect(created.ok()).toBeTruthy();

  const cdp = await context.newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true },
  });

  await page.goto(`${ORIGIN}/nism/ui`);
  await page.locator('.tab-btn[data-tab="soa"]').click();
  await page.locator('#loginUser').fill(user);
  await page.locator('#loginPass').fill('meadow-copper-44-fern');
  await page.locator('#loginBtn').click();

  await expect(page.locator('legend')).toHaveText('Set up multi-factor sign-in');
  await page.locator('#mfaChoosePasskeyBtn').click();
  await expect(page.locator('#mfaRecoveryCodes')).toContainText(/[A-Z2-7]{5}-[A-Z2-7]{5}/);
  await page.locator('#mfaCodesDoneBtn').click();
  await expect(page.locator('#logoutBtn')).toBeVisible();

  await page.locator('#mfaBtn').click();
  await expect(page.locator('#mfaBox')).toContainText('Multi-factor sign-in is on');
  await expect(page.locator('.remove-passkey-btn')).toHaveCount(1);

  await page.locator('#logoutBtn').click();
  await expect(page.locator('#passkeyLoginBtn')).toBeVisible();
  await page.locator('#passkeyLoginBtn').click();
  await expect(page.locator('#logoutBtn')).toBeVisible();

  // Password, then the passkey as the second step.
  await page.locator('#logoutBtn').click();
  await page.locator('#loginUser').fill(user);
  await page.locator('#loginPass').fill('meadow-copper-44-fern');
  await page.locator('#loginBtn').click();
  await page.locator('#mfaPasskeyBtn').click();
  await expect(page.locator('#logoutBtn')).toBeVisible();
});
