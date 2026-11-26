import { ICharacterCreatorPedPhysique, ICharacterCreatorPedVariationElement } from '../types';

export const PED_COMPONENTS = [
  { category: 'visage', label: 'Visage' },
  { category: 'haut', label: 'Haut' },
  { category: 'bas', label: 'Bas' },
  { category: 'chaussure', label: 'Chaussures' },
  { category: 'accessoires', label: 'Accessoires' },
  { category: 'soushaut', label: 'Sous-haut' },
  { category: 'veste', label: 'Veste' },
] as const;

export interface PedSelectionResult {
  ok: boolean;
  modelId?: number;
  error?: string;
  variations?: ICharacterCreatorPedVariationElement[];
  physique?: ICharacterCreatorPedPhysique;
}

export function pedDrawables(options: ICharacterCreatorPedVariationElement[], category: string) {
  return options.filter(option => option.category === category && option.idVariante != null);
}

export function pedTextures(options: ICharacterCreatorPedVariationElement[], category: string, drawable?: number) {
  return drawable == null ? [] : options.filter(option => option.category === category && option.targetId === drawable);
}

export function setPedOption(current: ICharacterCreatorPedPhysique, options: ICharacterCreatorPedVariationElement[], category: string, kind: 'type' | 'color', value: ICharacterCreatorPedVariationElement) {
  const next = { ...current, [category]: { ...current[category], [kind]: value } };
  if (kind === 'type') {
    const colors = pedTextures(options, category, value.idVariante);
    if (colors.length) next[category].color = colors[0];
    else delete next[category].color;
  }
  return next;
}

export function cyclePedOption(options: ICharacterCreatorPedVariationElement[], id: number | undefined, direction: number) {
  if (!options.length) return undefined;
  const index = options.findIndex(option => option.id === id);
  return options[index < 0 ? (direction > 0 ? 0 : options.length - 1) : (index + direction + options.length) % options.length];
}
