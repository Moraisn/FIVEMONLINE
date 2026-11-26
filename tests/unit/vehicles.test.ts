import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canStore, canTakeOut, generatePlate, isValidPlate, nearestGarage, type Garage } from '../../packages/domain/src/vehicles/vehicles.ts';

const g: Garage = { id: 'pillbox', label: 'Pillbox', access: { x: 0, y: 0, z: 0 }, spawn: { x: 5, y: 0, z: 0, w: 90 }, radius: 6 };

test('plaques : format sans lettres ambiguës', () => {
  let seed = 0.1;
  const rng = () => (seed = (seed * 9301 + 0.49297) % 1);
  for (let i = 0; i < 200; i++) assert.ok(isValidPlate(generatePlate(rng)));
  assert.equal(isValidPlate('AB123CO'), false);
  assert.equal(isValidPlate('ab123cd'), false);
});

test('anti-duplication : un seul exemplaire dans le monde', () => {
  assert.deepEqual(canTakeOut('stored', false, { x: 1, y: 0, z: 0 }, g), { ok: true });
  assert.deepEqual(canTakeOut('out', true, { x: 1, y: 0, z: 0 }, g), { ok: false, error: 'ALREADY_OUT' });
  assert.deepEqual(canTakeOut('out', false, { x: 1, y: 0, z: 0 }, g), { ok: true }); // entité disparue (crash, nettoyage)
  assert.deepEqual(canTakeOut('stored', false, { x: 50, y: 0, z: 0 }, g), { ok: false, error: 'NOT_AT_GARAGE' });
  assert.deepEqual(canTakeOut('impounded', false, { x: 0, y: 0, z: 0 }, g), { ok: false, error: 'VEHICLE_IMPOUNDED' });
});

test('rangement : bonne plaque, au garage', () => {
  assert.deepEqual(canStore('out', 'AB123CD ', 'AB123CD', { x: 10, y: 0, z: 0 }, g), { ok: true });
  assert.deepEqual(canStore('out', 'ZZ999ZZ', 'AB123CD', { x: 10, y: 0, z: 0 }, g), { ok: false, error: 'PLATE_MISMATCH' });
  assert.deepEqual(canStore('out', 'AB123CD', 'AB123CD', { x: 100, y: 0, z: 0 }, g), { ok: false, error: 'NOT_AT_GARAGE' });
  assert.deepEqual(canStore('stored', 'AB123CD', 'AB123CD', { x: 0, y: 0, z: 0 }, g), { ok: false, error: 'NOT_OUT' });
  assert.equal(nearestGarage([g], { x: 15, y: 0, z: 0 })?.id, 'pillbox');
  assert.equal(nearestGarage([g], { x: 50, y: 0, z: 0 }), null);
});
