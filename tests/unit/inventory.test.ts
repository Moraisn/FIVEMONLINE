import { test } from 'node:test';
import assert from 'node:assert/strict';
import { add, isConsistent, move, remove, split, weightOf, type ItemDef } from '../../packages/domain/src/inventory/inventory.ts';

const D = (name: string, type: ItemDef['type'], weight: number, stackable = true): [string, ItemDef] =>
  [name, { name, label: name, weight, type, stackable, usable: true, data: {} }];
const defs = new Map([D('water', 'consumable', 0.5), D('bread', 'consumable', 0.2), D('weapon_pistol', 'weapon', 1.2, false)]);

test('ajout : empilement, cases libres, poids', () => {
  let r = add([], defs, 'water', 3, 30);
  assert.ok(r.ok);
  if (!r.ok) return;
  r = add(r.value, defs, 'water', 2, 30);
  assert.ok(r.ok && r.value.length === 1 && r.value[0].count === 5);
  if (!r.ok) return;
  r = add(r.value, defs, 'bread', 1, 30);
  assert.ok(r.ok && r.value[1].x === 1 && r.value[1].y === 0);
  if (!r.ok) return;
  assert.equal(weightOf(r.value, defs), 2.7);
  assert.deepEqual(add(r.value, defs, 'water', 100, 30), { ok: false, error: 'TOO_HEAVY' });
  assert.deepEqual(add(r.value, defs, 'pizza', 1, 30), { ok: false, error: 'UNKNOWN_ITEM' });
  const w = add([], defs, 'weapon_pistol', 2, 30, { serial: 'AB12' });
  assert.ok(w.ok && w.value.length === 2 && w.value.every((s) => s.category === 'weapons' && s.count === 1));
});

test('déplacement : case vide, fusion, échange', () => {
  const a = add([], defs, 'water', 2, 30);
  assert.ok(a.ok);
  if (!a.ok) return;
  const b = add(a.value, defs, 'bread', 1, 30);
  assert.ok(b.ok);
  if (!b.ok) return;
  const m1 = move(b.value, defs, 'items', { x: 0, y: 0 }, { x: 3, y: 2 });
  assert.ok(m1.ok && m1.value[0].x === 3 && m1.value[0].y === 2);
  const swap = move(b.value, defs, 'items', { x: 0, y: 0 }, { x: 1, y: 0 });
  assert.ok(swap.ok && swap.value.find((s) => s.name === 'water')!.x === 1);
  const s = split(b.value, 'items', { x: 0, y: 0 }, 1);
  assert.ok(s.ok && s.value.filter((x) => x.name === 'water').length === 2);
  if (!s.ok) return;
  const merge = move(s.value, defs, 'items', { x: 2, y: 0 }, { x: 0, y: 0 });
  assert.ok(merge.ok && merge.value.filter((x) => x.name === 'water').length === 1 && merge.value[0].count === 2);
  assert.deepEqual(move(b.value, defs, 'items', { x: 0, y: 0 }, { x: 4, y: 0 }), { ok: false, error: 'INVALID_POSITION' });
  assert.ok(isConsistent(b.value));
});

test('retrait : quantité, case précise', () => {
  const a = add([], defs, 'water', 3, 30);
  assert.ok(a.ok);
  if (!a.ok) return;
  assert.deepEqual(remove(a.value, 'water', 5), { ok: false, error: 'NOT_ENOUGH' });
  const r = remove(a.value, 'water', 3);
  assert.ok(r.ok && r.value.length === 0);
  assert.deepEqual(remove(a.value, 'water', 1, { category: 'items', x: 1, y: 0 }), { ok: false, error: 'NOT_FOUND' });
});
