import { test } from 'node:test';
import assert from 'node:assert/strict';
import { consume, decay, isStarving, parseNeeds } from '../../packages/domain/src/character/needs.ts';

test('faim / soif : baisse, consommable, bornes', () => {
  assert.deepEqual(parseNeeds(null), { hunger: 100, thirst: 100 });
  assert.deepEqual(parseNeeds({ hunger: 150, thirst: -3 }), { hunger: 100, thirst: 0 });
  const d = decay({ hunger: 50, thirst: 50 }, { hungerPerMinute: 0.5, thirstPerMinute: 1 }, 10);
  assert.deepEqual(d, { hunger: 45, thirst: 40 });
  assert.deepEqual(consume(d, { hunger: 30, thirst: '20' }), { hunger: 75, thirst: 60 });
  assert.deepEqual(consume({ hunger: 95, thirst: 5 }, { hunger: 30, thirst: -10 }), { hunger: 100, thirst: 0 });
  assert.ok(isStarving({ hunger: 0, thirst: 50 }));
  assert.ok(!isStarving({ hunger: 1, thirst: 1 }));
});
