/** Everything the hangar sells: hulls, workshop parts and paint-shop cosmetics, with
 * the rules for fitting parts. Pure data and functions, shared by the browser, the
 * headless game and (later) the game server, so every side agrees on what a ship is.
 *
 * Every hull keeps the same wall-collision radius (PLAYER_RADIUS): levels are validated
 * against it. What differs is `size`: how big the ship is drawn and how big a target it
 * is for robot fire (small ships are harder to hit, big ones easier). */

/** @typedef {'primary' | 'secondary' | 'shield' | 'utility'} SlotType */
/** @typedef {'kestrel' | 'wasp' | 'mule' | 'lancer' | 'magpie' | 'heron' | 'raven' | 'pathfinder' | 'ferry'} HullId */
/** @typedef {Record<SlotType, number>} SlotLayout */
/** @typedef {{shields: number, speed: number, acceleration: number, turn: number, size: number}} HullStats */
/** @typedef {{id: HullId, label: string, role: string, summary: string, price: number, points: number, power: number, slots: SlotLayout, stats: HullStats, perk?: string}} Hull */
/** @typedef {{shields?: number, speed?: number, acceleration?: number, turn?: number, damage?: number, twin?: number, ammo?: number, splash?: number, regen?: number, pickupRadius?: number, reviveSpeed?: number}} PartEffect */
/** @typedef {{weapon: 'laser' | 'missile' | 'plasma', ammo: number, homing?: boolean}} StartingWeapon */
/** @typedef {{id: string, slot: SlotType, label: string, summary: string, price: number, power: number, points: number, effect: PartEffect, starts?: StartingWeapon, stock?: boolean}} Part */
/** @typedef {Record<SlotType, (string | null)[]>} Fit */
/** @typedef {{name: string, primary: string, secondary: string, pattern: string, emblem: string, trail: string, canopy: string}} Look */
/** @typedef {{id: string, label: string, price: number}} Cosmetic */

export const SLOT_TYPES = /** @type {readonly SlotType[]} */ (Object.freeze(['primary', 'secondary', 'shield', 'utility']));
export const SLOT_LABELS = Object.freeze({ primary: 'Primary weapon', secondary: 'Secondary weapon', shield: 'Shield generator', utility: 'Utility' });
export const STOCK_HULL = /** @type {HullId} */ ('kestrel');
/** Anarchy "Open hangar" rooms give every pilot the same number of points to spend. */
export const ANARCHY_POINT_BUDGET = 10;
export const MAX_NAME_LENGTH = 20;

