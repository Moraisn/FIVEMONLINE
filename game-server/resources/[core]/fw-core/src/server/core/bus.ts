// Bus d'événements interne typé. Chaque événement est aussi émis comme événement serveur FiveM
// (`fw:<nom>`) pour que les ressources Lua puissent s'y abonner (AddEventHandler, jamais réseau).
import { logger } from './log.ts';

export interface BusEvents {
  'session:characterLoaded': { src: number; characterId: number; crewId: number | null };
  'session:characterUnloaded': { src: number; characterId: number; reason: string };
  'crew:presenceChanged': { crewId: number; activeCount: number };
  'crew:memberJoined': { crewId: number; characterId: number };
  'crew:memberLeft': { crewId: number; characterId: number; reason: 'left' | 'kicked' };
  'crew:roleChanged': { crewId: number; characterId: number; roleId: number };
  'ledger:posted': { txId: string; reason: string; replayed: boolean; accounts?: number[] };
}

type Handler<K extends keyof BusEvents> = (payload: BusEvents[K]) => void | Promise<void>;
const handlers = new Map<keyof BusEvents, Handler<any>[]>();
const log = logger('bus');

export function subscribe<K extends keyof BusEvents>(name: K, h: Handler<K>): void {
  const list = handlers.get(name) ?? [];
  list.push(h);
  handlers.set(name, list);
}

export function publish<K extends keyof BusEvents>(name: K, payload: BusEvents[K]): void {
  for (const h of handlers.get(name) ?? []) {
    Promise.resolve()
      .then(() => h(payload))
      .catch((e) => log.error(`handler for ${name} failed`, e));
  }
  emit(`fw:${name}`, payload);
}
