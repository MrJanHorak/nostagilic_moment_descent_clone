/** Cloud saves for signed-in pilots. Browser storage stays the working copy, so the
 * game plays offline exactly as before; the account copy is the one that counts.
 *
 * - First sign-in on a computer: an empty account takes this computer's progress. An
 *   account that already has progress keeps its hangar (credits are never counted
 *   twice) and gains any mission and daily records this computer had. What the
 *   computer had before signing in is set aside and comes back on sign-out.
 * - Later: every sync reads the account, merges and writes back. Changes made offline
 *   are pushed when the connection returns. Merges are three-way against the last
 *   synced copy, so credits earned or spent offline are added to the account's total.
 * - The server refuses stale writes (revisions); a refused write merges and retries. */
import { DIFFICULTIES, isDifficultyId } from './Difficulty.js';
import { bestMedal } from './MissionRating.js';
import { PROGRESS_KEYS } from './ProgressBackup.js';
import { UPGRADES, cleanGarage, inventoryValue } from './Hangar.js';
import { cosmetic, hull, part } from './ShipCatalog.js';

export { PROGRESS_KEYS };
const [CAMPAIGN, HANGAR, DAILY] = PROGRESS_KEYS;
export const SYNC_KEY = 'descended.sync.v1';
export const GUEST_KEY = 'descended.guest-progress.v1';
const MAX_LOGS = 32, KEEP_DAYS = 60;

/** @typedef {Record<string, any>} Snapshot one parsed record (or null) per PROGRESS_KEYS entry */

/** JSON with sorted keys, so equal progress always compares equal. @param {any} value @returns {string} */
export function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') return `{${Object.keys(value).sort().filter(key => value[key] !== undefined).map(key => `${JSON.stringify(key)}:${canonical(value[key])}`).join(',')}}`;
  return JSON.stringify(value ?? null);
}

/** Read the three progress records from storage; unreadable ones count as empty. @param {Storage} storage @returns {Snapshot} */
export function snapshotProgress(storage) {
  /** @type {Snapshot} */ const snapshot = {};
  for (const key of PROGRESS_KEYS) {
    let value;
    try { value = JSON.parse(storage.getItem(key) ?? 'null'); } catch { value = null; }
    snapshot[key] = value && typeof value === 'object' && !Array.isArray(value) && value.version === 1 ? value : null;
  }
  // Records the server would refuse are left out rather than blocking every sync.
  if (snapshot[CAMPAIGN] && (typeof snapshot[CAMPAIGN].missions !== 'object' || !snapshot[CAMPAIGN].missions)) snapshot[CAMPAIGN] = null;
  if (snapshot[DAILY] && (typeof snapshot[DAILY].days !== 'object' || !snapshot[DAILY].days)) snapshot[DAILY] = null;
  if (snapshot[HANGAR] && (!Number.isFinite(snapshot[HANGAR].credits) || typeof snapshot[HANGAR].levels !== 'object' || !Array.isArray(snapshot[HANGAR].cleared))) snapshot[HANGAR] = null;
  return snapshot;
}

/** @param {Storage} storage @param {Snapshot} snapshot */
export function applySnapshot(storage, snapshot) {
  for (const key of PROGRESS_KEYS) {
    if (snapshot[key] === null || snapshot[key] === undefined) storage.removeItem(key);
    else storage.setItem(key, JSON.stringify(snapshot[key]));
  }
}

/** The server's document format (the same as a progress backup). @param {Snapshot} snapshot */
export const toDocument = snapshot => ({ format: 'descended-progress', version: 1, records: Object.fromEntries(PROGRESS_KEYS.map(key => [key, snapshot[key] ?? null])) });
/** @param {any} document @returns {Snapshot | null} */
export const fromDocument = document => document?.records ? Object.fromEntries(PROGRESS_KEYS.map(key => [key, document.records[key] ?? null])) : null;

const num = /** @param {any} value */ value => (Number.isFinite(value) ? value : 0);
const rank = /** @param {any} id */ id => (isDifficultyId(id) ? DIFFICULTIES[id].rank : -1);

