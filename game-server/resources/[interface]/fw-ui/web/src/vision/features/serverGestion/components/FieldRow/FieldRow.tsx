import React from 'react';
import MediaCdn from '@/components/mediaCdn/mediaCdn';
import styles from './FieldRow.module.scss';

interface FieldRowProps {
	icon?: string;
	iconPath?: string;
	iconText?: string;
	label: string;
	dirty?: boolean;
	children: React.ReactNode;
}

const FieldRow: React.FC<FieldRowProps> = ({ icon, iconPath = 'assets/gestion-serveur/crew', iconText, label, dirty, children }) => (
	<div className={styles.row}>
		{iconText !== undefined ? (
			<div className={styles.iconText}>{iconText}</div>
		) : icon ? (
			<div className={styles.icon}>
				<MediaCdn path={iconPath} name={icon} />
			</div>
		) : null}
		<div className={styles.label}>
			{label}
			{dirty && <span className={styles.dirtyDot} />}
		</div>
		<div className={styles.value}>{children}</div>
	</div>
);

export default FieldRow;
