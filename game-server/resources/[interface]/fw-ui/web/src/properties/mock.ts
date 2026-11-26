// Données d'aperçu navigateur uniquement (rpc les renvoie hors FiveM) : jamais en jeu.
import type { Agency } from './types';

const base = (id: string, label: string, type: Agency['properties'][number]['type'], price: number, x: number, y: number, minLevel = 0, styles = true) => ({
  id, label, type, price, entrance: { x, y, z: 30 }, stashWeight: 150, crewAllowed: type !== 'apartment' && type !== 'house', minLevel,
  styles: styles ? [{ id: 'standard', label: 'Standard', price: 0 }, { id: 'renove', label: 'Rénové', price: 45_000 }, { id: 'luxe', label: 'Haut de gamme', price: 220_000 }] : [],
  upgrades: [{ id: 'coffre-plus', label: 'Coffre agrandi (+100 kg)', price: 25_000, stashBonus: 100 }, { id: 'coffre-max', label: 'Chambre forte (+250 kg)', price: 85_000, stashBonus: 250 }],
});

export const MOCK_AGENCY: Agency = {
  properties: [
    base('apt-alta', 'Appartement — Alta Street', 'apartment', 95_000, -269.9, -955.9),
    base('apt-eclipse', 'Appartement — Eclipse Towers', 'apartment', 480_000, -773.9, 312.0),
    base('house-mirror', 'Maison — Mirror Park', 'house', 260_000, 1323.4, -583.1),
    base('house-vinewood', 'Villa — Vinewood Hills', 'house', 750_000, 346.4, 440.6),
    base('hideout-grove', 'Planque — Grove Street', 'hideout', 180_000, 126.2, -1928.8),
    base('hideout-delperro', 'Planque — Del Perro Heights', 'hideout', 620_000, -1447.3, -537.7),
    base('bunker-senora', 'Bunker — Grand Senora', 'bunker', 1_150_000, 1572.0, 2224.6, 10, false),
    base('bunker-paleto', 'Bunker — Forêt de Paleto', 'bunker', 1_400_000, -386.8, 4340.6, 10, false),
    base('lab-meth-elysian', 'Labo de méthamphétamine — Elysian Island', 'lab', 820_000, 860.9, -2361.5, 10, false),
    base('lab-coke-paleto', 'Labo de cocaïne — Paleto Bay', 'lab', 975_000, 52.6, 6338.4, 10, false),
    base('lab-weed-vinewood', 'Ferme de cannabis — Vinewood', 'lab', 690_000, 102.1, 175.4, 10, false),
  ],
  owned: [{ id: 1, catalogKey: 'hideout-grove', label: 'Planque — Grove Street', type: 'hideout', owner: 'PLAYER', entrance: { x: 126.2, y: -1928.8, z: 21.4 }, minLevel: 0,
    custom: { style: 'standard', upgrades: [] }, stashWeight: 200, paid: 180_000, resale: 90_000, canSell: true }],
  level: 6, bank: 412_500, crew: { canBuy: true, bank: 1_250_000 }, resalePercent: 50,
};
