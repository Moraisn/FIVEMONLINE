import { useContext, type HTMLAttributes } from 'react';
import { createPortal } from 'react-dom';
import { GestionActionsContext, GestionActionsVisibleContext } from './GestionActionsContext';
import styles from './GestionActions.module.scss';

export default function GestionActions({ children, className, hidden, ...props }: HTMLAttributes<HTMLDivElement>) {
    const target = useContext(GestionActionsContext);
    const visible = useContext(GestionActionsVisibleContext);
    if (hidden || !visible || target === null) return null;
    if (target === undefined) return <div className={className} {...props}>{children}</div>;
    return createPortal(<div className={styles.bar} data-gestion-actions {...props}>{children}</div>, target);
}
