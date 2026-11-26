// IBAN fictif d'un personnage (écran Banque repris de Vision : virement par IBAN).
// Format : « LS » + identifiant du personnage sur 7 chiffres + clé de contrôle sur 2 chiffres (mod 97).
// Dérivé de l'identifiant : aucune colonne à stocker ; la clé détecte les fautes de frappe.

const check = (id: number) => String(97 - ((id * 100) % 97)).padStart(2, '0');

export function ibanOf(characterId: number): string {
  if (!Number.isSafeInteger(characterId) || characterId <= 0 || characterId > 9_999_999) throw new Error('invalid character id');
  return `LS${String(characterId).padStart(7, '0')}${check(characterId)}`;
}

/** Renvoie l'identifiant du personnage, ou null si l'IBAN est mal formé ou sa clé fausse. Espaces et casse tolérés. */
export function parseIban(raw: string): number | null {
  const s = raw.replace(/\s+/g, '').toUpperCase();
  const m = /^LS(\d{7})(\d{2})$/.exec(s);
  if (!m) return null;
  const id = Number(m[1]);
  if (id <= 0 || check(id) !== m[2]) return null;
  return id;
}
