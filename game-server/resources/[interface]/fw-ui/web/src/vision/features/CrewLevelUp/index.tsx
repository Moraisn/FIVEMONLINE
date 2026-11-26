import React, { useCallback, useEffect, useState } from "react";
import { fetchNui, useNuiEvent } from "@/hook";
import { useT } from "@/i18n";
import { getCdnUrl, getCdnUrl2, withCdnCacheVersion } from "@utils/misc";
import { playBoutiqueEnter } from "@/utils/playSound";
import styles from "./CrewLevelUp.module.scss";

export type CrewLevelUpRewardKind = "money" | "weapon" | "item" | "vehicle" | "xp";

export interface CrewLevelUpReward {
    kind: CrewLevelUpRewardKind;
    label: string;
    value: string;
    /** URL absolue déjà résolue par le serveur — prioritaire si fournie. */
    image?: string;
    /** Nom d'item ou modèle de véhicule, pour reconstruire l'URL CDN. */
    icon?: string;
}

export interface CrewLevelUpPayload {
    crewLabel: string;
    crewType: string;
    rankKey: string;
    rankLabel: string;
    rewards: CrewLevelUpReward[];
}

/** Décalage maximum entre deux cartes de récompense, en ms (cascade). */
const CARD_STAGGER_MS = 90;
/** Départ de la cascade, en ms depuis le début de la séquence. */
const CARDS_START_MS = 900;
/**
 * Budget d'étalement de la cascade. Le pas se resserre quand il y a beaucoup de
 * cartes pour que la dernière soit posée avant l'activation du bouton.
 */
const CARDS_WINDOW_MS = 400;
/**
 * Fin de la mise en scène : avant ça l'écran ne se ferme pas, pour que personne
 * ne zappe ses récompenses. Doit rester aligné sur le delay du bouton en SCSS.
 */
const SEQUENCE_MS = 1450;
/**
 * Plafond d'affichage. Un rang peut être configuré avec 15 items ; au-delà on
 * garde MAX_CARDS - 1 cartes réelles et une carte de dépassement.
 */
const MAX_CARDS = 10;

const KIND_CLASS: Record<CrewLevelUpRewardKind, string> = {
    money: styles.kindMoney,
    weapon: styles.kindGold,
    item: styles.kindGold,
    vehicle: styles.kindGold,
    xp: styles.kindXp,
};

/*
 * Le serveur envoie toujours `label`, mais on ne l'affiche pas : la valeur
 * nomme déjà l'objet (« Fusil d'assaut », « 250 000 $ »). Toutes les cartes ont
 * donc la même structure — image + valeur — et gardent la même hauteur.
 */

/** Les cartes rétrécissent avec le nombre, sans descendre sous le lisible. */
const cardMetrics = (count: number): { width: string; scale: number } => {
    if (count <= 3) return { width: "20vh", scale: 1.05 };
    if (count <= 5) return { width: "18vh", scale: 1 };
    if (count <= 7) return { width: "15.5vh", scale: 0.9 };
    return { width: "13.5vh", scale: 0.82 };
};

const SVG_BASE = {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.6,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
};

const RewardIcon: React.FC<{ kind: CrewLevelUpRewardKind }> = ({ kind }) => {
    if (kind === "money") {
        return (
            <svg {...SVG_BASE}>
                <rect x="2.5" y="6" width="19" height="12" rx="2" />
                <circle cx="12" cy="12" r="2.6" />
                <path d="M6 9.5v5M18 9.5v5" />
            </svg>
        );
    }
    if (kind === "weapon") {
        return (
            <svg {...SVG_BASE}>
                <path d="M3 8h11.5v3.2h4.3a1.2 1.2 0 0 1 1.2 1.2V14h-3.4l-1.1 2.6h-3.6L11 14H8.4l-1.7 4H3.3l1.9-6.6H3z" />
            </svg>
        );
    }
    if (kind === "vehicle") {
        return (
            <svg {...SVG_BASE}>
                <path d="M3.5 16.5v-3l1.8-4.6A2 2 0 0 1 7.2 7.6h9.6a2 2 0 0 1 1.9 1.3l1.8 4.6v3" />
                <path d="M4.6 13.2h14.8" />
                <circle cx="7.4" cy="16.6" r="1.7" />
                <circle cx="16.6" cy="16.6" r="1.7" />
                <path d="M9.1 16.6h5.8" />
            </svg>
        );
    }
    if (kind === "xp") {
        return (
            <svg {...SVG_BASE}>
                <path d="M12 3.4l2.6 5.6 6.1.7-4.5 4.2 1.2 6.1L12 17l-5.4 3 1.2-6.1L3.3 9.7l6.1-.7z" />
            </svg>
        );
    }
    return (
        <svg {...SVG_BASE}>
            <path d="M12 3.2l8 4v9.6l-8 4-8-4V7.2z" />
            <path d="M4 7.2l8 4 8-4M12 11.2v9.6" />
        </svg>
    );
};

