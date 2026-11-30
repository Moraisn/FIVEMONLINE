import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CLEAR, OFFENSES, reportOffense, sighted, evaluate } from '../../packages/domain/src/police/wanted.ts';
import { addHeat, currentHeat, tierOf, raidAllowed, seizureAmount } from '../../packages/domain/src/police/heat.ts';
import { planSeizure, raidRoll, assaultStep, shouldPostpone } from '../../packages/domain/src/police/raid.ts';
import { planDispatch, clusterSuspects, DEFAULT_DISPATCH } from '../../packages/domain/src/police/dispatch.ts';

const P = { x: 0, y: 0 };

test('escalade : tirs puis attaque de policiers', () => {
  let s = reportOffense(CLEAR, OFFENSES.shots_fired, 0, P);
  assert.equal(s.level, 2);
  s = reportOffense(s, OFFENSES.attack_police, 1, P);
  assert.equal(s.level, 3);
  for (let i = 0; i < 10; i++) s = reportOffense(s, OFFENSES.kill_police, 2 + i, P);
  assert.equal(s.level, 5);
});

test('désengagement : hors de vue assez longtemps → 0 étoile ; être revu réinitialise le délai', () => {
  let s = reportOffense(CLEAR, OFFENSES.vehicle_theft, 0, P); // niveau 1, 20 s
  assert.equal(evaluate(s, 19_000).level, 1);
  s = sighted(s, 15_000, P);
  assert.equal(evaluate(s, 30_000).level, 1);
  assert.equal(evaluate(s, 35_000).level, 0);
});

test('surveillance : décroissance de moitié en 72 h, plafonnée à 1000', () => {
  const H = 3_600_000;
  let r = addHeat({ heat: 0, updatedAt: 0 }, 800, 0);
  assert.equal(tierOf(r.heat), 'raid');
  assert.equal(currentHeat(r, 72 * H), 400);
  r = addHeat(r, 5000, 0);
  assert.equal(r.heat, 1000);
  assert.equal(raidAllowed(0, 47 * H), false);
  assert.equal(raidAllowed(0, 48 * H), true);
  assert.equal(seizureAmount(1000), 300);
});

test('directeur : suspects proches partagent un incident', () => {
  const clusters = clusterSuspects([
    { playerId: 1, level: 3, x: 0, y: 0 },
    { playerId: 2, level: 2, x: 100, y: 50 },
    { playerId: 3, level: 1, x: 3000, y: 0 },
  ]);
  assert.equal(clusters.length, 2);
});

test('directeur : 60 joueurs recherchés ne dépassent jamais le budget global', () => {
  const suspects = Array.from({ length: 60 }, (_, i) => ({ playerId: i, level: ((i % 5) + 1) as 1 | 2 | 3 | 4 | 5, x: i * 600, y: 0 }));
  const plan = planDispatch(suspects);
  assert.ok(plan.totalAllocated <= DEFAULT_DISPATCH.globalBudget);
  assert.equal(plan.degraded, true);
  assert.ok(plan.incidents.every((i) => !i.allowRoadblocks));
});

test('directeur : 10 suspects groupés coûtent bien moins que 10 incidents isolés', () => {
  const grouped = planDispatch(Array.from({ length: 10 }, (_, i) => ({ playerId: i, level: 3 as const, x: i * 5, y: 0 })));
  const spread = planDispatch(Array.from({ length: 10 }, (_, i) => ({ playerId: i, level: 3 as const, x: i * 1000, y: 0 })));
  assert.equal(grouped.incidents.length, 1);
  assert.ok(grouped.totalAllocated < spread.totalAllocated / 3);
});

import { DEFAULT_POLICE, isSighted, validPoliceSettings, vehiclesFor, weaponFor, wantedConfigOf } from '../../packages/domain/src/police/director.ts';

