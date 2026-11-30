// Argent personnel et collectif. Tous les mouvements passent par le registre (repo/ledger.ts).
// Montants validés par schéma (entiers > 0) ; identités et positions lues côté serveur uniquement.
import { db, sqlTime } from '../core/db.ts';
import { config } from '../core/config.ts';
import { RpcError } from '../core/rpc.ts';
import * as ledger from '../repo/ledger.ts';
import * as sessions from './sessions.ts';
import { audit } from './audit.ts';
import { loadMemberContext, withCrewLock } from './crews.ts';
import { logger } from '../core/log.ts';
import { subscribe } from '../core/bus.ts';

const log = logger('money');

/**
 * Pousse les soldes à jour au client concerné s'il est en ligne (HUD). Non bloquant :
 * l'interface ne calcule jamais un solde, elle affiche celui du serveur.
 */
export function pushBalances(characterId: number): void {
  const src = sessions.srcOf(characterId);
  if (src === null) return;
  balances(characterId)
    .then((b) => emitNet('fw:money:balances', src, b))
    .catch((e) => log.warn('pushBalances failed', String(e)));
}
import { decideSpend } from '@domain/crews/permissions.ts';

const DAY = 24 * 3_600_000;

/** Agences bancaires (coordonnées approximatives à vérifier en jeu, K-013). Rayon d'interaction 15 m. */
export const BANK_LOCATIONS: sessions.Position[] = [
  { x: 149.9, y: -1040.5, z: 29.4, heading: 0 },
  { x: 314.2, y: -278.9, z: 54.2, heading: 0 },
  { x: -351.0, y: -49.9, z: 49.0, heading: 0 },
  { x: -1213.0, y: -331.0, z: 37.8, heading: 0 },
  { x: -2962.6, y: 482.9, z: 15.7, heading: 0 },
  { x: 1175.0, y: 2706.6, z: 38.1, heading: 0 },
  { x: 247.0, y: 225.0, z: 106.3, heading: 0 },
  { x: -112.2, y: 6469.3, z: 31.6, heading: 0 },
];
const BANK_RADIUS = 15;

function atBank(src: number): boolean {
  const p = sessions.serverPosition(src);
  return !!p && BANK_LOCATIONS.some((b) => sessions.distance(b, p) <= BANK_RADIUS);
}

async function personal(characterId: number) {
  return {
    cash: await ledger.ensureAccount('PLAYER', characterId, 'cash'),
    bank: await ledger.ensureAccount('PLAYER', characterId, 'bank'),
  };
}

function expect(r: ledger.PostResult): { txId: string; replayed: boolean } {
  if (!r.ok) throw new RpcError(r.error === 'DB_ERROR' ? 'INTERNAL_ERROR' : r.error);
  return r;
}

// ── Personnel ────────────────────────────────────────────────────────────────

export async function balances(characterId: number) {
  const a = await personal(characterId);
  // Banque du crew affichée dans le HUD seulement avec la permission bank.view du grade.
  const ctx = await loadMemberContext(characterId);
  const crewBank = ctx && ctx.can('bank.view') ? await ledger.balance(await crewAccount(ctx.crewId)) : null;
  return { cash: await ledger.balance(a.cash), bank: await ledger.balance(a.bank), crewBank };
}

/** Tout mouvement sur la banque d'un crew → soldes repoussés aux membres en ligne (HUD). */
subscribe('ledger:posted', async (e) => {
  if (!e.accounts?.length || e.replayed) return;
  const crews = await db.query<{ owner_id: number }>(
    `SELECT owner_id FROM ledger_accounts WHERE owner_type = 'CREW' AND id IN (${e.accounts.map(() => '?').join(',')})`, e.accounts);
  for (const c of crews) {
    const members = await db.query<{ character_id: number }>('SELECT character_id FROM crew_members WHERE crew_id = ?', [c.owner_id]);
    for (const m of members) pushBalances(Number(m.character_id));
  }
});
for (const ev of ['crew:memberJoined', 'crew:memberLeft', 'crew:roleChanged'] as const) subscribe(ev, (e) => pushBalances(e.characterId));

export async function history(characterId: number) {
  const a = await personal(characterId);
  return ledger.history(a.bank, 50);
}

export async function deposit(src: number, characterId: number, amount: number, requestId: string) {
  if (!atBank(src)) throw new RpcError('NOT_AT_BANK');
  const a = await personal(characterId);
  expect(await ledger.post({
    idempotencyKey: `bank.deposit:${characterId}:${requestId}`, reason: 'bank.deposit', origin: 'fw-core:money', actorCharacterId: characterId,
    postings: [{ accountId: a.cash, amount: -amount }, { accountId: a.bank, amount }],
  }));
  pushBalances(characterId);
  return balances(characterId);
}

