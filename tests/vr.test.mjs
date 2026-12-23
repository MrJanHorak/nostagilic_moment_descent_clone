import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import SimulationStepper from '../src/js/core/SimulationStepper.js';
import PoseSmoother from '../src/js/xr/PoseSmoother.js';
import { XR_TURN_SCALE, XrButtonTracker, XrMenuStick, XrSnapTurn, readXrFlight } from '../src/js/xr/XrControllers.js';
import VrMenu, { menuWindow, nextComfort, vrComfortContent, vrMenuContent } from '../src/js/xr/VrMenu.js';
import VrAutoLevel, { bankAngle } from '../src/js/xr/VrAutoLevel.js';
import { wrapText } from '../src/js/xr/wrapText.js';
import VrPages from '../src/js/xr/VrPages.js';
import Hangar from '../src/js/core/Hangar.js';
import VrComfort, { discomfortRate, vignetteTarget } from '../src/js/xr/VrComfort.js';
import UserSettings from '../src/js/core/UserSettings.js';
import VrSplash, { VR_SPLASH_SECONDS } from '../src/js/xr/VrSplash.js';
import VrMode, { VR_WORLD_SCALE, panelContent, vrOptions } from '../src/js/xr/VrMode.js';
import mergeStaticMeshes from '../src/js/utils/mergeStaticMeshes.js';
import { updateVrPilotMarker } from '../src/js/xr/VrPilotMarker.js';
import { cleanHead, parseClientMessage } from '../src/js/net/Protocol.js';
import MatchRoom from '../src/js/net/MatchRoom.js';
import OnlineMatch from '../src/js/net/OnlineMatch.js';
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

test('the in-flight cockpit panel shows the objective, then the radio or the newest notice', () => {
  const radio = panelContent({ objective: 'SIGNAL BREACH · RELAYS 1/2', comms: { label: 'VEY', text: 'Hold position.' }, message: { text: 'ignored', color: '#fff' } });
  assert.equal(radio.title, 'SIGNAL BREACH · RELAYS 1/2'); assert.equal(radio.detail, 'VEY: Hold position.');
  assert.equal(panelContent({ message: { text: 'DATA LOG 1/3', color: '#ffd27a' } }).detailColor, '#ffd27a');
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
  game.startSession({ endless: false, levelIndex: game.levelManager.levels.findIndex((/** @type {any} */ level) => level.campaignOrder === 1) });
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

test('several moving things are smoothed at once; new ones and finished ones are left alone', () => {
  const ship = new THREE.Object3D(), robot = new THREE.Object3D(), shot = new THREE.Object3D();
  let moving = [ship, robot];
  const smoother = new PoseSmoother(() => moving);
  smoother.beforeStep();
  ship.position.x = 1; robot.position.y = 2;
  moving = [ship, robot, shot]; shot.position.z = 3; // fired during this step
  smoother.apply(0.5);
  assert.equal(ship.position.x, 0.5); assert.equal(robot.position.y, 1);
  assert.equal(shot.position.z, 3, 'a shot created this step has no earlier pose to blend from');
  smoother.restore();
  assert.deepEqual([ship.position.x, robot.position.y, shot.position.z], [1, 2, 3]);
  moving = [ship];
  smoother.beforeStep(); smoother.beforeStep();
  assert.equal(smoother.previous.has(robot), false, 'a destroyed robot is forgotten');
});

test('the VR menu offers the right choices for pause, a finished mission and a lost ship', () => {
  const paused = vrMenuContent({ phase: 'paused', objective: 'RELAYS 1/2', comfort: 'strong' });
  assert.deepEqual(paused?.items.map(item => item.action), ['resume', 'restart', 'map', 'page:missions', 'page:hangar', 'builder', 'page:comfort', 'leave']);
  const comfort = vrComfortContent({ vrComfort: 'strong', vrAutoLevel: false });
  assert.deepEqual(comfort.items.map(item => item.action), ['comfort', 'turn', 'roll', 'level', 'world', 'back']);
  assert.deepEqual(comfort.items.map(item => item.value), ['Strong', 'Smooth', 'Slow', 'Off', 'Large', undefined]);
  const done = vrMenuContent({ phase: 'completed', hasNext: true, rating: { medal: 'gold', timeMs: 125400 }, debrief: ['Robots destroyed 6', 'Accuracy 50%'] });
  assert.equal(done?.title, 'MISSION COMPLETE · GOLD');
  assert.deepEqual(done?.lines.slice(0, 2), ['Time 2:05', 'Robots destroyed 6']);
  assert.deepEqual(done?.items.map(item => item.action), ['next', 'restart', 'page:missions', 'page:hangar', 'builder', 'leave']);
  assert.deepEqual(vrMenuContent({ phase: 'completed' })?.items.map(item => item.action), ['restart', 'page:missions', 'page:hangar', 'builder', 'leave'], 'no next mission after the last one');
  assert.deepEqual(vrMenuContent({ phase: 'dead', failure: 'Fighters did the most damage' })?.lines, ['Fighters did the most damage']);
  assert.equal(vrMenuContent({ phase: 'playing' }), null, 'no menu in flight');
  assert.deepEqual(['off', 'gentle', 'strong'].map(level => nextComfort(/** @type {any} */ (level))), ['gentle', 'strong', 'off']);
});

test('menu focus moves one step per stick push and wraps', () => {
  const menu = new VrMenu(), stick = new XrMenuStick();
  menu.show(vrMenuContent({ phase: 'paused' }));
  assert.equal(menu.selected(), 'resume');
  const push = (/** @type {number} */ y) => menu.move(stick.move(hands(pad(), pad({ stick: [0, y] }))));
  push(1); push(1); assert.equal(menu.selected(), 'restart', 'holding the stick down moves once');
  push(0); push(1); assert.equal(menu.selected(), 'map');
  push(0); push(-1); push(0); push(-1); push(0); push(-1); assert.equal(menu.selected(), 'leave', 'up from the top wraps to the bottom');
  menu.show(vrMenuContent({ phase: 'dead' }));
  assert.equal(menu.selected(), 'restart', 'a new menu starts at its first choice');
  menu.show(null); assert.equal(menu.mesh.visible, false);
});

test('the comfort vignette closes while turning fast, follows the setting, and flashes on hits', () => {
  assert.equal(vignetteTarget(0.3, 'strong'), 0, 'gentle turns never darken the view');
  assert.ok(vignetteTarget(3, 'strong') > vignetteTarget(3, 'gentle'));
  assert.equal(vignetteTarget(3, 'off'), 0);
  const comfort = new VrComfort(), quaternion = new THREE.Quaternion();
  const frame = (/** @type {any} */ extra = {}) => comfort.update(1 / 72, { quaternion, health: 100, level: 'gentle', flying: true, flashes: true, ...extra });
  frame();
  for (let i = 0; i < 40; i++) { quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), 3 / 72)); frame(); }
  assert.ok(comfort.mesh.visible && comfort.amount > 0.4, 'a fast turn closes the ring');
  for (let i = 0; i < 200; i++) frame();
  assert.ok(comfort.amount < 0.01 && !comfort.mesh.visible, 'it opens again when the turn stops');
  frame({ health: 80 });
  assert.ok(comfort.mesh.visible && comfort.material.color.r > 0.5, 'a hit flashes red');
  comfort.reset(); frame({ health: 100 }); frame({ health: 70, flashes: false });
  assert.ok(comfort.hit <= 0.5, 'a dimmer pulse when flashing hit cues are off');
  assert.equal(new UserSettings(() => undefined).values.vrComfort, 'gentle');
});

