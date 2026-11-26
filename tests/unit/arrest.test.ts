import { test } from 'node:test';
import assert from 'node:assert/strict';
import { arrestProgress, escapeFailedRemaining, fine, sentenceMs, workReduce } from '../../packages/domain/src/police/arrest.ts';

const base = { level: 2, inVehicle: false, speed: 0, nearestUnit: 2, handsUp: false };

test('arrestation : contact à pied, véhicule arrêté, reddition, rien sans étoiles', () => {
  let p = arrestProgress(0, base, 2);
  assert.deepEqual(p, { progress: 2, arrested: false });
  p = arrestProgress(p.progress, base, 2);
  assert.ok(p.arrested);
  assert.deepEqual(arrestProgress(3, { ...base, speed: 5 }, 1), { progress: 0, arrested: false }, 'le suspect court : remise à zéro');
  assert.ok(!arrestProgress(0, { ...base, inVehicle: true, nearestUnit: 6 }, 5).arrested);
  assert.ok(arrestProgress(0, { ...base, inVehicle: true, nearestUnit: 6 }, 6).arrested);
  assert.ok(arrestProgress(0, { ...base, nearestUnit: 20, handsUp: true }, 3).arrested);
  assert.ok(!arrestProgress(0, { ...base, nearestUnit: 20 }, 10).arrested, 'trop loin sans reddition');
  assert.ok(!arrestProgress(10, { ...base, level: 0 }, 10).arrested);
  assert.ok(!arrestProgress(10, { ...base, nearestUnit: null }, 10).arrested);
});

test('peine, amende, évasion ratée, travail', () => {
  const r = { minMinutes: 3, maxMinutes: 12, finePerStar: 1000 };
  assert.equal(sentenceMs(1, r), 3 * 60_000);
  assert.equal(sentenceMs(5, r), 12 * 60_000);
  assert.equal(sentenceMs(3, r), 8 * 60_000); // 3 + 9 × 2 / 4 = 7,5 → 8
  assert.equal(sentenceMs(9, r), 12 * 60_000);
  assert.equal(fine(3, r), 3000);
  assert.equal(escapeFailedRemaining(60_000), 90_000);
  assert.equal(escapeFailedRemaining(50 * 60_000), 60 * 60_000);
  assert.equal(workReduce(10_000, 15), 0);
  assert.equal(workReduce(60_000, 15), 45_000);
});
