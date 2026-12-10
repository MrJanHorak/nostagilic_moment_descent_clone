/** What happened in one attempt, for the debrief: shots and hits, what hurt you,
 * secrets found. RunStats collects during play; `debrief()` turns it and the run's
 * result into a few readable lines and exactly one "next goal".
 * Pure: no storage, no UI, no simulation effects. */
import { formatMissionTime } from './CampaignProgress.js';
import { DIFFICULTY_ORDER } from './Difficulty.js';

export class RunStats {
  /** @param {{secretsTotal?: number}} [options] */
  constructor({ secretsTotal = 0 } = {}) {
    this.shotsFired = 0; this.shotsHit = 0;
    this.secretsFound = 0; this.secretsTotal = secretsTotal;
    /** cause -> shield points lost @type {Map<string, number>} */ this.damage = new Map();
    this.lastCause = /** @type {string | null} */ (null);
  }

  shotFired() { this.shotsFired++; }
  shotHit() { this.shotsHit++; }
  secretFound() { this.secretsFound = Math.min(this.secretsTotal || Infinity, this.secretsFound + 1); }

  /** @param {string | null | undefined} cause @param {number} amount shield points after difficulty scaling */
  hurt(cause, amount) {
    if (!(amount > 0)) return;
    const key = cause || 'unknown';
    this.damage.set(key, (this.damage.get(key) ?? 0) + amount);
    this.lastCause = key;
  }

  /** Damage sources, worst first. @returns {{cause: string, amount: number}[]} */
  damageSources() {
    return [...this.damage].map(([cause, amount]) => ({ cause, amount: Math.round(amount) })).sort((a, b) => b.amount - a.amount);
  }

  /** Hit rate in whole percent, or null with nothing fired. Twin pulse fires two
   * shots per trigger pull, so it can pass 100% of pulls; it is capped. */
  accuracy() { return this.shotsFired ? Math.min(100, Math.round(100 * this.shotsHit / this.shotsFired)) : null; }
}

/** @typedef {{timeMs: number, ghostTimeMs?: number | null, rating?: {medal: string, next: string | null} | null,
 *   best?: {bestTimeMs: number} | null, newBestTime?: boolean, difficulty?: string, kills?: number,
 *   story?: {rescued: number, survivorsTotal: number, logsFound: number, logsTotal: number} | null}} DebriefRun */

/** The single most useful next target. Order: the next medal's requirement, then the
 * personal best, then the next difficulty up.
 * @param {DebriefRun} run @returns {string} */
export function nextGoal(run) {
  if (run.rating?.next) return run.rating.next;
  const best = run.best?.bestTimeMs;
  if (best && !run.newBestTime && run.timeMs > best) return `Beat your best time of ${formatMissionTime(best)} (${formatMissionTime(run.timeMs - best)} to find)`;
  const index = DIFFICULTY_ORDER.indexOf(/** @type {any} */ (run.difficulty));
  if (index !== -1 && index < DIFFICULTY_ORDER.length - 1) {
    const harder = DIFFICULTY_ORDER[index + 1];
    return `Gold here: try it on ${harder[0].toUpperCase()}${harder.slice(1)}`;
  }
  return 'Gold on the hardest setting: chase your own best time';
}

/** Debrief lines for a completed mission. @param {RunStats | null | undefined} stats @param {DebriefRun} run @returns {string[]} */
export function debrief(stats, run) {
  const lines = [];
  if (Number.isFinite(run.ghostTimeMs)) {
    const delta = run.timeMs - /** @type {number} */ (run.ghostTimeMs);
    lines.push(delta < 0 ? `Beat your ghost by ${formatMissionTime(-delta)}` : delta === 0 ? 'Dead level with your ghost' : `Ghost finished ${formatMissionTime(delta)} ahead`);
  }
  if (stats) {
    const accuracy = stats.accuracy();
    const combat = [run.kills ? `${run.kills} robot${run.kills === 1 ? '' : 's'} destroyed` : '',
      accuracy !== null ? `accuracy ${accuracy}% (${stats.shotsHit}/${stats.shotsFired})` : ''].filter(Boolean);
    if (combat.length) lines.push(combat.join(' · '));
    const sources = stats.damageSources();
    lines.push(sources.length ? `Shield damage: ${sources.slice(0, 3).map(source => `${source.cause} ${source.amount}`).join(', ')}` : 'No shield damage taken');
    if (stats.secretsTotal) lines.push(`Secrets: ${stats.secretsFound}/${stats.secretsTotal}`);
  }
  lines.push(`NEXT GOAL: ${nextGoal(run)}`);
  return lines;
}

/** One line for the failure screen: what did the most damage. @param {RunStats | null | undefined} stats */
export function failureCause(stats) {
  const worst = stats?.damageSources()[0];
  if (!worst) return null;
  const finishing = stats?.lastCause && stats.lastCause !== worst.cause ? ` · final hit: ${stats.lastCause}` : '';
  return `Most damage from ${worst.cause} (${worst.amount})${finishing}`;
}
