import { test, expect } from '../helpers/browser-test.mjs';
import { readFile } from 'node:fs/promises';

const EDITOR = 'http://127.0.0.1:5184/editor.html?start=blank';
const button = (root, name) => root.getByRole('button', { name, exact: true });

test('paint: draw a pattern, use it on a wall and a room, change it everywhere, undo, export, and find it in the next mine', async ({ page }, info) => {
  const errors = []; page.on('pageerror', error => errors.push(error.message)); await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto(EDITOR);
  const bar = page.locator('#build-bar'); await button(bar, 'Rear wall').click(); await button(bar, 'Paint…').click();
  const paint = page.getByRole('dialog', { name: 'Paint', exact: true }), board = page.getByRole('dialog', { name: /wall pattern|^Change / });
  await button(paint, 'Draw your own…').click();
  const grid = board.getByRole('application'), box = await grid.boundingBox(), at = (x, y) => [box.x + (x + 0.5) * box.width / 16, box.y + (y + 0.5) * box.height / 16];
  // A quick stroke with the mirror on: both halves, no gaps.
  await button(board, 'Mirror: paint both halves at once').click();
  await page.mouse.move(...at(0, 4)); await page.mouse.down(); await page.mouse.move(...at(7, 4)); await page.mouse.up();
  // The keyboard paints too.
  await grid.press('ArrowDown'); await grid.press('2'); await grid.press(' ');
  await board.getByLabel('Glows in the dark').check();
  await expect(board.getByText('Put it on the wall')).toBeInViewport();
  await button(board, 'Put it on the wall').click(); await expect(board.getByRole('alert')).toContainText('name');
  await board.getByLabel('Name').fill('Loading bay'); await page.screenshot({ path: info.outputPath('pattern-board.png') });
  await button(board, 'Put it on the wall').click(); await expect(board).toHaveCount(0);
  await expect(button(paint, 'Loading bay')).toHaveAttribute('aria-pressed', 'true');
  await button(paint, 'All walls').click(); await button(paint, 'Loading bay').click(); await page.screenshot({ path: info.outputPath('painted-room.png') });
  await button(paint, 'Change Loading bay…').click(); await expect(board).toContainText('4 walls use it');
  await button(board, 'Start from Bricks').click(); await expect(board.getByLabel('Name')).toHaveValue('Loading bay'); await button(board, 'Undo').click(); await button(board, 'Move down').click();
  await button(board, 'Save pattern').click(); await button(paint, 'Done').click();
  await expect(page.locator('#surface-pattern')).toHaveValue('@pattern-1');

  await page.getByLabel('Mine name').fill('Painted'); await page.getByLabel('Mine name').press('Tab');
  const waiting = page.waitForEvent('download'); await button(page, 'Export JSON').click(); const path = info.outputPath('painted.json'); await (await waiting).saveAs(path);
  const level = JSON.parse(await readFile(path, 'utf8'));
  expect(level.formatVersion).toBe(19); expect(level.patterns).toHaveLength(1);
  expect(level.patterns[0]).toMatchObject({ name: 'Loading bay', size: 4, glow: [2] });
  expect(level.patterns[0].tile[5]).toBe('1'.repeat(16)); expect(level.patterns[0].tile[6]).toBe('0000000220000000');
  expect(Object.values(level.rooms[0].surfaces).map(style => style.pattern)).toEqual(Array(4).fill('@pattern-1'));

  // The next mine starts with none of its own, but remembers this one.
  page.on('dialog', dialog => dialog.accept()); await page.goto(EDITOR); await button(bar, 'Paint…').click();
  await button(paint.getByRole('group', { name: 'From your other mines' }), 'Loading bay').click();
  await expect(button(paint.getByRole('group', { name: 'Your patterns' }), 'Loading bay')).toHaveAttribute('aria-pressed', 'true');
  // Leaving a drawing asks first; an untouched one just closes.
  await button(paint, 'Draw your own…').click(); await page.keyboard.press('Escape'); await expect(board).toHaveCount(0); await expect(paint).toBeVisible();
  await button(paint, 'Done').click(); await button(page, 'Undo').click(); await expect(page.locator('#surface-pattern')).toHaveValue('plain');
  expect(errors).toEqual([]);
});
