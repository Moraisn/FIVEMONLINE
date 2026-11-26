// Registre en partie double (D-102). Logique pure + dépôt en mémoire de référence.
// Le dépôt SQL (fw-core) doit respecter exactement les mêmes contrats ; les tests de ce
// fichier servent de spécification.

export type OwnerType = 'PLAYER' | 'CREW' | 'ESCROW' | 'SYSTEM';

export interface LedgerAccount {
  id: number;
  ownerType: OwnerType;
  ownerId: number;
  kind: string;
  balance: number;
  allowNegative: boolean;
  frozen: boolean;
}

export interface Posting {
  accountId: number;
  amount: number; // signé, entier
}

export interface TransactionRequest {
  idempotencyKey: string;
  reason: string;
  origin: string;
  actorCharacterId?: number;
  postings: Posting[];
  metadata?: Record<string, unknown>;
}

export interface PostedTransaction {
  id: string;
  idempotencyKey: string;
  reason: string;
  origin: string;
  createdAt: number;
  entries: { accountId: number; amount: number; balanceAfter: number }[];
  replayed: boolean; // true si la clé avait déjà été traitée
}

export type LedgerError =
  | 'INVALID_REQUEST'
  | 'UNBALANCED'
  | 'NON_INTEGER_AMOUNT'
  | 'UNKNOWN_ACCOUNT'
  | 'ACCOUNT_FROZEN'
  | 'INSUFFICIENT_FUNDS'
  | 'IDEMPOTENCY_CONFLICT';

export type LedgerResult =
  | { ok: true; tx: PostedTransaction }
  | { ok: false; error: LedgerError; detail?: string };

const MAX_AMOUNT = 1e13; // garde-fou : 10 000 milliards

/** Validation pure, indépendante du stockage. */
export function validateRequest(req: TransactionRequest): LedgerError | null {
  if (!req || typeof req.idempotencyKey !== 'string' || req.idempotencyKey.length < 8 || req.idempotencyKey.length > 128) return 'INVALID_REQUEST';
  if (!req.reason || !req.origin) return 'INVALID_REQUEST';
  if (!Array.isArray(req.postings) || req.postings.length < 2) return 'INVALID_REQUEST';
  let sum = 0;
  const seen = new Set<number>();
  for (const p of req.postings) {
    if (!Number.isSafeInteger(p.amount) || !Number.isSafeInteger(p.accountId)) return 'NON_INTEGER_AMOUNT';
    if (p.amount === 0 || Math.abs(p.amount) > MAX_AMOUNT) return 'INVALID_REQUEST';
    if (seen.has(p.accountId)) return 'INVALID_REQUEST'; // un compte une fois par transaction
    seen.add(p.accountId);
    sum += p.amount;
  }
  if (sum !== 0) return 'UNBALANCED';
  return null;
}

/** Empreinte stable d'une requête : sert à détecter la réutilisation d'une clé avec un contenu différent. */
export function fingerprint(req: TransactionRequest): string {
  const postings = [...req.postings].sort((a, b) => a.accountId - b.accountId).map((p) => `${p.accountId}:${p.amount}`).join(',');
  return `${req.reason}|${postings}`;
}

/** Applique des écritures à des soldes (pur). Les comptes doivent être fournis, déjà verrouillés par l'appelant. */
export function applyPostings(
  accounts: Map<number, LedgerAccount>,
  postings: Posting[],
): { ok: true; balances: Map<number, number> } | { ok: false; error: LedgerError; detail?: string } {
  const balances = new Map<number, number>();
  for (const p of postings) {
    const acc = accounts.get(p.accountId);
    if (!acc) return { ok: false, error: 'UNKNOWN_ACCOUNT', detail: String(p.accountId) };
    if (acc.frozen) return { ok: false, error: 'ACCOUNT_FROZEN', detail: String(p.accountId) };
    const next = acc.balance + p.amount;
    if (next < 0 && !acc.allowNegative) return { ok: false, error: 'INSUFFICIENT_FUNDS', detail: String(p.accountId) };
    balances.set(p.accountId, next);
  }
  return { ok: true, balances };
}

/** Ordre de verrouillage canonique (évite les interblocages SQL). */
export function lockOrder(postings: Posting[]): number[] {
  return [...new Set(postings.map((p) => p.accountId))].sort((a, b) => a - b);
}

export interface Clock { now(): number }
export interface IdGen { next(): string }

/**
 * Dépôt en mémoire, sémantique de référence : sérialisable, atomique, idempotent.
 * Utilisé par les tests et le simulateur économique.
 */
