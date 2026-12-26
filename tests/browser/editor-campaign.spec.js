import { test, expect } from '../helpers/browser-test.mjs';

test('builder: put a mine in a campaign and write the story line without leaving', async ({ page }, info) => {
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  await page.goto('http://127.0.0.1:5184/editor.html?start=blank');
  await page.getByLabel('Mine name').fill('First Drop'); await page.getByLabel('Mine name').press('Tab');
  await page.getByRole('button', { name: 'Story line…', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Campaign and story line', exact: true });
  await expect(dialog).toContainText('will be added as mission 1');
  await dialog.getByLabel('Campaign name').fill('Ridge Run');
  await dialog.getByLabel(/^Opening/).fill('Nobody has come up from the Ridge.');
  await dialog.getByLabel(/^Briefing/).fill('Find the relay.');
  await dialog.getByLabel(/^Ending/).fill('Everyone came home.');
  await page.screenshot({ path: info.outputPath('story-line.png') });
  await dialog.getByRole('button', { name: 'Add as mission 1', exact: true }).click();
  await expect(dialog).toContainText('This mine is mission 1 of 1');
  await expect(dialog.getByLabel(/^Briefing/)).toHaveValue('Find the relay.');
  await dialog.getByLabel(/^Briefing/).fill('Find the relay. Come back.');
  await dialog.getByRole('button', { name: 'Save story line', exact: true }).click();
  await dialog.getByRole('link', { name: 'See the whole campaign', exact: true }).click();
  const campaign = page.getByRole('region', { name: 'Campaign: Ridge Run', exact: true });
  await expect(campaign).toContainText('Nobody has come up from the Ridge.');
  await expect(campaign.locator('.campaign-missions li')).toHaveCount(1);
  await expect(campaign).toContainText('Find the relay. Come back.'); await expect(campaign).toContainText('Everyone came home.');
  await expect(campaign).toContainText('Mission 01 · First Drop');
  await page.screenshot({ path: info.outputPath('campaign-card.png'), fullPage: true });
  expect(errors).toEqual([]);
});
