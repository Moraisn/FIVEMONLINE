// État de l'interface alimenté UNIQUEMENT par les messages du client (eux-mêmes issus du serveur).
// L'interface n'invente ni ne calcule aucune valeur de jeu.
import { useSyncExternalStore } from 'react';
import { onNuiMessage, type NuiMessage } from './nui';

export interface Toast {
  id: number;
  kind: string;
  key: string;
  data: Record<string, unknown>;
  at: number;
}

export interface UiState {
  hudVisible: boolean;
  cash: number | null;
  bank: number | null;
  /** Dernière variation reçue, pour l'animation « +500 $ ». */
  lastDelta: { field: 'cash' | 'bank'; amount: number; at: number } | null;
  wanted: number;
  crew: { id: number; name: string; tag: string; color: string } | null;
  toasts: Toast[];
  reducedMotion: boolean;
  reducedTransparency: boolean;
}

let state: UiState = {
  hudVisible: false,
  cash: null,
  bank: null,
  lastDelta: null,
  wanted: 0,
  crew: null,
  toasts: [],
  reducedMotion: false,
  reducedTransparency: false,
};

const listeners = new Set<() => void>();
let toastSeq = 0;
const MAX_TOASTS = 4;
export const TOAST_MS = 5500;

function set(patch: Partial<UiState>): void {
  state = { ...state, ...patch };
  for (const l of listeners) l();
}

export function dismissToast(id: number): void {
  set({ toasts: state.toasts.filter((t) => t.id !== id) });
}

function reduce(m: NuiMessage): void {
  switch (m.type) {
    case 'hud:visible':
      return set({ hudVisible: m.visible });
    case 'money:balances': {
      let lastDelta = state.lastDelta;
      const now = Date.now();
      if (state.bank !== null && m.bank !== state.bank) lastDelta = { field: 'bank', amount: m.bank - state.bank, at: now };
      else if (state.cash !== null && m.cash !== state.cash) lastDelta = { field: 'cash', amount: m.cash - state.cash, at: now };
      return set({ cash: m.cash, bank: m.bank, lastDelta });
    }
    case 'wanted':
      return set({ wanted: Math.max(0, Math.min(5, Math.floor(m.level))) });
    case 'crew':
      if (m.crew) document.documentElement.style.setProperty('--crew-accent', m.crew.color);
      return set({ crew: m.crew });
    case 'notify': {
      const { kind, key, ...data } = m.notification;
      const toast: Toast = { id: ++toastSeq, kind, key, data, at: Date.now() };
      return set({ toasts: [...state.toasts, toast].slice(-MAX_TOASTS) });
    }
    case 'settings':
      document.documentElement.classList.toggle('reduce-transparency', m.reducedTransparency);
      return set({ reducedMotion: m.reducedMotion, reducedTransparency: m.reducedTransparency });
  }
}

onNuiMessage(reduce);

export function useUi<T>(select: (s: UiState) => T): T {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => select(state),
  );
}
