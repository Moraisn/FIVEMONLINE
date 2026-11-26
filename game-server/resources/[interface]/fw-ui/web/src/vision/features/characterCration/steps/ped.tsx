import './ped.scss';
import React, { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import Button from '../utils/button';
import CreationContexte from '../creationContexte';
import { fetchNui } from '@/hook';
import { ICharacterCreatorPedElement, ICharacterCreatorPedPhysique, ICharacterCreatorPedVariationElement } from '../types';
import MediaCdn from '@/components/mediaCdn/mediaCdn';
import { getCdnUrl2 } from '@utils/misc';
import { useT } from '@/i18n';
import { PED_COMPONENTS, PedSelectionResult, cyclePedOption, pedDrawables, pedTextures, setPedOption } from '../utils/pedOptions';
import fallbackPortrait from '../data/ped-placeholder.svg';
const maleBanner = "./vision-assets/assets/core-ui/ped-man-banner-v2.png" // fw : fichier local;
const femaleBanner = "./vision-assets/assets/core-ui/ped-woman-banner-v2.png" // fw : fichier local;
const animalBanner = "./vision-assets/assets/core-ui/ped-animal-banner-v2.png" // fw : fichier local;

const PED_BANNERS = { man: maleBanner, woman: femaleBanner, animal: animalBanner };
const LEGACY_PED_BANNER = /(?:^|\/)assets\/character-creator\/(?:malePed|femalePed)\.png(?:[?#].*)?$/i;

function Chevron({ direction }: { direction: 'left' | 'right' }) {
  return <svg width="12" height="18" viewBox="0 0 12 18" fill="none" aria-hidden="true" style={{ rotate: direction === 'left' ? '180deg' : undefined }}><path d="m4 3 6 6-6 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}

function PedImage({ model }: { model: ICharacterCreatorPedElement }) {
  return <img src={model.image || getCdnUrl2(`assets/PED/${model.label}.png`)} alt="" loading="lazy" draggable={false} onError={event => {
    if (!event.currentTarget.src.endsWith('ped-placeholder.svg')) { event.currentTarget.onerror = null; event.currentTarget.src = fallbackPortrait; }
  }} />;
}

const Ped: React.FC<{ onNext: () => void; nextLabel?: string; canProceed?: boolean }> = ({ onNext, nextLabel, canProceed = true }) => {
  const t = useT();
  const { setHideNavigation, peds, setHidden2, setCurrent, setData, data, creatorImages, setCanContinue, setNavigationGuard } = useContext(CreationContexte);
  const [selectedPed, setSelectedPed] = useState<ICharacterCreatorPedElement | null>(data.ped?.selectedPled ?? null);
  const [physique, setPhysique] = useState<ICharacterCreatorPedPhysique>(data.ped?.physique ?? {});
  const [variations, setVariations] = useState<ICharacterCreatorPedVariationElement[]>([]);
  const [browseSex, setBrowseSex] = useState<'man' | 'woman' | 'animal' | null>(null);
  const [preview, setPreview] = useState<{ model: ICharacterCreatorPedElement; result: PedSelectionResult } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const request = useRef(0);
  const canContinue = !!selectedPed && !busy && canProceed;
  const categoryBanner = (category: keyof typeof PED_BANNERS) => {
    const configured = category === 'man' ? creatorImages.malePed : category === 'woman' ? creatorImages.femalePed : undefined;
    return configured && !LEGACY_PED_BANNER.test(configured) ? configured : PED_BANNERS[category];
  };
  const filteredModels = useMemo(() => peds.filter(model => model.category === browseSex).sort((a, b) => Number(!!b.image) - Number(!!a.image) || a.label.localeCompare(b.label)), [peds, browseSex]);

  useEffect(() => {
    fetchNui('CreationPersonnage', { onglet: 'ped' });
    setHideNavigation(true);
    return () => { request.current++; };
  }, []);
  useEffect(() => { setCanContinue(canContinue); }, [canContinue]);

  const commit = (model: ICharacterCreatorPedElement, next: ICharacterCreatorPedPhysique) => {
    setData((previous: typeof data) => ({ ...previous, ped: { sexe: model.category, selectedPled: model, physique: next } }));
  };

  const chooseModel = async (model: ICharacterCreatorPedElement, previewOnly = true) => {
    const sequence = ++request.current;
    setBusy(true);
    setError('');
    // Browser preview has no GTA natives: one neutral option per component.
    const previewOptions = PED_COMPONENTS.flatMap(({ category }) => [
      { category, subCategory: model.category, id: 0, idVariante: 0 },
      { category, subCategory: model.category, id: 0, targetId: 0 },
    ]);
    const previewPhysique: ICharacterCreatorPedPhysique = Object.fromEntries(PED_COMPONENTS.map(({ category }) => [category, { type: { category, subCategory: model.category, id: 0, idVariante: 0 }, color: { category, subCategory: model.category, id: 0, targetId: 0 } }]));
    const response = await fetchNui<PedSelectionResult>('nui:char-creator:select-ped', { id: model.id, preview: previewOnly }, { data: { ok: true, modelId: model.id, variations: previewOptions, physique: previewPhysique } });
    if (sequence !== request.current) return;
    setBusy(false);
    if (!response?.ok || response.modelId !== model.id) { setError(response?.error || 'Ce modèle est indisponible. Choisissez un autre personnage.'); return; }
    if (previewOnly) { setPreview({ model, result: response }); return; }
    const next = response.physique ?? {};
    setSelectedPed(model);
    setPhysique(next);
    setVariations(response.variations ?? []);
    commit(model, next);

  };

  useEffect(() => { if (selectedPed) void chooseModel(selectedPed, false); }, []);
  const updateOption = (category: string, kind: 'type' | 'color', value?: ICharacterCreatorPedVariationElement) => {
    if (!value || !selectedPed || busy) return;
    const next = setPedOption(physique, variations, category, kind, value);
    setPhysique(next);
    commit(selectedPed, next);
  };
  const cancelPreview = useCallback(async () => {
    if (busy) return false;
    if (!browseSex) return true;
    setBusy(true);
    const response = await fetchNui<{ ok: boolean }>('nui:char-creator:cancel-ped', {}, { data: { ok: true } });
    setBusy(false);
    if (!response?.ok) { setError('Impossible de restaurer le personnage. Réessayez.'); return false; }
    setPreview(null); setBrowseSex(null); setError('');
    return true;
  }, [busy, browseSex]);
  useEffect(() => {
    setNavigationGuard(cancelPreview);
    return () => setNavigationGuard(null);
  }, [cancelPreview, setNavigationGuard]);
  const confirmPreview = async () => {
    if (!preview || busy) return;
    setBusy(true);
    const response = await fetchNui<{ ok: boolean }>('nui:char-creator:confirm-ped', { id: preview.model.id }, { data: { ok: true } });
    setBusy(false);
    if (!response?.ok) { setError('Impossible de sélectionner ce personnage. Réessayez.'); return; }
    const next = preview.result.physique ?? {};
    setSelectedPed(preview.model); setPhysique(next); setVariations(preview.result.variations ?? []);
    commit(preview.model, next);
    setPreview(null); setBrowseSex(null); setError('');
  };
  const back = useCallback(async () => {
    if (busy) return;
    if (browseSex) { await cancelPreview(); return; }
    setCurrent(0); setHideNavigation(false); setHidden2(false);
  }, [busy, browseSex, cancelPreview]);
  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.repeat || event.ctrlKey || event.altKey || event.metaKey || (event.target instanceof HTMLElement && event.target.closest('input,textarea,select,button,[contenteditable="true"]'))) return;
      if (event.key === 'Delete') { event.preventDefault(); back(); }
      if (event.key === 'Enter' && browseSex && preview && !busy) { event.preventDefault(); void confirmPreview(); }
      else if (event.key === 'Enter' && !browseSex && canContinue) { event.preventDefault(); onNext(); }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [back, canContinue, browseSex, preview, busy, onNext]);

  const selector = (category: string, kind: 'type' | 'color', label: string) => {
    const options = kind === 'type' ? pedDrawables(variations, category) : pedTextures(variations, category, physique[category]?.type?.idVariante);
    const value = physique[category]?.[kind];
    return <div className="pedOptionControl">
      <button type="button" aria-label={`${label} — Précédent`} disabled={busy || options.length < 2} onClick={() => updateOption(category, kind, cyclePedOption(options, value?.id, -1))}><Chevron direction="left" /></button>
      <span>{value ? `${value.id + 1} / ${options.length}` : '—'}</span>
      <button type="button" aria-label={`${label} — Suivant`} disabled={busy || options.length < 2} onClick={() => updateOption(category, kind, cyclePedOption(options, value?.id, 1))}><Chevron direction="right" /></button>
    </div>;
  };

  return <>
    <div className={`pedStep${browseSex ? ' pedBrowsing' : ''}`}>
      <header className="pedHeading">
        <div className="stepTitle"><MediaCdn path="assets/icons" name="usertorso.svg" props={{ className: 'pedHeadingIcon', width: 25, height: 25 }} /><span>Peds</span></div>
        <p>{browseSex ? 'Choisissez le personnage qui vous correspond.' : 'Choisissez et personnalisez votre PED.'}</p>
      </header>
      {error && <p className="pedError" role="alert">{error}</p>}
      {browseSex ? <>
        <div className="pedCatalogueHeading"><h2>{browseSex === 'man' ? 'Hommes' : browseSex === 'woman' ? 'Femmes' : 'Animaux'}</h2><span>{filteredModels.length} modèles</span></div>

        <div className="pedModelGrid" aria-label="Modèles de personnages" aria-busy={busy}>
          {filteredModels.map(model => <button type="button" key={model.id} disabled={busy} aria-label={model.label} aria-pressed={preview?.model.id === model.id} className={`pedModelCard${preview?.model.id === model.id ? ' selected' : ''}`} onClick={() => void chooseModel(model)}><PedImage model={model} /></button>)}
          {!filteredModels.length && <p className="pedEmpty">Aucun personnage disponible.</p>}
        </div>
      </> : <>
        <section className="pedSection">
          <h2>Personnage</h2>
          <div className="pedGenderChoices">
            {(['man', 'woman', 'animal'] as const).map(sex => <button type="button" key={sex} disabled={busy} className={`characterTypeButton${selectedPed?.category === sex ? ' selected' : ''}`} onClick={() => { setBrowseSex(sex); setError(''); setPreview(selectedPed?.category === sex ? { model: selectedPed, result: { ok: true, modelId: selectedPed.id, physique, variations } } : null); }}>
              <img className="pedCategoryPortrait" src={categoryBanner(sex)} alt="" draggable={false} onError={event => { event.currentTarget.onerror = null; event.currentTarget.src = PED_BANNERS[sex]; }} />
              <span className="pedPhotoName">{sex === 'man' ? 'Homme' : sex === 'woman' ? 'Femme' : 'Animaux'}</span>
            </button>)}
          </div>
        </section>
        {!selectedPed ? <p className="pedEmpty">Choisissez un type de personnage.</p> : <>
          <section className="pedSection pedClothing"><div className="pedClothingHead"><h2>Apparence</h2><span>Modèle</span><span>Variante</span></div>{PED_COMPONENTS.filter(component => pedDrawables(variations, component.category).length > 0).map(component => <div className="pedClothingRow" key={component.category}><span>{component.label}</span>{selector(component.category, 'type', component.label)}{selector(component.category, 'color', `${component.label} — Variante`)}</div>)}</section>
        </>}
      </>}
    </div>
    <div className="menuNavigationButtons"><Button className="creatorPrevious" disabled={busy} onClick={back}>{t('common.back')}</Button>{browseSex ? <Button className="creatorNext" type="success" disabled={!preview || busy} onClick={() => void confirmPreview()}>Sélectionner</Button> : <Button className="creatorNext" type="success" disabled={!canContinue} onClick={onNext}>{nextLabel ?? t('characterCreation.next')}</Button>}</div>
    <div className="creatorKeyHints" aria-label="Raccourcis clavier"><div className="creatorRotationHint" title="Maintenez le clic et glissez sur le personnage pour le faire tourner."><span>Rotation</span><svg width="21" height="24" viewBox="0 0 24 26" fill="#fff" stroke="#fff" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M8 13V5a2 2 0 0 1 4 0v7-8a2 2 0 0 1 4 0v8-6a2 2 0 0 1 4 0v10c0 5-3 8-7 8-3 0-5-2-7-5l-3-5a2 2 0 0 1 3-2l2 3" /></svg></div><div><span>Retour</span><kbd>SUPPR</kbd></div><div className={(browseSex ? !preview || busy : !canContinue) ? 'unavailable' : ''}><span>{browseSex ? 'Sélectionner' : 'Valider'}</span><kbd>ENTER</kbd></div></div>
  </>;
};
export default Ped;
