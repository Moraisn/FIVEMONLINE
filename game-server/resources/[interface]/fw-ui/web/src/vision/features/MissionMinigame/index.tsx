// Mini-jeux des missions (D-124) : piratage (synchroniser le signal 3 fois, fenêtre qui rétrécit) et perçage
// (maintenir pour percer sans surchauffer). Résultat renvoyé au client Lua (fw-ui/client/minigame.lua).
// Le serveur ne fait pas confiance à ce résultat : il ne contrôle que la position et la durée de l'action.
import { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { useNuiEvent } from '@/hook';
import { fetchNui } from '@hooks/fetchNui';

type Kind = 'hack' | 'drill';
interface Open { kind: Kind; difficulty?: number }

export default function MissionMinigame() {
  const [game, setGame] = useState<Open | null>(null);
  useNuiEvent<Open | false>('fw:minigame:open', (d) => setGame(d ? d : null));
  const finish = useCallback((success: boolean) => { setGame(null); void fetchNui('fw:minigame:result', { success }); }, []);
  if (!game) return null;
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-ink-950/55 font-sans text-paper">
      <motion.div initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.2 }}
        className="w-[520px] rounded-card border border-white/10 bg-ink-900/95 p-6 shadow-2xl">
        {game.kind === 'hack' ? <Hack difficulty={game.difficulty ?? 1} onEnd={finish} /> : <Drill difficulty={game.difficulty ?? 1} onEnd={finish} />}
        <div className="mt-4 text-center text-[11px] text-muted">Échap : abandonner</div>
      </motion.div>
    </div>
  );
}

function useEscape(onEnd: (ok: boolean) => void) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onEnd(false); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onEnd]);
}

/** Piratage : un curseur balaie la barre ; ESPACE / clic pour le figer dans la fenêtre verte. 3 réussites, 3 erreurs max. */
function Hack({ difficulty, onEnd }: { difficulty: number; onEnd: (ok: boolean) => void }) {
  const [round, setRound] = useState(0);
  const [errors, setErrors] = useState(0);
  const [pos, setPos] = useState(0);
  const [flash, setFlash] = useState<'ok' | 'ko' | null>(null);
  const win = useRef({ start: 40, size: 18 });
  const dir = useRef(1);
  const speed = 0.9 + 0.35 * difficulty;
  useEscape(onEnd);

  const newWindow = useCallback((r: number) => {
    const size = Math.max(7, 18 - r * 4 - difficulty * 2);
    win.current = { start: 8 + Math.random() * (84 - size), size };
  }, [difficulty]);
  useEffect(() => { newWindow(0); }, [newWindow]);

  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    const loop = (t: number) => {
      const dt = Math.min(50, t - last); last = t;
      setPos((p) => {
        let n = p + dir.current * speed * (1 + round * 0.25) * dt / 16;
        if (n >= 100) { n = 100; dir.current = -1; } else if (n <= 0) { n = 0; dir.current = 1; }
        return n;
      });
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [round, speed]);

  const hit = useCallback(() => {
    const w = win.current;
    const ok = pos >= w.start && pos <= w.start + w.size;
    setFlash(ok ? 'ok' : 'ko');
    window.setTimeout(() => setFlash(null), 250);
    if (ok) {
      if (round + 1 >= 3) return onEnd(true);
      setRound(round + 1); newWindow(round + 1);
    } else if (errors + 1 >= 3) onEnd(false);
    else setErrors(errors + 1);
  }, [pos, round, errors, onEnd, newWindow]);

  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.code === 'Space' || e.key === 'Enter') { e.preventDefault(); hit(); } };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [hit]);

  return (
    <div onMouseDown={hit}>
      <div className="flex items-baseline justify-between">
        <div className="text-xs uppercase tracking-[0.18em] text-cash">Piratage</div>
        <div className="font-mono text-xs text-muted">Synchronisation {round}/3 · erreurs {errors}/3</div>
      </div>
      <h3 className="mt-1 font-display text-lg font-semibold">Calez le signal dans la fenêtre</h3>
      <div className={`relative mt-5 h-10 overflow-hidden rounded-[6px] border ${flash === 'ko' ? 'border-signal' : flash === 'ok' ? 'border-cash' : 'border-white/10'} bg-black/40`}>
        <div className="absolute inset-y-0 bg-cash/25 ring-1 ring-cash/70" style={{ left: `${win.current.start}%`, width: `${win.current.size}%` }} />
        {Array.from({ length: 24 }, (_, i) => <span key={i} className="absolute inset-y-3 w-px bg-white/10" style={{ left: `${(i + 1) * 4}%` }} />)}
        <div className="absolute inset-y-0 w-1 bg-paper shadow-[0_0_12px_rgba(255,255,255,.8)]" style={{ left: `calc(${pos}% - 2px)` }} />
      </div>
      <div className="mt-3 flex gap-1.5">{[0, 1, 2].map((i) => <span key={i} className={`h-1.5 flex-1 rounded-full ${i < round ? 'bg-cash' : 'bg-white/10'}`} />)}</div>
      <div className="mt-3 text-center text-xs text-muted">ESPACE ou clic au bon moment</div>
    </div>
  );
}

