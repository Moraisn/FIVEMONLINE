import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_PROPS, insuranceFee, isWrecked, quote, readProps, repairCost, validateRequested, type CustomsPrices } from '../../packages/domain/src/vehicles/customs.ts';

const P: CustomsPrices = { performancePercent: 5, performanceMin: 2000, bodyBase: 500, bodyStep: 250, turboPercent: 10, turboMin: 5000, xenon: 1500, paint: 400, tint: 300, repairPerPoint: 2, repairMin: 200 };

test('LSC : devis = différences seulement, d’origine gratuit, perfs proportionnelles au prix', () => {
  const cur = readProps({ mods: { engine: 0, spoiler: 2 }, colors: { primary: 1, secondary: 1, pearl: 0, wheel: 0 } });
  const w = validateRequested({ mods: { engine: 2, spoiler: -1, wheels: 0 }, turbo: true, colors: { primary: 27, secondary: 1, pearl: 0, wheel: 0 } });
  assert.ok(w.ok);
  const q = quote(cur, w.value, 100_000, P);
  // moteur niveau 3 : 5 000 × 3 ; jantes rang 0 : 500 ; turbo 10 000 ; couleur principale 400 ; aileron retiré : 0
  assert.equal(q.cost, 15_000 + 500 + 10_000 + 400);
  assert.equal(q.next.mods.spoiler, undefined);
  assert.equal(quote(cur, { ...w.value }, 100_000, P).cost, q.cost, 'devis déterministe');
  const same = validateRequested({ mods: { engine: 0, spoiler: 2 }, colors: { primary: 1, secondary: 1, pearl: 0, wheel: 0 } });
  assert.ok(same.ok);
  assert.equal(quote(cur, same.value, 100_000, P).cost, 0);
});

test('LSC : refus des slots inconnus et valeurs hors bornes, lecture tolérante', () => {
  assert.deepEqual(validateRequested({ mods: { nitro: 1 } }), { ok: false, error: 'UNKNOWN_MOD' });
  assert.equal(validateRequested({ mods: { engine: 999 } }).ok, false);
  assert.equal(validateRequested({ tint: 9 }).ok, false);
  assert.equal(validateRequested({ colors: { primary: 1.5, secondary: 0, pearl: 0, wheel: 0 } }).ok, false);
  assert.deepEqual(readProps({ purchaseKey: 'x' }), DEFAULT_PROPS);
  assert.deepEqual(readProps({ mods: { engine: 'a', nitro: 3 } }).mods, {});
});

test('Réparation et assurance', () => {
  assert.equal(repairCost(null, P), 0);
  assert.equal(repairCost({ engine: 1000, body: 995, tank: 1000 }, P), 0);
  assert.equal(repairCost({ engine: 600, body: 500, tank: 1000 }, P), 1800);
  assert.equal(repairCost({ engine: -4000, body: 0, tank: -999 }, P), 6000, 'bornée à 0 par composant');
  assert.ok(isWrecked({ engine: -4000, body: 0, tank: 1000 }));
  assert.ok(!isWrecked({ engine: 100, body: 0, tank: 1000 }));
  const r = { claimPercent: 5, claimMin: 1000, claimMax: 25_000 };
  assert.equal(insuranceFee(8000, r), 1000);
  assert.equal(insuranceFee(100_000, r), 5000);
  assert.equal(insuranceFee(2_000_000, r), 25_000);
});
