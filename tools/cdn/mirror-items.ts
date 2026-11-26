// Rapatriement des images d'items (table `items`, importée de Vision) vers notre CDN (D-115).
// Usage : FW_DB_URL=mysql://… npm run cdn:items
// - chemin relatif (assets/items/x.webp)            → téléchargé depuis le CDN Vision (vision-cdn-v2/…), chemin conservé ;
// - URL https externe (cdn.visionrp.fr, fivemanage)  → téléchargée dans items/<nom>.<ext>, et la colonne `image`
//   est réécrite vers ce chemin relatif (l'image est alors servie par NOTRE CDN).
// Reprenable : les fichiers déjà présents ne sont pas retéléchargés. Images absentes : comptées, `image` inchangée.
import { mkdir, stat, writeFile } from 'node:fs/promises';
import { dirname, extname, join } from 'node:path';
import { createConnection } from 'mysql2/promise';

const OUT = join(import.meta.dirname, '../../cdn-mirror');
const VISION = 'https://cdn.visionrp.fr/vision-cdn-v2/';
const url = process.env.FW_DB_URL;
if (!url) { console.error('FW_DB_URL manquant'); process.exit(1); }

const exists = async (p: string) => { try { return (await stat(p)).size > 0; } catch { return false; } };
const probe = await fetch(`${VISION}__fw_missing_probe__/${Date.now()}.webp`, { method: 'HEAD' });
const placeholder = probe.status === 200 ? probe.headers.get('etag') : null;

async function download(src: string, dest: string): Promise<boolean> {
  if (await exists(dest)) return true;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(encodeURI(decodeURI(src)));
      if (res.status === 404 || res.status === 403 || (placeholder && res.headers.get('etag') === placeholder)) { await res.body?.cancel(); return false; }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      await mkdir(dirname(dest), { recursive: true });
      await writeFile(dest, Buffer.from(await res.arrayBuffer()));
      return true;
    } catch (e) {
      if (attempt === 2) { console.warn(`échec ${src} : ${(e as Error).message}`); return false; }
      await new Promise((r) => setTimeout(r, 500 * (attempt + 1)));
    }
  }
  return false;
}

const safe = (name: string) => name.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 60);

const conn = await createConnection({ uri: url, timezone: 'Z', charset: 'utf8mb4' });
const [rows] = await conn.query('SELECT name, image FROM items') as unknown as [{ name: string; image: string | null }[]];
let ok = 0, missing = 0, rewritten = 0, i = 0;
const CONCURRENCY = 8;
await Promise.all(Array.from({ length: CONCURRENCY }, async () => {
  while (i < rows.length) {
    const { name, image } = rows[i++];
    const rel = image ?? `assets/items/${name}.webp`;
    if (/^https:\/\//.test(rel)) {
      const ext = (extname(new URL(rel).pathname) || '.webp').toLowerCase().slice(0, 6);
      const path = `items/${safe(name)}${/^\.(png|webp|jpe?g|gif|svg)$/.test(ext) ? ext : '.webp'}`;
      if (await download(rel, join(OUT, path))) {
        await conn.execute('UPDATE items SET image = ?, updated_at = UTC_TIMESTAMP(3) WHERE name = ?', [path, name]);
        ok++; rewritten++;
      } else missing++;
    } else if (await download(VISION + rel, join(OUT, rel))) ok++;
    else missing++;
  }
}));
await conn.end();
console.log(`terminé : ${ok} images présentes (${rewritten} URL externes rapatriées et réécrites), ${missing} absentes`);
