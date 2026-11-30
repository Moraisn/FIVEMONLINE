// Tableau de planification interactif (planque, D-124) — façon tableau de braquage du Online :
// tableau en liège, polaroïds (photos satellite du lieu de chaque mission), ficelles rouges repérage → préparations
// → finale, tampons « TERMINÉ », approche entourée au marqueur, dossier papier au clic, parts sur post-it.
// Navigation : souris (survol, clic, léger effet 3D) ou clavier (flèches, Entrée, Échap, Tab = braquage suivant).
// Le serveur décide de tout (heist.board / setup / approach / launch).
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { LuX, LuLock, LuMinus, LuPlus, LuCrosshair, LuTimer, LuUsers, LuSparkles } from 'react-icons/lu';
import '@fontsource/permanent-marker/400.css';
import '@fontsource/caveat/600.css';
import '@fontsource/caveat/700.css';
import { useNuiEvent } from '@hooks/nuiEvent';
import { fetchNui } from '@hooks/fetchNui';
import { rpc } from '@/features/serverGestion/fw/api';
import { getCdnUrl2 } from '@utils/misc';
import { playOnHoverSound, playOnClickSound, playOnSelectSound } from '@utils/playSound';
import { errorText, money, requestId } from './types';

type Approach = 'stealth' | 'subterfuge' | 'aggressive';
interface MissionCard { id: string; label: string; description: string; reward: number; minutes: number; steps: number; exists: boolean; hostile: boolean;
  position: { x: number; y: number } | null; objectives: string[] }
interface Prep extends MissionCard { required: boolean; approaches: Approach[]; bonus: string; bonusValue: number; note: string; done: boolean }
interface Heist {
  id: string; label: string; location: string; description: string; minPlayers: number; minLevel: number; setupCost: number; leaderMinCut: number;
  feesPercent: number; eliteMinutes: number; eliteBonus: number; cooldownSeconds: number; started: boolean; scoped: boolean; approach: Approach | null;
  target: { label: string; value: number } | null; targets: { label: string }[]; scope: (MissionCard & { done: boolean }) | null; preps: Prep[];
  approaches: { id: Approach; label: string; available: boolean; description: string; finale: MissionCard | null }[];
  remaining: string[]; modifiers: { enemyFactor: number; extraMinutes: number; wantedReduction: number; lootBonusPercent: number; armour: number };
}
interface Board { heists: Heist[]; level: number; bypass?: boolean; crew: { id: number; name: string; leader: boolean }[]; defaultCuts: Record<string, number> }

const MARKER = "'Permanent Marker', 'Ink Free', cursive";
const HAND = "'Caveat', 'Segoe Print', cursive";
const TYPE = "'JetBrains Mono', 'Courier New', monospace";
const APPROACH_COLOR: Record<Approach, string> = { stealth: '#2f6fd8', subterfuge: '#7a3fc4', aggressive: '#c4232f' };
const APPROACH_NOTE: Record<Approach, string> = { stealth: 'Discrète', subterfuge: 'Ruse', aggressive: 'Force' };
const BONUS_TEXT: Record<string, (v: number) => string> = {
  fewerEnemies: (v) => `−${v} % de gardes`, moreTime: (v) => `+${v} min`, lessWanted: (v) => `−${v} étoile`, moreLoot: (v) => `+${v} % de butin`, armour: (v) => `gilet ${v} %`,
};

// ── Photo satellite d'un lieu (tuiles de la carte GTA, zoom 5, même projection que l'agence) ──────────────────
const P = { centerX: 117.3, centerY: 172.8, scaleX: 0.02072, scaleY: 0.0205 };
function MapPhoto({ pos, seed }: { pos: { x: number; y: number } | null; seed: number }) {
  const W = 220, H = 160, K = 1.15;
  if (!pos) return <div className="h-full w-full bg-[#1f3a45]" />;
  const z = 5, n = 2 ** z;
  const px = (P.scaleX * pos.x + P.centerX) * n, py = (-P.scaleY * pos.y + P.centerY) * n;
  const tx = Math.floor(px / 256), ty = Math.floor(py / 256);
  const tiles: { x: number; y: number; left: number; top: number }[] = [];
  for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
    const x = tx + dx, y = ty + dy;
    if (x < 0 || y < 0 || x >= n || y >= n) continue;
    tiles.push({ x, y, left: (x * 256 - px) * K + W / 2, top: (y * 256 - py) * K + H / 2 });
  }
  return (
    <div className="relative h-full w-full overflow-hidden bg-[#1d3c4c]" style={{ filter: `sepia(.25) contrast(1.08) saturate(.85) hue-rotate(${(seed % 7) - 3}deg)` }}>
      {tiles.map((t) => <img key={`${t.x}-${t.y}`} src={getCdnUrl2(`assets/map/satelite/${z}/${t.x}/${t.y}.jpg`)} alt="" draggable={false}
        className="absolute max-w-none select-none" style={{ left: t.left, top: t.top, width: 256 * K, height: 256 * K }} />)}
      <svg className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2" width="44" height="44" viewBox="0 0 44 44">
        <circle cx="22" cy="22" r="15" fill="none" stroke="#e8262f" strokeWidth="3" strokeDasharray="70 30" strokeLinecap="round" transform="rotate(-30 22 22)" />
      </svg>
      <div className="pointer-events-none absolute inset-0" style={{ boxShadow: 'inset 0 0 30px rgba(0,0,0,.45)' }} />
    </div>
  );
}

const hash = (s: string) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
const tilt = (id: string, max = 4) => ((hash(id) % 1000) / 1000 - 0.5) * 2 * max;