test('the VR menu restarts the mission, cycles comfort and resumes, without leaving the headset', (t) => {
  const game = headlessGame(t);
  game.startSession({ endless: false, levelIndex: game.levelManager.levels.findIndex((/** @type {any} */ level) => level.campaignOrder === 1) });
  game.shipView = new ShipView(game.spaceship, game.camera);
  game.settings = new UserSettings(() => undefined);
  const vr = new VrMode(game);
  game.vr = vr; vr.presenting = true; game.xrRig = new THREE.Group(); vr.applyLayout(true);
  vr.session = { inputSources: hands() }; vr.pollControllers();
  game.pauseGame();
  vr.updateMenu();
  assert.equal(vr.menu.selected(), 'resume');
  vr.choose('comfort'); assert.equal(game.settings.values.vrComfort, 'strong');
  vr.beforeRender(); assert.equal(game.shipView.mode, 'cockpit', 'a settings change never leaves the cockpit view');
  const session = game.session.id;
  vr.choose('restart');
  assert.notEqual(game.session.id, session); assert.equal(game.session.phase, 'playing');
  game.pauseGame();
  vr.session = { inputSources: hands(pad(), pad({ trigger: 1 })) }; vr.pollControllers(); // trigger picks "Resume"
  assert.equal(game.session.phase, 'playing');
});

test('a VR pilot\'s flag and head pose are cleaned on the way in and dropped for desktop pilots', () => {
  const parse = extra => /** @type {any} */ (parseClientMessage(JSON.stringify({ t: 'input', seq: 1, ...extra }))).message;
  const turned = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0.5).toArray();
  assert.deepEqual(parse({ vr: true, head: turned.map(v => v * 3) }).head, cleanHead(turned));
  assert.equal(parse({ vr: true }).vr, true);
  // Head without the flag, a non-boolean flag, junk or a turn past what a seated pilot can do: all dropped.
  assert.equal(parse({ head: turned }).head, undefined);
  assert.equal(parse({ vr: 'yes', head: turned }).vr, undefined);
  assert.equal(parse({ vr: true, head: [1, 'x', 0, 0] }).head, undefined);
  assert.equal(parse({ vr: true, head: [0, 0, 0, 0] }).head, undefined);
  const backwards = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), 3).toArray();
  assert.equal(cleanHead(backwards), null);
  // q and -q are the same turn and clean to the same numbers.
  assert.deepEqual(cleanHead(turned.map(v => -v)), cleanHead(turned));
});

