import { useState, type HTMLAttributes } from 'react';
import { GestionActionsContext } from './GestionActionsContext';
import styles from './GestionActions.module.scss';

export default function GestionFrame({ children, className, ...props }: HTMLAttributes<HTMLDivElement>) {
    const [target, setTarget] = useState<HTMLDivElement | null>(null);
    return <div className={`${styles.frame} ${className || ''}`} {...props}>
        <GestionActionsContext.Provider value={target}>
            <div className={styles.content}>{children}</div>
            <div className={styles.slot} ref={setTarget} data-gestion-action-slot />
        </GestionActionsContext.Provider>
    </div>;
}
