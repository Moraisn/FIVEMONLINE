// Outils de développement : visibles UNIQUEMENT hors FiveM (navigateur). Données fictives clairement signalées.
import { dispatchLocal } from '../lib/nui';
import { useUi } from '../lib/store';
import { openCreatorMock } from '../vision/dev/creatorMock';

export function MockPanel() {
  const cash = useUi((s) => s.cash) ?? 0;
  const bank = useUi((s) => s.bank) ?? 0;
  const wanted = useUi((s) => s.wanted);
  const actions: [string, () => void][] = [
    ['Afficher HUD', () => {
      dispatchLocal({ type: 'hud:visible', visible: true });
      dispatchLocal({ type: 'money:balances', cash: 500, bank: 5000 });
      dispatchLocal({ type: 'crew', crew: { id: 1, name: 'Vespucci Syndicate', tag: 'VSP', color: '#FF3D6E' } });
    }],
    ['+ 25 000 $ banque', () => {
      dispatchLocal({ type: 'money:balances', cash, bank: bank + 25000 });
      dispatchLocal({ type: 'notify', notification: { kind: 'money', key: 'bank.received', amount: 25000 } });
    }],
    ['− 350 $ liquide', () => dispatchLocal({ type: 'money:balances', cash: Math.max(0, cash - 350), bank })],
    ['Étoile +1', () => dispatchLocal({ type: 'wanted', level: Math.min(5, wanted + 1) })],
    ['Étoiles 0', () => dispatchLocal({ type: 'wanted', level: 0 })],
    ['Invitation crew', () => dispatchLocal({ type: 'notify', notification: { kind: 'crew', key: 'crew.invited' } })],
    ['Animations réduites', () => dispatchLocal({ type: 'settings', reducedMotion: true, reducedTransparency: true })],
    ['Gestion (G)', () => window.postMessage({ action: 'nui:server-gestion:visible', data: true }, '*')],
    ['Menu Échap', () => window.postMessage({ action: 'nui:escape-menu:visible', data: true }, '*')],
    ['Annonce staff', () => window.postMessage({ action: 'nui:hud:create-notifications', data: { type: 'VISION', labeltype: 'Administrateur', typeannonce: 'annonce', content: 'Redémarrage du serveur dans 10 minutes.', duration: 10 } }, '*')],
    ['Report (staff)', () => window.postMessage({ action: 'nui:hud:create-notifications', data: { type: 'ADMIN_NEW_REPORT', id: 12, name: '[3] Jean_Dupont', subject: 'Je suis bloqué sous la carte près de la banque.', duration: 10 } }, '*')],
    ['Ouvrir créateur (Vision)', () => {
      dispatchLocal({ type: 'hud:visible', visible: false });
      openCreatorMock();
    }],
  ];
  return (
    <div className="glass fixed bottom-4 right-4 z-50 w-56 rounded-card p-3 text-[12px]">
      <p className="mb-2 font-mono text-[10px] uppercase tracking-widest text-heat">DEV — données fictives</p>
      <div className="flex flex-col gap-1">
        {actions.map(([label, fn]) => (
          <button key={label} onClick={fn} className="rounded-data border border-white/10 px-2 py-1 text-left text-paper/90 hover:border-signal hover:text-paper">
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}
