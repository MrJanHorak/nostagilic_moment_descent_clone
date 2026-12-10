/** Replays a recorded single-player run (core/RunRecorder.js) in the headless game
 * and checks the client's claim: same mission, seed, difficulty and stock ship, the
 * recorded inputs applied step by step, and the run must really reach extraction at
 * the claimed time with the claimed score.
 *
 * Prototype scope: authored single-player missions and daily challenges flown in the
 * stock Kestrel. Hangar ships are refused as "unsupported" until their fit is part of
 * the replay. A replay cannot prove a human flew it (a bot could produce one), only
 * that the claimed result follows from legal inputs under the game's own rules. */
import createHeadlessGame, { disposeHeadlessGame } from './HeadlessGame.js';
import { decodeInput, REPLAY_FORMAT, MAX_REPLAY_STEPS } from '../core/RunRecorder.js';
import { isDifficultyId } from '../core/Difficulty.js';

const STEP = 1 / 60;

/** Applies a replay to a running game, one fixed step at a time. */
export class RunPlayer {
  /** @param {import('../core/RunRecorder.js').Replay} replay */
  constructor(replay) {
    this.replay = replay;
    this.step = 0;
    this.eventIndex = 0;
    // Expand run-length inputs lazily.
    this.run = 0; this.runLeft = replay.inputs[0] ? Number(replay.inputs[0][0]) : 0;
  }

  get done() { return this.step >= this.replay.steps; }

  /** One-shot actions recorded before this step. @param {any} game */
  beforeStep(game) {
    const events = this.replay.events;
    while (this.eventIndex < events.length && events[this.eventIndex][0] === this.step) {
      const [, kind, arg, orientation] = events[this.eventIndex++];
      const ship = game.spaceship.group;
      if (orientation) ship.quaternion.set(...orientation);
      if (kind === 'fire') game.inputManager.fireWeapon({ requirePointerLock: false });
      else if (kind === 'interact') game.interact();
      else if (kind === 'weapon' && typeof arg === 'string') game.gameState.switchWeapon(arg);
      else if (kind === 'cycle') game.inputManager.cycleWeapon(arg === -1 ? -1 : 1);
    }
  }

  /** Stands in for InputManager.updateMovement during a replayed step.
   * @param {any} game @param {number} delta */
  movement(game, delta) {
    const look = this.replay.looks[this.step];
    if (look) game.spaceship.group.quaternion.set(...look);
    while (this.runLeft <= 0 && this.run < this.replay.inputs.length - 1) this.runLeft = Number(this.replay.inputs[++this.run][0]);
    const code = this.replay.inputs[this.run]?.[1] ?? 0;
    this.runLeft--; this.step++;
    const input = decodeInput(/** @type {number | number[]} */ (code));
    game.spaceship.update(delta, input, game.gameState.speedMultiplier);
    return input;
  }
}

/** Structural checks before any simulation runs. @param {any} replay @returns {string | null} problem */
export function replayProblem(replay) {
  if (!replay || typeof replay !== 'object') return 'missing';
  if (replay.format !== REPLAY_FORMAT) return 'format';
  if (typeof replay.missionId !== 'string' || !Number.isInteger(replay.seed) || replay.seed < 0) return 'header';
  if (!isDifficultyId(replay.difficulty)) return 'difficulty';
  if (replay.ship !== 'stock') return 'unsupported-ship';
  if (!Number.isInteger(replay.steps) || replay.steps < 1 || replay.steps > MAX_REPLAY_STEPS) return 'steps';
  if (!Array.isArray(replay.inputs) || !Array.isArray(replay.events) || !replay.looks || typeof replay.looks !== 'object') return 'shape';
  const total = replay.inputs.reduce((sum, /** @type {any} */ run) => sum + (Array.isArray(run) && Number.isInteger(run[0]) && run[0] > 0 ? run[0] : NaN), 0);
  if (total !== replay.steps) return 'inputs';
  return null;
}

/** Leaderboard missions: the campaign and team missions. @param {any} level */
const LEADERBOARD_LEVEL = level => !!(level.campaignOrder || level.team);

/** Fly a replay headless and compare with its claim.
 * @param {import('../core/RunRecorder.js').Replay} replay
 * @param {{allowLevel?: (level: any) => boolean}} [options] which levels may be verified (tests use drills)
 * @returns {{verified: boolean, reason: string | null, result?: {completed: boolean, timeMs: number, score: number, steps: number}, ms: number}} */
export function verifyRun(replay, { allowLevel = LEADERBOARD_LEVEL } = {}) {
  const started = Date.now();
  const problem = replayProblem(replay);
  if (problem) return { verified: false, reason: problem, ms: 0 };
  const game = /** @type {any} */ (createHeadlessGame());
  try {
    let begun;
    if (replay.daily) {
      const day = new Date(`${replay.daily}T12:00:00Z`);
      const challenge = game.todaysChallenge?.(day);
      if (!challenge || challenge.missionId !== replay.missionId || challenge.seed !== replay.seed) return { verified: false, reason: 'daily-mismatch', ms: Date.now() - started };
      begun = game.startDailyChallenge(day);
    } else {
      const levelIndex = game.levelManager.levels.findIndex((/** @type {any} */ level) => level.id === replay.missionId && allowLevel(level));
      if (levelIndex === -1) return { verified: false, reason: 'unknown-mission', ms: Date.now() - started };
      game.settings.update({ difficulty: replay.difficulty });
      begun = game.startSession({ endless: false, levelIndex, seed: replay.seed, coop: false });
    }
    if (begun === false || game.session.phase !== 'playing') return { verified: false, reason: 'start-failed', ms: Date.now() - started };
    game.runRecorder = null;
    const player = new RunPlayer(replay);
    game.runPlayer = player;
    while (!player.done && game.session.phase === 'playing') game.updateSimulation(STEP);
    const result = { completed: game.session.phase === 'completed', timeMs: game.session.timeMs, score: game.gameState.score, steps: player.step };
    const claim = replay.claim;
    const reason = !result.completed ? 'not-completed'
      : !claim ? 'no-claim'
      : Math.abs(result.timeMs - claim.timeMs) > 1 ? 'time-mismatch'
      : result.score !== claim.score ? 'score-mismatch' : null;
    return { verified: !reason, reason, result, ms: Date.now() - started };
  } catch (error) {
    return { verified: false, reason: `error: ${/** @type {Error} */ (error).message}`, ms: Date.now() - started };
  } finally {
    game.runPlayer = null;
    disposeHeadlessGame(game);
  }
}
