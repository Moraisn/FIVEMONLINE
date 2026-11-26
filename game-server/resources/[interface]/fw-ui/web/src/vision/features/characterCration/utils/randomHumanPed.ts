import { ICharacterCreatorPedElement } from '../types';

export function randomHumanPed(peds: ICharacterCreatorPedElement[], previousId?: number, random = Math.random): ICharacterCreatorPedElement | undefined {
  const humans = peds.filter(ped => ped.category === 'man' || ped.category === 'woman');
  const alternatives = humans.filter(ped => ped.id !== previousId);
  const choices = alternatives.length ? alternatives : humans;
  return choices.length ? choices[Math.floor(random() * choices.length)] : undefined;
}
