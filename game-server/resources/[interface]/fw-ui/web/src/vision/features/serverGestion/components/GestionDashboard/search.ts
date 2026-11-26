// fw : recherche dans NOS modules (nom du module et libellés de ses variables), au lieu de l'index Vision.
import { CONFIG_MODULES } from '../../../../../../../../../../../packages/domain/src/config/modules.ts';
import { normalizeSearch } from './navigation';
export interface SearchTarget { id: number; page?: string; section?: string; lab?: string }

export function searchPages(query: string, _t: (key: string) => string, moduleName: (id: number) => string) {
    const tokens = normalizeSearch(query).split(/\s+/).filter(Boolean);
    if (!tokens.length) return [];
    return CONFIG_MODULES.flatMap(m => Object.entries(m.fields).flatMap(([key, field]) => {
        const path = `${moduleName(m.page)} › ${field.label}`;
        if (!tokens.every(token => normalizeSearch(path).includes(token))) return [];
        return [{ key: `search:${m.key}:${key}`, target: { id: m.page, section: key } as SearchTarget, path, label: field.label }];
    }));
}