/** Perçage : maintenir ESPACE / clic fait avancer le foret et chauffer ; relâcher refroidit. 100 % de chaleur = foret cassé. */
function Drill({ difficulty, onEnd }: { difficulty: number; onEnd: (ok: boolean) => void }) {
  const [depth, setDepth] = useState(0);
  const [heat, setHeat] = useState(0);
  const holding = useRef(false);
  const done = useRef(false);
  useEscape(onEnd);

  useEffect(() => {
    const down = (e: KeyboardEvent) => { if (e.code === 'Space') { e.preventDefault(); holding.current = true; } };
    const up = (e: KeyboardEvent) => { if (e.code === 'Space') holding.current = false; };
    window.addEventListener('keydown', down); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); };
  }, []);

  useEffect(() => {
    const t = window.setInterval(() => {
      if (done.current) return;
      if (holding.current) {
        setDepth((d) => Math.min(100, d + 0.9));
        setHeat((h) => Math.min(100, h + 1.5 + difficulty * 0.45 + Math.random() * 0.8));
      } else setHeat((h) => Math.max(0, h - 2.2));
    }, 50);
    return () => window.clearInterval(t);
  }, [difficulty]);

  useEffect(() => {
    if (done.current) return;
    if (depth >= 100) { done.current = true; onEnd(true); }
    else if (heat >= 100) { done.current = true; onEnd(false); }
  }, [depth, heat, onEnd]);

  const hot = heat > 75;
  return (
    <div onMouseDown={() => { holding.current = true; }} onMouseUp={() => { holding.current = false; }} onMouseLeave={() => { holding.current = false; }}>
      <div className="flex items-baseline justify-between">
        <div className="text-xs uppercase tracking-[0.18em] text-cash">Perçage</div>
        <div className="font-mono text-xs text-muted">{Math.floor(depth)} %</div>
      </div>
      <h3 className="mt-1 font-display text-lg font-semibold">Percez la serrure sans faire chauffer le foret</h3>
      <div className="mt-5 space-y-3">
        <Bar label="Profondeur" value={depth} color="#3DFFB1" />
        <Bar label="Chaleur" value={heat} color={hot ? '#FF3D6E' : '#FFB23D'} pulse={hot} />
      </div>
      <div className="mt-4 text-center text-xs text-muted">Maintenez ESPACE (ou le clic), relâchez quand ça chauffe</div>
    </div>
  );
}

function Bar({ label, value, color, pulse }: { label: string; value: number; color: string; pulse?: boolean }) {
  return (
    <div>
      <div className="mb-1 flex justify-between text-[11px] text-muted"><span>{label}</span><span className="font-mono">{Math.floor(value)} %</span></div>
      <div className="h-3 overflow-hidden rounded-full bg-white/10">
        <div className={`h-full rounded-full ${pulse ? 'animate-pulse' : ''}`} style={{ width: `${value}%`, background: color, transition: 'width 50ms linear' }} />
      </div>
    </div>
  );
}
