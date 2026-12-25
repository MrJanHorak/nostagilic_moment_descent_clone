/** One pilot in a session: their ship and everything that belongs to them alone
 * (shields, weapons, ammunition, timed boosts). Shared progress such as score,
 * kills and difficulty stays on GameState. Field names match the loadout fields
 * that firing and pickups already read, so a Pilot can stand in for GameState there. */

/** @returns {import('../contracts.js').WeaponInventory} */
export function createWeaponInventory() {
  return {
    pulse: { unlocked: true, ammo: Infinity },
    laser: { unlocked: false, ammo: 0 },
    missile: { unlocked: false, ammo: 0 },
    plasma: { unlocked: false, ammo: 0 },
  };
}

/** What the pilot's hangar ship adds in flight (single player; online and the daily
 * challenge fly the stock ship). Neutral values change nothing.
 * @typedef {{hullId: string, twin: boolean, homing: boolean, splash: number, regen: number, pickupRadius: number, size: number}} FlightLoadout */
/** @returns {FlightLoadout} */
export const neutralLoadout = () => ({ hullId: 'kestrel', twin: false, homing: false, splash: 1, regen: 0, pickupRadius: 1, size: 1 });
/** Regenerative shields start recharging this long after the last hit. */
export const REGEN_DELAY_MS = 4000;

/** The pulse refills itself to this many shots, one every so many seconds. */
export const EMERGENCY_PULSE = Object.freeze({ shots: 10, seconds: 0.9 });

export default class Pilot {
  /** @param {{id: string, local?: boolean, ship?: import('../entities/Spaceship.js').default | null, maxHealth?: number}} options */
  constructor({ id, local = false, ship = null, maxHealth = 100 }) {
    if (typeof id !== 'string' || !id) throw new TypeError('A pilot needs an id');
    this.id = id;
    /** Only the local pilot drives this screen's HUD, audio and camera effects. */
    this.local = local;
    /** @type {import('../entities/Spaceship.js').default | null} */
    this.ship = ship;
    this.maxHealth = maxHealth;
    this.health = maxHealth;
    this.alive = true;
    /** Robots this pilot destroyed this session (kill credit for scoring and later modes). */
    this.kills = 0;
    /** @type {import('../contracts.js').WeaponType} */
    this.currentWeapon = 'pulse';
    /** @type {import('../contracts.js').WeaponInventory} */
    this.weaponInventory = createWeaponInventory();
    this.pulseAmmoCapacity = Infinity;
    this.speedMultiplier = 1;
    this.weaponPower = 1;
    /** @type {Map<import('../contracts.js').TimedModifier, number>} */
    this.modifierTimers = new Map();
    /** The flight command this pilot is holding; replaced whenever a new one arrives.
     * The local pilot is flown by InputManager instead. @type {import('../contracts.js').FlightInput} */
    this.input = {};
    /** @type {FlightLoadout} */
    this.loadout = neutralLoadout();
    /** Session time of the last damage taken (regenerative shields wait after a hit). */
    this.lastHitMs = -Infinity;
    /** Seconds of emergency charge gathered towards the next pulse. */ this.pulseCharge = 0;
  }

  /** With the pulse nearly empty, its capacitor slowly refills to a last few shots, so a mission
   * can never be stranded without ammunition. @param {number} delta seconds @returns {boolean} a shot was added */
  chargePulse(delta) {
    const { pulse } = this.weaponInventory;
    if (!this.alive || !Number.isFinite(pulse.ammo) || pulse.ammo >= EMERGENCY_PULSE.shots) { this.pulseCharge = 0; return false; }
    this.pulseCharge += delta;
    if (this.pulseCharge < EMERGENCY_PULSE.seconds) return false;
    this.pulseCharge -= EMERGENCY_PULSE.seconds; pulse.ammo++; return true;
  }

  /** World position of the ship's authoritative root (not its camera shake). */
  get position() { return this.ship?.group.position ?? null; }
  get radius() { return this.ship?.radius ?? 0.5; }
  get velocity() { return this.ship?.velocity ?? null; }

  resetWeapons() {
    this.pulseAmmoCapacity = Infinity;
    this.currentWeapon = 'pulse';
    this.weaponInventory = createWeaponInventory();
  }

  /** Back in the fight after going down (Anarchy): full shields and a fresh loadout;
   * kills this session are kept. @param {import('./GameSession.js').default} session */
  respawn(session) {
    const kills = this.kills;
    this.resetForSession(session);
    this.kills = kills;
  }

  /** @param {import('./GameSession.js').default} session */
  resetForSession(session) {
    this.health = this.maxHealth;
    this.alive = true; this.pulseCharge = 0;
    this.kills = 0;
    this.input = {};
    this.speedMultiplier = 1;
    this.weaponPower = 1;
    for (const timer of this.modifierTimers.values()) session.cancel(timer);
    this.modifierTimers.clear();
    this.lastHitMs = -Infinity;
    this.resetWeapons();
  }
}
