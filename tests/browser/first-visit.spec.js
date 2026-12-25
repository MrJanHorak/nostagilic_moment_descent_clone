import { test, expect } from '../helpers/browser-test.mjs';

const URL_ = 'http://127.0.0.1:5184/';
test('production: the menu links to privacy and credits, and a computer sees no device notice', async ({ page, context }) => {
  await page.goto(URL_); await expect(page.locator('#loading-screen')).toHaveCount(0);
  await expect(page.locator('#start-game-btn')).toBeVisible(); await expect(page.locator('#device-notice')).toHaveCount(0);
  const opened = context.waitForEvent('page'); await page.locator('#about-link').click();
  const about = await opened; await expect(about.getByRole('heading', { name: 'Privacy', exact: true })).toBeVisible();
  for (const link of await about.locator('a[href^="/"]').evaluateAll(links => links.map(link => link.href))) expect((await page.request.get(link)).ok(), link).toBe(true);
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true });
  test('production: the menu says what is needed to fly, and stays usable', async ({ page }) => {
    await page.goto(URL_); await expect(page.locator('#loading-screen')).toHaveCount(0);
    await expect(page.locator('#device-notice')).toBeInViewport(); await expect(page.locator('#device-notice')).toContainText('keyboard and mouse');
    await expect(page.locator('#start-game-btn')).toBeEnabled();
    expect(await page.evaluate(() => document.querySelector('.dk-menu').scrollWidth <= document.querySelector('.dk-menu').clientWidth), 'nothing runs off the side').toBe(true);
    await page.goto(`${URL_}about.html`); expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
});
