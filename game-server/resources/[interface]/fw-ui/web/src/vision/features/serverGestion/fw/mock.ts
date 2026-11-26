// Aperçu navigateur uniquement : modules avec leurs valeurs par défaut (aucune donnée serveur).
import { CONFIG_MODULES, moduleDefaults } from '../../../../../../../../../../packages/domain/src/config/modules.ts';

export function mockModules() {
    return CONFIG_MODULES.map(m => ({ key: m.key, allowed: true, value: moduleDefaults(m), version: 0 }));
}
