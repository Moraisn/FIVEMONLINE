// Couche de compatibilité : dictionnaire français embarqué (extrait des locales Vision, clés utilisées seulement).
import fr from './fr.json';

type Dict = Record<string, unknown>;

function resolve(key: string): string | undefined {
  let v: unknown = fr as Dict;
  for (const p of key.split('.')) {
    if (v == null || typeof v !== 'object') return undefined;
    v = (v as Dict)[p];
  }
  return typeof v === 'string' ? v : undefined;
}

export function t(key: string, ...args: unknown[]): string {
  const tpl = resolve(key);
  if (tpl === undefined) return key;
  let i = 0;
  return tpl.replace(/%s/g, () => String(args[i++] ?? ''));
}

export function useT() {
  return t;
}
