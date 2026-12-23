// Projectile system
import * as THREE from 'three';
import disposeObject from '../utils/disposeObject.js';
import { traceShot, hasLineOfSight } from '../utils/combatTrace.js';
import { MINE_BOMBER, blastDamage } from './BomberAttack.js';

const PLAYER_HIT_RADIUS = 0.5;
/** Where a shot came from (a point back along its path) and its colour, for the
 * hit flash on the struck pilot's screen. @param {any} projectile @param {THREE.Vector3} point */
function shotSource(projectile, point) {
  const back = projectile.velocity?.lengthSq?.() ? projectile.velocity.clone().normalize().multiplyScalar(-3) : new THREE.Vector3();
  return { from: point.clone().add(back), color: projectile.mesh?.material?.color?.getHex?.() ?? 0xff3322,
    cause: projectile.ownerType ? `${projectile.ownerType} fire` : 'robot fire' };
}

/** Each shot of a twin-pulse pair (two per trigger pull: 1.2× the damage of one shot). */
export const TWIN_SHOT_STRENGTH = 0.6;
/** Homing missiles look for robots this far ahead and turn this much toward them per step. */
const HOMING_RANGE = 30, HOMING_TURN = 0.06;

class ProjectileManager {
  /** @param {THREE.Scene} scene @param {THREE.Object3D} playerTransform
   * @param {import('../combatContracts.js').CombatAudio | null} audioManager
   * @param {import('../core/GameSession.js').default | null} [session]
   */
  constructor(scene, playerTransform, audioManager, session = null) {
    this.scene = scene;
    this.playerTransform = playerTransform;
    this.audioManager = audioManager;
    this.session = session;
    /** Online client: hostile shots are pictures only and hit no pilot. */
    this.harmless = false;
    this.elapsedMs = 0;
    /** @type {import('../combatContracts.js').PlayerProjectile[]} */
    this.projectiles = [];
    /** @type {import('../combatContracts.js').EnemyProjectile[]} */
    this.enemyProjectiles = [];
    /** @type {import('../combatContracts.js').CombatWorld} */
    this.combatWorld = {};
    this.disposed = false;
    this.generation = 0;

    // Default projectile geometry
    this.projectileGeometry = new THREE.SphereGeometry(0.05, 8, 8);

    // Add specialized projectile geometries
    /** @readonly @type {Readonly<Record<import('../combatContracts.js').ProjectileType, THREE.BufferGeometry>>} */
    this.projectileGeometries = {
      standard: this.projectileGeometry,
      laser: new THREE.CylinderGeometry(0.03, 0.03, 0.6, 8),
      plasma: new THREE.SphereGeometry(0.08, 12, 12),
      bomb: new THREE.DodecahedronGeometry(0.12, 0),
      missile: new THREE.ConeGeometry(0.08, 0.3, 8),
      heavylaser: new THREE.CylinderGeometry(0.05, 0.05, 0.8, 8),
      nova: new THREE.OctahedronGeometry(0.15, 1),
    };

    // Rotate cylinder geometries to align with direction of travel
    this.projectileGeometries.laser.rotateX(Math.PI / 2);
    this.projectileGeometries.heavylaser.rotateX(Math.PI / 2);
    this.projectileGeometries.missile.rotateX(Math.PI);
    // Unit sphere scaled to each bomb's blast radius while it arms.
    this.bombWarningGeometry = new THREE.SphereGeometry(1, 20, 12);
    /** @private @type {ReadonlySet<THREE.BufferGeometry>} */
    this.sharedGeometries = new Set([...Object.values(this.projectileGeometries), this.bombWarningGeometry]);

    this.projectileSpeed = 15; // Units per second
    /** @type {HTMLCanvasElement | null} */
    this.canvas = null; // Will be set from outside
  }

  /** Gameplay randomness from the session seed (Math.random only without a session). */
  random() { return this.session?.random?.() ?? Math.random(); }

  // Set the canvas reference for pointer lock checking
  /** @param {HTMLCanvasElement | null} canvas */
  setCanvas(canvas) {
    this.canvas = canvas;
  }

  /** @param {import('../combatContracts.js').CombatWorld} world */
  setCombatWorld(world) { this.combatWorld = world; }

  /** @param {import('../combatContracts.js').Projectile} projectile */
  isProjectileActive(projectile) {
    if (projectile.ownerManager !== this || this.disposed) return false;
    return projectile.faction === 'enemy' ? this.enemyProjectiles.includes(projectile) : this.projectiles.includes(projectile);
  }

  /** Every pilot's body that enemy fire can hit: the local ship (given transform)
   * and any other live pilot with a ship.
   * @param {Pick<THREE.Object3D, 'position'> | null | undefined} playerTransform
   * @param {import('../core/GameState.js').default | null | undefined} gameState
   * @returns {import('../contracts.js').ShotPlayer[]} */
  pilotBodies(playerTransform, gameState) {
    const local = gameState?.localPilot ?? null;
    /** @type {import('../contracts.js').ShotPlayer[]} */ const bodies = [];
    // Online client: these shots are pictures of the server's; hits come back in snapshots.
    if (this.harmless) return bodies;
    // A hangar ship's size makes it a smaller or bigger target (walls still use PLAYER_RADIUS).
    const radius = /** @param {import('../core/Pilot.js').default | null} pilot */ pilot => PLAYER_HIT_RADIUS * (pilot?.loadout?.size ?? 1);
    if (playerTransform && (!local || local.alive)) bodies.push({ position: playerTransform.position, radius: radius(local), pilot: local });
    for (const pilot of gameState?.pilots ?? []) if (pilot !== local && pilot.alive && pilot.ship) bodies.push({ position: pilot.ship.group.position, radius: radius(pilot), pilot });
    return bodies;
  }

  /** @private @param {import('../core/GameState.js').default} gameState @param {import('../contracts.js').ShotPlayer} body @param {number} amount @param {{splash?: boolean, from?: import('three').Vector3, color?: number, cause?: string}} [options] */
  damageBody(gameState, body, amount, options = {}) {
    if (body.pilot && body.pilot !== gameState.localPilot) gameState.takeDamage(amount, body.pilot, null, options);
    else gameState.takeDamage(amount, undefined, null, options);
  }

