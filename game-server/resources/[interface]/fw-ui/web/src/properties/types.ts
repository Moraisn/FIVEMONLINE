export type PropertyType = 'house' | 'apartment' | 'hideout' | 'bunker' | 'lab' | 'arcade' | 'garage';
export interface V3 { x: number; y: number; z: number }
export interface Style { id: string; label: string; price: number }
export interface Upgrade { id: string; label: string; price: number; stashBonus: number }
export interface Custom { style: string | null; upgrades: string[] }

export interface CatalogItem {
  id: string; label: string; type: PropertyType; price: number; entrance: V3; stashWeight: number; crewAllowed: boolean; minLevel: number;
  styles: Style[]; upgrades: Upgrade[];
}

export interface OwnedItem {
  id: number; catalogKey: string; label: string; type: PropertyType; owner: 'PLAYER' | 'CREW'; entrance: V3 | null; minLevel: number;
  custom: Custom; stashWeight: number; paid: number; resale: number; canSell: boolean;
}

export interface Agency {
  properties: CatalogItem[]; owned: OwnedItem[]; level: number; bank: number;
  crew: { canBuy: boolean; bank: number | null } | null; resalePercent: number;
}

export const TYPE_LABEL: Record<PropertyType, string> = {
  apartment: 'Appartement', house: 'Maison', hideout: 'Planque', bunker: 'Bunker', lab: 'Laboratoire', arcade: 'Salle d’arcade', garage: 'Garage',
};
export const TYPE_COLOR: Record<PropertyType, string> = {
  apartment: '#6EA8FF', house: '#3DFFB1', hideout: '#FF3D6E', bunker: '#FFB23D', lab: '#B98CFF', arcade: '#3DD9FF', garage: '#8A8FA3',
};

export const money = (n: number) => `${Math.round(n).toLocaleString('fr-FR')} $`;

export const ERRORS: Record<string, string> = {
  NOT_FOR_SALE: 'Ce bien n’est plus en vente.', CREW_NOT_ALLOWED: 'Ce bien ne peut pas appartenir à un crew.', ALREADY_OWNED: 'Déjà possédé.',
  LIMIT_REACHED: 'Nombre maximum de biens atteint.', INSUFFICIENT_FUNDS: 'Fonds insuffisants.', NO_PERMISSION: 'Votre grade ne le permet pas.',
  OVER_TX_LIMIT: 'Montant au-dessus de votre plafond.', OVER_DAILY_LIMIT: 'Plafond journalier atteint.', NEEDS_APPROVAL: 'Montant trop élevé : validation du crew nécessaire.',
  NOT_IN_CREW: 'Vous n’avez pas de crew.', LEVEL_TOO_LOW: 'Niveau insuffisant.', TOO_FAR: 'Rendez-vous à la porte du bien.', NO_ACCESS: 'Accès refusé.',
  STASH_NOT_EMPTY: 'Videz d’abord le coffre.', OCCUPIED: 'Quelqu’un est à l’intérieur.', UNKNOWN_STYLE: 'Style inconnu.', UNKNOWN_UPGRADE: 'Amélioration inconnue.',
  IN_VEHICLE: 'Descendez du véhicule.', RATE_LIMITED: 'Doucement…', BROWSER: 'Aperçu navigateur.',
  ON_COOLDOWN: 'Braquage en recharge.', PREPS_INCOMPLETE: 'Préparations incomplètes.', NOT_ENOUGH_PLAYERS: 'Pas assez de membres du crew avec vous.',
  NO_BOARD: 'Pas d’ordinateur de missions dans ce bien.', ALREADY_IN_MISSION: 'Vous êtes déjà en mission.', MISSION_DISABLED: 'Mission indisponible.',
  NOT_STARTED: 'Lancez d’abord la planification.', ALREADY_STARTED: 'Planification déjà lancée.', SCOPE_FIRST: 'Faites d’abord le repérage.',
  SCOPE_DONE: 'Repérage déjà fait.', NO_APPROACH: 'Choisissez une approche.', APPROACH_UNAVAILABLE: 'Approche indisponible.',
  PREP_NOT_FOR_APPROACH: 'Cette préparation ne sert pas à votre approche.', INVALID_CUTS: 'Parts invalides (total 100 %, minimum du meneur).',
    PREP_DONE: 'Préparation déjà faite.', NOT_IN_HIDEOUT: 'Le tableau est dans une planque.', LEADER_BUSY: 'Vous êtes déjà en mission.',
};
export const errorText = (code: string) => ERRORS[code] ?? `Action impossible (${code})`;
export const requestId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
