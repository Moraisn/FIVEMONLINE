import { test } from 'node:test';
import assert from 'node:assert/strict';
import { banExpiry, canActOn, canAssignRole, hasPermission, validatePermissionList } from '../../packages/domain/src/staff/permissions.ts';

test('permissions staff : clé exacte, joker global, préfixe', () => {
  assert.equal(hasPermission({ permissions: ['players.kick'] }, 'players.kick'), true);
  assert.equal(hasPermission({ permissions: ['players.kick'] }, 'sanctions.ban'), false);
  assert.equal(hasPermission({ permissions: ['*'] }, 'gestion.resources'), true);
  assert.equal(hasPermission({ permissions: ['gestion.*'] }, 'gestion.config'), true);
  assert.equal(hasPermission({ permissions: ['gestion.*'] }, 'money.give'), false);
  assert.equal(hasPermission(null, 'menu'), false);
});

test('permissions staff : validation des listes', () => {
  assert.deepEqual(validatePermissionList(['menu', 'menu', 'gestion.*']), { ok: true, value: ['menu', 'gestion.*'] });
  assert.equal(validatePermissionList(['console']).ok, false);
  assert.equal(validatePermissionList(['nope.*']).ok, false);
  assert.equal(validatePermissionList('menu').ok, false);
});

test('hiérarchie : on n agit que sur plus bas que soi', () => {
  assert.equal(canActOn(50, 0), true);
  assert.equal(canActOn(50, 49), true);
  assert.equal(canActOn(50, 50), false);
  assert.equal(canAssignRole(80, 0, 50), true);
  assert.equal(canAssignRole(80, 0, 80), false);
  assert.equal(canAssignRole(80, 80, 20), false);
});

test('durée de bannissement bornée', () => {
  assert.equal(banExpiry(1000, null), null);
  assert.equal(banExpiry(0, 2), 7_200_000);
  assert.throws(() => banExpiry(0, 0));
  assert.throws(() => banExpiry(0, 1.5));
});

import { canGrant, mergeRoles } from '../../packages/domain/src/staff/permissions.ts';

test('anti-escalade : on ne donne que ce que l on possède', () => {
  const admin = { permissions: ['menu', 'players.*', 'gestion.view'] };
  assert.equal(canGrant(admin, ['menu', 'players.kick']), true);
  assert.equal(canGrant(admin, ['players.*']), true);
  assert.equal(canGrant(admin, ['sanctions.ban']), false);
  assert.equal(canGrant(admin, ['*']), false);
  assert.equal(canGrant({ permissions: ['*'] }, ['*']), true);
  assert.equal(canGrant(null, []), false);
});

test('fusion des grades base + Discord', () => {
  const m = mergeRoles([{ id: 1, name: 'Support', rank: 20, permissions: ['menu'] }, { id: 2, name: 'Modo', rank: 50, permissions: ['players.kick', 'menu'] }]);
  assert.equal(m?.name, 'Modo');
  assert.deepEqual(m?.permissions.sort(), ['menu', 'players.kick']);
  assert.equal(mergeRoles([]), null);
});
