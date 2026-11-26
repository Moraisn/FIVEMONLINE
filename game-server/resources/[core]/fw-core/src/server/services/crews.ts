// Crews en SQL. Règles reprises du domaine (packages/domain/src/crews) ; chaque opération relit
// l'appartenance et le grade en base (aucun cache d'autorisation).
// Concurrence : contraintes d'unicité (un crew par joueur, noms) + compare-and-set sur les invitations.
import { db, isDuplicate, sqlTime } from '../core/db.ts';
import { config } from '../core/config.ts';
import { publish } from '../core/bus.ts';
import { RpcError } from '../core/rpc.ts';
import * as ledger from '../repo/ledger.ts';
import * as sessions from './sessions.ts';
import * as presence from './presence.ts';
import { audit } from './audit.ts';
import { MAX_CREW_SIZE, validateCrewIdentity } from '@domain/crews/registry.ts';
import {
  canManageRole, defaultRoles, hasPermission, isPermission,
  type CrewPermission, type CrewPolicy, type CrewRole,
} from '@domain/crews/permissions.ts';
import { ulid } from '@domain/util/ulid.ts';
import { KeyedMutex } from '@domain/util/keyed-mutex.ts';

/**
 * Sérialise les opérations sensibles d'un même crew (retraits, votes, grades, exclusions) dans ce processus :
 * le contrôle des permissions/plafonds et l'écriture ne peuvent plus être entrelacés (K-014, K-015).
 */
const crewLocks = new KeyedMutex();

export async function withCrewLock<T>(characterId: number, fn: (ctx: MemberContext) => Promise<T>): Promise<T> {
  const first = await loadMemberContext(characterId);
  if (!first) throw new RpcError('NOT_IN_CREW');
  return crewLocks.run(`crew:${first.crewId}`, async () => {
    const ctx = await loadMemberContext(characterId); // relu sous verrou
    if (!ctx || ctx.crewId !== first.crewId) throw new RpcError('CONFLICT_RETRY');
    return fn(ctx);
  });
}

export function withCrewIdLock<T>(crewId: number, fn: () => Promise<T>): Promise<T> {
  return crewLocks.run(`crew:${crewId}`, fn);
}

interface RoleRow { id: number; name: string; rank_order: number; is_founder: number; permissions: string; spend_limit_per_tx: number; spend_limit_per_day: number }

export interface MemberContext {
  crewId: number;
  characterId: number;
  role: CrewRole;
  policy: CrewPolicy;
  can(perm: CrewPermission): boolean;
}

export interface PublicCrew { id: number; name: string; tag: string; color: string }

function toRole(r: RoleRow): CrewRole {
  const perms = (JSON.parse(r.permissions) as unknown[]).filter(isPermission);
  return {
    id: r.id, name: r.name, rankOrder: r.rank_order, isFounder: !!r.is_founder, permissions: new Set(perms),
    spendLimitPerTx: Number(r.spend_limit_per_tx), spendLimitPerDay: Number(r.spend_limit_per_day),
  };
}

const ROLE_COLS = 'r.id, r.name, r.rank_order, r.is_founder, r.permissions, r.spend_limit_per_tx, r.spend_limit_per_day';

export async function loadMemberContext(characterId: number): Promise<MemberContext | null> {
  const row = await db.single<RoleRow & { crew_id: number; approval_threshold: number; approvals_required: number }>(
    `SELECT cm.crew_id, c.approval_threshold, c.approvals_required, ${ROLE_COLS}
       FROM crew_members cm JOIN crews c ON c.id = cm.crew_id AND c.status = 'active'
       JOIN crew_roles r ON r.id = cm.role_id
      WHERE cm.character_id = ?`, [characterId]);
  if (!row) return null;
  const role = toRole(row);
  const crewId = Number(row.crew_id);
  // Validation collective : impossible d'exiger plus d'approbateurs qu'il n'en existe (crew solo).
  const voters = await eligibleVoters(crewId, 'bank.withdraw', characterId);
  const policy: CrewPolicy = { approvalThreshold: Number(row.approval_threshold), approvalsRequired: Math.min(Number(row.approvals_required), voters) };
  return { crewId, characterId, role, policy, can: (p) => hasPermission(role, p) };
}

