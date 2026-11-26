import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  activeOverlapMs, settle, CrewPresenceTracker, recoverOpenPeriods, isAfk,
  type BusinessType, type BusinessState, type ActivityPeriod,
} from '../../packages/domain/src/production/production.ts';

const H = 3_600_000;
const LAB: BusinessType = { key: 'lab_alpha', ratePerHour: 10_000, supplyPerUnit: 500, capacity: 100_000, upkeepPerActiveHour: 1_000 };
const fresh = (supplies = 1_000_000): BusinessState => ({ supplies, stock: 0, settledAt: 0, haltedUntil: null });

test('scénario prototype : fondateur part, l\'autre membre maintient la production, arrêt au dernier départ, reprise', () => {
  const t = new CrewPresenceTracker();
  const periods: ActivityPeriod[] = [];
  const apply = (evs: ReturnType<CrewPresenceTracker['markActive']>) => {
    for (const e of evs) {
      if (e.type === 'open') periods.push({ start: e.at, end: null });
      else periods[periods.length - 1].end = e.at;
    }
  };
  apply(t.markActive(1, 100, 0));        // fondateur connecté
  apply(t.markActive(1, 200, 1 * H));    // second membre
  apply(t.markInactive(1, 100, 2 * H));  // fondateur se déconnecte → production continue
  assert.equal(periods.length, 1);
  assert.equal(periods[0].end, null);
  apply(t.markInactive(1, 200, 4 * H));  // dernier membre parti → arrêt
  assert.equal(periods[0].end, 4 * H);
  apply(t.markActive(1, 100, 10 * H));   // reconnexion → reprise
  apply(t.markInactive(1, 100, 11 * H));

  const r = settle(LAB, fresh(), periods, 12 * H);
  assert.equal(r.activeMs, 5 * H);       // 4 h + 1 h ; les 6 h hors-ligne ne comptent pas
  assert.equal(r.produced, 50_000);
  assert.equal(r.upkeepDue, 5_000);
});

test('la production ne dépend pas du nombre de membres connectés', () => {
  const t = new CrewPresenceTracker();
  const evs = [
    ...t.markActive(1, 1, 0), ...t.markActive(1, 2, 0), ...t.markActive(1, 3, 0),
    ...t.markInactive(1, 1, H), ...t.markInactive(1, 2, H), ...t.markInactive(1, 3, H),
  ];
  assert.equal(evs.length, 2); // une ouverture, une fermeture
  const r = settle(LAB, fresh(), [{ start: 0, end: H }], 2 * H);
  assert.equal(r.produced, LAB.ratePerHour);
});

test('aucune production pendant un arrêt brutal du serveur', () => {
  const open: ActivityPeriod[] = [{ start: 0, end: null }];
  const lastBeat = 2 * H; // le serveur s'est arrêté juste après
  const recovered = recoverOpenPeriods(open, lastBeat);
  const r = settle(LAB, fresh(), recovered, 30 * H); // redémarré 28 h plus tard
  assert.equal(r.activeMs, 2 * H);
  assert.equal(r.produced, 20_000);
});

test('limitée par les fournitures', () => {
  const r = settle(LAB, fresh(5_000), [{ start: 0, end: 10 * H }], 10 * H);
  assert.equal(r.produced, 10_000); // 5 000 fournitures / 500 par unité = 10 unités
  assert.equal(r.state.supplies, 0);
  assert.equal(r.limitedBy, 'supplies');
  assert.equal(r.upkeepDue, 1_000); // entretien seulement pour le temps productif (1 h)
});

test('limitée par la capacité', () => {
  const s = { ...fresh(), stock: 95_000 };
  const r = settle(LAB, s, [{ start: 0, end: 10 * H }], 10 * H);
  assert.equal(r.state.stock, 100_000);
  assert.equal(r.limitedBy, 'capacity');
});

test('règlements successifs = règlement unique (pas de double comptage)', () => {
  const periods = [{ start: 0, end: 3 * H }, { start: 5 * H, end: null }];
  let s = fresh();
  let total = 0;
  for (const now of [1 * H, 2.5 * H, 4 * H, 6 * H, 8 * H]) {
    const r = settle(LAB, s, periods, now);
    s = r.state; total += r.produced;
  }
  const once = settle(LAB, fresh(), periods, 8 * H);
  assert.equal(total, once.produced);
});

test('entreprise à l\'arrêt (descente) : pas de production avant haltedUntil', () => {
  const s = { ...fresh(), haltedUntil: 3 * H };
  const r = settle(LAB, s, [{ start: 0, end: null }], 5 * H);
  assert.equal(r.activeMs, 2 * H);
  assert.equal(r.state.haltedUntil, null);
});

test('chevauchement de périodes : jamais compté deux fois', () => {
  assert.equal(activeOverlapMs([{ start: 0, end: 2 * H }, { start: H, end: 3 * H }], 0, 10 * H), 3 * H);
});

test('arrêt propre ferme toutes les périodes', () => {
  const t = new CrewPresenceTracker();
  t.markActive(1, 1, 0); t.markActive(2, 5, 0);
  const evs = t.shutdown(H);
  assert.equal(evs.length, 2);
  assert.ok(evs.every((e) => e.type === 'close' && e.reason === 'server_stop'));
});

test('AFK au-delà de 15 min', () => {
  assert.equal(isAfk(0, 14 * 60_000), false);
  assert.equal(isAfk(0, 15 * 60_000), true);
});
