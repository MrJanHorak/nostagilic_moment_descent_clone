import type { Box3, Plane, Triangle, Vector3 } from 'three';
import type GameSession from './core/GameSession.js';
import type GameState from './core/GameState.js';
import type Spaceship from './entities/Spaceship.js';

// Contracts for the initial checked modules; this is not a serialized level schema.
export type SessionPhase = 'menu' | 'loading' | 'playing' | 'paused' | 'dead' | 'completed' | 'error';
export interface SessionTask { due: number; callback: () => void; generation: number }
export interface UserPreferences {
  readonly mouseSensitivity: number;
  readonly invertY: boolean;
  readonly musicVolume: number;
  readonly effectsVolume: number;
  readonly muted: boolean;
  readonly cameraView: 'hud' | 'external' | 'cockpit';
  readonly headlights: boolean;
  readonly showHUD: boolean;
  readonly difficulty: 'trainee' | 'pilot' | 'veteran' | 'insane';
  /** Crosshair hit markers and directional hit glows (off for players who avoid flashing). */
  readonly hitCues: boolean;
  /** Show the personal-best ghost on missions you have cleared before. */
  readonly ghost: boolean;
  /** VR comfort vignette: darkens the edge of view while the ship turns fast. */
  readonly vrComfort: 'off' | 'gentle' | 'strong';
  readonly vrWorldSize: 'large' | 'medium' | 'small';
  readonly vrRoll: 'slow' | 'normal' | 'off';
  readonly vrTurn: 'smooth' | 'snap';
  readonly vrAutoLevel: boolean;
  /** How placed sounds reach the ears: `headphones` also places them behind, above and below. */
  readonly soundOutput: 'headphones' | 'speakers';
}
export type SettingsStorage = Pick<Storage, 'getItem' | 'setItem'>;
export type SettingsSaveStatus = 'ready' | 'saved' | 'unavailable';

export type WeaponType = 'pulse' | 'laser' | 'missile' | 'plasma';
export type EnemyType = 'scout' | 'fighter' | 'bomber' | 'destroyer' | 'boss';
export type TimedModifier = 'speedMultiplier' | 'weaponPower';
export type WeaponInventory = Record<WeaponType, { unlocked: boolean; ammo: number }>;
// Returns true when a presentation animation is complete; it is then removed.
export type SimulationAnimation = (delta: number) => boolean;
/** Booleans from keys, or 0..1 analog amounts from a controller (turning may exceed 1). */
export type FlightAmount = boolean | number;
export interface FlightInput {
  readonly left?: FlightAmount; readonly right?: FlightAmount;
  readonly up?: FlightAmount; readonly down?: FlightAmount;
  readonly forward?: FlightAmount; readonly backward?: FlightAmount;
  readonly yawLeft?: FlightAmount; readonly yawRight?: FlightAmount;
  readonly pitchUp?: FlightAmount; readonly pitchDown?: FlightAmount;
  readonly rollLeft?: FlightAmount; readonly rollRight?: FlightAmount;
  /** Hold to burn fusion boost fuel. */
  readonly boost?: FlightAmount;
}
export interface PlayerFeedback {
  updateWeaponUI(): void;
  updateHUD(): void;
  showMessage(message: string, duration?: number, color?: string): void;
  flash?(color: string): void;
  /** Directional, coloured hit glow on the screen edge (visual hit cue). */
  hitFlash?(source?: { from?: { x: number; y: number; z: number }; color?: number }): void;
  /** Crosshair hit marker when this screen's shot lands. */
  showHitMarker?(result?: { kill?: boolean; armored?: boolean }): void;
  updateKillCounter?(counts: Record<EnemyType, number>): void;
  updateEnemyCount?(defeated: number, total: number): void;
}
export interface PlayerAudio {
  playSound(id: string, options?: { volume?: number }): unknown;
}
export interface PlayerSessionActions {
  /** VR prototype state (xr/VrMode.js): presenting in a headset, or the VR layout is active. */
  readonly vr?: { readonly presenting: boolean; readonly active: boolean; readonly lowPowerActive?: boolean } | null;
  die(): boolean;
  /** Debrief statistics for the current attempt (core/MissionDebrief.js). */
  readonly runStats?: import('./core/MissionDebrief.js').RunStats | null;
  completeSession(): boolean;
  /** Modes with respawns (Anarchy) take over a pilot going down; true when handled. */
  pilotDown?(pilot: import('./core/Pilot.js').default, attackerId: string | null): boolean;
  /** Visual hit cues for any pilot taking damage (and the server's 'hurt' event). */
  pilotHurt?(pilot: import('./core/Pilot.js').default, attackerId: string | null, source: { from?: import('three').Vector3; color?: number }): void;
  spaceship?: Pick<Spaceship, 'viewEffects'>;
}
export interface InputGameActions {
  /** VR prototype state (xr/VrMode.js): presenting in a headset, or the VR layout is active. */
  readonly vr?: { readonly presenting: boolean; readonly active: boolean; readonly lowPowerActive?: boolean } | null;
  readonly session: Pick<GameSession, 'id' | 'phase'>;
  readonly spaceship: Pick<Spaceship, 'rotate' | 'update' | 'viewEffects' | 'group'>;
  readonly activeAnimations: SimulationAnimation[];
  /** Records a solo leaderboard run for replay verification (core/RunRecorder.js). */
  readonly runRecorder?: import('./core/RunRecorder.js').default | null;
  readonly runStats?: import('./core/MissionDebrief.js').RunStats | null;
  togglePause(): boolean;
  pauseGame(): boolean;
  releasePointerLock(): void;
  interact?(): boolean;
  toggleShipOption?(option: 'cameraView' | 'headlights' | 'showHUD'): void;
  toggleMap?(): void;
  openMissionLog?(): boolean;
  /** Team signals (co-op and online). */
  readonly quickChatOpen?: boolean;
  toggleQuickChat?(): boolean;
  sendQuickChat?(index: number): boolean;
  markTarget?(): boolean;
  /** Online play, when connected: mouse turns and shots go to the game server. */
  readonly online?: { addLook(yaw: number, pitch: number): void; canFire(): boolean; queueFire(): void } | null;
}
export interface PlayerFire {
  fireProjectile(state: GameState, options?: { requirePointerLock?: boolean }): unknown;
}
export type InputFeedback = Pick<PlayerFeedback, 'showMessage' | 'flash'> & { settingsDialog?: { readonly isOpen: boolean; close?(): void } };
export type KeyboardInput = Pick<KeyboardEvent, 'code'> & Partial<Pick<KeyboardEvent, 'repeat' | 'preventDefault'>>;
export interface MouseMotion {
  readonly movementX?: number; readonly movementY?: number;
  readonly mozMovementX?: number; readonly mozMovementY?: number;
  readonly webkitMovementX?: number; readonly webkitMovementY?: number;
}

