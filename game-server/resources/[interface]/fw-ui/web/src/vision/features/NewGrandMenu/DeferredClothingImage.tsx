import {useEffect,useRef,useState,type ReactNode} from 'react';
export default function DeferredClothingImage({enabled,children}:{enabled:boolean;children:ReactNode}) {
 const anchor=useRef<HTMLSpanElement>(null);const [visible,setVisible]=useState(!enabled);const [loaded,setLoaded]=useState(false);
 useEffect(()=>{if(!enabled)return;const card=anchor.current?.parentElement;if(!card)return;
 const done=()=>setLoaded(true);card.addEventListener('load',done,true);card.addEventListener('error',done,true);
 const observer=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting)){setVisible(true);observer.disconnect();}},{root:card.parentElement,rootMargin:'80px'});observer.observe(card);
 return()=>{observer.disconnect();card.removeEventListener('load',done,true);card.removeEventListener('error',done,true);};},[enabled]);
 useEffect(()=>{if(!visible)return;const card=anchor.current?.parentElement;const images=card?.querySelectorAll('img,image');if(!images?.length || Array.from(images).every(image=>image instanceof HTMLImageElement && image.complete))setLoaded(true);},[visible]);
 return <><span ref={anchor} className="clothingLoadAnchor"/>{visible&&children}{enabled&&visible&&!loaded&&<span className="clothingImageSpinner" role="status" aria-label="Chargement de l’image"/>}</>;
}
