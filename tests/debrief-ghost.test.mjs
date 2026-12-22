import test from 'node:test';
import assert from 'node:assert/strict';
import { RunStats, debrief, nextGoal, failureCause } from '../src/js/core/MissionDebrief.js';
import { GhostStore, GhostTrack, ghostKey, ghostPosition, GHOST_KEY } from '../src/js/core/PersonalBestGhost.js';
import { headlessGame } from './helpers/headlessGame.mjs';
import { saveStateLabel, ExportLog, EXPORT_REMINDER_MS } from '../src/js/editor/SaveState.js';
import { flyCombatArena } from './helpers/autopilot.mjs';

function memory() {
  const values = new Map();
  return { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, String(value)), values };
}

test('run stats count shots, hits, secrets and rank damage sources', () => {
  const stats = new RunStats({ secretsTotal: 2 });
  for (let i = 0; i < 4; i++) stats.shotFired();
  stats.shotHit(); stats.shotHit(); stats.secretFound();
  stats.hurt('fighter fire', 20); stats.hurt('hazard surface', 5); stats.hurt('fighter fire', 12); stats.hurt('bomb blasts', 30);
  assert.equal(stats.accuracy(), 50);
  assert.deepEqual(stats.damageSources(), [{ cause: 'fighter fire', amount: 32 }, { cause: 'bomb blasts', amount: 30 }, { cause: 'hazard surface', amount: 5 }]);
  assert.equal(failureCause(stats), 'Most damage from fighter fire (32) · final hit: bomb blasts');
  assert.equal(new RunStats().accuracy(), null);
  assert.equal(failureCause(new RunStats()), null);
});

test('the debrief gives exactly one next goal: medal first, then best time, then difficulty', () => {
  assert.equal(nextGoal({ timeMs: 200_000, rating: { medal: 'silver', next: 'Gold: beat par (2:30)' } }), 'Gold: beat par (2:30)');
  assert.match(nextGoal({ timeMs: 140_000, rating: { medal: 'gold', next: null }, best: { bestTimeMs: 120_000 }, difficulty: 'pilot' }), /Beat your best time of 2:00 \(0:20 to find\)/);
  assert.equal(nextGoal({ timeMs: 110_000, rating: { medal: 'gold', next: null }, best: { bestTimeMs: 110_000 }, newBestTime: true, difficulty: 'pilot' }), 'Gold here: try it on Veteran');
  assert.match(nextGoal({ timeMs: 1, rating: { medal: 'gold', next: null }, difficulty: 'insane' }), /hardest setting/);
  const lines = debrief(new RunStats(), { timeMs: 100_000, ghostTimeMs: 104_000, rating: { medal: 'gold', next: null }, difficulty: 'veteran', kills: 3 });
  assert.equal(lines[0], 'Beat your ghost by 0:04');
  assert.ok(lines.includes('3 robots destroyed'));
  assert.ok(lines.includes('No shield damage taken'));
  assert.equal(lines.filter(line => line.startsWith('NEXT GOAL')).length, 1);
  assert.match(lines.at(-1), /^NEXT GOAL: Gold here: try it on Insane$/);
});

test('a ghost route samples four times a second and interpolates between samples', () => {
  const track = new GhostTrack();
  for (let t = 0; t <= 1000; t += 1000 / 60) track.sample(t, { x: t / 100, y: 0, z: -t / 50 });
  const route = track.finish(1000, { x: 10, y: 0, z: -20 });
  assert.equal(route.samples.length / 4, 5, 'samples at 0, 250, 500 and 750 ms, plus the finish');
  const middle = ghostPosition(route, 375);
  assert.ok(Math.abs(middle[0] - 3.75) < 0.2 && Math.abs(middle[2] + 7.5) < 0.4, String(middle));
  assert.equal(ghostPosition(route, 5000), null, 'the ghost is gone once it has finished');
  assert.equal(ghostPosition(null, 0), null);
});

test('the ghost store keeps only faster routes and survives a reload', () => {
  const storage = memory(), key = ghostKey('the-seal', 'pilot', 'stock');
  const store = new GhostStore(() => /** @type {any} */ (storage));
  const route = timeMs => ({ timeMs, samples: [0, 0, 0, 0, timeMs, 1, 1, 1], savedAt: new Date(timeMs).toISOString() });
  assert.equal(store.offer(key, route(200_000)), true);
  assert.equal(store.offer(key, route(210_000)), false, 'a slower run keeps the old ghost');
  assert.equal(store.offer(key, route(190_000)), true);
  assert.equal(new GhostStore(() => /** @type {any} */ (storage)).get(key).timeMs, 190_000);
  storage.setItem(GHOST_KEY, 'not json');
  assert.equal(new GhostStore(() => /** @type {any} */ (storage)).get(key), null, 'corrupt storage is ignored');
});

test('a real run fills the debrief: shots, hits and a next goal', t => {
  const game = headlessGame(t);
  const replay = flyCombatArena(game);
  assert.equal(replay.claim.completed, true);
  assert.ok(game.runStats.shotsFired > 0 && game.runStats.shotsHit > 0, `${game.runStats.shotsHit}/${game.runStats.shotsFired}`);
  assert.ok(game.lastDebrief.some(line => /accuracy \d+%/.test(line)), game.lastDebrief.join(' | '));
  assert.match(game.lastDebrief.at(-1), /^NEXT GOAL: /);
});

test('robot shots name their shooter in the damage sources', t => {
  const game = headlessGame(t);
  game.startSession({ endless: false, levelIndex: game.levelManager.levels.findIndex(level => level.id === 'combat-arena'), seed: 7 });
  // Sit in the open until a robot lands some hits.
  for (let step = 0; step < 60 * 20 && game.session.phase === 'playing' && !game.runStats.damage.size; step++) game.updateSimulation(1 / 60);
  const causes = game.runStats.damageSources().map(source => source.cause);
  assert.ok(causes.length, 'the robots hit the ship');
  assert.ok(causes.every(cause => /^(fighter|scout) (fire|attacks)$/.test(cause)), causes.join(', '));
});

test('the editor save line says where work lives and nags once a backup is overdue', () => {
  const now = Date.parse('2026-12-10T12:00:00Z');
  const label = state => saveStateLabel({ dirty: true, draftSaved: true, draftAvailable: true, lastExportAt: null, now, ...state });
  assert.deepEqual(label({}), { text: 'Saved in this browser only · never exported · Export JSON for a backup', tone: 'warn' });
  assert.equal(label({ lastExportAt: now - 5 * 60_000 }).tone, 'ok');
  assert.match(label({ lastExportAt: now - 5 * 60_000 }).text, /exported 5 min ago/);
  assert.equal(label({ lastExportAt: now - EXPORT_REMINDER_MS - 1 }).tone, 'warn');
  assert.equal(label({ draftSaved: false }).tone, 'danger');
  assert.equal(label({ draftAvailable: false }).tone, 'danger');
  assert.deepEqual(label({ dirty: false, lastExportAt: now - 2 * 3_600_000 }), { text: 'Backed up · exported 2 h ago', tone: 'ok' });
  const storage = memory(), log = new ExportLog(() => /** @type {any} */ (storage));
  log.record('my-mine', now);
  assert.equal(new ExportLog(() => /** @type {any} */ (storage)).get('my-mine'), now);
  assert.equal(log.get('other'), null);
});
