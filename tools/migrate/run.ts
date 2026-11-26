// Runner de migrations MariaDB.
//   npm run migrate            applique les migrations en attente
//   npm run migrate -- --status   affiche l'état sans rien modifier
// Connexion : variable d'environnement FW_DB_URL (mysql://user:pass@host:3306/base). Jamais de secret dans le dépôt.
// Règles : ordre lexical des fichiers, checksum SHA-256 vérifié (une migration appliquée ne doit JAMAIS être modifiée),
// arrêt à la première erreur. Attention : le DDL MariaDB n'est pas transactionnel → une migration interrompue
// doit être réparée à la main (voir docs/DEPLOYMENT.md).
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createConnection } from 'mysql2/promise';
import { splitStatements } from './split.ts';

const DIR = join(import.meta.dirname, '..', '..', 'database', 'migrations');
const statusOnly = process.argv.includes('--status');
const url = process.env.FW_DB_URL;
if (!url) {
  console.error('FW_DB_URL manquant (ex. mysql://fw_game:motdepasse@127.0.0.1:3306/fw)');
  process.exit(2);
}

const files = readdirSync(DIR).filter((f) => /^\d{4}_[a-z0-9_]+\.sql$/.test(f)).sort();
const conn = await createConnection({ uri: url, multipleStatements: false, timezone: 'Z', charset: 'utf8mb4' });
try {
  await conn.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
    version VARCHAR(64) PRIMARY KEY, applied_at DATETIME(3) NOT NULL DEFAULT UTC_TIMESTAMP(3), checksum CHAR(64) NOT NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
  const [rows] = await conn.query('SELECT version, checksum FROM schema_migrations');
  const applied = new Map((rows as { version: string; checksum: string }[]).map((r) => [r.version, r.checksum]));

  let pending = 0;
  for (const file of files) {
    const version = file.replace(/\.sql$/, '');
    const sql = readFileSync(join(DIR, file), 'utf8');
    const checksum = createHash('sha256').update(sql).digest('hex');
    const known = applied.get(version);
    if (known) {
      if (known !== checksum) {
        console.error(`✖ ${version} : MODIFIÉE après application (checksum différent). Créez une nouvelle migration.`);
        process.exitCode = 1;
        break;
      }
      console.log(`✔ ${version}`);
      continue;
    }
    pending++;
    if (statusOnly) {
      console.log(`… ${version} (en attente)`);
      continue;
    }
    const statements = splitStatements(sql);
    console.log(`→ ${version} (${statements.length} instructions)`);
    for (let i = 0; i < statements.length; i++) {
      try {
        await conn.query(statements[i]);
      } catch (e) {
        console.error(`✖ ${version} instruction ${i + 1}/${statements.length} : ${(e as Error).message}`);
        console.error(statements[i].slice(0, 300));
        process.exitCode = 1;
        break;
      }
    }
    if (process.exitCode) break;
    await conn.query('INSERT INTO schema_migrations (version, checksum) VALUES (?, ?)', [version, checksum]);
    console.log(`✔ ${version} appliquée`);
  }
  if (statusOnly) console.log(`${pending} migration(s) en attente`);
} finally {
  await conn.end();
}