test('the room echoes who is in VR and where they look, and forgets it when they leave VR', t => {
  t.mock.method(console, 'log', () => {});
  const room = new MatchRoom({ code: 'TEST', seed: 5 });
  t.after(() => room.dispose());
  const vrPilot = room.join('Vee'), desk = room.join('Desk');
  const head = cleanHead(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -0.3).toArray());
  const msg = (seq, extra) => /** @type {any} */ (parseClientMessage(JSON.stringify({ t: 'input', seq, input: { forward: 1 }, ...extra }))).message;
  room.input(vrPilot.id, msg(0, { vr: true, head }));
  room.input(desk.id, msg(0, {}));
  let pilots = room.snapshot(desk.id).pilots;
  assert.deepEqual(pilots.find(p => p.id === vrPilot.id).h, head);
  assert.equal(pilots.find(p => p.id === vrPilot.id).vr, 1);
  assert.equal(pilots.find(p => p.id === desk.id).vr, undefined);
  // Inputs between head updates keep the last pose; leaving VR clears both.
  room.input(vrPilot.id, msg(1, { vr: true }));
  assert.deepEqual(room.snapshot(desk.id).pilots.find(p => p.id === vrPilot.id).h, head);
  room.input(vrPilot.id, msg(2, {}));
  pilots = room.snapshot(desk.id).pilots;
  assert.equal(pilots.find(p => p.id === vrPilot.id).vr, undefined);
  assert.equal(pilots.find(p => p.id === vrPilot.id).h, undefined);
});

test('the client sends its head pose a few times a second and draws other VR pilots with a turning helmet', () => {
  const sent = [];
  const pilot = { alive: true, health: 100, currentWeapon: 'pulse', weaponInventory: {} };
  const headQuaternion = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0.4);
  const game = { gameState: { localPilot: pilot }, vr: { presenting: true, hasHead: true, headQuaternion } };
  const match = new OnlineMatch(game, { url: 'ws://localhost' });
  match.id = 'p1'; match.send = message => sent.push(message);
  for (let i = 0; i < 6; i++) match.step({}, 1 / 60);
  assert.ok(sent.every(m => m.vr === true));
  assert.equal(sent.filter(m => m.head).length, 2);
  assert.deepEqual(sent.find(m => m.head).head, cleanHead(headQuaternion.toArray()));
  game.vr.presenting = false; match.step({}, 1 / 60);
  assert.equal(sent.at(-1).vr, undefined);

  const group = new THREE.Group();
  updateVrPilotMarker({ group }, { vr: false });
  assert.equal(group.getObjectByName('vrPilotMarker'), undefined);
  const look = cleanHead(headQuaternion.toArray());
  for (let i = 0; i < 40; i++) updateVrPilotMarker({ group }, { vr: true, head: look });
  const helmet = group.getObjectByName('vrHelmet');
  assert.ok(helmet.quaternion.angleTo(headQuaternion) < 0.01);
  updateVrPilotMarker({ group }, { vr: false });
  assert.equal(group.getObjectByName('vrPilotMarker').visible, false);
});

test('online, the VR menu offers no restart or next mission: the server runs the match', () => {
  const paused = vrMenuContent({ phase: 'paused', online: 'ABCD', objective: 'Hold the relay' });
  assert.deepEqual(paused.items.map(item => item.action), ['resume', 'map', 'page:comfort', 'leave']);
  assert.match(paused.lines[0], /Room ABCD/);
  assert.deepEqual(vrMenuContent({ phase: 'completed', online: 'ABCD', hasNext: true }).items.map(item => item.action), ['leave']);
  assert.deepEqual(vrMenuContent({ phase: 'dead', online: 'ABCD' }).items.map(item => item.action), ['leave']);
  assert.equal(vrMenuContent({ phase: 'playing', online: 'ABCD' }), null);
});

test('standalone headsets get the low-power profile; the address can force it and set render scale', () => {
  const quest = 'Mozilla/5.0 (X11; Linux x86_64; Quest 3) OculusBrowser/35.0 Chrome/126';
  const desktop = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131';
  assert.deepEqual(vrOptions('', quest), { framebufferScale: null, stats: false, lowPower: true });
  assert.equal(vrOptions('', desktop).lowPower, false);
  assert.equal(vrOptions('?vrlowpower=0', quest).lowPower, false);
  assert.equal(vrOptions('?vrlowpower=1', desktop).lowPower, true);
  assert.equal(vrOptions('?vrscale=0.8&vrstats', desktop).framebufferScale, 0.8);
  assert.equal(vrOptions('?vrscale=0.8&vrstats', desktop).stats, true);
  assert.equal(vrOptions('?vrscale=4', desktop).framebufferScale, null);
  assert.equal(vrOptions('?vrscale=abc', desktop).framebufferScale, null);
});

