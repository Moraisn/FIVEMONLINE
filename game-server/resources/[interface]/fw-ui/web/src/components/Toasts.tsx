import { AnimatePresence, motion } from 'framer-motion';
import { useEffect } from 'react';
import { dismissToast, TOAST_MS, useUi, type Toast } from '../lib/store';
import { describe } from '../lib/i18n';

const ACCENT: Record<string, string> = {
  money: 'bg-cash',
  crew: 'bg-crew',
  police: 'bg-police-red',
  heat: 'bg-heat',
};

function ToastCard({ toast, reduced }: { toast: Toast; reduced: boolean }) {
  const { title, body } = describe(toast.key, toast.data);
  useEffect(() => {
    const t = setTimeout(() => dismissToast(toast.id), TOAST_MS);
    return () => clearTimeout(t);
  }, [toast.id]);

  return (
    <motion.li
      layout={!reduced}
      initial={reduced ? { opacity: 0 } : { opacity: 0, x: -24, clipPath: 'inset(0 100% 0 0)' }}
      animate={{ opacity: 1, x: 0, clipPath: 'inset(0 0% 0 0)' }}
      exit={reduced ? { opacity: 0 } : { opacity: 0, x: -12, transition: { duration: 0.18 } }}
      transition={{ duration: 0.42, ease: [0.2, 0.8, 0.2, 1] }}
      className="glass relative w-[320px] overflow-hidden rounded-card pl-4 pr-4 py-3"
    >
      <span className={`absolute inset-y-0 left-0 w-[3px] ${ACCENT[toast.kind] ?? 'bg-signal'}`} />
      <p className="font-display text-[15px] font-semibold leading-tight text-paper">{title}</p>
      {body && <p className="mt-0.5 text-[13px] leading-snug text-paper/70">{body}</p>}
      <motion.span
        className={`absolute bottom-0 left-0 h-px ${ACCENT[toast.kind] ?? 'bg-signal'} opacity-60`}
        initial={{ width: '100%' }}
        animate={{ width: '0%' }}
        transition={{ duration: TOAST_MS / 1000, ease: 'linear' }}
      />
    </motion.li>
  );
}

export function Toasts() {
  const toasts = useUi((s) => s.toasts);
  const reduced = useUi((s) => s.reducedMotion);
  return (
    <ul className="flex flex-col gap-2" aria-live="polite">
      <AnimatePresence initial={false}>
        {toasts.map((t) => (
          <ToastCard key={t.id} toast={t} reduced={reduced} />
        ))}
      </AnimatePresence>
    </ul>
  );
}
