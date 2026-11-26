import { RandomAppearance } from './randomAppearance';

// Exact inverse of the creator's Lua controls, including swapped and reversed axes.
export function skinToCreator(s: Record<string, number>): RandomAppearance {
  const n = (key: string, fallback = 0) => Number.isFinite(s[key]) ? s[key] : fallback;
  const detail = (prefix: string, adjustment = 0) => ({ item: { id: n(prefix+'_1', -1) + adjustment, category: prefix }, opacity: n(prefix+'_2') * 10, color1: n(prefix+'_3'), color2: n(prefix+'_4') });
  const woman = s.sex === 1;
  return {
    character: { parent1: n('mom')+1, parent2: n('dad')+1, lookingValue: n('face_md_weight',50)/100, skinValue: n('skin_md_weight',50)/100 },
    visage: {
      nose: {x:n('nose_1')/10,y:n('nose_2')/10},
      nosePointe: {x:-n('nose_5')/10,y:n('nose_6')/10},
      noseProfile: {x:-n('nose_3')/10,y:n('nose_4')/10},
      sourcils: {x:n('eyebrows_6')/10,y:n('eyebrows_5')/10},
      pommettes: {x:-n('cheeks_2')/10,y:n('cheeks_1')/10},
      menton: {x:n('chin_2')/10,y:n('chin_1')/10},
      mentonShape: {x:-n('chin_3')/10,y:-n('chin_4')/10},
      machoire: {x:-n('jaw_1')/10,y:n('jaw_2')/10},
      joues:n('cheeks_3')*10, yeux:n('eye_squint')*10, levres:n('lip_thickness')*10, cou:n('neck_thickness')*10,
    },
    apparence: {
      hair:{item:{id:n('hair_1'), category:'hair'},color1:n('hair_color_1'),color2:n('hair_color_2')},
      [woman?'eyebrows':'sourcils']:detail('eyebrows'),
      ...(!woman ? {beard:detail('beard',1),pilosite:detail('chest')} : {}),
      eyes:{color1:n('eye_color')},
      [woman?'eye_makeup':'eyesmaquillage']:detail('makeup',1),
      [woman?'lips_makeup':'rougealevre']:detail('lipstick',1),
      fard:detail('blush',1), taches:detail('bodyb'), marques:detail('age'), acne:detail('blemishes'),
      rousseur:detail('moles'), teint:detail('complexion'), cicatrice:detail('sun'),
      bodyb:detail('bodyb'), bodybExtra:{item:{id:n('bodyb_3',-1), category:'bodybExtra'},opacity:n('bodyb_4')*10},
    },
  };
}
