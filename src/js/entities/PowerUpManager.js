// PowerUp Manager for handling all power-ups in the game
import * as THREE from 'three';
import { hasLineOfSight } from '../utils/combatTrace.js';
import { AUTHORED_PICKUPS } from '../core/levels/document/LevelContent.js';
import { SALVAGE_WEAPONS } from './EnemySalvage.js';
import { BOOST } from './Spaceship.js';

/** Fusion fuel in one cell (a quarter of the tank: one second of boost). */
export const FUSION_CELL_FUEL = 25;
/** The ship a pickup's state belongs to (the local game state or another pilot's view). @param {any} state */
const shipOf = state => (state.pilot ?? state.localPilot)?.ship ?? null;

// Power-up type definitions
export const powerupTypes = [
  ...Object.entries(SALVAGE_WEAPONS).map(([weapon, reward]) => ({
    name: reward.pickup, size: 0.5, color: reward.color, duration: 0,
    canCollect: state => !state.weaponInventory[weapon].unlocked || state.weaponInventory[weapon].ammo < reward.capacity,
    effect(state, ui) {
      const inventory = state.weaponInventory[weapon], first = !inventory.unlocked, before = inventory.ammo;
      inventory.unlocked = true;
      inventory.ammo = Math.min(reward.capacity, inventory.ammo + reward.ammo);
      state.recordWeaponPickup(weapon);
      ui.updateWeaponUI();
      ui.showMessage(first ? `${weapon.toUpperCase()} SALVAGED · ${reward.key} TO SELECT` : `${weapon.toUpperCase()} AMMO +${inventory.ammo - before}`, 3000, `#${reward.color.toString(16).padStart(6, '0')}`);
    },
  })),
  {
    ...AUTHORED_PICKUPS.health,
    canCollect: (state) => state.playerHealth < state.maxPlayerHealth,
    duration: 0,
    effect: function (gameState, uiManager) {
      // Heal player for 25% of max health
      const healAmount = gameState.maxPlayerHealth * 0.25;
      gameState.playerHealth = Math.min(
        gameState.maxPlayerHealth,
        gameState.playerHealth + healAmount
      );
      uiManager.updateHUD();
      uiManager.showMessage('Shield Repaired!', 2000, '#00ff00');
    },
    message: 'Shield Repaired!',
  },
  {
    ...AUTHORED_PICKUPS.pulseAmmo, duration: 0,
    canCollect: (state) => Number.isFinite(state.weaponInventory.pulse.ammo) &&
      state.weaponInventory.pulse.ammo < state.pulseAmmoCapacity,
    effect(state, ui) {
      const weapon = state.weaponInventory.pulse;
      const before = weapon.ammo;
      weapon.ammo = Math.min(state.pulseAmmoCapacity, weapon.ammo + 20);
      ui.updateWeaponUI();
      ui.showMessage(`PULSE AMMO +${weapon.ammo - before}`, 2000, '#ffa64d');
    },
    message: 'Pulse ammo refilled',
  },
  {
    // Fusion cell: fuel for the boost (hold B or LT). Robots drop one when they blow up.
    name: 'fusionCell',
    color: 0xff7a1a,
    size: 0.45,
    duration: 0,
    canCollect: (/** @type {any} */ state) => { const ship = shipOf(state); return !!ship && ship.boostFuel < BOOST.capacity; },
    effect(/** @type {any} */ state, /** @type {any} */ ui) {
      const added = shipOf(state)?.addBoostFuel(FUSION_CELL_FUEL) ?? 0;
      ui.updateHUD();
      ui.showMessage(`FUSION CELL +${Math.round(added)}% · Hold ${ui.boostKeyLabel?.() ?? 'B'} to boost`, 2200, '#ff9a3d');
    },
    message: 'Fusion cell',
  },
  {
    name: 'speedBoost',
    color: 0x00ffff,
    size: 0.5,
    duration: 10000,
    effect: function (gameState, uiManager) {
      // Boost player speed
      gameState.applyTimedModifier('speedMultiplier', 1.5, 10000, 'Speed Boost Ended');
      uiManager.showMessage('Speed Boost!', 2000, '#00ffff');

    },
    message: 'Speed Boost!',
  },
  {
    name: 'weaponUpgrade',
    color: 0xffff00,
    size: 0.5,
    duration: 15000,
    effect: function (gameState, uiManager) {
      // Upgrade weapon power
      gameState.applyTimedModifier('weaponPower', 2, 15000, 'Weapon Upgrade Ended');
      uiManager.showMessage('Weapons Upgraded!', 2000, '#ffff00');

    },
    message: 'Weapons Upgraded!',
  },
  {
    name: 'weaponPickup',
    color: 0xff00ff, // Purple for weapon pickups
    size: 0.5,
    duration: 0,
    effect: function (gameState, uiManager) {
      // Randomly choose a weapon to give
      const weapons = ['laser', 'missile', 'plasma'];
      const weaponWeights = {
        laser: 0.5, // 50% chance for laser
        missile: 0.3, // 30% chance for missile
        plasma: 0.2, // 20% chance for plasma
      };

      // Weighted random selection
      const rand = (gameState.session?.random?.() ?? Math.random());
      let weapon;
      let cumulativeWeight = 0;

      for (const [w, weight] of Object.entries(weaponWeights)) {
        cumulativeWeight += weight;
        if (rand <= cumulativeWeight) {
          weapon = w;
          break;
        }
      }

      // Add ammo amounts based on weapon rarity
      const ammoAmounts = {
        laser: 30,
        missile: 15,
        plasma: 8,
      };

      // Unlock the weapon and give ammo
      gameState.weaponInventory[weapon].unlocked = true;
      gameState.weaponInventory[weapon].ammo += ammoAmounts[weapon];

      // Record weapon pickup for stats
      if (gameState.recordWeaponPickup) {
        gameState.recordWeaponPickup(weapon);
      }

      // Switch to the new weapon
      gameState.switchWeapon(weapon);

      // Show message
      uiManager.showMessage(
        `${weapon.toUpperCase()} WEAPON ACQUIRED!`,
        3000,
        '#ff00ff'
      );
    },
    message: 'Weapon Acquired!',
  },
  {
    name: 'ammoPickup',
    color: 0xff8800, // Orange for ammo pickups
    size: 0.4,
    duration: 0,
    effect: function (gameState, uiManager) {
      // Determine which weapon to give ammo for
      let ammoAdded = false;

      // First try to add ammo to the current weapon if it's not pulse
      const currentWeapon = gameState.currentWeapon;
      if (
        currentWeapon !== 'pulse' &&
        gameState.weaponInventory[currentWeapon].unlocked
      ) {
        const ammoAmounts = {
          laser: 15,
          missile: 8,
          plasma: 5,
        };

        gameState.weaponInventory[currentWeapon].ammo +=
          ammoAmounts[currentWeapon];
        uiManager.showMessage(
          `${currentWeapon.toUpperCase()} AMMO ADDED`,
          2000,
          '#ff8800'
        );
        ammoAdded = true;
      } else {
        // If not using a special weapon, add ammo to a random unlocked weapon
        const unlockedWeapons = Object.keys(gameState.weaponInventory).filter(
          (w) => w !== 'pulse' && gameState.weaponInventory[w].unlocked
        );

        if (unlockedWeapons.length > 0) {
          const weapon =
            unlockedWeapons[Math.floor((gameState.session?.random?.() ?? Math.random()) * unlockedWeapons.length)];
          const ammoAmounts = {
            laser: 15,
            missile: 8,
            plasma: 5,
          };

          gameState.weaponInventory[weapon].ammo += ammoAmounts[weapon];
          uiManager.showMessage(
            `${weapon.toUpperCase()} AMMO ADDED`,
            2000,
            '#ff8800'
          );
          ammoAdded = true;
        }
      }

      // If no ammo could be added (no special weapons unlocked), give a health boost instead
      if (!ammoAdded) {
        // Heal player for 10% of max health
        const healAmount = gameState.maxPlayerHealth * 0.1;
        gameState.playerHealth = Math.min(
          gameState.maxPlayerHealth,
          gameState.playerHealth + healAmount
        );
        uiManager.updateHUD();
        uiManager.showMessage('Minor Shield Repair', 2000, '#00ff00');
      }

      // Update the weapon UI
      uiManager.updateWeaponUI();
    },
    message: 'Ammo Acquired!',
  },
];

