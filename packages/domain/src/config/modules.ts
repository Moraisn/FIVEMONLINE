// Modules de la Gestion (touche G) — D-116. Chaque module = une clé de `server_config`, un schéma de champs,
// une permission `gestion.<clé>` et une visibilité : `public` (diffusé à tous les clients) ou serveur uniquement.
// Ajouter une variable modifiable = ajouter un champ ici ; serveur et interface suivent automatiquement.
import { defaults, validateObject, type Fields } from './fields.ts';
import { PROPERTY_TYPES } from '../properties/properties.ts';
import { MISSION_BOARDS } from '../missions/missions.ts';

export interface ConfigModule {
  key: string;
  /** Identifiant numérique de page (navigation de la Gestion Vision). */
  page: number;
  category: 'general' | 'gameplay' | 'illegal' | 'media' | 'system';
  label: string;
  description: string;
  icon: string;
  /** Diffusé à tous les clients (GlobalState). Jamais pour une valeur sensible. */
  public: boolean;
  fields: Fields;
}

const HEIST_TYPES = [
  { value: 'superette', label: 'Supérette' },
  { value: 'liquor', label: 'Magasin d’alcool' },
  { value: 'binco', label: 'Magasin de vêtements' },
  { value: 'barber', label: 'Barbier' },
  { value: 'tattoo', label: 'Salon de tatouage' },
  { value: 'ammu', label: 'Armurerie' },
  { value: 'jewelry', label: 'Bijouterie' },
  { value: 'fleeca', label: 'Banque Fleeca' },
] as const;

const MODULES: ConfigModule[] = [
  {
    key: 'loadingScreen', page: 1, category: 'media', icon: 'loader', public: true,
    label: 'Écran de chargement',
    description: 'Fonds, astuces et couleur de l’écran affiché pendant la connexion (fw-loadscreen).',
    fields: {
      accent: { type: 'color', label: 'Couleur d’accent', default: '#FF3D6E' },
      backgrounds: { type: 'urlList', label: 'Images de fond (diaporama)', help: 'URL https:// (CDN). Vide : fond animé par défaut.', maxItems: 12, default: [] },
      slideSeconds: { type: 'int', label: 'Durée par image', min: 3, max: 60, default: 8, unit: 's' },
      tagline: { type: 'text', label: 'Accroche (vide = identity.json)', max: 120, default: '' },
      tips: { type: 'textList', label: 'Astuces', help: 'Ne citer que des règles déjà en jeu.', maxItems: 20, maxLength: 160, default: [] },
      showSteps: { type: 'bool', label: 'Afficher les étapes de chargement', default: true },
    },
  },
  {
    key: 'discord', page: 2, category: 'system', icon: 'discord', public: false,
    label: 'Discord',
    description: 'Serveur Discord lié : les rôles des membres donnent leurs accès staff (voir Permissions). Le jeton du bot reste dans secrets.cfg.',
    fields: {
      enabled: { type: 'bool', label: 'Synchroniser les rôles Discord', default: false },
      guildId: { type: 'snowflake', label: 'Identifiant du serveur Discord (guild)', default: '' },
      requireMember: { type: 'bool', label: 'Refuser la connexion aux non-membres du Discord', help: 'Attention : D-020 prévoit un accès public sans whitelist.', default: false },
      refreshMinutes: { type: 'int', label: 'Rafraîchissement des rôles', min: 5, max: 1440, default: 30, unit: 'min' },
    },
  },
  {
    key: 'gameplay', page: 3, category: 'gameplay', icon: 'gamepad', public: false,
    label: 'Variables de jeu',
    description: 'Valeurs utilisées par le serveur. Les changements s’appliquent immédiatement aux nouvelles opérations.',
    fields: {
      startingCash: { type: 'int', label: 'Argent liquide de départ', min: 0, max: 100_000, default: 500, unit: '$' },
      startingBank: { type: 'int', label: 'Banque de départ', min: 0, max: 1_000_000, default: 5000, unit: '$' },
      giveCashMaxDistance: { type: 'number', label: 'Distance max. pour donner du liquide', min: 1, max: 10, step: 0.5, default: 3, unit: 'm' },
      crewCreationCost: { type: 'int', label: 'Coût de création d’un crew', min: 0, max: 10_000_000, default: 25000, unit: '$' },
      arrivalCinematic: { type: 'bool', label: 'Cinématique d’arrivée', default: true },
      needsEnabled: { type: 'bool', label: 'Faim et soif', default: true },
      hungerPerMinute: { type: 'number', label: 'Perte de faim par minute', min: 0, max: 10, step: 0.05, default: 0.35, unit: '%' },
      thirstPerMinute: { type: 'number', label: 'Perte de soif par minute', min: 0, max: 10, step: 0.05, default: 0.5, unit: '%' },
      needsDamage: { type: 'int', label: 'Dégâts par minute à 0 % (faim ou soif)', min: 0, max: 50, default: 5, unit: 'PV' },
    },
  },
  {
    key: 'robberies', page: 4, category: 'illegal', icon: 'mask', public: true,
    label: 'Braquages',
    description: 'Lieux braquables (supérettes, bijouteries…) : PNJ, caisses, coffre, butin, recharge. Le déroulé en jeu arrive avec le moteur de missions (Phase 4).',
    fields: {
      sites: {
        type: 'list', label: 'Lieux', maxItems: 200, itemLabel: 'braquage', titleField: 'label',
        fields: {
          id: { type: 'text', label: 'Identifiant', help: 'minuscules, chiffres, tirets', min: 3, max: 40, default: 'nouveau-braquage' },
          label: { type: 'text', label: 'Nom', min: 2, max: 60, default: 'Nouveau braquage' },
          type: { type: 'select', label: 'Type', options: HEIST_TYPES, default: 'superette' },
          enabled: { type: 'bool', label: 'Actif', default: false },
          clerkModel: { type: 'text', label: 'Modèle du PNJ', min: 0, max: 40, default: 'mp_m_shopkeep_01' },
          clerk: { type: 'position', label: 'Position du PNJ (caissier)', heading: true },
          registers: { type: 'positionList', label: 'Caisses', maxItems: 8 },
          safe: { type: 'position', label: 'Coffre', optional: true },
          rewardMin: { type: 'int', label: 'Butin minimum', min: 0, max: 1_000_000, default: 800, unit: '$' },
          rewardMax: { type: 'int', label: 'Butin maximum', min: 0, max: 1_000_000, default: 2500, unit: '$' },
          durationSeconds: { type: 'int', label: 'Durée du vol', min: 5, max: 600, default: 45, unit: 's' },
          cooldownMinutes: { type: 'int', label: 'Recharge du lieu', min: 1, max: 1440, default: 45, unit: 'min' },
          wantedLevel: { type: 'int', label: 'Niveau de recherche déclenché', min: 0, max: 5, default: 2, unit: '★' },
          minPlayers: { type: 'int', label: 'Joueurs minimum sur place', min: 1, max: 8, default: 1 },
        },
      },
    },
  },
];

