import { useEffect, useRef } from 'react';

// Update only on scroll/resize, without React renders or a permanent frame loop.
export function useCatalogueScrollDepth(enabled: boolean, items: unknown) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const grid = ref.current;
    if (!enabled || !grid) return;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let frame = 0;
    let previous = new Set<HTMLElement>();
    const clear = (card: HTMLElement) => {
      card.style.removeProperty('--edge-y');
      card.style.removeProperty('--edge-visible');
      card.style.removeProperty('--edge-opacity');
    };
    const update = () => {
      frame = 0;
      if (motion.matches) { previous.forEach(clear); previous.clear(); return; }
      const rect = grid.getBoundingClientRect();
      const band = 28;
      const topActive = grid.scrollTop > 1;
      const bottomActive = grid.scrollTop + grid.clientHeight < grid.scrollHeight - 1;
      const next = new Set<HTMLElement>();
      // Read positions first, then write styles to avoid layout thrashing.
      const changes = Array.from(grid.children).map(node => {
        const card = node as HTMLElement;
        const box = card.getBoundingClientRect();
        const nearTop = topActive && box.top < rect.top + band && box.bottom > rect.top;
        const nearBottom = bottomActive && box.bottom > rect.bottom - band && box.top < rect.bottom;
        return { card, edgeY: nearTop ? rect.top - box.top : rect.bottom - box.top, visible: nearTop || nearBottom };
      });
      for (const {card, edgeY, visible} of changes) {
        if (!visible) continue;
        next.add(card);
        card.style.setProperty('--edge-y', `${edgeY.toFixed(2)}px`);
        card.style.setProperty('--edge-visible', '1');
      }
      previous.forEach(card => { if (!next.has(card)) clear(card); });
      previous = next;
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(update); };
    const observer = new ResizeObserver(schedule);
    observer.observe(grid);
    grid.addEventListener('scroll', schedule, {passive:true});
    motion.addEventListener('change', schedule);
    schedule();
    return () => {
      cancelAnimationFrame(frame); observer.disconnect();
      grid.removeEventListener('scroll', schedule); motion.removeEventListener('change', schedule);
      previous.forEach(clear);
    };
  }, [enabled, items]);
  return ref;
}
