import { forwardRef, useMemo } from "react";
import { SnackbarContent } from "notistack";
import { VisionNotification } from "./notificationsPreset/vision";
import { INotificationPresetProps } from "../../types";
import { AdminReport } from "./notificationsPreset/adminReport";
import { Default } from "./notificationsPreset/default";
import { Invite } from "@/features/Hud/components/notificationElements/notificationsPreset/Invite.tsx";
import { AntiCheat } from "./notificationsPreset/AntiCheat";
import { Illegal } from "./notificationsPreset/illegal";

const mainNotification = forwardRef<HTMLDivElement, INotificationPresetProps>(({ ...props }, ref) => {
  // fw : présentations métier RP de Vision (taxi, jobs) non reprises ; ILLEGAL repris pour les missions (D-123).
  const DOM = useMemo(() => {
    if (props.type === 'VISION') return <VisionNotification {...props} />;
    if (props.type === 'ILLEGAL') return <Illegal {...props} />;
    if (props.type === 'ADMIN_NEW_REPORT') return <AdminReport {...props} />;
    if (props.type === 'INVITE_NOTIFICATION') return <Invite {...props} />;
    if (props.type === 'ANTICHEAT') return <AntiCheat {...props} />;
    return <Default {...props} />;
  }, [props]);

  return (
    <SnackbarContent ref={ref}>
      {DOM}
    </SnackbarContent>
  );
});

mainNotification.displayName = "MainNotification";

export default mainNotification;
