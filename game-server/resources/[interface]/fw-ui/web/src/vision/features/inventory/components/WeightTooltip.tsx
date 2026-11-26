import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";

interface WeightTooltipProps {
	pos: { x: number; y: number } | null;
	current: number;
	max: number;
	color?: string;
}

const fmtKg = (n: number) => (Math.round(n * 10) / 10).toString().replace('.', ',');

const WeightTooltip: React.FC<WeightTooltipProps> = ({ pos, current, max, color }) => {
	const [mounted, setMounted] = useState(false);
	const [renderPos, setRenderPos] = useState<{ x: number; y: number } | null>(null);

	// Sync renderPos avec pos. Sur null → keep mounté un peu pour laisser la sortie jouer.
	useEffect(() => {
		if (pos) {
			setRenderPos(pos);
			return;
		}
		setMounted(false);
		const t = setTimeout(() => setRenderPos(null), 180);
		return () => clearTimeout(t);
	}, [pos]);

	// Mount → flip opacity dans un effect séparé. Watche `pos` (la prop) et pas
	// `renderPos` (le state interne) : sinon à la sortie, setMounted(false)
	// re-trigger l'effect, voit renderPos still truthy + mounted=false →
	// relance le rAF → revient à mounted=true → on perd la transition de
	// sortie (la tooltip reste 180ms puis dépop sans fade).
	useEffect(() => {
		if (!pos || mounted) return;
		const id = requestAnimationFrame(() => {
			requestAnimationFrame(() => setMounted(true));
		});
		return () => cancelAnimationFrame(id);
	}, [pos, mounted]);

	if (!renderPos) return null;

	return createPortal(
		<div
			style={{
				position: "fixed",
				left: renderPos.x + 18,
				top: renderPos.y + 14,
				pointerEvents: "none",
				zIndex: 99999,
				background: "rgba(0, 0, 0, 0.55)",
				border: "1px solid rgba(255, 255, 255, 0.06)",
				borderRadius: 6,
				padding: "6px 11px",
				fontSize: 11.5,
				fontWeight: 500,
				color: "rgba(255, 255, 255, 0.95)",
				letterSpacing: 0.3,
				boxShadow: "0 8px 24px rgba(0, 0, 0, 0.45), inset 0 1px 0 rgba(255, 255, 255, 0.04)",
				whiteSpace: "nowrap",
				opacity: mounted ? 1 : 0,
				transform: `translateY(${mounted ? 0 : 5}px)`,
				transition: "opacity 0.16s ease, transform 0.16s ease",
				fontFamily: "Montserrat, sans-serif",
			}}
		>
			<span style={{ color: color || "rgba(255, 255, 255, 0.95)", fontWeight: 600 }}>{fmtKg(current)}</span>
			<span style={{ color: "rgba(255, 255, 255, 0.3)", margin: "0 5px" }}>/</span>
			<span style={{ color: "rgba(255, 255, 255, 0.55)" }}>{fmtKg(max)} kg</span>
		</div>,
		document.body
	);
};

export default WeightTooltip;
