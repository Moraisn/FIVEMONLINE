// Staff (D-114 / D-116) : grades en base, permissions vérifiées ICI pour chaque action (jamais côté client).
// Super-administrateur : ACE `fw.admin` (server.cfg) → toutes les permissions, rang 1000.
// Chaque action est écrite dans audit_logs. STATUT : compilé, non exécuté sur FXServer.
import { db, sqlTime } from '../core/db.ts';
import { RpcError } from '../core/rpc.ts';
import { logger } from '../core/log.ts';
import * as sessions from './sessions.ts';
import * as money from './money.ts';
import * as discord from './discord.ts';
import { audit } from './audit.ts';
import {
  banExpiry, canActOn, canAssignRole, canGrant, hasPermission, mergeRoles, validatePermissionList,
  type StaffPermission, type StaffRole,
} from '@domain/staff/permissions.ts';

const log = logger('staff');
const ACE_ROLE: StaffRole = { id: 0, name: 'Fondateur (ACE)', rank: 1000, permissions: ['*'] };

const bySrc = new Map<number, StaffRole | null>();

// ── Grades ───────────────────────────────────────────────────────────────────

interface RoleRow { id: number; name: string; rank_level: number; color: string; discord_role_id: string | null; permissions: string }
type Role = StaffRole & { color: string; discordRoleId: string | null };

function toRole(r: RoleRow): Role {
  const parsed = validatePermissionList(JSON.parse(r.permissions));
  return { id: r.id, name: r.name, rank: r.rank_level, color: r.color, discordRoleId: r.discord_role_id, permissions: parsed.ok ? parsed.value : [] };
}
const ROLE_COLS = 'r.id, r.name, r.rank_level, r.color, r.discord_role_id, r.permissions';

async function roleOfAccount(accountId: number): Promise<Role | null> {
  const r = await db.single<RoleRow>(
    `SELECT ${ROLE_COLS} FROM account_staff_roles a JOIN staff_roles r ON r.id = a.role_id WHERE a.account_id = ?`,
    [accountId]);
  return r ? toRole(r) : null;
}

/** Charge (ou recharge) le grade d'un joueur connecté et le publie dans son State Bag (affichage seulement). */
export async function load(src: number): Promise<void> {
  const s = sessions.get(src);
  if (!s) return;
  let role: (StaffRole & { color: string }) | null;
  if (IsPlayerAceAllowed(String(src), 'fw.admin')) role = { ...ACE_ROLE, color: '#FF3D6E' };
  else {
    // Grade attribué en base + grades liés aux rôles Discord du joueur (si la synchro est active).
    const assigned = await roleOfAccount(s.accountId);
    const discordRoles = await discord.memberRoles(discord.discordIdOf(src));
    const linked = discordRoles && discordRoles.length
      ? (await db.query<RoleRow>(`SELECT ${ROLE_COLS} FROM staff_roles r WHERE r.discord_role_id IN (?)`, [discordRoles])).map(toRole)
      : [];
    role = mergeRoles([...(assigned ? [assigned] : []), ...linked]);
  }
  bySrc.set(src, role);
  Player(src).state.set('fw:staff', role ? { name: role.name, rank: role.rank, color: role.color, permissions: role.permissions } : null, true);
}

export function forget(src: number): void {
  bySrc.delete(src);
}

export function roleOf(src: number): StaffRole | null {
  return bySrc.get(src) ?? null;
}

function rankOf(src: number): number {
  return roleOf(src)?.rank ?? 0;
}

/** Lève NO_PERMISSION si le joueur n'a pas la permission. Renvoie son compte. */
export function requirePerm(src: number, perm: StaffPermission): number {
  const s = sessions.get(src);
  if (!s || !hasPermission(roleOf(src), perm)) throw new RpcError('NO_PERMISSION');
  return s.accountId;
}

/** Fin de spectate : retour dans l'instance commune. */
export function stopSpectate(src: number) {
  requirePerm(src, 'players.spectate');
  SetPlayerRoutingBucket(String(src), 0);
  return { ok: true };
}

export function has(src: number, perm: StaffPermission): boolean {
  return hasPermission(roleOf(src), perm);
}

