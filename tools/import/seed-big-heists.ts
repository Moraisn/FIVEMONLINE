// Contenu des gros braquages (D-124) : « Opération Grand Chelem » (casino), « Opération Marée Noire » (île),
// « Le casse de la Route 68 » et « Le grand coffre de Hawick » (agences Fleeca, refaits le 2026-11-27).
// Les missions de ce fichier REMPLACENT celles du même identifiant dans le module Missions (contenu maintenu ici ;
// l'historique de configuration garde l'ancienne version) ; les anciennes missions de Paleto / Vinewood sont retirées.
// Positions : intérieurs du casino (bob74_ipl), agences Fleeca (portes, boîtiers, chariots validés par Vision,
// shared/fleeca.lua), points d'apparition de véhicules (Vision : go-fast, garages), points de l'île (Vision).
// Usage : FW_DB_URL=mysql://… npm run seed:heists
import { createConnection } from 'mysql2/promise';
import { moduleByKey, moduleDefaults, validateModule } from '../../packages/domain/src/config/modules.ts';

const url = process.env.FW_DB_URL;
if (!url) { console.error('FW_DB_URL manquant'); process.exit(1); }

type P = { x: number; y: number; z: number; w?: number };
const BASE = { radius: 6, interactSeconds: 0, carriesGoods: false, wantedLevel: 0, message: '', enemyCount: 4, enemyModel: 'g_m_y_mexgoon_01', enemyWeapon: 'WEAPON_PISTOL',
  enemyArmour: 0, enemyAccuracy: 30, interactKind: 'search', teleportTo: null, vehicleModel: '', vehicleSpawn: null, lootPoints: [] as P[], lootValue: 0, bagCapacity: 4 };
type Step = typeof BASE & { type: string; label: string; position: P };
const goto = (label: string, position: P, o: Partial<Step> = {}): Step => ({ ...BASE, type: 'goto', label, position, ...o });
const act = (label: string, position: P, kind: string, seconds: number, o: Partial<Step> = {}): Step => ({ ...BASE, type: 'interact', label, position, radius: 3, interactKind: kind, interactSeconds: seconds, ...o });
const kill = (label: string, position: P, n: number, model: string, weapon: string, o: Partial<Step> = {}): Step =>
  ({ ...BASE, type: 'eliminate', label, position, radius: 20, enemyCount: n, enemyModel: model, enemyWeapon: weapon, ...o });
const steal = (label: string, model: string, from: P, to: P, o: Partial<Step> = {}): Step => ({ ...BASE, type: 'vehicle', label, position: to, radius: 8, vehicleModel: model, vehicleSpawn: from, ...o });
const loot = (label: string, center: P, points: P[], value: number, bag: number, seconds = 4): Step =>
  ({ ...BASE, type: 'loot', label, position: center, radius: 15, lootPoints: points, lootValue: value, bagCapacity: bag, interactSeconds: seconds });
const flee = (label: string, from: P, radius: number, o: Partial<Step> = {}): Step => ({ ...BASE, type: 'escape', label, position: from, radius, ...o });
const say = (s: Step, message: string): Step => ({ ...s, message });

const mission = (id: string, label: string, description: string, contactName: string, portrait: string, reward: number, minutes: number, maxPlayers: number, steps: Step[]) => ({
  id, label, description, enabled: true, contactModel: 'a_m_m_business_01', contactName, portrait, contact: { ...steps[0].position, w: 0 }, instanced: false,
  board: 'contact', heistOnly: true, maxPlayers, timeLimitMinutes: minutes, reward, crewShare: 0.2, cooldownMinutes: 0, steps,
});

// ── Lieux ─────────────────────────────────────────────────────────────────────────────────────────────────
const CASINO_FRONT = { x: 925.0, y: 46.0, z: 81.1, w: 58 };          // entrée principale (Vision)
const CASINO_GARAGE = { x: 923.23, y: -2.36, z: 76.29, w: 150 };     // rampe du parking / livraisons (Vision)
const CASINO_FLOOR = { x: 2490.67, y: -280.40, z: -58.71, w: 270 };  // salle de jeu, version braquage (bob74_ipl)
const LOADING_BAY = { x: 2536.276, y: -278.98, z: -64.722, w: 90 };  // quai de chargement (bob74_ipl)
const VAULT_LOBBY = { x: 2483.151, y: -278.58, z: -70.694, w: 0 };   // hall de la chambre forte (bob74_ipl)
const VAULT = { x: 2516.765, y: -238.056, z: -70.737 };              // chambre forte (bob74_ipl)
const LA_MESA = { x: 692.97, y: -840.85, z: 24.32, w: 359 };          // point de chute (parking, Vision go-fast)
const VAULT_LOOT: P[] = [
  { x: 2513.6, y: -240.9, z: -70.7 }, { x: 2512.9, y: -236.4, z: -70.7 }, { x: 2516.0, y: -234.4, z: -70.7 },
  { x: 2519.8, y: -235.3, z: -70.7 }, { x: 2520.6, y: -239.6, z: -70.7 }, { x: 2517.4, y: -242.4, z: -70.7 },
  { x: 2514.6, y: -238.2, z: -70.7 }, { x: 2518.9, y: -238.0, z: -70.7 },
];
const DOCKS = { x: 1215.09, y: -2931.19, z: 5.86, w: 170 };           // quai de départ / point de chute (Vision go-fast)
const ISLAND_AIRSTRIP = { x: 4451.74, y: -4477.83, z: 4.30, w: 190 }; // aérodrome (Vision)
const ISLAND_NORTH_DOCK = { x: 4897.9, y: -4939.2, z: 3.1, w: 180 };  // quai nord (Vision)
const ISLAND_MAIN_DOCK = { x: 4942.17, y: -5267.21, z: 2.97, w: 180 }; // quai principal (Vision)
const COMPOUND_GATE = { x: 4853.07, y: -5413.32, z: 17.97 };
const COMPOUND_YARD = { x: 4943.18, y: -5607.22, z: 23.34 };
const VILLA = { x: 4956.93, y: -5732.67, z: 19.54 };
const ISLAND_LOOT: P[] = [
  { x: 4904.17, y: -5803.85, z: 24.18 }, { x: 4859.26, y: -5734.77, z: 26.96 }, { x: 4761.47, y: -5686.41, z: 21.19 },
  { x: 4782.40, y: -5567.66, z: 23.26 }, { x: 4971.18, y: -5507.26, z: 30.08 }, { x: 4923.07, y: -5474.81, z: 30.07 },
];
const SANDY_AIRFIELD = { x: 1719.21, y: 3673.58, z: 33.99, w: 215 };  // Sandy Shores (Vision)

