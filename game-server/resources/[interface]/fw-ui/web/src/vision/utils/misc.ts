import { useEffect, useState } from 'react';
// Couche de compatibilité : les images viennent de NOTRE CDN (convar fw_cdn_url, D-115), transmis par
// fw-ui/client/main.lua au démarrage ({ action: 'fw:config', data: { cdnUrl } }). Sans CDN configuré :
// fichiers locaux de fw-ui (public/vision-assets). Une image absente retombe sur un pixel transparent (MediaCdn).
let cdnBase = '';
const normalize = (url: unknown) => (typeof url === 'string' && /^https?:\/\//i.test(url) ? url.replace(/\/?$/, '/') : '');
window.addEventListener('message', (e: MessageEvent<{ action?: string; data?: { cdnUrl?: unknown } }>) => {
  if (e.data?.action === 'fw:config') cdnBase = normalize(e.data.data?.cdnUrl);
});
/** Aperçu navigateur : ?cdn=<url>. */
export const setCdnBase = (url: string) => { cdnBase = normalize(url); };
export const isEnvBrowser = (): boolean => !(window as unknown as { invokeNative?: unknown }).invokeNative;
export const noop = (): void => {};
export const capitalize = (val: string) => String(val).charAt(0).toUpperCase() + String(val).slice(1);
export const CATALOGUE_IMAGE_CACHE_VERSION = 'fw-1';
export const withCdnCacheVersion = (url: string, _version?: string | number, _parameter?: string): string => url;
export const getCdnUrl2 = (path: string | undefined): string => {
  if (!path) return '';
  if (/^(?:data:|blob:|https?:|\.\.?\/|\/)/i.test(path)) return path;
  return `${cdnBase || './vision-assets/'}${path}`;
};
export const getCdnUrl = (path: string, name: string) => getCdnUrl2(`${path}/${name}`);

// ── Images d'items (inventaire, échange, gestion) ──────────────────────────────
// Le serveur envoie l'image de chaque item (chemin CDN ou URL https) ; repli : assets/items/<nom>.webp.
/** Valeur CSS `url(...)` sûre (les chemins d'items peuvent contenir des espaces). */
export const cssUrl = (url: string | undefined | null): string => {
  if (!url) return 'none';
  return `url("${String(url).replace(/["\\]/g, (c) => encodeURIComponent(c))}")`;
};
const fallbackFor = (name: string | undefined | null) => getCdnUrl2(`assets/items/${name || 'unknown'}.webp`);
export const getItemImage = (name: string | undefined | null, urlOverride?: string | null): string =>
  urlOverride ? getCdnUrl2(urlOverride) : fallbackFor(name);
export const useItemImage = getItemImage;
export const useItemImageSafe = (name: string | undefined | null, urlOverride?: string | null): string => {
  const candidate = getItemImage(name, urlOverride);
  const fallback = fallbackFor(name);
  const [url, setUrl] = useState<string>(candidate);
  useEffect(() => {
    setUrl(candidate);
    if (!candidate || candidate === fallback) return;
    let cancelled = false;
    const img = new Image();
    img.src = candidate;
    img.onerror = () => { if (!cancelled) setUrl(fallback); };
    return () => { cancelled = true; };
  }, [candidate, fallback]);
  return url;
};
export const useCatalogItemImage = (name: string | undefined, fallback?: string): string => useItemImageSafe(name, fallback);