test('merging static parts keeps every triangle in place and leaves moving parts alone', () => {
  const root = new THREE.Group(), lever = new THREE.Group(), frame = new THREE.Group(); root.position.set(5, 0, 0);
  const steel = new THREE.MeshStandardMaterial(), glass = new THREE.MeshBasicMaterial({ transparent: true }), geometry = new THREE.BoxGeometry();
  const add = (parent, material, x) => { const mesh = new THREE.Mesh(geometry, material); mesh.position.x = x; parent.add(mesh); return mesh; };
  frame.position.y = 2; add(root, steel, -3); add(frame, steel, 3); const pane = add(root, glass, 0), handle = add(lever, steel, 9);
  const bolts = new THREE.InstancedMesh(geometry, steel, 2); bolts.setMatrixAt(0, new THREE.Matrix4()); bolts.setMatrixAt(1, new THREE.Matrix4().makeTranslation(0, 7, 0));
  root.add(frame, lever, bolts);
  mergeStaticMeshes(root, [lever]);
  const merged = root.children.filter(child => child.name === 'merged');
  assert.equal(merged.length, 1); assert.equal(merged[0].geometry.getAttribute('position').count, 4 * 36);
  assert.equal(pane.parent, root); assert.equal(handle.parent, lever);
  merged[0].geometry.computeBoundingBox();
  assert.deepEqual(merged[0].geometry.boundingBox.min.toArray(), [-3.5, -0.5, -0.5]);
  assert.deepEqual(merged[0].geometry.boundingBox.max.toArray(), [3.5, 7.5, 0.5]);
});

test('low power merges the mine, skips unseen robots for the frame only, follows restarts, and puts everything back', t => {
  const game = headlessGame(t);
  game.startSession({ endless: false, levelIndex: game.levelManager.levels.findIndex(level => level.campaignOrder === 1) });
  game.updateSimulation(1 / 60); // robots arrive on the first step
  game.shipView = new ShipView(game.spaceship, game.camera);
  const vr = new VrMode(game); game.vr = vr; vr.options = { ...vr.options, lowPower: true };
  const lamps = game.shipView.lights.children.filter(child => child.isSpotLight);
  const before = game.levelManager.visibility, bindings = before.bindings, colliders = game.levelManager.solidColliders.length;
  vr.previewing = true; vr.syncLowPower();
  assert.ok(before.bindings.length < bindings.length / 2, `${bindings.length} pieces became ${before.bindings.length}`);
  assert.deepEqual(lamps.map(lamp => [lamp.visible, lamp.intensity]), [[true, 6], [false, 3]]);
  assert.equal(game.levelManager.solidColliders.length, colliders);
  const covered = new Set(before.bindings.flatMap(binding => binding.rooms));
  for (const { rooms } of bindings) for (const room of rooms) assert.ok(covered.has(room), `${room} is still drawn`);
  const [robot] = game.enemyManager.enemies, room = before.navigation.roomAt(robot.mesh.position);
  before.visibleRooms = new Set(); vr.lowPower.skipUnseen(); assert.equal(robot.mesh.visible, false);
  vr.afterRender(); assert.equal(robot.mesh.visible, true, 'the game never sees the skipped flag');
  before.visibleRooms = new Set([room]); vr.lowPower.skipUnseen(); assert.equal(robot.mesh.visible, true); vr.afterRender();
  game.restartLevel(); vr.syncLowPower();
  assert.equal(vr.lowPower.visibility, game.levelManager.visibility); assert.ok(vr.lowPower.merged.length > 0, 'the rebuilt mine is merged too');
  const merged = vr.lowPower.merged[0], hidden = vr.lowPower.hidden[0];
  vr.previewing = false; vr.syncLowPower();
  assert.equal(merged.parent, null); assert.equal(hidden.visible, true);
  assert.deepEqual(lamps.map(lamp => [lamp.visible, lamp.intensity, lamp.position.x]), [[true, 3, -0.28], [true, 3, 0.28]]);
  assert.ok(!game.levelManager.visibility.bindings.some(({ mesh }) => mesh.name.startsWith('@merged/')));
});

