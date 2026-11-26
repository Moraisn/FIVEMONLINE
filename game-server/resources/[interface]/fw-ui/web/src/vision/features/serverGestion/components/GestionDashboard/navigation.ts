// fw : modules de notre Gestion (pages : packages/domain/src/config/modules.ts + 10 Permissions, 11 Serveur, 12 Items, 13 Logs, 14 Joueurs, 15 Crews).
export const categories = [
    { id: 'general', modules: [10, 14, 15] },
    { id: 'gameplay', modules: [3, 5, 6, 7, 8, 12, 16, 17, 18, 20] },
    { id: 'illegal', modules: [4, 19] },
    { id: 'media', modules: [1] },
    { id: 'system', modules: [2, 9, 11, 13] },
] as const;

export type CategoryId = typeof categories[number]['id'];
export const QUICK_ACCESS_IDS = [14, 15, 12, 4, 10, 11];
export const RECENTS_KEY = 'serverGestion.recentModules.v1';
export const RECENTS_LIMIT = 6;

export function normalizeSearch(value: string): string {
    return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase().trim();
}

export function getCategory(id: number): CategoryId {
    return categories.find(category => (category.modules as readonly number[]).includes(id))?.id ?? 'system';
}

export function readRecents(): string[] {
    try {
        const value: unknown = JSON.parse(localStorage.getItem(RECENTS_KEY) ?? '[]');
        return Array.isArray(value)
            ? [...new Set(value.filter((key): key is string => typeof key === 'string'))].slice(0, RECENTS_LIMIT)
            : [];
    } catch {
        return [];
    }
}