const LESTER = ['Le cerveau', 'CHAR_LESTER'] as const;
const AGENT = ['L’informateur', 'CHAR_MP_FM_CONTACT'] as const;

const MISSIONS = [
  // ═══════════════════════════ Opération Grand Chelem (casino) ═══════════════════════════
  mission('gc-reperage', 'Repérage du casino', 'Entrez comme un client, photographiez la sécurité et repérez l’accès à la chambre forte.', ...LESTER, 5000, 25, 4, [
    say(goto('Rendez-vous à l’entrée du casino', CASINO_FRONT, { teleportTo: CASINO_FLOOR }), 'Tu entres comme un client. Souris, joue un peu, et ouvre l’œil.'),
    say(act('Photographiez la salle des coffres-jetons', CASINO_FLOOR, 'photo', 6), 'Prends la caisse en photo. Discrètement.'),
    say(act('Photographiez l’accès du personnel', { ...CASINO_FLOOR, x: CASINO_FLOOR.x + 2 }, 'photo', 6), 'Cette porte mène aux étages techniques. Photo.'),
    say(goto('Ressortez du casino', CASINO_FLOOR, { radius: 4, teleportTo: CASINO_FRONT }), 'Ça suffit. Sors sans courir.'),
    say(act('Photographiez la rampe de livraison', CASINO_GARAGE, 'photo', 8), 'Dernière photo : la rampe du parking. C’est par là qu’arrivent les camions.'),
  ]),
  mission('gc-badges', 'Préparation : cartes d’accès du personnel', 'Une société de sécurité garde les cartes d’accès du casino sur les quais. Prenez-les.', ...LESTER, 8000, 20, 4, [
    goto('Rendez-vous au dépôt de la société de sécurité', { x: 1021.6, y: -3108.5, z: 5.9 }, { radius: 15 }),
    say(kill('Neutralisez les agents de sécurité', { x: 1021.6, y: -3108.5, z: 5.9 }, 6, 's_m_m_security_01', 'WEAPON_PISTOL', { enemyAccuracy: 30, wantedLevel: 2 }), 'Ils sont armés mais mal payés. Fais vite.'),
    say(act('Copiez les cartes d’accès', { x: 1021.6, y: -3108.5, z: 5.9 }, 'hack', 10, { carriesGoods: true }), 'Branche le cloneur sur leur terminal.'),
    say(goto('Rapportez les cartes à La Mesa', LA_MESA, { radius: 8 }), 'Ne te fais pas suivre.'),
  ]),
  mission('gc-fuite', 'Préparation : véhicules de fuite', 'Il faut des voitures propres, rapides et sans traceur. Un concessionnaire de Rockford en a une.', ...LESTER, 6000, 20, 4, [
    say(steal('Volez la Kuruma et amenez-la au parking de La Mesa', 'kuruma', { x: 723.82, y: -932.27, z: 24.48, w: 227 }, LA_MESA, { wantedLevel: 1 }), 'Une Kuruma blindée sur le parking. Prends-la sans l’abîmer.'),
  ]),
  mission('gc-perceuse', 'Préparation : perceuse à plasma', 'Un chantier de Mirror Park a reçu une perceuse à plasma. Les ouvriers ne sont pas que des ouvriers.', ...LESTER, 9000, 25, 4, [
    goto('Rendez-vous au chantier de Mirror Park', { x: 1150.0, y: -640.0, z: 57.0 }, { radius: 15 }),
    kill('Éliminez les gardes du chantier', { x: 1150.0, y: -640.0, z: 57.0 }, 5, 'g_m_y_salvagoon_01', 'WEAPON_SMG', { enemyAccuracy: 30, wantedLevel: 2 }),
    say(act('Démontez la perceuse', { x: 1150.0, y: -640.0, z: 57.0 }, 'grab', 12, { carriesGoods: true }), 'Elle est lourde, ne la fais pas tomber.'),
    goto('Livrez la perceuse à La Mesa', LA_MESA, { radius: 8 }),
  ]),
  mission('gc-uniformes', 'Préparation : uniformes de techniciens', 'Une camionnette de maintenance du casino est garée à Vinewood. Ses tenues vous ouvriront la grande porte.', ...LESTER, 7000, 20, 4, [
    say(steal('Volez la camionnette de maintenance', 'boxville2', { x: 1090.08, y: -484.35, z: 65.66, w: 79 }, LA_MESA, { wantedLevel: 1 }), 'La camionnette est garée à Mirror Park. Les tenues sont dedans.'),
    act('Récupérez les uniformes', LA_MESA, 'grab', 8),
  ]),
  mission('gc-armement', 'Préparation : armement lourd', 'Les Lost revendent des fusils et des gilets lourds à Vespucci. On se sert.', ...LESTER, 9000, 25, 4, [
    goto('Rendez-vous à l’entrepôt de Vespucci', { x: -1179.4, y: -1546.1, z: 4.4 }, { radius: 15 }),
    kill('Éliminez les motards', { x: -1179.4, y: -1546.1, z: 4.4 }, 8, 'g_m_y_lost_01', 'WEAPON_ASSAULTRIFLE', { enemyAccuracy: 35, enemyArmour: 30, wantedLevel: 2 }),
    act('Chargez les caisses d’armes', { x: -1179.4, y: -1546.1, z: 4.4 }, 'grab', 12, { carriesGoods: true }),
    goto('Livrez les armes à La Mesa', LA_MESA, { radius: 8 }),
  ]),
  mission('gc-brouilleur', 'Préparation facultative : brouilleur de caméras', 'Installez un brouilleur sur le relais du Vinewood Bowl : moins de gardes sur votre route.', ...AGENT, 6000, 15, 4, [
    goto('Montez au relais du Vinewood Bowl', { x: 686.0, y: 577.0, z: 130.5 }, { radius: 10 }),
    say(act('Piratez le relais', { x: 686.0, y: 577.0, z: 130.5 }, 'hack', 15), 'Le relais renvoie les images du casino. Pirate-le et elles tourneront en boucle.'),
  ]),
  mission('gc-reseau', 'Préparation facultative : plans du réseau électrique', 'À la centrale de Palmer-Taylor, volez les plans : plus de temps avant l’alerte générale.', ...AGENT, 6000, 20, 4, [
    goto('Rendez-vous à la centrale', { x: 2730.0, y: 1520.0, z: 24.5 }, { radius: 12 }),
    kill('Neutralisez la sécurité de la centrale', { x: 2730.0, y: 1520.0, z: 24.5 }, 4, 's_m_m_security_01', 'WEAPON_PISTOL', { wantedLevel: 1 }),
    act('Copiez les plans', { x: 2730.0, y: 1520.0, z: 24.5 }, 'hack', 12),
  ]),
  mission('gc-pot-de-vin', 'Préparation facultative : pot-de-vin', 'Le chef de la sécurité du casino a des dettes de jeu. Allez lui proposer de les effacer.', ...AGENT, 4000, 15, 4, [
    goto('Rendez-vous sur la jetée de Del Perro', { x: -1600.0, y: -1060.0, z: 13.0 }, { radius: 10 }),
    say(act('Négociez avec le chef de la sécurité', { x: -1600.0, y: -1060.0, z: 13.0 }, 'talk', 15), 'Sois poli. Il a plus peur de nous que de son patron.'),
  ]),
  mission('gc-sacs', 'Préparation facultative : sacs renforcés', 'Des sacs renforcés : chaque prise rapporte plus.', ...AGENT, 4000, 15, 4, [
    goto('Rendez-vous chez le fournisseur de Davis', { x: -70.0, y: -1760.0, z: 29.5 }, { radius: 8 }),
    act('Récupérez les sacs', { x: -70.0, y: -1760.0, z: 29.5 }, 'grab', 8),
  ]),
  // Finales du casino
  mission('gc-finale-discrete', 'Finale : la chambre forte (discrète)', 'Par la rampe de livraison, piratez la porte, percez la chambre forte, remplissez les sacs et disparaissez.', ...LESTER, 0, 40, 4, [
    say(goto('Rejoignez la rampe de livraison', CASINO_GARAGE, { radius: 6, teleportTo: LOADING_BAY }), 'C’est parti. Personne ne doit vous voir.'),
    say(act('Piratez la porte du quai', LOADING_BAY, 'hack', 10), 'Le terminal à côté de la porte. Doucement.'),
    say(goto('Descendez au hall de la chambre forte', VAULT_LOBBY, { radius: 5 }), 'Escaliers de service, puis le hall.'),
    say(kill('Neutralisez la ronde de gardes', VAULT_LOBBY, 4, 's_m_m_highsec_01', 'WEAPON_PISTOL', { enemyAccuracy: 35, radius: 12 }), 'Une ronde. Neutralisez-la sans déclencher l’alarme.'),
    say(act('Percez la porte de la chambre forte', VAULT_LOBBY, 'drill', 25), 'La perceuse à plasma. Ne la fais pas surchauffer.'),
    say(loot('Remplissez les sacs', VAULT, VAULT_LOOT, 25_000, 4), 'Prenez tout ce que vous pouvez porter. Pas une seconde de plus.'),
    say(goto('Remontez au quai de chargement', LOADING_BAY, { radius: 5, teleportTo: CASINO_GARAGE, wantedLevel: 2 }), 'L’alarme est partie à la sortie. Courez.'),
    say(flee('Semez la police', CASINO_GARAGE, 250), 'Sortez de Vinewood et semez-les.'),
  ]),
  mission('gc-finale-ruse', 'Finale : la chambre forte (ruse)', 'En techniciens par la grande porte, jusqu’au coffre sans tirer… au début.', ...LESTER, 0, 40, 4, [
    say(goto('Entrez par la grande porte en uniforme', CASINO_FRONT, { radius: 6, teleportTo: CASINO_FLOOR }), 'Vous êtes de la maintenance. Marchez comme si vous étiez chez vous.'),
    say(act('Présentez vos badges au contrôle', CASINO_FLOOR, 'talk', 8), 'Montre le badge, souris, pas un mot de trop.'),
    say(goto('Prenez l’ascenseur technique', CASINO_FLOOR, { radius: 4, teleportTo: VAULT_LOBBY }), 'L’ascenseur du personnel descend au hall.'),
    say(act('Percez la porte de la chambre forte', VAULT_LOBBY, 'drill', 25), 'Personne ne vous dérange. Pour l’instant.'),
    say(loot('Remplissez les sacs', VAULT, VAULT_LOOT, 25_000, 4), 'Remplissez, on a peu de temps avant le changement d’équipe.'),
    say(kill('Le changement d’équipe vous a repérés', VAULT_LOBBY, 6, 's_m_m_highsec_01', 'WEAPON_SMG', { enemyAccuracy: 35, enemyArmour: 30, radius: 12 }), 'Ils ont compris. Défendez-vous !'),
    say(goto('Sortez par la grande porte', VAULT_LOBBY, { radius: 5, teleportTo: CASINO_FRONT, wantedLevel: 3 }), 'Par l’ascenseur, dehors, vite.'),
    say(flee('Semez la police', CASINO_FRONT, 250), 'Sortez de Vinewood et semez-les.'),
  ]),
  mission('gc-finale-force', 'Finale : la chambre forte (force)', 'On défonce le quai de chargement, on fait sauter la porte et on se bat jusqu’à la sortie.', ...LESTER, 0, 40, 4, [
    say(goto('Foncez sur la rampe de livraison', CASINO_GARAGE, { radius: 8, teleportTo: LOADING_BAY, wantedLevel: 3 }), 'Pas de finesse aujourd’hui. On entre.'),
    say(kill('Prenez le quai de chargement', LOADING_BAY, 8, 's_m_m_highsec_01', 'WEAPON_CARBINERIFLE', { enemyAccuracy: 40, enemyArmour: 50, radius: 14 }), 'La sécurité du casino arrive. Tenez le quai !'),
    say(goto('Descendez au hall de la chambre forte', VAULT_LOBBY, { radius: 5 }), 'Au hall !'),
    say(act('Posez la charge sur la porte', VAULT_LOBBY, 'plant', 10), 'Pose la charge et recule.'),
    say(loot('Remplissez les sacs', VAULT, VAULT_LOOT, 25_000, 4), 'Remplissez, les renforts arrivent.'),
    say(kill('Repoussez l’intervention', VAULT_LOBBY, 8, 's_m_y_swat_01', 'WEAPON_CARBINERIFLE', { enemyAccuracy: 45, enemyArmour: 60, radius: 14 }), 'L’intervention est là. Repoussez-les !'),
    say(goto('Remontez au quai de chargement', LOADING_BAY, { radius: 5, teleportTo: CASINO_GARAGE, wantedLevel: 4 }), 'Dehors, maintenant !'),
    say(flee('Semez la police', CASINO_GARAGE, 300), 'Tout Los Santos vous cherche. Disparaissez.'),
  ]),

  // ═══════════════════════════ Opération Marée Noire (île) ═══════════════════════════
  mission('mn-reperage', 'Repérage de l’île', 'Un contrebandier vous dépose sur l’île de nuit. Photographiez le domaine, l’aérodrome et le quai, puis repartez.', ...LESTER, 8000, 35, 4, [
    say(goto('Embarquez aux docks d’Elysian Island', DOCKS, { radius: 8, teleportTo: ISLAND_NORTH_DOCK }), 'Le bateau t’attend. Une heure de traversée, essaie de dormir.'),
    say(act('Photographiez la porte du domaine', COMPOUND_GATE, 'photo', 8), 'L’entrée principale. Compte les gardes.'),
    say(act('Photographiez la cour du domaine', COMPOUND_YARD, 'photo', 8), 'La cour, les hangars, les tours de garde.'),
    say(act('Photographiez la villa', VILLA, 'photo', 10), 'La villa. C’est là que dort le coffre.'),
    say(act('Photographiez l’aérodrome', ISLAND_AIRSTRIP, 'photo', 8), 'L’aérodrome : notre sortie si tout va mal.'),
    say(goto('Repartez par l’aérodrome', ISLAND_AIRSTRIP, { radius: 10, teleportTo: SANDY_AIRFIELD }), 'L’avion t’attend. Retour à Sandy Shores.'),
  ]),
  mission('mn-navigation', 'Préparation : codes de navigation', 'Des mercenaires transportent les codes du radar de l’île. Interceptez-les au port.', ...LESTER, 10_000, 25, 4, [
    goto('Rendez-vous au terminal du port', { x: 1021.6, y: -3108.5, z: 5.9 }, { radius: 15 }),
    say(kill('Éliminez les mercenaires', { x: 1021.6, y: -3108.5, z: 5.9 }, 7, 's_m_y_blackops_01', 'WEAPON_CARBINERIFLE', { enemyAccuracy: 40, enemyArmour: 50, wantedLevel: 2 }), 'Des pros. Restez à couvert.'),
    say(act('Piratez la valise de codes', { x: 1021.6, y: -3108.5, z: 5.9 }, 'hack', 12), 'La valise est piégée. Pirate-la proprement.'),
    goto('Rapportez les codes aux docks', DOCKS, { radius: 8 }),
  ]),
  mission('mn-coupe-boulons', 'Préparation : coupe-boulons et chalumeau', 'Le matériel est dans un hangar de Sandy Shores gardé par des trafiquants.', ...LESTER, 8000, 25, 4, [
    goto('Rendez-vous au hangar de Sandy Shores', { x: 1734.6, y: 3709.2, z: 34.1 }, { radius: 15 }),
    kill('Éliminez les trafiquants', { x: 1734.6, y: 3709.2, z: 34.1 }, 6, 'g_m_y_mexgoon_01', 'WEAPON_MICROSMG', { enemyAccuracy: 30, wantedLevel: 2 }),
    act('Récupérez le matériel', { x: 1734.6, y: 3709.2, z: 34.1 }, 'grab', 10, { carriesGoods: true }),
    goto('Livrez le matériel aux docks', DOCKS, { radius: 8 }),
  ]),
  mission('mn-plongee', 'Préparation : équipement de plongée', 'Un club de plongée de la jetée garde des recycleurs militaires.', ...LESTER, 6000, 20, 4, [
    goto('Rendez-vous sur la jetée de Del Perro', { x: -1600.0, y: -1060.0, z: 13.0 }, { radius: 10 }),
    act('Forcez le local du club', { x: -1600.0, y: -1060.0, z: 13.0 }, 'drill', 12),
    act('Prenez l’équipement', { x: -1600.0, y: -1060.0, z: 13.0 }, 'grab', 8, { carriesGoods: true }),
    goto('Livrez l’équipement aux docks', DOCKS, { radius: 8 }),
  ]),
  mission('mn-tenues', 'Préparation : tenues de la milice', 'Des miliciens de l’île font la fête à Chumash. Récupérez leurs tenues.', ...LESTER, 8000, 25, 4, [
    goto('Rendez-vous à Chumash', { x: -3170.0, y: 1050.0, z: 20.8 }, { radius: 15 }),
    kill('Neutralisez les miliciens', { x: -3170.0, y: 1050.0, z: 20.8 }, 5, 'g_m_m_cartelguards_01', 'WEAPON_SMG', { enemyAccuracy: 30, wantedLevel: 1 }),
    act('Récupérez les tenues', { x: -3170.0, y: 1050.0, z: 20.8 }, 'grab', 10, { carriesGoods: true }),
    goto('Livrez les tenues aux docks', DOCKS, { radius: 8 }),
  ]),
  mission('mn-blinde', 'Préparation : le blindé', 'Un blindé de l’armée attend sur l’aérodrome de Sandy Shores. Ramenez-le aux docks.', ...LESTER, 10_000, 25, 4, [
    say(steal('Volez le blindé et ramenez-le aux docks', 'insurgent', SANDY_AIRFIELD, DOCKS, { wantedLevel: 3, radius: 10 }), 'Il est lourd mais rien ne l’arrête.'),
  ]),
  mission('mn-radios', 'Préparation facultative : brouiller les radios', 'Depuis l’observatoire, brouillez les radios de la milice : moins de gardes au domaine.', ...AGENT, 7000, 20, 4, [
    goto('Montez à l’observatoire', { x: -410.0, y: 1170.0, z: 325.8 }, { radius: 10 }),
    act('Piratez l’antenne', { x: -410.0, y: 1170.0, z: 325.8 }, 'hack', 15),
  ]),
  mission('mn-pilote', 'Préparation facultative : un pilote acheté', 'Un pilote de l’aéroport accepte de garder la fenêtre d’extraction ouverte plus longtemps.', ...AGENT, 5000, 15, 4, [
    goto('Rendez-vous au terminal de l’aéroport', { x: -1037.0, y: -2738.0, z: 20.2 }, { radius: 8 }),
    act('Négociez avec le pilote', { x: -1037.0, y: -2738.0, z: 20.2 }, 'talk', 12),
  ]),
  mission('mn-sacs', 'Préparation facultative : sacs étanches', 'Des sacs étanches pour rapporter plus de butin secondaire.', ...AGENT, 4000, 15, 4, [
    goto('Rendez-vous au port de plaisance', { x: -802.0, y: -1500.0, z: 1.6 }, { radius: 10 }),
    act('Récupérez les sacs', { x: -802.0, y: -1500.0, z: 1.6 }, 'grab', 8),
  ]),
  mission('mn-gilets', 'Préparation facultative : gilets lourds', 'Un surplus militaire de Harmony a des gilets lourds. Pour l’assaut.', ...AGENT, 5000, 15, 4, [
    goto('Rendez-vous au surplus de Harmony', { x: 590.0, y: 2740.0, z: 42.0 }, { radius: 10 }),
    act('Chargez les gilets', { x: 590.0, y: 2740.0, z: 42.0 }, 'grab', 8),
  ]),
  // Finales de l'île
  mission('mn-finale-discrete', 'Finale : le domaine (discrète)', 'De nuit par la plage nord : couper l’alarme, ouvrir le coffre, piller les hangars et repartir par l’aérodrome.', ...LESTER, 0, 45, 4, [
    say(goto('Embarquez aux docks', DOCKS, { radius: 8, teleportTo: ISLAND_NORTH_DOCK }), 'Combinaisons, recycleurs. On arrive par le nord, sans bruit.'),
    say(goto('Approchez du mur du domaine', COMPOUND_GATE, { radius: 8 }), 'Longe la côte jusqu’au mur.'),
    say(act('Coupez l’alarme du domaine', COMPOUND_YARD, 'hack', 12), 'Le boîtier de l’alarme est dans la cour. Pirate-le.'),
    say(kill('Neutralisez les gardes de la villa', VILLA, 5, 'g_m_m_cartelguards_01', 'WEAPON_SMG', { enemyAccuracy: 35, radius: 18 }), 'Deux gardes devant, d’autres à l’intérieur. Proprement.'),
    say(act('Ouvrez le coffre de la villa', VILLA, 'drill', 25), 'Le coffre du bureau. Prends ton temps, mais pas trop.'),
    say(loot('Pillez les hangars du domaine', COMPOUND_YARD, ISLAND_LOOT, 30_000, 3), 'Or, cocaïne, billets : prenez ce qui rentre dans les sacs.'),
    say(goto('Rejoignez l’aérodrome', ISLAND_AIRSTRIP, { radius: 12, teleportTo: SANDY_AIRFIELD, wantedLevel: 2 }), 'L’alarme s’est réveillée. À l’aérodrome, l’avion décolle !'),
    say(flee('Semez la police', SANDY_AIRFIELD, 250), 'On vous attend à Sandy. Semez-les.'),
  ]),
  mission('mn-finale-ruse', 'Finale : le domaine (ruse)', 'En miliciens avec la livraison du jour : le quai principal, puis la villa.', ...LESTER, 0, 45, 4, [
    say(goto('Embarquez avec la livraison', DOCKS, { radius: 8, teleportTo: ISLAND_MAIN_DOCK }), 'Vous êtes de la milice. Déchargez les caisses comme les autres.'),
    say(act('Déchargez la livraison', ISLAND_MAIN_DOCK, 'grab', 10), 'Fais semblant de travailler.'),
    say(goto('Montez à la villa avec le convoi', VILLA, { radius: 10 }), 'Suis le convoi jusqu’à la villa.'),
    say(act('Ouvrez le coffre de la villa', VILLA, 'drill', 25), 'Personne ne regarde. Ouvre le coffre.'),
    say(loot('Pillez les hangars du domaine', COMPOUND_YARD, ISLAND_LOOT, 30_000, 3), 'Les hangars. Vite.'),
    say(kill('Le baron a compris', COMPOUND_YARD, 7, 'g_m_m_cartelguards_01', 'WEAPON_CARBINERIFLE', { enemyAccuracy: 40, enemyArmour: 30, radius: 18 }), 'Ils vous ont reconnus. Battez-vous !'),
    say(goto('Rejoignez l’aérodrome', ISLAND_AIRSTRIP, { radius: 12, teleportTo: SANDY_AIRFIELD, wantedLevel: 2 }), 'À l’aérodrome !'),
    say(flee('Semez la police', SANDY_AIRFIELD, 250), 'Semez-les.'),
  ]),
  mission('mn-finale-force', 'Finale : le domaine (force)', 'Atterrissage en force sur l’aérodrome, assaut du domaine, coffre, et on repart sous le feu.', ...LESTER, 0, 45, 4, [
    say(goto('Embarquez aux docks', DOCKS, { radius: 8, teleportTo: ISLAND_AIRSTRIP }), 'Atterrissage dans dix secondes. Armes prêtes.'),
    say(kill('Prenez l’aérodrome', ISLAND_AIRSTRIP, 8, 'g_m_m_cartelguards_01', 'WEAPON_CARBINERIFLE', { enemyAccuracy: 40, enemyArmour: 40, radius: 25 }), 'Nettoyez la piste !'),
    say(act('Faites sauter la porte du domaine', COMPOUND_GATE, 'plant', 8), 'La charge sur la porte. Reculez !'),
    say(kill('Assaut du domaine', COMPOUND_YARD, 10, 'g_m_m_cartelguards_01', 'WEAPON_ASSAULTRIFLE', { enemyAccuracy: 45, enemyArmour: 50, radius: 25 }), 'Toute la milice est sur vous. Tenez bon !'),
    say(act('Ouvrez le coffre de la villa', VILLA, 'plant', 10), 'Une charge sur le coffre.'),
    say(loot('Pillez les hangars du domaine', COMPOUND_YARD, ISLAND_LOOT, 30_000, 3), 'Prenez ce que vous pouvez !'),
    say(goto('Rejoignez l’aérodrome', ISLAND_AIRSTRIP, { radius: 12, teleportTo: SANDY_AIRFIELD, wantedLevel: 3 }), 'L’avion tourne. Montez !'),
    say(flee('Semez la police', SANDY_AIRFIELD, 300), 'Semez-les.'),
  ]),
];


