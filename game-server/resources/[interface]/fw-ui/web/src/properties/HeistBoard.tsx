// Tableau des gros braquages (planque, D-120) : un onglet par braquage, cartes de préparation (faite / à faire),
// carte de finale (verrouillée tant que les préparations ne sont pas faites), recharge, niveau requis.
// Lancement : route heist.launch (le serveur vérifie planque, niveau, préparations, joueurs, recharge).
import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { LuX, LuCheck, LuLock, LuPlay, LuClock, LuUsers, LuTrophy } from 'react-icons/lu';
import { useNuiEvent } from '@hooks/nuiEvent';
import { fetchNui } from '@hooks/fetchNui';
import { rpc } from '@/features/serverGestion/fw/api';
import { errorText, money } from './types';

interface Prep { id: string; label: string; done: boolean; exists: boolean }
interface Heist {
  id: string; label: string; description: string; minPlayers: number; minLevel: number; cooldownSeconds: number;
  preps: Prep[]; finale: { id: string; label: string; reward: number; ready: boolean; exists: boolean };
}
interface Board { heists: Heist[]; players: number }

const MOCK: Board = { players: 2, heists: [
  { id: 'depot-paleto', label: 'Le casse du dépôt de Paleto', description: 'Un fourgon, du matériel de perçage, un repérage : puis le dépôt de Paleto Bay.', minPlayers: 2, minLevel: 5, cooldownSeconds: 0,
    preps: [{ id: 'a', label: 'Voler un fourgon blindé', done: true, exists: true }, { id: 'b', label: 'Récupérer la perceuse thermique', done: false, exists: true }, { id: 'c', label: 'Repérage du dépôt', done: false, exists: true }],
    finale: { id: 'f', label: 'Le casse du dépôt de Paleto', reward: 120_000, ready: false, exists: true } },
  { id: 'grand-coffre', label: 'Le grand coffre de Vinewood', description: 'Badges, explosifs, véhicules de fuite.', minPlayers: 3, minLevel: 12, cooldownSeconds: 5400,
    preps: [{ id: 'd', label: 'Cloner les badges', done: false, exists: true }, { id: 'e', label: 'Voler les explosifs', done: false, exists: true }, { id: 'g', label: 'Véhicules de fuite', done: false, exists: true }],
    finale: { id: 'h', label: 'Le grand coffre de Vinewood', reward: 300_000, ready: false, exists: true } },
] };

