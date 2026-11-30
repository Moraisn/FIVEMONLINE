// Accès au téléphone LB Phone depuis l'iframe d'une application personnalisée (globals documentés :
// fetchNui, onNuiEvent, onSettingsChange, appIdentifier, components). Hors téléphone (navigateur) : données
// d'aperçu, aucune action réelle. Les données de jeu viennent toujours de fw-core via le client Lua.

type Settings = { display?: { theme?: 'dark' | 'light' } } & Record<string, unknown>;
interface PhoneGlobals {
  fetchNui?: <T>(event: string, data?: unknown, scriptName?: string) => Promise<T>;
  onNuiEvent?: <T>(event: string, cb: (data: T) => void) => void;
  onSettingsChange?: (cb: (s: Settings) => void) => void;
  settings?: Settings;
  appIdentifier?: string;
  components?: {
    setPopUp?: (p: { title: string; description?: string; buttons: { title: string; color?: 'red' | 'blue'; bold?: boolean; cb?: () => void }[] }) => void;
  };
}
const g = globalThis as unknown as PhoneGlobals & { resourceName?: string };

// En jeu, la page est servie par FiveM (nui:// ou https://cfx-nui-<ressource>/) : on le détecte par l'adresse,
// PAS par la présence des globals de LB Phone (injectés parfois après le chargement de la page). Les données
// d'aperçu ne sont utilisées QUE hors jeu (navigateur de développement).
export const inGame = location.protocol === 'nui:' || location.hostname.startsWith('cfx-nui-');
const resource = () => g.resourceName || (location.hostname.startsWith('cfx-nui-') ? location.hostname.slice(8) : location.hostname) || 'fw-phone-bridge';
export const appId = (): string => (window as unknown as { __FW_APP__?: string }).__FW_APP__ ?? new URLSearchParams(location.search).get('app') ?? g.appIdentifier ?? 'fw-heists';

export type Result<T> = { ok: true; data: T } | { ok: false; data: string };

/** Appel d'un callback NUI de notre ressource : fetchNui de LB Phone s'il est là, sinon requête NUI standard. */
async function nui<T>(event: string, data: unknown): Promise<T> {
  if (typeof g.fetchNui === 'function') return g.fetchNui<T>(event, data, resource());
  const r = await fetch(`https://${resource()}/${event}`, { method: 'POST', headers: { 'Content-Type': 'application/json; charset=UTF-8' }, body: JSON.stringify(data ?? {}) });
  return r.json() as Promise<T>;
}

/** Route fw-core autorisée pour le téléphone (liste blanche côté client Lua). Hors jeu : `mock`. */
export async function rpc<T>(name: string, payload: unknown = {}, mock?: T): Promise<Result<T>> {
  if (!inGame) return mock !== undefined ? { ok: true, data: mock } : { ok: false, data: 'BROWSER' };
  try {
    const r = await nui<Result<T>>('fw:rpc', { name, payload });
    return r && typeof r === 'object' && 'ok' in r ? r : { ok: false, data: 'NO_RESPONSE' };
  } catch { return { ok: false, data: 'NO_RESPONSE' }; }
}

/** Action côté client Lua (GPS, livraison…). */
export async function action<T = unknown>(event: string, data: unknown = {}, mock?: T): Promise<Result<T>> {
  if (!inGame) return mock !== undefined ? { ok: true, data: mock } : { ok: false, data: 'BROWSER' };
  try {
    const r = await nui<Result<T>>(event, data);
    return r && typeof r === 'object' && 'ok' in r ? r : { ok: true, data: r as T };
  } catch { return { ok: false, data: 'NO_RESPONSE' }; }
}

export function onEvent<T>(event: string, cb: (d: T) => void) { g.onNuiEvent?.(event, cb); }

export function confirm(title: string, description: string, ok: string, cb: () => void) {
  if (g.components?.setPopUp) {
    g.components.setPopUp({ title, description, buttons: [{ title: 'Annuler' }, { title: ok, color: 'blue', bold: true, cb }] });
  } else if (window.confirm(`${title}\n${description}`)) cb();
}

/** Thème du téléphone (sombre / clair) : réglage du joueur, suivi en direct. */
export function themeOf(): 'dark' | 'light' {
  return g.settings?.display?.theme === 'light' ? 'light' : 'dark';
}
export function onTheme(cb: (t: 'dark' | 'light') => void) {
  g.onSettingsChange?.((s) => cb(s?.display?.theme === 'light' ? 'light' : 'dark'));
}

export const money = (n: number) => `${Math.round(n).toLocaleString('fr-FR')} $`;
export const requestId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;

export const ERRORS: Record<string, string> = {
  INSUFFICIENT_FUNDS: 'Fonds insuffisants sur votre compte.', DELIVERY_COOLDOWN: 'Le mécano est déjà en route, patientez un peu.',
  BAD_SPOT: 'Aucune route praticable près de vous.', ALREADY_OUT: 'Ce véhicule est déjà sorti.', VEHICLE_DESTROYED: 'Véhicule détruit : passez par l’assurance.',
  VEHICLE_IMPOUNDED: 'Véhicule en fourrière.', NOT_DESTROYED: 'Ce véhicule n’est pas détruit.', NOT_OUT: 'Ce véhicule n’est pas sorti.',
  NO_PERMISSION: 'Votre grade ne le permet pas.', SPAWN_FAILED: 'Livraison impossible, réessayez.', CONFLICT_RETRY: 'Réessayez.',
  RATE_LIMITED: 'Doucement…', NO_CHARACTER: 'Personnage non chargé.', NO_RESPONSE: 'Pas de réponse du jeu, réessayez.', BROWSER: 'Aperçu navigateur.', NOT_ALLOWED: 'Action non autorisée.',
};
export const errorText = (c: string) => ERRORS[c] ?? `Erreur (${c})`;
