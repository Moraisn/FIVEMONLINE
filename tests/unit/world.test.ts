import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isInWorld } from '../../packages/domain/src/util/world.ts';

test('positions : dans la carte, hors carte, NaN, intérieurs souterrains', () => {
  assert.ok(isInWorld({ x: -269.9, y: -955.9, z: 31.2 }));
  assert.ok(isInWorld({ x: 899.55, y: -3246.04, z: -98.04 }), 'bunker (sous le sol)');
  assert.ok(!isInWorld({ x: 548.19, y: -27648, z: 85.07 }), 'position aberrante relevée en jeu');
  assert.ok(!isInWorld({ x: Number.NaN, y: 0, z: 0 }));
  assert.ok(!isInWorld({ x: '1', y: 0, z: 0 }));
  assert.ok(!isInWorld(null));
});
