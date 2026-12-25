import test from 'node:test';
import assert from 'node:assert/strict';
import RoomAir, { HAZE, roomHaze } from '../src/js/effects/RoomAir.js';
import { campaignDocuments } from '../src/js/core/levels/Campaign.js';

const document = id => campaignDocuments.find(item => item.id === id);
const through = (haze, distance) => Math.exp(-((haze * distance) ** 2));

test('large halls have clearer air than tunnels, so their far walls can be seen', () => {
  const ridge = roomHaze(document('signal-breach'));
  assert.equal(ridge.get('arrival'), HAZE); assert.equal(ridge.get('outfall'), HAZE, 'tunnels stay close');
  assert.ok(through(HAZE, 64) < 0.05, 'the old haze hid the drowned hall');
  assert.ok(through(ridge.get('drowned-hall'), 64) > 0.4);
});

test('bays that open fully into each other share one air, and it settles smoothly on entry', () => {
  const yard = roomHaze(document('breaker-yard')), bays = ['breaker-floor', 'yard-n', 'yard-e', 'yard-w', 'yard-ne'].map(id => yard.get(id));
  assert.equal(new Set(bays).size, 1); assert.ok(bays[0] < 0.013);
  const air = new RoomAir(document('signal-breach')), first = air.update('drowned-hall', 1 / 60);
  assert.ok(first < HAZE && first > 0.029, 'no jump');
  for (let i = 0; i < 300; i++) air.update('drowned-hall', 1 / 60);
  assert.ok(Math.abs(air.density - air.haze.get('drowned-hall')) < 1e-4);
  const held = air.density; assert.equal(air.update(null, 1 / 60), held, 'between rooms nothing changes');
  assert.equal(new RoomAir(null).update('anything', 1), HAZE, 'older arenas keep the original look');
});
