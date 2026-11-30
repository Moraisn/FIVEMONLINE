// fw-cdn (D-127) : sert les fichiers de cdn-mirror/ par le serveur HTTP intégré de FXServer (SetHttpHandler),
// à l'adresse http://<serveur>:30120/fw-cdn/<chemin>. Les fichiers sont lus à la demande (aucun téléchargement
// à la connexion). Lecture seule, chemins confinés au dossier (pas de « .. »), types MIME connus uniquement.
// Dossier : convar fw_cdn_dir (absolu), sinon <dépôt>/cdn-mirror. STATUT : écrit, non testé en jeu.
const fs = require('fs');
const path = require('path');

const RES = GetCurrentResourceName();
const ROOT = path.resolve(GetConvar('fw_cdn_dir', '') || path.join(GetResourcePath(RES), '..', '..', '..', '..', 'cdn-mirror'));
const TYPES = {
  '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.svg': 'image/svg+xml',
  '.json': 'application/json', '.mp4': 'video/mp4', '.webm': 'video/webm', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.css': 'text/css; charset=utf-8',
};

if (!fs.existsSync(ROOT)) console.log(`^3[fw-cdn] dossier introuvable : ${ROOT} (convar fw_cdn_dir) — les images ne s'afficheront pas.^0`);
else console.log(`[fw-cdn] sert ${ROOT} sur /${RES}/`);

SetHttpHandler((req, res) => {
  const headers = { 'Access-Control-Allow-Origin': '*' };
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, headers); return res.send(''); }
  let rel;
  try { rel = decodeURIComponent(String(req.path || '/').split('?')[0]); } catch { res.writeHead(400, headers); return res.send(''); }
  const file = path.resolve(ROOT, '.' + path.posix.normalize('/' + rel.split('\\').join('/')));
  const type = TYPES[path.extname(file).toLowerCase()];
  if (!file.startsWith(ROOT + path.sep) || !type) { res.writeHead(404, headers); return res.send(''); }
  fs.readFile(file, (err, buf) => {
    if (err) { res.writeHead(404, headers); return res.send(''); }
    res.writeHead(200, { ...headers, 'Content-Type': type, 'Cache-Control': 'public, max-age=86400' });
    res.send(req.method === 'HEAD' ? '' : buf);
  });
});
