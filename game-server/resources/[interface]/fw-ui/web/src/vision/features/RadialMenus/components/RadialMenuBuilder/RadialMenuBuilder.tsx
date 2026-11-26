import "./style.scss";
import React, { useId, useRef, useState } from "react";
import { fetchNui } from "@hooks/fetchNui";
import { playOnClickSound } from "@utils/index";
import { RadialMenuData } from "../../types";
import { useKey } from "@hooks/useKeys";

const RadialMenuBuilder: React.FC<RadialMenuData & { onClose: () => void; closing?: boolean }> = ({elements: sourceElements, title, shortcut="F1", size=500, multiInterface=false, onClose, closing=false}) => {
 const [previewDuty, setPreviewDuty] = useState(false);
 const dutyPreview = import.meta.env.DEV && new URLSearchParams(location.search).get('preview') === 'radial-lspd-f1';
 const elements = sourceElements.map(el => dutyPreview && el.action === 'SetJobDuty' ? {...el, onDuty: previewDuty, name: previewDuty ? 'Arrêter son service' : 'Prendre son service'} : el);
 const dutyIndex = elements.findIndex(el => el.action === 'SetJobDuty');
 const bottomIndex = Math.floor(elements.length / 2);
 if (dutyIndex >= 0) [elements[dutyIndex], elements[bottomIndex]] = [elements[bottomIndex], elements[dutyIndex]];
 const angleOffset = dutyIndex >= 0 ? Math.PI - bottomIndex * Math.PI * 2 / elements.length : 0;
 useKey(shortcut, onClose, 'keypress');
 const id=useId().replace(/:/g,'');
 const ref=useRef<HTMLDivElement>(null);
 const [hover,setHover]=useState(-1);
 const segmentStagger = Math.min(45, 220 / Math.max(1, elements.length - 1));
 const closeDelay = Math.max(0, elements.length - 1) * segmentStagger + 240;
 const point=(radius:number,angle:number)=>[250+radius*Math.sin(angle),250-radius*Math.cos(angle)];
 const paths=elements.map((_,i)=>{
  const step=Math.PI*2/elements.length;
  const a=i*step-step/2+angleOffset,b=i*step+step/2+angleOffset;
  // Offset each boundary by 3 viewBox units, not an angle: a constant 6-unit gap.
  // Separate circle intersections keep both sides parallel from inner to outer rim.
  const outerOffset=Math.asin(3/244),innerOffset=Math.asin(3/116);
  const p=point(244,a+outerOffset),q=point(244,b-outerOffset);
  const r=point(116,b-innerOffset),s=point(116,a+innerOffset);
  return `M${p} A244,244 0 ${step-2*outerOffset>Math.PI?1:0} 1 ${q} L${r} A116,116 0 ${step-2*innerOffset>Math.PI?1:0} 0 ${s} Z`;
 });
 const activate=(i:number)=>{if (closing) return; if (dutyPreview && elements[i].action === 'SetJobDuty') { setPreviewDuty(value => !value); return; } playOnClickSound();fetchNui("nui:radial-menu:callback",{button:elements[i].action,args:elements[i].args});};
 return <div className={`radialV3${closing ? " is-closing" : ""}`} ref={ref} style={{width:size,height:size}} aria-label={title}>
  {multiInterface && <p className="radial-multi-description">Vous avez ouvert plusieurs interfaces en même temps avec la touche <kbd>{shortcut.toUpperCase()}</kbd><br/>Sélectionnez l’interface que vous souhaitez consulter</p>}
  <svg width="0" height="0" aria-hidden="true"><defs><clipPath id={id} clipPathUnits="objectBoundingBox">{paths.map((d,i)=><path key={i} d={d} transform="scale(.002)"/>)}<circle cx=".5" cy=".5" r=".084"/></clipPath></defs></svg>
  <svg className="radialV3Wheel" viewBox="0 0 500 500" role="group" aria-label={title}>
   <defs>
    <radialGradient id={id+'border'} gradientUnits="userSpaceOnUse" cx="250" cy="250" r="244">
     <stop offset="47.5%" stopColor="#5e6cb6" stopOpacity="0"/>
     <stop offset="74%" stopColor="#94afe4" stopOpacity=".45"/>
     <stop offset="100%" stopColor="#c2deff" stopOpacity=".95"/>
    </radialGradient>
    <linearGradient id={id+'base'} x1="0" y1="0" x2="0" y2="1">
     <stop offset="0%" stopColor="#000000" stopOpacity=".55"/><stop offset="100%" stopColor="#000000" stopOpacity=".35"/>
    </linearGradient>
    <linearGradient id={id+'glow'} x1="0" y1="0" x2="0" y2="1">
     <stop offset="0%" stopColor="#5e6cb6" stopOpacity=".25"/><stop offset="100%" stopColor="#292f50" stopOpacity=".35"/>
    </linearGradient>
    {(['start','stop'] as const).map(state => <React.Fragment key={state}>
     <linearGradient id={id+state} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={state==='start'?'#3cbf72':'#d34e58'} stopOpacity={state === 'start' ? .25 : .5}/><stop offset="100%" stopColor={state==='start'?'#164b2c':'#611d27'} stopOpacity={state === 'start' ? .35 : .65}/></linearGradient>
     <radialGradient id={id+state+'Border'} gradientUnits="userSpaceOnUse" cx="250" cy="250" r="244"><stop offset="47.5%" stopColor={state==='start'?'#8de5ac':'#f3a0a7'} stopOpacity="0"/><stop offset="100%" stopColor={state==='start'?'#8de5ac':'#f3a0a7'} stopOpacity=".95"/></radialGradient>
    </React.Fragment>)}
   </defs>
   {elements.map((el,i)=>{const [x,y]=point(180,i*Math.PI*2/elements.length+angleOffset);const duty=el.action==='SetJobDuty'?(el.onDuty?'stop':'start'):null;return <g key={i} role="button" tabIndex={0} aria-label={el.name} style={{animationDelay:`${closing ? 120 + (elements.length - 1 - i) * segmentStagger : i * segmentStagger}ms`}} className={'radialV3Segment'+(hover===i?' active':'')} onMouseEnter={()=>setHover(i)} onMouseLeave={()=>setHover(-1)} onFocus={()=>setHover(i)} onBlur={()=>setHover(-1)} onClick={()=>activate(i)} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();activate(i);}}}>
    <path d={paths[i]} fill={`url(#${id}base)`} />
    <path className="radialV2Hover" d={paths[i]} fill={`url(#${id}${duty ?? "glow"})`} aria-hidden="true"/>
    <path className="radialV2Border" d={paths[i]} fill="none" style={{stroke:`url(#${id}${duty ? duty+"Border" : "border"})`}} aria-hidden="true"/>
    {duty === 'stop' ? <svg x={x-18} y={y-18} width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg> : el.action === 'Actions' ? <image href="https://cdn.visionrp.fr/vision-fa/assets/radialmenus/police-barrier.webp" x={x-18} y={y-18} width="36" height="36"/> : el.icon&&<image href={el.action === "FreeCam" ? "assets/radial-v3/camera.svg" : el.icon} x={x-(el.action === "FreeCam" ? 20 : 18)} y={y-(el.action === "FreeCam" ? 20 : 18)} width={el.action === "FreeCam" ? 40 : 36} height={el.action === "FreeCam" ? 40 : 36}/>}
    <text x={x} y={y+39} textAnchor="middle" fontSize={elements.length>6?10:12}>{el.name}</text>
   </g>})}
  </svg>
  <button type="button" className="radialV3Close" style={{animationDelay: `${closing ? 0 : closeDelay}ms`}} aria-label="Fermer le menu radial" onClick={() => { playOnClickSound(); onClose(); }}>
   <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg>
  </button>
 </div>;
};
export default RadialMenuBuilder;
