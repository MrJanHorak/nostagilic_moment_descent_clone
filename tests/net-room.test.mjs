import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import MatchRoom, { REMATCH_DELAY_MS } from '../src/js/net/MatchRoom.js';
import BotPilot from '../src/js/net/BotPilot.js';
import { MAX_LOOK_PER_INPUT, MIN_FIRE_INTERVAL_MS, isRoomCode, makeRoomCode, parseClientMessage, cleanName } from '../src/js/net/Protocol.js';

const input = (seq, extra = {}) => /** @type {any} */ (parseClientMessage(JSON.stringify({ t: 'input', seq, ...extra }))).message;

test('client messages are cleaned: unknown fields dropped, amounts and turns clamped, bad frames refused', () => {
  const hello = parseClientMessage(JSON.stringify({ t: 'hello', protocol: 2, name: '  <b>Vey</b>!!  ', room: 'abcd', admin: true }));
  assert.deepEqual(hello, { ok: true, message: { t: 'hello', protocol: 2, name: 'bVeyb', room: 'ABCD', mode: 'anarchy', map: null } });
  assert.equal(parseClientMessage(JSON.stringify({ t: 'hello', protocol: 99 })).error, 'protocol-mismatch');
  assert.equal(parseClientMessage(JSON.stringify({ t: 'hello', protocol: 2, room: 'IL01' })).error, 'bad-room-code');
  assert.equal(parseClientMessage('{nope').error, 'bad-json');
  assert.equal(parseClientMessage('x'.repeat(5000)).error, 'too-large');
  assert.equal(parseClientMessage(JSON.stringify({ t: 'teleport' })).error, 'unknown-type');
  const message = input(3, { input: { forward: true, left: 7, speedHack: 9, up: -1 }, look: [5, -5], fire: 'yes', weapon: 'nuke' });
  assert.deepEqual(message, { t: 'input', seq: 3, input: { forward: true, left: 1 }, look: [MAX_LOOK_PER_INPUT, -MAX_LOOK_PER_INPUT], fire: false, weapon: null, interact: false });
  assert.equal(parseClientMessage(JSON.stringify({ t: 'input', seq: -1 })).error, 'bad-seq');
  assert.equal(parseClientMessage(JSON.stringify({ t: 'start', bots: 3, botDifficulty: 'hard' })).message.botDifficulty, 'hard');
  assert.equal(parseClientMessage(JSON.stringify({ t: 'start', botDifficulty: 'unfair' })).message.botDifficulty, undefined);
  assert.equal(cleanName(''), 'Pilot'); assert.equal(cleanName('x'.repeat(40)).length, 16);
  for (let i = 0; i < 20; i++) assert.ok(isRoomCode(makeRoomCode()));
});

function room(t, options = {}) {
  t.mock.method(console, 'log', () => {});
  const value = new MatchRoom({ code: 'TEST', seed: 5, ...options });
  t.after(() => value.dispose());
  return value;
}

test('Anarchy bots join within capacity, pursue opponents and fire through the normal simulation', t => {
  const match = room(t), human = match.join('Ana');
  match.addBots(20);
  assert.equal(match.players.size, 8);
  assert.equal(match.bots.size, 7);
  const botId = [...match.bots][0];
  const bot = match.game.gameState.pilot(botId), target = match.game.gameState.pilot(human.id);
  for (const id of [...match.bots].slice(1)) match.leave(id);
  bot.ship.group.position.set(0, 0, 6); bot.ship.group.quaternion.identity();
  target.ship.group.position.set(0, 0, -6);
  match.takeEvents();
  for (let i = 0; i < 120; i++) match.step();
  assert.ok(match.events.some(event => event.t === 'shot' && event.owner === botId));
  assert.ok(target.health < 100 || !target.alive);
  assert.ok(match.snapshot(human.id).pilots.some(pilot => pilot.id === botId));
});

test('co-op rooms do not add Anarchy bots', t => {
  const match = room(t, { mode: 'coop' });
  match.join('Ana'); match.addBots(3);
  assert.equal(match.players.size, 1);
});

