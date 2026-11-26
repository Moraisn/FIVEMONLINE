// Journalisation console structurée. Les événements métier sensibles vont dans audit_logs (services/audit.ts).
type Level = 'debug' | 'info' | 'warn' | 'error';
const ORDER: Record<Level, number> = { debug: 10, info: 20, warn: 30, error: 40 };
const threshold = ORDER[(GetConvar('fw_log_level', 'info') as Level)] ?? ORDER.info;

function write(level: Level, scope: string, msg: string, data?: unknown): void {
  if (ORDER[level] < threshold) return;
  const line = `[fw-core][${level}][${scope}] ${msg}${data === undefined ? '' : ' ' + safe(data)}`;
  if (level === 'error') console.error(line);
  else if (level === 'warn') console.warn(line);
  else console.log(line);
}

function safe(v: unknown): string {
  try {
    return v instanceof Error ? `${v.name}: ${v.message}` : JSON.stringify(v);
  } catch {
    return String(v);
  }
}

export function logger(scope: string) {
  return {
    debug: (m: string, d?: unknown) => write('debug', scope, m, d),
    info: (m: string, d?: unknown) => write('info', scope, m, d),
    warn: (m: string, d?: unknown) => write('warn', scope, m, d),
    error: (m: string, d?: unknown) => write('error', scope, m, d),
  };
}
