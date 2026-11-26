import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useNuiEvent } from "@hooks/nuiEvent";
import { fetchNui } from "@hooks/fetchNui";
import { useT } from "@/i18n";
import { isEnvBrowser } from "@/utils";
import { useItemImageSafe } from "@utils/misc";
import styles from "./WeaponAttachments.module.scss";

type SlotId = "muzzle" | "flashlight" | "scope" | "barrel" | "grip" | "clip" | "slide" | "finish";

interface AttachmentOption { item: string; hash: string; label: string; image: string; count: number }
const AttachmentImage: React.FC<{ option: AttachmentOption }> = ({ option }) => {
  const src = useItemImageSafe(option.item, option.image || undefined);
  return <img src={src} alt={option.label} draggable={false} />;
};
interface AttachmentSlot { id: SlotId; label: string; installed: AttachmentOption | false; options: AttachmentOption[] }
interface AttachmentData { weaponId: string; name: string; label: string; image: string; weaponType?: string; durability?: number; slots: AttachmentSlot[]; accessoryNames?: string[]; statistics?: { damage?: number; rpm?: number; capacity?: number; range?: number; precision?: number; spread?: number; base?: { damage?: number; rpm?: number; capacity?: number; range?: number; precision?: number } } }
interface Anchor { x: number; y: number; on: boolean }
interface Box { x1: number; y1: number; x2: number; y2: number }
interface AnchorsPayload { anchors: Partial<Record<SlotId, Anchor>>; box: Box }

// Position de chaque carte autour de la boite écran de l'arme (bouche à gauche).
// along = fraction de la largeur de la boite, side = au-dessus / dessous / côté.
const LAYOUT: Record<SlotId, { side: "top" | "bottom" | "left" | "right"; along: number }> = {
  muzzle:     { side: "left",   along: 0 },
  flashlight: { side: "top",    along: 0.1 },
  scope:      { side: "top",    along: 0.45 },
  slide:      { side: "top",    along: 0.8 },
  barrel:     { side: "bottom", along: 0.05 },
  grip:       { side: "bottom", along: 0.35 },
  clip:       { side: "bottom", along: 0.65 },
  finish:     { side: "right",  along: 0 },
};

// Écarts en % d'écran entre la boite de l'arme et le centre des cartes.
const GAP_X = 7;
const GAP_Y = 13;

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

const MOCK: AttachmentData = {
  weaponId: "VFW-000001",
  name: "weapon_smg",
  label: "SMG",
  image: "",
  slots: [
    { id: "muzzle", label: "Bouche", installed: false, options: [{ item: "suppressor", hash: "COMPONENT_AT_PI_SUPP", label: "Silencieux", image: "", count: 1 }] },
    { id: "flashlight", label: "Lampe", installed: { item: "flashlight", hash: "COMPONENT_AT_AR_FLSH", label: "Lampe torche", image: "", count: 0 }, options: [] },
    { id: "scope", label: "Viseur", installed: false, options: [{ item: "scope", hash: "COMPONENT_AT_SCOPE_MACRO_02", label: "Lunette", image: "", count: 0 }] },
    { id: "clip", label: "Chargeur", installed: false, options: [{ item: "clip_extended", hash: "COMPONENT_SMG_CLIP_02", label: "Chargeur allongé", image: "", count: 2 }] },
    { id: "finish", label: "Finition", installed: false, options: [{ item: "luxary_finish", hash: "COMPONENT_SMG_VARMOD_LUXE", label: "Finition de luxe", image: "", count: 0 }] },
  ],
};

const MOCK_ANCHORS: AnchorsPayload = {
  box: { x1: 48, y1: 38, x2: 82, y2: 58 },
  anchors: {
    muzzle: { x: 49, y: 44, on: true }, flashlight: { x: 56, y: 46, on: true }, scope: { x: 64, y: 40, on: true },
    clip: { x: 66, y: 55, on: true }, finish: { x: 76, y: 50, on: true },
  },
};

