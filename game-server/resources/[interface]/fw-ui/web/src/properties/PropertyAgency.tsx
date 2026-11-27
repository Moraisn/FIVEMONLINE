// Agence immobilière (D-120) : carte GTA des biens, fiche, personnalisation (style d'intérieur, améliorations),
// achat personnel ou crew, modification d'un bien possédé. Design « Nocturne » (packages/design-system).
// Toutes les opérations passent par les routes RPC property.* de fw-core (le serveur décide).
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { MapContainer, Marker, TileLayer, Tooltip, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { LuX, LuMapPin, LuCheck, LuLock, LuPackage, LuUsers, LuNavigation, LuSparkles, LuDoorOpen } from 'react-icons/lu';
import { useNuiEvent } from '@hooks/nuiEvent';
import { fetchNui } from '@hooks/fetchNui';
import { rpc } from '@/features/serverGestion/fw/api';
import { GTA_CRS, MAP_BOUNDS, tileUrl, toLatLng } from './map';
import { MOCK_AGENCY } from './mock';
import { TYPE_COLOR, TYPE_LABEL, errorText, money, requestId, type Agency, type CatalogItem, type Custom, type PropertyType } from './types';

const FILTERS: { id: PropertyType | 'all'; label: string }[] = [
  { id: 'all', label: 'Tout' }, { id: 'apartment', label: 'Appartements' }, { id: 'house', label: 'Maisons' },
  { id: 'hideout', label: 'Planques' }, { id: 'bunker', label: 'Bunkers' }, { id: 'arcade', label: 'Arcades' }, { id: 'lab', label: 'Laboratoires' },
];

const pin = (color: string, owned: boolean, active: boolean) => L.divIcon({
  className: '',
  iconSize: [26, 26],
  iconAnchor: [13, 13],
  html: `<div style="width:${active ? 26 : 18}px;height:${active ? 26 : 18}px;margin:${active ? 0 : 4}px;border-radius:50%;background:${owned ? '#F2F0EA' : color};
    border:3px solid ${active ? '#F2F0EA' : 'rgba(7,8,12,.85)'};box-shadow:0 0 0 ${active ? 6 : 0}px ${color}55, 0 4px 14px rgba(0,0,0,.6);transition:all .2s"></div>`,
});

function FlyTo({ target }: { target: L.LatLngTuple | null }) {
  const map = useMap();
  useEffect(() => { if (target) map.flyTo(target, Math.max(map.getZoom(), 4), { duration: 0.6 }); }, [target, map]);
  return null;
}

export default function PropertyAgency() {
  const [visible, setVisible] = useState(false);
  const [data, setData] = useState<Agency | null>(null);
  const [filter, setFilter] = useState<PropertyType | 'all'>('all');
  const [selected, setSelected] = useState<string | null>(null);
  const [custom, setCustom] = useState<Custom>({ style: null, upgrades: [] });
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [atDoor, setAtDoor] = useState<string | null>(null); // bien devant la porte duquel on se trouve
  const [confirmSell, setConfirmSell] = useState(false);

  const load = useCallback(async () => {
    const r = await rpc<Agency>('property.agency', {}, MOCK_AGENCY);
    if (r.ok) setData(r.data); else setNotice({ ok: false, text: errorText(r.data) });
  }, []);

  useNuiEvent<{ visible: boolean; focus?: string; atDoor?: string }>('fw:properties:agency', (m) => {
    setVisible(!!m?.visible);
    if (m?.visible) { void load(); setSelected(m.focus ?? null); setAtDoor(m.atDoor ?? null); setNotice(null); }
  });
  useEffect(() => {
    if (!visible) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    window.addEventListener('keyup', onKey);
    return () => window.removeEventListener('keyup', onKey);
  });

  const close = () => { setVisible(false); void fetchNui('fw:properties:close', { screen: 'agency' }); };

  const item = useMemo(() => data?.properties.find((p) => p.id === selected) ?? null, [data, selected]);
  const owned = useMemo(() => (item ? data?.owned.filter((o) => o.catalogKey === item.id) ?? [] : []), [data, item]);
  const mine = owned.find((o) => o.owner === 'PLAYER') ?? owned[0] ?? null;

  // Sélection : on part de la personnalisation possédée, sinon du style de base.
  useEffect(() => {
    if (!item) return;
    setCustom(mine ? { ...mine.custom } : { style: item.styles[0]?.id ?? null, upgrades: [] });
  }, [item?.id, mine?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const list = (data?.properties ?? []).filter((p) => filter === 'all' || p.type === filter);
  const isOwned = (p: CatalogItem) => !!data?.owned.some((o) => o.catalogKey === p.id);

  const total = useMemo(() => {
    if (!item) return 0;
    const st = item.styles.find((s) => s.id === custom.style)?.price ?? 0;
    const ups = item.upgrades.filter((u) => custom.upgrades.includes(u.id)).reduce((t, u) => t + u.price, 0);
    return item.price + st + ups;
  }, [item, custom]);

  const modifyCost = useMemo(() => {
    if (!item || !mine) return 0;
    const st = custom.style !== mine.custom.style ? (item.styles.find((s) => s.id === custom.style)?.price ?? 0) : 0;
    const ups = item.upgrades.filter((u) => custom.upgrades.includes(u.id) && !mine.custom.upgrades.includes(u.id)).reduce((t, u) => t + u.price, 0);
    return st + ups;
  }, [item, mine, custom]);

  const levelLocked = !!item && item.minLevel > (data?.level ?? 0);
  const stash = item ? item.stashWeight + item.upgrades.filter((u) => custom.upgrades.includes(u.id)).reduce((t, u) => t + u.stashBonus, 0) : 0;

  const act = async (fn: () => Promise<{ ok: boolean; data: unknown }>, okText: string) => {
    if (busy) return;
    setBusy(true);
    const r = await fn();
    setBusy(false);
    if (r.ok) { setNotice({ ok: true, text: okText }); await load(); } else setNotice({ ok: false, text: errorText(String(r.data)) });
  };

  const buy = (payWith: 'bank' | 'crew') => item && act(() => rpc('property.buy', { catalogKey: item.id, payWith, requestId: requestId(), custom }), `${item.label} acheté.`);
  const modify = () => mine && act(() => rpc('property.customize', { ownedId: mine.id, custom, requestId: requestId() }), 'Personnalisation appliquée.');
  const gps = () => item && void fetchNui('fw:properties:gps', item.entrance);
  const sell = () => {
    if (!mine) return;
    if (!confirmSell) { setConfirmSell(true); return; }
    setConfirmSell(false);
    void act(() => rpc('property.sell', { ownedId: mine.id }), `Bien revendu (+${money(mine.resale)}).`);
  };
  useEffect(() => setConfirmSell(false), [selected]);
  const enter = async (ownedId: number) => {
    if (busy) return;
    setBusy(true);
    const r = await rpc('property.enter', { ownedId });
    setBusy(false);
    if (r.ok) close(); else setNotice({ ok: false, text: errorText(String(r.data)) });
  };

  if (!visible) return null;
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-ink-950/70 backdrop-blur-sm font-sans text-paper">
      <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.22, ease: [0.2, 0.8, 0.2, 1] }}
        className="flex h-[86vh] w-[88vw] max-w-[1600px] flex-col overflow-hidden rounded-card border border-white/10 bg-ink-900/95 shadow-2xl">
        {/* En-tête */}
        <header className="flex items-center gap-6 border-b border-white/10 px-7 py-4">
          <div className="flex items-center gap-3">
            <div className="grid h-9 w-9 place-items-center rounded-[8px] bg-signal text-ink-950"><LuMapPin size={18} /></div>
            <div>
              <div className="font-display text-lg font-semibold tracking-wide">Agence immobilière</div>
              <div className="text-xs text-muted">Achetez, personnalisez, emménagez.</div>
            </div>
          </div>
          <nav className="flex gap-1">
            {FILTERS.map((f) => (
              <button key={f.id} onClick={() => setFilter(f.id)}
                className={`rounded-full px-3.5 py-1.5 text-sm transition ${filter === f.id ? 'bg-paper text-ink-950' : 'text-muted hover:bg-white/5 hover:text-paper'}`}>{f.label}</button>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-3 text-sm">
            <span className="rounded-full border border-white/10 px-3 py-1 text-muted">Niveau <b className="text-paper">{data?.level ?? '—'}</b></span>
            <span className="rounded-full border border-white/10 px-3 py-1 text-muted">Banque <b className="font-mono text-cash">{money(data?.bank ?? 0)}</b></span>
            {data?.crew?.bank != null && <span className="rounded-full border border-white/10 px-3 py-1 text-muted">Crew <b className="font-mono text-cash">{money(data.crew.bank)}</b></span>}
            <button onClick={close} className="grid h-9 w-9 place-items-center rounded-full text-muted hover:bg-white/10 hover:text-paper" aria-label="Fermer"><LuX size={20} /></button>
          </div>
        </header>

        <div className="grid min-h-0 flex-1 grid-cols-[1.35fr_1fr]">
          {/* Carte */}
          <div className="relative min-h-0 border-r border-white/10 bg-ink-950">
            <MapContainer crs={GTA_CRS} center={[0, 0]} zoom={3} minZoom={2} maxZoom={5} maxBounds={MAP_BOUNDS} maxBoundsViscosity={1}
              attributionControl={false} zoomControl={false} className="h-full w-full" style={{ background: '#0b1622' }}>
              <TileLayer url={tileUrl()} noWrap tileSize={256} />
              <FlyTo target={item ? toLatLng(item.entrance) : null} />
              {list.map((p) => (
                <Marker key={p.id} position={toLatLng(p.entrance)} icon={pin(TYPE_COLOR[p.type], isOwned(p), p.id === selected)} eventHandlers={{ click: () => setSelected(p.id) }}>
                  <Tooltip direction="top" offset={[0, -12]}>{p.label}</Tooltip>
                </Marker>
              ))}
            </MapContainer>
            <div className="pointer-events-none absolute bottom-4 left-4 z-[500] flex flex-wrap gap-2">
              {(Object.keys(TYPE_LABEL) as PropertyType[]).filter((t) => t !== 'garage').map((t) => (
                <span key={t} className="flex items-center gap-1.5 rounded-full bg-ink-950/80 px-2.5 py-1 text-xs text-muted">
                  <i className="block h-2.5 w-2.5 rounded-full" style={{ background: TYPE_COLOR[t] }} />{TYPE_LABEL[t]}
                </span>
              ))}
              <span className="flex items-center gap-1.5 rounded-full bg-ink-950/80 px-2.5 py-1 text-xs text-muted"><i className="block h-2.5 w-2.5 rounded-full bg-paper" />Possédé</span>
            </div>
          </div>

          {/* Panneau */}
          <aside className="flex min-h-0 flex-col">
            <AnimatePresence mode="wait">
              {!item ? (
                <motion.div key="list" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="min-h-0 flex-1 overflow-y-auto p-5">
                  <div className="mb-3 text-xs uppercase tracking-[0.18em] text-muted">{list.length} bien(s)</div>
                  <div className="flex flex-col gap-2">
                    {list.map((p) => (
                      <button key={p.id} onClick={() => setSelected(p.id)}
                        className="group flex items-center gap-4 rounded-card border border-white/5 bg-white/[0.03] px-4 py-3 text-left transition hover:border-white/15 hover:bg-white/[0.06]">
                        <span className="h-10 w-1 rounded-full" style={{ background: TYPE_COLOR[p.type] }} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium">{p.label}</span>
                          <span className="text-xs text-muted">{TYPE_LABEL[p.type]}{p.minLevel > 0 ? ` · niveau ${p.minLevel}` : ''}</span>
                        </span>
                        {isOwned(p) ? <span className="flex items-center gap-1 text-xs text-cash"><LuCheck /> Possédé</span>
                          : <span className="font-mono text-sm text-paper">{money(p.price)}</span>}
                      </button>
                    ))}
                  </div>
                </motion.div>
              ) : (
                <motion.div key={item.id} initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}
                  className="flex min-h-0 flex-1 flex-col">
                  <div className="min-h-0 flex-1 overflow-y-auto p-6">
                    <button onClick={() => setSelected(null)} className="mb-4 text-xs uppercase tracking-[0.18em] text-muted hover:text-paper">← Tous les biens</button>
                    <div className="mb-1 flex items-center gap-2">
                      <span className="rounded-full px-2.5 py-0.5 text-xs font-medium text-ink-950" style={{ background: TYPE_COLOR[item.type] }}>{TYPE_LABEL[item.type]}</span>
                      {mine && <span className="flex items-center gap-1 rounded-full bg-cash/15 px-2.5 py-0.5 text-xs text-cash"><LuCheck /> {mine.owner === 'CREW' ? 'Bien du crew' : 'Vous possédez ce bien'}</span>}
                    </div>
                    <h2 className="font-display text-2xl font-semibold leading-tight">{item.label}</h2>
                    <div className="mt-2 font-display text-4xl font-semibold text-cash">{money(item.price)}</div>

                    <div className="mt-5 grid grid-cols-3 gap-2">
                      <Stat icon={<LuPackage />} label="Coffre" value={stash > 0 ? `${stash} kg` : '—'} />
                      <Stat icon={<LuLock />} label="Niveau requis" value={item.minLevel > 0 ? String(item.minLevel) : 'Aucun'} warn={levelLocked} />
                      <Stat icon={<LuUsers />} label="Crew" value={item.crewAllowed ? 'Autorisé' : 'Personnel'} />
                    </div>

                    {item.styles.length > 0 && (
                      <section className="mt-7">
                        <h3 className="mb-3 flex items-center gap-2 text-xs uppercase tracking-[0.18em] text-muted"><LuSparkles /> Style d’intérieur</h3>
                        <div className="grid grid-cols-3 gap-2">
                          {item.styles.map((s, i) => (
                            <button key={s.id} onClick={() => setCustom((c) => ({ ...c, style: s.id }))}
                              className={`rounded-card border p-3 text-left transition ${custom.style === s.id ? 'border-signal bg-signal/10' : 'border-white/10 hover:border-white/25'}`}>
                              <div className="mb-6 h-14 rounded-[6px]" style={{ background: `linear-gradient(135deg, ${['#232736', '#3a3f55', '#5a4a2f'][i % 3]}, #0E1017)` }} />
                              <div className="text-sm font-medium">{s.label}</div>
                              <div className="font-mono text-xs text-muted">{s.price > 0 ? `+ ${money(s.price)}` : 'Inclus'}</div>
                            </button>
                          ))}
                        </div>
                      </section>
                    )}

                    {item.upgrades.length > 0 && (
                      <section className="mt-7">
                        <h3 className="mb-3 text-xs uppercase tracking-[0.18em] text-muted">Améliorations</h3>
                        <div className="flex flex-col gap-2">
                          {item.upgrades.map((u) => {
                            const on = custom.upgrades.includes(u.id);
                            const locked = !!mine?.custom.upgrades.includes(u.id);
                            return (
                              <button key={u.id} disabled={locked}
                                onClick={() => setCustom((c) => ({ ...c, upgrades: on ? c.upgrades.filter((x) => x !== u.id) : [...c.upgrades, u.id] }))}
                                className={`flex items-center gap-3 rounded-card border px-4 py-3 text-left transition ${on ? 'border-signal bg-signal/10' : 'border-white/10 hover:border-white/25'} ${locked ? 'opacity-70' : ''}`}>
                                <span className={`grid h-5 w-5 place-items-center rounded-[5px] border ${on ? 'border-signal bg-signal text-ink-950' : 'border-white/25'}`}>{on && <LuCheck size={14} />}</span>
                                <span className="flex-1 text-sm">{u.label}</span>
                                <span className="font-mono text-xs text-muted">{locked ? 'Installée' : money(u.price)}</span>
                              </button>
                            );
                          })}
                        </div>
                      </section>
                    )}
                  </div>

                  {/* Pied : total et actions */}
                  <footer className="border-t border-white/10 bg-ink-950/60 p-5">
                    {notice && <div className={`mb-3 rounded-[6px] px-3 py-2 text-sm ${notice.ok ? 'bg-cash/10 text-cash' : 'bg-signal/10 text-signal'}`}>{notice.text}</div>}
                    {mine && mine.canSell && (
                      <button onClick={sell} disabled={busy}
                        className={`mb-3 w-full rounded-full border px-4 py-2 text-sm transition ${confirmSell ? 'border-signal bg-signal/15 text-signal' : 'border-white/10 text-muted hover:text-paper'}`}>
                        {confirmSell ? `Confirmer la revente pour ${money(mine.resale)} (coffre vide exigé)` : `Revendre — ${money(mine.resale)}`}
                      </button>
                    )}
                    {mine ? (
                      <div className="flex items-center gap-3">
                        <div className="flex-1">
                          <div className="text-xs text-muted">Modification</div>
                          <div className="font-mono text-xl">{money(modifyCost)}</div>
                        </div>
                        {atDoor === item.id
                          ? owned.map((o) => (
                            <button key={o.id} onClick={() => enter(o.id)} disabled={busy}
                              className="flex items-center gap-2 rounded-full border border-cash/40 px-4 py-2.5 text-sm text-cash hover:bg-cash/10 disabled:opacity-40"><LuDoorOpen /> {o.owner === 'CREW' ? 'Entrer (crew)' : 'Entrer'}</button>))
                          : <button onClick={gps} className="flex items-center gap-2 rounded-full border border-white/15 px-4 py-2.5 text-sm hover:bg-white/5"><LuNavigation /> GPS</button>}
                        <button onClick={modify} disabled={busy || modifyCost === 0 && custom.style === mine.custom.style}
                          className="rounded-full bg-paper px-5 py-2.5 text-sm font-semibold text-ink-950 transition hover:brightness-95 disabled:opacity-40">Appliquer</button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-3">
                        <div className="flex-1">
                          <div className="text-xs text-muted">Total</div>
                          <div className="font-mono text-2xl text-cash">{money(total)}</div>
                        </div>
                        <button onClick={gps} className="flex items-center gap-2 rounded-full border border-white/15 px-4 py-2.5 text-sm hover:bg-white/5"><LuNavigation /> GPS</button>
                        {item.crewAllowed && data?.crew?.canBuy && (
                          <button onClick={() => buy('crew')} disabled={busy || levelLocked}
                            className="rounded-full border border-white/20 px-4 py-2.5 text-sm font-semibold transition hover:bg-white/5 disabled:opacity-40">Pour le crew</button>
                        )}
                        <button onClick={() => buy('bank')} disabled={busy || levelLocked || (data?.bank ?? 0) < total}
                          className="rounded-full bg-signal px-6 py-2.5 text-sm font-semibold text-ink-950 shadow-[0_8px_24px_rgba(255,61,110,.35)] transition hover:brightness-110 disabled:opacity-40">
                          {levelLocked ? `Niveau ${item.minLevel} requis` : (data?.bank ?? 0) < total ? 'Fonds insuffisants' : 'Acheter'}
                        </button>
                      </div>
                    )}
                  </footer>
                </motion.div>
              )}
            </AnimatePresence>
          </aside>
        </div>
      </motion.div>
    </div>
  );
}

function Stat({ icon, label, value, warn }: { icon: React.ReactNode; label: string; value: string; warn?: boolean }) {
  return (
    <div className="rounded-card border border-white/10 bg-white/[0.03] px-3 py-2.5">
      <div className="flex items-center gap-1.5 text-xs text-muted">{icon}{label}</div>
      <div className={`mt-1 text-sm font-medium ${warn ? 'text-signal' : ''}`}>{value}</div>
    </div>
  );
}
