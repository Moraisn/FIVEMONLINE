import React, { useEffect, useRef, useState } from "react";
import { useNuiEvent } from "@hooks/nuiEvent";
import { RadialMenuData } from "./types";
import LoadingBar from "./components/loadingBar";
import RadialMenuBuilder from "./components/RadialMenuBuilder/RadialMenuBuilder";
import JobBadge from "./components/JobBadge";
import { useBackspaceKey, useEscapeKey, useKey } from "@hooks/useKeys";
import { fetchNui } from "@hooks/fetchNui";
import { useT } from "@/i18n";

const RadialMenus: React.FC = () => {
	const t = useT();
	const [visible, setVisible] = useState(false);
	const [data, setData] = useState<RadialMenuData | undefined>();
	const [closing, setClosing] = useState(false);
 const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
 useEffect(() => () => { if (closeTimer.current) clearTimeout(closeTimer.current); }, []);

 const openRadial = () => {
  if (closeTimer.current) clearTimeout(closeTimer.current);
  closeTimer.current = null;
  setClosing(false);
  setVisible(true);
 };
 const beginClose = (notifyGame = false) => {
  if (!visible || closeTimer.current) return;
  setClosing(true);
  const count = data?.elements.length ?? 0;
  const duration = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 120 + Math.min(220, Math.max(0, count - 1) * 45) + 200;
  closeTimer.current = setTimeout(() => {
   setVisible(false);
   setClosing(false);
   closeTimer.current = null;
  }, duration);
  if (notifyGame) fetchNui('nui:radial-menu:close');
 };
	
 const closeRadial = () => {
  beginClose(true);
 };
 useEscapeKey(closeRadial, visible);
 useKey('Delete', closeRadial);

	useBackspaceKey(() => {
		visible && !closing && fetchNui('nui:radial-menu:back');
	});

	useNuiEvent<boolean>('nui:radial-menu:visible', (status) => {
		if (status) openRadial(); else beginClose();
	});

	useNuiEvent<RadialMenuData>('nui:radial-menu:data', (data) => {
        // console.log("Received radial menu data:", data);
		setData(data);
	});

	return (<>
        {import.meta.env.DEV && new URLSearchParams(window.location.search).get('preview') === 'radial-f9' && data && (
            <button type="button" className="radialV3PreviewToggle" aria-expanded={visible && !closing} onClick={() => visible && !closing ? closeRadial() : openRadial()}>
                {visible && !closing ? 'Fermer le radial' : 'Ouvrir le radial'}
            </button>
        )}
		{(data && visible) && <div className={`radial-menu-container${closing ? " is-closing" : ""}`}> <>
			{data.jobs && (
				<JobBadge
					name={data.jobs.nameLabel}
					rankLabel={data.jobs.rankLabel}
					icon={data.jobs.icon}
					color={data.jobs.color}
				/>
			)}
			{data.bar && (
				<LoadingBar
					time="0"
					value={data.bar.value}
					valueString={data.bar.valueString}
					icon="box"
					name ={data.bar.crew}
					customImage={data.bar.image}
					subtext={
						<>
							{t("radialMenus.rank")} <span className="rank">{data.bar.rank}</span>
						</>
					}
					color={data.bar.color.length > 0 ? data.bar.color : "#FFFFFF"}
					postAsync={{ url: data.bar.postAsync.url, data: data.bar.postAsync.data }}
					placement="start">
					<span>{data.bar.crew}</span>
				</LoadingBar>
			)}
            <RadialMenuBuilder
                onClose={closeRadial}
                closing={closing}
				title={data.title}
				multiInterface={data.multiInterface}
				size={data.size}
				elements={data.elements}
				hideShortcut={data.hideKey || undefined}
				shortcut={data.key || data.shortcut}
				shortcutAction={data.keyAction}
			/>
		</>
		</div>}
	</>);
};

export default RadialMenus;