// Missions (Phase 4) : contact PNJ + étapes.
MODULES.push({
  key: 'missions', page: 5, category: 'gameplay', icon: 'route', public: true,
  label: 'Missions',
  description: 'Missions de contact : PNJ de départ, étapes (se rendre à un point, rester sur place pour ramasser / livrer), récompense, part crew, délai, recharge.',
  fields: {
    list: {
      type: 'list', label: 'Missions', maxItems: 100, itemLabel: 'mission', feminine: true, titleField: 'label',
      fields: {
        id: { type: 'text', label: 'Identifiant', help: 'minuscules, chiffres, tirets', min: 3, max: 40, default: 'nouvelle-mission' },
        label: { type: 'text', label: 'Nom', min: 2, max: 60, default: 'Nouvelle mission' },
        description: { type: 'text', label: 'Briefing', max: 300, default: '', multiline: true },
        enabled: { type: 'bool', label: 'Active', default: false },
        contactModel: { type: 'text', label: 'Modèle du contact', min: 0, max: 40, default: 'a_m_m_business_01' },
        contact: { type: 'position', label: 'Position du contact', heading: true },
        instanced: { type: 'bool', label: 'Instance privée (participants isolés des autres joueurs)', default: false },
        board: { type: 'select', label: 'Lancement', help: 'Contact PNJ ou ordinateur d’un bien (appartement / maison / planque, bunker, salle d’arcade).', options: MISSION_BOARDS, default: 'contact' },
        heistOnly: { type: 'bool', label: 'Braquage uniquement (lancée depuis le tableau d’une planque, pas de contact)', default: false },
        maxPlayers: { type: 'int', label: 'Joueurs max. (meneur + crew)', min: 1, max: 8, default: 4 },
        timeLimitMinutes: { type: 'int', label: 'Temps limite', min: 1, max: 120, default: 20, unit: 'min' },
        reward: { type: 'int', label: 'Récompense de base', min: 0, max: 1_000_000, default: 8000, unit: '$' },
        crewShare: { type: 'number', label: 'Part versée au crew', min: 0, max: 1, step: 0.05, default: 0.4 },
        cooldownMinutes: { type: 'int', label: 'Recharge (par meneur)', min: 0, max: 1440, default: 15, unit: 'min' },
        steps: {
          type: 'list', label: 'Étapes', maxItems: 20, itemLabel: 'étape', feminine: true, titleField: 'label',
          fields: {
            type: { type: 'select', label: 'Type', options: [{ value: 'goto', label: 'Se rendre à un point' }, { value: 'interact', label: 'Rester sur place (ramasser, livrer…)' }, { value: 'eliminate', label: 'Éliminer des PNJ hostiles' }], default: 'goto' },
            label: { type: 'text', label: 'Objectif affiché', min: 2, max: 80, default: 'Rendez-vous au point' },
            position: { type: 'position', label: 'Position' },
            radius: { type: 'number', label: 'Rayon', min: 1, max: 50, step: 0.5, default: 5, unit: 'm' },
            interactSeconds: { type: 'int', label: 'Durée sur place', min: 0, max: 300, default: 10, unit: 's' },
            carriesGoods: { type: 'bool', label: 'Le joueur transporte ensuite la marchandise (perdue à sa mort)', default: false },
            wantedLevel: { type: 'int', label: 'Niveau de recherche déclenché', min: 0, max: 5, default: 0, unit: '★' },
            enemyCount: { type: 'int', label: 'Éliminer : nombre d’ennemis', min: 1, max: 12, default: 4 },
            enemyModel: { type: 'text', label: 'Éliminer : modèle des ennemis', min: 0, max: 40, default: 'g_m_y_mexgoon_01' },
            enemyWeapon: { type: 'text', label: 'Éliminer : arme des ennemis', min: 0, max: 40, default: 'WEAPON_PISTOL' },
            enemyArmour: { type: 'int', label: 'Éliminer : gilet', min: 0, max: 100, default: 0 },
            enemyAccuracy: { type: 'int', label: 'Éliminer : précision', min: 0, max: 100, default: 30, unit: '%' },
          },
        },
      },
    },
  },
});