export default function HeistBoard() {
  const [visible, setVisible] = useState(false);
  const [board, setBoard] = useState<Board | null>(null);
  const [tab, setTab] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const r = await rpc<Board>('heist.board', {}, MOCK);
    if (r.ok) setBoard(r.data); else setNotice(errorText(r.data));
  }, []);
  useNuiEvent<{ visible: boolean }>('fw:properties:board', (m) => { setVisible(!!m?.visible); if (m?.visible) { setNotice(null); void load(); } });
  useEffect(() => {
    if (!visible) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    window.addEventListener('keyup', onKey);
    return () => window.removeEventListener('keyup', onKey);
  });
  const close = () => { setVisible(false); void fetchNui('fw:properties:close', { screen: 'board' }); };

  const launch = async (h: Heist, missionId: string) => {
    if (busy) return;
    setBusy(true);
    const r = await rpc('heist.launch', { heistId: h.id, missionId });
    setBusy(false);
    if (r.ok) close(); else setNotice(errorText(String(r.data)));
  };

  if (!visible) return null;
  const h = board?.heists[tab];
  const done = h ? h.preps.filter((p) => p.done).length : 0;
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-ink-950/75 backdrop-blur-sm font-sans text-paper">
      <motion.div initial={{ opacity: 0, scale: 0.98 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.22 }}
        className="flex h-[78vh] w-[78vw] max-w-[1400px] flex-col overflow-hidden rounded-card border border-white/10 bg-ink-900/95 shadow-2xl">
        <header className="flex items-center gap-5 border-b border-white/10 px-7 py-4">
          <div>
            <div className="text-xs uppercase tracking-[0.22em] text-signal">Planque</div>
            <div className="font-display text-lg font-semibold">Tableau des braquages</div>
          </div>
          <nav className="flex gap-1">
            {(board?.heists ?? []).map((x, i) => (
              <button key={x.id} onClick={() => setTab(i)} className={`rounded-full px-3.5 py-1.5 text-sm transition ${tab === i ? 'bg-paper text-ink-950' : 'text-muted hover:bg-white/5 hover:text-paper'}`}>{x.label}</button>
            ))}
          </nav>
          <span className="ml-auto flex items-center gap-2 rounded-full border border-white/10 px-3 py-1 text-sm text-muted"><LuUsers /> {board?.players ?? 1} avec vous</span>
          <button onClick={close} className="grid h-9 w-9 place-items-center rounded-full text-muted hover:bg-white/10 hover:text-paper" aria-label="Fermer"><LuX size={20} /></button>
        </header>

        {!h ? <div className="grid flex-1 place-items-center text-muted">{notice ?? 'Aucun braquage configuré.'}</div> : (
          <AnimatePresence mode="wait">
            <motion.div key={h.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="flex min-h-0 flex-1 flex-col p-7">
              <div className="flex items-end justify-between gap-6">
                <div className="max-w-[60%]">
                  <h2 className="font-display text-3xl font-semibold">{h.label}</h2>
                  <p className="mt-1 text-sm text-muted">{h.description}</p>
                </div>
                <div className="flex gap-2 text-sm">
                  <Chip icon={<LuTrophy />} text={money(h.finale.reward)} accent />
                  <Chip icon={<LuUsers />} text={`${h.minPlayers} joueur(s) min.`} warn={(board?.players ?? 1) < h.minPlayers} />
                  <Chip icon={<LuLock />} text={`Niveau ${h.minLevel}`} />
                  {h.cooldownSeconds > 0 && <Chip icon={<LuClock />} text={`Recharge ${Math.ceil(h.cooldownSeconds / 60)} min`} warn />}
                </div>
              </div>

              <div className="mt-6 h-1.5 overflow-hidden rounded-full bg-white/10">
                <div className="h-full rounded-full bg-signal transition-all" style={{ width: `${(done / Math.max(1, h.preps.length)) * 100}%` }} />
              </div>
              <div className="mt-2 text-xs uppercase tracking-[0.18em] text-muted">Préparations {done}/{h.preps.length}</div>

              <div className="mt-5 grid min-h-0 flex-1 grid-cols-[repeat(3,1fr)_1.2fr] gap-4">
                {h.preps.map((p, i) => (
                  <div key={p.id} className={`flex flex-col rounded-card border p-5 ${p.done ? 'border-cash/40 bg-cash/[0.06]' : 'border-white/10 bg-white/[0.03]'}`}>
                    <div className="font-mono text-xs text-muted">PRÉPARATION {i + 1}</div>
                    <div className="mt-2 flex-1 font-display text-lg font-semibold leading-snug">{p.label}</div>
                    {p.done ? <div className="flex items-center gap-2 text-sm text-cash"><LuCheck /> Terminée</div>
                      : <button disabled={busy || !p.exists || h.cooldownSeconds > 0} onClick={() => launch(h, p.id)}
                          className="flex items-center justify-center gap-2 rounded-full bg-paper px-4 py-2.5 text-sm font-semibold text-ink-950 transition hover:brightness-95 disabled:opacity-40">
                          <LuPlay /> {p.exists ? 'Lancer' : 'Mission introuvable'}
                        </button>}
                  </div>
                ))}
                <div className={`flex flex-col rounded-card border p-5 ${h.finale.ready ? 'border-signal bg-signal/[0.08] shadow-[0_0_40px_rgba(255,61,110,.15)]' : 'border-white/10 bg-white/[0.02]'}`}>
                  <div className="font-mono text-xs text-signal">FINALE</div>
                  <div className="mt-2 font-display text-2xl font-semibold leading-snug">{h.finale.label}</div>
                  <div className="mt-1 font-mono text-cash">{money(h.finale.reward)}</div>
                  <div className="flex-1" />
                  <button disabled={busy || !h.finale.ready || !h.finale.exists || h.cooldownSeconds > 0} onClick={() => launch(h, h.finale.id)}
                    className="flex items-center justify-center gap-2 rounded-full bg-signal px-4 py-3 text-sm font-semibold text-ink-950 shadow-[0_8px_24px_rgba(255,61,110,.35)] transition hover:brightness-110 disabled:opacity-40 disabled:shadow-none">
                    {h.finale.ready ? <><LuPlay /> Lancer la finale</> : <><LuLock /> Terminez les préparations</>}
                  </button>
                </div>
              </div>
              {notice && <div className="mt-4 rounded-[6px] bg-signal/10 px-3 py-2 text-sm text-signal">{notice}</div>}
            </motion.div>
          </AnimatePresence>
        )}
      </motion.div>
    </div>
  );
}

function Chip({ icon, text, accent, warn }: { icon: React.ReactNode; text: string; accent?: boolean; warn?: boolean }) {
  return <span className={`flex items-center gap-1.5 rounded-full border px-3 py-1 ${accent ? 'border-cash/30 text-cash' : warn ? 'border-signal/40 text-signal' : 'border-white/10 text-muted'}`}>{icon}{text}</span>;
}
