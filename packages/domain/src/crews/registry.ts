// Cycle de vie des crews et appartenance — sémantique de référence en mémoire.
// Le service SQL de fw-core applique les mêmes règles dans des transactions.

import { type CrewPermission, type CrewRole, canManageRole, defaultRoles, hasPermission } from './permissions.ts';

export const MAX_CREW_SIZE = 30; // D-006

export interface Crew {
  id: number;
  name: string;
  tag: string;
  founderCharacterId: number;
  status: 'active' | 'dissolved';
  roles: Map<number, CrewRole>;
}

export interface Membership {
  characterId: number;
  crewId: number;
  roleId: number;
  joinedAt: number;
}

export type CrewError =
  | 'ALREADY_IN_CREW'
  | 'NOT_IN_CREW'
  | 'NOT_SAME_CREW'
  | 'CREW_FULL'
  | 'CREW_NOT_FOUND'
  | 'NAME_TAKEN'
  | 'INVALID_NAME'
  | 'NO_PERMISSION'
  | 'NO_INVITATION'
  | 'FOUNDER_MUST_TRANSFER'
  | 'CANNOT_TARGET_SELF'
  | 'ROLE_NOT_FOUND';

export type R<T = void> = { ok: true; value: T } | { ok: false; error: CrewError };
const ok = <T>(value: T): R<T> => ({ ok: true, value });
const err = <T>(error: CrewError): R<T> => ({ ok: false, error });