// Police PNJ (Phase 5, directeur v0).
const lvl = (n: number, label: string, unit: string, min: number, max: number, def: number) =>
  ({ type: 'int', label: `${label} — ${n} ★`, min, max, default: def, unit }) as const;
MODULES.push({
  key: 'police', page: 6, category: 'gameplay', icon: 'police', public: false,
  label: 'Police',
  description: 'Directeur de police PNJ : agents par niveau, budget global d’agents, distance de repérage, délai pour semer la police.',
  fields: {
    enabled: { type: 'bool', label: 'Police PNJ active', default: true },
    sightRadius: { type: 'int', label: 'Distance de repérage', min: 20, max: 200, default: 70, unit: 'm' },
    globalBudget: { type: 'int', label: 'Budget global d’agents (tout le serveur)', min: 10, max: 200, default: 120 },
    clearOnDeath: { type: 'bool', label: 'Effacer la recherche à la mort (en attendant les arrestations)', default: true },
    units1: lvl(1, 'Agents', '', 0, 40, 4), units2: lvl(2, 'Agents', '', 0, 40, 8), units3: lvl(3, 'Agents', '', 0, 40, 12),
    units4: lvl(4, 'Agents', '', 0, 40, 18), units5: lvl(5, 'Agents', '', 0, 40, 24),
    escape1: lvl(1, 'Délai pour semer', 's', 5, 900, 20), escape2: lvl(2, 'Délai pour semer', 's', 5, 900, 35), escape3: lvl(3, 'Délai pour semer', 's', 5, 900, 55),
    escape4: lvl(4, 'Délai pour semer', 's', 5, 900, 80), escape5: lvl(5, 'Délai pour semer', 's', 5, 900, 110),
  },
});

// Véhicules (Phase 2) : concession, garages, catalogue. Positions par défaut approximatives (à ajuster en jeu, K-035).
const VEHICLE_CATEGORIES = [
  { value: 'compact', label: 'Compactes' }, { value: 'sedan', label: 'Berlines' }, { value: 'sport', label: 'Sportives' },
  { value: 'suv', label: 'SUV' }, { value: 'moto', label: 'Motos' }, { value: 'utility', label: 'Utilitaires' },
] as const;
const car = (id: string, label: string, price: number, category: string) => ({ id, label, price, category, enabled: true });
MODULES.push({
  key: 'vehicles', page: 7, category: 'gameplay', icon: 'car', public: true,
  label: 'Véhicules',
  description: 'Concession (achat personnel ou sur la banque du crew), garages (sortie / rangement) et catalogue avec les prix.',
  fields: {
    dealer: { type: 'position', label: 'Concession (point d’achat)', heading: true, optional: true },
    garages: {
      type: 'list', label: 'Garages', maxItems: 50, itemLabel: 'garage', titleField: 'label',
      default: [
        { id: 'legion', label: 'Garage Legion Square', access: { x: 215.82, y: -809.98, z: 30.73 }, spawn: { x: 227.7, y: -800.3, z: 30.6, w: 157 }, radius: 6 },
        { id: 'sandy', label: 'Garage Sandy Shores', access: { x: 1737.6, y: 3710.2, z: 34.1 }, spawn: { x: 1722.7, y: 3713.9, z: 34.2, w: 20 }, radius: 6 },
      ],
      fields: {
        id: { type: 'text', label: 'Identifiant', min: 2, max: 30, default: 'garage' },
        label: { type: 'text', label: 'Nom', min: 2, max: 50, default: 'Nouveau garage' },
        access: { type: 'position', label: 'Point d’accès (à pied)' },
        spawn: { type: 'position', label: 'Point de sortie du véhicule', heading: true },
        radius: { type: 'number', label: 'Rayon d’accès', min: 2, max: 20, step: 0.5, default: 6, unit: 'm' },
      },
    },
    catalogue: {
      type: 'list', label: 'Catalogue', maxItems: 300, itemLabel: 'modèle', titleField: 'label',
      default: [
        car('blista', 'Blista', 16000, 'compact'), car('issi2', 'Issi', 18000, 'compact'), car('asea', 'Asea', 14000, 'sedan'),
        car('tailgater', 'Tailgater', 55000, 'sedan'), car('buffalo', 'Buffalo', 35000, 'sport'), car('sultan', 'Sultan', 45000, 'sport'),
        car('baller', 'Baller', 90000, 'suv'), car('bati', 'Bati 801', 15000, 'moto'), car('sanchez', 'Sanchez', 8000, 'moto'),
        car('speedo', 'Speedo', 30000, 'utility'),
      ],
      fields: {
        id: { type: 'text', label: 'Modèle (nom de spawn)', help: 'ex. sultan, buffalo', min: 2, max: 30, default: 'blista' },
        label: { type: 'text', label: 'Nom affiché', min: 2, max: 50, default: 'Nouveau véhicule' },
        price: { type: 'int', label: 'Prix', min: 0, max: 50_000_000, default: 20000, unit: '$' },
        category: { type: 'select', label: 'Catégorie', options: VEHICLE_CATEGORIES, default: 'compact' },
        enabled: { type: 'bool', label: 'En vente', default: true },
      },
    },
  },
});