test('the rest of the cabin shows only in VR, and world size changes the scale of the mine', t => {
  canvasDocument(t);
  const cockpit = new CockpitView(), renderer = /** @type {any} */ ({ clearDepth() {}, render() {} });
  cockpit.render(renderer, 1.5, true); assert.equal(cockpit.interior.surround.visible, false); assert.ok(cockpit.interior.hands.every(hand => !hand.visible));
  cockpit.render(renderer, 1.5, true, { scale: 0.36, lift: 0, near: 0.02, far: 1000 }); assert.equal(cockpit.interior.surround.visible, true); assert.ok(cockpit.interior.hands.every(hand => hand.visible));
  const materials = () => { const found = []; cockpit.cabin.traverse(object => { if (object.isMesh) found.push(object.material); }); return found; };
  const full = materials(); assert.ok(full.length < 45, `${full.length} cabin draw calls`);
  cockpit.setLowPower(true); assert.ok(materials().filter(material => material.isMeshStandardMaterial).length <= 4, 'only the status lamps keep the full material');
  cockpit.setLowPower(false); assert.deepEqual(materials(), full);
  const game = headlessGame(t);
  game.startSession({ endless: false, levelIndex: 1 }); game.shipView = new ShipView(game.spaceship, game.camera); game.settings = new UserSettings(() => undefined); game.xrRig = new THREE.Group();
  const vr = new VrMode(game); vr.presenting = true; vr.applyLayout(true); assert.equal(game.xrRig.scale.x, 0.5);
  vr.choose('world'); assert.equal(game.xrRig.scale.x, 0.7); vr.choose('world'); assert.equal(game.xrRig.scale.x, 1); vr.choose('world'); assert.equal(game.xrRig.scale.x, 0.5);
});

test('rolling is slower in VR by default, can be turned off, and darkens the edges sooner than turning', t => {
  const held = hands(pad(), pad({ stick: [1, 0], grip: 1 }));
  const normal = readXrFlight(held), slow = readXrFlight(held, { roll: 'slow' }), off = readXrFlight(held, { roll: 'off' });
  assert.ok(Math.abs(slow.rollRight / normal.rollRight - 0.35) < 1e-9);
  assert.equal(off.rollRight, 0); assert.equal(off.yawRight, normal.rollRight, 'the stick turns the ship instead');
  const still = new THREE.Quaternion(), turned = (x, y, z) => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(x, y, z), 0.01);
  assert.ok(Math.abs(discomfortRate(still, turned(0, 1, 0), 0.01) - 1) < 1e-6);
  assert.ok(Math.abs(discomfortRate(still, turned(0, 0, 1), 0.01) - 2.5) < 1e-6);
  assert.equal(discomfortRate(still, still, 0.01), 0); assert.equal(discomfortRate(still, turned(0, 0, 1), 0), 0);
  const game = headlessGame(t);
  game.startSession({ endless: false, levelIndex: 1 }); game.shipView = new ShipView(game.spaceship, game.camera); game.settings = new UserSettings(() => undefined);
  const vr = new VrMode(game); vr.presenting = true; vr.session = { inputSources: held };
  vr.pollControllers(); assert.ok(Math.abs(game.inputManager.xrAnalog.rollRight - slow.rollRight) < 1e-9, 'slow until changed');
  vr.choose('roll'); assert.equal(game.settings.values.vrRoll, 'normal'); vr.choose('roll'); assert.equal(game.settings.values.vrRoll, 'off');
});

test('auto-level waits for idle hands, rolls upright without moving the aim, and stops at a touch', t => {
  const game = headlessGame(t);
  game.startSession({ endless: false, levelIndex: 1 }); game.shipView = new ShipView(game.spaceship, game.camera); game.settings = new UserSettings(() => undefined);
  const vr = new VrMode(game); vr.presenting = true;
  let now = 1000; t.mock.method(performance, 'now', () => now);
  const ship = game.spaceship.group.quaternion, idle = hands(pad(), pad()), nose = () => new THREE.Vector3(0, 0, -1).applyQuaternion(ship);
  const run = (seconds, held) => { for (let i = 0; i < seconds * 60; i++) { now += 1000 / 60; vr.session = { inputSources: held }; vr.pollControllers(); game.inputManager.updateMovement(1 / 60); } };
  for (const tilt of [0.8, -0.8]) {
    ship.setFromEuler(new THREE.Euler(0.4, 1, tilt, 'YXZ')); vr.autoLevel.reset();
    const aim = nose();
    run(1.4, idle); assert.ok(Math.abs(Math.abs(bankAngle(ship)) - 0.8) < 1e-6, 'nothing happens during the wait');
    run(1.5, idle); const part = Math.abs(bankAngle(ship)); assert.ok(part < 0.7 && part > 0.1, `under way: ${part}`);
    run(0.5, hands(pad({ stick: [0, -1] }), pad())); assert.ok(Math.abs(Math.abs(bankAngle(ship)) - part) < 1e-6, 'flying stops it');
    run(1.4, idle); assert.ok(Math.abs(Math.abs(bankAngle(ship)) - part) < 1e-6, 'and the wait starts again');
    run(9, idle); assert.ok(Math.abs(bankAngle(ship)) < 0.03); assert.ok(nose().distanceTo(aim) < 1e-6, 'the aim never moved');
  }
  ship.setFromEuler(new THREE.Euler(0, 0, 0.8)); vr.choose('level'); assert.equal(game.settings.values.vrAutoLevel, false);
  run(5, idle); assert.ok(Math.abs(Math.abs(bankAngle(ship)) - 0.8) < 1e-6, 'off means off');
  assert.equal(bankAngle(new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0.5))), 0, 'no upright with the nose straight up');
  assert.equal(new VrAutoLevel().update(1, { quaternion: ship, busy: false, enabled: true }), 0);
});

