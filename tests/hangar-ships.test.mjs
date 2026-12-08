import test from 'node:test';
import assert from 'node:assert/strict';
import Hangar, { cleanGarage, inventoryValue } from '../src/js/core/Hangar.js';
import { ANARCHY_POINT_BUDGET, HULLS, PARTS, SLOT_TYPES, cleanFit, cleanLook, fitProblems, hull, loadoutPoints, powerUsed, shipStats, stockFit } from '../src/js/core/ShipCatalog.js';
import { mergeProgress } from '../src/js/core/ProgressSync.js';
import { PLAYER_RADIUS } from '../src/js/core/levels/document/LevelContent.js';
import { buildHull } from '../src/js/entities/meshBuilders/HullMeshBuilder.js';
import * as THREE from 'three';

const memory = () => { let value = null; return { getItem: () => value, setItem: (_key, next) => { value = next; } }; };
const newHangar = (storage = memory()) => new Hangar(() => /** @type {any} */ (storage));
const H = 'descended.hangar.v1';

test('the catalog is consistent: stock fits are legal on every hull and every part fits its slot type', () => {
  assert.equal(new Set(HULLS.map(item => item.id)).size, HULLS.length);
  assert.equal(new Set(PARTS.map(item => item.id)).size, PARTS.length);
  for (const item of HULLS) {
    assert.deepEqual(fitProblems(item.id, stockFit(item.id)), [], `${item.id} stock fit`);
    assert.ok(item.points <= ANARCHY_POINT_BUDGET, `${item.id} leaves room in the Anarchy budget`);
    for (const type of SLOT_TYPES) assert.ok(item.slots[type] >= 0);
  }
  for (const item of PARTS) assert.ok(SLOT_TYPES.includes(item.slot) && item.price >= 0 && item.power >= 0);
  assert.ok(PLAYER_RADIUS > 0, 'hulls share the one level-validated hit radius');
});

test('every hull has its own model, painted body first, about the Kestrel’s size', () => {
  for (const item of HULLS) {
    const model = buildHull(item.id, { pattern: 'hazard', emblem: 'star' });
    assert.equal(model.userData.hullId, item.id, `${item.id} has a builder`);
    assert.equal(model.children[0].name, 'hullBody', `${item.id} body comes first (online recolouring)`);
    const size = new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3());
    assert.ok(size.x < 2 && size.z < 2 && size.y < 1.1, `${item.id} is ${size.x.toFixed(2)} × ${size.y.toFixed(2)} × ${size.z.toFixed(2)}`);
  }
});

test('a new hangar has only the stock Kestrel, active, with the stock fit and paint', () => {
  const hangar = newHangar();
  assert.deepEqual(hangar.ownedHulls, ['kestrel']);
  assert.equal(hangar.activeHull, 'kestrel');
  assert.deepEqual(hangar.ship('kestrel').fit, { primary: ['pulse'], secondary: [null], shield: ['shield-standard'], utility: [null] });
  assert.equal(hangar.ship('kestrel').look.name, 'Kestrel');
});

test('hulls cost credits, persist, can be flown and sold back for their full price', () => {
  const storage = memory(), hangar = newHangar(storage);
  assert.throws(() => hangar.buyHull('wasp'), /Not enough credits/);
  hangar.earn(2000);
  hangar.buyHull('wasp');
  assert.throws(() => hangar.buyHull('wasp'), /already in your hangar/);
  assert.throws(() => hangar.selectHull('mule'), /Buy the Mule first/);
  hangar.selectHull('wasp');
  hangar.setLook('wasp', { name: 'Stinger', primary: '#e8c547' });
  const reloaded = newHangar(storage);
  assert.deepEqual([reloaded.credits, reloaded.ownedHulls, reloaded.activeHull, reloaded.ship('wasp').look.name], [1100, ['kestrel', 'wasp'], 'wasp', 'Stinger']);
  assert.throws(() => reloaded.sellHull('kestrel'), /can’t be sold/);
  reloaded.sellHull('wasp');
  assert.deepEqual([reloaded.credits, reloaded.activeHull, reloaded.ownsHull('wasp')], [2000, 'kestrel', false]);
  assert.equal(reloaded.ship('wasp').look.name, 'Wasp', 'a sold ship forgets its paint');
});

