/** Kestrel's hangar: credits earned by finishing missions, spent on engineering
 * upgrades (every ship) and on the hangar's ships: hulls, workshop parts and paint-shop
 * cosmetics. Upgrades apply in single player only. The daily challenge and online
 * matches always fly the stock ship, so their leaderboards stay fair.
 *
 * Ships, parts and paint live inside the same saved record (`descended.hangar.v1`,
 * field `garage`, a name kept for save compatibility), so account sync, backups and the server's checks carry it unchanged. */
import { HULLS, PAID_COSMETICS, STOCK_HULL, cleanFit, cleanLook, cosmetic, fitProblems, hull, part, stockFit, defaultLook } from './ShipCatalog.js';

/** @typedef {'plating' | 'capacitor' | 'racks' | 'thrusters'} UpgradeId */
/** @typedef {{id: UpgradeId, label: string, summary: string, costs: readonly number[], perLevel: string}} Upgrade */
/** @typedef {import('./ShipCatalog.js').HullId} HullId */
/** @typedef {import('./ShipCatalog.js').Fit} Fit */
/** @typedef {import('./ShipCatalog.js').Look} Look */
/** @typedef {{look: Look, fit: Fit}} ShipConfig */
/** @typedef {{hulls: HullId[], parts: string[], cosmetics: string[], active: HullId, ships: Partial<Record<HullId, ShipConfig>>}} GarageRecord */

/** @type {readonly Upgrade[]} */
export const UPGRADES = Object.freeze([
  { id: 'plating', label: 'Shield plating', summary: 'More shields before you go down', perLevel: '+10 shields', costs: Object.freeze([150, 300, 500]) },
  { id: 'capacitor', label: 'Weapon capacitor', summary: 'Every weapon hits harder', perLevel: '+10% damage', costs: Object.freeze([200, 400, 650]) },
  { id: 'racks', label: 'Ammo racks', summary: 'Start with more pulse ammunition and carry more', perLevel: '+15% pulse ammo', costs: Object.freeze([120, 250, 400]) },
  { id: 'thrusters', label: 'Thrusters', summary: 'Faster top speed and acceleration', perLevel: '+5% speed', costs: Object.freeze([180, 350, 550]) },
]);
export const MAX_LEVEL = 3;
const HANGAR_KEY = 'descended.hangar.v1';

/** What a set of upgrade levels does to the ship.
 * @param {Partial<Record<UpgradeId, number>>} levels */
export function upgradeEffects(levels) {
  const level = /** @param {UpgradeId} id */ id => Math.max(0, Math.min(MAX_LEVEL, Math.floor(levels[id] ?? 0)));
  return {
    maxHealth: 100 + 10 * level('plating'),
    power: 1 + 0.1 * level('capacitor'),
    ammo: 1 + 0.15 * level('racks'),
    speed: 1 + 0.05 * level('thrusters'),
  };
}

/** The most salvage one mission pays for, before the replay share. */
export const MAX_SALVAGE = 150;

/** @typedef {{kills?: number, rescued?: number, logs?: number, secrets?: number, salvage?: number, medal?: string | null, kind?: 'first' | 'replay' | 'other'}} CreditRun */

/** What a finished mission pays for, item by item, before the replay share. @param {CreditRun} run @returns {[string, number][]} */
export function creditItems({ kills = 0, rescued = 0, logs = 0, secrets = 0, salvage = 0, medal = null }) {
  return /** @type {[string, number][]} */ ([['contract', 50], ['robots', 10 * kills], ['miners', 40 * rescued], ['logs', 20 * logs], ['secrets', 30 * secrets],
    ['salvage', Math.min(MAX_SALVAGE, salvage)], [`${medal} medal`, medal === 'gold' ? 120 : medal === 'silver' ? 50 : 0]]).filter(([, amount]) => amount > 0);
}

