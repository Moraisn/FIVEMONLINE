// Couche de compatibilité : configuration lue dans identity.json (jamais de nom codé en dur).
import identity from '../../../../../../../packages/shared-config/identity.json';

export const getConfig = () => ({ currencySymbol: identity.currency.symbol, currencyImage: '' });

/** Images configurables (Gestion → Images) : pas encore de configuration chez nous. */
export const getImage = (_name: string): string => '';