// ── Éléments du tableau ──────────────────────────────────────────────────────────────────────────────────
function Pin({ color = '#d42a2a' }: { color?: string }) {
  return <span className="absolute -top-2.5 left-1/2 z-10 h-5 w-5 -translate-x-1/2 rounded-full" style={{ background: `radial-gradient(circle at 35% 30%, #fff8 0 2px, ${color} 4px, #000a 10px)`, boxShadow: '0 3px 4px rgba(0,0,0,.5)' }} />;
}

interface PolaroidProps { id: string; title: string; sub?: string; pos: { x: number; y: number } | null; done?: boolean; locked?: boolean; tag?: { text: string; color: string };
  focused: boolean; onFocus: () => void; onOpen: () => void; refFn: (el: HTMLDivElement | null) => void; width?: number }
function Polaroid({ id, title, sub, pos, done, locked, tag, focused, onFocus, onOpen, refFn, width = 200 }: PolaroidProps) {
  const r = tilt(id);
  return (
    <motion.div ref={refFn} onMouseEnter={() => { onFocus(); playOnHoverSound(); }} onClick={() => { playOnClickSound(); onOpen(); }}
      initial={{ opacity: 0, y: -20, rotate: r * 2 }} animate={{ opacity: 1, y: 0, rotate: focused ? 0 : r, scale: focused ? 1.07 : 1 }}
      transition={{ type: 'spring', stiffness: 260, damping: 22 }}
      className="relative cursor-pointer select-none bg-[#f4f1ea] p-2.5 pb-1" style={{ width, zIndex: focused ? 20 : 1,
        boxShadow: focused ? '0 22px 40px -10px rgba(0,0,0,.7), 0 0 0 3px rgba(232,38,47,.0)' : '0 8px 16px -6px rgba(0,0,0,.6)' }}>
      <Pin />
      <div className="relative overflow-hidden" style={{ height: width * 0.72 }}>
        <div className={locked ? 'h-full w-full grayscale brightness-75' : 'h-full w-full'}><MapPhoto pos={pos} seed={hash(id)} /></div>
        {tag && <span className="absolute left-0 top-2 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider text-white shadow" style={{ background: tag.color, fontFamily: TYPE }}>{tag.text}</span>}
        {done && (
          <motion.div initial={{ scale: 2.2, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', stiffness: 300, damping: 18 }}
            className="absolute inset-0 grid place-items-center">
            <span className="-rotate-12 border-[3px] border-[#d0242c] px-3 py-0.5 text-2xl tracking-widest text-[#d0242c]" style={{ fontFamily: MARKER, background: 'rgba(244,241,234,.55)' }}>TERMINÉ</span>
          </motion.div>
        )}
        {locked && <div className="absolute inset-x-[-10%] top-1/2 -translate-y-1/2 -rotate-6 bg-[#e8c53a] py-1 text-center text-xs font-bold uppercase tracking-[0.3em] text-ink-950 shadow" style={{ fontFamily: TYPE }}>verrouillé</div>}
      </div>
      <div className="px-1 pb-1.5 pt-1.5 text-center leading-[1.05] text-[#1b1b1b]" style={{ fontFamily: HAND, fontSize: 22, fontWeight: 700 }}>{title}</div>
      {sub && <div className="-mt-1 pb-1 text-center text-[15px] text-[#555]" style={{ fontFamily: HAND, fontWeight: 600 }}>{sub}</div>}
      {focused && <svg className="pointer-events-none absolute -inset-4" viewBox="0 0 100 100" preserveAspectRatio="none" style={{ width: 'calc(100% + 2rem)', height: 'calc(100% + 2rem)' }}>
        <ellipse className="fw-draw" pathLength={1} cx="50" cy="50" rx="48" ry="47" fill="none" stroke="#e8262f" vectorEffect="non-scaling-stroke" style={{ strokeWidth: 3, animationDuration: '.35s' }} />
      </svg>}
    </motion.div>
  );
}

function Note({ children, color = '#ffe46b', rotate = 0, className = '' }: { children: React.ReactNode; color?: string; rotate?: number; className?: string }) {
  return (
    <div className={`relative px-4 pb-3 pt-4 text-[#222] shadow-[0_10px_18px_-8px_rgba(0,0,0,.6)] ${className}`} style={{ background: color, transform: `rotate(${rotate}deg)`, fontFamily: HAND }}>
      <span className="absolute -top-2 left-1/2 h-5 w-16 -translate-x-1/2 rotate-2 bg-white/50" />
      {children}
    </div>
  );
}

// ── Données d'aperçu (navigateur) ────────────────────────────────────────────────────────────────────────
const mc = (id: string, label: string, pos: { x: number; y: number }, hostile = false, objectives: string[] = []): MissionCard =>
  ({ id, label, description: '', reward: 6000, minutes: 20, steps: objectives.length || 4, exists: true, hostile, position: pos, objectives });
const MOCK: Board = {
  level: 100, crew: [{ id: 1, name: 'Moraisn Goat', leader: true }, { id: 2, name: 'Sam Reyes', leader: false }, { id: 3, name: 'Lina Costa', leader: false }],
  defaultCuts: { 1: 40, 2: 30, 3: 30 },
  heists: [
    { id: 'grand-chelem', label: 'Opération Grand Chelem', location: 'Casino de Vinewood', minPlayers: 2, minLevel: 15, setupCost: 50_000, leaderMinCut: 15, feesPercent: 10, eliteMinutes: 25, eliteBonus: 25_000,
      description: 'Le casino de Vinewood dort sur une chambre forte que personne n’a jamais touchée.', cooldownSeconds: 0, started: true, scoped: true, approach: 'stealth',
      target: { label: 'Diamants', value: 800_000 }, targets: [{ label: 'Liquide' }, { label: 'Or' }, { label: 'Art' }, { label: 'Diamants' }],
      scope: { ...mc('gc-reperage', 'Repérage du casino', { x: 925, y: 46 }, false, ['Entrez dans le casino', 'Photographiez la caisse', 'Photographiez l’accès du personnel', 'Ressortez', 'Photographiez la rampe']), done: true },
      preps: [
        { ...mc('gc-badges', 'Cartes d’accès', { x: 1021, y: -3108 }, true, ['Rendez-vous au dépôt', 'Neutralisez les agents', 'Copiez les cartes', 'Rapportez les cartes']), required: true, approaches: [], bonus: 'none', bonusValue: 0, note: 'Sans cartes, aucune porte ne s’ouvre.', done: true },
        { ...mc('gc-fuite', 'Véhicules de fuite', { x: 723, y: -932 }), required: true, approaches: [], bonus: 'none', bonusValue: 0, note: 'Des voitures propres.', done: false },
        { ...mc('gc-perceuse', 'Perceuse à plasma', { x: 1150, y: -640 }, true), required: true, approaches: ['stealth'], bonus: 'none', bonusValue: 0, note: 'Ouvre le coffre en silence.', done: false },
        { ...mc('gc-brouilleur', 'Brouilleur de caméras', { x: 686, y: 577 }), required: false, approaches: [], bonus: 'fewerEnemies', bonusValue: 35, note: 'Moins de gardes.', done: true },
        { ...mc('gc-sacs', 'Sacs renforcés', { x: -70, y: -1760 }), required: false, approaches: [], bonus: 'moreLoot', bonusValue: 25, note: 'Plus de butin.', done: false },
        { ...mc('gc-pot-de-vin', 'Pot-de-vin', { x: -1600, y: -1060 }), required: false, approaches: [], bonus: 'lessWanted', bonusValue: 1, note: 'La police arrive moins vite.', done: false },
      ],
      approaches: [
        { id: 'stealth', label: 'Discrète', available: true, description: 'Par le parking de livraison, pirater, percer, ne laisser aucune trace.', finale: mc('gc-finale-discrete', 'La chambre forte', { x: 923, y: -2 }, true, ['Rampe de livraison', 'Piratez la porte', 'Hall de la chambre forte', 'Ronde de gardes', 'Percez la porte', 'Remplissez les sacs', 'Sortez', 'Semez la police']) },
        { id: 'subterfuge', label: 'Ruse', available: true, description: 'Par la grande porte en techniciens.', finale: mc('gc-finale-ruse', 'La chambre forte', { x: 925, y: 46 }) },
        { id: 'aggressive', label: 'Force', available: true, description: 'On défonce le quai de chargement.', finale: mc('gc-finale-force', 'La chambre forte', { x: 923, y: -2 }, true) },
      ],
      remaining: ['gc-fuite', 'gc-perceuse'], modifiers: { enemyFactor: 0.65, extraMinutes: 0, wantedReduction: 0, lootBonusPercent: 0, armour: 0 } },
    { id: 'fleeca-route68', label: 'Le casse de la Route 68', location: 'Fleeca de Harmony', minPlayers: 1, minLevel: 5, setupCost: 10_000, leaderMinCut: 15, feesPercent: 5, eliteMinutes: 15, eliteBonus: 5000,
      description: 'Une petite agence au milieu du désert.', cooldownSeconds: 0, started: false, scoped: false, approach: null, target: null, targets: [{ label: 'Liquide' }, { label: 'Bons du Trésor' }],
      scope: { ...mc('r68-reperage', 'Repérage', { x: 1175, y: 2706 }), done: false }, preps: [], approaches: [], remaining: [],
      modifiers: { enemyFactor: 1, extraMinutes: 0, wantedReduction: 0, lootBonusPercent: 0, armour: 0 } },
  ],
};

// ── Tableau ──────────────────────────────────────────────────────────────────────────────────────────────
type Item = { key: string; kind: 'scope' | 'prep' | 'approach' | 'finale'; id: string };

export default function HeistBoard() {
  const [visible, setVisible] = useState(false);
  const [board, setBoard] = useState<Board | null>(null);
  const [sel, setSel] = useState(0);
  const [focus, setFocus] = useState<string | null>(null);
  const [dossier, setDossier] = useState<Item | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [cuts, setCuts] = useState<Record<string, number>>({});
  const [tiltXY, setTilt] = useState({ x: 0, y: 0 });
  const boardRef = useRef<HTMLDivElement | null>(null);
  const refs = useRef(new Map<string, HTMLDivElement>());
  const [strings, setStrings] = useState<{ x1: number; y1: number; x2: number; y2: number; key: string }[]>([]);

  const load = useCallback(async () => {
    const r = await rpc<Board>('heist.board', {}, MOCK);
    if (r.ok) { setBoard(r.data); setCuts(r.data.defaultCuts); } else setNotice({ ok: false, text: errorText(String(r.data)) });
  }, []);
  useNuiEvent<{ visible: boolean }>('fw:properties:board', (m) => {
    setVisible(!!m?.visible);
    if (m?.visible) { setNotice(null); setDossier(null); setFocus(null); void load(); }
  });
  const close = useCallback(() => { setVisible(false); void fetchNui('fw:properties:close', { screen: 'board' }); }, []);

  const h = board?.heists[sel] ?? null;
  const items: Item[] = useMemo(() => {
    if (!h || !h.started) return [];
    const out: Item[] = [];
    if (h.scope) out.push({ key: `s:${h.scope.id}`, kind: 'scope', id: h.scope.id });
    for (const a of h.approaches) if (a.available) out.push({ key: `a:${a.id}`, kind: 'approach', id: a.id });
    for (const p of h.preps.filter((x) => x.approaches.length === 0 || !h.approach || x.approaches.includes(h.approach))) out.push({ key: `p:${p.id}`, kind: 'prep', id: p.id });
    out.push({ key: 'f', kind: 'finale', id: 'finale' });
    return out;
  }, [h]);

  const act = async (name: string, payload: Record<string, unknown>, okText?: string, closeAfter = false) => {
    if (busy) return;
    setBusy(true);
    const r = await rpc(name, payload, {});
    setBusy(false);
    if (!r.ok) { setNotice({ ok: false, text: errorText(String(r.data)) }); return; }
    playOnSelectSound();
    if (closeAfter) return close();
    if (okText) setNotice({ ok: true, text: okText });
    void load();
  };

  // Clavier : flèches = déplacer le focus, Entrée = ouvrir / choisir, Échap = fermer le dossier puis le tableau, Tab = braquage suivant.
  useEffect(() => {
    if (!visible) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); if (dossier) setDossier(null); else close(); return; }
      if (e.key === 'Tab' && board) { e.preventDefault(); setSel((s) => (s + (e.shiftKey ? -1 : 1) + board.heists.length) % board.heists.length); setDossier(null); setFocus(null); playOnHoverSound(); return; }
      if (dossier || items.length === 0) return;
      const i = Math.max(0, items.findIndex((x) => x.key === focus));
      if (['ArrowRight', 'ArrowDown'].includes(e.key)) { e.preventDefault(); setFocus(items[(i + (focus ? 1 : 0)) % items.length].key); playOnHoverSound(); }
      if (['ArrowLeft', 'ArrowUp'].includes(e.key)) { e.preventDefault(); setFocus(items[(i - 1 + items.length) % items.length].key); playOnHoverSound(); }
      if (e.key === 'Enter' && focus) { const it = items.find((x) => x.key === focus); if (it) openItem(it); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const openItem = (it: Item) => {
    if (!h) return;
    playOnClickSound();
    if (it.kind === 'approach') {
      const a = h.approaches.find((x) => x.id === it.id);
      if (a && h.scoped && h.approach !== a.id) void act('heist.approach', { heistId: h.id, approach: a.id });
      return;
    }
    setDossier(it);
  };

  // Ficelles rouges : repérage → préparations obligatoires → finale (recalculées après mise en page).
  useLayoutEffect(() => {
    if (!visible || !h || !boardRef.current) { setStrings([]); return; }
    const calc = () => {
      const b = boardRef.current!.getBoundingClientRect();
      const top = (k: string) => { const el = refs.current.get(k); if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left - b.left + r.width / 2, y: r.top - b.top + 4 }; };
      const lines: { x1: number; y1: number; x2: number; y2: number; key: string }[] = [];
      const scope = h.scope ? top(`s:${h.scope.id}`) : null;
      const fin = top('f');
      const req = h.preps.filter((p) => p.required && (p.approaches.length === 0 || !h.approach || p.approaches.includes(h.approach)));
      for (const p of req) {
        const t = top(`p:${p.id}`);
        if (!t) continue;
        if (scope) lines.push({ x1: scope.x, y1: scope.y, x2: t.x, y2: t.y, key: `s-${p.id}` });
        if (fin) lines.push({ x1: t.x, y1: t.y, x2: fin.x, y2: fin.y, key: `${p.id}-f` });
      }
      if (scope && fin && req.length === 0) lines.push({ x1: scope.x, y1: scope.y, x2: fin.x, y2: fin.y, key: 's-f' });
      setStrings(lines);
    };
    const t = window.setTimeout(calc, 450); // après l'animation d'apparition
    window.addEventListener('resize', calc);
    return () => { window.clearTimeout(t); window.removeEventListener('resize', calc); };
  }, [visible, h, board]);

  if (!visible) return null;
  const leader = board?.crew.find((c) => c.leader);
  const cutSum = Object.values(cuts).reduce((a, b) => a + b, 0);
  const cutsValid = !!h && !!leader && cutSum === 100 && (cuts[leader.id] ?? 0) >= h.leaderMinCut;
  const approach = h?.approaches.find((a) => a.id === h.approach) ?? null;
  const ready = !!h && h.started && h.scoped && !!approach && h.remaining.length === 0 && h.cooldownSeconds === 0;
  const enoughPlayers = (board?.crew.length ?? 1) >= (h?.minPlayers ?? 1);
  const setRef = (k: string) => (el: HTMLDivElement | null) => { if (el) refs.current.set(k, el); else refs.current.delete(k); };
  const reqPreps = h ? h.preps.filter((p) => p.required && (p.approaches.length === 0 || !h.approach || p.approaches.includes(h.approach))) : [];
  const optPreps = h ? h.preps.filter((p) => !p.required && (p.approaches.length === 0 || !h.approach || p.approaches.includes(h.approach))) : [];

  return (
    <div className="fixed inset-0 z-40 grid place-items-center overflow-hidden font-sans" style={{ background: 'radial-gradient(ellipse at center, #2a2520 0%, #0d0b09 75%)' }}
      onMouseMove={(e) => setTilt({ x: (e.clientX / window.innerWidth - 0.5) * 2, y: (e.clientY / window.innerHeight - 0.5) * 2 })}>
      <style>{'.fw-draw{stroke-dasharray:1;stroke-dashoffset:1;animation:fwDraw .5s ease-out forwards}@keyframes fwDraw{to{stroke-dashoffset:0}}'}</style>
      {/* Onglets des braquages (chemises cartonnées) */}
      <div className="absolute left-1/2 top-[2.2vh] z-30 flex -translate-x-1/2 gap-1.5">
        {(board?.heists ?? []).map((x, i) => (
          <button key={x.id} onClick={() => { setSel(i); setDossier(null); setFocus(null); playOnHoverSound(); }}
            className={`rounded-t-[10px] px-5 pb-2 pt-2.5 text-[15px] shadow transition ${i === sel ? 'translate-y-0 bg-[#e4cc95] text-[#2a1d0c]' : 'translate-y-1.5 bg-[#b79d68] text-[#3a2a12] hover:translate-y-0.5'}`}
            style={{ fontFamily: MARKER }}>{x.label}</button>
        ))}
      </div>
      <button onClick={close} className="absolute right-5 top-5 z-30 grid h-11 w-11 place-items-center rounded-full bg-black/40 text-white/70 hover:text-white" aria-label="Fermer"><LuX size={22} /></button>

      <div style={{ perspective: 1800 }}>
        <motion.div ref={boardRef} key={h?.id ?? 'none'} initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1, rotateY: tiltXY.x * 2.2, rotateX: -tiltXY.y * 1.6 }}
          transition={{ type: 'spring', stiffness: 80, damping: 20 }}
          className="relative h-[86vh] w-[92vw] max-w-[1750px] overflow-hidden rounded-[6px]"
          style={{
            border: '18px solid #3b2a1a', boxShadow: '0 40px 80px -20px #000, inset 0 0 60px rgba(0,0,0,.55)',
            background: 'radial-gradient(circle at 20% 30%, rgba(255,255,255,.05) 0 1px, transparent 2px) 0 0/9px 9px, radial-gradient(circle at 70% 60%, rgba(0,0,0,.14) 0 1.5px, transparent 2.5px) 0 0/13px 13px, radial-gradient(circle at 40% 80%, rgba(90,50,20,.35) 0 1px, transparent 2px) 0 0/7px 7px, linear-gradient(135deg, #a8743f, #8d5d31 45%, #9b6a3a)',
          }}>
          {!h ? <div className="grid h-full place-items-center text-2xl text-[#2a1d0c]" style={{ fontFamily: MARKER }}>Aucun braquage au tableau</div> : (
            <>
              {/* Ficelles */}
              <svg className="pointer-events-none absolute inset-0 z-[5] h-full w-full">
                {strings.map((s) => {
                  const mx = (s.x1 + s.x2) / 2, my = Math.max(s.y1, s.y2) + 30;
                  return <path key={s.key} className="fw-draw" pathLength={1} d={`M ${s.x1} ${s.y1} Q ${mx} ${my} ${s.x2} ${s.y2}`} fill="none" stroke="#c41d24" strokeWidth="2.2"
                    style={{ filter: 'drop-shadow(0 2px 1px rgba(0,0,0,.45))', animationDuration: '.6s' }} />;
                })}
              </svg>

              {/* En-tête : titre papier + cible */}
              <div className="absolute left-[3%] top-[5%] z-10 w-[40%]">
                <div className="relative -rotate-1 bg-[#f7f3e8] px-6 py-4 shadow-[0_12px_24px_-10px_rgba(0,0,0,.7)]">
                  <span className="absolute -top-2 left-8 h-5 w-20 -rotate-3 bg-[#e9e2c8]/80" />
                  <div className="text-[13px] uppercase tracking-[0.3em] text-[#8a1c1c]" style={{ fontFamily: TYPE }}>Confidentiel · {h.location}</div>
                  <div className="mt-1 text-[38px] leading-none text-[#151515]" style={{ fontFamily: MARKER }}>{h.label}</div>
                  <p className="mt-2 text-[19px] leading-tight text-[#333]" style={{ fontFamily: HAND, fontWeight: 600 }}>{h.description}</p>
                </div>
              </div>
              <div className="absolute left-[46%] top-[6%] z-10">
                <Note rotate={3} color={h.target ? '#9ef0b8' : '#ffe46b'} className="w-[250px]">
                  <div className="text-[15px] uppercase tracking-widest text-[#444]" style={{ fontFamily: TYPE }}>Cible principale</div>
                  <div className="text-[30px] font-bold leading-tight">{h.target ? h.target.label : '???'}</div>
                  <div className="text-[22px]">{h.target ? money(h.target.value) : `Repérage requis — ${h.targets.map((t) => t.label).join(', ')}`}</div>
                </Note>
              </div>
              <div className="absolute right-[3%] top-[5%] z-10 flex flex-col items-end gap-3">
                <Note rotate={-2} color="#fff" className="w-[230px] text-[19px]">
                  <div><LuUsers className="mr-1 inline" />{h.minPlayers} joueur{h.minPlayers > 1 ? 's' : ''} min. · niveau {h.minLevel}</div>
                  {h.eliteMinutes > 0 && <div>Élite : &lt; {h.eliteMinutes} min → +{money(h.eliteBonus)}</div>}
                  <div>Frais : {h.feesPercent} %</div>
                </Note>
              </div>

              {/* Planification non lancée : enveloppe */}
              {!h.started && (
                <div className="absolute inset-0 z-20 grid place-items-center bg-black/25">
                  <motion.div initial={{ y: 30, opacity: 0, rotate: -4 }} animate={{ y: 0, opacity: 1, rotate: -2 }}
                    className="relative w-[520px] bg-[#d9bd84] p-8 text-center shadow-[0_30px_60px_-20px_#000]" style={{ clipPath: 'polygon(0 0, 100% 0, 100% 100%, 0 100%)' }}>
                    <div className="absolute inset-x-0 top-0 h-24" style={{ background: 'linear-gradient(160deg, transparent 49.5%, #c9a96a 50%)' }} />
                    <div className="relative mt-10 text-[13px] uppercase tracking-[0.4em] text-[#7a1616]" style={{ fontFamily: TYPE }}>Dossier confidentiel</div>
                    <div className="relative mt-2 text-[34px] leading-none text-[#1a120a]" style={{ fontFamily: MARKER }}>{h.label}</div>
                    <p className="relative mt-3 text-[20px] text-[#2b1d0e]" style={{ fontFamily: HAND, fontWeight: 600 }}>Contacts, plans, matériel de base. Il faut payer pour lancer la planification.</p>
                    {h.cooldownSeconds > 0 ? (
                      <div className="relative mt-5 text-[22px] text-[#7a1616]" style={{ fontFamily: MARKER }}>Les contacts font profil bas : {Math.ceil(h.cooldownSeconds / 60)} min</div>
                    ) : (
                      <button disabled={busy || (board?.level ?? 0) < h.minLevel} onClick={() => act('heist.setup', { heistId: h.id, requestId: requestId() }, 'Planification lancée. Commencez par le repérage.')}
                        className="relative mt-6 inline-block -rotate-2 border-[3px] border-[#a01b1b] px-6 py-2 text-[24px] text-[#a01b1b] transition hover:scale-105 hover:bg-[#a01b1b] hover:text-[#f3e3c0] disabled:opacity-40"
                        style={{ fontFamily: MARKER }}>
                        {(board?.level ?? 0) < h.minLevel ? `Niveau ${h.minLevel} requis` : `Ouvrir le dossier — ${money(h.setupCost)}`}
                      </button>
                    )}
                  </motion.div>
                </div>
              )}

              {h.started && (
                <>
                  {/* Colonne gauche : repérage + approches */}
                  <div className="absolute left-[3%] top-[27%] z-10 flex flex-col items-start gap-4">
                    <ColumnTitle text="Repérage" />
                    {h.scope ? (
                      <Polaroid id={h.scope.id} title={h.scope.label} sub={h.scope.done ? 'cible identifiée' : 'à faire en premier'} pos={h.scope.position} done={h.scope.done}
                        focused={focus === `s:${h.scope.id}`} onFocus={() => setFocus(`s:${h.scope!.id}`)} onOpen={() => openItem({ key: `s:${h.scope!.id}`, kind: 'scope', id: h.scope!.id })}
                        refFn={setRef(`s:${h.scope.id}`)} width={180} />
                    ) : <Note rotate={-3} className="w-[200px] text-[22px]">Pas de repérage : les plans sont déjà là.</Note>}
                    <ColumnTitle text="Approche" />
                    <div className="flex gap-2">
                      {h.approaches.filter((a) => a.available).map((a) => {
                        const on = h.approach === a.id;
                        const f = focus === `a:${a.id}`;
                        return (
                          <motion.div key={a.id} ref={setRef(`a:${a.id}`)} onMouseEnter={() => { setFocus(`a:${a.id}`); playOnHoverSound(); }}
                            onClick={() => openItem({ key: `a:${a.id}`, kind: 'approach', id: a.id })}
                            animate={{ rotate: tilt(a.id, 3), scale: f ? 1.08 : 1, y: f ? -4 : 0 }}
                            className={`relative w-[104px] cursor-pointer bg-[#fbfaf5] px-2 pb-2 pt-3 text-center shadow-[0_10px_16px_-8px_rgba(0,0,0,.7)] ${!h.scoped ? 'opacity-60' : ''}`}>
                            <Pin color={APPROACH_COLOR[a.id]} />
                            <div className="text-[24px] leading-none" style={{ fontFamily: MARKER, color: APPROACH_COLOR[a.id] }}>{APPROACH_NOTE[a.id]}</div>
                            <div className="mt-1 text-[14px] leading-[1.05] text-[#444]" style={{ fontFamily: HAND, fontWeight: 600 }}>{a.description}</div>
                            {on && <svg className="pointer-events-none absolute -inset-3" viewBox="0 0 100 100" preserveAspectRatio="none" style={{ width: 'calc(100% + 1.5rem)', height: 'calc(100% + 1.5rem)' }}>
                              <path className="fw-draw" pathLength={1} d="M50 3 C 85 2, 99 25, 97 52 C 95 85, 70 98, 45 97 C 15 96, 2 75, 4 45 C 6 18, 28 5, 58 6" fill="none" stroke="#d8222a" strokeWidth="3" vectorEffect="non-scaling-stroke" style={{ animationDuration: '.5s' }} />
                            </svg>}
                            {!h.scoped && <LuLock className="absolute right-1 top-1 text-[#777]" size={12} />}
                          </motion.div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Centre : préparations */}
                  <div className="absolute left-[27%] top-[30%] z-10 w-[46%]">
                    <ColumnTitle text={approach ? `Préparations — ${approach.label}` : 'Préparations'} />
                    <div className="mt-5 flex flex-wrap gap-x-5 gap-y-7">
                      {reqPreps.map((p) => (
                        <Polaroid key={p.id} id={p.id} title={p.label} sub={p.approaches.length ? APPROACH_NOTE[p.approaches[0]] : undefined} pos={p.position} done={p.done} locked={!h.scoped}
                          tag={{ text: 'obligatoire', color: '#b3242a' }} focused={focus === `p:${p.id}`} onFocus={() => setFocus(`p:${p.id}`)}
                          onOpen={() => openItem({ key: `p:${p.id}`, kind: 'prep', id: p.id })} refFn={setRef(`p:${p.id}`)} width={176} />
                      ))}
                    </div>
                    {optPreps.length > 0 && <div className="mt-7 flex flex-wrap gap-x-5 gap-y-7">
                      {optPreps.map((p) => (
                        <Polaroid key={p.id} id={p.id} title={p.label} sub={BONUS_TEXT[p.bonus]?.(p.bonusValue)} pos={p.position} done={p.done} locked={!h.scoped}
                          tag={{ text: 'bonus', color: '#c78a12' }} focused={focus === `p:${p.id}`} onFocus={() => setFocus(`p:${p.id}`)}
                          onOpen={() => openItem({ key: `p:${p.id}`, kind: 'prep', id: p.id })} refFn={setRef(`p:${p.id}`)} width={150} />
                      ))}
                    </div>}
                    {!approach && h.scoped && <Note rotate={-2} className="mt-6 w-[300px] text-[22px]">Choisis une approche : chacune a ses propres préparations.</Note>}
                  </div>

                  {/* Droite : finale et parts */}
                  <div className="absolute right-[3%] top-[21%] z-10 flex w-[22%] flex-col items-center gap-3">
                    <ColumnTitle text="Finale" />
                    <Polaroid id={`finale-${h.id}`} title={approach?.finale?.label ?? 'Finale'} sub={approach ? `approche ${approach.label.toLowerCase()}` : 'approche à choisir'}
                      pos={approach?.finale?.position ?? h.scope?.position ?? null} locked={!ready}
                      focused={focus === 'f'} onFocus={() => setFocus('f')} onOpen={() => openItem({ key: 'f', kind: 'finale', id: 'finale' })} refFn={setRef('f')} width={190} />
                    <Note rotate={2} color="#ffe46b" className="w-full">
                      <div className="text-[15px] uppercase tracking-widest text-[#555]" style={{ fontFamily: TYPE }}>Les parts</div>
                      {(board?.crew ?? []).map((c) => (
                        <div key={c.id} className="flex items-center gap-1 text-[21px] leading-tight">
                          <span className="min-w-0 flex-1 truncate">{c.name.split(' ')[0]}{c.leader && ' ★'}</span>
                          <button onClick={() => setCuts((x) => ({ ...x, [c.id]: Math.max(0, (x[c.id] ?? 0) - 5) }))} className="grid h-6 w-6 place-items-center rounded-full hover:bg-black/10"><LuMinus size={13} /></button>
                          <span className="w-12 text-center font-bold">{cuts[c.id] ?? 0} %</span>
                          <button onClick={() => setCuts((x) => ({ ...x, [c.id]: Math.min(100, (x[c.id] ?? 0) + 5) }))} className="grid h-6 w-6 place-items-center rounded-full hover:bg-black/10"><LuPlus size={13} /></button>
                        </div>
                      ))}
                      <div className={`mt-1 text-right text-[17px] ${cutsValid ? 'text-[#555]' : 'text-[#b3242a]'}`}>total {cutSum} %{leader && (cuts[leader.id] ?? 0) < h.leaderMinCut ? ` · meneur ${h.leaderMinCut} % min.` : ''}</div>
                    </Note>
                    <Mods m={h.modifiers} />
                    <button disabled={busy || !ready || !cutsValid || !enoughPlayers}
                      onClick={() => approach?.finale && act('heist.launch', { heistId: h.id, missionId: approach.finale.id, cuts }, undefined, true)}
                      className="-rotate-2 border-[4px] border-[#a01b1b] bg-[#f3ead2]/90 px-6 py-2 text-[26px] text-[#a01b1b] shadow-[0_10px_20px_-8px_#000] transition hover:scale-105 hover:bg-[#a01b1b] hover:text-[#f3e3c0] disabled:opacity-45 disabled:hover:scale-100 disabled:hover:bg-[#f3ead2]/90 disabled:hover:text-[#a01b1b]"
                      style={{ fontFamily: MARKER }}>
                      {ready ? (enoughPlayers ? 'Lancer la finale' : `${h.minPlayers} joueurs requis`) : !h.scoped ? 'Repérage à faire' : !approach ? 'Approche à choisir' : h.cooldownSeconds > 0 ? 'En recharge' : `${h.remaining.length} prépa. restante${h.remaining.length > 1 ? 's' : ''}`}
                    </button>
                  </div>

                </>
              )}

              {board?.bypass && <div className="absolute bottom-[8%] right-[30%] z-20 -rotate-12 border-[4px] border-[#1d5fd0] px-4 py-1 text-[28px] text-[#1d5fd0] opacity-80" style={{ fontFamily: MARKER }}>MODE TEST</div>}
              {/* Aide de navigation */}
              <div className="absolute bottom-3 left-1/2 z-10 -translate-x-1/2 rounded bg-black/55 px-4 py-1.5 text-[12px] text-white/75" style={{ fontFamily: TYPE }}>
                ←→ naviguer · Entrée ouvrir · Tab braquage suivant · Échap fermer
              </div>
              {notice && <div className={`absolute bottom-12 left-1/2 z-30 -translate-x-1/2 -rotate-1 px-4 py-2 text-[20px] shadow ${notice.ok ? 'bg-[#9ef0b8]' : 'bg-[#ffb3b3]'}`} style={{ fontFamily: HAND, fontWeight: 700 }}>{notice.text}</div>}

              {/* Dossier */}
              <AnimatePresence>
                {dossier && h && <Dossier key={dossier.key} h={h} item={dossier} busy={busy} onClose={() => setDossier(null)}
                  onLaunch={(missionId) => act('heist.launch', missionId === approach?.finale?.id ? { heistId: h.id, missionId, cuts } : { heistId: h.id, missionId }, undefined, true)}
                  ready={ready && cutsValid && enoughPlayers} />}
              </AnimatePresence>
            </>
          )}
        </motion.div>
      </div>
    </div>
  );
}

function ColumnTitle({ text }: { text: string }) {
  return <div className="relative inline-block -rotate-1 bg-[#151515] px-3 py-0.5 text-[20px] uppercase tracking-wider text-[#f3ead2] shadow" style={{ fontFamily: MARKER }}>{text}</div>;
}

function Mods({ m }: { m: Heist['modifiers'] }) {
  const items = [
    m.enemyFactor < 1 && `−${Math.round((1 - m.enemyFactor) * 100)} % de gardes`, m.extraMinutes > 0 && `+${m.extraMinutes} min`,
    m.wantedReduction > 0 && `−${m.wantedReduction} étoile`, m.lootBonusPercent > 0 && `+${m.lootBonusPercent} % de butin`, m.armour > 0 && `gilet ${m.armour} %`,
  ].filter(Boolean) as string[];
  if (items.length === 0) return null;
  return (
    <div className="w-full">
      <Note rotate={-2} color="#b9e4ff" className="w-full text-[19px] leading-tight">
        <div className="text-[14px] uppercase tracking-widest text-[#445]" style={{ fontFamily: TYPE }}><LuSparkles className="mr-1 inline" />Avantages obtenus</div>
        {items.map((t) => <div key={t}>✓ {t}</div>)}
      </Note>
    </div>
  );
}

// ── Dossier (papier) : briefing, objectifs, infos, lancement ───────────────────────────────────────────
function Dossier({ h, item, busy, ready, onClose, onLaunch }: { h: Heist; item: Item; busy: boolean; ready: boolean; onClose: () => void; onLaunch: (missionId: string) => void }) {
  const approach = h.approaches.find((a) => a.id === h.approach) ?? null;
  const prep = item.kind === 'prep' ? h.preps.find((p) => p.id === item.id) ?? null : null;
  const m: MissionCard | null = item.kind === 'scope' ? h.scope : item.kind === 'finale' ? approach?.finale ?? null : prep;
  const done = item.kind === 'scope' ? !!h.scope?.done : !!prep?.done;
  const locked = item.kind !== 'scope' && !h.scoped;
  const canLaunch = !!m && m.exists && !done && !locked && (item.kind !== 'finale' || ready) && h.cooldownSeconds === 0;
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="absolute inset-0 z-40 grid place-items-center bg-black/45" onClick={onClose}>
      <motion.div initial={{ y: 60, rotate: -6, opacity: 0 }} animate={{ y: 0, rotate: -1.5, opacity: 1 }} exit={{ y: 40, opacity: 0 }} transition={{ type: 'spring', stiffness: 180, damping: 20 }}
        onClick={(e) => e.stopPropagation()} className="relative flex w-[860px] gap-6 bg-[#efe6cf] p-8 shadow-[0_40px_80px_-20px_#000]">
        <span className="absolute -top-3 left-12 h-7 w-28 -rotate-3 bg-[#d7c79c]/90" />
        <button onClick={onClose} className="absolute right-3 top-3 grid h-9 w-9 place-items-center rounded-full text-[#5a4a2a] hover:bg-black/10" aria-label="Fermer le dossier"><LuX /></button>
        <div className="w-[300px] shrink-0 rotate-2 bg-[#f7f4ec] p-2.5 pb-8 shadow-lg">
          <div className="h-[220px] overflow-hidden"><MapPhoto pos={m?.position ?? null} seed={hash(item.key)} /></div>
        </div>
        <div className="min-w-0 flex-1 text-[#1d1a14]">
          <div className="text-[12px] uppercase tracking-[0.35em] text-[#8a1c1c]" style={{ fontFamily: TYPE }}>
            {item.kind === 'scope' ? 'Repérage' : item.kind === 'finale' ? 'Finale' : prep?.required ? 'Préparation obligatoire' : 'Préparation facultative'} · {h.label}
          </div>
          <div className="mt-1 text-[32px] leading-none" style={{ fontFamily: MARKER }}>{m?.label ?? 'Choisissez une approche'}</div>
          {(prep?.note || m?.description) && <p className="mt-3 text-[21px] leading-tight" style={{ fontFamily: HAND, fontWeight: 600 }}>{prep?.note || m?.description}</p>}
          {m && m.objectives.length > 0 && (
            <ol className="mt-4 space-y-1 text-[14px]" style={{ fontFamily: TYPE }}>
              {m.objectives.map((o, i) => <li key={i} className="flex gap-2"><span className="text-[#8a1c1c]">{String(i + 1).padStart(2, '0')}</span>{o}</li>)}
            </ol>
          )}
          <div className="mt-4 flex flex-wrap gap-4 text-[13px] text-[#4a4232]" style={{ fontFamily: TYPE }}>
            {m && m.minutes > 0 && <span><LuTimer className="mr-1 inline" />{m.minutes + (item.kind === 'finale' ? h.modifiers.extraMinutes : 0)} min</span>}
            {m?.hostile && <span className="text-[#a01b1b]"><LuCrosshair className="mr-1 inline" />ennemis armés</span>}
            {m && m.reward > 0 && <span>prime : {money(m.reward)}</span>}
            {prep && !prep.required && BONUS_TEXT[prep.bonus] && <span className="text-[#9a6a00]"><LuSparkles className="mr-1 inline" />{BONUS_TEXT[prep.bonus](prep.bonusValue)}</span>}
            {item.kind === 'finale' && h.target && <span className="text-[#1f7a3a]">cible : {h.target.label} — {money(h.target.value)}</span>}
          </div>
          <div className="mt-6">
            {done ? (
              <span className="inline-block -rotate-6 border-[3px] border-[#d0242c] px-4 py-1 text-[28px] text-[#d0242c]" style={{ fontFamily: MARKER }}>TERMINÉ</span>
            ) : (
              <button disabled={busy || !canLaunch} onClick={() => m && onLaunch(m.id)}
                className="-rotate-2 border-[4px] border-[#a01b1b] px-6 py-2 text-[26px] text-[#a01b1b] transition hover:scale-105 hover:bg-[#a01b1b] hover:text-[#f3e3c0] disabled:opacity-40 disabled:hover:scale-100 disabled:hover:bg-transparent disabled:hover:text-[#a01b1b]"
                style={{ fontFamily: MARKER }}>
                {locked ? 'Repérage d’abord' : item.kind === 'finale' && !ready ? 'Pas encore prêt' : 'Lancer la mission'}
              </button>
            )}
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
}
