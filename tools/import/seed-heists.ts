// Missions des gros braquages préconfigurés (D-120) : ajoute au module Missions les préparations et finales
// référencées par le module « Gros braquages » (valeurs par défaut). N'écrase rien : une mission déjà présente
// (même identifiant) est conservée telle quelle. Positions choisies sur la carte, à vérifier en jeu (K-046).
// Usage : FW_DB_URL=mysql://… npm run seed:heists
import { createConnection } from 'mysql2/promise';
import { moduleByKey, moduleDefaults, validateModule } from '../../packages/domain/src/config/modules.ts';

const url = process.env.FW_DB_URL;
if (!url) { console.error('FW_DB_URL manquant'); process.exit(1); }

type P = { x: number; y: number; z: number };
const goto = (label: string, p: P, radius = 6) => ({ type: 'goto', label, position: p, radius, interactSeconds: 0, carriesGoods: false, wantedLevel: 0 });
const act = (label: string, p: P, seconds: number, extra: Record<string, unknown> = {}) =>
  ({ type: 'interact', label, position: p, radius: 4, interactSeconds: seconds, carriesGoods: false, wantedLevel: 0, ...extra });
const mission = (id: string, label: string, description: string, reward: number, crewShare: number, maxPlayers: number, minutes: number, steps: ReturnType<typeof goto>[]) => ({
  id, label, description, enabled: true, contactModel: 'a_m_m_business_01', contact: { ...steps[0].position, w: 0 }, instanced: false, heistOnly: true,
  maxPlayers, timeLimitMinutes: minutes, reward, crewShare, cooldownMinutes: 0, steps,
});