async function eligibleVoters(crewId: number, perm: CrewPermission, exclude: number): Promise<number> {
  const rows = await db.query<RoleRow & { character_id: number }>(
    `SELECT cm.character_id, ${ROLE_COLS} FROM crew_members cm JOIN crew_roles r ON r.id = cm.role_id WHERE cm.crew_id = ? AND cm.character_id <> ?`,
    [crewId, exclude]);
  return rows.filter((r) => hasPermission(toRole(r), perm)).length;
}

async function roles(crewId: number): Promise<CrewRole[]> {
  const rows = await db.query<RoleRow>(`SELECT ${ROLE_COLS} FROM crew_roles r WHERE r.crew_id = ? ORDER BY r.rank_order`, [crewId]);
  return rows.map(toRole);
}

/** Grades d'un crew (écran de gestion). */
export function rolesOf(crewId: number) {
  return roles(crewId);
}

/** Rediffuse l'état public du crew (nom, couleur) à ses membres en ligne. */
export async function refreshPublic(crewId: number) {
  const members = await db.query<{ character_id: number }>('SELECT character_id FROM crew_members WHERE crew_id = ?', [crewId]);
  for (const m of members) {
    const src = sessions.srcOf(Number(m.character_id));
    if (src !== null) Player(src).state.set('fw:crew', await loadPublicCrew(Number(m.character_id)), true);
  }
}

export async function loadPublicCrew(characterId: number): Promise<PublicCrew | null> {
  const c = await db.single<{ id: number; name: string; tag: string; color_primary: string }>(
    "SELECT c.id, c.name, c.tag, c.color_primary FROM crew_members cm JOIN crews c ON c.id = cm.crew_id AND c.status = 'active' WHERE cm.character_id = ?",
    [characterId]);
  return c ? { id: Number(c.id), name: c.name, tag: c.tag, color: c.color_primary } : null;
}

/** Propage un changement d'appartenance : session, state bag, présence (production), bus. */
async function membershipChanged(characterId: number, crewId: number | null, now: number): Promise<void> {
  sessions.setCrew(characterId, crewId);
  await presence.onCrewChanged(characterId, crewId, now);
  const src = sessions.srcOf(characterId);
  if (src !== null) Player(src).state.set('fw:crew', crewId === null ? null : await loadPublicCrew(characterId), true);
}

function history(crewId: number, characterId: number, event: string, actor: number | null, details?: object): Promise<unknown> {
  return db.query('INSERT INTO crew_membership_history (crew_id, character_id, event, actor_character_id, details) VALUES (?, ?, ?, ?, ?)',
    [crewId, characterId, event, actor, details ? JSON.stringify(details) : null]);
}

function notify(characterId: number, data: Record<string, unknown>): void {
  const src = sessions.srcOf(characterId);
  if (src !== null) emitNet('fw:notify', src, { kind: 'crew', ...data });
}

// ── Création ─────────────────────────────────────────────────────────────────

