// État de l'interface alimenté UNIQUEMENT par les messages du client (eux-mêmes issus du serveur).
// L'interface n'invente ni ne calcule aucune valeur de jeu.
import { useSyncExternalStore } from 'react';
import { onNuiMessage, type NuiMessage } from './nui';

export interface UiState {
  hudVisible: boolean;
  cash: number | null;
  bank: number | null;
  /** Banque du crew (null : pas de crew ou grade sans « voir la banque »). */
  crewBank: number | null;
  /** Dernière variation reçue, pour l'animation « +500 $ ». */
  lastDelta: { field: 'cash' | 'bank' | 'crew'; amount: number; at: number } | null;
  wanted: number;
  crew: { id: number; name: string; tag: string; color: string } | null;
  reducedMotion: boolean;
  reducedTransparency: boolean;
  /** Carte d'arrivée pendant la cinématique (fw-core/client/arrival.lua). */
  arrival: { name?: string; zone?: string; street?: string; time?: string } | null;
}

let state: UiState = {
  hudVisible: false,
  cash: null,
  bank: null,
  crewBank: null,
  lastDelta: null,
  wanted: 0,
  crew: null,
  reducedMotion: false,
  reducedTransparency: false,
  arrival: null,
};

const listeners = new Set<() => void>();

function set(patch: Partial<UiState>): void {
  state = { ...state, ...patch };
  for (const l of listeners) l();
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
      const crewBank = typeof m.crewBank === 'number' ? m.crewBank : null;
      if (crewBank !== null && state.crewBank !== null && crewBank !== state.crewBank) lastDelta = { field: 'crew', amount: crewBank - state.crewBank, at: now };
      return set({ cash: m.cash, bank: m.bank, crewBank, lastDelta });
    }
    case 'wanted':
      return set({ wanted: Math.max(0, Math.min(5, Math.floor(m.level))) });
    case 'crew':
      if (m.crew) document.documentElement.style.setProperty('--crew-accent', m.crew.color);
      return set({ crew: m.crew });
    // 'notify' : affiché par les notifications Vision (vision/fwNotifyBridge.ts).
    case 'arrival': {
      const { type: _t, ...arrival } = m;
      return set({ arrival });
    }
    case 'arrival:hide':
      return set({ arrival: null });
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