/** Credits for one finished mission. @param {CreditRun} run */
export function creditsForRun(run) {
  const kind = run.kind ?? 'first', total = creditItems(run).reduce((sum, [, amount]) => sum + amount, 0);
  // Replays pay half and player-made levels a quarter, so nothing is worth farming.
  return Math.round(total * (kind === 'first' ? 1 : kind === 'replay' ? 0.5 : 0.25));
}

/** One line on where a mission's credits came from. @param {{ items: [string, number][], kind: 'first' | 'replay' | 'other', daily: number }} credits */
export function creditBreakdown({ items, kind, daily }) {
  const share = kind === 'replay' ? ' (replay: half pay)' : kind === 'other' ? ' (player-made level: quarter pay)' : '';
  return `${items.map(([label, amount]) => `${label} ${amount}`).join(' · ')}${share}${daily ? ` · daily bonus ${daily}` : ''}`;
}

/** Extra for the first finish of a day's challenge: 60, and 15 more for each day in a row, up to a week.
 * @param {number} streak days in a row, today included */
export const dailyBonus = streak => 60 + 15 * (Math.min(7, Math.max(1, Math.floor(streak) || 1)) - 1);

/** Clean ships, parts and paint from any saved value: only known items, every ship fitted legally.
 * @param {any} raw @returns {GarageRecord} */
export function cleanGarage(raw) {
  const list = /** @param {unknown} value @param {(id: string) => boolean} known */ (value, known) =>
    Array.isArray(value) ? [...new Set(value.filter(id => typeof id === 'string' && known(id)))] : [];
  const hulls = /** @type {HullId[]} */ (list(raw?.hulls, id => !!hull(id) && id !== STOCK_HULL));
  const parts = list(raw?.parts, id => !!part(id) && !part(id)?.stock);
  const cosmetics = list(raw?.cosmetics, id => PAID_COSMETICS.includes(id));
  const owned = /** @type {HullId[]} */ ([STOCK_HULL, ...hulls]);
  /** @type {Partial<Record<HullId, ShipConfig>>} */ const ships = {};
  for (const id of owned) {
    const saved = raw?.ships?.[id];
    if (!saved) continue;
    ships[id] = { look: cleanLook(id, saved.look, key => cosmetics.includes(key)), fit: cleanFit(id, saved.fit, partId => parts.includes(partId)) };
  }
  const active = owned.includes(raw?.active) ? raw.active : STOCK_HULL;
  return { hulls, parts, cosmetics, active, ships };
}

/** What everything in a hangar record cost: engineering levels, hulls, parts and
 * cosmetics. Syncing charges for what was added, so nothing is ever free or paid twice.
 * @param {any} record */
export function inventoryValue(record) {
  if (!record) return 0;
  let total = 0;
  for (const upgrade of UPGRADES) {
    const level = Math.max(0, Math.min(MAX_LEVEL, Math.floor(Number(record.levels?.[upgrade.id]) || 0)));
    for (let i = 0; i < level; i++) total += upgrade.costs[i];
  }
  const garage = cleanGarage(record.garage);
  for (const id of garage.hulls) total += hull(id)?.price ?? 0;
  for (const id of garage.parts) total += part(id)?.price ?? 0;
  for (const key of garage.cosmetics) total += cosmetic(key)?.price ?? 0;
  return total;
}

