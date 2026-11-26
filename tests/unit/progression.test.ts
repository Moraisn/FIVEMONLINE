import { test } from 'node:test';
import assert from 'node:assert/strict';
import { crewShare, levelFromXp, missionXp, progressOf, xpForLevel } from '../../packages/domain/src/character/progression.ts';

const c = { base: 1000, growth: 1.25, maxLevel: 5 };

test('courbe : seuils cumulés, niveau, plafond', () => {
  assert.equal(xpForLevel(1, c), 0);
  assert.equal(xpForLevel(2, c), 1000);
  assert.equal(xpForLevel(3, c), 2250);
  assert.equal(levelFromXp(0, c), 1);
  assert.equal(levelFromXp(999, c), 1);
  assert.equal(levelFromXp(1000, c), 2);
  assert.equal(levelFromXp(10_000_000, c), 5);
  assert.deepEqual(progressOf(1500, c), { level: 2, current: 500, needed: 1250, percent: 40, nextAt: 2250 });
  assert.equal(progressOf(10_000_000, c).percent, 100);
});

test('gains : mission, préparation, finale, part du crew', () => {
  const r = { mission: 100, perThousand: 10, heistPrep: 250, heistFinale: 1500, robbery: 120, crewSharePercent: 50 };
  assert.equal(missionXp(4000, 'mission', r), 140);
  assert.equal(missionXp(6000, 'prep', r), 410);
  assert.equal(missionXp(120_000, 'finale', r), 2800);
  assert.equal(missionXp(-5, 'mission', r), 100);
  assert.equal(crewShare(2800, r), 1400);
  assert.equal(crewShare(101, { ...r, crewSharePercent: 150 }), 101);
});