test('a bot routes through portals toward an opponent behind a wall without shooting through it', t => {
  const match = room(t), human = match.join('Ana');
  match.addBots(1);
  const id = [...match.bots][0], bot = match.game.gameState.pilot(id), target = match.game.gameState.pilot(human.id);
  bot.ship.group.position.set(0, 0, 0); bot.ship.group.quaternion.identity(); bot.ship.velocity.set(0, 0, 0);
  target.ship.group.position.set(44, 0, 8); target.ship.velocity.set(0, 0, 0);
  match.takeEvents(); match.step();
  assert.ok(match.botPilots.get(id).route.length > 0, 'plans a path through the room portals');
  assert.equal(match.events.some(event => event.t === 'shot' && event.owner === id), false);
  for (let i = 0; i < 12 * 60; i++) match.step();
  assert.ok(bot.ship.group.position.x > 15, 'flies through the atrium opening');
});

test('a bot with low ammunition collects an available ammo pickup', t => {
  const match = room(t); match.join('Ana'); match.addBots(1);
  const id = [...match.bots][0], bot = match.game.gameState.pilot(id);
  bot.ship.group.position.set(44, 0, 5); bot.ship.group.quaternion.identity(); bot.ship.velocity.set(0, 0, 0);
  bot.weaponInventory.pulse.ammo = 0;
  for (let i = 0; i < 5 * 60 && bot.weaponInventory.pulse.ammo === 0; i++) match.step();
  assert.ok(bot.weaponInventory.pulse.ammo > 0, 'collects ammo using normal pickup rules');
});

test('bot difficulty changes fire cadence and bots use available weapons', t => {
  const match = room(t), human = match.join('Ana'); match.addBots(1, 'hard');
  const id = [...match.bots][0], bot = match.game.gameState.pilot(id), target = match.game.gameState.pilot(human.id);
  bot.ship.group.position.set(0, 0, 6); bot.ship.group.quaternion.identity();
  target.ship.group.position.set(0, 0, -6);
  bot.weaponInventory.laser = { unlocked: true, ammo: 2 };
  const doc = match.game.levelManager.currentLevel.sourceDocument;
  const hard = new BotPilot(doc, 'hard', id), easy = new BotPilot(doc, 'easy', id);
  const lastFire = match.game.session.timeMs - 400;
  assert.equal(hard.command(match.game, bot, [target], lastFire).fire, true);
  assert.equal(easy.command(match.game, bot, [target], lastFire).fire, false);
  match.step();
  assert.equal(bot.currentWeapon, 'laser');
  assert.ok(match.events.some(event => event.t === 'shot' && event.owner === id && event.weapon === 'laser'));
  bot.weaponInventory.laser.ammo = 0;
  for (let i = 0; i < 7; i++) match.step();
  assert.equal(bot.currentWeapon, 'pulse', 'falls back when special ammunition runs out');
});

test('bot perception runs at 10 Hz while held flight commands run every tick', t => {
  const match = room(t); match.join('Ana'); match.addBots(1);
  const id = [...match.bots][0], bot = match.game.gameState.pilot(id);
  const command = t.mock.fn(() => ({ input: { forward: true }, look: [0, 0], fire: false, weapon: null }));
  match.botPilots.set(id, { command });
  const start = bot.ship.group.position.clone();
  for (let i = 0; i < 60; i++) match.step();
  assert.ok(command.mock.callCount() >= 10 && command.mock.callCount() <= 11);
  assert.ok(bot.ship.group.position.distanceTo(start) > 1);
  bot.alive = false; match.step();
  assert.equal(match.botCommands.has(id), false, 'death discards the held command');
});
const steps = (match, count) => { for (let i = 0; i < count; i++) match.step(); };

test('a room runs Foundry Ring; joining pilots spawn apart and the host never plays', t => {
  const match = room(t), a = match.join('Ana'), b = match.join('Ben');
  assert.deepEqual([a.id, b.id], ['p1', 'p2']);
  assert.equal(match.game.levelManager.currentLevel.id, 'foundry-ring');
  assert.equal(match.game.gameState.localPilot.alive, false, 'the server\'s own ship sits out');
  steps(match, 3);
  const snapshot = match.snapshot('p1');
  assert.deepEqual(snapshot.pilots.map(pilot => pilot.id), ['p1', 'p2']);
  assert.deepEqual(snapshot.match.standings.map(entry => entry.id).sort(), ['p1', 'p2']);
  const [first, second] = snapshot.pilots.map(pilot => new THREE.Vector3(...pilot.p));
  assert.ok(first.distanceTo(second) > 20, 'the second pilot spawns away from the first');
  assert.equal(snapshot.ammo.pulse, 60); assert.ok(snapshot.pickups.length > 0);
});