export async function withdraw(src: number, characterId: number, amount: number, requestId: string) {
  if (!atBank(src)) throw new RpcError('NOT_AT_BANK');
  const a = await personal(characterId);
  expect(await ledger.post({
    idempotencyKey: `bank.withdraw:${characterId}:${requestId}`, reason: 'bank.withdraw', origin: 'fw-core:money', actorCharacterId: characterId,
    postings: [{ accountId: a.bank, amount: -amount }, { accountId: a.cash, amount }],
  }));
  pushBalances(characterId);
  return balances(characterId);
}

/** Virement bancaire vers un joueur en ligne (application Banque / téléphone). */
export async function transfer(characterId: number, targetSrc: number, amount: number, requestId: string) {
  const target = sessions.characterOf(targetSrc);
  if (target === null) throw new RpcError('TARGET_OFFLINE');
  if (target === characterId) throw new RpcError('CANNOT_TARGET_SELF');
  const from = await personal(characterId);
  const to = await personal(target);
  const r = expect(await ledger.post({
    idempotencyKey: `bank.transfer:${characterId}:${requestId}`, reason: 'p2p.transfer', origin: 'fw-core:money', actorCharacterId: characterId,
    postings: [{ accountId: from.bank, amount: -amount }, { accountId: to.bank, amount }],
    metadata: { to: target },
  }));
  if (!r.replayed) {
    emitNet('fw:notify', targetSrc, { kind: 'money', key: 'bank.received', amount });
    pushBalances(target);
  }
  pushBalances(characterId);
  return balances(characterId);
}

/** Donner de l'argent liquide : la proximité est vérifiée avec les positions serveur. */
export async function giveCash(src: number, characterId: number, targetSrc: number, amount: number, requestId: string) {
  const target = sessions.characterOf(targetSrc);
  if (target === null || target === characterId) throw new RpcError('INVALID_TARGET');
  const a = sessions.serverPosition(src);
  const b = sessions.serverPosition(targetSrc);
  if (!a || !b || sessions.distance(a, b) > config.money.giveCashMaxDistance) throw new RpcError('TOO_FAR');
  const from = await personal(characterId);
  const to = await personal(target);
  const r = expect(await ledger.post({
    idempotencyKey: `cash.give:${characterId}:${requestId}`, reason: 'p2p.cash', origin: 'fw-core:money', actorCharacterId: characterId,
    postings: [{ accountId: from.cash, amount: -amount }, { accountId: to.cash, amount }],
    metadata: { to: target },
  }));
  if (!r.replayed) {
    emitNet('fw:notify', targetSrc, { kind: 'money', key: 'cash.received', amount });
    pushBalances(target);
  }
  pushBalances(characterId);
  return balances(characterId);
}

// ── API interne pour les autres ressources (exports serveur) ─────────────────

/** Récompense créée par le jeu (source monétaire). La clé doit identifier l'événement de façon unique. */
export async function reward(characterId: number, amount: number, reason: string, key: string, origin: string) {
  const a = await personal(characterId);
  const r = await ledger.post({ idempotencyKey: key, reason, origin, actorCharacterId: characterId, postings: [{ accountId: await ledger.systemAccount('MINT'), amount: -amount }, { accountId: a.bank, amount }] });
  if (r.ok && !r.replayed) pushBalances(characterId);
  return r;
}

/** Gain en argent liquide créé par le jeu (butin de braquage…). Même règles que reward : clé unique par événement. */
export async function rewardCash(characterId: number, amount: number, reason: string, key: string, origin: string) {
  const a = await personal(characterId);
  const r = await ledger.post({ idempotencyKey: key, reason, origin, actorCharacterId: characterId, postings: [{ accountId: await ledger.systemAccount('MINT'), amount: -amount }, { accountId: a.cash, amount }] });
  if (r.ok && !r.replayed) pushBalances(characterId);
  return r;
}

/** Gain versé à la banque d'un crew, créé par le jeu (part crew d'une mission). Clé unique par événement. */
export async function rewardCrew(crewId: number, amount: number, reason: string, key: string, origin: string) {
  const account = await crewAccount(crewId);
  return ledger.post({ idempotencyKey: key, reason, origin, postings: [{ accountId: await ledger.systemAccount('MINT'), amount: -amount }, { accountId: account, amount }] });
}

