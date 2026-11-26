import React, { useEffect, useSyncExternalStore } from 'react';
import { fetchNui } from '@hooks/fetchNui';
import { isEnvBrowser } from '@/utils';

type PortraitUpdate = { charId: string | number; url: string; previousUrl?: string; isSelf?: boolean };
const portraits = new Map<string, string>();
const aliases = new Map<string, string>();
const pending = new Map<string, string>();
const resolving = new Set<string>();
const subscribers = new Set<() => void>();
const subscribe = (listener: () => void) => { subscribers.add(listener); return () => { subscribers.delete(listener); }; };
const limitCache = (map: Map<string, string>) => { while (map.size > 1024) map.delete(map.keys().next().value!); };

export async function publishPortrait(update: PortraitUpdate) {
    if (!update.url?.startsWith('https://')) return;
    const key = String(update.charId);
    pending.set(key, update.url);
    try {
        await new Promise<void>((resolve, reject) => {
            const image = new Image();
            const timer = setTimeout(() => finish(false), 10000);
            const finish = (ok: boolean) => {
                clearTimeout(timer); image.onload = null; image.onerror = null;
                if (ok) resolve(); else reject(new Error('Portrait indisponible'));
            };
            image.onload = () => finish(true);
            image.onerror = () => finish(false);
            image.src = update.url;
        });
        // Une image précédente chargée lentement ne remplace jamais la dernière.
        if (pending.get(key) !== update.url) return;
        const old = portraits.get(key);
        for (const [alias, value] of aliases) if (value === old || value === update.previousUrl) aliases.set(alias, update.url);
        if (old) aliases.set(old, update.url);
        if (update.previousUrl) aliases.set(update.previousUrl, update.url);
        portraits.set(key, update.url);
        limitCache(portraits); limitCache(aliases);
        subscribers.forEach(listener => listener());
    } catch { /* Garder l'image précédente si le CDN n'est pas encore lisible par ce client. */ }
    finally { if (pending.get(key) === update.url) pending.delete(key); }
}

export function usePortraitUrl(src?: string, charId?: string | number) {
    const key = charId == null ? '' : String(charId);
    useEffect(() => {
        if (!key || portraits.has(key) || resolving.has(key) || isEnvBrowser()) return;
        resolving.add(key);
        void fetchNui<{url?: string}>('nui:mugshot:resolve', {charId: key}).then(result => {
            if (result?.url && !pending.has(key) && !portraits.has(key)) return publishPortrait({charId: key, url: result.url, previousUrl: src});
        }).catch(() => {}).finally(() => resolving.delete(key));
    }, [key, src]);
    return useSyncExternalStore(subscribe, () => (key && portraits.get(key)) || (src && aliases.get(src)) || src);
}

type Props = React.ImgHTMLAttributes<HTMLImageElement> & { charId?: string | number };
export default function Portrait({src, charId, ...props}: Props) {
    const url = usePortraitUrl(src, charId);
    return <img key={url} {...props} src={url || undefined} />;
}