  // Remove before dispatch: a lethal hit can synchronously end/clear the session.
  /** @private @param {import('../combatContracts.js').Projectile} projectile
   * @param {THREE.Vector3} start @param {THREE.Vector3} end
   * @param {Pick<THREE.Object3D, 'position'> | null} [playerTransform]
   * @param {import('../core/GameState.js').default | null} [gameState]
   * @param {import('../combatContracts.js').CombatEffects | null} [effectsManager]
   */
  sweepProjectile(projectile, start, end, playerTransform, gameState, effectsManager) {
    if (!this.isProjectileActive(projectile)) return true;
    if (projectile.faction === 'player') return this.sweepPlayerProjectile(projectile, start, end);
    const hostile = projectile.faction === 'enemy';
    const hit = traceShot(start, end, {
      colliders: this.combatWorld.getColliders?.() ?? [],
      targets: hostile ? [] : this.combatWorld.getTargets?.() ?? [],
      players: hostile ? this.pilotBodies(playerTransform, gameState) : [],
      radius: 0.05,
    });
    if (!hit) { projectile.mesh.position.copy(end); return false; }
    projectile.mesh.position.copy(hit.point);
    this.removeEnemyProjectile(this.enemyProjectiles.indexOf(projectile));
    if (hit.kind === 'player' && gameState && !gameState.isGameOver) {
      this.damageBody(gameState, hit.target, projectile.power ?? 10, shotSource(projectile, hit.point));
      if (!this.session || this.session.phase === 'playing') effectsManager?.createExplosion(hit.point, 0xff0000, true, 1);
    }
    return true;
  }

  /** Resolve each pierced body once, retaining wall priority and session ownership.
   * @private @param {import('../combatContracts.js').PlayerProjectile} projectile
   * @param {THREE.Vector3} start @param {THREE.Vector3} end */
  sweepPlayerProjectile(projectile, start, end) {
    if (projectile.resolving) return true;
    const generation = this.generation, sessionId = this.session?.id;
    const current = () => !this.disposed && this.generation === generation && (!this.session || this.session.id === sessionId && this.session.phase === 'playing');
    const targets = [...(this.combatWorld.getTargets?.() ?? [])];
    const colliders = [...(this.combatWorld.getColliders?.() ?? [])];
    // Lag compensation (server only): trace against targets where the shooter saw them.
    const past = projectile.rewindMs ? this.combatWorld.rewindView?.(projectile.rewindMs) ?? null : null;
    /** @param {any} target */
    const rewound = target => { const box = past?.enemyBox(target); return box ? { isActive: target.isActive, collider: box, original: target } : target; };
    for (let count = 0; count <= targets.length; count++) {
      // Pilot-vs-pilot modes expose other ships as targets; a shot never hits its own pilot.
      const pilots = (this.combatWorld.getPilotTargets?.(projectile.ownerId) ?? []).map(body => {
        const position = past && body.pilot ? past.pilotPosition(body.pilot.id) : null;
        return position ? { ...body, position } : body;
      });
      const hit = traceShot(start, end, { colliders, targets: targets.filter(target => !projectile.hitTargets.has(target)).map(rewound), players: pilots, radius: 0.05 });
      if (!hit) { projectile.mesh.position.copy(end); return false; }
      if (hit.kind === 'enemy' && /** @type {any} */ (hit.target).original) hit.target = /** @type {any} */ (hit.target).original;
      projectile.mesh.position.copy(hit.point);
      if (hit.kind === 'enemy' && projectile.penetrating) {
        projectile.hitTargets.add(hit.target);
        projectile.resolving = true;
        try { this.combatWorld.onTargetHit?.(hit.target, projectile, hit.point); }
        finally { projectile.resolving = false; }
        if (!current() || !this.isProjectileActive(projectile)) return true;
        start = hit.point;
        continue;
      }
      // Retire before callbacks: disposal, death or restart may reenter combat.
      this.removeProjectile(projectile);
      if (!current()) return true;
      if (hit.kind === 'enemy') this.combatWorld.onTargetHit?.(hit.target, projectile, hit.point);
      else if (hit.kind === 'wall') this.combatWorld.onWallHit?.(hit.target, projectile, hit.point);
      else if (hit.kind === 'player' && hit.target.pilot) this.combatWorld.onPilotHit?.(hit.target.pilot, projectile.power, projectile.ownerId ?? null, hit.point, shotSource(projectile, hit.point));
      if (projectile.explosive && current()) {
        // Stay on the incoming side of the struck wall for blast visibility.
        const center = hit.point.clone().addScaledVector(projectile.velocity.clone().normalize(), -0.01);
        this.combatWorld.onExplosion?.(center, projectile.explosionRadius);
        for (const target of targets) {
          if (!current()) break;
          if (!target.isActive || hit.kind === 'enemy' && target === hit.target) continue;
          const nearest = target.collider.clampPoint(center, new THREE.Vector3()), distance = nearest.distanceTo(center);
          if (distance >= projectile.explosionRadius || !hasLineOfSight(center, nearest, colliders)) continue;
          const power = projectile.power * 0.5 * (1 - distance / projectile.explosionRadius);
          this.combatWorld.onTargetHit?.(target, { ...projectile, power }, nearest);
        }
        // Splash reaches pilots too, the shooter included (a self-inflicted frag loss).
        for (const body of this.combatWorld.getPilotTargets?.(null) ?? []) {
          if (!current() || !body.pilot || hit.kind === 'player' && body.pilot === hit.target.pilot) continue;
          const distance = Math.max(0, body.position.distanceTo(center) - body.radius);
          if (distance >= projectile.explosionRadius || !hasLineOfSight(center, body.position, colliders)) continue;
          this.combatWorld.onPilotHit?.(body.pilot, projectile.power * 0.5 * (1 - distance / projectile.explosionRadius), projectile.ownerId ?? null, body.position.clone(), { splash: true, from: projectile.mesh.position.clone(), color: shotSource(projectile, body.position).color });
        }
      }
      return true;
    }
    return false;
  }

  /** Turn a homing missile toward the nearest active robot in front of it.
   * @private @param {import('../combatContracts.js').PlayerProjectile} projectile */
  steerHoming(projectile) {
    const position = projectile.mesh.position, heading = projectile.velocity.clone().normalize();
    let best = null, bestDistance = HOMING_RANGE;
    for (const target of this.combatWorld.getTargets?.() ?? []) {
      if (!target.isActive) continue;
      const center = target.collider.getCenter(new THREE.Vector3());
      const offset = center.clone().sub(position), distance = offset.length();
      if (distance >= bestDistance || distance < 1e-6 || offset.divideScalar(distance).dot(heading) < 0.3) continue;
      best = center; bestDistance = distance;
    }
    if (!best) return;
    const speed = projectile.velocity.length();
    projectile.velocity.lerp(best.sub(position).normalize().multiplyScalar(speed), HOMING_TURN).setLength(speed);
  }