test('inputs fly the pilot; stale sequence numbers are ignored and the turn is limited', t => {
  const match = room(t), { id } = match.join('Ana'), pilot = match.game.gameState.pilot(id);
  const start = pilot.ship.group.position.clone();
  assert.equal(match.input(id, input(1, { input: { forward: true }, look: [0.2, 0] })), true);
  steps(match, 60);
  assert.ok(pilot.ship.group.position.distanceTo(start) > 1, 'held thrust moves the ship');
  assert.equal(match.input(id, input(1, { input: {} })), false, 'a repeated sequence number does nothing');
  assert.equal(match.input(id, input(0, { input: {} })), false);
  assert.equal(match.snapshot(id).ack, 1, 'the snapshot tells the client which input was applied');
  const before = pilot.ship.group.quaternion.clone();
  match.input(id, input(2, { look: [99, 0] }));
  assert.ok(pilot.ship.group.quaternion.angleTo(before) <= MAX_LOOK_PER_INPUT + 1e-6);
});

/** p1 hovers in the atrium facing p2 and holds fire until p2 goes down. */
function duel(match) {
  const [a, b] = [match.game.gameState.pilot('p1'), match.game.gameState.pilot('p2')];
  a.ship.group.position.set(0, 0, 6); a.ship.group.quaternion.identity(); a.ship.velocity.set(0, 0, 0);
  b.ship.group.position.set(0, 0, -6); b.ship.velocity.set(0, 0, 0);
  match.takeEvents();
  for (let seq = 10; seq < 10 + 30 * 60 && b.alive; seq++) { match.input('p1', input(seq, { fire: true })); match.step(); }
  return { a, b, shots: match.events.filter(event => event.t === 'shot').length };
}

test('the server limits the fire rate, scores kills and reports them as events', t => {
  const match = room(t); match.join('Ana'); match.join('Ben');
  const startTime = match.game.session.timeMs, { b, shots } = duel(match);
  assert.equal(b.alive, false);
  const elapsed = match.game.session.timeMs - startTime;
  assert.ok(shots <= Math.floor(elapsed / MIN_FIRE_INTERVAL_MS) + 1, `${shots} shots in ${elapsed} ms: one every ${MIN_FIRE_INTERVAL_MS} ms at most`);
  assert.ok(match.events.some(event => event.t === 'kill' && event.victim === 'p2' && event.attacker === 'p1'));
  assert.equal(match.match.standing('p1').frags, 1);
  steps(match, 3.2 * 60);
  assert.ok(match.takeEvents().some(event => event.t === 'respawn' && event.id === 'p2'));
});

test('a won match ends, then restarts by itself with the same pilots', t => {
  const match = room(t, { rules: { fragLimit: 1 } }); match.join('Ana'); match.join('Ben');
  duel(match); match.step();
  assert.equal(match.game.session.phase, 'completed');
  assert.ok(match.takeEvents().some(event => event.t === 'match-over' && event.winner === 'p1'));
  assert.equal(match.snapshot('p1').match.winner, 'p1');
  steps(match, REMATCH_DELAY_MS / 1000 * 60 + 2);
  assert.equal(match.game.session.phase, 'playing');
  assert.ok(match.takeEvents().some(event => event.t === 'match-start'));
  assert.deepEqual(match.match.standings().map(entry => entry.frags), [0, 0]);
  assert.equal(match.game.anarchy.rules.fragLimit, 1, 'room rules carry into the rematch');
});

test('leaving removes the pilot and their score; the room fills at eight', t => {
  const match = room(t);
  const ids = Array.from({ length: 8 }, (_, i) => match.join(`P${i}`).id);
  assert.throws(() => match.join('late'), /room-full/);
  assert.equal(match.leave(ids[0]), true); assert.equal(match.leave(ids[0]), false);
  assert.equal(match.game.gameState.pilot(ids[0]), null);
  assert.ok(!match.match.standings().some(entry => entry.id === ids[0]));
  match.join('late');
});

