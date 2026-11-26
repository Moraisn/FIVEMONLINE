import { test } from 'node:test';
import assert from 'node:assert/strict';
import { KeyedMutex } from '../../packages/domain/src/util/keyed-mutex.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

test('même clé : exécution strictement séquentielle (plafond journalier non contournable)', async () => {
  const m = new KeyedMutex();
  let spent = 0;
  const limit = 1000;
  // Deux retraits de 800 lancés simultanément : contrôle + écriture séparés par une attente (SQL simulé).
  const withdraw = (amount: number) => m.run('crew:1', async () => {
    const current = spent;
    await sleep(10);
    if (current + amount > limit) return false;
    spent = current + amount;
    return true;
  });
  const results = await Promise.all([withdraw(800), withdraw(800)]);
  assert.deepEqual(results.sort(), [false, true]);
  assert.equal(spent, 800);
});

test('clés différentes : exécution parallèle', async () => {
  const m = new KeyedMutex();
  const order: string[] = [];
  await Promise.all([
    m.run('a', async () => { await sleep(20); order.push('a'); }),
    m.run('b', async () => { order.push('b'); }),
  ]);
  assert.deepEqual(order, ['b', 'a']);
});

test('une erreur libère le verrou et nettoie la clé', async () => {
  const m = new KeyedMutex();
  await assert.rejects(m.run('k', () => { throw new Error('boom'); }));
  assert.equal(await m.run('k', () => 42), 42);
  assert.equal(m.size, 0);
});