test('directeur : vue par proximité, équipages, armement, réglages', () => {
  assert.equal(isSighted({ x: 0, y: 0 }, [{ x: 60, y: 30 }], 70), true);
  assert.equal(isSighted({ x: 0, y: 0 }, [{ x: 80, y: 0 }], 70), false);
  assert.equal(isSighted({ x: 0, y: 0 }, [], 70), false);
  assert.equal(vehiclesFor(5), 3);
  assert.equal(weaponFor(1), 'WEAPON_STUNGUN');
  assert.equal(weaponFor(4), 'WEAPON_CARBINERIFLE');
  assert.equal(validPoliceSettings(DEFAULT_POLICE), null);
  assert.notEqual(validPoliceSettings({ ...DEFAULT_POLICE, unitsPerLevel: [1, 4, 8, 12, 18, 24] }), null);
  assert.equal(wantedConfigOf(DEFAULT_POLICE).escapeMs[3], 55_000);
});


test('crimes de rue : vol et agression à 1 étoile, meurtre à 2, récidive progressive', () => {
  assert.equal(reportOffense(CLEAR, OFFENSES.vehicle_theft, 0, P).level, 1);
  assert.equal(reportOffense(CLEAR, OFFENSES.assault_civilian, 0, P).level, 1);
  assert.equal(reportOffense(CLEAR, OFFENSES.kill_civilian, 0, P).level, 2);
  let s = CLEAR;
  for (let i = 0; i < 3; i++) s = reportOffense(s, OFFENSES.vehicle_theft, i, P);
  assert.equal(s.level, 2);
  assert.equal(weaponFor(1), 'WEAPON_STUNGUN');
  for (const level of [2, 3, 4, 5] as const) assert.notEqual(weaponFor(level), 'WEAPON_STUNGUN');
});


test('descente : jamais plus de 30 % de la contrebande, seulement la contrebande', () => {
  const slots = [
    { name: 'weed', count: 10, category: 'items' as const, x: 0, y: 0, meta: {} },
    { name: 'weed', count: 5, category: 'items' as const, x: 1, y: 0, meta: {} },
    { name: 'pistol', count: 1, category: 'weapons' as const, x: 0, y: 0, meta: { serial: 'A' } },
    { name: 'pistol', count: 1, category: 'weapons' as const, x: 1, y: 0, meta: { serial: 'B' } },
    { name: 'pistol', count: 1, category: 'weapons' as const, x: 2, y: 0, meta: { serial: 'C' } },
    { name: 'bread', count: 20, category: 'items' as const, x: 2, y: 0, meta: {} },
  ];
  const types: Record<string, string> = { weed: 'drugs', pistol: 'weapon', bread: 'consumable' };
  const r = planSeizure(slots, (n) => types[n], new Set(['drugs', 'weapon']), 0.9);
  assert.deepEqual(r.seized, [{ name: 'weed', count: 4 }], '15 × 30 % = 4 ; 3 armes × 30 % = 0 ; le pain n’est pas saisi ; ratio plafonné à 30 %');
  const weed = r.slots.filter((s) => s.name === 'weed').reduce((a, s) => a + s.count, 0);
  assert.equal(weed, 11);
  assert.equal(r.slots.filter((s) => s.name === 'pistol').length, 3);
  assert.equal(r.slots.find((s) => s.name === 'bread')?.count, 20);
});

test('descente : seuil, 48 h minimum entre deux descentes, chance', () => {
  const H = 3_600_000;
  assert.equal(raidRoll(799, 800, 100, null, 0, 0), false);
  assert.equal(raidRoll(800, 800, 100, null, 0, 0.5), true);
  assert.equal(raidRoll(900, 800, 100, 0, 47 * H, 0), false, 'moins de 48 h');
  assert.equal(raidRoll(900, 800, 100, 0, 49 * H, 0), true);
  assert.equal(raidRoll(900, 800, 100, 0, 49 * H, 0, 10 * H), true, 'un délai configuré plus court ne descend jamais sous 48 h');
  assert.equal(raidRoll(900, 800, 100, 0, 20 * H, 0, 10 * H), false);
  assert.equal(raidRoll(900, 800, 25, null, 0, 0.3), false);
  // Surveillance : décroissance de moitié en 72 h, paliers.
  const r = addHeat({ heat: 0, updatedAt: 0 }, 900, 0);
  assert.equal(currentHeat(r, 72 * H), 450);
  assert.equal(tierOf(850), 'raid');
  assert.equal(tierOf(450), 'investigation');
});

