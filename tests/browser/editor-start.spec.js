import { test, expect } from '../helpers/browser-test.mjs';
import { openFromStart } from '../helpers/editor-layout.mjs';

const EDITOR = 'http://127.0.0.1:5184/editor.html';
const start = page => page.getByRole('dialog', { name: 'Build a mine', exact: true });
const bar = page => page.getByRole('region', { name: 'Build here', exact: true });
const press = (page, name) => bar(page).getByRole('button', { name, exact: true }).click();

test('designer start: five starter worlds open valid, and an unfinished mine is never lost', async ({ page }, info) => {
  const errors = []; page.on('pageerror', error => errors.push(error.message)); page.on('dialog', dialog => dialog.accept());
  await page.setViewportSize({ width: 1366, height: 768 }); await page.goto(EDITOR);
  await expect(start(page)).toBeVisible(); await page.screenshot({ path: info.outputPath('start.png') });
  await expect(start(page).getByRole('button', { name: /^Continue/ })).toHaveCount(0);
  for (const name of ['First Dig', 'Ring Run', 'The Shaft', 'Crossroads', 'Reactor Run']) {
    if (await start(page).isVisible()) await start(page).getByRole('button', { name, exact: true }).click(); else await openFromStart(page, name);
    await expect(page.locator('#name')).toHaveValue(name); await expect(page.locator('#validation-title')).toContainText('Valid level');
    await expect(page.getByRole('note')).toContainText('Ready to fly as it is');
  }
  // Change one, come back later: it is offered first, just as it was.
  await page.locator('#name').fill('My own run'); await page.locator('#name').press('Tab');
  await page.goto(EDITOR); const go = start(page).getByRole('button', { name: 'Continue: My own run', exact: true });
  await expect(go).toBeFocused(); await go.click(); await expect(page.locator('#name')).toHaveValue('My own run');
  // Come back again and choose something else: it moves to My Levels.
  await page.goto(EDITOR); await start(page).getByRole('button', { name: 'Empty room', exact: true }).click();
  await expect(page.locator('#notice')).toContainText('“My own run” is now in My Levels'); await expect(page.locator('#recovery-banner')).toBeHidden();
  await page.getByRole('button', { name: 'New or open…', exact: true }).click(); await start(page).getByRole('button', { name: 'My own run', exact: true }).click();
  await expect(page).toHaveURL(/level=/); await expect(page.locator('#name')).toHaveValue('My own run'); await expect(start(page)).toBeHidden();
  expect(errors).toEqual([]);
});

test('designer build bar: a mine grows from plain clicks, with doors, robots and an exit, and can be flown', async ({ page }, info) => {
  await page.setViewportSize({ width: 1366, height: 768 }); await page.goto(EDITOR);
  await start(page).getByRole('button', { name: 'Empty room', exact: true }).click();
  // A left click on the wall is all it takes.
  const canvas = await page.locator('#viewport canvas').boundingBox();
  await page.mouse.click(canvas.x + canvas.width * 0.42, canvas.y + canvas.height * 0.45);
  await expect(bar(page)).toContainText('Left wall · Room 1');
  await press(page, 'Hallway'); await expect(bar(page)).toContainText('Left wall · Hallway 2');
  await press(page, 'Cavern'); await expect(bar(page)).toContainText('Left wall · Room 3');
  await press(page, 'Whole room'); await press(page, 'Floor'); await press(page, 'Exit'); await expect(bar(page)).toContainText('Exit · Room 3');
  await press(page, 'All tools…'); await page.keyboard.press('Escape');
  await page.locator('#toggle-scene').click(); await page.locator('#rooms button').nth(2).click(); await page.locator('#toggle-scene').click();
  await press(page, 'Right wall'); await press(page, 'Opens with a relay');
  await expect(bar(page).getByRole('button', { name: 'Opens with a relay', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await press(page, 'Whole room'); await press(page, 'Floor'); await press(page, 'Scout');
  await expect(bar(page).getByRole('button', { name: 'Must be destroyed', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#validation-title')).toContainText('Valid level'); await page.screenshot({ path: info.outputPath('built.png') });
  for (let i = 0; i < 5; i++) await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(page.locator('#rooms button')).toHaveCount(1);
  await page.getByRole('button', { name: 'Playtest level', exact: true }).click(); await expect(page.locator('#playtest-panel')).toBeVisible();
});
