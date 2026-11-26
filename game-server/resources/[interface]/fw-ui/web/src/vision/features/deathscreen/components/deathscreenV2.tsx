import { fetchNui } from "@/hook";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useT } from "@/i18n";

interface DeathData {
    visible?: boolean;
    timer: number;
    id: number;
}

interface Props {
    data: DeathData | null;
}

const SkullIcon = (
    <svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden>
        <path
            d="M32 6c-11.5 0-21 8.3-21 19.2 0 5.8 2.8 10.8 7.2 14.2v5.1c0 2 1.3 3.8 3.2 4.5l2.8 1v5a3 3 0 0 0 3 3h2.5v-6h4.6v6h2.5a3 3 0 0 0 3-3v-5l2.8-1a4.8 4.8 0 0 0 3.2-4.5v-5.1c4.4-3.4 7.2-8.4 7.2-14.2C53 14.3 43.5 6 32 6Zm-9 23.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7Zm9 4.5-2.4 5.4a1.4 1.4 0 0 0 1.3 2h2.2a1.4 1.4 0 0 0 1.3-2L32 34Zm9-4.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7Z"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinejoin="round"
        />
    </svg>
);

const DeathScreenV2: React.FC<Props> = ({ data }) => {
    const t = useT();
    const [timer, setTimer] = useState<number>(data?.timer ?? 0);
    const [reportOpen, setReportOpen] = useState(false);
    const [report, setReport] = useState("");
    const [reportError, setReportError] = useState(false);

    useEffect(() => {
        if (typeof data?.timer === "number") setTimer(data.timer);
    }, [data?.timer]);

    const isCounting = useMemo(() => (data?.visible ?? true) && timer > 0, [data?.visible, timer]);

    useEffect(() => {
        if (!isCounting) return;
        const interval = setInterval(() => {
            setTimer(prev => (prev <= 0 ? 0 : prev - 1));
        }, 1000);
        return () => clearInterval(interval);
    }, [isCounting]);

    const secondsToTime = useCallback(() => {
        const total = Math.max(0, Math.floor(timer ?? 0));
        const minutes = Math.floor(total / 60).toString().padStart(2, "0");
        const seconds = (total % 60).toString().padStart(2, "0");
        return `${minutes}:${seconds}`;
    }, [timer]);

    const handleEmergency = () => fetchNui("nui:deathscreen:callemergency");
    const handleRespawn = () => {
        if (timer <= 0) fetchNui("nui:deathscreen:respawn");
    };
    const handleReport = () => {
        setReportOpen(prev => !prev);
        setReportError(false);
    };
    const handleSendReport = () => {
        if (report.trim().split(/\s+/).filter(Boolean).length < 4) {
            setReportError(true);
            return;
        }
        fetchNui("nui:deathscreen:send-report", { report: report.trim() });
        setReport("");
        setReportError(false);
        setReportOpen(false);
    };

    return (
        <div className="deathscreenV2">
            <div className="deathscreenV2__content">
                <div className="deathscreenV2__skull">{SkullIcon}</div>
                <div className="deathscreenV2__status">
                    <span className="deathscreenV2__statusLight">{t("deathscreen.v2.youAre")}</span>
                    <span className="deathscreenV2__statusStrong">{t("deathscreen.v2.unconscious")}</span>
                </div>
                <div className="deathscreenV2__timer">{secondsToTime()}</div>
                <div className="deathscreenV2__actions">
                    <button
                        type="button"
                        className="deathscreenV2__action"
                        onClick={handleEmergency}
                    >
                        {t("deathscreen.v2.emergencyAlerted")}
                    </button>
                    <button
                        type="button"
                        className={`deathscreenV2__action${timer > 0 ? ' deathscreenV2__action--disabled' : ''}`}
                        onClick={handleRespawn}
                        disabled={timer > 0}
                    >
                        {t("deathscreen.v2.respawn")}
                    </button>
                    <button
                        type="button"
                        className={`deathscreenV2__action deathscreenV2__action--report${reportOpen ? ' deathscreenV2__action--reportActive' : ''}`}
                        onClick={handleReport}
                    >
                        {t("deathscreen.v2.report")}
                    </button>
                </div>
                {reportOpen && (
                    <div className="deathscreenV2__report">
                        <textarea
                            className="deathscreenV2__reportInput"
                            placeholder={t("deathscreen.report.placeholder")}
                            value={report}
                            onChange={(e) => setReport(e.target.value)}
                        />
                        {reportError && <div className="deathscreenV2__reportError">{t("deathscreen.report.errorMinWords")}</div>}
                        <button
                            type="button"
                            className="deathscreenV2__action deathscreenV2__action--report deathscreenV2__reportSend"
                            onClick={handleSendReport}
                        >
                            {t("deathscreen.report.send")}
                        </button>
                    </div>
                )}
            </div>
        </div>
    );
};

export default DeathScreenV2;
