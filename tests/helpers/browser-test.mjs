// The browser tests' own `test`: every page draws at a pace the machine can keep up with.
import { test as base, expect } from '@playwright/test';
import { paceDrawing } from './browser-drawing.mjs';

export { expect };
export const test = base.extend({
  context: async ({ context }, use) => { await paceDrawing(context); await use(context); },
});
