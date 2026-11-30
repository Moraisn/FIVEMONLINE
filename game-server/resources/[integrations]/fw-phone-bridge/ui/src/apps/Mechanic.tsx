// Application « Mécano » (D-125) : véhicules personnels et du crew ; livraison près de soi (payante, le serveur
// vérifie le point), localisation d'un véhicule sorti (GPS), assurance des véhicules détruits (franchise).
import { useCallback, useEffect, useState } from 'react';
import { LuCar, LuTruck, LuMapPin, LuShieldCheck, LuFlame, LuUsers, LuWrench, LuPhone } from 'react-icons/lu';
import { action, confirm, errorText, money, requestId, rpc } from '../lib/phone';

type Status = 'stored' | 'out' | 'destroyed' | 'impounded' | 'delivering';
interface Vehicle { id: number; owner: 'PLAYER' | 'CREW'; model: string; label: string; plate: string; status: Status; mods: number; claimFee: number | null }

const MOCK: Vehicle[] = [
  { id: 1, owner: 'PLAYER', model: 'sultan', label: 'Sultan', plate: 'AB123CD', status: 'stored', mods: 6, claimFee: null },
  { id: 2, owner: 'PLAYER', model: 'kuruma', label: 'Kuruma', plate: 'KR410ZZ', status: 'out', mods: 2, claimFee: null },
  { id: 3, owner: 'PLAYER', model: 'bati', label: 'Bati 801', plate: 'KL482MN', status: 'destroyed', mods: 0, claimFee: 1000 },
  { id: 4, owner: 'CREW', model: 'baller', label: 'Baller', plate: 'RT905XZ', status: 'stored', mods: 1, claimFee: null },
];
const STATUS: Record<Status, { text: string; color: string }> = {
  stored: { text: 'Au garage', color: '#30d158' }, out: { text: 'Sorti', color: '#0a84ff' }, destroyed: { text: 'Détruit', color: '#ff453a' },
  impounded: { text: 'Fourrière', color: '#ffd60a' }, delivering: { text: 'En livraison', color: '#bf5af2' },
};

export default function Mechanic() {
  const [tab, setTab] = useState<'garage' | 'insurance'>('garage');
  const [list, setList] = useState<Vehicle[] | null>(null);
  const [fee, setFee] = useState(500);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    const r = await rpc<Vehicle[]>('vehicle.list', {}, MOCK);
    if (r.ok) setList(r.data); else setToast({ ok: false, text: errorText(r.data) });
    const c = await action<{ deliveryFee: number }>('fw:phone:mechanicConfig', {}, { deliveryFee: 500 });
    if (c.ok && typeof c.data?.deliveryFee === 'number') setFee(c.data.deliveryFee);
  }, []);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), 2800); return () => clearTimeout(t); }, [toast]);

  const run = async (fn: () => Promise<{ ok: boolean; data: unknown }>, okText: string) => {
    if (busy) return;
    setBusy(true);
    const r = await fn();
    setBusy(false);
    setToast(r.ok ? { ok: true, text: okText } : { ok: false, text: errorText(String(r.data)) });
    if (r.ok) void load();
  };
  const deliver = (v: Vehicle) => confirm('Livraison', `Le mécano vous amène la ${v.label} (${v.plate}) pour ${money(fee)}.`, 'Commander',
    () => void run(() => action('fw:phone:deliver', { vehicleId: v.id }, {}), `${v.label} livrée près de vous.`));
  const locate = (v: Vehicle) => void run(() => action('fw:phone:locate', { vehicleId: v.id }, {}), `GPS : ${v.label}`);
  const claim = (v: Vehicle) => confirm('Assurance', `Franchise de ${money(v.claimFee ?? 0)} pour remettre la ${v.label} au garage, réparée.`, 'Payer',
    () => void run(() => rpc('vehicle.insurance', { vehicleId: v.id, requestId: requestId() }, {}), `${v.label} remise au garage.`));

  const garage = (list ?? []).filter((v) => v.status !== 'destroyed');
  const wrecks = (list ?? []).filter((v) => v.status === 'destroyed');

  return (
    <div className="app">
      <div className="top">
        <div className="eyebrow" style={{ color: '#0a84ff' }}>Garage &amp; assurance</div>
        <div className="title" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          Mécano
          <button onClick={() => void action('fw:phone:call', { contact: 'mechanic' }, {})} aria-label="Appeler le mécano" style={{ color: 'var(--blue)', fontSize: '1.2rem' }}><LuPhone /></button>
        </div>
      </div>
      <div className="tabs">
        <button className={tab === 'garage' ? 'on' : ''} onClick={() => setTab('garage')}>Véhicules</button>
        <button className={tab === 'insurance' ? 'on' : ''} onClick={() => setTab('insurance')}>Assurance{wrecks.length > 0 ? ` (${wrecks.length})` : ''}</button>
      </div>
      <div className="scroll">
        {!list && <div className="empty">Chargement…</div>}
        {tab === 'garage' && list && (
          <>
            <div className="section">Livraison : {money(fee)}</div>
            {garage.length === 0 && <div className="empty">Aucun véhicule. Passez à la concession.</div>}
            <div className="card">
              {garage.map((v) => {
                const st = STATUS[v.status];
                return (
                  <div key={v.id} className="row">
                    <div className="icon" style={{ background: '#0a84ff' }}><LuCar /></div>
                    <div className="grow">
                      <div className="name">{v.label} {v.owner === 'CREW' && <LuUsers style={{ verticalAlign: '-0.1em', color: 'var(--muted)' }} />}</div>
                      <div className="sub">{v.plate} · <span style={{ color: st.color }}>{st.text}</span>{v.mods > 0 ? <> · <LuWrench style={{ verticalAlign: '-0.1em' }} /> {v.mods}</> : null}</div>
                    </div>
                    {v.status === 'stored' && <button className="btn" disabled={busy} onClick={() => deliver(v)}><LuTruck style={{ verticalAlign: '-0.15em' }} /> Livrer</button>}
                    {v.status === 'out' && <button className="btn secondary" disabled={busy} onClick={() => locate(v)}><LuMapPin style={{ verticalAlign: '-0.15em' }} /> Où ?</button>}
                  </div>
                );
              })}
            </div>
          </>
        )}
        {tab === 'insurance' && list && (
          <>
            <div className="section">Véhicules détruits</div>
            {wrecks.length === 0 && <div className="empty"><LuShieldCheck style={{ fontSize: '2rem', color: 'var(--green)' }} /><br />Rien à déclarer : tous vos véhicules sont en état.</div>}
            {wrecks.length > 0 && (
              <div className="card">
                {wrecks.map((v) => (
                  <div key={v.id} className="row">
                    <div className="icon" style={{ background: '#ff453a' }}><LuFlame /></div>
                    <div className="grow"><div className="name">{v.label}</div><div className="sub">{v.plate} · franchise {money(v.claimFee ?? 0)}</div></div>
                    <button className="btn" disabled={busy} onClick={() => claim(v)}>Déclarer</button>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>
      {toast && <div className={`toast ${toast.ok ? 'ok' : 'ko'}`}>{toast.text}</div>}
    </div>
  );
}
