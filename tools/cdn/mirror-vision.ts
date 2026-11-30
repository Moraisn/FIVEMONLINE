// Rapatriement des visuels du créateur de personnage depuis le CDN Vision (D-114, D-115).
// Usage : npm run cdn:mirror            (reprend là où il s'est arrêté : les fichiers présents sont ignorés)
//         npm run cdn:mirror -- --dry   (compte seulement)
// Sortie : cdn-mirror/ (hors dépôt, .gitignore) + cdn-mirror/manifest.json (source, taille, sha256).
// Les chemins sont ceux qu'attendent fw-ui (getCdnUrl2) et fw-character (CDN_PATHS) :
//   vision-cdn-v2/<chemin>  →  <chemin>        vision-fa/<chemin>  →  extra/<chemin>
// Le dossier se téléverse tel quel sur notre CDN (convar fw_cdn_url = sa racine).
import { createHash } from 'node:crypto';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { moduleByKey, moduleDefaults } from '../../packages/domain/src/config/modules.ts';

const SOURCE = 'https://cdn.visionrp.fr/';
const OUT = join(import.meta.dirname, '../../cdn-mirror');
const CONCURRENCY = 8;
const DRY = process.argv.includes('--dry');
const STATIC_ONLY = process.argv.includes('--static'); // écrans seulement (sans les catalogues)

type Entry = { path: string; url: string; bytes: number; sha256: string };
const manifest: Record<string, Entry> = {};
let fetched = 0;
let skipped = 0;
let missing = 0;
// Le CDN Vision répond 200 avec une image de remplacement pour tout fichier absent : on la reconnaît
// à son ETag (relevé au démarrage sur un chemin inexistant) et on la traite comme une absence.
let placeholderEtag: string | null = null;

const local = (src: string) => src.replace(/^vision-cdn-v2\//, '').replace(/^vision-fa\//, 'extra/');

async function exists(p: string) {
  try { return (await stat(p)).size > 0; } catch { return false; }
}

/** Télécharge src (chemin relatif à la racine du CDN Vision). Renvoie false si absent (404). */
async function get(src: string): Promise<boolean> {
  const dest = join(OUT, local(src));
  if (await exists(dest)) {
    const buf = await readFile(dest);
    manifest[local(src)] = { path: local(src), url: SOURCE + src, bytes: buf.length, sha256: createHash('sha256').update(buf).digest('hex') };
    skipped++;
    return true;
  }
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(SOURCE + src, { method: DRY ? 'HEAD' : 'GET' });
      if (res.status === 404 || res.status === 403 || (placeholderEtag && res.headers.get('etag') === placeholderEtag)) {
        await res.body?.cancel();
        missing++;
        return false;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      if (DRY) { fetched++; return true; }
      const buf = Buffer.from(await res.arrayBuffer());
      await mkdir(dirname(dest), { recursive: true });
      await writeFile(dest, buf);
      manifest[local(src)] = { path: local(src), url: SOURCE + src, bytes: buf.length, sha256: createHash('sha256').update(buf).digest('hex') };
      fetched++;
      return true;
    } catch (e) {
      if (attempt === 2) { console.warn(`échec ${src} : ${(e as Error).message}`); return false; }
      await new Promise((r) => setTimeout(r, 500 * (attempt + 1)));
    }
  }
  return false;
}

/** Exécute des tâches avec une concurrence bornée. */
async function pool<T>(items: T[], fn: (t: T) => Promise<unknown>) {
  let i = 0;
  await Promise.all(Array.from({ length: CONCURRENCY }, async () => {
    while (i < items.length) await fn(items[i++]);
  }));
}

/** Indices consécutifs : s'arrête après `gap` absences d'affilée (catalogues à trous). */
async function series(make: (i: number) => string, start: number, gap: number, max = 3000): Promise<number[]> {
  const found: number[] = [];
  let misses = 0;
  for (let base = start; base < max && misses < gap; base += CONCURRENCY) {
    const batch = Array.from({ length: CONCURRENCY }, (_, k) => base + k);
    const ok = await Promise.all(batch.map((i) => get(make(i))));
    ok.forEach((hit, k) => {
      if (hit) { found.push(batch[k]); misses = 0; } else misses++;
    });
  }
  return found;
}

const TYPES = ['Homme', 'Femme'] as const;
const SEX = { Homme: 'male', Femme: 'female' } as const;