const DEFAULT_ICONS: Partial<Record<CrewLevelUpRewardKind, string>> = {
    money: "money",
};

/**
 * URL de l'image d'une récompense.
 *
 * L'URL envoyée par le serveur passe en premier : c'est elle qui porte les
 * rescreens, dont les noms en UUID ne sont pas déductibles du modèle.
 * Sinon on applique la convention CDN — `assets/vehicules` (français, comme
 * la gestion concessionnaire) pour les véhicules, `assets/items` sinon.
 *
 * Le CDN ne renvoie jamais 404 : un fichier absent est servi en 200 avec un
 * placeholder. On ne construit donc pas de chaîne de replis, elle ne serait
 * jamais atteinte ; on s'aligne sur le reste du jeu, qui affiche ce placeholder.
 */
const resolveRewardImage = (r: CrewLevelUpReward): string | null => {
    if (r.image) {
        if (r.kind !== "vehicle") return r.image;
        return withCdnCacheVersion(/^https?:\/\//i.test(r.image) ? r.image : getCdnUrl2(r.image));
    }
    // L'XP n'a pas d'item derrière : pictogramme sobre.
    if (r.kind === "xp") return null;
    const icon = (r.icon || DEFAULT_ICONS[r.kind] || "").trim().toLowerCase();
    if (!icon) return null;
    const image = getCdnUrl(r.kind === "vehicle" ? "assets/vehicules" : "assets/items", `${icon}.webp`);
    return r.kind === "vehicle" ? withCdnCacheVersion(image) : image;
};

/**
 * Visuel de la récompense. `onError` ne couvre plus que les vraies erreurs
 * réseau — une image manquante côté CDN arrive en 200 et s'affiche telle quelle.
 */
const RewardVisual: React.FC<{ reward: CrewLevelUpReward; className: string }> = ({ reward, className }) => {
    const [failed, setFailed] = useState(false);
    const src = resolveRewardImage(reward);

    if (!src || failed) {
        return (
            <div className={styles.cardVisual}>
                <span className={`${styles.cardIcon} ${className}`}>
                    <RewardIcon kind={reward.kind} />
                </span>
            </div>
        );
    }

    return (
        <div className={styles.cardVisual}>
            <img src={src} alt="" draggable={false} onError={() => setFailed(true)} />
        </div>
    );
};

const MoreIcon: React.FC = () => (
    <svg {...SVG_BASE}>
        <circle cx="5.5" cy="12" r="1.4" />
        <circle cx="12" cy="12" r="1.4" />
        <circle cx="18.5" cy="12" r="1.4" />
    </svg>
);

const DoubleChevron: React.FC = () => (
    <svg className={styles.chevronSvg} viewBox="0 0 48 34" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round">
        <path d="M6 16L24 4l18 12" />
        <path d="M6 30L24 18l18 12" />
    </svg>
);

const CrewLevelUp: React.FC = () => {
    const t = useT();
    const [visible, setVisible] = useState(false);
    const [data, setData] = useState<CrewLevelUpPayload | null>(null);
    // Incrémenté à chaque affichage : sert de clé de remount pour que les
    // keyframes CSS repartent du début, même sur un ré-affichage immédiat.
    const [runId, setRunId] = useState(0);
    const [ready, setReady] = useState(false);

    useNuiEvent<CrewLevelUpPayload>("nui:crewLevelUp:show", (payload) => {
        if (!payload) return;
        setData({
            crewLabel: payload.crewLabel || "",
            crewType: payload.crewType || "",
            rankKey: payload.rankKey || "",
            rankLabel: payload.rankLabel || payload.rankKey || "",
            rewards: Array.isArray(payload.rewards) ? payload.rewards : [],
        });
        setRunId((n) => n + 1);
        setReady(false);
        setVisible(true);
        playBoutiqueEnter();
    });

    useNuiEvent("nui:crewLevelUp:hide", () => {
        setVisible(false);
        setReady(false);
    });

    // La fermeture n'est armée qu'une fois la mise en scène terminée.
    useEffect(() => {
        if (!visible) {
            setReady(false);
            return;
        }
        const id = window.setTimeout(() => setReady(true), SEQUENCE_MS);
        return () => window.clearTimeout(id);
    }, [visible, runId]);

    const close = useCallback(() => {
        setVisible(false);
        setReady(false);
        fetchNui("nui:crewLevelUp:close").catch(() => {});
    }, []);

    // E valide comme en jeu, Échap sert de sortie de secours.
    useEffect(() => {
        if (!visible || !ready) return;
        const onKey = (e: KeyboardEvent) => {
            if (e.key === "e" || e.key === "E" || e.key === "Escape") {
                e.preventDefault();
                close();
            }
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [visible, ready, close]);

    if (!visible || !data) return null;

    const all = data.rewards;
    // Une carte par item / arme / véhicule : au-delà du plafond, la dernière
    // carte résume le reste.
    const overflow = all.length > MAX_CARDS ? all.length - (MAX_CARDS - 1) : 0;
    const shown = overflow > 0 ? all.slice(0, MAX_CARDS - 1) : all;
    const cardCount = shown.length + (overflow > 0 ? 1 : 0);
    const metrics = cardMetrics(cardCount);
    const stagger = cardCount > 1
        ? Math.min(CARD_STAGGER_MS, Math.floor(CARDS_WINDOW_MS / (cardCount - 1)))
        : 0;
    const rowVars = {
        "--card-w": metrics.width,
        "--card-scale": String(metrics.scale),
    } as React.CSSProperties;

    return (
        <div key={runId} className={styles.scrim}>
            <div className={styles.glow} />

            <div className={styles.center}>
                <div className={styles.chevron}>
                    <span className={styles.chevronHalo} />
                    <DoubleChevron />
                </div>

                <div className={styles.congrats}>{t("crewLevelUp.congrats")}</div>

                <div className={styles.levelUpWrap}>
                    <div className={styles.levelUp}>{t("crewLevelUp.levelUp")}</div>
                    {/* Calque de texte identique : l'éclat se joue en opacity sur les
                        glyphes eux-mêmes, jamais sur un rectangle de fond. */}
                    <div className={styles.levelUpShine} aria-hidden="true">{t("crewLevelUp.levelUp")}</div>
                </div>

                <div className={styles.nowLine}>{t("crewLevelUp.youAreNow")}</div>
                <div className={styles.rankBadge}>{data.rankLabel}</div>

                <div className={styles.separator} />

                {cardCount > 0 && (
                    <>
                        <div className={styles.rewardsTitle}>{t("crewLevelUp.rewardsTitle")}</div>
                        <div className={styles.rewardsRow} style={rowVars}>
                            {shown.map((r, i) => (
                                <div
                                    key={`${r.kind}-${i}`}
                                    className={styles.card}
                                    style={{ animationDelay: `${CARDS_START_MS + i * stagger}ms` }}
                                >
                                    <RewardVisual reward={r} className={KIND_CLASS[r.kind] || styles.kindGold} />
                                    <div className={`${styles.cardValue} ${KIND_CLASS[r.kind] || styles.kindGold}`}>
                                        {r.value}
                                    </div>
                                </div>
                            ))}

                            {overflow > 0 && (
                                <div
                                    className={`${styles.card} ${styles.cardMore}`}
                                    style={{ animationDelay: `${CARDS_START_MS + shown.length * stagger}ms` }}
                                >
                                    <div className={styles.cardVisual}>
                                        <span className={`${styles.cardIcon} ${styles.kindNeutral}`}>
                                            <MoreIcon />
                                        </span>
                                    </div>
                                    <div className={`${styles.cardValue} ${styles.kindNeutral}`}>
                                        {t("crewLevelUp.more", overflow)}
                                    </div>
                                </div>
                            )}
                        </div>
                    </>
                )}

                <button
                    className={`${styles.continue} ${ready ? styles.continueReady : ""}`}
                    onClick={ready ? close : undefined}
                    disabled={!ready}
                >
                    <span className={styles.key}>
                        <span className={styles.keyChar}>{t("crewLevelUp.key")}</span>
                    </span>
                    <span className={styles.label}>
                        <span className={styles.labelText}>{t("crewLevelUp.continue")}</span>
                    </span>
                </button>
            </div>

            <div className={styles.crewCorner}>
                <div className={styles.crewType}>{data.crewType}</div>
                <div className={styles.crewName}>{data.crewLabel}</div>
            </div>
        </div>
    );
};

export default CrewLevelUp;
