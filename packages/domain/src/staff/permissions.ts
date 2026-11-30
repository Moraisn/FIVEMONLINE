// Permissions du staff (D-114 / D-116). Logique pure, sans IO.
// Un grade porte une liste de clés ; « * » = toutes ; « gestion.* » = toutes les clés commençant par « gestion. ».
// Les clés reprennent les fonctions du menu staff et de la Gestion de Vision, adaptées à notre base.

export const STAFF_PERMISSIONS = [
  'menu',                 // ouvrir le menu staff
  'players.view',         // liste et fiche des joueurs
  'players.teleport',     // aller à / ramener / téléporter
  'players.freeze',
  'players.heal',
  'players.spectate',
  'players.kick',
  'sanctions.warn',
  'sanctions.ban',
  'sanctions.unban',
  'money.give',           // crédit/débit via le registre (MINT/SINK)
  'items.give',           // donner / retirer des items à un joueur
  'reports.handle',
  'players.message',      // message privé staff → joueur
  'players.slay',
  'players.jail',         // mettre en prison / libérer         // tuer (/kill)
  'players.offline',      // recherche et fiche des personnages hors ligne
  'players.inventory',    // voir / retirer / vider l'inventaire d'un joueur
  'vehicles.spawn',       // /car, réparer
  'vehicles.delete',      // /dv
  'vehicles.give',        // donner un véhicule possédé
  'world.control',        // météo, heure, black-out
  'tools.godmode',
  'tools.invisible',
  'tools.blips',          // blips des joueurs sur la carte
  'tools.noclip',
  'tools.gamertags',
  'tools.heistbypass',    // /braquagesolo : lancer les gros braquages seul, sans niveau ni recharge (tests)
  'announce',
  'staff.manage',         // attribuer des grades staff (rang inférieur au sien uniquement)
  'gestion.view',
  'gestion.config',       // configuration à chaud : TOUS les modules (sinon gestion.<module>)
  'gestion.loadingScreen',
  'gestion.discord',
  'gestion.gameplay',
  'gestion.robberies',
  'gestion.missions',
  'gestion.police',
  'gestion.vehicles',
  'gestion.items',
  'gestion.clothes',
  'gestion.medical',
  'gestion.prison',
  'gestion.properties',   // propriétés
  'gestion.heists',
  'gestion.surveillance', // surveillance policière et descentes
  'gestion.progression',  // XP et niveaux       // gros braquages       // arrestation et prison      // mort et hôpital
  'gestion.world',        // météo / heure (module Monde)
  'gestion.crews',        // administration des crews
  'gestion.permissions',  // grades staff et liaison aux rôles Discord
  'gestion.resources',    // démarrer / arrêter / redémarrer une ressource (D-116)
  'gestion.restart',      // redémarrage programmé du serveur
  'gestion.logs',
  'gestion.boutique',
] as const;

export type StaffPermission = (typeof STAFF_PERMISSIONS)[number];

export interface StaffRole {
  id: number;
  name: string;
  rank: number;            // plus grand = plus haut
  permissions: readonly string[];
}

const KNOWN = new Set<string>(STAFF_PERMISSIONS);

/** Une liste de permissions est valide si chaque entrée est connue, « * » ou un préfixe « x.* » existant. */
export function validatePermissionList(list: unknown): { ok: true; value: string[] } | { ok: false; error: string } {
  if (!Array.isArray(list) || list.length > 64) return { ok: false, error: 'permissions: array ≤ 64' };
  const out: string[] = [];
  for (const p of list) {
    if (typeof p !== 'string') return { ok: false, error: 'permissions: string' };
    if (p === '*' || KNOWN.has(p)) { out.push(p); continue; }
    const m = /^([a-z]+)\.\*$/.exec(p);
    if (m && STAFF_PERMISSIONS.some((k) => k.startsWith(m[1] + '.'))) { out.push(p); continue; }
    return { ok: false, error: `permissions: unknown ${p}` };
  }
  return { ok: true, value: [...new Set(out)] };
}

export function hasPermission(role: Pick<StaffRole, 'permissions'> | null | undefined, perm: StaffPermission): boolean {
  if (!role) return false;
  for (const p of role.permissions) {
    if (p === '*' || p === perm) return true;
    if (p.endsWith('.*') && perm.startsWith(p.slice(0, -1))) return true;
  }
  return false;
}

/**
 * Un membre du staff ne peut agir sur un autre membre du staff que s'il est strictement plus haut gradé.
 * Un joueur sans grade (rang 0) est toujours une cible possible.
 */
export function canActOn(actorRank: number, targetRank: number): boolean {
  return targetRank <= 0 || actorRank > targetRank;
}

/** Attribution de grade : seulement un grade strictement inférieur au sien, à une cible strictement inférieure. */
export function canAssignRole(actorRank: number, targetCurrentRank: number, newRoleRank: number): boolean {
  return actorRank > newRoleRank && canActOn(actorRank, targetCurrentRank);
}

/** Durée de bannissement : heures entières, 1 h à 10 ans ; null = définitif. */
export function banExpiry(now: number, hours: number | null): number | null {
  if (hours === null) return null;
  if (!Number.isInteger(hours) || hours < 1 || hours > 87_600) throw new Error('INVALID_DURATION');
  return now + hours * 3_600_000;
}

/**
 * Anti-escalade : on ne peut donner que des permissions que l'on possède soi-même.
 * « * » exige « * » ; « x.* » exige toutes les clés « x.… ».
 */
export function canGrant(actor: Pick<StaffRole, 'permissions'> | null, list: readonly string[]): boolean {
  if (!actor) return false;
  if (actor.permissions.includes('*')) return true;
  return list.every((p) => {
    if (p === '*') return false;
    if (p.endsWith('.*')) return STAFF_PERMISSIONS.filter((k) => k.startsWith(p.slice(0, -1))).every((k) => hasPermission(actor, k));
    return hasPermission(actor, p as StaffPermission);
  });
}

/** Fusion de plusieurs grades (grade en base + rôles Discord) : rang max, permissions réunies. */
export function mergeRoles<T extends StaffRole>(roles: readonly T[]): (T & { permissions: string[] }) | null {
  if (roles.length === 0) return null;
  const top = roles.reduce((a, b) => (b.rank > a.rank ? b : a));
  return { ...top, permissions: [...new Set(roles.flatMap((r) => r.permissions))] };
}
