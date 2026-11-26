// Gestion → Crews (structure de l'écran Vision, adaptée à nos crews) : liste, fiche, édition (nom, tag, couleur,
// devise, logo, niveau, XP, réputation), membres (grade, exclure, ajouter), dissolution. Permission gestion.crews.
// STATUT : compilé, non exécuté avec un client.
import { db, isDuplicate } from '../core/db.ts';
import { RpcError } from '../core/rpc.ts';
import * as sessions from './sessions.ts';
import * as staff from './staff.ts';
import * as crews from './crews.ts';
import * as ledger from '../repo/ledger.ts';
import { audit } from './audit.ts';
import { validateCrewIdentity } from '@domain/crews/registry.ts';

interface CrewRow { id: number; name: string; tag: string; description: string; logo_url: string | null; color_primary: string; level: number; xp: number; reputation: number; founder: string | null; members: number; created_at: string }

const CREW_SQL = `SELECT c.id, c.name, c.tag, c.description, c.logo_url, c.color_primary, c.level, c.xp, c.reputation, c.created_at,
  (SELECT CONCAT(ch.first_name, ' ', ch.last_name) FROM characters ch WHERE ch.id = c.founder_character_id) AS founder,
  (SELECT COUNT(*) FROM crew_members cm WHERE cm.crew_id = c.id) AS members
  FROM crews c WHERE c.status = 'active'`;

const view = (r: CrewRow) => ({
  id: r.id, name: r.name, tag: r.tag, description: r.description ?? '', logo: r.logo_url ?? '', color: r.color_primary,
  level: Number(r.level), xp: Number(r.xp), reputation: Number(r.reputation), founder: r.founder ?? '—', members: Number(r.members),
  createdAt: String(r.created_at).slice(0, 10),
});

export async function list(src: number) {
  staff.requirePerm(src, 'gestion.crews');
  return (await db.query<CrewRow>(`${CREW_SQL} ORDER BY c.name`)).map(view);
}

export async function detail(src: number, crewId: number) {
  staff.requirePerm(src, 'gestion.crews');
  const r = await db.single<CrewRow>(`${CREW_SQL} AND c.id = ?`, [crewId]);
  if (!r) throw new RpcError('CREW_NOT_FOUND');
  const roles = await crews.rolesOf(crewId);
  const members = await db.query<{ character_id: number; first_name: string; last_name: string; role_id: number; joined_at: string }>(
    `SELECT cm.character_id, ch.first_name, ch.last_name, cm.role_id, cm.joined_at FROM crew_members cm JOIN characters ch ON ch.id = cm.character_id
      WHERE cm.crew_id = ? ORDER BY cm.joined_at`, [crewId]);
  const vehicles = await db.query<{ model: string; plate: string; status: string }>("SELECT model, plate, status FROM vehicles WHERE owner_type = 'CREW' AND owner_id = ? AND status <> 'destroyed'", [crewId]);
  const bank = await ledger.balance(await ledger.ensureAccount('CREW', crewId, 'bank'));
  return {
    ...view(r), bank,
    roles: roles.map((x) => ({ id: x.id, name: x.name, rankOrder: x.rankOrder, isFounder: x.isFounder })),
    members: members.map((m) => ({ id: Number(m.character_id), fname: m.first_name, lname: m.last_name, roleId: Number(m.role_id),
      joinedAt: String(m.joined_at).slice(0, 10), online: sessions.srcOf(Number(m.character_id)) !== null })),
    vehicles: vehicles.map((v) => ({ vehName: v.model, plate: v.plate, status: v.status })),
  };
}

export async function save(src: number, input: { id: number; name: string; tag: string; color: string; description: string; logo: string; level: number; xp: number; reputation: number }) {
  const acc = staff.requirePerm(src, 'gestion.crews');
  if (validateCrewIdentity(input.name, input.tag)) throw new RpcError('INVALID_NAME');
  if (!/^#[0-9a-fA-F]{6}$/.test(input.color)) throw new RpcError('INVALID_COLOR');
  if (input.logo !== '' && !/^https:\/\/[^\s"'<>]{3,250}$/.test(input.logo)) throw new RpcError('INVALID_IMAGE');
  try {
    const n = await crews.withCrewIdLock(input.id, () => db.update(
      "UPDATE crews SET name = ?, tag = ?, color_primary = ?, description = ?, logo_url = ?, level = ?, xp = ?, reputation = ? WHERE id = ? AND status = 'active'",
      [input.name, input.tag, input.color, input.description, input.logo || null, input.level, input.xp, input.reputation, input.id]));
    if (n === 0) throw new RpcError('CREW_NOT_FOUND');
  } catch (e) {
    if (isDuplicate(e, 'name') || isDuplicate(e, 'tag')) throw new RpcError('NAME_TAKEN');
    throw e;
  }
  audit({ actorType: 'ADMIN', actorId: acc, action: 'crew.admin.save', targetType: 'crew', targetId: input.id, details: { name: input.name, tag: input.tag, level: input.level, xp: input.xp } });
  await crews.refreshPublic(input.id);
  return detail(src, input.id);
}

export async function setRole(src: number, crewId: number, characterId: number, roleId: number) {
  const acc = staff.requirePerm(src, 'gestion.crews');
  await crews.adminSetRole(crewId, characterId, roleId, acc);
  return detail(src, crewId);
}

export async function kick(src: number, crewId: number, characterId: number, now: number) {
  const acc = staff.requirePerm(src, 'gestion.crews');
  await crews.adminKick(crewId, characterId, acc, now);
  return detail(src, crewId);
}

export async function addMember(src: number, crewId: number, characterId: number, now: number) {
  const acc = staff.requirePerm(src, 'gestion.crews');
  await crews.adminAddMember(crewId, characterId, acc, now);
  return detail(src, crewId);
}

export async function dissolve(src: number, crewId: number, now: number) {
  const acc = staff.requirePerm(src, 'gestion.crews');
  return crews.adminDissolve(crewId, acc, now);
}
