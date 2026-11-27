// Ordinateur de missions d'un bien (D-121) : appartement / maison / planque, bunker, borne d'arcade.
// Cartes de missions (briefing, récompense, joueurs, temps, ennemis, étoiles, recharge) ; lancement par board.launch.
import { useCallback, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { LuX, LuPlay, LuClock, LuUsers, LuCrosshair, LuSiren, LuTimer, LuMonitor } from 'react-icons/lu';
import { useNuiEvent } from '@hooks/nuiEvent';
import { fetchNui } from '@hooks/fetchNui';
import { rpc } from '@/features/serverGestion/fw/api';
import { errorText, money } from './types';

interface Mission { id: string; label: string; description: string; reward: number; maxPlayers: number; timeLimitMinutes: number; cooldownSeconds: number; hostile: boolean; wanted: number; steps: number }
interface Board { board: 'apartment' | 'bunker' | 'arcade'; title: string; property: string; missions: Mission[]; players: number }

const ACCENT: Record<Board['board'], string> = { apartment: '#6EA8FF', bunker: '#FFB23D', arcade: '#B98CFF' };

const MOCK: Board = { board: 'bunker', title: 'Ordinateur du bunker', property: 'Bunker — Grand Senora', players: 2, missions: [
  { id: 'a', label: 'Convoi de Merryweather', description: 'Interceptez un convoi d’armes escorté par des mercenaires et ramenez la cargaison au bunker.', reward: 45000, maxPlayers: 4, timeLimitMinutes: 25, cooldownSeconds: 0, hostile: true, wanted: 3, steps: 5 },
  { id: 'b', label: 'Entrepôt des Lost', description: 'Les Lost stockent nos caisses à Stab City. Allez les reprendre.', reward: 32000, maxPlayers: 4, timeLimitMinutes: 20, cooldownSeconds: 1260, hostile: true, wanted: 2, steps: 4 },
] };

export default function MissionBoard() {
  const [visible, setVisible] = useState(false);
  const [data, setData] = useState<Board | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const r = await rpc<Board>('board.view', {}, MOCK);
    if (r.ok) setData(r.data); else setNotice(errorText(r.data));
  }, []);
  useNuiEvent<{ visible: boolean }>('fw:properties:computer', (m) => { setVisible(!!m?.visible); if (m?.visible) { setNotice(null); void load(); } });
  useEffect(() => {
    if (!visible) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    window.addEventListener('keyup', onKey);
    return () => window.removeEventListener('keyup', onKey);
  });
  const close = () => { setVisible(false); void fetchNui('fw:properties:close', { screen: 'computer' }); };
  const launch = async (m: Mission) => {
    if (busy) return;
    setBusy(true);
    const r = await rpc('board.launch', { missionId: m.id });
    setBusy(false);
    if (r.ok) close(); else setNotice(errorText(String(r.data)));
  };

  if (!visible) return null;
  const accent = data ? ACCENT[data.board] : '#FF3D6E';
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-ink-950/75 backdrop-blur-sm font-sans text-paper">
      <motion.div initial={{ opacity: 0, scale: 0.98 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.22 }}
        className="flex h-[78vh] w-[74vw] max-w-[1300px] flex-col overflow-hidden rounded-card border border-white/10 bg-ink-900/95 shadow-2xl">
        <header className="flex items-center gap-4 border-b border-white/10 px-7 py-4" style={{ background: `linear-gradient(90deg, ${accent}22, transparent 60%)` }}>
          <div className="grid h-10 w-10 place-items-center rounded-[8px] text-ink-950" style={{ background: accent }}><LuMonitor size={20} /></div>
          <div>
            <div className="font-display text-lg font-semibold">{data?.title ?? 'Ordinateur'}</div>
            <div className="text-xs text-muted">{data?.property}</div>
          </div>
          <span className="ml-auto flex items-center gap-2 rounded-full border border-white/10 px-3 py-1 text-sm text-muted"><LuUsers /> {data?.players ?? 1} avec vous</span>
          <button onClick={close} className="grid h-9 w-9 place-items-center rounded-full text-muted hover:bg-white/10 hover:text-paper" aria-label="Fermer"><LuX size={20} /></button>
        </header>
        <div className="grid min-h-0 flex-1 auto-rows-min grid-cols-2 gap-4 overflow-y-auto p-6">
          {(data?.missions ?? []).length === 0 && <div className="col-span-2 py-16 text-center text-muted">Aucune mission sur cet ordinateur (Gestion → Missions → « Lancement »).</div>}
          {(data?.missions ?? []).map((m) => (
            <div key={m.id} className="flex flex-col rounded-card border border-white/10 bg-white/[0.03] p-5">
              <div className="flex items-start justify-between gap-3">
                <h3 className="font-display text-xl font-semibold leading-snug">{m.label}</h3>
                <span className="shrink-0 font-mono text-lg text-cash">{money(m.reward)}</span>
              </div>
              <p className="mt-2 flex-1 text-sm leading-relaxed text-muted">{m.description || 'Pas de briefing.'}</p>
              <div className="mt-4 flex flex-wrap gap-2 text-xs">
                <Tag icon={<LuUsers />} text={`1 à ${m.maxPlayers} joueurs`} />
                <Tag icon={<LuTimer />} text={`${m.timeLimitMinutes} min`} />
                {m.hostile && <Tag icon={<LuCrosshair />} text="Ennemis armés" warn />}
                {m.wanted > 0 && <Tag icon={<LuSiren />} text={`${m.wanted} ★`} warn />}
              </div>
              <button disabled={busy || m.cooldownSeconds > 0} onClick={() => launch(m)}
                className="mt-4 flex items-center justify-center gap-2 rounded-full px-4 py-2.5 text-sm font-semibold text-ink-950 transition hover:brightness-110 disabled:opacity-40"
                style={{ background: m.cooldownSeconds > 0 ? '#8A8FA3' : accent }}>
                {m.cooldownSeconds > 0 ? <><LuClock /> Disponible dans {Math.ceil(m.cooldownSeconds / 60)} min</> : <><LuPlay /> Lancer la mission</>}
              </button>
            </div>
          ))}
        </div>
        {notice && <div className="mx-6 mb-5 rounded-[6px] bg-signal/10 px-3 py-2 text-sm text-signal">{notice}</div>}
      </motion.div>
    </div>
  );
}

function Tag({ icon, text, warn }: { icon: React.ReactNode; text: string; warn?: boolean }) {
  return <span className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 ${warn ? 'border-signal/40 text-signal' : 'border-white/10 text-muted'}`}>{icon}{text}</span>;
}
