import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bucketOf, canBuy, customizationCost, interiorOf, mergeUpgrades, purchasePrice, resaleValue, stashWeightOf, validateCustomization, type PropertyDef } from '../../packages/domain/src/properties/properties.ts';
import { EMPTY_PROGRESS, canLaunch, canStart, canChooseApproach, recordSuccess, remainingPreps, heistsOfMission, normalizeHeist, readProgress, drawTarget, finaleModifiers, validateCuts, defaultCuts, finalePayout } from '../../packages/domain/src/missions/heists.ts';

const def: PropertyDef = { id: 'hideout-a', label: 'Planque', type: 'hideout', price: 100_000, entrance: { x: 0, y: 0, z: 0 }, interior: { x: 1, y: 1, z: 1 },
  exit: null, stashWeight: 100, crewAllowed: true, maxPerOwner: 1, enabled: true };

test('propriétés : achat, limites, revente, instance', () => {
  assert.equal(canBuy(def, 'PLAYER', [], 3), null);
  assert.equal(canBuy({ ...def, enabled: false }, 'PLAYER', [], 3), 'NOT_FOR_SALE');
  assert.equal(canBuy(undefined, 'PLAYER', [], 3), 'NOT_FOR_SALE');
  assert.equal(canBuy({ ...def, crewAllowed: false }, 'CREW', [], 3), 'CREW_NOT_ALLOWED');
  assert.equal(canBuy(def, 'PLAYER', [{ id: 1, catalogKey: 'hideout-a', ownerType: 'PLAYER', ownerId: 9 }], 3), 'ALREADY_OWNED');
  assert.equal(canBuy(def, 'PLAYER', [{ id: 1, catalogKey: 'x', ownerType: 'PLAYER', ownerId: 9 }], 1), 'LIMIT_REACHED');
  assert.equal(resaleValue(100_000, 50), 50_000);
  assert.equal(resaleValue(100_001, 50), 50_000);
  assert.equal(resaleValue(1000, 150), 1000);
  assert.notEqual(bucketOf(1), bucketOf(2));
});

// Ancien format (D-120) : préparations = identifiants, finale unique → approche « force », sans repérage.
const legacy = normalizeHeist({ id: 'h', label: 'H', description: '', preps: ['p1', 'p2'], finale: 'f', minPlayers: 2, cooldownMinutes: 60, enabled: true } as never);

test('braquage (format D-120 converti) : mise en place, préparations, finale, recharge', () => {
  let p = { ...EMPTY_PROGRESS, approach: 'aggressive' as const };
  assert.equal(canLaunch(legacy, p, 'p1', 1, 0), 'NOT_STARTED');
  assert.equal(canStart(legacy, p, 0), null);
  p = { ...p, started: true };
  assert.equal(canStart(legacy, p, 0), 'ALREADY_STARTED');
  assert.equal(canLaunch(legacy, p, 'f', 4, 0), 'PREPS_INCOMPLETE');
  assert.equal(canLaunch(legacy, p, 'zz', 4, 0), 'NOT_IN_HEIST');
  assert.equal(canLaunch(legacy, p, 'p1', 1, 0), null);
  p = recordSuccess(legacy, p, 'p1', 0, 0.5);
  assert.equal(canLaunch(legacy, p, 'p1', 1, 0), 'PREP_DONE');
  assert.deepEqual(remainingPreps(legacy, p), ['p2']);
  p = recordSuccess(legacy, p, 'p2', 0, 0.5);
  assert.equal(canLaunch(legacy, p, 'f', 1, 0), 'NOT_ENOUGH_PLAYERS');
  assert.equal(canLaunch(legacy, p, 'f', 2, 0), null);
  p = recordSuccess(legacy, p, 'f', 1000, 0.5);
  assert.deepEqual(p, { ...EMPTY_PROGRESS, cooldownUntil: 1000 + 3_600_000 });
  assert.equal(canLaunch(legacy, p, 'p1', 2, 2000), 'ON_COOLDOWN');
  assert.deepEqual(heistsOfMission([legacy], 'f').map((h) => h.id), ['h']);
  assert.deepEqual(readProgress(['p1']), { ...EMPTY_PROGRESS, started: true, scoped: true, prepsDone: ['p1'] });
});

const big = normalizeHeist({
  id: 'gc', label: 'GC', description: '', enabled: true, setupCost: 50_000, scope: 'scope', minPlayers: 2, leaderMinCut: 15, feesPercent: 10, eliteMinutes: 25, eliteBonus: 25_000, cooldownMinutes: 60,
  preps: [
    { missionId: 'badges', required: true, approach: 'all' }, { missionId: 'drill', required: true, approach: 'stealth' },
    { missionId: 'uniforms', required: true, approach: 'subterfuge' }, { missionId: 'jammer', required: false, approach: 'all', bonus: 'fewerEnemies', bonusValue: 35 },
    { missionId: 'bags', required: false, approach: 'all', bonus: 'moreLoot', bonusValue: 25 }, { missionId: 'vests', required: false, approach: 'aggressive', bonus: 'armour', bonusValue: 100 },
  ],
  approaches: [{ id: 'stealth', enabled: true, finale: 'f-stealth', description: '' }, { id: 'subterfuge', enabled: true, finale: 'f-sub', description: '' }, { id: 'aggressive', enabled: false, finale: 'f-agg', description: '' }],
  targets: [{ id: 'cash', label: 'Liquide', value: 400_000, weight: 3 }, { id: 'art', label: 'Art', value: 600_000, weight: 1 }],
} as never);

