// Arrestation, prison, évasion (GAME_DESIGN §7, D-013). Logique pure : le serveur observe, décide et persiste.
// - Arrestation : un agent PNJ au contact d'un suspect immobile (à pied ou véhicule arrêté) pendant quelques
//   secondes, ou reddition (mains levées) avec la police à proximité.
// - Peine : 3 à 12 minutes réelles selon les étoiles, comptées seulement quand le joueur est connecté.
// - Évasion : réussite → libre, 3 étoiles ; échec → +50 % de la peine restante.

export interface ArrestRules {
  contactRadius: number;      // m entre l'agent et le suspect
  vehicleRadius: number;      // m : agent proche d'un véhicule arrêté
  stillSpeed: number;         // m/s sous laquelle le suspect est « immobile »
  secondsOnFoot: number;      // durée de contact à pied
  secondsInVehicle: number;   // durée d'immobilisation en véhicule
  surrenderRadius: number;    // m : reddition possible si un agent est à cette distance
  secondsSurrender: number;
}

export const DEFAULT_ARREST: ArrestRules = {
  contactRadius: 2.5, vehicleRadius: 7, stillSpeed: 1.2, secondsOnFoot: 4, secondsInVehicle: 6, surrenderRadius: 25, secondsSurrender: 3,
};

export interface Observation {
  level: number;                  // étoiles actuelles
  inVehicle: boolean;
  speed: number;                  // m/s (vitesse du ped ou du véhicule)
  nearestUnit: number | null;     // m, agent le plus proche (null : aucun)
  handsUp: boolean;               // reddition déclarée par le joueur (ne peut que lui nuire)
}

/** Progression d'arrestation (secondes accumulées) ; renvoie la nouvelle valeur et si l'arrestation est acquise. */
export function arrestProgress(prev: number, o: Observation, dt: number, r: ArrestRules = DEFAULT_ARREST): { progress: number; arrested: boolean } {
  if (o.level <= 0 || o.nearestUnit === null) return { progress: 0, arrested: false };
  let need = Infinity;
  if (o.handsUp && !o.inVehicle && o.nearestUnit <= r.surrenderRadius) need = r.secondsSurrender;
  else if (o.speed <= r.stillSpeed && !o.inVehicle && o.nearestUnit <= r.contactRadius) need = r.secondsOnFoot;
  else if (o.speed <= r.stillSpeed && o.inVehicle && o.nearestUnit <= r.vehicleRadius) need = r.secondsInVehicle;
  if (need === Infinity) return { progress: 0, arrested: false };
  const progress = prev + dt;
  return { progress, arrested: progress >= need };
}

export interface SentenceRules { minMinutes: number; maxMinutes: number; finePerStar: number }

/** Peine en ms : linéaire de 1 à 5 étoiles entre min et max (minutes entières). */
export function sentenceMs(level: number, r: SentenceRules): number {
  const l = Math.max(1, Math.min(5, Math.floor(level)));
  const minutes = Math.round(r.minMinutes + ((r.maxMinutes - r.minMinutes) * (l - 1)) / 4);
  return minutes * 60_000;
}

export function fine(level: number, r: SentenceRules): number {
  return Math.max(0, Math.floor(Math.max(1, Math.min(5, level)) * r.finePerStar));
}

/** Échec d'évasion : +50 % de la peine restante (arrondi à la seconde), plafonné à 60 min. */
export function escapeFailedRemaining(remainingMs: number): number {
  return Math.min(60 * 60_000, Math.ceil((remainingMs * 1.5) / 1000) * 1000);
}

/** Travail en prison : réduction de peine, jamais sous zéro. */
export function workReduce(remainingMs: number, reduceSeconds: number): number {
  return Math.max(0, remainingMs - reduceSeconds * 1000);
}
