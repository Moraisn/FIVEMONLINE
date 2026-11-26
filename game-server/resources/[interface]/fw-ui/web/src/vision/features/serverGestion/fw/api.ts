// fw : accès serveur de la Gestion. Toutes les écritures passent par les routes RPC `gestion.*` de fw-core
// (permission vérifiée côté serveur) via le proxy NUI `rpc` de fw-ui. Hors FiveM : données fictives.
import { fetchNui } from '@/hook';
import { isEnvBrowser } from '@utils/misc';

export type RpcResult<T> = { ok: true; data: T } | { ok: false; data: string };

export async function rpc<T>(name: string, payload: unknown = {}, mock?: T): Promise<RpcResult<T>> {
    if (isEnvBrowser()) return mock !== undefined ? { ok: true, data: mock } : { ok: false, data: 'BROWSER' };
    const r = await fetchNui<RpcResult<T>>('rpc', { name, payload });
    return r && typeof r === 'object' && 'ok' in r ? r : { ok: false, data: 'NO_RESPONSE' };
}

export interface Pos { x: number; y: number; z: number; w?: number }

/** Position et cap du joueur (bouton « Ma position »). */
export async function myPosition(): Promise<Pos | null> {
    if (isEnvBrowser()) return { x: -47.21, y: -1758.62, z: 29.42, w: 48.5 };
    const p = await fetchNui<Pos | null>('nui:gestion:myPosition', {});
    return p && typeof p.x === 'number' ? p : null;
}

export function teleport(p: Pos): void {
    if (!isEnvBrowser()) void fetchNui('nui:gestion:teleport', p);
}

const ERRORS: Record<string, string> = {
    NO_PERMISSION: 'Permission insuffisante.',
    CONFLICT: 'Quelqu’un a modifié ce module entre-temps : rechargez avant d’enregistrer.',
    TARGET_PROTECTED: 'Impossible : grade égal ou supérieur au vôtre.',
    CANNOT_GRANT: 'Vous ne pouvez pas donner une permission que vous n’avez pas.',
    ROLE_IN_USE: 'Grade attribué à des comptes : retirez-le d’abord.',
    PROTECTED_RESOURCE: 'Ressource protégée : arrêt impossible depuis le menu.',
    RATE_LIMITED: 'Trop de requêtes, patientez.',
    BROWSER: 'Aperçu navigateur : aucune donnée serveur.',
};

export function errorText(code: string): string {
    if (code.startsWith('INVALID_CONFIG:')) return `Valeur refusée — ${code.slice(15)}`;
    return ERRORS[code] ?? `Erreur : ${code}`;
}
