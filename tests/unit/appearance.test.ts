import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaultAppearance, validateAppearance } from '../../packages/domain/src/character/appearance.ts';

test('apparence par défaut valide (homme et femme)', () => {
  assert.equal(validateAppearance(defaultAppearance('m')).ok, true);
  assert.equal(validateAppearance(defaultAppearance('f')).ok, true);
});

test('apparence complète valide', () => {
  const a = {
    ...defaultAppearance('f'),
    face: Array.from({ length: 20 }, (_, i) => (i % 2 ? 0.4 : -0.7)),
    overlays: [{ id: 2, style: 5, opacity: 0.8, color: 3 }],
    clothes: [{ component: 11, drawable: 15, texture: 0 }, { component: 4, drawable: 2, texture: 1 }],
    props: [{ prop: 0, drawable: -1, texture: 0 }],
  };
  assert.deepEqual(validateAppearance(a), { ok: true, value: a });
});

test('modèle arbitraire refusé (pas de chargement de ped non freemode)', () => {
  assert.equal(validateAppearance({ ...defaultAppearance(), model: 'a_c_chimp' }).ok, false);
});

test('valeurs hors bornes refusées', () => {
  const base = defaultAppearance();
  assert.equal(validateAppearance({ ...base, heritage: { ...base.heritage, mother: 46 } }).ok, false);
  assert.equal(validateAppearance({ ...base, face: [2] }).ok, false);
  assert.equal(validateAppearance({ ...base, face: Array(21).fill(0) }).ok, false);
  assert.equal(validateAppearance({ ...base, clothes: [{ component: 12, drawable: 0, texture: 0 }] }).ok, false);
});

test('doublons et clés inattendues refusés', () => {
  const base = defaultAppearance();
  assert.equal(validateAppearance({ ...base, clothes: [{ component: 11, drawable: 1, texture: 0 }, { component: 11, drawable: 2, texture: 0 }] }).ok, false);
  assert.equal(validateAppearance({ ...base, admin: true }).ok, false);
});
