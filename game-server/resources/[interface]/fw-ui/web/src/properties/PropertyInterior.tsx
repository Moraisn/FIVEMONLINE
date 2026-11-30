// Panneau à la porte intérieure d'un bien (D-120) : sortir, coffre, tableau des braquages (planque),
// personnaliser (ouvre l'agence sur ce bien). Design « Nocturne ». Le serveur décide de tout.
import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { LuDoorOpen, LuPackage, LuClipboardList, LuPaintbrush, LuX, LuMonitor } from 'react-icons/lu';
import { useNuiEvent } from '@hooks/nuiEvent';
import { fetchNui } from '@hooks/fetchNui';
import { TYPE_COLOR, TYPE_LABEL, type PropertyType } from './types';

interface Info { ownedId: number; label: string; type: PropertyType; stash: boolean; heists: boolean; board?: string | null; catalogKey?: string }

export default function PropertyInterior() {
  const [info, setInfo] = useState<Info | null>(null);
  useNuiEvent<{ visible: boolean; info?: Info }>('fw:properties:interior', (m) => setInfo(m?.visible && m.info ? m.info : null));
  useEffect(() => {
    if (!info) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    window.addEventListener('keyup', onKey);
    return () => window.removeEventListener('keyup', onKey);
  });
  const close = () => { setInfo(null); void fetchNui('fw:properties:close', { screen: 'interior' }); };
  const action = (a: string) => { setInfo(null); void fetchNui('fw:properties:action', { action: a }); };
  if (!info) return null;
  const color = TYPE_COLOR[info.type] ?? '#F2F0EA';
  const items = [
    { id: 'exit', label: 'Sortir', hint: 'Retour devant la porte', icon: <LuDoorOpen size={20} />, show: true },
    { id: 'computer', label: info.board === 'arcade' ? 'Borne d’arcade' : 'Ordinateur', hint: 'Missions disponibles depuis ce bien', icon: <LuMonitor size={20} />, show: !!info.board },
    { id: 'stash', label: 'Coffre', hint: 'Déposer ou reprendre des objets', icon: <LuPackage size={20} />, show: info.stash },
    { id: 'board', label: 'Tableau des braquages', hint: 'Préparations et finales', icon: <LuClipboardList size={20} />, show: info.heists },
    { id: 'customize', label: 'Personnaliser', hint: 'Style d’intérieur, améliorations', icon: <LuPaintbrush size={20} />, show: true },
  ].filter((x) => x.show);
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-end bg-gradient-to-l from-ink-950/80 to-transparent pr-[6vw] font-sans text-paper">
      <motion.div initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.22, ease: [0.2, 0.8, 0.2, 1] }}
        className="w-[360px] overflow-hidden rounded-card border border-white/10 bg-ink-900/95 shadow-2xl">
        <div className="relative px-6 pb-5 pt-6" style={{ background: `linear-gradient(160deg, ${color}33, transparent 70%)` }}>
          <button onClick={close} className="absolute right-3 top-3 grid h-8 w-8 place-items-center rounded-full text-muted hover:bg-white/10 hover:text-paper" aria-label="Fermer"><LuX /></button>
          <span className="rounded-full px-2.5 py-0.5 text-xs font-medium text-ink-950" style={{ background: color }}>{TYPE_LABEL[info.type]}</span>
          <h2 className="mt-2 font-display text-xl font-semibold leading-tight">{info.label}</h2>
          <div className="mt-1 font-mono text-xs text-muted">Propriété n° {info.ownedId}</div>
        </div>
        <div className="flex flex-col gap-1.5 p-3">
          {items.map((it) => (
            <button key={it.id} onClick={() => action(it.id)}
              className="group flex items-center gap-4 rounded-card px-4 py-3 text-left transition hover:bg-white/[0.06]">
              <span className="grid h-10 w-10 place-items-center rounded-[8px] bg-white/[0.06] text-paper transition group-hover:bg-signal group-hover:text-ink-950">{it.icon}</span>
              <span>
                <span className="block font-medium">{it.label}</span>
                <span className="text-xs text-muted">{it.hint}</span>
              </span>
            </button>
          ))}
        </div>
      </motion.div>
    </div>
  );
}
