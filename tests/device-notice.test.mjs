import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { touchOnly } from '../src/js/ui/DeviceNotice.js';

const device = (pointers, { userAgent = 'Mozilla/5.0', pads = [] } = {}) => ({
  matchMedia: query => ({ matches: pointers.some(pointer => query.includes(`any-pointer: ${pointer}`)) }), navigator: { userAgent, getGamepads: () => pads } });

test('only devices without a mouse, controller or headset get the notice', () => {
  assert.equal(touchOnly(device(['coarse'])), true, 'phone or tablet');
  assert.equal(touchOnly(device(['fine'])), false, 'computer');
  assert.equal(touchOnly(device(['coarse', 'fine'])), false, 'touch-screen laptop');
  assert.equal(touchOnly(device(['coarse'], { pads: [null, { connected: true }] })), false, 'phone with a controller');
  assert.equal(touchOnly(device(['coarse'], { userAgent: 'Mozilla/5.0 (X11; Linux x86_64; Quest 3) OculusBrowser/40' })), false, 'headset');
  assert.equal(touchOnly({}), false, 'unknown');
});

test('link previews name a picture that ships at the stated size', () => {
  const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const image = /property="og:image" content="https:\/\/kestrel-salvage\.netlify\.app(\/[^"]+)"/.exec(html);
  const jpeg = fs.readFileSync(new URL(`../public${image[1]}`, import.meta.url));
  let at = 2; while (![0xc0, 0xc2].includes(jpeg[at + 1])) at += 2 + jpeg.readUInt16BE(at + 2);
  assert.deepEqual([jpeg.readUInt16BE(at + 7), jpeg.readUInt16BE(at + 5)], [1200, 630]);
});
