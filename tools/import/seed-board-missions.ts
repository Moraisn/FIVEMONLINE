// Missions des ordinateurs de biens (D-121) avec PNJ hostiles : ajoutées au module Missions s'il manque leur
// identifiant (rien n'est écrasé). Positions choisies sur la carte, à vérifier en jeu (K-050).
// Usage : FW_DB_URL=mysql://… npm run seed:boards
import { createConnection } from 'mysql2/promise';
import { moduleByKey, moduleDefaults, validateModule } from '../../packages/domain/src/config/modules.ts';

const url = process.env.FW_DB_URL;
if (!url) { console.error('FW_DB_URL manquant'); process.exit(1); }

type P = { x: number; y: number; z: number };
const base = { interactSeconds: 0, carriesGoods: false, wantedLevel: 0, enemyCount: 4, enemyModel: 'g_m_y_mexgoon_01', enemyWeapon: 'WEAPON_PISTOL', enemyArmour: 0, enemyAccuracy: 30 };
const goto = (label: string, position: P, radius = 6) => ({ ...base, type: 'goto', label, position, radius });
const act = (label: string, position: P, interactSeconds: number, extra: Record<string, unknown> = {}) => ({ ...base, type: 'interact', label, position, radius: 4, interactSeconds, ...extra });
const kill = (label: string, position: P, enemyCount: number, enemyModel: string, enemyWeapon: string, extra: Record<string, unknown> = {}) =>
  ({ ...base, type: 'eliminate', label, position, radius: 22, enemyCount, enemyModel, enemyWeapon, ...extra });
// Contact qui parle dans les notifications (D-123) et réplique par type d'étape.
const CONTACT: Record<string, { name: string; portrait: string }> = {
  apartment: { name: 'Le cerveau', portrait: 'CHAR_LESTER' }, bunker: { name: 'L’agent', portrait: 'CHAR_AGENT14' }, arcade: { name: 'Le gérant', portrait: 'CHAR_LAMAR' },
};
const LINE: Record<string, (l: string) => string> = {
  goto: (l) => `${l}. Je vous ai mis le point sur le GPS.`,
  eliminate: (l) => `Ils sont armés et ils vous attendent. ${l}, pas de quartier.`,
  interact: (l) => `${l}. Restez sur place le temps qu’il faut.`,
};
const withLines = (steps: Record<string, unknown>[]) => steps.map((x) => ({ ...x, message: LINE[String(x.type)]?.(String(x.label)) ?? '' }));
const mission = (id: string, board: string, label: string, description: string, reward: number, minutes: number, cooldown: number, steps: ReturnType<typeof goto>[]) => ({
  id, label, description, enabled: true, board, contactName: CONTACT[board].name, portrait: CONTACT[board].portrait, contactModel: 'a_m_m_business_01', contact: { ...steps[0].position, w: 0 }, instanced: false, heistOnly: false,
  maxPlayers: 4, timeLimitMinutes: minutes, reward, crewShare: 0.3, cooldownMinutes: cooldown, steps: withLines(steps),
});

