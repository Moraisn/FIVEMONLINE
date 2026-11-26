// Mort et hôpital (GAME_DESIGN §7, D-012) : frais médicaux, choix de l'hôpital, délai de réapparition.
// Logique pure : le serveur (fw-core/services/death.ts) détecte la mort, encaisse et téléporte.

export interface Vec3 { x: number; y: number; z: number; w?: number }
export interface Hospital { id: string; label: string; position: Vec3 }
export interface MedicalRules { feeBase: number; feeCashPercent: number; feeCap: number }

/** Frais = base + % du liquide porté, plafonné. Entiers, jamais négatifs. */
export function medicalFee(cash: number, r: MedicalRules): number {
  const c = Math.max(0, Math.floor(cash));
  const fee = Math.floor(r.feeBase + (c * r.feeCashPercent) / 100);
  return Math.max(0, Math.min(r.feeCap, fee));
}

/** Répartition du paiement : liquide d'abord, puis banque ; le reste impayé est abandonné (jamais de solde négatif). */
export function splitPayment(fee: number, cash: number, bank: number): { cash: number; bank: number; unpaid: number } {
  const fromCash = Math.min(fee, Math.max(0, cash));
  const fromBank = Math.min(fee - fromCash, Math.max(0, bank));
  return { cash: fromCash, bank: fromBank, unpaid: fee - fromCash - fromBank };
}

const d2 = (a: Vec3, b: Vec3) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2;

export function nearestHospital(pos: Vec3, list: readonly Hospital[]): Hospital | null {
  let best: Hospital | null = null;
  for (const h of list) if (h.position && (!best || d2(pos, h.position) < d2(pos, best.position))) best = h;
  return best;
}

/** Secondes restantes avant de pouvoir réapparaître. */
export function respawnRemaining(diedAt: number, now: number, respawnSeconds: number): number {
  return Math.max(0, Math.ceil((diedAt + respawnSeconds * 1000 - now) / 1000));
}
