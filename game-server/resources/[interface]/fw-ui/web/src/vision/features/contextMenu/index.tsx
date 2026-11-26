import "./style.scss";
import "./appearance.scss";
import React, { useEffect, useState, useRef, useCallback } from "react";
import { setClipboard, isEnvBrowser } from '@/utils'
import { fetchNui, useNuiEvent } from "@/hook";
import ListIcon from "./utils/listIcon";

interface MenuItem {
  name: string;
  id: number;
  value?: string;
  preview?: boolean;
  checkbox?: boolean;
  checked?: boolean;
  style?: {
    color?: [number, number, number];
  };
  child?: MenuItem[];
}

const CLOSE_ANIM_MS = 100;

const ContextMenu: React.FC = () => {
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [visible, setVisible] = useState(false);
  const [closing, setClosing] = useState(false);
  const [menuData, setMenuData] = useState<MenuItem[]>([]);
  const [position, setPosition] = useState({ x: 0, y: 0 });
  const [flipped, setFlipped] = useState<Record<number, boolean>>({});
  const [type, setType] = useState<number>(1);
  const typeRef = useRef<number>(1);
  const [menuOpen, setMenuOpen] = useState(false);
  const [hoverEntity, setHoverEntity] = useState(false);
  const [copiedId, setCopiedId] = useState<number | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  useEffect(() => () => { if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current); }, []);
  useEffect(() => { if (!visible || !menuOpen) { setCopiedId(null); if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current); } }, [visible, menuOpen]);
  const closeTimerRef = useRef<number | null>(null);

  const startClose = useCallback(() => {
    if (closing) return;
    setClosing(true);
    if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
    closeTimerRef.current = window.setTimeout(() => {
      setVisible(false);
      setClosing(false);
      setMenuData([]);
      setMenuOpen(false);
    }, CLOSE_ANIM_MS);
  }, [closing]);

  const clampPosition = useCallback((rawX: number, rawY: number, itemCount: number) => {
    const screenWidth = window.innerWidth;
    const screenHeight = window.innerHeight;
    const estMenuWidth = screenWidth * 0.1;
    const estMenuHeight = Math.min(screenHeight * 0.4, Math.max(1, itemCount) * (screenHeight * 0.03));
    let x = rawX;
    let y = rawY;
    if (x + estMenuWidth > screenWidth) x = Math.max(0, screenWidth - estMenuWidth);
    if (y + estMenuHeight > screenHeight) y = Math.max(0, screenHeight - estMenuHeight);
    return { x, y };
  }, []);

  const fetchMenu = useCallback(async (x: number, y: number) => {
    const mock = isEnvBrowser()
      ? {
          data: [
            {id:1,name:'Nom',value:'cuzzy'},
            {id:2,name:'Rentrer dans le coffre'},
            {id:3,name:'Accrocher'},
            {id:4,name:'Portes du véhicule',child:[
              ...['Avant gauche','Avant droite','Arrière gauche','Arrière droite','Capot','Coffre','Tout ouvrir','Tout fermer'].map((name,i)=>({id:40+i,name})),
            ]},
            {id:5,name:'Radio',child:[{id:50,name:'Se déconnecter'}]},
            {id:6,name:'Action staff',style:{color:[255,64,64]},child:[
              {id:60,name:'Nom',value:'cuzzy'},
              {id:61,name:'Entrer dans un siège',child:[-1,0,1,2,3].map((seat,i)=>({id:610+i,name:`Siège ${seat}`}))},
              {id:62,name:'Verrouiller',checkbox:true,checked:false},
              {id:63,name:'Réparer'}, {id:64,name:'Upgrade'},
              {id:65,name:'Custom'}, {id:66,name:'Custom Save'},
              {id:67,name:"Supprimer l'entité"},
            ]},
            {id:7,name:'Action développeur',style:{color:[0,162,255]},child:[
              {id:70,name:'Mode drift',checkbox:true,checked:false},
            ]},
            {id:8,name:'Action joueur',style:{color:[255,64,64]},child:[
              {id:80,name:'Voir dans le menu admin'}, {id:81,name:'Revive'}, {id:82,name:'Heal'},
            ]},
            {id:9,name:'Bennys',style:{color:[44,135,255]},child:[
              {id:90,name:'Nettoyer'}, {id:91,name:'Réparer la carrosserie'},
              {id:92,name:'Réparer le moteur'}, {id:93,name:'Crocheter'},
              {id:94,name:'Ouvrir les customs du véhicule'},
              {id:95,name:'Mettre en fourrière',style:{color:[255,100,100]}},
            ]},
          ] as MenuItem[],
          delay: 30,
        }
      : undefined;
    return await fetchNui<MenuItem[]>("ContextMenuPosition", { x, y }, mock);
  }, []);

  const openMenuAt = useCallback(async (rawX: number, rawY: number) => {
    const data = await fetchMenu(rawX, rawY);
    if (!data || data.length === 0) return;
    const { x, y } = clampPosition(rawX, rawY, data.length);
    setMenuData(data);
    setPosition({ x, y });
    setMenuOpen(true);
    fetchNui("ContextMenuPhase2");
  }, [clampPosition, fetchMenu]);

  const openMenuBesideTarget = useCallback(async () => {
    const cx = window.innerWidth / 2;
    const cy = window.innerHeight / 2;
    const data = await fetchMenu(cx, cy);
    if (!data || data.length === 0) return;
    const targetHalfPx = (window.innerHeight * 2.4 / 100) / 2;
    const gapPx = window.innerHeight * 0.6 / 100;
    const estMenuWidth = window.innerWidth * 0.1;
    const estMenuHeight = Math.min(window.innerHeight * 0.4, data.length * (window.innerHeight * 0.03));
    let x = cx + targetHalfPx + gapPx;
    let y = cy;
    if (x + estMenuWidth > window.innerWidth) x = Math.max(0, window.innerWidth - estMenuWidth);
    if (y + estMenuHeight > window.innerHeight) y = Math.max(0, window.innerHeight - estMenuHeight);
    setMenuData(data);
    setPosition({ x, y });
    setMenuOpen(true);
    fetchNui("ContextMenuPhase2");
  }, [fetchMenu]);

  useNuiEvent<boolean>('nui:context-menu:visible', (status) => {
    if (status) {
      if (closeTimerRef.current) {
        window.clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
      setClosing(false);
      setVisible(true);
      setMenuOpen(false);
    } else {
      setHoverEntity(false);
      document.body.style.cursor = '';
      startClose();
    }
  });

  useNuiEvent<boolean>('nui:context-menu:cursor', (status) => {
    setHoverEntity(status);
    document.body.style.cursor = status ? 'pointer' : '';
  });

  useNuiEvent<number>('nui:context-menu:type', (t) => {
    const val = t === 2 ? 2 : 1;
    typeRef.current = val;
    setType(val);
  });

  useEffect(() => {
    const handleRightClick = async (event: MouseEvent) => {
      event.preventDefault();
      if (!visible) return;

      if (type === 2) {
        if (!menuOpen) await openMenuBesideTarget();
        return;
      }

      await openMenuAt(event.clientX, event.clientY);
      if (isEnvBrowser()) setVisible(true);
    };

    const handleClick = (event: MouseEvent) => {
      if (!visible) return;
      const target = event.target as HTMLElement | null;
      const clickedInsideMenu = target?.closest('.context-menu');

      if (clickedInsideMenu) return;

      // Clic gauche hors menu : fermer
      setMenuOpen(false);
      setMenuData([]);
      fetchNui("ContextMenuClose");
    };

    window.addEventListener("contextmenu", handleRightClick);
    window.addEventListener("click", handleClick);

    return () => {
      window.removeEventListener("contextmenu", handleRightClick);
      window.removeEventListener("click", handleClick);
    };
  }, [visible, type, menuOpen, openMenuAt, openMenuBesideTarget]);

  const handleButtonClick = (item: MenuItem) => {
    if (item.value) {
      setClipboard(item.value);
      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
      setCopiedId(item.id);
      copyTimerRef.current = window.setTimeout(() => setCopiedId(null), 1400);
      return;
    }

    if (item.checkbox) {
      setMenuData(prev => toggleItemChecked(prev, item.id));
      fetchNui("ContextMenuButtonClick", { id: item.id, checked: !item.checked });
      return;
    }

    fetchNui("ContextMenuButtonClick", { id: item.id });
  };

  const toggleItemChecked = (items: MenuItem[], id: number): MenuItem[] => {
    return items.map(it => {
      if (it.id === id) return { ...it, checked: !it.checked };
      if (it.child) return { ...it, child: toggleItemChecked(it.child, id) };
      return it;
    });
  };

  const computeSubmenuStyle = (liEl: HTMLLIElement, childCount: number): { style: React.CSSProperties, flipX: boolean } => {
    const rect = liEl.getBoundingClientRect();
    const submenuWidth = window.innerWidth * 0.1;
    const itemHeight = window.innerHeight * 0.03;
    const submenuHeight = Math.max(1, childCount) * itemHeight;
    const style: React.CSSProperties = {};
    const flipX = rect.right + submenuWidth > window.innerWidth;

    if (flipX) {
      style.right = '100%';
      style.left = 'auto';
    } else {
      style.left = '100%';
      style.right = 'auto';
    }

    if (rect.top + submenuHeight > window.innerHeight) {
      style.bottom = '0';
      style.top = 'auto';
    } else {
      style.top = '0';
      style.bottom = 'auto';
    }

    return { style, flipX };
  };

  const renderMenu = (items: MenuItem[]) => {
    return (
      <ul className="context-menu-list">
        {items.map((item, index) => {
          const customColor = item.style?.color
            ? `rgb(${item.style.color.join(",")})`
            : undefined;
          const hasChildren = Array.isArray(item.child) && item.child.length > 0;

          const classes = ['context-menu-item', index % 2 === 0 ? 'even' : 'odd'];
          if (item.style?.color) classes.push('has-custom-color');
          if (item.value) classes.push('has-value');

          return (
            <li
              key={item.id}
              onClick={(e) => { e.stopPropagation(); handleButtonClick(item); }}
              style={customColor ? ({ ['--ctx-custom-color' as string]: customColor, ['--ctx-custom-rgb' as string]: item.style?.color?.join(',') } as React.CSSProperties) : undefined}
              onMouseLeave={() => { if (item.preview) void fetchNui("ContextMenuPreview", {}); }}
              onMouseEnter={(e) => {
                if (item.preview) void fetchNui("ContextMenuPreview", { id: item.id });
                if (hasChildren) {
                  const submenu = e.currentTarget.querySelector(':scope > ul.context-menu-list') as HTMLUListElement | null;
                  if (submenu) {
                    const { style, flipX } = computeSubmenuStyle(e.currentTarget, item.child?.length || 1);
                    submenu.style.left = (style.left as string) ?? '';
                    submenu.style.right = (style.right as string) ?? '';
                    submenu.style.top = (style.top as string) ?? '';
                    submenu.style.bottom = (style.bottom as string) ?? '';
                    setFlipped(prev => (prev[item.id] === flipX ? prev : { ...prev, [item.id]: flipX }));
                  }
                }
              }}
              className={classes.join(' ')}
            >
              {item.value ? (
                <div className="context-menu-item-value">
                  <div className="context-menu-item-value-data">{copiedId === item.id ? <span className="ctx-copy-feedback" role="status" aria-label="Identifiant copié"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M8 4H5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-2"/><rect x="8" y="2" width="13" height="14" rx="2"/><path className="ctx-copy-check" d="m11 9 2 2 5-5"/></svg></span> : <span className="ctx-copy-value">{item.value}</span>}</div>
                  <div className="context-menu-item-value-name">{item.name}</div>
                </div>
              ) : (
                <>
                  <span className="ctx-label">{item.name}</span>
                  {item.checkbox && (
                    <span className={`ctx-checkbox ${item.checked ? 'checked' : ''}`}>
                      <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M3 8l3 3 7-7" />
                      </svg>
                    </span>
                  )}
                </>
              )}
              {hasChildren && <ListIcon flip={flipped[item.id]} />}
              {hasChildren && renderMenu(item.child as MenuItem[])}
            </li>
          );
        })}
      </ul>
    );
  };

  if (!visible) return null;

  const showTarget = type === 2;
  const hideCursor = showTarget && !menuOpen;

  return (
    <div className={`context-menu-container context-menu-v3${hideCursor ? ' context-menu-container--no-cursor' : ''}${hoverEntity ? ' context-menu-container--hover' : ''}`}>
      {showTarget && (
        <div className="context-menu-target" aria-hidden>
          <span className="context-menu-target-dot" />
          <span className="context-menu-target-ring" />
        </div>
      )}
      {menuOpen && (
        <div
          ref={menuRef}
          className={`context-menu${closing ? ' closing' : ''}`}
          style={{ top: position.y, left: position.x }}
        >
          {renderMenu(menuData)}
        </div>
      )}
    </div>
  );
};

export default ContextMenu;