// Magasins de vêtements (repris de Vision : Binco, Suburban, Ponsonbys). Positions par défaut approximatives (K-040).
const shop = (id: string, label: string, x: number, y: number, z: number) => ({ id, label, position: { x, y, z }, radius: 4 });
const price = (label: string, d: number) => ({ type: 'int' as const, label, min: 0, max: 100_000, default: d, unit: '$' });
MODULES.push({
  key: 'clothes', page: 8, category: 'gameplay', icon: 'shirt', public: true,
  label: 'Vêtements',
  description: 'Magasins de vêtements et prix par catégorie. Chaque achat crée un item vêtement (inventaire → Vêtements) que l’on porte ou retire.',
  fields: {
    shops: {
      type: 'list', label: 'Magasins', maxItems: 40, itemLabel: 'magasin', titleField: 'label',
      default: [
        shop('binco_textile', 'Binco — Textile City', 72.3, -1399.1, 29.4), shop('binco_vespucci', 'Binco — Vespucci', -822.4, -1073.7, 11.3),
        shop('suburban_hawick', 'Suburban — Hawick', 125.8, -223.8, 54.6), shop('ponsonbys_rockford', 'Ponsonbys — Rockford', -164.6, -302.0, 39.7),
        shop('discount_sandy', 'Discount Store — Sandy Shores', 1196.6, 2710.1, 38.2), shop('discount_paleto', 'Discount Store — Paleto Bay', 4.9, 6512.3, 31.9),
      ],
      fields: {
        id: { type: 'text', label: 'Identifiant', min: 2, max: 30, default: 'magasin' },
        label: { type: 'text', label: 'Nom', min: 2, max: 50, default: 'Nouveau magasin' },
        position: { type: 'position', label: 'Point d’accès' },
        radius: { type: 'number', label: 'Rayon', min: 1, max: 15, step: 0.5, default: 4, unit: 'm' },
      },
    },
    priceTorso2: price('Prix — haut', 60), priceUndershirt: price('Prix — sous-haut', 30), priceTorso: price('Prix — bras', 10),
    pricePants: price('Prix — bas', 50), priceShoes: price('Prix — chaussures', 45), priceBag: price('Prix — sac', 80),
    priceAccessory: price('Prix — cou', 25), priceMask: price('Prix — masque', 40), priceHat: price('Prix — chapeau', 30),
    priceGlasses: price('Prix — lunettes', 35), priceOutfit: price('Prix — enregistrer la tenue', 100),
  },
});

// Monde : météo et heure synchronisées (repris de Vision : Gestion → Météo / heure, commandes /weather, /time).
export const WEATHERS = [
  { value: 'EXTRASUNNY', label: 'Grand soleil' }, { value: 'CLEAR', label: 'Dégagé' }, { value: 'CLOUDS', label: 'Nuageux' },
  { value: 'OVERCAST', label: 'Couvert' }, { value: 'SMOG', label: 'Brume de pollution' }, { value: 'FOGGY', label: 'Brouillard' },
  { value: 'RAIN', label: 'Pluie' }, { value: 'THUNDER', label: 'Orage' }, { value: 'CLEARING', label: 'Éclaircies' },
  { value: 'SNOW', label: 'Neige' }, { value: 'BLIZZARD', label: 'Blizzard' }, { value: 'SNOWLIGHT', label: 'Neige légère' },
  { value: 'XMAS', label: 'Noël' }, { value: 'HALLOWEEN', label: 'Halloween' },
] as const;
MODULES.push({
  key: 'world', page: 9, category: 'system', icon: 'sun', public: true,
  label: 'Météo et heure',
  description: 'Météo et heure identiques pour tous les joueurs. L’heure avance avec le temps réel (1 min réelle = 2 min en jeu par défaut) sauf si elle est figée.',
  fields: {
    weather: { type: 'select', label: 'Météo', options: WEATHERS, default: 'EXTRASUNNY' },
    hour: { type: 'int', label: 'Heure de référence', min: 0, max: 23, default: 12, unit: 'h' },
    minute: { type: 'int', label: 'Minute de référence', min: 0, max: 59, default: 0, unit: 'min' },
    freezeTime: { type: 'bool', label: 'Figer l’heure', default: false },
    minutesPerRealMinute: { type: 'int', label: 'Vitesse du temps (minutes de jeu par minute réelle)', min: 1, max: 60, default: 2 },
    blackout: { type: 'bool', label: 'Black-out (coupure de courant)', default: false },
  },
});