/** Listed cheapest first, which is also the order the hangar shows them in. @type {readonly Hull[]} */
export const HULLS = Object.freeze(/** @type {Hull[]} */ ([
  { id: 'kestrel', label: 'Kestrel', role: 'Stock salvage fighter', summary: 'The co-op workhorse. Nothing special, nothing missing.',
    price: 0, points: 0, power: 6, slots: { primary: 1, secondary: 1, shield: 1, utility: 1 }, stats: { shields: 100, speed: 1, acceleration: 1, turn: 1, size: 1 } },
  { id: 'wasp', label: 'Wasp', role: 'Interceptor', summary: 'Light and very quick. Two utility bays, thin shields.',
    price: 900, points: 3, power: 6, slots: { primary: 1, secondary: 1, shield: 1, utility: 2 }, stats: { shields: 75, speed: 1.15, acceleration: 1.2, turn: 1.15, size: 0.9 } },
  { id: 'mule', label: 'Mule', role: 'Heavy salvage tug', summary: 'Slow, tough and carries two missile racks.',
    price: 1200, points: 3, power: 8, slots: { primary: 1, secondary: 2, shield: 1, utility: 1 }, stats: { shields: 140, speed: 0.85, acceleration: 0.85, turn: 0.85, size: 1.15 } },
  { id: 'lancer', label: 'Lancer', role: 'Striker', summary: 'Two primary mounts and a big reactor, but no missile bay.',
    price: 1500, points: 4, power: 9, slots: { primary: 2, secondary: 0, shield: 1, utility: 1 }, stats: { shields: 90, speed: 1, acceleration: 0.95, turn: 1, size: 1.05 } },
  { id: 'magpie', label: 'Magpie', role: 'Scout and medic', summary: 'Nimble support ship. Revives wrecked teammates twice as fast.',
    price: 1100, points: 2, power: 7, slots: { primary: 1, secondary: 1, shield: 1, utility: 2 }, stats: { shields: 90, speed: 1.05, acceleration: 1.05, turn: 1.1, size: 1 }, perk: 'Revives teammates twice as fast' },
  { id: 'ferry', label: 'Ferry', role: 'Utility shuttle', summary: 'A sturdy little crew pod with hover pods. Cheap, forgiving and easy to fly.',
    price: 800, points: 2, power: 7, slots: { primary: 1, secondary: 1, shield: 1, utility: 2 }, stats: { shields: 120, speed: 0.95, acceleration: 0.9, turn: 0.95, size: 1.05 } },
  { id: 'heron', label: 'Heron', role: 'Duelist', summary: 'Long-nosed dogfighter with gull wings and the tightest turn in the hangar.',
    price: 1300, points: 3, power: 7, slots: { primary: 1, secondary: 1, shield: 1, utility: 1 }, stats: { shields: 85, speed: 1.1, acceleration: 1.1, turn: 1.25, size: 0.95 } },
  { id: 'raven', label: 'Raven', role: 'Strike interceptor', summary: 'A flat black arrowhead built for speed. Hits first, can’t take much back.',
    price: 1400, points: 4, power: 6, slots: { primary: 1, secondary: 1, shield: 1, utility: 1 }, stats: { shields: 70, speed: 1.25, acceleration: 1.25, turn: 1.1, size: 0.85 } },
  { id: 'pathfinder', label: 'Pathfinder', role: 'Deep-range explorer', summary: 'A long survey cruiser: slow and heavily shielded, with three utility bays and the biggest reactor.',
    price: 2200, points: 5, power: 10, slots: { primary: 1, secondary: 1, shield: 1, utility: 3 }, stats: { shields: 160, speed: 0.8, acceleration: 0.8, turn: 0.8, size: 1.25 } },
]).sort((a, b) => a.price - b.price));

/** @type {readonly Part[]} */
export const PARTS = Object.freeze([
  { id: 'pulse', slot: 'primary', label: 'Pulse cannon', summary: 'Stock gun. Never runs dry.', price: 0, power: 0, points: 0, effect: {}, stock: true },
  { id: 'twin-pulse', slot: 'primary', label: 'Twin pulse', summary: 'Two barrels: every pulse shot is a pair, each at 60% strength (20% more damage per round).', price: 300, power: 2, points: 1, effect: { twin: 1 } },
  { id: 'laser-mount', slot: 'primary', label: 'Laser mount', summary: 'Start every mission with the laser and 30 rounds.', price: 650, power: 3, points: 2, effect: {}, starts: { weapon: 'laser', ammo: 30 } },
  { id: 'plasma-mount', slot: 'primary', label: 'Plasma mount', summary: 'Start every mission with the plasma gun and 15 rounds.', price: 900, power: 4, points: 3, effect: {}, starts: { weapon: 'plasma', ammo: 15 } },
  { id: 'missile-rack', slot: 'secondary', label: 'Concussion rack', summary: 'Start with 6 concussion missiles.', price: 350, power: 2, points: 2, effect: {}, starts: { weapon: 'missile', ammo: 6 } },
  { id: 'homing-rack', slot: 'secondary', label: 'Homing rack', summary: 'Start with 4 missiles that steer toward robots.', price: 700, power: 3, points: 3, effect: {}, starts: { weapon: 'missile', ammo: 4, homing: true } },
  { id: 'shield-standard', slot: 'shield', label: 'Standard shield', summary: 'Stock generator.', price: 0, power: 0, points: 0, effect: {}, stock: true },
  { id: 'shield-regen', slot: 'shield', label: 'Regenerative shield', summary: '15 fewer shields, but recharges 5 per second after 4 s without a hit.', price: 600, power: 3, points: 2, effect: { shields: -15, regen: 5 } },
  { id: 'shield-hardened', slot: 'shield', label: 'Hardened shield', summary: 'Takes half damage from explosions and splash.', price: 550, power: 3, points: 2, effect: { splash: 0.5 } },
  { id: 'armour-plate', slot: 'utility', label: 'Armour plating', summary: '+20 shields, 4% slower.', price: 300, power: 2, points: 1, effect: { shields: 20, speed: -0.04 } },
  { id: 'extended-magazine', slot: 'utility', label: 'Extended magazine', summary: '+25% pulse ammunition.', price: 200, power: 1, points: 1, effect: { ammo: 0.25 } },
  { id: 'salvage-magnet', slot: 'utility', label: 'Salvage magnet', summary: 'Pulls in pickups from twice as far.', price: 250, power: 1, points: 1, effect: { pickupRadius: 2 } },
  { id: 'vector-thrusters', slot: 'utility', label: 'Vector thrusters', summary: '+10% acceleration and turn rate.', price: 450, power: 2, points: 2, effect: { acceleration: 0.1, turn: 0.1 } },
  { id: 'revive-kit', slot: 'utility', label: 'Field repair kit', summary: 'Co-op: revive wrecked teammates 50% faster.', price: 300, power: 1, points: 0, effect: { reviveSpeed: 1.5 } },
]);

