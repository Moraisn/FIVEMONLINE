// Production persistante (D-008, D-103).
// Règle : une entreprise produit uniquement pendant les périodes où ≥1 membre actif de son crew est connecté.
// Aucune boucle : on « règle » (settle) une entreprise à la demande en intersectant
// l'intervalle [settledAt, now] avec les périodes d'activité de son crew.

export interface ActivityPeriod {
  start: number;      // ms epoch UTC
  end: number | null; // null = ouverte
}

export interface BusinessType {
  key: string;
  /** Production en milli-unités par heure active (1 unité = 1000). */
  ratePerHour: number;
  /** Fournitures consommées (milli-unités) par unité produite (1000 milli-unités produites). */
  supplyPerUnit: number;
  /** Capacité maximale de stock (milli-unités). */
  capacity: number;
  /** Coût d'exploitation ($) par heure active, prélevé au règlement. */
  upkeepPerActiveHour: number;
}

export interface BusinessState {
  supplies: number;      // milli-unités
  stock: number;         // milli-unités
  settledAt: number;     // ms
  haltedUntil: number | null; // descente / sabotage : pas de production avant
}

export interface SettleResult {
  state: BusinessState;
  produced: number;        // milli-unités
  suppliesUsed: number;
  activeMs: number;        // temps actif utilisable dans l'intervalle
  productiveMs: number;    // temps actif effectivement productif (borné par fournitures/capacité)
  upkeepDue: number;       // $ entiers à prélever via le registre
  limitedBy: 'none' | 'supplies' | 'capacity' | 'inactive' | 'halted';
}

const HOUR = 3_600_000;

/** Somme des intersections entre [from, to] et les périodes (fermées à `to` si ouvertes). */
export function activeOverlapMs(periods: readonly ActivityPeriod[], from: number, to: number): number {
  if (to <= from) return 0;
  let total = 0;
  // Fusion défensive : si des périodes se chevauchent (bug ou données héritées), on ne compte pas deux fois.
  const sorted = periods
    .map((p) => ({ s: p.start, e: p.end ?? to }))
    .filter((p) => p.e > p.s)
    .sort((a, b) => a.s - b.s);
  let curS = -Infinity;
  let curE = -Infinity;
  const flush = () => {
    if (curE > curS) {
      const s = Math.max(curS, from);
      const e = Math.min(curE, to);
      if (e > s) total += e - s;
    }
  };
  for (const p of sorted) {
    if (p.s > curE) {
      flush();
      curS = p.s;
      curE = p.e;
    } else if (p.e > curE) {
      curE = p.e;
    }
  }
  flush();
  return total;
}

export function settle(type: BusinessType, state: BusinessState, periods: readonly ActivityPeriod[], now: number): SettleResult {
  if (now <= state.settledAt) {
    return { state: { ...state }, produced: 0, suppliesUsed: 0, activeMs: 0, productiveMs: 0, upkeepDue: 0, limitedBy: 'none' };
  }
  const from = state.haltedUntil !== null ? Math.max(state.settledAt, Math.min(state.haltedUntil, now)) : state.settledAt;
  const haltedFully = state.haltedUntil !== null && state.haltedUntil >= now;
  const activeMs = haltedFully ? 0 : activeOverlapMs(periods, from, now);

  // Production théorique sur le temps actif
  const theoretical = Math.floor((type.ratePerHour * activeMs) / HOUR);
  const bySupplies = type.supplyPerUnit > 0 ? Math.floor((state.supplies * 1000) / type.supplyPerUnit) : Number.MAX_SAFE_INTEGER;
  const byCapacity = Math.max(0, type.capacity - state.stock);
  const produced = Math.max(0, Math.min(theoretical, bySupplies, byCapacity));
  const suppliesUsed = Math.min(state.supplies, Math.ceil((produced * type.supplyPerUnit) / 1000));

  let limitedBy: SettleResult['limitedBy'] = 'none';
  if (haltedFully) limitedBy = 'halted';
  else if (activeMs === 0) limitedBy = 'inactive';
  else if (produced < theoretical) limitedBy = bySupplies <= byCapacity ? 'supplies' : 'capacity';

  // Temps productif : proportion du temps actif réellement utilisé (l'entretien n'est dû que pour lui
  // — une entreprise à l'arrêt faute de fournitures ne coûte rien, choix de design documenté dans ECONOMY).
  const productiveMs = theoretical > 0 ? Math.floor((activeMs * produced) / theoretical) : 0;
  const upkeepDue = Math.floor((type.upkeepPerActiveHour * productiveMs) / HOUR);

  return {
    state: {
      supplies: state.supplies - suppliesUsed,
      stock: state.stock + produced,
      settledAt: now,
      haltedUntil: state.haltedUntil !== null && state.haltedUntil > now ? state.haltedUntil : null,
    },
    produced,
    suppliesUsed,
    activeMs,
    productiveMs,
    upkeepDue,
    limitedBy,
  };
}

