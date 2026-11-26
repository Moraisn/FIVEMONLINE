import React, { useState } from 'react';
import styles from './ListGroup.module.scss';
import MediaCdn from '@/components/mediaCdn/mediaCdn';

interface SectionHeaderProps {
	title: string;
	titleNode?: React.ReactNode;
	icon?: string;
	iconPath?: string;
	count?: number;
	subtitle?: boolean;
	onBack?: () => void;
}

interface ListGroupProps {
	icon: string;
	iconPath?: string;
	title: string;
	count: number;
	children: React.ReactNode;
}

interface CollapsibleSectionProps {
	title: string;
	count?: number;
	defaultOpen?: boolean;
	children: React.ReactNode;
}

const ChevronIcon: React.FC<{ open: boolean }> = ({ open }) => (
	<svg
		className={`${styles.chevronSvg} ${open ? styles.chevronSvgOpen : ''}`}
		width="10" height="10" viewBox="0 0 10 10" fill="none"
	>
		<path d="M3.5 2L6.5 5L3.5 8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
	</svg>
);

const ListGroup: React.FC<ListGroupProps> = ({ icon, iconPath = "assets/gestion-serveur/crew", title, count, children }) => (
	<div className={styles.listGroup}>
		<SectionHeader title={title} icon={icon} iconPath={iconPath} count={count} />
		<div className={styles.content}>{children}</div>
	</div>
);

const CollapsibleSection: React.FC<CollapsibleSectionProps> = ({ title, count, defaultOpen = true, children }) => {
	const [open, setOpen] = useState(defaultOpen);
	return (
		<div className={`${styles.collapsible} ${open ? styles.collapsibleOpen : ''}`}>
			<div className={styles.collapsibleHeader} onClick={() => setOpen(!open)}>
				<ChevronIcon open={open} />
				<span className={styles.collapsibleTitle}>{title}</span>
				{count !== undefined && <span className={styles.collapsibleCount}>{count}</span>}
			</div>
			{open && (
				<div className={styles.collapsibleBody}>
					{children}
				</div>
			)}
		</div>
	);
};

const SectionHeader: React.FC<SectionHeaderProps> = ({ title, titleNode, icon, iconPath = "assets/gestion-serveur/crew", count, subtitle, onBack }) => (
	<div className={subtitle ? styles.sectionSubHeader : styles.sectionHeader}>
		{onBack && (
			<div className={styles.sectionHeaderBack} onClick={onBack}>
				<MediaCdn path="assets/icons" name="back.svg" />
			</div>
		)}
		{icon && (
			<div className={styles.sectionHeaderIcon}>
				<MediaCdn path={iconPath} name={icon} />
			</div>
		)}
		<span className={styles.sectionHeaderTitle}>{titleNode ?? title}</span>
		{count !== undefined && <span className={styles.sectionHeaderCount}>{count}</span>}
	</div>
);

export { ListGroup, CollapsibleSection, SectionHeader };
export default ListGroup;
