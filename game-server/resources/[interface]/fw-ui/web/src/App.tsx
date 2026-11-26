import { AnimatePresence, motion } from 'framer-motion';
import { useEffect } from 'react';
import { MoneyHud } from './hud/MoneyHud';
import { WantedStars } from './hud/WantedStars';
import { MockPanel } from './dev/MockPanel';
import { VisionScreens } from './vision/VisionScreens';
import { ArrivalCard } from './hud/ArrivalCard';
import { fetchNui, isNui } from './lib/nui';
import { useUi } from './lib/store';

const showMock = !isNui && (import.meta.env.DEV || new URLSearchParams(location.search).has('mock'));

export function App() {
  const hudVisible = useUi((s) => s.hudVisible);

  // Échap ferme toujours l'interface ayant le focus (DESIGN_SYSTEM : règle de focus).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') fetchNui('close', {});
    };
    window.addEventListener('keydown', onKey);
    fetchNui('ready', {});
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div className={`relative h-full w-full ${showMock ? 'dev-backdrop' : ''}`}>
      {/* Écrans plein cadre (hors zone sûre) ; rendus d'abord pour que les notifications restent au-dessus. */}
      <VisionScreens />
      {/* Zone sûre 16:9 centrée : le HUD reste lisible sur écran ultrawide. */}
      <div className="pointer-events-none absolute inset-y-0 left-1/2 aspect-video max-w-full -translate-x-1/2" style={{ height: '100%' }}>
        <AnimatePresence>
          {hudVisible && (
            <motion.div key="hud" className="absolute inset-0" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
              <div className="absolute right-[3%] top-[4%] flex flex-col items-end gap-2">
                <MoneyHud />
                <WantedStars />
              </div>
            </motion.div>
          )}
        </AnimatePresence>
        <ArrivalCard />
      </div>
      {showMock && <MockPanel />}
    </div>
  );
}
