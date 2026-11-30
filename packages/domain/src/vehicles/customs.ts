// Personnalisation des véhicules (Los Santos Customs), réparation et assurance — logique pure, sans IO.
// Le serveur garde la seule vérité de l'état d'un véhicule (`vehicles.props`) ; le client n'applique que ce que le
// serveur publie. Un devis compare l'état enregistré à l'état demandé : seules les différences sont payées.

export interface VehicleColors { primary: number; secondary: number; pearl: number; wheel: number }
export interface VehicleHealth { engine: number; body: number; tank: number }
export interface VehicleProps {
  mods: Record<string, number>;     // slot GTA (clé texte) → index (-1 = d'origine)
  turbo: boolean;
  xenon: boolean;
  colors: VehicleColors | null;     // null = couleurs d'usine
  tint: number;                     // vitres teintées 0..6
  health: VehicleHealth | null;     // relevé serveur au rangement (null = neuf)
}

export type SlotKind = 'performance' | 'body' | 'wheels';
export interface ModSlot { slot: number; key: string; label: string; kind: SlotKind }

/** Slots GTA exposés à l'atelier (numéros de SET_VEHICLE_MOD). */
export const MOD_SLOTS: readonly ModSlot[] = [
  { slot: 11, key: 'engine', label: 'Moteur', kind: 'performance' },
  { slot: 12, key: 'brakes', label: 'Freins', kind: 'performance' },
  { slot: 13, key: 'transmission', label: 'Transmission', kind: 'performance' },
  { slot: 15, key: 'suspension', label: 'Suspension', kind: 'performance' },
  { slot: 16, key: 'armour', label: 'Blindage', kind: 'performance' },
  { slot: 0, key: 'spoiler', label: 'Aileron', kind: 'body' },
  { slot: 1, key: 'frontBumper', label: 'Pare-chocs avant', kind: 'body' },
  { slot: 2, key: 'rearBumper', label: 'Pare-chocs arrière', kind: 'body' },
  { slot: 3, key: 'skirts', label: 'Bas de caisse', kind: 'body' },
  { slot: 4, key: 'exhaust', label: 'Échappement', kind: 'body' },
  { slot: 6, key: 'grille', label: 'Calandre', kind: 'body' },
  { slot: 7, key: 'hood', label: 'Capot', kind: 'body' },
  { slot: 8, key: 'fenders', label: 'Ailes', kind: 'body' },
  { slot: 10, key: 'roof', label: 'Toit', kind: 'body' },
  { slot: 14, key: 'horn', label: 'Klaxon', kind: 'body' },
  { slot: 23, key: 'wheels', label: 'Jantes', kind: 'wheels' },
];
const SLOT_BY_KEY = new Map(MOD_SLOTS.map((s) => [s.key, s]));
export const MAX_MOD_INDEX = 60;
export const MAX_COLOR = 160;
export const MAX_TINT = 6;

export interface CustomsPrices {
  performancePercent: number;   // % du prix du véhicule par niveau d'amélioration de performance
  performanceMin: number;       // $ minimum par niveau
  bodyBase: number;             // $ pour une pièce de carrosserie / jantes
  bodyStep: number;             // $ en plus par rang de la pièce dans la liste
  turboPercent: number;         // % du prix du véhicule
  turboMin: number;
  xenon: number;
  paint: number;                // $ par couleur changée
  tint: number;
  repairPerPoint: number;       // $ par point de dégâts (moteur + carrosserie + réservoir, sur 3 000)
  repairMin: number;
}

export const DEFAULT_PROPS: VehicleProps = { mods: {}, turbo: false, xenon: false, colors: null, tint: 0, health: null };

const int = (v: unknown, min: number, max: number): number | null =>
  typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max ? v : null;

/** Lit un `props` stocké (JSON libre, anciens formats) sans jamais échouer. */
export function readProps(raw: unknown): VehicleProps {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const mods: Record<string, number> = {};
  const m = (o.mods && typeof o.mods === 'object' ? o.mods : {}) as Record<string, unknown>;
  for (const [k, v] of Object.entries(m)) {
    const i = int(v, -1, MAX_MOD_INDEX);
    if (SLOT_BY_KEY.has(k) && i !== null && i >= 0) mods[k] = i;
  }
  const c = o.colors as Record<string, unknown> | null | undefined;
  const colors = c && typeof c === 'object'
    ? { primary: int(c.primary, 0, MAX_COLOR) ?? 0, secondary: int(c.secondary, 0, MAX_COLOR) ?? 0, pearl: int(c.pearl, 0, MAX_COLOR) ?? 0, wheel: int(c.wheel, 0, MAX_COLOR) ?? 0 }
    : null;
  const h = o.health as Record<string, unknown> | null | undefined;
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(-4000, Math.min(1000, Math.round(v))) : 1000);
  const health = h && typeof h === 'object' ? { engine: num(h.engine), body: num(h.body), tank: num(h.tank) } : null;
  return { mods, turbo: o.turbo === true, xenon: o.xenon === true, colors, tint: int(o.tint, 0, MAX_TINT) ?? 0, health };
}

export type Validation<T> = { ok: true; value: T } | { ok: false; error: string };