  /** @param {import('../combatContracts.js').Projectile} projectile @param {number} delta
   * @param {Pick<THREE.Object3D, 'position'> | null} [playerTransform]
   * @param {import('../core/GameState.js').default | null} [gameState]
   * @param {import('../combatContracts.js').CombatEffects | null} [effectsManager]
   */
  moveProjectile(projectile, delta, playerTransform, gameState, effectsManager) {
    if (!this.isProjectileActive(projectile)) return true;
    if (projectile.faction === 'enemy' && projectile.bomb) return this.moveBomb(projectile, delta, playerTransform, gameState, effectsManager);
    if (projectile.faction === 'player' && projectile.resolving) return true;
    if (projectile.launchOrigin) {
      const origin = projectile.launchOrigin;
      delete projectile.launchOrigin;
      if (this.sweepProjectile(projectile, origin, projectile.mesh.position.clone(), playerTransform, gameState, effectsManager)) return true;
    }
    const start = projectile.mesh.position.clone();
    return this.sweepProjectile(projectile, start, start.clone().addScaledVector(projectile.velocity, delta), playerTransform, gameState, effectsManager);
  }

  /** Area-denial bomb: fly to the target point (or stick to the first wall), arm with a
   * visible blast-radius marker, then detonate. It passes through the ship in flight, so
   * every blast is telegraphed: a pilot who stays put sees the marker around them.
   * Returns true once the bomb has landed or detonated, so the caller skips flight cleanup.
   * @private @param {import('../combatContracts.js').EnemyProjectile} projectile @param {number} delta
   * @param {Pick<THREE.Object3D, 'position'> | null} [playerTransform]
   * @param {import('../core/GameState.js').default | null} [gameState]
   * @param {import('../combatContracts.js').CombatEffects | null} [effectsManager] */
  moveBomb(projectile, delta, playerTransform, gameState, effectsManager) {
    const bomb = /** @type {import('../combatContracts.js').BombState} */ (projectile.bomb);
    const now = this.now();
    if (bomb.armedAt !== null) {
      const armed = now - bomb.armedAt;
      this.presentBomb(projectile, armed);
      if (armed >= bomb.armMs) this.detonateBomb(projectile, playerTransform, gameState, effectsManager);
      return true;
    }
    const from = projectile.launchOrigin ?? projectile.mesh.position.clone();
    delete projectile.launchOrigin;
    const remaining = projectile.mesh.position.distanceTo(bomb.target);
    const step = projectile.velocity.length() * delta;
    const reaches = step >= remaining;
    const to = reaches ? bomb.target.clone() : projectile.mesh.position.clone().addScaledVector(projectile.velocity, delta);
    const hit = traceShot(from, to, { colliders: this.combatWorld.getColliders?.() ?? [], radius: 0.12 });
    if (hit) {
      // Stick on the incoming side of the wall so the blast is not hidden behind it.
      const back = to.clone().sub(from); if (back.lengthSq() > 0) back.normalize();
      projectile.mesh.position.copy(hit.point).addScaledVector(back, -0.15);
      this.armBomb(projectile, now);
      return true;
    }
    projectile.mesh.position.copy(to);
    if (reaches || now - bomb.launchedAt >= bomb.flightMs) { this.armBomb(projectile, now); return true; }
    return false;
  }

  /** @private @param {import('../combatContracts.js').EnemyProjectile} projectile @param {number} now */
  armBomb(projectile, now) {
    const bomb = projectile.bomb;
    if (!bomb || bomb.armedAt !== null) return;
    bomb.armedAt = now;
    projectile.velocity.set(0, 0, 0);
    // Last for the full arming time regardless of when it was launched.
    projectile.life = Math.max(projectile.life, now - projectile.timestamp + bomb.armMs + 1000);
    const warning = new THREE.Mesh(this.bombWarningGeometry, new THREE.MeshBasicMaterial({
      color: 0xff7a1a, transparent: true, opacity: 0.15, wireframe: true, depthWrite: false }));
    warning.name = 'bomb_blast_radius';
    warning.scale.setScalar(bomb.radius);
    projectile.mesh.add(warning);
    bomb.warning = warning;
    this.presentBomb(projectile, 0);
    if (this.audioManager?.initialized) {
      try { this.audioManager.playSound('enemyCharge', { at: projectile.mesh.position, volume: 0.45, pitch: 0.7 }); }
      catch (error) { console.warn('Unable to play bomb arming sound:', error); }
    }
  }

  /** The marker brightens and pulses faster as detonation approaches.
   * @private @param {import('../combatContracts.js').EnemyProjectile} projectile @param {number} armedMs */
  presentBomb(projectile, armedMs) {
    const bomb = projectile.bomb; if (!bomb) return;
    const progress = Math.min(1, Math.max(0, armedMs / bomb.armMs));
    const pulse = 0.5 + 0.5 * Math.sin(armedMs / (90 - progress * 60));
    const material = bomb.warning?.material;
    if (material instanceof THREE.MeshBasicMaterial) material.opacity = 0.12 + progress * 0.3 + pulse * 0.12;
    projectile.mesh.material.emissiveIntensity = 0.8 + pulse * (1 + progress * 2);
  }

