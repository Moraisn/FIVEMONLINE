// Aperçu navigateur uniquement (?mock) : ouvre le créateur avec un catalogue fictif sans images,
// comme celui que construit fw-character à partir du ped réel. Jamais utilisé dans FiveM.
import type { ICharacterCreatorData } from '../features/characterCration/types';
import { setCdnBase } from '../utils/misc';

/** Images du miroir local (npm run cdn:serve) si ?cdn est absent. */
const CDN = new URLSearchParams(location.search).get('cdn') ?? 'http://127.0.0.1:4180/';
const img = (path: string) => CDN + path;

const range = (n: number) => Array.from({ length: n }, (_, i) => i);
const CLOTHING = ['Hauts', 'Sous-Hauts', 'Bras', 'Bas', 'Chaussures', 'Chapeaux', 'Lunettes', 'Sacs', 'Cou'];
// Mêmes chemins que fw-character/client/creator.lua (homme).
const PREFIX: Record<string, string> = { Hauts: 'clothing/torso2', 'Sous-Hauts': 'clothing/undershirt', Bras: 'clothing/torso', Bas: 'clothing/leg', Chaussures: 'clothing/shoes', Sacs: 'clothing/bag', Cou: 'clothing/accessory', Chapeaux: 'props/hat', Lunettes: 'props/glasses' };
const BUTTON: Record<string, string> = { Hauts: 'torso2', 'Sous-Hauts': 'torso2', Bras: 'torso2', Bas: 'leg', Chaussures: 'shoes', Chapeaux: 'hat', Lunettes: 'glasses', Sacs: 'bag', Cou: 'cou' };

const data: ICharacterCreatorData = {
  premium: false,
  preparing: false,
  allowPedMenu: false,
  tattoosEnabled: false,
  spawnSelectorEnabled: false,
  hideItemList: [],
  peds: [],
  pedsVariantes: [],
  recoverableCharacters: [],
  creatorImages: {},
  buttons: CLOTHING.map((name) => ({
    name,
    width: ['Lunettes', 'Sacs', 'Cou'].includes(name) ? 'half' : 'full',
    type: 'coverBackground',
    hoverStyle: 'fill-black stroke-black',
    image: img(`assets/catalogues/binco/Homme/${BUTTON[name]}.webp`),
    progressBar: [{ name }, { name: 'Variations' }],
  })) as unknown as ICharacterCreatorData['buttons'],
  catalogue: [
    ...range(24).map((i) => ({ id: i, label: i === 0 ? 'Aucun' : `Coiffure N°${i}`, category: 'hair', img: img(`assets/catalogues/barber/Homme/Coupes/${i}.webp`) })),
    ...range(32).map((i) => ({ id: i, label: `Yeux N°${i}`, category: 'eyes', eyePreview: { number: i } })),
    { id: -1, label: 'Aucun', category: 'beard' },
    ...range(28).map((i) => ({ id: i, label: `Barbe N°${i + 1}`, category: 'beard', img: img(`assets/catalogues/barber/Homme/Barbes/${i + 1}.webp`) })),
    ...CLOTHING.flatMap((category) =>
      range(12).flatMap((i) => [
        { id: i, label: `${category} N°${i}`, category, subCategory: category, idVariation: i, image: img(`outfits_greenscreener/male/${PREFIX[category]}/${i}.webp`) },
        ...range(3).map((z) => ({ id: z, label: `Variation N°${z}`, category, subCategory: 'Variations', targetId: i, image: img(`outfits_greenscreener/male/${PREFIX[category]}/${z === 0 ? i : `${i}_${z}`}.webp`) })),
      ]),
    ),
  ] as unknown as ICharacterCreatorData['catalogue'],
};

export function openCreatorMock(): void {
  setCdnBase(CDN);
  window.postMessage({ action: 'nui:char-creator:data', data }, '*');
  window.postMessage({ action: 'nui:char-creator:visible', data: true }, '*');
}
