import { useContext, type HTMLAttributes } from 'react';
import { GestionActionsVisibleContext } from './GestionActionsContext';

export default function GestionActionsScope({ hidden, children, ...props }: HTMLAttributes<HTMLDivElement>) {
    const parentVisible = useContext(GestionActionsVisibleContext);
    return <GestionActionsVisibleContext.Provider value={parentVisible && !hidden}>
        <div hidden={hidden} {...props}>{children}</div>
    </GestionActionsVisibleContext.Provider>;
}