  /** Remove first, then apply effects and damage: a lethal blast may end the session.
   * @private @param {import('../combatContracts.js').EnemyProjectile} projectile
   * @param {Pick<THREE.Object3D, 'position'> | null} [playerTransform]
   * @param {import('../core/GameState.js').default | null} [gameState]
   * @param {import('../combatContracts.js').CombatEffects | null} [effectsManager] */
  detonateBomb(projectile, playerTransform, gameState, effectsManager) {
    const bomb = projectile.bomb;
    const index = this.enemyProjectiles.indexOf(projectile);
    if (!bomb || index === -1) return;
    const center = projectile.mesh.position.clone();
    this.removeEnemyProjectile(index);
    if (this.session && this.session.phase !== 'playing') return;
    effectsManager?.createExplosion(center, 0xff8833, true, bomb.radius);
    if (this.audioManager?.initialized) {
      try { this.audioManager.playSound('explosion', { at: center, volume: 1.1 }); }
      catch (error) { console.warn('Unable to play bomb explosion:', error); }
    }
    if (!gameState || gameState.isGameOver) return;
    // The blast reaches every pilot in range with a clear line to the bomb.
    for (const body of this.pilotBodies(playerTransform, gameState)) {
      const distance = Math.max(0, center.distanceTo(body.position) - body.radius);
      const damage = blastDamage(distance, { blastRadius: bomb.radius, blastDamage: bomb.damage, edgeFactor: bomb.edgeFactor });
      if (damage <= 0 || !hasLineOfSight(center, body.position, this.combatWorld.getColliders?.() ?? [])) continue;
      this.damageBody(gameState, body, damage, { splash: true, from: center.clone(), color: 0xff8833, cause: 'bomb blasts' });
      if (gameState.isGameOver) return;
    }
  }

  /** A robot's shot, heard from where it was fired. @private @param {THREE.Vector3} at @param {string} type */
  enemyShotSound(at, type) {
    if (!this.audioManager?.initialized) return;
    const pitch = { laser: 1.25, plasma: 0.7, heavylaser: 0.85, missile: 0.55, bomb: 0.5 }[type] ?? 1;
    try { this.audioManager.playSound('enemyShot', { at, volume: 0.7, pitch }); }
    catch (error) { console.warn('Unable to play enemy shot:', error); }
  }

  /** Launch an area-denial bomb from a bomber toward a fixed point (where the player was).
   * @param {import('../combatContracts.js').EnemyShooter} enemy @param {THREE.Vector3} target
   * @param {Partial<typeof MINE_BOMBER>} [rules]
   * @returns {import('../combatContracts.js').EnemyProjectile | undefined} */
  fireBomb(enemy, target, rules = {}) {
    this.assertUsable();
    if (!enemy?.mesh || !target) return;
    const config = { ...MINE_BOMBER, ...rules };
    const mesh = new THREE.Mesh(this.projectileGeometries.bomb, new THREE.MeshStandardMaterial({
      color: 0xffb040, emissive: 0xff7a1a, emissiveIntensity: 0.8, metalness: 0.4, roughness: 0.4 }));
    mesh.scale.setScalar(1.6);
    const toTarget = target.clone().sub(enemy.mesh.position);
    if (toTarget.lengthSq() === 0) toTarget.set(0, 0, 1);
    toTarget.normalize();
    mesh.position.copy(enemy.mesh.position).addScaledVector(toTarget, enemy.type.size * 1.5);
    const velocity = target.clone().sub(mesh.position);
    if (velocity.lengthSq() === 0) velocity.copy(toTarget);
    velocity.normalize().multiplyScalar(config.bombSpeed);
    const now = this.now();
    /** @type {import('../combatContracts.js').EnemyProjectile} */
    const projectile = {
      faction: 'enemy', lastTrailUpdate: 0, mesh, velocity, type: 'bomb', power: 0,
      life: config.flightMs + config.armMs + 1000, timestamp: now, ownerManager: this,
      launchOrigin: enemy.mesh.position.clone(),
      bomb: { target: target.clone(), launchedAt: now, flightMs: config.flightMs, armMs: config.armMs,
        radius: config.blastRadius, damage: config.blastDamage, edgeFactor: config.edgeFactor, armedAt: null },
    };
    this.scene.add(mesh);
    this.enemyProjectiles.push(projectile);
    this.enemyShotSound(mesh.position, 'bomb');
    return projectile;
  }

  // Create different projectile types with unique behaviors
  /** @param {THREE.Vector3} position @param {THREE.Quaternion} quaternion
   * @param {import('../combatContracts.js').ProjectileOptions} [options]
   * @returns {import('../combatContracts.js').PlayerProjectile}
   */
  createProjectile(position, quaternion, options = {}) {
    this.assertUsable();
    const {
      type = 'standard',
      color = 0x00ff00,
      power = 1,
      playerVelocity = null,
      speed = this.projectileSpeed,
      explosive = false,
      explosionRadius = 1.5,
      guided = false,
      homing = false,
      gravity = 0,
      heatSeek = false,
      pulsate = false,
      unstable = false,
      penetrating = false,
      acceleration = 0,
      trailType = 'standard',
    } = options;

    // Select geometry based on type
    const geometry =
      this.projectileGeometries[type] || this.projectileGeometries.standard;

    // Create material based on projectile properties
    const projectileMaterial = new THREE.MeshStandardMaterial({
      color: color,
      emissive: color,
      emissiveIntensity: 0.8,
      metalness: 0.5,
      roughness: 0.2,
      transparent: pulsate || explosive,
      opacity: 0.9,
    });

    const projectile = new THREE.Mesh(geometry, projectileMaterial);
    projectile.position.copy(position);
    projectile.quaternion.copy(quaternion);

    // Calculate velocity vector
    const velocity = new THREE.Vector3(0, 0, -speed);
    velocity.applyQuaternion(quaternion);

    // Add player's velocity to projectile if provided
    if (playerVelocity) {
      velocity.add(playerVelocity.clone().multiplyScalar(0.85));
    }

    // For unstable projectiles, add some randomness
    if (unstable) {
      velocity.x += (this.random() - 0.5) * 0.1;
      velocity.y += (this.random() - 0.5) * 0.1;
      velocity.z += (this.random() - 0.5) * 0.1;
    }

    // A changing light count recompiles every lit material in the mine.
    // Finite arenas retain emissive bullets/trails without per-shot lighting.
    const light = this.combatWorld.transientLights === false ? undefined : new THREE.PointLight(color, 0.7, 2);
    if (light) projectile.add(light);

    // Create projectile data object
    /** @type {import('../combatContracts.js').PlayerProjectile} */
    const projectileData = {
      faction: 'player',
      ...(options.ownerId ? { ownerId: options.ownerId } : {}),
      lastTrailUpdate: 0,
      mesh: projectile,
      velocity: velocity,
      power: power,
      type: type,
      explosive: explosive,
      explosionRadius,
      guided: guided,
      ...(homing ? { homing: true } : {}),
      gravity: gravity,
      heatSeek: heatSeek,
      pulsate: pulsate,
      unstable: unstable,
      penetrating: penetrating,
      acceleration: acceleration,
      hitTargets: new Set(),
      createdAt: this.now(),
      ownerManager: this,
      launchOrigin: options.launchOrigin?.clone(),
      light: light,
    };

    // Add trail if requested
    if (trailType) {
      this.addTrailToProjectile(projectileData, color, trailType);
    }

    // Add pulsating effect for certain projectile types
    if (pulsate) {
      projectileData.pulseData = {
        originalScale: 1.0,
        pulseSpeed: 3.0 + Math.random() * 2.0,
        pulseAmount: 0.2,
        baseOpacity: 0.8,
        lastPulse: 0,
      };
    }

    this.projectiles.push(projectileData);
    this.scene.add(projectile);

    return projectileData;
  }

