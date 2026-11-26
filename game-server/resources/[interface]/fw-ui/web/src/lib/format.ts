import identity from '../../../../../../../packages/shared-config/identity.json';

const nf = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 });

/** Montant entier en dollars fictifs ; le symbole vient de la configuration d'identité. */
export function money(n: number): string {
  return `${identity.currency.symbol}${nf.format(n).replace(/ | /g, ' ')}`;
}

export function signedMoney(n: number): string {
  return `${n >= 0 ? '+' : '−'}${money(Math.abs(n))}`;
}
