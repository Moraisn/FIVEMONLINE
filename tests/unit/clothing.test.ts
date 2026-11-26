import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaultAppearance, validateAppearance } from '../../packages/domain/src/character/appearance.ts';
import { outfitOf, partsOf, takeOff, wear } from '../../packages/domain/src/inventory/clothing.ts';

test('porter puis retirer : pièce posée, puis pièce nue du modèle', () => {
  const a = defaultAppearance('m');
  const worn = wear(a, [{ kind: 'component', id: 11, drawable: 42, texture: 3 }, { kind: 'prop', id: 0, drawable: 5, texture: 1 }]);
  assert.deepEqual(worn.clothes, [{ component: 11, drawable: 42, texture: 3 }]);
  assert.deepEqual(worn.props, [{ prop: 0, drawable: 5, texture: 1 }]);
  assert.ok(validateAppearance(worn).ok);
  const off = takeOff(worn, [{ kind: 'component', id: 11, drawable: 42, texture: 3 }, { kind: 'prop', id: 0, drawable: 5, texture: 1 }]);
  assert.deepEqual(off.clothes, [{ component: 11, drawable: 15, texture: 0 }]);
  assert.deepEqual(off.props, [{ prop: 0, drawable: -1, texture: 0 }]);
  assert.equal(takeOff(defaultAppearance('f'), [{ kind: 'component', id: 4, drawable: 1, texture: 0 }]).clothes[0].drawable, 15);
  assert.equal(a.clothes.length, 0, 'apparence d’origine inchangée');
});

test('tenue : toutes les pièces sauf cheveux', () => {
  const a = wear({ ...defaultAppearance('m'), clothes: [{ component: 2, drawable: 4, texture: 0 }] }, [{ kind: 'component', id: 4, drawable: 10, texture: 0 }]);
  assert.deepEqual(outfitOf(a), [{ kind: 'component', id: 4, drawable: 10, texture: 0 }]);
});

test('méta : pièces refusées si hors bornes ou cheveux', () => {
  assert.ok(partsOf({ parts: [{ kind: 'component', id: 11, drawable: 1, texture: 0 }] }));
  assert.equal(partsOf({ parts: [{ kind: 'component', id: 2, drawable: 1, texture: 0 }] }), null);
  assert.equal(partsOf({ parts: [{ kind: 'prop', id: 0, drawable: 1, texture: 99 }] }), null);
  assert.equal(partsOf({}), null);
});
