import { test, expect } from '../helpers/browser-test.mjs';
import { fakeHeadset } from '../helpers/fake-headset.mjs';

// The production build in a stand-in headset: three.js runs a real session, both eyes are
// drawn and the controllers work. A crash here is a black headset for the player.
const TRIGGER = 0, STICK = 3, LOWER = 4, UPPER = 5;

/** @param {import('@playwright/test').Page} page */
function watch(page) {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  return errors;
}
const frames = (page, count = 5) => page.evaluate(n => window.headset.frames(n), count);
/** The title card covers the first seconds: a trigger skips it, then it fades. */
const skipCard = async page => { await page.evaluate(index => window.headset.tap('right', index), TRIGGER); await frames(page, 45); };
const lit = page => page.evaluate(() => window.headset.lit());

test.describe('VR session on a standalone headset', () => {
  test.use({ userAgent: 'Mozilla/5.0 (X11; Linux x86_64; Quest 3) AppleWebKit/537.36 (KHTML, like Gecko) OculusBrowser/35.0 Chrome/126.0.0.0 VR Safari/537.36' });

  test('production: enter VR from the main menu, pick a mission, fly, pause and leave', async ({ page }, info) => {
    const errors = watch(page);
    await page.addInitScript(fakeHeadset); await page.goto('http://127.0.0.1:5184/');
    await page.locator('#enter-vr').click();
    await page.waitForFunction(() => window.headset.session?.frames > 5);
    expect(await lit(page), 'the title card is dark around the edges').toBeGreaterThan(0.02);
    await skipCard(page);
    expect(await lit(page), 'the mission list and cabin are drawn').toBeGreaterThan(0.2);
    // The list opens on the next mission: the trigger starts it.
    await page.evaluate(index => window.headset.tap('right', index), TRIGGER); await frames(page, 10);
    await page.evaluate(() => { window.headset.hand('left').axes[3] = -1; window.headset.hand('right').axes[2] = 0.8; }); await frames(page, 20);
    await page.evaluate(() => { window.headset.hand('left').axes[3] = 0; window.headset.hand('right').axes[2] = 0; });
    expect(await lit(page), 'the mine is drawn').toBeGreaterThan(0.2);
    await page.evaluate(index => window.headset.tap('left', index), UPPER); await frames(page);
    // Down the pause menu and back up, then resume and leave.
    await page.evaluate(() => { window.headset.hand('left').axes[3] = 1; }); await frames(page);
    await page.evaluate(() => { window.headset.hand('left').axes[3] = 0; }); await frames(page);
    expect(await lit(page)).toBeGreaterThan(0.2);
    await page.evaluate(() => window.headset.session.end());
    await expect(page.locator('#enter-vr')).toBeVisible();
    await page.screenshot({ path: info.outputPath('after-vr.png') });
    expect(errors).toEqual([]);
  });

  test('production: finishing a mission or losing the ship shows its menu in the headset', async ({ page }) => {
    const errors = watch(page);
    // The built game has no handle to itself: catch it when it stores its level manager.
    await page.addInitScript(() => Object.defineProperty(Object.prototype, 'levelManager', { configurable: true, set(value) {
      Object.defineProperty(this, 'levelManager', { value, writable: true, configurable: true, enumerable: true });
      (window.owners ??= []).push(this);
    } }));
    await page.addInitScript(fakeHeadset); await page.goto('http://127.0.0.1:5184/');
    await expect(page.locator('#build-in-vr')).toHaveAttribute('href', '/editor.html');
    await expect(page.locator('#build-in-vr')).toBeVisible();
    await page.locator('#enter-vr').click();
    await page.waitForFunction(() => window.headset.session?.frames > 5);
    await skipCard(page);
    await page.evaluate(() => { window.game = window.owners.find(owner => owner.vr); });
    await expect(page.locator('#build-in-vr')).toBeHidden();
    await page.evaluate(index => window.headset.tap('right', index), TRIGGER); await frames(page, 10);
    expect(await page.evaluate(() => window.game.session.phase)).toBe('playing');
    /** One part's own pixels: the view with it, against the view without it. */
    const drawn = part => page.evaluate(async name => {
      const mesh = name === 'menu' ? window.game.vr.menu.mesh : window.game.vr.map.rooms, before = await window.headset.pixels();
      if (!mesh.visible) return 0;
      const { layers } = mesh, mask = layers.mask; layers.mask = 0; await window.headset.frames(3);
      const after = await window.headset.pixels(); layers.mask = mask; await window.headset.frames(3);
      let changed = 0; for (let i = 0; i < before.length; i += 4) if (Math.abs(before[i] - after[i]) + Math.abs(before[i + 1] - after[i + 1]) + Math.abs(before[i + 2] - after[i + 2]) > 24) changed++;
      return changed / (before.length / 4);
    }, part);
    const menuDrawn = () => drawn('menu');
    // The right stick click floats the small map in flight; paused, a large one replaces the menu.
    await page.evaluate(index => window.headset.tap('right', index), STICK); await frames(page, 30);
    expect(await page.evaluate(() => window.game.vr.map.mesh.visible)).toBe(true);
    const small = await drawn('map'); expect(small, 'the 3D map is drawn in flight').toBeGreaterThan(0.0005);
    await page.evaluate(index => window.headset.tap('left', index), UPPER); await frames(page);
    await page.evaluate(index => window.headset.tap('right', index), STICK); await frames(page, 30);
    expect(await page.evaluate(() => [window.game.vr.map.studying, window.game.vr.menu.mesh.visible])).toEqual([true, false]);
    expect(await drawn('map'), 'larger while paused').toBeGreaterThan(small);
    await page.evaluate(index => window.headset.tap('left', index), UPPER); await frames(page);
    expect(await page.evaluate(() => window.game.session.phase)).toBe('playing');
    for (const [phase, end] of [['dead', () => window.game.die()], ['completed', () => { window.game.mission.completed = true; window.game.completeSession(); }]]) {
      await page.evaluate(end); await frames(page, 5);
      expect(await page.evaluate(() => window.game.session.phase)).toBe(phase);
      expect(await menuDrawn(), `${phase}: the menu can be seen`).toBeGreaterThan(0.02);
      const attempt = await page.evaluate(() => window.game.session.id);
      // A trigger still held from the fight chooses nothing at first.
      await page.evaluate(index => { window.game.vr.menuOpensAt = performance.now() + 60_000; return window.headset.tap('right', index); }, TRIGGER);
      expect(await page.evaluate(() => window.game.session.phase)).toBe(phase);
      await page.evaluate(index => { window.game.vr.menuOpensAt = 0; return window.headset.tap('right', index); }, TRIGGER);
      await page.waitForFunction(id => window.game.session.phase === 'playing' && window.game.session.id !== id, attempt);
      await frames(page, 5);
    }
    expect(errors).toEqual([]);
  });

  test('build a mine in VR, save it, and fly it from the main menu', async ({ page }) => {
    const errors = watch(page);
    await page.addInitScript(() => Object.defineProperty(Object.prototype, 'levelManager', { configurable: true, set(value) {
      Object.defineProperty(this, 'levelManager', { value, writable: true, configurable: true, enumerable: true });
      (window.owners ??= []).push(this);
    } }));
    await page.addInitScript(fakeHeadset); await page.goto('http://127.0.0.1:5184/editor.html?start=blank');
    await page.getByRole('button', { name: 'Build in VR', exact: true }).click();
    await page.waitForFunction(() => window.headset.session?.frames > 5);
    await page.evaluate(index => window.headset.tap('left', index), UPPER);
    for (let step = 0; step < 5; step++) { // Down to "Save and fly it".
      await page.evaluate(() => { window.headset.hand('left').axes[3] = 1; }); await frames(page);
      await page.evaluate(() => { window.headset.hand('left').axes[3] = 0; }); await frames(page);
    }
    await page.evaluate(index => { const pad = window.headset.hand('right').buttons[index]; pad.pressed = true; pad.value = 1; }, TRIGGER);
    await page.waitForURL(/\/\?mine=/);
    await expect(page.locator('#enter-vr')).toHaveText('Fly “Untitled mine” in VR');
    await page.locator('#enter-vr').click();
    await page.waitForFunction(() => window.headset.session?.frames > 5);
    await skipCard(page);
    const state = () => page.evaluate(() => { const game = window.owners.find(owner => owner.vr); return [game.session.phase, game.levelManager.currentLevel.name]; });
    expect(await state()).toEqual(['paused', 'Untitled mine']);
    await page.evaluate(index => window.headset.tap('right', index), TRIGGER); await frames(page, 10);
    expect(await state()).toEqual(['playing', 'Untitled mine']);
    expect(await lit(page), 'the mine is drawn').toBeGreaterThan(0.2);
    expect(errors).toEqual([]);
  });

  test('designer: in VR, a trigger on a wall adds a hallway, and undo takes it back', async ({ page }) => {
    const errors = watch(page);
    await page.addInitScript(fakeHeadset); await page.goto('http://127.0.0.1:5184/editor.html');
    await page.getByRole('dialog', { name: 'Build a mine' }).getByRole('button', { name: 'Empty room', exact: true }).click();
    await page.getByRole('button', { name: 'Build in VR', exact: true }).click();
    await page.waitForFunction(() => window.headset.session?.frames > 5);
    // The start faces the forward wall: the trigger opens its menu, and again builds the first choice.
    await page.evaluate(index => window.headset.tap('right', index), TRIGGER); await frames(page);
    await expect(page.locator('#rooms button')).toHaveCount(1);
    await page.evaluate(index => window.headset.tap('right', index), TRIGGER); await frames(page);
    await expect(page.locator('#rooms button')).toHaveCount(2); await expect(page.locator('#validation-title')).toContainText('Valid level');
    expect(await lit(page), 'still drawn').toBeGreaterThan(0.5);
    await page.evaluate(index => window.headset.tap('right', index), UPPER); await expect(page.locator('#rooms button')).toHaveCount(1);
    expect(errors).toEqual([]);
  });

  test('designer: build in VR, add an item, undo, and leave with the page intact', async ({ page }, info) => {
    const errors = watch(page);
    await page.addInitScript(fakeHeadset); await page.goto('http://127.0.0.1:5184/editor.html?start=blank');
    await page.getByRole('button', { name: 'Build in VR', exact: true }).click();
    await page.waitForFunction(() => window.headset.session?.frames > 5);
    expect(await lit(page), 'the mine is drawn').toBeGreaterThan(0.5);
    // Point away from the start: a little further along, then A opens the add menu and the trigger adds a scout.
    await page.evaluate(() => { window.headset.hand('left').axes[2] = 1; }); await frames(page, 5);
    await page.evaluate(() => { window.headset.hand('left').axes[2] = 0; }); await frames(page);
    await page.evaluate(index => window.headset.tap('right', index), LOWER);
    await page.evaluate(() => { window.headset.hand('left').axes[3] = -1; }); await frames(page); // Up from the top wraps to the end...
    await page.evaluate(() => { window.headset.hand('left').axes[3] = 0; }); await frames(page);
    await page.evaluate(() => { window.headset.hand('left').axes[3] = 1; }); await frames(page); // ...and down again to the scout.
    await page.evaluate(() => { window.headset.hand('left').axes[3] = 0; }); await frames(page);
    await page.evaluate(index => window.headset.tap('right', index), TRIGGER);
    await expect(page.locator('#entities')).toContainText('enemy-1');
    await page.evaluate(index => window.headset.tap('right', index), UPPER);
    await expect(page.locator('#entities')).not.toContainText('enemy-1');
    await page.evaluate(() => window.headset.session.end());
    await page.getByRole('button', { name: 'Redo', exact: true }).click();
    await expect(page.locator('#entities')).toContainText('enemy-1');
    await expect(page.locator('#validation-title')).toContainText('Valid level');
    await page.screenshot({ path: info.outputPath('after-building.png') });
    expect(errors).toEqual([]);
  });
});
