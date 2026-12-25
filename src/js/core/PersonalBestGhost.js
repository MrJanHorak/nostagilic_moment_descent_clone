/** Personal-best ghost: the route of your fastest clear, kept in this browser per
 * mission, difficulty and ship, and replayed as a faint marker on later attempts.
 * Local only, so it rewards getting better without depending on any leaderboard.
 * GhostTrack samples a run; GhostStore keeps the best; `ghostPosition` interpolates. */

import { MAP_EDITION } from './MissionRating.js';

/** Routes belong to one edition of the maps: a ghost from an old layout would fly through walls. */
export const GHOST_KEY = `descended.ghosts.v${MAP_EDITION}`;
/** Sample spacing in session time. Four a second is smooth enough when interpolated. */
export const GHOST_SAMPLE_MS = 250;
/** Longest stored route (about 15 minutes at four samples a second); longer runs are thinned. */
export const GHOST_MAX_SAMPLES = 3600;
/** At most this many routes are kept; the oldest go first. */
export const GHOST_MAX_ROUTES = 40;

/** @typedef {{timeMs: number, samples: number[], savedAt: string}} GhostRoute samples are flat [t, x, y, z, ...] */

/** @param {string} missionId @param {string} difficulty @param {string} ship */
export const ghostKey = (missionId, difficulty, ship) => `${missionId}/${difficulty}/${ship}`;

export class GhostTrack {
  constructor() {
    /** @type {number[]} */ this.samples = [];
    this.nextAt = 0;
  }
  /** @param {number} timeMs @param {{x: number, y: number, z: number}} position */
  sample(timeMs, position) {
    if (timeMs < this.nextAt) return;
    this.nextAt = timeMs + GHOST_SAMPLE_MS;
    this.samples.push(Math.round(timeMs), round(position.x), round(position.y), round(position.z));
  }
  /** The finished route, thinned to fit. @param {number} timeMs @param {{x: number, y: number, z: number}} end */
  finish(timeMs, end) {
    const samples = [...this.samples, Math.round(timeMs), round(end.x), round(end.y), round(end.z)];
    let thinned = samples;
    while (thinned.length / 4 > GHOST_MAX_SAMPLES) thinned = thinned.filter((_, index) => Math.floor(index / 4) % 2 === 0 || index >= thinned.length - 4);
    return /** @type {GhostRoute} */ ({ timeMs: Math.round(timeMs), samples: thinned, savedAt: new Date().toISOString() });
  }
}

/** @param {number} value */
const round = value => Math.round(value * 100) / 100;

/** Where the ghost is at a time, or null before it starts or once it has finished.
 * @param {GhostRoute | null | undefined} route @param {number} timeMs @returns {[number, number, number] | null} */
export function ghostPosition(route, timeMs) {
  const s = route?.samples;
  if (!s || s.length < 8 || timeMs > s[s.length - 4]) return null;
  // Binary search for the last sample at or before timeMs.
  let low = 0, high = s.length / 4 - 1;
  while (low < high) { const mid = (low + high + 1) >> 1; if (s[mid * 4] <= timeMs) low = mid; else high = mid - 1; }
  const a = low * 4, b = Math.min(a + 4, s.length - 4);
  const span = s[b] - s[a], f = span > 0 ? Math.max(0, Math.min(1, (timeMs - s[a]) / span)) : 0;
  return [s[a + 1] + (s[b + 1] - s[a + 1]) * f, s[a + 2] + (s[b + 2] - s[a + 2]) * f, s[a + 3] + (s[b + 3] - s[a + 3]) * f];
}

export class GhostStore {
  /** @param {() => Storage | undefined} [storageProvider] */
  constructor(storageProvider = () => globalThis.localStorage) {
    this.storageProvider = storageProvider;
    /** @type {Record<string, GhostRoute>} */ this.routes = {};
    try { for (let old = 1; old < MAP_EDITION; old++) storageProvider()?.removeItem?.(`descended.ghosts.v${old}`); } catch { /* Storage off. */ }
    try { const saved = JSON.parse(storageProvider()?.getItem(GHOST_KEY) ?? '{}'); if (saved && typeof saved === 'object') this.routes = saved; } catch { this.routes = {}; }
  }
  /** @param {string} key @returns {GhostRoute | null} */
  get(key) {
    const route = this.routes[key];
    return route && Number.isFinite(route.timeMs) && Array.isArray(route.samples) ? route : null;
  }
  /** Keep a route if it is faster than the stored one. Returns true when saved.
   * @param {string} key @param {GhostRoute} route */
  offer(key, route) {
    const current = this.get(key);
    if (current && current.timeMs <= route.timeMs) return false;
    this.routes[key] = route;
    const keys = Object.keys(this.routes);
    if (keys.length > GHOST_MAX_ROUTES) {
      keys.sort((a, b) => String(this.routes[a].savedAt).localeCompare(String(this.routes[b].savedAt)));
      for (const old of keys.slice(0, keys.length - GHOST_MAX_ROUTES)) delete this.routes[old];
    }
    try { this.storageProvider()?.setItem(GHOST_KEY, JSON.stringify(this.routes)); } catch { /* Storage full or off: keep it for this visit. */ }
    return true;
  }
}
