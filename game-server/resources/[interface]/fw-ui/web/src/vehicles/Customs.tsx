// Atelier « Los Santos Customs » (D-122) : panneau latéral sur la vue 3D du véhicule (caméra orbitale côté client).
// Chaque choix est prévisualisé sur le véhicule ; « Payer » envoie l'état voulu, le serveur fait le devis et débite.
import { useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { LuGauge, LuCar, LuCircleDot, LuPaintbrush, LuLightbulb, LuWrench, LuX, LuCheck, LuRotateCcw, LuChevronLeft, LuChevronRight } from 'react-icons/lu';
import { useNuiEvent } from '@hooks/nuiEvent';
import { fetchNui } from '@hooks/fetchNui';
import { rpc } from '@/features/serverGestion/fw/api';
import { PAINTS, TINTS, errorText, estimate, money, optionPrice, paintHex, requestId, type CustomsServer, type Options, type Props, type Slot } from './shared';

type Tab = 'performance' | 'body' | 'wheels' | 'paint' | 'extras' | 'repair';
const TABS: { id: Tab; label: string; icon: React.ReactNode }[] = [
  { id: 'performance', label: 'Performances', icon: <LuGauge size={18} /> }, { id: 'body', label: 'Carrosserie', icon: <LuCar size={18} /> },
  { id: 'wheels', label: 'Jantes', icon: <LuCircleDot size={18} /> }, { id: 'paint', label: 'Peinture', icon: <LuPaintbrush size={18} /> },
  { id: 'extras', label: 'Éclairage et vitres', icon: <LuLightbulb size={18} /> }, { id: 'repair', label: 'Réparation', icon: <LuWrench size={18} /> },
];
const PAINT_PARTS = [{ k: 'primary', l: 'Principale' }, { k: 'secondary', l: 'Secondaire' }, { k: 'pearl', l: 'Nacré' }, { k: 'wheel', l: 'Jantes' }] as const;

const MOCK_SLOTS: Slot[] = [
  { slot: 11, key: 'engine', label: 'Moteur', kind: 'performance' }, { slot: 12, key: 'brakes', label: 'Freins', kind: 'performance' },
  { slot: 13, key: 'transmission', label: 'Transmission', kind: 'performance' }, { slot: 15, key: 'suspension', label: 'Suspension', kind: 'performance' },
  { slot: 16, key: 'armour', label: 'Blindage', kind: 'performance' }, { slot: 0, key: 'spoiler', label: 'Aileron', kind: 'body' },
  { slot: 1, key: 'frontBumper', label: 'Pare-chocs avant', kind: 'body' }, { slot: 4, key: 'exhaust', label: 'Échappement', kind: 'body' },
  { slot: 7, key: 'hood', label: 'Capot', kind: 'body' }, { slot: 23, key: 'wheels', label: 'Jantes', kind: 'wheels' },
];
const MOCK = {
  server: { shop: 'Los Santos Customs — Burton', vehicleId: 1, model: 'sultan', plate: 'AB123CD', vehiclePrice: 45000, repair: 860, bank: 184_500,
    props: { mods: { engine: 0 }, turbo: false, xenon: false, colors: { primary: 4, secondary: 0, pearl: 0, wheel: 0 }, tint: 0 },
    prices: { performancePercent: 5, performanceMin: 2000, bodyBase: 600, bodyStep: 150, turboPercent: 10, turboMin: 5000, xenon: 1500, paint: 400, tint: 300, repairPerPoint: 1.5, repairMin: 150 },
    slots: MOCK_SLOTS } as CustomsServer,
  options: { engine: { count: 4, names: [] }, brakes: { count: 3, names: [] }, transmission: { count: 3, names: [] }, suspension: { count: 4, names: [] }, armour: { count: 5, names: [] },
    spoiler: { count: 6, names: ['Aileron bas', 'Aileron carbone', 'Aileron GT', '', '', ''] }, frontBumper: { count: 3, names: [] }, exhaust: { count: 4, names: ['Double sortie', 'Titane', '', ''] },
    hood: { count: 5, names: [] }, wheels: { count: 24, names: [] } } as Options,
};
const clone = (p: Props): Props => ({ ...p, mods: { ...p.mods }, colors: p.colors ? { ...p.colors } : null });

export default function Customs() {
  const [srv, setSrv] = useState<CustomsServer | null>(null);
  const [opts, setOpts] = useState<Options>({});
  const [draft, setDraft] = useState<Props | null>(null);
  const [tab, setTab] = useState<Tab>('performance');
  const [slotKey, setSlotKey] = useState<string | null>(null);
  const [paintPart, setPaintPart] = useState<(typeof PAINT_PARTS)[number]['k']>('primary');
  const [angle, setAngle] = useState(35);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const first = useRef(true);

  useNuiEvent<{ visible: boolean; server?: CustomsServer; options?: Options }>('fw:customs:open', (m) => {
    if (!m?.visible || !m.server) { setSrv(null); return; }
    setSrv(m.server); setOpts(m.options ?? {}); setDraft(clone(m.server.props)); setTab('performance'); setSlotKey(null); setNotice(null); first.current = true;
  });
  useEffect(() => { if (draft && !first.current) void fetchNui('fw:customs:preview', draft); first.current = false; }, [draft]);
  useEffect(() => { if (srv) void fetchNui('fw:customs:camera', { angle }); }, [angle, srv]);
  useEffect(() => {
    if (!srv) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { if (slotKey) setSlotKey(null); else close(); } };
    window.addEventListener('keyup', onKey);
    return () => window.removeEventListener('keyup', onKey);
  });

  const lines = useMemo(() => (srv && draft ? estimate(srv.props, draft, srv.slots, srv.vehiclePrice, srv.prices) : []), [srv, draft]);
  const total = lines.reduce((a, l) => a + l.price, 0);
  const close = () => { setSrv(null); void fetchNui('fw:customs:close', {}); };

  if (!srv || !draft) return null;
  const slots = srv.slots.filter((s) => s.kind === tab && opts[s.key]?.count);
  const slot = slotKey ? srv.slots.find((s) => s.key === slotKey) ?? null : null;
  const set = (fn: (p: Props) => void) => setDraft((d) => { if (!d) return d; const n = clone(d); fn(n); return n; });
  const colors = draft.colors ?? { primary: 0, secondary: 0, pearl: 0, wheel: 0 };

  const pay = async () => {
    if (busy || total === 0) return;
    setBusy(true);
    const r = await rpc<{ cost: number }>('customs.buy', { props: { mods: draft.mods, turbo: draft.turbo, xenon: draft.xenon, colors: draft.colors, tint: draft.tint }, requestId: requestId() }, { cost: total });
    setBusy(false);
    if (!r.ok) { setNotice({ ok: false, text: errorText(String(r.data)) }); return; }
    setSrv({ ...srv, props: clone(draft), bank: srv.bank - r.data.cost });
    setNotice({ ok: true, text: `Modifications installées : ${money(r.data.cost)}` });
  };
  const repair = async () => {
    if (busy || srv.repair === 0) return;
    setBusy(true);
    const r = await rpc<{ cost: number }>('customs.repair', { requestId: requestId() }, { cost: srv.repair });
    setBusy(false);
    if (!r.ok) { setNotice({ ok: false, text: errorText(String(r.data)) }); return; }
    setSrv({ ...srv, repair: 0, bank: srv.bank - r.data.cost });
    setNotice({ ok: true, text: `Véhicule réparé : ${money(r.data.cost)}` });
  };

  return (
    <div className="pointer-events-none fixed inset-0 z-40 font-sans text-paper">
      <motion.aside initial={{ opacity: 0, x: -24 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.25, ease: [0.2, 0.8, 0.2, 1] }}
        className="pointer-events-auto absolute bottom-[6vh] left-[3vw] top-[6vh] flex w-[400px] flex-col overflow-hidden rounded-card border border-white/10 bg-ink-900/95 shadow-2xl">
        <header className="relative border-b border-white/10 px-6 pb-4 pt-5" style={{ background: 'linear-gradient(160deg, #3DFFB122, transparent 70%)' }}>
          <button onClick={close} className="absolute right-3 top-3 grid h-8 w-8 place-items-center rounded-full text-muted hover:bg-white/10 hover:text-paper" aria-label="Fermer"><LuX /></button>
          <div className="text-xs uppercase tracking-[0.18em] text-cash">Atelier</div>
          <h2 className="mt-1 font-display text-xl font-semibold leading-tight">{srv.shop}</h2>
          <div className="mt-2 flex items-center gap-3 text-sm text-muted">
            <span className="rounded-[4px] border border-white/15 bg-paper/90 px-1.5 font-mono text-xs font-semibold text-ink-950">{srv.plate}</span>
            <span className="capitalize">{srv.model}</span>
            <span className="ml-auto font-mono text-paper">{money(srv.bank)}</span>
          </div>
        </header>

        <nav className="grid grid-cols-6 border-b border-white/10">
          {TABS.map((t) => (
            <button key={t.id} title={t.label} onClick={() => { setTab(t.id); setSlotKey(null); }}
              className={`relative grid h-12 place-items-center transition ${tab === t.id ? 'text-cash' : 'text-muted hover:text-paper'}`}>
              {t.icon}
              {tab === t.id && <motion.span layoutId="lsc-tab" className="absolute inset-x-3 bottom-0 h-0.5 rounded-full bg-cash" />}
              {t.id === 'repair' && srv.repair > 0 && <span className="absolute right-3 top-2.5 h-1.5 w-1.5 rounded-full bg-signal" />}
            </button>
          ))}
        </nav>

        <div className="min-h-0 flex-1 overflow-y-auto p-3">
          <div className="mb-2 flex items-center gap-2 px-2 text-sm font-medium">
            {slot && <button onClick={() => setSlotKey(null)} className="grid h-7 w-7 place-items-center rounded-full text-muted hover:bg-white/10 hover:text-paper"><LuChevronLeft /></button>}
            {slot ? slot.label : TABS.find((t) => t.id === tab)?.label}
          </div>
          <AnimatePresence mode="wait">
            <motion.div key={`${tab}:${slotKey}`} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.14 }} className="flex flex-col gap-1">
              {(tab === 'performance' || tab === 'body' || tab === 'wheels') && !slot && (
                <>
                  {slots.length === 0 && <Empty text="Aucune pièce disponible pour ce modèle." />}
                  {slots.map((s) => {
                    const cur = draft.mods[s.key] ?? -1;
                    return <Row key={s.key} label={s.label} right={cur < 0 ? 'Origine' : (opts[s.key]?.names[cur] || `${s.kind === 'performance' ? 'Niveau' : 'Option'} ${cur + 1}`)} chevron onClick={() => setSlotKey(s.key)} />;
                  })}
                  {tab === 'performance' && (
                    <Row label="Turbo" right={draft.turbo ? 'Installé' : money(Math.max(srv.prices.turboMin, Math.round(srv.vehiclePrice * srv.prices.turboPercent / 100)))}
                      active={draft.turbo} onClick={() => set((p) => { p.turbo = !p.turbo; })} />
                  )}
                </>
              )}
              {slot && (
                <>
                  <Row label="Origine" right="Gratuit" active={(draft.mods[slot.key] ?? -1) < 0} onClick={() => set((p) => { delete p.mods[slot.key]; })} />
                  {Array.from({ length: opts[slot.key]?.count ?? 0 }, (_, i) => (
                    <Row key={i} label={opts[slot.key]?.names[i] || `${slot.kind === 'performance' ? 'Niveau' : 'Option'} ${i + 1}`}
                      right={(srv.props.mods[slot.key] ?? -1) === i ? 'Installé' : money(optionPrice(slot, i, srv.vehiclePrice, srv.prices))}
                      active={draft.mods[slot.key] === i} onClick={() => set((p) => { p.mods[slot.key] = i; })} />
                  ))}
                </>
              )}
              {tab === 'paint' && (
                <>
                  <div className="mb-2 grid grid-cols-4 gap-1 rounded-full bg-white/[0.04] p-1">
                    {PAINT_PARTS.map((pp) => (
                      <button key={pp.k} onClick={() => setPaintPart(pp.k)}
                        className={`rounded-full py-1.5 text-xs transition ${paintPart === pp.k ? 'bg-paper text-ink-950' : 'text-muted hover:text-paper'}`}>{pp.l}</button>
                    ))}
                  </div>
                  <div className="grid grid-cols-6 gap-2 px-1">
                    {PAINTS.map((c) => {
                      const on = colors[paintPart] === c.id && !!draft.colors;
                      return (
                        <button key={c.id} title={c.label} onClick={() => set((p) => { p.colors = { ...colors, [paintPart]: c.id }; })}
                          className={`aspect-square rounded-[8px] border-2 transition hover:scale-105 ${on ? 'border-cash' : 'border-transparent'}`} style={{ background: c.hex }} />
                      );
                    })}
                  </div>
                  <div className="mt-3 flex items-center gap-2 px-2 text-xs text-muted">
                    <span className="h-3 w-3 rounded-full" style={{ background: paintHex(colors[paintPart]) }} />
                    {PAINTS.find((c) => c.id === colors[paintPart])?.label ?? `Couleur ${colors[paintPart]}`} · {money(srv.prices.paint)} par couleur changée
                  </div>
                </>
              )}
              {tab === 'extras' && (
                <>
                  <Row label="Phares xénon" right={draft.xenon && srv.props.xenon ? 'Installé' : money(srv.prices.xenon)} active={draft.xenon} onClick={() => set((p) => { p.xenon = !p.xenon; })} />
                  <div className="mt-2 px-2 text-xs uppercase tracking-wider text-muted">Vitres</div>
                  {TINTS.map((t, i) => (
                    <Row key={t} label={t} right={i === 0 ? 'Gratuit' : srv.props.tint === i ? 'Installé' : money(srv.prices.tint)} active={draft.tint === i} onClick={() => set((p) => { p.tint = i; })} />
                  ))}
                </>
              )}
              {tab === 'repair' && (
                <div className="px-2 py-4">
                  <p className="text-sm text-muted">{srv.repair > 0 ? 'Carrosserie, moteur et réservoir remis à neuf. Le montant dépend des dégâts relevés.' : 'Le véhicule est en parfait état.'}</p>
                  <button disabled={busy || srv.repair === 0} onClick={repair}
                    className="mt-4 flex w-full items-center justify-center gap-2 rounded-full bg-cash px-4 py-2.5 text-sm font-semibold text-ink-950 transition hover:brightness-110 disabled:opacity-40">
                    <LuWrench /> {srv.repair > 0 ? `Réparer — ${money(srv.repair)}` : 'Rien à réparer'}
                  </button>
                </div>
              )}
            </motion.div>
          </AnimatePresence>
        </div>

        <footer className="border-t border-white/10 p-4">
          {lines.length > 0 && (
            <ul className="mb-3 max-h-28 space-y-1 overflow-y-auto text-xs text-muted">
              {lines.map((l) => <li key={l.key} className="flex justify-between"><span>{l.label}</span><span className="font-mono">{money(l.price)}</span></li>)}
            </ul>
          )}
          {notice && <div className={`mb-3 rounded-[6px] px-3 py-2 text-sm ${notice.ok ? 'bg-cash/10 text-cash' : 'bg-signal/10 text-signal'}`}>{notice.text}</div>}
          <div className="flex items-center gap-2">
            <button onClick={() => setDraft(clone(srv.props))} disabled={lines.length === 0} title="Annuler les changements"
              className="grid h-11 w-11 place-items-center rounded-full border border-white/10 text-muted transition hover:text-paper disabled:opacity-30"><LuRotateCcw /></button>
            <button onClick={pay} disabled={busy || total === 0 || total > srv.bank}
              className="flex h-11 flex-1 items-center justify-center gap-2 rounded-full bg-cash text-sm font-semibold text-ink-950 transition hover:brightness-110 disabled:opacity-40">
              <LuCheck /> {total === 0 ? 'Aucun changement' : total > srv.bank ? `Fonds insuffisants — ${money(total)}` : `Payer ${money(total)}`}
            </button>
          </div>
          <div className="mt-2 text-center text-[11px] text-muted">Prélevé sur votre compte en banque · montant confirmé par l’atelier</div>
        </footer>
      </motion.aside>

      <div className="pointer-events-auto absolute bottom-[6vh] left-1/2 flex -translate-x-1/2 items-center gap-3 rounded-full border border-white/10 bg-ink-900/90 px-3 py-2 shadow-xl">
        <button onClick={() => setAngle((a) => (a - 30 + 360) % 360)} className="grid h-8 w-8 place-items-center rounded-full text-muted hover:bg-white/10 hover:text-paper" aria-label="Tourner à gauche"><LuChevronLeft /></button>
        <input type="range" min={0} max={359} value={angle} onChange={(e) => setAngle(Number(e.target.value))} className="w-56 accent-[#3DFFB1]" aria-label="Rotation de la caméra" />
        <button onClick={() => setAngle((a) => (a + 30) % 360)} className="grid h-8 w-8 place-items-center rounded-full text-muted hover:bg-white/10 hover:text-paper" aria-label="Tourner à droite"><LuChevronRight /></button>
      </div>
    </div>
  );
}

function Row({ label, right, active, chevron, onClick }: { label: string; right?: string; active?: boolean; chevron?: boolean; onClick: () => void }) {
  return (
    <button onClick={onClick}
      className={`group flex items-center gap-3 rounded-card px-4 py-2.5 text-left text-sm transition ${active ? 'bg-cash/10 text-paper ring-1 ring-cash/40' : 'hover:bg-white/[0.06]'}`}>
      <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${active ? 'bg-cash' : 'bg-white/15'}`} />
      <span className="flex-1 truncate">{label}</span>
      {right && <span className={`font-mono text-xs ${active ? 'text-cash' : 'text-muted'}`}>{right}</span>}
      {chevron && <LuChevronRight className="text-muted" />}
    </button>
  );
}
const Empty = ({ text }: { text: string }) => <div className="px-4 py-10 text-center text-sm text-muted">{text}</div>;

export const CUSTOMS_MOCK = MOCK;
