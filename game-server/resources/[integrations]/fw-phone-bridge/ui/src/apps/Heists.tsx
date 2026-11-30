// Application « Braquages » (D-125) : où en est chaque gros braquage (mise en place, repérage, approche,
// préparations, cible), prochaine étape, GPS vers une planque possédée, appel au cerveau. Lecture seule :
// tout se lance au tableau de la planque (heist.phone côté serveur).
import { useCallback, useEffect, useState } from 'react';
import { LuMapPin, LuPhone, LuRefreshCw, LuLock, LuCheck, LuTarget, LuClock } from 'react-icons/lu';
import { action, errorText, money, rpc } from '../lib/phone';

interface HeistStatus {
  id: string; label: string; location: string; started: boolean; scoped: boolean; approach: string | null; target: { label: string; value: number } | null;
  cooldownSeconds: number; next: string; ready: boolean; preps: { label: string; required: boolean; done: boolean }[];
}
interface Heat { heat: number; tier: string; label: string }
interface Data { heists: HeistStatus[]; hideouts: { label: string; entrance: { x: number; y: number; z: number } }[]; surveillance?: { me: Heat; crew: Heat | null } }

const APPROACH: Record<string, string> = { stealth: 'Discrète', subterfuge: 'Ruse', aggressive: 'Force' };
const MOCK: Data = {
  surveillance: { me: { heat: 460, tier: 'investigation', label: 'Enquête' }, crew: { heat: 820, tier: 'raid', label: 'Descente possible' } },
  hideouts: [{ label: 'Planque de Grapeseed', entrance: { x: 2242, y: 5154, z: 57 } }],
  heists: [
    { id: 'grand-chelem', label: 'Opération Grand Chelem', location: 'Casino de Vinewood', started: true, scoped: true, approach: 'stealth', target: { label: 'Diamants', value: 800_000 },
      cooldownSeconds: 0, next: 'Préparation : Véhicules de fuite', ready: false,
      preps: [{ label: 'Cartes d’accès', required: true, done: true }, { label: 'Véhicules de fuite', required: true, done: false }, { label: 'Perceuse à plasma', required: true, done: false }, { label: 'Brouilleur de caméras', required: false, done: true }] },
    { id: 'fleeca-route68', label: 'Le casse de la Route 68', location: 'Fleeca de Harmony', started: false, scoped: false, approach: null, target: null,
      cooldownSeconds: 0, next: 'Mise en place à payer au tableau de la planque', ready: false, preps: [] },
    { id: 'coffre-hawick', label: 'Le grand coffre de Hawick', location: 'Fleeca de Hawick', started: true, scoped: true, approach: 'aggressive', target: { label: 'Lingots', value: 360_000 },
      cooldownSeconds: 4200, next: 'En recharge', ready: false, preps: [] },
  ],
};

function status(h: HeistStatus): { text: string; color: string } {
  if (h.cooldownSeconds > 0) return { text: `${Math.ceil(h.cooldownSeconds / 60)} min`, color: '#8e8e93' };
  if (h.ready) return { text: 'Prêt', color: '#30d158' };
  if (!h.started) return { text: 'À planifier', color: '#8e8e93' };
  return { text: 'En cours', color: '#ffd60a' };
}

