// Types et outils partagés des écrans véhicules (D-122). Les prix affichés sont une estimation : le serveur
// recalcule le devis (packages/domain/src/vehicles/customs.ts) et c'est son montant qui est débité.
export interface Colors { primary: number; secondary: number; pearl: number; wheel: number }
export interface Props { mods: Record<string, number>; turbo: boolean; xenon: boolean; colors: Colors | null; tint: number; health?: unknown }
export interface Slot { slot: number; key: string; label: string; kind: 'performance' | 'body' | 'wheels' }
export interface Prices {
  performancePercent: number; performanceMin: number; bodyBase: number; bodyStep: number; turboPercent: number; turboMin: number;
  xenon: number; paint: number; tint: number; repairPerPoint: number; repairMin: number;
}
export interface CustomsServer { shop: string; vehicleId: number; model: string; plate: string; vehiclePrice: number; props: Props; prices: Prices; slots: Slot[]; repair: number; bank: number }
export type Options = Record<string, { count: number; names: string[] }>;

const pct = (price: number, percent: number, min: number) => Math.max(min, Math.round(price * percent / 100));

export function optionPrice(s: Slot, index: number, vehiclePrice: number, p: Prices): number {
  if (index < 0) return 0;
  if (s.kind === 'performance') return pct(vehiclePrice, p.performancePercent, p.performanceMin) * (index + 1);
  return p.bodyBase + p.bodyStep * index;
}

export interface Line { key: string; label: string; price: number }
export function estimate(cur: Props, want: Props, slots: Slot[], vehiclePrice: number, p: Prices): Line[] {
  const lines: Line[] = [];
  for (const s of slots) {
    const b = cur.mods[s.key] ?? -1, a = want.mods[s.key] ?? -1;
    if (b !== a && a >= 0) lines.push({ key: s.key, label: `${s.label} ${a + 1}`, price: optionPrice(s, a, vehiclePrice, p) });
  }
  if (want.turbo && !cur.turbo) lines.push({ key: 'turbo', label: 'Turbo', price: pct(vehiclePrice, p.turboPercent, p.turboMin) });
  if (want.xenon && !cur.xenon) lines.push({ key: 'xenon', label: 'Phares xénon', price: p.xenon });
  if (want.colors) {
    const names = { primary: 'Couleur principale', secondary: 'Couleur secondaire', pearl: 'Nacré', wheel: 'Couleur des jantes' } as const;
    for (const k of ['primary', 'secondary', 'pearl', 'wheel'] as const) if (!cur.colors || cur.colors[k] !== want.colors[k]) lines.push({ key: `c.${k}`, label: names[k], price: p.paint });
  }
  if (want.tint !== cur.tint && want.tint > 0) lines.push({ key: 'tint', label: 'Vitres teintées', price: p.tint });
  return lines;
}

/** Palette GTA (index de couleur du jeu) ; teintes d'affichage approximatives. */
export const PAINTS: { id: number; label: string; hex: string }[] = [
  { id: 0, label: 'Noir métallisé', hex: '#0d1116' }, { id: 1, label: 'Graphite', hex: '#1c1d21' }, { id: 12, label: 'Noir mat', hex: '#13181f' },
  { id: 3, label: 'Argent foncé', hex: '#454b4f' }, { id: 4, label: 'Argent', hex: '#999da0' }, { id: 6, label: 'Gris acier', hex: '#979a97' },
  { id: 111, label: 'Blanc', hex: '#f0f0f0' }, { id: 112, label: 'Blanc givré', hex: '#e8e8e0' }, { id: 120, label: 'Chrome', hex: '#b8b8b8' },
  { id: 27, label: 'Rouge', hex: '#c00e1a' }, { id: 28, label: 'Rouge Torino', hex: '#da1918' }, { id: 35, label: 'Rouge bonbon', hex: '#b60f25' },
  { id: 34, label: 'Cabernet', hex: '#49111d' }, { id: 36, label: 'Orange soleil', hex: '#d44a17' }, { id: 38, label: 'Orange', hex: '#f78616' },
  { id: 88, label: 'Jaune', hex: '#ffcf20' }, { id: 89, label: 'Jaune course', hex: '#fbe212' }, { id: 55, label: 'Vert citron', hex: '#66b81f' },
  { id: 50, label: 'Vert anglais', hex: '#122e2b' }, { id: 62, label: 'Bleu foncé', hex: '#233155' }, { id: 64, label: 'Bleu', hex: '#2354a1' },
  { id: 70, label: 'Bleu ultra', hex: '#0b9cf1' }, { id: 135, label: 'Rose vif', hex: '#f21f99' }, { id: 145, label: 'Violet', hex: '#621276' },
];
export const paintHex = (id: number) => PAINTS.find((p) => p.id === id)?.hex ?? '#3a3f4a';
export const TINTS = ['Aucune', 'Noir intégral', 'Fumé foncé', 'Fumé clair', 'Origine', 'Limousine', 'Vert'];

export const ERRORS: Record<string, string> = {
  INSUFFICIENT_FUNDS: 'Fonds insuffisants sur votre compte en banque.', NOT_AT_SHOP: 'Le véhicule a quitté l’atelier.', NOT_IN_VEHICLE: 'Restez dans le véhicule.',
  NOT_DRIVER: 'Prenez le volant.', NOT_OWNED: 'Ce véhicule ne vous appartient pas.', NO_PERMISSION: 'Votre grade ne le permet pas.', UNKNOWN_MOD: 'Pièce inconnue.',
  INVALID_PROPS: 'Modification invalide.', NOTHING_TO_REPAIR: 'Le véhicule est intact.', CUSTOMS_CLOSED: 'Les ateliers sont fermés.', RATE_LIMITED: 'Doucement…',
  NOT_DESTROYED: 'Ce véhicule n’est pas détruit.', NOT_AT_GARAGE: 'Rendez-vous à ce garage.', ALREADY_OUT: 'Ce véhicule est déjà sorti.',
  VEHICLE_DESTROYED: 'Véhicule détruit : réclamez l’assurance.', VEHICLE_IMPOUNDED: 'Véhicule en fourrière.', SPAWN_FAILED: 'Sortie impossible, réessayez.',
  CONFLICT_RETRY: 'Réessayez.', BROWSER: 'Aperçu navigateur.',
};
export const errorText = (c: string) => ERRORS[c] ?? `Action impossible (${c})`;
export const money = (n: number) => `${Math.round(n).toLocaleString('fr-FR')} $`;
export const requestId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