/** Cible en ligne + contrôle hiérarchique (on n'agit pas sur un staff de rang égal ou supérieur). */
export function target(src: number, targetSrc: number) {
  const t = sessions.get(targetSrc);
  if (!t) throw new RpcError('TARGET_OFFLINE');
  if (targetSrc !== src && !canActOn(rankOf(src), rankOf(targetSrc))) throw new RpcError('TARGET_PROTECTED');
  return t;
}

export function act(src: number, accountId: number, action: string, targetSrc: number | null, details: Record<string, unknown> = {}) {
  const t = targetSrc === null ? undefined : sessions.get(targetSrc);
  audit({ actorType: 'ADMIN', actorId: accountId, action: `staff.${action}`, targetType: t ? 'ACCOUNT' : undefined, targetId: t?.accountId, details: { src, targetSrc, ...details } });
}

// ── Lecture ──────────────────────────────────────────────────────────────────

export function me(src: number) {
  const r = roleOf(src);
  return r ? { name: r.name, rank: r.rank, permissions: r.permissions } : null;
}

export async function players(src: number) {
  requirePerm(src, 'players.view');
  const out = [];
  for (const s of sessions.all()) {
    const ch = s.characterId ? await db.single<{ first_name: string; last_name: string }>('SELECT first_name, last_name FROM characters WHERE id = ?', [s.characterId]) : null;
    const role = roleOf(s.src);
    out.push({
      src: s.src, accountId: s.accountId, name: GetPlayerName(String(s.src)), ping: GetPlayerPing(String(s.src)),
      character: ch ? `${ch.first_name} ${ch.last_name}` : null, characterId: s.characterId, crewId: s.crewId,
      staff: role ? { name: role.name, rank: role.rank } : null,
    });
  }
  return out.sort((a, b) => a.src - b.src);
}

export async function sanctionsOf(src: number, accountId: number) {
  requirePerm(src, 'players.view');
  return db.query('SELECT id, kind, reason, issued_by, issued_at, expires_at, revoked_at FROM sanctions WHERE account_id = ? ORDER BY issued_at DESC LIMIT 50', [accountId]);
}

// ── Actions sur un joueur ────────────────────────────────────────────────────

export function pedCoords(src: number) {
  const [x, y, z] = GetEntityCoords(GetPlayerPed(String(src)));
  return { x, y, z };
}

/** Position avant un « ramener » (commande /return, bouton « Renvoyer »). Mémoire seulement. */
export const lastPositions = new Map<number, { x: number; y: number; z: number }>();

export function goto(src: number, targetSrc: number) {
  const acc = requirePerm(src, 'players.teleport');
  target(src, targetSrc);
  SetPlayerRoutingBucket(String(src), GetPlayerRoutingBucket(String(targetSrc)));
  const p = pedCoords(targetSrc);
  SetEntityCoords(GetPlayerPed(String(src)), p.x, p.y, p.z + 1.0, false, false, false, false);
  act(src, acc, 'goto', targetSrc);
  return { ok: true };
}

export function bring(src: number, targetSrc: number) {
  const acc = requirePerm(src, 'players.teleport');
  target(src, targetSrc);
  lastPositions.set(targetSrc, pedCoords(targetSrc));
  SetPlayerRoutingBucket(String(targetSrc), GetPlayerRoutingBucket(String(src)));
  const p = pedCoords(src);
  SetEntityCoords(GetPlayerPed(String(targetSrc)), p.x, p.y, p.z + 1.0, false, false, false, false);
  act(src, acc, 'bring', targetSrc);
  return { ok: true };
}

export function freeze(src: number, targetSrc: number, frozen: boolean) {
  const acc = requirePerm(src, 'players.freeze');
  target(src, targetSrc);
  FreezeEntityPosition(GetPlayerPed(String(targetSrc)), frozen);
  act(src, acc, frozen ? 'freeze' : 'unfreeze', targetSrc);
  return { ok: true };
}

export function heal(src: number, targetSrc: number) {
  const acc = requirePerm(src, 'players.heal');
  target(src, targetSrc);
  emitNet('fw:staff:heal', targetSrc); // fw-admin/client : soin appliqué par le client ciblé (ordre serveur)
  act(src, acc, 'heal', targetSrc);
  return { ok: true };
}