// Mort et hôpital (GAME_DESIGN §7, D-012). Positions par défaut approximatives (K-044).
const hospital = (id: string, label: string, x: number, y: number, z: number, w: number) => ({ id, label, position: { x, y, z, w } });
MODULES.push({
  key: 'medical', page: 16, category: 'gameplay', icon: 'heart', public: true,
  label: 'Mort et hôpital',
  description: 'Délai avant réapparition, frais médicaux (base + % du liquide porté, plafonnés), hôpitaux de réapparition, protection à la réapparition.',
  fields: {
    respawnSeconds: { type: 'int', label: 'Délai avant de pouvoir réapparaître', min: 5, max: 900, default: 60, unit: 's' },
    feeBase: { type: 'int', label: 'Frais médicaux de base', min: 0, max: 100_000, default: 500, unit: '$' },
    feeCashPercent: { type: 'number', label: 'Part du liquide porté ajoutée aux frais', min: 0, max: 100, step: 1, default: 10, unit: '%' },
    feeCap: { type: 'int', label: 'Plafond des frais médicaux', min: 0, max: 1_000_000, default: 5000, unit: '$' },
    protectionSeconds: { type: 'int', label: 'Protection à la réapparition (invulnérable, sans arme)', min: 0, max: 60, default: 10, unit: 's' },
    hospitals: {
      type: 'list', label: 'Hôpitaux (réapparition au plus proche)', maxItems: 20, itemLabel: 'hôpital', titleField: 'label',
      default: [
        hospital('pillbox', 'Pillbox Hill', 298.6, -584.5, 43.3, 70), hospital('zonah', 'Mount Zonah', -449.7, -340.8, 34.5, 80),
        hospital('central', 'Central Los Santos', 340.2, -1396.1, 32.5, 50), hospital('sandy', 'Sandy Shores', 1839.4, 3672.9, 34.3, 210),
        hospital('paleto', 'Paleto Bay', -247.3, 6331.2, 32.4, 225),
      ],
      fields: {
        id: { type: 'text', label: 'Identifiant', min: 2, max: 30, default: 'hopital' },
        label: { type: 'text', label: 'Nom', min: 2, max: 50, default: 'Nouvel hôpital' },
        position: { type: 'position', label: 'Point de réapparition', heading: true },
      },
    },
  },
});

// Arrestation et prison (D-013). Bolingbroke par défaut, positions approximatives (K-045).
MODULES.push({
  key: 'prison', page: 17, category: 'gameplay', icon: 'lock', public: true,
  label: 'Arrestation et prison',
  description: 'Peine selon les étoiles (comptée en ligne seulement), amende, périmètre de la prison, travail (réduction de peine), évasion (réussite : 3 étoiles ; échec : +50 % de peine).',
  fields: {
    enabled: { type: 'bool', label: 'Arrestations par la police PNJ', default: true },
    minMinutes: { type: 'int', label: 'Peine à 1 étoile', min: 1, max: 60, default: 3, unit: 'min' },
    maxMinutes: { type: 'int', label: 'Peine à 5 étoiles', min: 1, max: 120, default: 12, unit: 'min' },
    finePerStar: { type: 'int', label: 'Amende par étoile', min: 0, max: 100_000, default: 1000, unit: '$' },
    inside: { type: 'position', label: 'Arrivée en cellule (cour)', heading: true, optional: true, help: 'Vide : Bolingbroke par défaut.' },
    release: { type: 'position', label: 'Point de libération', heading: true, optional: true, help: 'Vide : Bolingbroke par défaut.' },
    center: { type: 'position', label: 'Centre du périmètre', optional: true, help: 'Vide : Bolingbroke par défaut.' },
    radius: { type: 'number', label: 'Rayon du périmètre', min: 30, max: 400, step: 5, default: 170, unit: 'm' },
    workPoints: { type: 'positionList', label: 'Postes de travail', help: 'Vide : trois postes par défaut dans la cour.', maxItems: 12 },
    workPay: { type: 'int', label: 'Paie par tâche', min: 0, max: 1000, default: 15, unit: '$' },
    workReduceSeconds: { type: 'int', label: 'Réduction de peine par tâche', min: 0, max: 120, default: 15, unit: 's' },
    workSeconds: { type: 'int', label: 'Durée d’une tâche', min: 3, max: 60, default: 8, unit: 's' },
    escapePoint: { type: 'position', label: 'Point d’évasion (brèche)', optional: true, help: 'Vide : mur sud-est de Bolingbroke.' },
    escapeHoldSeconds: { type: 'int', label: 'Durée pour forcer la brèche', min: 5, max: 300, default: 45, unit: 's' },
    escapeWindowMinutes: { type: 'int', label: 'Délai pour sortir du périmètre après la brèche', min: 1, max: 30, default: 4, unit: 'min' },
  },
});

