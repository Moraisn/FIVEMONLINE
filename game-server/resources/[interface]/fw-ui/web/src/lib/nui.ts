// Pont NUI : messages Lua → UI (window.postMessage) et appels UI → Lua (POST https://<ressource>/<callback>).
// Hors FiveM (navigateur), les appels sont simulés : mode développement uniquement.

declare global {
  interface Window {
    GetParentResourceName?: () => string;
  }
}

export const isNui = typeof window.GetParentResourceName === 'function';
const resource = isNui ? window.GetParentResourceName!() : 'fw-ui';

/** Messages envoyés par client/main.lua (SendNUIMessage). */
export type NuiMessage =
  | { type: 'hud:visible'; visible: boolean }
  | { type: 'money:balances'; cash: number; bank: number }
  | { type: 'wanted'; level: number }
  | { type: 'crew'; crew: { id: number; name: string; tag: string; color: string } | null }
  | { type: 'notify'; notification: { kind: string; key: string; [k: string]: unknown } }
  | { type: 'settings'; reducedMotion: boolean; reducedTransparency: boolean }
  | { type: 'focus'; id: string; open: boolean }
  | { type: 'creator:open'; appearance?: Appearance; limits?: CreatorLimits }
  | { type: 'creator:limits'; limits: CreatorLimits }
  | { type: 'creator:result'; ok: boolean; error?: string }
  | { type: 'creator:close' };

import type { Appearance } from '../../../../../../../packages/domain/src/character/appearance.ts';
import type { CreatorLimits } from '../creator/creatorStore';

type Handler = (m: NuiMessage) => void;
const handlers = new Set<Handler>();

window.addEventListener('message', (e: MessageEvent) => {
  const m = e.data as NuiMessage;
  if (!m || typeof m !== 'object' || typeof (m as { type?: unknown }).type !== 'string') return;
  for (const h of handlers) h(m);
});

export function onNuiMessage(h: Handler): () => void {
  handlers.add(h);
  return () => handlers.delete(h);
}

/** Simule un message Lua (outils de développement dans le navigateur). */
export function dispatchLocal(m: NuiMessage): void {
  window.postMessage(m, '*');
}

/** Appel d'un callback NUI déclaré côté Lua (RegisterNUICallback). */
export async function fetchNui<T = unknown>(callback: string, data: unknown = {}): Promise<T | null> {
  if (!isNui) return null;
  const res = await fetch(`https://${resource}/${callback}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=UTF-8' },
    body: JSON.stringify(data),
  });
  try {
    return (await res.json()) as T;
  } catch {
    return null;
  }
}
