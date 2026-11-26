// fw : jauges faim / soif de Vision (components/foodDrink.tsx), alimentées par fw-ui/client/inventory.lua
// (nui:hud:visible:foodDrink, valeurs du serveur : fw-core services/needs.ts).
import { useState } from 'react';
import { useNuiEvent } from '@hooks/nuiEvent';
import FoodDrinkComponent from './components/foodDrink';
import './style/foodDrink.scss';

export default function FoodDrinkHud() {
  const [d, setD] = useState({ visible: false, food: 100, drink: 100 });
  useNuiEvent<{ visible: boolean; food: number; drink: number }>('nui:hud:visible:foodDrink', setD);
  return <FoodDrinkComponent data={d} />;
}
