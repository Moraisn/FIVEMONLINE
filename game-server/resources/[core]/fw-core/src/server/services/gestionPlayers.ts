// Gestion → Joueurs (écran repris de Vision) : liste des personnages, fiche (comptes liés, argent, sanctions,
// inventaire modifiable, véhicules, instance, logs), sanctions. Permissions : players.view (lecture),
// players.inventory (inventaire), sanctions.* (sanctions). STATUT : compilé, non exécuté avec un client.
import { db } from '../core/db.ts';
import { RpcError } from '../core/rpc.ts';
import * as sessions from './sessions.ts';
import * as staff from './staff.ts';
import * as inventory from './inventory.ts';
import * as vehicles from './vehicles.ts';
import { audit } from './audit.ts';
import type { Category } from '@domain/inventory/inventory.ts';

const CATS: Category[] = ['items', 'weapons', 'clothes', 'keys'];
/** Numéro de case stable pour l'écran Vision (un seul nombre) : catégorie, ligne, colonne. */
export const slotNumber = (c: Category, x: number, y: number) => CATS.indexOf(c) * 100_000 + y * 4 + x;
export function slotFromNumber(n: number): { category: Category; at: { x: number; y: number } } | null {
  const ci = Math.floor(n / 100_000), rest = n % 100_000;
  const category = CATS[ci];
  if (!category || rest < 0) return null;
  return { category, at: { x: rest % 4, y: Math.floor(rest / 4) } };
}

interface Row {
  id: number; account_id: number; first_name: string; last_name: string; created_at: string; last_seen: string | null;
  discord: string | null; license: string | null; crew: string | null; bank: number | null; cash: number | null; warns: number; banned: number; playtime: number | null;
}

const LIST_SQL = `
  SELECT c.id, c.account_id, c.first_name, c.last_name, c.created_at, a.last_seen_at AS last_seen,
    (SELECT value FROM account_identifiers WHERE account_id = c.account_id AND kind = 'discord' LIMIT 1) AS discord,
    (SELECT value FROM account_identifiers WHERE account_id = c.account_id AND kind IN ('license2','license') ORDER BY kind DESC LIMIT 1) AS license,
    (SELECT cr.name FROM crew_members cm JOIN crews cr ON cr.id = cm.crew_id WHERE cm.character_id = c.id) AS crew,
    (SELECT balance FROM ledger_accounts WHERE owner_type = 'PLAYER' AND owner_id = c.id AND kind = 'bank') AS bank,
    (SELECT balance FROM ledger_accounts WHERE owner_type = 'PLAYER' AND owner_id = c.id AND kind = 'cash') AS cash,
    (SELECT COUNT(*) FROM sanctions WHERE account_id = c.account_id AND kind = 'warn' AND revoked_at IS NULL) AS warns,
    (SELECT COUNT(*) FROM sanctions WHERE account_id = c.account_id AND kind = 'ban' AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at > UTC_TIMESTAMP(3))) AS banned,
    (SELECT SUM(TIMESTAMPDIFF(MINUTE, started_at, COALESCE(ended_at, UTC_TIMESTAMP(3)))) FROM game_sessions WHERE account_id = c.account_id) AS playtime
  FROM characters c JOIN user_accounts a ON a.id = c.account_id
  WHERE c.deleted_at IS NULL`;

const day = (v: string | Date | null) => (v ? (v instanceof Date ? v.toISOString() : String(v)).slice(0, 10) : '');

function online(characterId: number) {
  const src = sessions.srcOf(characterId);
  return { online: src !== null, source: src ?? undefined };
}

function summary(r: Row) {
  const o = online(r.id);
  return {
    id: r.id, ...o, name: `${r.first_name} ${r.last_name}`, discord: (r.discord ?? '').replace(/^discord:/, ''), identifier: r.license ?? '',
    dateCreation: day(r.created_at), lastConnection: o.online ? 'En ligne' : day(r.last_seen), playtime: Number(r.playtime ?? 0),
    warns: Number(r.warns), crew: r.crew ?? '—', job: '—', bank: Number(r.bank ?? 0), cash: Number(r.cash ?? 0),
    status: Number(r.banned) > 0 ? 'Banni' : 'Actif', image: '',
    characters: [], vehicles: [], instances: [], inventory: [], premium: { status: '', vcoins: 0, history: [] },
  };
}

export async function list(src: number) {
  staff.requirePerm(src, 'players.view');
  const rows = await db.query<Row>(`${LIST_SQL} ORDER BY a.last_seen_at DESC, c.id DESC LIMIT 500`);
  return rows.map(summary);
}

