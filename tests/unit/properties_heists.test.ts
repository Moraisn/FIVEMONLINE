import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bucketOf, canBuy, customizationCost, interiorOf, mergeUpgrades, purchasePrice, resaleValue, stashWeightOf, validateCustomization, type PropertyDef } from '../../packages/domain/src/properties/properties.ts';
import { EMPTY_PROGRESS, canLaunch, recordSuccess, remainingPreps, heistsOfMission, type HeistDef } from '../../packages/domain/src/missions/heists.ts';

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

const heist: HeistDef = { id: 'h', label: 'H', description: '', preps: ['p1', 'p2'], finale: 'f', minPlayers: 2, cooldownMinutes: 60, enabled: true };

test('braquage : préparations, finale, recharge', () => {
  let p = EMPTY_PROGRESS;
  assert.equal(canLaunch(heist, p, 'f', 4, 0), 'PREPS_INCOMPLETE');
  assert.equal(canLaunch(heist, p, 'zz', 4, 0), 'NOT_IN_HEIST');
  assert.equal(canLaunch(heist, p, 'p1', 1, 0), null);
  p = recordSuccess(heist, p, 'p1', 0);
  assert.equal(canLaunch(heist, p, 'p1', 1, 0), 'PREP_DONE');
  assert.deepEqual(remainingPreps(heist, p), ['p2']);
  p = recordSuccess(heist, p, 'p2', 0);
  assert.equal(canLaunch(heist, p, 'f', 1, 0), 'NOT_ENOUGH_PLAYERS');
  assert.equal(canLaunch(heist, p, 'f', 2, 0), null);
  p = recordSuccess(heist, p, 'f', 1000);
  assert.deepEqual(p, { prepsDone: [], cooldownUntil: 1000 + 3_600_000 });
  assert.equal(canLaunch(heist, p, 'p1', 2, 2000), 'ON_COOLDOWN');
  assert.equal(canLaunch({ ...heist, enabled: false }, EMPTY_PROGRESS, 'p1', 2, 0), 'HEIST_DISABLED');
  assert.deepEqual(heistsOfMission([heist], 'f').map((h) => h.id), ['h']);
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
