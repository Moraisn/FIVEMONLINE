import React, { useEffect, useMemo, useRef } from 'react';
import './style.scss';
import MenuBuilder from '@/components/menuBuilder/menuBuilder';
import { IMenuBuilderListElement, IMenuBuilderTabsData } from '@/components/menuBuilder/types';
import { IVisageMenuItem } from '../types';
import { APPREARANCE_COLORS } from '../staticData';
import { useT } from '@/i18n';

type AppearanceItem = IMenuBuilderListElement & { img?: string; label?: string };

function ColorStrip({ colors, value, label, onChange }: {
  colors: string[];
  value: number | undefined;
  label: string;
  onChange: (value: number) => void;
}) {
  const strip = useRef<HTMLDivElement>(null);
  const scrollTo = useRef<(left: number) => void>(() => {});
  useEffect(() => {
    const element = strip.current;
    if (!element) return;
    let target = element.scrollLeft;
    let frame = 0;
    let lastTime = 0;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const tick = (now: number) => {
      const elapsed = Math.min(40, now - lastTime || 16);
      lastTime = now;
      const distance = target - element.scrollLeft;
      if (Math.abs(distance) < 2) { element.scrollLeft = target; frame = 0; return; }
      element.scrollLeft += distance * (1 - Math.exp(-elapsed / 95));
      frame = requestAnimationFrame(tick);
    };
    const glideTo = (left: number) => {
      target = Math.max(0, Math.min(element.scrollWidth - element.clientWidth, left));
      if (reducedMotion) { element.scrollLeft = target; return; }
      if (!frame) { lastTime = performance.now(); frame = requestAnimationFrame(tick); }
    };
    scrollTo.current = glideTo;
    const wheel = (event: WheelEvent) => {
      if (event.ctrlKey || element.scrollWidth <= element.clientWidth) return;
      const raw = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
      if (!raw) return;
      event.preventDefault(); event.stopPropagation();
      const pixels = raw * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? element.clientWidth : 1);
      glideTo((frame ? target : element.scrollLeft) + Math.max(-75, Math.min(75, pixels * 0.55)));
    };
    element.addEventListener('wheel', wheel, { passive: false });
    return () => { element.removeEventListener('wheel', wheel); cancelAnimationFrame(frame); scrollTo.current = () => {}; };
  }, [colors.length]);
  useEffect(() => {
    const element = strip.current;
    const selected = element?.querySelector('[aria-pressed="true"]');
    if (!element || !selected) return;
    const outer = element.getBoundingClientRect();
    const inner = selected.getBoundingClientRect();
    if (inner.left < outer.left + 3) scrollTo.current(element.scrollLeft + inner.left - outer.left - 3);
    else if (inner.right > outer.right - 3) scrollTo.current(element.scrollLeft + inner.right - outer.right + 3);
  }, [value, colors.length]);

  return <div className="Container">
    <div className="span">{label}</div>
    <div className="colorPick" ref={strip} role="group" aria-label={label}>
      {colors.map((color, index) => <button
        type="button"
        key={index}
        className={'color' + ((value ?? 1) === index + 1 ? ' selected' : '')}
        style={{ '--swatch-color': color } as React.CSSProperties}
        aria-label={`${label} ${index + 1}`}
        title={`${label} ${index + 1}`}
        aria-pressed={(value ?? 1) === index + 1}
        onClick={event => { onChange(index + 1); event.currentTarget.blur(); }}
      />)}
    </div>
  </div>;
}

const ApperanceSelector: React.FC<{
  showOpacity: boolean;
  showColor1: boolean;
  showColor2: boolean;
  items: AppearanceItem[];
  itemValue?: AppearanceItem;
  opacityValue: number;
  setValue: Function;
  color1Value: number | undefined;
  color2Value: number | undefined;
  currentCategory?: IVisageMenuItem | null;
  overrideColors?: string[];
}> = ({ showOpacity, showColor1, showColor2, items, itemValue, opacityValue, setValue, currentCategory, color1Value, color2Value, overrideColors }) => {
  const t = useT();
  const menuItems = useMemo(() => items.filter(item => !item.isPlaceholder).map((item, index) => ({
    ...item,
    image: item.img ?? item.image,
    label: item.label || String(index + 1),
    onClickCallback: () => setValue('item', item),
  })), [items, setValue]);
  const tabs = useMemo<IMenuBuilderTabsData>(() => [{ name: '', type: 'elements', elements: menuItems }], [menuItems]);
  return <div className="apperanceSelector">
    {currentCategory?.choices.includes('items') && <MenuBuilder
      headerImage="" headerIcon="" headerIconName="" showTurnAroundButtons={false}
      selected={itemValue == null ? undefined : menuItems.find(item => item.id === itemValue.id)}
      tabs={tabs}
    />}
    {(showOpacity || showColor1 || showColor2) && <div className="colorPicker">
      {showColor1 && <ColorStrip colors={overrideColors ?? APPREARANCE_COLORS} value={color1Value} label={t('characterCreation.apparenceSelector.colors')} onChange={value => setValue('color1', value)} />}
      {showColor2 && <ColorStrip colors={APPREARANCE_COLORS} value={color2Value} label={t('characterCreation.apparenceSelector.secondaryColors')} onChange={value => setValue('color2', value)} />}
      {showOpacity && <>
        <div className="span">{t('characterCreation.apparenceSelector.opacity')}</div>
        <div className="opacityContainer">
          <div className="opacity">
            <input className="creatorOpacityRange" type="range" aria-label={t('characterCreation.apparenceSelector.opacity')} min={0} max={100} step={1} value={opacityValue} style={{ '--opacity-fill': opacityValue + '%' } as React.CSSProperties} onChange={event => setValue('opacity', event.currentTarget.valueAsNumber)} />
          </div>
          <div className="opacityValue">{opacityValue}%</div>
        </div>
      </>}
    </div>}
  </div>;
};

export default ApperanceSelector;
