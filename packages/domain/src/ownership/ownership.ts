// Propriété générique PLAYER | CREW (brief §12).
import type { CrewPermission } from '../crews/permissions.ts';

export type AssetOwner = { type: 'PLAYER'; id: number } | { type: 'CREW'; id: number };

export interface Actor {
  characterId: number;
  /** Fonction d'autorisation fournie par le service crews, évaluée au moment de l'opération. */
  can: (crewId: number, perm: CrewPermission) => boolean;
}

/**
 * Un bien personnel n'est accessible qu'à son propriétaire.
 * Un bien de crew est accessible à tout membre ACTUEL disposant de la permission requise,
 * indépendamment de l'acheteur et de la connexion du fondateur.
 */
export function canUseAsset(owner: AssetOwner, actor: Actor, perm: CrewPermission): boolean {
  if (owner.type === 'PLAYER') return owner.id === actor.characterId;
  return actor.can(owner.id, perm);
}

export function ownerKey(o: AssetOwner): string {
  return `${o.type}:${o.id}`;
}
