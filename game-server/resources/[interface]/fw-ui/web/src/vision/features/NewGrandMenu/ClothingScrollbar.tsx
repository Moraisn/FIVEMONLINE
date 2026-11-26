import {useEffect, useRef, useState, type RefObject} from 'react';
import {createPortal} from 'react-dom';

export default function ClothingScrollbar({target, itemCount, label = "Défilement des vêtements"}: {target: RefObject<HTMLDivElement>; itemCount: number; label?: string}) {
    const [metrics, setMetrics] = useState({left: 0, top: 0, height: 0, thumb: 0, offset: 0, max: 0, value: 0, show: false});
    const [dragging, setDragging] = useState(false);
    const drag = useRef<{y: number; scroll: number} | null>(null);
    useEffect(() => {
        const el = target.current;
        if (!el) return;
        const update = () => {
            const rect = el.getBoundingClientRect();
            const max = Math.max(0, el.scrollHeight - el.clientHeight);
            const thumb = Math.min(rect.height, Math.max(120, rect.height * el.clientHeight / Math.max(1, el.scrollHeight)));
            setMetrics({left: rect.right + 8, top: rect.top, height: rect.height, thumb,
                offset: max ? el.scrollTop / max * (rect.height - thumb) : 0, max, value: el.scrollTop, show: el.clientHeight > 0 && el.scrollHeight >= el.clientHeight * 2});
        };
        update();
        const observer = new ResizeObserver(update);
        observer.observe(el);
        el.addEventListener('scroll', update, {passive: true});
        window.addEventListener('resize', update);
        return () => { observer.disconnect(); el.removeEventListener('scroll', update); window.removeEventListener('resize', update); };
    }, [target, itemCount]);
    if (!metrics.max || !metrics.show) return null;
    return createPortal(<div className="clothingScrollRail" style={{left: metrics.left, top: metrics.top, height: metrics.height}}
        onPointerDown={event => {
            if (event.button !== 0 || !target.current) return;
            event.preventDefault(); event.stopPropagation();
            const rail = event.currentTarget.getBoundingClientRect();
            const travel = metrics.height - metrics.thumb;
            const fraction = travel > 0 ? Math.max(0, Math.min(1, (event.clientY - rail.top - metrics.thumb / 2) / travel)) : 0;
            target.current.scrollTo({top: fraction * metrics.max, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'});
        }}
        onWheel={event => { if (target.current) target.current.scrollTop += event.deltaY; }}>
        <div className="clothingScrollTrack" />
        <div className={`clothingScrollThumb${dragging ? ' isDragging' : ''}`} role="scrollbar" aria-label={label}
            aria-orientation="vertical" aria-valuemin={0} aria-valuemax={Math.round(metrics.max)} aria-valuenow={Math.round(metrics.value)} tabIndex={0}
            style={{height: metrics.thumb, transform: `translateY(${metrics.offset}px)`}}
            onPointerDown={event => {
                if (event.button !== 0 || !target.current) return;
                event.preventDefault(); event.stopPropagation();
                event.currentTarget.setPointerCapture(event.pointerId);
                drag.current = {y: event.clientY, scroll: target.current.scrollTop}; setDragging(true);
            }}
            onPointerMove={event => {
                if (!drag.current || !target.current) return;
                const travel = metrics.height - metrics.thumb;
                if (travel > 0) target.current.scrollTop = drag.current.scroll + (event.clientY - drag.current.y) / travel * metrics.max;
            }}
            onPointerUp={event => { drag.current = null; setDragging(false); if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId); }}
            onPointerCancel={() => { drag.current = null; setDragging(false); }}
            onLostPointerCapture={() => { drag.current = null; setDragging(false); }}
            onKeyDown={event => {
                const el = target.current;
                if (!el) return;
                const deltas: Record<string, number> = {ArrowDown: 50, ArrowUp: -50, PageDown: el.clientHeight, PageUp: -el.clientHeight, Home: -el.scrollHeight, End: el.scrollHeight};
                if (event.key in deltas) { event.preventDefault(); event.stopPropagation(); el.scrollTop += deltas[event.key]; }
            }}><span /></div>
    </div>, document.body);
}