/** A paused mission with a headset on. */
function pausedInVr(t) {
  const game = headlessGame(t);
  const saved = new Map(), storage = { getItem: key => saved.get(key) ?? null, setItem: (key, value) => saved.set(key, value) };
  game.settings = new UserSettings(() => storage); game.hangar = new Hangar(() => storage);
  game.startSession({ endless: false, levelIndex: game.levelManager.levels.findIndex(level => level.campaignOrder === 1) });
  game.shipView = new ShipView(game.spaceship, game.camera); game.xrRig = new THREE.Group();
  const vr = new VrMode(game); game.vr = vr; vr.presenting = true;
  vr.session = { inputSources: hands(pad(), pad()) }; vr.pollControllers();
  game.pauseGame(); vr.updateMenu();
  return { game, vr, pick: action => { vr.menu.focusOn(action); assert.equal(vr.menu.selected(), action); vr.choose(action); vr.updateMenu(); } };
}

test('missions are chosen in the headset: every playable one is listed, and picking one starts it', t => {
  const { game, vr, pick } = pausedInVr(t);
  pick('page:missions');
  const content = vr.menu.content, levels = game.levelManager.levels;
  assert.equal(content.title, 'SELECT MISSION');
  const listed = content.items.filter(item => item.action.startsWith('mission:')).map(item => Number(item.action.slice(8)));
  assert.deepEqual([...listed].sort((a, b) => a - b), levels.flatMap((level, index) => level.mode === 'anarchy' ? [] : [index]));
  assert.equal(vr.menu.selected(), `mission:${levels.findIndex(level => level.campaignOrder === 1)}`, 'opens at the next mission to fly');
  pick('difficulty'); assert.equal(game.settings.values.difficulty, 'veteran'); assert.equal(vr.menu.selected(), 'difficulty', 'focus stays put');
  pick(`mission:${levels.findIndex(level => level.campaignOrder === 2)}`);
  assert.equal(game.session.phase, 'playing'); assert.equal(levels[game.currentLevelIndex].campaignOrder, 2); assert.equal(game.gameState.difficulty.id, 'veteran');
  assert.equal(vr.menu.content, null); assert.equal(vr.presenting, true);
  game.pauseGame(); vr.updateMenu(); assert.equal(vr.menu.content.title, 'PAUSED', 'a new attempt starts at the first screen');
});

test('the hangar works in the headset: buying takes two presses and the ship is flown next', t => {
  const { game, vr, pick } = pausedInVr(t), { hangar } = game;
  let synced = 0; game.account = { syncNow: () => { synced++; } };
  pick('page:hangar'); pick('page:ships'); pick('hull:wasp');
  assert.match(vr.menu.content.lines[1], /Not enough credits/); assert.equal(hangar.ownsHull('wasp'), false);
  hangar.earn(2000);
  pick('hull:wasp'); assert.equal(hangar.ownsHull('wasp'), false, 'one press only asks'); assert.match(vr.menu.content.items[vr.menu.focus].value, /Press again/);
  const tilt = y => { vr.session = { inputSources: hands(pad(), pad({ stick: [0, y] })) }; vr.pollControllers(); };
  tilt(1); tilt(0); vr.updateMenu();
  pick('hull:wasp'); assert.equal(hangar.ownsHull('wasp'), false, 'moving away forgets the first press');
  pick('hull:wasp'); assert.equal(hangar.activeHull, 'wasp'); assert.equal(hangar.credits, 1100);
  vr.pages.back(); vr.updateMenu(); assert.equal(vr.menu.content.title, 'HANGAR');
  pick('page:workshop'); pick('bay:utility:1'); pick('part:armour-plate'); pick('part:armour-plate'); pick('part:armour-plate');
  assert.deepEqual(hangar.ship('wasp').fit.utility, [null, 'armour-plate']);
  pick('part:'); assert.deepEqual(hangar.ship('wasp').fit.utility, [null, null]);
  pick('back'); pick('back'); pick('page:upgrades'); pick('upgrade:racks'); pick('upgrade:racks'); assert.equal(hangar.level('racks'), 1);
  assert.equal(synced, 0); vr.pages.back(); vr.pages.back(); assert.equal(synced, 1, 'saved to the account once, on the way out');
  vr.updateMenu(); pick('restart'); assert.equal(game.gameState.localPilot.loadout.hullId, 'wasp');
});