// ───────────── Présence de crew → périodes ─────────────

export type PresenceEvent =
  | { type: 'open'; crewId: number; at: number }
  | { type: 'close'; crewId: number; at: number; reason: 'last_member_left' | 'server_stop' };

/**
 * Suit les membres ACTIFS (connectés, personnage chargé, non AFK) par crew.
 * Ne produit des événements que sur les transitions 0→1 et 1→0 : la vitesse de production
 * ne dépend jamais du nombre de membres présents.
 */
export class CrewPresenceTracker {
  private active = new Map<number, Set<number>>();

  markActive(crewId: number, characterId: number, at: number): PresenceEvent[] {
    let set = this.active.get(crewId);
    if (!set) {
      set = new Set();
      this.active.set(crewId, set);
    }
    if (set.has(characterId)) return [];
    set.add(characterId);
    return set.size === 1 ? [{ type: 'open', crewId, at }] : [];
  }

  markInactive(crewId: number, characterId: number, at: number): PresenceEvent[] {
    const set = this.active.get(crewId);
    if (!set || !set.delete(characterId)) return [];
    if (set.size === 0) {
      this.active.delete(crewId);
      return [{ type: 'close', crewId, at, reason: 'last_member_left' }];
    }
    return [];
  }

  /** Changement de crew : inactif dans l'ancien, actif dans le nouveau. */
  moveMember(fromCrewId: number | null, toCrewId: number | null, characterId: number, at: number): PresenceEvent[] {
    const out: PresenceEvent[] = [];
    if (fromCrewId !== null) out.push(...this.markInactive(fromCrewId, characterId, at));
    if (toCrewId !== null) out.push(...this.markActive(toCrewId, characterId, at));
    return out;
  }

  /** Arrêt propre du serveur : ferme toutes les périodes. */
  shutdown(at: number): PresenceEvent[] {
    const out: PresenceEvent[] = [];
    for (const crewId of this.active.keys()) out.push({ type: 'close', crewId, at, reason: 'server_stop' });
    this.active.clear();
    return out;
  }

  activeCount(crewId: number): number {
    return this.active.get(crewId)?.size ?? 0;
  }
}

/**
 * Récupération après arrêt brutal : toute période restée ouverte est fermée au dernier battement
 * connu du serveur. Ainsi aucune production n'est générée pendant que le serveur était arrêté.
 */
export function recoverOpenPeriods(periods: readonly ActivityPeriod[], lastHeartbeatAt: number): ActivityPeriod[] {
  return periods.map((p) => (p.end === null ? { start: p.start, end: Math.max(p.start, lastHeartbeatAt) } : { ...p }));
}

// ───────────── AFK (D-104, proposée) ─────────────

export interface AfkPolicy {
  thresholdMs: number; // inactivité au-delà de laquelle un membre ne compte plus comme présent
}

export const DEFAULT_AFK_POLICY: AfkPolicy = { thresholdMs: 15 * 60_000 };

export function isAfk(lastInputAt: number, now: number, policy: AfkPolicy = DEFAULT_AFK_POLICY): boolean {
  return now - lastInputAt >= policy.thresholdMs;
}