export type DefeatCause = 'shot' | 'ram';
export interface EscapeDefinition { readonly triggerDeviceId: string; readonly durationSeconds: number }
export interface MissionDefinition {
  readonly type: 'clear-and-exit' | 'relay-clear-and-exit';
  readonly requiredEnemyIds: readonly string[];
  readonly requiredDeviceIds?: readonly string[];
  readonly escape?: EscapeDefinition;
  /** Pairs of relays that count only when both are activated within a window (team missions). */
  readonly linkedRelays?: readonly { readonly ids: readonly [string, string]; readonly windowSeconds: number }[];
  /** Version 17: relays of which only the first activated counts; the rest lock. */
  readonly choice?: { readonly deviceIds: readonly string[] };
  readonly exit: { readonly id?: string; readonly position: readonly [number, number, number]; readonly radius: number };
}

export interface ConvexHull { readonly vertices: readonly Vector3[]; readonly planes: readonly Plane[]; readonly triangles: readonly Triangle[]; readonly box: Box3 }
export type SolidCollider = Box3 | { readonly box: Box3; readonly id?: string; readonly convex?: ConvexHull };
export interface ShotTarget { readonly isActive: boolean; readonly collider: Box3 }
export interface ShotPlayer { readonly position: Vector3; readonly radius: number; /** The pilot this body belongs to (multiplayer damage routing). */ readonly pilot?: import('./core/Pilot.js').default | null }
export interface ShotOptions<T extends ShotTarget = ShotTarget> {
  colliders?: readonly SolidCollider[];
  targets?: readonly T[];
  player?: ShotPlayer | null;
  /** Several pilots (multiplayer); each is tested like `player`. */
  players?: readonly ShotPlayer[];
  radius?: number;
}
export type TraceContact<T extends ShotTarget = ShotTarget> =
  | { kind: 'wall'; target: SolidCollider }
  | { kind: 'enemy'; target: T }
  | { kind: 'player'; target: ShotPlayer };
export type ShotHit<T extends ShotTarget = ShotTarget> = TraceContact<T> & { fraction: number; point: Vector3 };