export function spectate(src: number, targetSrc: number) {
  const acc = requirePerm(src, 'players.spectate');
  target(src, targetSrc);
  // Même instance que la cible (sinon l'entité n'est pas streamée) ; fw-admin remet le bucket 0 en sortie.
  SetPlayerRoutingBucket(String(src), GetPlayerRoutingBucket(String(targetSrc)));
  act(src, acc, 'spectate', targetSrc);
  return { coords: pedCoords(targetSrc), bucket: GetPlayerRoutingBucket(String(targetSrc)) };
}

export async function kick(src: number, targetSrc: number, reason: string) {
  const acc = requirePerm(src, 'players.kick');
  const t = target(src, targetSrc);
  await db.insert('INSERT INTO sanctions (account_id, kind, reason, issued_by) VALUES (?, ?, ?, ?)', [t.accountId, 'kick', reason, acc]);
  act(src, acc, 'kick', targetSrc, { reason });
  DropPlayer(String(targetSrc), `Expulsé par le staff : ${reason}`);
  return { ok: true };
}

export async function warn(src: number, targetSrc: number, reason: string) {
  const acc = requirePerm(src, 'sanctions.warn');
  const t = target(src, targetSrc);
  await db.insert('INSERT INTO sanctions (account_id, kind, reason, issued_by) VALUES (?, ?, ?, ?)', [t.accountId, 'warn', reason, acc]);
  act(src, acc, 'warn', targetSrc, { reason });
  emitNet('fw:notify', targetSrc, { kind: 'police', key: 'staff.warned', reason });
  return { ok: true };
}

export async function ban(src: number, targetAccountId: number, reason: string, hours: number | null, now: number) {
  const acc = requirePerm(src, 'sanctions.ban');
  let expires: number | null;
  try { expires = banExpiry(now, hours); } catch { throw new RpcError('INVALID_DURATION'); }
  // Cible en ligne ou hors ligne : contrôle hiérarchique sur le grade enregistré.
  const online = [...sessions.all()].find((s) => s.accountId === targetAccountId);
  const targetRank = online ? rankOf(online.src) : (await roleOfAccount(targetAccountId))?.rank ?? 0;
  if (!canActOn(rankOf(src), targetRank)) throw new RpcError('TARGET_PROTECTED');
  const exists = await db.scalar('SELECT 1 FROM user_accounts WHERE id = ?', [targetAccountId]);
  if (!exists) throw new RpcError('NOT_FOUND');
  await db.insert('INSERT INTO sanctions (account_id, kind, reason, issued_by, expires_at) VALUES (?, ?, ?, ?, ?)',
    [targetAccountId, 'ban', reason, acc, expires === null ? null : sqlTime(expires)]);
  audit({ actorType: 'ADMIN', actorId: acc, action: 'staff.ban', targetType: 'ACCOUNT', targetId: targetAccountId, details: { reason, hours } });
  if (online) DropPlayer(String(online.src), `Banni : ${reason}${hours === null ? ' (définitif)' : ` (${hours} h)`}`);
  return { ok: true };
}

export async function unban(src: number, sanctionId: number) {
  const acc = requirePerm(src, 'sanctions.unban');
  const n = await db.update("UPDATE sanctions SET revoked_at = UTC_TIMESTAMP(3) WHERE id = ? AND kind = 'ban' AND revoked_at IS NULL", [sanctionId]);
  if (n === 0) throw new RpcError('NOT_FOUND');
  audit({ actorType: 'ADMIN', actorId: acc, action: 'staff.unban', targetType: 'SANCTION', targetId: sanctionId });
  return { ok: true };
}

export async function adjustMoney(src: number, targetSrc: number, account: 'cash' | 'bank', amount: number, requestId: string) {
  const acc = requirePerm(src, 'money.give');
  const t = target(src, targetSrc);
  if (!t.characterId) throw new RpcError('NO_CHARACTER');
  const r = await money.staffAdjust(t.characterId, account, amount, `staff:${acc}:${requestId}`, acc);
  act(src, acc, 'money', targetSrc, { account, amount, txId: r.txId, replayed: r.replayed });
  return r;
}

// ── Annonces et reports ──────────────────────────────────────────────────────

export function announce(src: number, message: string) {
  const acc = requirePerm(src, 'announce');
  emitNet('fw:announce', -1, { message, by: roleOf(src)?.name ?? 'Staff' });
  act(src, acc, 'announce', null, { message });
  return { ok: true };
}

