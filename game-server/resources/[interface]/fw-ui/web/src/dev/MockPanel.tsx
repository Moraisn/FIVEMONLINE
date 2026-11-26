// Outils de développement : visibles UNIQUEMENT hors FiveM (navigateur). Données fictives clairement signalées.
import { dispatchLocal } from '../lib/nui';
import { useUi } from '../lib/store';
import { mockResult } from '../creator/creatorStore';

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
    ['Ouvrir créateur', () => {
      dispatchLocal({ type: 'hud:visible', visible: false });
      dispatchLocal({
        type: 'creator:open',
        limits: {
          hairStyles: 74,
          clothes: [[11, 392], [8, 188], [3, 196], [4, 143], [6, 101]].map(([component, drawables]) => ({ component, drawables, textures: 4 })),
          overlays: [{ id: 1, styles: 29 }, { id: 2, styles: 34 }, { id: 8, styles: 10 }],
        },
      });
    }],
    ['Créateur : nom déjà pris', () => mockResult(false, 'NAME_TAKEN')],
    ['Créateur : succès', () => mockResult(true)],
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
