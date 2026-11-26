export const readyCategoryLabels: Record<string,string> = {Metiers:'Métiers',Activites:'Activités',Sport:'Sport',Decontracte:'Décontracté',Classe:'Classe',Gangster:'Gangster',Deguisements:'Déguisements'};
const paths: Record<string,string> = {
 Metiers:'M8 7V4h8v3M3 7h18v14H3zM3 12h18M10 12v3h4v-3',
 Activites:'M6 8h12l3 9c.5 3-2 4-4 1l-2-2H9l-2 2c-2 3-4.5 2-4-1zM6 11v4M4 13h4M16 12h.01M19 14h.01',
 Sport:'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20M2 12h20M12 2v20M5 5c8 3 8 11 14 14M19 5C11 8 11 16 5 19',
 Decontracte:'m8 3 4 3 4-3 6 4-3 5-3-2v11H8V10l-3 2-3-5z',
 Classe:'m4 3 6 2 2 4 2-4 6-2v18H4zM10 5l-3 5 5 5 5-5-3-5M12 9v12M16 16h2',
 Gangster:'M3 15h18M5 15l2-10 5 2 5-2 2 10M6 11h12M7 18h3M14 18h3',
 Deguisements:'M2 6c5 2 15 2 20 0v7c-1 5-6 8-10 9C8 21 3 18 2 13zM5 11l4 1M15 12l4-1M8 17q4 3 8 0'
};
export default function ReadyCategoryTabs({selected,onSelect}:{selected?:string|null;onSelect:(id:string)=>void}) { return <nav className="shopReadyTabs" aria-label="Catégories prêt-à-porter">{Object.entries(readyCategoryLabels).map(([id,label])=><button key={id} type="button" title={label} aria-label={label} aria-pressed={selected===id} onClick={()=>onSelect(id)}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[id]}/></svg></button>)}</nav>; }