function notifyStaff(event: string, payload: unknown) {
  for (const s of sessions.all()) if (has(s.src, 'reports.handle')) emitNet(event, s.src, payload);
}

export async function createReport(src: number, message: string) {
  const s = sessions.get(src);
  if (!s) throw new RpcError('NO_SESSION');
  const open = await db.scalar<number>("SELECT COUNT(*) FROM staff_reports WHERE reporter_account = ? AND status <> 'closed'", [s.accountId]);
  if ((open ?? 0) >= 1) throw new RpcError('REPORT_ALREADY_OPEN');
  const id = await db.insert('INSERT INTO staff_reports (reporter_account, reporter_character, message) VALUES (?, ?, ?)', [s.accountId, s.characterId, message]);
  notifyStaff('fw:staff:report', { id, src, name: GetPlayerName(String(src)), message });
  return { id };
}

export async function reports(src: number) {
  requirePerm(src, 'reports.handle');
  const rows = await db.query<{ reporter_account: number }>("SELECT id, reporter_account, reporter_character, message, status, claimed_by, created_at FROM staff_reports WHERE status <> 'closed' ORDER BY created_at ASC LIMIT 100");
  // Identifiant serveur du joueur s'il est connecté (bouton « Aller au joueur »).
  const online = new Map([...sessions.all()].map((x) => [x.accountId, x.src]));
  return rows.map((r) => ({ ...r, src: online.get(r.reporter_account) ?? null }));
}

export async function claimReport(src: number, id: number) {
  const acc = requirePerm(src, 'reports.handle');
  const n = await db.update("UPDATE staff_reports SET status = 'claimed', claimed_by = ? WHERE id = ? AND status = 'open'", [acc, id]);
  if (n === 0) throw new RpcError('ALREADY_CLAIMED');
  audit({ actorType: 'ADMIN', actorId: acc, action: 'staff.report.claim', targetType: 'REPORT', targetId: id });
  notifyStaff('fw:staff:reportUpdated', { id, status: 'claimed' });
  return { ok: true };
}

export async function closeReport(src: number, id: number) {
  const acc = requirePerm(src, 'reports.handle');
  const n = await db.update("UPDATE staff_reports SET status = 'closed', closed_at = UTC_TIMESTAMP(3) WHERE id = ? AND status <> 'closed'", [id]);
  if (n === 0) throw new RpcError('NOT_FOUND');
  audit({ actorType: 'ADMIN', actorId: acc, action: 'staff.report.close', targetType: 'REPORT', targetId: id });
  notifyStaff('fw:staff:reportUpdated', { id, status: 'closed' });
  return { ok: true };
}

// ── Grades ───────────────────────────────────────────────────────────────────

export async function roles(src: number) {
  requirePerm(src, 'menu');
  const rows = await db.query<RoleRow>(`SELECT ${ROLE_COLS} FROM staff_roles r ORDER BY r.rank_level DESC`);
  return rows.map(toRole);
}

// ── Gestion → Permissions (grades + liaison Discord) ─────────────────────────

/** Grades, rôles du serveur Discord et permissions connues, pour l'écran Permissions. */
export async function permissionsPage(src: number) {
  requirePerm(src, 'gestion.permissions');
  return { roles: await roles(src), discordRoles: await discord.guildRoles(), discordActive: discord.isActive(), myRank: rankOf(src) };
}

export async function saveRole(src: number, input: { id?: number; name: string; rank: number; color: string; discordRoleId: string | null; permissions: string[] }) {
  const acc = requirePerm(src, 'gestion.permissions');
  const me = roleOf(src);
  const myRank = rankOf(src);
  const perms = validatePermissionList(input.permissions);
  if (!perms.ok) throw new RpcError('INVALID_PERMISSIONS');
  // On ne crée / modifie que des grades strictement inférieurs au sien, sans donner plus que ses propres droits.
  if (input.rank >= myRank) throw new RpcError('TARGET_PROTECTED');
  if (!canGrant(me, perms.value)) throw new RpcError('CANNOT_GRANT');
  if (input.id) {
    const current = await db.single<{ rank_level: number }>('SELECT rank_level FROM staff_roles WHERE id = ?', [input.id]);
    if (!current) throw new RpcError('NOT_FOUND');
    if (current.rank_level >= myRank) throw new RpcError('TARGET_PROTECTED');
    await db.update('UPDATE staff_roles SET name = ?, rank_level = ?, color = ?, discord_role_id = ?, permissions = ? WHERE id = ?',
      [input.name, input.rank, input.color, input.discordRoleId, JSON.stringify(perms.value), input.id]);
  } else {
    input.id = await db.insert('INSERT INTO staff_roles (name, rank_level, color, discord_role_id, permissions) VALUES (?, ?, ?, ?, ?)',
      [input.name, input.rank, input.color, input.discordRoleId, JSON.stringify(perms.value)]);
  }
  audit({ actorType: 'ADMIN', actorId: acc, action: 'gestion.role.save', targetType: 'STAFF_ROLE', targetId: input.id, details: { ...input, permissions: perms.value } });
  await reloadAll();
  return permissionsPage(src);
}

