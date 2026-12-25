import { drawOnDemand } from './browser-drawing.mjs';

// Freeze application time while Playwright sends commands. Hosted runners can
// take seconds to observe a frame or deliver keyup; that must not add thrust.
const controlledPages = new WeakSet();
/** Time limit for a long test. Hosted runners draw in software on a few slow cores and
 * need about twice as long as a desktop; limits only stop a stuck test. */
export const timeLimit = ms => process.env.CI ? ms * 2 : ms;
export const hasControlledClock = page => controlledPages.has(page);

export async function openClockedGame(page, url) {
  const start = Date.UTC(2026, 0, 1);
  await page.clock.install({ time: start }); await drawOnDemand(page);
  await page.goto(url);
  await page.locator('#start-game-btn').waitFor({ state: 'visible' });
  // The title card times itself; stopped halfway it would cover the menu forever.
  await page.locator('#loading-screen').waitFor({ state: 'detached' });
  await page.clock.pauseAt(start + 3600000);
  controlledPages.add(page);
}

/** Load the game page again (or `url`) with the clock still held, past its title card. */
export async function reloadGame(page, url = null) {
  await (url ? page.goto(url) : page.reload());
  await page.locator('#start-game-btn').waitFor({ state: 'visible' });
  while (await page.locator('#loading-screen').count()) {
    if (controlledPages.has(page)) await page.clock.fastForward(1000);
    await page.waitForTimeout(50);
  }
}

// Each jump fires one animation callback; the real stepper caps it at six
// 60 Hz simulation steps. Never write game state, transforms or velocity.
export async function advanceUntil(page, predicate, { ticks = 1500, message = 'Controlled browser clock did not reach the expected state' } = {}) {
  for (let tick = 0; tick < ticks; tick++) {
    if (await predicate()) return;
    await page.clock.fastForward(100);
  }
  throw new Error(message);
}