test('grand braquage : repérage, cible, approche, préparations par approche, bonus', () => {
  let p = { ...EMPTY_PROGRESS, started: true };
  assert.equal(canLaunch(big, p, 'badges', 2, 0), 'SCOPE_FIRST');
  assert.equal(canChooseApproach(big, p, 'stealth'), 'SCOPE_FIRST');
  assert.equal(canLaunch(big, p, 'scope', 1, 0), null);
  p = recordSuccess(big, p, 'scope', 0, 0.9);
  assert.equal(p.scoped, true);
  assert.equal(p.target, 'art', 'tirage pondéré : 0,9 tombe dans le dernier quart');
  assert.equal(drawTarget(big, 0.1), 'cash');
  assert.equal(canLaunch(big, p, 'scope', 1, 0), 'SCOPE_DONE');
  assert.equal(canChooseApproach(big, p, 'aggressive'), 'APPROACH_UNAVAILABLE');
  assert.equal(canLaunch(big, p, 'f-stealth', 2, 0), 'NO_APPROACH');
  p = { ...p, approach: 'stealth' };
  assert.deepEqual(remainingPreps(big, p), ['badges', 'drill']);
  assert.equal(canLaunch(big, p, 'uniforms', 2, 0), 'PREP_NOT_FOR_APPROACH');
  assert.equal(canLaunch(big, p, 'f-sub', 2, 0), 'APPROACH_UNAVAILABLE');
  for (const m of ['badges', 'drill', 'jammer', 'bags', 'vests']) p = recordSuccess(big, p, m, 0, 0);
  assert.equal(canLaunch(big, p, 'f-stealth', 2, 0), null);
  const mods = finaleModifiers(big, p);
  assert.equal(mods.enemyFactor, 0.65);
  assert.equal(mods.lootBonusPercent, 25);
  assert.equal(mods.armour, 0, 'gilets réservés à l’approche « force »');
});

test('grand braquage : parts, frais, élite, somme exacte', () => {
  assert.deepEqual(defaultCuts([1, 2, 3], 1, 15), { 2: 30, 3: 30, 1: 40 });
  assert.equal(validateCuts({ 1: 10, 2: 90 }, [1, 2], 1, 15), null, 'meneur sous le minimum');
  assert.equal(validateCuts({ 1: 50, 2: 45 }, [1, 2], 1, 15), null, 'total ≠ 100');
  assert.equal(validateCuts({ 1: 50, 2: 47, 3: 3 }, [1, 2], 1, 15), null, 'non-participant / pas multiple de 5');
  const cuts = validateCuts({ 1: 40, 2: 30, 3: 30 }, [1, 2, 3], 1, 15)!;
  const r = finalePayout(big, 600_000, 100_001, cuts, [1, 2, 3], 1, 20 * 60_000);
  assert.equal(r.gross, 700_001);
  assert.equal(r.fees, 70_000);
  assert.equal(r.elite, true);
  const sum = [...r.players.values()].reduce((a, b) => a + b, 0);
  assert.equal(sum, r.net + 3 * 25_000, 'net réparti à l’unité près + prime élite');
  assert.equal(r.players.get(2), Math.floor(r.net * 0.3) + 25_000);
  assert.equal(finalePayout(big, 600_000, 0, cuts, [1, 2, 3], 1, 26 * 60_000).elite, false);
});

test('personnalisation : styles, améliorations, prix, coffre, modification', () => {
  const d: PropertyDef = { ...def,
    styles: [{ id: 'base', label: 'Base', price: 0, interior: null }, { id: 'lux', label: 'Luxe', price: 50_000, interior: { x: 9, y: 9, z: 9 } }],
    upgrades: [{ id: 'safe', label: 'Coffre', price: 20_000, stashBonus: 100 }] };
  assert.deepEqual(validateCustomization(d, { style: null, upgrades: [] }), { ok: true, value: { style: 'base', upgrades: [] } });
  assert.deepEqual(validateCustomization(d, { style: 'gold', upgrades: [] }), { ok: false, error: 'UNKNOWN_STYLE' });
  assert.deepEqual(validateCustomization(d, { style: 'lux', upgrades: ['x'] }), { ok: false, error: 'UNKNOWN_UPGRADE' });
  const c = { style: 'lux', upgrades: ['safe'] };
  assert.equal(purchasePrice(d, c), 170_000);
  assert.deepEqual(interiorOf(d, c), { x: 9, y: 9, z: 9 });
  assert.deepEqual(interiorOf(d, { style: 'base', upgrades: [] }), def.interior);
  assert.equal(stashWeightOf(d, c), 200);
  assert.equal(customizationCost(d, { style: 'base', upgrades: [] }, c), 70_000);
  assert.equal(customizationCost(d, c, { style: 'base', upgrades: ['safe'] }), 0);
  assert.deepEqual(mergeUpgrades(c, { style: 'base', upgrades: [] }), { style: 'base', upgrades: ['safe'] });
  assert.deepEqual(validateCustomization({ ...def }, { style: 'x', upgrades: [] }), { ok: true, value: { style: null, upgrades: [] } });
});
