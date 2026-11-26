// Planificateur central : UN seul minuteur pour toutes les tâches périodiques du serveur
// (PERFORMANCE.md : pas de boucle par entité). Les tâches longues ne se chevauchent pas.
import { logger } from './log.ts';

interface Task {
  name: string;
  everyMs: number;
  nextAt: number;
  running: boolean;
  run: () => Promise<void> | void;
}

const tasks: Task[] = [];
const log = logger('scheduler');
const TICK_MS = 1000;
let timer: ReturnType<typeof setInterval> | null = null;

export function every(name: string, everyMs: number, run: Task['run'], opts: { immediate?: boolean } = {}): void {
  tasks.push({ name, everyMs, nextAt: Date.now() + (opts.immediate ? 0 : everyMs), running: false, run });
}

export function start(): void {
  if (timer) return;
  timer = setInterval(() => {
    const now = Date.now();
    for (const t of tasks) {
      if (t.running || now < t.nextAt) continue;
      t.running = true;
      t.nextAt = now + t.everyMs;
      const started = Date.now();
      Promise.resolve()
        .then(t.run)
        .catch((e) => log.error(`task ${t.name} failed`, e))
        .finally(() => {
          t.running = false;
          const ms = Date.now() - started;
          if (ms > 250) log.warn(`task ${t.name} slow`, { ms });
        });
    }
  }, TICK_MS);
}

export function stop(): void {
  if (timer) clearInterval(timer);
  timer = null;
}