export default function Heists() {
  const [data, setData] = useState<Data | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [toast, setToast] = useState<{ ok: boolean; text: string } | null>(null);
  const load = useCallback(async () => {
    const r = await rpc<Data>('heist.phone', {}, MOCK);
    if (r.ok) setData(r.data); else setToast({ ok: false, text: errorText(r.data) });
  }, []);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), 2600); return () => clearTimeout(t); }, [toast]);

  const gps = async (p: { x: number; y: number }, label: string) => {
    const r = await action('fw:phone:gps', p, {});
    setToast(r.ok ? { ok: true, text: `GPS : ${label}` } : { ok: false, text: errorText(String(r.data)) });
  };
  const call = () => void action('fw:phone:call', { contact: 'brain' }, {});

  return (
    <div className="app">
      <div className="top">
        <div className="eyebrow">Planification</div>
        <div className="title" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          Braquages
          <span style={{ display: 'flex', gap: '0.5rem' }}>
            <button onClick={() => void load()} aria-label="Actualiser" style={{ color: 'var(--blue)', fontSize: '1.2rem' }}><LuRefreshCw /></button>
          </span>
        </div>
      </div>
      <div className="scroll">
        <div className="hero">
          <div style={{ fontSize: '0.75rem', opacity: 0.7, textTransform: 'uppercase', letterSpacing: '.08em' }}>Le cerveau</div>
          <div style={{ fontWeight: 700, fontSize: '1.05rem', marginTop: '0.2rem' }}>Tout se prépare au tableau de ta planque.</div>
          <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.8rem', position: 'relative', zIndex: 1 }}>
            <button className="btn" onClick={call}><LuPhone style={{ verticalAlign: '-0.15em' }} /> Appeler</button>
            {data?.hideouts[0] && <button className="btn secondary" onClick={() => void gps(data.hideouts[0].entrance, data.hideouts[0].label)}><LuMapPin style={{ verticalAlign: '-0.15em' }} /> Ma planque</button>}
          </div>
          {data && data.hideouts.length === 0 && <div style={{ fontSize: '0.8rem', opacity: 0.75, marginTop: '0.6rem' }}>Aucune planque : achetez-en une à l’agence immobilière (/immobilier).</div>}
        </div>

        {data?.surveillance && (
          <>
            <div className="section">Surveillance policière</div>
            <div className="card">
              {[['Vous', data.surveillance.me] as const, ...(data.surveillance.crew ? [['Votre crew', data.surveillance.crew] as const] : [])].map(([who, h]) => {
                const color = h.tier === 'raid' ? '#ff453a' : h.tier === 'interception' ? '#ff9f0a' : h.tier === 'investigation' ? '#ffd60a' : h.tier === 'checks' ? '#64d2ff' : '#30d158';
                return (
                  <div key={who} className="row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: '0.45rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span className="name">{who}</span>
                      <span className="pill" style={{ background: `${color}26`, color }}>{h.label}</span>
                    </div>
                    <div className="progress"><span style={{ width: `${h.heat / 10}%`, background: color }} /></div>
                  </div>
                );
              })}
            </div>
            {(data.surveillance.me.tier === 'raid' || data.surveillance.crew?.tier === 'raid') && (
              <div className="sub" style={{ margin: '0.5rem 0.3rem 0', whiteSpace: 'normal', color: 'var(--red)' }}>
                Les flics vous ont dans le viseur : une descente peut tomber sur vos biens (contrebande saisie). Faites-vous oublier quelques jours.
              </div>
            )}
          </>
        )}

        <div className="section">Gros braquages</div>
        {!data && <div className="empty">Chargement…</div>}
        {data?.heists.map((h) => {
          const st = status(h);
          const req = h.preps.filter((p) => p.required);
          const done = req.filter((p) => p.done).length;
          const expanded = open === h.id;
          return (
            <div key={h.id} className="card">
              <button className="row" style={{ width: '100%', textAlign: 'left' }} onClick={() => setOpen(expanded ? null : h.id)}>
                <div className="icon" style={{ background: h.ready ? '#30d158' : h.started ? '#ff375f' : '#48484a' }}>{h.cooldownSeconds > 0 ? <LuClock /> : h.started ? <LuTarget /> : <LuLock />}</div>
                <div className="grow">
                  <div className="name">{h.label}</div>
                  <div className="sub">{h.location}</div>
                </div>
                <span className="pill" style={{ background: `${st.color}26`, color: st.color }}>{st.text}</span>
              </button>
              {h.started && req.length > 0 && (
                <div style={{ padding: '0 0.9rem 0.7rem' }}>
                  <div className="progress"><span style={{ width: `${(done / req.length) * 100}%` }} /></div>
                </div>
              )}
              {expanded && (
                <div style={{ borderTop: '1px solid var(--line)' }}>
                  <div className="row"><div className="grow"><div className="sub">Prochaine étape</div><div className="name" style={{ whiteSpace: 'normal' }}>{h.next}</div></div></div>
                  {h.target && <div className="row"><div className="grow"><div className="sub">Cible principale</div><div className="name">{h.target.label}</div></div><span style={{ color: 'var(--green)', fontWeight: 700 }}>{money(h.target.value)}</span></div>}
                  {h.approach && <div className="row"><div className="grow"><div className="sub">Approche</div><div className="name">{APPROACH[h.approach] ?? h.approach}</div></div></div>}
                  {h.preps.map((p) => (
                    <div key={p.label} className="row">
                      <span className="check" style={{ background: p.done ? 'var(--green)' : 'var(--card2)', color: '#fff' }}>{p.done ? <LuCheck /> : ''}</span>
                      <div className="grow"><div className="name" style={{ fontWeight: 500 }}>{p.label}</div></div>
                      <span className="sub">{p.required ? 'obligatoire' : 'bonus'}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
      {toast && <div className={`toast ${toast.ok ? 'ok' : 'ko'}`}>{toast.text}</div>}
    </div>
  );
}
