// Application « Crew » (D-126) : niveau du crew, membres (en ligne d'abord, grade), banque du crew avec dépôt et
// retrait selon les permissions du grade (vérifiées par le serveur : crew.deposit / crew.withdraw, plafonds, validations).
import { useCallback, useEffect, useState } from 'react';
import { LuUsers, LuArrowDownToLine, LuArrowUpFromLine, LuCrown } from 'react-icons/lu';
import { errorText, money, requestId, rpc } from '../lib/phone';

interface Crew {
  name: string; tag: string; color: string; level: number; percent: number; activeNow: number; bank: number | null; canDeposit: boolean; canWithdraw: boolean;
  members: { id: number; name: string; role: string; online: boolean; me: boolean }[];
}
const MOCK: Crew = {
  name: 'Los Momos', tag: 'MOMO', color: '#B98CFF', level: 50, percent: 0, activeNow: 2, bank: 315_000, canDeposit: true, canWithdraw: true,
  members: [{ id: 1, name: 'Moraisn Goat', role: 'Fondateur', online: true, me: true }, { id: 2, name: 'Sam Reyes', role: 'Bras droit', online: true, me: false },
    { id: 3, name: 'Lina Costa', role: 'Membre', online: false, me: false }],
};
const EXTRA: Record<string, string> = { NOT_IN_CREW: 'Vous n’avez pas de crew.', NEEDS_APPROVAL: 'Montant trop élevé : validation du crew nécessaire.',
  OVER_TX_LIMIT: 'Au-dessus de votre plafond par opération.', OVER_DAILY_LIMIT: 'Plafond journalier atteint.' };

export default function CrewApp() {
  const [crew, setCrew] = useState<Crew | null | undefined>(undefined);
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<{ ok: boolean; text: string } | null>(null);
  const load = useCallback(async () => {
    const r = await rpc<Crew | null>('crew.phone', {}, MOCK);
    if (r.ok) setCrew(r.data); else { setCrew(null); setToast({ ok: false, text: errorText(r.data) }); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), 2800); return () => clearTimeout(t); }, [toast]);

  const move = async (route: 'crew.deposit' | 'crew.withdraw') => {
    const n = Math.floor(Number(amount));
    if (!Number.isFinite(n) || n <= 0 || busy) return;
    setBusy(true);
    const r = await rpc(route, { amount: n, requestId: requestId() }, {});
    setBusy(false);
    if (!r.ok) { setToast({ ok: false, text: EXTRA[String(r.data)] ?? errorText(String(r.data)) }); return; }
    setAmount('');
    setToast({ ok: true, text: route === 'crew.deposit' ? `${money(n)} déposés` : `${money(n)} retirés` });
    void load();
  };

  if (crew === undefined) return <div className="app"><div className="empty" style={{ marginTop: '6rem' }}>Chargement…</div></div>;
  if (crew === null) return (
    <div className="app"><div className="top"><div className="eyebrow">Organisation</div><div className="title">Crew</div></div>
      <div className="empty"><LuUsers style={{ fontSize: '2.2rem' }} /><br />Vous n’avez pas de crew. Créez-en un avec le menu F1.</div></div>
  );
  const online = crew.members.filter((m) => m.online).length;
  return (
    <div className="app">
      <div className="top">
        <div className="eyebrow" style={{ color: crew.color }}>Organisation</div>
        <div className="title">{crew.name}</div>
      </div>
      <div className="scroll">
        <div className="hero" style={{ background: `linear-gradient(135deg, ${crew.color}55, #0d0d10 75%)` }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
            <span className="pill" style={{ background: crew.color, color: '#000' }}>{crew.tag}</span>
            <span style={{ fontWeight: 700 }}>Niveau {crew.level}</span>
            <span style={{ marginLeft: 'auto', fontSize: '0.8rem', opacity: 0.8 }}>{online} en ligne</span>
          </div>
          <div className="progress" style={{ marginTop: '0.7rem', background: 'rgba(255,255,255,.15)' }}><span style={{ width: `${crew.percent}%`, background: crew.color }} /></div>
        </div>

        {crew.bank !== null && (
          <>
            <div className="section">Banque du crew</div>
            <div className="card">
              <div className="row"><div className="grow"><div className="sub">Solde</div><div style={{ fontSize: '1.6rem', fontWeight: 700 }}>{money(crew.bank)}</div></div></div>
              {(crew.canDeposit || crew.canWithdraw) && (
                <div className="row" style={{ gap: '0.5rem' }}>
                  <input inputMode="numeric" placeholder="Montant" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9]/g, '').slice(0, 9))}
                    style={{ flex: 1, minWidth: 0, background: 'var(--card2)', color: 'var(--text)', border: 0, borderRadius: '0.6rem', padding: '0.55rem 0.7rem', font: 'inherit' }} />
                  {crew.canDeposit && <button className="btn" disabled={busy || !amount} onClick={() => void move('crew.deposit')} title="Déposer depuis votre banque"><LuArrowDownToLine /></button>}
                  {crew.canWithdraw && <button className="btn secondary" disabled={busy || !amount} onClick={() => void move('crew.withdraw')} title="Retirer vers votre banque"><LuArrowUpFromLine /></button>}
                </div>
              )}
            </div>
          </>
        )}

        <div className="section">Membres ({crew.members.length})</div>
        <div className="card">
          {crew.members.map((m) => (
            <div key={m.id} className="row">
              <div className="icon" style={{ background: m.online ? crew.color : '#48484a', color: m.online ? '#000' : '#fff', fontWeight: 700, fontSize: '0.9rem' }}>
                {m.name.split(' ').map((x) => x[0]).join('').slice(0, 2).toUpperCase()}
              </div>
              <div className="grow">
                <div className="name">{m.name}{m.me ? ' (vous)' : ''}</div>
                <div className="sub">{/fondat/i.test(m.role) && <LuCrown style={{ verticalAlign: '-0.1em', color: '#ffd60a' }} />} {m.role}</div>
              </div>
              <span className="pill" style={{ background: m.online ? 'rgba(48,209,88,.15)' : 'var(--card2)', color: m.online ? 'var(--green)' : 'var(--muted)' }}>{m.online ? 'En ligne' : 'Hors ligne'}</span>
            </div>
          ))}
        </div>
      </div>
      {toast && <div className={`toast ${toast.ok ? 'ok' : 'ko'}`}>{toast.text}</div>}
    </div>
  );
}
