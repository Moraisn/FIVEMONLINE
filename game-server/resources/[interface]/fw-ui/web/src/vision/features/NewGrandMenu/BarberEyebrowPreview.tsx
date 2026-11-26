import React, {useId} from "react";

interface BrowPreset {
    x1: number;
    x2: number;
    y1: number;
    ym: number;
    y2: number;
    t1: number;
    tm: number;
    t2: number;
    cuts?: number[];
    feathered?: boolean;
    fade?: boolean;
}

// Une silhouette originale par overlay GTA. Les formes sont dessinées en SVG
// et ne dépendent d'aucune ancienne capture ou image du CDN.
const BROW_PRESETS: BrowPreset[] = [
    {x1: 24, x2: 151, y1: 34, ym: 22, y2: 31, t1: 8, tm: 11, t2: 3},
    {x1: 30, x2: 157, y1: 37, ym: 18, y2: 27, t1: 5, tm: 9, t2: 2},
    {x1: 21, x2: 159, y1: 31, ym: 25, y2: 18, t1: 12, tm: 10, t2: 2},
    {x1: 29, x2: 151, y1: 40, ym: 17, y2: 23, t1: 7, tm: 12, t2: 3},
    {x1: 35, x2: 151, y1: 35, ym: 22, y2: 32, t1: 4, tm: 7, t2: 2},
    {x1: 23, x2: 159, y1: 40, ym: 27, y2: 18, t1: 6, tm: 9, t2: 2},
    {x1: 38, x2: 151, y1: 36, ym: 15, y2: 31, t1: 5, tm: 11, t2: 2},
    {x1: 22, x2: 156, y1: 41, ym: 32, y2: 25, t1: 3, tm: 4, t2: 2},
    {x1: 27, x2: 160, y1: 42, ym: 16, y2: 21, t1: 10, tm: 14, t2: 3},
    {x1: 20, x2: 149, y1: 29, ym: 25, y2: 35, t1: 9, tm: 10, t2: 5},
    {x1: 28, x2: 155, y1: 41, ym: 13, y2: 35, t1: 7, tm: 12, t2: 3},
    {x1: 45, x2: 143, y1: 35, ym: 25, y2: 31, t1: 11, tm: 13, t2: 2},
    {x1: 22, x2: 154, y1: 37, ym: 21, y2: 27, t1: 8, tm: 11, t2: 3, cuts: [83, 96]},
    {x1: 25, x2: 155, y1: 34, ym: 24, y2: 29, t1: 2, tm: 3, t2: 1.5},
    {x1: 30, x2: 157, y1: 38, ym: 20, y2: 25, t1: 3, tm: 4, t2: 1.5},
    {x1: 42, x2: 146, y1: 38, ym: 25, y2: 30, t1: 4, tm: 5, t2: 2},
    {x1: 24, x2: 157, y1: 30, ym: 27, y2: 27, t1: 6, tm: 6, t2: 3},
    {x1: 23, x2: 153, y1: 34, ym: 22, y2: 31, t1: 9, tm: 11, t2: 4},
    {x1: 21, x2: 155, y1: 35, ym: 22, y2: 30, t1: 13, tm: 15, t2: 5, feathered: true},
    {x1: 20, x2: 151, y1: 39, ym: 19, y2: 34, t1: 11, tm: 14, t2: 6, feathered: true},
    {x1: 20, x2: 158, y1: 31, ym: 25, y2: 29, t1: 16, tm: 17, t2: 7},
    {x1: 27, x2: 153, y1: 35, ym: 23, y2: 30, t1: 7, tm: 9, t2: 3},
    {x1: 19, x2: 159, y1: 40, ym: 17, y2: 25, t1: 12, tm: 15, t2: 4},
    {x1: 29, x2: 155, y1: 37, ym: 20, y2: 27, t1: 6, tm: 8, t2: 2},
    {x1: 18, x2: 157, y1: 34, ym: 23, y2: 31, t1: 17, tm: 18, t2: 8, feathered: true},
    {x1: 22, x2: 160, y1: 38, ym: 18, y2: 25, t1: 9, tm: 12, t2: 3, feathered: true},
    {x1: 27, x2: 157, y1: 39, ym: 16, y2: 29, t1: 8, tm: 12, t2: 3, feathered: true},
    {x1: 7, x2: 157, y1: 36, ym: 23, y2: 31, t1: 10, tm: 12, t2: 4},
    {x1: 32, x2: 173, y1: 41, ym: 18, y2: 12, t1: 7, tm: 10, t2: 1.5},
    {x1: 21, x2: 155, y1: 36, ym: 21, y2: 27, t1: 9, tm: 12, t2: 3, cuts: [88, 100, 112]},
    {x1: 28, x2: 157, y1: 42, ym: 13, y2: 30, t1: 7, tm: 12, t2: 3, cuts: [82, 95]},
    {x1: 21, x2: 155, y1: 37, ym: 20, y2: 28, t1: 9, tm: 12, t2: 3, cuts: [61, 84, 108]},
    {x1: 25, x2: 158, y1: 36, ym: 22, y2: 29, t1: 10, tm: 12, t2: 2, fade: true},
    {x1: 24, x2: 157, y1: 38, ym: 20, y2: 27, t1: 8, tm: 11, t2: 3, cuts: [103]},
];