// Propriétés (D-120, modèle GTA Online : chacun son exemplaire, intérieur instancié). Intérieurs GTA chargés par
// bob74_ipl ; positions extérieures par défaut approximatives (K-046), à placer avec « Ma position ».
const LOW = { x: 265.94, y: -1007.18, z: -101.01, w: 0 };      // appartement bas de gamme
const MID = { x: 346.55, y: -1012.85, z: -99.2, w: 357 };      // appartement moyen
const HIGH = { x: -786.87, y: 315.76, z: 217.64, w: 0 };       // appartement haut de gamme (Eclipse Towers)
const BUNKER = { x: 899.55, y: -3246.04, z: -98.04, w: 90 };
const METH = { x: 996.92, y: -3200.7, z: -36.39, w: 270 };
const COKE = { x: 1088.68, y: -3187.68, z: -38.99, w: 180 };
const WEED = { x: 1066.01, y: -3183.38, z: -39.16, w: 90 };
const ARCADE = { x: 2732.0, y: -385.0, z: -48.99, w: 180 };   // salle d'arcade (DLC casino, bob74_ipl) — à vérifier en jeu
type V4 = { x: number; y: number; z: number; w: number };
const st = (id: string, label: string, price: number, interior: V4 | null) => ({ id, label, price, interior });
const up = (id: string, label: string, price: number, stashBonus: number) => ({ id, label, price, stashBonus });
/** Styles d'intérieur par défaut selon la gamme (le premier est inclus dans le prix). */
const STYLES: Record<string, ReturnType<typeof st>[]> = {
  low: [st('standard', 'Standard', 0, null), st('equipe', 'Rénové', 45_000, MID), st('luxe', 'Haut de gamme', 220_000, HIGH)],
  mid: [st('standard', 'Standard', 0, null), st('luxe', 'Haut de gamme', 160_000, HIGH)],
  high: [st('moderne', 'Moderne', 0, null), st('epure', 'Épuré', 35_000, null), st('prestige', 'Prestige', 90_000, null)],
  none: [],
};
const UPGRADES: Record<string, ReturnType<typeof up>[]> = {
  home: [up('coffre-plus', 'Coffre agrandi (+100 kg)', 25_000, 100), up('coffre-max', 'Chambre forte (+250 kg)', 85_000, 250)],
  heavy: [up('stockage-plus', 'Stockage étendu (+250 kg)', 120_000, 250), up('stockage-max', 'Entrepôt sécurisé (+500 kg)', 300_000, 500)],
};
const prop = (id: string, label: string, type: string, price: number, entrance: { x: number; y: number; z: number }, interior: V4, stashWeight: number, crewAllowed = true, styles = 'none') =>
  ({ id, label, type, price, entrance, interior, exit: null, stashWeight, crewAllowed, minLevel: type === 'bunker' || type === 'lab' ? 10 : 0, maxPerOwner: 1, enabled: true,
    styles: STYLES[styles], upgrades: type === 'bunker' || type === 'lab' ? UPGRADES.heavy : UPGRADES.home });
