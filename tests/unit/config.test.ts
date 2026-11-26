import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG_MODULES, moduleByKey, moduleDefaults, validateModule } from '../../packages/domain/src/config/modules.ts';

test('chaque module a des valeurs par défaut valides et une page unique', () => {
  const pages = new Set<number>();
  for (const m of CONFIG_MODULES) {
    assert.ok(!pages.has(m.page), `page ${m.page} en double`);
    pages.add(m.page);
    const r = validateModule(m, moduleDefaults(m));
    assert.ok(r.ok, `${m.key}: ${!r.ok && r.error}`);
  }
});

test('config : clés inconnues et bornes refusées', () => {
  const g = moduleByKey('gameplay')!;
  assert.equal(validateModule(g, { startingCash: -1 }).ok, false);
  assert.equal(validateModule(g, { startingCash: 1.5 }).ok, false);
  assert.equal(validateModule(g, { pirate: 1 }).ok, false);
  const ok = validateModule(g, { startingCash: 1000 });
  assert.ok(ok.ok && ok.value.startingBank === 5000); // champ absent → défaut
});

test('écran de chargement : URL https uniquement, couleur normalisée', () => {
  const l = moduleByKey('loadingScreen')!;
  assert.equal(validateModule(l, { backgrounds: ['http://x.fr/a.png'] }).ok, false);
  assert.equal(validateModule(l, { backgrounds: ['javascript:alert(1)'] }).ok, false);
  const r = validateModule(l, { accent: '#ff3d6e', backgrounds: ['https://cdn.exemple.fr/fond.webp'] });
  assert.ok(r.ok && r.value.accent === '#FF3D6E');
});

test('braquages : identifiants uniques, positions, butin cohérent', () => {
  const m = moduleByKey('robberies')!;
  const site = {
    id: 'ltd-grove', label: 'LTD Grove Street', type: 'superette', enabled: true, clerkModel: 'mp_m_shopkeep_01',
    clerk: { x: -47.2, y: -1758.6, z: 29.4, w: 48 }, registers: [{ x: -47.8, y: -1757.5, z: 29.4 }], safe: null,
    rewardMin: 800, rewardMax: 2500, durationSeconds: 45, cooldownMinutes: 45, wantedLevel: 2, minPlayers: 1,
  };
  assert.ok(validateModule(m, { sites: [site] }).ok);
  assert.equal(validateModule(m, { sites: [site, site] }).ok, false); // id en double
  assert.equal(validateModule(m, { sites: [{ ...site, rewardMin: 3000 }] }).ok, false);
  assert.equal(validateModule(m, { sites: [{ ...site, registers: [], safe: null }] }).ok, false);
  assert.equal(validateModule(m, { sites: [{ ...site, clerk: { x: 1e9, y: 0, z: 0, w: 0 } }] }).ok, false);
  assert.equal(validateModule(m, { sites: [{ ...site, id: 'Pas Bon!' }] }).ok, false);
});

test('discord : guild obligatoire si activé', () => {
  const d = moduleByKey('discord')!;
  assert.equal(validateModule(d, { enabled: true, guildId: '' }).ok, false);
  assert.equal(validateModule(d, { enabled: true, guildId: '123' }).ok, false);
  assert.ok(validateModule(d, { enabled: true, guildId: '123456789012345678' }).ok);
});
