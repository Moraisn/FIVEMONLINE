import { createPortal } from "react-dom";
import { CategoryName, DragContainers, IInventoryItem, InventoryCategory, InventoryData } from "./types";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import InventoryItemGrid from "./components/item-grid";
import InventoryItemModern from "./components/item-modern";
import InventoryHud from "./components/hud";
import { useNuiEvent } from "@hooks/nuiEvent";
import InventoryCategoriesNavigation from "./components/categories-navigation";
import InventoryItem from "./components/item";
import InventoryWeaponSlots from "./components/weapon-slots";
import NoteModal from "./components/NoteModal";
import WeaponAttachments from "./components/WeaponAttachments";
import SettingsPanel from "./components/SettingsPanel";
import HealthPanel from "./components/HealthPanel";
import NotifPositionEditor from "./components/NotifPositionEditor";
import LayoutEditOverlay from "./components/LayoutEditOverlay";
import LiveEditPopup from "./components/LiveEditPopup";
import WeightTooltip from "./components/WeightTooltip";
import { useInventorySettings, buildThemeCssVars, buildStyle2CssVars } from "@/store/useInventorySettings";
import "./style.scss";
import { fetchNui } from "@hooks/fetchNui";
import { useT } from "@/i18n";
import { getDropAction } from "./utils";
import { useEnterKey, useEscapeKey, useKey } from "@hooks/useKeys";
import MediaCdn from "@/components/mediaCdn/mediaCdn";
import { getCdnUrl2 } from "@utils/misc";