MODULES.push({
  key: 'properties', page: 18, category: 'gameplay', icon: 'house', public: true,
  label: 'Propriétés',
  description: 'Maisons, appartements, planques (tableau des gros braquages), bunkers, laboratoires. Chaque acheteur a son propre exemplaire et son intérieur instancié. Achat personnel ou sur la banque du crew.',
  fields: {
    resalePercent: { type: 'int', label: 'Revente : part du prix rendue', min: 0, max: 100, default: 50, unit: '%' },
    maxPerOwner: { type: 'int', label: 'Biens maximum par joueur ou crew', min: 1, max: 50, default: 6 },
    list: {
      type: 'list', label: 'Biens', maxItems: 200, itemLabel: 'bien', titleField: 'label',
      default: [
        prop('apt-alta', 'Appartement — Alta Street', 'apartment', 95_000, { x: -269.9, y: -955.9, z: 31.2 }, MID, 100, false, 'mid'),
        prop('apt-eclipse', 'Appartement — Eclipse Towers', 'apartment', 480_000, { x: -773.9, y: 312.0, z: 85.7 }, HIGH, 150, false, 'high'),
        prop('house-mirror', 'Maison — Mirror Park', 'house', 260_000, { x: 1323.4, y: -583.1, z: 73.2 }, MID, 150, false, 'mid'),
        prop('house-vinewood', 'Villa — Vinewood Hills', 'house', 750_000, { x: 346.4, y: 440.6, z: 147.7 }, HIGH, 250, false, 'high'),
        prop('hideout-grove', 'Planque — Grove Street', 'hideout', 180_000, { x: 126.2, y: -1928.8, z: 21.4 }, LOW, 200, true, 'low'),
        prop('hideout-delperro', 'Planque — Del Perro Heights', 'hideout', 620_000, { x: -1447.3, y: -537.7, z: 34.7 }, HIGH, 250, true, 'high'),
        prop('bunker-senora', 'Bunker — Grand Senora', 'bunker', 1_150_000, { x: 1572.0, y: 2224.6, z: 78.3 }, BUNKER, 500),
        prop('bunker-paleto', 'Bunker — Forêt de Paleto', 'bunker', 1_400_000, { x: -386.8, y: 4340.6, z: 56.1 }, BUNKER, 500),
        prop('lab-meth-elysian', 'Labo de méthamphétamine — Elysian Island', 'lab', 820_000, { x: 860.9, y: -2361.5, z: 30.3 }, METH, 300),
        prop('lab-coke-paleto', 'Labo de cocaïne — Paleto Bay', 'lab', 975_000, { x: 52.6, y: 6338.4, z: 31.4 }, COKE, 300),
        prop('arcade-lamesa', 'Salle d’arcade — La Mesa', 'arcade', 845_000, { x: 758.9, y: -816.0, z: 26.3 }, ARCADE, 150, true),
        prop('arcade-paleto', 'Salle d’arcade — Paleto Bay', 'arcade', 720_000, { x: -247.0, y: 6212.0, z: 31.9 }, ARCADE, 150, true),
        prop('lab-weed-vinewood', 'Ferme de cannabis — Vinewood', 'lab', 690_000, { x: 102.1, y: 175.4, z: 104.6 }, WEED, 300),
      ],
      fields: {
        id: { type: 'text', label: 'Identifiant', help: 'minuscules, chiffres, tirets — ne pas changer après des ventes', min: 3, max: 64, default: 'nouveau-bien' },
        label: { type: 'text', label: 'Nom', min: 2, max: 60, default: 'Nouveau bien' },
        type: { type: 'select', label: 'Type', options: PROPERTY_TYPES, default: 'apartment' },
        price: { type: 'int', label: 'Prix', min: 0, max: 50_000_000, default: 100_000, unit: '$' },
        entrance: { type: 'position', label: 'Porte (extérieur)' },
        interior: { type: 'position', label: 'Arrivée à l’intérieur', heading: true },
        exit: { type: 'position', label: 'Porte intérieure (vide = arrivée)', optional: true },
        stashWeight: { type: 'int', label: 'Coffre', min: 0, max: 2000, default: 100, unit: 'kg' },
        crewAllowed: { type: 'bool', label: 'Achetable par un crew', default: true },
        minLevel: { type: 'int', label: 'Niveau du joueur requis', min: 0, max: 500, default: 0 },
        maxPerOwner: { type: 'int', label: 'Exemplaires par propriétaire', min: 1, max: 1, default: 1 },
        enabled: { type: 'bool', label: 'En vente', default: true },
        styles: {
          type: 'list', label: 'Styles d’intérieur (le premier est inclus dans le prix)', maxItems: 8, itemLabel: 'style', titleField: 'label',
          fields: {
            id: { type: 'text', label: 'Identifiant', min: 2, max: 30, default: 'style' },
            label: { type: 'text', label: 'Nom', min: 2, max: 40, default: 'Nouveau style' },
            price: { type: 'int', label: 'Supplément', min: 0, max: 50_000_000, default: 0, unit: '$' },
            interior: { type: 'position', label: 'Intérieur (vide = intérieur du bien)', heading: true, optional: true },
          },
        },
        upgrades: {
          type: 'list', label: 'Améliorations', maxItems: 8, itemLabel: 'amélioration', feminine: true, titleField: 'label',
          fields: {
            id: { type: 'text', label: 'Identifiant', min: 2, max: 30, default: 'amelioration' },
            label: { type: 'text', label: 'Nom', min: 2, max: 50, default: 'Nouvelle amélioration' },
            price: { type: 'int', label: 'Prix', min: 0, max: 50_000_000, default: 10_000, unit: '$' },
            stashBonus: { type: 'int', label: 'Coffre en plus', min: 0, max: 5000, default: 0, unit: 'kg' },
          },
        },
      },
    },
  },
});

// Gros braquages (D-120) : préparations puis finale, lancées depuis le tableau d'une planque possédée.
// Les missions référencées sont dans le module Missions (option « braquage uniquement »).
MODULES.push({
  key: 'heists', page: 19, category: 'illegal', icon: 'vault', public: true,
  label: 'Gros braquages',
  description: 'Braquages en plusieurs temps : missions de préparation puis finale (missions du module Missions marquées « braquage uniquement »). Lancement depuis le tableau d’une planque possédée.',
  fields: {
    list: {
      type: 'list', label: 'Braquages', maxItems: 30, itemLabel: 'braquage', titleField: 'label',
      default: [
        { id: 'depot-paleto', label: 'Le casse du dépôt de Paleto', description: 'Un fourgon, du matériel de perçage, un repérage : puis le dépôt de Paleto Bay.',
          preps: ['heist-paleto-fourgon', 'heist-paleto-perceuse', 'heist-paleto-reperage'], finale: 'heist-paleto-finale', minPlayers: 2, minLevel: 5, cooldownMinutes: 120, enabled: true },
        { id: 'grand-coffre', label: 'Le grand coffre de Vinewood', description: 'Badges, explosifs, véhicules de fuite : la chambre forte du centre de Vinewood.',
          preps: ['heist-coffre-badges', 'heist-coffre-explosifs', 'heist-coffre-fuite'], finale: 'heist-coffre-finale', minPlayers: 3, minLevel: 12, cooldownMinutes: 240, enabled: true },
      ],
      fields: {
        id: { type: 'text', label: 'Identifiant', min: 3, max: 40, default: 'nouveau-braquage' },
        label: { type: 'text', label: 'Nom', min: 2, max: 60, default: 'Nouveau braquage' },
        description: { type: 'text', label: 'Présentation', max: 300, default: '', multiline: true },
        preps: { type: 'textList', label: 'Préparations (identifiants de missions, dans l’ordre)', maxItems: 10, maxLength: 40, default: [] },
        finale: { type: 'text', label: 'Finale (identifiant de mission)', min: 3, max: 40, default: 'finale' },
        minPlayers: { type: 'int', label: 'Joueurs minimum pour la finale', min: 1, max: 8, default: 2 },
        minLevel: { type: 'int', label: 'Niveau du meneur requis', min: 0, max: 500, default: 0 },
        cooldownMinutes: { type: 'int', label: 'Recharge après la finale', min: 0, max: 10_080, default: 120, unit: 'min' },
        enabled: { type: 'bool', label: 'Actif', default: true },
      },
    },
  },
});

