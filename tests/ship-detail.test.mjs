import test from 'node:test';
import assert from 'node:assert/strict';
import { HULLS } from '../src/js/core/ShipCatalog.js';
import { buildHull } from '../src/js/entities/meshBuilders/HullMeshBuilder.js';

test('every ship is plated and fitted out, and still cheap to draw', () => {
  for (const item of HULLS) {
    const model = buildHull(item.id, { pattern: 'hazard' }), meshes = model.children.filter(child => child.isMesh);
    assert.ok(model.children[0].name === 'hullBody' && model.children[0].material.map, `${item.id} has a plated body, first`);
    assert.ok(meshes.some(child => child.name.startsWith('fitting-')), `${item.id} has fittings`);
    assert.ok(meshes.filter(child => child.name === 'engine').length > 0, `${item.id} keeps engines that can flare`);
    assert.ok(meshes.length <= 24, `${item.id}: ${meshes.length} meshes`);
    for (const child of meshes) for (const name of ['position', 'normal', 'uv']) assert.ok(child.geometry.getAttribute(name).array.every(Number.isFinite), `${item.id} ${name}`);
  }
});

test('fittings painted like the body change color with it (online pilot colors)', () => {
  const model = buildHull('mule'), body = model.children[0].material;
  assert.ok(model.children.slice(1).some(child => child.material === body));
});