export default class Hangar {
  /** @param {() => Storage | undefined} [storageProvider] */
  constructor(storageProvider = () => globalThis.localStorage) {
    this.credits = 0; this.earned = 0;
    /** @type {Partial<Record<UpgradeId, number>>} */ this.levels = {};
    /** Missions that have paid their first-clear credits. @type {Set<string>} */ this.cleared = new Set();
    /** @type {GarageRecord} */ this.garage = cleanGarage(null);
    try {
      this.storage = storageProvider();
      const saved = JSON.parse(this.storage?.getItem(HANGAR_KEY) ?? 'null');
      if (saved?.version === 1) {
        this.credits = Math.max(0, Math.floor(Number(saved.credits) || 0));
        this.earned = Math.max(this.credits, Math.floor(Number(saved.earned) || 0));
        if (Array.isArray(saved.cleared)) for (const id of saved.cleared.slice(0, 200)) if (typeof id === 'string') this.cleared.add(id.slice(0, 64));
        for (const upgrade of UPGRADES) {
          const value = Math.floor(Number(saved.levels?.[upgrade.id]) || 0);
          if (value > 0) this.levels[upgrade.id] = Math.min(MAX_LEVEL, value);
        }
        this.garage = cleanGarage(saved.garage);
      }
    } catch { this.storage = undefined; }
  }

  get effects() { return upgradeEffects(this.levels); }

  /** @param {UpgradeId} id */
  level(id) { return this.levels[id] ?? 0; }

  /** The next level's price, or null at the top. @param {UpgradeId} id */
  price(id) {
    const upgrade = UPGRADES.find(value => value.id === id);
    return upgrade && this.level(id) < MAX_LEVEL ? upgrade.costs[this.level(id)] : null;
  }

  /** Note a cleared mission; true the first time (it pays full credits). @param {string} id */
  markCleared(id) {
    if (this.cleared.has(id)) return false;
    this.cleared.add(id); this.save();
    return true;
  }

  /** @param {number} amount */
  earn(amount) {
    const credits = Math.max(0, Math.round(amount));
    this.credits += credits; this.earned += credits; this.save();
    return credits;
  }

  /** @param {number} price */
  spend(price) {
    if (price > this.credits) throw new Error(`Not enough credits: ${price} needed.`);
    this.credits -= price;
  }

  /** Buy the next level of an upgrade. @param {UpgradeId} id */
  buy(id) {
    const price = this.price(id);
    if (price === null) throw new Error('That upgrade is already at its top level.');
    this.spend(price); this.levels[id] = this.level(id) + 1; this.save();
    return this.levels[id];
  }

  /** Sell every engineering upgrade back at full price (for players who want the stock ship again). */
  refund() {
    for (const upgrade of UPGRADES) for (let i = 0; i < this.level(upgrade.id); i++) this.credits += upgrade.costs[i];
    this.levels = {}; this.save();
  }

  // ---- Ships ----

  /** Hulls in the hangar, the stock Kestrel first. @returns {HullId[]} */
  get ownedHulls() { return [STOCK_HULL, ...HULLS.filter(item => this.garage.hulls.includes(item.id)).map(item => item.id)]; }
  /** @param {HullId} id */
  ownsHull(id) { return id === STOCK_HULL || this.garage.hulls.includes(id); }
  get activeHull() { return this.garage.active; }

  /** A ship's paint and fit (defaults until the player changes them). @param {HullId} id @returns {ShipConfig} */
  ship(id) {
    const saved = this.garage.ships[id];
    return { look: saved?.look ?? defaultLook(id), fit: saved?.fit ?? stockFit(id) };
  }

  /** @param {HullId} id */
  buyHull(id) {
    const item = hull(id);
    if (!item) throw new Error('There is no such ship.');
    if (this.ownsHull(id)) throw new Error(`The ${item.label} is already in your hangar.`);
    this.spend(item.price); this.garage.hulls.push(id); this.save();
  }

  /** Sell a hull back for its full price; its paint and fit are forgotten. @param {HullId} id */
  sellHull(id) {
    const item = hull(id);
    if (!item || id === STOCK_HULL) throw new Error('The Kestrel is Kestrel Salvage’s; it can’t be sold.');
    if (!this.ownsHull(id)) throw new Error(`You don't own the ${item.label}.`);
    this.garage.hulls = this.garage.hulls.filter(value => value !== id);
    delete this.garage.ships[id];
    if (this.garage.active === id) this.garage.active = STOCK_HULL;
    this.credits += item.price; this.save();
  }