// ═══════════════════════════ Agences Fleeca (points Vision, shared/fleeca.lua) ═══════════════════════════
// Les coordonnées Vision des objets (porte, boîtier, chariots) sont au sol : +1 m pour la position du joueur.
const up = (x: number, y: number, z: number): P => ({ x, y, z: z + 1 });
const R68 = { entry: { x: 1175.0, y: 2706.6, z: 38.1 }, clerk: up(1175.26, 2711.33, 37.09), panel: up(1176.02, 2715.74, 37.12), door: up(1175.88, 2713.76, 37.09),
  loot: [up(1172.20, 2717.36, 37.07), up(1174.03, 2717.29, 37.07), up(1174.61, 2718.65, 37.07)] };
const HK = { entry: { x: 314.2, y: -278.9, z: 54.2 }, clerk: up(312.57, -283.34, 53.16), panel: up(310.25, -287.27, 53.46), door: up(311.33, -285.57, 53.3),
  loot: [up(313.51, -290.08, 53.14), up(311.24, -289.18, 53.14), up(310.59, -290.52, 53.14)] };
const SENORA = { x: 2420.89, y: 1525.02, z: 34.82, w: 47 };          // planque de la Senora (Vision go-fast)
const TRUCK_LAMESA = { x: 723.82, y: -932.27, z: 24.48, w: 227 };    // fourgon blindé (Vision go-fast)
const DOCKS_A = { x: 556.76, y: -2602.22, z: 5.85, w: 2 };
const DOCKS_B = { x: 800.54, y: -3293.31, z: 5.90, w: 95 };
const HILLS = { x: 1964.01, y: 2086.62, z: 85.93, w: 147 };
const DAVIS = { x: -106.04, y: -1687.65, z: 30.11 };
const DAVIS_B = { x: -46.89, y: -1756.03, z: 29.42 };
const MIRROR = { x: 1090.08, y: -484.35, z: 65.66 };
const RANCHO = { x: 1244.10, y: -2352.53, z: 49.88, w: 139 };
const CYPRESS = { x: 1276.60, y: -1949.43, z: 43.18 };
const BANKER = ['Le banquier véreux', 'CHAR_MP_FM_CONTACT'] as const;

