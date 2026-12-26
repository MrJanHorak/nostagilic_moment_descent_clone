import { test, expect } from '../helpers/browser-test.mjs';

test('production: the title music starts after the first click, and a mission brings its own', async ({ page }) => {
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  const asked = []; page.on('request', request => { if (request.url().includes('/music/')) asked.push(new URL(request.url()).pathname); });
  await page.addInitScript(() => Object.defineProperty(Object.prototype, 'levelManager', { configurable: true, set(value) {
    Object.defineProperty(this, 'levelManager', { value, writable: true, configurable: true, enumerable: true });
    (window.owners ??= []).push(this);
  } }));
  await page.goto('http://127.0.0.1:5184/');
  await expect(page.locator('#loading-screen')).toHaveCount(0);
  expect(asked, 'nothing is fetched before the player acts').toEqual([]);
  await page.mouse.click(4, 4);
  const track = () => page.evaluate(() => window.owners.find(owner => owner.soundtrack)?.soundtrack.current ?? null);
  await expect.poll(track, { timeout: 15000 }).toBe('menu');
  await page.evaluate(() => { const game = window.owners.find(owner => owner.soundtrack); window.title = game.soundtrack.playing; });
  await page.locator('#select-level-btn').click(); await page.waitForTimeout(300);
  expect(await page.evaluate(() => { const { playing } = window.owners.find(owner => owner.soundtrack).soundtrack; return playing === window.title && !playing.ended; }), 'the title music plays on in the mission list').toBe(true);
  await page.evaluate(() => { const game = window.owners.find(owner => owner.soundtrack); game.selectLevel(game.levelManager.levels.findIndex(level => level.campaignOrder === 1)); });
  await expect.poll(track, { timeout: 15000 }).toMatch(/^(exploring|combat)$/);
  await expect.poll(() => page.evaluate(() => !!window.owners.find(owner => owner.soundtrack).audioManager.sounds.menu), { timeout: 15000, message: 'the title track is dropped after its fade' }).toBe(false);
  expect(asked).toContain('/music/exploring.mp3'); expect(asked).not.toContain('/music/escape.mp3');
  expect(errors).toEqual([]);
});