test('a bot turns on whoever is shooting it instead of the nearest pilot', t => {
  const match = room(t), human = match.join('Ana'); match.addBots(2);
  const [id, otherId] = [...match.bots], bot = match.game.gameState.pilot(id);
  const near = match.game.gameState.pilot(human.id), shooter = match.game.gameState.pilot(otherId);
  bot.ship.group.position.set(0, 0, 0); near.ship.group.position.set(0, 0, -6); shooter.ship.group.position.set(0, 0, 14);
  const brain = new BotPilot(match.game.levelManager.currentLevel.sourceDocument, 'hard', id);
  brain.command(match.game, bot, [near, shooter], -Infinity);
  assert.equal(brain.targetId, human.id, 'nearest first when nobody is shooting');
  brain.noteHurt(otherId, match.game.session.timeMs);
  brain.command(match.game, bot, [near, shooter], -Infinity);
  assert.equal(brain.targetId, otherId, 'retaliates against the attacker');
});

test('bots spread across opponents instead of all piling onto the nearest', t => {
  const match = room(t), ana = match.join('Ana'), ben = match.join('Ben'); match.addBots(1);
  const id = [...match.bots][0], bot = match.game.gameState.pilot(id);
  const a = match.game.gameState.pilot(ana.id), b = match.game.gameState.pilot(ben.id);
  bot.ship.group.position.set(0, 0, 0); a.ship.group.position.set(0, 0, -8); b.ship.group.position.set(0, 0, 9);
  const brain = new BotPilot(match.game.levelManager.currentLevel.sourceDocument, 'normal', id);
  brain.command(match.game, bot, [a, b], -Infinity, 1, { claims: new Map() });
  assert.equal(brain.targetId, ana.id);
  const fresh = new BotPilot(match.game.levelManager.currentLevel.sourceDocument, 'normal', id);
  fresh.command(match.game, bot, [a, b], -Infinity, 1, { claims: new Map([[ana.id, 1]]) });
  assert.equal(fresh.targetId, ben.id, 'takes the other pilot when a bot already has the nearest');
});

test('a bot chased while fetching ammo dodges sideways and burns its fusion boost', t => {
  const match = room(t), human = match.join('Ana'); match.addBots(1);
  const id = [...match.bots][0], bot = match.game.gameState.pilot(id), chaser = match.game.gameState.pilot(human.id);
  bot.ship.group.position.set(44, 0, 14); bot.ship.velocity.set(0, 0, 0); bot.weaponInventory.pulse.ammo = 0;
  chaser.ship.group.position.set(44, 0, 30);
  const doc = match.game.levelManager.currentLevel.sourceDocument, now = match.game.session.timeMs;
  const fly = (/** @type {'easy' | 'hard'} */ level, hurt) => {
    const brain = new BotPilot(doc, level, id);
    brain.command(match.game, bot, [chaser], -Infinity);
    const spot = match.game.levelManager.currentLevel.powerupSpawns.filter(s => s.powerupType === 'pulseAmmo')
      .sort((p, q) => bot.ship.group.position.distanceTo(p.position) - bot.ship.group.position.distanceTo(q.position))[0];
    const next = new THREE.Vector3().copy(brain.route[0] ?? spot.position);
    bot.ship.group.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), next.clone().sub(bot.ship.group.position).normalize());
    if (hurt) brain.noteHurt(human.id, now);
    return { command: brain.command(match.game, bot, [chaser], -Infinity), span: next.distanceTo(bot.ship.group.position) };
  };
  const sideways = (/** @type {any} */ input) => (input.left ?? 0) + (input.right ?? 0) + (input.up ?? 0) + (input.down ?? 0);
  const calm = fly('easy', false), chased = fly('easy', true);
  assert.ok(sideways(calm.command.input) < 0.01, 'an unbothered easy bot flies straight');
  assert.ok(sideways(chased.command.input) > 0.2, 'a chased bot jinks off the straight line');
  const hard = fly('hard', true);
  assert.ok(hard.span > 8, 'room to boost in this layout');
  assert.equal(hard.command.input.boost, true, 'boosts away when lined up with room ahead');
  assert.equal(fly('easy', true).command.input.boost, undefined, 'easy bots never boost');
});