export async function deleteRole(src: number, id: number) {
  const acc = requirePerm(src, 'gestion.permissions');
  const current = await db.single<{ rank_level: number }>('SELECT rank_level FROM staff_roles WHERE id = ?', [id]);
  if (!current) throw new RpcError('NOT_FOUND');
  if (current.rank_level >= rankOf(src)) throw new RpcError('TARGET_PROTECTED');
  const used = await db.scalar<number>('SELECT COUNT(*) FROM account_staff_roles WHERE role_id = ?', [id]);
  if ((used ?? 0) > 0) throw new RpcError('ROLE_IN_USE');
  await db.update('DELETE FROM staff_roles WHERE id = ?', [id]);
  audit({ actorType: 'ADMIN', actorId: acc, action: 'gestion.role.delete', targetType: 'STAFF_ROLE', targetId: id });
  await reloadAll();
  return permissionsPage(src);
}

/**
 * Démarrage : lie le rôle Discord « toutes permissions » (server.cfg : fw_discord_admin_role) au grade Fondateur
 * (rang 100, « * »), s'il n'est pas déjà lié à un grade. Modifiable ensuite dans Gestion → Permissions.
 */
export async function bootstrapDiscordAdmin(): Promise<void> {
  const roleId = discord.adminRoleId();
  if (!/^\d{17,20}$/.test(roleId)) return;
  const linked = await db.scalar<number>('SELECT COUNT(*) FROM staff_roles WHERE discord_role_id = ?', [roleId]);
  if ((linked ?? 0) > 0) return;
  const n = await db.update("UPDATE staff_roles SET discord_role_id = ? WHERE permissions = JSON_ARRAY('*') AND discord_role_id IS NULL ORDER BY rank_level DESC LIMIT 1", [roleId]);
  if (n > 0) log.info('discord admin role linked to founder rank', { roleId });
  else log.warn('no free full-permission rank to link the discord admin role');
}

/** Recharge les grades de tous les joueurs connectés (changement de grade, rafraîchissement Discord). */
export async function reloadAll(): Promise<void> {
  for (const s of sessions.all()) await load(s.src).catch((e) => log.warn('reload failed', String(e)));
}

export async function setRole(src: number, targetAccountId: number, roleId: number | null) {
  const acc = requirePerm(src, 'staff.manage');
  const current = (await roleOfAccount(targetAccountId))?.rank ?? 0;
  const next = roleId === null ? 0 : (await db.single<{ rank_level: number }>('SELECT rank_level FROM staff_roles WHERE id = ?', [roleId]))?.rank_level;
  if (next === undefined) throw new RpcError('NOT_FOUND');
  if (!canAssignRole(rankOf(src), current, next)) throw new RpcError('TARGET_PROTECTED');
  if (roleId === null) await db.update('DELETE FROM account_staff_roles WHERE account_id = ?', [targetAccountId]);
  else await db.update('INSERT INTO account_staff_roles (account_id, role_id, granted_by) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE role_id = VALUES(role_id), granted_by = VALUES(granted_by), granted_at = UTC_TIMESTAMP(3)',
    [targetAccountId, roleId, acc]);
  audit({ actorType: 'ADMIN', actorId: acc, action: 'staff.role.set', targetType: 'ACCOUNT', targetId: targetAccountId, details: { roleId } });
  const online = [...sessions.all()].find((s) => s.accountId === targetAccountId);
  if (online) await load(online.src).catch((e) => log.warn('reload role failed', String(e)));
  return { ok: true };
}
