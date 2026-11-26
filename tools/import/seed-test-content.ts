// Contenu de test préconfiguré (Gestion → Braquages et Missions).
// - Braquages : repris de la table `heists` de Vision (supérettes, Binco, Ammu-Nation, barbiers, tatoueurs).
//   Vision ne stocke que la position du PNJ : la caisse est placée 0,8 m devant lui (à ajuster dans la Gestion).
// - Missions : 3 missions de démonstration.
// Usage : FW_DB_URL=mysql://… npm run seed:test [-- --force]   (sans --force : n'écrase pas un module déjà configuré)
// Écrit server_config + server_config_history (nouvelle version), après validation par le schéma du module.
import { readFileSync } from 'node:fs';
import { createConnection } from 'mysql2/promise';
import { moduleByKey, validateModule } from '../../packages/domain/src/config/modules.ts';

const DUMP = 'C:/Users/willi/Desktop/vision/Vision-V2/database/vision-v2-dev.sql';
const FORCE = process.argv.includes('--force');
const url = process.env.FW_DB_URL;
if (!url) { console.error('FW_DB_URL manquant'); process.exit(1); }

const TYPES: Record<string, { type: string; label: string; min: number; max: number; wanted: number }> = {
  sup: { type: 'superette', label: 'Supérette', min: 800, max: 2500, wanted: 2 },
  binco: { type: 'binco', label: 'Binco', min: 1200, max: 3500, wanted: 2 },
  ammu: { type: 'ammu', label: 'Ammu-Nation', min: 2500, max: 6000, wanted: 3 },
  barber: { type: 'barber', label: 'Barbier', min: 900, max: 2800, wanted: 2 },
  tattoo: { type: 'tattoo', label: 'Salon de tatouage', min: 900, max: 2800, wanted: 2 },
};
const round = (n: number) => Math.round(n * 100) / 100;

