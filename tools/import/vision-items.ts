// Import du catalogue d'items de Vision (dump SQL `items`) vers notre table `items` (migration 0006).
// Usage : FW_DB_URL=mysql://… npm run import:items [-- chemin/vers/dump.sql]
// Idempotent (INSERT … ON DUPLICATE KEY UPDATE) : relançable sans doublon.
// Images : URL du CDN Vision → chemin relatif de notre CDN (D-115) ; autres URL https conservées ; vide → assets/items/<nom>.webp.
import { readFileSync } from 'node:fs';
import { createConnection } from 'mysql2/promise';

const DUMP = process.argv[2] ?? 'C:/Users/willi/Desktop/vision/Vision-V2/database/vision-v2-dev.sql';
const url = process.env.FW_DB_URL;
if (!url) { console.error('FW_DB_URL manquant'); process.exit(1); }

/** Lit les tuples SQL `('a','b',0.1,'{…}',0,0,NULL)` d'une instruction INSERT (chaînes échappées MySQL). */
function parseTuples(sql: string): unknown[][] {
  const out: unknown[][] = [];
  let i = 0;
  while (i < sql.length) {
    if (sql[i] !== '(') { i++; continue; }
    i++;
    const row: unknown[] = [];
    while (i < sql.length && sql[i] !== ')') {
      if (sql[i] === "'") {
        let s = '';
        i++;
        while (i < sql.length && sql[i] !== "'") {
          if (sql[i] === '\\') { const n = sql[i + 1]; s += n === 'n' ? '\n' : n === 'r' ? '\r' : n === 't' ? '\t' : n; i += 2; continue; }
          s += sql[i++];
        }
        i++;
        row.push(s);
      } else if (sql.startsWith('NULL', i)) {
        row.push(null);
        i += 4;
      } else if (/[-\d.]/.test(sql[i])) {
        let n = '';
        while (/[-\d.eE+]/.test(sql[i])) n += sql[i++];
        row.push(Number(n));
      } else i++;
      while (sql[i] === ',' || sql[i] === ' ') i++;
    }
    out.push(row);
    i++;
  }
  return out;
}

const dump = readFileSync(DUMP, 'utf8');
const start = dump.indexOf('INSERT INTO `items` VALUES');
if (start === -1) { console.error('Instruction INSERT `items` introuvable dans le dump'); process.exit(1); }
// Fin de l'instruction : premier « ; » hors chaîne de caractères (les données contiennent des « ; »).
let end = start;
for (let inStr = false; end < dump.length; end++) {
  const ch = dump[end];
  if (inStr) {
    if (ch === '\\') { end++; continue; }
    if (ch === "'") inStr = false;
    continue;
  }
  if (ch === "'") inStr = true;
  else if (ch === ';') break;
}
const rows = parseTuples(dump.slice(start + 'INSERT INTO `items` VALUES'.length, end));

const TYPES = new Set(['objects', 'consumable', 'weapon', 'ammo', 'gpb', 'drugs', 'clothes', 'keys']);
const USABLE = new Set(['consumable', 'weapon', 'ammo', 'gpb', 'drugs', 'clothes']);

function image(name: string, raw: string | null): string {
  if (!raw) return `assets/items/${name}.webp`;
  const m = /^https?:\/\/cdn\.visionrp\.fr\/vision-cdn-v2\/(.+)$/.exec(raw);
  if (m) return m[1];
  if (/^https:\/\//.test(raw)) return raw;
  return `assets/items/${name}.webp`;
}

// Items ajoutés par le code de Vision (pas dans la table).
const extra: [string, string, number, string][] = [
  ['keys', 'Clés', 0.1, 'keys'], ['outfit', 'Tenue', 0.3, 'clothes'], ['hat', 'Chapeau', 0.15, 'clothes'], ['top', 'Haut', 0.2, 'clothes'],
  ['accessory', 'Accessoire', 0.1, 'clothes'], ['bottom', 'Pantalon', 0.2, 'clothes'], ['shoe', 'Chaussures', 0.1, 'clothes'],
  ['bag', 'Sac', 0.3, 'clothes'], ['mask', 'Masque', 0.1, 'clothes'], ['glasses', 'Lunettes', 0.05, 'clothes'],
];

const conn = await createConnection({ uri: url, timezone: 'Z', charset: 'utf8mb4' });
const SQL = `INSERT INTO items (name, label, weight, type, data, image, stackable, usable) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  ON DUPLICATE KEY UPDATE label = VALUES(label), weight = VALUES(weight), type = VALUES(type), data = VALUES(data), image = VALUES(image), stackable = VALUES(stackable), usable = VALUES(usable)`;
let n = 0;
const skipped: string[] = [];
for (const row of rows as unknown[][]) {
  const [name, label, weight, dataRaw] = row as [string, string, number, string];
  const img = (row[6] ?? null) as string | null;
  // Noms Vision : lettres accentuées, espaces, tirets, apostrophes acceptés (clé technique, jamais interprétée).
  if (typeof name !== 'string' || name.length === 0 || name.length > 50 || /[\u0000-\u001f]/.test(name) || typeof label !== 'string') { skipped.push(String(name)); continue; }
  let data: Record<string, unknown> = {};
  try { data = JSON.parse(dataRaw || '{}'); } catch { skipped.push(name); continue; }
  const type = TYPES.has(String(data.type)) ? String(data.type) : 'objects';
  await conn.execute(SQL, [name, String(label).slice(0, 60), Math.max(0, Number(weight) || 0), type, JSON.stringify(data), image(name, img), type === 'weapon' ? 0 : 1, USABLE.has(type) ? 1 : 0]);
  n++;
}
for (const [name, label, weight, type] of extra) {
  await conn.execute(SQL, [name, label, weight, type, '{}', `assets/items/${name}.webp`, 0, type === 'clothes' ? 1 : 0]);
  n++;
}
await conn.end();
console.log(`✔ ${n} items importés${skipped.length ? `, ${skipped.length} ignorés : ${skipped.join(', ')}` : ''}`);