const NAME_RE = /^[\p{L}\p{N} '\-]{3,40}$/u;
const TAG_RE = /^[A-Z0-9]{2,5}$/;

/** Validation du nom et du tag d'un crew (partagée avec le service SQL). */
export function validateCrewIdentity(name: string, tag: string): 'INVALID_NAME' | null {
  return NAME_RE.test(name) && TAG_RE.test(tag) && name.trim() === name ? null : 'INVALID_NAME';
}

export class CrewRegistry {
  private crews = new Map<number, Crew>();
  private members = new Map<number, Membership>(); // characterId → membership (un seul crew, D-007)
  private invitations = new Set<string>(); // `${crewId}:${characterId}`
  private nextCrewId = 1;
  private nextRoleId = 1;

  create(founderCharacterId: number, name: string, tag: string, at: number): R<Crew> {
    if (this.members.has(founderCharacterId)) return err('ALREADY_IN_CREW');
    if (validateCrewIdentity(name, tag)) return err('INVALID_NAME');
    for (const c of this.crews.values()) {
      if (c.status === 'active' && (c.name.toLowerCase() === name.toLowerCase() || c.tag === tag)) return err('NAME_TAKEN');
    }
    const roles = new Map<number, CrewRole>();
    for (const r of defaultRoles()) {
      const role: CrewRole = { ...r, id: this.nextRoleId++ };
      roles.set(role.id, role);
    }
    const crew: Crew = { id: this.nextCrewId++, name, tag, founderCharacterId, status: 'active', roles };
    this.crews.set(crew.id, crew);
    const founderRole = [...roles.values()].find((r) => r.isFounder)!;
    this.members.set(founderCharacterId, { characterId: founderCharacterId, crewId: crew.id, roleId: founderRole.id, joinedAt: at });
    return ok(crew);
  }

  get(crewId: number): Crew | undefined {
    return this.crews.get(crewId);
  }

  membershipOf(characterId: number): Membership | undefined {
    const m = this.members.get(characterId);
    return m ? { ...m } : undefined;
  }

  membersOf(crewId: number): Membership[] {
    return [...this.members.values()].filter((m) => m.crewId === crewId).map((m) => ({ ...m }));
  }

  roleOf(characterId: number): CrewRole | undefined {
    const m = this.members.get(characterId);
    if (!m) return undefined;
    return this.crews.get(m.crewId)?.roles.get(m.roleId);
  }

  /** Vérification d'autorisation faite à CHAQUE opération (aucun cache). */
  can(characterId: number, crewId: number, perm: CrewPermission): boolean {
    const m = this.members.get(characterId);
    if (!m || m.crewId !== crewId) return false;
    const crew = this.crews.get(crewId);
    if (!crew || crew.status !== 'active') return false;
    const role = crew.roles.get(m.roleId);
    return !!role && hasPermission(role, perm);
  }

  invite(actorId: number, targetId: number): R {
    const m = this.members.get(actorId);
    if (!m) return err('NOT_IN_CREW');
    if (actorId === targetId) return err('CANNOT_TARGET_SELF');
    if (!this.can(actorId, m.crewId, 'members.invite')) return err('NO_PERMISSION');
    if (this.members.has(targetId)) return err('ALREADY_IN_CREW');
    this.invitations.add(`${m.crewId}:${targetId}`);
    return ok(undefined);
  }

  accept(characterId: number, crewId: number, at: number): R<Membership> {
    const key = `${crewId}:${characterId}`;
    if (!this.invitations.has(key)) return err('NO_INVITATION');
    if (this.members.has(characterId)) return err('ALREADY_IN_CREW');
    const crew = this.crews.get(crewId);
    if (!crew || crew.status !== 'active') return err('CREW_NOT_FOUND');
    if (this.membersOf(crewId).length >= MAX_CREW_SIZE) return err('CREW_FULL');
    this.invitations.delete(key);
    // Toute autre invitation en attente devient sans objet (un seul crew).
    for (const k of [...this.invitations]) if (k.endsWith(`:${characterId}`)) this.invitations.delete(k);
    const lowest = [...crew.roles.values()].sort((a, b) => b.rankOrder - a.rankOrder)[0];
    const mem: Membership = { characterId, crewId, roleId: lowest.id, joinedAt: at };
    this.members.set(characterId, mem);
    return ok({ ...mem });
  }

  setRole(actorId: number, targetId: number, roleId: number): R {
    const a = this.members.get(actorId);
    const t = this.members.get(targetId);
    if (!a || !t) return err('NOT_IN_CREW');
    if (a.crewId !== t.crewId) return err('NOT_SAME_CREW');
    if (actorId === targetId) return err('CANNOT_TARGET_SELF');
    const crew = this.crews.get(a.crewId)!;
    const actorRole = crew.roles.get(a.roleId)!;
    const targetRole = crew.roles.get(t.roleId)!;
    const newRole = crew.roles.get(roleId);
    if (!newRole) return err('ROLE_NOT_FOUND');
    if (!canManageRole(actorRole, targetRole) || !canManageRole(actorRole, newRole)) return err('NO_PERMISSION');
    t.roleId = roleId;
    return ok(undefined);
  }

  kick(actorId: number, targetId: number): R {
    const a = this.members.get(actorId);
    const t = this.members.get(targetId);
    if (!a || !t) return err('NOT_IN_CREW');
    if (a.crewId !== t.crewId) return err('NOT_SAME_CREW');
    if (actorId === targetId) return err('CANNOT_TARGET_SELF');
    const crew = this.crews.get(a.crewId)!;
    const actorRole = crew.roles.get(a.roleId)!;
    const targetRole = crew.roles.get(t.roleId)!;
    if (!hasPermission(actorRole, 'members.kick') || !canManageRole(actorRole, targetRole)) return err('NO_PERMISSION');
    this.members.delete(targetId);
    return ok(undefined);
  }

  /** Le fondateur doit transférer la direction avant de partir, sauf s'il est seul (le crew est alors dissous). */
  leave(characterId: number): R<{ dissolved: boolean }> {
    const m = this.members.get(characterId);
    if (!m) return err('NOT_IN_CREW');
    const crew = this.crews.get(m.crewId)!;
    const role = crew.roles.get(m.roleId)!;
    if (role.isFounder) {
      if (this.membersOf(crew.id).length > 1) return err('FOUNDER_MUST_TRANSFER');
      this.members.delete(characterId);
      crew.status = 'dissolved';
      return ok({ dissolved: true });
    }
    this.members.delete(characterId);
    return ok({ dissolved: false });
  }

  transferLeadership(founderId: number, successorId: number): R {
    const f = this.members.get(founderId);
    const s = this.members.get(successorId);
    if (!f || !s) return err('NOT_IN_CREW');
    if (f.crewId !== s.crewId) return err('NOT_SAME_CREW');
    const crew = this.crews.get(f.crewId)!;
    const fr = crew.roles.get(f.roleId)!;
    if (!fr.isFounder) return err('NO_PERMISSION');
    if (founderId === successorId) return err('CANNOT_TARGET_SELF');
    const secondRole = [...crew.roles.values()].filter((r) => !r.isFounder).sort((a, b) => a.rankOrder - b.rankOrder)[0];
    s.roleId = f.roleId;
    f.roleId = secondRole.id;
    crew.founderCharacterId = successorId;
    return ok(undefined);
  }
}