/** A pickup effect's UI for a pilot on another screen: nothing to show here. */
const SILENT_UI = Object.freeze({ updateHUD() {}, updateWeaponUI() {}, showMessage() {}, flash() {} });

/** The loadout fields pickup effects read and write, mapped onto one pilot.
 * @param {import('../core/GameState.js').default} gameState @param {import('../core/Pilot.js').default} pilot */
export function pilotPickupState(gameState, pilot) {
  return {
    pilot, session: gameState.session,
    get weaponInventory() { return pilot.weaponInventory; },
    get currentWeapon() { return pilot.currentWeapon; }, set currentWeapon(value) { pilot.currentWeapon = value; },
    get playerHealth() { return pilot.health; }, set playerHealth(value) { pilot.health = value; },
    get maxPlayerHealth() { return pilot.maxHealth; },
    get pulseAmmoCapacity() { return pilot.pulseAmmoCapacity; },
    /** @param {import('../contracts.js').TimedModifier} property @param {number} value @param {number} durationMs @param {string} message */
    applyTimedModifier: (property, value, durationMs, message) => gameState.applyTimedModifier(property, value, durationMs, message, pilot),
    /** @param {Exclude<import('../contracts.js').WeaponType, 'pulse'>} type */
    recordWeaponPickup: type => gameState.recordWeaponPickup(type),
    /** @param {import('../contracts.js').WeaponType} type @param {number} amount */
    addWeaponAmmo: (type, amount) => gameState.addWeaponAmmo(type, amount, pilot),
  };
}