// Écran : portraits des parents (noms de PARENT_LIST), fonds, icônes, boutons de vêtements.
const PARENTS = [
  'Benjamin', 'Daniel', 'Joshua', 'Noah', 'Andrew', 'Juan', 'Alex', 'Isaac', 'Evan', 'Ethan', 'Vincent', 'Angel', 'Diego',
  'Adrian', 'Gabriel', 'Michael', 'Santiago', 'Kevin', 'Louis', 'Samuel', 'Anthony', 'Hanna', 'Audrey', 'Jasmine', 'Giselle',
  'Amelia', 'Isabella', 'Zoe', 'Ava', 'Camila', 'Violet', 'Sophia', 'Evelyn', 'Nicole', 'Ashley', 'Grace', 'Brianna',
  'Natalie', 'Olivia', 'Elizabeth', 'Charlotte', 'Emma', 'Claude', 'Niko', 'John', 'Misty',
];
const STATIC = [
  ...PARENTS.map((n) => `vision-cdn-v2/assets/character-creator/parents/${n}.png`),
  'vision-cdn-v2/assets/character-creator/parentsBackground.png',
  ...['maleHairBackground', 'maleBeardBackground', 'maleEyebrowsBackground', 'maleTorsoBackground', 'femaleHairBackground',
    'femaleEyebrowBackground', 'femaleEyeBackground', 'femaleLipsBackground'].map((n) => `vision-cdn-v2/assets/character-creator/${n}.png`),
  'vision-cdn-v2/characterCreator/cameraBackground.png',
  'vision-cdn-v2/characterCreator/cameraActiveBackground.png',
  ...['fingerPrint', 'usertorso', 'eyee', 'tshirt', 'mapPins', 'lock'].map((n) => `vision-cdn-v2/assets/icons/${n}.svg`),
  'vision-cdn-v2/icons/eye.svg',
  // Menu Échap
  'vision-cdn-v2/assets/rework-20261009/ui-assets--escapemenu--personnage-v3.webp',
  'vision-cdn-v2/assets/rework-20261009/ui-assets--escapemenu--boutique-vehicle-v3.webp',
  ...['map', 'setting'].map((n) => `vision-cdn-v2/assets/escapemenu/${n}.png`),
  // Notifications
  ...['alert_logo_orange.png', 'user_icon.webp', 'no_icon.webp', 'yes_icon.webp'].map((n) => `vision-cdn-v2/assets/hud/notifications/${n}`),
  'vision-cdn-v2/assets/icons/yes_icon.svg',
  'vision-cdn-v2/assets/icons/no_icon.svg',
  // Inventaire (écran Vision)
  ...['items', 'key', 'weapon', 'tshirt', 'mouse-arrows', 'quantitys', 'renames', 'selections', 'splits'].map((n) => `vision-cdn-v2/assets/icons/${n}.svg`),
  ...['cdnweight.svg', 'hunger.webp', 'thirst.webp', 'moneys.svg', 'giveMoney.svg'].map((n) => `vision-cdn-v2/assets/inventory/${n}`),
  'vision-cdn-v2/assets/items/unknown.webp',
  // Crew : radial, gestion, création
  ...['gestion.svg', 'leave.svg', 'back.svg', 'mission.svg', 'territoire.svg', 'Tablette.svg'].map((n) => `vision-cdn-v2/assets/radialmenus/${n}`),
  'vision-cdn-v2/assets/crew-creation/crew.png', 'vision-cdn-v2/assets/crew-management/storage.png', 'vision-cdn-v2/assets/crew-management/vehicle.png',
  ...['Garage.svg', 'Laboratoire.svg', 'Stockage.svg'].map((n) => `vision-cdn-v2/assets/interacts/${n}`), 'vision-cdn-v2/assets/icons/next.svg',
  // Banque
  ...['back.png', 'card.png', 'card_premium.png', 'card_premiumplus.png', 'card_society.png', 'logo.png'].map((n) => `vision-cdn-v2/assets/banking/${n}`),
  'vision-cdn-v2/assets/catalogues/binco/catalogue.png', 'vision-cdn-v2/aucun.png', 'vision-cdn-v2/assets/catalogues/headers/header_binco.webp',
  // Gestion → Items
  ...['ammo.svg', 'anim.svg', 'catalogue.svg', 'expiry.svg', 'hunger.svg', 'image.svg', 'item.svg', 'money.svg', 'name.svg', 'permanent.svg',
    'premium.svg', 'prop.svg', 'strength.svg', 'thirst.svg', 'time.svg', 'type.svg', 'weight.svg', 'drug.svg', 'food.svg', 'object.png',
    'search.svg', 'weapon.svg', 'question.svg'].map((n) => `vision-cdn-v2/assets/gestion-serveur/${n}`),
  ...TYPES.flatMap((t) => ['torso2', 'leg', 'shoes', 'hat', 'glasses', 'bag', 'cou'].map((n) => `vision-cdn-v2/assets/catalogues/binco/${t}/${n}.webp`)),
];