/** Paint is free; patterns and emblems are bought once and usable on every ship. */
export const PAINTS = Object.freeze(['#4d6d80', '#293f50', '#d78134', '#c23b3b', '#e8c547', '#3f9e5a', '#2f7fd1', '#7a4fc9', '#d9dde2', '#2a2a2e', '#e06aa3', '#38c9c0']);
export const TRAILS = Object.freeze(['#00ffff', '#ff8800', '#ff3355', '#66ff66', '#bb66ff', '#ffffff']);
export const CANOPIES = Object.freeze(['#44ccff', '#ffb347', '#9dff9d', '#d0d0ff']);
/** @type {readonly Cosmetic[]} */
export const PATTERNS = Object.freeze([
  { id: 'none', label: 'Plain', price: 0 }, { id: 'stripe', label: 'Racing stripe', price: 0 }, { id: 'split', label: 'Split', price: 0 },
  { id: 'chevrons', label: 'Chevrons', price: 100 }, { id: 'hazard', label: 'Hazard bands', price: 150 },
]);
/** @type {readonly Cosmetic[]} */
export const EMBLEMS = Object.freeze([
  { id: 'none', label: 'None', price: 0 }, { id: 'star', label: 'Star', price: 0 }, { id: 'ring', label: 'Ring', price: 0 },
  { id: 'bolt', label: 'Bolt', price: 100 }, { id: 'wing', label: 'Wing', price: 100 }, { id: 'pick', label: 'Miner’s pick', price: 120 },
]);

const hullById = new Map(HULLS.map(hull => [hull.id, hull]));
const partById = new Map(PARTS.map(part => [part.id, part]));
/** @type {Map<string, Cosmetic>} */
const cosmeticById = new Map([...PATTERNS.map(item => /** @type {[string, Cosmetic]} */ ([`pattern:${item.id}`, item])), ...EMBLEMS.map(item => /** @type {[string, Cosmetic]} */ ([`emblem:${item.id}`, item]))]);

/** @param {unknown} id @returns {Hull | undefined} */
export const hull = id => hullById.get(/** @type {HullId} */ (id));
/** @param {unknown} id @returns {Part | undefined} */
export const part = id => partById.get(/** @type {string} */ (id));
/** A cosmetic by its owned-list key, such as `pattern:hazard`. @param {unknown} key */
export const cosmetic = key => cosmeticById.get(/** @type {string} */ (key));
/** Cosmetics that cost credits, keyed the way the save stores them. */
export const PAID_COSMETICS = Object.freeze([...cosmeticById].filter(([, item]) => item.price > 0).map(([key]) => key));

/** The stock fit for a hull: pulse and the standard shield, every other bay empty.
 * @param {HullId} id @returns {Fit} */
