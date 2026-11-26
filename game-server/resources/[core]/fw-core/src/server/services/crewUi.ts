// Écrans de crew repris de Vision : menu radial (F1), gestion du crew (orgaManagement), création (activityCreationMenu).
// Ce module ne fait que traduire nos crews (services/crews.ts) au format de ces écrans ; toutes les règles
// (permissions de grade, hiérarchie, anti-escalade) sont vérifiées ici ou dans crews.ts. STATUT : compilé, non exécuté avec un client.
import { db } from '../core/db.ts';
import { RpcError } from '../core/rpc.ts';
import * as sessions from './sessions.ts';
import * as crews from './crews.ts';
import * as vehicles from './vehicles.ts';
import { audit } from './audit.ts';
import * as progression from './progression.ts';
import { progressOf } from '@domain/character/progression.ts';
import { CREW_PERMISSIONS, isPermission, type CrewPermission } from '@domain/crews/permissions.ts';

/** Palette de Vision (staticData de l'écran de création). */
export const CREW_COLORS = ['#A439A2', '#198D31', '#10561F', '#186E94', '#091B51', '#722E21', '#452019', '#DF6F21', '#44C9E5', '#FFFFFF',
  '#A9D4AE', '#ECCA32', '#AA1E1E', '#151515', '#149690', '#BA7F22', '#6399E0', '#B34141', '#12583A', '#717171'];

const PERM_LABELS: Record<CrewPermission, [string, number]> = {
  'members.invite': ['Recruter un joueur', 2], 'members.kick': ['Exclure un joueur', 2], 'members.manage_roles': ['Promouvoir / rétrograder, gérer les grades', 2],
  'crew.settings': ['Modifier le crew (couleur, devise)', 3], 'bank.view': ['Voir la banque du crew', 3], 'bank.deposit': ['Déposer sur la banque', 3],
  'bank.withdraw': ['Retirer de la banque', 3], 'spend.general': ['Dépenses générales', 3], 'vehicle.buy': ['Acheter des véhicules', 3],
  'vehicle.sell': ['Vendre des véhicules', 3], 'garage.access': ['Utiliser les véhicules du crew', 3], 'property.buy': ['Acheter des propriétés', 3],
  'property.sell': ['Vendre des propriétés', 3], 'business.access': ['Accès aux entreprises', 3], 'business.manage': ['Gérer les entreprises', 3],
  'stock.access': ['Accès aux stocks', 3], 'diplomacy.manage': ['Diplomatie', 3], 'war.declare': ['Déclarer une guerre', 3],
};

type Role = Awaited<ReturnType<typeof crews.rolesOf>>[number];
/** Grade affiché (Vision : plus grand = plus haut) à partir de rankOrder (0 = fondateur). */
const gradeOf = (list: Role[], r: Role) => list.length - 1 - list.findIndex((x) => x.id === r.id);

async function context(characterId: number) {
  const ctx = await crews.loadMemberContext(characterId);
  if (!ctx) throw new RpcError('NOT_IN_CREW');
  return ctx;
}

/** Données du radial (barre de crew). */
export async function radial(characterId: number) {
  const ctx = await crews.loadMemberContext(characterId);
  if (!ctx) return null;
  const c = await db.single<{ name: string; tag: string; color_primary: string; level: number; xp: number }>('SELECT name, tag, color_primary, level, xp FROM crews WHERE id = ?', [ctx.crewId]);
  const pr = progressOf(Number(c?.xp ?? 0), progression.crewCurve());
  return { crew: c?.name ?? 'Crew', tag: c?.tag ?? '', color: c?.color_primary ?? '#33963C', level: pr.level, xp: pr.current, next: pr.needed,
    role: ctx.role.name, canManage: ctx.can('members.manage_roles') || ctx.can('crew.settings') || ctx.can('members.kick'), canInvite: ctx.can('members.invite') };
}

/** Écran de gestion (format OrgaManagementData de Vision). */
export async function screen(characterId: number) {
  const ctx = await context(characterId);
  const info = await crews.info(characterId);
  if (!info) throw new RpcError('NOT_IN_CREW');
  const list = await crews.rolesOf(ctx.crewId);
  const crew = info.crew as { name: string; tag: string; description: string; colorPrimary: string; level: number; reputation: number };
  const roleById = new Map(list.map((r) => [r.id, r]));
  const vehs = (await vehicles.list(characterId)).filter((v) => v.owner === 'CREW');
  const canManage = ctx.can('members.manage_roles');
  return {
    type: 'crew', crewType: 'normal', name: crew.name, label: crew.name, devise: crew.description ?? '',
    colorsList: CREW_COLORS, color: Math.max(0, CREW_COLORS.indexOf(crew.colorPrimary)), menuColor: `${crew.colorPrimary}4D`,
    nextRankPercent: 0,
    infos: [
      { label: 'Niveau', value: crew.level }, { label: 'Réputation', value: crew.reputation },
      { label: 'Membres actifs', value: info.activeNow ?? 0 },
    ],
    permissions: list.filter((r) => !r.isFounder).map((r) => ({
      edit: canManage && (ctx.role.isFounder || r.rankOrder > ctx.role.rankOrder), editRoleName: canManage, id: 1,
      grade: gradeOf(list, r), gradeName: r.name, fname: r.name, lname: '',
      permission: CREW_PERMISSIONS.map((p) => ({ fname: PERM_LABELS[p][0], idname: p, lname: '', id: PERM_LABELS[p][1], IsAcces: r.permissions.has(p) })),
    })),
    canManageGrades: canManage, ownGrade: gradeOf(list, ctx.role), maxRank: list.length - 1,
    rankLabels: Object.fromEntries(list.map((r) => [String(gradeOf(list, r)), r.name])),
    members: info.members.map((m) => {
      const r = roleById.get(m.roleId);
      return {
        identifier: String(m.characterId), id: m.characterId, fname: m.firstName, lname: m.lastName, time: 0, xp: 0,
        rank: r ? gradeOf(list, r) : 0,
        Information: { mugshot: '', roles: r?.name ?? '', seniority: String(m.joinedAt).slice(0, 10), speciality: '', status: m.online, classements: [] },
      };
    }),
    properties: [], territories: [],
    vehs: vehs.map((v) => ({ vehName: v.label, pounded: v.status === 'impounded', plate: v.plate })),
  };
}

