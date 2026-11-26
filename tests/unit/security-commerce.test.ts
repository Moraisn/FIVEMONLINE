import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, createHmac } from 'node:crypto';
import { RateLimiter } from '../../packages/domain/src/security/rate-limit.ts';
import { computeSignature, verifySignature, isAllowedSource, classify } from '../../services/commerce/src/tebex-webhook.ts';

test('rate limit : rafale puis recharge', () => {
  const rl = new RateLimiter({ 'bank.transfer': { capacity: 3, refillPerSec: 1 } });
  assert.deepEqual([0, 0, 0, 0].map(() => rl.take(7, 'bank.transfer', 0)), [true, true, true, false]);
  assert.equal(rl.take(7, 'bank.transfer', 1000), true);
  assert.equal(rl.take(7, 'bank.transfer', 1000), false);
  assert.equal(rl.take(8, 'bank.transfer', 1000), true); // autre joueur indépendant
});

const SECRET = 'test-webhook-secret';
const BODY = JSON.stringify({ id: 'wh-1', type: 'payment.completed', date: '2026-11-26T00:00:00Z', subject: { transaction_id: 'tbx-123' } });

test('signature Tebex : HMAC_SHA256(secret, hex(SHA256(body)))', () => {
  const expected = createHmac('sha256', SECRET).update(createHash('sha256').update(BODY).digest('hex')).digest('hex');
  assert.equal(computeSignature(BODY, SECRET), expected);
  assert.equal(verifySignature(BODY, expected, SECRET), true);
});

test('signature Tebex : corps modifié, mauvaise clé, en-tête absent → refus', () => {
  const sig = computeSignature(BODY, SECRET);
  assert.equal(verifySignature(BODY.replace('tbx-123', 'tbx-999'), sig, SECRET), false);
  assert.equal(verifySignature(BODY, computeSignature(BODY, 'other'), SECRET), false);
  assert.equal(verifySignature(BODY, undefined, SECRET), false);
  assert.equal(verifySignature(BODY, 'zz', SECRET), false);
});

test('IP sources', () => {
  assert.equal(isAllowedSource('18.209.80.3'), true);
  assert.equal(isAllowedSource('::ffff:54.87.231.232'), true);
  assert.equal(isAllowedSource('1.2.3.4'), false);
});

test('classification des webhooks', () => {
  assert.deepEqual(classify({ id: 'v1', type: 'validation.webhook' }), { kind: 'validate', responseBody: { id: 'v1' } });
  assert.deepEqual(classify(JSON.parse(BODY)), { kind: 'grant', transactionId: 'tbx-123' });
  assert.equal(classify({ id: 'a', type: 'payment.refunded', subject: { transaction_id: 't' } }).kind, 'revoke');
  assert.equal(classify({ id: 'a', type: 'recurring-payment.ended', subject: { last_payment: { transaction_id: 't' } } }).kind, 'revoke');
  assert.equal(classify({ id: 'a', type: 'payment.dispute.opened', subject: { transaction_id: 't' } }).kind, 'hold');
  assert.equal(classify({ id: 'a', type: 'payment.declined', subject: {} }).kind, 'record_only');
  assert.equal(classify({ type: 'payment.completed' }).kind, 'reject');
});
