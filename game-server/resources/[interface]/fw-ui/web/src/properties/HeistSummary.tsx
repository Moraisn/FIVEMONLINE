// Écran de fin de gros braquage (D-124) : cible principale, butin secondaire, total, frais, défi élite, part et
// gain de chaque membre. Données calculées et payées par le serveur (fw-core services/heists.ts) ; affichage seul,
// sans focus (la partie continue derrière), fermeture automatique.
import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { LuTrophy, LuGem, LuPackage, LuReceipt, LuTimer } from 'react-icons/lu';
import { useNuiEvent } from '@hooks/nuiEvent';
import { money } from './types';

interface Summary {
  label: string; target: string; targetValue: number; loot: number; gross: number; fees: number; feesPercent: number;
  elite: boolean; eliteBonus: number; minutes: number; players: { name: string; cut: number; amount: number; leader: boolean }[];
}

export default function HeistSummary() {
  const [s, setS] = useState<Summary | null>(null);
  useNuiEvent<Summary>('fw:heist:summary', (d) => setS(d));
  useEffect(() => {
    if (!s) return;
    const t = window.setTimeout(() => setS(null), 22_000);
    return () => window.clearTimeout(t);
  }, [s]);

  return (
    <AnimatePresence>
      {s && (
        <motion.div key="summary" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.4 }}
          className="pointer-events-none fixed inset-0 z-40 grid place-items-center bg-gradient-to-b from-ink-950/30 via-ink-950/70 to-ink-950/30 font-sans text-paper">
          <div className="w-[640px] text-center">
            <motion.div initial={{ letterSpacing: '0.6em', opacity: 0 }} animate={{ letterSpacing: '0.28em', opacity: 1 }} transition={{ duration: 0.9, ease: [0.2, 0.8, 0.2, 1] }}
              className="text-sm uppercase text-cash">Braquage réussi</motion.div>
            <motion.h1 initial={{ y: 14, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.2, duration: 0.5 }}
              className="mt-2 font-display text-[46px] font-semibold leading-none tracking-tight">{s.label}</motion.h1>
            <motion.div initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ delay: 0.5, duration: 0.5 }}
              className="mt-6 font-mono text-[56px] font-semibold leading-none text-cash">{money(s.gross)}</motion.div>
            <div className="mt-1 text-xs uppercase tracking-[0.22em] text-muted">butin total</div>

            <motion.div initial={{ y: 10, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.8 }}
              className="mx-auto mt-6 grid max-w-[560px] grid-cols-2 gap-2 text-left text-sm">
              <Line icon={<LuGem />} label={`Cible : ${s.target}`} value={money(s.targetValue)} />
              <Line icon={<LuPackage />} label="Butin secondaire" value={money(s.loot)} />
              <Line icon={<LuReceipt />} label={`Frais (${s.feesPercent} %)`} value={`− ${money(s.fees)}`} />
              <Line icon={<LuTimer />} label="Temps" value={`${s.minutes} min`} />
            </motion.div>

            {s.elite && (
              <motion.div initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ delay: 1.1, type: 'spring' }}
                className="mx-auto mt-4 inline-flex items-center gap-2 rounded-full bg-[#FFB23D] px-4 py-1.5 text-sm font-semibold text-ink-950">
                <LuTrophy /> Défi élite réussi · +{money(s.eliteBonus)} chacun
              </motion.div>
            )}

            <div className="mx-auto mt-6 max-w-[560px] space-y-1.5">
              {s.players.map((p, i) => (
                <motion.div key={p.name + i} initial={{ x: -12, opacity: 0 }} animate={{ x: 0, opacity: 1 }} transition={{ delay: 1.3 + i * 0.12 }}
                  className="flex items-center gap-3 rounded-[8px] bg-ink-900/80 px-4 py-2.5 text-left">
                  <span className="min-w-0 flex-1 truncate">{p.name}{p.leader && <span className="ml-2 text-[10px] uppercase text-signal">meneur</span>}</span>
                  <span className="w-12 text-right font-mono text-xs text-muted">{p.cut} %</span>
                  <span className="w-32 text-right font-mono font-semibold text-cash">{money(p.amount)}</span>
                </motion.div>
              ))}
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function Line({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="flex items-center gap-2 rounded-[8px] bg-ink-900/80 px-3 py-2">
      <span className="text-muted">{icon}</span><span className="min-w-0 flex-1 truncate text-muted">{label}</span><span className="font-mono">{value}</span>
    </div>
  );
}
