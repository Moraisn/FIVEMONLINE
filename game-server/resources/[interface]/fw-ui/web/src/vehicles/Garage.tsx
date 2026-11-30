// Garage et assurance (D-122) : véhicules personnels et du crew, sortie au garage où l'on se trouve, réclamation
// d'assurance pour un véhicule détruit (franchise sur la banque). Sans garage (commande /assurance) : assurance seule.
import { useCallback, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { LuX, LuCar, LuShieldCheck, LuKeyRound, LuUsers, LuWrench, LuFlame } from 'react-icons/lu';
import { useNuiEvent } from '@hooks/nuiEvent';
import { fetchNui } from '@hooks/fetchNui';
import { rpc } from '@/features/serverGestion/fw/api';
import { errorText, money, requestId } from './shared';

interface Vehicle { id: number; owner: 'PLAYER' | 'CREW'; model: string; label: string; plate: string; status: 'stored' | 'out' | 'destroyed' | 'impounded' | 'delivering'; mods: number; claimFee: number | null }
interface Garage { id: string; label: string }

const MOCK: Vehicle[] = [
  { id: 1, owner: 'PLAYER', model: 'sultan', label: 'Sultan', plate: 'AB123CD', status: 'stored', mods: 6, claimFee: null },
  { id: 2, owner: 'PLAYER', model: 'bati', label: 'Bati 801', plate: 'KL482MN', status: 'destroyed', mods: 0, claimFee: 1000 },
  { id: 3, owner: 'CREW', model: 'baller', label: 'Baller', plate: 'RT905XZ', status: 'out', mods: 2, claimFee: null },
];
const STATUS: Record<Vehicle['status'], { label: string; color: string }> = {
  stored: { label: 'Au garage', color: '#3DFFB1' }, out: { label: 'Sorti', color: '#6EA8FF' }, destroyed: { label: 'Détruit', color: '#FF3D6E' },
  impounded: { label: 'Fourrière', color: '#FFB23D' }, delivering: { label: 'En livraison', color: '#B98CFF' },
};

export default function GarageScreen() {
  const [visible, setVisible] = useState(false);
  const [garage, setGarage] = useState<Garage | null>(null);
  const [list, setList] = useState<Vehicle[] | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState<number | null>(null);

  const load = useCallback(async () => {
    const r = await rpc<Vehicle[]>('vehicle.list', {}, MOCK);
    if (r.ok) setList(r.data); else setNotice({ ok: false, text: errorText(String(r.data)) });
  }, []);
  useNuiEvent<{ visible: boolean; garage?: Garage | null }>('fw:garage:open', (m) => {
    setVisible(!!m?.visible);
    if (m?.visible) { setGarage(m.garage ?? null); setList(null); setNotice(null); void load(); }
  });
  useEffect(() => {
    if (!visible) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    window.addEventListener('keyup', onKey);
    return () => window.removeEventListener('keyup', onKey);
  });
  const close = () => { setVisible(false); void fetchNui('fw:garage:close', {}); };

  const takeOut = async (v: Vehicle) => {
    if (!garage || busy) return;
    setBusy(v.id);
    const r = await rpc('vehicle.takeOut', { vehicleId: v.id, garageId: garage.id }, {});
    setBusy(null);
    if (r.ok) close(); else setNotice({ ok: false, text: errorText(String(r.data)) });
  };
  const claim = async (v: Vehicle) => {
    if (busy) return;
    setBusy(v.id);
    const r = await rpc<{ fee: number }>('vehicle.insurance', { vehicleId: v.id, requestId: requestId() }, { fee: v.claimFee ?? 0 });
    setBusy(null);
    if (!r.ok) { setNotice({ ok: false, text: errorText(String(r.data)) }); return; }
    setNotice({ ok: true, text: `${v.label} remis au garage par l’assurance (franchise ${money(r.data.fee)}).` });
    void load();
  };

  if (!visible) return null;
  const shown = list ?? [];
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-ink-950/70 backdrop-blur-sm font-sans text-paper">
      <motion.div initial={{ opacity: 0, scale: 0.98 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.2 }}
        className="flex max-h-[80vh] w-[760px] flex-col overflow-hidden rounded-card border border-white/10 bg-ink-900/95 shadow-2xl">
        <header className="flex items-center gap-4 border-b border-white/10 px-6 py-4" style={{ background: `linear-gradient(90deg, ${garage ? '#6EA8FF' : '#3DFFB1'}22, transparent 60%)` }}>
          <div className="grid h-10 w-10 place-items-center rounded-[8px] bg-paper text-ink-950">{garage ? <LuCar size={20} /> : <LuShieldCheck size={20} />}</div>
          <div>
            <div className="font-display text-lg font-semibold">{garage ? garage.label : 'Assurance véhicules'}</div>
            <div className="text-xs text-muted">{garage ? 'Choisissez un véhicule à sortir' : 'Faites remettre au garage un véhicule détruit'}</div>
          </div>
          <button onClick={close} className="ml-auto grid h-9 w-9 place-items-center rounded-full text-muted hover:bg-white/10 hover:text-paper" aria-label="Fermer"><LuX size={20} /></button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          {list === null && <div className="py-14 text-center text-muted">Chargement…</div>}
          {list !== null && shown.length === 0 && <div className="py-14 text-center text-muted">Aucun véhicule. Achetez-en un à la concession.</div>}
          <div className="flex flex-col gap-2">
            {shown.map((v) => {
              const st = STATUS[v.status];
              return (
                <div key={v.id} className="flex items-center gap-4 rounded-card border border-white/10 bg-white/[0.03] px-4 py-3">
                  <div className="grid h-11 w-11 place-items-center rounded-[8px] bg-white/[0.06]" style={{ color: st.color }}>{v.status === 'destroyed' ? <LuFlame size={20} /> : <LuCar size={20} />}</div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="truncate font-medium">{v.label}</span>
                      {v.owner === 'CREW' && <span className="flex items-center gap-1 rounded-full border border-white/10 px-2 text-[11px] text-muted"><LuUsers size={11} /> crew</span>}
                    </div>
                    <div className="mt-0.5 flex items-center gap-3 text-xs text-muted">
                      <span className="rounded-[4px] bg-paper/90 px-1.5 font-mono font-semibold text-ink-950">{v.plate}</span>
                      <span style={{ color: st.color }}>● {st.label}</span>
                      {v.mods > 0 && <span className="flex items-center gap-1"><LuWrench size={11} /> {v.mods} modification{v.mods > 1 ? 's' : ''}</span>}
                    </div>
                  </div>
                  {v.status === 'destroyed' && v.claimFee !== null ? (
                    <button disabled={busy !== null} onClick={() => claim(v)}
                      className="flex items-center gap-2 rounded-full bg-cash px-4 py-2 text-sm font-semibold text-ink-950 transition hover:brightness-110 disabled:opacity-40">
                      <LuShieldCheck /> Assurance — {money(v.claimFee)}
                    </button>
                  ) : garage ? (
                    <button disabled={busy !== null || v.status !== 'stored'} onClick={() => takeOut(v)}
                      className="flex items-center gap-2 rounded-full bg-paper px-4 py-2 text-sm font-semibold text-ink-950 transition hover:brightness-110 disabled:opacity-30">
                      <LuKeyRound /> Sortir
                    </button>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
        {notice && <div className={`mx-4 mb-4 rounded-[6px] px-3 py-2 text-sm ${notice.ok ? 'bg-cash/10 text-cash' : 'bg-signal/10 text-signal'}`}>{notice.text}</div>}
      </motion.div>
    </div>
  );
}
