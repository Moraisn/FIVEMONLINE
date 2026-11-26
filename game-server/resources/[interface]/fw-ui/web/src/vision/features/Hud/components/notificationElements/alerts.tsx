import React, { useRef } from "react";
import { CSSTransition } from "react-transition-group";

import { IAlertData } from "../../types";
import MediaCdn from "@/components/mediaCdn/mediaCdn";
import { getImage } from "@/config";

interface Props {
  alert: IAlertData;
}

export const alert: React.FC<Props> = ({ alert }) => {
  const ref = useRef(null);

  return (
    <CSSTransition
      nodeRef={ref}
      in={true}
      appear={true}
      exit={true}
      timeout={300}
      unmountOnExit
    >
      <div className={`alert`} ref={ref}>
        { alert.image ? 
          (alert.image.includes("http") ? <img src={alert.image} /> : <MediaCdn path={"assets/hud/notifications"} name={alert.image ?? 'alert_logo_orange.png'} />) : 
          <img src={getImage("staff_logo")} />}
        <div className="content">{alert.content}</div>
        <div className="loading-bar"></div>
      </div>
    </CSSTransition>
  );
};
