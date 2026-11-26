import {type CSSProperties, useState, useEffect, useRef, useCallback} from 'react';
import {
    SnackbarProvider,
    SnackbarKey,
    closeSnackbar,
    enqueueSnackbar,
} from "notistack";
import {useNuiEvent} from '@hooks/nuiEvent';
import {IAlertData, IAlertDatas, INotification, INotificationPresetProps} from '../types';
import {parseNotificationContentColors} from './notificationElements/utils';
import MainNotification from "./notificationElements/mainNotification";
import '../style/notifications.scss'
import {alert as Alert} from "./notificationElements/alerts";

declare module "notistack" {
    interface VariantOverrides {
        mainNotification: true;
    }
}

const MAX_NOTIFICATIONS = 3;

const NotificationsComponent: React.FC<{ visible: boolean }> = ({visible}) => {
    const active = useRef(new Map<SnackbarKey, { signature: string; timer: ReturnType<typeof setTimeout> }>());
    const [anchor, setAnchor] = useState<CSSProperties>({});
    useNuiEvent("nui:hud:minimap-anchor", ({left, top}: {left: number; top: number}) => {
        if (!Number.isFinite(left) || !Number.isFinite(top)) return;
        setAnchor({
            "--map-left": Math.max(0, left) * 100 + "vw",
            "--map-bottom": (1 - top) * 100 + "vh",
        } as CSSProperties);
    });

    useEffect(() => {
        const entries = active.current;
        return () => {
            for (const {timer} of entries.values()) clearTimeout(timer);
            entries.clear();
        };
    }, []);
    const [disableNotifications, setDisableNotifications] = useState(false);
    const [alerts, setAlerts] = useState<IAlertDatas>([]);

    useNuiEvent("nui:hud:disable-notifications", (data: boolean) => {
        setDisableNotifications(data);
    });

    useNuiEvent("nui:hud:remove-notifications", (data: string) => {
        closeSnackbar(data);
    });

    // fw : annonces Weazel News (RP) non reprises.
    useNuiEvent("nui:hud:create-notifications", (data: INotification) => {
        if (disableNotifications) return;

        const {content, ...rest} = data as INotification;
        const {
            content: parsedContent,
            hasSpecialColor,
            color,
        } = parseNotificationContentColors(content ?? '', data.type);

        const duration = (rest?.duration ?? 5) * 1000;
        handleEnqueueNotification(rest?.title ?? "", {
            variant: "mainNotification",
            ...rest,
            parsedContent,
            hasSpecialColor,
            color,
            autoHideDuration: duration,
        });
    });

    useNuiEvent("nui:hud:create-alert", (data: IAlertData) => {
        if (disableNotifications) return;
        const id = new Date().getTime().toString();
        setAlerts((old) => [...old, {id, ...data}]);
        setTimeout(() => {
            removeAlert(id);
        }, 10000);
    });

    useNuiEvent("nui:hud:remove-newest-notifications", () => {
        const newest = Array.from(active.current.keys()).pop();
        if (newest !== undefined) closeSnackbar(newest);
    });

    const handleEnqueueNotification = (message: string, options: INotificationPresetProps) => {
        // Reserve the slot synchronously: multiple NUI events may share a frame.
        const entries = active.current;
        if (entries.size >= MAX_NOTIFICATIONS) return;
        const {duration, autoHideDuration, ...display} = options;
        const signature = JSON.stringify(display, Object.keys(display).sort());
        if (Array.from(entries.values()).some(entry => entry.signature === signature)) return;
        if (options.key !== undefined && entries.has(options.key)) return;
        const key = enqueueSnackbar(message, {
            ...options,
            onExited: () => {
                const entry = entries.get(key);
                if (entry) clearTimeout(entry.timer);
                entries.delete(key);
            },
        });
        const timer = setTimeout(() => closeSnackbar(key), autoHideDuration ?? (duration ?? 5) * 1000);
        entries.set(key, {signature, timer});
    };

    const removeAlert = useCallback((id: string) => {
        setAlerts((alerts) => alerts.filter((alert) => alert.id !== id));
    }, []);

    return (
        <div className="notificationContainer" style={{...anchor, opacity: visible ? 1 : 0}}>
            {/* Notifications */}
            <SnackbarProvider
                maxSnack={MAX_NOTIFICATIONS}
                anchorOrigin={{vertical: "bottom", horizontal: "left"}}
                Components={{
                    mainNotification: MainNotification,
                }}
            />

            {/* Alertes */}
            <div className="alerts">
                {alerts.map((alert, index) => (
                    <Alert key={index} alert={{...alert}}/>
                ))}
            </div>
        </div>
    );
};

export default NotificationsComponent;