// Véhicules personnels et de crew (Phase 2, critère M1 n° 8) — logique pure, sans IO.
// Anti-duplication : un véhicule n'existe qu'en un exemplaire dans le monde (statut « out » + entité réseau vérifiée
// par le serveur). Accès : propriétaire, ou membre du crew propriétaire avec la permission requise (ownership.ts).

export interface Vec3 { x: number; y: number; z: number; w?: number }
export type VehicleStatus = 'stored' | 'out' | 'destroyed' | 'impounded' | 'delivering';

export interface Garage { id: string; label: string; access: Vec3; spawn: Vec3; radius: number }

export const VEHICLE_RULES = {
  garageRadius: 6,          // m autour du point d'accès (à pied)
  storeRadius: 20,          // m : le véhicule doit être dans la zone du garage pour être rangé
  dealerRadius: 8,
  plateLength: 7,
} as const;

/** Concession par défaut (Premium Deluxe Motorsport, positions approximatives, K-052) si la Gestion ne les fixe pas. */
export const DEALER_DEFAULTS = {
  entrance: { x: -56.7, y: -1096.6, z: 26.4, w: 25 } as Vec3,
  preview: { x: -45.65, y: -1093.66, z: 26.4, w: 69.5 } as Vec3,
  spawn: { x: -56.79, y: -1109.85, z: 26.43, w: 75.5 } as Vec3,
  test: { x: -1657.47, y: -2958.14, z: 13.94, w: 238.29 } as Vec3,
};

const LETTERS = 'ABCDEFGHJKLMNPRSTUVWXYZ'; // sans I, O, Q (confusion avec 1 et 0)
const DIGITS = '0123456789';

/** Plaque « AB123CD » ; l'unicité est garantie par la base (clé unique) avec nouvelle tentative. */
export function generatePlate(rng: () => number): string {
  const pick = (set: string) => set[Math.floor(rng() * set.length) % set.length];
  return pick(LETTERS) + pick(LETTERS) + pick(DIGITS) + pick(DIGITS) + pick(DIGITS) + pick(LETTERS) + pick(LETTERS);
}

export function isValidPlate(p: string): boolean {
  return /^[A-HJ-NP-Z]{2}\d{3}[A-HJ-NP-Z]{2}$/.test(p);
}

export const dist = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

export type Decision = { ok: true } | { ok: false; error: string };
const no = (error: string): Decision => ({ ok: false, error });

/** Sortie du garage. `entityStillExists` : l'entité de la dernière sortie existe encore dans le monde (vérifié serveur). */
export function canTakeOut(status: VehicleStatus, entityStillExists: boolean, playerPos: Vec3, garage: Garage): Decision {
  if (status === 'destroyed') return no('VEHICLE_DESTROYED');
  if (status === 'impounded') return no('VEHICLE_IMPOUNDED');
  if (status === 'delivering') return no('VEHICLE_BUSY');
  if (status === 'out' && entityStillExists) return no('ALREADY_OUT');
  if (dist(playerPos, garage.access) > Math.max(garage.radius, VEHICLE_RULES.garageRadius)) return no('NOT_AT_GARAGE');
  return { ok: true };
}

/** Rangement : le véhicule sorti doit être celui de la fiche (plaque), dans la zone du garage, conducteur présent. */
export function canStore(status: VehicleStatus, plateOnEntity: string, plateOnRecord: string, vehiclePos: Vec3, garage: Garage): Decision {
  if (status !== 'out') return no('NOT_OUT');
  if (plateOnEntity.trim().toUpperCase() !== plateOnRecord) return no('PLATE_MISMATCH');
  if (dist(vehiclePos, garage.access) > VEHICLE_RULES.storeRadius) return no('NOT_AT_GARAGE');
  return { ok: true };
}

/** Garage le plus proche dans le rayon d'accès (ou null). */
export function nearestGarage(garages: readonly Garage[], pos: Vec3, radius: number = VEHICLE_RULES.storeRadius): Garage | null {
  let best: Garage | null = null;
  let bestD = Infinity;
  for (const g of garages) {
    const d = dist(pos, g.access);
    if (d <= radius && d < bestD) { best = g; bestD = d; }
  }
  return best;
}
