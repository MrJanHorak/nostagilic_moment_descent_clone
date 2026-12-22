import { test, expect } from '@playwright/test';

const EDITOR = 'http://127.0.0.1:5184/editor.html';

test('designer VR: the button appears only with a headset, and a failed start leaves the page working', async ({ page }) => {
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => Object.defineProperty(navigator, 'xr', { configurable: true, value: { isSessionSupported: async () => false } }));
  await page.goto(EDITOR);
  await expect(page.locator('#validation-title')).toContainText('Valid level');
  await expect(page.locator('#build-vr')).toBeHidden();
  await page.addInitScript(() => Object.defineProperty(navigator, 'xr', { configurable: true, value: { addEventListener() {}, isSessionSupported: async () => true, requestSession: async () => { throw new Error('No headset'); } } }));
  await page.goto(EDITOR);
  await page.getByRole('button', { name: 'Build in VR', exact: true }).click();
  await expect(page.locator('#notice')).toContainText('VR could not start');
  await page.getByRole('button', { name: 'New mine', exact: true }).click();
  await expect(page.locator('#validation-title')).toContainText('Valid level');
  expect(errors).toEqual([]);
});
