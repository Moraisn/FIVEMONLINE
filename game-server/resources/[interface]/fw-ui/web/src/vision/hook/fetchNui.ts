// Couche de compatibilité (code Vision importé, D-114) : appels NUI vers fw-ui (client/vision.lua).
import { isEnvBrowser } from '../utils/misc';

export async function fetchNui<T = unknown>(eventName: string, data?: unknown, mock?: { data: T; delay?: number }): Promise<T> {
  if (isEnvBrowser()) {
    if (!mock) return {} as T;
    await new Promise((r) => setTimeout(r, mock.delay ?? 0));
    return mock.data;
  }
  const w = window as unknown as { GetParentResourceName?: () => string };
  const resourceName = w.GetParentResourceName ? w.GetParentResourceName() : 'fw-ui';
  try {
    const resp = await fetch(`https://${resourceName}/${eventName}`, {
      method: 'post',
      headers: { 'Content-Type': 'application/json; charset=UTF-8' },
      body: JSON.stringify(data ?? {}),
    });
    const text = await resp.text();
    if (!text) return {} as T;
    try { return JSON.parse(text) as T; } catch { return text as unknown as T; }
  } catch {
    return {} as T;
  }
}
