// Long-form authoring regressions exercise the optional full tool layout.
// Default canvas-first behavior is covered separately by the workbench tests.
export async function openAuthoringPanels(page) {
  for (const name of ['Build tools', 'Scene browser']) {
    const button = page.getByRole('button', { name, exact: true });
    if (await button.getAttribute('aria-pressed') === 'false') await button.click();
  }
  // Exact placement coordinates live in a fold; long-form tests type them directly.
  await page.locator('#place-exact').evaluate(node => { node.open = true; });
}

/** Open a starter world, an empty room or a mission from the start screen. */
export async function openFromStart(page, name) {
  await page.getByRole('button', { name: 'New or open…', exact: true }).click();
  await page.getByRole('dialog', { name: 'Build a mine', exact: true }).getByRole('button', { name, exact: true }).click();
}
