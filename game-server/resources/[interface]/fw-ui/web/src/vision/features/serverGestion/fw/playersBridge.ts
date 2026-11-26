// fw : pont de l'écran Gestion → Joueurs de Vision. L'écran appelle ses callbacks NUI d'origine
// (nui:server-gestion-players:*) ; on les traduit en routes RPC de fw-core et on réinjecte les réponses
// dans les événements d'origine (setPlayers, setCharacterData…), pour garder l'écran inchangé.
import { fetchNui } from '@/hook';
import { errorText, rpc } from './api';
import { useSaveToastStore } from '@/store/useSaveToastStore';

const emit = (action: string, data: unknown) => window.postMessage({ action, data }, '*');
const toast = (text: string) => useSaveToastStore.getState().show(text);
const fail = (code: string) => toast(errorText(code));

async function reloadPlayer(id: number) {
  const r = await rpc('gestion.player', { characterId: id });
  if (r.ok) emit('nui:server-gestion-players:setCharacterData', r.data); else fail(r.data);
}

type P = Record<string, unknown>;
const HANDLERS: Record<string, (p: P) => Promise<unknown>> = {
  'nui:server-gestion-players:requestPlayers': async () => {
    const r = await rpc('gestion.players', {});
    if (r.ok) emit('nui:server-gestion-players:setPlayers', r.data); else fail(r.data);
  },
  'nui:server-gestion-players:selectCharacter': async (p) => { if (Number(p.characterId) > 0) await reloadPlayer(Number(p.characterId)); },
  'nui:server-gestion-players:setItemAmount': async (p) => {
    const r = await rpc('gestion.playerItemSet', { characterId: Number(p.id), slot: Number(p.slot), count: Number(p.count) });
    if (!r.ok) fail(r.data);
    await reloadPlayer(Number(p.id));
  },
  'nui:server-gestion-players:removeItem': async (p) => {
    const r = await rpc('gestion.playerItemSet', { characterId: Number(p.id), slot: Number(p.slot), count: 0 });
    if (!r.ok) fail(r.data);
    await reloadPlayer(Number(p.id));
  },
  'nui:server-gestion-players:bannir': async (p) => {
    const r = await rpc('gestion.playerBan', { characterId: Number(p.id), reason: String(p.reason ?? ''), hours: Math.max(0, Math.floor(Number(p.time) || 0)) });
    if (r.ok) toast('Joueur banni'); else fail(r.data);
    await reloadPlayer(Number(p.id));
  },
  'nui:server-gestion-players:deban': async (p) => {
    const r = await rpc('gestion.playerUnban', { characterId: Number(p.id) });
    if (r.ok) toast('Bannissement levé'); else fail(r.data);
    await reloadPlayer(Number(p.id));
  },
  'nui:server-gestion-players:warn': async (p) => {
    const r = await rpc('gestion.playerWarn', { characterId: Number(p.id), reason: String(p.reason ?? '') });
    if (r.ok) toast('Avertissement enregistré'); else fail(r.data);
    await reloadPlayer(Number(p.id));
  },
  'nui:server-gestion-players:tpInstance': async (p) => {
    const r = await rpc('staff.goto', { target: Number(p.source) });
    if (!r.ok) fail(r.data);
  },
  'nui:gestion:logs:refresh': async () => {
    const r = await rpc('gestion.logs', {});
    if (r.ok) emit('nui:gestion:logs:data', { logs: r.data });
  },
};

/** Remplace fetchNui dans l'écran Joueurs : routes connues → RPC, le reste → callback NUI d'origine. */
export function playersNui<T = unknown>(name: string, payload?: unknown): Promise<T> {
  const h = HANDLERS[name];
  if (h) return h((payload ?? {}) as P).then(() => undefined as T);
  return fetchNui<T>(name, payload);
}
