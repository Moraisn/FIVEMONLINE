// Vérification et classification des webhooks Tebex.
// Spécification : https://docs.tebex.io/developers/webhooks/overview (lue le 2026-11-26)
//   X-Signature = hex(HMAC_SHA256(key = secret, data = hex(SHA256(raw body))))
//   IP sources : 18.209.80.3, 54.87.231.232 (à revérifier périodiquement — configurable)
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

export const TEBEX_WEBHOOK_IPS: readonly string[] = ['18.209.80.3', '54.87.231.232'];

export function computeSignature(rawBody: string | Uint8Array, secret: string): string {
  const bodyHash = createHash('sha256').update(rawBody).digest('hex');
  return createHmac('sha256', secret).update(bodyHash).digest('hex');
}

export function verifySignature(rawBody: string | Uint8Array, header: string | undefined, secret: string): boolean {
  if (!header || !secret) return false;
  const expected = Buffer.from(computeSignature(rawBody, secret), 'hex');
  let given: Buffer;
  try {
    given = Buffer.from(header.trim(), 'hex');
  } catch {
    return false;
  }
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export function isAllowedSource(ip: string | undefined, allow: readonly string[] = TEBEX_WEBHOOK_IPS): boolean {
  if (!ip) return false;
  const normalized = ip.startsWith('::ffff:') ? ip.slice(7) : ip;
  return allow.includes(normalized);
}

export type WebhookAction =
  | { kind: 'validate'; responseBody: { id: string } }
  | { kind: 'grant'; transactionId: string }
  | { kind: 'revoke'; transactionId: string; cause: 'refund' | 'dispute_lost' | 'subscription_ended' }
  | { kind: 'hold'; transactionId: string; cause: 'dispute_opened' }
  | { kind: 'release_hold'; transactionId: string }
  | { kind: 'renew'; transactionId: string }
  | { kind: 'record_only'; type: string }
  | { kind: 'reject'; reason: string };

interface Envelope {
  id?: unknown;
  type?: unknown;
  subject?: { transaction_id?: unknown; last_payment?: { transaction_id?: unknown }; initial_payment?: { transaction_id?: unknown } } | null;
}

function txIdOf(e: Envelope): string | null {
  const s = e.subject ?? {};
  const t = s.transaction_id ?? s.last_payment?.transaction_id ?? s.initial_payment?.transaction_id;
  return typeof t === 'string' && t.length > 0 ? t : null;
}

/**
 * Traduit un webhook (déjà authentifié) en action métier.
 * L'idempotence est assurée en aval : `commerce_webhook_events.webhook_id` et `entitlements.uq_grant`.
 */
export function classify(payload: unknown): WebhookAction {
  if (!payload || typeof payload !== 'object') return { kind: 'reject', reason: 'not_an_object' };
  const e = payload as Envelope;
  if (typeof e.id !== 'string' || typeof e.type !== 'string') return { kind: 'reject', reason: 'missing_id_or_type' };
  if (e.type === 'validation.webhook') return { kind: 'validate', responseBody: { id: e.id } };
  const tx = txIdOf(e);
  switch (e.type) {
    case 'payment.completed':
    case 'recurring-payment.started':
      return tx ? { kind: 'grant', transactionId: tx } : { kind: 'reject', reason: 'missing_transaction' };
    case 'recurring-payment.renewed':
      return tx ? { kind: 'renew', transactionId: tx } : { kind: 'reject', reason: 'missing_transaction' };
    case 'payment.refunded':
      return tx ? { kind: 'revoke', transactionId: tx, cause: 'refund' } : { kind: 'reject', reason: 'missing_transaction' };
    case 'payment.dispute.lost':
      return tx ? { kind: 'revoke', transactionId: tx, cause: 'dispute_lost' } : { kind: 'reject', reason: 'missing_transaction' };
    case 'recurring-payment.ended':
      return tx ? { kind: 'revoke', transactionId: tx, cause: 'subscription_ended' } : { kind: 'reject', reason: 'missing_transaction' };
    case 'payment.dispute.opened':
      return tx ? { kind: 'hold', transactionId: tx, cause: 'dispute_opened' } : { kind: 'reject', reason: 'missing_transaction' };
    case 'payment.dispute.won':
      return tx ? { kind: 'release_hold', transactionId: tx } : { kind: 'reject', reason: 'missing_transaction' };
    default:
      // payment.declined, payment.dispute.closed, recurring-payment.cancellation.* : journalisés seulement
      return { kind: 'record_only', type: e.type };
  }
}
