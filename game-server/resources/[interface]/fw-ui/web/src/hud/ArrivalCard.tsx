import { AnimatePresence, motion } from 'framer-motion';
import { useUi } from '../lib/store';

// Carte d'arrivée affichée pendant la cinématique (fw-core/client/arrival.lua).
// Les libellés viennent du jeu (zone, rue, heure) ; l'interface n'invente rien.
export function ArrivalCard() {
  const arrival = useUi((s) => s.arrival);
  const reduced = useUi((s) => s.reducedMotion);
  const place = arrival ? [arrival.zone, arrival.street].filter(Boolean).join(' · ') : '';
  const ease = [0.2, 0.8, 0.2, 1] as const;

  return (
    <AnimatePresence>
      {arrival && (
        <motion.div
          key="arrival"
          className="absolute bottom-[9%] left-[4.5%] max-w-[46%]"
          initial={reduced ? { opacity: 0 } : { opacity: 0, x: -12 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, transition: { duration: 0.3, ease, delay: 0 } }}
          transition={{ duration: 0.42, ease, delay: reduced ? 0 : 0.9 }}
        >
          <div className="mb-3 flex items-center gap-3 font-mono text-[12px] uppercase tracking-[0.18em] text-signal">
            <motion.span
              className="block h-px bg-signal"
              initial={reduced ? false : { width: 0 }}
              animate={{ width: 36 }}
              transition={{ duration: 0.6, ease, delay: 1.1 }}
            />
            Arrivée à Los Santos
            {arrival.time && <span className="text-paper/60">{arrival.time}</span>}
          </div>
          {arrival.name && (
            <p className="font-display text-[64px] font-bold leading-[0.95] tracking-[-0.03em] text-paper [text-shadow:0_2px_24px_rgba(7,8,12,0.55)]">
              {arrival.name}
            </p>
          )}
          {place && <p className="mt-3 text-[20px] text-paper/80 [text-shadow:0_1px_12px_rgba(7,8,12,0.7)]">{place}</p>}
          <p className="mt-6 font-mono text-[11px] uppercase tracking-[0.16em] text-paper/45">Entrée · passer</p>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