/** Valide l'état demandé par le client (cosmétique + performances, jamais la santé). */
export function validateRequested(raw: unknown): Validation<Omit<VehicleProps, 'health'>> {
  if (!raw || typeof raw !== 'object') return { ok: false, error: 'INVALID_PROPS' };
  const o = raw as Record<string, unknown>;
  const mods: Record<string, number> = {};
  if (o.mods !== undefined) {
    if (!o.mods || typeof o.mods !== 'object') return { ok: false, error: 'INVALID_PROPS' };
    for (const [k, v] of Object.entries(o.mods as Record<string, unknown>)) {
      if (!SLOT_BY_KEY.has(k)) return { ok: false, error: 'UNKNOWN_MOD' };
      const i = int(v, -1, MAX_MOD_INDEX);
      if (i === null) return { ok: false, error: 'INVALID_PROPS' };
      if (i >= 0) mods[k] = i;
    }
  }
  if (o.turbo !== undefined && typeof o.turbo !== 'boolean') return { ok: false, error: 'INVALID_PROPS' };
  if (o.xenon !== undefined && typeof o.xenon !== 'boolean') return { ok: false, error: 'INVALID_PROPS' };
  let colors: VehicleColors | null = null;
  if (o.colors !== undefined && o.colors !== null) {
    const c = o.colors as Record<string, unknown>;
    const p = int(c.primary, 0, MAX_COLOR), s = int(c.secondary, 0, MAX_COLOR), pe = int(c.pearl, 0, MAX_COLOR), w = int(c.wheel, 0, MAX_COLOR);
    if (p === null || s === null || pe === null || w === null) return { ok: false, error: 'INVALID_PROPS' };
    colors = { primary: p, secondary: s, pearl: pe, wheel: w };
  }
  const tint = o.tint === undefined ? 0 : int(o.tint, 0, MAX_TINT);
  if (tint === null) return { ok: false, error: 'INVALID_PROPS' };
  return { ok: true, value: { mods, turbo: o.turbo === true, xenon: o.xenon === true, colors, tint } };
}

export interface QuoteLine { key: string; label: string; price: number }
export interface Quote { cost: number; lines: QuoteLine[]; next: VehicleProps }

const pct = (price: number, percent: number, min: number) => Math.max(min, Math.round(price * percent / 100));

/** Prix d'une option (niveau / rang `index`, 0 = première pièce) ; d'origine (-1) = gratuit. */
export function optionPrice(slotKey: string, index: number, vehiclePrice: number, p: CustomsPrices): number {
  const s = SLOT_BY_KEY.get(slotKey);
  if (!s || index < 0) return 0;
  if (s.kind === 'performance') return pct(vehiclePrice, p.performancePercent, p.performanceMin) * (index + 1);
  return p.bodyBase + p.bodyStep * index;
}

/** Devis : différences entre l'état enregistré et l'état demandé. Remettre d'origine est gratuit. */
export function quote(current: VehicleProps, wanted: Omit<VehicleProps, 'health'>, vehiclePrice: number, p: CustomsPrices): Quote {
  const lines: QuoteLine[] = [];
  for (const s of MOD_SLOTS) {
    const before = current.mods[s.key] ?? -1;
    const after = wanted.mods[s.key] ?? -1;
    if (before !== after && after >= 0) lines.push({ key: s.key, label: `${s.label} ${after + 1}`, price: optionPrice(s.key, after, vehiclePrice, p) });
  }
  if (wanted.turbo && !current.turbo) lines.push({ key: 'turbo', label: 'Turbo', price: pct(vehiclePrice, p.turboPercent, p.turboMin) });
  if (wanted.xenon && !current.xenon) lines.push({ key: 'xenon', label: 'Phares xénon', price: p.xenon });
  const cb = current.colors, ca = wanted.colors;
  if (ca) {
    for (const k of ['primary', 'secondary', 'pearl', 'wheel'] as const) {
      if (!cb || cb[k] !== ca[k]) lines.push({ key: `color.${k}`, label: { primary: 'Couleur principale', secondary: 'Couleur secondaire', pearl: 'Nacré', wheel: 'Couleur des jantes' }[k], price: p.paint });
    }
  }
  if (wanted.tint !== current.tint && wanted.tint > 0) lines.push({ key: 'tint', label: 'Vitres teintées', price: p.tint });
  const cost = lines.reduce((a, l) => a + l.price, 0);
  return { cost, lines, next: { ...wanted, mods: { ...wanted.mods }, health: current.health } };
}

/** Coût de réparation d'après la santé relevée par le serveur (1 000 = neuf). 0 si intact. */
export function repairCost(h: VehicleHealth | null, p: CustomsPrices): number {
  if (!h) return 0;
  const damage = [h.engine, h.body, h.tank].reduce((a, v) => a + (1000 - Math.max(0, Math.min(1000, v))), 0);
  if (damage < 15) return 0;
  return Math.max(p.repairMin, Math.round(damage * p.repairPerPoint));
}

/** Un véhicule est détruit (explosion, moteur à -4 000) d'après les relevés serveur. */
export function isWrecked(h: VehicleHealth): boolean {
  return h.engine <= -3900 || h.tank <= -999;
}

export interface InsuranceRules { claimPercent: number; claimMin: number; claimMax: number }

/** Franchise de l'assurance pour récupérer un véhicule détruit. */
export function insuranceFee(vehiclePrice: number, r: InsuranceRules): number {
  return Math.min(r.claimMax, Math.max(r.claimMin, Math.round(vehiclePrice * r.claimPercent / 100)));
}