class PowerUpManager {
  constructor(
    scene,
    playerTransform,
    gameState,
    audioManager,
    uiManager,
    levelManager = null
  ) {
    this.scene = scene;
    this.playerTransform = playerTransform;
    this.gameState = gameState;
    this.audioManager = audioManager;
    this.uiManager = uiManager;
    this.levelManager = levelManager; // Add this
    this.powerups = [];
    this.spawnedIds = new Set();
    /** Placed pickups that come back (Anarchy): spawn id -> simulation time it returns. @type {Map<string, number>} */
    this.respawnAt = new Map();
    /** How long a collected placed pickup stays away; null: it never returns. @type {number | null} */
    this.respawnMs = null;
    /** Online play: the server decides who collects what. When set, this game never
     * collects, and placed pickups in this set (taken, waiting to return) are hidden.
     * @type {Set<string> | null} */
    this.remoteTaken = null;
    /** Named pickups that have been placed this attempt (placed items and robot salvage). @type {Set<string>} */
    this.seenSpawnIds = new Set();
    /** Co-op: these pickup types can be collected once by every pilot (ammunition). @type {ReadonlySet<string> | null} */
    this.perPilot = null;
    this.nextId = 0;
  }

  /** Gameplay randomness from the session seed (Math.random only without a session). */
  random() { return this.gameState?.session?.random?.() ?? Math.random(); }