// Progression (XP / niveaux) des personnages et des crews.
MODULES.push({
  key: 'progression', page: 20, category: 'gameplay', icon: 'trophy', public: true,
  label: 'Progression',
  description: 'XP gagnée (missions, gros braquages, braquages de magasins), courbes de niveau des joueurs et des crews, prime versée au crew à chaque niveau.',
  fields: {
    enabled: { type: 'bool', label: 'Progression active', default: true },
    xpMission: { type: 'int', label: 'XP par mission réussie', min: 0, max: 100_000, default: 100 },
    xpPerThousand: { type: 'int', label: 'XP en plus par tranche de 1 000 $ de récompense', min: 0, max: 10_000, default: 10 },
    xpHeistPrep: { type: 'int', label: 'Bonus XP : préparation de braquage', min: 0, max: 100_000, default: 250 },
    xpHeistFinale: { type: 'int', label: 'Bonus XP : finale de braquage', min: 0, max: 1_000_000, default: 1500 },
    xpRobbery: { type: 'int', label: 'XP par braquage de magasin terminé', min: 0, max: 100_000, default: 120 },
    crewSharePercent: { type: 'int', label: 'Part de l’XP d’un membre reversée au crew', min: 0, max: 100, default: 50, unit: '%' },
    playerBase: { type: 'int', label: 'Joueur : XP du niveau 1 → 2', min: 10, max: 1_000_000, default: 1000 },
    playerGrowth: { type: 'number', label: 'Joueur : croissance par niveau', min: 1, max: 3, step: 0.05, default: 1.2 },
    playerMaxLevel: { type: 'int', label: 'Joueur : niveau maximum', min: 2, max: 500, default: 100 },
    crewBase: { type: 'int', label: 'Crew : XP du niveau 1 → 2', min: 10, max: 10_000_000, default: 5000 },
    crewGrowth: { type: 'number', label: 'Crew : croissance par niveau', min: 1, max: 3, step: 0.05, default: 1.3 },
    crewMaxLevel: { type: 'int', label: 'Crew : niveau maximum', min: 2, max: 500, default: 50 },
    crewLevelReward: { type: 'int', label: 'Prime à la banque du crew par niveau (× niveau atteint)', min: 0, max: 10_000_000, default: 10000, unit: '$' },
  },
});

export const CONFIG_MODULES: readonly ConfigModule[] = MODULES;

export function moduleByKey(key: string): ConfigModule | undefined {
  return CONFIG_MODULES.find((m) => m.key === key);
}

export function moduleDefaults(m: ConfigModule): Record<string, unknown> {
  return defaults(m.fields);
}

/** Validation d'une valeur de module, avec les règles métier qui croisent plusieurs champs. */
export function validateModule(m: ConfigModule, value: unknown): { ok: true; value: Record<string, unknown> } | { ok: false; error: string } {
  const r = validateObject(m.fields, value, m.key);
  if (!r.ok) return r;
  const v = r.value as Record<string, unknown>;
  if (m.key === 'robberies') {
    for (const s of v.sites as Record<string, unknown>[]) {
      if (!/^[a-z0-9-]{3,40}$/.test(String(s.id))) return { ok: false, error: `robberies.${s.id}: identifiant (a-z, 0-9, -)` };
      if ((s.rewardMin as number) > (s.rewardMax as number)) return { ok: false, error: `robberies.${s.id}: butin min > max` };
      if (s.enabled && (s.registers as unknown[]).length === 0 && !s.safe) return { ok: false, error: `robberies.${s.id}: un lieu actif doit avoir une caisse ou un coffre` };
    }
  }
  if (m.key === 'missions') {
    for (const ms of v.list as Record<string, unknown>[]) {
      if (!/^[a-z0-9-]{3,40}$/.test(String(ms.id))) return { ok: false, error: `missions.${ms.id}: identifiant (a-z, 0-9, -)` };
      if (ms.enabled && (ms.steps as unknown[]).length === 0) return { ok: false, error: `missions.${ms.id}: une mission active doit avoir au moins une étape` };
    }
  }
  if (m.key === 'vehicles') {
    for (const c of v.catalogue as Record<string, unknown>[]) if (!/^[a-z0-9_]{2,30}$/.test(String(c.id))) return { ok: false, error: `vehicles.catalogue.${c.id}: modèle (a-z, 0-9, _)` };
    for (const g of v.garages as Record<string, unknown>[]) if (!/^[a-z0-9-]{2,30}$/.test(String(g.id))) return { ok: false, error: `vehicles.garages.${g.id}: identifiant (a-z, 0-9, -)` };
  }
  if (m.key === 'discord' && v.enabled && v.guildId === '') return { ok: false, error: 'discord.guildId: requis pour activer la synchronisation' };
  return { ok: true, value: v };
}