export function stockFit(id) {
  const slots = hull(id)?.slots ?? HULLS[0].slots;
  /** @type {Fit} */ const fit = { primary: [], secondary: [], shield: [], utility: [] };
  for (const type of SLOT_TYPES) for (let i = 0; i < slots[type]; i++) fit[type].push(null);
  if (fit.primary.length) fit.primary[0] = 'pulse';
  if (fit.shield.length) fit.shield[0] = 'shield-standard';
  return fit;
}

/** @param {HullId} id @returns {Look} */
export function defaultLook(id) {
  /** Each hull's factory paint: [hull, trim, engine glow] as indexes into PAINTS and TRAILS. */
  const factory = /** @type {Record<HullId, [number, number, number]>} */ ({ kestrel: [0, 1, 0], wasp: [6, 1, 0], mule: [4, 1, 0], lancer: [3, 1, 0], magpie: [11, 1, 0],
    ferry: [8, 2, 1], heron: [8, 6, 0], raven: [9, 3, 2], pathfinder: [8, 1, 5] })[id] ?? [0, 1, 0];
  return { name: hull(id)?.label ?? 'Kestrel', primary: PAINTS[factory[0]], secondary: PAINTS[factory[1]], pattern: 'none', emblem: 'none', trail: TRAILS[factory[2]], canopy: CANOPIES[0] };
}

/** Parts in a fit, ignoring empty bays. @param {Fit} fit @returns {Part[]} */
export const fittedParts = fit => SLOT_TYPES.flatMap(type => (fit[type] ?? []).map(part).filter(/** @returns {p is Part} */ p => !!p));
/** @param {Fit} fit */
export const powerUsed = fit => fittedParts(fit).reduce((sum, item) => sum + item.power, 0);
/** Anarchy points for a ship (hull plus parts). @param {HullId} id @param {Fit} fit */
export const loadoutPoints = (id, fit) => (hull(id)?.points ?? 0) + fittedParts(fit).reduce((sum, item) => sum + item.points, 0);

/** Why a fit is not allowed on a hull, or an empty list. @param {HullId} id @param {Fit} fit @param {(partId: string) => boolean} [owns] */
export function fitProblems(id, fit, owns = () => true) {
  const ship = hull(id); if (!ship) return ['Unknown hull.'];
  /** @type {string[]} */ const problems = [];
  for (const type of SLOT_TYPES) {
    const bays = fit[type] ?? [];
    if (bays.length !== ship.slots[type]) problems.push(`${SLOT_LABELS[type]}: the ${ship.label} has ${ship.slots[type]} bay${ship.slots[type] === 1 ? '' : 's'}.`);
    for (const partId of bays) {
      if (partId === null) continue;
      const item = part(partId);
      if (!item) problems.push(`Unknown part ${partId}.`);
      else if (item.slot !== type) problems.push(`${item.label} does not fit a ${SLOT_LABELS[type].toLowerCase()} bay.`);
      else if (!item.stock && !owns(item.id)) problems.push(`You don't own the ${item.label}.`);
    }
  }
  const used = new Set();
  for (const item of fittedParts(fit)) {
    if (!item.stock && used.has(item.id)) problems.push(`${item.label} can only be fitted once per ship.`);
    used.add(item.id);
  }
  if (powerUsed(fit) > ship.power) problems.push(`Needs ${powerUsed(fit)} power; the ${ship.label}'s reactor gives ${ship.power}.`);
  if (ship.slots.primary && (fit.primary ?? []).every(value => value === null)) problems.push('A ship needs at least one primary weapon.');
  if (ship.slots.shield && (fit.shield ?? []).every(value => value === null)) problems.push('A ship needs a shield generator.');
  return problems;
}

/** What a ship flies like: hull × fitted parts × engineering upgrades (Hangar levels).
 * Used for the workshop's stat bars now and to set up the ship in flight next.
 * @param {HullId} id @param {Fit} fit @param {{maxHealth: number, power: number, ammo: number, speed: number}} [engineering] */