export async function detail(src: number, characterId: number) {
  staff.requirePerm(src, 'players.view');
  const r = await db.single<Row>(`${LIST_SQL} AND c.id = ?`, [characterId]);
  if (!r) throw new RpcError('NOT_FOUND');
  const base = summary(r);
  const chars = await db.query<{ id: number; first_name: string; last_name: string }>(
    'SELECT id, first_name, last_name FROM characters WHERE account_id = ? AND deleted_at IS NULL ORDER BY slot', [r.account_id]);
  const inv = await inventory.view(characterId);
  const vehs = await vehicles.list(characterId);
  const logs = await db.query<{ at: string | Date; action: string; details: string | null }>(
    "SELECT at, action, details FROM audit_logs WHERE (actor_type = 'PLAYER' AND actor_id = ?) OR (target_type = 'CHARACTER' AND target_id = ?) ORDER BY id DESC LIMIT 60",
    [String(characterId), String(characterId)]);
  const bucket = base.online ? GetPlayerRoutingBucket(String(base.source)) : 0;
  return {
    ...base,
    characters: chars.map((c) => ({ id: c.id, firstname: c.first_name, lastname: c.last_name })),
    inventory: inv.items.map((i) => ({ slot: slotNumber(i.type, i.position.x, i.position.y), name: i.label, count: i.count, type: i.type })),
    vehicles: vehs.map((v) => ({ model: `${v.label} · ${v.plate}`, plate: v.plate })),
    instances: bucket !== 0 ? [{ id: bucket, name: `Instance ${bucket}`, canTp: staff.has(src, 'players.teleport') }] : [],
    serverLogs: logs.map((l) => ({ date: (l.at instanceof Date ? l.at.toISOString() : String(l.at)).slice(0, 16).replace('T', ' '), action: l.action })),
  };
}

/** Quantité d'une case (0 = retirer). Au-dessus de la quantité actuelle : ajout du même objet (même méta). */
export async function setItemAmount(src: number, characterId: number, slot: number, count: number) {
  const acc = staff.requirePerm(src, 'players.inventory');
  const loc = slotFromNumber(slot);
  if (!loc) throw new RpcError('NOT_FOUND');
  const cur = (await inventory.view(characterId)).items.find((i) => i.type === loc.category && i.position.x === loc.at.x && i.position.y === loc.at.y);
  if (!cur) throw new RpcError('NOT_FOUND');
  if (count < cur.count) await inventory.staffRemove(characterId, loc.category, loc.at, cur.count - count);
  else if (count > cur.count) await inventory.giveItem(characterId, cur.name, count - cur.count, cur.metadatas as Record<string, unknown>);
  audit({ actorType: 'ADMIN', actorId: acc, action: 'staff.item.set', targetType: 'CHARACTER', targetId: characterId, details: { name: cur.name, from: cur.count, to: count } });
  return { ok: true };
}

async function accountOf(characterId: number) {
  const r = await db.single<{ account_id: number }>('SELECT account_id FROM characters WHERE id = ?', [characterId]);
  if (!r) throw new RpcError('NOT_FOUND');
  return Number(r.account_id);
}

export async function ban(src: number, characterId: number, reason: string, hours: number | null, now: number) {
  return staff.ban(src, await accountOf(characterId), reason, hours, now);
}

export async function unban(src: number, characterId: number) {
  staff.requirePerm(src, 'sanctions.unban');
  const accountId = await accountOf(characterId);
  const bans = await db.query<{ id: number }>("SELECT id FROM sanctions WHERE account_id = ? AND kind = 'ban' AND revoked_at IS NULL", [accountId]);
  for (const b of bans) await staff.unban(src, b.id);
  return { ok: true, revoked: bans.length };
}

/** Avertissement en ligne ou hors ligne (contrôle hiérarchique sur le grade enregistré). */
export async function warn(src: number, characterId: number, reason: string) {
  const s = sessions.srcOf(characterId);
  if (s !== null) return staff.warn(src, s, reason);
  const acc = staff.requirePerm(src, 'sanctions.warn');
  const accountId = await accountOf(characterId);
  await db.insert('INSERT INTO sanctions (account_id, kind, reason, issued_by) VALUES (?, ?, ?, ?)', [accountId, 'warn', reason, acc]);
  audit({ actorType: 'ADMIN', actorId: acc, action: 'staff.warn', targetType: 'ACCOUNT', targetId: accountId, details: { reason, offline: true } });
  return { ok: true };
}