interface Props {
  durability?: number;
  weaponId: string;
  // Item de l'inventaire en cours de drag : allume les emplacements compatibles.
  draggedItemName?: string;
  onClose: () => void;
  onAccessories: (names: string[]) => void;
  onCompatible: (names: string[]) => void;
  onInstalled: (items: { item: string; hash: string; label: string; image: string }[]) => void;
  onSelectInstalled: (hash: string) => void;
  onStatistics: (statistics: AttachmentData["statistics"]) => void;
}

const WeaponAttachments: React.FC<Props> = ({ weaponId, durability, draggedItemName, onClose, onAccessories, onStatistics, onInstalled, onSelectInstalled, onCompatible }) => {
  const t = useT();
  const hintText = (key: string, fallback: string) => { const translated = t(key); return translated === key ? fallback : translated; };
  const cardNodes = useRef<Partial<Record<SlotId, HTMLDivElement>>>({});
  const [cardBounds, setCardBounds] = useState<Partial<Record<SlotId, Box>>>({});
  const [viewport, setViewport] = useState({ width: window.innerWidth, height: window.innerHeight });
  useEffect(() => {
    const resize = () => setViewport({ width: window.innerWidth, height: window.innerHeight });
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, []);
  const [rotating, setRotating] = useState(false);
  const [data, setData] = useState<AttachmentData>();
  const [anchors, setAnchors] = useState<AnchorsPayload>();
  // Accessoire posé tiré hors de son emplacement : relâché sur l'inventaire = retiré.
  const [pulling, setPulling] = useState<{ slot: SlotId; option: AttachmentOption; x: number; y: number; startX: number; startY: number; moved: boolean }>();
  const drag = useRef<{ x: number; pending: number; timer?: ReturnType<typeof setTimeout> }>();

  useEffect(() => {
    let alive = true;
    fetchNui<AttachmentData & { error?: boolean }>("nui:inventory:attachments:open", { weaponId }, { data: MOCK })
      .then(d => {
        if (!alive) return;
        if (!d || d.error) { onClose(); return; }
        setData(d);
        if (isEnvBrowser()) setAnchors(MOCK_ANCHORS);
      });
    return () => {
      alive = false;
      fetchNui("nui:inventory:attachments:close");
    };
  }, [weaponId]);

  useEffect(() => {
    if (data) onAccessories(data.accessoryNames ?? [...new Set(data.slots.flatMap(slot => slot.options.map(option => option.item)))]);
    if (data) onStatistics(data.statistics);
    if (data) onCompatible([...new Set(data.slots.flatMap(slot => slot.options.map(option => option.item)))]);
    if (data) onInstalled(data.slots.flatMap(slot => slot.installed ? [{ item: slot.installed.item, hash: slot.installed.hash, label:slot.installed.label, image:slot.installed.image }] : []));
  }, [data, onAccessories, onStatistics, onInstalled, onCompatible]);
  useNuiEvent<AttachmentData>("nui:inventory:attachments:data", d => { if (d) setData(d); });
  useNuiEvent<AnchorsPayload>("nui:inventory:attachments:anchors", a => { if (a) setAnchors(a); });
  useNuiEvent("nui:inventory:attachments:close", () => onClose());

  useEffect(() => {
    if (!pulling) return;
    const move = (e: MouseEvent) => setPulling(p => p && { ...p, x:e.clientX, y:e.clientY, moved: p.moved || Math.hypot(e.clientX - p.startX, e.clientY - p.startY) > 5 });
    const up = (e: MouseEvent) => {
      const target = document.elementsFromPoint(e.clientX, e.clientY).find(el => el.closest(".player-inventory, [data-attach-slot]"));
      if ((!pulling.moved && target?.closest?.(`[data-attach-slot="${pulling.slot}"]`)) || (pulling.moved && target?.closest?.(".player-inventory"))) {
        fetchNui("nui:inventory:attachments:remove", { hash: pulling.option.hash }, { data: { ok: true } });
      }
      setPulling(undefined);
    };
    document.addEventListener("mousemove", move);
    document.addEventListener("mouseup", up);
    return () => {
      document.removeEventListener("mousemove", move);
      document.removeEventListener("mouseup", up);
    };
  }, [pulling?.option.hash, pulling?.moved]);

  // Glisser sur l'arme la fait pivoter ; envoi groupé pour ne pas saturer le Lua.
  const onDragStart = (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    drag.current = { x: e.clientX, pending: 0 };
  };
  useEffect(() => {
    const move = (e: MouseEvent) => {
      const d = drag.current;
      if (!d) return;
      setRotating(true);
      d.pending += (e.clientX - d.x) * 0.5;
      d.x = e.clientX;
      if (d.timer) return;
      d.timer = setTimeout(() => {
        if (drag.current) {
          fetchNui("nui:inventory:attachments:rotate", { delta: drag.current.pending });
          drag.current.pending = 0;
          drag.current.timer = undefined;
        }
      }, 30);
    };
    const up = () => {
      const pending = drag.current?.pending ?? 0;
      if (drag.current?.timer) clearTimeout(drag.current.timer);
      if (pending) fetchNui("nui:inventory:attachments:rotate", { delta: pending });
      drag.current = undefined; setRotating(false);
    };
    document.addEventListener("mousemove", move);
    document.addEventListener("mouseup", up);
    return () => {
      document.removeEventListener("mousemove", move);
      document.removeEventListener("mouseup", up);
    };
  }, []);

  const cards = useMemo(() => {
    if (!data || !anchors) return [];
    const { box } = anchors;
    const w = box.x2 - box.x1;
    const midY = (box.y1 + box.y2) / 2;
    const sides: Record<string, SlotId[]> = { left: [], right: [], top: [], bottom: [] };
    data.slots.forEach(s => sides[LAYOUT[s.id].side].push(s.id));

    return data.slots.map(slot => {
      const { side, along } = LAYOUT[slot.id];
      const stack = sides[side].indexOf(slot.id);
      const spread = (stack - (sides[side].length - 1) / 2) * GAP_Y;
      let x: number, y: number;
      if (side === "left") { x = box.x1 - GAP_X; y = midY + spread; }
      else if (side === "right") { x = box.x2 + GAP_X; y = midY + spread; }
      else { x = box.x1 + w * along; y = side === "top" ? box.y1 - GAP_Y : box.y2 + GAP_Y; }
      return { slot, side, x: clamp(x, 4, 96), y: clamp(y, 10, 88), anchor: anchors.anchors[slot.id] };
    });
  }, [data, anchors]);

  useLayoutEffect(() => {
    const measure = () => {
      const next: Partial<Record<SlotId, Box>> = {};
      Object.entries(cardNodes.current).forEach(([id, node]) => {
        if (!node) return;
        const rect = node.getBoundingClientRect();
        next[id as SlotId] = { x1: rect.left, y1: rect.top, x2: rect.right, y2: rect.bottom };
      });
      setCardBounds(previous => JSON.stringify(previous) === JSON.stringify(next) ? previous : next);
    };
    measure();
    const observer = new ResizeObserver(measure);
    Object.values(cardNodes.current).forEach(node => { if (node) observer.observe(node); });
    return () => observer.disconnect();
  }, [cards, viewport]);

  const connectors = cards.flatMap(({ slot, anchor }) => {
    const rect = cardBounds[slot.id];
    if (!anchor?.on || !rect) return [];
    const cx = (rect.x1 + rect.x2) / 2, cy = (rect.y1 + rect.y2) / 2;
    const ax = anchor.x * viewport.width / 100, ay = anchor.y * viewport.height / 100;
    const dx = ax - cx, dy = ay - cy, length = Math.hypot(dx, dy);
    if (!length) return [];
    const exit = Math.min(dx ? (rect.x2 - rect.x1) / 2 / Math.abs(dx) : Infinity,
      dy ? (rect.y2 - rect.y1) / 2 / Math.abs(dy) : Infinity) * length;
    const markerGap = viewport.height * 0.016;
    const start = exit + 4, end = length - markerGap;
    if (end <= start) return [];
    return [{ slot, x1: (cx + dx * start / length) / viewport.width * 100,
      y1: (cy + dy * start / length) / viewport.height * 100,
      x2: (cx + dx * end / length) / viewport.width * 100,
      y2: (cy + dy * end / length) / viewport.height * 100 }];
  });

  if (!data) return null;

  return (
    <div className={`${styles.overlay} ${rotating ? styles.rotating : ""}`}>
      <div className={styles.heading}><span>
        <strong>{data?.label}</strong>
        <div className={styles.durabilityTrack} role="meter" aria-label="Durabilité" aria-valuemin={0} aria-valuemax={100} aria-valuenow={data?.durability ?? durability} title={`Durabilité : ${data?.durability ?? durability ?? '—'} %`}>
          <div style={{width: `${Math.min(100,Math.max(0,data?.durability ?? durability ?? 0))}%`, background: (data?.durability ?? durability ?? 0) >= 75 ? 'rgb(96, 200, 130)' : (data?.durability ?? durability ?? 0) >= 40 ? 'rgb(235, 180, 60)' : 'rgb(220, 80, 80)'}} />
        </div>
        <small>{data?.weaponType ?? (data?.name === "weapon_smg" ? "Mitraillette" : "")}</small>
        <em className={styles.weaponReference}>{data?.weaponId}</em>
      </span></div>
      <button className={styles.closeShortcut} onClick={onClose}><span>Fermer</span><kbd>R</kbd></button>
      <svg className={styles.connectors} viewBox="0 0 100 100" preserveAspectRatio="none">
        <defs>
          <mask id="attach-line-clearance" maskUnits="userSpaceOnUse" x="0" y="0" width="100" height="100">
            <rect width="100" height="100" fill="white" />
            {Object.entries(cardBounds).map(([id, rect]) => rect && <rect key={id}
              x={(rect.x1 - 4) / viewport.width * 100} y={(rect.y1 - 4) / viewport.height * 100}
              width={(rect.x2 - rect.x1 + 8) / viewport.width * 100}
              height={(rect.y2 - rect.y1 + 8) / viewport.height * 100} fill="black" />)}
            {cards.map(({ slot, anchor }) => anchor?.on && <ellipse key={slot.id}
              cx={anchor.x} cy={anchor.y} rx={viewport.height * 0.016 / viewport.width * 100} ry={1.6} fill="black" />)}
          </mask>
          {connectors.map(({ slot, x1, y1, x2, y2 }) => <linearGradient key={slot.id}
            id={`attach-line-${slot.id}`} gradientUnits="userSpaceOnUse" x1={x1} y1={y1} x2={x2} y2={y2}>
            <stop offset="0%" stopColor={slot.installed ? "#7686DE" : "#FFFFFF"} stopOpacity="0" />
            <stop offset="22%" stopColor={slot.installed ? "#7686DE" : "#FFFFFF"} stopOpacity={slot.installed ? 0.8 : 0.35} />
            <stop offset="78%" stopColor={slot.installed ? "#7686DE" : "#FFFFFF"} stopOpacity={slot.installed ? 0.8 : 0.35} />
            <stop offset="100%" stopColor={slot.installed ? "#7686DE" : "#FFFFFF"} stopOpacity="0" />
          </linearGradient>)}
        </defs>
        {connectors.map(({ slot, x1, y1, x2, y2 }) => <path key={slot.id}
          d={`M ${x1} ${y1} L ${x2} ${y2}`} stroke={`url(#attach-line-${slot.id})`}
          mask="url(#attach-line-clearance)" className={slot.installed ? styles.lineOn : styles.line}
          vectorEffect="non-scaling-stroke" />)}
      </svg>
      {/* Même point que les interactions (modules/dui/index.html) : anneau dégradé + cœur lumineux. */}
      <svg width="0" height="0" className={styles.defs} aria-hidden="true">
        <defs>
          <linearGradient id="attach-point-ring" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="1" />
            <stop offset="100%" stopColor="#CACACA" stopOpacity="0.5" />
          </linearGradient>
          <linearGradient id="attach-point-core" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#D9D9D9" stopOpacity="1" />
            <stop offset="100%" stopColor="#EFEFEF" stopOpacity="1" />
          </linearGradient>
          {/* Variante bleue DA Vision quand un accessoire est posé. */}
          <linearGradient id="attach-point-ring-on" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#7686DE" stopOpacity="1" />
            <stop offset="100%" stopColor="#465087" stopOpacity="0.6" />
          </linearGradient>
          <linearGradient id="attach-point-core-on" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#5E6CB6" stopOpacity="1" />
            <stop offset="100%" stopColor="#5566C1" stopOpacity="1" />
          </linearGradient>
          <filter id="attach-point-glow" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="8" result="coloredBlur" />
            <feMerge>
              <feMergeNode in="coloredBlur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>
      </svg>
      {cards.map(({ slot, anchor }) => anchor?.on && (
        <svg key={slot.id} className={styles.dot} viewBox="0 0 200 200" style={{ left: `${anchor.x}%`, top: `${anchor.y}%` }}>
          <circle cx="100" cy="100" r="60" stroke={`url(#attach-point-ring${slot.installed ? "-on" : ""})`} strokeWidth="5" fill="none" />
          <circle cx="100" cy="100" r="15" fill={`url(#attach-point-core${slot.installed ? "-on" : ""})`} filter="url(#attach-point-glow)" />
        </svg>
      ))}

      {anchors && (
        <div
          className={styles.rotateZone}
          onMouseDown={onDragStart}
          style={{
            left: `${anchors.box.x1}%`, top: `${anchors.box.y1}%`,
            width: `${anchors.box.x2 - anchors.box.x1}%`, height: `${anchors.box.y2 - anchors.box.y1}%`,
          }}
        />
      )}

      {cards.map(({ slot, x, y }) => {
        const accepts = slot.options.map(o => o.item).concat(slot.installed ? [slot.installed.item] : []);
        const dragState = draggedItemName ? (accepts.includes(draggedItemName) ? styles.accept : styles.reject) : "";
        const isPulled = pulling?.moved && pulling.slot === slot.id;
        return (
          <div
            key={slot.id}
            ref={node => { if (node) cardNodes.current[slot.id] = node; else delete cardNodes.current[slot.id]; }}
            data-attach-slot={slot.id}
            data-attach-accepts={accepts.join(",")}
            className={`${styles.card} ${slot.installed ? styles.installed : ""} ${dragState}`}
            style={{ left: `${x}%`, top: `${y}%` }}
          >
            <div className={styles.cardLabel}>{slot.label}</div>
            <div
              className={`${styles.cardBox} ${isPulled ? styles.pulled : ""}`}
              title={slot.installed ? hintText("inventory.attachments.pullHint", "Cliquer pour retirer, ou glisser vers l’inventaire") : hintText("inventory.attachments.dropHint", "Glisser un accessoire sur un emplacement")}
              onMouseDown={e => {
                if (e.button !== 0 || !slot.installed) return;
                e.preventDefault();
                onSelectInstalled(slot.installed.hash);
                setPulling({ slot: slot.id, option: slot.installed, x: e.clientX, y: e.clientY, startX:e.clientX, startY:e.clientY, moved: false });
              }}
            >
              {slot.installed
                ? <>
                    <AttachmentImage option={slot.installed} />
                    
                  </>
                : <span className={styles.cardEmpty}>+</span>}
            </div>
          </div>
        );
      })}

      {pulling?.moved && (
        <div className={styles.ghost} style={{ left: pulling.x, top: pulling.y }}>
          <AttachmentImage option={pulling.option} />
        </div>
      )}


    </div>
  );
};

export default WeaponAttachments;