function heists() {
  const sql = readFileSync(DUMP, 'utf8');
  const start = sql.indexOf('INSERT INTO `heists` VALUES');
  const end = sql.indexOf(';\n', start);
  const body = sql.slice(start, end);
  const re = /\((\d+),'([a-z_]+)','((?:[^'\\]|\\.)*)','([^']*)','((?:[^'\\]|\\.)*)','?([^',)]*)'?\)/g;
  const sites: Record<string, unknown>[] = [];
  const count: Record<string, number> = {};
  for (const m of body.matchAll(re)) {
    const [, id, kind, , model, posRaw, active] = m;
    const t = TYPES[kind];
    if (!t) continue;
    const p = JSON.parse(posRaw.replace(/\\"/g, '"')) as { x: number; y: number; z: number; w: number };
    const h = (p.w * Math.PI) / 180;
    count[kind] = (count[kind] ?? 0) + 1;
    sites.push({
      id: `${t.type}-${id}`, label: `${t.label} n°${count[kind]}`, type: t.type, enabled: active !== '0',
      clerkModel: model || 'mp_m_shopkeep_01',
      clerk: { x: round(p.x), y: round(p.y), z: round(p.z), w: round(p.w) },
      // Caisse devant le PNJ (vecteur avant GTA : -sin, cos).
      registers: [{ x: round(p.x - Math.sin(h) * 0.8), y: round(p.y + Math.cos(h) * 0.8), z: round(p.z) }],
      safe: null, rewardMin: t.min, rewardMax: t.max, durationSeconds: 30, cooldownMinutes: 30, wantedLevel: t.wanted, minPlayers: 1,
    });
  }
  return sites;
}

const step = (type: string, label: string, x: number, y: number, z: number, extra: Record<string, unknown> = {}) =>
  ({ type, label, position: { x, y, z }, radius: 5, interactSeconds: type === 'interact' ? 10 : 0, carriesGoods: false, wantedLevel: 0, ...extra });
const MISSIONS = [
  {
    id: 'test-livraison', label: 'Livraison express', description: 'Récupère un colis à Davis et livre-le aux docks. Mission de test.', enabled: true,
    contactModel: 'a_m_m_business_01', contact: { x: 195.2, y: -933.9, z: 30.69, w: 145 }, instanced: false, maxPlayers: 4, timeLimitMinutes: 15,
    reward: 4000, crewShare: 0.3, cooldownMinutes: 2,
    steps: [step('goto', 'Rends-toi à Davis', -47.2, -1758.6, 29.4), step('interact', 'Récupère le colis', -47.2, -1758.6, 29.4, { carriesGoods: true }),
      step('goto', 'Livre le colis aux docks', 1207.5, -3122.3, 5.5), step('interact', 'Dépose le colis', 1207.5, -3122.3, 5.5)],
  },
  {
    id: 'test-cargaison', label: 'Cargaison volée', description: 'Vole une cargaison à l’aéroport : la police est alertée. Mission de test.', enabled: true,
    contactModel: 'g_m_y_mexgoon_01', contact: { x: 102.3, y: -1937.6, z: 20.8, w: 50 }, instanced: false, maxPlayers: 4, timeLimitMinutes: 20,
    reward: 9000, crewShare: 0.4, cooldownMinutes: 5,
    steps: [step('goto', 'Va au hangar de l’aéroport', -1022.4, -2698.9, 13.8), step('interact', 'Charge la cargaison', -1022.4, -2698.9, 13.8, { carriesGoods: true, wantedLevel: 2, interactSeconds: 15 }),
      step('goto', 'Planque la cargaison à Sandy Shores', 1693.5, 3584.6, 35.6), step('interact', 'Décharge la cargaison', 1693.5, 3584.6, 35.6)],
  },
  {
    id: 'test-reperage', label: 'Repérage', description: 'Fais le tour de trois points de repérage. Mission de test courte.', enabled: true,
    contactModel: 'a_m_y_hipster_01', contact: { x: -1037.5, y: -2737.6, z: 20.17, w: 330 }, instanced: false, maxPlayers: 2, timeLimitMinutes: 10,
    reward: 1500, crewShare: 0, cooldownMinutes: 1,
    steps: [step('goto', 'Point 1 : Vespucci', -1183.6, -1509.4, 4.4), step('goto', 'Point 2 : Del Perro', -1601.8, -1066.6, 13.0), step('goto', 'Point 3 : Rockford', -606.4, -125.2, 39.0)],
  },
];

async function write(conn: Awaited<ReturnType<typeof createConnection>>, key: string, value: Record<string, unknown>) {
  const m = moduleByKey(key)!;
  const v = validateModule(m, value);
  if (!v.ok) throw new Error(`${key} : ${v.error}`);
  const [rows] = await conn.query('SELECT version FROM server_config WHERE config_key = ?', [key]) as unknown as [{ version: number }[]];
  if (rows.length && !FORCE) { console.log(`${key} : déjà configuré (version ${rows[0].version}), ignoré — relancer avec --force pour remplacer`); return; }
  const next = (rows[0]?.version ?? 0) + 1;
  const json = JSON.stringify(v.value);
  await conn.execute(`INSERT INTO server_config (config_key, value, version, updated_by) VALUES (?, ?, ?, NULL)
    ON DUPLICATE KEY UPDATE value = VALUES(value), version = VALUES(version), updated_by = NULL, updated_at = UTC_TIMESTAMP(3)`, [key, json, next]);
  await conn.execute('INSERT INTO server_config_history (config_key, version, value, updated_by) VALUES (?, ?, ?, NULL)', [key, next, json]);
  console.log(`${key} : version ${next} écrite`);
}

const conn = await createConnection({ uri: url, timezone: 'Z', charset: 'utf8mb4' });
const sites = heists();
console.log(`braquages importés de Vision : ${sites.length}`);
await write(conn, 'robberies', { sites });
await write(conn, 'missions', { list: MISSIONS });
await conn.end();
console.log('Redémarrer fw-core (ou le serveur) pour charger la nouvelle configuration.');
