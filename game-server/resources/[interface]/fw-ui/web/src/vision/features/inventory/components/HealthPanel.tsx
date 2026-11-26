import React, { useCallback, useLayoutEffect, useRef, useState } from "react";
import { useNuiEvent } from "@hooks/nuiEvent";
import { fetchNui } from "@hooks/fetchNui";
import { useT } from "@/i18n";
import styles from "./HealthPanel.module.scss";

type Zone = "head" | "torso" | "arm_l" | "arm_r" | "leg_l" | "leg_r";
type View = "chair" | "os" | "fusion";

interface Bone { x: number; y: number; on: boolean }
interface HealthData { health: number; view: View; zones: Record<Zone, number> }

// pos = position de l'etiquette (% ecran). Marqueurs = os projetes en live (Lua).
// A affiner en jeu pour coller au ped.
const ZONES: { key: Zone; side: "l" | "r"; pos: { left: string; top: string } }[] = [
    { key: "head",  side: "r", pos: { left: "58%", top: "3%" } },
    { key: "torso", side: "r", pos: { left: "82%", top: "30%" } },
    { key: "arm_l", side: "l", pos: { left: "46%", top: "34%" } },
    { key: "arm_r", side: "r", pos: { left: "84%", top: "40%" } },
    { key: "leg_l", side: "l", pos: { left: "50%", top: "62%" } },
    { key: "leg_r", side: "r", pos: { left: "80%", top: "62%" } },
];

const VIEWS: View[] = ["chair", "fusion"];

const tier = (v: number): "ok" | "warn" | "crit" => (v >= 75 ? "ok" : v >= 40 ? "warn" : "crit");
const SEV_COLOR = { ok: "rgb(96, 200, 130)", warn: "rgb(235, 180, 60)", crit: "rgb(220, 80, 80)" };

const HealthPanel: React.FC = () => {
    const t = useT();
    const [data, setData] = useState<HealthData>({
        health: 100, view: "fusion",
        zones: { head: 100, torso: 100, arm_l: 100, arm_r: 100, leg_l: 100, leg_r: 100 },
    });
    const [bones, setBones] = useState<Partial<Record<Zone, Bone>>>({});
    const [paths, setPaths] = useState<Partial<Record<Zone, string>>>({});
    const calloutRefs = useRef<Partial<Record<Zone, HTMLDivElement | null>>>({});

    useNuiEvent<HealthData>("nui:inventory:health:open", (d) => { if (d) setData(d); });
    useNuiEvent<HealthData>("nui:inventory:health:data", (d) => { if (d) setData(d); });
    useNuiEvent<Partial<Record<Zone, Bone>>>("nui:inventory:health:bones", (b) => { if (b) setBones(b); });

    // Traits callout -> os projete, recalcules a chaque maj des os.
    useLayoutEffect(() => {
        const next: Partial<Record<Zone, string>> = {};
        for (const { key, side } of ZONES) {
            const b = bones[key];
            const el = calloutRefs.current[key];
            if (!b || !b.on || !el) { next[key] = ""; continue; }
            const r = el.getBoundingClientRect();
            const ax = ((side === "l" ? r.right : r.left) / window.innerWidth) * 100;
            const ay = ((r.top + r.height / 2) / window.innerHeight) * 100;
            next[key] = `M ${ax} ${ay} L ${b.x} ${b.y}`;
        }
        setPaths(next);
    }, [bones]);

    const setView = useCallback((v: View) => {
        setData(d => ({ ...d, view: v }));
        fetchNui("nui:inventory:health:setView", { view: v });
    }, []);

    const healthTier = tier(data.health);
    const healthColor = SEV_COLOR[healthTier];

    return (
        <div className={styles.overlay}>
            <svg className={styles.connectors} viewBox="0 0 100 100" preserveAspectRatio="none">
                {ZONES.map(({ key }) => (
                    <path
                        key={key}
                        d={paths[key] || ""}
                        fill="none"
                        stroke={SEV_COLOR[tier(data.zones[key] ?? 100)]}
                        strokeWidth="1.5"
                        vectorEffect="non-scaling-stroke"
                    />
                ))}
            </svg>

            <div className={styles.dots}>
                {ZONES.map(({ key }) => {
                    const b = bones[key];
                    if (!b || !b.on) return null;
                    return (
                        <div
                            key={key}
                            className={styles.dot}
                            style={{ left: `${b.x}%`, top: `${b.y}%`, background: SEV_COLOR[tier(data.zones[key] ?? 100)] }}
                        />
                    );
                })}
            </div>

            {ZONES.map(({ key, side, pos }) => {
                const val = data.zones[key] ?? 100;
                const tr = tier(val);
                return (
                    <div
                        key={key}
                        ref={el => { calloutRefs.current[key] = el; }}
                        className={`${styles.callout} ${side === "l" ? styles.sideL : styles.sideR} ${tr === "crit" ? styles.crit : ""}`}
                        style={{ left: pos.left, top: pos.top }}
                    >
                        <span className={styles.calloutLabel}>{t(`inventory.health.zone.${key}`)}</span>
                        <span className={styles.calloutValue} style={{ color: SEV_COLOR[tr] }}>{Math.round(val)}%</span>
                    </div>
                );
            })}

            <div className={styles.healthCard}>
                <div className={styles.healthHeader}>
                    <div className={styles.title}>
                        <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><path d="M12 21s-8-4.9-8-11a5 5 0 0 1 9-3 5 5 0 0 1 9 3c0 6.1-8 11-8 11z" /></svg>
                        <span>{t("inventory.health.button")}</span>
                    </div>
                    <div className={styles.viewToggle}>
                        {VIEWS.map(v => (
                            <button
                                key={v}
                                className={`${styles.vtBtn} ${data.view === v ? styles.active : ""}`}
                                onClick={() => setView(v)}
                            >
                                {t(`inventory.health.view.${v}`)}
                            </button>
                        ))}
                    </div>
                </div>
                <div className={styles.hcTop}>
                    <svg viewBox="0 0 24 24" width="18" height="18" fill={healthColor}><path d="M12 21s-8-4.9-8-11a5 5 0 0 1 9-3 5 5 0 0 1 9 3c0 6.1-8 11-8 11z" /></svg>
                    <span className={styles.hcPct} style={{ color: healthColor }}>{Math.round(data.health)}%</span>
                    <span className={styles.hcState}>{t(`inventory.health.state.${healthTier}`)}</span>
                </div>
                <div className={styles.hcBar}>
                    <span className={styles.hcMinMax}>0%</span>
                    <div className={styles.hcTrack}>
                        <div className={styles.hcFill} style={{ width: `${data.health}%`, background: healthColor }} />
                    </div>
                    <span className={styles.hcMinMax}>100%</span>
                </div>
                {data.health < 40 && (
                    <div className={styles.hcWarn}>
                        <svg viewBox="0 0 24 24" width="14" height="14" fill="rgb(220,80,80)"><path d="M12 2 1 21h22L12 2z" /></svg>
                        <span>{t("inventory.health.warn")}</span>
                    </div>
                )}
            </div>
        </div>
    );
};

export default HealthPanel;
