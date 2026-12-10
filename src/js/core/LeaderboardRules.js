/** Which runs share a leaderboard, and the fastest time the server will believe.
 *
 * Boards are split by ruleset, difficulty plus ship, so a Trainee run in a fully
 * upgraded hull never ranks against a Veteran run in the stock Kestrel. "stock"
 * means the stock Kestrel with no hangar upgrades or refits (the daily challenge
 * always flies it); "hangar" means anything else.
 *
 * Times are still client-submitted. The minimum time is a cheap plausibility
 * floor, a fraction of the mission's par, that stops a 10-second clear of a
 * six-minute mine. It is not verification (see RunVerification.js). Pure: no
 * storage, no UI. */
import { PAR_SECONDS } from './MissionRating.js';
import { DIFFICULTY_ORDER, isDifficultyId } from './Difficulty.js';
import { dailyChallenge } from './DailyChallenge.js';

/** @typedef {'stock' | 'hangar'} ShipRules */
export const SHIP_RULES = /** @type {const} */ (['stock', 'hangar']);
export const SHIP_RULE_LABELS = Object.freeze({ stock: 'stock Kestrel', hangar: 'hangar ship' });

/** A run faster than this fraction of par is rejected. Par is "a confident clean
 * run", so a third of it leaves wide room for future speedrun routes. */
export const MIN_PAR_FRACTION = 1 / 3;
/** Floor for any mission without a par. */
export const ABSOLUTE_MIN_MS = 10_000;

/** @param {unknown} value @returns {value is ShipRules} */
export const isShipRules = value => typeof value === 'string' && /** @type {readonly string[]} */ (SHIP_RULES).includes(value);

/** The authored mission behind a board id (a daily id maps to that day's mission).
 * @param {string} missionId @returns {string | null} */
export function baseMission(missionId) {
  const day = /^daily-(\d{4}-\d{2}-\d{2})$/.exec(missionId);
  if (!day) return missionId;
  const date = new Date(`${day[1]}T12:00:00Z`);
  return Number.isNaN(date.getTime()) ? null : dailyChallenge(date).missionId;
}

/** Fastest believable time for a board, in ms. @param {string} missionId */
export function minimumTimeMs(missionId) {
  const base = baseMission(missionId);
  const par = base ? /** @type {Record<string, number>} */ (PAR_SECONDS)[base] : undefined;
  return par ? Math.max(ABSOLUTE_MIN_MS, Math.round(par * 1000 * MIN_PAR_FRACTION)) : ABSOLUTE_MIN_MS;
}

/** Normalise a submitted ruleset. Older clients sent no ship: they are treated as
 * "hangar" because they may have flown an upgraded ship.
 * @param {{difficulty?: unknown, ship?: unknown}} run @returns {{difficulty: import('./Difficulty.js').DifficultyId, ship: ShipRules}} */
export function rulesOf(run) {
  return { difficulty: isDifficultyId(run.difficulty) ? run.difficulty : 'pilot', ship: isShipRules(run.ship) ? run.ship : 'hangar' };
}

/** @param {{difficulty?: unknown, ship?: unknown}} a @param {{difficulty?: unknown, ship?: unknown}} b */
export function sameRules(a, b) {
  const x = rulesOf(a), y = rulesOf(b);
  return x.difficulty === y.difficulty && x.ship === y.ship;
}

/** Short label, e.g. "Pilot · stock Kestrel". @param {{difficulty?: unknown, ship?: unknown}} run */
export function rulesLabel(run) {
  const { difficulty, ship } = rulesOf(run);
  return `${difficulty[0].toUpperCase()}${difficulty.slice(1)} · ${SHIP_RULE_LABELS[ship]}`;
}

/** Every ruleset, hardest first, for menus. */
export const ALL_RULES = Object.freeze(DIFFICULTY_ORDER.slice().reverse().flatMap(difficulty => SHIP_RULES.map(ship => Object.freeze({ difficulty, ship }))));