/** Best of two records for one mission. @param {any} a @param {any} b */
function mergeMission(a, b) {
  if (!a) return b; if (!b) return a;
  const medal = bestMedal(a.bestMedal ?? null, b.bestMedal ?? null);
  // Times and scores count only on the newest edition of the map either side has flown.
  const edition = Math.max(a.edition ?? 1, b.edition ?? 1), current = [a, b].filter(record => (record.edition ?? 1) === edition);
  return {
    completions: Math.max(num(a.completions), num(b.completions)),
    bestScore: Math.max(...current.map(record => num(record.bestScore))),
    bestTimeMs: Math.min(...current.map(record => record.bestTimeMs ?? Infinity)),
    ...(edition > 1 ? { edition } : {}),
    lastCompletedAt: String(a.lastCompletedAt ?? '') > String(b.lastCompletedAt ?? '') ? a.lastCompletedAt : (b.lastCompletedAt ?? a.lastCompletedAt),
    hardestDifficulty: rank(a.hardestDifficulty) >= rank(b.hardestDifficulty) ? a.hardestDifficulty : b.hardestDifficulty,
    mostRescued: Math.max(num(a.mostRescued), num(b.mostRescued)),
    logIds: [...new Set([...(a.logIds ?? []), ...(b.logIds ?? [])])].slice(0, MAX_LOGS),
    ...(medal ? { bestMedal: medal } : {}),
  };
}

/** @param {any} base @param {any} local @param {any} cloud */
function mergeCampaign(base, local, cloud) {
  if (!local) return cloud; if (!cloud) return local;
  const baseMissions = base?.missions ?? {}, missions = { ...cloud.missions };
  for (const [id, record] of Object.entries(local.missions)) missions[id] = mergeMission(missions[id], record);
  // A mission this computer removed since the last sync (campaign reset) stays removed.
  for (const id of Object.keys(baseMissions)) if (!Object.hasOwn(local.missions, id) && canonical(cloud.missions[id]) === canonical(baseMissions[id])) delete missions[id];
  return { version: 1, missions };
}

/** @param {any} base @param {any} local @param {any} cloud */
function mergeDaily(base, local, cloud) {
  if (!local) return cloud; if (!cloud) return local;
  const days = { ...cloud.days };
  for (const [day, run] of Object.entries(local.days)) {
    const other = days[day];
    if (!other) { days[day] = run; continue; }
    const extraRuns = Math.max(0, num(run.runs) - num(base?.days?.[day]?.runs));
    days[day] = { timeMs: Math.min(num(other.timeMs) || Infinity, num(run.timeMs) || Infinity), medal: bestMedal(other.medal ?? null, run.medal ?? null), runs: num(other.runs) + extraRuns };
  }
  for (const day of Object.keys(days).sort().slice(0, -KEEP_DAYS)) delete days[day];
  return { version: 1, days };
}

/** Three-way choice for one value: this computer's if it changed since the last sync,
 * otherwise the account's. @template T @param {T} base @param {T} local @param {T} cloud @param {(a: T, b: T) => T} [both] */
function pick(base, local, cloud, both = a => a) {
  const localChanged = canonical(local) !== canonical(base), cloudChanged = canonical(cloud) !== canonical(base);
  return localChanged && cloudChanged ? both(local, cloud) : localChanged ? local : cloud;
}

/** The hangar: engineering levels, owned ships, parts and cosmetics, ship paint and fits merge three-way.
 * Credits are the last synced total plus what each computer earned since, minus what
 * the merged hangar added. So an item bought on two computers offline is paid for
 * once, and two different purchases are both paid for. If that leaves the total below
 * zero, this computer's newest purchases are sold back, most expensive first.
 * @param {any} base @param {any} local @param {any} cloud */
