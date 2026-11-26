// fw : HUD de l'arme en main (composant Vision weapon.tsx), alimenté par fw-ui/client/inventory.lua (nui:weapon:data).
import { useState } from 'react';
import { useNuiEvent } from '@hooks/nuiEvent';
import WeaponComponent from './components/weapon';
import type { WeaponProps } from './types';
import './style/weapon.scss';

export default function WeaponHud() {
  const [w, setW] = useState<WeaponProps>({ visible: false, weapon: '', bullets: 0, maxBullets: 0 });
  useNuiEvent<WeaponProps>('nui:weapon:data', setW);
  return <WeaponComponent {...w} />;
}
