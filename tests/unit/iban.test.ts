import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ibanOf, parseIban } from '../../packages/domain/src/bank/iban.ts';

test('IBAN : aller-retour, clé de contrôle, saisie tolérante', () => {
  for (const id of [1, 42, 1234567, 9_999_999]) assert.equal(parseIban(ibanOf(id)), id);
  assert.equal(ibanOf(42), 'LS0000042' + ibanOf(42).slice(9));
  assert.equal(parseIban(' ls 0000042 ' + ibanOf(42).slice(9)), 42);
  const bad = ibanOf(42).slice(0, 9) + (ibanOf(42).slice(9) === '00' ? '01' : '00');
  assert.equal(parseIban(bad), null);
  assert.equal(parseIban('LS000004'), null);
  assert.equal(parseIban('FR0000042' + ibanOf(42).slice(9)), null);
  assert.throws(() => ibanOf(0));
});