  // Add different trail effects based on projectile type
  /** @private @param {import('../combatContracts.js').Projectile} projectileData
   * @param {THREE.ColorRepresentation} color @param {import('../combatContracts.js').TrailType} trailType
   */
  addTrailToProjectile(projectileData, color, trailType) {
    let trailLength, trailSize, trailOpacity, trailColor;

    // Configure trail based on type
    switch (trailType) {
      case 'missile':
        trailLength = 8; // Reduced from 12
        trailSize = 0.03; // Reduced from 0.04
        trailOpacity = 0.6; // Reduced from 0.7
        trailColor = 0xffaa00;
        break;

      case 'plasma':
        trailLength = 6; // Reduced from 8
        trailSize = 0.04; // Reduced from 0.05
        trailOpacity = 0.5; // Reduced from 0.6
        trailColor = color;
        break;

      case 'laser':
        trailLength = 4; // Reduced from 6
        trailSize = 0.02; // Reduced from 0.03
        trailOpacity = 0.4; // Reduced from 0.5
        trailColor = color;
        break;

      default: // 'standard' and others
        trailLength = 3; // Reduced from 5
        trailSize = 0.02; // Reduced from 0.03
        trailOpacity = 0.7; // Reduced from 0.8
        trailColor = color;
    }

    // Create trail geometry
    const trailGeometry = new THREE.BufferGeometry();
    const trailMaterial = new THREE.PointsMaterial({
      color: trailColor,
      size: trailSize,
      blending: THREE.AdditiveBlending,
      transparent: true,
      opacity: trailOpacity,
    });

    const trailPositions = new Float32Array(trailLength * 3);
    for (let i = 0; i < trailLength; i++) projectileData.mesh.position.toArray(trailPositions, i * 3);
    trailGeometry.setAttribute(
      'position',
      new THREE.BufferAttribute(trailPositions, 3)
    );

    const trail = new THREE.Points(trailGeometry, trailMaterial);
    this.scene.add(trail);

    // Add trail data to projectile
    projectileData.trail = trail;
    projectileData.trailPositions = trailPositions;
    projectileData.trailIndex = 0;
    projectileData.lastTrailUpdate = 0;
    projectileData.trailLength = trailLength;
  }

