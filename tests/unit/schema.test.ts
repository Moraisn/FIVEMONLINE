import { test } from 'node:test';
import assert from 'node:assert/strict';
import { obj, str, int, bool, optional, literal, array, json, money, requestId } from '../../packages/domain/src/security/schema.ts';

const Transfer = obj({ requestId: requestId(), amount: money(), note: optional(str({ max: 40 })), mode: literal('bank', 'cash') });

test('charge valide acceptée et typée', () => {
  const r = Transfer.parse({ requestId: 'abc-12345', amount: 500, mode: 'bank' });
  assert.deepEqual(r, { ok: true, value: { requestId: 'abc-12345', amount: 500, mode: 'bank' } });
});

test('clé inattendue refusée (injection de champ)', () => {
  const r = Transfer.parse({ requestId: 'abc-12345', amount: 500, mode: 'bank', isAdmin: true });
  assert.equal(r.ok, false);
  assert.match(!r.ok ? r.error : '', /unexpected key "isAdmin"/);
});

test('montants : flottant, négatif, zéro, chaîne refusés', () => {
  for (const amount of [1.5, -10, 0, '500', Number.NaN, Infinity]) {
    assert.equal(Transfer.parse({ requestId: 'abc-12345', amount, mode: 'bank' }).ok, false, String(amount));
  }
});

test('requestId : format strict', () => {
  assert.equal(requestId().parse('short').ok, false);
  assert.equal(requestId().parse("x'; DROP TABLE--").ok, false);
});

test('chaînes : bornes et trim', () => {
  assert.deepEqual(str({ min: 2, max: 5, trim: true }).parse('  ab '), { ok: true, value: 'ab' });
  assert.equal(str({ max: 3 }).parse('abcd').ok, false);
});

test('tableaux et objets JSON bornés', () => {
  assert.equal(array(int({ min: 0, max: 9 }), { max: 2 }).parse([1, 2, 3]).ok, false);
  assert.equal(json({ maxBytes: 20 }).parse({ a: 'x'.repeat(50) }).ok, false);
  assert.equal(json({ maxBytes: 100 }).parse([1]).ok, false);
  assert.equal(bool().parse('true').ok, false);
});

test('chemin d\'erreur lisible', () => {
  const S = obj({ inner: obj({ n: int({ min: 0, max: 1 }) }) });
  const r = S.parse({ inner: { n: 5 } });
  assert.match(!r.ok ? r.error : '', /^inner\.n:/);
});