test('parts are bought once, fit on any ship, respect bays and the reactor, and come off when sold', () => {
  const hangar = newHangar();
  hangar.earn(10000);
  assert.throws(() => hangar.fitPart('kestrel', 'secondary', 0, 'missile-rack'), /don't own/);
  for (const id of ['missile-rack', 'plasma-mount', 'armour-plate', 'shield-regen', 'vector-thrusters']) hangar.buyPart(id);
  assert.throws(() => hangar.buyPart('missile-rack'), /already own/);
  hangar.fitPart('kestrel', 'secondary', 0, 'missile-rack');
  hangar.fitPart('kestrel', 'primary', 0, 'plasma-mount'); // 2 + 4 = 6 of 6 power
  assert.equal(powerUsed(hangar.ship('kestrel').fit), 6);
  assert.throws(() => hangar.fitPart('kestrel', 'utility', 0, 'armour-plate'), /power/);
  assert.throws(() => hangar.fitPart('kestrel', 'utility', 0, 'missile-rack'), /does not fit/);
  assert.throws(() => hangar.fitPart('kestrel', 'utility', 3, null), /bay does not exist/);
  assert.throws(() => hangar.fitPart('kestrel', 'primary', 0, null), /primary weapon/);
  // The same part on a second ship.
  hangar.buyHull('mule');
  hangar.fitPart('mule', 'secondary', 1, 'missile-rack');
  // Moving a part within a ship leaves its old bay.
  hangar.fitPart('mule', 'secondary', 0, 'missile-rack');
  assert.deepEqual(hangar.ship('mule').fit.secondary, ['missile-rack', null]);
  hangar.sellPart('missile-rack');
  assert.deepEqual([hangar.ship('kestrel').fit.secondary, hangar.ship('mule').fit.secondary], [[null], [null, null]]);
  assert.equal(hangar.ship('kestrel').fit.primary[0], 'plasma-mount', 'other parts stay fitted');
});

test('ship stats combine hull, parts and engineering upgrades', () => {
  const stock = shipStats('kestrel', stockFit('kestrel'));
  assert.deepEqual([stock.shields, stock.speed, stock.damage, stock.twin, stock.size, stock.starts.length], [100, 1, 1, false, 1, 0]);
  const mule = shipStats('mule', { primary: ['twin-pulse'], secondary: ['missile-rack', 'homing-rack'], shield: ['shield-hardened'], utility: ['armour-plate'] }, { maxHealth: 120, power: 1.1, ammo: 1, speed: 1.05 });
  assert.equal(mule.shields, 140 + 20 + 20);
  assert.ok(Math.abs(mule.speed - 0.85 * 1.05 * 0.96) < 1e-9);
  assert.ok(Math.abs(mule.damage - 1.1) < 1e-9);
  assert.deepEqual([mule.twin, mule.homing, mule.size, mule.splash, mule.starts.map(start => start.weapon)], [true, true, 1.15, 0.5, ['missile', 'missile']]);
  assert.equal(shipStats('magpie', stockFit('magpie')).reviveSpeed, 2);
  assert.equal(loadoutPoints('lancer', stockFit('lancer')), 4);
});

test('paint shop: colours are free, patterns and emblems are bought once for every ship', () => {
  const hangar = newHangar();
  hangar.setLook('kestrel', { pattern: 'stripe', emblem: 'star', primary: '#C23B3B' });
  assert.deepEqual([hangar.ship('kestrel').look.pattern, hangar.ship('kestrel').look.primary], ['stripe', '#c23b3b']);
  hangar.setLook('kestrel', { pattern: 'hazard' });
  assert.equal(hangar.ship('kestrel').look.pattern, 'none', 'an unbought pattern falls back to plain');
  assert.throws(() => hangar.buyCosmetic('pattern:hazard'), /Not enough credits/);
  hangar.earn(150); hangar.buyCosmetic('pattern:hazard');
  hangar.setLook('kestrel', { pattern: 'hazard', name: '  <b>Rust Bucket</b>!!! extra long name here ' });
  const look = hangar.ship('kestrel').look;
  assert.equal(look.pattern, 'hazard');
  assert.ok(look.name.length <= 20 && !look.name.includes('<'), look.name);
});

test('tampered saves are cleaned: unknown items dropped, illegal fits repaired, active falls back', () => {
  const garage = cleanGarage({ hulls: ['wasp', 'wasp', 'battleship', 'kestrel'], parts: ['plasma-mount', 'pulse', 'death-ray'], cosmetics: ['pattern:hazard', 'pattern:stripe'], active: 'lancer',
    ships: { wasp: { look: { primary: 'red', name: 7 }, fit: { primary: ['plasma-mount'], secondary: ['homing-rack'], utility: ['armour-plate', 'armour-plate', 'x'] } }, lancer: { look: {}, fit: {} } } });
  assert.deepEqual([garage.hulls, garage.parts, garage.cosmetics, garage.active], [['wasp'], ['plasma-mount'], ['pattern:hazard'], 'kestrel']);
  assert.deepEqual(garage.ships.wasp?.fit, { primary: ['plasma-mount'], secondary: [null], shield: ['shield-standard'], utility: [null, null] });
  assert.equal(garage.ships.wasp?.look.primary, '#2f7fd1');
  assert.equal(garage.ships.lancer, undefined, 'no config for a ship that is not owned');
  assert.deepEqual(cleanFit('kestrel', { primary: [null], shield: [null] }).primary, ['pulse'], 'a ship always keeps a gun');
  assert.equal(cleanLook('wasp', null).name, 'Wasp');
});

const record = (credits, earned, garage = {}, levels = {}) => ({ version: 1, credits, earned, levels, cleared: [], garage });
const merge = (base, local, cloud) => mergeProgress({ [H]: base }, { [H]: local }, { [H]: cloud })[H];

test('sync: the same ship bought on two computers offline is paid for once', () => {
  const base = record(1000, 1000);
  const merged = merge(base, record(100, 1000, { hulls: ['wasp'] }), record(100, 1000, { hulls: ['wasp'], active: 'wasp' }));
  assert.deepEqual([merged.credits, merged.garage.hulls, merged.garage.active], [100, ['wasp'], 'wasp']);
  assert.equal(merged.credits + inventoryValue(merged), 1000, 'nothing gained or lost');
});

test('sync: different purchases on two computers are both paid for; a shortfall sells back this computer’s newest buy', () => {
  const base = record(1500, 1500);
  const both = merge(base, record(1500 - 350, 1500, { parts: ['missile-rack'] }), record(1500 - 900, 1500, { hulls: ['wasp'] }));
  assert.deepEqual([both.credits, both.garage.parts, both.garage.hulls], [250, ['missile-rack'], ['wasp']]);
  // Too little for both: the account's ship stays, this computer's part goes back.
  const short = merge(record(1000, 1000), record(1000 - 900, 1000, { hulls: ['wasp'] }), record(1000 - 650, 1000, { parts: ['laser-mount'] }));
  assert.deepEqual([short.credits, short.garage.hulls, short.garage.parts], [350, [], ['laser-mount']]);
  // An engineering upgrade bought twice offline is charged once too.
  const upgrades = merge(record(500, 500), record(350, 500, {}, { plating: 1 }), record(350, 500, {}, { plating: 1 }));
  assert.deepEqual([upgrades.credits, upgrades.levels], [350, { plating: 1 }]);
});

test('sync: credits earned on both computers add up; a ship sold here stays sold; paint changed here wins', () => {
  const owned = { hulls: ['wasp'], ships: { wasp: { look: { name: 'Old' }, fit: {} } } };
  const base = record(100, 1000, owned);
  const local = record(100 + 900 + 50, 1050, { hulls: [], ships: {} });
  const cloud = record(100 + 70, 1070, { ...owned, ships: { wasp: { look: { name: 'Cloud name' }, fit: {} } } });
  const merged = merge(base, local, cloud);
  assert.deepEqual([merged.garage.hulls, merged.credits, merged.earned], [[], 100 + 900 + 50 + 70, 1120]);
  const painted = merge(base, record(100, 1000, { ...owned, ships: { wasp: { look: { name: 'Mine' }, fit: {} } } }), record(100, 1000, owned));
  assert.equal(painted.garage.ships.wasp.look.name, 'Mine');
});