export class InMemoryLedger {
  private accounts = new Map<number, LedgerAccount>();
  private byOwner = new Map<string, number>();
  private txByKey = new Map<string, { tx: PostedTransaction; fp: string }>();
  private nextAccountId = 1;
  private clock: Clock;
  private ids: IdGen;
  readonly mintId: number;
  readonly sinkId: number;

  constructor(clock: Clock = { now: () => Date.now() }, ids?: IdGen) {
    this.clock = clock;
    let n = 0;
    this.ids = ids ?? { next: () => `tx${(++n).toString().padStart(10, '0')}` };
    this.mintId = this.openAccount('SYSTEM', 0, 'MINT', true).id;
    this.sinkId = this.openAccount('SYSTEM', 0, 'SINK').id;
  }

  openAccount(ownerType: OwnerType, ownerId: number, kind: string, allowNegative = false): LedgerAccount {
    const key = `${ownerType}:${ownerId}:${kind}`;
    const existing = this.byOwner.get(key);
    if (existing !== undefined) return { ...this.accounts.get(existing)! };
    const acc: LedgerAccount = { id: this.nextAccountId++, ownerType, ownerId, kind, balance: 0, allowNegative, frozen: false };
    this.accounts.set(acc.id, acc);
    this.byOwner.set(key, acc.id);
    return { ...acc };
  }

  find(ownerType: OwnerType, ownerId: number, kind: string): LedgerAccount | undefined {
    const id = this.byOwner.get(`${ownerType}:${ownerId}:${kind}`);
    return id === undefined ? undefined : { ...this.accounts.get(id)! };
  }

  balance(accountId: number): number {
    const a = this.accounts.get(accountId);
    if (!a) throw new Error(`unknown account ${accountId}`);
    return a.balance;
  }

  setFrozen(accountId: number, frozen: boolean): void {
    const a = this.accounts.get(accountId);
    if (a) a.frozen = frozen;
  }

  post(req: TransactionRequest): LedgerResult {
    const invalid = validateRequest(req);
    if (invalid) return { ok: false, error: invalid };
    const fp = fingerprint(req);
    const prior = this.txByKey.get(req.idempotencyKey);
    if (prior) {
      if (prior.fp !== fp) return { ok: false, error: 'IDEMPOTENCY_CONFLICT' };
      return { ok: true, tx: { ...prior.tx, replayed: true } };
    }
    const applied = applyPostings(this.accounts, req.postings);
    if (!applied.ok) return applied;
    for (const [id, bal] of applied.balances) this.accounts.get(id)!.balance = bal;
    const tx: PostedTransaction = {
      id: this.ids.next(),
      idempotencyKey: req.idempotencyKey,
      reason: req.reason,
      origin: req.origin,
      createdAt: this.clock.now(),
      entries: req.postings.map((p) => ({ accountId: p.accountId, amount: p.amount, balanceAfter: applied.balances.get(p.accountId)! })),
      replayed: false,
    };
    this.txByKey.set(req.idempotencyKey, { tx, fp });
    return { ok: true, tx };
  }

  /** Helpers sémantiques. */
  mint(toAccountId: number, amount: number, reason: string, key: string, origin = 'system'): LedgerResult {
    return this.post({ idempotencyKey: key, reason, origin, postings: [{ accountId: this.mintId, amount: -amount }, { accountId: toAccountId, amount }] });
  }

  burn(fromAccountId: number, amount: number, reason: string, key: string, origin = 'system'): LedgerResult {
    return this.post({ idempotencyKey: key, reason, origin, postings: [{ accountId: fromAccountId, amount: -amount }, { accountId: this.sinkId, amount }] });
  }

  transfer(fromId: number, toId: number, amount: number, reason: string, key: string, origin = 'system'): LedgerResult {
    return this.post({ idempotencyKey: key, reason, origin, postings: [{ accountId: fromId, amount: -amount }, { accountId: toId, amount }] });
  }

  /** Indicateurs macro (D-102). */
  metrics(): { created: number; destroyed: number; circulating: number; totalOfAllBalances: number } {
    let total = 0;
    let circulating = 0;
    for (const a of this.accounts.values()) {
      total += a.balance;
      if (a.ownerType !== 'SYSTEM') circulating += a.balance;
    }
    return { created: -this.balance(this.mintId), destroyed: this.balance(this.sinkId), circulating, totalOfAllBalances: total };
  }

  allAccounts(): LedgerAccount[] {
    return [...this.accounts.values()].map((a) => ({ ...a }));
  }
}
