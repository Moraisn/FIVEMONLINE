import { test } from 'node:test';
import assert from 'node:assert/strict';
import { arrive, boardOfProperty, eliminateProgress, enemyCountOf, failureReason, interactBegin, interactFinish, rewardBase, splitMissionReward, start, type MissionDef } from '../../packages/domain/src/missions/missions.ts';

const def: MissionDef = {
  id: 'livraison-docks', label: 'Livraison aux docks', description: '', enabled: true, contactModel: 'a_m_m_business_01',
  contact: { x: 0, y: 0, z: 0, w: 0 }, instanced: false, maxPlayers: 3, timeLimitMinutes: 20, reward: 10_000, crewShare: 0.4, cooldownMinutes: 30,
  steps: [
    { type: 'goto', label: 'Aller à l’entrepôt', position: { x: 100, y: 0, z: 0 }, radius: 10, interactSeconds: 0, carriesGoods: false, wantedLevel: 0 },
    { type: 'interact', label: 'Charger la cargaison', position: { x: 105, y: 0, z: 0 }, radius: 3, interactSeconds: 20, carriesGoods: true, wantedLevel: 1 },
    { type: 'interact', label: 'Livrer', position: { x: 500, y: 0, z: 0 }, radius: 3, interactSeconds: 10, carriesGoods: false, wantedLevel: 0 },
  ],
};
const base = { def, runId: 'm1', leader: 1, leaderPos: { x: 1, y: 0, z: 0 }, crewId: 9, nearbyCrewMates: [1, 2, 3, 4], leaderBusy: false, cooldownUntil: 0, now: 0 };

test('missions : démarrage et participants', () => {
  assert.deepEqual(start({ ...base, leaderPos: { x: 50, y: 0, z: 0 } }), { ok: false, error: 'TOO_FAR' });
  assert.deepEqual(start({ ...base, leaderBusy: true }), { ok: false, error: 'ALREADY_IN_MISSION' });
  assert.deepEqual(start({ ...base, cooldownUntil: 10 }), { ok: false, error: 'ON_COOLDOWN' });
  const r = start(base);
  assert.ok(r.ok && r.value.participants.join() === '1,2,3'); // plafonné à maxPlayers
  const solo = start({ ...base, crewId: null });
  assert.ok(solo.ok && solo.value.participants.join() === '1');
});

test('missions : étapes validées par position et durée', () => {
  const s = start(base);
  assert.ok(s.ok);
  if (!s.ok) return;
  assert.deepEqual(arrive(s.value, def, 1, { x: 0, y: 0, z: 0 }), { ok: false, error: 'TOO_FAR' });
  assert.deepEqual(arrive(s.value, def, 7, { x: 100, y: 0, z: 0 }), { ok: false, error: 'NOT_PARTICIPANT' });
  const a = arrive(s.value, def, 2, { x: 99, y: 0, z: 0 });
  assert.ok(a.ok);
  if (!a.ok) return;
  assert.deepEqual(arrive(a.value, def, 2, { x: 105, y: 0, z: 0 }), { ok: false, error: 'WRONG_STEP' });
  const b = interactBegin(a.value, def, 3, { x: 105, y: 0, z: 0 }, 1000);
  assert.ok(b.ok);
  if (!b.ok) return;
  assert.deepEqual(interactFinish(b.value, def, 3, { x: 105, y: 0, z: 0 }, 20_999), { ok: false, error: 'TOO_SOON' });
  const c = interactFinish(b.value, def, 3, { x: 105, y: 0, z: 0 }, 21_000);
  assert.ok(c.ok && c.value.carrier === 3 && c.value.step === 2);
  if (!c.ok) return;
  assert.equal(failureReason(c.value, def, 30_000, [3], [1, 2, 3]), 'GOODS_LOST');
  assert.equal(failureReason(c.value, def, 21 * 60_000, [], [1]), 'TIMEOUT');
  assert.equal(failureReason(c.value, def, 30_000, [], []), 'ALL_LEFT');
  const d = interactBegin(c.value, def, 1, { x: 500, y: 0, z: 0 }, 40_000);
  assert.ok(d.ok);
  if (!d.ok) return;
  const e = interactFinish(d.value, def, 1, { x: 500, y: 0, z: 0 }, 50_000);
  assert.ok(e.ok && e.value.status === 'success');
});

test('missions : récompense, répétition, partage exact', () => {
  assert.equal(rewardBase(def, 0), 10_000);
  assert.equal(rewardBase(def, 2), 7_000);
  assert.equal(rewardBase(def, 10), 2_500); // plancher 25 %
  const s = splitMissionReward(10_001, 0.4, true, [1, 2, 3], 1);
  assert.equal(s.crew, 4000);
  assert.equal(s.crew + [...s.players.values()].reduce((a, b) => a + b, 0), 10_001);
  const solo = splitMissionReward(5000, 0.4, false, [1], 1);
  assert.equal(solo.crew, 0);
  assert.equal(solo.players.get(1), 5000);
});


test('étape « éliminer » : attend les ennemis, puis passe à la suite ; ordinateurs', () => {
  const def = { id: 'e', label: 'E', description: '', enabled: true, contactModel: '', contact: { x: 0, y: 0, z: 0 }, instanced: false, maxPlayers: 2,
    timeLimitMinutes: 10, reward: 1000, crewShare: 0, cooldownMinutes: 0,
    steps: [{ type: 'eliminate' as const, label: 'Éliminez', position: { x: 0, y: 0, z: 0 }, radius: 20, interactSeconds: 0, carriesGoods: false, wantedLevel: 0, enemyCount: 3 },
      { type: 'goto' as const, label: 'Partez', position: { x: 50, y: 0, z: 0 }, radius: 5, interactSeconds: 0, carriesGoods: false, wantedLevel: 0 }] };
  const run = { runId: 'r', missionId: 'e', leader: 1, participants: [1], crewId: null, startedAt: 0, step: 0, interacting: null, carrier: null, status: 'active' as const };
  const waiting = eliminateProgress(run, def, 0, 0);
  assert.ok(waiting.ok && waiting.value.step === 0, 'rien créé : on attend');
  const alive = eliminateProgress(run, def, 3, 1);
  assert.ok(alive.ok && alive.value.step === 0);
  const done = eliminateProgress(run, def, 3, 0);
  assert.ok(done.ok && done.value.step === 1 && done.value.status === 'active');
  assert.equal(enemyCountOf({ ...def.steps[0], enemyCount: 50 }), 12);
  assert.equal(boardOfProperty('bunker'), 'bunker');
  assert.equal(boardOfProperty('house'), 'apartment');
  assert.equal(boardOfProperty('lab'), null);
});