  // Enhanced projectile with trail (legacy method kept for compatibility)
  /** @param {THREE.Vector3} position @param {THREE.Quaternion} quaternion
   * @param {THREE.ColorRepresentation} [color] @param {number} [power] @param {THREE.Vector3 | null} [playerVelocity]
   */
  createProjectileWithTrail(
    position,
    quaternion,
    color = 0x00ff00,
    power = 1,
    playerVelocity = null
  ) {
    return this.createProjectile(position, quaternion, {
      type: 'standard',
      color: color,
      power: power,
      playerVelocity: playerVelocity,
      trailType: 'standard',
    });
  }
  // Fire a projectile from the player's viewpoint
  /** Fire the local pilot's weapon, or another pilot's when `pilot` is given (a
   * remote player or a test ship). Each shot carries its pilot's id. Only the local
   * pilot needs pointer lock, and only the local pilot's shots make sounds and HUD changes.
   * @param {import('../core/GameState.js').default} gameState
   * @param {{requirePointerLock?: boolean, pilot?: import('../core/Pilot.js').default | null}} [options] */
  fireProjectile(gameState, { requirePointerLock = true, pilot = null } = {}) {
    this.assertUsable();
    const remote = !!pilot && !pilot.local;
    if (remote && (!pilot.alive || !pilot.ship)) return;
    if (!remote && gameState.localPilot && !gameState.localPilot.alive) return;
    /** Loadout fields (weapon, inventory, power) come from the firing pilot. */
    const loadout = remote ? pilot : gameState;
    const shipLoadout = (remote ? pilot : gameState.localPilot)?.loadout;
    const feedback = remote ? null : gameState.uiManager;
    const audio = remote ? null : this.audioManager;
    if (
      (!remote && !this.canvas) ||
      (!remote && requirePointerLock && document.pointerLockElement !== this.canvas) ||
      gameState.isGameOver ||
      gameState.session.phase !== 'playing' ||
      !gameState.isGameStarted
    )
      return;

    // Check if we have the weapon and ammo
    const currentWeapon = loadout.currentWeapon || 'pulse';
    const rules = this.combatWorld.getRules?.();
    const weaponInventory = loadout.weaponInventory || {
      pulse: { unlocked: true, ammo: Infinity },
    };

    if (!weaponInventory[currentWeapon]?.unlocked) {
      return;
    }

    // Check and consume ammo for non-infinite weapons
    if (
      weaponInventory[currentWeapon].ammo <= 0 &&
      weaponInventory[currentWeapon].ammo !== Infinity
    ) {
      // Out of ammo, play click sound and show message
      if (audio && audio.initialized) {
        audio.playSound('empty', { volume: 0.2 });
      }

      if (feedback) {
        feedback.showMessage('NO AMMO', 1500, '#ff6600');
      }

      // Fallback to pulse weapon
      loadout.currentWeapon = 'pulse';
      if (feedback) {
        feedback.updateWeaponUI();
      }
      return;
    }

    // Consume ammo if not infinite
    if (weaponInventory[currentWeapon].ammo !== Infinity) {
      weaponInventory[currentWeapon].ammo--;

      // Update UI if low on ammo
      if (feedback) {
        feedback.updateWeaponUI();
      }
    }

    // Use weapon power from gameState
    // Hangar weapon capacitor (single player), on top of any timed power-up.
    const weaponPower = (loadout.weaponPower || 1) * (remote ? 1 : gameState.hangarPower ?? 1);

    // Configure weapon properties based on type
    /** @type {THREE.ColorRepresentation} */
    let projectileColor;
    /** @type {import('../combatContracts.js').ProjectileType} */
    let projectileType;
    /** @type {import('../combatContracts.js').ProjectileOptions & {power: number, speed: number}} */
    let projectileOptions;

    switch (currentWeapon) {
      case 'pulse':
        projectileColor = 0x00ff00;
        projectileType = 'standard';
        projectileOptions = {
          speed: this.projectileSpeed,
          power: (rules?.pulseDamage ?? 1) * weaponPower,
        };
        break;

      case 'laser':
        projectileColor = 0x00ffff;
        projectileType = 'laser';
        projectileOptions = {
          speed: this.projectileSpeed + 5, // Faster
          power: 1.5 * (rules?.pulseDamage ?? 1) * weaponPower,
          penetrating: true, // Can go through multiple enemies
        };
        break;

      case 'missile':
        projectileColor = 0xff8800;
        projectileType = 'missile';
        projectileOptions = {
          speed: this.projectileSpeed - 2, // Slower but more powerful
          power: 3 * (rules?.pulseDamage ?? 1) * weaponPower,
          explosive: true,
          explosionRadius: 4,
          unstable: true,
        };
        break;

      case 'plasma':
        projectileColor = 0xff00ff;
        projectileType = 'plasma';
        projectileOptions = {
          speed: this.projectileSpeed,
          power: 2 * (rules?.pulseDamage ?? 1) * weaponPower,
          pulsate: true,
          explosive: true,
          explosionRadius: 2.5,
        };
        break;
    }

    // Another pilot's shot is heard from their ship.
    if (remote && pilot.ship && this.audioManager?.initialized) {
      this.audioManager.playSound('shoot', { at: pilot.ship.group.position, volume: 0.7, pitch: { pulse: 1, laser: 1.2, missile: 0.8, plasma: 1.4 }[currentWeapon] });
    }

    // Play appropriate weapon sound based on weapon type
    if (audio && audio.initialized) {
      switch (currentWeapon) {
        case 'pulse':
          audio.playSound('shoot', { volume: 0.3 });
          break;
        case 'laser':
          audio.playSound('shoot', { volume: 0.4, pitch: 1.2 });
          break;
        case 'missile':
          audio.playSound('shoot', { volume: 0.5, pitch: 0.8 });
          break;
        case 'plasma':
          audio.playSound('shoot', { volume: 0.4, pitch: 1.4 });
          break;
      }
    }

    // Get world position and quaternion of the playerTransform (spaceship's viewpoint)
    const startPosition = new THREE.Vector3();
    const startQuaternion = new THREE.Quaternion();
    const origin = remote && pilot?.ship ? pilot.ship.group : this.playerTransform;
    origin.getWorldPosition(startPosition);
    origin.getWorldQuaternion(startQuaternion);
    const launchOrigin = startPosition.clone();

    // Offset slightly forward from the playerTransform to avoid immediate collision with spaceship model
    const offset = new THREE.Vector3(0, 0, -2); // Adjust Z offset as needed
    offset.applyQuaternion(startQuaternion);
    startPosition.add(offset);

    // Calculate player's current velocity
    const playerVelocity = new THREE.Vector3();
    const shipVelocity = remote ? pilot?.velocity : gameState.playerVelocity;
    if (shipVelocity) {
      playerVelocity.copy(shipVelocity);
    }

    // Create projectile with configured options
    const options = {
      type: projectileType,
      launchOrigin,
      color: projectileColor,
      power: projectileOptions.power,
      playerVelocity: playerVelocity,
      speed: projectileOptions.speed,
      trailType: currentWeapon,
      explosive: projectileOptions.explosive || false,
      explosionRadius: projectileOptions.explosionRadius || 1.0,
      penetrating: projectileOptions.penetrating || false,
      pulsate: projectileOptions.pulsate || false,
      unstable: projectileOptions.unstable || false,
      guided: false,
      ...(currentWeapon === 'missile' && shipLoadout?.homing ? { homing: true } : {}),
      ownerId: remote && pilot ? pilot.id : gameState.localPilot?.id ?? 'local',
    };

    // Twin pulse (hangar part): a pair of shots side by side, each 60% strength.
    if (currentWeapon === 'pulse' && shipLoadout?.twin) {
      const shots = [-0.32, 0.32].map(side => {
        const at = startPosition.clone().add(new THREE.Vector3(side, 0, 0).applyQuaternion(startQuaternion));
        return this.createProjectile(at, startQuaternion, { ...options, power: options.power * TWIN_SHOT_STRENGTH });
      });
      return shots[0];
    }
    return this.createProjectile(startPosition, startQuaternion, options);
  }

  /** Online co-op: draw a robot's shot the server fired. It hurts nobody here.
   * @param {string} kind @param {readonly number[]} position @param {readonly number[]} velocity */
  spawnRemoteShot(kind, position, velocity) {
    this.assertUsable();
    const bomb = kind === 'bomb';
    const mesh = new THREE.Mesh(this.projectileGeometries?.standard ?? new THREE.SphereGeometry(bomb ? 0.25 : 0.12, 8, 8),
      new THREE.MeshStandardMaterial({ color: bomb ? 0xffaa22 : 0xff0000, emissive: bomb ? 0xff7700 : 0xff0000, emissiveIntensity: 0.8, metalness: 0.5, roughness: 0.2 }));
    if (bomb) mesh.scale.setScalar(2);
    mesh.position.fromArray(position);
    const v = new THREE.Vector3().fromArray(velocity);
    mesh.lookAt(mesh.position.clone().add(v));
    /** @type {any} */
    const projectile = { faction: 'enemy', lastTrailUpdate: 0, mesh, velocity: v, type: 'standard', power: 0, life: 3000,
      timestamp: this.now(), ownerManager: this, launchOrigin: mesh.position.clone(), remote: true };
    this.scene.add(mesh);
    this.enemyProjectiles.push(projectile);
    this.enemyShotSound(mesh.position, kind);
    return projectile;
  }