const Inventory: React.FC = () => {
  const t = useT();
  const [category, setCategory] = useState<InventoryCategory>('items');
  const [targetCategory, setTargetCategory] = useState<InventoryCategory>('items');
  const [selected, setSelected] = useState<IInventoryItem | IInventoryItem[] | undefined>();
  const [dragedItem, setDragedItem] = useState<IInventoryItem | undefined>(undefined);
  const [mousePos, setMousePos] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const dragFrom = useRef<DragContainers | "">("");
  const dropTo = useRef<DragContainers | "">("");
  const dragTimeout = useRef<ReturnType<typeof setTimeout>>();
  const pendingDrag = useRef<(() => void) | undefined>();
  const activeDrag = useRef<{ item: IInventoryItem; from: DragContainers; selection: IInventoryItem | IInventoryItem[]; quantity: number }>();
  const [inventoryData, setInventoryData] = useState<InventoryData | undefined>();
  const [visible, setVisible] = useState(false);
  const [, setLockerPin] = useState("");
  useNuiEvent<string>("nui:inventory:lockerPin", setLockerPin);
  const [clickType, setClickType] = useState<"left" | "right" | undefined>("left");
  const [isAltPressed, setIsAltPressed] = useState(false);
  const [multiSelect, setMultiSelect] = useState(false);
  const [quantity, setQuantity] = useState(0);
  const [rename, setRename] = useState('');
  const [split, setSplit] = useState(0);
  const [targetFocus, setTargetFocus] = useState<string | undefined>(undefined);
  const splitInputRef = useRef<HTMLInputElement>(null);
  const renameInputRef = useRef<HTMLInputElement>(null);
  const quantityInputRef = useRef<HTMLInputElement>(null);

  // Anti-dupe : les quantités d'items sont TOUJOURS des entiers >= 0.
  // Une décimale (ex: 0.1) crée un mismatch retrait inventaire / ajout au sol.
  // On autorise la virgule mais on ARRONDIT (0.4 -> 0, 0.5 -> 1).
  const toIntQty = (v: string | number): number => {
    const n = Math.round(Number(String(v ?? '').replace(',', '.')) || 0);
    return n > 0 ? n : 0;
  };
  const isBlockedNumKey = (key: string) => ['e', 'E', '+', '-'].includes(key);
  const targetQuantityInputRef = useRef<HTMLInputElement>(null);
  const [clothesFilter, setClothesFilter] = useState<CategoryName>('all');
  const clothesFilterList: { name: CategoryName, icon: string }[] = useMemo(() => [
    { name: 'all', icon: 'all.svg' },
    { name: 'outfit', icon: 'outfit.svg' },
    { name: 'hat', icon: 'hat.svg' },
    { name: 'top', icon: 'tShirt.svg' },
    { name: 'accessory', icon: 'accessory.svg' },
    { name: 'bottom', icon: 'bottomClothe.svg' },
    { name: 'shoe', icon: 'shoe.svg' },
  ], []);
  const [noteModalOpen, setNoteModalOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [healthOpen, setHealthOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [notifEditorOpen, setNotifEditorOpen] = useState(false);
  const [targetWeightTooltip, setTargetWeightTooltip] = useState<{ x: number; y: number } | null>(null);
  const [liveEditOpen, setLiveEditOpen] = useState(false);
  const [layoutEditOpen, setLayoutEditOpen] = useState(false);
  const [attachmentsWeaponId, setAttachmentsWeaponId] = useState<string>();
  const [weaponStatistics, setWeaponStatistics] = useState<{ damage?: number; rpm?: number; capacity?: number; range?: number; precision?: number; spread?: number; base?: { damage?: number; rpm?: number; capacity?: number; range?: number; precision?: number } }>();
  const [installedAccessories, setInstalledAccessories] = useState<{ item: string; hash: string; label: string; image: string }[]>([]);
  const [, setSelectedInstalledHash] = useState<string>();
  const [compatibleAccessories, setCompatibleAccessories] = useState<string[]>([]);
  const [accessoryNames, setAccessoryNames] = useState<string[]>([]);
  const openAttachments = useCallback((id: string) => {
    setAttachmentsWeaponId(id); setAccessoryNames([]);
  }, []);
  const closeAttachments = useCallback(() => {
    setAttachmentsWeaponId(undefined); setAccessoryNames([]);
  }, []);
  useEffect(() => {
    document.documentElement.classList.toggle('weapon-accessory-dragging', !!attachmentsWeaponId && !!dragedItem);
    return () => document.documentElement.classList.remove('weapon-accessory-dragging');
  }, [attachmentsWeaponId, dragedItem]);
  const accessoryItems = useMemo(() => {
    const items: IInventoryItem[] = (inventoryData?.items ?? []).filter(item => !!item.name && accessoryNames.includes(item.name));
    const missing: IInventoryItem[] = installedAccessories.filter(a => !items.some(item => item.name === a.item)).map(a => ({id:`equipped-${a.hash}`,name:a.item,label:a.label,url:a.image,type:'items',count:1}));
    return [...items,...missing].map(item => ({...item,metadatas:{...item.metadatas,customizationStatus:installedAccessories.some(a => a.item === item.name) ? 'installed' : compatibleAccessories.includes(item.name ?? '') ? 'compatible' : 'other'}}));
  }, [inventoryData?.items, accessoryNames, installedAccessories, compatibleAccessories]);
  const rawWeaponDurability = inventoryData?.items.find(item => item.metadatas?.weaponId === attachmentsWeaponId)?.durability;
  const weaponDurability = typeof rawWeaponDurability === 'number' && Number.isFinite(rawWeaponDurability)
    ? Math.min(100, Math.max(0, rawWeaponDurability)) : undefined;
  const selectedWeaponId = !Array.isArray(selected) && selected?.type === 'weapons'
    && inventoryData?.items.some(item => item.metadatas?.weaponId === selected.metadatas?.weaponId)
    ? selected.metadatas?.weaponId : undefined;
  useEffect(() => {
    if (!visible || inventoryData?.target) setAttachmentsWeaponId(undefined);
  }, [visible, inventoryData?.target]);
  useEffect(() => {
    if (!visible || (!selectedWeaponId && !attachmentsWeaponId) || targetFocus || healthOpen || settingsOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.repeat || event.key.toLowerCase() !== (attachmentsWeaponId ? 'r' : 'h') || event.ctrlKey || event.altKey || event.metaKey) return;
      if ((event.target as HTMLElement)?.closest('input, textarea, [contenteditable=true]')) return;
      event.preventDefault();
      if (attachmentsWeaponId) closeAttachments(); else if (selectedWeaponId) openAttachments(selectedWeaponId);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [visible, selectedWeaponId, targetFocus, healthOpen, settingsOpen, attachmentsWeaponId, openAttachments, closeAttachments]);
  const categoryCycleKey = useInventorySettings(s => s.categoryCycleKey);
  const inventoryStyle = useInventorySettings(s => s.inventoryStyle);
  const theme = useInventorySettings(s => s.theme);
  const style2 = useInventorySettings(s => s.style2);
  const customCss = useInventorySettings(s => s.customCss);
  const playerLayout = useInventorySettings(s => s.playerLayout);
  const targetLayout = useInventorySettings(s => s.targetLayout);
  const themeVars = useMemo(() => ({
    ...buildThemeCssVars(theme),
    ...(inventoryStyle === "modern" ? buildStyle2CssVars(style2) : {}),
  }), [theme, style2, inventoryStyle]);

  // Listen to settings panel events for entering edit modes
  useEffect(() => {
    const onLive = () => setLiveEditOpen(true);
    const onLayout = () => setLayoutEditOpen(true);
    window.addEventListener('inventory:enter-edit-mode', onLive);
    window.addEventListener('inventory:enter-layout-mode', onLayout);
    return () => {
      window.removeEventListener('inventory:enter-edit-mode', onLive);
      window.removeEventListener('inventory:enter-layout-mode', onLayout);
    };
  }, []);

  // Toggle the 3D paper doll ped (Lua-side virtual ped) when on the clothes tab

  // Apply layout (offset + size) to player + target panels via inline style.
  // Important : on n'injecte AUCUN style si les valeurs sont au défaut, pour ne pas casser
  // la disposition originale. Tout reste comme avant tant que le joueur n'a pas explicitement
  // déplacé/redimensionné via le mode édition layout.
  const playerPanelStyle = useMemo<React.CSSProperties | undefined>(() => {
    const hasOffset = playerLayout.offsetX !== 0 || playerLayout.offsetY !== 0;
    const hasWidth = playerLayout.width !== 492;
    if (!hasOffset && !hasWidth) return undefined;
    const out: React.CSSProperties = {};
    if (hasOffset) out.transform = `translate(${playerLayout.offsetX}px, ${playerLayout.offsetY}px)`;
    if (hasWidth) out.width = `${playerLayout.width}px`;
    return out;
  }, [playerLayout]);

  const targetPanelStyle = useMemo<React.CSSProperties | undefined>(() => {
    const hasOffset = targetLayout.offsetX !== 0 || targetLayout.offsetY !== 0;
    const hasWidth = targetLayout.width !== 492;
    if (!hasOffset && !hasWidth) return undefined;
    const out: React.CSSProperties = {};
    if (hasOffset) out.transform = `translate(${targetLayout.offsetX}px, ${targetLayout.offsetY}px)`;
    if (hasWidth) out.width = `${targetLayout.width}px`;
    return out;
  }, [targetLayout]);

  const playerGridStyle = useMemo<React.CSSProperties | undefined>(() => (
    playerLayout.height > 0 ? { height: `${playerLayout.height}px` } : undefined
  ), [playerLayout.height]);

  const targetGridStyle = useMemo<React.CSSProperties | undefined>(() => (
    targetLayout.height > 0 ? { height: `${targetLayout.height}px` } : undefined
  ), [targetLayout.height]);

  const chestInteraction = useMemo(() => {
    return !!inventoryData?.target
  }, [inventoryData])

  // Vue Santé : se ferme si l'inventaire se ferme ou si un coffre s'ouvre.
  useEffect(() => {
    if (!visible || chestInteraction) setHealthOpen(false);
  }, [visible, chestInteraction]);

  // Démarre/arrête le ped + caméra côté Lua selon l'état de la vue Santé.
  useEffect(() => {
    if (!visible) return;
    fetchNui('nui:inventory:health:toggle', { open: healthOpen && !chestInteraction, view: 'fusion' });
  }, [healthOpen, visible, chestInteraction]);

  useEnterKey(() => {
    if (targetFocus === undefined || selected === undefined) return;
    switch (targetFocus) {
      case 'rename':
        setTargetFocus(undefined);
        fetchNui('nui:inventory:unfocus');
        fetchNui('nui:inventory:rename', { item: selected, name: rename });
        break;
      case 'split':
        setTargetFocus(undefined);
        fetchNui('nui:inventory:unfocus');
        fetchNui('nui:inventory:split', { item: selected, split })
        break;
    }
  })

  useEffect(() => {
    setRename('');
    setSplit(0);
    if (targetFocus === undefined) {
      splitInputRef.current?.blur();
      renameInputRef.current?.blur();
      quantityInputRef.current?.blur();
      targetQuantityInputRef.current?.blur();
      fetchNui('nui:inventory:unfocus');
    } else if (targetFocus === 'split') {
      splitInputRef.current?.focus();
    } else if (targetFocus === 'rename') {
      renameInputRef.current?.focus();
    } else if (targetFocus === 'quantity') {
      (targetQuantityInputRef.current ?? quantityInputRef.current)?.focus();
    }
  }, [targetFocus]);

  // Si on lance un drag pendant qu'un input d'action est focus (split/quantity/rename),
  // on reset le focus pour ne pas rester bloqué dans l'input NUI.
  useEffect(() => {
    if (dragedItem && targetFocus !== undefined) {
      setTargetFocus(undefined);
    }
  }, [dragedItem, targetFocus]);

  // Clic en dehors de la zone des action-buttons : on reset le targetFocus pour
  // sortir du mode input (sinon le NUI input focus reste actif et le joueur
  // ne peut plus rien faire en jeu).
  useEffect(() => {
    if (!visible || targetFocus === undefined) return;
    const handler = (ev: MouseEvent) => {
      const target = ev.target as HTMLElement | null;
      if (!target) return;
      if (target.closest('.action-buttons') || target.closest('.middle-action-buttons')) return;
      setTargetFocus(undefined);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [visible, targetFocus]);

  useEffect(() => {
    // Quantity is an explicit action setting. Selecting/reselecting a stack
    // must not turn it back into 0 (the legacy "whole stack" value).
    setQuantity(0);
  }, [visible]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (visible && event.key === 'Control') {
        setIsAltPressed(true);
      }
    };

    const handleKeyUp = (event: KeyboardEvent) => {
      if (visible && event.key === 'Control') {
        setIsAltPressed(false);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
    };
  }, [visible]);

  useEffect(() => {
    setMultiSelect(isAltPressed);
  }, [isAltPressed]);

  // Cycle catégories sur la touche configurée dans les settings
  useEffect(() => {
    if (!visible || attachmentsWeaponId || !categoryCycleKey) return;
    if (settingsOpen || notifEditorOpen) return;
    const order: InventoryCategory[] = ['items', 'keys', 'weapons', 'clothes'];
    const onKey = (ev: KeyboardEvent) => {
      const k = ev.key.length === 1 ? ev.key.toLowerCase() : ev.key;
      if (k !== categoryCycleKey) return;
      const target = ev.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
      ev.preventDefault();
      const i = order.indexOf(category);
      const next = order[(i + 1) % order.length];
      setCategory(next);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [visible, categoryCycleKey, category, settingsOpen, notifEditorOpen, attachmentsWeaponId]);

  const handleFocus = (event: React.FocusEvent<HTMLInputElement>) => {
    event?.target.select();
    fetchNui('nui:inventory:focus');
  };

  useKey('e', () => {
    if (!visible || attachmentsWeaponId) return;
    if (targetFocus === 'rename') return;
    if (!selected) return;
    if (!chestInteraction)
      fetchNui('nui:inventory:give', { item: selected, quantity: quantity ?? 1 })
    else
      fetchNui('nui:inventory:trade', { item: selected, source: dragFrom.current, quantity })
  });

  useKey('y', () => {
    if (!visible || attachmentsWeaponId) return;
    if (targetFocus === 'rename') return;
    if (!selected) return;
    fetchNui('nui:inventory:drop', { item: selected, quantity: quantity ?? 1 });
  });

  useNuiEvent<boolean>('nui:inventory:visible', (status) => {
    setVisible(status);
    if (!status) {
      setLockerPin("");
      pendingDrag.current = undefined;
      activeDrag.current = undefined;
      if (dragTimeout.current) clearTimeout(dragTimeout.current);
      dragFrom.current = "";
      dropTo.current = "";
      setDragedItem(undefined);
      fetchNui('nui:inventory:drag-item', { isDragging: false });
    }
  });

  useNuiEvent<InventoryData>('nui:inventory:data', (data) => {
    // Un rafraîchissement serveur peut avoir déplacé ou supprimé l'objet.
    pendingDrag.current = undefined;
    activeDrag.current = undefined;
    if (dragTimeout.current) clearTimeout(dragTimeout.current);
    setDragedItem(undefined);
    setInventoryData(data);
    setSelected(undefined);
  });

  useEffect(() => {
    if (visible) {
      fetchNui('nui:inventory:drag-item', {
        isDragging: dragedItem !== undefined
      });
    }
  }, [dragedItem]);

  useEffect(() => {
    setTargetFocus(undefined);
  }, [clickType]);

  useEscapeKey(() => {
    if (attachmentsWeaponId) { setAttachmentsWeaponId(undefined); return; }
    fetchNui('nui:inventory:close');
  }, visible && !inventoryData?.target?.locker, 'keyup');

  const lockerNumber = inventoryData?.target?.locker?.number;
  useEffect(() => {
    if (!visible || !lockerNumber) return;
    const back = (event: KeyboardEvent) => {
      if (!["Escape", "Delete", "Backspace"].includes(event.key) || event.repeat) return;
      if (event.key === "Backspace" && (event.target as HTMLElement)?.closest("input, textarea, [contenteditable=true]")) return;
      event.preventDefault();
      if (attachmentsWeaponId) { setAttachmentsWeaponId(undefined); return; }
      void fetchNui("nui:jobcasier:back");
    };
    document.addEventListener("keyup", back);
    return () => document.removeEventListener("keyup", back);
  }, [visible, lockerNumber, attachmentsWeaponId]);

  const setDropTo = useCallback((to: DragContainers | "") => (dropTo.current = to), []);

  const startDrag = useCallback((item: IInventoryItem | undefined, from: DragContainers) => {
    if (!item) return;
    setClickType("left");
    if (dragTimeout.current) clearTimeout(dragTimeout.current);
    // Les IDs ne sont uniques qu'au sein d'un conteneur. Une sélection de
    // gauche ne doit jamais remplacer l'objet que l'on retire à droite.
    const sameSource = dragFrom.current === from;
    const selection = sameSource && Array.isArray(selected) && selected.includes(item) ? selected : item;
    const dragQuantity = quantity;
    pendingDrag.current = () => {
      pendingDrag.current = undefined;
      if (dragTimeout.current) clearTimeout(dragTimeout.current);
      const source = from === "weapon-slots" ? "inventory" : from;
      activeDrag.current = { item, from: source, selection, quantity: dragQuantity };
      dragFrom.current = source;
      setSelected(selection);
      setDragedItem(item);
    };
    dragTimeout.current = setTimeout(() => pendingDrag.current?.(), 150);
  }, [selected, quantity]);

  const mouseMove = useCallback((e: MouseEvent) => {
    // Un mouvement démarre aussi le drag : les gestes rapides ne doivent pas
    // attendre le délai prévu pour le clic maintenu.
    if (e.buttons === 1) pendingDrag.current?.();
    setMousePos({ x: e.clientX, y: e.clientY });
  }, []);

  const matchesSearch = useCallback((item: IInventoryItem, query: string): boolean => {
    const normalizedQuery = query.trim().toLocaleLowerCase();
    if (!normalizedQuery) return true;
    return [item.label, item.name, item.metadatas?.renamed]
      .some(value => String(value ?? '').toLocaleLowerCase().includes(normalizedQuery));
  }, []);

  const displayedItems = useMemo(() => {
    if (!inventoryData) return [];
    if (searchQuery.trim()) {
      return inventoryData.items.filter(item => matchesSearch(item, searchQuery));
    }
    let base: IInventoryItem[];
    if (category === 'clothes') {
      base = clothesFilter === 'all'
        ? inventoryData.items.filter(item => item.type === 'clothes')
        : inventoryData.items.filter(item => item.type === 'clothes' && item.name === clothesFilter);
    } else {
      base = inventoryData.items.filter(item => (category === "keys" ? item.name === "keys" : item.type === category && item.name !== "keys"));
    }
    return base;
  }, [inventoryData, category, clothesFilter, matchesSearch, searchQuery]);


  const targetDisplayedItems = useMemo(() => {
    if (!inventoryData?.target) return [];
    let base: IInventoryItem[];
    if (!inventoryData.target.search) {
      base = inventoryData.target.items;
    } else if (targetCategory === 'clothes') {
      base = clothesFilter === 'all'
        ? inventoryData.target.items.filter(item => item.type === 'clothes')
        : inventoryData.target.items.filter(item => item.type === 'clothes' && item.name === clothesFilter);
    } else {
      base = inventoryData.target.items.filter(item => (targetCategory === "keys" ? item.name === "keys" : item.type === targetCategory && item.name !== "keys"));
    }
    return base;
  }, [inventoryData, targetCategory, clothesFilter]);

  const applyOptimisticMove = useCallback((from: DragContainers, to: DragContainers, item: IInventoryItem) => {
    if (!to.includes('inventory-grid') && !to.includes('target-grid')) return;
    const [, xStr, yStr] = to.split('=');
    const newX = Number(xStr);
    const newY = Number(yStr);
    if (Number.isNaN(newX) || Number.isNaN(newY)) return;
    if (item.position?.x === newX && item.position?.y === newY) return;

    const isInventoryMove = from === 'inventory' && to.includes('inventory-grid');
    const isTargetMove = from === 'target' && to.includes('target-grid');
    if (!isInventoryMove && !isTargetMove) return;

    setInventoryData(prev => {
      if (!prev) return prev;

      const reorder = (items: IInventoryItem[]): IInventoryItem[] => {
        const moving = items.find(i => i.id === item.id);
        if (!moving) return items;
        const occupant = items.find(i => i.id !== item.id && i.position?.x === newX && i.position?.y === newY);
        return items.map(it => {
          if (it.id === moving.id) {
            return { ...it, position: { x: newX, y: newY } };
          }
          if (occupant && it.id === occupant.id) {
            return { ...it, position: { x: moving.position?.x, y: moving.position?.y } };
          }
          return it;
        });
      };

      if (isInventoryMove) {
        return { ...prev, items: reorder(prev.items) };
      }
      if (isTargetMove && prev.target) {
        return { ...prev, target: { ...prev.target, items: reorder(prev.target.items) } };
      }
      return prev;
    });
  }, []);

  const mouseUp = useCallback((event: MouseEvent) => {
    pendingDrag.current = undefined;
    const drag = activeDrag.current;
    activeDrag.current = undefined;
    const dragedItem = drag?.item;
    if (dragedItem != null && drag) {
      const attachmentCard = attachmentsWeaponId && document.elementsFromPoint(event.clientX, event.clientY).map(el => el.closest('[data-attach-slot]')).find(Boolean) as HTMLElement | null;
      if (attachmentsWeaponId) {
        if (attachmentCard && dragFrom.current === 'inventory' && dragedItem.name && attachmentCard.dataset.attachAccepts?.split(',').includes(dragedItem.name)) {
          fetchNui('nui:inventory:attachments:install', { item: dragedItem.name });
        }
        setDragedItem(undefined);
        if (dragTimeout.current) { clearTimeout(dragTimeout.current); dragTimeout.current = undefined; }
        return;
      }
      if (dragFrom.current) {
        // La case réellement sous le pointeur au relâchement fait autorité.
        // Les mouseenter du parent pouvaient écraser la case par "inventory".
        const element = document.elementFromPoint(event.clientX, event.clientY);
        const cellWithTarget = element?.closest('[data-droptarget]') as HTMLElement | null;
        let dropTarget = (cellWithTarget?.dataset.droptarget || dropTo.current) as DragContainers | "";
        if (!dropTarget && (element?.id === "inventory" || element?.id === "weapon-slots")) dropTarget = "throw";
        if (dropTarget) {
          // On ne fait l'optimistic move QUE si une action serveur est prévue.
          // Sans ça, un drop ignoré (ex: multi-sélection sur inventory-grid) déplace l'item
          // visuellement mais le serveur ne push rien → état fantôme avec items superposés
          // jusqu'au prochain refresh d'inventaire.
          const action = getDropAction(drag.from, dropTarget, dragedItem, drag.selection, drag.quantity, category);
          if (action) {
            applyOptimisticMove(drag.from, dropTarget, dragedItem);
            action();
          }
        }
      }
      setDragedItem(undefined);
    }
    if (dragTimeout.current) {
      clearTimeout(dragTimeout.current);
      dragTimeout.current = undefined;
    }
  }, [applyOptimisticMove, category, attachmentsWeaponId]);

  useEffect(() => {
    document.addEventListener("mousemove", mouseMove);
    document.addEventListener("mouseup", mouseUp);
    return () => {
      document.removeEventListener("mousemove", mouseMove);
      document.removeEventListener("mouseup", mouseUp);
    };
  }, [mouseMove, mouseUp]);

  const onTargetCategoryChange = useCallback((newCategory: InventoryCategory) => {
    dragFrom.current = "";
    dropTo.current = "";
    setTargetCategory(newCategory);
    sessionStorage.setItem("inventory_target_category", newCategory);
  }, []);


  const onCategoryChange = useCallback((newCategory: InventoryCategory) => {
    dragFrom.current = "";
    dropTo.current = "";
    setCategory(newCategory);
    sessionStorage.setItem("inventory_category", newCategory);
  }, []);

  const clearSearchAndRevealItem = useCallback((item: IInventoryItem) => {
    if (!searchQuery.trim()) return;
    const itemCategory: InventoryCategory = item.name === "keys"
      ? "keys"
      : item.type ?? "items";
    setSearchQuery('');
    setClothesFilter('all');
    setCategory(itemCategory);
    sessionStorage.setItem("inventory_category", itemCategory);
  }, [searchQuery]);

  const onItemClick = useCallback((item: IInventoryItem, from: "inventory" | "target") => {
    if (attachmentsWeaponId && from === "inventory") {
      const installed = installedAccessories.find(accessory => accessory.item === item.name);
      if (installed) { void fetchNui("nui:inventory:attachments:remove", { hash: installed.hash }, { data: { ok: true } }); return; }
    }
    setSelectedInstalledHash(undefined);
    if (from === "inventory") clearSearchAndRevealItem(item);
    setClickType("left")
    const previousSource = dragFrom.current;
    dragFrom.current = from;
    if (multiSelect) {
      setSelected(old => {
        if (!old || previousSource !== from) {
          return [item];
        }
        if (!Array.isArray(old)) {
          return [old, item]
        }
        const nextSelection = old.find(e => e.id === item.id) !== undefined
          ? old.filter(e => e.id !== item.id)
          : [...old, item];
        if (nextSelection.length === 0) {
          setTargetFocus(undefined);
          return undefined;
        }
        return nextSelection;
      });
      return
    } else {
      const isSameItem = !Array.isArray(selected) && selected?.id === item.id && previousSource === from;
      if (isSameItem) {
        setSelected(undefined);
        setTargetFocus(undefined);
        return;
      }
      setSelected(item);
    }
  }, [selected, clickType, multiSelect, clearSearchAndRevealItem, attachmentsWeaponId, installedAccessories]);

  const onInventoryItemRightClick = useCallback((item: IInventoryItem) => {
    clearSearchAndRevealItem(item);
    dragFrom.current = "inventory";
    setSelected(item);
    setClickType("right");
  }, [clearSearchAndRevealItem]);

  return (<>
    {visible && inventoryData && <div id="inventory" className={`inventory-wrapper` + (chestInteraction ? ' chest' : '') + (dragedItem ? ' is-dragging' : '') + (attachmentsWeaponId ? ' weapon-customizing' : '')} style={{ background: '#00000045', ...themeVars }}>
      {/* Custom CSS Niveau 2 : injecté dynamiquement, scopé à #inventory pour pas pourrir le reste de l'app */}
      {(customCss.panel || customCss.cell || customCss.item || customCss.header || customCss.hud || customCss.shortcut || customCss.money || customCss.weight) && (
        <style dangerouslySetInnerHTML={{ __html: `
          ${customCss.panel ? `#inventory .inventory-main-container { ${customCss.panel} }` : ''}
          ${customCss.cell ? `#inventory .item-grid-cell { ${customCss.cell} }` : ''}
          ${customCss.item ? `#inventory .inventory-item { ${customCss.item} }` : ''}
          ${customCss.header ? `#inventory .category-navigation .navigation.active, #inventory .inventory-target-header { ${customCss.header} }` : ''}
          ${customCss.hud ? `#inventory .inventory-hud { ${customCss.hud} }` : ''}
          ${customCss.shortcut ? `#inventory .weapon-slots, #inventory .weapon-slots > * { ${customCss.shortcut} }` : ''}
          ${customCss.money ? `#inventory .hud-money { ${customCss.money} }` : ''}
          ${customCss.weight ? `#inventory .inventory-weight, #inventory .weight-bar { ${customCss.weight} }` : ''}
        ` }} />
      )}
      {!healthOpen && !attachmentsWeaponId && (
        <InventoryHud
          thirst={inventoryData?.thirst ?? 100}
          hunger={inventoryData?.hunger ?? 100}
          maxWeight={inventoryData?.maxWeight ?? 100}
          currentWeight={inventoryData?.currentWeight ?? 100}
          playerInfo={inventoryData?.playerInfo}
        />
      )}
      {!!dragedItem && (() => {
        const dragSize = inventoryStyle === "modern" ? 60 : 120;
        const draggedSelection = Array.isArray(selected) && selected.length > 1
          ? [
              ...selected.filter(item => item.id !== dragedItem.id).slice(-2),
              dragedItem,
            ]
          : [dragedItem];
        const ghost = (
          <div
            className={`item-container disable-hover dragging-item ${inventoryStyle === "modern" ? "is-modern" : ""}`}
            style={{
              width: `${dragSize}px`,
              height: `${dragSize}px`,
              left: Math.ceil(mousePos.x - dragSize / 2) + "px",
              top: Math.ceil(mousePos.y - dragSize / 2) + "px",
              scale: 'var(--scale)', position:'fixed', pointerEvents:'none', zIndex:1000
            }}>
            <div className="dragging-item-stack">
              {draggedSelection.map((item, index) => (
                <div
                  className="dragging-item-layer"
                  key={`${item.id}-${index}`}
                  style={{ '--drag-layer': draggedSelection.length - index - 1 } as React.CSSProperties}
                >
                  <InventoryItem {...item} dragged={false} selected={false} />
                </div>
              ))}
            </div>
          </div>
        );
        return attachmentsWeaponId ? createPortal(<div className="inventory-wrapper" style={{position:"fixed",inset:0,padding:0,pointerEvents:"none",zIndex:1000,background:"none",...themeVars}}>{ghost}</div>, document.body) : ghost;
      })()}
      <div className="inventory-base-container" style={inventoryData?.target ? { scale: 'var(--scale)', transformOrigin: 'center' } : {}}>
        <div className="player-inventory" style={playerPanelStyle}>
          <div className="inventory-main-container" style={!inventoryData?.target ? { scale: 'var(--scale)', transformOrigin: 'left' } : {}}>
            <InventoryCategoriesNavigation
              current={attachmentsWeaponId ? 'items' : category ?? 'items'}
              accessoriesOnly={!!attachmentsWeaponId}
              onChange={onCategoryChange}
            />
            <div className={`inventory-grids-container${!attachmentsWeaponId && category === 'clothes' ? ' inventory-clothes' : ''}`} style={playerGridStyle}>
              {!attachmentsWeaponId && category === 'clothes' && (
                <div className="clothes-filters">
                  {clothesFilterList.map(e => (
                    <div
                      key={e.name}
                      className={"clothes-filter" + (e.name === clothesFilter ? ' active' : '')}
                      onClick={() => setClothesFilter(e.name)}
                    >
                      <MediaCdn path="assets/icons" name={e.icon} />
                    </div>
                  ))}
                </div>
              )}
              {inventoryStyle === "modern" ? (
                <InventoryItemModern
                  containerName="inventory"
                  maxSlots={attachmentsWeaponId ? Math.max(12, Math.ceil(accessoryItems.length / 4) * 4) : undefined}
                  items={attachmentsWeaponId ? accessoryItems : displayedItems}
                  compact={!!attachmentsWeaponId || Boolean(searchQuery.trim())}
                  onItemClick={i => onItemClick(i, "inventory")}
                  setDropTo={setDropTo}
                  onItemDragStart={i => startDrag(i, "inventory")}
                  draggedItem={dragedItem}
                  selectedItem={selected}
                  selectedItems={Array.isArray(selected) ? selected : undefined}
                  onItemRightClick={onInventoryItemRightClick}
                  onOpenNote={(item) => { setSelected(item); setNoteModalOpen(true); }}
                  onQuantityChange={setQuantity}
                />
              ) : (
                <InventoryItemGrid
                  containerName="inventory"
                  separateByName={category === "clothes"}
                  separateByWeight={category === "weapons"}
                  maxSlots={attachmentsWeaponId ? Math.max(12, Math.ceil(accessoryItems.length / 4) * 4) : undefined}
                  items={attachmentsWeaponId ? accessoryItems : displayedItems}
                  compact={!!attachmentsWeaponId || Boolean(searchQuery.trim())}
                  onItemClick={i => onItemClick(i, "inventory")}
                  setDropTo={setDropTo}
                  onItemDragStart={i => startDrag(i, "inventory")}
                  draggedItem={dragedItem}
                  selectedItem={selected}
                  selectedItems={Array.isArray(selected) ? selected : undefined}
                  onItemRightClick={onInventoryItemRightClick}
                />
              )}
            </div>
            {attachmentsWeaponId && <section className="weapon-statistics">
              <div className="weapon-statistics-title"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="7"/><path d="M12 1v6m0 10v6M1 12h6m10 0h6"/></svg>Statistiques</div>
              <div className="weapon-statistics-rows">
                {[
                  { label: 'Dégâts', value: weaponStatistics?.damage, base: weaponStatistics?.base?.damage, maximum: 100, unit: '' },
                  { label: 'Portée', value: weaponStatistics?.range, base: weaponStatistics?.base?.range, maximum: 500, unit: ' m' },
                  { label: 'Cadence de tir', value: weaponStatistics?.rpm, base: weaponStatistics?.base?.rpm, maximum: 1200, unit: ' tirs/min' },
                  { label: 'Précision', value: weaponStatistics?.precision, base: weaponStatistics?.base?.precision, maximum: 100, unit: ' / 100' },
                  { label: 'Chargeur', value: weaponStatistics?.capacity, base: weaponStatistics?.base?.capacity, maximum: 100, unit: ' balles' },
                ].map(({label, value, base, maximum, unit}) => {
                  const percent = (n: number) => Math.min(100,Math.max(0,n/maximum*100));
                  const delta = value !== undefined && base !== undefined ? value-base : 0;
                  return <div className="weapon-statistic" key={label} title={label === 'Précision' ? 'Indice calculé à partir de la dispersion : plus élevé = plus précis.' : label === 'Portée' ? 'Indice de portée en mètres, tenant compte des modificateurs de portée des accessoires.' : undefined}>
                  <span className="weapon-statistic-label">{label}<span>{value === undefined ? '—' : `${Number(value.toFixed(1)).toLocaleString('fr-FR')}${unit}`}{Math.abs(delta) >= .05 && <b className={delta > 0 ? 'stat-gain' : 'stat-loss'}> {delta > 0 ? '+' : ''}{Number(delta.toFixed(1)).toLocaleString('fr-FR')}</b>}</span></span>
                  <div className="weapon-statistic-track" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={Math.max(maximum,value ?? 0)} aria-valuenow={value}>
                    {value !== undefined && <div className="weapon-statistic-fill" style={{width: `${percent(Math.min(value,base ?? value))}%`}}/>}
                    {value !== undefined && base !== undefined && Math.abs(delta) >= .05 && <div className={`weapon-statistic-delta ${delta > 0 ? 'stat-gain' : 'stat-loss'}`} style={{left:`${percent(Math.min(value,base))}%`,width:`${Math.abs(percent(value)-percent(base))}%`}}/>}
                  </div>
                </div>;
                })}
              </div>
            </section>}
            {!attachmentsWeaponId && !selected && !chestInteraction && (
              <label className="inventory-bottom-search">
                <span className="inventory-bottom-search-icon">
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <circle cx="11" cy="11" r="6.5" />
                    <path d="m16 16 4 4" />
                  </svg>
                </span>
                <input
                  type="search"
                  value={searchQuery}
                  onChange={event => setSearchQuery(event.currentTarget.value)}
                  placeholder={t("inventory.search.itemPlaceholder")}
                  aria-label={t("inventory.search.itemPlaceholder")}
                />
              </label>
            )}
            {!attachmentsWeaponId && inventoryStyle !== "modern" && selected && !chestInteraction && <div className="action-buttons">
              <div className={`button-container ${targetFocus === 'quantity' ? 'active' : ''}`} onClick={() => {
                setTargetFocus('quantity');
              }}>
                <div className="button" style={{ paddingLeft: 20 }}>
                  <MediaCdn
                    path="assets/icons"
                    name="quantitys.svg"
                    props={{
                      style: {
                        left: 20,
                      },
                    }}
                  />
                  {t("inventory.actions.quantity")}
                </div>
                <div className="alt-button">
                  <div className="box" />
                  <MediaCdn path="assets/icons" name="quantitys.svg" />
                  <input
                    ref={quantityInputRef}
                    onBlur={() => {setTargetFocus(undefined); fetchNui('nui:inventory:unfocus'); }}
                    type="number"
                    min={0}
                    step={1}
                    value={quantity}
                    onFocus={handleFocus}
                    onKeyDown={(e) => { if (isBlockedNumKey(e.key)) e.preventDefault(); }}
                    onChange={(e) => setQuantity(toIntQty(e?.currentTarget?.value ?? 0))}
                  />
                </div>
              </div>

              <div className={`button-container ${targetFocus === 'split' ? 'active' : ''}`} onClick={() => {
                setTargetFocus('split');
                fetchNui('nui:inventory:focus');
              }}>
                <div className="button" style={{ paddingLeft: 20 }}>
                  <MediaCdn
                    path="assets/icons"
                    name="splits.svg"
                    props={{
                      style: {
                        left: 15,
                      },
                    }}
                  />
                  {t("inventory.actions.split")}</div>
                <div className="alt-button">
                  <div className="box" />
                  <MediaCdn path="assets/icons" name="splits.svg" props={{
                    style: {
                      left: 15,
                    },
                  }} />
                  <input
                    ref={splitInputRef}
                    onBlur={() => { setTargetFocus(undefined); fetchNui('nui:inventory:unfocus'); }}
                    onFocus={handleFocus}
                    type="number"
                    min={0}
                    step={1}
                    value={split}
                    onKeyDown={(e) => { if (isBlockedNumKey(e.key)) e.preventDefault(); }}
                    onChange={(e) => setSplit(toIntQty(e?.currentTarget?.value ?? 0))}
                  />
                </div>
              </div>

              <div className={`button-container ${targetFocus === 'rename' ? 'active' : ''}`} onClick={() => {
                setTargetFocus('rename');
                fetchNui('nui:inventory:focus');
              }}>
                <div className="button" style={{ paddingLeft: 20 }}>
                  <MediaCdn path="assets/icons" name="renames.svg" props={{
                    style: {
                      left: 17,
                    },
                  }} />
                  {t("inventory.actions.rename")}</div>
                <div className="alt-button">
                  <div className="box" />
                  <MediaCdn path="assets/icons" name="renames.svg" props={{
                    style: {
                      left: 17,
                    },
                  }} />
                  <input
                    ref={renameInputRef}
                    onBlur={() => { setTargetFocus(undefined); fetchNui('nui:inventory:unfocus'); }}
                    onFocus={handleFocus}
                    type="text"
                    value={rename}
                    onChange={(e) => setRename(e?.currentTarget?.value)}
                  />
                </div>
              </div>

              {/*
              <div className="button-container" onClick={() => {
                if (Array.isArray(selected)) return;
                setNoteModalOpen(true);
              }}>
                <div className="button" style={{ paddingLeft: 20 }}>
                  <MediaCdn path="assets/icons" name="renames.svg" props={{
                    style: { left: 17 },
                  }} />
                  Note</div>
                <div className="alt-button" style={{ paddingLeft: 30 }}>
                  <div className="box" />
                  Note
                </div>
              </div>
              */}

            </div>}
          </div>
        </div>
        {chestInteraction && <div className="middle-action-buttons">
          <div className="button-container"
            onClick={() => {
              if (!!selected) {
                fetchNui('nui:inventory:trade', { item: selected, source: dragFrom.current, quantity });
              }
            }}
            onMouseEnter={() => setDropTo('give')}
            onMouseLeave={() => setDropTo('')}
            style={{ marginBottom: 'auto', marginTop: 363 }}
          >
            <div className="button"
              style={{ paddingLeft: 18 }}>
              <MediaCdn path="assets/icons" name="mouse-arrows.svg" props={{
                style: {
                  'left': 25
                }
              }} />
              {t("inventory.actions.exchange")}</div>
            <div className="alt-button" style={{ paddingLeft: 45 }}>
              <div className="box">E</div>
              {t("inventory.actions.exchange")}</div>
          </div>
          {((Array.isArray(selected) && selected.length === 1)) || !Array.isArray(selected) &&
            <div className={`button-container ${targetFocus === 'quantity' ? 'active' : ''}`} onClick={() => {
              setTargetFocus('quantity');
            }}>
              <div className="button" style={{ paddingLeft: 20 }}>
                <MediaCdn
                  path="assets/icons"
                  name="quantitys.svg"
                  props={{
                    style: {
                      left: 27,
                    },
                  }}
                />
                {t("inventory.actions.quantity")}
              </div>
              <div className="alt-button">
                <div className="box" />
                <MediaCdn path="assets/icons" name="quantitys.svg" />
                <input
                  ref={targetQuantityInputRef}
                  onBlur={() => {setTargetFocus(undefined); fetchNui('nui:inventory:unfocus'); }}
                  type="number"
                  min={0}
                  step={1}
                  value={quantity}
                  onFocus={handleFocus}
                  onKeyDown={(e) => { if (isBlockedNumKey(e.key)) e.preventDefault(); }}
                  onChange={(e) => setQuantity(toIntQty(e?.currentTarget?.value ?? 0))}
                />
              </div>
            </div>}

          <div className={"button-container" + (multiSelect ? ' active' : '')} onClick={() => {
            setMultiSelect(old => !old);
          }} style={{ marginTop: 10 }}>
            <div className="button"
              style={{ paddingLeft: 21 }}>
              <MediaCdn path="assets/icons" name="selections.svg" props={{
                style: {
                  'left': 28
                }
              }} />
              {t("inventory.actions.select")}</div>
            <div className="alt-button" style={{ paddingLeft: 40 }}>
              <div className="boxCtrl">CTRL</div>
              {t("inventory.actions.select")}</div>
          </div>
        </div>}
        {!!inventoryData.target && (
          <div className="target-inventory" style={targetPanelStyle}>
            <div className="inventory-main-container">
              {inventoryData.target.search ? (
                <InventoryCategoriesNavigation
                  current={targetCategory ?? 'items'}
                  onChange={onTargetCategoryChange}
                />
              ) : (
                <div className={inventoryData.target.locker ? "category-navigation locker-header" : undefined}>
                  <div className={inventoryData.target.locker ? "navigation active locker-summary" : "inventory-target-header"}>
                  {inventoryData.target.locker ? <div className="locker-category-icon"><MediaCdn path="assets/icons" name="items.svg" /></div> : <MediaCdn path="assets/icons" name="items.svg" />}
                  <div className={inventoryData.target.locker ? "inventory-target-name navigation-label" : "inventory-target-name"}>{inventoryData.target.name}</div>
                  <div
                    className="inventory-target-weight"
                    style={{ backgroundImage: `url("${getCdnUrl2("assets/inventory/cdnweight.svg")}")` }}
                    onMouseEnter={(e) => setTargetWeightTooltip({ x: e.clientX, y: e.clientY })}
                    onMouseMove={(e) => setTargetWeightTooltip({ x: e.clientX, y: e.clientY })}
                    onMouseLeave={() => setTargetWeightTooltip(null)}
                  >
                    <svg height="40" width="40">
                      <circle
                        cx="20"
                        cy="20"
                        r="16"
                        fill="transparent"
                        stroke="rgba(255, 255, 255, 0.2)"
                        strokeWidth="3"
                      />
                    </svg>
                    <svg height="40" width="40">
                      <circle
                        cx="20"
                        cy="20"
                        r="16"
                        stroke="white"
                        strokeWidth="3"
                        fill="transparent"
                        strokeDasharray={`${2 * Math.PI * 16 * (inventoryData.target.currentWeight / inventoryData.target.maxWeight)}, ${2 * Math.PI * 16}`}
                        style={{ transform: "rotate(-90deg)", transformOrigin: "50% 50%" }}
                      />
                    </svg>
                  </div>
                  </div>
                </div>
              )}
              <div className="inventory-grids-container" style={targetGridStyle}>
                {inventoryStyle === "modern" ? (
                  <InventoryItemModern
                    containerName="target"
                    items={targetDisplayedItems}
                    maxSlots={inventoryData.target.maxSlots}
                    onItemClick={i => onItemClick(i, "target")}
                    setDropTo={setDropTo}
                    onItemDragStart={i => startDrag(i, "target")}
                    selectedItem={selected}
                    draggedItem={dragedItem}
                    selectedItems={Array.isArray(selected) ? selected : undefined}
                    onItemRightClick={(item) => { dragFrom.current = "target"; setSelected(item); setClickType("right") }}
                    onOpenNote={(item) => { setSelected(item); setNoteModalOpen(true); }}
                    onQuantityChange={setQuantity}
                  />
                ) : (
                  <InventoryItemGrid
                    containerName="target"
                    items={targetDisplayedItems}
                    maxSlots={inventoryData.target.maxSlots}
                    onItemClick={i => onItemClick(i, "target")}
                    setDropTo={setDropTo}
                    onItemDragStart={i => startDrag(i, "target")}
                    selectedItem={selected}
                    draggedItem={dragedItem}
                    selectedItems={Array.isArray(selected) ? selected : undefined}
                    onItemRightClick={(item) => { dragFrom.current = "target"; setSelected(item); setClickType("right") }}
                  />
                )}
              </div>
            </div>
          </div>
        )}
        {inventoryData.target && (
          <WeightTooltip
            pos={targetWeightTooltip}
            current={inventoryData.target.currentWeight}
            max={inventoryData.target.maxWeight}
          />
        )}
        {selected && !chestInteraction && !attachmentsWeaponId && (
          <div className="inventory-selection-shortcuts" aria-label="Raccourcis de l'objet sélectionné">
            <div className="inventory-selection-shortcut">
              <span>{t("inventory.actions.select")}</span>
              <kbd>CTRL</kbd>
            </div>
            <div className="inventory-selection-shortcut">
              <span>{t("inventory.actions.throw")}</span>
              <kbd>Y</kbd>
            </div>
            <div className="inventory-selection-shortcut">
              <span>{t("inventory.actions.give")}</span>
              <kbd>E</kbd>
            </div>
            {selectedWeaponId && <button className="inventory-selection-shortcut" onClick={() => openAttachments(selectedWeaponId)}><span>Personnaliser</span><kbd>H</kbd></button>}
          </div>
        )}
        {!chestInteraction && !attachmentsWeaponId && <InventoryWeaponSlots
          onItemDragStart={startDrag}
          setDropTo={setDropTo}
          shortcuts={inventoryData.shortcuts}
          items={inventoryData?.items ?? []}
          initialShow={inventoryData.showShortcut ?? true}
          healthOpen={healthOpen}
          settingsOpen={settingsOpen}
          onSelectQuickInventory={() => {
            setHealthOpen(false);
            setSettingsOpen(false);
          }}
          onToggleHealth={() => {
            setSettingsOpen(false);
            setHealthOpen(open => !open);
          }}
          onToggleSettings={() => {
            setHealthOpen(false);
            setSettingsOpen(open => !open);
          }}
          onShortcutVisibilityChange={(show) => {
            fetchNui('nui:inventory:toggle-shortcuts', { active: show });
          }}
        />}
        {settingsOpen && !notifEditorOpen && (
          <SettingsPanel
            onClose={() => setSettingsOpen(false)}
            onStartMoveNotif={() => {
              setSettingsOpen(false);
              setNotifEditorOpen(true);
            }}
          />
        )}
      </div>
    </div>}
    {visible && noteModalOpen && selected && !Array.isArray(selected) && (
      <NoteModal
        initialNote={selected.metadatas?.note ?? ''}
        onCancel={() => setNoteModalOpen(false)}
        onSave={(note) => {
          fetchNui('nui:inventory:set-note', { item: selected, note });
          setNoteModalOpen(false);
        }}
      />
    )}
    {visible && attachmentsWeaponId && <WeaponAttachments weaponId={attachmentsWeaponId}
      durability={weaponDurability} draggedItemName={dragedItem?.name} onClose={closeAttachments} onAccessories={setAccessoryNames} onStatistics={setWeaponStatistics} onInstalled={setInstalledAccessories} onCompatible={setCompatibleAccessories} onSelectInstalled={setSelectedInstalledHash} />}
    {visible && healthOpen && !chestInteraction && <HealthPanel />}
    {visible && notifEditorOpen && (
      <NotifPositionEditor onDone={() => setNotifEditorOpen(false)} />
    )}
    {visible && liveEditOpen && (
      <LiveEditPopup onDone={() => setLiveEditOpen(false)} />
    )}
    {visible && layoutEditOpen && !inventoryData?.target && (
      // Placeholder target en position fixed à droite. Pas de wrapper supplémentaire, juste
      // .target-inventory comme le panneau réel — mêmes classes CSS pour que la preview matche le rendu in-game.
      <div
        className="target-inventory layout-edit-fake-target"
        style={{
          position: 'fixed',
          right: 'calc(8% + ' + (-targetLayout.offsetX) + 'px)',
          top: '50%',
          transform: `translateY(calc(-50% + ${targetLayout.offsetY}px))`,
          width: `${targetLayout.width}px`,
          zIndex: 110,
          ...themeVars,
        }}
      >
        <div className="inventory-main-container">
          <div className="inventory-target-header">
            <MediaCdn path="assets/icons" name="items.svg" />
            <div className="inventory-target-name">{t("inventory.layoutEdit.chestPreview")}</div>
            <div
              className="inventory-target-weight"
              style={{ backgroundImage: `url("${getCdnUrl2("assets/inventory/cdnweight.svg")}")` }}>
              <svg height="40" width="40">
                <circle cx="20" cy="20" r="16" fill="transparent" stroke="rgba(255, 255, 255, 0.2)" strokeWidth="3" />
              </svg>
              <svg height="40" width="40">
                <circle
                  cx="20" cy="20" r="16" stroke="white" strokeWidth="3" fill="transparent"
                  strokeDasharray={`${2 * Math.PI * 16 * 0.42}, ${2 * Math.PI * 16}`}
                  style={{ transform: 'rotate(-90deg)', transformOrigin: '50% 50%' }}
                />
              </svg>
            </div>
          </div>
          <div className="inventory-grids-container" style={{ height: targetLayout.height > 0 ? `${targetLayout.height}px` : 618 }}>
            <div className="layout-edit-fake-grid">
              {Array.from({ length: 24 }).map((_, i) => (
                <div key={i} className="inventory-item layout-edit-fake-cell">
                  {(i === 1 || i === 7 || i === 14) && (
                    <>
                      <div className="item-quantity">{i === 1 ? 3 : i === 7 ? 12 : 1}</div>
                      <div className="item-image" style={{ background: 'linear-gradient(135deg, rgba(94,108,182,0.4), rgba(41,47,80,0.4))' }} />
                      <div className="item-label">{t("inventory.layoutEdit.preview")}</div>
                    </>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    )}
    {visible && layoutEditOpen && (
      <LayoutEditOverlay onDone={() => setLayoutEditOpen(false)} />
    )}
  </>
  );
};

export default Inventory;
