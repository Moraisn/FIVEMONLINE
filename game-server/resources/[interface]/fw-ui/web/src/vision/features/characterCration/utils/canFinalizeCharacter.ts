import type { ICharacterCreatorUserData } from "../types";

export const canFinalizeCharacter = (data: ICharacterCreatorUserData): boolean => {
    const identity = data.identity;
    if (!identity?.firstName?.trim() || !identity.lastName?.trim() || !identity.birthPlace?.trim()) return false;
    return identity.characterChoice === "custom"
        ? Boolean(data.ped?.selectedPled)
        : Boolean(data.character?.parent1 && data.character?.parent2);
};
