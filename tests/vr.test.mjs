import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import SimulationStepper from '../src/js/core/SimulationStepper.js';
import PoseSmoother from '../src/js/xr/PoseSmoother.js';
import { XR_TURN_SCALE, XrButtonTracker, readXrFlight } from '../src/js/xr/XrControllers.js';
import VrMode, { VR_WORLD_SCALE, panelContent, wrapText } from '../src/js/xr/VrMode.js';
import CockpitView from '../src/js/ui/CockpitView.js';
import ShipView from '../src/js/core/ShipView.js';
import { headlessGame } from './helpers/headlessGame.mjs';

/** A document whose canvases accept any drawing call, for building the cockpit in Node. */
function canvasDocument(t) {
  const ctx = new Proxy({}, { get: (target, key) => key in target ? target[key] : () => ({ width: 0 }), set: (target, key, value) => { target[key] = value; return true; } });
  const original = Object.getOwnPropertyDescriptor(globalThis, 'document');
  Object.defineProperty(globalThis, 'document', { configurable: true, value: { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) } });
  t.after(() => original ? Object.defineProperty(globalThis, 'document', original) : delete globalThis.document);
}

/** An xr-standard controller: buttons 0 trigger, 1 grip, 3 stick, 4 A/X, 5 B/Y; axes 2/3 stick. */
function pad({ stick = [0, 0], trigger = 0, grip = 0, press = [] } = {}) {
  const buttons = Array.from({ length: 6 }, (_, i) => ({ pressed: press.includes(i), value: press.includes(i) ? 1 : 0 }));
  buttons[0] = { pressed: trigger > 0.5, value: trigger };
  buttons[1] = { pressed: grip > 0.5, value: grip };
  return { axes: [0, 0, stick[0], stick[1]], buttons };
}
const hands = (left = pad(), right = pad()) => [{ handedness: 'left', gamepad: left }, { handedness: 'right', gamepad: right }];

test('left stick thrusts and slides; left trigger and grip slide up and down; stick click boosts', () => {
  const flight = readXrFlight(hands(pad({ stick: [1, -1], trigger: 0.7, grip: 0.3, press: [3] })));
  assert.ok(flight.forward > 0.7 && flight.right > 0.7, 'stick up-right is forward and right');
  assert.equal(flight.backward, 0); assert.equal(flight.left, 0);
  assert.equal(flight.up, 0.7); assert.equal(flight.down, 0.3);
  assert.equal(flight.boost, 1);
  assert.equal(readXrFlight(hands(pad({ stick: [0.1, 0.1] }))).forward, 0, 'small drift is inside the deadzone');
});

test('right stick turns and pitches; holding the right grip makes sideways roll instead of yaw', () => {
  const turning = readXrFlight(hands(pad(), pad({ stick: [-1, 0] })));
  assert.ok(Math.abs(turning.yawLeft - XR_TURN_SCALE) < 1e-9, 'full deflection turns at the gamepad rate');
  assert.equal(turning.rollLeft, 0);
  assert.ok(readXrFlight(hands(pad(), pad({ stick: [0, -1] }))).pitchUp > 1, 'stick up pitches the nose up by default');
  assert.ok(readXrFlight(hands(pad(), pad({ stick: [0, -1] })), { invertY: true }).pitchDown > 1, 'invert follows the controller setting');
  const rolling = readXrFlight(hands(pad(), pad({ stick: [1, 0], grip: 1 })));
  assert.equal(rolling.yawRight, 0); assert.ok(rolling.rollRight > 1);
  assert.ok(readXrFlight(hands(pad(), pad({ stick: [1, 0] })), { sensitivity: 2 }).yawRight > XR_TURN_SCALE * 1.9);
});

test('buttons act once per press, and whatever is held when VR starts does nothing', () => {
  const tracker = new XrButtonTracker();
  assert.deepEqual(tracker.presses(hands(pad(), pad({ trigger: 1 }))), [], 'a trigger held on entry does not fire');
  assert.deepEqual(tracker.presses(hands(pad(), pad({ trigger: 1 }))), [], 'still held');
  assert.deepEqual(tracker.presses(hands()), []);
  assert.deepEqual(tracker.presses(hands(pad(), pad({ trigger: 1, press: [4] }))), ['fire', 'interact']);
  assert.deepEqual(tracker.presses(hands(pad({ press: [4, 5] }), pad({ press: [5] }))), ['headlights', 'pause', 'weaponNext']);
  assert.deepEqual(tracker.presses([]), [], 'controllers asleep');
});

test('the stepper reports how far the next step has progressed', () => {
  const stepper = new SimulationStepper();
  stepper.advance(1.5 / 60, () => {});
  assert.ok(Math.abs(stepper.alpha - 0.5) < 1e-6);
  stepper.reset(); assert.equal(stepper.alpha, 0);
});

