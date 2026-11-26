import styles from "./PlayerPreview.module.scss"
import textToStyled from "../utils/textToStyled";
interface PlayerPreviewProps {
    image?: string,
    color: string,
    bans?: number,
    warns?: number,
    playerData?: {
        type: string,
        iconUrl: string,
        label: string,
        value: string,
    }[],
    statistics?: any
}

// fw : racine de NOTRE CDN (convar fw_cdn_url, D-115), transmise par vui.lua ({ action: "fw:config" }).
let cdnBase = "";
window.addEventListener("message", (e: MessageEvent<{ action?: string; data?: { cdnUrl?: string } }>) => {
    if (e.data?.action === "fw:config" && typeof e.data.data?.cdnUrl === "string") cdnBase = e.data.data.cdnUrl.replace(/\/?$/, "/");
});
const getCdnUrl = (path: string, name: string) => `${cdnBase}${path}/${name}`;
const getIconUrl = (iconUrl: string) => iconUrl.includes("/") ? `${cdnBase}${iconUrl}` : getCdnUrl("assets/xmenu/icon", iconUrl);

const PlayerPreview = ({image, playerData, statistics, color, bans = 0, warns = 0}: PlayerPreviewProps) => {
    return (
        <div className={styles.panelPlayer} style={{
            "--before-color": `#${Number(color).toString(16).padStart(6, "0")}`,
        } as React.CSSProperties}>
            <div className={styles.panelPlayer__header}>
                <div className={styles.panelPlayer__header__mugshot}>
                    <img src={image ? image : getCdnUrl("mugshot", "Aucun.png")} alt=""/>
                    {statistics?.[0] && (
                        <span style={{
                            width: `${parseFloat(statistics[0][1]) / 2}%`,
                            height: '5px',
                            background: statistics[0][0] === "Vie" ? "#36C95A" : "blue",
                            display: 'block',
                            marginTop: '-2px',
                        }} />
                    )}
                </div>

                <div className={styles.panelPlayer__header__data}>
                    {
                        playerData && playerData.filter(data => data.type === "header").map((data, i) => (
                            <div key={i} className={styles.panelPlayer__header__data__item}>
                                <img src={getIconUrl(data.iconUrl)} alt=""/>
                                <p>{textToStyled(data.value || "")}</p>
                            </div>
                        ))
                    }
                    <div className={styles.panelPlayer__header__data__item}>
                        <img src={getCdnUrl("assets/animations", "hamer.svg")} alt=""/>
                        <p>{bans} ban &nbsp; {warns} warn</p>
                    </div>
                </div>

            </div>
            <div className={styles.panelPlayer__body}>
                {
                    playerData && playerData.filter(data => data.type === "body").map((data, i) => (
                        <div key={i} className={styles.panelPlayer__body__item}>
                            <img src={getIconUrl(data.iconUrl)} alt=""/>
                            <p>{textToStyled(data.label || "")}</p>
                            <p>{textToStyled(data.value || "")}</p>
                        </div>
                    ))
                }
            </div>
        </div>
    );
};

export default PlayerPreview;
