export * from './fetchNui';
export * from './nuiEvent';
/** fw : images configurables de Vision (imageConfig) non reprises — renvoie l'image par défaut. */
export function useImageUrl(_key: string, fallback: string): string { return fallback; }