  // Enemy projectile shooting method
  /** @param {import('../combatContracts.js').EnemyShooter | null} enemy @param {Pick<THREE.Object3D, 'position'>} playerTransform
   * @param {{speed: number, inaccuracy: number}} [aim]
   * @returns {import('../combatContracts.js').EnemyProjectile | undefined}
   */
  fireEnemyProjectile(enemy, playerTransform, aim) {
    this.assertUsable();
    if (!enemy || !enemy.mesh) return;

    // Determine projectile type based on enemy type
    /** @type {import('../combatContracts.js').ProjectileType} */
    let projectileType;
    switch (enemy.type.name) {
      case 'fighter':
        projectileType = 'laser';
        break;
      case 'bomber':
        projectileType = 'bomb';
        break;
      case 'destroyer':
        projectileType = 'plasma';
        break;
      case 'boss': {
        // Bosses have a chance to fire different projectile types
        const bossProjectiles = /** @type {const} */ (['heavylaser', 'plasma', 'missile']);
        projectileType =
          bossProjectiles[Math.floor(this.random() * bossProjectiles.length)];
        break;
      }
      default:
        projectileType = 'standard';
    }

    if (!projectileType) return;

    // Create the projectile mesh
    let projectileGeometry;
    const projectileSize = enemy.type.size * 0.1;

    // Select geometry based on projectile type
    if (
      this.projectileGeometries &&
      this.projectileGeometries[projectileType]
    ) {
      projectileGeometry = this.projectileGeometries[projectileType];
    } else {
      // Fallback to basic sphere if specialized geometry not available
      projectileGeometry = new THREE.SphereGeometry(projectileSize, 8, 8);
    }

    // Create material with appropriate color
    const projectileMaterial = new THREE.MeshStandardMaterial({
      color: 0xff0000,
      emissive: 0xff0000,
      emissiveIntensity: 0.8,
      metalness: 0.5,
      roughness: 0.2,
    });

    const projectileMesh = new THREE.Mesh(
      projectileGeometry,
      projectileMaterial
    );

    // Position the projectile in front of the enemy
    const enemyForward = new THREE.Vector3(0, 0, 1).applyQuaternion(
      enemy.mesh.quaternion
    );
    const projectilePos = enemy.mesh.position
      .clone()
      .add(enemyForward.multiplyScalar(enemy.type.size * 1.5));
    projectileMesh.position.copy(projectilePos);

    // Calculate direction to player
    const direction = new THREE.Vector3();
    direction.subVectors(playerTransform.position, projectileMesh.position).normalize();

    // Add a slight inaccuracy to make it more fair
    const inaccuracy = aim?.inaccuracy ?? 0.05;
    direction.x += (this.random() * 2 - 1) * inaccuracy;
    direction.y += (this.random() * 2 - 1) * inaccuracy;
    direction.z += (this.random() * 2 - 1) * inaccuracy;
    direction.normalize();

    // Scale by projectile speed
    const velocity = direction.multiplyScalar(aim?.speed ?? 10);
    projectileMesh.lookAt(projectileMesh.position.clone().add(velocity));

    // Create the projectile object
    /** @type {import('../combatContracts.js').EnemyProjectile} */
    const projectile = {
      faction: 'enemy',
      lastTrailUpdate: 0,
      mesh: projectileMesh,
      velocity: velocity,
      type: projectileType,
      power: 10,
      life: 3000,
      timestamp: this.now(),
      ownerManager: this,
      launchOrigin: enemy.mesh.position.clone(),
      // Named in the debrief's damage sources ("fighter fire").
      ownerType: enemy.type?.name ?? 'robot',
    };

    // Add to scene and projectiles array
    this.scene.add(projectileMesh);
    this.enemyProjectiles.push(projectile);
    this.enemyShotSound(projectileMesh.position, projectileType);

    return projectile;
  }

  // Remove a projectile and clean up resources
  /** @param {import('../combatContracts.js').PlayerProjectile} projectileData */
  removeProjectile(projectileData) {
    if (projectileData.ownerManager !== this) return;
    const index = this.projectiles.indexOf(projectileData);
    if (index === -1) return;

    // Invalidate before disposal events can call back into movement or cleanup.
    this.projectiles.splice(index, 1);
    disposeObject(projectileData.mesh, this.sharedGeometries);
    disposeObject(projectileData.trail);
  }
  // Update projectiles - now handling special behaviors like gravity, guided, etc.
  /** @param {number} delta @param {Pick<THREE.Object3D, 'position'> | null} [playerTransform]
   * @param {import('../core/GameState.js').default | null} [gameState]
   * @param {import('../combatContracts.js').CombatEffects | null} [effectsManager]
   */
  updateProjectiles(delta, playerTransform, gameState, effectsManager) {
    if (this.disposed) return;
    if (this.session && this.session.phase !== 'playing') return;
    if (!this.session) this.elapsedMs += delta * 1000;
    const currentTime = this.now();

    // Process player projectiles
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      if (this.session && this.session.phase !== 'playing') break;
      const projectile = this.projectiles[i];
      if (!projectile) continue;
      const lifetime = projectile.type === 'missile' || projectile.type === 'bomb' ? 5000 : 3000;
      const ageAtStepStart = currentTime - projectile.createdAt - delta * 1000;
      const travelTime = Math.min(delta, Math.max(0, (lifetime - ageAtStepStart) / 1000));
      if (this.moveProjectile(projectile, travelTime)) continue;

      // Apply special behaviors

      // Homing missiles (hangar homing rack): steer toward the nearest live robot ahead.
      if (projectile.homing) this.steerHoming(projectile);

      // Gravity effect
      if (projectile.gravity) {
        projectile.velocity.y -= projectile.gravity * delta * 60;
      }

      // Acceleration effect
      if (projectile.acceleration) {
        const currentSpeed = projectile.velocity.length();
        projectile.velocity
          .normalize()
          .multiplyScalar(currentSpeed + projectile.acceleration * delta * 60);
      }

      // Heat-seeking behavior
      if (projectile.heatSeek) {
        // Target is always playerTransform (player) in this implementation
        const direction = new THREE.Vector3();
        direction
          .subVectors(this.playerTransform.position, projectile.mesh.position)
          .normalize();

        // Limited turn rate
        const turnFactor = 0.015;
        projectile.velocity.lerp(
          direction.multiplyScalar(projectile.velocity.length()),
          turnFactor
        );
      }

      // Guided missile behavior
      else if (projectile.guided) {
        const direction = new THREE.Vector3();
        direction
          .subVectors(this.playerTransform.position, projectile.mesh.position)
          .normalize();

        // More aggressive turn rate than heat-seeking
        const turnFactor = 0.035;
        projectile.velocity.lerp(
          direction.multiplyScalar(projectile.velocity.length()),
          turnFactor
        );
      }

      // Unstable projectile wobbling
      if (projectile.unstable) {
        projectile.velocity.x += (this.random() - 0.5) * 0.002;
        projectile.velocity.y += (this.random() - 0.5) * 0.002;
        projectile.velocity.z += (this.random() - 0.5) * 0.002;
      }

      // Make projectile face the direction it's moving
      projectile.mesh.lookAt(
        projectile.mesh.position.clone().add(projectile.velocity)
      );

      // Pulsating effect
      if (projectile.pulsate && projectile.pulseData) {
        const { pulseSpeed, pulseAmount, originalScale } = projectile.pulseData;
        const pulseFactor = Math.sin(
          (currentTime - projectile.createdAt) * 0.01 * pulseSpeed
        );
        const scale = originalScale + pulseFactor * pulseAmount;

        projectile.mesh.scale.set(scale, scale, scale);

        // Also pulse light intensity
        if (projectile.light) {
          projectile.light.intensity = 0.5 + pulseFactor * 0.5;
        }

        // Pulse opacity if transparent
        if (projectile.mesh.material.transparent) {
          projectile.mesh.material.opacity = 0.7 + pulseFactor * 0.3;
        }
      } // Update trail if exists (optimized frequency)
      if (projectile.trail && projectile.trailPositions) {
        // Update trail every 50ms for better performance
        if (currentTime - projectile.lastTrailUpdate > 50) {
          // Increased from 30ms to 50ms
          // Shift existing positions back
          for (let j = projectile.trailPositions.length - 3; j >= 3; j -= 3) {
            projectile.trailPositions[j] = projectile.trailPositions[j - 3];
            projectile.trailPositions[j + 1] = projectile.trailPositions[j - 2];
            projectile.trailPositions[j + 2] = projectile.trailPositions[j - 1];
          }

          // Add current position at the start
          projectile.trailPositions[0] = projectile.mesh.position.x;
          projectile.trailPositions[1] = projectile.mesh.position.y;
          projectile.trailPositions[2] = projectile.mesh.position.z;

          projectile.trail.geometry.attributes.position.needsUpdate = true;
          projectile.lastTrailUpdate = currentTime;
        }
      }

      // Check for lifetime expiration (safety)
      if (currentTime - projectile.createdAt >= lifetime) {
        this.removeProjectile(projectile);
      }
    }