export async function updateSettings(characterId: number, colorIndex: number, devise: string) {
  const ctx = await context(characterId);
  if (!ctx.can('crew.settings')) throw new RpcError('NO_PERMISSION');
  const color = CREW_COLORS[colorIndex];
  if (!color) throw new RpcError('INVALID_COLOR');
  await db.update('UPDATE crews SET color_primary = ?, description = ? WHERE id = ?', [color, devise.slice(0, 1000), ctx.crewId]);
  audit({ actorType: 'PLAYER', actorId: characterId, action: 'crew.settings', targetType: 'crew', targetId: ctx.crewId, details: { color } });
  await crews.refreshPublic(ctx.crewId);
  return { ok: true };
}

/** Permissions d'un grade : grade strictement inférieur au sien, et jamais une permission qu'on n'a pas (sauf fondateur). */
export function saveRolePermissions(characterId: number, roleName: string, perms: Record<string, boolean>, rename: string | null) {
  return crews.withCrewLock(characterId, async (ctx) => {
    if (!ctx.can('members.manage_roles')) throw new RpcError('NO_PERMISSION');
    const list = await crews.rolesOf(ctx.crewId);
    const role = list.find((r) => r.name.toLowerCase() === roleName.toLowerCase());
    if (!role || role.isFounder) throw new RpcError('NOT_FOUND');
    if (!ctx.role.isFounder && role.rankOrder <= ctx.role.rankOrder) throw new RpcError('TARGET_PROTECTED');
    const next = Object.entries(perms).filter(([k, v]) => v === true && isPermission(k)).map(([k]) => k as CrewPermission);
    if (!ctx.role.isFounder && next.some((p) => !ctx.role.permissions.has(p))) throw new RpcError('CANNOT_GRANT');
    const name = rename && /^[\p{L}\p{N} '-]{2,32}$/u.test(rename) ? rename : role.name;
    await db.update('UPDATE crew_roles SET permissions = ?, name = ? WHERE id = ?', [JSON.stringify(next), name, role.id]);
    audit({ actorType: 'PLAYER', actorId: characterId, action: 'crew.role.permissions', targetType: 'crew', targetId: ctx.crewId, details: { role: role.id, name, perms: next } });
    return { ok: true };
  });
}

/** Promouvoir (up) / rétrograder : grade voisin, jamais le grade fondateur (transfert dédié). */
export async function moveMember(characterId: number, targetId: number, up: boolean) {
  const ctx = await context(characterId);
  const list = (await crews.rolesOf(ctx.crewId)).filter((r) => !r.isFounder).sort((a, b) => a.rankOrder - b.rankOrder);
  const target = await db.single<{ role_id: number }>('SELECT role_id FROM crew_members WHERE character_id = ? AND crew_id = ?', [targetId, ctx.crewId]);
  if (!target) throw new RpcError('NOT_FOUND');
  const i = list.findIndex((r) => r.id === Number(target.role_id));
  if (i < 0) throw new RpcError('TARGET_PROTECTED'); // le fondateur ne se déplace pas
  const next = list[up ? i - 1 : i + 1];
  if (!next) throw new RpcError(up ? 'ALREADY_TOP' : 'ALREADY_BOTTOM');
  await crews.setRole(characterId, targetId, next.id);
  return { ok: true, newRole: next.name };
}

/** Tag (2 à 5 lettres / chiffres en majuscules) déduit d'un texte : « Momo » → MOMO, « La menace » → LAMEN. */
export function tagFrom(text: string): string {
  // Les accents sont retirés par la décomposition NFD ; tout ce qui n'est pas A-Z / 0-9 disparaît ensuite.
  return text.normalize('NFD').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
}

/** Création depuis l'écran Vision : « Label » = nom affiché du crew (sinon « Nom »), tag déduit du « Nom ». */
export async function createFromScreen(characterId: number, rawName: string, label: string, colorHex: string, devise: string, requestId: string, now: number) {
  const name = (label.trim().length >= 3 ? label : rawName).trim().replace(/\s+/g, ' ');
  let tag = tagFrom(rawName);
  if (tag.length < 2) tag = tagFrom(name);
  if (tag.length < 2) throw new RpcError('INVALID_NAME');
  const r = await crews.create(characterId, name, tag, requestId, now);
  const ctx = await crews.loadMemberContext(characterId);
  if (ctx) {
    const color = CREW_COLORS.includes(colorHex) ? colorHex : CREW_COLORS[0];
    await db.update('UPDATE crews SET color_primary = ?, description = ? WHERE id = ?', [color, devise.slice(0, 1000), ctx.crewId]);
    await crews.refreshPublic(ctx.crewId);
  }
  return r;
}

/** Invitation du joueur le plus proche (radial « Inviter »). */
export function inviteNearest(src: number, characterId: number, targetSrc: number, now: number) {
  const a = sessions.serverPosition(src), b = sessions.serverPosition(targetSrc);
  if (!a || !b || sessions.distance(a, b) > 5) throw new RpcError('TOO_FAR');
  return crews.invite(characterId, targetSrc, now);
}