// Apparence : dossiers par catégorie (repris de char_creator.lua de Vision).
const LOOKS: [string, number][] = [
  ['vision-cdn-v2/assets/catalogues/barber/{T}/Coupes', 0],
  ['vision-cdn-v2/assets/catalogues/barber/{T}/Barbes', 1],
  ['vision-cdn-v2/assets/catalogues/shenails/{T}/PilositeTorse', 0],
  ['vision-cdn-v2/assets/catalogues/shenails/{T}/Maquillage', 0],
  ['vision-cdn-v2/assets/catalogues/shenails/{T}/Sourcils', 0],
  ['vision-cdn-v2/assets/catalogues/shenails/{T}/Blush', 0],
  ['vision-fa/assets/catalogues/shenails/{T}/RougeLevre', 0],
  ...['TacheCutanee', 'MarquePeau', 'Acne', 'Teint', 'Cicatrice', 'Rousseur'].map((d) => [`vision-cdn-v2/assets/character-creator/{T}/${d}`, 0] as [string, number]),
];

// Vêtements (greenscreener) : <i>.webp puis variations <i>_<z>.webp.
const CLOTHING = ['torso2', 'undershirt', 'torso', 'leg', 'shoes', 'bag', 'accessory'];
const PROPS = ['hat', 'glasses'];

async function main() {
  console.log(`${DRY ? '[comptage] ' : ''}rapatriement vers ${OUT}`);
  const probe = await fetch(`${SOURCE}vision-cdn-v2/__fw_missing_probe__/${Date.now()}.webp`, { method: 'HEAD' });
  placeholderEtag = probe.status === 200 ? probe.headers.get('etag') : null;
  if (probe.status === 200 && !placeholderEtag) throw new Error('Image de remplacement sans ETag : détection impossible.');
  console.log(`image de remplacement : ${placeholderEtag ?? 'aucune (404 réels)'}`);
  await pool(STATIC, get);
  console.log(`écran : ${fetched + skipped} fichiers`);
  // Carte GTA (agence immobilière) : tuiles satellite, zooms 2 à 5.
  if (process.argv.includes('--map')) {
    const tiles: string[] = [];
    for (let z = 2; z <= 5; z++) for (let x = 0; x < 2 ** z; x++) for (let y = 0; y < 2 ** z; y++) tiles.push(`vision-cdn-v2/assets/map/satelite/${z}/${x}/${y}.jpg`);
    await pool(tiles, get);
    console.log(`carte : ${tiles.length} tuiles demandées`);
  }
  // Véhicules (concession, D-123) : vignettes assets/vehicules/<modèle>.webp du catalogue par défaut + modèles en argument.
  if (process.argv.includes('--vehicles')) {
    const cat = (moduleDefaults(moduleByKey('vehicles')!).catalogue as { id: string }[]).map((c) => c.id);
    const extra = process.argv.filter((a) => /^[a-z0-9_]{2,30}$/.test(a));
    const models = [...new Set([...cat, ...extra])];
    await pool(models.map((m) => `vision-cdn-v2/assets/vehicules/${m}.webp`), get);
    console.log(`véhicules : ${models.length} vignettes demandées`);
  }
  if (STATIC_ONLY) return writeManifestAndReport();

  for (const t of TYPES) {
    for (const [dir, start] of LOOKS) {
      const d = dir.replace('{T}', t);
      const found = await series((i) => `${d}/${i}.webp`, start, 6, 400);
      console.log(`${local(d)} : ${found.length}`);
    }
  }

  for (const t of TYPES) {
    const sex = SEX[t];
    for (const [kind, list] of [['clothing', CLOTHING], ['props', PROPS]] as const) {
      for (const prefix of list) {
        const base = `vision-cdn-v2/outfits_greenscreener/${sex}/${kind}/${prefix}`;
        const drawables = await series((i) => `${base}/${i}.webp`, 0, 40);
        let variations = 0;
        await pool(drawables, async (i) => {
          for (let z = 1; z < 64; z++) {
            if (!(await get(`${base}/${i}_${z}.webp`))) break;
            variations++;
          }
        });
        console.log(`${local(base)} : ${drawables.length} modèles, ${variations} variations`);
      }
    }
  }

  await writeManifestAndReport();
}

async function writeManifestAndReport() {
  if (!DRY) {
    // Conserve les entrées d'une exécution précédente (mode --static).
    try {
      const prev = JSON.parse(await readFile(join(OUT, 'manifest.json'), 'utf8')) as { entries: Entry[] };
      for (const e of prev.entries) manifest[e.path] ??= e;
    } catch { /* premier passage */ }
    const entries = Object.values(manifest).sort((a, b) => a.path.localeCompare(b.path));
    await mkdir(OUT, { recursive: true });
    await writeFile(join(OUT, 'manifest.json'), JSON.stringify({
      source: SOURCE, generatedAt: new Date().toISOString(), files: entries.length,
      bytes: entries.reduce((s, e) => s + e.bytes, 0), entries,
    }, null, 1));
  }
  console.log(`terminé : ${fetched} téléchargés, ${skipped} déjà présents, ${missing} absents (normal en fin de série)`);
}

main().catch((e) => { console.error(e); process.exit(1); });
