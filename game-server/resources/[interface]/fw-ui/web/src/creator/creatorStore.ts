// État du créateur de personnage. Les limites (nombre de coiffures, vêtements…) viennent du client Lua,
// qui les lit avec les natives sur le ped réel : l'interface ne suppose aucun catalogue.
import { useSyncExternalStore } from 'react';
import { defaultAppearance, type Appearance } from '../../../../../../../packages/domain/src/character/appearance.ts';
import { fetchNui, onNuiMessage } from '../lib/nui';

export interface ClothLimit { component: number; drawables: number; textures: number }
export interface OverlayLimit { id: number; styles: number }
export interface CreatorLimits { hairStyles: number; clothes: ClothLimit[]; overlays: OverlayLimit[] }

export interface CreatorState {
  open: boolean;
  appearance: Appearance;
  limits: CreatorLimits;
  submitting: boolean;
  error: string | null;
}

const EMPTY_LIMITS: CreatorLimits = { hairStyles: 1, clothes: [], overlays: [] };
let state: CreatorState = { open: false, appearance: defaultAppearance('m'), limits: EMPTY_LIMITS, submitting: false, error: null };
const listeners = new Set<() => void>();

function set(patch: Partial<CreatorState>): void {
  state = { ...state, ...patch };
  for (const l of listeners) l();
}

onNuiMessage((m) => {
  switch (m.type) {
    case 'creator:open':
      return set({ open: true, appearance: m.appearance ?? defaultAppearance('m'), limits: m.limits ?? EMPTY_LIMITS, submitting: false, error: null });
    case 'creator:limits':
      return set({ limits: m.limits });
    case 'creator:result':
      return set(m.ok ? { open: false, submitting: false, error: null } : { submitting: false, error: m.error ?? 'INTERNAL_ERROR' });
    case 'creator:close':
      return set({ open: false });
  }
});

let pending: ReturnType<typeof setTimeout> | null = null;

/** Modifie l'apparence localement et l'envoie (anti-rebond 60 ms) pour l'aperçu sur le ped. */
export function updateAppearance(fn: (a: Appearance) => Appearance): void {
  const appearance = fn(state.appearance);
  set({ appearance, error: null });
  if (pending) clearTimeout(pending);
  pending = setTimeout(() => fetchNui('emit', { event: 'creator:update', data: appearance }), 60);
}

export function creatorAction(action: 'camera' | 'rotate', data: unknown): void {
  fetchNui('emit', { event: `creator:${action}`, data });
}

export function submit(firstName: string, lastName: string): void {
  set({ submitting: true, error: null });
  fetchNui('emit', { event: 'creator:finish', data: { firstName, lastName, appearance: state.appearance } });
}

/** Mode navigateur : simule la réponse du serveur. */
export function mockResult(ok: boolean, error?: string): void {
  set(ok ? { open: false, submitting: false } : { submitting: false, error: error ?? 'NAME_TAKEN' });
}

export function useCreator<T>(select: (s: CreatorState) => T): T {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => select(state),
  );
}

export function getCreatorState(): CreatorState {
  return state;
}
