import { AnimatePresence, motion } from 'framer-motion';
import { useUi } from '../lib/store';

// Étoiles de recherche (état serveur, D-107). Masquées à 0 ; gyrophare rouge/bleu sur les étoiles actives.
function Star({ active, index, reduced }: { active: boolean; index: number; reduced: boolean }) {
  return (
    <motion.svg
      viewBox="0 0 24 24"
      className="h-[22px] w-[22px]"
      initial={reduced ? false : { scale: 0.6, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      transition={{ delay: index * 0.04, duration: 0.22 }}
    >
      <path
        d="M12 2.5l2.9 6.1 6.6.8-4.9 4.6 1.3 6.6L12 17.3l-5.9 3.3 1.3-6.6-4.9-4.6 6.6-.8z"
        className={active ? (reduced ? 'fill-paper' : 'animate-[siren_0.9s_steps(1)_infinite] fill-paper') : 'fill-transparent'}
        stroke={active ? 'none' : 'rgba(242,240,234,0.35)'}
        strokeWidth={1.4}
        strokeLinejoin="round"
      />
    </motion.svg>
  );
}

export function WantedStars() {
  const level = useUi((s) => s.wanted);
  const reduced = useUi((s) => s.reducedMotion);
  return (
    <AnimatePresence>
      {level > 0 && (
        <motion.div
          key="wanted"
          className="flex gap-1 drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]"
          initial={{ opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.22 }}
          aria-label={`Niveau de recherche ${level} sur 5`}
        >
          {[0, 1, 2, 3, 4].map((i) => (
            <Star key={i} index={i} active={i < level} reduced={reduced} />
          ))}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
