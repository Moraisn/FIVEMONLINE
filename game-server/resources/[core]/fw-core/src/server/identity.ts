// Identité serveur : les identifiants viennent exclusivement des natives serveur (jamais du client).
import { createHash } from 'node:crypto';
import { db } from './db.ts';
import { ulid } from '../../../../../../packages/domain/src/util/ulid.ts';

const KINDS = ['license2', 'license', 'fivem', 'discord', 'steam', 'xbl', 'live'] as const;

export interface ResolvedAccount {
  accountId: number;
  publicId: string;
  created: boolean;
}

export function readIdentifiers(src: string): Partial<Record<(typeof KINDS)[number], string>> {
  const out: Partial<Record<(typeof KINDS)[number], string>> = {};
  for (const k of KINDS) {
    const v = GetPlayerIdentifierByType(src, k);
    if (v) out[k] = v;
  }
  return out;
}

export function ipHash(src: string, salt: string): string | null {
  const ep = GetPlayerEndpoint(src);
  if (!ep) return null;
  const ip = ep.replace(/:\d+$/, '');
  return createHash('sha256').update(salt + ip).digest('hex');
}

/** Retrouve ou crée le compte. Clé primaire : license2, sinon license. */
export async function resolveAccount(ids: ReturnType<typeof readIdentifiers>): Promise<ResolvedAccount | { error: 'NO_LICENSE' | 'IDENTIFIER_CONFLICT' }> {
  const primary = ids.license2 ?? ids.license;
  if (!primary) return { error: 'NO_LICENSE' };

  let acc = await db.single<{ id: number; public_id: string }>('SELECT id, public_id FROM user_accounts WHERE primary_license = ?', [primary]);
  let created = false;
  if (!acc) {
    const publicId = ulid();
    const id = await db.insert('INSERT INTO user_accounts (public_id, primary_license) VALUES (?, ?)', [publicId, primary]);
    acc = { id, public_id: publicId };
    created = true;
  }

  // Liaison des identifiants secondaires ; un identifiant déjà lié à un AUTRE compte = conflit (support).
  for (const [kind, value] of Object.entries(ids)) {
    const owner = await db.scalar<number>('SELECT account_id FROM account_identifiers WHERE kind = ? AND value = ?', [kind, value]);
    if (owner == null) {
      await db.query('INSERT IGNORE INTO account_identifiers (account_id, kind, value) VALUES (?, ?, ?)', [acc.id, kind, value]);
    } else if (owner !== acc.id) {
      await db.query(
        "INSERT INTO audit_logs (actor_type, action, target_type, target_id, details) VALUES ('SYSTEM', 'identity.conflict', 'account', ?, ?)",
        [String(acc.id), JSON.stringify({ kind, otherAccount: owner })],
      );
      if (kind === 'license' || kind === 'license2') return { error: 'IDENTIFIER_CONFLICT' };
    } else {
      await db.query('UPDATE account_identifiers SET last_seen_at = UTC_TIMESTAMP(3) WHERE kind = ? AND value = ?', [kind, value]);
    }
  }
  return { accountId: acc.id, publicId: acc.public_id, created };
}

export async function activeBan(accountId: number): Promise<{ reason: string; expires_at: string | null } | null> {
  return db.single(
    "SELECT reason, expires_at FROM sanctions WHERE account_id = ? AND kind = 'ban' AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at > UTC_TIMESTAMP(3)) ORDER BY issued_at DESC LIMIT 1",
    [accountId],
  );
}
