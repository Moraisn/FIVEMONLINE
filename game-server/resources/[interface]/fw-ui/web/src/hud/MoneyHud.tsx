import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useState } from 'react';
import { useUi } from '../lib/store';
import { money, signedMoney } from '../lib/format';

const DELTA_MS = 2600;

export function MoneyHud() {
  const cash = useUi((s) => s.cash);
  const bank = useUi((s) => s.bank);
  const delta = useUi((s) => s.lastDelta);
  const crew = useUi((s) => s.crew);
  const crewBank = useUi((s) => s.crewBank);
  const reduced = useUi((s) => s.reducedMotion);
  const [visibleDelta, setVisibleDelta] = useState<typeof delta>(null);

  useEffect(() => {
    if (!delta) return;
    setVisibleDelta(delta);
    const t = setTimeout(() => setVisibleDelta(null), DELTA_MS);
    return () => clearTimeout(t);
  }, [delta]);

  if (cash === null || bank === null) return null; // pas de valeur inventée avant la réponse du serveur

  return (
    <div className="hud-shadow flex flex-col items-end gap-1 text-right">
      {crew && (
        <div className="mb-1 flex items-center gap-2 font-display text-[13px] uppercase tracking-[0.18em] text-paper/80">
          <span className="rounded-data bg-crew px-1.5 py-px font-mono text-[11px] font-semibold tracking-normal text-ink-950">{crew.tag}</span>
          <span>{crew.name}</span>
        </div>
      )}

      <div className="relative flex items-baseline gap-3">
        <AnimatePresence>
          {visibleDelta && visibleDelta.field !== 'crew' && (
            <motion.span
              key={visibleDelta.at}
              initial={reduced ? { opacity: 0 } : { opacity: 0, x: 16 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.22, ease: [0.2, 0.8, 0.2, 1] }}
              className={`tabular font-mono text-lg font-semibold ${visibleDelta.amount >= 0 ? 'text-cash' : 'text-signal'}`}
            >
              {signedMoney(visibleDelta.amount)}
            </motion.span>
          )}
        </AnimatePresence>
        <span className="tabular font-display text-[34px] font-semibold leading-none tracking-tight text-paper">{money(cash)}</span>
      </div>

      <div className="flex items-baseline gap-2">
        <span className="font-display text-[11px] uppercase tracking-[0.22em] text-muted">Banque</span>
        <span className="tabular font-mono text-[15px] text-paper/90">{money(bank)}</span>
      </div>

      {crew && crewBank !== null && (
        <div className="flex items-baseline gap-2">
          {visibleDelta?.field === 'crew' && (
            <span className={`tabular font-mono text-[13px] font-semibold ${visibleDelta.amount >= 0 ? 'text-cash' : 'text-signal'}`}>{signedMoney(visibleDelta.amount)}</span>
          )}
          <span className="font-display text-[11px] uppercase tracking-[0.22em] text-crew">Crew</span>
          <span className="tabular font-mono text-[15px] text-paper/90">{money(crewBank)}</span>
        </div>
      )}
    </div>
  );
}