function mergeHangar(base, local, cloud) {
  if (!local) return cloud; if (!cloud) return local;
  /** @type {Record<string, number>} */ const levels = {};
  for (const upgrade of UPGRADES) {
    const level = pick(num(base?.levels?.[upgrade.id]), num(local.levels?.[upgrade.id]), num(cloud.levels?.[upgrade.id]), Math.max);
    if (level > 0) levels[upgrade.id] = level;
  }
  const [b, l, c] = [base?.garage, local.garage, cloud.garage].map(cleanGarage);
  /** @param {'hulls' | 'parts' | 'cosmetics'} kind */
  const owned = kind => {
    const [bs, ls, cs] = /** @type {string[][]} */ ([b[kind], l[kind], c[kind]]);
    return [...new Set([...bs, ...ls, ...cs])].filter(id => pick(bs.includes(id), ls.includes(id), cs.includes(id)));
  };
  const garage = { hulls: owned('hulls'), parts: owned('parts'), cosmetics: owned('cosmetics'), active: pick(b.active, l.active, c.active), ships: /** @type {Record<string, any>} */ ({}) };
  for (const id of new Set([...Object.keys(l.ships), ...Object.keys(c.ships)])) {
    const ship = pick(/** @type {any} */ (b.ships)[id] ?? null, /** @type {any} */ (l.ships)[id] ?? null, /** @type {any} */ (c.ships)[id] ?? null);
    if (ship) garage.ships[id] = ship;
  }
  const earnedSince = num(local.earned) - num(base?.earned) + num(cloud.earned) - num(base?.earned);
  const earned = Math.max(0, Math.round(num(base?.earned) + earnedSince));
  const merged = { version: 1, credits: 0, earned, levels, cleared: [...new Set([...(cloud.cleared ?? []), ...(local.cleared ?? [])])].slice(0, 200), garage: cleanGarage(garage) };
  const creditsFor = /** @param {any} record */ record => Math.round(num(base?.credits) + earnedSince - (inventoryValue(record) - inventoryValue(base)));
  let credits = creditsFor(merged);
  if (credits < 0) {
    // Sell back what this computer added (and the account did not), most expensive first.
    const lg = cleanGarage(local.garage);
    /** @type {{price: number, undo: () => void}[]} */ const sales = [];
    for (const kind of /** @type {const} */ (['hulls', 'parts', 'cosmetics'])) for (const id of merged.garage[kind]) {
      if (!lg[kind].includes(/** @type {any} */ (id)) || b[kind].includes(/** @type {any} */ (id)) || c[kind].includes(/** @type {any} */ (id))) continue;
      const price = kind === 'hulls' ? hull(id)?.price ?? 0 : kind === 'parts' ? part(id)?.price ?? 0 : cosmetic(id)?.price ?? 0;
      sales.push({ price, undo: () => { merged.garage[kind] = /** @type {any} */ (merged.garage[kind].filter(value => value !== id)); } });
    }
    for (const upgrade of UPGRADES) {
      const from = Math.max(num(base?.levels?.[upgrade.id]), num(cloud.levels?.[upgrade.id]));
      for (let level = num(merged.levels[upgrade.id]); level > from && level === num(local.levels?.[upgrade.id]); level--) {
        sales.push({ price: upgrade.costs[level - 1], undo: () => { merged.levels[upgrade.id] = num(merged.levels[upgrade.id]) - 1; if (!merged.levels[upgrade.id]) delete merged.levels[upgrade.id]; } });
      }
    }
    sales.sort((x, y) => y.price - x.price);
    for (const sale of sales) { if (credits >= 0) break; sale.undo(); merged.garage = cleanGarage(merged.garage); credits = creditsFor(merged); }
  }
  merged.credits = Math.max(0, credits);
  merged.earned = Math.max(merged.credits, merged.earned);
  return merged;
}

/** Three-way merge of this computer's progress into the account's. @param {Snapshot} base @param {Snapshot} local @param {Snapshot} cloud @returns {Snapshot} */
export function mergeProgress(base, local, cloud) {
  return {
    [CAMPAIGN]: mergeCampaign(base[CAMPAIGN], local[CAMPAIGN], cloud[CAMPAIGN]),
    [HANGAR]: mergeHangar(base[HANGAR], local[HANGAR], cloud[HANGAR]),
    [DAILY]: mergeDaily(base[DAILY], local[DAILY], cloud[DAILY]),
  };
}

/** First sign-in on a computer. @param {Snapshot} local @param {Snapshot | null} cloud @returns {Snapshot} */
export function firstLinkProgress(local, cloud) {
  if (!cloud || PROGRESS_KEYS.every(key => !cloud[key])) return local;
  return {
    [CAMPAIGN]: mergeCampaign(null, local[CAMPAIGN], cloud[CAMPAIGN]),
    // The account's hangar wins, so the same first-clear credits are never paid twice.
    [HANGAR]: cloud[HANGAR] ?? local[HANGAR],
    [DAILY]: mergeDaily(null, local[DAILY], cloud[DAILY]),
  };
}

/** @typedef {{get: () => Promise<{revision: number, progress: any}>, put: (revision: number, progress: any) => Promise<{revision: number} | {conflict: true, revision: number}>}} ProgressApi */
/** @typedef {'signed-out' | 'syncing' | 'synced' | 'offline' | 'error'} SyncState */

export default class ProgressSync {
  /** @param {{storage: Storage, api: ProgressApi, onApplied?: () => void, onStatus?: (state: SyncState, detail?: string) => void}} options */
  constructor({ storage, api, onApplied = () => {}, onStatus = () => {} }) {
    this.storage = storage; this.api = api; this.onApplied = onApplied; this.onStatus = onStatus;
    /** @type {{uid: string, revision: number, base: Snapshot | null} | null} */
    this.state = null;
    try { const saved = JSON.parse(storage.getItem(SYNC_KEY) ?? 'null'); if (saved && typeof saved.uid === 'string') this.state = saved; } catch { /* start unlinked */ }
    /** @type {SyncState} */ this.status = this.state ? 'offline' : 'signed-out';
    /** @type {Promise<{state: SyncState, detail?: string}> | null} */ this.running = null;
    this.again = false;
  }