test('a fit over the power budget is refused with the reason', t => {
  const { game } = pausedInVr(t), pages = new VrPages(game);
  game.hangar.earn(5000); for (const id of ['plasma-mount', 'shield-regen']) game.hangar.buyPart(id);
  pages.choose('bay:primary:0'); pages.choose('part:plasma-mount'); pages.choose('bay:shield:0'); pages.choose('part:shield-regen');
  assert.match(pages.content().lines[1], /Needs 7 power/); assert.equal(game.hangar.ship('kestrel').fit.shield[0], 'shield-standard');
});

test('B goes back a page, right stick click shows the map, and long lists scroll', t => {
  const { game, vr, pick } = pausedInVr(t);
  const press = (...buttons) => { vr.session = { inputSources: hands(pad(), pad({ press: buttons })) }; vr.pollControllers(); vr.session = { inputSources: hands(pad(), pad()) }; vr.pollControllers(); };
  pick('page:hangar'); pick('page:ships'); press(5); assert.equal(vr.pages.page, 'hangar'); press(5); assert.equal(vr.menu.content.title, 'PAUSED');
  game.resumeGame(); const weapon = game.gameState.currentWeapon;
  press(3); vr.map.update(game, true, 0); assert.equal(vr.map.mesh.visible, true); assert.equal(game.gameState.currentWeapon, weapon);
  press(3); vr.map.update(game, true, 0); assert.equal(vr.map.mesh.visible, false);
  assert.deepEqual(menuWindow(5, 4, 500), { visible: 5, pitch: 78, first: 0 });
  for (let focus = 0; focus < 22; focus++) { const { first, visible } = menuWindow(22, focus, 480); assert.ok(focus >= first && focus < first + visible && first + visible <= 22); }
  const stick = new XrMenuStick(), down = hands(pad({ stick: [0, 1] }));
  assert.deepEqual([0, 100, 499, 500, 600, 640].map(now => stick.move(down, now)), [1, 0, 0, 1, 0, 1], 'holding the stick steps on');
});

test('Enter VR from the main menu waits in the next campaign mission behind the mission list', async t => {
  const { game, vr } = pausedInVr(t);
  vr.presenting = false; vr.session = null; game.endSession();
  assert.equal(game.session.phase, 'menu');
  game.campaignProgress ??= { nextMission: campaign => campaign[0], get: () => null };
  game.renderer = { xr: { setReferenceSpaceType() {}, setSession: async () => {}, setFramebufferScaleFactor() {} } };
  const session = { inputSources: [], addEventListener() {} };
  const original = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { xr: { requestSession: async () => session } } });
  t.after(() => Object.defineProperty(globalThis, 'navigator', original));
  assert.equal(await vr.enter(), true);
  assert.equal(game.session.phase, 'paused'); assert.equal(game.levelManager.levels[game.currentLevelIndex].campaignOrder, 1);
  assert.equal(vr.menu.content.title, 'SELECT MISSION');
});

test('mouse look and snap turns show at once while the ship itself is drawn between steps', () => {
  const ship = new THREE.Object3D(), smoother = new PoseSmoother(ship), about = angle => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), angle);
  smoother.beforeStep(); ship.quaternion.copy(about(0.2)); ship.position.x = 1; smoother.afterStep();
  smoother.apply(0.5); assert.ok(ship.quaternion.angleTo(about(0.1)) < 1e-6, 'a turn made by the step is blended'); smoother.restore();
  ship.quaternion.multiply(about(0.5)); // The mouse moved since the step.
  smoother.apply(0.5);
  assert.ok(ship.quaternion.angleTo(about(0.6)) < 1e-6, 'all of the mouse turn, half of the step turn'); assert.equal(ship.position.x, 0.5);
  smoother.restore(); assert.ok(ship.quaternion.angleTo(about(0.7)) < 1e-6, 'the simulation gets its exact pose back');
});

