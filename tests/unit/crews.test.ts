import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CrewRegistry, MAX_CREW_SIZE } from '../../packages/domain/src/crews/registry.ts';
import { decideSpend, defaultRoles, type CrewRole } from '../../packages/domain/src/crews/permissions.ts';
import { canUseAsset } from '../../packages/domain/src/ownership/ownership.ts';

const FOUNDER = 1, B = 2, C = 3;

function crewWithMember() {
  const reg = new CrewRegistry();
  const c = reg.create(FOUNDER, 'Vespucci Syndicate', 'VSP', 0);
  assert.ok(c.ok);
  const crewId = c.ok ? c.value.id : 0;
  assert.ok(reg.invite(FOUNDER, B).ok);
  assert.ok(reg.accept(B, crewId, 1).ok);
  return { reg, crewId };
}

test('création, invitation, acceptation ; un seul crew par joueur', () => {
  const { reg, crewId } = crewWithMember();
  assert.equal(reg.membersOf(crewId).length, 2);
  assert.equal(reg.roleOf(B)?.name, 'Recrue');
  const other = reg.create(B, 'Another Crew', 'ANO', 2);
  assert.equal(!other.ok && other.error, 'ALREADY_IN_CREW');
});

test('accepter sans invitation est refusé', () => {
  const reg = new CrewRegistry();
  const c = reg.create(FOUNDER, 'Crew One', 'ONE', 0);
  const r = reg.accept(C, c.ok ? c.value.id : 0, 1);
  assert.equal(!r.ok && r.error, 'NO_INVITATION');
});

test('nom et tag uniques', () => {
  const reg = new CrewRegistry();
  reg.create(1, 'Crew One', 'ONE', 0);
  const r = reg.create(2, 'crew one', 'TWO', 0);
  assert.equal(!r.ok && r.error, 'NAME_TAKEN');
});

test('limite de 30 membres', () => {
  const reg = new CrewRegistry();
  const c = reg.create(1, 'Big Crew', 'BIG', 0);
  const id = c.ok ? c.value.id : 0;
  for (let i = 2; i <= MAX_CREW_SIZE; i++) { reg.invite(1, i); assert.ok(reg.accept(i, id, 0).ok); }
  reg.invite(1, 999);
  const r = reg.accept(999, id, 0);
  assert.equal(!r.ok && r.error, 'CREW_FULL');
});

test('changement de grade : promotion par le fondateur, une recrue ne peut pas promouvoir', () => {
  const { reg, crewId } = crewWithMember();
  const roles = [...reg.get(crewId)!.roles.values()];
  const bras = roles.find((r) => r.name === 'Bras droit')!;
  assert.ok(reg.setRole(FOUNDER, B, bras.id).ok);
  assert.ok(reg.can(B, crewId, 'members.kick'));
  reg.invite(FOUNDER, C); reg.accept(C, crewId, 2);
  const r = reg.setRole(C, B, roles.find((x) => x.name === 'Membre')!.id);
  assert.equal(!r.ok && r.error, 'NO_PERMISSION');
});

test('accès au patrimoine collectif perdu immédiatement après exclusion', () => {
  const { reg, crewId } = crewWithMember();
  const truck = { type: 'CREW' as const, id: crewId };
  const actorB = { characterId: B, can: (cid: number, p: any) => reg.can(B, cid, p) };
  reg.setRole(FOUNDER, B, [...reg.get(crewId)!.roles.values()].find((r) => r.name === 'Membre')!.id);
  assert.equal(canUseAsset(truck, actorB, 'garage.access'), true);
  assert.ok(reg.kick(FOUNDER, B).ok);
  assert.equal(canUseAsset(truck, actorB, 'garage.access'), false);
});

test('le fondateur part après transfert : le patrimoine reste accessible aux membres', () => {
  const { reg, crewId } = crewWithMember();
  const leave = reg.leave(FOUNDER);
  assert.equal(!leave.ok && leave.error, 'FOUNDER_MUST_TRANSFER');
  assert.ok(reg.transferLeadership(FOUNDER, B).ok);
  assert.ok(reg.leave(FOUNDER).ok);
  assert.equal(reg.get(crewId)!.status, 'active');
  assert.ok(reg.can(B, crewId, 'bank.withdraw'));
  const lab = { type: 'CREW' as const, id: crewId };
  assert.equal(canUseAsset(lab, { characterId: B, can: (cid, p) => reg.can(B, cid, p) }, 'business.manage'), true);
});

test('bien personnel : inaccessible aux autres membres du crew', () => {
  const car = { type: 'PLAYER' as const, id: FOUNDER };
  assert.equal(canUseAsset(car, { characterId: B, can: () => true }, 'garage.access'), false);
});

test('plafonds de dépense et validation collective', () => {
  const roles = defaultRoles().map((r, i) => ({ ...r, id: i + 1 })) as CrewRole[];
  const fin = roles.find((r) => r.name === 'Responsable financier')!;
  const founder = roles.find((r) => r.isFounder)!;
  const member = roles.find((r) => r.name === 'Membre')!;
  const policy = { approvalThreshold: 500_000, approvalsRequired: 2 };
  assert.deepEqual(decideSpend(fin, 'spend.general', 100_000, 0, policy), { allowed: true, requiresApproval: false });
  assert.deepEqual(decideSpend(fin, 'spend.general', 600_000, 0, policy), { allowed: false, reason: 'OVER_TX_LIMIT' });
  assert.deepEqual(decideSpend(fin, 'spend.general', 400_000, 1_200_000, policy), { allowed: false, reason: 'OVER_DAILY_LIMIT' });
  assert.deepEqual(decideSpend(member, 'bank.withdraw', 10, 0, policy), { allowed: false, reason: 'NO_PERMISSION' });
  assert.deepEqual(decideSpend(founder, 'property.buy', 2_000_000, 0, policy), { allowed: true, requiresApproval: true, approvalsRequired: 2 });
  assert.deepEqual(decideSpend(founder, 'property.buy', -5, 0, policy), { allowed: false, reason: 'INVALID_AMOUNT' });
});

test('dernier membre (fondateur seul) qui part : dissolution', () => {
  const reg = new CrewRegistry();
  const c = reg.create(1, 'Solo Crew', 'SOLO', 0);
  const r = reg.leave(1);
  assert.ok(r.ok && r.value.dissolved);
  assert.equal(reg.get(c.ok ? c.value.id : 0)!.status, 'dissolved');
});
