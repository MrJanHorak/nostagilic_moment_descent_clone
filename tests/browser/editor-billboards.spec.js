import { test, expect } from '../helpers/browser-test.mjs';
import { readFile } from 'node:fs/promises';

const EDITOR = 'http://127.0.0.1:5184/editor.html?start=blank';
const button = (root, name) => root.getByRole('button', { name, exact: true });

test('billboards: put one up from the bar, change it, pick it in the view, move it, take it down and export', async ({ page }, info) => {
  const errors = [], listed = page.locator('#entities button', { hasText: 'billboard-1' }); page.on('pageerror', error => errors.push(error.message)); await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto(EDITOR);
  const bar = page.locator('#build-bar'); await button(bar, 'Forward wall').click(); await button(bar, 'Billboard…').click();
  const panel = page.getByRole('dialog', { name: 'Billboard', exact: true }); await expect(panel.getByRole('group', { name: 'Posters' }).getByRole('button')).toHaveCount(20);
  await button(panel, 'Air Plus').click(); await expect(button(panel, 'Air Plus')).toHaveAttribute('aria-pressed', 'true');
  await button(panel, 'Try overtime').click(); await button(panel, 'Small').click(); await expect(button(panel, 'Small')).toHaveAttribute('aria-pressed', 'true');
  await expect(button(panel, 'Done')).toBeInViewport(); await page.screenshot({ path: info.outputPath('billboard-panel.png') });
  await button(panel, 'Done').click(); await expect(page.locator('#validation-title')).toContainText('Valid level');

  // From the front the near wall is cut away. Click the sign itself, beside the items in the middle of the room.
  await button(page, 'Front').click(); const view = await page.locator('#viewport canvas').boundingBox();
  const metre = view.height / 2 / Math.tan(25 * Math.PI / 180) / (Math.hypot(16, 12, 16) * 1.1 + 7.2);
  await page.mouse.click(view.x + view.width / 2 - 1.4 * metre, view.y + view.height / 2 - 0.5 * metre);
  await expect(bar.locator('strong')).toHaveText(/^Billboard · /); await page.screenshot({ path: info.outputPath('billboard-picked.png') });

  // An exact place, by the numbers.
  await page.locator('#content-position-Y').fill('1'); await button(page, 'Apply content').click();
  const waiting = page.waitForEvent('download'); await button(page, 'Export JSON').click(); const path = info.outputPath('billboard.json'); await (await waiting).saveAs(path);
  const level = JSON.parse(await readFile(path, 'utf8')); expect(level.formatVersion).toBe(20);
  expect(level.billboards).toEqual([{ id: 'billboard-1', roomId: 'room-1', face: 'negativeZ', offset: [0, 1], width: 4, poster: 'overtime' }]);

  await button(bar, 'Poster and size…').click(); await button(panel, 'Take it down').click(); await button(panel, 'Done').click();
  await expect(listed).toHaveCount(0); await button(page, 'Undo').click(); await expect(listed).toHaveCount(1);
  expect(errors).toEqual([]);
});
