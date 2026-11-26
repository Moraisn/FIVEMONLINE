import { INotificationPresetProps } from "@/features/Hud/types";
import React from "react";
import { useT } from "@/i18n";

export const AntiCheat: React.FC<INotificationPresetProps> = (props) => {
    const t = useT();
    const isYellow = props.typeannonce === 'jaune';

    const cardBg = isYellow
        ? 'linear-gradient(90deg, rgba(170, 120, 25, 0.95) 0%, rgba(110, 75, 15, 0.95) 100%)'
        : 'linear-gradient(90deg, rgba(170, 30, 30, 0.95) 0%, rgba(105, 18, 18, 0.95) 100%)';
    const imgBg = isYellow ? 'rgba(150, 100, 20, 1)' : 'rgba(150, 25, 25, 1)';
    const infosBg = 'linear-gradient(90deg, rgba(0, 0, 0, 0.22) 0%, rgba(0, 0, 0, 0.04) 100%)';

    return (
        <div className="_notification showAnnonce" style={{ background: cardBg, position: 'relative' }}>
            <div className="img" style={{ background: imgBg }}>
                <img src={props.logo || 'https://cdn.visionrp.fr/assets/hud/notifications/vision.webp'} />
            </div>
            <div className="infos" style={{ background: infosBg }}>
                <div className="name" style={{ paddingRight: 50 }}>{t("hud.notificationsPreset.antiCheat.title")}</div>
                <div style={{ marginBottom: 3 }}>
                    <span
                        style={{
                            display: 'inline-block',
                            padding: '2px 8px',
                            background: 'rgba(0, 0, 0, 0.4)',
                            borderRadius: 3,
                            color: '#fff',
                            fontFamily: 'Montserrat',
                            fontSize: 10,
                            fontWeight: 700,
                            lineHeight: 1.2,
                        }}
                    >
                        {props.name || props.labeltype || t("hud.notificationsPreset.antiCheat.player")}
                    </span>
                </div>
                <div
                    className="message"
                    style={{
                        color: 'rgba(255, 255, 255, 0.92)',
                        fontFamily: 'Montserrat',
                        fontSize: 10,
                        lineHeight: 1.3,
                    }}
                >
                    {props.parsedContent || (props as any).content || ''}
                </div>
            </div>
            {props.title && (
                <div
                    style={{
                        position: 'absolute',
                        top: 6,
                        right: 8,
                        zIndex: 4,
                        color: 'rgba(255, 255, 255, 0.7)',
                        fontFamily: 'Montserrat',
                        fontSize: 9,
                        fontWeight: 600,
                        letterSpacing: '0.04em',
                    }}
                >
                    {props.title}
                </div>
            )}
        </div>
    );
};