const BANK_MISSIONS = [
  // ── Le casse de la Route 68 (Fleeca de Harmony) ──
  mission('r68-reperage', 'Repérage de l’agence de la Route 68', 'Entrez comme un client, photographiez le guichet et la porte du coffre, puis rentrez à la planque.', ...BANKER, 3000, 20, 4, [
    say(goto('Entrez dans l’agence Fleeca de la Route 68', R68.entry, { radius: 4 }), 'Entre comme un client. Personne ne fait attention à un client.'),
    say(act('Photographiez le guichet', R68.clerk, 'photo', 5), 'Le guichet : combien d’employés, où est le bouton d’alarme.'),
    say(act('Photographiez la porte du coffre', R68.door, 'photo', 6), 'La porte du coffre. Un boîtier à côté : c’est lui qu’on pirate.'),
    say(goto('Rentrez à la planque de la Senora', SENORA, { radius: 10 }), 'Rentre tranquillement. Pas d’excès de vitesse.'),
  ]),
  mission('r68-fourgon', 'Préparation : le fourgon blindé', 'Un fourgon blindé fait sa tournée à La Mesa. Neutralisez les convoyeurs et ramenez le fourgon à la planque.', ...BANKER, 6000, 25, 4, [
    say(goto('Rendez-vous au parking de La Mesa', TRUCK_LAMESA, { radius: 30 }), 'Le fourgon fait sa pause sur ce parking.'),
    say(kill('Neutralisez les convoyeurs', TRUCK_LAMESA, 3, 's_m_m_armoured_01', 'WEAPON_PISTOL', { radius: 12, enemyArmour: 30, wantedLevel: 1 }), 'Trois convoyeurs, armés. Ils ne lâcheront pas le fourgon.'),
    say(steal('Volez le fourgon et ramenez-le à la planque de la Senora', 'stockade', TRUCK_LAMESA, SENORA, { radius: 10, wantedLevel: 2 }), 'Prends le fourgon. Il est lent, sème-les par les petites routes.'),
  ]),
  mission('r68-perceuse', 'Préparation : la perceuse thermique', 'Un chantier des docks a reçu une perceuse thermique. Ses gardes ne sont pas commodes.', ...BANKER, 5000, 25, 4, [
    goto('Rendez-vous au chantier des docks', DOCKS_A, { radius: 25 }),
    kill('Éliminez les gardes du chantier', DOCKS_A, 4, 'g_m_y_salvagoon_01', 'WEAPON_SMG', { radius: 15, wantedLevel: 1 }),
    say(act('Récupérez la perceuse', DOCKS_A, 'grab', 10, { radius: 4, carriesGoods: true }), 'Elle est lourde, ne la perds pas en route.'),
    goto('Livrez la perceuse à la planque de la Senora', SENORA, { radius: 10 }),
  ]),
  mission('r68-explosifs', 'Préparation : les charges', 'Des mercenaires stockent des charges de démolition aux docks. Pour une entrée bruyante.', ...BANKER, 6000, 25, 4, [
    goto('Rendez-vous à l’entrepôt des docks', DOCKS_B, { radius: 25 }),
    kill('Éliminez les mercenaires', DOCKS_B, 5, 's_m_y_blackops_01', 'WEAPON_CARBINERIFLE', { radius: 15, enemyArmour: 40, enemyAccuracy: 35, wantedLevel: 2 }),
    act('Récupérez les charges', DOCKS_B, 'grab', 10, { radius: 4, carriesGoods: true }),
    goto('Livrez les charges à la planque de la Senora', SENORA, { radius: 10 }),
  ]),
  mission('r68-fuite', 'Préparation facultative : voiture de fuite', 'Une voiture rapide garée à La Mesa : plus de temps pour la finale.', ...BANKER, 3000, 20, 4, [
    say(steal('Volez la Sultan et amenez-la à la planque de la Senora', 'sultan', LA_MESA, SENORA, { radius: 10 }), 'Une Sultan propre, sans traceur.'),
  ]),
  mission('r68-alarme', 'Préparation facultative : le relais de l’alarme', 'Piratez le relais de l’alarme dans les collines : moins de gardes pendant la finale.', ...BANKER, 3000, 20, 4, [
    goto('Rendez-vous au relais des collines', HILLS, { radius: 12 }),
    say(act('Piratez le relais', HILLS, 'hack', 12, { radius: 5 }), 'Le relais transmet l’alarme de l’agence. Pirate-le.'),
  ]),
  mission('r68-finale-discrete', 'Finale : l’agence de la Route 68 (discrète)', 'Entrer sans bruit, pirater la porte, percer le coffre, vider les chariots et disparaître.', ...BANKER, 0, 25, 4, [
    say(goto('Entrez dans l’agence', R68.entry, { radius: 4 }), 'On y va. Calmes, comme pour le repérage.'),
    say(act('Neutralisez le guichetier sans bruit', R68.clerk, 'talk', 6), 'Le guichetier : pas un geste vers le bouton.'),
    say(act('Piratez le boîtier de la porte', R68.panel, 'hack', 8), 'Le boîtier, à droite de la porte.'),
    say(act('Percez la serrure du coffre', R68.door, 'drill', 15), 'La perceuse thermique. Elle chauffe vite.'),
    say(loot('Videz les chariots', R68.door, R68.loot, 15_000, 3, 5), 'Les chariots de billets. Tout dans les sacs.'),
    say(goto('Sortez de l’agence', R68.entry, { radius: 4, wantedLevel: 2 }), 'L’alarme silencieuse est partie. Dehors !'),
    say(flee('Semez la police', R68.entry, 300), 'Prenez les petites routes et semez-les.'),
  ]),
  mission('r68-finale-force', 'Finale : l’agence de la Route 68 (force)', 'Fourgon devant la porte, gardes au sol, charge sur le coffre, et on file.', ...BANKER, 0, 25, 4, [
    say(goto('Entrez dans l’agence', R68.entry, { radius: 4, wantedLevel: 2 }), 'Tout le monde à terre !'),
    say(kill('Neutralisez la sécurité de l’agence', R68.clerk, 3, 's_m_m_security_01', 'WEAPON_PISTOL', { radius: 6, enemyAccuracy: 30 }), 'Deux agents de sécurité et un héros. Vite.'),
    say(act('Posez la charge sur la porte du coffre', R68.door, 'plant', 8), 'La charge, puis tout le monde à couvert.'),
    say(loot('Videz les chariots', R68.door, R68.loot, 15_000, 3, 5), 'Remplissez, la police arrive.'),
    say(goto('Sortez de l’agence', R68.entry, { radius: 4, wantedLevel: 3 }), 'Dehors, au fourgon !'),
    say(flee('Semez la police', R68.entry, 350), 'Semez-les.'),
  ]),

  // ── Le grand coffre de Hawick (Fleeca de Hawick, Vinewood) ──
  mission('hk-reperage', 'Repérage de l’agence de Hawick', 'Photographiez l’agence Fleeca de Hawick sans éveiller les soupçons.', ...BANKER, 4000, 20, 4, [
    say(goto('Entrez dans l’agence Fleeca de Hawick', HK.entry, { radius: 4 }), 'Une agence de quartier, mais le coffre est plein.'),
    say(act('Photographiez le guichet', HK.clerk, 'photo', 5), 'Le guichet et les caméras.'),
    say(act('Photographiez la porte du coffre', HK.door, 'photo', 6), 'La porte et le boîtier.'),
    say(goto('Rentrez au parking de La Mesa', LA_MESA, { radius: 10 }), 'On se retrouve au parking.'),
  ]),
  mission('hk-badges', 'Préparation : les badges du personnel', 'Un faussaire de Davis a cloné les badges de l’agence. Ses protecteurs ne veulent pas les rendre.', ...BANKER, 6000, 25, 4, [
    goto('Rendez-vous chez le faussaire de Davis', DAVIS, { radius: 20 }),
    kill('Éliminez ses protecteurs', DAVIS, 4, 'g_m_y_famca_01', 'WEAPON_PISTOL', { radius: 12, wantedLevel: 1 }),
    say(act('Copiez les badges', DAVIS, 'hack', 10, { radius: 4, carriesGoods: true }), 'Son ordinateur est encore allumé. Copie les badges.'),
    goto('Rapportez les badges au parking de La Mesa', LA_MESA, { radius: 10 }),
  ]),
  mission('hk-fuite', 'Préparation : les véhicules de fuite', 'Une Sultan propre attend à Rancho. Amenez-la au parking de La Mesa.', ...BANKER, 5000, 20, 4, [
    say(steal('Volez la Sultan et amenez-la au parking de La Mesa', 'sultan', RANCHO, LA_MESA, { radius: 10, wantedLevel: 1 }), 'Pas une rayure, c’est notre voiture de fuite.'),
  ]),
  mission('hk-perceuse', 'Préparation : la perceuse', 'Une perceuse de chantier à Mirror Park. Gardée.', ...BANKER, 6000, 25, 4, [
    goto('Rendez-vous au chantier de Mirror Park', MIRROR, { radius: 25 }),
    kill('Éliminez les gardes du chantier', MIRROR, 4, 'g_m_y_salvagoon_01', 'WEAPON_SMG', { radius: 15, wantedLevel: 1 }),
    act('Récupérez la perceuse', MIRROR, 'grab', 10, { radius: 4, carriesGoods: true }),
    goto('Livrez la perceuse au parking de La Mesa', LA_MESA, { radius: 10 }),
  ]),
  mission('hk-explosifs', 'Préparation : le camion d’explosifs', 'Un camion de démolition attend aux docks, gardé par des mercenaires.', ...BANKER, 8000, 25, 4, [
    goto('Rendez-vous aux docks', DOCKS, { radius: 30 }),
    kill('Éliminez les mercenaires', DOCKS, 5, 's_m_y_blackops_01', 'WEAPON_CARBINERIFLE', { radius: 15, enemyArmour: 40, enemyAccuracy: 35, wantedLevel: 2 }),
    say(steal('Volez le camion et amenez-le au parking de La Mesa', 'mule', DOCKS, LA_MESA, { radius: 10, wantedLevel: 2 }), 'Conduis doucement. Très doucement.'),
  ]),
  mission('hk-relais', 'Préparation facultative : brouiller les caméras', 'Le relais des caméras du quartier est à Cypress Flats : moins de gardes en finale.', ...BANKER, 4000, 20, 4, [
    goto('Rendez-vous au relais de Cypress Flats', CYPRESS, { radius: 12 }),
    act('Piratez le relais', CYPRESS, 'hack', 12, { radius: 5 }),
  ]),
  mission('hk-pot-de-vin', 'Préparation facultative : un policier acheté', 'Un sergent de Davis peut retarder l’intervention : moins d’étoiles.', ...BANKER, 3000, 15, 4, [
    goto('Rendez-vous avec le sergent', DAVIS_B, { radius: 10 }),
    act('Négociez avec le sergent', DAVIS_B, 'talk', 12, { radius: 4 }),
  ]),
  mission('hk-finale-discrete', 'Finale : le grand coffre de Hawick (discrète)', 'Badges, piratage, perçage : le coffre de Hawick sans un coup de feu… si tout va bien.', ...BANKER, 0, 30, 4, [
    say(goto('Entrez dans l’agence', HK.entry, { radius: 4 }), 'Badges en évidence. Vous êtes des employés.'),
    say(act('Neutralisez le guichetier sans bruit', HK.clerk, 'talk', 6), 'Le guichetier ne doit pas toucher le bouton.'),
    say(act('Piratez le boîtier de la porte', HK.panel, 'hack', 8), 'Le boîtier de la porte du coffre.'),
    say(act('Percez la serrure du coffre', HK.door, 'drill', 18), 'La perceuse. Doucement.'),
    say(loot('Videz les chariots', HK.door, HK.loot, 30_000, 3, 5), 'Tout dans les sacs.'),
    say(goto('Sortez de l’agence', HK.entry, { radius: 4, wantedLevel: 2 }), 'Dehors, la voiture de fuite attend.'),
    say(flee('Semez la police', HK.entry, 300), 'Semez-les dans Vinewood.'),
  ]),
  mission('hk-finale-force', 'Finale : le grand coffre de Hawick (force)', 'On entre fort, on fait sauter le coffre, on se bat jusqu’à la voiture.', ...BANKER, 0, 30, 4, [
    say(goto('Entrez dans l’agence', HK.entry, { radius: 4, wantedLevel: 2 }), 'Tout le monde à terre !'),
    say(kill('Neutralisez la sécurité', HK.clerk, 4, 's_m_m_security_01', 'WEAPON_PISTOL', { radius: 6, enemyAccuracy: 30 }), 'La sécurité de l’agence. Vite.'),
    say(act('Posez la charge sur la porte du coffre', HK.door, 'plant', 8), 'La charge. À couvert !'),
    say(loot('Videz les chariots', HK.door, HK.loot, 30_000, 3, 5), 'Remplissez !'),
    say(goto('Sortez de l’agence', HK.entry, { radius: 4, wantedLevel: 3 }), 'Dehors !'),
    say(flee('Semez la police', HK.entry, 350), 'Semez-les.'),
  ]),
];
// Anciennes missions des braquages D-120 (points faux, fourgon sans véhicule) : retirées du module Missions.
const OBSOLETE = ['heist-paleto-fourgon', 'heist-paleto-perceuse', 'heist-paleto-reperage', 'heist-paleto-finale',
  'heist-coffre-badges', 'heist-coffre-explosifs', 'heist-coffre-fuite', 'heist-coffre-finale'];