const MISSIONS = [
  // Le casse du dépôt de Paleto
  mission('heist-paleto-fourgon', 'Préparation : voler un fourgon blindé', 'Interceptez un fourgon au dépôt de Sandy Shores et ramenez-le à la planque de Grapeseed.', 6000, 0.3, 4, 20, [
    goto('Rendez-vous au dépôt de Sandy Shores', { x: 1734.6, y: 3709.2, z: 34.1 }),
    act('Forcez le fourgon', { x: 1734.6, y: 3709.2, z: 34.1 }, 20, { carriesGoods: true, wantedLevel: 2 }),
    goto('Ramenez le fourgon à Grapeseed', { x: 2242.6, y: 5154.0, z: 57.9 }, 8),
    act('Planquez le fourgon', { x: 2242.6, y: 5154.0, z: 57.9 }, 5),
  ]),
  mission('heist-paleto-perceuse', 'Préparation : récupérer la perceuse thermique', 'Un chantier du port garde du matériel de perçage. Récupérez-le discrètement.', 5000, 0.3, 4, 15, [
    goto('Allez au chantier du port', { x: 1021.6, y: -3108.5, z: 5.9 }),
    act('Récupérez la perceuse', { x: 1021.6, y: -3108.5, z: 5.9 }, 15, { carriesGoods: true }),
    goto('Livrez la perceuse à Grapeseed', { x: 2242.6, y: 5154.0, z: 57.9 }, 8),
    act('Déposez le matériel', { x: 2242.6, y: 5154.0, z: 57.9 }, 5),
  ]),
  mission('heist-paleto-reperage', 'Préparation : repérage du dépôt', 'Photographiez les accès du dépôt de Paleto Bay sans vous faire repérer.', 3000, 0.3, 4, 12, [
    goto('Approchez du dépôt de Paleto Bay', { x: -116.0, y: 6455.0, z: 31.5 }, 10),
    act('Photographiez l’entrée', { x: -116.0, y: 6455.0, z: 31.5 }, 10),
    act('Photographiez l’accès arrière', { x: -96.6, y: 6478.9, z: 31.4 }, 10),
  ]),
  mission('heist-paleto-finale', 'Finale : le casse du dépôt de Paleto', 'Entrez dans le dépôt, percez le coffre, semez la police et rejoignez la planque.', 120_000, 0.3, 4, 25, [
    goto('Rendez-vous au dépôt de Paleto Bay', { x: -104.0, y: 6476.0, z: 31.6 }),
    act('Percez le coffre', { x: -104.0, y: 6476.0, z: 31.6 }, 60, { carriesGoods: true, wantedLevel: 4 }),
    goto('Rejoignez la planque de Grapeseed', { x: 2242.6, y: 5154.0, z: 57.9 }, 8),
    act('Déchargez le butin', { x: 2242.6, y: 5154.0, z: 57.9 }, 10),
  ]),
  // Le grand coffre de Vinewood
  mission('heist-coffre-badges', 'Préparation : cloner les badges', 'Un vigile du centre d’affaires de Vinewood a des badges : copiez-les.', 8000, 0.3, 4, 15, [
    goto('Allez au centre d’affaires', { x: -70.1, y: -801.2, z: 44.2 }),
    act('Clonez les badges', { x: -70.1, y: -801.2, z: 44.2 }, 20),
  ]),
  mission('heist-coffre-explosifs', 'Préparation : voler les explosifs', 'Une carrière stocke des explosifs. Volez une caisse et ramenez-la.', 10_000, 0.3, 4, 20, [
    goto('Allez à la carrière', { x: 2952.0, y: 2770.0, z: 39.0 }, 10),
    act('Volez la caisse d’explosifs', { x: 2952.0, y: 2770.0, z: 39.0 }, 20, { carriesGoods: true, wantedLevel: 3 }),
    goto('Ramenez la caisse en ville', { x: 718.5, y: -976.4, z: 24.9 }, 8),
    act('Cachez la caisse', { x: 718.5, y: -976.4, z: 24.9 }, 5),
  ]),
  mission('heist-coffre-fuite', 'Préparation : véhicules de fuite', 'Placez des véhicules de fuite le long de l’itinéraire.', 6000, 0.3, 4, 15, [
    goto('Premier point de dépôt', { x: 120.4, y: 279.5, z: 109.9 }),
    act('Laissez le premier véhicule', { x: 120.4, y: 279.5, z: 109.9 }, 5),
    goto('Second point de dépôt', { x: 637.6, y: 621.9, z: 128.9 }),
    act('Laissez le second véhicule', { x: 637.6, y: 621.9, z: 128.9 }, 5),
  ]),
  mission('heist-coffre-finale', 'Finale : le grand coffre de Vinewood', 'Badges, explosifs, fuite : ouvrez la chambre forte et disparaissez.', 300_000, 0.3, 6, 30, [
    goto('Rendez-vous à la banque de Vinewood', { x: 235.0, y: 217.0, z: 106.3 }),
    act('Faites sauter la chambre forte', { x: 255.3, y: 225.6, z: 101.9 }, 75, { carriesGoods: true, wantedLevel: 5 }),
    goto('Rejoignez le véhicule de fuite', { x: 637.6, y: 621.9, z: 128.9 }, 10),
    goto('Livrez le butin aux docks', { x: 1207.5, y: -3122.3, z: 5.5 }, 8),
    act('Déchargez le butin', { x: 1207.5, y: -3122.3, z: 5.5 }, 10),
  ]),
];

const conn = await createConnection({ uri: url, timezone: 'Z', charset: 'utf8mb4' });
const m = moduleByKey('missions')!;
const [rows] = await conn.query("SELECT value, version FROM server_config WHERE config_key = 'missions'") as unknown as [{ value: string | object; version: number }[]];
const current = rows[0] ? (typeof rows[0].value === 'string' ? JSON.parse(rows[0].value) : rows[0].value) as { list: { id: string }[] } : moduleDefaults(m) as { list: { id: string }[] };
const have = new Set(current.list.map((x) => x.id));
const added = MISSIONS.filter((x) => !have.has(x.id));
if (added.length === 0) { console.log('missions de braquage : déjà présentes, rien à faire'); await conn.end(); process.exit(0); }
const v = validateModule(m, { ...current, list: [...current.list, ...added] });
if (!v.ok) { console.error(`invalide : ${v.error}`); process.exit(1); }
const next = (rows[0]?.version ?? 0) + 1;
const json = JSON.stringify(v.value);
await conn.execute(`INSERT INTO server_config (config_key, value, version, updated_by) VALUES ('missions', ?, ?, NULL)
  ON DUPLICATE KEY UPDATE value = VALUES(value), version = VALUES(version), updated_by = NULL, updated_at = UTC_TIMESTAMP(3)`, [json, next]);
await conn.execute("INSERT INTO server_config_history (config_key, version, value, updated_by) VALUES ('missions', ?, ?, NULL)", [next, json]);
await conn.end();
console.log(`missions de braquage ajoutées : ${added.length} (module Missions version ${next})`);
