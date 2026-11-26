import { test } from 'node:test';
import assert from 'node:assert/strict';
import { beginLoot, cooldownAfter, finishLoot, rollReward, shouldAbort, splitReward, start, type RobberySite } from '../../packages/domain/src/robbery/robbery.ts';

const site: RobberySite = {
  id: 'ltd-grove', label: 'LTD Grove', type: 'superette', enabled: true,
  clerk: { x: 0, y: 0, z: 0, w: 0 }, registers: [{ x: 1, y: 0, z: 0 }, { x: 2, y: 0, z: 0 }], safe: { x: 5, y: 0, z: 0 },
  rewardMin: 1000, rewardMax: 2000, durationSeconds: 30, cooldownMinutes: 45, wantedLevel: 2, minPlayers: 1,
};
const ctx = { site, actorCharacterId: 7, actorPos: { x: 3, y: 0, z: 0 }, playersNearby: 1, activeRun: null, cooldownUntil: 0, now: 1000, rng: 0.5, runId: 'r1' };

test('répartition du butin : entiers, somme exacte', () => {
  for (const [total, regs, safe] of [[1001, 2, true], [999, 3, false], [500, 0, true], [7, 4, true]] as const) {
    const s = splitReward(total, regs, safe);
    assert.equal(s.registers.reduce((a, b) => a + b, 0) + s.safe, total);
    assert.ok([...s.registers, s.safe].every(Number.isInteger));
  }
  assert.equal(rollReward(site, 0), 1000);
  assert.equal(rollReward(site, 0.9999999), 2000);
});

test('démarrage : conditions vérifiées', () => {
  assert.equal(start({ ...ctx, site: { ...site, enabled: false } }).ok, false);
  assert.deepEqual(start({ ...ctx, actorPos: { x: 50, y: 0, z: 0 } }), { ok: false, error: 'TOO_FAR' });
  assert.deepEqual(start({ ...ctx, cooldownUntil: 5000 }), { ok: false, error: 'ON_COOLDOWN' });
  assert.deepEqual(start({ ...ctx, site: { ...site, minPlayers: 2 } }), { ok: false, error: 'NOT_ENOUGH_PLAYERS' });
  const r = start(ctx);
  assert.ok(r.ok);
  if (r.ok) {
    assert.equal(r.value.points.length, 3);
    assert.equal(r.value.points.reduce((a, p) => a + p.reward, 0), r.value.total);
    assert.deepEqual(start({ ...ctx, activeRun: r.value }), { ok: false, error: 'ALREADY_ACTIVE' });
  }
});

test('fouille : présence, durée, pas de double butin', () => {
  const r = start(ctx);
  assert.ok(r.ok);
  if (!r.ok) return;
  let run = r.value;
  assert.deepEqual(beginLoot(run, 0, 7, { x: 9, y: 0, z: 0 }, 2000), { ok: false, error: 'TOO_FAR' });
  const b = beginLoot(run, 0, 7, { x: 1, y: 0, z: 0 }, 2000);
  assert.ok(b.ok);
  if (!b.ok) return;
  run = b.value;
  assert.deepEqual(beginLoot(run, 1, 8, { x: 2, y: 0, z: 0 }, 2000), { ok: false, error: 'BUSY' });
  assert.deepEqual(finishLoot(run, site, 0, 7, { x: 1, y: 0, z: 0 }, 2000 + 29_999), { ok: false, error: 'TOO_SOON' });
  assert.deepEqual(finishLoot(run, site, 0, 8, { x: 1, y: 0, z: 0 }, 40_000), { ok: false, error: 'NOT_LOOTING' });
  const f = finishLoot(run, site, 0, 7, { x: 1, y: 0, z: 0 }, 32_000);
  assert.ok(f.ok);
  if (!f.ok) return;
  assert.equal(f.value.reward, run.points[0].reward);
  assert.equal(f.value.done, false);
  assert.deepEqual(beginLoot(f.value.run, 0, 7, { x: 1, y: 0, z: 0 }, 33_000), { ok: false, error: 'ALREADY_LOOTED' });
});

test('abandon et recharge', () => {
  const r = start(ctx);
  assert.ok(r.ok);
  if (!r.ok) return;
  assert.equal(shouldAbort(r.value, site, [{ x: 100, y: 0, z: 0 }], 2000), 'LEFT_AREA');
  assert.equal(shouldAbort(r.value, site, [{ x: 1, y: 0, z: 0 }], 2000), null);
  assert.equal(shouldAbort(r.value, site, [{ x: 1, y: 0, z: 0 }], 1000 + 11 * 60_000), 'TIMEOUT');
  assert.equal(cooldownAfter(site, 0), 45 * 60_000);
});
