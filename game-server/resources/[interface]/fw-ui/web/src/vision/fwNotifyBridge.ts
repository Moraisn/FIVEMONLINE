// fw : pont entre nos notifications serveur (fw:notify → { kind, key, ...données }, textes dans lib/i18n.ts)
// et l'affichage Vision (nui:hud:create-notifications). L'écran Vision injecte du HTML : tout texte
// est échappé ici. Couleurs = palette Vision (ROUGE, VERT, JAUNE, BLEU, VIOLET).
import { describe } from '../lib/i18n';
import { onNuiMessage } from '../lib/nui';

const COLOR: Record<string, string> = { money: 'VERT', crew: 'VIOLET', police: 'ROUGE', heat: 'JAUNE', error: 'ROUGE' };
const ICON =
  '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 8v5M12 16.5v.5"/></svg>';

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!).replace(/~/g, '');

export function startNotifyBridge(): void {
  onNuiMessage((m) => {
    if (m.type !== 'notify') return;
    const { kind, key, ...data } = m.notification;
    const { title, body } = describe(key, data);
    const content = `~s${escapeHtml(title)}~c${body ? `<br />${escapeHtml(body)}` : ''}`;
    window.postMessage({ action: 'nui:hud:create-notifications', data: { type: COLOR[kind] ?? 'BLEU', content, duration: 6, icon: ICON } }, '*');
  });
}
