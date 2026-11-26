import React, { useState, useRef, useEffect } from 'react';
import ReactDOM from 'react-dom';
import styles from './CustomSelect.module.scss';

interface Option {
	value: string;
	label: string;
}

interface Props {
	options: Option[];
	value?: string;
	onChange?: (value: string) => void;
	multi?: boolean;
	values?: string[];
	onToggle?: (value: string) => void;
	placeholder?: string;
	searchable?: boolean;
	searchPlaceholder?: string;
}

const norm = (s: string) =>
	(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

const CustomSelect: React.FC<Props> = ({ options, value, onChange, multi, values, onToggle, placeholder, searchable, searchPlaceholder }) => {
	const [open, setOpen] = useState(false);
	const [query, setQuery] = useState('');
	const [pos, setPos] = useState({ top: 0, left: 0, width: 0 });
	const ref = useRef<HTMLDivElement>(null);
	const triggerRef = useRef<HTMLDivElement>(null);
	const searchRef = useRef<HTMLInputElement>(null);

	const selectedSet = new Set(values || []);
	const selected = options.find(o => o.value === value);
	const multiLabel = (values || []).length === 0
		? (placeholder ?? '')
		: options.filter(o => selectedSet.has(o.value)).map(o => o.label).join(', ');

	const q = norm(query);
	const shown = !searchable || q === ''
		? options
		: options
			.filter(o => norm(o.label).includes(q) || norm(o.value).includes(q))
			.sort((a, b) => {
				const aStarts = norm(a.label).startsWith(q) || norm(a.value).startsWith(q) ? 0 : 1;
				const bStarts = norm(b.label).startsWith(q) || norm(b.value).startsWith(q) ? 0 : 1;
				if (aStarts !== bStarts) return aStarts - bStarts;
				return a.label.localeCompare(b.label);
			});

	useEffect(() => {
		if (open && searchable) {
			setQuery('');
			setTimeout(() => searchRef.current?.focus(), 0);
		}
	}, [open, searchable]);

	useEffect(() => {
		const handler = (e: MouseEvent) => {
			if (ref.current && !ref.current.contains(e.target as Node) &&
				!(e.target as HTMLElement).closest('[data-cs-dropdown]')) {
				setOpen(false);
			}
		};
		document.addEventListener('mousedown', handler);
		return () => document.removeEventListener('mousedown', handler);
	}, []);

	const handleToggle = () => {
		if (!open && triggerRef.current) {
			const rect = triggerRef.current.getBoundingClientRect();
			const maxH = window.innerHeight * 0.3;
			const dropH = Math.min(options.length * 31 + 2, maxH);
			const spaceAbove = rect.top;
			const spaceBelow = window.innerHeight - rect.bottom;

			let top: number;
			if (spaceAbove >= dropH) {
				top = rect.top - dropH - 4;
			} else if (spaceBelow >= dropH) {
				top = rect.bottom + 4;
			} else {
				top = Math.max(4, rect.top - dropH - 4);
			}

			setPos({
				top,
				left: rect.left,
				width: rect.width,
			});
		}
		setOpen(!open);
	};

	return (
		<div className={`${styles.select} ${open ? styles.selectOpen : ''}`} ref={ref}>
			<div
				ref={triggerRef}
				className={`${styles.trigger} ${open ? styles.open : ''}`}
				onClick={handleToggle}
			>
				<span className={styles.triggerLabel}>{multi ? multiLabel : (selected?.label ?? value)}</span>
				<svg className={styles.arrow} width="10" height="6" viewBox="0 0 10 6">
					<path d="M0 0l5 6 5-6z" fill="currentColor" />
				</svg>
			</div>
			{open && ReactDOM.createPortal(
				<div
					data-cs-dropdown
					className={styles.dropdown}
					style={{ position: 'fixed', top: pos.top, left: pos.left, width: pos.width }}
					onMouseDown={(e) => e.stopPropagation()}
				>
					{searchable && (
						<div className={styles.search}>
							<input
								ref={searchRef}
								value={query}
								placeholder={searchPlaceholder ?? ''}
								onChange={e => setQuery(e.target.value)}
								onMouseDown={e => e.stopPropagation()}
								onClick={e => e.stopPropagation()}
							/>
						</div>
					)}
					{shown.map(opt => {
						const isActive = multi ? selectedSet.has(opt.value) : opt.value === value;
						return (
							<div
								key={opt.value}
								className={`${styles.option} ${isActive ? styles.active : ''}`}
								onMouseDown={(e) => e.stopPropagation()}
								onClick={(e) => {
									e.stopPropagation();
									if (multi) { onToggle?.(opt.value); }
									else { onChange?.(opt.value); setOpen(false); }
								}}
							>
								{multi && <span className={styles.check}>{isActive ? '✓' : ''}</span>}
								{opt.label}
							</div>
						);
					})}
				</div>,
				document.body
			)}
		</div>
	);
};

export default CustomSelect;
