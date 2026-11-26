// Textes des notifications envoyées par le serveur (clés stables, voir ARCHITECTURE.md).
import { money } from './format';

type Fmt = (d: Record<string, unknown>) => { title: string; body?: string };

const FR: Record<string, Fmt> = {
  'bank.received': (d) => ({ title: 'Virement reçu', body: `${money(Number(d.amount))} crédités sur votre compte` }),
  'cash.received': (d) => ({ title: 'Argent liquide reçu', body: money(Number(d.amount)) }),
  'crew.invited': () => ({ title: 'Invitation de crew', body: 'Ouvrez le gestionnaire de crew pour répondre' }),
  'crew.kicked': () => ({ title: 'Exclu du crew', body: 'Vos accès au patrimoine collectif ont été retirés' }),
  'crew.roleChanged': (d) => ({ title: 'Nouveau grade', body: String(d.role ?? '') }),
  'crew.nowFounder': () => ({ title: 'Vous dirigez désormais le crew' }),
};

export function describe(key: string, data: Record<string, unknown>): { title: string; body?: string } {
  return FR[key]?.(data) ?? { title: key };
}