export async function create(characterId: number, name: string, tag: string, requestId: string, now: number) {
  const invalid = validateCrewIdentity(name, tag);
  if (invalid) throw new RpcError(invalid);
  if (await db.scalar('SELECT 1 FROM crew_members WHERE character_id = ?', [characterId])) throw new RpcError('ALREADY_IN_CREW');
  if (await db.scalar("SELECT 1 FROM crews WHERE status = 'active' AND (name = ? OR tag = ?)", [name, tag])) throw new RpcError('NAME_TAKEN');

  // 1. Paiement (idempotent). 2. Création. En cas d'échec après paiement : remboursement compensatoire.
  const bank = await ledger.ensureAccount('PLAYER', characterId, 'bank');
  const sink = await ledger.systemAccount('SINK');
  const payKey = `crew.create:${characterId}:${requestId}`;
  const paid = await ledger.post({
    idempotencyKey: payKey, reason: 'crew.create', origin: 'fw-core:crews', actorCharacterId: characterId,
    postings: [{ accountId: bank, amount: -config.crews.creationCost }, { accountId: sink, amount: config.crews.creationCost }],
  });
  if (!paid.ok) throw new RpcError(paid.error === 'INSUFFICIENT_FUNDS' ? 'INSUFFICIENT_FUNDS' : 'INTERNAL_ERROR');
  if (paid.replayed) throw new RpcError('DUPLICATE_REQUEST');

  let crewId: number | null = null;
  try {
    crewId = await db.insert('INSERT INTO crews (public_id, name, tag, founder_character_id) VALUES (?, ?, ?, ?)', [ulid(), name, tag, characterId]);
    let founderRoleId = 0;
    for (const r of defaultRoles()) {
      const id = await db.insert(
        'INSERT INTO crew_roles (crew_id, name, rank_order, permissions, spend_limit_per_tx, spend_limit_per_day, is_founder) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [crewId, r.name, r.rankOrder, JSON.stringify([...r.permissions]), Math.min(r.spendLimitPerTx, Number.MAX_SAFE_INTEGER), Math.min(r.spendLimitPerDay, Number.MAX_SAFE_INTEGER), r.isFounder]);
      if (r.isFounder) founderRoleId = id;
    }
    // PK character_id : si le joueur a rejoint un autre crew entre-temps, l'insertion échoue.
    await db.insert('INSERT INTO crew_members (character_id, crew_id, role_id) VALUES (?, ?, ?)', [characterId, crewId, founderRoleId]);
  } catch (e) {
    if (crewId !== null) await db.query("UPDATE crews SET status = 'dissolved', dissolved_at = UTC_TIMESTAMP(3), name = CONCAT('#void-', id), tag = CONCAT('#', id) WHERE id = ?", [crewId]);
    await ledger.post({
      idempotencyKey: `crew.create.refund:${paid.txId}`, reason: 'crew.create.refund', origin: 'fw-core:crews', actorCharacterId: characterId,
      postings: [{ accountId: sink, amount: -config.crews.creationCost }, { accountId: bank, amount: config.crews.creationCost }],
    });
    if (isDuplicate(e, 'name') || isDuplicate(e, 'tag')) throw new RpcError('NAME_TAKEN');
    if (isDuplicate(e, 'PRIMARY')) throw new RpcError('ALREADY_IN_CREW');
    throw e;
  }
  await ledger.ensureAccount('CREW', crewId, 'bank');
  await history(crewId, characterId, 'joined', characterId, { founder: true });
  await membershipChanged(characterId, crewId, now);
  publish('crew:memberJoined', { crewId, characterId });
  audit({ actorType: 'PLAYER', actorId: characterId, action: 'crew.create', targetType: 'crew', targetId: crewId, details: { name, tag } });
  return { crewId };
}

// ── Invitations ──────────────────────────────────────────────────────────────

export async function invite(actorId: number, targetSrc: number, now: number) {
  const ctx = await loadMemberContext(actorId);
  if (!ctx) throw new RpcError('NOT_IN_CREW');
  if (!ctx.can('members.invite')) throw new RpcError('NO_PERMISSION');
  const target = sessions.characterOf(targetSrc);
  if (target === null) throw new RpcError('TARGET_OFFLINE');
  if (target === actorId) throw new RpcError('CANNOT_TARGET_SELF');
  if (await db.scalar('SELECT 1 FROM crew_members WHERE character_id = ?', [target])) throw new RpcError('ALREADY_IN_CREW');
  const dup = await db.scalar("SELECT 1 FROM crew_invitations WHERE crew_id = ? AND character_id = ? AND status = 'pending' AND expires_at > UTC_TIMESTAMP(3)", [ctx.crewId, target]);
  if (dup) throw new RpcError('ALREADY_INVITED');
  const id = await db.insert("INSERT INTO crew_invitations (crew_id, character_id, kind, created_by, expires_at) VALUES (?, ?, 'invitation', ?, ?)",
    [ctx.crewId, target, actorId, sqlTime(now + config.crews.invitationTtlMs)]);
  notify(target, { key: 'crew.invited', invitationId: id, crewId: ctx.crewId });
  return { invitationId: id };
}

export async function myInvitations(characterId: number) {
  return db.query(
    `SELECT i.id, c.name, c.tag, c.color_primary AS color, i.expires_at AS expiresAt FROM crew_invitations i JOIN crews c ON c.id = i.crew_id AND c.status = 'active'
      WHERE i.character_id = ? AND i.status = 'pending' AND i.expires_at > UTC_TIMESTAMP(3) ORDER BY i.id DESC`, [characterId]);
}

export async function respond(characterId: number, invitationId: number, accept: boolean, now: number) {
  const inv = await db.single<{ crew_id: number }>("SELECT crew_id FROM crew_invitations WHERE id = ? AND character_id = ?", [invitationId, characterId]);
  if (!inv) throw new RpcError('NO_INVITATION');
  // Compare-and-set : une invitation n'est consommée qu'une fois.
  const won = await db.update(
    "UPDATE crew_invitations SET status = ? WHERE id = ? AND character_id = ? AND status = 'pending' AND expires_at > UTC_TIMESTAMP(3)",
    [accept ? 'accepted' : 'declined', invitationId, characterId]);
  if (won !== 1) throw new RpcError('NO_INVITATION');
  if (!accept) return { declined: true };
  const crewId = Number(inv.crew_id);
  return withCrewIdLock(crewId, () => join(characterId, crewId, invitationId, now));
}

async function join(characterId: number, crewId: number, invitationId: number, now: number) {
  const lowest = (await roles(crewId)).sort((a, b) => b.rankOrder - a.rankOrder)[0];
  if (!lowest) throw new RpcError('CREW_NOT_FOUND');
  try {
    await db.insert('INSERT INTO crew_members (character_id, crew_id, role_id) VALUES (?, ?, ?)', [characterId, crewId, lowest.id]);
  } catch (e) {
    if (isDuplicate(e, 'PRIMARY')) throw new RpcError('ALREADY_IN_CREW');
    throw e;
  }
  // Limite de 30 vérifiée après insertion (deux acceptations simultanées) : le dernier entré ressort.
  const count = Number(await db.scalar('SELECT COUNT(*) FROM crew_members WHERE crew_id = ?', [crewId]));
  if (count > MAX_CREW_SIZE) {
    await db.query('DELETE FROM crew_members WHERE character_id = ? AND crew_id = ?', [characterId, crewId]);
    throw new RpcError('CREW_FULL');
  }
  await db.query("UPDATE crew_invitations SET status = 'cancelled' WHERE character_id = ? AND status = 'pending'", [characterId]);
  await history(crewId, characterId, 'joined', null, { invitationId });
  await membershipChanged(characterId, crewId, now);
  publish('crew:memberJoined', { crewId, characterId });
  return { crewId };
}

// ── Gestion des membres ──────────────────────────────────────────────────────

async function targetContext(actor: MemberContext, targetId: number): Promise<MemberContext> {
  if (targetId === actor.characterId) throw new RpcError('CANNOT_TARGET_SELF');
  const t = await loadMemberContext(targetId);
  if (!t || t.crewId !== actor.crewId) throw new RpcError('NOT_SAME_CREW');
  return t;
}

export function kick(actorId: number, targetId: number, now: number) {
  return withCrewLock(actorId, (actor) => kickLocked(actor, targetId, now));
}

async function kickLocked(actor: MemberContext, targetId: number, now: number) {
  const actorId = actor.characterId;
  const target = await targetContext(actor, targetId);
  if (!actor.can('members.kick') || !canManageRole(actor.role, target.role)) throw new RpcError('NO_PERMISSION');
  // Condition sur le grade lu : si le grade a changé entre-temps, rien n'est supprimé.
  const n = await db.update('DELETE FROM crew_members WHERE character_id = ? AND crew_id = ? AND role_id = ?', [targetId, actor.crewId, target.role.id]);
  if (n !== 1) throw new RpcError('CONFLICT_RETRY');
  await history(actor.crewId, targetId, 'kicked', actorId);
  await membershipChanged(targetId, null, now);
  notify(targetId, { key: 'crew.kicked' });
  publish('crew:memberLeft', { crewId: actor.crewId, characterId: targetId, reason: 'kicked' });
  audit({ actorType: 'PLAYER', actorId, action: 'crew.kick', targetType: 'character', targetId });
  return { ok: true };
}

export function leave(characterId: number, now: number) {
  return withCrewLock(characterId, (ctx) => leaveLocked(ctx, now));
}

async function leaveLocked(ctx: MemberContext, now: number) {
  const characterId = ctx.characterId;
  // Fondateur : transfert obligatoire. La dissolution attend la règle de répartition des actifs (TASKS V-4).
  if (ctx.role.isFounder) throw new RpcError('FOUNDER_MUST_TRANSFER');
  await db.query('DELETE FROM crew_members WHERE character_id = ? AND crew_id = ?', [characterId, ctx.crewId]);
  await history(ctx.crewId, characterId, 'left', characterId);
  await membershipChanged(characterId, null, now);
  publish('crew:memberLeft', { crewId: ctx.crewId, characterId, reason: 'left' });
  return { ok: true };
}

export function setRole(actorId: number, targetId: number, roleId: number) {
  return withCrewLock(actorId, (actor) => setRoleLocked(actor, targetId, roleId));
}

async function setRoleLocked(actor: MemberContext, targetId: number, roleId: number) {
  const actorId = actor.characterId;
  const target = await targetContext(actor, targetId);
  const newRole = (await roles(actor.crewId)).find((r) => r.id === roleId);
  if (!newRole) throw new RpcError('ROLE_NOT_FOUND');
  if (newRole.isFounder) throw new RpcError('USE_TRANSFER_LEADERSHIP');
  if (!canManageRole(actor.role, target.role) || !canManageRole(actor.role, newRole)) throw new RpcError('NO_PERMISSION');
  const n = await db.update('UPDATE crew_members SET role_id = ? WHERE character_id = ? AND crew_id = ? AND role_id = ?', [roleId, targetId, actor.crewId, target.role.id]);
  if (n !== 1) throw new RpcError('CONFLICT_RETRY');
  await history(actor.crewId, targetId, 'role_changed', actorId, { from: target.role.id, to: roleId });
  notify(targetId, { key: 'crew.roleChanged', role: newRole.name });
  publish('crew:roleChanged', { crewId: actor.crewId, characterId: targetId, roleId });
  return { ok: true };
}

export function transferLeadership(founderId: number, successorId: number) {
  return withCrewLock(founderId, (f) => transferLocked(f, successorId));
}

async function transferLocked(f: MemberContext, successorId: number) {
  const founderId = f.characterId;
  if (!f.role.isFounder) throw new RpcError('NO_PERMISSION');
  const s = await targetContext(f, successorId);
  const second = (await roles(f.crewId)).filter((r) => !r.isFounder).sort((a, b) => a.rankOrder - b.rankOrder)[0];
  // Échange en deux compare-and-set ; le successeur d'abord pour qu'il n'existe jamais zéro fondateur.
  const a = await db.update('UPDATE crew_members SET role_id = ? WHERE character_id = ? AND crew_id = ? AND role_id = ?', [f.role.id, successorId, f.crewId, s.role.id]);
  if (a !== 1) throw new RpcError('CONFLICT_RETRY');
  await db.update('UPDATE crew_members SET role_id = ? WHERE character_id = ? AND crew_id = ?', [second.id, founderId, f.crewId]);
  await db.query('UPDATE crews SET founder_character_id = ? WHERE id = ?', [successorId, f.crewId]);
  await history(f.crewId, successorId, 'leadership_transferred', founderId);
  notify(successorId, { key: 'crew.nowFounder' });
  publish('crew:roleChanged', { crewId: f.crewId, characterId: successorId, roleId: f.role.id });
  audit({ actorType: 'PLAYER', actorId: founderId, action: 'crew.transfer_leadership', targetType: 'character', targetId: successorId });
  return { ok: true };
}

export async function info(characterId: number) {
  const ctx = await loadMemberContext(characterId);
  if (!ctx) return null;
  const crew = await db.single('SELECT id, name, tag, description, color_primary AS colorPrimary, color_secondary AS colorSecondary, level, reputation FROM crews WHERE id = ?', [ctx.crewId]);
  const members = await db.query<{ characterId: number; firstName: string; lastName: string; roleId: number; joinedAt: string }>(
    `SELECT cm.character_id AS characterId, ch.first_name AS firstName, ch.last_name AS lastName, cm.role_id AS roleId, cm.joined_at AS joinedAt
       FROM crew_members cm JOIN characters ch ON ch.id = cm.character_id WHERE cm.crew_id = ? ORDER BY cm.joined_at`, [ctx.crewId]);
  return {
    crew,
    me: { roleId: ctx.role.id, permissions: [...ctx.role.permissions], isFounder: ctx.role.isFounder },
    roles: (await roles(ctx.crewId)).map((r) => ({ id: r.id, name: r.name, rankOrder: r.rankOrder })),
    members: members.map((m) => ({ ...m, online: sessions.srcOf(m.characterId) !== null })),
    activeNow: presence.activeCount(ctx.crewId),
  };
}

// ── Administration par le staff (Gestion → Crews) ─────────────────────────────
// Permission gestion.crews vérifiée par l'appelant (gestionCrews.ts). Sous verrou du crew ; historique et audit.

export async function adminSetRole(crewId: number, characterId: number, roleId: number, actorAccountId: number) {
  return withCrewIdLock(crewId, async () => {
    const role = (await roles(crewId)).find((r) => r.id === roleId);
    if (!role) throw new RpcError('ROLE_NOT_FOUND');
    if (role.isFounder) throw new RpcError('USE_TRANSFER_LEADERSHIP');
    const cur = await db.single<{ role_id: number }>('SELECT role_id FROM crew_members WHERE character_id = ? AND crew_id = ?', [characterId, crewId]);
    if (!cur) throw new RpcError('NOT_SAME_CREW');
    if ((await roles(crewId)).find((r) => r.id === Number(cur.role_id))?.isFounder) throw new RpcError('USE_TRANSFER_LEADERSHIP');
    await db.update('UPDATE crew_members SET role_id = ? WHERE character_id = ? AND crew_id = ?', [roleId, characterId, crewId]);
    await history(crewId, characterId, 'role_changed', null, { roleId, by: 'staff' });
    audit({ actorType: 'ADMIN', actorId: actorAccountId, action: 'crew.admin.setRole', targetType: 'character', targetId: characterId, details: { crewId, roleId } });
    return { ok: true };
  });
}

export async function adminKick(crewId: number, characterId: number, actorAccountId: number, now: number) {
  return withCrewIdLock(crewId, async () => {
    const cur = await db.single<{ role_id: number }>('SELECT role_id FROM crew_members WHERE character_id = ? AND crew_id = ?', [characterId, crewId]);
    if (!cur) throw new RpcError('NOT_SAME_CREW');
    if ((await roles(crewId)).find((r) => r.id === Number(cur.role_id))?.isFounder) throw new RpcError('FOUNDER_MUST_TRANSFER');
    await db.update('DELETE FROM crew_members WHERE character_id = ? AND crew_id = ?', [characterId, crewId]);
    await history(crewId, characterId, 'kicked', null, { by: 'staff' });
    await membershipChanged(characterId, null, now);
    notify(characterId, { key: 'crew.kicked' });
    publish('crew:memberLeft', { crewId, characterId, reason: 'kicked' });
    audit({ actorType: 'ADMIN', actorId: actorAccountId, action: 'crew.admin.kick', targetType: 'character', targetId: characterId, details: { crewId } });
    return { ok: true };
  });
}

export async function adminAddMember(crewId: number, characterId: number, actorAccountId: number, now: number) {
  return withCrewIdLock(crewId, async () => {
    if (await db.scalar('SELECT 1 FROM crew_members WHERE character_id = ?', [characterId])) throw new RpcError('ALREADY_IN_CREW');
    if (!(await db.scalar('SELECT 1 FROM characters WHERE id = ? AND deleted_at IS NULL', [characterId]))) throw new RpcError('NOT_FOUND');
    const size = Number(await db.scalar('SELECT COUNT(*) FROM crew_members WHERE crew_id = ?', [crewId]));
    if (size >= MAX_CREW_SIZE) throw new RpcError('CREW_FULL');
    const list = await roles(crewId);
    const lowest = [...list].sort((a, b) => b.rankOrder - a.rankOrder)[0];
    if (!lowest) throw new RpcError('ROLE_NOT_FOUND');
    await db.update('INSERT INTO crew_members (character_id, crew_id, role_id) VALUES (?, ?, ?)', [characterId, crewId, lowest.id]);
    await history(crewId, characterId, 'joined', null, { by: 'staff' });
    await membershipChanged(characterId, crewId, now);
    publish('crew:memberJoined', { crewId, characterId });
    audit({ actorType: 'ADMIN', actorId: actorAccountId, action: 'crew.admin.addMember', targetType: 'character', targetId: characterId, details: { crewId } });
    return { ok: true };
  });
}

/** Dissolution : le crew passe « dissolved », les membres sont retirés (historique conservé). Banque et véhicules restent au crew. */
export async function adminDissolve(crewId: number, actorAccountId: number, now: number) {
  return withCrewIdLock(crewId, async () => {
    const n = await db.update("UPDATE crews SET status = 'dissolved', dissolved_at = UTC_TIMESTAMP(3) WHERE id = ? AND status = 'active'", [crewId]);
    if (n === 0) throw new RpcError('CREW_NOT_FOUND');
    const members = await db.query<{ character_id: number }>('SELECT character_id FROM crew_members WHERE crew_id = ?', [crewId]);
    await db.update('DELETE FROM crew_members WHERE crew_id = ?', [crewId]);
    for (const m of members) {
      const id = Number(m.character_id);
      await history(crewId, id, 'left', null, { reason: 'dissolved_by_staff' });
      await membershipChanged(id, null, now);
      notify(id, { key: 'crew.kicked' });
    }
    audit({ actorType: 'ADMIN', actorId: actorAccountId, action: 'crew.admin.dissolve', targetType: 'crew', targetId: crewId, details: { members: members.length } });
    return { ok: true, members: members.length };
  });
}
