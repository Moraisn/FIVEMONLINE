// Dépôt SQL du registre : délègue l'atomicité à la procédure ledger_post (migration 0002).
// Même contrat que InMemoryLedger.post (packages/domain/src/ledger/ledger.ts).
import { db, isDuplicate, sqlTime } from '../core/db.ts';
import { publish } from '../core/bus.ts';
import { fingerprint, validateRequest, type LedgerError, type OwnerType, type TransactionRequest } from '@domain/ledger/ledger.ts';
import { ulid } from '@domain/util/ulid.ts';

export type PostResult = { ok: true; txId: string; replayed: boolean } | { ok: false; error: LedgerError | 'DB_ERROR'; detail?: string };

const KNOWN: readonly LedgerError[] = ['UNBALANCED', 'INVALID_REQUEST', 'UNKNOWN_ACCOUNT', 'ACCOUNT_FROZEN', 'INSUFFICIENT_FUNDS', 'IDEMPOTENCY_CONFLICT'];

export async function post(req: TransactionRequest): Promise<PostResult> {
  const invalid = validateRequest(req);
  if (invalid) return { ok: false, error: invalid };
  const postings = JSON.stringify(req.postings.map((p) => ({ a: p.accountId, v: p.amount })));
  try {
    const rows = await db.query('CALL ledger_post(?, ?, ?, ?, ?, ?, ?, ?)', [
      ulid(), req.idempotencyKey, fingerprint(req), req.reason, req.origin,
      req.actorCharacterId ?? null, postings, JSON.stringify(req.metadata ?? {}),
    ]);
    // CALL renvoie un tableau de jeux de résultats ; le premier contient la ligne de statut.
    const first: any = Array.isArray(rows[0]) ? (rows[0] as any)[0] : rows[0];
    const result = { ok: true as const, txId: String(first.tx_id), replayed: first.status === 'REPLAYED' };
    publish('ledger:posted', { txId: result.txId, reason: req.reason, replayed: result.replayed, accounts: req.postings.map((p) => p.accountId) });
    return result;
  } catch (e: any) {
    const msg = String(e?.sqlMessage ?? e?.message ?? e);
    for (const k of KNOWN) if (msg.includes(k)) return { ok: false, error: k };
    if (isDuplicate(e, 'idempotency_key')) {
      // Course entre deux appels avec la même clé : l'autre a gagné → rejeu.
      const tx = await db.single<{ id: string; fingerprint: string }>('SELECT id, fingerprint FROM ledger_transactions WHERE idempotency_key = ?', [req.idempotencyKey]);
      if (tx && tx.fingerprint === fingerprint(req)) return { ok: true, txId: tx.id, replayed: true };
      return { ok: false, error: 'IDEMPOTENCY_CONFLICT' };
    }
    return { ok: false, error: 'DB_ERROR', detail: msg.slice(0, 200) };
  }
}

export async function ensureAccount(ownerType: Exclude<OwnerType, 'SYSTEM'>, ownerId: number, kind: string): Promise<number> {
  const existing = await findAccount(ownerType, ownerId, kind);
  if (existing !== null) return existing;
  await db.query('INSERT IGNORE INTO ledger_accounts (owner_type, owner_id, kind) VALUES (?, ?, ?)', [ownerType, ownerId, kind]);
  const id = await findAccount(ownerType, ownerId, kind);
  if (id === null) throw new Error('ledger account creation failed');
  return id;
}

export async function findAccount(ownerType: OwnerType, ownerId: number, kind: string): Promise<number | null> {
  const id = await db.scalar<number>('SELECT id FROM ledger_accounts WHERE owner_type = ? AND owner_id = ? AND kind = ?', [ownerType, ownerId, kind]);
  return id == null ? null : Number(id);
}

const systemCache = new Map<string, number>();
export async function systemAccount(kind: 'MINT' | 'SINK' | 'NPC_MARKET'): Promise<number> {
  const cached = systemCache.get(kind);
  if (cached !== undefined) return cached;
  const id = await findAccount('SYSTEM', 0, kind);
  if (id === null) throw new Error(`missing system account ${kind}`);
  systemCache.set(kind, id);
  return id;
}

export async function balance(accountId: number): Promise<number> {
  return Number((await db.scalar('SELECT balance FROM ledger_accounts WHERE id = ?', [accountId])) ?? 0);
}

/** Montant total débité d'un compte par un acteur depuis `sinceMs` (plafonds journaliers de crew). */
export async function debitedByActorSince(accountId: number, actorCharacterId: number, sinceMs: number): Promise<number> {
  const v = await db.scalar(
    `SELECT COALESCE(-SUM(e.amount), 0) FROM ledger_entries e
       JOIN ledger_transactions t ON t.id = e.tx_id
      WHERE e.account_id = ? AND e.amount < 0 AND t.actor_character_id = ? AND t.created_at >= ?`,
    [accountId, actorCharacterId, sqlTime(sinceMs)],
  );
  return Number(v ?? 0);
}

export async function history(accountId: number, limit = 50): Promise<{ txId: string; amount: number; balanceAfter: number; reason: string; at: string }[]> {
  return db.query(
    `SELECT e.tx_id AS txId, e.amount, e.balance_after AS balanceAfter, t.reason, t.created_at AS at
       FROM ledger_entries e JOIN ledger_transactions t ON t.id = e.tx_id
      WHERE e.account_id = ? ORDER BY e.id DESC LIMIT ?`,
    [accountId, Math.min(200, Math.max(1, limit))],
  );
}
