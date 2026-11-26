import React from 'react';
import styles from './Toggle.module.scss';

interface Props {
	checked: boolean;
	onChange: (checked: boolean) => void;
}

const Toggle: React.FC<Props> = ({ checked, onChange }) => {
	return (
		<div
			className={`${styles.toggle} ${checked ? styles.on : ''}`}
			onClick={() => onChange(!checked)}
		>
			<div className={styles.knob} />
		</div>
	);
};

export default Toggle;