test('the ship is drawn between its last two steps and always gets its simulated pose back', () => {
  const ship = new THREE.Object3D(), smoother = new PoseSmoother(ship);
  smoother.beforeStep();
  ship.position.set(1, 0, 0); ship.rotateY(1);
  const simulated = ship.quaternion.clone();
  smoother.apply(0.25);
  assert.ok(Math.abs(ship.position.x - 0.25) < 1e-9, 'a quarter of the way');
  assert.ok(Math.abs(ship.quaternion.angleTo(new THREE.Quaternion()) - 0.25) < 1e-6);
  smoother.apply(0.5); // applying twice in a frame starts from the simulated pose again
  assert.ok(Math.abs(ship.position.x - 0.5) < 1e-9);
  smoother.restore();
  assert.equal(ship.position.x, 1); assert.ok(ship.quaternion.equals(simulated));
  smoother.restore(); assert.equal(ship.position.x, 1, 'restoring twice is harmless');
  smoother.beforeStep(); ship.position.set(50, 0, 0); smoother.apply(0.1);
  assert.equal(ship.position.x, 50, 'a respawn jump is a cut, not a slide across the mine');
  smoother.restore(); smoother.reset(); smoother.apply(0); assert.equal(ship.position.x, 50, 'nothing to blend from after a reset');
});

test('the cockpit panel says what is happening, including pause and the end of a mission', () => {
  assert.equal(panelContent({ phase: 'paused' }).title, 'PAUSED');
  assert.match(panelContent({ phase: 'completed' }).detail, /leave VR/);
  assert.equal(panelContent({ phase: 'dead' }).title, 'SHIP LOST');
  const radio = panelContent({ phase: 'playing', objective: 'SIGNAL BREACH · RELAYS 1/2', comms: { label: 'VEY', text: 'Hold position.' }, message: { text: 'ignored', color: '#fff' } });
  assert.equal(radio.title, 'SIGNAL BREACH · RELAYS 1/2'); assert.equal(radio.detail, 'VEY: Hold position.');
  assert.equal(panelContent({ phase: 'playing', message: { text: 'DATA LOG 1/3', color: '#ffd27a' } }).detailColor, '#ffd27a');
  const ctx = /** @type {any} */ ({ measureText: (/** @type {string} */ text) => ({ width: text.length * 10 }) });
  assert.deepEqual(wrapText(ctx, 'one two three four', 100, 2), ['one two', 'three four']);
  assert.deepEqual(wrapText(ctx, 'one two three four five six', 100, 2), ['one two', 'three …']);
});

test('the VR cabin is sized in metres around the head and the desktop cabin is unchanged', (t) => {
  canvasDocument(t);
  const cockpit = new CockpitView();
  /** @type {any[]} */ const drawn = [];
  const renderer = /** @type {any} */ ({ autoClear: true, clearDepth() {}, render: (/** @type {any} */ scene, /** @type {any} */ camera) => drawn.push([scene, camera.near, camera.far]) });
  cockpit.render(renderer, 16 / 9, true, { scale: 0.36, lift: -0.06, near: 0.02, far: 1000 });
  assert.equal(cockpit.mount.scale.y, 0.36); assert.equal(cockpit.mount.position.y, -0.06);
  assert.deepEqual(drawn[0].slice(1), [0.02, 1000], 'the same depth range as the world pass');
  cockpit.render(renderer, 1, true);
  assert.equal(cockpit.mount.scale.y, 1); assert.equal(cockpit.cabin.scale.x, 1 / 1.5);
  assert.deepEqual(drawn[1].slice(1), [0.05, 20]);
  assert.equal(renderer.autoClear, true);
});

test('VR controllers fly the ship through the ordinary input path, and VR never shakes the view', (t) => {
  const game = headlessGame(t);
  game.startSession({ levelIndex: game.levelManager.levels.findIndex((/** @type {any} */ level) => level.campaignOrder === 1) });
  game.shipView = new ShipView(game.spaceship, game.camera);
  const vr = new VrMode(game);
  game.vr = vr;
  vr.presenting = true;
  game.xrRig = new THREE.Group();
  vr.applyLayout(true);
  assert.equal(game.xrRig.scale.x, VR_WORLD_SCALE);
  assert.equal(game.shipView.mode, 'cockpit', 'the external view is never used in a headset');
  vr.session = { inputSources: hands(pad({ stick: [0, -1] })).map(hand => ({ ...hand })) };
  vr.pollControllers();
  const input = game.inputManager.updateMovement(1 / 60);
  assert.ok(input.forward > 0.9, 'left stick forward reaches the ship');
  const animations = game.activeAnimations.length;
  game.gameState.takeDamage(5);
  assert.equal(game.activeAnimations.length, animations, 'no hit shake');
  vr.session = { inputSources: hands(pad({ press: [5] })) }; // Y pauses
  vr.pollControllers(); vr.pollControllers();
  assert.equal(game.session.phase, 'paused', 'one press, held over two frames, pauses once');
  assert.equal(game.inputManager.xrAnalog.forward, 0, 'no flight input while paused');
  vr.session = null; vr.presenting = true; vr.end();
  assert.equal(game.xrRig.scale.x, 1); assert.equal(vr.presenting, false);
});