  // Create a power-up mesh
  createPowerupMesh(powerupType) {
    // Group for power-up
    const powerupGroup = new THREE.Group();
    powerupGroup.name = `powerup_${powerupType.name}`;

    // Core geometry - icosahedron for more interesting shape
    const coreGeometry = new THREE.IcosahedronGeometry(
      powerupType.size * 0.5,
      1
    );
    const coreMaterial = new THREE.MeshStandardMaterial({
      color: powerupType.color,
      emissive: powerupType.color,
      emissiveIntensity: 0.5,
      roughness: 0.3,
      metalness: 0.8,
    });

    const core = new THREE.Mesh(coreGeometry, coreMaterial);
    powerupGroup.add(core);

    // Outer ring
    const ringGeometry = new THREE.TorusGeometry(
      powerupType.size * 0.7,
      powerupType.size * 0.05,
      16,
      32
    );
    const ringMaterial = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: powerupType.color,
      emissiveIntensity: 0.3,
      transparent: true,
      opacity: 0.8,
    });

    const ring = new THREE.Mesh(ringGeometry, ringMaterial);
    powerupGroup.add(ring);

    // Emissive core/ring provide the glow in finite arenas. Adding/collecting
    // a pickup must not recompile the entire mine's lighting shaders.
    if (this.levelManager?.currentLevel?.kind !== 'arena') {
      const pointLight = new THREE.PointLight(powerupType.color, 1, 3);
      powerupGroup.add(pointLight);
    }

    return powerupGroup;
  }

  // Spawn a power-up at a position
  spawnPowerup(position, typeName = null, { persistent = false, spawnId = null } = {}) {
    // If no specific type requested, choose randomly
    const randomTypes = powerupTypes.filter(type => type.name !== 'pulseAmmo' || Number.isFinite(this.gameState?.weaponInventory.pulse.ammo));
    const powerupType = typeName
      ? powerupTypes.find((t) => t.name === typeName)
      : randomTypes[Math.floor(this.random() * randomTypes.length)];

    if (!powerupType) {
      throw new RangeError(`Unknown power-up type: ${typeName}`);
    }

    const powerupMesh = this.createPowerupMesh(powerupType);
    powerupMesh.position.copy(position);

    // Add unique identifier to mesh
    powerupMesh.userData.powerupId = `${this.gameState?.session.id ?? 0}:pickup:${++this.nextId}`;

    const powerup = {
      mesh: powerupMesh,
      type: powerupType,
      id: powerupMesh.userData.powerupId,
      spawnId,
      collisionRadius: powerupType.size * 0.7,
      age: 0,
      lifetime: persistent ? Infinity : 20,
      baseY: position.y,
      rotationSpeed: 0.5 + Math.random() * 0.5,
      floatFrequency: 0.5 + Math.random() * 0.5,
      floatAmplitude: 0.1 + Math.random() * 0.1,
    };

    this.powerups.push(powerup);
    if (spawnId) this.seenSpawnIds.add(spawnId);
    this.scene.add(powerupMesh);

    return powerup;
  }

  /** Pilots who can collect: the local ship, then any other live pilot with a ship.
   * Each comes with the state and UI its pickup effect should act on: another
   * pilot gets a view of their own loadout and a silent UI.
   * @returns {{id: string, position: THREE.Vector3, state: any, ui: any, local: boolean, reach: number}[]} */
  collectors() {
    const local = this.gameState?.localPilot ?? null, list = [];
    if (!local || local.alive) list.push({ id: local?.id ?? 'local', position: this.playerTransform.getWorldPosition(new THREE.Vector3()), state: this.gameState, ui: this.uiManager, local: true, reach: local?.loadout?.pickupRadius ?? 1 });
    for (const pilot of this.gameState?.pilots ?? []) {
      if (pilot === local || !pilot.alive || !pilot.ship) continue;
      list.push({ id: pilot.id, position: pilot.ship.group.position.clone(), state: pilotPickupState(this.gameState, pilot), ui: SILENT_UI, local: false, reach: pilot.loadout?.pickupRadius ?? 1 });
    }
    return list;
  }

  /** Online play: the placed pickups the server says are taken. A pickup that vanishes
   * next to this screen's ship was ours, so it gets the pickup sound.
   * @param {Set<string>} taken */
  setRemoteTaken(taken) {
    this.remoteTaken = taken;
    const near = this.playerTransform.getWorldPosition(new THREE.Vector3());
    for (const powerup of [...this.powerups]) {
      if (!powerup.spawnId || !taken.has(powerup.spawnId)) continue;
      if (powerup.mesh.position.distanceTo(near) < powerup.collisionRadius + 1.5 && this.audioManager?.initialized) this.audioManager.playSound('powerup', { volume: 0.5 });
      this.removePowerup(powerup.id);
    }
    // Returned pickups may be spawned again.
    for (const spawnId of [...this.spawnedIds]) if (!taken.has(spawnId) && !this.powerups.some(powerup => powerup.spawnId === spawnId)) this.spawnedIds.delete(spawnId);
  }

  // Update power-ups, check for collisions with every pilot
  update(delta = 0) {
    if (this.gameState?.session.phase !== 'playing') return;
    if (!this.levelManager?.isEndless) this.spawnPredefinedPowerUps();
    const collectors = this.remoteTaken ? [] : this.collectors();

    for (let i = this.powerups.length - 1; i >= 0; i--) {
      const powerup = this.powerups[i];
      powerup.age += delta;
      if (powerup.age >= powerup.lifetime) {
        this.removePowerup(powerup.id);
        continue;
      }
      powerup.mesh.rotation.y += powerup.rotationSpeed * delta;
      powerup.mesh.position.y = powerup.baseY + Math.sin(powerup.age * powerup.floatFrequency) * powerup.floatAmplitude;
      powerup.mesh.children[1].rotation.x += powerup.rotationSpeed * delta * 0.7;
      powerup.mesh.children[1].rotation.z += powerup.rotationSpeed * delta * 0.5;
      // The first pilot in reach who can use it takes it (0.5 is about a ship's radius;
      // a salvage magnet multiplies the reach).
      const shared = !!this.perPilot?.has(powerup.type.name);
      const collector = collectors.find(candidate => !(shared && powerup.collectedBy?.has(candidate.id)) &&
        powerup.mesh.position.distanceTo(candidate.position) < (powerup.collisionRadius + 0.5) * (candidate.reach ?? 1) &&
        (powerup.type.canCollect?.(candidate.state) ?? true) &&
        hasLineOfSight(candidate.position, powerup.mesh.position, this.levelManager?.solidColliders));
      if (collector) {
        powerup.type.effect(collector.state, collector.ui);

        // Play sound for this screen's pilot only
        if (collector.local && this.audioManager && this.audioManager.initialized) {
          this.audioManager.playSound('powerup', { volume: 0.5 });
        }

        if (shared) {
          // Everyone gets their own share: it stays for the others, and disappears for this pilot.
          (powerup.collectedBy ??= new Set()).add(collector.id);
          if (collector.local) powerup.mesh.visible = false;
          continue;
        }
        if (powerup.spawnId && this.respawnMs !== null) this.respawnAt.set(powerup.spawnId, (this.gameState.session?.timeMs ?? 0) + this.respawnMs);
        // Remove power-up
        this.removePowerup(powerup.id);
      }
    }
  }

  // Remove a power-up by ID
  removePowerup(id) {
    const index = this.powerups.findIndex((p) => p.id === id);
    if (index !== -1) {
      const powerup = this.powerups[index];

      // Remove from scene and dispose resources
      this.scene.remove(powerup.mesh);
      powerup.mesh.traverse((child) => {
        if (child.geometry) child.geometry.dispose();
        if (child.material) {
          if (Array.isArray(child.material)) {
            child.material.forEach((mat) => mat.dispose());
          } else {
            child.material.dispose();
          }
        }
      });

      // Remove from array
      this.powerups.splice(index, 1);
    }
  }

  // Spawn a power-up in a random position in front of the player
  spawnRandomPowerup() {
    const playerPosition = new THREE.Vector3();
    this.playerTransform.getWorldPosition(playerPosition);

    const playerDirection = new THREE.Vector3(0, 0, -1);
    playerDirection.applyQuaternion(this.playerTransform.quaternion);

    // Position 10-20 units ahead of player
    const distance = 10 + this.random() * 10;
    const position = playerPosition
      .clone()
      .add(playerDirection.multiplyScalar(distance));

    // Add some randomness to position
    position.x += (this.random() - 0.5) * 8;
    position.y += (this.random() - 0.5) * 4;

    return this.spawnPowerup(position);
  }

  // Spawn predefined power-ups from level blueprint
  spawnPredefinedPowerUps() {
    if (!this.levelManager || !this.levelManager.currentLevel) return;

    const level = this.levelManager.currentLevel;
    const now = this.gameState?.session?.timeMs ?? 0;
    for (const [spawnId, at] of this.respawnAt) if (at <= now) { this.respawnAt.delete(spawnId); this.spawnedIds.delete(spawnId); }

    // Pilot positions once per step, not once per spawn point (the server runs this 60 times a second).
    /** @type {THREE.Vector3[] | null} */ let positions = null;
    for (const [index, spawnPoint] of level.powerupSpawns.entries()) {
      const spawnId = spawnPoint.id ?? `pickup:${index}`;
      if (this.spawnedIds.has(spawnId) || this.remoteTaken?.has(spawnId)) continue;
      // Check if power-up should be visible now (based on player position)
      positions ??= this.collectors().map(candidate => candidate.position);
      const distanceToPlayer = Math.min(...positions.map(position => spawnPoint.position.distanceTo(position)), Infinity);

      // Only spawn if within reasonable distance and not already spawned
      if (distanceToPlayer < 50) {
        this.spawnPowerup(spawnPoint.position, spawnPoint.powerupType, { persistent: true, spawnId });
        this.spawnedIds.add(spawnId);
      }
    }
  }

  // Move all power-ups by offset (Vector3)
  offsetPowerUps(offset) {
    for (const powerUp of this.powerups) {
      if (powerUp && powerUp.mesh && powerUp.mesh.position) {
        powerUp.mesh.position.add(offset);
        powerUp.baseY += offset.y;
      }
    }
  }

  /** Named pickups placed this attempt that are gone now (collected; a placed one may return later).
   * With a pilot id, also the per-pilot ammunition that pilot has already taken (co-op).
   * @param {string} [forId] */
  takenIds(forId) {
    const present = new Set(this.powerups.map(powerup => powerup.spawnId).filter(Boolean));
    const taken = [...this.seenSpawnIds].filter(id => !present.has(id));
    if (forId) for (const powerup of this.powerups) if (powerup.spawnId && powerup.collectedBy?.has(forId)) taken.push(powerup.spawnId);
    return taken;
  }

  clear() {
    this.remoteTaken = null;
    this.seenSpawnIds.clear();
    for (const powerup of [...this.powerups]) this.removePowerup(powerup.id);
    this.spawnedIds.clear();
    this.respawnAt.clear();
  }
}

export default PowerUpManager;
