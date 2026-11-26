// Dépôt SQL du registre : délègue l'atomicité à la procédure ledger_post (migration 0002).
// Même contrat que InMemoryLedger.post (packages/domain/src/ledger/ledger.ts).
import { db } from './db.ts';
import { fingerprint, validateRequest, type LedgerError, type TransactionRequest } from '../../../../../../packages/domain/src/ledger/ledger.ts';
import { ulid } from '../../../../../../packages/domain/src/util/ulid.ts';

export type PostResult = { ok: true; txId: string; replayed: boolean } | { ok: false; error: LedgerError | 'DB_ERROR'; detail?: string };

const KNOWN: ReadonlySet<string> = new Set(['UNBALANCED', 'INVALID_REQUEST', 'UNKNOWN_ACCOUNT', 'ACCOUNT_FROZEN', 'INSUFFICIENT_FUNDS', 'IDEMPOTENCY_CONFLICT']);

export async function post(req: TransactionRequest): Promise<PostResult> {
  const invalid = validateRequest(req);
  if (invalid) return { ok: false, error: invalid };
  const postings = JSON.stringify(req.postings.map((p) => ({ a: p.accountId, v: p.amount })));
  try {
    const rows = await db.query<{ status: string; tx_id: string }[]>(
      'CALL ledger_post(?, ?, ?, ?, ?, ?, ?, ?)',
      [ulid(), req.idempotencyKey, fingerprint(req), req.reason, req.origin, req.actorCharacterId ?? null, postings, JSON.stringify(req.metadata ?? {})],
    );
    // CALL renvoie un tableau de jeux de résultats ; le premier contient la ligne de statut.
    const first: any = Array.isArray(rows[0]) ? (rows[0] as any)[0] : rows[0];
    return { ok: true, txId: first.tx_id, replayed: first.status === 'REPLAYED' };
  } catch (e: any) {
    const msg = String(e?.sqlMessage ?? e?.message ?? e);
    for (const k of KNOWN) if (msg.includes(k)) return { ok: false, error: k as LedgerError };
    if (msg.includes('Duplicate entry') && msg.includes('idempotency_key')) {
      // Course entre deux appels avec la même clé : l'autre a gagné → rejeu.
      const tx = await db.single<{ id: string; fingerprint: string }>('SELECT id, fingerprint FROM ledger_transactions WHERE idempotency_key = ?', [req.idempotencyKey]);
      if (tx && tx.fingerprint === fingerprint(req)) return { ok: true, txId: tx.id, replayed: true };
      return { ok: false, error: 'IDEMPOTENCY_CONFLICT' };
    }
    return { ok: false, error: 'DB_ERROR', detail: msg.slice(0, 200) };
  }
}

export async function ensureAccount(ownerType: 'PLAYER' | 'CREW', ownerId: number, kind: string): Promise<number> {
  await db.query('INSERT IGNORE INTO ledger_accounts (owner_type, owner_id, kind) VALUES (?, ?, ?)', [ownerType, ownerId, kind]);
  const id = await db.scalar<number>('SELECT id FROM ledger_accounts WHERE owner_type = ? AND owner_id = ? AND kind = ?', [ownerType, ownerId, kind]);
  if (id == null) throw new Error('ledger account creation failed');
  return id;
}

export async function systemAccount(kind: 'MINT' | 'SINK' | 'NPC_MARKET'): Promise<number> {
  const id = await db.scalar<number>("SELECT id FROM ledger_accounts WHERE owner_type = 'SYSTEM' AND owner_id = 0 AND kind = ?", [kind]);
  if (id == null) throw new Error(`missing system account ${kind}`);
  return id;
}

export async function balance(accountId: number): Promise<number> {
  return Number((await db.scalar('SELECT balance FROM ledger_accounts WHERE id = ?', [accountId])) ?? 0);
}