test('snap turn steps the ship once per push, ignores crooked pitching and the roll grip, and keeps the view clear', t => {
  const snap = new XrSnapTurn(), side = (/** @type {number} */ x, y = 0, grip = 0) => hands(pad(), pad({ stick: [x, y], grip }));
  assert.equal(snap.move(side(1), { now: 0 }), 1); assert.equal(snap.move(side(1), { now: 100 }), 0, 'held over: waits');
  assert.equal(snap.move(side(1), { now: 500 }), 1, 'then repeats'); snap.move(side(0), { now: 510 });
  assert.equal(snap.move(side(-1), { now: 520 }), -1); snap.move(side(0), { now: 530 });
  assert.equal(snap.move(side(0.7, 0.7), { now: 540 }), 0); assert.equal(snap.move(side(1, 0, 1), { now: 550 }), 0);
  assert.equal(snap.move(side(1, 0, 1), { now: 560, rolls: false }), 1, 'with roll off the grip does nothing');
  const game = headlessGame(t);
  game.startSession({ endless: false, levelIndex: 1 }); game.shipView = new ShipView(game.spaceship, game.camera); game.settings = new UserSettings(() => undefined);
  const vr = new VrMode(game); vr.presenting = true; vr.session = { inputSources: side(1, -0.2) };
  vr.choose('turn'); assert.equal(game.settings.values.vrTurn, 'snap');
  const before = game.spaceship.group.quaternion.clone(); vr.pollControllers();
  assert.ok(Math.abs(before.angleTo(game.spaceship.group.quaternion) - Math.PI / 6) < 1e-6, 'thirty degrees at once');
  assert.equal(game.inputManager.xrAnalog.yawRight, 0, 'and no smooth turn on top');
  const comfort = new VrComfort(), quaternion = new THREE.Quaternion(), state = { quaternion, health: 100, level: /** @type {const} */ ('strong'), flying: true, flashes: true };
  comfort.update(1 / 72, state); quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 6); comfort.jump(); comfort.update(1 / 72, state);
  assert.equal(comfort.amount, 0, 'a snap is not motion');
});

test('your own levels, campaigns and the daily challenge fly from the VR menu', t => {
  const game = headlessGame(t);
  const document = JSON.parse(JSON.stringify(game.levelManager.levels.find(level => level.id === 'signal-breach').sourceDocument));
  const levels = [{ key: 'a', document: { ...document, name: 'My mine' } }], done = [];
  const campaigns = [{ key: 'c', name: 'Mine run', completed: done, missions: [{ id: 'm1', levelKey: 'a', briefing: 'Go in.' }, { id: 'm2', levelKey: 'a', briefing: 'Again.' }, { id: 'm3', levelKey: 'gone', briefing: '' }] }];
  const store = entries => ({ sync() {}, list: () => entries, get: key => entries.find(entry => entry.key === key) ?? null });
  const messages = [];
  game.uiManager.userLibraries = () => ({ levels: store(levels), campaigns: { ...store(campaigns), recordCompletion: (key, id) => { done.push(id); return { completed: done.length, total: 3, saved: true }; } } });
  game.uiManager.showMessage = text => messages.push(text);
  game.settings = new UserSettings(() => undefined);
  game.startSession({ endless: false, levelIndex: 1 }); game.shipView = new ShipView(game.spaceship, game.camera);
  const vr = new VrMode(game); vr.presenting = true; game.pauseGame();
  vr.openPage('missions'); const missions = vr.pages.content();
  assert.ok(missions.items.some(item => item.action === 'daily' && item.detail.includes('Kestrel')));
  vr.choose('page:levels');
  assert.deepEqual(vr.pages.content().items.map(item => item.action), ['own:campaign:c:0', 'own:level:a', 'back']);
  vr.choose('own:level:a');
  assert.equal(game.session.phase, 'playing'); assert.equal(game.levelManager.currentLevel.name, 'My mine'); assert.equal(vr.pages.page, null);
  game.pauseGame(); vr.openPage('levels'); vr.choose('own:campaign:c:0');
  assert.equal(game.userCampaign.missionId, 'm1'); assert.ok(messages.includes('Go in.'), 'the briefing is shown where it can be seen');
  const finish = () => { game.mission.completed = true; game.completeSession(); assert.equal(game.session.phase, 'completed'); };
  finish(); vr.choose('next'); assert.equal(game.session.phase, 'playing'); assert.equal(game.userCampaign.missionId, 'm2', 'the next mission starts without the page behind the headset');
  finish(); vr.choose('next'); assert.equal(vr.pages.page, 'levels', 'a deleted level says so'); assert.match(vr.pages.content().lines[0], /no longer/);
  vr.pages.close(); vr.choose('daily'); assert.equal(game.session.phase, 'playing'); assert.ok(game.daily);
});

test('the title card covers uneven first frames, can be skipped, and never shows without a picture', () => {
  const splash = new VrSplash(); splash.show(); assert.equal(splash.update(0.01), false, 'no picture: straight in');
  splash.image = /** @type {any} */ ({}); splash.show(); assert.equal(splash.group.visible, true);
  assert.equal(splash.update(30), true, 'one long hitch does not use up the card');
  let time = 0; while (splash.update(1 / 72)) time += 1 / 72;
  assert.ok(time > VR_SPLASH_SECONDS && time < VR_SPLASH_SECONDS + 0.5); assert.equal(splash.group.visible, false);
  splash.show(); splash.skip(); time = 0; while (splash.update(1 / 72)) time += 1 / 72; assert.ok(time < 0.45, 'skipping leaves only the fade');
});
