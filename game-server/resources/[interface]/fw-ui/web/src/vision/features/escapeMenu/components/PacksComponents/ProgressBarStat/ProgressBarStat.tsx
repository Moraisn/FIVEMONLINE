// ProgressBarStat.tsx
import React from "react";
import "./ProgressBarStat.scss";

interface Props {
    label: string;
    baseValue: number;
    modifiedValue: number;
    max: number;
    /** Facteur pour amplifier la barre verte (défaut = 1) */
    deltaFactor?: number;
}

const ProgressBarStat: React.FC<Props> = ({
                                              label,
                                              baseValue,
                                              modifiedValue,
                                              max,
                                              deltaFactor = 1,      // 1 = pas de scale, 2 = double, etc.
                                          }) => {
    if (max <= 0) return null;

    // Pourcentage de la barre blanche
    const basePct = Math.min(100, (baseValue / max) * 100);

    // Pourcentage de la différence
    const rawDeltaPct = ((modifiedValue - baseValue) / max) * 100;
    const deltaPct = Math.abs(rawDeltaPct);

    // On amplifie
    const amplifiedDeltaPct = Math.min(deltaPct * deltaFactor, 100 - basePct);

    // Couleur de la surcouche
    const deltaColor = rawDeltaPct >= 0 ? "#2EBD53" : "#D0342A";

    return (
        <div className="progress-bar-stat">
            <p className="label">{label}</p>
            <div className="bar-container">
                <div className="bar-bg" />
                <div className="bar-base" style={{ width: `${basePct}%` }} />
                {amplifiedDeltaPct > 0 && (
                    <div
                        className="bar-delta"
                        style={{
                            left: `${basePct}%`,
                            width: `${amplifiedDeltaPct}%`,
                            backgroundColor: deltaColor,
                        }}
                    />
                )}
            </div>
        </div>
    );
};

export default ProgressBarStat;
