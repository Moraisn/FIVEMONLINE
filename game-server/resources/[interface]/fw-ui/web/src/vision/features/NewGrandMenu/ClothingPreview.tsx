import {useId, useState} from 'react';
import measurements from './clothingPreviewBounds.json';

type Measurement = {size: number[]; bounds: number[] | null; masks: number[][]};
const boundsByUrl: Record<string, Measurement> = measurements;
export function hasClothingPreview(src: string) {
    return !!boundsByUrl[src.split(/[?#]/, 1)[0]];
}

// SVG masks keep the source pixels and work without canvas/CORS access to the CDN.
export default function ClothingPreview({src, fallback, alt}: {src: string; fallback?: string; alt: string}) {
    const id = useId();
    const [failed, setFailed] = useState(false);
    const current = failed && fallback ? fallback : src;
    const measurement = boundsByUrl[current.split(/[?#]/, 1)[0]];
    const onError = () => { if (fallback && !failed) setFailed(true); };
    if (!measurement) return <img src={current} alt={alt} onError={onError}/>;
    if (!measurement.bounds) return <span className="clothingPreviewEmpty">Aperçu indisponible</span>;
    const [width, height] = measurement.size;
    return <svg className="clothingPreview" viewBox={measurement.bounds.join(' ')}
                preserveAspectRatio="xMidYMid meet" role="img" aria-label={alt}>
        <defs><mask id={id} maskUnits="userSpaceOnUse" x="0" y="0" width={width} height={height}>
            <rect width={width} height={height} fill="white"/>
            {measurement.masks.map(([x,y,w,h], i) => <rect key={i} x={x} y={y} width={w} height={h} fill="black"/>)}
        </mask></defs>
        <image href={current} width={width} height={height} mask={`url(#${id})`} onError={onError}/>
    </svg>;
}
