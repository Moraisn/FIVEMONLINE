import React, { useEffect, useState } from "react";
import "./style.scss";

interface JobBadgeProps {
    name: string;
    rankLabel: string;
    icon?: string;
    color?: string;
}

let LABEL_DISPLAY: Record<string, string> = {};
let labelPromise: Promise<Record<string, string>> | null = null;
const labelSubscribers: Set<() => void> = new Set();

const loadLabels = (): Promise<Record<string, string>> => {
    if (labelPromise) return labelPromise;
    labelPromise = fetch("config/job-labels.json")
        .then(r => r.ok ? r.json() : {})
        .then((data: Record<string, string>) => {
            LABEL_DISPLAY = data || {};
            labelSubscribers.forEach(cb => cb());
            return LABEL_DISPLAY;
        })
        .catch(() => ({} as Record<string, string>));
    return labelPromise;
};

loadLabels();

const JobBadge: React.FC<JobBadgeProps> = ({ name, rankLabel, icon, color }) => {
    const [, forceUpdate] = useState(0);
    useEffect(() => {
        const cb = () => forceUpdate(n => n + 1);
        labelSubscribers.add(cb);
        loadLabels();
        return () => { labelSubscribers.delete(cb); };
    }, []);

    const displayName = LABEL_DISPLAY[name] ?? name;
    const initial = displayName ? displayName.charAt(0).toUpperCase() : "?";

    return (
        <div className="job-badge">
            <div className="job-badge__icon">
                {icon ? (
                    <img src={icon} alt={name} />
                ) : (
                    <div
                        className="job-badge__avatar"
                        style={{ background: color || '#5e6cb6', borderColor: 'rgba(0, 0, 0, 0.5)' }}
                    >
                        <span>{initial}</span>
                    </div>
                )}
            </div>
            <div className="job-badge__info">
                <span className="job-badge__name">{displayName}</span>
                <span className="job-badge__rank">{rankLabel}</span>
            </div>
        </div>
    );
};

export default JobBadge;