test('assaut de descente : vagues, timer, repoussée ou saisie', () => {
  const r = { durationMs: 120_000, wave2AtMs: 60_000 };
  const s = { startedAt: 0, wave2Spawned: false };
  assert.equal(assaultStep(s, 10_000, 6, r), 'continue');
  assert.equal(assaultStep(s, 60_000, 3, r), 'spawn_wave2', 'renforts à 1 min');
  assert.equal(assaultStep(s, 20_000, 0, r), 'spawn_wave2', 'vague 1 éliminée : renforts tout de suite');
  const w2 = { ...s, wave2Spawned: true };
  assert.equal(assaultStep(w2, 90_000, 2, r), 'continue');
  assert.equal(assaultStep(w2, 90_000, 0, r), 'repelled', 'tous éliminés → descente annulée');
  assert.equal(assaultStep(w2, 120_000, 1, r), 'seize', 'un policier debout à la fin → saisie');
  assert.equal(shouldPostpone(0), true);
  assert.equal(shouldPostpone(2), false);
});

test('paliers de surveillance : palier effectif, enquête, tirage avec délai', async () => {
  const { effectiveTier, investigationStart, rollWithCooldown, tierAtLeast } = await import('../../packages/domain/src/police/patrol.ts');
  const { DEFAULT_HEAT } = await import('../../packages/domain/src/police/heat.ts');
  assert.equal(effectiveTier(100, 450, DEFAULT_HEAT), 'investigation', 'le crew compte');
  assert.equal(effectiveTier(650, null, DEFAULT_HEAT), 'interception');
  assert.equal(tierAtLeast('raid', 'checks'), true);
  assert.equal(tierAtLeast('checks', 'interception'), false);
  assert.equal(investigationStart(0, 1, 'investigation', 1), 2, 'enquête : une étoile de plus au départ');
  assert.equal(investigationStart(0, 5, 'raid', 2), 5, 'plafond 5');
  assert.equal(investigationStart(1, 2, 'raid', 1), 2, 'seulement au premier signalement');
  assert.equal(investigationStart(0, 1, 'checks', 1), 1, 'palier insuffisant');
  assert.equal(rollWithCooldown(null, 0, 60_000, 100, 0.99), true);
  assert.equal(rollWithCooldown(0, 30_000, 60_000, 100, 0), false, 'délai');
  assert.equal(rollWithCooldown(0, 60_000, 60_000, 10, 0.5), false, 'tirage raté');
});

test('contrôle routier : s’arrêter, inspection, fuite', async () => {
  const { newStop, stopStep, searchFinds, DEFAULT_STOP } = await import('../../packages/domain/src/police/patrol.ts');
  let s = newStop(0);
  let r = stopStep(s, 1_000, 20, P);
  assert.equal(r.event, 'continue');
  r = stopStep(r.state, 2_000, 0.5, P); assert.equal(r.event, 'continue');
  r = stopStep(r.state, 4_000, 3, P); assert.equal(r.state.stillSince, null, 'repartir remet le compteur');
  r = stopStep(r.state, 5_000, 0.2, P);
  r = stopStep(r.state, 5_000 + DEFAULT_STOP.stillMs, 0.2, P);
  assert.equal(r.event, 'stopped');
  assert.equal(r.state.phase, 'inspection');
  const ins = r.state;
  assert.equal(stopStep(ins, 10_000, 0, { x: 10, y: 0 }).event, 'continue', 'bouger un peu est toléré');
  assert.equal(stopStep(ins, 10_000, 15, { x: 60, y: 0 }).event, 'fled', 'partir pendant l’inspection');
  assert.equal(stopStep(ins, 8_000 + DEFAULT_STOP.inspectMs, 0, P).event, 'done');
  s = newStop(0);
  assert.equal(stopStep(s, DEFAULT_STOP.pulloverMs, 25, P).event, 'fled', 'ne pas s’arrêter à temps');
  assert.equal(searchFinds(0, 100, 0), false);
  assert.equal(searchFinds(2, 50, 0.3), true);
  assert.equal(searchFinds(2, 50, 0.7), false);
});
