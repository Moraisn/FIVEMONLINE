import { useEffect, useRef, type CSSProperties } from 'react';
import { isEnvBrowser } from '@/utils/misc';
import { createStudioGameBlur, STUDIO_BLUR } from './studioGameBlur';

export default function StudioMenuBlur() {
    const canvas = useRef<HTMLCanvasElement>(null);
    const browserPreview = isEnvBrowser();

    useEffect(() => {
        if (browserPreview || !canvas.current) return;
        const element = canvas.current;
        let release = () => {};
        const start = () => {
            release();
            release = () => {};
            try {
                release = createStudioGameBlur(element);
            } catch (error) {
                console.warn('[Character studio] Game blur unavailable:', error);
            }
        };
        const onLost = (event: Event) => {
            event.preventDefault();
            release();
            release = () => {};
        };
        element.addEventListener('webglcontextlost', onLost);
        element.addEventListener('webglcontextrestored', start);
        start();
        return () => {
            element.removeEventListener('webglcontextlost', onLost);
            element.removeEventListener('webglcontextrestored', start);
            release();
        };
    }, [browserPreview]);

    return <div
        className={`studioMenuBlur${browserPreview ? ' studioMenuBlur--preview' : ''}`}
        style={{ '--studio-blur-radius': `${STUDIO_BLUR.radius}px` } as CSSProperties}
        aria-hidden="true"
    >
        {!browserPreview && <canvas ref={canvas} />}
    </div>;
}