  get uid() { return this.state?.uid ?? null; }

  /** True while this computer has progress the account has not received yet. */
  get dirty() { return !!this.state && (!this.state.base || canonical(snapshotProgress(this.storage)) !== canonical(this.state.base)); }

  /** Start syncing this computer with an account. @param {string} uid */
  link(uid) {
    if (this.state?.uid !== uid) {
      if (this.state) this.unlink();
      // Keep what this computer had as a guest; signing out puts it back.
      if (this.storage.getItem(GUEST_KEY) === null) this.storage.setItem(GUEST_KEY, JSON.stringify(snapshotProgress(this.storage)));
      this.state = { uid, revision: -1, base: null }; this.save();
    }
    return this.sync();
  }

  /** Stop syncing: this computer returns to the progress it had before signing in. */
  unlink() {
    let guest;
    try { guest = JSON.parse(this.storage.getItem(GUEST_KEY) ?? 'null'); } catch { guest = null; }
    applySnapshot(this.storage, guest ?? Object.fromEntries(PROGRESS_KEYS.map(key => [key, null])));
    this.storage.removeItem(GUEST_KEY); this.storage.removeItem(SYNC_KEY);
    this.state = null; this.setStatus('signed-out');
    this.onApplied();
  }

  /** Read, merge and write back. Concurrent calls share one run (and trigger one more). */
  sync() {
    if (!this.state) return Promise.resolve({ state: /** @type {SyncState} */ ('signed-out') });
    if (this.running) { this.again = true; return this.running; }
    this.running = this.run().finally(() => {
      this.running = null;
      if (this.again) { this.again = false; void this.sync(); }
    });
    return this.running;
  }

  /** @private @returns {Promise<{state: SyncState, detail?: string}>} */
  async run() {
    this.setStatus('syncing');
    for (let attempt = 0; attempt < 4 && this.state; attempt++) {
      const state = this.state, local = snapshotProgress(this.storage);
      let remote;
      try { remote = await this.api.get(); }
      catch (error) { return this.finish(isAuthError(error) ? 'error' : 'offline', describe(error)); }
      if (this.state !== state) return { state: this.status };
      const cloud = fromDocument(remote.progress);
      const merged = !state.base ? firstLinkProgress(local, cloud)
        : remote.revision === state.revision || !cloud ? local
          : mergeProgress(state.base, local, cloud);
      // The game saved something while we waited: start over with the new copy.
      if (canonical(snapshotProgress(this.storage)) !== canonical(local)) continue;
      if (canonical(merged) !== canonical(local)) { applySnapshot(this.storage, merged); this.onApplied(); }
      // What the account held is now the common ancestor, even if the upload below fails:
      // anything this computer changes from here on is merged onto the account's total.
      const known = { uid: state.uid, revision: remote.revision, base: cloud ?? Object.fromEntries(PROGRESS_KEYS.map(key => [key, null])) };
      this.state = known; this.save();
      let revision = remote.revision;
      if (!cloud || canonical(merged) !== canonical(cloud)) {
        let result;
        try { result = await this.api.put(remote.revision, toDocument(merged)); }
        catch (error) { return this.finish(isAuthError(error) ? 'error' : 'offline', describe(error)); }
        if ('conflict' in result) continue;
        revision = result.revision;
      }
      if (this.state !== known) return { state: this.status };
      this.state = { uid: state.uid, revision, base: merged }; this.save();
      return this.finish('synced');
    }
    return this.finish(this.state ? 'offline' : 'signed-out', 'Could not finish syncing; will retry.');
  }

  /** @private @param {SyncState} state @param {string} [detail] */
  finish(state, detail) { this.setStatus(state, detail); return { state, ...(detail ? { detail } : {}) }; }

  /** @private @param {SyncState} state @param {string} [detail] */
  setStatus(state, detail) { this.status = state; this.detail = detail ?? ''; this.onStatus(state, detail); }

  /** @private */
  save() { try { this.storage.setItem(SYNC_KEY, JSON.stringify(this.state)); } catch { /* storage full: sync from scratch next time */ } }
}

/** @param {any} error */
const isAuthError = error => error?.status === 401 || error?.code === 'unauthorized';
/** @param {any} error */
const describe = error => (error instanceof Error ? error.message : String(error ?? ''));