/** Paiement vers le puits (achat PNJ, frais, amende). */
export async function charge(characterId: number, from: 'cash' | 'bank', amount: number, reason: string, key: string, origin: string) {
  const a = await personal(characterId);
  const r = await ledger.post({ idempotencyKey: key, reason, origin, actorCharacterId: characterId, postings: [{ accountId: a[from], amount: -amount }, { accountId: await ledger.systemAccount('SINK'), amount }] });
  if (r.ok && !r.replayed) pushBalances(characterId);
  return r;
}

/**
 * Ajustement par le staff (menu staff, permission money.give) : crédit depuis MINT ou débit vers SINK.
 * Toujours une écriture du registre, idempotente (clé fournie par le client staff) et auditée par l'appelant.
 */
export async function staffAdjust(characterId: number, account: 'cash' | 'bank', amount: number, key: string, actorAccountId: number) {
  if (!Number.isSafeInteger(amount) || amount === 0) throw new RpcError('INVALID_AMOUNT');
  const a = await personal(characterId);
  const target = a[account];
  const system = await ledger.systemAccount(amount > 0 ? 'MINT' : 'SINK');
  const postings = amount > 0
    ? [{ accountId: system, amount: -amount }, { accountId: target, amount }]
    : [{ accountId: target, amount }, { accountId: system, amount: -amount }];
  const r = expect(await ledger.post({
    idempotencyKey: key, reason: 'staff_adjust', origin: 'fw-core:staff',
    postings, metadata: { staffAccountId: actorAccountId },
  }));
  if (!r.replayed) pushBalances(characterId);
  return { txId: r.txId, replayed: r.replayed };
}

// ── Banque de crew ───────────────────────────────────────────────────────────

export async function crewAccount(crewId: number): Promise<number> {
  return ledger.ensureAccount('CREW', crewId, 'bank');
}

export async function crewBalance(characterId: number) {
  const ctx = await loadMemberContext(characterId);
  if (!ctx || !ctx.can('bank.view')) throw new RpcError('NO_PERMISSION');
  const acc = await crewAccount(ctx.crewId);
  return { crewId: ctx.crewId, balance: await ledger.balance(acc), history: await ledger.history(acc, 30) };
}

export async function crewDeposit(characterId: number, amount: number, requestId: string) {
  const ctx = await loadMemberContext(characterId);
  if (!ctx || !ctx.can('bank.deposit')) throw new RpcError('NO_PERMISSION');
  const a = await personal(characterId);
  expect(await ledger.post({
    idempotencyKey: `crew.deposit:${characterId}:${requestId}`, reason: 'crew.deposit', origin: 'fw-core:money', actorCharacterId: characterId,
    postings: [{ accountId: a.bank, amount: -amount }, { accountId: await crewAccount(ctx.crewId), amount }],
  }));
  audit({ actorType: 'PLAYER', actorId: characterId, action: 'crew.bank.deposit', targetType: 'crew', targetId: ctx.crewId, details: { amount } });
  pushBalances(characterId);
  return crewBalance(characterId);
}

/**
 * Retrait du crew vers le compte personnel. Permission, plafonds par transaction et par 24 h,
 * et validation collective au-delà du seuil — le tout relu en base à chaque appel.
 */
export function crewWithdraw(characterId: number, amount: number, requestId: string, now: number) {
  return withCrewLock(characterId, async (ctx) => {
  const acc = await crewAccount(ctx.crewId);
  const spent = await ledger.debitedByActorSince(acc, characterId, now - DAY);
  const decision = decideSpend(ctx.role, 'bank.withdraw', amount, spent, ctx.policy);
  if (!decision.allowed) throw new RpcError(decision.reason);
  if (decision.requiresApproval) {
    const id = await db.insert(
      'INSERT INTO crew_spend_approvals (crew_id, requested_by, action, amount, payload, expires_at) VALUES (?, ?, ?, ?, ?, ?)',
      [ctx.crewId, characterId, 'bank.withdraw', amount, JSON.stringify({ requestId }), sqlTime(now + config.crews.approvalTtlMs)],
    );
    audit({ actorType: 'PLAYER', actorId: characterId, action: 'crew.approval.requested', targetType: 'crew', targetId: ctx.crewId, details: { id, amount } });
    return { pendingApproval: id, approvalsRequired: decision.approvalsRequired };
  }
  const a = await personal(characterId);
  expect(await ledger.post({
    idempotencyKey: `crew.withdraw:${characterId}:${requestId}`, reason: 'crew.withdraw', origin: 'fw-core:money', actorCharacterId: characterId,
    postings: [{ accountId: acc, amount: -amount }, { accountId: a.bank, amount }],
  }));
  audit({ actorType: 'PLAYER', actorId: characterId, action: 'crew.bank.withdraw', targetType: 'crew', targetId: ctx.crewId, details: { amount } });
  pushBalances(characterId);
  return crewBalance(characterId);
  });
}

