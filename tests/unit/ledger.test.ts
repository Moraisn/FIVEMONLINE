import { test } from 'node:test';
import assert from 'node:assert/strict';
import { InMemoryLedger, validateRequest, lockOrder } from '../../packages/domain/src/ledger/ledger.ts';

function setup() {
  const L = new InMemoryLedger({ now: () => 1_000 });
  const alice = L.openAccount('PLAYER', 1, 'bank');
  const bob = L.openAccount('PLAYER', 2, 'bank');
  const crew = L.openAccount('CREW', 10, 'bank');
  return { L, alice, bob, crew };
}

test('mint crée de l\'argent traçable, somme globale toujours nulle', () => {
  const { L, alice } = setup();
  assert.ok(L.mint(alice.id, 50_000, 'mission.reward', 'reward:m1:char1').ok);
  assert.equal(L.balance(alice.id), 50_000);
  const m = L.metrics();
  assert.equal(m.created, 50_000);
  assert.equal(m.circulating, 50_000);
  assert.equal(m.totalOfAllBalances, 0);
});

test('transfert refusé si fonds insuffisants, aucun solde modifié', () => {
  const { L, alice, bob } = setup();
  L.mint(alice.id, 100, 'seed', 'seed:alice:0001');
  const r = L.transfer(alice.id, bob.id, 101, 'p2p', 'p2p:alice:bob:1');
  assert.deepEqual(r, { ok: false, error: 'INSUFFICIENT_FUNDS', detail: String(alice.id) });
  assert.equal(L.balance(alice.id), 100);
  assert.equal(L.balance(bob.id), 0);
});

test('idempotence : la même récompense rejouée n\'est créditée qu\'une fois', () => {
  const { L, alice } = setup();
  const a = L.mint(alice.id, 25_000, 'mission.reward', 'reward:inst42:char1');
  const b = L.mint(alice.id, 25_000, 'mission.reward', 'reward:inst42:char1');
  assert.ok(a.ok && b.ok);
  assert.equal(b.ok && b.tx.replayed, true);
  assert.equal(L.balance(alice.id), 25_000);
});

test('idempotence : clé réutilisée avec un contenu différent → conflit', () => {
  const { L, alice } = setup();
  L.mint(alice.id, 10, 'mission.reward', 'reward:x:1:abcd');
  const r = L.mint(alice.id, 99_999, 'mission.reward', 'reward:x:1:abcd');
  assert.equal(r.ok, false);
  assert.equal(!r.ok && r.error, 'IDEMPOTENCY_CONFLICT');
  assert.equal(L.balance(alice.id), 10);
});

test('deux retraits simultanés sur la banque du crew : un seul passe', () => {
  const { L, alice, bob, crew } = setup();
  L.mint(crew.id, 1_000, 'seed', 'seed:crew:0001');
  // Les deux demandes arrivent « en même temps » ; le dépôt sérialise (en SQL : FOR UPDATE).
  const results = [
    L.transfer(crew.id, alice.id, 800, 'crew.withdraw', 'wd:crew10:req-a'),
    L.transfer(crew.id, bob.id, 800, 'crew.withdraw', 'wd:crew10:req-b'),
  ];
  assert.equal(results.filter((r) => r.ok).length, 1);
  assert.equal(L.balance(crew.id), 200);
  assert.equal(L.metrics().totalOfAllBalances, 0);
});

test('achat collectif : débit du crew vers le puits, destruction comptabilisée', () => {
  const { L, crew } = setup();
  L.mint(crew.id, 400_000, 'seed', 'seed:crew:0002');
  const r = L.burn(crew.id, 350_000, 'business.purchase', 'buy:lab_alpha:crew10');
  assert.ok(r.ok);
  assert.equal(L.balance(crew.id), 50_000);
  assert.equal(L.metrics().destroyed, 350_000);
  assert.equal(L.metrics().circulating, 50_000);
});

test('compte gelé : aucune écriture possible', () => {
  const { L, alice } = setup();
  L.setFrozen(alice.id, true);
  const r = L.mint(alice.id, 1, 'seed', 'seed:frozen:0001');
  assert.equal(!r.ok && r.error, 'ACCOUNT_FROZEN');
});

test('validation : transaction déséquilibrée, montants flottants, compte dupliqué', () => {
  const base = { idempotencyKey: 'k-12345678', reason: 'x', origin: 'test' };
  assert.equal(validateRequest({ ...base, postings: [{ accountId: 1, amount: -10 }, { accountId: 2, amount: 9 }] }), 'UNBALANCED');
  assert.equal(validateRequest({ ...base, postings: [{ accountId: 1, amount: -0.5 }, { accountId: 2, amount: 0.5 }] }), 'NON_INTEGER_AMOUNT');
  assert.equal(validateRequest({ ...base, postings: [{ accountId: 1, amount: -1 }, { accountId: 1, amount: 1 }] }), 'INVALID_REQUEST');
  assert.equal(validateRequest({ ...base, postings: [{ accountId: 1, amount: -1 }] }), 'INVALID_REQUEST');
});

test('ordre de verrouillage canonique', () => {
  assert.deepEqual(lockOrder([{ accountId: 9, amount: 1 }, { accountId: 3, amount: -1 }]), [3, 9]);
});
