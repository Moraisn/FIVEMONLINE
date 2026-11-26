import { fetchNui } from "@/hook";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useT } from "@/i18n";

interface DeathData {
    visible?: boolean;
    timer: number;
    id: number;
    isAdmin?: boolean;
}

interface Props {
    data: DeathData | null;
}

interface RollingDigitProps {
    digit: string;
}

const RollingDigit: React.FC<RollingDigitProps> = ({ digit }) => {
    const [displayedDigit, setDisplayedDigit] = useState(digit);
    const [targetDigit, setTargetDigit] = useState(digit);
    const [phase, setPhase] = useState<"idle" | "out" | "in">("idle");

    useEffect(() => {
        if (digit === displayedDigit) return;
        setTargetDigit(digit);
        if (phase === "idle") setPhase("out");
    }, [digit, displayedDigit, phase]);

    const finishOutgoing = () => {
        setDisplayedDigit(targetDigit);
        setPhase("in");
    };

    const finishIncoming = () => {
        setPhase("idle");
    };

    return (
        <div className="deathscreenV3__digit">
            {phase === "out" && (
                <span className="deathscreenV3__digitPrevious" onAnimationEnd={finishOutgoing}>
                    {displayedDigit}
                </span>
            )}
            {phase === "in" && (
                <span className="deathscreenV3__digitCurrent" onAnimationEnd={finishIncoming}>
                    {displayedDigit}
                </span>
            )}
            {phase === "idle" && <span className="deathscreenV3__digitStatic">{displayedDigit}</span>}
        </div>
    );
};

const DeathScreenV3: React.FC<Props> = ({ data }) => {
    const t = useT();
    const [timer, setTimer] = useState(data?.timer ?? 0);

    useEffect(() => {
        if (typeof data?.timer === "number") setTimer(data.timer);
    }, [data?.timer]);

    const isCounting = useMemo(() => (data?.visible ?? true) && timer > 0, [data?.visible, timer]);

    useEffect(() => {
        if (!isCounting) return;
        const interval = window.setInterval(() => {
            setTimer(previous => Math.max(0, previous - 1));
        }, 1000);
        return () => window.clearInterval(interval);
    }, [isCounting]);

    const callStaff = useCallback(() => {
        fetchNui("nui:deathscreen:send-report", { report: "" });
    }, []);

    const callEms = useCallback(() => {
        fetchNui("nui:deathscreen:callemergency");
    }, []);

    const revive = useCallback(() => {
        if (timer <= 0) fetchNui("nui:deathscreen:respawn");
    }, [timer]);

    useEffect(() => {
        const handleKeyDown = (event: KeyboardEvent) => {
            switch (event.key.toLowerCase()) {
                case "s":
                    callStaff();
                    break;
                case "e":
                    callEms();
                    break;
                case "a":
                    revive();
                    break;
            }
        };
        window.addEventListener("keydown", handleKeyDown);
        return () => window.removeEventListener("keydown", handleKeyDown);
    }, [callEms, callStaff, revive]);

    const totalSeconds = Math.max(0, Math.floor(timer));
    const minutes = Math.floor(totalSeconds / 60).toString().padStart(2, "0");
    const seconds = (totalSeconds % 60).toString().padStart(2, "0");
    const timerDigits = `${minutes}:${seconds}`;

    return (
        <div className="deathscreenV3">
            <div className="deathscreenV3__timer" aria-label={timerDigits}>
                {timerDigits.split("").map((digit, index) => digit === ":" ? (
                    <span className="deathscreenV3__separator" key={`separator-${index}`}>:</span>
                ) : (
                    <RollingDigit digit={digit} key={`digit-${index}`} />
                ))}
            </div>

            <div className="deathscreenV3__titleSection">
                <h1 className="deathscreenV3__title">{t("deathscreen.message.youAre")} {t("deathscreen.message.unconscious")}</h1>
                <p className="deathscreenV3__description">
                    {t("deathscreen.v3.description")}
                </p>
            </div>

            <div className="deathscreenV3__actions">
                <div className="deathscreenV3__action" onClick={callStaff}>
                    <span className="deathscreenV3__actionText">{t("deathscreen.v3.callStaff")}</span>
                    <span className="deathscreenV3__actionKey">S</span>
                </div>
                <div className="deathscreenV3__action" onClick={callEms}>
                    <span className="deathscreenV3__actionText">{t("deathscreen.v3.callEms")}</span>
                    <span className="deathscreenV3__actionKey">E</span>
                </div>
                {timer <= 0 && (
                    <div className="deathscreenV3__action deathscreenV3__action--respawn" onClick={revive}>
                        <span className="deathscreenV3__actionText">{t("deathscreen.v3.respawn")}</span>
                        <span className="deathscreenV3__actionKey">A</span>
                    </div>
                )}
            </div>
        </div>
    );
};

export default DeathScreenV3;
