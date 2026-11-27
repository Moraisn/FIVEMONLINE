// Propriétés achetables (maison, appartement, planque, bunker, labo…) — modèle « chacun son exemplaire »
// (D-120) : un même lieu peut appartenir à plusieurs joueurs / crews, chacun dans son intérieur instancié.
// Logique pure : le serveur (fw-core/services/properties.ts) vérifie argent, accès, distance, instance.

export const PROPERTY_TYPES = [
  { value: 'house', label: 'Maison' },
  { value: 'apartment', label: 'Appartement' },
  { value: 'hideout', label: 'Planque (tableau des braquages)' },
  { value: 'bunker', label: 'Bunker' },
  { value: 'lab', label: 'Laboratoire' },
  { value: 'arcade', label: 'Salle d’arcade (borne de missions)' },
  { value: 'garage', label: 'Garage' },
] as const;
export type PropertyType = (typeof PROPERTY_TYPES)[number]['value'];

export interface Vec3 { x: number; y: number; z: number; w?: number }

/** Style d'intérieur (personnalisation) : supplément au prix de base, intérieur GTA différent possible. */
export interface PropertyStyle { id: string; label: string; price: number; interior: Vec3 | null }
/** Amélioration : supplément, capacité de coffre en plus. */
export interface PropertyUpgrade { id: string; label: string; price: number; stashBonus: number }
export interface Customization { style: string | null; upgrades: string[] }

export interface PropertyDef {
  id: string;
  label: string;
  type: PropertyType;
  price: number;
  entrance: Vec3;          // porte (extérieur)
  interior: Vec3;          // arrivée à l'intérieur (intérieur GTA chargé par bob74_ipl)
  exit: Vec3 | null;       // porte intérieure (défaut : arrivée)
  stashWeight: number;     // kg du coffre (0 = pas de coffre)
  crewAllowed: boolean;    // achetable sur la banque du crew
  minLevel?: number;       // niveau du joueur requis (progression)
  maxPerOwner: number;     // exemplaires max par propriétaire (en général 1)
  enabled: boolean;
  styles?: PropertyStyle[];     // le premier est le style de base (inclus dans le prix)
  upgrades?: PropertyUpgrade[];
}

export interface Owned { id: number; catalogKey: string; ownerType: 'PLAYER' | 'CREW'; ownerId: number }

export const PROPERTY_RULES = {
  doorRadius: 2.5,         // m de la porte pour entrer / acheter
  interiorExitRadius: 3,   // m de la porte intérieure pour sortir
  instanceBase: 300_000,   // routing bucket = base + id du bien possédé (distinct des missions)
} as const;

export const bucketOf = (ownedId: number) => PROPERTY_RULES.instanceBase + ownedId;

/** Revente : part du prix payé rendue (entier), bornée [0, prix]. */
export function resaleValue(paid: number, percent: number): number {
  const p = Math.max(0, Math.min(100, percent));
  return Math.max(0, Math.min(paid, Math.floor((paid * p) / 100)));
}

export type BuyError = 'NOT_FOR_SALE' | 'CREW_NOT_ALLOWED' | 'ALREADY_OWNED' | 'LIMIT_REACHED';

/** Contrôles d'achat (hors argent et permissions de crew, vérifiés par le serveur avec le registre). */
export function canBuy(def: PropertyDef | undefined, owner: 'PLAYER' | 'CREW', ownedByOwner: readonly Owned[], typeLimit: number): BuyError | null {
  if (!def || !def.enabled) return 'NOT_FOR_SALE';
  if (owner === 'CREW' && !def.crewAllowed) return 'CREW_NOT_ALLOWED';
  if (ownedByOwner.some((o) => o.catalogKey === def.id)) return 'ALREADY_OWNED';
  if (ownedByOwner.length >= typeLimit) return 'LIMIT_REACHED';
  return null;
}

export type CustomError = 'UNKNOWN_STYLE' | 'UNKNOWN_UPGRADE';

/** Sélection valide (style connu ou base, améliorations connues et sans doublon). */
export function validateCustomization(def: PropertyDef, c: Customization): { ok: true; value: Customization } | { ok: false; error: CustomError } {
  const styles = def.styles ?? [];
  const style = c.style ?? styles[0]?.id ?? null;
  if (style !== null && styles.length > 0 && !styles.some((s) => s.id === style)) return { ok: false, error: 'UNKNOWN_STYLE' };
  const known = new Set((def.upgrades ?? []).map((u) => u.id));
  const upgrades = [...new Set(c.upgrades)];
  if (upgrades.some((u) => !known.has(u))) return { ok: false, error: 'UNKNOWN_UPGRADE' };
  return { ok: true, value: { style: styles.length > 0 ? style : null, upgrades } };
}

/** Prix d'achat : base + style + améliorations. */
export function purchasePrice(def: PropertyDef, c: Customization): number {
  const style = (def.styles ?? []).find((s) => s.id === c.style);
  const ups = (def.upgrades ?? []).filter((u) => c.upgrades.includes(u.id));
  return def.price + (style?.price ?? 0) + ups.reduce((t, u) => t + u.price, 0);
}

/** Coût d'une modification après achat : nouveau style (son prix, s'il change) + améliorations nouvelles. Rien n'est remboursé. */
export function customizationCost(def: PropertyDef, from: Customization, to: Customization): number {
  const style = to.style !== from.style ? ((def.styles ?? []).find((s) => s.id === to.style)?.price ?? 0) : 0;
  const added = (def.upgrades ?? []).filter((u) => to.upgrades.includes(u.id) && !from.upgrades.includes(u.id));
  return style + added.reduce((t, u) => t + u.price, 0);
}

/** Les améliorations déjà achetées sont conservées (pas de retrait). */
export function mergeUpgrades(from: Customization, to: Customization): Customization {
  return { style: to.style, upgrades: [...new Set([...from.upgrades, ...to.upgrades])] };
}

export function interiorOf(def: PropertyDef, c: Customization): Vec3 {
  return (def.styles ?? []).find((s) => s.id === c.style)?.interior ?? def.interior;
}

export function stashWeightOf(def: PropertyDef, c: Customization): number {
  if (def.stashWeight <= 0) return 0;
  return def.stashWeight + (def.upgrades ?? []).filter((u) => c.upgrades.includes(u.id)).reduce((t, u) => t + u.stashBonus, 0);
}
