import { test } from 'node:test';
import assert from 'node:assert/strict';
import { medicalFee, nearestHospital, respawnRemaining, splitPayment } from '../../packages/domain/src/character/death.ts';

const rules = { feeBase: 500, feeCashPercent: 10, feeCap: 5000 };

test('frais médicaux : base + % du liquide, plafond, entiers', () => {
  assert.equal(medicalFee(0, rules), 500);
  assert.equal(medicalFee(1234, rules), 623);
  assert.equal(medicalFee(1_000_000, rules), 5000);
  assert.equal(medicalFee(-50, rules), 500);
});

test('paiement : liquide puis banque, jamais négatif', () => {
  assert.deepEqual(splitPayment(600, 400, 1000), { cash: 400, bank: 200, unpaid: 0 });
  assert.deepEqual(splitPayment(600, 100, 50), { cash: 100, bank: 50, unpaid: 450 });
  assert.deepEqual(splitPayment(600, 1000, 0), { cash: 600, bank: 0, unpaid: 0 });
});

test('hôpital le plus proche et délai', () => {
  const list = [{ id: 'a', label: 'A', position: { x: 0, y: 0, z: 0 } }, { id: 'b', label: 'B', position: { x: 100, y: 0, z: 0 } }];
  assert.equal(nearestHospital({ x: 80, y: 0, z: 0 }, list)?.id, 'b');
  assert.equal(nearestHospital({ x: 0, y: 0, z: 0 }, []), null);
  assert.equal(respawnRemaining(1000, 1000, 30), 30);
  assert.equal(respawnRemaining(1000, 25_500, 30), 6);
  assert.equal(respawnRemaining(1000, 99_000, 30), 0);
});
