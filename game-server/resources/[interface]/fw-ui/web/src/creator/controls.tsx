// Contrôles du créateur : curseur continu et sélecteur discret (clavier, souris).
import type { ReactNode } from 'react';

export function Slider({ label, value, min, max, step = 0.01, onChange, left, right }: {
  label: string; value: number; min: number; max: number; step?: number; onChange: (v: number) => void; left?: string; right?: string;
}) {
  const pct = ((value - min) / (max - min)) * 100;
  return (
    <label className="block py-1.5">
      <div className="mb-1.5 flex items-baseline justify-between">
        <span className="text-[13px] text-paper/85">{label}</span>
        <span className="tabular font-mono text-[11px] text-muted">{step < 1 ? value.toFixed(2) : value}</span>
      </div>
      <input
        type="range" min={min} max={max} step={step} value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="fw-range w-full"
        style={{ ['--pct' as string]: `${pct}%` }}
      />
      {(left || right) && (
        <div className="mt-1 flex justify-between font-display text-[10px] uppercase tracking-[0.16em] text-muted">
          <span>{left}</span><span>{right}</span>
        </div>
      )}
    </label>
  );
}

export function Stepper({ label, value, count, onChange, format }: {
  label: string; value: number; count: number; onChange: (v: number) => void; format?: (v: number) => string;
}) {
  const max = Math.max(1, count);
  const wrap = (v: number) => ((v % max) + max) % max;
  return (
    <div className="flex items-center justify-between py-1.5">
      <span className="text-[13px] text-paper/85">{label}</span>
      <div className="flex items-center gap-1">
        <button type="button" aria-label={`${label} précédent`} onClick={() => onChange(wrap(value - 1))}
          className="grid h-7 w-7 place-items-center rounded-data border border-white/10 text-paper/80 hover:border-crew hover:text-paper">‹</button>
        <span className="tabular w-[76px] text-center font-mono text-[12px] text-paper">
          {format ? format(value) : `${value + 1} / ${max}`}
        </span>
        <button type="button" aria-label={`${label} suivant`} onClick={() => onChange(wrap(value + 1))}
          className="grid h-7 w-7 place-items-center rounded-data border border-white/10 text-paper/80 hover:border-crew hover:text-paper">›</button>
      </div>
    </div>
  );
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border-t border-white/[0.06] pt-3 first:border-t-0 first:pt-0">
      <h3 className="mb-1 font-display text-[11px] uppercase tracking-[0.22em] text-muted">{title}</h3>
      {children}
    </section>
  );
}