const BUNKER_DROP = { x: 1572.0, y: 2224.6, z: 78.3 };
const MISSIONS = [
  // ── Ordinateur d'appartement / maison / planque ──
  mission('board-dette', 'apartment', 'Dette impayée', 'Un usurier de Vespucci refuse de rembourser. Ses gros bras gardent l’argent : récupérez-le.', 18_000, 20, 10, [
    goto('Rendez-vous chez l’usurier à Vespucci', { x: -1179.4, y: -1546.1, z: 4.4 }, 10),
    kill('Éliminez ses gros bras', { x: -1179.4, y: -1546.1, z: 4.4 }, 5, 'g_m_y_salvagoon_01', 'WEAPON_PISTOL', { enemyAccuracy: 25, wantedLevel: 1 }),
    act('Récupérez l’argent', { x: -1179.4, y: -1546.1, z: 4.4 }, 8, { carriesGoods: true }),
    goto('Rapportez l’argent à Rockford', { x: -606.4, y: -125.2, z: 39.0 }, 8),
  ]),
  mission('board-vagos', 'apartment', 'Planque des Vagos', 'Les Vagos ont piqué une caisse qui nous appartient. Elle est dans leur planque de Jamestown.', 28_000, 25, 15, [
    goto('Approchez de la planque de Jamestown', { x: 334.4, y: -2039.6, z: 21.0 }, 12),
    kill('Nettoyez la planque', { x: 334.4, y: -2039.6, z: 21.0 }, 7, 'g_m_y_mexgoon_01', 'WEAPON_MICROSMG', { enemyAccuracy: 30, wantedLevel: 2 }),
    act('Récupérez la caisse', { x: 334.4, y: -2039.6, z: 21.0 }, 12, { carriesGoods: true }),
    goto('Livrez la caisse aux docks', { x: 1207.5, y: -3122.3, z: 5.5 }, 8),
    act('Déposez la caisse', { x: 1207.5, y: -3122.3, z: 5.5 }, 5),
  ]),
  mission('board-temoin', 'apartment', 'Témoin gênant', 'Un témoin se cache dans un motel de Sandy Shores sous protection. Faites-le taire et disparaissez.', 22_000, 20, 15, [
    goto('Rendez-vous au motel de Sandy Shores', { x: 1142.3, y: 2664.4, z: 38.2 }, 12),
    kill('Neutralisez la protection', { x: 1142.3, y: 2664.4, z: 38.2 }, 4, 's_m_m_highsec_01', 'WEAPON_PISTOL', { enemyArmour: 50, enemyAccuracy: 40, wantedLevel: 2 }),
    goto('Semez la police et rejoignez Grapeseed', { x: 2242.6, y: 5154.0, z: 57.9 }, 10),
  ]),
  // ── Ordinateur du bunker ──
  mission('board-convoi', 'bunker', 'Convoi de mercenaires', 'Un convoi d’armes escorté par des mercenaires traverse la route 68. Prenez la cargaison et ramenez-la au bunker.', 45_000, 30, 20, [
    goto('Interceptez le convoi sur la route 68', { x: 1001.4, y: 2683.7, z: 39.5 }, 15),
    kill('Éliminez l’escorte', { x: 1001.4, y: 2683.7, z: 39.5 }, 8, 's_m_y_blackops_01', 'WEAPON_CARBINERIFLE', { enemyArmour: 60, enemyAccuracy: 40, wantedLevel: 3 }),
    act('Chargez la cargaison', { x: 1001.4, y: 2683.7, z: 39.5 }, 15, { carriesGoods: true }),
    goto('Ramenez la cargaison au bunker', BUNKER_DROP, 10),
    act('Déchargez au bunker', BUNKER_DROP, 8),
  ]),
  mission('board-lost', 'bunker', 'Entrepôt des Lost', 'Les Lost stockent nos caisses à Stab City. Allez les reprendre.', 32_000, 25, 15, [
    goto('Rendez-vous à Stab City', { x: 79.7, y: 3705.0, z: 41.1 }, 15),
    kill('Éliminez les motards', { x: 79.7, y: 3705.0, z: 41.1 }, 9, 'g_m_y_lost_01', 'WEAPON_PUMPSHOTGUN', { enemyAccuracy: 30, wantedLevel: 2 }),
    act('Récupérez les caisses', { x: 79.7, y: 3705.0, z: 41.1 }, 12, { carriesGoods: true }),
    goto('Ramenez les caisses au bunker', BUNKER_DROP, 10),
  ]),
  // ── Borne de la salle d'arcade ──
  mission('board-collectionneur', 'arcade', 'Le collectionneur', 'Un collectionneur de Del Perro garde une borne rarissime sous bonne garde. Volez-la pour la salle.', 20_000, 20, 10, [
    goto('Rendez-vous à la villa de Del Perro', { x: -1601.8, y: -1066.6, z: 13.0 }, 12),
    kill('Éliminez les gardes', { x: -1601.8, y: -1066.6, z: 13.0 }, 5, 'g_m_m_chigoon_01', 'WEAPON_PISTOL', { enemyAccuracy: 30, wantedLevel: 1 }),
    act('Démontez la borne', { x: -1601.8, y: -1066.6, z: 13.0 }, 15, { carriesGoods: true }),
    goto('Livrez la borne à la salle de La Mesa', { x: 758.9, y: -816.0, z: 26.3 }, 8),
  ]),
  mission('board-informateur', 'arcade', 'Contrat : l’informateur', 'Un informateur vend nos noms aux Coréens sur les quais de Paleto. Ils seront nombreux.', 26_000, 25, 15, [
    goto('Rendez-vous sur les quais de Paleto', { x: -276.0, y: 6631.0, z: 7.5 }, 15),
    kill('Éliminez l’informateur et ses gardes', { x: -276.0, y: 6631.0, z: 7.5 }, 6, 'g_m_y_korean_01', 'WEAPON_SMG', { enemyArmour: 30, enemyAccuracy: 35, wantedLevel: 2 }),
    goto('Quittez Paleto', { x: -447.0, y: 6000.0, z: 31.0 }, 12),
  ]),
];

const conn = await createConnection({ uri: url, timezone: 'Z', charset: 'utf8mb4' });
const m = moduleByKey('missions')!;
const [rows] = await conn.query("SELECT value, version FROM server_config WHERE config_key = 'missions'") as unknown as [{ value: string | object; version: number }[]];
type Row = { id: string; contactName?: string; portrait?: string; steps?: { message?: string }[] };
const current = rows[0] ? (typeof rows[0].value === 'string' ? JSON.parse(rows[0].value) : rows[0].value) as { list: Row[] } : moduleDefaults(m) as { list: Row[] };
const have = new Set(current.list.map((x) => x.id));
const added = MISSIONS.filter((x) => !have.has(x.id));
// Missions déjà présentes : contact et répliques ajoutés seulement s'ils sont encore à leur valeur par défaut.
let patched = 0;
for (const row of current.list) {
  const ref = MISSIONS.find((x) => x.id === row.id);
  if (!ref) continue;
  let changed = false;
  if (!row.contactName || row.contactName === 'Contact') { row.contactName = ref.contactName; row.portrait = ref.portrait; changed = true; }
  (row.steps ?? []).forEach((st, i) => { if (!st.message && ref.steps[i]?.message) { st.message = ref.steps[i].message; changed = true; } });
  if (changed) patched++;
}
if (added.length === 0 && patched === 0) { console.log('missions d’ordinateur : déjà à jour'); await conn.end(); process.exit(0); }
const v = validateModule(m, { ...current, list: [...current.list, ...added] });
if (!v.ok) { console.error(`invalide : ${v.error}`); process.exit(1); }
const next = (rows[0]?.version ?? 0) + 1;
const json = JSON.stringify(v.value);
await conn.execute(`INSERT INTO server_config (config_key, value, version, updated_by) VALUES ('missions', ?, ?, NULL)
  ON DUPLICATE KEY UPDATE value = VALUES(value), version = VALUES(version), updated_by = NULL, updated_at = UTC_TIMESTAMP(3)`, [json, next]);
await conn.execute("INSERT INTO server_config_history (config_key, version, value, updated_by) VALUES ('missions', ?, ?, NULL)", [next, json]);
await conn.end();
console.log(`missions d’ordinateur : ${added.length} ajoutée(s), ${patched} complétée(s) (module Missions version ${next})`);
