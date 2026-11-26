// Menu Échap repris de Vision (D-114, D-117) — écran d'accueil.
// fw : pages boutique (véhicules, armes, packs, premium, monnaie) prévues en phase 3 (D-117) et bloquées
// tant que V-5 n'est pas levé ; mode « store » (visiteur showcase) non repris ; pas de sélection de
// personnage (un personnage par compte pour l'instant). Les tuiles correspondantes sont affichées
// « Bientôt » et désactivées (aucun bouton présenté comme fonctionnel s'il ne l'est pas).
import "./style/style.scss";
import "./style/home-v3.scss";
import React, { useEffect, useRef, useState } from "react";
import { fetchNui } from "@hooks/fetchNui";
import { useEscapeKey, useEnterKey } from "@hooks/useKeys";
import { playBoutiqueEnter, playBoutiqueLeave, playOnHoverSound } from "@/utils/playSound";
import { getCdnUrl, getCdnUrl2, isEnvBrowser } from "@utils/misc";
import { useNuiEvent } from "@hooks/nuiEvent";
import { useT } from "@/i18n";
import identity from "../../../../../../../../../packages/shared-config/identity.json";

const EscapeMenu: React.FC = () => {
    const t = useT();
    const [isSupportOpen, setIsSupportOpen] = useState(false);
    const [report, setReport] = useState("");
    const [visible, setVisible] = useState(false);
    const [isErrorShown, setIsErrorShown] = useState(false);
    const wasVisible = useRef(false);

    // fw : visuels servis par notre CDN (D-115), mêmes fichiers que Vision.
    const escPersonnage = getCdnUrl2("assets/rework-20261009/ui-assets--escapemenu--personnage-v3.webp");
    const escShop = getCdnUrl2("assets/rework-20261009/ui-assets--escapemenu--boutique-vehicle-v3.webp");
    const escMap = getCdnUrl("assets/escapemenu", "map.png");
    const escSetting = getCdnUrl("assets/escapemenu", "setting.png");

    useEffect(() => {
        if (visible !== wasVisible.current) {
            if (visible) playBoutiqueEnter();
            else playBoutiqueLeave();
            wasVisible.current = visible;
        }
    }, [visible]);

    useNuiEvent<boolean>("nui:escape-menu:visible", (status) => {
        setVisible(status);
        setIsSupportOpen(false);
        setIsErrorShown(false);
    });

    useEscapeKey(() => {
        if (!visible) return;
        fetchNui("nui:escape-menu:close");
        setVisible(false);
        setIsSupportOpen(false);
    }, visible, "keydown");

    useEnterKey(() => {
        if (isSupportOpen) handleSupport();
    });

    const handleMap = () => {
        fetchNui("nui:escape-menu:open-map");
        playBoutiqueEnter();
    };

    const handleOptions = () => {
        fetchNui("nui:escape-menu:open-options");
        playBoutiqueEnter();
    };

    const handleSupport = () => {
        playBoutiqueEnter();
        if (isSupportOpen) {
            // fw : même règle que Vision (4 mots minimum) ; le serveur borne aussi la longueur (5 à 500).
            if (report.trim().split(/\s+/).length < 4) {
                setIsErrorShown(true);
                return;
            }
            fetchNui("nui:escape-menu:send-report", { report: report.trim().slice(0, 500) });
            setIsSupportOpen(false);
            setIsErrorShown(false);
            setReport("");
        } else setIsSupportOpen(true);
    };

    if (!visible) return null;

    return (
        <>
            {isEnvBrowser() && <div className="escape-preview-blur" />}
            <div className="MenuEscape MenuEscape--v3">
                <div className="MenuEscape__container">
                    <div className="MenuEscape__containerrow">
                        <div className="MenuEscape__container__Items fwSoon" aria-disabled="true">
                            <h1>{t("escapeMenu.menu.character")}</h1>
                            <img src={escPersonnage} draggable={false} />
                            <span className="fwSoonBadge">Bientôt</span>
                        </div>
                        <div className="MenuEscape__container__Items" onMouseEnter={playOnHoverSound} onClick={handleMap}>
                            <h1>{t("escapeMenu.menu.map")}</h1>
                            <img src={escMap} draggable={false} />
                        </div>
                        <div className="MenuEscape__container__Items fwSoon" aria-disabled="true">
                            <h1>{t("escapeMenu.menu.shop")}</h1>
                            <img src={escShop} draggable={false} />
                            <span className="fwSoonBadge">Bientôt</span>
                        </div>
                    </div>
                    <div className="MenuEscape__containercolumn">
                        <div className="MenuEscape__container__Items" onMouseEnter={playOnHoverSound} onClick={handleOptions}>
                            <h1>{t("escapeMenu.menu.settings")}</h1>
                            <img src={escSetting} draggable={false} />
                        </div>
                        {isSupportOpen ? (
                            <div className="SupportReport">
                                <div className="SupportReport__container">
                                    <h1>{t("escapeMenu.support.title")}</h1>
                                    <textarea
                                        value={report}
                                        maxLength={500}
                                        onChange={(e) => setReport(e.target.value)}
                                        onClick={(e) => e.stopPropagation()}
                                        placeholder={t("escapeMenu.support.placeholder")}
                                    />
                                    {isErrorShown && <div className="error">{t("escapeMenu.support.errorMinWords")}</div>}
                                    <div className="button" onClick={handleSupport}>{t("escapeMenu.support.reportButton")}</div>
                                </div>
                            </div>
                        ) : (
                            <div className="MenuEscape__container__Items" onMouseEnter={playOnHoverSound} onClick={handleSupport}>
                                <h1>{t("escapeMenu.menu.support")}</h1>
                                {/* fw : le visuel Vision porte son logo → sigle du projet (identity.json). */}
                                <div className="fwSupportMark">{identity.shortName}</div>
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </>
    );
};

export default EscapeMenu;