export async function pendingApprovals(characterId: number) {
  const ctx = await loadMemberContext(characterId);
  if (!ctx || !ctx.can('bank.view')) throw new RpcError('NO_PERMISSION');
  return db.query(
    `SELECT a.id, a.requested_by AS requestedBy, a.action, a.amount, a.expires_at AS expiresAt,
            (SELECT COUNT(*) FROM crew_spend_approval_votes v WHERE v.approval_id = a.id AND v.vote = 'approve') AS approvals
       FROM crew_spend_approvals a WHERE a.crew_id = ? AND a.status = 'pending' AND a.expires_at > UTC_TIMESTAMP(3)`,
    [ctx.crewId],
  );
}

/**
 * Vote sur une dépense importante. Votants : membres ayant la permission d'origine, hors demandeur.
 * Exécution exactement une fois : passage pending→approved par compare-and-set, puis transaction idempotente.
 */
export function voteApproval(characterId: number, approvalId: number, vote: 'approve' | 'reject') {
  return withCrewLock(characterId, async (ctx) => {
  const ap = await db.single<{ id: number; crew_id: number; requested_by: number; action: string; amount: number; status: string; expired: number }>(
    'SELECT id, crew_id, requested_by, action, amount, status, expires_at <= UTC_TIMESTAMP(3) AS expired FROM crew_spend_approvals WHERE id = ?', [approvalId]);
  if (!ap || ap.crew_id !== ctx.crewId) throw new RpcError('NOT_FOUND');
  if (ap.status !== 'pending' || ap.expired) throw new RpcError('APPROVAL_CLOSED');
  if (ap.requested_by === characterId) throw new RpcError('CANNOT_VOTE_OWN_REQUEST');
  if (!ctx.can('bank.withdraw')) throw new RpcError('NO_PERMISSION');

  await db.query('INSERT INTO crew_spend_approval_votes (approval_id, character_id, vote) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE vote = VALUES(vote), at = UTC_TIMESTAMP(3)', [approvalId, characterId, vote]);
  if (vote === 'reject') {
    await db.update("UPDATE crew_spend_approvals SET status = 'rejected' WHERE id = ? AND status = 'pending'", [approvalId]);
    return { status: 'rejected' };
  }
  // Le demandeur doit toujours être membre ; le quorum se calcule hors demandeur.
  const requester = await loadMemberContext(ap.requested_by);
  if (!requester || requester.crewId !== ap.crew_id) {
    await db.update("UPDATE crew_spend_approvals SET status = 'rejected' WHERE id = ? AND status = 'pending'", [approvalId]);
    return { status: 'rejected', reason: 'REQUESTER_LEFT' };
  }
  const approvals = Number(await db.scalar("SELECT COUNT(*) FROM crew_spend_approval_votes WHERE approval_id = ? AND vote = 'approve'", [approvalId]));
  if (approvals < requester.policy.approvalsRequired) return { status: 'pending', approvals };

  const won = await db.update("UPDATE crew_spend_approvals SET status = 'approved' WHERE id = ? AND status = 'pending'", [approvalId]);
  if (won !== 1) return { status: 'already_processed' };
  const a = await personal(ap.requested_by);
  const r = await ledger.post({
    idempotencyKey: `crew.approval:${approvalId}`, reason: 'crew.withdraw.approved', origin: 'fw-core:money', actorCharacterId: ap.requested_by,
    postings: [{ accountId: await crewAccount(ap.crew_id), amount: -Number(ap.amount) }, { accountId: a.bank, amount: Number(ap.amount) }],
    metadata: { approvalId },
  });
  await db.update("UPDATE crew_spend_approvals SET status = ? WHERE id = ?", [r.ok ? 'executed' : 'rejected', approvalId]);
  audit({ actorType: 'PLAYER', actorId: characterId, action: 'crew.approval.executed', targetType: 'crew', targetId: ap.crew_id, details: { approvalId, ok: r.ok } });
  if (r.ok) pushBalances(ap.requested_by);
  return r.ok ? { status: 'executed' } : { status: 'failed', reason: r.error };
  });
}