  /** The ship you fly in single player. @param {HullId} id */
  selectHull(id) {
    if (!this.ownsHull(id)) throw new Error(`Buy the ${hull(id)?.label ?? 'ship'} first.`);
    this.garage.active = id; this.save();
  }

  // ---- Workshop parts (bought once, fit on any ship) ----

  /** @param {string} id */
  ownsPart(id) { return !!part(id)?.stock || this.garage.parts.includes(id); }

  /** @param {string} id */
  buyPart(id) {
    const item = part(id);
    if (!item) throw new Error('There is no such part.');
    if (this.ownsPart(id)) throw new Error(`You already own the ${item.label}.`);
    this.spend(item.price); this.garage.parts.push(id); this.save();
  }

  /** Sell a part back for its full price; it comes off every ship it was fitted to. @param {string} id */
  sellPart(id) {
    const item = part(id);
    if (!item || item.stock) throw new Error('Stock parts can’t be sold.');
    if (!this.ownsPart(id)) throw new Error(`You don't own the ${item.label}.`);
    this.garage.parts = this.garage.parts.filter(value => value !== id);
    for (const [hullId, config] of Object.entries(this.garage.ships)) {
      if (config) config.fit = cleanFit(/** @type {HullId} */ (hullId), config.fit, partId => this.garage.parts.includes(partId));
    }
    this.credits += item.price; this.save();
  }

  /** Put a part (or nothing) in one bay. Refuses fits over the power budget.
   * @param {HullId} id @param {import('./ShipCatalog.js').SlotType} slot @param {number} index @param {string | null} partId */
  fitPart(id, slot, index, partId) {
    if (!this.ownsHull(id)) throw new Error(`You don't own the ${hull(id)?.label ?? 'ship'}.`);
    const config = this.ship(id);
    const fit = /** @type {Fit} */ (JSON.parse(JSON.stringify(config.fit)));
    if (!(index >= 0 && index < (fit[slot]?.length ?? 0))) throw new Error('That bay does not exist.');
    // A part moved into a new bay leaves its old one.
    if (partId && !part(partId)?.stock) for (const type of /** @type {const} */ (['primary', 'secondary', 'shield', 'utility'])) fit[type] = fit[type].map(value => (value === partId ? null : value));
    fit[slot][index] = partId;
    const problems = fitProblems(id, fit, partIdToCheck => this.ownsPart(partIdToCheck));
    if (problems.length) throw new Error(problems[0]);
    this.garage.ships[id] = { look: config.look, fit }; this.save();
    return fit;
  }

  // ---- Paint shop ----

  /** @param {string} key such as `pattern:hazard` */
  ownsCosmetic(key) { const item = cosmetic(key); return !!item && (item.price === 0 || this.garage.cosmetics.includes(key)); }

  /** @param {string} key */
  buyCosmetic(key) {
    const item = cosmetic(key);
    if (!item) throw new Error('There is no such design.');
    if (this.ownsCosmetic(key)) throw new Error(`You already own ${item.label}.`);
    this.spend(item.price); this.garage.cosmetics.push(key); this.save();
  }

  /** Change a ship's name or paint. Unowned or unknown choices fall back to defaults.
   * @param {HullId} id @param {Partial<Look>} changes */
  setLook(id, changes) {
    if (!this.ownsHull(id)) throw new Error(`You don't own the ${hull(id)?.label ?? 'ship'}.`);
    const config = this.ship(id);
    const look = cleanLook(id, { ...config.look, ...changes }, key => this.ownsCosmetic(key));
    this.garage.ships[id] = { look, fit: config.fit }; this.save();
    return look;
  }

  save() {
    try {
      this.storage?.setItem(HANGAR_KEY, JSON.stringify({ version: 1, credits: this.credits, earned: this.earned, levels: this.levels, cleared: [...this.cleared], garage: this.garage }));
      return true;
    } catch { return false; }
  }
}