function browPath(p: BrowPreset): string {
    const middle = (p.x1 + p.x2) / 2;
    const span = p.x2 - p.x1;
    const quarter = span * 0.24;
    const innerX = p.x1 + 2;
    const tailX = p.x2 - 3;

    return [
        `M ${innerX} ${p.y1}`,
        `C ${p.x1 + quarter} ${p.y1 - 2.5}, ${middle - quarter * 0.72} ${p.ym}, ${middle} ${p.ym}`,
        `C ${middle + quarter * 0.72} ${p.ym}, ${p.x2 - quarter} ${p.y2 - 1.5}, ${tailX} ${p.y2}`,
        `Q ${p.x2 + 1} ${p.y2 + p.t2 * 0.48}, ${tailX} ${p.y2 + p.t2}`,
        `C ${p.x2 - quarter} ${p.y2 + p.t2 + 1.2}, ${middle + quarter * 0.72} ${p.ym + p.tm}, ${middle} ${p.ym + p.tm}`,
        `C ${middle - quarter * 0.72} ${p.ym + p.tm}, ${p.x1 + quarter} ${p.y1 + p.t1 + 1.5}, ${innerX} ${p.y1 + p.t1}`,
        `Q ${p.x1 - 2} ${p.y1 + p.t1 * 0.5}, ${innerX} ${p.y1}`,
        "Z",
    ].join(" ");
}

function browCurveValue(start: number, middle: number, end: number, progress: number): number {
    if (progress <= 0.5) {
        const localProgress = progress * 2;
        const eased = localProgress * localProgress * (3 - 2 * localProgress);
        return start + (middle - start) * eased;
    }

    const localProgress = (progress - 0.5) * 2;
    const eased = localProgress * localProgress * (3 - 2 * localProgress);
    return middle + (end - middle) * eased;
}

interface BarberEyebrowPreviewProps {
    number: string | number;
}

const BarberEyebrowPreview: React.FC<BarberEyebrowPreviewProps> = ({number}) => {
    const numericNumber = Number(number);
    const presetIndex = Number.isFinite(numericNumber)
        ? Math.abs(Math.trunc(numericNumber)) % BROW_PRESETS.length
        : 0;
    const preset = BROW_PRESETS[presetIndex];
    const path = browPath(preset);
    const uid = useId().replace(/:/g, "");
    const browClipId = `eyebrow-brow-${uid}`;
    const browMaskId = `eyebrow-mask-${uid}`;
    const browGradientId = `eyebrow-fill-${uid}`;
    const hairCount = preset.feathered ? 42 : 34;

    return (
        <div className="barberEyebrowPreview" aria-label={`Sourcils ${number}`}>
            <svg viewBox="0 0 180 66" role="img" aria-hidden="true">
                <defs>
                    <clipPath id={browClipId}>
                        <path d={path}/>
                    </clipPath>
                    <mask id={browMaskId} maskUnits="userSpaceOnUse" x="0" y="0" width="180" height="66">
                        <rect x="0" y="0" width="180" height="66" fill="#fff"/>
                        {preset.cuts?.map((cut, index) => (
                            <path
                                d={`M ${cut - 5} 10 L ${cut + 5} 52`}
                                key={`${cut}-${index}`}
                                fill="none"
                                stroke="#000"
                                strokeWidth="4.2"
                                strokeLinecap="round"
                            />
                        ))}
                    </mask>
                    <linearGradient id={browGradientId} x1="0" y1="0" x2="1" y2="0">
                        <stop offset="0" stopColor="#f5f5f5" stopOpacity={preset.fade ? 0.84 : 0.92}/>
                        <stop offset="0.42" stopColor="#f5f5f5" stopOpacity="0.92"/>
                        <stop offset="1" stopColor="#f5f5f5" stopOpacity={preset.fade ? 0.78 : 0.92}/>
                    </linearGradient>
                </defs>

                <g mask={`url(#${browMaskId})`}>
                    <path className="eyebrowShape" d={path} fill={`url(#${browGradientId})`}/>
                    <g className="eyebrowHairs" clipPath={`url(#${browClipId})`}>
                        {Array.from({length: hairCount}, (_, index) => {
                            const progress = index / Math.max(1, hairCount - 1);
                            const x = preset.x1 + (preset.x2 - preset.x1) * progress;
                            const topY = browCurveValue(preset.y1, preset.ym, preset.y2, progress);
                            const thickness = browCurveValue(preset.t1, preset.tm, preset.t2, progress);
                            const irregularity = Math.sin(index * 1.73) * 0.45;
                            const lean = (1 - progress) * (preset.feathered ? 4.4 : 3.1) + 0.9;
                            const rootY = topY + thickness * 0.92 + irregularity;
                            const tipY = topY + thickness * 0.08 - irregularity * 0.45;

                            return (
                                <path
                                    key={index}
                                    d={`M ${x - 1.2} ${rootY} Q ${x + lean * 0.35} ${(rootY + tipY) / 2}, ${x + lean} ${tipY}`}
                                />
                            );
                        })}
                    </g>
                </g>
            </svg>
        </div>
    );
};

export default BarberEyebrowPreview;
