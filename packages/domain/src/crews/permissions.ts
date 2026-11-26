// Permissions de crew et contrôle des dépenses.

export const CREW_PERMISSIONS = [
  'bank.view',
  'bank.withdraw',
  'bank.deposit',
  'spend.general',
  'property.buy',
  'property.sell',
  'vehicle.buy',
  'vehicle.sell',
  'garage.access',
  'business.access',
  'business.manage',
  'stock.access',
  'members.invite',
  'members.kick',
  'members.manage_roles',
  'diplomacy.manage',
  'war.declare',
  'crew.settings',
] as const;

export type CrewPermission = (typeof CREW_PERMISSIONS)[number];

export interface CrewRole {
  id: number;
  name: string;
  rankOrder: number; // 0 = fondateur
  isFounder: boolean;
  permissions: ReadonlySet<CrewPermission>;
  spendLimitPerTx: number;
  spendLimitPerDay: number;
}

export interface CrewPolicy {
  approvalThreshold: number; // montant à partir duquel une validation collective est requise
  approvalsRequired: number;
}

export function isPermission(x: unknown): x is CrewPermission {
  return typeof x === 'string' && (CREW_PERMISSIONS as readonly string[]).includes(x);
}

export function hasPermission(role: CrewRole, perm: CrewPermission): boolean {
  return role.isFounder || role.permissions.has(perm);
}

export type SpendDecision =
  | { allowed: true; requiresApproval: false }
  | { allowed: true; requiresApproval: true; approvalsRequired: number }
  | { allowed: false; reason: 'NO_PERMISSION' | 'OVER_TX_LIMIT' | 'OVER_DAILY_LIMIT' | 'INVALID_AMOUNT' };

/**
 * Décide si un membre peut engager une dépense du crew.
 * `spentLast24h` doit être calculé côté serveur depuis le registre (jamais fourni par le client).
 * La validation collective s'applique à tous, fondateur inclus (protège contre un compte compromis).
 */
export function decideSpend(
  role: CrewRole,
  perm: CrewPermission,
  amount: number,
  spentLast24h: number,
  policy: CrewPolicy,
): SpendDecision {
  if (!Number.isSafeInteger(amount) || amount <= 0) return { allowed: false, reason: 'INVALID_AMOUNT' };
  if (!hasPermission(role, perm)) return { allowed: false, reason: 'NO_PERMISSION' };
  if (!role.isFounder) {
    if (amount > role.spendLimitPerTx) return { allowed: false, reason: 'OVER_TX_LIMIT' };
    if (spentLast24h + amount > role.spendLimitPerDay) return { allowed: false, reason: 'OVER_DAILY_LIMIT' };
  }
  if (amount >= policy.approvalThreshold && policy.approvalsRequired > 0) {
    return { allowed: true, requiresApproval: true, approvalsRequired: policy.approvalsRequired };
  }
  return { allowed: true, requiresApproval: false };
}

/** Un membre ne peut modifier/attribuer qu'un grade strictement inférieur au sien. */
export function canManageRole(actor: CrewRole, target: CrewRole): boolean {
  if (actor.isFounder) return !target.isFounder;
  return hasPermission(actor, 'members.manage_roles') && target.rankOrder > actor.rankOrder;
}

const P = (...p: CrewPermission[]) => new Set<CrewPermission>(p);

/** Grades initiaux (brief §11), renommables et modifiables ensuite. */
export function defaultRoles(): Omit<CrewRole, 'id'>[] {
  return [
    { name: 'Fondateur', rankOrder: 0, isFounder: true, permissions: P(...CREW_PERMISSIONS), spendLimitPerTx: Number.MAX_SAFE_INTEGER, spendLimitPerDay: Number.MAX_SAFE_INTEGER },
    { name: 'Bras droit', rankOrder: 10, isFounder: false, permissions: P('bank.view', 'bank.withdraw', 'bank.deposit', 'spend.general', 'property.buy', 'vehicle.buy', 'vehicle.sell', 'garage.access', 'business.access', 'business.manage', 'stock.access', 'members.invite', 'members.kick', 'members.manage_roles', 'diplomacy.manage'), spendLimitPerTx: 1_000_000, spendLimitPerDay: 3_000_000 },
    { name: 'Responsable financier', rankOrder: 20, isFounder: false, permissions: P('bank.view', 'bank.withdraw', 'bank.deposit', 'spend.general', 'garage.access', 'business.access'), spendLimitPerTx: 500_000, spendLimitPerDay: 1_500_000 },
    { name: 'Responsable des entreprises', rankOrder: 30, isFounder: false, permissions: P('bank.view', 'bank.deposit', 'spend.general', 'garage.access', 'business.access', 'business.manage', 'stock.access'), spendLimitPerTx: 250_000, spendLimitPerDay: 750_000 },
    { name: 'Responsable logistique', rankOrder: 40, isFounder: false, permissions: P('bank.view', 'bank.deposit', 'spend.general', 'garage.access', 'business.access', 'stock.access', 'vehicle.buy'), spendLimitPerTx: 150_000, spendLimitPerDay: 400_000 },
    { name: 'Membre', rankOrder: 50, isFounder: false, permissions: P('bank.view', 'bank.deposit', 'garage.access', 'business.access'), spendLimitPerTx: 0, spendLimitPerDay: 0 },
    { name: 'Recrue', rankOrder: 60, isFounder: false, permissions: P('bank.deposit'), spendLimitPerTx: 0, spendLimitPerDay: 0 },
  ];
}