const conn = await createConnection({ uri: url, timezone: 'Z', charset: 'utf8mb4' });
const m = moduleByKey('missions')!;
const [rows] = await conn.query("SELECT value, version FROM server_config WHERE config_key = 'missions'") as unknown as [{ value: string | object; version: number }[]];
const current = rows[0] ? (typeof rows[0].value === 'string' ? JSON.parse(rows[0].value) : rows[0].value) as { list: { id: string }[] } : moduleDefaults(m) as { list: { id: string }[] };
const ALL = [...MISSIONS, ...BANK_MISSIONS];
const ours = new Map(ALL.map((x) => [x.id, x]));
const replaced = current.list.filter((x) => ours.has(x.id)).length;
const removed = current.list.filter((x) => OBSOLETE.includes(x.id)).length;
const kept = current.list.filter((x) => !ours.has(x.id) && !OBSOLETE.includes(x.id));
const v = validateModule(m, { ...current, list: [...kept, ...ALL] });
if (!v.ok) { console.error(`invalide : ${v.error}`); await conn.end(); process.exit(1); }
const next = (rows[0]?.version ?? 0) + 1;
const json = JSON.stringify(v.value);
await conn.execute(`INSERT INTO server_config (config_key, value, version, updated_by) VALUES ('missions', ?, ?, NULL)
  ON DUPLICATE KEY UPDATE value = VALUES(value), version = VALUES(version), updated_by = NULL, updated_at = UTC_TIMESTAMP(3)`, [json, next]);
await conn.execute("INSERT INTO server_config_history (config_key, version, value, updated_by) VALUES ('missions', ?, ?, NULL)", [next, json]);
await conn.end();
console.log(`gros braquages : ${ALL.length - replaced} ajoutée(s), ${replaced} remplacée(s), ${removed} ancienne(s) retirée(s) (module Missions version ${next})`);
