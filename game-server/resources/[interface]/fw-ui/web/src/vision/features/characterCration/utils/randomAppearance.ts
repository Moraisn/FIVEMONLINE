import { ICharacterCreatorStore, ICharacterCreatorUserData } from '../types';
import { PARENT_LIST } from '../staticData';

export type RandomAppearance = Required<Pick<ICharacterCreatorUserData, 'character' | 'visage' | 'apparence'>>;

// The same ranges and item IDs used by the manual controls and the NUI handlers.
export function randomAppearance(choice: string, catalogue: ICharacterCreatorStore['catalogue'], random = Math.random): RandomAppearance {
  const integer = (min: number, max: number) => min + Math.floor(random() * (max - min + 1));
  const pick = <T,>(items: T[]) => items[integer(0, items.length - 1)];
  const parents = (female: boolean) => PARENT_LIST.flatMap((parent, index) => parent.image.startsWith(female ? 'parent_female_' : 'parent_male_') ? [index + 1] : []);
  const axis = () => integer(-100, 100) / 100;
  const pair = () => ({ x: axis(), y: axis() });
  const woman = choice === 'women';
  const hairColor = integer(0, 63);
  const item = (category: string, fallback: number, none: number, optional = false) => {
    const options = catalogue.filter(entry => entry.category === category && typeof entry.id === 'number' && Number.isInteger(entry.id) && entry.id >= 0);
    return optional && random() < .4 ? { id: none, category } : (options.length ? pick(options) : { id: fallback, category });
  };
  const detail = (category: string) => ({ item: item(category, 0, -1, true), opacity: integer(0, 65) });
  return {
    character: { parent1: pick(parents(true)), parent2: pick(parents(false)), lookingValue: integer(0, 100) / 100, skinValue: integer(0, 100) / 100 },
    visage: { nose: pair(), noseProfile: pair(), nosePointe: pair(), sourcils: pair(), pommettes: pair(), menton: pair(), mentonShape: pair(), machoire: pair(), joues: integer(-98, 100), yeux: integer(-98, 100), levres: integer(-98, 100), cou: integer(-98, 100) },
    apparence: {
      hair: { item: item('hair', 0, 0), color1: hairColor, color2: integer(0, 63) },
      [woman ? 'eyebrows' : 'sourcils']: { item: item(woman ? 'eyebrows' : 'sourcils', 0, -1), color1: hairColor, color2: hairColor, opacity: integer(45, 100) },
      ...(!woman ? { beard: { item: item('beard', 0, 0, true), color1: hairColor, opacity: integer(30, 100) }, pilosite: { item: item('pilosite', -1, -1, true), color1: hairColor, opacity: integer(0, 70) } } : {}),
      eyes: { item: item('eyes', 0, 0) },
      [woman ? 'eye_makeup' : 'eyesmaquillage']: { item: item(woman ? 'eye_makeup' : 'eyesmaquillage', 0, 0, true), color1: integer(0, 63), color2: integer(0, 63), opacity: woman ? integer(0, 75) : 0 },
      [woman ? 'lips_makeup' : 'rougealevre']: { item: item(woman ? 'lips_makeup' : 'rougealevre', 0, 0, true), color1: integer(0, 63), opacity: woman ? integer(0, 75) : 0 },
      fard: { item: item('fard', 0, 0, true), color1: integer(0, 63), opacity: integer(0, 40) },
      marques: detail('marques'), acne: detail('acne'), rousseur: detail('rousseur'), teint: detail('teint'), cicatrice: detail('cicatrice'), taches: detail('taches'),
    },
  };
}