export function shipStats(id, fit, engineering = { maxHealth: 100, power: 1, ammo: 1, speed: 1 }) {
  const base = (hull(id) ?? HULLS[0]).stats;
  const parts = fittedParts(fit);
  const add = /** @param {keyof PartEffect} key */ key => parts.reduce((sum, item) => sum + (item.effect[key] ?? 0), 0);
  const mul = /** @param {keyof PartEffect} key */ key => parts.reduce((product, item) => product * (item.effect[key] ?? 1), 1);
  /** @type {StartingWeapon[]} */ const starts = parts.flatMap(item => (item.starts ? [item.starts] : []));
  return {
    shields: Math.max(25, Math.round(base.shields + (engineering.maxHealth - 100) + add('shields'))),
    speed: base.speed * engineering.speed * (1 + add('speed')),
    acceleration: base.acceleration * engineering.speed * (1 + add('acceleration')),
    turn: base.turn * (1 + add('turn')),
    damage: engineering.power * mul('damage'),
    twin: parts.some(item => !!item.effect.twin),
    homing: starts.some(start => !!start.homing),
    size: base.size ?? 1,
    ammo: engineering.ammo + add('ammo'),
    splash: mul('splash'),
    regen: add('regen'),
    pickupRadius: mul('pickupRadius'),
    reviveSpeed: mul('reviveSpeed') * (id === 'magpie' ? 2 : 1),
    starts,
  };
}

/** Keep only well-formed look fields; anything else falls back to the hull's default.
 * @param {HullId} id @param {any} raw @param {(key: string) => boolean} [owns] @returns {Look} */
export function cleanLook(id, raw, owns = () => true) {
  const fallback = defaultLook(id);
  const pick = /** @param {readonly string[]} list @param {unknown} value @param {string} otherwise */ (list, value, otherwise) => (typeof value === 'string' && list.includes(value.toLowerCase()) ? value.toLowerCase() : otherwise);
  const allowed = /** @param {'pattern' | 'emblem'} kind @param {unknown} value */ (kind, value) => {
    const item = cosmetic(`${kind}:${value}`);
    return item && (item.price === 0 || owns(`${kind}:${value}`)) ? /** @type {string} */ (value) : 'none';
  };
  const name = typeof raw?.name === 'string' ? raw.name.replace(/[^\p{L}\p{N} .'-]/gu, '').trim().slice(0, MAX_NAME_LENGTH) : '';
  return {
    name: name || fallback.name,
    primary: pick(PAINTS, raw?.primary, fallback.primary), secondary: pick(PAINTS, raw?.secondary, fallback.secondary),
    pattern: allowed('pattern', raw?.pattern), emblem: allowed('emblem', raw?.emblem),
    trail: pick(TRAILS, raw?.trail, fallback.trail), canopy: pick(CANOPIES, raw?.canopy, fallback.canopy),
  };
}

/** Fit bays to a hull's layout, dropping anything unknown, misplaced, unowned or over
 * the power budget (last bays first). @param {HullId} id @param {any} raw @param {(partId: string) => boolean} [owns] @returns {Fit} */
export function cleanFit(id, raw, owns = () => true) {
  const fit = stockFit(id);
  for (const type of SLOT_TYPES) {
    for (let i = 0; i < fit[type].length; i++) {
      const value = raw?.[type]?.[i];
      if (value === null) fit[type][i] = null;
      const item = part(value);
      if (item && item.slot === type && (item.stock || owns(item.id))) fit[type][i] = item.id;
    }
  }
  const seen = new Set();
  for (const type of SLOT_TYPES) fit[type] = fit[type].map(partId => {
    const item = part(partId); if (!item || item.stock) return partId;
    if (seen.has(item.id)) return null;
    seen.add(item.id); return partId;
  });
  const ship = hull(id) ?? HULLS[0];
  for (const type of [...SLOT_TYPES].reverse()) for (let i = fit[type].length - 1; i >= 0 && powerUsed(fit) > ship.power; i--) if (!part(fit[type][i])?.stock) fit[type][i] = null;
  // Every ship keeps at least one gun and a shield generator.
  if (fit.primary.length && fit.primary.every(value => value === null)) /** @type {(string | null)[]} */ (fit.primary)[0] = 'pulse';
  if (fit.shield.length && fit.shield.every(value => value === null)) /** @type {(string | null)[]} */ (fit.shield)[0] = 'shield-standard';
  return fit;
}
