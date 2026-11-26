// Modules de la Gestion (touche G) — D-116. Chaque module = une clé de `server_config`, un schéma de champs,
// une permission `gestion.<clé>` et une visibilité : `public` (diffusé à tous les clients) ou serveur uniquement.
// Ajouter une variable modifiable = ajouter un champ ici ; serveur et interface suivent automatiquement.
import { defaults, validateObject, type Fields } from './fields.ts';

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
        maxPlayers: { type: 'int', label: 'Joueurs max. (meneur + crew)', min: 1, max: 8, default: 4 },
        timeLimitMinutes: { type: 'int', label: 'Temps limite', min: 1, max: 120, default: 20, unit: 'min' },
        reward: { type: 'int', label: 'Récompense de base', min: 0, max: 1_000_000, default: 8000, unit: '$' },
        crewShare: { type: 'number', label: 'Part versée au crew', min: 0, max: 1, step: 0.05, default: 0.4 },
        cooldownMinutes: { type: 'int', label: 'Recharge (par meneur)', min: 0, max: 1440, default: 15, unit: 'min' },
        steps: {
          type: 'list', label: 'Étapes', maxItems: 20, itemLabel: 'étape', feminine: true, titleField: 'label',
          fields: {
            type: { type: 'select', label: 'Type', options: [{ value: 'goto', label: 'Se rendre à un point' }, { value: 'interact', label: 'Rester sur place (ramasser, livrer…)' }], default: 'goto' },
            label: { type: 'text', label: 'Objectif affiché', min: 2, max: 80, default: 'Rendez-vous au point' },
            position: { type: 'position', label: 'Position' },
            radius: { type: 'number', label: 'Rayon', min: 1, max: 50, step: 0.5, default: 5, unit: 'm' },
            interactSeconds: { type: 'int', label: 'Durée sur place', min: 0, max: 300, default: 10, unit: 's' },
            carriesGoods: { type: 'bool', label: 'Le joueur transporte ensuite la marchandise (perdue à sa mort)', default: false },
            wantedLevel: { type: 'int', label: 'Niveau de recherche déclenché', min: 0, max: 5, default: 0, unit: '★' },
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
