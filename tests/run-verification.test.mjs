import test from 'node:test';
import assert from 'node:assert/strict';
import { headlessGame } from './helpers/headlessGame.mjs';
import { flyCombatArena } from './helpers/autopilot.mjs';
import { verifyRun, replayProblem } from '../src/js/net/RunVerification.js';
import RunRecorder, { encodeInput, decodeInput } from '../src/js/core/RunRecorder.js';

const drills = { allowLevel: () => true };

test('flight input encodes compactly and decodes to the same values', () => {
  assert.equal(encodeInput({ forward: true, boost: true }), 0b1000001);
  assert.equal(encodeInput(null), 0);
  const analog = encodeInput({ forward: 0.4, yawLeft: 1 });
  assert.ok(Array.isArray(analog));
  assert.equal(decodeInput(analog).forward, 0.4);
  assert.equal(decodeInput(0b1000001).boost, true);
  assert.equal(decodeInput(0b1000001).left, false);
});

test('an honestly flown run replays to the same result and is verified', t => {
  const game = headlessGame(t);
  const replay = flyCombatArena(game);
  assert.equal(replay.claim.completed, true, 'the autopilot clears the arena and extracts');
  const json = JSON.parse(JSON.stringify(replay)); // As sent over the network.
  const result = verifyRun(json, drills);
  assert.equal(result.reason, null);
  assert.equal(result.verified, true);
  assert.equal(result.result.timeMs, replay.claim.timeMs);
  assert.equal(result.result.score, replay.claim.score);
  assert.ok(JSON.stringify(replay).length < 20_000, 'a short mission replay stays small');
});

test('an edited claim is caught: faster time or higher score than the inputs produce', t => {
  const replay = flyCombatArena(headlessGame(t));
  assert.equal(verifyRun({ ...replay, claim: { ...replay.claim, timeMs: replay.claim.timeMs - 2000 } }, drills).reason, 'time-mismatch');
  assert.equal(verifyRun({ ...replay, claim: { ...replay.claim, score: replay.claim.score + 500 } }, drills).reason, 'score-mismatch');
});

test('a teleport is not an input: the replay never reaches the exit', t => {
  const game = headlessGame(t);
  // Jump straight past the wall once the robots are down, as a position hack would.
  const replay = flyCombatArena(game, { cheat: (running, step) => {
    if (step === 120) running.spaceship.group.position.set(0, 0, -20);
  } });
  const result = verifyRun(replay, drills);
  assert.equal(result.verified, false);
  assert.ok(['not-completed', 'time-mismatch', 'score-mismatch'].includes(result.reason), result.reason);
});

test('replays the prototype cannot check are refused before simulating', () => {
  const base = { format: 1, missionId: 'signal-breach', seed: 1, difficulty: 'pilot', ship: 'stock', daily: null, inputs: [[2, 0]], looks: {}, events: [], steps: 2 };
  assert.equal(replayProblem(base), null);
  assert.equal(replayProblem({ ...base, ship: 'hangar' }), 'unsupported-ship');
  assert.equal(replayProblem({ ...base, steps: 3 }), 'inputs', 'input runs must cover every step');
  assert.equal(replayProblem({ ...base, format: 99 }), 'format');
  assert.equal(replayProblem(null), 'missing');
  assert.equal(verifyRun({ ...base, missionId: 'combat-arena' }).reason, 'unknown-mission', 'only leaderboard missions by default');
});

test('the game records solo campaign runs but not endless, online or drills', t => {
  const game = headlessGame(t);
  const index = id => game.levelManager.levels.findIndex(level => level.id === id);
  game.selectLevel(index('signal-breach'));
  assert.ok(game.runRecorder instanceof RunRecorder);
  assert.equal(game.runRecorder.replay.missionId, 'signal-breach');
  assert.equal(game.runRecorder.replay.seed, game.session.rng.seed);
  for (let step = 0; step < 30; step++) game.updateSimulation(1 / 60);
  assert.equal(game.runRecorder.replay.steps, 30);
  game.selectLevel(index('combat-arena'));
  assert.equal(game.runRecorder, null, 'practice drills have no leaderboard');
});