    // Process enemy projectiles
    if (this.enemyProjectiles && this.enemyProjectiles.length > 0) {
      for (let i = this.enemyProjectiles.length - 1; i >= 0; i--) {
        if (this.session && this.session.phase !== 'playing') break;
        const projectile = this.enemyProjectiles[i];

        // Skip invalid projectiles
        if (!projectile || !projectile.mesh) {
          this.enemyProjectiles.splice(i, 1);
          continue;
        }

        const ageAtStepStart = currentTime - projectile.timestamp - delta * 1000;
        const travelTime = Math.min(delta, Math.max(0, (projectile.life - ageAtStepStart) / 1000));
        if (this.moveProjectile(projectile, travelTime, playerTransform, gameState, effectsManager)) continue;
        if (currentTime - projectile.timestamp >= projectile.life) {
          this.removeEnemyProjectile(i);
          continue;
        }
        // Update trail if present (optimized frequency)
        if (projectile.trail && projectile.trailPositions) {
          if (currentTime - projectile.lastTrailUpdate > 60) {
            // Increased from 40ms to 60ms for better performance
            projectile.lastTrailUpdate = currentTime;

            // Shift positions back
            for (let j = projectile.trailPositions.length - 3; j >= 3; j -= 3) {
              projectile.trailPositions[j] = projectile.trailPositions[j - 3];
              projectile.trailPositions[j + 1] =
                projectile.trailPositions[j - 2];
              projectile.trailPositions[j + 2] =
                projectile.trailPositions[j - 1];
            }

            // Set first position to current projectile position
            projectile.trailPositions[0] = projectile.mesh.position.x;
            projectile.trailPositions[1] = projectile.mesh.position.y;
            projectile.trailPositions[2] = projectile.mesh.position.z;

            // Update the buffer attribute
            projectile.trail.geometry.attributes.position.needsUpdate = true;
          }
        }

        // Range cleanup only; damage is exclusively dispatched by the swept trace.
        if (playerTransform) {
          const distanceToPlayer = projectile.mesh.position.distanceTo(
            playerTransform.position
          );
          if (distanceToPlayer > 50) {
            this.removeEnemyProjectile(i);
          }
        }
      }
    }
  }

  // Helper method to remove enemy projectiles
  /** @param {number} index */
  removeEnemyProjectile(index) {
    if (
      !this.enemyProjectiles ||
      index < 0 ||
      index >= this.enemyProjectiles.length
    )
      return;

    const projectile = this.enemyProjectiles[index];
    if (!projectile || projectile.ownerManager !== this) return;

    this.enemyProjectiles.splice(index, 1);
    disposeObject(projectile.mesh, this.sharedGeometries);
    disposeObject(projectile.trail);
  }

  // Clean up all enemy projectiles
  clearEnemyProjectiles() {
    if (this.enemyProjectiles) {
      for (let i = this.enemyProjectiles.length - 1; i >= 0; i--) {
        this.removeEnemyProjectile(i);
      }
      this.enemyProjectiles = [];
    }
  }

  // Add getter method to expose projectiles array to other systems
  /** @returns {readonly import('../combatContracts.js').PlayerProjectile[]} */
  getProjectiles() {
    return this.projectiles;
  }

  now() { return this.session?.timeMs ?? this.elapsedMs; }

  clear() {
    this.generation++;
    for (const projectile of [...this.projectiles]) this.removeProjectile(projectile);
    this.clearEnemyProjectiles();
    this.elapsedMs = 0;
  }

  // clear() is for reusable sessions; dispose() permanently retires this manager.
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.clear();
    for (const geometry of this.sharedGeometries) geometry.dispose();
    this.combatWorld = {};
    this.canvas = null;
  }

  /** @private */
  assertUsable() {
    if (this.disposed) throw new Error('ProjectileManager has been disposed');
  }

  // Move all projectiles by offset (Vector3)
  /** @param {THREE.Vector3} offset */
  offsetProjectiles(offset) {
    for (const proj of this.projectiles) {
      if (proj && proj.mesh && proj.mesh.position) {
        proj.mesh.position.add(offset);
      }
    }
  }
}

export default ProjectileManager;
