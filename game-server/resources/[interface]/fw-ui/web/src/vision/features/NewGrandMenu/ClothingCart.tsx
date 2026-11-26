import {playCartAddSound, playCartCheckoutSound} from '@utils/playSound';
import {useEffect, useRef, useState} from 'react';
import {fetchNui} from '@/hook';
import cartIcon from './add-to-cart.svg';

type Entry = {key: string; label: string; price: number; quantity?: number; image?: string};
const categoryNames: Record<string, string> = {
  torso2: 'Haut', torso: 'Bras', undershirt: 'Sous-haut', pants: 'Pantalon', legs: 'Pantalon',
  shoes: 'Chaussures', hat: 'Chapeau', bag: 'Sac', glasses: 'Lunettes', accessory: 'Accessoire',
  mask: 'Masque', divers: 'Sous-haut', decals: 'Décal', kevlar: 'Gilet',
};
function articleLabel(entry: Entry) {
  const [category, reference] = entry.key.split(':');
  return `${categoryNames[category] || 'Article'} - ${reference ?? entry.label}`;
}
let previewBalance = 100;
type PaymentNotice = {type: string; message: string; secondText: string};
type Result = {items: Entry[]; error?: string};
export default function ClothingCart({onPurchased, onNotify, item, category, onConfirm, onBack, images, hideHints = false, hintsRight = false, variation = false}: {onPurchased: () => void; onNotify: (notice: PaymentNotice) => void; variation?: boolean; hintsRight?: boolean; hideHints?: boolean; images: Record<string, string>; onConfirm: () => void; onBack: () => void; item?: {model: string | number; price?: unknown; image?: string}; category?: string}) {
  const [items, setItems] = useState<Entry[]>([]);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const lock = useRef(false);
  const [addPulse, setAddPulse] = useState(0);
  const [quantityPulse, setQuantityPulse] = useState({key: '', version: 0});
  const [arrivingKey, setArrivingKey] = useState<string | null>(null);
  const animationTimer = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => () => clearTimeout(animationTimer.current), []);
  const preview = !window.GetParentResourceName;
  useEffect(() => {
    if (!preview) fetchNui<Result>('nui:binco:cart:list').then(result => {
      if (Array.isArray(result?.items)) setItems(result.items);
    });
  }, [preview]);
  async function act(action: 'add' | 'increment' | 'remove' | 'checkout', key?: string, selectedItem = item) {
    if (lock.current) return;
    lock.current = true; setBusy(true);
    try {
      let result: Result;
      if (preview) {
        const entry = {key: `${category}:${selectedItem?.model}`, label: `${category || 'Article'} · ${item?.model}`, price: Number(selectedItem?.price) || 0, image: selectedItem?.image};
        if (action === 'checkout') {
          const total = items.reduce((sum, entry) => sum + entry.price * (entry.quantity ?? 1), 0);
          if (total > previewBalance) {
            result = {items, error:'Fonds insuffisants.'};
            onNotify({type:'rouge', message:'Fonds insuffisants', secondText:'Il manque ' + (total-previewBalance).toLocaleString('fr-FR') + '$'});
          } else {
            previewBalance -= total;
            result = {items:[]};
            onNotify({type:'vert', message:'Paiement effectué', secondText:total.toLocaleString('fr-FR') + '$'});
          }
        } else if (action === 'increment') {
          result = {items: items.map(entry => entry.key === key ? {...entry, quantity: (entry.quantity ?? 1) + 1} : entry)};
        } else result = {items: action === 'remove' ? items.flatMap(entry => entry.key !== key ? [entry] : (entry.quantity ?? 1) > 1 ? [{...entry, quantity: (entry.quantity ?? 1) - 1}] : []) : [...items.filter(i => i.key !== entry.key), entry]};
      } else result = await fetchNui<Result>(`nui:binco:cart:${action}`, {key, image: selectedItem?.image});
      if (!Array.isArray(result?.items)) throw new Error();
      if (action === 'add' && !result.error) {
        playCartAddSound();
        setAddPulse(value => value + 1);
        setArrivingKey(key ?? result.items[result.items.length - 1]?.key ?? null);
        clearTimeout(animationTimer.current);
        animationTimer.current = setTimeout(() => setArrivingKey(null), 650);
      }
      if (action === 'increment' && !result.error && key) {
        playCartAddSound();
        setQuantityPulse(previous => ({key, version: previous.version + 1}));
      }
      setItems(result.items);
      if (result.error && !preview) onNotify({type:'rouge',message:result.error,secondText:''}); setOpen(true);
      if (action === 'checkout' && !result.error && result.items.length === 0) {
        playCartCheckoutSound();
        onPurchased();
      }
    } catch { onNotify({type:'rouge',message:'Le panier est indisponible. Réessaie.',secondText:''}); setOpen(true); }
    finally { lock.current = false; setBusy(false); }
  }
  useEffect(() => {
    if (!item) return;
    const addWithMouse = (event: MouseEvent) => {
      const target = event.target as HTMLElement;
      if (target?.closest('input, textarea, [contenteditable="true"]')) return;
      const card = target?.closest('.newgrandcatalogue__navbar__container__item');
      if (card && !card.classList.contains('active')) return;
      event.preventDefault(); void act('add');
    };
    const addSelected = (event: Event) => { void act('add', undefined, (event as CustomEvent).detail ?? item); };
    window.addEventListener('clothing-cart:add-selected', addSelected);
    window.addEventListener('contextmenu', addWithMouse);
    return () => {
      window.removeEventListener('clothing-cart:add-selected', addSelected);
      window.removeEventListener('contextmenu', addWithMouse);
    };
  }, [item, items, busy]);
  return <div className="clothingCart">
    <button className="clothingCartCheckout" disabled={!items.length || busy} onClick={() => act('checkout')}>
      {busy ? 'En cours…' : 'Acheter · ' + items.reduce((sum, entry) => sum + entry.price * (entry.quantity ?? 1), 0).toLocaleString('fr-FR') + '$'}
    </button>
    <div className="clothingCartIconWrap"><button key={addPulse} className={`clothingCartAdd ${items.length > 0 ? "hasItems" : ""} ${arrivingKey ? "isAdding" : ""}`} aria-label="Ajouter au panier" title="Ajouter au panier" disabled={!item || busy} onClick={() => act('add')}><img src={cartIcon} alt=""/><svg className="clothingCartPlus" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v16M4 12h16"/></svg></button>
    {items.length > 0 && <button className="clothingCartBadge" aria-label="Voir le panier" onClick={() => setOpen(!open)}>{items.reduce((sum, entry) => sum + (entry.quantity ?? 1), 0)}</button>}</div>
    {open && items.length > 0 && <section className="clothingCartPanel" aria-label="Panier">
      <div className="clothingCartItems">{items.length ? items.map(entry => <div key={entry.key === arrivingKey ? `${entry.key}-${addPulse}` : entry.key} className={entry.key === arrivingKey ? "clothingCartArriving" : undefined}>
        <img className="clothingCartThumbnail" src={entry.image || images[entry.key.split(":").slice(0, 2).join(":")]} alt={articleLabel(entry)} title={articleLabel(entry)} /><span className="clothingCartReference">{(entry.quantity ?? 1) > 1 && <span className="clothingCartQuantity">{entry.quantity}</span>}{articleLabel(entry)}</span><button className="clothingCartIncrement" disabled={busy} title="Ajouter un exemplaire" aria-label={"Ajouter un exemplaire de " + articleLabel(entry)} onClick={() => act("increment", entry.key)}><span key={quantityPulse.key === entry.key ? quantityPulse.version : 0} className={quantityPulse.key === entry.key ? "quantityPlusPulse" : undefined} aria-hidden="true">+</span></button><button className="clothingCartRemove" disabled={busy} aria-label={'Retirer un exemplaire de ' + articleLabel(entry)} onClick={() => act('remove', entry.key)}><span aria-hidden="true">×</span></button>
      </div>) : null}</div>
    </section>}
    <div className={`clothingKeyHints ${hintsRight ? "clothingKeyHintsRight" : ""}`} hidden={!item || hideHints} aria-label="Raccourcis clavier">
      <button disabled={!item || busy} onClick={onConfirm}><span>{variation ? 'Panier' : 'Variation'}</span><kbd>ENTER</kbd></button>
      <button disabled={busy} onClick={() => act('add')}><span>Panier</span><kbd>CLIC DROIT</kbd></button>
      <button onClick={onBack}><span>Retour</span><kbd>SUPR</kbd></button>
    </div>
  </div>;
}
