"use strict";

// src/server/core/db.ts
var ox = () => exports.oxmysql;
var db = {
  query(sql, params = []) {
    return ox().query_async(sql, params);
  },
  single(sql, params = []) {
    return ox().single_async(sql, params);
  },
  scalar(sql, params = []) {
    return ox().scalar_async(sql, params);
  },
  /** Renvoie l'id inséré. */
  insert(sql, params = []) {
    return ox().insert_async(sql, params);
  },
  /** Renvoie le nombre de lignes affectées (utilisé pour les compare-and-set). */
  update(sql, params = []) {
    return ox().update_async(sql, params);
  }
};
function sqlTime(ms) {
  return new Date(ms).toISOString().replace("T", " ").replace("Z", "");
}
function isDuplicate(e, key) {
  const msg = String((e == null ? void 0 : e.sqlMessage) ?? (e == null ? void 0 : e.message) ?? e);
  return msg.includes("Duplicate entry") && (key === void 0 || msg.includes(key));
}

// src/server/core/config.ts
function env() {
  const v = GetConvar("fw_env", "development");
  return v === "production" || v === "staging" ? v : "development";
}
var config = {
  env: env(),
  ipSalt: GetConvar("fw_ip_salt", ""),
  characterSlots: GetConvarInt("fw_character_slots", 1),
  /** Position d'apparition par défaut (arrivée à LSIA, GAME_DESIGN §12). */
  defaultSpawn: { x: -1037.74, y: -2737.82, z: 20.17, heading: 330 },
  money: {
    startingCash: GetConvarInt("fw_starting_cash", 500),
    startingBank: GetConvarInt("fw_starting_bank", 5e3),
    /** Distance maximale (m) pour donner de l'argent liquide à un joueur, vérifiée côté serveur. */
    giveCashMaxDistance: 3
  },
  crews: {
    creationCost: GetConvarInt("fw_crew_creation_cost", 25e3),
    invitationTtlMs: 48 * 36e5,
    approvalTtlMs: 24 * 36e5
  },
  /** Intervalle d'échantillonnage serveur des positions (ms). */
  positionSampleMs: 3e4,
  positionPersistMs: 5 * 6e4
};

// src/server/core/log.ts
var ORDER = { debug: 10, info: 20, warn: 30, error: 40 };
var threshold = ORDER[GetConvar("fw_log_level", "info")] ?? ORDER.info;
function write(level, scope, msg, data) {
  if (ORDER[level] < threshold) return;
  const line = `[fw-core][${level}][${scope}] ${msg}${data === void 0 ? "" : " " + safe(data)}`;
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);
}
function safe(v) {
  try {
    return v instanceof Error ? `${v.name}: ${v.message}` : JSON.stringify(v);
  } catch {
    return String(v);
  }
}
function logger(scope) {
  return {
    debug: (m, d) => write("debug", scope, m, d),
    info: (m, d) => write("info", scope, m, d),
    warn: (m, d) => write("warn", scope, m, d),
    error: (m, d) => write("error", scope, m, d)
  };
}

// ../../../../packages/domain/src/security/rate-limit.ts
var RateLimiter = class {
  buckets = /* @__PURE__ */ new Map();
  configs;
  fallback;
  constructor(configs, fallback = { capacity: 10, refillPerSec: 2 }) {
    this.configs = configs;
    this.fallback = fallback;
  }
  /** true si l'appel est autorisé. */
  take(subject, name, now, cost = 1) {
    const cfg = this.configs[name] ?? this.fallback;
    const key = `${subject}|${name}`;
    const b = this.buckets.get(key) ?? { tokens: cfg.capacity, at: now };
    const elapsed = Math.max(0, now - b.at) / 1e3;
    b.tokens = Math.min(cfg.capacity, b.tokens + elapsed * cfg.refillPerSec);
    b.at = now;
    const allowed = b.tokens >= cost;
    if (allowed) b.tokens -= cost;
    this.buckets.set(key, b);
    return allowed;
  }
  /** À appeler à la déconnexion. */
  forget(subject) {
    const prefix = `${subject}|`;
    for (const k of this.buckets.keys()) if (k.startsWith(prefix)) this.buckets.delete(k);
  }
};

// src/server/core/rpc.ts
var RpcError = class extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
};
var routes = /* @__PURE__ */ new Map();
var limits = {};
var limiter = new RateLimiter(limits, { capacity: 10, refillPerSec: 2 });
var violations = /* @__PURE__ */ new Map();
var log = logger("rpc");
var KICK_AFTER_VIOLATIONS = 50;
var characterOf = () => null;
function setCharacterLookup(fn) {
  characterOf = fn;
}
function register(name, opts, handler) {
  if (routes.has(name)) throw new Error(`RPC ${name} already registered`);
  if (!/^[a-z]+(\.[a-zA-Z]+)+$/.test(name)) throw new Error(`invalid RPC name ${name}`);
  routes.set(name, { schema: opts.schema, requireCharacter: opts.requireCharacter ?? true, handler });
  if (opts.rate) limits[name] = opts.rate;
}
function violation(src, reason) {
  const n = (violations.get(src) ?? 0) + 1;
  violations.set(src, n);
  log.warn("violation", { src, reason, count: n });
  if (n >= KICK_AFTER_VIOLATIONS) DropPlayer(String(src), "Trop de requ\xEAtes invalides.");
}
function forget(src) {
  limiter.forget(src);
  violations.delete(src);
}
function install() {
  onNet("fw:rpc", async (id2, name, payload) => {
    const src = Number(source);
    const reply2 = (ok2, data) => {
      if (typeof id2 === "number" && Number.isSafeInteger(id2) && id2 > 0) emitNet("fw:rpc:reply", src, id2, ok2, data);
    };
    if (typeof name !== "string" || name.length > 64) return violation(src, "bad_name");
    const route = routes.get(name);
    if (!route) return violation(src, `unknown:${name.slice(0, 32)}`);
    const now = Date.now();
    if (!limiter.take(src, name, now)) return reply2(false, "RATE_LIMITED");
    const characterId = characterOf(src);
    if (route.requireCharacter && characterId === null) return reply2(false, "NO_CHARACTER");
    const input = payload == null || Array.isArray(payload) && payload.length === 0 ? {} : payload;
    const parsed = route.schema.parse(input);
    if (!parsed.ok) {
      violation(src, `invalid:${name}:${parsed.error}`);
      return reply2(false, "INVALID_PAYLOAD");
    }
    try {
      const result = await route.handler({ src, characterId: characterId ?? 0, now }, parsed.value);
      reply2(true, result ?? null);
    } catch (e) {
      if (e instanceof RpcError) return reply2(false, e.code);
      log.error(`${name} failed`, e);
      reply2(false, "INTERNAL_ERROR");
    }
  });
}

// src/server/core/scheduler.ts
var tasks = [];
var log2 = logger("scheduler");
var TICK_MS = 1e3;
var timer = null;
function every(name, everyMs, run, opts = {}) {
  tasks.push({ name, everyMs, nextAt: Date.now() + (opts.immediate ? 0 : everyMs), running: false, run });
}
function start() {
  if (timer) return;
  timer = setInterval(() => {
    const now = Date.now();
    for (const t of tasks) {
      if (t.running || now < t.nextAt) continue;
      t.running = true;
      t.nextAt = now + t.everyMs;
      const started = Date.now();
      Promise.resolve().then(t.run).catch((e) => log2.error(`task ${t.name} failed`, e)).finally(() => {
        t.running = false;
        const ms = Date.now() - started;
        if (ms > 250) log2.warn(`task ${t.name} slow`, { ms });
      });
    }
  }, TICK_MS);
}
function stop() {
  if (timer) clearInterval(timer);
  timer = null;
}

// src/server/core/bus.ts
var handlers = /* @__PURE__ */ new Map();
var log3 = logger("bus");
function publish(name, payload) {
  for (const h of handlers.get(name) ?? []) {
    Promise.resolve().then(() => h(payload)).catch((e) => log3.error(`handler for ${name} failed`, e));
  }
  emit(`fw:${name}`, payload);
}

// ../../../../packages/domain/src/ledger/ledger.ts
var MAX_AMOUNT = 1e13;
function validateRequest(req) {
  if (!req || typeof req.idempotencyKey !== "string" || req.idempotencyKey.length < 8 || req.idempotencyKey.length > 128) return "INVALID_REQUEST";
  if (!req.reason || !req.origin) return "INVALID_REQUEST";
  if (!Array.isArray(req.postings) || req.postings.length < 2) return "INVALID_REQUEST";
  let sum = 0;
  const seen = /* @__PURE__ */ new Set();
  for (const p of req.postings) {
    if (!Number.isSafeInteger(p.amount) || !Number.isSafeInteger(p.accountId)) return "NON_INTEGER_AMOUNT";
    if (p.amount === 0 || Math.abs(p.amount) > MAX_AMOUNT) return "INVALID_REQUEST";
    if (seen.has(p.accountId)) return "INVALID_REQUEST";
    seen.add(p.accountId);
    sum += p.amount;
  }
  if (sum !== 0) return "UNBALANCED";
  return null;
}
function fingerprint(req) {
  const postings = [...req.postings].sort((a, b) => a.accountId - b.accountId).map((p) => `${p.accountId}:${p.amount}`).join(",");
  return `${req.reason}|${postings}`;
}

// ../../../../packages/domain/src/util/ulid.ts
var ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
function ulid(now = Date.now(), random = Math.random) {
  let t = now;
  let time = "";
  for (let i = 0; i < 10; i++) {
    time = ALPHABET[t % 32] + time;
    t = Math.floor(t / 32);
  }
  let rand = "";
  for (let i = 0; i < 16; i++) rand += ALPHABET[Math.floor(random() * 32)];
  return time + rand;
}

// src/server/repo/ledger.ts
var KNOWN = ["UNBALANCED", "INVALID_REQUEST", "UNKNOWN_ACCOUNT", "ACCOUNT_FROZEN", "INSUFFICIENT_FUNDS", "IDEMPOTENCY_CONFLICT"];
async function post(req) {
  const invalid = validateRequest(req);
  if (invalid) return { ok: false, error: invalid };
  const postings = JSON.stringify(req.postings.map((p) => ({ a: p.accountId, v: p.amount })));
  try {
    const rows = await db.query("CALL ledger_post(?, ?, ?, ?, ?, ?, ?, ?)", [
      ulid(),
      req.idempotencyKey,
      fingerprint(req),
      req.reason,
      req.origin,
      req.actorCharacterId ?? null,
      postings,
      JSON.stringify(req.metadata ?? {})
    ]);
    const first = Array.isArray(rows[0]) ? rows[0][0] : rows[0];
    const result = { ok: true, txId: String(first.tx_id), replayed: first.status === "REPLAYED" };
    publish("ledger:posted", { txId: result.txId, reason: req.reason, replayed: result.replayed });
    return result;
  } catch (e) {
    const msg = String((e == null ? void 0 : e.sqlMessage) ?? (e == null ? void 0 : e.message) ?? e);
    for (const k of KNOWN) if (msg.includes(k)) return { ok: false, error: k };
    if (isDuplicate(e, "idempotency_key")) {
      const tx = await db.single("SELECT id, fingerprint FROM ledger_transactions WHERE idempotency_key = ?", [req.idempotencyKey]);
      if (tx && tx.fingerprint === fingerprint(req)) return { ok: true, txId: tx.id, replayed: true };
      return { ok: false, error: "IDEMPOTENCY_CONFLICT" };
    }
    return { ok: false, error: "DB_ERROR", detail: msg.slice(0, 200) };
  }
}
async function ensureAccount(ownerType, ownerId, kind) {
  const existing = await findAccount(ownerType, ownerId, kind);
  if (existing !== null) return existing;
  await db.query("INSERT IGNORE INTO ledger_accounts (owner_type, owner_id, kind) VALUES (?, ?, ?)", [ownerType, ownerId, kind]);
  const id2 = await findAccount(ownerType, ownerId, kind);
  if (id2 === null) throw new Error("ledger account creation failed");
  return id2;
}
async function findAccount(ownerType, ownerId, kind) {
  const id2 = await db.scalar("SELECT id FROM ledger_accounts WHERE owner_type = ? AND owner_id = ? AND kind = ?", [ownerType, ownerId, kind]);
  return id2 == null ? null : Number(id2);
}
var systemCache = /* @__PURE__ */ new Map();
async function systemAccount(kind) {
  const cached = systemCache.get(kind);
  if (cached !== void 0) return cached;
  const id2 = await findAccount("SYSTEM", 0, kind);
  if (id2 === null) throw new Error(`missing system account ${kind}`);
  systemCache.set(kind, id2);
  return id2;
}
async function balance(accountId) {
  return Number(await db.scalar("SELECT balance FROM ledger_accounts WHERE id = ?", [accountId]) ?? 0);
}
async function debitedByActorSince(accountId, actorCharacterId, sinceMs) {
  const v = await db.scalar(
    `SELECT COALESCE(-SUM(e.amount), 0) FROM ledger_entries e
       JOIN ledger_transactions t ON t.id = e.tx_id
      WHERE e.account_id = ? AND e.amount < 0 AND t.actor_character_id = ? AND t.created_at >= ?`,
    [accountId, actorCharacterId, sqlTime(sinceMs)]
  );
  return Number(v ?? 0);
}
async function history(accountId, limit = 50) {
  return db.query(
    `SELECT e.tx_id AS txId, e.amount, e.balance_after AS balanceAfter, t.reason, t.created_at AS at
       FROM ledger_entries e JOIN ledger_transactions t ON t.id = e.tx_id
      WHERE e.account_id = ? ORDER BY e.id DESC LIMIT ?`,
    [accountId, Math.min(200, Math.max(1, limit))]
  );
}

// ../../../../packages/domain/src/util/world.ts
var WORLD_BOUNDS = { minX: -4600, maxX: 4800, minY: -4600, maxY: 8600, minZ: -250, maxZ: 2800 };
function isInWorld(p) {
  if (!p) return false;
  const { x, y, z } = p;
  if (![x, y, z].every((v) => typeof v === "number" && Number.isFinite(v))) return false;
  const b = WORLD_BOUNDS;
  return x >= b.minX && x <= b.maxX && y >= b.minY && y <= b.maxY && z >= b.minZ && z <= b.maxZ;
}

// src/server/services/sessions.ts
var bySrc = /* @__PURE__ */ new Map();
var srcByCharacter = /* @__PURE__ */ new Map();
function open(src, accountId, sessionId) {
  const s = { src, accountId, sessionId, characterId: null, crewId: null, lastPosition: null, positionDirty: false };
  bySrc.set(src, s);
  return s;
}
function get(src) {
  return bySrc.get(src);
}
function attachCharacter(src, characterId, crewId) {
  const s = bySrc.get(src);
  if (!s) throw new Error("no session");
  s.characterId = characterId;
  s.crewId = crewId;
  srcByCharacter.set(characterId, src);
}
function close(src) {
  const s = bySrc.get(src);
  bySrc.delete(src);
  if ((s == null ? void 0 : s.characterId) != null) srcByCharacter.delete(s.characterId);
  return s;
}
function characterOf2(src) {
  var _a;
  return ((_a = bySrc.get(src)) == null ? void 0 : _a.characterId) ?? null;
}
function srcOf(characterId) {
  return srcByCharacter.get(characterId) ?? null;
}
function setCrew(characterId, crewId) {
  const src = srcByCharacter.get(characterId);
  const s = src === void 0 ? void 0 : bySrc.get(src);
  if (s) s.crewId = crewId;
}
function all() {
  return bySrc.values();
}
function serverPosition(src) {
  const ped = GetPlayerPed(src);
  if (!ped || !DoesEntityExist(ped)) return null;
  const [x, y, z] = GetEntityCoords(ped);
  if (![x, y, z].every(Number.isFinite) || x === 0 && y === 0 && z === 0) return null;
  if (!isInWorld({ x, y, z })) return null;
  return { x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100, z: Math.round(z * 100) / 100, heading: Math.round(GetEntityHeading(ped)) };
}
function distance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

// src/server/services/audit.ts
var log4 = logger("audit");
function audit(e) {
  db.query("INSERT INTO audit_logs (actor_type, actor_id, action, target_type, target_id, details) VALUES (?, ?, ?, ?, ?, ?)", [
    e.actorType,
    e.actorId == null ? null : String(e.actorId),
    e.action.slice(0, 64),
    e.targetType ?? null,
    e.targetId == null ? null : String(e.targetId),
    e.details ? JSON.stringify(e.details) : null
  ]).catch((err) => log4.error("audit write failed", { action: e.action, err: String(err) }));
}

// ../../../../packages/domain/src/production/production.ts
var CrewPresenceTracker = class {
  active = /* @__PURE__ */ new Map();
  markActive(crewId, characterId, at2) {
    let set = this.active.get(crewId);
    if (!set) {
      set = /* @__PURE__ */ new Set();
      this.active.set(crewId, set);
    }
    if (set.has(characterId)) return [];
    set.add(characterId);
    return set.size === 1 ? [{ type: "open", crewId, at: at2 }] : [];
  }
  markInactive(crewId, characterId, at2) {
    const set = this.active.get(crewId);
    if (!set || !set.delete(characterId)) return [];
    if (set.size === 0) {
      this.active.delete(crewId);
      return [{ type: "close", crewId, at: at2, reason: "last_member_left" }];
    }
    return [];
  }
  /** Changement de crew : inactif dans l'ancien, actif dans le nouveau. */
  moveMember(fromCrewId, toCrewId, characterId, at2) {
    const out = [];
    if (fromCrewId !== null) out.push(...this.markInactive(fromCrewId, characterId, at2));
    if (toCrewId !== null) out.push(...this.markActive(toCrewId, characterId, at2));
    return out;
  }
  /** Arrêt propre du serveur : ferme toutes les périodes. */
  shutdown(at2) {
    const out = [];
    for (const crewId of this.active.keys()) out.push({ type: "close", crewId, at: at2, reason: "server_stop" });
    this.active.clear();
    return out;
  }
  activeCount(crewId) {
    var _a;
    return ((_a = this.active.get(crewId)) == null ? void 0 : _a.size) ?? 0;
  }
};
var DEFAULT_AFK_POLICY = { thresholdMs: 15 * 6e4 };
function isAfk(lastInputAt, now, policy = DEFAULT_AFK_POLICY) {
  return now - lastInputAt >= policy.thresholdMs;
}

// src/server/services/presence.ts
var tracker = new CrewPresenceTracker();
var lastInput = /* @__PURE__ */ new Map();
var crewOf = /* @__PURE__ */ new Map();
var HEARTBEAT_MS = 6e4;
async function persist(events) {
  for (const e of events) {
    if (e.type === "open") {
      await db.query("INSERT IGNORE INTO crew_activity_periods (crew_id, started_at) VALUES (?, ?)", [e.crewId, sqlTime(e.at)]);
    } else {
      await db.query("UPDATE crew_activity_periods SET ended_at = ?, end_reason = ? WHERE crew_id = ? AND ended_at IS NULL", [sqlTime(e.at), e.reason, e.crewId]);
    }
    publish("crew:presenceChanged", { crewId: e.crewId, activeCount: tracker.activeCount(e.crewId) });
  }
}
async function onCharacterLoaded(characterId, crewId, now) {
  lastInput.set(characterId, now);
  if (crewId !== null) {
    crewOf.set(characterId, crewId);
    await persist(tracker.markActive(crewId, characterId, now));
  }
}
async function onCharacterUnloaded(characterId, now) {
  const crewId = crewOf.get(characterId);
  lastInput.delete(characterId);
  crewOf.delete(characterId);
  if (crewId !== void 0) await persist(tracker.markInactive(crewId, characterId, now));
}
async function onCrewChanged(characterId, newCrewId, now) {
  const old = crewOf.get(characterId) ?? null;
  if (newCrewId === null) crewOf.delete(characterId);
  else crewOf.set(characterId, newCrewId);
  await persist(tracker.moveMember(old, newCrewId, characterId, now));
}
async function onActivity(characterId, idleMs, moved, now) {
  const crewId = crewOf.get(characterId);
  const safeIdle = Math.max(0, Math.min(Number(idleMs) || 0, 24 * 36e5));
  if (moved || safeIdle < 6e4) lastInput.set(characterId, now - safeIdle);
  const afk = isAfk(lastInput.get(characterId) ?? 0, now);
  if (crewId === void 0) return;
  await persist(afk ? tracker.markInactive(crewId, characterId, now) : tracker.markActive(crewId, characterId, now));
}
async function recoverAfterBoot() {
  const hb = await db.single("SELECT last_beat_at FROM server_heartbeat WHERE id = 1");
  if (hb) {
    await db.query(
      "UPDATE crew_activity_periods SET ended_at = GREATEST(started_at, ?), end_reason = 'recovered_after_crash' WHERE ended_at IS NULL",
      [hb.last_beat_at]
    );
  }
  const bootId = ulid();
  await db.query("INSERT INTO server_heartbeat (id, boot_id, last_beat_at) VALUES (1, ?, UTC_TIMESTAMP(3)) ON DUPLICATE KEY UPDATE boot_id = VALUES(boot_id), last_beat_at = VALUES(last_beat_at)", [bootId]);
}
async function heartbeat() {
  await db.query("UPDATE server_heartbeat SET last_beat_at = UTC_TIMESTAMP(3) WHERE id = 1");
}
function activeCount(crewId) {
  return tracker.activeCount(crewId);
}
async function onShutdown(now) {
  await persist(tracker.shutdown(now));
}

// ../../../../packages/domain/src/crews/permissions.ts
var CREW_PERMISSIONS = [
  "bank.view",
  "bank.withdraw",
  "bank.deposit",
  "spend.general",
  "property.buy",
  "property.sell",
  "vehicle.buy",
  "vehicle.sell",
  "garage.access",
  "business.access",
  "business.manage",
  "stock.access",
  "members.invite",
  "members.kick",
  "members.manage_roles",
  "diplomacy.manage",
  "war.declare",
  "crew.settings"
];
function isPermission(x) {
  return typeof x === "string" && CREW_PERMISSIONS.includes(x);
}
function hasPermission(role, perm) {
  return role.isFounder || role.permissions.has(perm);
}
function decideSpend(role, perm, amount, spentLast24h, policy) {
  if (!Number.isSafeInteger(amount) || amount <= 0) return { allowed: false, reason: "INVALID_AMOUNT" };
  if (!hasPermission(role, perm)) return { allowed: false, reason: "NO_PERMISSION" };
  if (!role.isFounder) {
    if (amount > role.spendLimitPerTx) return { allowed: false, reason: "OVER_TX_LIMIT" };
    if (spentLast24h + amount > role.spendLimitPerDay) return { allowed: false, reason: "OVER_DAILY_LIMIT" };
  }
  if (amount >= policy.approvalThreshold && policy.approvalsRequired > 0) {
    return { allowed: true, requiresApproval: true, approvalsRequired: policy.approvalsRequired };
  }
  return { allowed: true, requiresApproval: false };
}
function canManageRole(actor, target3) {
  if (actor.isFounder) return !target3.isFounder;
  return hasPermission(actor, "members.manage_roles") && target3.rankOrder > actor.rankOrder;
}
var P = (...p) => new Set(p);
function defaultRoles() {
  return [
    { name: "Fondateur", rankOrder: 0, isFounder: true, permissions: P(...CREW_PERMISSIONS), spendLimitPerTx: Number.MAX_SAFE_INTEGER, spendLimitPerDay: Number.MAX_SAFE_INTEGER },
    { name: "Bras droit", rankOrder: 10, isFounder: false, permissions: P("bank.view", "bank.withdraw", "bank.deposit", "spend.general", "property.buy", "vehicle.buy", "vehicle.sell", "garage.access", "business.access", "business.manage", "stock.access", "members.invite", "members.kick", "members.manage_roles", "diplomacy.manage"), spendLimitPerTx: 1e6, spendLimitPerDay: 3e6 },
    { name: "Responsable financier", rankOrder: 20, isFounder: false, permissions: P("bank.view", "bank.withdraw", "bank.deposit", "spend.general", "garage.access", "business.access"), spendLimitPerTx: 5e5, spendLimitPerDay: 15e5 },
    { name: "Responsable des entreprises", rankOrder: 30, isFounder: false, permissions: P("bank.view", "bank.deposit", "spend.general", "garage.access", "business.access", "business.manage", "stock.access"), spendLimitPerTx: 25e4, spendLimitPerDay: 75e4 },
    { name: "Responsable logistique", rankOrder: 40, isFounder: false, permissions: P("bank.view", "bank.deposit", "spend.general", "garage.access", "business.access", "stock.access", "vehicle.buy"), spendLimitPerTx: 15e4, spendLimitPerDay: 4e5 },
    { name: "Membre", rankOrder: 50, isFounder: false, permissions: P("bank.view", "bank.deposit", "garage.access", "business.access"), spendLimitPerTx: 0, spendLimitPerDay: 0 },
    { name: "Recrue", rankOrder: 60, isFounder: false, permissions: P("bank.deposit"), spendLimitPerTx: 0, spendLimitPerDay: 0 }
  ];
}

// ../../../../packages/domain/src/crews/registry.ts
var MAX_CREW_SIZE = 30;
var NAME_RE = /^[\p{L}\p{N} '\-]{3,40}$/u;
var TAG_RE = /^[A-Z0-9]{2,5}$/;
function validateCrewIdentity(name, tag) {
  return NAME_RE.test(name) && TAG_RE.test(tag) && name.trim() === name ? null : "INVALID_NAME";
}

// ../../../../packages/domain/src/util/keyed-mutex.ts
var KeyedMutex = class {
  tails = /* @__PURE__ */ new Map();
  /** Exécute `fn` après toutes les opérations déjà en attente sur `key`. */
  async run(key, fn) {
    const previous = this.tails.get(key) ?? Promise.resolve();
    let release3;
    const current2 = new Promise((r) => release3 = r);
    const tail = previous.then(() => current2);
    this.tails.set(key, tail);
    await previous;
    try {
      return await fn();
    } finally {
      release3();
      if (this.tails.get(key) === tail) this.tails.delete(key);
    }
  }
  /** Nombre de clés ayant des opérations en cours (supervision). */
  get size() {
    return this.tails.size;
  }
};

// src/server/services/crews.ts
var crewLocks = new KeyedMutex();
async function withCrewLock(characterId, fn) {
  const first = await loadMemberContext(characterId);
  if (!first) throw new RpcError("NOT_IN_CREW");
  return crewLocks.run(`crew:${first.crewId}`, async () => {
    const ctx = await loadMemberContext(characterId);
    if (!ctx || ctx.crewId !== first.crewId) throw new RpcError("CONFLICT_RETRY");
    return fn(ctx);
  });
}
function withCrewIdLock(crewId, fn) {
  return crewLocks.run(`crew:${crewId}`, fn);
}
function toRole(r) {
  const perms = JSON.parse(r.permissions).filter(isPermission);
  return {
    id: r.id,
    name: r.name,
    rankOrder: r.rank_order,
    isFounder: !!r.is_founder,
    permissions: new Set(perms),
    spendLimitPerTx: Number(r.spend_limit_per_tx),
    spendLimitPerDay: Number(r.spend_limit_per_day)
  };
}
var ROLE_COLS = "r.id, r.name, r.rank_order, r.is_founder, r.permissions, r.spend_limit_per_tx, r.spend_limit_per_day";
async function loadMemberContext(characterId) {
  const row = await db.single(
    `SELECT cm.crew_id, c.approval_threshold, c.approvals_required, ${ROLE_COLS}
       FROM crew_members cm JOIN crews c ON c.id = cm.crew_id AND c.status = 'active'
       JOIN crew_roles r ON r.id = cm.role_id
      WHERE cm.character_id = ?`,
    [characterId]
  );
  if (!row) return null;
  const role = toRole(row);
  const crewId = Number(row.crew_id);
  const voters = await eligibleVoters(crewId, "bank.withdraw", characterId);
  const policy = { approvalThreshold: Number(row.approval_threshold), approvalsRequired: Math.min(Number(row.approvals_required), voters) };
  return { crewId, characterId, role, policy, can: (p) => hasPermission(role, p) };
}
async function eligibleVoters(crewId, perm, exclude) {
  const rows = await db.query(
    `SELECT cm.character_id, ${ROLE_COLS} FROM crew_members cm JOIN crew_roles r ON r.id = cm.role_id WHERE cm.crew_id = ? AND cm.character_id <> ?`,
    [crewId, exclude]
  );
  return rows.filter((r) => hasPermission(toRole(r), perm)).length;
}
async function roles(crewId) {
  const rows = await db.query(`SELECT ${ROLE_COLS} FROM crew_roles r WHERE r.crew_id = ? ORDER BY r.rank_order`, [crewId]);
  return rows.map(toRole);
}
function rolesOf(crewId) {
  return roles(crewId);
}
async function refreshPublic(crewId) {
  const members = await db.query("SELECT character_id FROM crew_members WHERE crew_id = ?", [crewId]);
  for (const m of members) {
    const src = srcOf(Number(m.character_id));
    if (src !== null) Player(src).state.set("fw:crew", await loadPublicCrew(Number(m.character_id)), true);
  }
}
async function loadPublicCrew(characterId) {
  const c = await db.single(
    "SELECT c.id, c.name, c.tag, c.color_primary FROM crew_members cm JOIN crews c ON c.id = cm.crew_id AND c.status = 'active' WHERE cm.character_id = ?",
    [characterId]
  );
  return c ? { id: Number(c.id), name: c.name, tag: c.tag, color: c.color_primary } : null;
}
async function membershipChanged(characterId, crewId, now) {
  setCrew(characterId, crewId);
  await onCrewChanged(characterId, crewId, now);
  const src = srcOf(characterId);
  if (src !== null) Player(src).state.set("fw:crew", crewId === null ? null : await loadPublicCrew(characterId), true);
}
function history2(crewId, characterId, event, actor, details) {
  return db.query(
    "INSERT INTO crew_membership_history (crew_id, character_id, event, actor_character_id, details) VALUES (?, ?, ?, ?, ?)",
    [crewId, characterId, event, actor, details ? JSON.stringify(details) : null]
  );
}
function notify(characterId, data) {
  const src = srcOf(characterId);
  if (src !== null) emitNet("fw:notify", src, { kind: "crew", ...data });
}
async function create(characterId, name, tag, requestId2, now) {
  const invalid = validateCrewIdentity(name, tag);
  if (invalid) throw new RpcError(invalid);
  if (await db.scalar("SELECT 1 FROM crew_members WHERE character_id = ?", [characterId])) throw new RpcError("ALREADY_IN_CREW");
  if (await db.scalar("SELECT 1 FROM crews WHERE status = 'active' AND (name = ? OR tag = ?)", [name, tag])) throw new RpcError("NAME_TAKEN");
  const bank = await ensureAccount("PLAYER", characterId, "bank");
  const sink = await systemAccount("SINK");
  const payKey = `crew.create:${characterId}:${requestId2}`;
  const paid = await post({
    idempotencyKey: payKey,
    reason: "crew.create",
    origin: "fw-core:crews",
    actorCharacterId: characterId,
    postings: [{ accountId: bank, amount: -config.crews.creationCost }, { accountId: sink, amount: config.crews.creationCost }]
  });
  if (!paid.ok) throw new RpcError(paid.error === "INSUFFICIENT_FUNDS" ? "INSUFFICIENT_FUNDS" : "INTERNAL_ERROR");
  if (paid.replayed) throw new RpcError("DUPLICATE_REQUEST");
  let crewId = null;
  try {
    crewId = await db.insert("INSERT INTO crews (public_id, name, tag, founder_character_id) VALUES (?, ?, ?, ?)", [ulid(), name, tag, characterId]);
    let founderRoleId = 0;
    for (const r of defaultRoles()) {
      const id2 = await db.insert(
        "INSERT INTO crew_roles (crew_id, name, rank_order, permissions, spend_limit_per_tx, spend_limit_per_day, is_founder) VALUES (?, ?, ?, ?, ?, ?, ?)",
        [crewId, r.name, r.rankOrder, JSON.stringify([...r.permissions]), Math.min(r.spendLimitPerTx, Number.MAX_SAFE_INTEGER), Math.min(r.spendLimitPerDay, Number.MAX_SAFE_INTEGER), r.isFounder]
      );
      if (r.isFounder) founderRoleId = id2;
    }
    await db.insert("INSERT INTO crew_members (character_id, crew_id, role_id) VALUES (?, ?, ?)", [characterId, crewId, founderRoleId]);
  } catch (e) {
    if (crewId !== null) await db.query("UPDATE crews SET status = 'dissolved', dissolved_at = UTC_TIMESTAMP(3), name = CONCAT('#void-', id), tag = CONCAT('#', id) WHERE id = ?", [crewId]);
    await post({
      idempotencyKey: `crew.create.refund:${paid.txId}`,
      reason: "crew.create.refund",
      origin: "fw-core:crews",
      actorCharacterId: characterId,
      postings: [{ accountId: sink, amount: -config.crews.creationCost }, { accountId: bank, amount: config.crews.creationCost }]
    });
    if (isDuplicate(e, "name") || isDuplicate(e, "tag")) throw new RpcError("NAME_TAKEN");
    if (isDuplicate(e, "PRIMARY")) throw new RpcError("ALREADY_IN_CREW");
    throw e;
  }
  await ensureAccount("CREW", crewId, "bank");
  await history2(crewId, characterId, "joined", characterId, { founder: true });
  await membershipChanged(characterId, crewId, now);
  publish("crew:memberJoined", { crewId, characterId });
  audit({ actorType: "PLAYER", actorId: characterId, action: "crew.create", targetType: "crew", targetId: crewId, details: { name, tag } });
  return { crewId };
}
async function invite(actorId, targetSrc, now) {
  const ctx = await loadMemberContext(actorId);
  if (!ctx) throw new RpcError("NOT_IN_CREW");
  if (!ctx.can("members.invite")) throw new RpcError("NO_PERMISSION");
  const target3 = characterOf2(targetSrc);
  if (target3 === null) throw new RpcError("TARGET_OFFLINE");
  if (target3 === actorId) throw new RpcError("CANNOT_TARGET_SELF");
  if (await db.scalar("SELECT 1 FROM crew_members WHERE character_id = ?", [target3])) throw new RpcError("ALREADY_IN_CREW");
  const dup = await db.scalar("SELECT 1 FROM crew_invitations WHERE crew_id = ? AND character_id = ? AND status = 'pending' AND expires_at > UTC_TIMESTAMP(3)", [ctx.crewId, target3]);
  if (dup) throw new RpcError("ALREADY_INVITED");
  const id2 = await db.insert(
    "INSERT INTO crew_invitations (crew_id, character_id, kind, created_by, expires_at) VALUES (?, ?, 'invitation', ?, ?)",
    [ctx.crewId, target3, actorId, sqlTime(now + config.crews.invitationTtlMs)]
  );
  notify(target3, { key: "crew.invited", invitationId: id2, crewId: ctx.crewId });
  return { invitationId: id2 };
}
async function myInvitations(characterId) {
  return db.query(
    `SELECT i.id, c.name, c.tag, c.color_primary AS color, i.expires_at AS expiresAt FROM crew_invitations i JOIN crews c ON c.id = i.crew_id AND c.status = 'active'
      WHERE i.character_id = ? AND i.status = 'pending' AND i.expires_at > UTC_TIMESTAMP(3) ORDER BY i.id DESC`,
    [characterId]
  );
}
async function respond(characterId, invitationId, accept, now) {
  const inv = await db.single("SELECT crew_id FROM crew_invitations WHERE id = ? AND character_id = ?", [invitationId, characterId]);
  if (!inv) throw new RpcError("NO_INVITATION");
  const won = await db.update(
    "UPDATE crew_invitations SET status = ? WHERE id = ? AND character_id = ? AND status = 'pending' AND expires_at > UTC_TIMESTAMP(3)",
    [accept ? "accepted" : "declined", invitationId, characterId]
  );
  if (won !== 1) throw new RpcError("NO_INVITATION");
  if (!accept) return { declined: true };
  const crewId = Number(inv.crew_id);
  return withCrewIdLock(crewId, () => join(characterId, crewId, invitationId, now));
}
async function join(characterId, crewId, invitationId, now) {
  const lowest = (await roles(crewId)).sort((a, b) => b.rankOrder - a.rankOrder)[0];
  if (!lowest) throw new RpcError("CREW_NOT_FOUND");
  try {
    await db.insert("INSERT INTO crew_members (character_id, crew_id, role_id) VALUES (?, ?, ?)", [characterId, crewId, lowest.id]);
  } catch (e) {
    if (isDuplicate(e, "PRIMARY")) throw new RpcError("ALREADY_IN_CREW");
    throw e;
  }
  const count = Number(await db.scalar("SELECT COUNT(*) FROM crew_members WHERE crew_id = ?", [crewId]));
  if (count > MAX_CREW_SIZE) {
    await db.query("DELETE FROM crew_members WHERE character_id = ? AND crew_id = ?", [characterId, crewId]);
    throw new RpcError("CREW_FULL");
  }
  await db.query("UPDATE crew_invitations SET status = 'cancelled' WHERE character_id = ? AND status = 'pending'", [characterId]);
  await history2(crewId, characterId, "joined", null, { invitationId });
  await membershipChanged(characterId, crewId, now);
  publish("crew:memberJoined", { crewId, characterId });
  return { crewId };
}
async function targetContext(actor, targetId) {
  if (targetId === actor.characterId) throw new RpcError("CANNOT_TARGET_SELF");
  const t = await loadMemberContext(targetId);
  if (!t || t.crewId !== actor.crewId) throw new RpcError("NOT_SAME_CREW");
  return t;
}
function kick(actorId, targetId, now) {
  return withCrewLock(actorId, (actor) => kickLocked(actor, targetId, now));
}
async function kickLocked(actor, targetId, now) {
  const actorId = actor.characterId;
  const target3 = await targetContext(actor, targetId);
  if (!actor.can("members.kick") || !canManageRole(actor.role, target3.role)) throw new RpcError("NO_PERMISSION");
  const n = await db.update("DELETE FROM crew_members WHERE character_id = ? AND crew_id = ? AND role_id = ?", [targetId, actor.crewId, target3.role.id]);
  if (n !== 1) throw new RpcError("CONFLICT_RETRY");
  await history2(actor.crewId, targetId, "kicked", actorId);
  await membershipChanged(targetId, null, now);
  notify(targetId, { key: "crew.kicked" });
  publish("crew:memberLeft", { crewId: actor.crewId, characterId: targetId, reason: "kicked" });
  audit({ actorType: "PLAYER", actorId, action: "crew.kick", targetType: "character", targetId });
  return { ok: true };
}
function leave(characterId, now) {
  return withCrewLock(characterId, (ctx) => leaveLocked(ctx, now));
}
async function leaveLocked(ctx, now) {
  const characterId = ctx.characterId;
  if (ctx.role.isFounder) throw new RpcError("FOUNDER_MUST_TRANSFER");
  await db.query("DELETE FROM crew_members WHERE character_id = ? AND crew_id = ?", [characterId, ctx.crewId]);
  await history2(ctx.crewId, characterId, "left", characterId);
  await membershipChanged(characterId, null, now);
  publish("crew:memberLeft", { crewId: ctx.crewId, characterId, reason: "left" });
  return { ok: true };
}
function setRole(actorId, targetId, roleId) {
  return withCrewLock(actorId, (actor) => setRoleLocked(actor, targetId, roleId));
}
async function setRoleLocked(actor, targetId, roleId) {
  const actorId = actor.characterId;
  const target3 = await targetContext(actor, targetId);
  const newRole = (await roles(actor.crewId)).find((r) => r.id === roleId);
  if (!newRole) throw new RpcError("ROLE_NOT_FOUND");
  if (newRole.isFounder) throw new RpcError("USE_TRANSFER_LEADERSHIP");
  if (!canManageRole(actor.role, target3.role) || !canManageRole(actor.role, newRole)) throw new RpcError("NO_PERMISSION");
  const n = await db.update("UPDATE crew_members SET role_id = ? WHERE character_id = ? AND crew_id = ? AND role_id = ?", [roleId, targetId, actor.crewId, target3.role.id]);
  if (n !== 1) throw new RpcError("CONFLICT_RETRY");
  await history2(actor.crewId, targetId, "role_changed", actorId, { from: target3.role.id, to: roleId });
  notify(targetId, { key: "crew.roleChanged", role: newRole.name });
  publish("crew:roleChanged", { crewId: actor.crewId, characterId: targetId, roleId });
  return { ok: true };
}
function transferLeadership(founderId, successorId) {
  return withCrewLock(founderId, (f) => transferLocked(f, successorId));
}
async function transferLocked(f, successorId) {
  const founderId = f.characterId;
  if (!f.role.isFounder) throw new RpcError("NO_PERMISSION");
  const s = await targetContext(f, successorId);
  const second = (await roles(f.crewId)).filter((r) => !r.isFounder).sort((a2, b) => a2.rankOrder - b.rankOrder)[0];
  const a = await db.update("UPDATE crew_members SET role_id = ? WHERE character_id = ? AND crew_id = ? AND role_id = ?", [f.role.id, successorId, f.crewId, s.role.id]);
  if (a !== 1) throw new RpcError("CONFLICT_RETRY");
  await db.update("UPDATE crew_members SET role_id = ? WHERE character_id = ? AND crew_id = ?", [second.id, founderId, f.crewId]);
  await db.query("UPDATE crews SET founder_character_id = ? WHERE id = ?", [successorId, f.crewId]);
  await history2(f.crewId, successorId, "leadership_transferred", founderId);
  notify(successorId, { key: "crew.nowFounder" });
  publish("crew:roleChanged", { crewId: f.crewId, characterId: successorId, roleId: f.role.id });
  audit({ actorType: "PLAYER", actorId: founderId, action: "crew.transfer_leadership", targetType: "character", targetId: successorId });
  return { ok: true };
}
async function info(characterId) {
  const ctx = await loadMemberContext(characterId);
  if (!ctx) return null;
  const crew = await db.single("SELECT id, name, tag, description, color_primary AS colorPrimary, color_secondary AS colorSecondary, level, reputation FROM crews WHERE id = ?", [ctx.crewId]);
  const members = await db.query(
    `SELECT cm.character_id AS characterId, ch.first_name AS firstName, ch.last_name AS lastName, cm.role_id AS roleId, cm.joined_at AS joinedAt
       FROM crew_members cm JOIN characters ch ON ch.id = cm.character_id WHERE cm.crew_id = ? ORDER BY cm.joined_at`,
    [ctx.crewId]
  );
  return {
    crew,
    me: { roleId: ctx.role.id, permissions: [...ctx.role.permissions], isFounder: ctx.role.isFounder },
    roles: (await roles(ctx.crewId)).map((r) => ({ id: r.id, name: r.name, rankOrder: r.rankOrder })),
    members: members.map((m) => ({ ...m, online: srcOf(m.characterId) !== null })),
    activeNow: activeCount(ctx.crewId)
  };
}
async function adminSetRole(crewId, characterId, roleId, actorAccountId) {
  return withCrewIdLock(crewId, async () => {
    var _a;
    const role = (await roles(crewId)).find((r) => r.id === roleId);
    if (!role) throw new RpcError("ROLE_NOT_FOUND");
    if (role.isFounder) throw new RpcError("USE_TRANSFER_LEADERSHIP");
    const cur = await db.single("SELECT role_id FROM crew_members WHERE character_id = ? AND crew_id = ?", [characterId, crewId]);
    if (!cur) throw new RpcError("NOT_SAME_CREW");
    if ((_a = (await roles(crewId)).find((r) => r.id === Number(cur.role_id))) == null ? void 0 : _a.isFounder) throw new RpcError("USE_TRANSFER_LEADERSHIP");
    await db.update("UPDATE crew_members SET role_id = ? WHERE character_id = ? AND crew_id = ?", [roleId, characterId, crewId]);
    await history2(crewId, characterId, "role_changed", null, { roleId, by: "staff" });
    audit({ actorType: "ADMIN", actorId: actorAccountId, action: "crew.admin.setRole", targetType: "character", targetId: characterId, details: { crewId, roleId } });
    return { ok: true };
  });
}
async function adminKick(crewId, characterId, actorAccountId, now) {
  return withCrewIdLock(crewId, async () => {
    var _a;
    const cur = await db.single("SELECT role_id FROM crew_members WHERE character_id = ? AND crew_id = ?", [characterId, crewId]);
    if (!cur) throw new RpcError("NOT_SAME_CREW");
    if ((_a = (await roles(crewId)).find((r) => r.id === Number(cur.role_id))) == null ? void 0 : _a.isFounder) throw new RpcError("FOUNDER_MUST_TRANSFER");
    await db.update("DELETE FROM crew_members WHERE character_id = ? AND crew_id = ?", [characterId, crewId]);
    await history2(crewId, characterId, "kicked", null, { by: "staff" });
    await membershipChanged(characterId, null, now);
    notify(characterId, { key: "crew.kicked" });
    publish("crew:memberLeft", { crewId, characterId, reason: "kicked" });
    audit({ actorType: "ADMIN", actorId: actorAccountId, action: "crew.admin.kick", targetType: "character", targetId: characterId, details: { crewId } });
    return { ok: true };
  });
}
async function adminAddMember(crewId, characterId, actorAccountId, now) {
  return withCrewIdLock(crewId, async () => {
    if (await db.scalar("SELECT 1 FROM crew_members WHERE character_id = ?", [characterId])) throw new RpcError("ALREADY_IN_CREW");
    if (!await db.scalar("SELECT 1 FROM characters WHERE id = ? AND deleted_at IS NULL", [characterId])) throw new RpcError("NOT_FOUND");
    const size = Number(await db.scalar("SELECT COUNT(*) FROM crew_members WHERE crew_id = ?", [crewId]));
    if (size >= MAX_CREW_SIZE) throw new RpcError("CREW_FULL");
    const list6 = await roles(crewId);
    const lowest = [...list6].sort((a, b) => b.rankOrder - a.rankOrder)[0];
    if (!lowest) throw new RpcError("ROLE_NOT_FOUND");
    await db.update("INSERT INTO crew_members (character_id, crew_id, role_id) VALUES (?, ?, ?)", [characterId, crewId, lowest.id]);
    await history2(crewId, characterId, "joined", null, { by: "staff" });
    await membershipChanged(characterId, crewId, now);
    publish("crew:memberJoined", { crewId, characterId });
    audit({ actorType: "ADMIN", actorId: actorAccountId, action: "crew.admin.addMember", targetType: "character", targetId: characterId, details: { crewId } });
    return { ok: true };
  });
}
async function adminDissolve(crewId, actorAccountId, now) {
  return withCrewIdLock(crewId, async () => {
    const n = await db.update("UPDATE crews SET status = 'dissolved', dissolved_at = UTC_TIMESTAMP(3) WHERE id = ? AND status = 'active'", [crewId]);
    if (n === 0) throw new RpcError("CREW_NOT_FOUND");
    const members = await db.query("SELECT character_id FROM crew_members WHERE crew_id = ?", [crewId]);
    await db.update("DELETE FROM crew_members WHERE crew_id = ?", [crewId]);
    for (const m of members) {
      const id2 = Number(m.character_id);
      await history2(crewId, id2, "left", null, { reason: "dissolved_by_staff" });
      await membershipChanged(id2, null, now);
      notify(id2, { key: "crew.kicked" });
    }
    audit({ actorType: "ADMIN", actorId: actorAccountId, action: "crew.admin.dissolve", targetType: "crew", targetId: crewId, details: { members: members.length } });
    return { ok: true, members: members.length };
  });
}

// src/server/services/characters.ts
var log5 = logger("characters");
async function list(accountId) {
  return db.query(
    "SELECT id, slot, first_name AS firstName, last_name AS lastName, level FROM characters WHERE account_id = ? AND deleted_at IS NULL ORDER BY slot",
    [accountId]
  );
}
async function create2(src, input) {
  const s = get(src);
  if (!s || s.characterId !== null) throw new RpcError("INVALID_STATE");
  const existing = await list(s.accountId);
  if (existing.length >= config.characterSlots) throw new RpcError("SLOT_LIMIT");
  const usedSlots = new Set(existing.map((c) => c.slot));
  let slot = 0;
  while (usedSlots.has(slot)) slot++;
  let id2;
  try {
    id2 = await db.insert("INSERT INTO characters (account_id, slot, first_name, last_name, appearance) VALUES (?, ?, ?, ?, ?)", [
      s.accountId,
      slot,
      input.firstName,
      input.lastName,
      JSON.stringify(input.appearance)
    ]);
  } catch (e) {
    if (isDuplicate(e, "uq_name")) throw new RpcError("NAME_TAKEN");
    if (isDuplicate(e, "uq_slot")) throw new RpcError("SLOT_LIMIT");
    throw e;
  }
  const cash = await ensureAccount("PLAYER", id2, "cash");
  const bank = await ensureAccount("PLAYER", id2, "bank");
  const mint = await systemAccount("MINT");
  await post({
    idempotencyKey: `character.starter:${id2}`,
    reason: "character.starter",
    origin: "fw-core:characters",
    actorCharacterId: id2,
    postings: [
      { accountId: mint, amount: -(config.money.startingCash + config.money.startingBank) },
      { accountId: cash, amount: config.money.startingCash },
      { accountId: bank, amount: config.money.startingBank }
    ].filter((p) => p.amount !== 0)
  });
  audit({ actorType: "PLAYER", actorId: s.accountId, action: "character.create", targetType: "character", targetId: id2 });
  return { id: id2 };
}
async function select(src, characterId, now) {
  const s = get(src);
  if (!s || s.characterId !== null) throw new RpcError("INVALID_STATE");
  const ch = await db.single(
    "SELECT id, first_name, last_name, appearance, position, tutorial_step FROM characters WHERE id = ? AND account_id = ? AND deleted_at IS NULL",
    [characterId, s.accountId]
  );
  if (!ch) throw new RpcError("NOT_FOUND");
  if (srcOf(ch.id) !== null) throw new RpcError("ALREADY_ONLINE");
  const crew = await loadPublicCrew(ch.id);
  attachCharacter(src, ch.id, (crew == null ? void 0 : crew.id) ?? null);
  SetPlayerRoutingBucket(String(src), 0);
  await db.query("UPDATE game_sessions SET character_id = ? WHERE id = ?", [ch.id, s.sessionId]);
  Player(src).state.set("fw:char", { id: ch.id, name: `${ch.first_name} ${ch.last_name}` }, true);
  Player(src).state.set("fw:crew", crew, true);
  await onCharacterLoaded(ch.id, (crew == null ? void 0 : crew.id) ?? null, now);
  publish("session:characterLoaded", { src, characterId: ch.id, crewId: (crew == null ? void 0 : crew.id) ?? null });
  const stored = ch.position ? JSON.parse(ch.position) : null;
  const position2 = stored && isInWorld(stored) ? stored : config.defaultSpawn;
  if (stored && !isInWorld(stored)) log5.warn("stored position out of world, default spawn used", { characterId: ch.id, position: stored });
  return {
    id: ch.id,
    firstName: ch.first_name,
    lastName: ch.last_name,
    appearance: JSON.parse(ch.appearance),
    position: position2,
    tutorialStep: ch.tutorial_step
  };
}
function samplePositions() {
  for (const s of all()) {
    if (s.characterId === null) continue;
    const p = serverPosition(s.src);
    if (!p) continue;
    const prev = s.lastPosition;
    if (!prev || distance(prev, p) > 1) {
      s.lastPosition = p;
      s.positionDirty = true;
    }
  }
}
async function persistPositions() {
  for (const s of all()) {
    if (s.characterId === null || !s.positionDirty || !s.lastPosition) continue;
    s.positionDirty = false;
    await db.query("UPDATE characters SET position = ? WHERE id = ?", [JSON.stringify(s.lastPosition), s.characterId]);
  }
}
async function unload(s, reason, now) {
  if (s.characterId === null) return;
  const last = serverPosition(s.src) ?? s.lastPosition;
  if (last) await db.query("UPDATE characters SET position = ? WHERE id = ?", [JSON.stringify(last), s.characterId]);
  await onCharacterUnloaded(s.characterId, now);
  publish("session:characterUnloaded", { src: s.src, characterId: s.characterId, reason });
}

// src/server/services/money.ts
var log6 = logger("money");
function pushBalances(characterId) {
  const src = srcOf(characterId);
  if (src === null) return;
  balances(characterId).then((b) => emitNet("fw:money:balances", src, b)).catch((e) => log6.warn("pushBalances failed", String(e)));
}
var DAY = 24 * 36e5;
var BANK_LOCATIONS = [
  { x: 149.9, y: -1040.5, z: 29.4, heading: 0 },
  { x: 314.2, y: -278.9, z: 54.2, heading: 0 },
  { x: -351, y: -49.9, z: 49, heading: 0 },
  { x: -1213, y: -331, z: 37.8, heading: 0 },
  { x: -2962.6, y: 482.9, z: 15.7, heading: 0 },
  { x: 1175, y: 2706.6, z: 38.1, heading: 0 },
  { x: 247, y: 225, z: 106.3, heading: 0 },
  { x: -112.2, y: 6469.3, z: 31.6, heading: 0 }
];
var BANK_RADIUS = 15;
function atBank(src) {
  const p = serverPosition(src);
  return !!p && BANK_LOCATIONS.some((b) => distance(b, p) <= BANK_RADIUS);
}
async function personal(characterId) {
  return {
    cash: await ensureAccount("PLAYER", characterId, "cash"),
    bank: await ensureAccount("PLAYER", characterId, "bank")
  };
}
function expect(r) {
  if (!r.ok) throw new RpcError(r.error === "DB_ERROR" ? "INTERNAL_ERROR" : r.error);
  return r;
}
async function balances(characterId) {
  const a = await personal(characterId);
  return { cash: await balance(a.cash), bank: await balance(a.bank) };
}
async function history3(characterId) {
  const a = await personal(characterId);
  return history(a.bank, 50);
}
async function deposit(src, characterId, amount, requestId2) {
  if (!atBank(src)) throw new RpcError("NOT_AT_BANK");
  const a = await personal(characterId);
  expect(await post({
    idempotencyKey: `bank.deposit:${characterId}:${requestId2}`,
    reason: "bank.deposit",
    origin: "fw-core:money",
    actorCharacterId: characterId,
    postings: [{ accountId: a.cash, amount: -amount }, { accountId: a.bank, amount }]
  }));
  pushBalances(characterId);
  return balances(characterId);
}
async function withdraw(src, characterId, amount, requestId2) {
  if (!atBank(src)) throw new RpcError("NOT_AT_BANK");
  const a = await personal(characterId);
  expect(await post({
    idempotencyKey: `bank.withdraw:${characterId}:${requestId2}`,
    reason: "bank.withdraw",
    origin: "fw-core:money",
    actorCharacterId: characterId,
    postings: [{ accountId: a.bank, amount: -amount }, { accountId: a.cash, amount }]
  }));
  pushBalances(characterId);
  return balances(characterId);
}
async function transfer(characterId, targetSrc, amount, requestId2) {
  const target3 = characterOf2(targetSrc);
  if (target3 === null) throw new RpcError("TARGET_OFFLINE");
  if (target3 === characterId) throw new RpcError("CANNOT_TARGET_SELF");
  const from = await personal(characterId);
  const to = await personal(target3);
  const r = expect(await post({
    idempotencyKey: `bank.transfer:${characterId}:${requestId2}`,
    reason: "p2p.transfer",
    origin: "fw-core:money",
    actorCharacterId: characterId,
    postings: [{ accountId: from.bank, amount: -amount }, { accountId: to.bank, amount }],
    metadata: { to: target3 }
  }));
  if (!r.replayed) {
    emitNet("fw:notify", targetSrc, { kind: "money", key: "bank.received", amount });
    pushBalances(target3);
  }
  pushBalances(characterId);
  return balances(characterId);
}
async function giveCash(src, characterId, targetSrc, amount, requestId2) {
  const target3 = characterOf2(targetSrc);
  if (target3 === null || target3 === characterId) throw new RpcError("INVALID_TARGET");
  const a = serverPosition(src);
  const b = serverPosition(targetSrc);
  if (!a || !b || distance(a, b) > config.money.giveCashMaxDistance) throw new RpcError("TOO_FAR");
  const from = await personal(characterId);
  const to = await personal(target3);
  const r = expect(await post({
    idempotencyKey: `cash.give:${characterId}:${requestId2}`,
    reason: "p2p.cash",
    origin: "fw-core:money",
    actorCharacterId: characterId,
    postings: [{ accountId: from.cash, amount: -amount }, { accountId: to.cash, amount }],
    metadata: { to: target3 }
  }));
  if (!r.replayed) {
    emitNet("fw:notify", targetSrc, { kind: "money", key: "cash.received", amount });
    pushBalances(target3);
  }
  pushBalances(characterId);
  return balances(characterId);
}
async function reward(characterId, amount, reason, key, origin) {
  const a = await personal(characterId);
  const r = await post({ idempotencyKey: key, reason, origin, actorCharacterId: characterId, postings: [{ accountId: await systemAccount("MINT"), amount: -amount }, { accountId: a.bank, amount }] });
  if (r.ok && !r.replayed) pushBalances(characterId);
  return r;
}
async function rewardCash(characterId, amount, reason, key, origin) {
  const a = await personal(characterId);
  const r = await post({ idempotencyKey: key, reason, origin, actorCharacterId: characterId, postings: [{ accountId: await systemAccount("MINT"), amount: -amount }, { accountId: a.cash, amount }] });
  if (r.ok && !r.replayed) pushBalances(characterId);
  return r;
}
async function rewardCrew(crewId, amount, reason, key, origin) {
  const account = await crewAccount(crewId);
  return post({ idempotencyKey: key, reason, origin, postings: [{ accountId: await systemAccount("MINT"), amount: -amount }, { accountId: account, amount }] });
}
async function charge(characterId, from, amount, reason, key, origin) {
  const a = await personal(characterId);
  const r = await post({ idempotencyKey: key, reason, origin, actorCharacterId: characterId, postings: [{ accountId: a[from], amount: -amount }, { accountId: await systemAccount("SINK"), amount }] });
  if (r.ok && !r.replayed) pushBalances(characterId);
  return r;
}
async function staffAdjust(characterId, account, amount, key, actorAccountId) {
  if (!Number.isSafeInteger(amount) || amount === 0) throw new RpcError("INVALID_AMOUNT");
  const a = await personal(characterId);
  const target3 = a[account];
  const system = await systemAccount(amount > 0 ? "MINT" : "SINK");
  const postings = amount > 0 ? [{ accountId: system, amount: -amount }, { accountId: target3, amount }] : [{ accountId: target3, amount }, { accountId: system, amount: -amount }];
  const r = expect(await post({
    idempotencyKey: key,
    reason: "staff_adjust",
    origin: "fw-core:staff",
    postings,
    metadata: { staffAccountId: actorAccountId }
  }));
  if (!r.replayed) pushBalances(characterId);
  return { txId: r.txId, replayed: r.replayed };
}
async function crewAccount(crewId) {
  return ensureAccount("CREW", crewId, "bank");
}
async function crewBalance(characterId) {
  const ctx = await loadMemberContext(characterId);
  if (!ctx || !ctx.can("bank.view")) throw new RpcError("NO_PERMISSION");
  const acc = await crewAccount(ctx.crewId);
  return { crewId: ctx.crewId, balance: await balance(acc), history: await history(acc, 30) };
}
async function crewDeposit(characterId, amount, requestId2) {
  const ctx = await loadMemberContext(characterId);
  if (!ctx || !ctx.can("bank.deposit")) throw new RpcError("NO_PERMISSION");
  const a = await personal(characterId);
  expect(await post({
    idempotencyKey: `crew.deposit:${characterId}:${requestId2}`,
    reason: "crew.deposit",
    origin: "fw-core:money",
    actorCharacterId: characterId,
    postings: [{ accountId: a.bank, amount: -amount }, { accountId: await crewAccount(ctx.crewId), amount }]
  }));
  audit({ actorType: "PLAYER", actorId: characterId, action: "crew.bank.deposit", targetType: "crew", targetId: ctx.crewId, details: { amount } });
  pushBalances(characterId);
  return crewBalance(characterId);
}
function crewWithdraw(characterId, amount, requestId2, now) {
  return withCrewLock(characterId, async (ctx) => {
    const acc = await crewAccount(ctx.crewId);
    const spent = await debitedByActorSince(acc, characterId, now - DAY);
    const decision = decideSpend(ctx.role, "bank.withdraw", amount, spent, ctx.policy);
    if (!decision.allowed) throw new RpcError(decision.reason);
    if (decision.requiresApproval) {
      const id2 = await db.insert(
        "INSERT INTO crew_spend_approvals (crew_id, requested_by, action, amount, payload, expires_at) VALUES (?, ?, ?, ?, ?, ?)",
        [ctx.crewId, characterId, "bank.withdraw", amount, JSON.stringify({ requestId: requestId2 }), sqlTime(now + config.crews.approvalTtlMs)]
      );
      audit({ actorType: "PLAYER", actorId: characterId, action: "crew.approval.requested", targetType: "crew", targetId: ctx.crewId, details: { id: id2, amount } });
      return { pendingApproval: id2, approvalsRequired: decision.approvalsRequired };
    }
    const a = await personal(characterId);
    expect(await post({
      idempotencyKey: `crew.withdraw:${characterId}:${requestId2}`,
      reason: "crew.withdraw",
      origin: "fw-core:money",
      actorCharacterId: characterId,
      postings: [{ accountId: acc, amount: -amount }, { accountId: a.bank, amount }]
    }));
    audit({ actorType: "PLAYER", actorId: characterId, action: "crew.bank.withdraw", targetType: "crew", targetId: ctx.crewId, details: { amount } });
    pushBalances(characterId);
    return crewBalance(characterId);
  });
}
async function pendingApprovals(characterId) {
  const ctx = await loadMemberContext(characterId);
  if (!ctx || !ctx.can("bank.view")) throw new RpcError("NO_PERMISSION");
  return db.query(
    `SELECT a.id, a.requested_by AS requestedBy, a.action, a.amount, a.expires_at AS expiresAt,
            (SELECT COUNT(*) FROM crew_spend_approval_votes v WHERE v.approval_id = a.id AND v.vote = 'approve') AS approvals
       FROM crew_spend_approvals a WHERE a.crew_id = ? AND a.status = 'pending' AND a.expires_at > UTC_TIMESTAMP(3)`,
    [ctx.crewId]
  );
}
function voteApproval(characterId, approvalId, vote) {
  return withCrewLock(characterId, async (ctx) => {
    const ap = await db.single(
      "SELECT id, crew_id, requested_by, action, amount, status, expires_at <= UTC_TIMESTAMP(3) AS expired FROM crew_spend_approvals WHERE id = ?",
      [approvalId]
    );
    if (!ap || ap.crew_id !== ctx.crewId) throw new RpcError("NOT_FOUND");
    if (ap.status !== "pending" || ap.expired) throw new RpcError("APPROVAL_CLOSED");
    if (ap.requested_by === characterId) throw new RpcError("CANNOT_VOTE_OWN_REQUEST");
    if (!ctx.can("bank.withdraw")) throw new RpcError("NO_PERMISSION");
    await db.query("INSERT INTO crew_spend_approval_votes (approval_id, character_id, vote) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE vote = VALUES(vote), at = UTC_TIMESTAMP(3)", [approvalId, characterId, vote]);
    if (vote === "reject") {
      await db.update("UPDATE crew_spend_approvals SET status = 'rejected' WHERE id = ? AND status = 'pending'", [approvalId]);
      return { status: "rejected" };
    }
    const requester = await loadMemberContext(ap.requested_by);
    if (!requester || requester.crewId !== ap.crew_id) {
      await db.update("UPDATE crew_spend_approvals SET status = 'rejected' WHERE id = ? AND status = 'pending'", [approvalId]);
      return { status: "rejected", reason: "REQUESTER_LEFT" };
    }
    const approvals = Number(await db.scalar("SELECT COUNT(*) FROM crew_spend_approval_votes WHERE approval_id = ? AND vote = 'approve'", [approvalId]));
    if (approvals < requester.policy.approvalsRequired) return { status: "pending", approvals };
    const won = await db.update("UPDATE crew_spend_approvals SET status = 'approved' WHERE id = ? AND status = 'pending'", [approvalId]);
    if (won !== 1) return { status: "already_processed" };
    const a = await personal(ap.requested_by);
    const r = await post({
      idempotencyKey: `crew.approval:${approvalId}`,
      reason: "crew.withdraw.approved",
      origin: "fw-core:money",
      actorCharacterId: ap.requested_by,
      postings: [{ accountId: await crewAccount(ap.crew_id), amount: -Number(ap.amount) }, { accountId: a.bank, amount: Number(ap.amount) }],
      metadata: { approvalId }
    });
    await db.update("UPDATE crew_spend_approvals SET status = ? WHERE id = ?", [r.ok ? "executed" : "rejected", approvalId]);
    audit({ actorType: "PLAYER", actorId: characterId, action: "crew.approval.executed", targetType: "crew", targetId: ap.crew_id, details: { approvalId, ok: r.ok } });
    if (r.ok) pushBalances(ap.requested_by);
    return r.ok ? { status: "executed" } : { status: "failed", reason: r.error };
  });
}

// ../../../../packages/domain/src/config/fields.ts
var COORD = 2e4;
var isNum = (v) => typeof v === "number" && Number.isFinite(v);
function position(v, heading) {
  if (!v || typeof v !== "object") return null;
  const p = v;
  if (![p.x, p.y, p.z].every(isNum) || [p.x, p.y, p.z].some((n) => Math.abs(n) > COORD)) return null;
  const out = { x: round(p.x), y: round(p.y), z: round(p.z) };
  if (heading) {
    if (!isNum(p.w) || p.w < -360 || p.w > 360) return null;
    out.w = round(p.w);
  }
  return out;
}
var round = (n) => Math.round(n * 100) / 100;
function defaultOf(f) {
  switch (f.type) {
    case "position":
      return null;
    case "positionList":
      return [];
    case "list":
      return f.default ? f.default.map((x) => ({ ...x })) : [];
    case "textList":
    case "urlList":
      return [...f.default];
    default:
      return f.default;
  }
}
function defaults(fields) {
  const out = {};
  for (const [k, f] of Object.entries(fields)) out[k] = defaultOf(f);
  return out;
}
function validateField(f, v, path) {
  const fail5 = (why) => ({ ok: false, error: `${path}: ${why}` });
  switch (f.type) {
    case "text": {
      if (typeof v !== "string") return fail5("texte attendu");
      const s = f.multiline ? v.replace(/\r/g, "") : v.replace(/[\r\n]/g, " ");
      if (s.length > f.max || s.trim().length < (f.min ?? 0)) return fail5(`longueur ${f.min ?? 0}\u2013${f.max}`);
      return { ok: true, value: s };
    }
    case "int":
      if (!Number.isSafeInteger(v) || v < f.min || v > f.max) return fail5(`entier ${f.min}\u2013${f.max}`);
      return { ok: true, value: v };
    case "number":
      if (!isNum(v) || v < f.min || v > f.max) return fail5(`nombre ${f.min}\u2013${f.max}`);
      return { ok: true, value: v };
    case "bool":
      if (typeof v !== "boolean") return fail5("bool\xE9en attendu");
      return { ok: true, value: v };
    case "select":
      if (typeof v !== "string" || !f.options.some((o) => o.value === v)) return fail5("option inconnue");
      return { ok: true, value: v };
    case "color":
      if (typeof v !== "string" || !/^#[0-9a-fA-F]{6}$/.test(v)) return fail5("couleur #RRGGBB");
      return { ok: true, value: v.toUpperCase() };
    case "url":
      if (typeof v !== "string" || v !== "" && !/^https:\/\/[^\s"'<>]{3,500}$/.test(v)) return fail5("URL https:// ou vide");
      return { ok: true, value: v };
    case "snowflake":
      if (typeof v !== "string" || v !== "" && !/^\d{17,20}$/.test(v)) return fail5("identifiant Discord (17 \xE0 20 chiffres) ou vide");
      return { ok: true, value: v };
    case "position": {
      if (v === null && f.optional) return { ok: true, value: null };
      const p = position(v, f.heading);
      return p ? { ok: true, value: p } : fail5("position invalide");
    }
    case "textList":
    case "urlList": {
      if (!Array.isArray(v) || v.length > f.maxItems) return fail5(`liste \u2264 ${f.maxItems}`);
      const item = f.type === "urlList" ? { type: "url", label: "", default: "" } : { type: "text", label: "", max: f.maxLength, min: 1, default: "" };
      const out = [];
      for (let i = 0; i < v.length; i++) {
        const r = validateField(item, v[i], `${path}[${i}]`);
        if (!r.ok) return r;
        if (r.value !== "") out.push(r.value);
      }
      return { ok: true, value: out };
    }
    case "positionList": {
      if (!Array.isArray(v) || v.length > f.maxItems) return fail5(`liste \u2264 ${f.maxItems}`);
      const out = [];
      for (let i = 0; i < v.length; i++) {
        const p = position(v[i], f.heading);
        if (!p) return fail5(`[${i}] position invalide`);
        out.push(p);
      }
      return { ok: true, value: out };
    }
    case "list": {
      if (!Array.isArray(v) || v.length > f.maxItems) return fail5(`liste \u2264 ${f.maxItems}`);
      const out = [];
      const ids = /* @__PURE__ */ new Set();
      for (let i = 0; i < v.length; i++) {
        const r = validateObject(f.fields, v[i], `${path}[${i}]`);
        if (!r.ok) return r;
        const id2 = r.value.id;
        if (typeof id2 === "string") {
          if (ids.has(id2)) return fail5(`identifiant en double : ${id2}`);
          ids.add(id2);
        }
        out.push(r.value);
      }
      return { ok: true, value: out };
    }
  }
}
function validateObject(fields, v, path = "config") {
  if (!v || typeof v !== "object" || Array.isArray(v)) return { ok: false, error: `${path}: objet attendu` };
  const input = v;
  for (const k of Object.keys(input)) if (!(k in fields)) return { ok: false, error: `${path}.${k}: champ inconnu` };
  const out = {};
  for (const [k, f] of Object.entries(fields)) {
    const r = validateField(f, k in input ? input[k] : defaultOf(f), `${path}.${k}`);
    if (!r.ok) return r;
    out[k] = r.value;
  }
  return { ok: true, value: out };
}

// ../../../../packages/domain/src/properties/properties.ts
var PROPERTY_TYPES = [
  { value: "house", label: "Maison" },
  { value: "apartment", label: "Appartement" },
  { value: "hideout", label: "Planque (tableau des braquages)" },
  { value: "bunker", label: "Bunker" },
  { value: "lab", label: "Laboratoire" },
  { value: "arcade", label: "Salle d\u2019arcade (borne de missions)" },
  { value: "garage", label: "Garage" }
];
var PROPERTY_RULES = {
  doorRadius: 2.5,
  // m de la porte pour entrer / acheter
  interiorExitRadius: 3,
  // m de la porte intérieure pour sortir
  instanceBase: 3e5
  // routing bucket = base + id du bien possédé (distinct des missions)
};
var bucketOf = (ownedId) => PROPERTY_RULES.instanceBase + ownedId;
function resaleValue(paid, percent) {
  const p = Math.max(0, Math.min(100, percent));
  return Math.max(0, Math.min(paid, Math.floor(paid * p / 100)));
}
function canBuy(def2, owner, ownedByOwner, typeLimit) {
  if (!def2 || !def2.enabled) return "NOT_FOR_SALE";
  if (owner === "CREW" && !def2.crewAllowed) return "CREW_NOT_ALLOWED";
  if (ownedByOwner.some((o) => o.catalogKey === def2.id)) return "ALREADY_OWNED";
  if (ownedByOwner.length >= typeLimit) return "LIMIT_REACHED";
  return null;
}
function validateCustomization(def2, c) {
  var _a;
  const styles = def2.styles ?? [];
  const style = c.style ?? ((_a = styles[0]) == null ? void 0 : _a.id) ?? null;
  if (style !== null && styles.length > 0 && !styles.some((s) => s.id === style)) return { ok: false, error: "UNKNOWN_STYLE" };
  const known = new Set((def2.upgrades ?? []).map((u) => u.id));
  const upgrades = [...new Set(c.upgrades)];
  if (upgrades.some((u) => !known.has(u))) return { ok: false, error: "UNKNOWN_UPGRADE" };
  return { ok: true, value: { style: styles.length > 0 ? style : null, upgrades } };
}
function purchasePrice(def2, c) {
  const style = (def2.styles ?? []).find((s) => s.id === c.style);
  const ups = (def2.upgrades ?? []).filter((u) => c.upgrades.includes(u.id));
  return def2.price + ((style == null ? void 0 : style.price) ?? 0) + ups.reduce((t, u) => t + u.price, 0);
}
function customizationCost(def2, from, to) {
  var _a;
  const style = to.style !== from.style ? ((_a = (def2.styles ?? []).find((s) => s.id === to.style)) == null ? void 0 : _a.price) ?? 0 : 0;
  const added = (def2.upgrades ?? []).filter((u) => to.upgrades.includes(u.id) && !from.upgrades.includes(u.id));
  return style + added.reduce((t, u) => t + u.price, 0);
}
function mergeUpgrades(from, to) {
  return { style: to.style, upgrades: [.../* @__PURE__ */ new Set([...from.upgrades, ...to.upgrades])] };
}
function interiorOf(def2, c) {
  var _a;
  return ((_a = (def2.styles ?? []).find((s) => s.id === c.style)) == null ? void 0 : _a.interior) ?? def2.interior;
}
function stashWeightOf(def2, c) {
  if (def2.stashWeight <= 0) return 0;
  return def2.stashWeight + (def2.upgrades ?? []).filter((u) => c.upgrades.includes(u.id)).reduce((t, u) => t + u.stashBonus, 0);
}

// ../../../../packages/domain/src/missions/missions.ts
var MISSION_BOARDS = [
  { value: "contact", label: "Contact PNJ" },
  { value: "apartment", label: "Ordinateur d\u2019appartement / maison" },
  { value: "bunker", label: "Ordinateur du bunker" },
  { value: "arcade", label: "Borne de la salle d\u2019arcade" }
];
var BOARD_PROPERTY_TYPES = {
  apartment: ["apartment", "house", "hideout"],
  bunker: ["bunker"],
  arcade: ["arcade"]
};
function boardOfProperty(type) {
  for (const [b, types] of Object.entries(BOARD_PROPERTY_TYPES)) if (types.includes(type)) return b;
  return null;
}
var MISSION_RULES = {
  startDistance: 4,
  joinRadius: 25,
  // membres du crew du meneur à proximité au démarrage
  repeatWindowMs: 2 * 36e5,
  repeatDecay: 0.15,
  minRewardRatio: 0.25
  // la décroissance ne descend pas sous 25 % de la base
};
var fail = (error) => ({ ok: false, error });
var distance2 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
function start2(i) {
  const d = i.def;
  if (!d.enabled) return fail("MISSION_DISABLED");
  if (d.steps.length === 0) return fail("MISSION_EMPTY");
  if (i.leaderBusy) return fail("ALREADY_IN_MISSION");
  if (i.now < i.cooldownUntil) return fail("ON_COOLDOWN");
  if (distance2(i.leaderPos, d.contact) > MISSION_RULES.startDistance) return fail("TOO_FAR");
  const mates = i.crewId === null ? [] : i.nearbyCrewMates.filter((c) => c !== i.leader).slice(0, Math.max(0, d.maxPlayers - 1));
  return {
    ok: true,
    value: {
      runId: i.runId,
      missionId: d.id,
      leader: i.leader,
      participants: [i.leader, ...mates],
      crewId: i.crewId,
      startedAt: i.now,
      step: 0,
      interacting: null,
      carrier: null,
      status: "active"
    }
  };
}
function completeStep(run, def2, by) {
  const s = def2.steps[run.step];
  const carrier = s.carriesGoods ? run.carrier ?? by : run.carrier;
  const step = run.step + 1;
  return { ...run, step, interacting: null, carrier, status: step >= def2.steps.length ? "success" : "active" };
}
function arrive(run, def2, by, pos3) {
  if (run.status !== "active") return fail("NOT_ACTIVE");
  if (!run.participants.includes(by)) return fail("NOT_PARTICIPANT");
  const s = def2.steps[run.step];
  if (s.type !== "goto") return fail("WRONG_STEP");
  if (distance2(pos3, s.position) > s.radius) return fail("TOO_FAR");
  return { ok: true, value: completeStep(run, def2, by) };
}
function interactBegin(run, def2, by, pos3, now) {
  if (run.status !== "active") return fail("NOT_ACTIVE");
  if (!run.participants.includes(by)) return fail("NOT_PARTICIPANT");
  const s = def2.steps[run.step];
  if (s.type !== "interact") return fail("WRONG_STEP");
  if (run.interacting && run.interacting.by !== by) return fail("BUSY");
  if (distance2(pos3, s.position) > s.radius) return fail("TOO_FAR");
  return { ok: true, value: { ...run, interacting: { by, since: now } } };
}
function interactFinish(run, def2, by, pos3, now) {
  if (run.status !== "active") return fail("NOT_ACTIVE");
  const s = def2.steps[run.step];
  if (s.type !== "interact" || !run.interacting || run.interacting.by !== by) return fail("NOT_INTERACTING");
  if (distance2(pos3, s.position) > s.radius) return fail("TOO_FAR");
  if (now - run.interacting.since < s.interactSeconds * 1e3) return fail("TOO_SOON");
  return { ok: true, value: completeStep(run, def2, by) };
}
function eliminateProgress(run, def2, spawned, alive) {
  if (run.status !== "active") return fail("NOT_ACTIVE");
  const s = def2.steps[run.step];
  if (s.type !== "eliminate") return fail("WRONG_STEP");
  if (spawned === 0 || alive > 0) return { ok: true, value: run };
  return { ok: true, value: completeStep(run, def2, run.leader) };
}
var enemyCountOf = (s) => Math.max(1, Math.min(12, Math.floor(s.enemyCount ?? 4)));
function failureReason(run, def2, now, deadCharacters, onlineParticipants) {
  if (run.status !== "active") return null;
  if (now - run.startedAt > def2.timeLimitMinutes * 6e4) return "TIMEOUT";
  if (run.carrier !== null && deadCharacters.includes(run.carrier)) return "GOODS_LOST";
  if (onlineParticipants.length === 0) return "ALL_LEFT";
  return null;
}
function rewardBase(def2, recentCompletions) {
  const ratio = Math.max(MISSION_RULES.minRewardRatio, 1 - MISSION_RULES.repeatDecay * Math.max(0, recentCompletions));
  return Math.floor(def2.reward * ratio);
}
function splitMissionReward(total, crewShare2, hasCrew, participants, leader) {
  if (!Number.isSafeInteger(total) || total < 0 || participants.length === 0) throw new Error("INVALID_SPLIT");
  const crew = hasCrew ? Math.floor(total * Math.min(Math.max(crewShare2, 0), 1)) : 0;
  const pool = total - crew;
  const each = Math.floor(pool / participants.length);
  const players2 = new Map(participants.map((p) => [p, each]));
  players2.set(leader, (players2.get(leader) ?? 0) + (pool - each * participants.length));
  return { crew, players: players2 };
}

// ../../../../packages/domain/src/config/modules.ts
var HEIST_TYPES = [
  { value: "superette", label: "Sup\xE9rette" },
  { value: "liquor", label: "Magasin d\u2019alcool" },
  { value: "binco", label: "Magasin de v\xEAtements" },
  { value: "barber", label: "Barbier" },
  { value: "tattoo", label: "Salon de tatouage" },
  { value: "ammu", label: "Armurerie" },
  { value: "jewelry", label: "Bijouterie" },
  { value: "fleeca", label: "Banque Fleeca" }
];
var MODULES = [
  {
    key: "loadingScreen",
    page: 1,
    category: "media",
    icon: "loader",
    public: true,
    label: "\xC9cran de chargement",
    description: "Fonds, astuces et couleur de l\u2019\xE9cran affich\xE9 pendant la connexion (fw-loadscreen).",
    fields: {
      accent: { type: "color", label: "Couleur d\u2019accent", default: "#FF3D6E" },
      backgrounds: { type: "urlList", label: "Images de fond (diaporama)", help: "URL https:// (CDN). Vide : fond anim\xE9 par d\xE9faut.", maxItems: 12, default: [] },
      slideSeconds: { type: "int", label: "Dur\xE9e par image", min: 3, max: 60, default: 8, unit: "s" },
      tagline: { type: "text", label: "Accroche (vide = identity.json)", max: 120, default: "" },
      tips: { type: "textList", label: "Astuces", help: "Ne citer que des r\xE8gles d\xE9j\xE0 en jeu.", maxItems: 20, maxLength: 160, default: [] },
      showSteps: { type: "bool", label: "Afficher les \xE9tapes de chargement", default: true }
    }
  },
  {
    key: "discord",
    page: 2,
    category: "system",
    icon: "discord",
    public: false,
    label: "Discord",
    description: "Serveur Discord li\xE9 : les r\xF4les des membres donnent leurs acc\xE8s staff (voir Permissions). Le jeton du bot reste dans secrets.cfg.",
    fields: {
      enabled: { type: "bool", label: "Synchroniser les r\xF4les Discord", default: false },
      guildId: { type: "snowflake", label: "Identifiant du serveur Discord (guild)", default: "" },
      requireMember: { type: "bool", label: "Refuser la connexion aux non-membres du Discord", help: "Attention : D-020 pr\xE9voit un acc\xE8s public sans whitelist.", default: false },
      refreshMinutes: { type: "int", label: "Rafra\xEEchissement des r\xF4les", min: 5, max: 1440, default: 30, unit: "min" }
    }
  },
  {
    key: "gameplay",
    page: 3,
    category: "gameplay",
    icon: "gamepad",
    public: false,
    label: "Variables de jeu",
    description: "Valeurs utilis\xE9es par le serveur. Les changements s\u2019appliquent imm\xE9diatement aux nouvelles op\xE9rations.",
    fields: {
      startingCash: { type: "int", label: "Argent liquide de d\xE9part", min: 0, max: 1e5, default: 500, unit: "$" },
      startingBank: { type: "int", label: "Banque de d\xE9part", min: 0, max: 1e6, default: 5e3, unit: "$" },
      giveCashMaxDistance: { type: "number", label: "Distance max. pour donner du liquide", min: 1, max: 10, step: 0.5, default: 3, unit: "m" },
      crewCreationCost: { type: "int", label: "Co\xFBt de cr\xE9ation d\u2019un crew", min: 0, max: 1e7, default: 25e3, unit: "$" },
      arrivalCinematic: { type: "bool", label: "Cin\xE9matique d\u2019arriv\xE9e", default: true },
      needsEnabled: { type: "bool", label: "Faim et soif", default: true },
      hungerPerMinute: { type: "number", label: "Perte de faim par minute", min: 0, max: 10, step: 0.05, default: 0.35, unit: "%" },
      thirstPerMinute: { type: "number", label: "Perte de soif par minute", min: 0, max: 10, step: 0.05, default: 0.5, unit: "%" },
      needsDamage: { type: "int", label: "D\xE9g\xE2ts par minute \xE0 0 % (faim ou soif)", min: 0, max: 50, default: 5, unit: "PV" }
    }
  },
  {
    key: "robberies",
    page: 4,
    category: "illegal",
    icon: "mask",
    public: true,
    label: "Braquages",
    description: "Lieux braquables (sup\xE9rettes, bijouteries\u2026) : PNJ, caisses, coffre, butin, recharge. Le d\xE9roul\xE9 en jeu arrive avec le moteur de missions (Phase 4).",
    fields: {
      sites: {
        type: "list",
        label: "Lieux",
        maxItems: 200,
        itemLabel: "braquage",
        titleField: "label",
        fields: {
          id: { type: "text", label: "Identifiant", help: "minuscules, chiffres, tirets", min: 3, max: 40, default: "nouveau-braquage" },
          label: { type: "text", label: "Nom", min: 2, max: 60, default: "Nouveau braquage" },
          type: { type: "select", label: "Type", options: HEIST_TYPES, default: "superette" },
          enabled: { type: "bool", label: "Actif", default: false },
          clerkModel: { type: "text", label: "Mod\xE8le du PNJ", min: 0, max: 40, default: "mp_m_shopkeep_01" },
          clerk: { type: "position", label: "Position du PNJ (caissier)", heading: true },
          registers: { type: "positionList", label: "Caisses", maxItems: 8 },
          safe: { type: "position", label: "Coffre", optional: true },
          rewardMin: { type: "int", label: "Butin minimum", min: 0, max: 1e6, default: 800, unit: "$" },
          rewardMax: { type: "int", label: "Butin maximum", min: 0, max: 1e6, default: 2500, unit: "$" },
          durationSeconds: { type: "int", label: "Dur\xE9e du vol", min: 5, max: 600, default: 45, unit: "s" },
          cooldownMinutes: { type: "int", label: "Recharge du lieu", min: 1, max: 1440, default: 45, unit: "min" },
          wantedLevel: { type: "int", label: "Niveau de recherche d\xE9clench\xE9", min: 0, max: 5, default: 2, unit: "\u2605" },
          minPlayers: { type: "int", label: "Joueurs minimum sur place", min: 1, max: 8, default: 1 }
        }
      }
    }
  }
];
MODULES.push({
  key: "missions",
  page: 5,
  category: "gameplay",
  icon: "route",
  public: true,
  label: "Missions",
  description: "Missions de contact : PNJ de d\xE9part, \xE9tapes (se rendre \xE0 un point, rester sur place pour ramasser / livrer), r\xE9compense, part crew, d\xE9lai, recharge.",
  fields: {
    list: {
      type: "list",
      label: "Missions",
      maxItems: 100,
      itemLabel: "mission",
      feminine: true,
      titleField: "label",
      fields: {
        id: { type: "text", label: "Identifiant", help: "minuscules, chiffres, tirets", min: 3, max: 40, default: "nouvelle-mission" },
        label: { type: "text", label: "Nom", min: 2, max: 60, default: "Nouvelle mission" },
        description: { type: "text", label: "Briefing", max: 300, default: "", multiline: true },
        enabled: { type: "bool", label: "Active", default: false },
        contactModel: { type: "text", label: "Mod\xE8le du contact", min: 0, max: 40, default: "a_m_m_business_01" },
        contact: { type: "position", label: "Position du contact", heading: true },
        instanced: { type: "bool", label: "Instance priv\xE9e (participants isol\xE9s des autres joueurs)", default: false },
        board: { type: "select", label: "Lancement", help: "Contact PNJ ou ordinateur d\u2019un bien (appartement / maison / planque, bunker, salle d\u2019arcade).", options: MISSION_BOARDS, default: "contact" },
        heistOnly: { type: "bool", label: "Braquage uniquement (lanc\xE9e depuis le tableau d\u2019une planque, pas de contact)", default: false },
        maxPlayers: { type: "int", label: "Joueurs max. (meneur + crew)", min: 1, max: 8, default: 4 },
        timeLimitMinutes: { type: "int", label: "Temps limite", min: 1, max: 120, default: 20, unit: "min" },
        reward: { type: "int", label: "R\xE9compense de base", min: 0, max: 1e6, default: 8e3, unit: "$" },
        crewShare: { type: "number", label: "Part vers\xE9e au crew", min: 0, max: 1, step: 0.05, default: 0.4 },
        cooldownMinutes: { type: "int", label: "Recharge (par meneur)", min: 0, max: 1440, default: 15, unit: "min" },
        steps: {
          type: "list",
          label: "\xC9tapes",
          maxItems: 20,
          itemLabel: "\xE9tape",
          feminine: true,
          titleField: "label",
          fields: {
            type: { type: "select", label: "Type", options: [{ value: "goto", label: "Se rendre \xE0 un point" }, { value: "interact", label: "Rester sur place (ramasser, livrer\u2026)" }, { value: "eliminate", label: "\xC9liminer des PNJ hostiles" }], default: "goto" },
            label: { type: "text", label: "Objectif affich\xE9", min: 2, max: 80, default: "Rendez-vous au point" },
            position: { type: "position", label: "Position" },
            radius: { type: "number", label: "Rayon", min: 1, max: 50, step: 0.5, default: 5, unit: "m" },
            interactSeconds: { type: "int", label: "Dur\xE9e sur place", min: 0, max: 300, default: 10, unit: "s" },
            carriesGoods: { type: "bool", label: "Le joueur transporte ensuite la marchandise (perdue \xE0 sa mort)", default: false },
            wantedLevel: { type: "int", label: "Niveau de recherche d\xE9clench\xE9", min: 0, max: 5, default: 0, unit: "\u2605" },
            enemyCount: { type: "int", label: "\xC9liminer : nombre d\u2019ennemis", min: 1, max: 12, default: 4 },
            enemyModel: { type: "text", label: "\xC9liminer : mod\xE8le des ennemis", min: 0, max: 40, default: "g_m_y_mexgoon_01" },
            enemyWeapon: { type: "text", label: "\xC9liminer : arme des ennemis", min: 0, max: 40, default: "WEAPON_PISTOL" },
            enemyArmour: { type: "int", label: "\xC9liminer : gilet", min: 0, max: 100, default: 0 },
            enemyAccuracy: { type: "int", label: "\xC9liminer : pr\xE9cision", min: 0, max: 100, default: 30, unit: "%" }
          }
        }
      }
    }
  }
});
var lvl = (n, label2, unit2, min, max, def2) => ({ type: "int", label: `${label2} \u2014 ${n} \u2605`, min, max, default: def2, unit: unit2 });
MODULES.push({
  key: "police",
  page: 6,
  category: "gameplay",
  icon: "police",
  public: false,
  label: "Police",
  description: "Directeur de police PNJ : agents par niveau, budget global d\u2019agents, distance de rep\xE9rage, d\xE9lai pour semer la police.",
  fields: {
    enabled: { type: "bool", label: "Police PNJ active", default: true },
    sightRadius: { type: "int", label: "Distance de rep\xE9rage", min: 20, max: 200, default: 70, unit: "m" },
    globalBudget: { type: "int", label: "Budget global d\u2019agents (tout le serveur)", min: 10, max: 200, default: 120 },
    clearOnDeath: { type: "bool", label: "Effacer la recherche \xE0 la mort (en attendant les arrestations)", default: true },
    units1: lvl(1, "Agents", "", 0, 40, 4),
    units2: lvl(2, "Agents", "", 0, 40, 8),
    units3: lvl(3, "Agents", "", 0, 40, 12),
    units4: lvl(4, "Agents", "", 0, 40, 18),
    units5: lvl(5, "Agents", "", 0, 40, 24),
    escape1: lvl(1, "D\xE9lai pour semer", "s", 5, 900, 20),
    escape2: lvl(2, "D\xE9lai pour semer", "s", 5, 900, 35),
    escape3: lvl(3, "D\xE9lai pour semer", "s", 5, 900, 55),
    escape4: lvl(4, "D\xE9lai pour semer", "s", 5, 900, 80),
    escape5: lvl(5, "D\xE9lai pour semer", "s", 5, 900, 110)
  }
});
var VEHICLE_CATEGORIES = [
  { value: "compact", label: "Compactes" },
  { value: "sedan", label: "Berlines" },
  { value: "sport", label: "Sportives" },
  { value: "suv", label: "SUV" },
  { value: "moto", label: "Motos" },
  { value: "utility", label: "Utilitaires" }
];
var car = (id2, label2, price2, category) => ({ id: id2, label: label2, price: price2, category, enabled: true });
MODULES.push({
  key: "vehicles",
  page: 7,
  category: "gameplay",
  icon: "car",
  public: true,
  label: "V\xE9hicules",
  description: "Concession (achat personnel ou sur la banque du crew), garages (sortie / rangement) et catalogue avec les prix.",
  fields: {
    dealer: { type: "position", label: "Concession (point d\u2019achat)", heading: true, optional: true },
    garages: {
      type: "list",
      label: "Garages",
      maxItems: 50,
      itemLabel: "garage",
      titleField: "label",
      default: [
        { id: "legion", label: "Garage Legion Square", access: { x: 215.82, y: -809.98, z: 30.73 }, spawn: { x: 227.7, y: -800.3, z: 30.6, w: 157 }, radius: 6 },
        { id: "sandy", label: "Garage Sandy Shores", access: { x: 1737.6, y: 3710.2, z: 34.1 }, spawn: { x: 1722.7, y: 3713.9, z: 34.2, w: 20 }, radius: 6 }
      ],
      fields: {
        id: { type: "text", label: "Identifiant", min: 2, max: 30, default: "garage" },
        label: { type: "text", label: "Nom", min: 2, max: 50, default: "Nouveau garage" },
        access: { type: "position", label: "Point d\u2019acc\xE8s (\xE0 pied)" },
        spawn: { type: "position", label: "Point de sortie du v\xE9hicule", heading: true },
        radius: { type: "number", label: "Rayon d\u2019acc\xE8s", min: 2, max: 20, step: 0.5, default: 6, unit: "m" }
      }
    },
    catalogue: {
      type: "list",
      label: "Catalogue",
      maxItems: 300,
      itemLabel: "mod\xE8le",
      titleField: "label",
      default: [
        car("blista", "Blista", 16e3, "compact"),
        car("issi2", "Issi", 18e3, "compact"),
        car("asea", "Asea", 14e3, "sedan"),
        car("tailgater", "Tailgater", 55e3, "sedan"),
        car("buffalo", "Buffalo", 35e3, "sport"),
        car("sultan", "Sultan", 45e3, "sport"),
        car("baller", "Baller", 9e4, "suv"),
        car("bati", "Bati 801", 15e3, "moto"),
        car("sanchez", "Sanchez", 8e3, "moto"),
        car("speedo", "Speedo", 3e4, "utility")
      ],
      fields: {
        id: { type: "text", label: "Mod\xE8le (nom de spawn)", help: "ex. sultan, buffalo", min: 2, max: 30, default: "blista" },
        label: { type: "text", label: "Nom affich\xE9", min: 2, max: 50, default: "Nouveau v\xE9hicule" },
        price: { type: "int", label: "Prix", min: 0, max: 5e7, default: 2e4, unit: "$" },
        category: { type: "select", label: "Cat\xE9gorie", options: VEHICLE_CATEGORIES, default: "compact" },
        enabled: { type: "bool", label: "En vente", default: true }
      }
    }
  }
});
var shop = (id2, label2, x, y, z) => ({ id: id2, label: label2, position: { x, y, z }, radius: 4 });
var price = (label2, d) => ({ type: "int", label: label2, min: 0, max: 1e5, default: d, unit: "$" });
MODULES.push({
  key: "clothes",
  page: 8,
  category: "gameplay",
  icon: "shirt",
  public: true,
  label: "V\xEAtements",
  description: "Magasins de v\xEAtements et prix par cat\xE9gorie. Chaque achat cr\xE9e un item v\xEAtement (inventaire \u2192 V\xEAtements) que l\u2019on porte ou retire.",
  fields: {
    shops: {
      type: "list",
      label: "Magasins",
      maxItems: 40,
      itemLabel: "magasin",
      titleField: "label",
      default: [
        shop("binco_textile", "Binco \u2014 Textile City", 72.3, -1399.1, 29.4),
        shop("binco_vespucci", "Binco \u2014 Vespucci", -822.4, -1073.7, 11.3),
        shop("suburban_hawick", "Suburban \u2014 Hawick", 125.8, -223.8, 54.6),
        shop("ponsonbys_rockford", "Ponsonbys \u2014 Rockford", -164.6, -302, 39.7),
        shop("discount_sandy", "Discount Store \u2014 Sandy Shores", 1196.6, 2710.1, 38.2),
        shop("discount_paleto", "Discount Store \u2014 Paleto Bay", 4.9, 6512.3, 31.9)
      ],
      fields: {
        id: { type: "text", label: "Identifiant", min: 2, max: 30, default: "magasin" },
        label: { type: "text", label: "Nom", min: 2, max: 50, default: "Nouveau magasin" },
        position: { type: "position", label: "Point d\u2019acc\xE8s" },
        radius: { type: "number", label: "Rayon", min: 1, max: 15, step: 0.5, default: 4, unit: "m" }
      }
    },
    priceTorso2: price("Prix \u2014 haut", 60),
    priceUndershirt: price("Prix \u2014 sous-haut", 30),
    priceTorso: price("Prix \u2014 bras", 10),
    pricePants: price("Prix \u2014 bas", 50),
    priceShoes: price("Prix \u2014 chaussures", 45),
    priceBag: price("Prix \u2014 sac", 80),
    priceAccessory: price("Prix \u2014 cou", 25),
    priceMask: price("Prix \u2014 masque", 40),
    priceHat: price("Prix \u2014 chapeau", 30),
    priceGlasses: price("Prix \u2014 lunettes", 35),
    priceOutfit: price("Prix \u2014 enregistrer la tenue", 100)
  }
});
var WEATHERS = [
  { value: "EXTRASUNNY", label: "Grand soleil" },
  { value: "CLEAR", label: "D\xE9gag\xE9" },
  { value: "CLOUDS", label: "Nuageux" },
  { value: "OVERCAST", label: "Couvert" },
  { value: "SMOG", label: "Brume de pollution" },
  { value: "FOGGY", label: "Brouillard" },
  { value: "RAIN", label: "Pluie" },
  { value: "THUNDER", label: "Orage" },
  { value: "CLEARING", label: "\xC9claircies" },
  { value: "SNOW", label: "Neige" },
  { value: "BLIZZARD", label: "Blizzard" },
  { value: "SNOWLIGHT", label: "Neige l\xE9g\xE8re" },
  { value: "XMAS", label: "No\xEBl" },
  { value: "HALLOWEEN", label: "Halloween" }
];
MODULES.push({
  key: "world",
  page: 9,
  category: "system",
  icon: "sun",
  public: true,
  label: "M\xE9t\xE9o et heure",
  description: "M\xE9t\xE9o et heure identiques pour tous les joueurs. L\u2019heure avance avec le temps r\xE9el (1 min r\xE9elle = 2 min en jeu par d\xE9faut) sauf si elle est fig\xE9e.",
  fields: {
    weather: { type: "select", label: "M\xE9t\xE9o", options: WEATHERS, default: "EXTRASUNNY" },
    hour: { type: "int", label: "Heure de r\xE9f\xE9rence", min: 0, max: 23, default: 12, unit: "h" },
    minute: { type: "int", label: "Minute de r\xE9f\xE9rence", min: 0, max: 59, default: 0, unit: "min" },
    freezeTime: { type: "bool", label: "Figer l\u2019heure", default: false },
    minutesPerRealMinute: { type: "int", label: "Vitesse du temps (minutes de jeu par minute r\xE9elle)", min: 1, max: 60, default: 2 },
    blackout: { type: "bool", label: "Black-out (coupure de courant)", default: false }
  }
});
var hospital = (id2, label2, x, y, z, w) => ({ id: id2, label: label2, position: { x, y, z, w } });
MODULES.push({
  key: "medical",
  page: 16,
  category: "gameplay",
  icon: "heart",
  public: true,
  label: "Mort et h\xF4pital",
  description: "D\xE9lai avant r\xE9apparition, frais m\xE9dicaux (base + % du liquide port\xE9, plafonn\xE9s), h\xF4pitaux de r\xE9apparition, protection \xE0 la r\xE9apparition.",
  fields: {
    respawnSeconds: { type: "int", label: "D\xE9lai avant de pouvoir r\xE9appara\xEEtre", min: 5, max: 900, default: 60, unit: "s" },
    feeBase: { type: "int", label: "Frais m\xE9dicaux de base", min: 0, max: 1e5, default: 500, unit: "$" },
    feeCashPercent: { type: "number", label: "Part du liquide port\xE9 ajout\xE9e aux frais", min: 0, max: 100, step: 1, default: 10, unit: "%" },
    feeCap: { type: "int", label: "Plafond des frais m\xE9dicaux", min: 0, max: 1e6, default: 5e3, unit: "$" },
    protectionSeconds: { type: "int", label: "Protection \xE0 la r\xE9apparition (invuln\xE9rable, sans arme)", min: 0, max: 60, default: 10, unit: "s" },
    hospitals: {
      type: "list",
      label: "H\xF4pitaux (r\xE9apparition au plus proche)",
      maxItems: 20,
      itemLabel: "h\xF4pital",
      titleField: "label",
      default: [
        hospital("pillbox", "Pillbox Hill", 298.6, -584.5, 43.3, 70),
        hospital("zonah", "Mount Zonah", -449.7, -340.8, 34.5, 80),
        hospital("central", "Central Los Santos", 340.2, -1396.1, 32.5, 50),
        hospital("sandy", "Sandy Shores", 1839.4, 3672.9, 34.3, 210),
        hospital("paleto", "Paleto Bay", -247.3, 6331.2, 32.4, 225)
      ],
      fields: {
        id: { type: "text", label: "Identifiant", min: 2, max: 30, default: "hopital" },
        label: { type: "text", label: "Nom", min: 2, max: 50, default: "Nouvel h\xF4pital" },
        position: { type: "position", label: "Point de r\xE9apparition", heading: true }
      }
    }
  }
});
MODULES.push({
  key: "prison",
  page: 17,
  category: "gameplay",
  icon: "lock",
  public: true,
  label: "Arrestation et prison",
  description: "Peine selon les \xE9toiles (compt\xE9e en ligne seulement), amende, p\xE9rim\xE8tre de la prison, travail (r\xE9duction de peine), \xE9vasion (r\xE9ussite : 3 \xE9toiles ; \xE9chec : +50 % de peine).",
  fields: {
    enabled: { type: "bool", label: "Arrestations par la police PNJ", default: true },
    minMinutes: { type: "int", label: "Peine \xE0 1 \xE9toile", min: 1, max: 60, default: 3, unit: "min" },
    maxMinutes: { type: "int", label: "Peine \xE0 5 \xE9toiles", min: 1, max: 120, default: 12, unit: "min" },
    finePerStar: { type: "int", label: "Amende par \xE9toile", min: 0, max: 1e5, default: 1e3, unit: "$" },
    inside: { type: "position", label: "Arriv\xE9e en cellule (cour)", heading: true, optional: true, help: "Vide : Bolingbroke par d\xE9faut." },
    release: { type: "position", label: "Point de lib\xE9ration", heading: true, optional: true, help: "Vide : Bolingbroke par d\xE9faut." },
    center: { type: "position", label: "Centre du p\xE9rim\xE8tre", optional: true, help: "Vide : Bolingbroke par d\xE9faut." },
    radius: { type: "number", label: "Rayon du p\xE9rim\xE8tre", min: 30, max: 400, step: 5, default: 170, unit: "m" },
    workPoints: { type: "positionList", label: "Postes de travail", help: "Vide : trois postes par d\xE9faut dans la cour.", maxItems: 12 },
    workPay: { type: "int", label: "Paie par t\xE2che", min: 0, max: 1e3, default: 15, unit: "$" },
    workReduceSeconds: { type: "int", label: "R\xE9duction de peine par t\xE2che", min: 0, max: 120, default: 15, unit: "s" },
    workSeconds: { type: "int", label: "Dur\xE9e d\u2019une t\xE2che", min: 3, max: 60, default: 8, unit: "s" },
    escapePoint: { type: "position", label: "Point d\u2019\xE9vasion (br\xE8che)", optional: true, help: "Vide : mur sud-est de Bolingbroke." },
    escapeHoldSeconds: { type: "int", label: "Dur\xE9e pour forcer la br\xE8che", min: 5, max: 300, default: 45, unit: "s" },
    escapeWindowMinutes: { type: "int", label: "D\xE9lai pour sortir du p\xE9rim\xE8tre apr\xE8s la br\xE8che", min: 1, max: 30, default: 4, unit: "min" }
  }
});
var LOW = { x: 265.94, y: -1007.18, z: -101.01, w: 0 };
var MID = { x: 346.55, y: -1012.85, z: -99.2, w: 357 };
var HIGH = { x: -786.87, y: 315.76, z: 217.64, w: 0 };
var BUNKER = { x: 899.55, y: -3246.04, z: -98.04, w: 90 };
var METH = { x: 996.92, y: -3200.7, z: -36.39, w: 270 };
var COKE = { x: 1088.68, y: -3187.68, z: -38.99, w: 180 };
var WEED = { x: 1066.01, y: -3183.38, z: -39.16, w: 90 };
var ARCADE = { x: 2732, y: -385, z: -48.99, w: 180 };
var st = (id2, label2, price2, interior) => ({ id: id2, label: label2, price: price2, interior });
var up = (id2, label2, price2, stashBonus) => ({ id: id2, label: label2, price: price2, stashBonus });
var STYLES = {
  low: [st("standard", "Standard", 0, null), st("equipe", "R\xE9nov\xE9", 45e3, MID), st("luxe", "Haut de gamme", 22e4, HIGH)],
  mid: [st("standard", "Standard", 0, null), st("luxe", "Haut de gamme", 16e4, HIGH)],
  high: [st("moderne", "Moderne", 0, null), st("epure", "\xC9pur\xE9", 35e3, null), st("prestige", "Prestige", 9e4, null)],
  none: []
};
var UPGRADES = {
  home: [up("coffre-plus", "Coffre agrandi (+100 kg)", 25e3, 100), up("coffre-max", "Chambre forte (+250 kg)", 85e3, 250)],
  heavy: [up("stockage-plus", "Stockage \xE9tendu (+250 kg)", 12e4, 250), up("stockage-max", "Entrep\xF4t s\xE9curis\xE9 (+500 kg)", 3e5, 500)]
};
var prop = (id2, label2, type, price2, entrance, interior, stashWeight, crewAllowed = true, styles = "none") => ({
  id: id2,
  label: label2,
  type,
  price: price2,
  entrance,
  interior,
  exit: null,
  stashWeight,
  crewAllowed,
  minLevel: type === "bunker" || type === "lab" ? 10 : 0,
  maxPerOwner: 1,
  enabled: true,
  styles: STYLES[styles],
  upgrades: type === "bunker" || type === "lab" ? UPGRADES.heavy : UPGRADES.home
});
MODULES.push({
  key: "properties",
  page: 18,
  category: "gameplay",
  icon: "house",
  public: true,
  label: "Propri\xE9t\xE9s",
  description: "Maisons, appartements, planques (tableau des gros braquages), bunkers, laboratoires. Chaque acheteur a son propre exemplaire et son int\xE9rieur instanci\xE9. Achat personnel ou sur la banque du crew.",
  fields: {
    resalePercent: { type: "int", label: "Revente : part du prix rendue", min: 0, max: 100, default: 50, unit: "%" },
    maxPerOwner: { type: "int", label: "Biens maximum par joueur ou crew", min: 1, max: 50, default: 6 },
    list: {
      type: "list",
      label: "Biens",
      maxItems: 200,
      itemLabel: "bien",
      titleField: "label",
      default: [
        prop("apt-alta", "Appartement \u2014 Alta Street", "apartment", 95e3, { x: -269.9, y: -955.9, z: 31.2 }, MID, 100, false, "mid"),
        prop("apt-eclipse", "Appartement \u2014 Eclipse Towers", "apartment", 48e4, { x: -773.9, y: 312, z: 85.7 }, HIGH, 150, false, "high"),
        prop("house-mirror", "Maison \u2014 Mirror Park", "house", 26e4, { x: 1323.4, y: -583.1, z: 73.2 }, MID, 150, false, "mid"),
        prop("house-vinewood", "Villa \u2014 Vinewood Hills", "house", 75e4, { x: 346.4, y: 440.6, z: 147.7 }, HIGH, 250, false, "high"),
        prop("hideout-grove", "Planque \u2014 Grove Street", "hideout", 18e4, { x: 126.2, y: -1928.8, z: 21.4 }, LOW, 200, true, "low"),
        prop("hideout-delperro", "Planque \u2014 Del Perro Heights", "hideout", 62e4, { x: -1447.3, y: -537.7, z: 34.7 }, HIGH, 250, true, "high"),
        prop("bunker-senora", "Bunker \u2014 Grand Senora", "bunker", 115e4, { x: 1572, y: 2224.6, z: 78.3 }, BUNKER, 500),
        prop("bunker-paleto", "Bunker \u2014 For\xEAt de Paleto", "bunker", 14e5, { x: -386.8, y: 4340.6, z: 56.1 }, BUNKER, 500),
        prop("lab-meth-elysian", "Labo de m\xE9thamph\xE9tamine \u2014 Elysian Island", "lab", 82e4, { x: 860.9, y: -2361.5, z: 30.3 }, METH, 300),
        prop("lab-coke-paleto", "Labo de coca\xEFne \u2014 Paleto Bay", "lab", 975e3, { x: 52.6, y: 6338.4, z: 31.4 }, COKE, 300),
        prop("arcade-lamesa", "Salle d\u2019arcade \u2014 La Mesa", "arcade", 845e3, { x: 758.9, y: -816, z: 26.3 }, ARCADE, 150, true),
        prop("arcade-paleto", "Salle d\u2019arcade \u2014 Paleto Bay", "arcade", 72e4, { x: -247, y: 6212, z: 31.9 }, ARCADE, 150, true),
        prop("lab-weed-vinewood", "Ferme de cannabis \u2014 Vinewood", "lab", 69e4, { x: 102.1, y: 175.4, z: 104.6 }, WEED, 300)
      ],
      fields: {
        id: { type: "text", label: "Identifiant", help: "minuscules, chiffres, tirets \u2014 ne pas changer apr\xE8s des ventes", min: 3, max: 64, default: "nouveau-bien" },
        label: { type: "text", label: "Nom", min: 2, max: 60, default: "Nouveau bien" },
        type: { type: "select", label: "Type", options: PROPERTY_TYPES, default: "apartment" },
        price: { type: "int", label: "Prix", min: 0, max: 5e7, default: 1e5, unit: "$" },
        entrance: { type: "position", label: "Porte (ext\xE9rieur)" },
        interior: { type: "position", label: "Arriv\xE9e \xE0 l\u2019int\xE9rieur", heading: true },
        exit: { type: "position", label: "Porte int\xE9rieure (vide = arriv\xE9e)", optional: true },
        stashWeight: { type: "int", label: "Coffre", min: 0, max: 2e3, default: 100, unit: "kg" },
        crewAllowed: { type: "bool", label: "Achetable par un crew", default: true },
        minLevel: { type: "int", label: "Niveau du joueur requis", min: 0, max: 500, default: 0 },
        maxPerOwner: { type: "int", label: "Exemplaires par propri\xE9taire", min: 1, max: 1, default: 1 },
        enabled: { type: "bool", label: "En vente", default: true },
        styles: {
          type: "list",
          label: "Styles d\u2019int\xE9rieur (le premier est inclus dans le prix)",
          maxItems: 8,
          itemLabel: "style",
          titleField: "label",
          fields: {
            id: { type: "text", label: "Identifiant", min: 2, max: 30, default: "style" },
            label: { type: "text", label: "Nom", min: 2, max: 40, default: "Nouveau style" },
            price: { type: "int", label: "Suppl\xE9ment", min: 0, max: 5e7, default: 0, unit: "$" },
            interior: { type: "position", label: "Int\xE9rieur (vide = int\xE9rieur du bien)", heading: true, optional: true }
          }
        },
        upgrades: {
          type: "list",
          label: "Am\xE9liorations",
          maxItems: 8,
          itemLabel: "am\xE9lioration",
          feminine: true,
          titleField: "label",
          fields: {
            id: { type: "text", label: "Identifiant", min: 2, max: 30, default: "amelioration" },
            label: { type: "text", label: "Nom", min: 2, max: 50, default: "Nouvelle am\xE9lioration" },
            price: { type: "int", label: "Prix", min: 0, max: 5e7, default: 1e4, unit: "$" },
            stashBonus: { type: "int", label: "Coffre en plus", min: 0, max: 5e3, default: 0, unit: "kg" }
          }
        }
      }
    }
  }
});
MODULES.push({
  key: "heists",
  page: 19,
  category: "illegal",
  icon: "vault",
  public: true,
  label: "Gros braquages",
  description: "Braquages en plusieurs temps : missions de pr\xE9paration puis finale (missions du module Missions marqu\xE9es \xAB braquage uniquement \xBB). Lancement depuis le tableau d\u2019une planque poss\xE9d\xE9e.",
  fields: {
    list: {
      type: "list",
      label: "Braquages",
      maxItems: 30,
      itemLabel: "braquage",
      titleField: "label",
      default: [
        {
          id: "depot-paleto",
          label: "Le casse du d\xE9p\xF4t de Paleto",
          description: "Un fourgon, du mat\xE9riel de per\xE7age, un rep\xE9rage : puis le d\xE9p\xF4t de Paleto Bay.",
          preps: ["heist-paleto-fourgon", "heist-paleto-perceuse", "heist-paleto-reperage"],
          finale: "heist-paleto-finale",
          minPlayers: 2,
          minLevel: 5,
          cooldownMinutes: 120,
          enabled: true
        },
        {
          id: "grand-coffre",
          label: "Le grand coffre de Vinewood",
          description: "Badges, explosifs, v\xE9hicules de fuite : la chambre forte du centre de Vinewood.",
          preps: ["heist-coffre-badges", "heist-coffre-explosifs", "heist-coffre-fuite"],
          finale: "heist-coffre-finale",
          minPlayers: 3,
          minLevel: 12,
          cooldownMinutes: 240,
          enabled: true
        }
      ],
      fields: {
        id: { type: "text", label: "Identifiant", min: 3, max: 40, default: "nouveau-braquage" },
        label: { type: "text", label: "Nom", min: 2, max: 60, default: "Nouveau braquage" },
        description: { type: "text", label: "Pr\xE9sentation", max: 300, default: "", multiline: true },
        preps: { type: "textList", label: "Pr\xE9parations (identifiants de missions, dans l\u2019ordre)", maxItems: 10, maxLength: 40, default: [] },
        finale: { type: "text", label: "Finale (identifiant de mission)", min: 3, max: 40, default: "finale" },
        minPlayers: { type: "int", label: "Joueurs minimum pour la finale", min: 1, max: 8, default: 2 },
        minLevel: { type: "int", label: "Niveau du meneur requis", min: 0, max: 500, default: 0 },
        cooldownMinutes: { type: "int", label: "Recharge apr\xE8s la finale", min: 0, max: 10080, default: 120, unit: "min" },
        enabled: { type: "bool", label: "Actif", default: true }
      }
    }
  }
});
MODULES.push({
  key: "progression",
  page: 20,
  category: "gameplay",
  icon: "trophy",
  public: true,
  label: "Progression",
  description: "XP gagn\xE9e (missions, gros braquages, braquages de magasins), courbes de niveau des joueurs et des crews, prime vers\xE9e au crew \xE0 chaque niveau.",
  fields: {
    enabled: { type: "bool", label: "Progression active", default: true },
    xpMission: { type: "int", label: "XP par mission r\xE9ussie", min: 0, max: 1e5, default: 100 },
    xpPerThousand: { type: "int", label: "XP en plus par tranche de 1 000 $ de r\xE9compense", min: 0, max: 1e4, default: 10 },
    xpHeistPrep: { type: "int", label: "Bonus XP : pr\xE9paration de braquage", min: 0, max: 1e5, default: 250 },
    xpHeistFinale: { type: "int", label: "Bonus XP : finale de braquage", min: 0, max: 1e6, default: 1500 },
    xpRobbery: { type: "int", label: "XP par braquage de magasin termin\xE9", min: 0, max: 1e5, default: 120 },
    crewSharePercent: { type: "int", label: "Part de l\u2019XP d\u2019un membre revers\xE9e au crew", min: 0, max: 100, default: 50, unit: "%" },
    playerBase: { type: "int", label: "Joueur : XP du niveau 1 \u2192 2", min: 10, max: 1e6, default: 1e3 },
    playerGrowth: { type: "number", label: "Joueur : croissance par niveau", min: 1, max: 3, step: 0.05, default: 1.2 },
    playerMaxLevel: { type: "int", label: "Joueur : niveau maximum", min: 2, max: 500, default: 100 },
    crewBase: { type: "int", label: "Crew : XP du niveau 1 \u2192 2", min: 10, max: 1e7, default: 5e3 },
    crewGrowth: { type: "number", label: "Crew : croissance par niveau", min: 1, max: 3, step: 0.05, default: 1.3 },
    crewMaxLevel: { type: "int", label: "Crew : niveau maximum", min: 2, max: 500, default: 50 },
    crewLevelReward: { type: "int", label: "Prime \xE0 la banque du crew par niveau (\xD7 niveau atteint)", min: 0, max: 1e7, default: 1e4, unit: "$" }
  }
});
var CONFIG_MODULES = MODULES;
function moduleByKey(key) {
  return CONFIG_MODULES.find((m) => m.key === key);
}
function moduleDefaults(m) {
  return defaults(m.fields);
}
function validateModule(m, value) {
  const r = validateObject(m.fields, value, m.key);
  if (!r.ok) return r;
  const v = r.value;
  if (m.key === "robberies") {
    for (const s of v.sites) {
      if (!/^[a-z0-9-]{3,40}$/.test(String(s.id))) return { ok: false, error: `robberies.${s.id}: identifiant (a-z, 0-9, -)` };
      if (s.rewardMin > s.rewardMax) return { ok: false, error: `robberies.${s.id}: butin min > max` };
      if (s.enabled && s.registers.length === 0 && !s.safe) return { ok: false, error: `robberies.${s.id}: un lieu actif doit avoir une caisse ou un coffre` };
    }
  }
  if (m.key === "missions") {
    for (const ms of v.list) {
      if (!/^[a-z0-9-]{3,40}$/.test(String(ms.id))) return { ok: false, error: `missions.${ms.id}: identifiant (a-z, 0-9, -)` };
      if (ms.enabled && ms.steps.length === 0) return { ok: false, error: `missions.${ms.id}: une mission active doit avoir au moins une \xE9tape` };
    }
  }
  if (m.key === "vehicles") {
    for (const c of v.catalogue) if (!/^[a-z0-9_]{2,30}$/.test(String(c.id))) return { ok: false, error: `vehicles.catalogue.${c.id}: mod\xE8le (a-z, 0-9, _)` };
    for (const g of v.garages) if (!/^[a-z0-9-]{2,30}$/.test(String(g.id))) return { ok: false, error: `vehicles.garages.${g.id}: identifiant (a-z, 0-9, -)` };
  }
  if (m.key === "discord" && v.enabled && v.guildId === "") return { ok: false, error: "discord.guildId: requis pour activer la synchronisation" };
  return { ok: true, value: v };
}

// src/server/services/config.ts
var log7 = logger("config");
var values = /* @__PURE__ */ new Map();
var listeners = /* @__PURE__ */ new Map();
function get2(key) {
  const v = values.get(key);
  if (v) return v.value;
  const m = moduleByKey(key);
  if (!m) throw new Error(`unknown config ${key}`);
  return moduleDefaults(m);
}
function onChange(key, fn) {
  listeners.set(key, [...listeners.get(key) ?? [], fn]);
  fn(get2(key));
}
function publish2(m, value) {
  if (m.public) GlobalState.set(`fw:cfg:${m.key}`, value, true);
  for (const fn of listeners.get(m.key) ?? []) {
    try {
      fn(value);
    } catch (e) {
      log7.error("listener failed", { key: m.key, err: String(e) });
    }
  }
}
async function loadAll() {
  const rows = await db.query("SELECT config_key, value, version FROM server_config");
  for (const m of CONFIG_MODULES) {
    const row = rows.find((r) => r.config_key === m.key);
    let value = moduleDefaults(m);
    let version = 0;
    if (row) {
      const r = validateModule(m, JSON.parse(row.value));
      if (r.ok) {
        value = r.value;
        version = row.version;
      } else log7.error("stored config invalid, defaults used", { key: m.key, error: r.error });
    }
    values.set(m.key, { value, version });
    publish2(m, value);
  }
}
function canEdit(src, m) {
  if (has(src, "gestion.config") || has(src, `gestion.${m.key}`)) return requirePerm(src, "gestion.view");
  throw new RpcError("NO_PERMISSION");
}
function forStaff(src) {
  requirePerm(src, "gestion.view");
  return CONFIG_MODULES.map((m) => {
    const allowed = has(src, "gestion.config") || has(src, `gestion.${m.key}`);
    const v = values.get(m.key) ?? { value: moduleDefaults(m), version: 0 };
    return { key: m.key, allowed, value: allowed ? v.value : null, version: v.version };
  });
}
async function save(src, key, value, expectedVersion) {
  const m = moduleByKey(key);
  if (!m) throw new RpcError("NOT_FOUND");
  const accountId = canEdit(src, m);
  const r = validateModule(m, value);
  if (!r.ok) throw new RpcError(`INVALID_CONFIG:${r.error}`.slice(0, 200));
  const json2 = JSON.stringify(r.value);
  const next = expectedVersion + 1;
  const updated = expectedVersion === 0 ? await db.update("INSERT IGNORE INTO server_config (config_key, value, version, updated_by) VALUES (?, ?, 1, ?)", [key, json2, accountId]) : await db.update("UPDATE server_config SET value = ?, version = version + 1, updated_by = ?, updated_at = UTC_TIMESTAMP(3) WHERE config_key = ? AND version = ?", [json2, accountId, key, expectedVersion]);
  if (updated === 0) throw new RpcError("CONFLICT");
  await db.insert("INSERT INTO server_config_history (config_key, version, value, updated_by) VALUES (?, ?, ?, ?)", [key, next, json2, accountId]);
  values.set(key, { value: r.value, version: next });
  audit({ actorType: "ADMIN", actorId: accountId, action: "gestion.config.save", targetType: "CONFIG", targetId: key, details: { version: next } });
  publish2(m, r.value);
  return { version: next, value: r.value };
}
async function patchAs(accountId, key, partial) {
  const m = moduleByKey(key);
  if (!m) throw new RpcError("NOT_FOUND");
  const cur = values.get(key);
  const r = validateModule(m, { ...get2(key), ...partial });
  if (!r.ok) throw new RpcError(`INVALID_CONFIG:${r.error}`.slice(0, 200));
  const json2 = JSON.stringify(r.value);
  const version = (cur == null ? void 0 : cur.version) ?? 0;
  const updated = version === 0 ? await db.update("INSERT IGNORE INTO server_config (config_key, value, version, updated_by) VALUES (?, ?, 1, ?)", [key, json2, accountId]) : await db.update("UPDATE server_config SET value = ?, version = version + 1, updated_by = ?, updated_at = UTC_TIMESTAMP(3) WHERE config_key = ? AND version = ?", [json2, accountId, key, version]);
  if (updated === 0) throw new RpcError("CONFLICT");
  await db.insert("INSERT INTO server_config_history (config_key, version, value, updated_by) VALUES (?, ?, ?, ?)", [key, version + 1, json2, accountId]);
  values.set(key, { value: r.value, version: version + 1 });
  audit({ actorType: "ADMIN", actorId: accountId, action: "gestion.config.patch", targetType: "CONFIG", targetId: key, details: { partial } });
  publish2(m, r.value);
  return r.value;
}
async function history4(src, key) {
  const m = moduleByKey(key);
  if (!m) throw new RpcError("NOT_FOUND");
  canEdit(src, m);
  return db.query("SELECT version, updated_by, updated_at FROM server_config_history WHERE config_key = ? ORDER BY version DESC LIMIT 30", [key]);
}
onChange("gameplay", (v) => {
  config.money.startingCash = v.startingCash;
  config.money.startingBank = v.startingBank;
  config.money.giveCashMaxDistance = v.giveCashMaxDistance;
  config.crews.creationCost = v.crewCreationCost;
  GlobalState.set("fw:arrivalCinematic", v.arrivalCinematic === true, true);
});

// src/server/services/discord.ts
var log8 = logger("discord");
var API = "https://discord.com/api/v10";
var memberCache = /* @__PURE__ */ new Map();
var guildRolesCache = null;
var settings = () => {
  const s = get2("discord");
  const envGuild = GetConvar("fw_discord_guild", "");
  if (s.guildId !== "") return s;
  return envGuild !== "" ? { ...s, guildId: envGuild, enabled: true } : s;
};
var adminRoleId = () => GetConvar("fw_discord_admin_role", "");
var token = () => GetConvar("fw_discord_bot_token", "");
function isActive() {
  const s = settings();
  return s.enabled && s.guildId !== "" && token() !== "";
}
async function call(path) {
  try {
    const res = await fetch(`${API}${path}`, { headers: { Authorization: `Bot ${token()}` } });
    if (!res.ok) return { ok: false, status: res.status };
    return { ok: true, data: await res.json() };
  } catch (e) {
    log8.warn("discord request failed", { path, err: String(e) });
    return { ok: false, status: 0 };
  }
}
async function memberRoles(discordId, force = false) {
  if (!discordId || !isActive()) return null;
  const s = settings();
  const hit = memberCache.get(discordId);
  if (!force && hit && Date.now() - hit.at < s.refreshMinutes * 6e4) return hit.roles;
  const r = await call(`/guilds/${s.guildId}/members/${discordId}`);
  if (!r.ok) {
    if (r.status === 404) {
      memberCache.set(discordId, { roles: [], at: Date.now() });
      return null;
    }
    log8.warn("member lookup failed", { status: r.status });
    return (hit == null ? void 0 : hit.roles) ?? null;
  }
  memberCache.set(discordId, { roles: r.data.roles, at: Date.now() });
  return r.data.roles;
}
async function guildRoles() {
  if (!isActive()) return [];
  if (guildRolesCache && Date.now() - guildRolesCache.at < 5 * 6e4) return guildRolesCache.roles;
  const r = await call(`/guilds/${settings().guildId}/roles`);
  if (!r.ok) return (guildRolesCache == null ? void 0 : guildRolesCache.roles) ?? [];
  guildRolesCache = { roles: r.data.map(({ id: id2, name, color, position: position2 }) => ({ id: id2, name, color, position: position2 })).sort((a, b) => b.position - a.position), at: Date.now() };
  return guildRolesCache.roles;
}
function discordIdOf(src) {
  const id2 = GetPlayerIdentifierByType(String(src), "discord");
  return id2 ? id2.replace("discord:", "") : null;
}

// ../../../../packages/domain/src/staff/permissions.ts
var STAFF_PERMISSIONS = [
  "menu",
  // ouvrir le menu staff
  "players.view",
  // liste et fiche des joueurs
  "players.teleport",
  // aller à / ramener / téléporter
  "players.freeze",
  "players.heal",
  "players.spectate",
  "players.kick",
  "sanctions.warn",
  "sanctions.ban",
  "sanctions.unban",
  "money.give",
  // crédit/débit via le registre (MINT/SINK)
  "items.give",
  // donner / retirer des items à un joueur
  "reports.handle",
  "players.message",
  // message privé staff → joueur
  "players.slay",
  "players.jail",
  // mettre en prison / libérer         // tuer (/kill)
  "players.offline",
  // recherche et fiche des personnages hors ligne
  "players.inventory",
  // voir / retirer / vider l'inventaire d'un joueur
  "vehicles.spawn",
  // /car, réparer
  "vehicles.delete",
  // /dv
  "vehicles.give",
  // donner un véhicule possédé
  "world.control",
  // météo, heure, black-out
  "tools.godmode",
  "tools.invisible",
  "tools.blips",
  // blips des joueurs sur la carte
  "tools.noclip",
  "tools.gamertags",
  "announce",
  "staff.manage",
  // attribuer des grades staff (rang inférieur au sien uniquement)
  "gestion.view",
  "gestion.config",
  // configuration à chaud : TOUS les modules (sinon gestion.<module>)
  "gestion.loadingScreen",
  "gestion.discord",
  "gestion.gameplay",
  "gestion.robberies",
  "gestion.missions",
  "gestion.police",
  "gestion.vehicles",
  "gestion.items",
  "gestion.clothes",
  "gestion.medical",
  "gestion.prison",
  "gestion.properties",
  // propriétés
  "gestion.heists",
  "gestion.progression",
  // XP et niveaux       // gros braquages       // arrestation et prison      // mort et hôpital
  "gestion.world",
  // météo / heure (module Monde)
  "gestion.crews",
  // administration des crews
  "gestion.permissions",
  // grades staff et liaison aux rôles Discord
  "gestion.resources",
  // démarrer / arrêter / redémarrer une ressource (D-116)
  "gestion.restart",
  // redémarrage programmé du serveur
  "gestion.logs",
  "gestion.boutique"
];
var KNOWN2 = new Set(STAFF_PERMISSIONS);
function validatePermissionList(list6) {
  if (!Array.isArray(list6) || list6.length > 64) return { ok: false, error: "permissions: array \u2264 64" };
  const out = [];
  for (const p of list6) {
    if (typeof p !== "string") return { ok: false, error: "permissions: string" };
    if (p === "*" || KNOWN2.has(p)) {
      out.push(p);
      continue;
    }
    const m = /^([a-z]+)\.\*$/.exec(p);
    if (m && STAFF_PERMISSIONS.some((k) => k.startsWith(m[1] + "."))) {
      out.push(p);
      continue;
    }
    return { ok: false, error: `permissions: unknown ${p}` };
  }
  return { ok: true, value: [...new Set(out)] };
}
function hasPermission2(role, perm) {
  if (!role) return false;
  for (const p of role.permissions) {
    if (p === "*" || p === perm) return true;
    if (p.endsWith(".*") && perm.startsWith(p.slice(0, -1))) return true;
  }
  return false;
}
function canActOn(actorRank, targetRank) {
  return targetRank <= 0 || actorRank > targetRank;
}
function canAssignRole(actorRank, targetCurrentRank, newRoleRank) {
  return actorRank > newRoleRank && canActOn(actorRank, targetCurrentRank);
}
function banExpiry(now, hours) {
  if (hours === null) return null;
  if (!Number.isInteger(hours) || hours < 1 || hours > 87600) throw new Error("INVALID_DURATION");
  return now + hours * 36e5;
}
function canGrant(actor, list6) {
  if (!actor) return false;
  if (actor.permissions.includes("*")) return true;
  return list6.every((p) => {
    if (p === "*") return false;
    if (p.endsWith(".*")) return STAFF_PERMISSIONS.filter((k) => k.startsWith(p.slice(0, -1))).every((k) => hasPermission2(actor, k));
    return hasPermission2(actor, p);
  });
}
function mergeRoles(roles3) {
  if (roles3.length === 0) return null;
  const top = roles3.reduce((a, b) => b.rank > a.rank ? b : a);
  return { ...top, permissions: [...new Set(roles3.flatMap((r) => r.permissions))] };
}

// src/server/services/staff.ts
var log9 = logger("staff");
var ACE_ROLE = { id: 0, name: "Fondateur (ACE)", rank: 1e3, permissions: ["*"] };
var bySrc2 = /* @__PURE__ */ new Map();
function toRole2(r) {
  const parsed = validatePermissionList(JSON.parse(r.permissions));
  return { id: r.id, name: r.name, rank: r.rank_level, color: r.color, discordRoleId: r.discord_role_id, permissions: parsed.ok ? parsed.value : [] };
}
var ROLE_COLS2 = "r.id, r.name, r.rank_level, r.color, r.discord_role_id, r.permissions";
async function roleOfAccount(accountId) {
  const r = await db.single(
    `SELECT ${ROLE_COLS2} FROM account_staff_roles a JOIN staff_roles r ON r.id = a.role_id WHERE a.account_id = ?`,
    [accountId]
  );
  return r ? toRole2(r) : null;
}
async function load(src) {
  const s = get(src);
  if (!s) return;
  let role;
  if (IsPlayerAceAllowed(String(src), "fw.admin")) role = { ...ACE_ROLE, color: "#FF3D6E" };
  else {
    const assigned = await roleOfAccount(s.accountId);
    const discordRoles = await memberRoles(discordIdOf(src));
    const linked = discordRoles && discordRoles.length ? (await db.query(`SELECT ${ROLE_COLS2} FROM staff_roles r WHERE r.discord_role_id IN (?)`, [discordRoles])).map(toRole2) : [];
    role = mergeRoles([...assigned ? [assigned] : [], ...linked]);
  }
  bySrc2.set(src, role);
  Player(src).state.set("fw:staff", role ? { name: role.name, rank: role.rank, color: role.color, permissions: role.permissions } : null, true);
}
function forget2(src) {
  bySrc2.delete(src);
}
function roleOf(src) {
  return bySrc2.get(src) ?? null;
}
function rankOf(src) {
  var _a;
  return ((_a = roleOf(src)) == null ? void 0 : _a.rank) ?? 0;
}
function requirePerm(src, perm) {
  const s = get(src);
  if (!s || !hasPermission2(roleOf(src), perm)) throw new RpcError("NO_PERMISSION");
  return s.accountId;
}
function stopSpectate(src) {
  requirePerm(src, "players.spectate");
  SetPlayerRoutingBucket(String(src), 0);
  return { ok: true };
}
function has(src, perm) {
  return hasPermission2(roleOf(src), perm);
}
function target(src, targetSrc) {
  const t = get(targetSrc);
  if (!t) throw new RpcError("TARGET_OFFLINE");
  if (targetSrc !== src && !canActOn(rankOf(src), rankOf(targetSrc))) throw new RpcError("TARGET_PROTECTED");
  return t;
}
function act(src, accountId, action, targetSrc, details = {}) {
  const t = targetSrc === null ? void 0 : get(targetSrc);
  audit({ actorType: "ADMIN", actorId: accountId, action: `staff.${action}`, targetType: t ? "ACCOUNT" : void 0, targetId: t == null ? void 0 : t.accountId, details: { src, targetSrc, ...details } });
}
function me(src) {
  const r = roleOf(src);
  return r ? { name: r.name, rank: r.rank, permissions: r.permissions } : null;
}
async function players(src) {
  requirePerm(src, "players.view");
  const out = [];
  for (const s of all()) {
    const ch = s.characterId ? await db.single("SELECT first_name, last_name FROM characters WHERE id = ?", [s.characterId]) : null;
    const role = roleOf(s.src);
    out.push({
      src: s.src,
      accountId: s.accountId,
      name: GetPlayerName(String(s.src)),
      ping: GetPlayerPing(String(s.src)),
      character: ch ? `${ch.first_name} ${ch.last_name}` : null,
      characterId: s.characterId,
      crewId: s.crewId,
      staff: role ? { name: role.name, rank: role.rank } : null
    });
  }
  return out.sort((a, b) => a.src - b.src);
}
async function sanctionsOf(src, accountId) {
  requirePerm(src, "players.view");
  return db.query("SELECT id, kind, reason, issued_by, issued_at, expires_at, revoked_at FROM sanctions WHERE account_id = ? ORDER BY issued_at DESC LIMIT 50", [accountId]);
}
function pedCoords(src) {
  const [x, y, z] = GetEntityCoords(GetPlayerPed(String(src)));
  return { x, y, z };
}
var lastPositions = /* @__PURE__ */ new Map();
function goto(src, targetSrc) {
  const acc = requirePerm(src, "players.teleport");
  target(src, targetSrc);
  SetPlayerRoutingBucket(String(src), GetPlayerRoutingBucket(String(targetSrc)));
  const p = pedCoords(targetSrc);
  SetEntityCoords(GetPlayerPed(String(src)), p.x, p.y, p.z + 1, false, false, false, false);
  act(src, acc, "goto", targetSrc);
  return { ok: true };
}
function bring(src, targetSrc) {
  const acc = requirePerm(src, "players.teleport");
  target(src, targetSrc);
  lastPositions.set(targetSrc, pedCoords(targetSrc));
  SetPlayerRoutingBucket(String(targetSrc), GetPlayerRoutingBucket(String(src)));
  const p = pedCoords(src);
  SetEntityCoords(GetPlayerPed(String(targetSrc)), p.x, p.y, p.z + 1, false, false, false, false);
  act(src, acc, "bring", targetSrc);
  return { ok: true };
}
function freeze(src, targetSrc, frozen) {
  const acc = requirePerm(src, "players.freeze");
  target(src, targetSrc);
  FreezeEntityPosition(GetPlayerPed(String(targetSrc)), frozen);
  act(src, acc, frozen ? "freeze" : "unfreeze", targetSrc);
  return { ok: true };
}
function heal(src, targetSrc) {
  const acc = requirePerm(src, "players.heal");
  target(src, targetSrc);
  emitNet("fw:staff:heal", targetSrc);
  act(src, acc, "heal", targetSrc);
  return { ok: true };
}
function spectate(src, targetSrc) {
  const acc = requirePerm(src, "players.spectate");
  target(src, targetSrc);
  SetPlayerRoutingBucket(String(src), GetPlayerRoutingBucket(String(targetSrc)));
  act(src, acc, "spectate", targetSrc);
  return { coords: pedCoords(targetSrc), bucket: GetPlayerRoutingBucket(String(targetSrc)) };
}
async function kick2(src, targetSrc, reason) {
  const acc = requirePerm(src, "players.kick");
  const t = target(src, targetSrc);
  await db.insert("INSERT INTO sanctions (account_id, kind, reason, issued_by) VALUES (?, ?, ?, ?)", [t.accountId, "kick", reason, acc]);
  act(src, acc, "kick", targetSrc, { reason });
  DropPlayer(String(targetSrc), `Expuls\xE9 par le staff : ${reason}`);
  return { ok: true };
}
async function warn(src, targetSrc, reason) {
  const acc = requirePerm(src, "sanctions.warn");
  const t = target(src, targetSrc);
  await db.insert("INSERT INTO sanctions (account_id, kind, reason, issued_by) VALUES (?, ?, ?, ?)", [t.accountId, "warn", reason, acc]);
  act(src, acc, "warn", targetSrc, { reason });
  emitNet("fw:notify", targetSrc, { kind: "police", key: "staff.warned", reason });
  return { ok: true };
}
async function ban(src, targetAccountId, reason, hours, now) {
  var _a;
  const acc = requirePerm(src, "sanctions.ban");
  let expires;
  try {
    expires = banExpiry(now, hours);
  } catch {
    throw new RpcError("INVALID_DURATION");
  }
  const online2 = [...all()].find((s) => s.accountId === targetAccountId);
  const targetRank = online2 ? rankOf(online2.src) : ((_a = await roleOfAccount(targetAccountId)) == null ? void 0 : _a.rank) ?? 0;
  if (!canActOn(rankOf(src), targetRank)) throw new RpcError("TARGET_PROTECTED");
  const exists = await db.scalar("SELECT 1 FROM user_accounts WHERE id = ?", [targetAccountId]);
  if (!exists) throw new RpcError("NOT_FOUND");
  await db.insert(
    "INSERT INTO sanctions (account_id, kind, reason, issued_by, expires_at) VALUES (?, ?, ?, ?, ?)",
    [targetAccountId, "ban", reason, acc, expires === null ? null : sqlTime(expires)]
  );
  audit({ actorType: "ADMIN", actorId: acc, action: "staff.ban", targetType: "ACCOUNT", targetId: targetAccountId, details: { reason, hours } });
  if (online2) DropPlayer(String(online2.src), `Banni : ${reason}${hours === null ? " (d\xE9finitif)" : ` (${hours} h)`}`);
  return { ok: true };
}
async function unban(src, sanctionId) {
  const acc = requirePerm(src, "sanctions.unban");
  const n = await db.update("UPDATE sanctions SET revoked_at = UTC_TIMESTAMP(3) WHERE id = ? AND kind = 'ban' AND revoked_at IS NULL", [sanctionId]);
  if (n === 0) throw new RpcError("NOT_FOUND");
  audit({ actorType: "ADMIN", actorId: acc, action: "staff.unban", targetType: "SANCTION", targetId: sanctionId });
  return { ok: true };
}
async function adjustMoney(src, targetSrc, account, amount, requestId2) {
  const acc = requirePerm(src, "money.give");
  const t = target(src, targetSrc);
  if (!t.characterId) throw new RpcError("NO_CHARACTER");
  const r = await staffAdjust(t.characterId, account, amount, `staff:${acc}:${requestId2}`, acc);
  act(src, acc, "money", targetSrc, { account, amount, txId: r.txId, replayed: r.replayed });
  return r;
}
function announce(src, message2) {
  var _a;
  const acc = requirePerm(src, "announce");
  emitNet("fw:announce", -1, { message: message2, by: ((_a = roleOf(src)) == null ? void 0 : _a.name) ?? "Staff" });
  act(src, acc, "announce", null, { message: message2 });
  return { ok: true };
}
function notifyStaff(event, payload) {
  for (const s of all()) if (has(s.src, "reports.handle")) emitNet(event, s.src, payload);
}
async function createReport(src, message2) {
  const s = get(src);
  if (!s) throw new RpcError("NO_SESSION");
  const open2 = await db.scalar("SELECT COUNT(*) FROM staff_reports WHERE reporter_account = ? AND status <> 'closed'", [s.accountId]);
  if ((open2 ?? 0) >= 1) throw new RpcError("REPORT_ALREADY_OPEN");
  const id2 = await db.insert("INSERT INTO staff_reports (reporter_account, reporter_character, message) VALUES (?, ?, ?)", [s.accountId, s.characterId, message2]);
  notifyStaff("fw:staff:report", { id: id2, src, name: GetPlayerName(String(src)), message: message2 });
  return { id: id2 };
}
async function reports(src) {
  requirePerm(src, "reports.handle");
  const rows = await db.query("SELECT id, reporter_account, reporter_character, message, status, claimed_by, created_at FROM staff_reports WHERE status <> 'closed' ORDER BY created_at ASC LIMIT 100");
  const online2 = new Map([...all()].map((x) => [x.accountId, x.src]));
  return rows.map((r) => ({ ...r, src: online2.get(r.reporter_account) ?? null }));
}
async function claimReport(src, id2) {
  const acc = requirePerm(src, "reports.handle");
  const n = await db.update("UPDATE staff_reports SET status = 'claimed', claimed_by = ? WHERE id = ? AND status = 'open'", [acc, id2]);
  if (n === 0) throw new RpcError("ALREADY_CLAIMED");
  audit({ actorType: "ADMIN", actorId: acc, action: "staff.report.claim", targetType: "REPORT", targetId: id2 });
  notifyStaff("fw:staff:reportUpdated", { id: id2, status: "claimed" });
  return { ok: true };
}
async function closeReport(src, id2) {
  const acc = requirePerm(src, "reports.handle");
  const n = await db.update("UPDATE staff_reports SET status = 'closed', closed_at = UTC_TIMESTAMP(3) WHERE id = ? AND status <> 'closed'", [id2]);
  if (n === 0) throw new RpcError("NOT_FOUND");
  audit({ actorType: "ADMIN", actorId: acc, action: "staff.report.close", targetType: "REPORT", targetId: id2 });
  notifyStaff("fw:staff:reportUpdated", { id: id2, status: "closed" });
  return { ok: true };
}
async function roles2(src) {
  requirePerm(src, "menu");
  const rows = await db.query(`SELECT ${ROLE_COLS2} FROM staff_roles r ORDER BY r.rank_level DESC`);
  return rows.map(toRole2);
}
async function permissionsPage(src) {
  requirePerm(src, "gestion.permissions");
  return { roles: await roles2(src), discordRoles: await guildRoles(), discordActive: isActive(), myRank: rankOf(src) };
}
async function saveRole(src, input) {
  const acc = requirePerm(src, "gestion.permissions");
  const me2 = roleOf(src);
  const myRank = rankOf(src);
  const perms = validatePermissionList(input.permissions);
  if (!perms.ok) throw new RpcError("INVALID_PERMISSIONS");
  if (input.rank >= myRank) throw new RpcError("TARGET_PROTECTED");
  if (!canGrant(me2, perms.value)) throw new RpcError("CANNOT_GRANT");
  if (input.id) {
    const current2 = await db.single("SELECT rank_level FROM staff_roles WHERE id = ?", [input.id]);
    if (!current2) throw new RpcError("NOT_FOUND");
    if (current2.rank_level >= myRank) throw new RpcError("TARGET_PROTECTED");
    await db.update(
      "UPDATE staff_roles SET name = ?, rank_level = ?, color = ?, discord_role_id = ?, permissions = ? WHERE id = ?",
      [input.name, input.rank, input.color, input.discordRoleId, JSON.stringify(perms.value), input.id]
    );
  } else {
    input.id = await db.insert(
      "INSERT INTO staff_roles (name, rank_level, color, discord_role_id, permissions) VALUES (?, ?, ?, ?, ?)",
      [input.name, input.rank, input.color, input.discordRoleId, JSON.stringify(perms.value)]
    );
  }
  audit({ actorType: "ADMIN", actorId: acc, action: "gestion.role.save", targetType: "STAFF_ROLE", targetId: input.id, details: { ...input, permissions: perms.value } });
  await reloadAll();
  return permissionsPage(src);
}
async function deleteRole(src, id2) {
  const acc = requirePerm(src, "gestion.permissions");
  const current2 = await db.single("SELECT rank_level FROM staff_roles WHERE id = ?", [id2]);
  if (!current2) throw new RpcError("NOT_FOUND");
  if (current2.rank_level >= rankOf(src)) throw new RpcError("TARGET_PROTECTED");
  const used = await db.scalar("SELECT COUNT(*) FROM account_staff_roles WHERE role_id = ?", [id2]);
  if ((used ?? 0) > 0) throw new RpcError("ROLE_IN_USE");
  await db.update("DELETE FROM staff_roles WHERE id = ?", [id2]);
  audit({ actorType: "ADMIN", actorId: acc, action: "gestion.role.delete", targetType: "STAFF_ROLE", targetId: id2 });
  await reloadAll();
  return permissionsPage(src);
}
async function bootstrapDiscordAdmin() {
  const roleId = adminRoleId();
  if (!/^\d{17,20}$/.test(roleId)) return;
  const linked = await db.scalar("SELECT COUNT(*) FROM staff_roles WHERE discord_role_id = ?", [roleId]);
  if ((linked ?? 0) > 0) return;
  const n = await db.update("UPDATE staff_roles SET discord_role_id = ? WHERE permissions = JSON_ARRAY('*') AND discord_role_id IS NULL ORDER BY rank_level DESC LIMIT 1", [roleId]);
  if (n > 0) log9.info("discord admin role linked to founder rank", { roleId });
  else log9.warn("no free full-permission rank to link the discord admin role");
}
async function reloadAll() {
  for (const s of all()) await load(s.src).catch((e) => log9.warn("reload failed", String(e)));
}
async function setRole2(src, targetAccountId, roleId) {
  var _a, _b;
  const acc = requirePerm(src, "staff.manage");
  const current2 = ((_a = await roleOfAccount(targetAccountId)) == null ? void 0 : _a.rank) ?? 0;
  const next = roleId === null ? 0 : (_b = await db.single("SELECT rank_level FROM staff_roles WHERE id = ?", [roleId])) == null ? void 0 : _b.rank_level;
  if (next === void 0) throw new RpcError("NOT_FOUND");
  if (!canAssignRole(rankOf(src), current2, next)) throw new RpcError("TARGET_PROTECTED");
  if (roleId === null) await db.update("DELETE FROM account_staff_roles WHERE account_id = ?", [targetAccountId]);
  else await db.update(
    "INSERT INTO account_staff_roles (account_id, role_id, granted_by) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE role_id = VALUES(role_id), granted_by = VALUES(granted_by), granted_at = UTC_TIMESTAMP(3)",
    [targetAccountId, roleId, acc]
  );
  audit({ actorType: "ADMIN", actorId: acc, action: "staff.role.set", targetType: "ACCOUNT", targetId: targetAccountId, details: { roleId } });
  const online2 = [...all()].find((s) => s.accountId === targetAccountId);
  if (online2) await load(online2.src).catch((e) => log9.warn("reload role failed", String(e)));
  return { ok: true };
}

// src/server/services/server.ts
var PROTECTED = /* @__PURE__ */ new Set(["fw-core", "oxmysql", "fw-ui", "fw-admin", "fw-vui", "sessionmanager", "monitor", "txAdmin"]);
function resources(src) {
  requirePerm(src, "gestion.resources");
  const out = [];
  const n = GetNumResources();
  for (let i = 0; i < n; i++) {
    const name = GetResourceByFindIndex(i);
    if (!name || name === "_cfx_internal") continue;
    out.push({ name, state: GetResourceState(name), protected: PROTECTED.has(name) });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}
function resourceAction(src, name, action) {
  const acc = requirePerm(src, "gestion.resources");
  const state4 = GetResourceState(name);
  if (state4 === "missing" || state4 === "unknown") throw new RpcError("NOT_FOUND");
  if (PROTECTED.has(name) && action !== "start") throw new RpcError("PROTECTED_RESOURCE");
  audit({ actorType: "ADMIN", actorId: acc, action: `gestion.resource.${action}`, targetType: "RESOURCE", targetId: name, details: { previous: state4 } });
  if (action === "start") StartResource(name);
  else if (action === "stop") StopResource(name);
  else {
    StopResource(name);
    StartResource(name);
  }
  return { name, state: GetResourceState(name) };
}
var restartTimer = null;
var announceTimers = [];
function scheduleRestart(src, minutes) {
  const acc = requirePerm(src, "gestion.restart");
  if (restartTimer) clearTimeout(restartTimer);
  announceTimers.splice(0).forEach(clearTimeout);
  restartTimer = null;
  audit({ actorType: "ADMIN", actorId: acc, action: "gestion.restart.schedule", details: { minutes } });
  if (minutes === null) {
    emitNet("fw:announce", -1, { message: "Red\xE9marrage du serveur annul\xE9.", by: "Serveur" });
    return { scheduled: false };
  }
  const say = (m) => emitNet("fw:announce", -1, { message: `Red\xE9marrage du serveur dans ${m} minute${m > 1 ? "s" : ""}.`, by: "Serveur" });
  say(minutes);
  for (const m of [5, 1]) if (m < minutes) announceTimers.push(setTimeout(() => say(m), (minutes - m) * 6e4));
  restartTimer = setTimeout(() => ExecuteCommand('quit "Red\xE9marrage programm\xE9"'), minutes * 6e4);
  return { scheduled: true, at: Date.now() + minutes * 6e4 };
}

// src/server/services/robbery.ts
var import_node_crypto = require("node:crypto");

// ../../../../packages/domain/src/police/wanted.ts
var DEFAULT_WANTED = {
  escapeMs: [0, 2e4, 35e3, 55e3, 8e4, 11e4],
  searchRadius: [0, 250, 400, 650, 900, 1200],
  escalatePoints: [1, 100, 120, 150, 200, Infinity]
};
var CLEAR = { level: 0, lastSeenAt: 0, lastKnown: null, points: 0 };
var OFFENSES = {
  vehicle_theft: { minLevel: 1, points: 40 },
  assault_civilian: { minLevel: 1, points: 50 },
  shots_fired: { minLevel: 2, points: 60 },
  attack_police: { minLevel: 3, points: 120 },
  kill_civilian: { minLevel: 2, points: 90 },
  kill_police: { minLevel: 3, points: 200 },
  mission_alarm: { minLevel: 2, points: 0 },
  prison_escape: { minLevel: 3, points: 0 }
};
function reportOffense(s, offense2, at2, pos3, cfg = DEFAULT_WANTED) {
  let level = Math.max(s.level, offense2.minLevel);
  let points = (level === s.level ? s.points : 0) + offense2.points;
  while (level < 5 && points >= cfg.escalatePoints[level]) {
    points -= cfg.escalatePoints[level];
    level = level + 1;
  }
  if (level === 5) points = 0;
  return { level, points, lastSeenAt: at2, lastKnown: pos3 };
}
function sighted(s, at2, pos3) {
  if (s.level === 0) return s;
  return { ...s, lastSeenAt: at2, lastKnown: pos3 };
}
function evaluate(s, now, cfg = DEFAULT_WANTED) {
  if (s.level === 0) return s;
  if (now - s.lastSeenAt >= cfg.escapeMs[s.level]) return { ...CLEAR };
  return s;
}

// ../../../../packages/domain/src/police/dispatch.ts
var DEFAULT_DISPATCH = {
  clusterRadius: 250,
  unitsPerLevel: [0, 4, 8, 12, 18, 24],
  extraPerSuspect: 2,
  globalBudget: 120,
  degradeAt: 0.8
};
function dist2(a, b) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return dx * dx + dy * dy;
}
function clusterSuspects(suspects, cfg = DEFAULT_DISPATCH) {
  const r2 = cfg.clusterRadius * cfg.clusterRadius;
  const pending = suspects.filter((s) => s.level > 0).sort((a, b) => b.level - a.level || a.playerId - b.playerId);
  const clusters = [];
  for (const s of pending) {
    const target3 = clusters.find((c) => dist2(c[0], s) <= r2);
    if (target3) target3.push(s);
    else clusters.push([s]);
  }
  return clusters;
}
function planDispatch(suspects, cfg = DEFAULT_DISPATCH) {
  const clusters = clusterSuspects(suspects, cfg);
  const incidents2 = clusters.map((c) => {
    const level = c[0].level;
    const cx = c.reduce((s, p) => s + p.x, 0) / c.length;
    const cy = c.reduce((s, p) => s + p.y, 0) / c.length;
    const desired = cfg.unitsPerLevel[level] + cfg.extraPerSuspect * Math.ceil(Math.log2(c.length));
    return {
      id: `inc-${c.map((p) => p.playerId).sort((a, b) => a - b).join("-")}`,
      suspects: c.map((p) => p.playerId),
      level,
      center: { x: cx, y: cy },
      desiredUnits: desired,
      allocatedUnits: 0,
      allowHeli: level >= 3,
      allowRoadblocks: level >= 3
    };
  });
  const totalDesired = incidents2.reduce((s, i) => s + i.desiredUnits, 0);
  let remaining = cfg.globalBudget;
  if (totalDesired <= remaining) {
    for (const i of incidents2) i.allocatedUnits = i.desiredUnits;
    remaining -= totalDesired;
  } else {
    const order = [...incidents2].sort((a, b) => b.level - a.level);
    for (const i of order) {
      const share = Math.max(2, Math.floor(i.desiredUnits / totalDesired * cfg.globalBudget));
      i.allocatedUnits = Math.min(i.desiredUnits, share, remaining);
      remaining -= i.allocatedUnits;
    }
    for (const i of order) {
      if (remaining <= 0) break;
      const add2 = Math.min(remaining, i.desiredUnits - i.allocatedUnits);
      i.allocatedUnits += add2;
      remaining -= add2;
    }
  }
  const totalAllocated = cfg.globalBudget - remaining;
  const degraded = totalAllocated >= cfg.globalBudget * cfg.degradeAt;
  if (degraded) for (const i of incidents2) {
    i.allowHeli = i.level >= 5;
    i.allowRoadblocks = false;
  }
  return { incidents: incidents2, totalAllocated, degraded };
}

// ../../../../packages/domain/src/police/director.ts
var DEFAULT_POLICE = {
  enabled: true,
  sightRadius: 70,
  escapeSeconds: DEFAULT_WANTED.escapeMs.map((ms) => ms / 1e3),
  unitsPerLevel: [...DEFAULT_DISPATCH.unitsPerLevel],
  globalBudget: DEFAULT_DISPATCH.globalBudget,
  clearOnDeath: true
};
function wantedConfigOf(s) {
  return { ...DEFAULT_WANTED, escapeMs: s.escapeSeconds.map((x) => x * 1e3) };
}
function dispatchConfigOf(s) {
  return { ...DEFAULT_DISPATCH, unitsPerLevel: s.unitsPerLevel, globalBudget: s.globalBudget };
}
function isSighted(suspect, units, radius) {
  const r2 = radius * radius;
  return units.some((u) => (u.x - suspect.x) ** 2 + (u.y - suspect.y) ** 2 <= r2);
}

// src/server/services/police.ts
var log10 = logger("police");
var states = /* @__PURE__ */ new Map();
var incidents = /* @__PURE__ */ new Map();
var unitOwner = /* @__PURE__ */ new Map();
function settings2() {
  const v = get2("police");
  return {
    enabled: v.enabled,
    sightRadius: v.sightRadius,
    globalBudget: v.globalBudget,
    clearOnDeath: v.clearOnDeath,
    unitsPerLevel: [0, v.units1, v.units2, v.units3, v.units4, v.units5],
    escapeSeconds: [0, v.escape1, v.escape2, v.escape3, v.escape4, v.escape5]
  };
}
function publishLevel(src, s) {
  const state4 = Player(src).state;
  if (Number(state4["fw:wanted"] ?? 0) !== s.level) state4.set("fw:wanted", s.level, true);
}
function pos2(src) {
  const p = serverPosition(src);
  return p ? { x: p.x, y: p.y } : null;
}
function report(src, offense2, reason) {
  var _a;
  const s = settings2();
  if (!s.enabled) return;
  const p = pos2(src);
  if (!p) return;
  const before = states.get(src) ?? CLEAR;
  const next = reportOffense(before, offense2, Date.now(), p, wantedConfigOf(s));
  states.set(src, next);
  publishLevel(src, next);
  if (next.level !== before.level) audit({ actorType: "SYSTEM", action: "police.wanted", targetType: "PLAYER", targetId: (_a = get(src)) == null ? void 0 : _a.accountId, details: { reason, from: before.level, to: next.level } });
}
function raise(src, level) {
  if (level <= 0) return;
  report(src, { minLevel: Math.min(5, level), points: 0 }, "activity");
}
function offense(src, key) {
  report(src, OFFENSES[key], key);
}
function clear(src, reason) {
  if (!states.has(src)) return;
  states.delete(src);
  Player(src).state.set("fw:wanted", 0, true);
  log10.info("wanted cleared", { src, reason });
}
function levelOf(src) {
  var _a;
  return ((_a = states.get(src)) == null ? void 0 : _a.level) ?? 0;
}
function nearestUnitDistance(src) {
  const p = serverPosition(src);
  if (!p) return null;
  let best = null;
  for (const inc of incidents.values()) {
    if (!inc.suspects.includes(src)) continue;
    for (const netId of inc.units) {
      const ent = NetworkGetEntityFromNetworkId(netId);
      if (!ent || !DoesEntityExist(ent) || GetEntityType(ent) !== 1 || GetEntityHealth(ent) <= 0) continue;
      const [x, y, z] = GetEntityCoords(ent);
      const d = Math.hypot(x - p.x, y - p.y, z - p.z);
      if (best === null || d < best) best = d;
    }
  }
  return best;
}
function forget3(src) {
  states.delete(src);
}
function unitPositions(inc) {
  const out = [];
  for (const netId of inc.units) {
    const ent = NetworkGetEntityFromNetworkId(netId);
    if (!ent || !DoesEntityExist(ent)) {
      inc.units.delete(netId);
      unitOwner.delete(netId);
      continue;
    }
    const [x, y] = GetEntityCoords(ent);
    out.push({ x, y });
  }
  return out;
}
function release(id2) {
  const inc = incidents.get(id2);
  if (!inc) return;
  for (const netId of inc.units) {
    const ent = NetworkGetEntityFromNetworkId(netId);
    if (ent && DoesEntityExist(ent)) DeleteEntity(ent);
    unitOwner.delete(netId);
  }
  incidents.delete(id2);
  for (const src of inc.suspects) emitNet("fw:police:release", src, id2);
  emitNet("fw:police:release", inc.host, id2);
}
function registerUnits(src, incidentId, netIds) {
  const inc = incidents.get(incidentId);
  if (!inc || inc.host !== src) throw new RpcError("NOT_HOST");
  for (const netId of netIds) {
    if (inc.units.size >= inc.allocated + 6) break;
    const ent = NetworkGetEntityFromNetworkId(netId);
    if (!ent || !DoesEntityExist(ent)) continue;
    inc.units.add(netId);
    unitOwner.set(netId, incidentId);
  }
  return { units: inc.units.size };
}
function tick(now) {
  const s = settings2();
  if (!s.enabled) {
    for (const id2 of [...incidents.keys()]) release(id2);
    for (const src of [...states.keys()]) clear(src, "disabled");
    return;
  }
  const wcfg = wantedConfigOf(s);
  for (const [src, st2] of states) {
    if (!get(src)) {
      states.delete(src);
      continue;
    }
    const p = pos2(src);
    if (!p) continue;
    const ped = GetPlayerPed(String(src));
    if (s.clearOnDeath && ped && GetEntityHealth(ped) <= 0) {
      clear(src, "death");
      continue;
    }
    const inc = [...incidents.values()].find((i) => i.suspects.includes(src));
    let next = st2;
    if (inc && isSighted(p, unitPositions(inc), s.sightRadius)) next = sighted(next, now, p);
    next = evaluate(next, now, wcfg);
    if (next.level === 0) {
      clear(src, "escaped");
      continue;
    }
    states.set(src, next);
    publishLevel(src, next);
  }
  const suspects = [...states].map(([src, st2]) => ({ playerId: src, level: st2.level, ...st2.lastKnown ?? pos2(src) ?? { x: 0, y: 0 } }));
  const plan = planDispatch(suspects, dispatchConfigOf(s));
  const wanted = /* @__PURE__ */ new Set();
  for (const i of plan.incidents) {
    const host = i.suspects[0];
    const id2 = `inc-${host}`;
    wanted.add(id2);
    const prev = incidents.get(id2);
    const live = { level: i.level, host, suspects: i.suspects, allocated: i.allocatedUnits, units: (prev == null ? void 0 : prev.units) ?? /* @__PURE__ */ new Set() };
    incidents.set(id2, live);
    emitNet("fw:police:assign", host, {
      id: id2,
      level: i.level,
      agents: i.allocatedUnits,
      allowHeli: i.allowHeli,
      suspects: i.suspects,
      center: i.center,
      units: [...live.units]
    });
  }
  for (const id2 of [...incidents.keys()]) if (!wanted.has(id2)) release(id2);
}
on("weaponDamageEvent", (sender, data) => {
  var _a, _b;
  const src = Number(sender);
  if (!((_a = get(src)) == null ? void 0 : _a.characterId)) return;
  const targets = ((_b = data.hitGlobalIds) == null ? void 0 : _b.length) ? data.hitGlobalIds : data.hitGlobalId ? [data.hitGlobalId] : [];
  for (const netId of targets) {
    const ent = NetworkGetEntityFromNetworkId(netId);
    if (!ent || !DoesEntityExist(ent) || GetEntityType(ent) !== 1) continue;
    if (unitOwner.has(netId)) {
      offense(src, data.willKill ? "kill_police" : "attack_police");
      continue;
    }
    if (IsPedAPlayer(ent)) continue;
    offense(src, data.willKill ? "kill_civilian" : "assault_civilian");
  }
});

// src/server/services/missions.ts
var log11 = logger("missions");
var runs = /* @__PURE__ */ new Map();
var byCharacter = /* @__PURE__ */ new Map();
var MISSION_BUCKET_BASE = 2e5;
var bucketSeq = 0;
var buckets = /* @__PURE__ */ new Map();
var ENEMY_SPAWN_DISTANCE = 160;
var enemies = /* @__PURE__ */ new Map();
function clearEnemies(runId) {
  const e = enemies.get(runId);
  enemies.delete(runId);
  for (const ent of (e == null ? void 0 : e.ents) ?? []) if (DoesEntityExist(ent)) DeleteEntity(ent);
}
function spawnEnemies(run, s) {
  const n = enemyCountOf(s);
  const model = GetHashKey(s.enemyModel || "g_m_y_mexgoon_01");
  const weapon = GetHashKey(s.enemyWeapon || "WEAPON_PISTOL");
  const ents = [];
  for (let i = 0; i < n; i++) {
    const a = i / n * Math.PI * 2 + Math.random() * 0.6;
    const r = Math.max(2, Math.min(s.radius, 25) * (0.35 + Math.random() * 0.55));
    const ent = CreatePed(4, model, s.position.x + Math.cos(a) * r, s.position.y + Math.sin(a) * r, s.position.z, Math.random() * 360, true, true);
    if (!ent) continue;
    SetEntityOrphanMode(ent, 2);
    GiveWeaponToPed(ent, weapon, 250, false, true);
    if (s.enemyArmour) SetPedArmour(ent, Math.max(0, Math.min(100, s.enemyArmour)));
    Entity(ent).state.set("fw:hostile", { runId: run.runId, accuracy: Math.max(0, Math.min(100, s.enemyAccuracy ?? 30)) }, true);
    ents.push(ent);
  }
  enemies.set(run.runId, { step: run.step, ents });
  log11.info("mission enemies spawned", { runId: run.runId, count: ents.length });
}
function aliveEnemies(e) {
  return e.ents.filter((ent) => DoesEntityExist(ent) && GetEntityHealth(ent) > 0).length;
}
async function tickEnemies(run, d, now) {
  const s = d.steps[run.step];
  const cur = enemies.get(run.runId);
  if (cur && cur.step !== run.step) clearEnemies(run.runId);
  if (!s || s.type !== "eliminate") return;
  let e = enemies.get(run.runId);
  if (!e) {
    const near = run.participants.some((c) => {
      const src = srcOf(c);
      const p = src !== null ? serverPosition(src) : null;
      return !!p && distance2(p, s.position) <= ENEMY_SPAWN_DISTANCE;
    });
    if (!near) return;
    spawnEnemies(run, s);
    e = enemies.get(run.runId);
    push(run);
    return;
  }
  const alive = aliveEnemies(e);
  if (alive !== e.lastAlive) {
    e.lastAlive = alive;
    push(run);
  }
  const r = eliminateProgress(run, d, e.ents.length, alive);
  if (r.ok && r.value.step !== run.step) {
    clearEnemies(run.runId);
    const leaderSrc = srcOf(run.leader);
    if (leaderSrc !== null) await afterStep(leaderSrc, run, r.value, d, now);
    else {
      runs.set(r.value.runId, r.value);
      if (r.value.status === "success") await finish(r.value, "success", null, now);
      else push(r.value);
    }
  }
}
function defs() {
  return get2("missions").list ?? [];
}
function def(id2) {
  const d = defs().find((x) => x.id === id2);
  if (!d) throw new RpcError("NOT_FOUND");
  return d;
}
function posOf(src) {
  const p = serverPosition(src);
  if (!p) throw new RpcError("NO_POSITION");
  return p;
}
function push(run) {
  const d = defs().find((x) => x.id === run.missionId);
  if (!d) return;
  const step = d.steps[run.step];
  const payload = {
    runId: run.runId,
    missionId: run.missionId,
    label: d.label,
    stepIndex: run.step,
    stepCount: d.steps.length,
    step: step ? { type: step.type, label: step.label, position: step.position, radius: step.radius, interactSeconds: step.interactSeconds } : null,
    endsAt: run.startedAt + d.timeLimitMinutes * 6e4,
    carrier: run.carrier !== null ? srcOf(run.carrier) : null,
    enemies: (() => {
      const e = enemies.get(run.runId);
      if (!e || e.step !== run.step) return null;
      return { total: e.ents.length, alive: aliveEnemies(e), netIds: e.ents.filter((x) => DoesEntityExist(x)).map((x) => NetworkGetNetworkIdFromEntity(x)) };
    })()
  };
  for (const c of run.participants) {
    const src = srcOf(c);
    if (src !== null) emitNet("fw:mission:update", src, payload);
  }
}
async function finish(run, status, reason, now) {
  runs.delete(run.runId);
  clearEnemies(run.runId);
  const d = defs().find((x) => x.id === run.missionId);
  let total = 0;
  const payouts = {};
  if (status === "success" && d) {
    const recent = await db.scalar(
      "SELECT COUNT(*) FROM mission_runs WHERE leader_character = ? AND mission_id = ? AND status = 'success' AND ended_at > ?",
      [run.leader, run.missionId, sqlTime(now - MISSION_RULES.repeatWindowMs)]
    );
    total = rewardBase(d, recent ?? 0);
    const split2 = splitMissionReward(total, d.crewShare, run.crewId !== null, run.participants, run.leader);
    for (const [character, amount] of split2.players) {
      if (amount <= 0) continue;
      const r = await reward(character, amount, "mission_reward", `mission:${run.runId}:${character}`, "fw-core:missions");
      if (r.ok) payouts[character] = amount;
      else log11.error("mission payout failed", { runId: run.runId, character, error: r.error });
    }
    if (split2.crew > 0 && run.crewId !== null) {
      const r = await rewardCrew(run.crewId, split2.crew, "mission_crew_share", `mission:${run.runId}:crew`, "fw-core:missions");
      if (r.ok) payouts.crew = split2.crew;
      else log11.error("mission crew payout failed", { runId: run.runId, error: r.ok ? "" : r.error });
    }
  }
  await db.update(
    "UPDATE mission_runs SET status = ?, fail_reason = ?, reward_total = ?, ended_at = ? WHERE id = ?",
    [status, reason, status === "success" ? total : null, sqlTime(now), run.runId]
  );
  for (const fn of finishListeners) {
    try {
      await fn(run, status);
    } catch (e) {
      log11.error("finish listener failed", { runId: run.runId, err: String(e) });
    }
  }
  audit({ actorType: "SYSTEM", action: `mission.${status}`, targetType: "MISSION_RUN", targetId: run.runId, details: { missionId: run.missionId, reason, total, payouts } });
  const bucket = buckets.get(run.runId);
  buckets.delete(run.runId);
  for (const c of run.participants) {
    byCharacter.delete(c);
    const src = srcOf(c);
    if (src === null) continue;
    if (bucket !== void 0) SetPlayerRoutingBucket(String(src), 0);
    emitNet("fw:mission:end", src, { runId: run.runId, status, reason, reward: payouts[c] ?? 0, crewShare: payouts.crew ?? 0 });
  }
}
var finishListeners = [];
function onFinish(fn) {
  finishListeners.push(fn);
}
function countNearbyCrew(src, crewId) {
  const p = serverPosition(src);
  if (!p || crewId === null) return 1;
  let n = 1;
  for (const s of all()) {
    if (s.src === src || s.crewId !== crewId || !s.characterId || byCharacter.has(s.characterId)) continue;
    const q = serverPosition(s.src);
    if (q && distance2(p, q) <= MISSION_RULES.joinRadius) n++;
  }
  return n;
}
async function startMission(src, characterId, missionId, now, fromBoard = false) {
  const base = def(missionId);
  if (base.heistOnly && !fromBoard) throw new RpcError("HEIST_ONLY");
  if (base.board && base.board !== "contact" && !fromBoard) throw new RpcError("BOARD_ONLY");
  const d = fromBoard ? { ...base, contact: posOf(src) } : base;
  const session = get(src);
  const crewId = (session == null ? void 0 : session.crewId) ?? null;
  const leaderPos = posOf(src);
  const last = await db.single(
    "SELECT ended_at FROM mission_runs WHERE leader_character = ? AND mission_id = ? AND ended_at IS NOT NULL ORDER BY ended_at DESC LIMIT 1",
    [characterId, missionId]
  );
  const cooldownUntil = last ? Date.parse(`${last.ended_at}Z`) + d.cooldownMinutes * 6e4 : 0;
  const mates = [];
  if (crewId !== null) {
    for (const s of all()) {
      if (s.crewId !== crewId || !s.characterId || byCharacter.has(s.characterId)) continue;
      const p = serverPosition(s.src);
      if (p && distance2(p, leaderPos) <= MISSION_RULES.joinRadius) mates.push(s.characterId);
    }
  }
  const r = start2({ def: d, runId: ulid(now), leader: characterId, leaderPos, crewId, nearbyCrewMates: mates, leaderBusy: byCharacter.has(characterId), cooldownUntil, now });
  if (!r.ok) throw new RpcError(r.error);
  const run = r.value;
  await db.insert(
    "INSERT INTO mission_runs (id, mission_id, leader_character, crew_id, participants, started_at) VALUES (?, ?, ?, ?, ?, ?)",
    [run.runId, run.missionId, run.leader, run.crewId, JSON.stringify(run.participants), sqlTime(now)]
  );
  runs.set(run.runId, run);
  for (const c of run.participants) byCharacter.set(c, run.runId);
  if (d.instanced) {
    const bucket = MISSION_BUCKET_BASE + ++bucketSeq % 5e4;
    buckets.set(run.runId, bucket);
    for (const c of run.participants) {
      const s = srcOf(c);
      if (s !== null) SetPlayerRoutingBucket(String(s), bucket);
    }
  }
  audit({ actorType: "PLAYER", actorId: characterId, action: "mission.started", targetType: "MISSION_RUN", targetId: run.runId, details: { missionId, participants: run.participants } });
  push(run);
  return { runId: run.runId, participants: run.participants.length };
}
function runOf(characterId, runId) {
  const run = runs.get(runId);
  if (!run || byCharacter.get(characterId) !== runId) throw new RpcError("NOT_ACTIVE");
  return { run, d: def(run.missionId) };
}
async function afterStep(src, prev, next, d, now) {
  runs.set(next.runId, next);
  const done = d.steps[prev.step];
  if (done) raise(src, done.wantedLevel);
  if (next.status === "success") await finish(next, "success", null, now);
  else push(next);
}
async function stepArrive(src, characterId, runId, now) {
  const { run, d } = runOf(characterId, runId);
  const r = arrive(run, d, characterId, posOf(src));
  if (!r.ok) throw new RpcError(r.error);
  await afterStep(src, run, r.value, d, now);
  return { step: r.value.step };
}
function stepInteractBegin(src, characterId, runId, now) {
  const { run, d } = runOf(characterId, runId);
  const r = interactBegin(run, d, characterId, posOf(src), now);
  if (!r.ok) throw new RpcError(r.error);
  runs.set(runId, r.value);
  return { seconds: d.steps[run.step].interactSeconds };
}
async function stepInteractFinish(src, characterId, runId, now) {
  const { run, d } = runOf(characterId, runId);
  const r = interactFinish(run, d, characterId, posOf(src), now);
  if (!r.ok) throw new RpcError(r.error);
  await afterStep(src, run, r.value, d, now);
  return { step: r.value.step };
}
async function abandon(characterId, runId, now) {
  const { run } = runOf(characterId, runId);
  if (run.leader !== characterId) throw new RpcError("NOT_LEADER");
  await finish(run, "abandoned", "LEADER_ABANDONED", now);
  return { ok: true };
}
async function tick2(now) {
  for (const run of [...runs.values()]) {
    const d = defs().find((x) => x.id === run.missionId);
    if (!d) {
      await finish(run, "failed", "MISSION_REMOVED", now);
      continue;
    }
    const online2 = [];
    const dead2 = [];
    for (const c of run.participants) {
      const src = srcOf(c);
      if (src === null) continue;
      online2.push(c);
      const ped = GetPlayerPed(String(src));
      if (ped && GetEntityHealth(ped) <= 0) dead2.push(c);
    }
    const reason = failureReason(run, d, now, dead2, online2);
    if (reason) {
      await finish(run, "failed", reason, now).catch((e) => log11.error("finish failed", String(e)));
      continue;
    }
    await tickEnemies(run, d, now).catch((e) => log11.error("enemies tick failed", String(e)));
  }
}
async function failForArrest(characterId, now) {
  const runId = byCharacter.get(characterId);
  const run = runId ? runs.get(runId) : void 0;
  if (run) await finish(run, "failed", "ARRESTED", now);
}
function forgetCharacter(characterId) {
  byCharacter.delete(characterId);
}
async function recoverAfterBoot2() {
  await db.update("UPDATE mission_runs SET status = 'failed', fail_reason = 'SERVER_RESTART', ended_at = UTC_TIMESTAMP(3) WHERE status = 'active'");
}
function myRun(characterId) {
  const runId = byCharacter.get(characterId);
  const run = runId ? runs.get(runId) : void 0;
  if (run) push(run);
  return run ? { runId: run.runId } : null;
}

// ../../../../packages/domain/src/character/progression.ts
function xpForLevel(level, c) {
  let total = 0;
  for (let i = 1; i < Math.min(level, c.maxLevel); i++) total += Math.round(c.base * c.growth ** (i - 1));
  return total;
}
function levelFromXp(xp, c) {
  let level = 1;
  while (level < c.maxLevel && xp >= xpForLevel(level + 1, c)) level++;
  return level;
}
function progressOf(xp, c) {
  const level = levelFromXp(xp, c);
  const from = xpForLevel(level, c);
  const to = level >= c.maxLevel ? from : xpForLevel(level + 1, c);
  const span = Math.max(1, to - from);
  return { level, current: xp - from, needed: to - from, percent: level >= c.maxLevel ? 100 : Math.floor((xp - from) / span * 100), nextAt: to };
}
function missionXp(reward2, kind, r) {
  const base = r.mission + Math.floor(Math.max(0, reward2) / 1e3) * r.perThousand;
  return base + (kind === "prep" ? r.heistPrep : kind === "finale" ? r.heistFinale : 0);
}
function crewShare(xp, r) {
  return Math.floor(Math.max(0, xp) * Math.max(0, Math.min(100, r.crewSharePercent)) / 100);
}

// ../../../../packages/domain/src/missions/heists.ts
var EMPTY_PROGRESS = { prepsDone: [], cooldownUntil: 0 };
function remainingPreps(def2, p) {
  return def2.preps.filter((m) => !p.prepsDone.includes(m));
}
function canLaunch(def2, p, missionId, players2, now) {
  if (!def2.enabled) return "HEIST_DISABLED";
  if (p.cooldownUntil > now) return "ON_COOLDOWN";
  if (missionId === def2.finale) {
    if (remainingPreps(def2, p).length > 0) return "PREPS_INCOMPLETE";
    if (players2 < def2.minPlayers) return "NOT_ENOUGH_PLAYERS";
    return null;
  }
  if (!def2.preps.includes(missionId)) return "NOT_IN_HEIST";
  if (p.prepsDone.includes(missionId)) return "PREP_DONE";
  return null;
}
function recordSuccess(def2, p, missionId, now) {
  if (missionId === def2.finale) return { prepsDone: [], cooldownUntil: now + def2.cooldownMinutes * 6e4 };
  if (def2.preps.includes(missionId) && !p.prepsDone.includes(missionId)) return { ...p, prepsDone: [...p.prepsDone, missionId] };
  return p;
}
function heistsOfMission(defs3, missionId) {
  return defs3.filter((h) => h.finale === missionId || h.preps.includes(missionId));
}

// src/server/services/progression.ts
var log12 = logger("progression");
function settings3() {
  const s = get2("progression");
  const rules = { mission: s.xpMission, perThousand: s.xpPerThousand, heistPrep: s.xpHeistPrep, heistFinale: s.xpHeistFinale, robbery: s.xpRobbery, crewSharePercent: s.crewSharePercent };
  const player = { base: s.playerBase, growth: s.playerGrowth, maxLevel: s.playerMaxLevel };
  const crew = { base: s.crewBase, growth: s.crewGrowth, maxLevel: s.crewMaxLevel };
  return { s, rules, player, crew };
}
function crewCurve() {
  return settings3().crew;
}
async function levelOf2(characterId) {
  const r = await db.single("SELECT xp FROM characters WHERE id = ?", [characterId]);
  return levelFromXp(Number((r == null ? void 0 : r.xp) ?? 0), settings3().player);
}
async function publish3(characterId) {
  const src = srcOf(characterId);
  if (src === null) return;
  const r = await db.single("SELECT xp FROM characters WHERE id = ?", [characterId]);
  const p = progressOf(Number((r == null ? void 0 : r.xp) ?? 0), settings3().player);
  Player(src).state.set("fw:progress", { level: p.level, xp: Number((r == null ? void 0 : r.xp) ?? 0), current: p.current, needed: p.needed, percent: p.percent }, true);
}
async function grant(characterId, xp, reason) {
  const { s, rules, player } = settings3();
  if (!s.enabled || xp <= 0) return;
  const before = await db.single("SELECT xp FROM characters WHERE id = ?", [characterId]);
  if (!before) return;
  await db.update("UPDATE characters SET xp = xp + ? WHERE id = ?", [xp, characterId]);
  const oldLevel = levelFromXp(Number(before.xp), player);
  const newXp = Number(before.xp) + xp;
  const newLevel = levelFromXp(newXp, player);
  if (newLevel !== oldLevel) await db.update("UPDATE characters SET level = ? WHERE id = ?", [newLevel, characterId]);
  const src = srcOf(characterId);
  if (src !== null) {
    emitNet("fw:notify", src, { kind: "crew", key: "xp.gain", xp, reason });
    if (newLevel > oldLevel) emitNet("fw:notify", src, { kind: "money", key: "level.up", level: newLevel });
  }
  await publish3(characterId);
  if (newLevel > oldLevel) audit({ actorType: "SYSTEM", action: "progression.level", targetType: "CHARACTER", targetId: characterId, details: { from: oldLevel, to: newLevel } });
  const cm = await db.single("SELECT crew_id FROM crew_members WHERE character_id = ?", [characterId]);
  const share = crewShare(xp, rules);
  if (cm && share > 0) await grantCrew(Number(cm.crew_id), share);
}
async function grantCrew(crewId, xp) {
  const { s, crew } = settings3();
  const before = await db.single("SELECT xp, name, tag FROM crews WHERE id = ? AND status = 'active'", [crewId]);
  if (!before) return;
  await db.update("UPDATE crews SET xp = xp + ? WHERE id = ?", [xp, crewId]);
  const oldLevel = levelFromXp(Number(before.xp), crew);
  const newLevel = levelFromXp(Number(before.xp) + xp, crew);
  if (newLevel <= oldLevel) return;
  await db.update("UPDATE crews SET level = ? WHERE id = ?", [newLevel, crewId]);
  const rewards = [];
  for (let l = oldLevel + 1; l <= newLevel; l++) {
    const amount = s.crewLevelReward * l;
    if (amount <= 0) continue;
    const r = await rewardCrew(crewId, amount, "crew.level", `crew.level:${crewId}:${l}`, "fw-core:progression");
    if (r.ok) rewards.push({ kind: "money", label: "Banque du crew", value: `${amount.toLocaleString("fr-FR")} $` });
    else log12.error("crew level reward failed", { crewId, level: l });
  }
  rewards.push({ kind: "xp", label: "Niveau", value: `Niveau ${newLevel}` });
  audit({ actorType: "SYSTEM", action: "progression.crewLevel", targetType: "crew", targetId: crewId, details: { from: oldLevel, to: newLevel } });
  const members = await db.query("SELECT character_id FROM crew_members WHERE crew_id = ?", [crewId]);
  for (const m of members) {
    const src = srcOf(Number(m.character_id));
    if (src !== null) emitNet("fw:progression:crewLevel", src, { crewLabel: `${before.name} [${before.tag}]`, crewType: "crew", rankKey: String(newLevel), rankLabel: `Niveau ${newLevel}`, rewards });
  }
}
function start3() {
  onFinish(async (run, status) => {
    if (status !== "success") return;
    const { rules, s } = settings3();
    if (!s.enabled) return;
    const def2 = (get2("missions").list ?? []).find((m) => m.id === run.missionId);
    const hs = heistsOfMission(get2("heists").list ?? [], run.missionId);
    const kind = hs.some((h) => h.finale === run.missionId) ? "finale" : hs.length > 0 ? "prep" : "mission";
    const xp = missionXp((def2 == null ? void 0 : def2.reward) ?? 0, kind, rules);
    for (const c of run.participants) await grant(c, xp, kind === "mission" ? "mission" : kind === "prep" ? "heist.prep" : "heist.finale");
  });
}
function robberyDone(characterId) {
  const { rules } = settings3();
  return grant(characterId, rules.robbery, "robbery");
}

// ../../../../packages/domain/src/robbery/robbery.ts
var RULES = {
  startDistance: 10,
  // m du PNJ pour le menacer
  lootDistance: 2,
  // m d'une caisse / du coffre
  areaRadius: 40,
  // au-delà, le braquage est abandonné
  maxDurationMs: 10 * 6e4,
  // braquage abandonné s'il n'est pas terminé à temps
  safeShare: 0.4
};
var fail2 = (error) => ({ ok: false, error });
function distance3(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}
function splitReward(total, registers, hasSafe) {
  if (!Number.isSafeInteger(total) || total < 0) throw new Error("INVALID_TOTAL");
  const safe2 = hasSafe ? registers === 0 ? total : Math.floor(total * RULES.safeShare) : 0;
  const pool = total - safe2;
  if (registers === 0) return { registers: [], safe: safe2 };
  const each = Math.floor(pool / registers);
  const out = Array.from({ length: registers }, () => each);
  out[registers - 1] += pool - each * registers;
  return { registers: out, safe: safe2 };
}
function rollReward(site2, rng) {
  const r = Math.min(Math.max(rng, 0), 0.999999999);
  return site2.rewardMin + Math.floor(r * (site2.rewardMax - site2.rewardMin + 1));
}
function start4(c) {
  const s = c.site;
  if (!s.enabled) return fail2("SITE_DISABLED");
  if (c.activeRun) return fail2("ALREADY_ACTIVE");
  if (c.now < c.cooldownUntil) return fail2("ON_COOLDOWN");
  if (distance3(c.actorPos, s.clerk) > RULES.startDistance) return fail2("TOO_FAR");
  if (c.playersNearby < s.minPlayers) return fail2("NOT_ENOUGH_PLAYERS");
  if (s.registers.length === 0 && !s.safe) return fail2("NOTHING_TO_LOOT");
  const total = rollReward(s, c.rng);
  const split2 = splitReward(total, s.registers.length, !!s.safe);
  const points = s.registers.map((pos3, i) => ({ kind: "register", pos: pos3, reward: split2.registers[i], looted: false }));
  if (s.safe) points.push({ kind: "safe", pos: s.safe, reward: split2.safe, looted: false });
  return { ok: true, value: { runId: c.runId, siteId: s.id, leader: c.actorCharacterId, startedAt: c.now, total, points, looting: null } };
}
function beginLoot(run, point, by, pos3, now) {
  const p = run.points[point];
  if (!p) return fail2("UNKNOWN_POINT");
  if (p.looted) return fail2("ALREADY_LOOTED");
  if (run.looting && run.looting.by !== by) return fail2("BUSY");
  if (distance3(pos3, p.pos) > RULES.lootDistance) return fail2("TOO_FAR");
  return { ok: true, value: { ...run, looting: { point, by, since: now } } };
}
function finishLoot(run, site2, point, by, pos3, now) {
  const l = run.looting;
  if (!l || l.point !== point || l.by !== by) return fail2("NOT_LOOTING");
  const p = run.points[point];
  if (distance3(pos3, p.pos) > RULES.lootDistance) return fail2("TOO_FAR");
  if (now - l.since < site2.durationSeconds * 1e3) return fail2("TOO_SOON");
  const points = run.points.map((x, i) => i === point ? { ...x, looted: true } : x);
  const next = { ...run, points, looting: null };
  return { ok: true, value: { run: next, reward: p.reward, done: points.every((x) => x.looted) } };
}
function shouldAbort(run, site2, participantPositions, now) {
  if (now - run.startedAt > RULES.maxDurationMs) return "TIMEOUT";
  if (!participantPositions.some((p) => distance3(p, site2.clerk) <= RULES.areaRadius)) return "LEFT_AREA";
  return null;
}
function cooldownAfter(site2, endedAt) {
  return endedAt + site2.cooldownMinutes * 6e4;
}

// src/server/services/robbery.ts
var log13 = logger("robbery");
var runs2 = /* @__PURE__ */ new Map();
var cooldowns = /* @__PURE__ */ new Map();
function sites() {
  return get2("robberies").sites ?? [];
}
function site(id2) {
  const s = sites().find((x) => x.id === id2);
  if (!s) throw new RpcError("NOT_FOUND");
  return s;
}
function pos(src) {
  const p = serverPosition(src);
  if (!p) throw new RpcError("NO_POSITION");
  return p;
}
function broadcast(siteId) {
  const run = runs2.get(siteId);
  GlobalState.set(`fw:robbery:${siteId}`, {
    active: !!run,
    leader: run ? srcOf(run.leader) : null,
    looted: run ? run.points.map((p) => p.looted) : [],
    cooldownUntil: cooldowns.get(siteId) ?? 0
  }, true);
}
var raiseWanted = raise;
function playersNear(center, radius) {
  const out = [];
  for (const s of all()) {
    if (!s.characterId) continue;
    const p = serverPosition(s.src);
    if (p && distance3(p, center) <= radius) out.push(s.src);
  }
  return out;
}
function end(siteId, reason, now) {
  const run = runs2.get(siteId);
  if (!run) return;
  runs2.delete(siteId);
  const s = sites().find((x) => x.id === siteId);
  if (s) cooldowns.set(siteId, cooldownAfter(s, now));
  audit({ actorType: "SYSTEM", action: `robbery.${reason === "DONE" ? "completed" : "aborted"}`, targetType: "ROBBERY", targetId: run.runId, details: { siteId, reason, total: run.total } });
  const leader = srcOf(run.leader);
  if (leader !== null && reason !== "DONE") emitNet("fw:notify", leader, { kind: "police", key: "robbery.aborted", reason });
  broadcast(siteId);
}
function startRobbery(src, characterId, siteId, now) {
  const s = site(siteId);
  const p = pos(src);
  const r = start4({
    site: s,
    actorCharacterId: characterId,
    actorPos: p,
    playersNearby: playersNear(s.clerk, RULES.areaRadius).length,
    activeRun: runs2.get(siteId) ?? null,
    cooldownUntil: cooldowns.get(siteId) ?? 0,
    now,
    rng: (0, import_node_crypto.randomInt)(0, 1e9) / 1e9,
    runId: ulid(now)
  });
  if (!r.ok) throw new RpcError(r.error);
  runs2.set(siteId, r.value);
  raiseWanted(src, s.wantedLevel);
  audit({ actorType: "PLAYER", actorId: characterId, action: "robbery.started", targetType: "ROBBERY", targetId: r.value.runId, details: { siteId, total: r.value.total } });
  broadcast(siteId);
  return { runId: r.value.runId, points: r.value.points.map((x) => ({ kind: x.kind, pos: x.pos })), lootSeconds: s.durationSeconds };
}
function lootBegin(src, characterId, siteId, point, now) {
  const run = runs2.get(siteId);
  if (!run) throw new RpcError("NOT_ACTIVE");
  const r = beginLoot(run, point, characterId, pos(src), now);
  if (!r.ok) throw new RpcError(r.error);
  runs2.set(siteId, r.value);
  return { lootSeconds: site(siteId).durationSeconds };
}
async function lootFinish(src, characterId, siteId, point, now) {
  const run = runs2.get(siteId);
  if (!run) throw new RpcError("NOT_ACTIVE");
  const s = site(siteId);
  const r = finishLoot(run, s, point, characterId, pos(src), now);
  if (!r.ok) throw new RpcError(r.error);
  runs2.set(siteId, r.value.run);
  const paid = await rewardCash(characterId, r.value.reward, "robbery_loot", `robbery:${run.runId}:${point}`, "fw-core:robbery");
  if (!paid.ok) {
    log13.error("robbery payout failed", { runId: run.runId, point, error: paid.error });
    throw new RpcError("INTERNAL_ERROR");
  }
  raiseWanted(src, s.wantedLevel);
  if (r.value.done) {
    end(siteId, "DONE", now);
    void robberyDone(characterId).catch(() => void 0);
  } else broadcast(siteId);
  return { reward: r.value.reward, done: r.value.done };
}
function tick3(now) {
  for (const [siteId, run] of runs2) {
    const s = sites().find((x) => x.id === siteId);
    if (!s) {
      end(siteId, "SITE_REMOVED", now);
      continue;
    }
    const positions2 = [];
    for (const src of playersNear(s.clerk, RULES.areaRadius * 2)) {
      const p = serverPosition(src);
      if (p) positions2.push(p);
    }
    const reason = shouldAbort(run, s, positions2, now);
    if (reason) end(siteId, reason, now);
  }
}
function publishAll() {
  for (const s of sites()) broadcast(s.id);
}
onChange("robberies", () => publishAll());

// ../../../../packages/domain/src/ownership/ownership.ts
function canUseAsset(owner, actor, perm) {
  if (owner.type === "PLAYER") return owner.id === actor.characterId;
  return actor.can(owner.id, perm);
}

// ../../../../packages/domain/src/vehicles/vehicles.ts
var VEHICLE_RULES = {
  garageRadius: 6,
  // m autour du point d'accès (à pied)
  storeRadius: 20,
  // m : le véhicule doit être dans la zone du garage pour être rangé
  dealerRadius: 8,
  plateLength: 7
};
var LETTERS = "ABCDEFGHJKLMNPRSTUVWXYZ";
var DIGITS = "0123456789";
function generatePlate(rng) {
  const pick = (set) => set[Math.floor(rng() * set.length) % set.length];
  return pick(LETTERS) + pick(LETTERS) + pick(DIGITS) + pick(DIGITS) + pick(DIGITS) + pick(LETTERS) + pick(LETTERS);
}
var dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
var no = (error) => ({ ok: false, error });
function canTakeOut(status, entityStillExists, playerPos, garage) {
  if (status === "destroyed") return no("VEHICLE_DESTROYED");
  if (status === "impounded") return no("VEHICLE_IMPOUNDED");
  if (status === "delivering") return no("VEHICLE_BUSY");
  if (status === "out" && entityStillExists) return no("ALREADY_OUT");
  if (dist(playerPos, garage.access) > Math.max(garage.radius, VEHICLE_RULES.garageRadius)) return no("NOT_AT_GARAGE");
  return { ok: true };
}
function canStore(status, plateOnEntity, plateOnRecord, vehiclePos, garage) {
  if (status !== "out") return no("NOT_OUT");
  if (plateOnEntity.trim().toUpperCase() !== plateOnRecord) return no("PLATE_MISMATCH");
  if (dist(vehiclePos, garage.access) > VEHICLE_RULES.storeRadius) return no("NOT_AT_GARAGE");
  return { ok: true };
}
function nearestGarage(garages, pos3, radius = VEHICLE_RULES.storeRadius) {
  let best = null;
  let bestD = Infinity;
  for (const g of garages) {
    const d = dist(pos3, g.access);
    if (d <= radius && d < bestD) {
      best = g;
      bestD = d;
    }
  }
  return best;
}

// src/server/services/vehicles.ts
var log14 = logger("vehicles");
var DAY2 = 24 * 36e5;
var outEntities = /* @__PURE__ */ new Map();
var settings4 = () => get2("vehicles");
function posOf2(src) {
  const p = serverPosition(src);
  if (!p) throw new RpcError("NO_POSITION");
  return p;
}
async function actorOf(characterId) {
  const ctx = await loadMemberContext(characterId);
  return { characterId, can: (crewId, perm) => !!ctx && ctx.crewId === crewId && ctx.can(perm) };
}
async function loadOwned(characterId, vehicleId) {
  const v = await db.single("SELECT id, owner_type, owner_id, model, plate, status, props FROM vehicles WHERE id = ?", [vehicleId]);
  if (!v) throw new RpcError("NOT_FOUND");
  const owner = { type: v.owner_type, id: Number(v.owner_id) };
  if (!canUseAsset(owner, await actorOf(characterId), "garage.access")) throw new RpcError("NO_PERMISSION");
  return v;
}
async function requireAccess(characterId, vehicleId) {
  await loadOwned(characterId, vehicleId);
}
function entityAlive(vehicleId) {
  const ent = outEntities.get(vehicleId);
  return !!ent && DoesEntityExist(ent);
}
async function list2(characterId) {
  const ctx = await loadMemberContext(characterId);
  const crewVisible = ctx && ctx.can("garage.access") ? ctx.crewId : null;
  const rows = await db.query(
    "SELECT id, owner_type, owner_id, model, plate, status, props FROM vehicles WHERE status <> 'destroyed' AND ((owner_type = 'PLAYER' AND owner_id = ?) OR (owner_type = 'CREW' AND owner_id = ?)) ORDER BY owner_type, id",
    [characterId, crewVisible ?? 0]
  );
  const labels = new Map(settings4().catalogue.map((c) => [c.id, c.label]));
  return rows.map((r) => ({ id: r.id, owner: r.owner_type, model: r.model, label: labels.get(r.model) ?? r.model, plate: r.plate, status: r.status === "out" && !entityAlive(r.id) ? "stored" : r.status }));
}
function catalogue() {
  return settings4().catalogue.filter((c) => c.enabled);
}
async function insertVehicle(owner, model, characterId, purchaseKey) {
  for (let i = 0; i < 6; i++) {
    const plate = generatePlate(Math.random);
    try {
      const id2 = await db.insert(
        "INSERT INTO vehicles (owner_type, owner_id, model, plate, props, purchased_by) VALUES (?, ?, ?, ?, ?, ?)",
        [owner.type, owner.id, model, plate, JSON.stringify({ purchaseKey }), characterId]
      );
      return { id: id2, plate };
    } catch (e) {
      if (!isDuplicate(e, "plate")) throw e;
    }
  }
  throw new RpcError("PLATE_EXHAUSTED");
}
async function staffGive(characterId, model, actorAccountId) {
  const v = await insertVehicle({ type: "PLAYER", id: characterId }, model, characterId, `staff:${actorAccountId}:${Date.now()}`);
  audit({ actorType: "ADMIN", actorId: actorAccountId, action: "staff.vehicle.give", targetType: "VEHICLE", targetId: v.id, details: { model, characterId } });
  return v;
}
async function alreadyBought(purchaseKey) {
  return db.single("SELECT id, plate FROM vehicles WHERE JSON_VALUE(props, '$.purchaseKey') = ?", [purchaseKey]);
}
async function buy(src, characterId, model, payWith, requestId2, now) {
  const s = settings4();
  if (!s.dealer || dist(posOf2(src), s.dealer) > VEHICLE_RULES.dealerRadius) throw new RpcError("NOT_AT_DEALER");
  const item = s.catalogue.find((c) => c.id === model && c.enabled);
  if (!item) throw new RpcError("NOT_FOR_SALE");
  const key = `vehicle.buy:${characterId}:${requestId2}`;
  const existing = await alreadyBought(key);
  if (existing) return { ...existing, replayed: true };
  const sink = await systemAccount("SINK");
  if (payWith === "bank") {
    const acc = await ensureAccount("PLAYER", characterId, "bank");
    const r = await post({
      idempotencyKey: key,
      reason: "vehicle.buy",
      origin: "fw-core:vehicles",
      actorCharacterId: characterId,
      postings: [{ accountId: acc, amount: -item.price }, { accountId: sink, amount: item.price }],
      metadata: { model }
    });
    if (!r.ok) throw new RpcError(r.error === "DB_ERROR" ? "INTERNAL_ERROR" : r.error);
    const v = await insertVehicle({ type: "PLAYER", id: characterId }, model, characterId, key);
    pushBalances(characterId);
    audit({ actorType: "PLAYER", actorId: characterId, action: "vehicle.buy", targetType: "VEHICLE", targetId: v.id, details: { model, price: item.price, owner: "PLAYER" } });
    return v;
  }
  return withCrewLock(characterId, async (ctx) => {
    const acc = await crewAccount(ctx.crewId);
    const spent = await debitedByActorSince(acc, characterId, now - DAY2);
    const d = decideSpend(ctx.role, "vehicle.buy", item.price, spent, ctx.policy);
    if (!d.allowed) throw new RpcError(d.reason);
    if (d.requiresApproval) throw new RpcError("NEEDS_APPROVAL");
    const r = await post({
      idempotencyKey: key,
      reason: "vehicle.buy.crew",
      origin: "fw-core:vehicles",
      actorCharacterId: characterId,
      postings: [{ accountId: acc, amount: -item.price }, { accountId: sink, amount: item.price }],
      metadata: { model, crewId: ctx.crewId }
    });
    if (!r.ok) throw new RpcError(r.error === "DB_ERROR" ? "INTERNAL_ERROR" : r.error);
    const v = await insertVehicle({ type: "CREW", id: ctx.crewId }, model, characterId, key);
    audit({ actorType: "PLAYER", actorId: characterId, action: "vehicle.buy", targetType: "VEHICLE", targetId: v.id, details: { model, price: item.price, owner: "CREW", crewId: ctx.crewId } });
    return v;
  });
}
async function takeOut(src, characterId, vehicleId, garageId) {
  const v = await loadOwned(characterId, vehicleId);
  const garage = settings4().garages.find((g) => g.id === garageId);
  if (!garage) throw new RpcError("NOT_FOUND");
  const d = canTakeOut(v.status, entityAlive(v.id), posOf2(src), garage);
  if (!d.ok) throw new RpcError(d.error);
  const session = get(src);
  const n = await db.update("UPDATE vehicles SET status = 'out', out_session_id = ? WHERE id = ? AND status IN ('stored', 'out')", [(session == null ? void 0 : session.sessionId) ?? null, v.id]);
  if (n === 0) throw new RpcError("CONFLICT_RETRY");
  const item = settings4().catalogue.find((c) => c.id === v.model);
  const type = (item == null ? void 0 : item.category) === "moto" ? "bike" : "automobile";
  const sp = garage.spawn;
  const ent = CreateVehicleServerSetter(GetHashKey(v.model), type, sp.x, sp.y, sp.z, sp.w ?? 0);
  const deadline = Date.now() + 3e3;
  while ((!ent || !DoesEntityExist(ent)) && Date.now() < deadline) await new Promise((r) => setTimeout(r, 50));
  if (!ent || !DoesEntityExist(ent)) {
    await db.update("UPDATE vehicles SET status = 'stored', out_session_id = NULL WHERE id = ?", [v.id]);
    throw new RpcError("SPAWN_FAILED");
  }
  SetVehicleNumberPlateText(ent, v.plate);
  Entity(ent).state.set("fw:veh", { id: v.id, plate: v.plate, owner: v.owner_type }, true);
  outEntities.set(v.id, ent);
  SetPedIntoVehicle(GetPlayerPed(String(src)), ent, -1);
  audit({ actorType: "PLAYER", actorId: characterId, action: "vehicle.out", targetType: "VEHICLE", targetId: v.id, details: { garageId } });
  return { netId: NetworkGetNetworkIdFromEntity(ent), plate: v.plate };
}
async function store(src, characterId) {
  const ped = GetPlayerPed(String(src));
  const ent = GetVehiclePedIsIn(ped, false);
  if (!ent) throw new RpcError("NOT_IN_VEHICLE");
  const tag = Entity(ent).state["fw:veh"];
  if (!(tag == null ? void 0 : tag.id)) throw new RpcError("NOT_OWNED");
  const v = await loadOwned(characterId, tag.id);
  const [x, y, z] = GetEntityCoords(ent);
  const garage = nearestGarage(settings4().garages, { x, y, z });
  if (!garage) throw new RpcError("NOT_AT_GARAGE");
  const d = canStore(v.status, GetVehicleNumberPlateText(ent), v.plate, { x, y, z }, garage);
  if (!d.ok) throw new RpcError(d.error);
  const n = await db.update("UPDATE vehicles SET status = 'stored', out_session_id = NULL WHERE id = ? AND status = 'out'", [v.id]);
  if (n === 0) throw new RpcError("CONFLICT_RETRY");
  outEntities.delete(v.id);
  DeleteEntity(ent);
  audit({ actorType: "PLAYER", actorId: characterId, action: "vehicle.store", targetType: "VEHICLE", targetId: v.id, details: { garageId: garage.id } });
  return { ok: true, garage: garage.label };
}
async function toggleLock(src, characterId, netId) {
  const ent = NetworkGetEntityFromNetworkId(netId);
  if (!ent || !DoesEntityExist(ent)) throw new RpcError("NOT_FOUND");
  const tag = Entity(ent).state["fw:veh"];
  if (!(tag == null ? void 0 : tag.id)) throw new RpcError("NOT_OWNED");
  await loadOwned(characterId, tag.id);
  const [x, y, z] = GetEntityCoords(ent);
  if (dist(posOf2(src), { x, y, z }) > 15) throw new RpcError("TOO_FAR");
  const locked = GetVehicleDoorLockStatus(ent) === 2;
  SetVehicleDoorsLocked(ent, locked ? 1 : 2);
  return { locked: !locked };
}
async function recoverAfterBoot3() {
  const n = await db.update("UPDATE vehicles SET status = 'stored', out_session_id = NULL WHERE status = 'out'");
  if (n > 0) log14.info("vehicles returned to garage after boot", { count: n });
}
on("entityRemoved", (ent) => {
  for (const [vehicleId, e] of outEntities) {
    if (e !== ent) continue;
    outEntities.delete(vehicleId);
    db.update("UPDATE vehicles SET status = 'stored', out_session_id = NULL WHERE id = ? AND status = 'out'", [vehicleId]).catch((err) => log14.error("entityRemoved update failed", String(err)));
  }
});

// src/server/services/items.ts
var log15 = logger("items");
var cache = /* @__PURE__ */ new Map();
async function load2() {
  const rows = await db.query("SELECT name, label, weight, type, data, image, stackable, usable, enabled FROM items");
  const next = /* @__PURE__ */ new Map();
  for (const r of rows) {
    let data = {};
    try {
      data = JSON.parse(r.data);
    } catch {
    }
    next.set(r.name, { name: r.name, label: r.label, weight: Number(r.weight), type: r.type, data, image: r.image, stackable: !!r.stackable, usable: !!r.usable, enabled: !!r.enabled });
  }
  cache = next;
  log15.info("items loaded", { count: cache.size });
}
function defs2() {
  return cache;
}
function get3(name) {
  return cache.get(name);
}
var TYPES = ["objects", "consumable", "weapon", "ammo", "gpb", "drugs", "clothes", "keys"];
function listForStaff(src) {
  requirePerm(src, "gestion.items");
  return [...cache.values()].sort((a, b) => a.label.localeCompare(b.label));
}
async function save2(src, input) {
  const acc = requirePerm(src, "gestion.items");
  if (!TYPES.includes(input.type)) throw new RpcError("INVALID_TYPE");
  if (input.image !== "" && !/^(https:\/\/[^\s"'<>]{3,500}|[a-zA-Z0-9_\-./]{3,300})$/.test(input.image)) throw new RpcError("INVALID_IMAGE");
  await db.update(
    `INSERT INTO items (name, label, weight, type, data, image, stackable, usable, enabled) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON DUPLICATE KEY UPDATE label = VALUES(label), weight = VALUES(weight), type = VALUES(type), data = VALUES(data), image = VALUES(image),
      stackable = VALUES(stackable), usable = VALUES(usable), enabled = VALUES(enabled), updated_at = UTC_TIMESTAMP(3)`,
    [input.name, input.label, input.weight, input.type, JSON.stringify(input.data), input.image || null, input.stackable ? 1 : 0, input.usable ? 1 : 0, input.enabled ? 1 : 0]
  );
  audit({ actorType: "ADMIN", actorId: acc, action: "gestion.item.save", targetType: "ITEM", targetId: input.name, details: { label: input.label, type: input.type } });
  await load2();
  return listForStaff(src);
}
async function disable(src, name) {
  const acc = requirePerm(src, "gestion.items");
  const n = await db.update("UPDATE items SET enabled = 0, updated_at = UTC_TIMESTAMP(3) WHERE name = ?", [name]);
  if (n === 0) throw new RpcError("NOT_FOUND");
  audit({ actorType: "ADMIN", actorId: acc, action: "gestion.item.disable", targetType: "ITEM", targetId: name });
  await load2();
  return listForStaff(src);
}

// ../../../../packages/domain/src/inventory/inventory.ts
var COLUMNS = 4;
var fail3 = (error) => ({ ok: false, error });
function categoryOf(def2) {
  if (def2.type === "weapon") return "weapons";
  if (def2.type === "clothes") return "clothes";
  if (def2.type === "keys") return "keys";
  return "items";
}
var hasMeta = (m) => Object.keys(m).length > 0;
var at = (slots, c, x, y) => slots.findIndex((s) => s.category === c && s.x === x && s.y === y);
function weightOf(slots, defs3) {
  var _a;
  let w = 0;
  for (const s of slots) w += (((_a = defs3.get(s.name)) == null ? void 0 : _a.weight) ?? 0) * s.count;
  return Math.round(w * 1e3) / 1e3;
}
function firstFree(slots, c) {
  for (let y = 0; ; y++) for (let x = 0; x < COLUMNS; x++) if (at(slots, c, x, y) === -1) return { x, y };
}
function add(slots, defs3, name, count, maxWeight, meta = {}) {
  const def2 = defs3.get(name);
  if (!def2) return fail3("UNKNOWN_ITEM");
  if (!Number.isSafeInteger(count) || count <= 0) return fail3("INVALID_COUNT");
  if (weightOf(slots, defs3) + def2.weight * count > maxWeight + 1e-9) return fail3("TOO_HEAVY");
  const c = categoryOf(def2);
  const out = slots.map((s) => ({ ...s }));
  if (def2.stackable && !hasMeta(meta)) {
    const pile = out.find((s) => s.name === name && !hasMeta(s.meta));
    if (pile) {
      pile.count += count;
      return { ok: true, value: out };
    }
    const p = firstFree(out, c);
    out.push({ name, count, category: c, ...p, meta: {} });
    return { ok: true, value: out };
  }
  for (let i = 0; i < count; i++) out.push({ name, count: 1, category: c, ...firstFree(out, c), meta: { ...meta } });
  return { ok: true, value: out };
}
function remove(slots, name, count, from) {
  if (!Number.isSafeInteger(count) || count <= 0) return fail3("INVALID_COUNT");
  const out = slots.map((s) => ({ ...s }));
  if (from) {
    const i = at(out, from.category, from.x, from.y);
    if (i === -1 || out[i].name !== name) return fail3("NOT_FOUND");
    if (out[i].count < count) return fail3("NOT_ENOUGH");
    out[i].count -= count;
    return { ok: true, value: out.filter((s) => s.count > 0) };
  }
  let left = count;
  for (const s of out) {
    if (s.name !== name || hasMeta(s.meta) || left === 0) continue;
    const take = Math.min(s.count, left);
    s.count -= take;
    left -= take;
  }
  if (left > 0) return fail3("NOT_ENOUGH");
  return { ok: true, value: out.filter((s) => s.count > 0) };
}
function move(slots, defs3, c, from, to) {
  var _a;
  if (!Number.isInteger(to.x) || to.x < 0 || to.x >= COLUMNS || !Number.isInteger(to.y) || to.y < 0 || to.y > 500) return fail3("INVALID_POSITION");
  const out = slots.map((s) => ({ ...s }));
  const i = at(out, c, from.x, from.y);
  if (i === -1) return fail3("NOT_FOUND");
  if (from.x === to.x && from.y === to.y) return { ok: true, value: out };
  const j = at(out, c, to.x, to.y);
  if (j === -1) {
    out[i].x = to.x;
    out[i].y = to.y;
    return { ok: true, value: out };
  }
  const a = out[i], b = out[j];
  if (a.name === b.name && ((_a = defs3.get(a.name)) == null ? void 0 : _a.stackable) && !hasMeta(a.meta) && !hasMeta(b.meta)) {
    b.count += a.count;
    out.splice(i, 1);
    return { ok: true, value: out };
  }
  [a.x, a.y, b.x, b.y] = [b.x, b.y, a.x, a.y];
  return { ok: true, value: out };
}
function split(slots, c, from, count) {
  const out = slots.map((s) => ({ ...s }));
  const i = at(out, c, from.x, from.y);
  if (i === -1) return fail3("NOT_FOUND");
  if (!Number.isSafeInteger(count) || count <= 0 || count >= out[i].count) return fail3("INVALID_COUNT");
  out[i].count -= count;
  out.push({ name: out[i].name, count, category: c, ...firstFree(out, c), meta: {} });
  return { ok: true, value: out };
}
function slotAt(slots, c, x, y) {
  const i = at(slots, c, x, y);
  return i === -1 ? void 0 : slots[i];
}
function isConsistent(slots) {
  const seen = /* @__PURE__ */ new Set();
  for (const s of slots) {
    if (!Number.isSafeInteger(s.count) || s.count <= 0 || s.x < 0 || s.x >= COLUMNS || s.y < 0) return false;
    const k = `${s.category}:${s.x}:${s.y}`;
    if (seen.has(k)) return false;
    seen.add(k);
  }
  return true;
}

// ../../../../packages/domain/src/security/schema.ts
var fail4 = (path, msg) => ({ ok: false, error: `${path || "payload"}: ${msg}` });
function str(opts) {
  return {
    parse(v, path = "") {
      if (typeof v !== "string") return fail4(path, "string expected");
      const s = opts.trim ? v.trim() : v;
      if (s.length < (opts.min ?? 0) || s.length > opts.max) return fail4(path, `length must be ${opts.min ?? 0}..${opts.max}`);
      if (opts.pattern && !opts.pattern.test(s)) return fail4(path, "invalid format");
      return { ok: true, value: s };
    }
  };
}
function int(opts) {
  return {
    parse(v, path = "") {
      if (typeof v !== "number" || !Number.isSafeInteger(v)) return fail4(path, "integer expected");
      if (v < opts.min || v > opts.max) return fail4(path, `must be ${opts.min}..${opts.max}`);
      return { ok: true, value: v };
    }
  };
}
function num(opts) {
  return {
    parse(v, path = "") {
      if (typeof v !== "number" || !Number.isFinite(v)) return fail4(path, "number expected");
      if (v < opts.min || v > opts.max) return fail4(path, `must be ${opts.min}..${opts.max}`);
      return { ok: true, value: v };
    }
  };
}
function bool() {
  return { parse: (v, path = "") => typeof v === "boolean" ? { ok: true, value: v } : fail4(path, "boolean expected") };
}
function literal(...values2) {
  return {
    parse: (v, path = "") => typeof v === "string" && values2.includes(v) ? { ok: true, value: v } : fail4(path, `one of ${values2.join("|")} expected`)
  };
}
function optional(s) {
  return { parse: (v, path = "") => v === void 0 || v === null ? { ok: true, value: void 0 } : s.parse(v, path) };
}
function array(item, opts) {
  return {
    parse(v, path = "") {
      if (!Array.isArray(v)) return fail4(path, "array expected");
      if (v.length > opts.max) return fail4(path, `at most ${opts.max} items`);
      const out = [];
      for (let i = 0; i < v.length; i++) {
        const r = item.parse(v[i], `${path}[${i}]`);
        if (!r.ok) return r;
        out.push(r.value);
      }
      return { ok: true, value: out };
    }
  };
}
function json(opts) {
  return {
    parse(v, path = "") {
      if (v === null || typeof v !== "object" || Array.isArray(v)) return fail4(path, "object expected");
      let size;
      try {
        size = JSON.stringify(v).length;
      } catch {
        return fail4(path, "not serializable");
      }
      if (size > opts.maxBytes) return fail4(path, `larger than ${opts.maxBytes} bytes`);
      return { ok: true, value: v };
    }
  };
}
function obj(shape) {
  const keys = Object.keys(shape);
  return {
    parse(v, path = "") {
      if (v === null || typeof v !== "object" || Array.isArray(v)) return fail4(path, "object expected");
      for (const k of Object.keys(v)) if (!keys.includes(k)) return fail4(path, `unexpected key "${k}"`);
      const out = {};
      for (const k of keys) {
        const r = shape[k].parse(v[k], path ? `${path}.${k}` : k);
        if (!r.ok) return r;
        if (r.value !== void 0) out[k] = r.value;
      }
      return { ok: true, value: out };
    }
  };
}
var requestId = () => str({ min: 8, max: 64, pattern: /^[A-Za-z0-9_-]+$/ });
var money = (max = 1e9) => int({ min: 1, max });

// ../../../../packages/domain/src/character/appearance.ts
var FACE_FEATURES = 20;
var HEAD_COUNT = 46;
var OVERLAYS = 13;
var COLORS = 64;
var unit = () => num({ min: 0, max: 1 });
var appearanceSchema = obj({
  v: literal("1"),
  model: literal("m", "f"),
  heritage: obj({
    mother: int({ min: 0, max: HEAD_COUNT - 1 }),
    father: int({ min: 0, max: HEAD_COUNT - 1 }),
    shapeMix: unit(),
    skinMix: unit()
  }),
  face: array(num({ min: -1, max: 1 }), { max: FACE_FEATURES }),
  eyeColor: int({ min: 0, max: 31 }),
  hair: obj({ style: int({ min: 0, max: 255 }), color: int({ min: 0, max: COLORS - 1 }), highlight: int({ min: 0, max: COLORS - 1 }) }),
  overlays: array(obj({
    id: int({ min: 0, max: OVERLAYS - 1 }),
    style: int({ min: 0, max: 255 }),
    opacity: unit(),
    color: int({ min: 0, max: COLORS - 1 })
  }), { max: OVERLAYS }),
  clothes: array(obj({
    component: int({ min: 0, max: 11 }),
    drawable: int({ min: 0, max: 1023 }),
    texture: int({ min: 0, max: 63 })
  }), { max: 12 }),
  props: array(obj({
    prop: int({ min: 0, max: 7 }),
    drawable: int({ min: -1, max: 1023 }),
    // -1 = aucun accessoire
    texture: int({ min: 0, max: 63 })
  }), { max: 8 })
});
function validateAppearance(input) {
  const r = appearanceSchema.parse(input);
  if (!r.ok) return r;
  const a = r.value;
  const unique = (xs) => new Set(xs).size === xs.length;
  if (!unique(a.overlays.map((o) => o.id))) return { ok: false, error: "overlays: duplicate id" };
  if (!unique(a.clothes.map((c) => c.component))) return { ok: false, error: "clothes: duplicate component" };
  if (!unique(a.props.map((p) => p.prop))) return { ok: false, error: "props: duplicate prop" };
  return { ok: true, value: a };
}

// ../../../../packages/domain/src/inventory/clothing.ts
var CLOTHING_CATEGORIES = {
  torso2: { item: "top", label: "Haut", kind: "component", id: 11, image: "torso2" },
  undershirt: { item: "top", label: "Sous-haut", kind: "component", id: 8, image: "undershirt" },
  torso: { item: "top", label: "Bras", kind: "component", id: 3, image: "torso" },
  pants: { item: "bottom", label: "Bas", kind: "component", id: 4, image: "leg" },
  shoes: { item: "shoe", label: "Chaussures", kind: "component", id: 6, image: "shoes" },
  bag: { item: "bag", label: "Sac", kind: "component", id: 5, image: "bag" },
  accessory: { item: "accessory", label: "Cou", kind: "component", id: 7, image: "accessory" },
  mask: { item: "mask", label: "Masque", kind: "component", id: 1, image: "mask" },
  hat: { item: "hat", label: "Chapeau", kind: "prop", id: 0, image: "hat" },
  glasses: { item: "glasses", label: "Lunettes", kind: "prop", id: 1, image: "glasses" }
};
function isCategory(c) {
  return Object.prototype.hasOwnProperty.call(CLOTHING_CATEGORIES, c);
}
var NAKED = {
  m: { 1: 0, 3: 15, 4: 61, 5: 0, 6: 34, 7: 0, 8: 15, 9: 0, 10: 0, 11: 15 },
  f: { 1: 0, 3: 15, 4: 15, 5: 0, 6: 35, 7: 0, 8: 15, 9: 0, 10: 0, 11: 15 }
};
function nakedPart(model, kind, id2) {
  if (kind === "prop") return { kind, id: id2, drawable: -1, texture: 0 };
  return { kind, id: id2, drawable: NAKED[model][id2] ?? 0, texture: 0 };
}
function wear(a, parts) {
  const clothes = a.clothes.map((c) => ({ ...c }));
  const props = a.props.map((p) => ({ ...p }));
  for (const p of parts) {
    if (p.kind === "component") {
      const i = clothes.findIndex((c) => c.component === p.id);
      const v = { component: p.id, drawable: p.drawable, texture: p.texture };
      if (i >= 0) clothes[i] = v;
      else clothes.push(v);
    } else {
      const i = props.findIndex((x) => x.prop === p.id);
      const v = { prop: p.id, drawable: p.drawable, texture: p.texture };
      if (i >= 0) props[i] = v;
      else props.push(v);
    }
  }
  return { ...a, clothes, props };
}
function takeOff(a, parts) {
  return wear(a, parts.map((p) => nakedPart(a.model, p.kind, p.id)));
}
function outfitOf(a) {
  return [
    ...a.clothes.filter((c) => c.component !== 2 && c.component !== 0).map((c) => ({ kind: "component", id: c.component, drawable: c.drawable, texture: c.texture })),
    ...a.props.map((p) => ({ kind: "prop", id: p.prop, drawable: p.drawable, texture: p.texture }))
  ];
}
function partsOf(meta) {
  const raw = meta.parts;
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > 20) return null;
  const out = [];
  for (const r of raw) {
    const kind = r == null ? void 0 : r.kind;
    const id2 = Number(r == null ? void 0 : r.id), drawable = Number(r == null ? void 0 : r.drawable), texture = Number(r == null ? void 0 : r.texture);
    if (kind !== "component" && kind !== "prop") return null;
    if (![id2, drawable, texture].every(Number.isInteger)) return null;
    if (kind === "component" && (id2 < 0 || id2 > 11 || id2 === 2 || drawable < 0 || drawable > 1023)) return null;
    if (kind === "prop" && (id2 < 0 || id2 > 7 || drawable < -1 || drawable > 1023)) return null;
    if (texture < 0 || texture > 63) return null;
    out.push({ kind, id: id2, drawable, texture });
  }
  return out;
}

// src/server/services/clothes.ts
var log16 = logger("clothes");
var PRICE_KEY = {
  torso2: "priceTorso2",
  undershirt: "priceUndershirt",
  torso: "priceTorso",
  pants: "pricePants",
  shoes: "priceShoes",
  bag: "priceBag",
  accessory: "priceAccessory",
  mask: "priceMask",
  hat: "priceHat",
  glasses: "priceGlasses",
  outfit: "priceOutfit"
};
function priceOf(c) {
  const v = Number(get2("clothes")[PRICE_KEY[c]]);
  return Number.isSafeInteger(v) && v >= 0 ? v : 0;
}
function requireShop(src) {
  const pos3 = serverPosition(src);
  if (!pos3) throw new RpcError("NOT_AT_SHOP");
  const shop2 = get2("clothes").shops.find((s) => s.position && distance(pos3, { ...s.position, heading: 0 }) <= s.radius + 2);
  if (!shop2) throw new RpcError("NOT_AT_SHOP");
  return shop2;
}
async function appearanceOf(characterId) {
  const row = await db.single("SELECT appearance FROM characters WHERE id = ?", [characterId]);
  if (!row) throw new RpcError("NOT_FOUND");
  const r = validateAppearance(JSON.parse(row.appearance));
  if (!r.ok) {
    log16.error("stored appearance invalid", { characterId, error: r.error });
    throw new RpcError("APPEARANCE_INVALID");
  }
  return r.value;
}
async function saveAppearance(characterId, a) {
  const r = validateAppearance(a);
  if (!r.ok) throw new RpcError("APPEARANCE_INVALID");
  await db.update("UPDATE characters SET appearance = ? WHERE id = ?", [JSON.stringify(r.value), characterId]);
  const src = srcOf(characterId);
  if (src !== null) emitNet("fw:appearance:set", src, r.value);
}
var giveItem = async () => {
  throw new RpcError("INTERNAL_ERROR");
};
function setGiver(fn) {
  giveItem = fn;
}
async function payThenGive(characterId, amount, key, reason, item, meta) {
  if (amount > 0) {
    const r = await charge(characterId, "cash", amount, reason, key, "fw-core:clothes");
    if (!r.ok) throw new RpcError(r.error === "DB_ERROR" ? "INTERNAL_ERROR" : r.error);
    if (r.replayed) return { ok: true, replayed: true };
  }
  try {
    await giveItem(characterId, item, 1, meta);
  } catch (e) {
    if (amount > 0) {
      const cash = await ensureAccount("PLAYER", characterId, "cash");
      await post({
        idempotencyKey: `${key}:refund`,
        reason: `${reason}.refund`,
        origin: "fw-core:clothes",
        actorCharacterId: characterId,
        postings: [{ accountId: await systemAccount("SINK"), amount: -amount }, { accountId: cash, amount }]
      }).catch((err) => log16.error("refund failed", { characterId, key, err: String(err) }));
      pushBalances(characterId);
    }
    throw e;
  }
  return { ok: true };
}
async function buy2(src, characterId, category, drawable, texture, requestId2) {
  if (!isCategory(category)) throw new RpcError("INVALID_CATEGORY");
  const shop2 = requireShop(src);
  const c = CLOTHING_CATEGORIES[category];
  const a = await appearanceOf(characterId);
  const part = { kind: c.kind, id: c.id, drawable, texture };
  const price2 = priceOf(category);
  const meta = { label: `${c.label} n\xB0${drawable}${texture ? `-${texture}` : ""}`, model: a.model, category, parts: [part] };
  const r = await payThenGive(characterId, price2, `clothes.buy:${characterId}:${requestId2}`, "clothes.buy", c.item, meta);
  if (!r.replayed) audit({ actorType: "PLAYER", actorId: characterId, action: "clothes.buy", targetType: "ITEM", targetId: c.item, details: { shop: shop2.id, category, drawable, texture, price: price2 } });
  return { ...r, price: price2 };
}
async function buyOutfit(src, characterId, name, requestId2) {
  const shop2 = requireShop(src);
  const a = await appearanceOf(characterId);
  const price2 = priceOf("outfit");
  const meta = { label: name || "Tenue", renamed: name || void 0, model: a.model, category: "outfit", parts: outfitOf(a) };
  const r = await payThenGive(characterId, price2, `clothes.outfit:${characterId}:${requestId2}`, "clothes.outfit", "outfit", meta);
  if (!r.replayed) audit({ actorType: "PLAYER", actorId: characterId, action: "clothes.outfit", targetType: "ITEM", targetId: "outfit", details: { shop: shop2.id, price: price2 } });
  return { ...r, price: price2 };
}
function current(characterId) {
  return appearanceOf(characterId);
}
async function toggle(characterId, meta) {
  const parts = partsOf(meta);
  if (!parts) throw new RpcError("INVALID_ITEM");
  const a = await appearanceOf(characterId);
  if (meta.model !== a.model) throw new RpcError("WRONG_MODEL");
  const worn = meta.worn === true;
  await saveAppearance(characterId, worn ? takeOff(a, parts) : wear(a, parts));
  return !worn;
}

// ../../../../packages/domain/src/character/needs.ts
var clamp = (n) => Math.max(0, Math.min(100, Math.round(n * 100) / 100));
var FULL = { hunger: 100, thirst: 100 };
function parseNeeds(raw) {
  const r = raw ?? {};
  const h = Number(r.hunger), t = Number(r.thirst);
  return { hunger: Number.isFinite(h) ? clamp(h) : 100, thirst: Number.isFinite(t) ? clamp(t) : 100 };
}
function decay(n, rates, minutes) {
  return { hunger: clamp(n.hunger - rates.hungerPerMinute * minutes), thirst: clamp(n.thirst - rates.thirstPerMinute * minutes) };
}
function consume(n, data) {
  const h = Number(data.hunger) || 0, t = Number(data.thirst) || 0;
  return { hunger: clamp(n.hunger + h), thirst: clamp(n.thirst + t) };
}
var isStarving = (n) => n.hunger <= 0 || n.thirst <= 0;

// src/server/services/needs.ts
var log17 = logger("needs");
var state = /* @__PURE__ */ new Map();
var ticks = 0;
var settings5 = () => get2("gameplay");
function get4(characterId) {
  return state.get(characterId) ?? FULL;
}
function push2(characterId) {
  const src = srcOf(characterId);
  if (src === null) return;
  const s = settings5();
  emitNet("fw:needs", src, { ...get4(characterId), enabled: s.needsEnabled !== false });
}
async function load3(characterId) {
  const row = await db.single("SELECT needs FROM characters WHERE id = ?", [characterId]);
  state.set(characterId, parseNeeds((row == null ? void 0 : row.needs) ? JSON.parse(row.needs) : null));
  push2(characterId);
}
async function save3(characterId) {
  const n = state.get(characterId);
  if (!n) return;
  await db.update("UPDATE characters SET needs = ? WHERE id = ?", [JSON.stringify(n), characterId]);
}
async function unload2(characterId) {
  await save3(characterId).catch((e) => log17.warn("save failed", { characterId, err: String(e) }));
  state.delete(characterId);
}
function consume2(characterId, data) {
  state.set(characterId, consume(get4(characterId), data));
  push2(characterId);
}
function start5() {
  setInterval(() => {
    const s = settings5();
    ticks++;
    for (const sess of all()) {
      if (!sess.characterId) continue;
      if (!state.has(sess.characterId)) continue;
      if (s.needsEnabled !== false) {
        const next = decay(get4(sess.characterId), s, 1);
        state.set(sess.characterId, next);
        if (isStarving(next) && s.needsDamage > 0) emitNet("fw:needs:damage", sess.src, s.needsDamage);
      }
      push2(sess.characterId);
    }
    if (ticks % 5 === 0) {
      for (const id2 of state.keys()) save3(id2).catch((e) => log17.warn("save failed", { id: id2, err: String(e) }));
    }
  }, 6e4);
}

// src/server/services/properties.ts
var log18 = logger("properties");
var DAY3 = 24 * 36e5;
var settings6 = () => get2("properties");
var defOf = (key) => settings6().list.find((p) => p.id === key);
var inside = /* @__PURE__ */ new Map();
var insideExit = /* @__PURE__ */ new Map();
function customOf(r, d) {
  var _a;
  let c = { style: null, upgrades: [] };
  try {
    if (r.customization) c = { style: null, upgrades: [], ...JSON.parse(r.customization) };
  } catch {
  }
  if (c.style === null && ((_a = d == null ? void 0 : d.styles) == null ? void 0 : _a.length)) c.style = d.styles[0].id;
  return c;
}
var toOwned = (r) => ({ id: Number(r.id), catalogKey: r.catalog_key, ownerType: r.owner_type, ownerId: Number(r.owner_id) });
var dist3 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
function posOf3(src) {
  const p = serverPosition(src);
  if (!p) throw new RpcError("NO_POSITION");
  return p;
}
async function ownedRow(id2) {
  const r = await db.single("SELECT id, catalog_key, owner_type, owner_id, purchase_price, customization FROM owned_properties WHERE id = ?", [id2]);
  if (!r) throw new RpcError("NOT_FOUND");
  return r;
}
async function requireAccess2(characterId, r) {
  if (r.owner_type === "PLAYER") {
    if (Number(r.owner_id) !== characterId) throw new RpcError("NO_ACCESS");
    return;
  }
  const ctx = await loadMemberContext(characterId);
  if (!ctx || ctx.crewId !== Number(r.owner_id)) throw new RpcError("NO_ACCESS");
}
async function mine(characterId) {
  const ctx = await loadMemberContext(characterId);
  const rows = await db.query(
    "SELECT id, catalog_key, owner_type, owner_id, purchase_price, customization FROM owned_properties WHERE (owner_type = 'PLAYER' AND owner_id = ?) OR (owner_type = 'CREW' AND owner_id = ?) ORDER BY id",
    [characterId, (ctx == null ? void 0 : ctx.crewId) ?? 0]
  );
  return rows.map((r) => {
    const d = defOf(r.catalog_key);
    return {
      id: Number(r.id),
      catalogKey: r.catalog_key,
      label: (d == null ? void 0 : d.label) ?? r.catalog_key,
      type: (d == null ? void 0 : d.type) ?? "apartment",
      owner: r.owner_type,
      entrance: (d == null ? void 0 : d.entrance) ?? null,
      minLevel: (d == null ? void 0 : d.minLevel) ?? 0,
      custom: customOf(r, d),
      stashWeight: d ? stashWeightOf(d, customOf(r, d)) : 0,
      paid: Number(r.purchase_price),
      resale: resaleValue(Number(r.purchase_price), settings6().resalePercent),
      canSell: r.owner_type === "PLAYER" ? Number(r.owner_id) === characterId : !!(ctx == null ? void 0 : ctx.can("property.sell"))
    };
  });
}
async function pay(characterId, payer, amount, key, reason, meta, now) {
  if (amount <= 0) return;
  const sink = await systemAccount("SINK");
  if (payer === "PLAYER") {
    const acc2 = await ensureAccount("PLAYER", characterId, "bank");
    const r2 = await post({
      idempotencyKey: key,
      reason,
      origin: "fw-core:properties",
      actorCharacterId: characterId,
      postings: [{ accountId: acc2, amount: -amount }, { accountId: sink, amount }],
      metadata: meta
    });
    if (!r2.ok) throw new RpcError(r2.error === "DB_ERROR" ? "INTERNAL_ERROR" : r2.error);
    pushBalances(characterId);
    return;
  }
  const ctx = await loadMemberContext(characterId);
  if (!ctx) throw new RpcError("NOT_IN_CREW");
  const acc = await crewAccount(ctx.crewId);
  const spent = await debitedByActorSince(acc, characterId, now - DAY3);
  const decision = decideSpend(ctx.role, "property.buy", amount, spent, ctx.policy);
  if (!decision.allowed) throw new RpcError(decision.reason);
  if (decision.requiresApproval) throw new RpcError("NEEDS_APPROVAL");
  const r = await post({
    idempotencyKey: key,
    reason: `${reason}.crew`,
    origin: "fw-core:properties",
    actorCharacterId: characterId,
    postings: [{ accountId: acc, amount: -amount }, { accountId: sink, amount }],
    metadata: { ...meta, crewId: ctx.crewId }
  });
  if (!r.ok) throw new RpcError(r.error === "DB_ERROR" ? "INTERNAL_ERROR" : r.error);
}
async function buy3(src, characterId, catalogKey, payWith, requestId2, now, custom = { style: null, upgrades: [] }) {
  const d = defOf(catalogKey);
  if (!d) throw new RpcError("NOT_FOR_SALE");
  if ((d.minLevel ?? 0) > 0 && await levelOf2(characterId) < (d.minLevel ?? 0)) throw new RpcError("LEVEL_TOO_LOW");
  const cv = validateCustomization(d, custom);
  if (!cv.ok) throw new RpcError(cv.error);
  const price2 = purchasePrice(d, cv.value);
  const key = `property.buy:${characterId}:${requestId2}`;
  const owned = async (ownerType, ownerId) => (await db.query("SELECT id, catalog_key, owner_type, owner_id, purchase_price, customization FROM owned_properties WHERE owner_type = ? AND owner_id = ?", [ownerType, ownerId])).map(toOwned);
  const insert = async (ownerType, ownerId) => {
    try {
      return await db.insert(
        "INSERT INTO owned_properties (catalog_key, owner_type, owner_id, purchase_price, purchase_key, purchased_by, customization) VALUES (?, ?, ?, ?, ?, ?, ?)",
        [catalogKey, ownerType, ownerId, price2, key, characterId, JSON.stringify(cv.value)]
      );
    } catch (e) {
      if (isDuplicate(e, "uq_purchase_key")) return null;
      throw e;
    }
  };
  const run = async (ownerType, ownerId) => {
    const err = canBuy(d, ownerType, await owned(ownerType, ownerId), settings6().maxPerOwner);
    if (err) throw new RpcError(err);
    await pay(characterId, ownerType, price2, key, "property.buy", { catalogKey, custom: cv.value }, now);
    const id2 = await insert(ownerType, ownerId);
    audit({ actorType: "PLAYER", actorId: characterId, action: "property.buy", targetType: "PROPERTY", targetId: id2 ?? catalogKey, details: { catalogKey, price: price2, owner: ownerType, custom: cv.value } });
    return { id: id2, price: price2, replayed: id2 === null };
  };
  if (payWith === "bank") return run("PLAYER", characterId);
  return withCrewLock(characterId, (ctx) => run("CREW", ctx.crewId));
}
async function customize(characterId, ownedId, custom, requestId2, now) {
  const r = await ownedRow(ownedId);
  const d = defOf(r.catalog_key);
  if (!d) throw new RpcError("NOT_FOUND");
  if (r.owner_type === "PLAYER" && Number(r.owner_id) !== characterId) throw new RpcError("NO_ACCESS");
  if (r.owner_type === "CREW") {
    const ctx = await loadMemberContext(characterId);
    if (!ctx || ctx.crewId !== Number(r.owner_id) || !ctx.can("property.buy")) throw new RpcError("NO_PERMISSION");
  }
  const from = customOf(r, d);
  const cv = validateCustomization(d, mergeUpgrades(from, custom));
  if (!cv.ok) throw new RpcError(cv.error);
  const cost = customizationCost(d, from, cv.value);
  const key = `property.custom:${ownedId}:${requestId2}`;
  await pay(characterId, r.owner_type, cost, key, "property.custom", { ownedId, custom: cv.value }, now);
  await db.update("UPDATE owned_properties SET customization = ? WHERE id = ?", [JSON.stringify(cv.value), ownedId]);
  audit({ actorType: "PLAYER", actorId: characterId, action: "property.customize", targetType: "PROPERTY", targetId: ownedId, details: { cost, custom: cv.value } });
  return { ok: true, cost };
}
async function agency(characterId) {
  const ctx = await loadMemberContext(characterId);
  const bal = await balances(characterId);
  const crewBank = ctx && ctx.can("bank.view") ? await balance(await crewAccount(ctx.crewId)) : null;
  return {
    properties: settings6().list.filter((p) => p.enabled).map((p) => ({
      id: p.id,
      label: p.label,
      type: p.type,
      price: p.price,
      entrance: p.entrance,
      stashWeight: p.stashWeight,
      crewAllowed: p.crewAllowed,
      minLevel: p.minLevel ?? 0,
      styles: (p.styles ?? []).map((s) => ({ id: s.id, label: s.label, price: s.price })),
      upgrades: p.upgrades ?? []
    })),
    owned: await mine(characterId),
    level: await levelOf2(characterId),
    bank: bal.bank,
    crew: ctx ? { canBuy: ctx.can("property.buy"), bank: crewBank } : null,
    resalePercent: settings6().resalePercent
  };
}
async function sell(characterId, ownedId) {
  const r = await ownedRow(ownedId);
  if (r.owner_type === "PLAYER" && Number(r.owner_id) !== characterId) throw new RpcError("NO_ACCESS");
  if (r.owner_type === "CREW") {
    const ctx = await loadMemberContext(characterId);
    if (!ctx || ctx.crewId !== Number(r.owner_id) || !ctx.can("property.sell")) throw new RpcError("NO_PERMISSION");
  }
  for (const [, i] of inside) if (i.ownedId === ownedId) throw new RpcError("OCCUPIED");
  const stash = await db.single("SELECT slots FROM inventories WHERE owner_type = 'STASH' AND owner_id = ?", [ownedId]);
  if (stash && JSON.parse(stash.slots).length > 0) throw new RpcError("STASH_NOT_EMPTY");
  const refund = resaleValue(Number(r.purchase_price), settings6().resalePercent);
  const n = await db.update("DELETE FROM owned_properties WHERE id = ?", [ownedId]);
  if (n === 0) throw new RpcError("CONFLICT_RETRY");
  const key = `property.sell:${ownedId}`;
  if (refund > 0) {
    const pr = r.owner_type === "PLAYER" ? await reward(Number(r.owner_id), refund, "property.sell", key, "fw-core:properties") : await rewardCrew(Number(r.owner_id), refund, "property.sell", key, "fw-core:properties");
    if (!pr.ok) log18.error("resale payout failed", { ownedId, refund });
  }
  audit({ actorType: "PLAYER", actorId: characterId, action: "property.sell", targetType: "PROPERTY", targetId: ownedId, details: { catalogKey: r.catalog_key, refund, owner: r.owner_type } });
  return { ok: true, refund };
}
function teleport(src, p) {
  SetEntityCoords(GetPlayerPed(String(src)), p.x, p.y, p.z, false, false, false, false);
}
async function enter(src, characterId, ownedId) {
  const r = await ownedRow(ownedId);
  await requireAccess2(characterId, r);
  const d = defOf(r.catalog_key);
  if (!d) throw new RpcError("NOT_FOUND");
  if (dist3(posOf3(src), d.entrance) > PROPERTY_RULES.doorRadius + 1) throw new RpcError("TOO_FAR");
  if (GetVehiclePedIsIn(GetPlayerPed(String(src)), false)) throw new RpcError("IN_VEHICLE");
  SetPlayerRoutingBucket(String(src), bucketOf(ownedId));
  const custom = customOf(r, d);
  const interior = interiorOf(d, custom);
  teleport(src, interior);
  inside.set(src, { ownedId, catalogKey: r.catalog_key });
  const exit2 = interior === d.interior ? d.exit ?? d.interior : interior;
  insideExit.set(src, exit2);
  emitNet("fw:property:inside", src, { ownedId, label: d.label, type: d.type, exit: exit2, stash: d.stashWeight > 0, heists: d.type === "hideout", board: boardOfProperty(d.type) });
  return { ok: true };
}
function exit(src, force = false) {
  const i = inside.get(src);
  if (!i) throw new RpcError("NOT_INSIDE");
  const d = defOf(i.catalogKey);
  const exitPos = insideExit.get(src) ?? (d ? d.exit ?? d.interior : null);
  if (!force && exitPos && dist3(posOf3(src), exitPos) > PROPERTY_RULES.interiorExitRadius + 1) throw new RpcError("TOO_FAR");
  inside.delete(src);
  insideExit.delete(src);
  SetPlayerRoutingBucket(String(src), 0);
  if (d) teleport(src, d.entrance);
  emitNet("fw:property:inside", src, null);
  return { ok: true };
}
function insideOf(src) {
  const i = inside.get(src);
  return i ? { ...i, def: defOf(i.catalogKey) } : null;
}
function occupants(ownedId) {
  return [...inside].filter(([, i]) => i.ownedId === ownedId).map(([src]) => src);
}
async function checkStash(src, characterId, ownedId) {
  const i = inside.get(src);
  if (!i || i.ownedId !== ownedId) throw new RpcError("NOT_INSIDE");
  const r = await ownedRow(ownedId);
  await requireAccess2(characterId, r);
  const d = defOf(i.catalogKey);
  if (!d || d.stashWeight <= 0) throw new RpcError("NO_STASH");
  return { maxWeight: stashWeightOf(d, customOf(r, d)), label: `Coffre \xB7 ${d.label}` };
}
async function onDrop(src, characterId) {
  const i = inside.get(src);
  inside.delete(src);
  if (!i || !characterId) return;
  const d = defOf(i.catalogKey);
  if (d) await db.update("UPDATE characters SET position = ? WHERE id = ?", [JSON.stringify({ ...d.entrance, heading: 0 }), characterId]);
}

// ../../../../packages/domain/src/police/arrest.ts
var DEFAULT_ARREST = {
  contactRadius: 2.5,
  vehicleRadius: 7,
  stillSpeed: 1.2,
  secondsOnFoot: 4,
  secondsInVehicle: 6,
  surrenderRadius: 25,
  secondsSurrender: 3
};
function arrestProgress(prev, o, dt, r = DEFAULT_ARREST) {
  if (o.level <= 0 || o.nearestUnit === null) return { progress: 0, arrested: false };
  let need = Infinity;
  if (o.handsUp && !o.inVehicle && o.nearestUnit <= r.surrenderRadius) need = r.secondsSurrender;
  else if (o.speed <= r.stillSpeed && !o.inVehicle && o.nearestUnit <= r.contactRadius) need = r.secondsOnFoot;
  else if (o.speed <= r.stillSpeed && o.inVehicle && o.nearestUnit <= r.vehicleRadius) need = r.secondsInVehicle;
  if (need === Infinity) return { progress: 0, arrested: false };
  const progress2 = prev + dt;
  return { progress: progress2, arrested: progress2 >= need };
}
function sentenceMs(level, r) {
  const l = Math.max(1, Math.min(5, Math.floor(level)));
  const minutes = Math.round(r.minMinutes + (r.maxMinutes - r.minMinutes) * (l - 1) / 4);
  return minutes * 6e4;
}
function fine(level, r) {
  return Math.max(0, Math.floor(Math.max(1, Math.min(5, level)) * r.finePerStar));
}
function escapeFailedRemaining(remainingMs) {
  return Math.min(60 * 6e4, Math.ceil(remainingMs * 1.5 / 1e3) * 1e3);
}
function workReduce(remainingMs, reduceSeconds) {
  return Math.max(0, remainingMs - reduceSeconds * 1e3);
}

// ../../../../packages/domain/src/character/death.ts
function medicalFee(cash, r) {
  const c = Math.max(0, Math.floor(cash));
  const fee = Math.floor(r.feeBase + c * r.feeCashPercent / 100);
  return Math.max(0, Math.min(r.feeCap, fee));
}
function splitPayment(fee, cash, bank) {
  const fromCash = Math.min(fee, Math.max(0, cash));
  const fromBank = Math.min(fee - fromCash, Math.max(0, bank));
  return { cash: fromCash, bank: fromBank, unpaid: fee - fromCash - fromBank };
}
var d2 = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2;
function nearestHospital(pos3, list6) {
  let best = null;
  for (const h of list6) if (h.position && (!best || d2(pos3, h.position) < d2(pos3, best.position))) best = h;
  return best;
}
function respawnRemaining(diedAt, now, respawnSeconds) {
  return Math.max(0, Math.ceil((diedAt + respawnSeconds * 1e3 - now) / 1e3));
}

// src/server/services/jail.ts
var log19 = logger("jail");
var FALLBACK = {
  inside: { x: 1691.6, y: 2565.8, z: 45.56, w: 180 },
  release: { x: 1847.9, y: 2585.9, z: 45.67, w: 270 },
  center: { x: 1690, y: 2590, z: 45 },
  workPoints: [{ x: 1695.9, y: 2537.8, z: 45.56 }, { x: 1710.4, y: 2546.6, z: 45.56 }, { x: 1675.9, y: 2552.6, z: 45.56 }],
  escapePoint: { x: 1774.8, y: 2477.5, z: 45.8 }
};
function settings7() {
  var _a;
  const s = get2("prison");
  return {
    ...s,
    inside: s.inside ?? FALLBACK.inside,
    release: s.release ?? FALLBACK.release,
    center: s.center ?? FALLBACK.center,
    workPoints: ((_a = s.workPoints) == null ? void 0 : _a.length) ? s.workPoints : FALLBACK.workPoints,
    escapePoint: s.escapePoint ?? FALLBACK.escapePoint
  };
}
var inmates = /* @__PURE__ */ new Map();
var progress = /* @__PURE__ */ new Map();
var surrender = /* @__PURE__ */ new Map();
var dist4 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
var posOf4 = (src) => serverPosition(src);
function isJailed(src) {
  return inmates.has(src);
}
function teleport2(src, p) {
  SetEntityCoords(GetPlayerPed(String(src)), p.x, p.y, p.z, false, false, false, false);
}
function push3(src) {
  const m = inmates.get(src);
  const s = settings7();
  if (!m) return emitNet("fw:jail:state", src, { jailed: false });
  emitNet("fw:jail:state", src, {
    jailed: true,
    remainingMs: m.remainingMs,
    center: s.center,
    radius: s.radius,
    workPoints: s.workPoints,
    workSeconds: s.workSeconds,
    escapePoint: s.escapePoint,
    escapeHoldSeconds: s.escapeHoldSeconds,
    escape: m.escape ? m.escape.phase === "breached" ? { phase: "breached", secondsLeft: Math.max(0, Math.ceil((m.escape.deadline - Date.now()) / 1e3)) } : { phase: "forcing" } : null
  });
}
async function persist2(m) {
  await db.update("UPDATE jail_sentences SET remaining_ms = ?, updated_at = UTC_TIMESTAMP(3) WHERE character_id = ?", [Math.max(0, Math.round(m.remainingMs)), m.characterId]);
  m.dirty = false;
}
async function payFine(characterId, amount, key) {
  if (amount <= 0) return 0;
  const bal = await balances(characterId);
  const pay2 = splitPayment(amount, bal.cash, bal.bank);
  if (pay2.cash > 0) await charge(characterId, "cash", pay2.cash, "police.fine", `${key}:cash`, "fw-core:jail");
  if (pay2.bank > 0) await charge(characterId, "bank", pay2.bank, "police.fine", `${key}:bank`, "fw-core:jail");
  return pay2.cash + pay2.bank;
}
var disarm = () => void 0;
function setDisarm(fn) {
  disarm = fn;
}
async function imprison(src, characterId, ms, reason, level, issuedBy) {
  await db.update(
    `INSERT INTO jail_sentences (character_id, remaining_ms, initial_ms, reason, wanted_level, issued_by) VALUES (?, ?, ?, ?, ?, ?)
    ON DUPLICATE KEY UPDATE remaining_ms = VALUES(remaining_ms), initial_ms = VALUES(initial_ms), reason = VALUES(reason), wanted_level = VALUES(wanted_level),
      issued_by = VALUES(issued_by), started_at = UTC_TIMESTAMP(3), updated_at = UTC_TIMESTAMP(3)`,
    [characterId, ms, ms, reason.slice(0, 120), level, issuedBy]
  );
  inmates.set(src, { characterId, remainingMs: ms, lastTick: Date.now(), dirty: false });
  progress.delete(src);
  surrender.delete(src);
  clear(src, "jail");
  disarm(src);
  if (insideOf(src)) exit(src, true);
  teleport2(src, settings7().inside);
  push3(src);
}
async function arrest(src, characterId, level) {
  const s = settings7();
  const ms = sentenceMs(level, s);
  const amount = fine(level, s);
  const key = `arrest:${characterId}:${Date.now()}`;
  const paid = await payFine(characterId, amount, key).catch((e) => {
    log19.warn("fine failed", { characterId, err: String(e) });
    return 0;
  });
  await failForArrest(characterId, Date.now()).catch(() => void 0);
  await imprison(src, characterId, ms, "arrest", level, null);
  audit({ actorType: "SYSTEM", action: "police.arrest", targetType: "CHARACTER", targetId: characterId, details: { level, sentenceMs: ms, fine: amount, paid } });
  emitNet("fw:jail:arrested", src, { level, minutes: Math.round(ms / 6e4), fine: paid });
}
async function release2(src, reason, escaped = false) {
  const m = inmates.get(src);
  if (!m) return;
  inmates.delete(src);
  await db.update("DELETE FROM jail_sentences WHERE character_id = ?", [m.characterId]);
  audit({ actorType: "SYSTEM", action: escaped ? "jail.escape" : "jail.release", targetType: "CHARACTER", targetId: m.characterId, details: { reason } });
  if (escaped) raise(src, 3);
  else teleport2(src, settings7().release);
  push3(src);
  emitNet("fw:jail:released", src, { escaped });
}
async function failEscape(src, m, why) {
  m.escape = void 0;
  m.remainingMs = escapeFailedRemaining(m.remainingMs);
  m.dirty = true;
  await persist2(m);
  teleport2(src, settings7().inside);
  audit({ actorType: "SYSTEM", action: "jail.escape.failed", targetType: "CHARACTER", targetId: m.characterId, details: { why, remainingMs: m.remainingMs } });
  emitNet("fw:jail:escapeFailed", src, { remainingMs: m.remainingMs });
  push3(src);
}
function start6() {
  let ticks2 = 0;
  setInterval(() => {
    var _a;
    ticks2++;
    const now = Date.now();
    const s = settings7();
    for (const sess of all()) {
      const src = sess.src;
      if (!sess.characterId) continue;
      const ped = GetPlayerPed(String(src));
      if (!ped) continue;
      const m = inmates.get(src);
      if (m) {
        m.remainingMs -= now - m.lastTick;
        m.lastTick = now;
        m.dirty = true;
        const p = posOf4(src);
        const dead2 = GetEntityHealth(ped) <= 0;
        if (((_a = m.escape) == null ? void 0 : _a.phase) === "breached") {
          if (p && dist4(p, s.center) > s.radius) {
            void release2(src, "escape", true);
            continue;
          }
          if (dead2 || now > m.escape.deadline) {
            void failEscape(src, m, dead2 ? "death" : "timeout");
            continue;
          }
        } else if (p && dist4(p, s.center) > s.radius + 5) {
          teleport2(src, s.inside);
        }
        if (m.remainingMs <= 0) {
          void release2(src, "served");
          continue;
        }
        if (ticks2 % 30 === 0) void persist2(m).catch((e) => log19.warn("persist failed", String(e)));
        continue;
      }
      if (!s.enabled) continue;
      const level = levelOf(src);
      if (level <= 0 || GetEntityHealth(ped) <= 0) {
        progress.delete(src);
        continue;
      }
      const veh = GetVehiclePedIsIn(ped, false);
      const [vx, vy, vz] = GetEntityVelocity(veh || ped);
      const r = arrestProgress(progress.get(src) ?? 0, {
        level,
        inVehicle: !!veh,
        speed: Math.hypot(vx, vy, vz),
        nearestUnit: nearestUnitDistance(src),
        handsUp: (surrender.get(src) ?? 0) > now
      }, 1);
      if (r.arrested) {
        progress.delete(src);
        void arrest(src, sess.characterId, level).catch((e) => log19.error("arrest failed", String(e)));
      } else if (r.progress > 0) {
        progress.set(src, r.progress);
        emitNet("fw:jail:arresting", src, r.progress);
      } else progress.delete(src);
    }
  }, 1e3);
}
async function onCharacterLoaded2(src, characterId) {
  const row = await db.single("SELECT remaining_ms FROM jail_sentences WHERE character_id = ?", [characterId]);
  if (!row) return;
  inmates.set(src, { characterId, remainingMs: Number(row.remaining_ms), lastTick: Date.now(), dirty: false });
  setTimeout(() => {
    if (inmates.has(src)) {
      teleport2(src, settings7().inside);
      push3(src);
    }
  }, 3e3);
}
function state2(src) {
  push3(src);
  return { jailed: inmates.has(src) };
}
function setSurrender(src, up2) {
  if (up2) surrender.set(src, Date.now() + 1e4);
  else surrender.delete(src);
  return { ok: true };
}
function inmate(src) {
  const m = inmates.get(src);
  if (!m) throw new RpcError("NOT_JAILED");
  return m;
}
function workBegin(src, point) {
  const m = inmate(src);
  const s = settings7();
  const wp = s.workPoints[point];
  const p = posOf4(src);
  if (!wp || !p || dist4(p, wp) > 2.5) throw new RpcError("TOO_FAR");
  m.work = { point, at: Date.now() };
  return { seconds: s.workSeconds };
}
async function workFinish(src) {
  const m = inmate(src);
  const s = settings7();
  const w = m.work;
  if (!w) throw new RpcError("NO_TASK");
  const p = posOf4(src);
  if (Date.now() - w.at < s.workSeconds * 1e3 - 300) throw new RpcError("TOO_EARLY");
  if (!p || dist4(p, s.workPoints[w.point]) > 2.5) throw new RpcError("TOO_FAR");
  m.work = void 0;
  m.remainingMs = workReduce(m.remainingMs, s.workReduceSeconds);
  m.dirty = true;
  if (s.workPay > 0) await rewardCash(m.characterId, s.workPay, "jail.work", `jail.work:${m.characterId}:${w.at}`, "fw-core:jail");
  push3(src);
  return { remainingMs: m.remainingMs, pay: s.workPay };
}
function escapeBegin(src) {
  const m = inmate(src);
  const s = settings7();
  const p = posOf4(src);
  if (!p || dist4(p, s.escapePoint) > 2.5) throw new RpcError("TOO_FAR");
  if (m.escape) throw new RpcError("ALREADY");
  m.escape = { phase: "forcing", at: Date.now() };
  audit({ actorType: "SYSTEM", action: "jail.escape.begin", targetType: "CHARACTER", targetId: m.characterId });
  return { seconds: s.escapeHoldSeconds };
}
function escapeFinish(src) {
  const m = inmate(src);
  const s = settings7();
  const p = posOf4(src);
  if (!m.escape || m.escape.phase !== "forcing") throw new RpcError("NO_TASK");
  if (Date.now() - m.escape.at < s.escapeHoldSeconds * 1e3 - 300) throw new RpcError("TOO_EARLY");
  if (!p || dist4(p, s.escapePoint) > 3) {
    m.escape = void 0;
    throw new RpcError("TOO_FAR");
  }
  m.escape = { phase: "breached", deadline: Date.now() + s.escapeWindowMinutes * 6e4 };
  raise(src, 2);
  push3(src);
  return { ok: true, minutes: s.escapeWindowMinutes };
}
function escapeCancel(src) {
  var _a;
  const m = inmates.get(src);
  if (((_a = m == null ? void 0 : m.escape) == null ? void 0 : _a.phase) === "forcing") m.escape = void 0;
  return { ok: true };
}
async function staffJail(src, targetSrc, minutes, reason) {
  const acc = requirePerm(src, "players.jail");
  const t = target(src, targetSrc);
  if (!t.characterId) throw new RpcError("NO_CHARACTER");
  await imprison(targetSrc, t.characterId, minutes * 6e4, `staff:${reason}`, 0, acc);
  act(src, acc, "jail", targetSrc, { minutes, reason });
  emitNet("fw:jail:arrested", targetSrc, { level: 0, minutes, fine: 0, staff: true, reason });
  return { ok: true };
}
async function staffUnjail(src, targetSrc) {
  const acc = requirePerm(src, "players.jail");
  target(src, targetSrc);
  if (!inmates.has(targetSrc)) throw new RpcError("NOT_JAILED");
  await release2(targetSrc, "staff");
  act(src, acc, "unjail", targetSrc);
  return { ok: true };
}
async function forget4(src) {
  var _a;
  const m = inmates.get(src);
  progress.delete(src);
  surrender.delete(src);
  if (!m) return;
  inmates.delete(src);
  m.remainingMs -= Date.now() - m.lastTick;
  if (((_a = m.escape) == null ? void 0 : _a.phase) === "breached") m.remainingMs = escapeFailedRemaining(m.remainingMs);
  await persist2(m).catch((e) => log19.warn("persist on drop failed", String(e)));
}

// src/server/services/inventory.ts
var log20 = logger("inventory");
var locks = new KeyedMutex();
var CHARACTER_MAX_WEIGHT = 30;
var GIVE_DISTANCE = 3;
var equipped = /* @__PURE__ */ new Map();
var TRUNK_MAX_WEIGHT = 60;
async function loadOwnerInv(ownerType, ownerId, maxWeight) {
  const q = "SELECT id, max_weight, slots, version FROM inventories WHERE owner_type = ? AND owner_id = ?";
  let row = await db.single(q, [ownerType, ownerId]);
  if (!row) {
    await db.update("INSERT IGNORE INTO inventories (owner_type, owner_id, max_weight, slots) VALUES (?, ?, ?, '[]')", [ownerType, ownerId, maxWeight]);
    row = await db.single(q, [ownerType, ownerId]);
  }
  if (!row) throw new RpcError("INTERNAL_ERROR");
  const slots = JSON.parse(row.slots);
  if (!isConsistent(slots)) {
    log20.error("inconsistent inventory", { ownerType, ownerId });
    throw new RpcError("INVENTORY_CORRUPT");
  }
  return { id: row.id, maxWeight: Number(row.max_weight), slots, version: row.version };
}
var loadInv = (characterId) => loadOwnerInv("CHARACTER", characterId, CHARACTER_MAX_WEIGHT);
async function saveInv(inv, slots) {
  const n = await db.update(
    "UPDATE inventories SET slots = ?, version = version + 1, updated_at = UTC_TIMESTAMP(3) WHERE id = ? AND version = ?",
    [JSON.stringify(slots), inv.id, inv.version]
  );
  if (n === 0) throw new RpcError("CONFLICT_RETRY");
  inv.slots = slots;
  inv.version++;
}
async function mutate(characterId, fn) {
  const r = await locks.run(`char:${characterId}`, async () => fn(await loadInv(characterId)));
  push4(characterId).catch(() => void 0);
  return r;
}
function ok(r) {
  if (!r.ok) throw new RpcError(r.error);
  return r.value;
}
function imageOf(name) {
  var _a;
  const img = (_a = get3(name)) == null ? void 0 : _a.image;
  return img ?? `assets/items/${name}.webp`;
}
function itemsView(slots) {
  const defs3 = defs2();
  return slots.map((s) => {
    const d = defs3.get(s.name);
    return {
      id: `${s.category}:${s.x}:${s.y}`,
      name: s.name,
      label: s.meta.renamed ?? (d == null ? void 0 : d.label) ?? s.name,
      url: imageOf(s.name),
      weight: (d == null ? void 0 : d.weight) ?? 0,
      count: s.count,
      position: { x: s.x, y: s.y },
      type: s.category,
      metadatas: s.meta
    };
  });
}
var openTargets = /* @__PURE__ */ new Map();
async function targetView(t) {
  const inv = await loadOwnerInv(t.type, t.id, t.maxWeight);
  return { items: itemsView(inv.slots), name: t.label, maxWeight: inv.maxWeight, currentWeight: weightOf(inv.slots, defs2()), search: false };
}
async function view(characterId) {
  const inv = await loadInv(characterId);
  const src = srcOf(characterId);
  const t = src !== null ? openTargets.get(src) : void 0;
  const n = get4(characterId);
  const defs3 = defs2();
  const ch = await db.single("SELECT first_name, last_name FROM characters WHERE id = ?", [characterId]);
  const bal = await balances(characterId);
  return {
    items: inv.slots.map((s) => {
      const d = defs3.get(s.name);
      return {
        id: `${s.category}:${s.x}:${s.y}`,
        name: s.name,
        label: s.meta.renamed ?? (d == null ? void 0 : d.label) ?? s.name,
        url: imageOf(s.name),
        weight: (d == null ? void 0 : d.weight) ?? 0,
        count: s.count,
        position: { x: s.x, y: s.y },
        type: s.category,
        metadatas: s.meta
      };
    }),
    playerInfo: { charId: characterId, firstname: (ch == null ? void 0 : ch.first_name) ?? "", lastname: (ch == null ? void 0 : ch.last_name) ?? "", mugshot: "", money: bal.cash },
    shortcuts: Object.fromEntries(inv.slots.filter((s) => typeof s.meta.bind === "number").map((s) => [s.meta.bind, { name: s.name, url: imageOf(s.name), position: { x: s.x, y: s.y }, type: s.category }])),
    showShortcut: true,
    maxWeight: inv.maxWeight,
    currentWeight: weightOf(inv.slots, defs3),
    thirst: Math.round(n.thirst),
    hunger: Math.round(n.hunger),
    ...t ? { target: await targetView(t) } : {}
  };
}
async function push4(characterId) {
  const src = srcOf(characterId);
  if (src === null) return;
  emitNet("fw:inventory:data", src, await view(characterId));
}
function moveItem(characterId, category, from, to) {
  return mutate(characterId, async (inv) => {
    await saveInv(inv, ok(move(inv.slots, defs2(), category, from, to)));
    const src = srcOf(characterId);
    const eq = src !== null ? equipped.get(src) : void 0;
    if (eq && category === "weapons" && eq.x === from.x && eq.y === from.y) {
      eq.x = to.x;
      eq.y = to.y;
    }
    return { ok: true };
  });
}
function splitItem(characterId, category, from, count) {
  return mutate(characterId, async (inv) => {
    await saveInv(inv, ok(split(inv.slots, category, from, count)));
    return { ok: true };
  });
}
function useItem(src, characterId, category, at2) {
  return mutate(characterId, async (inv) => {
    var _a;
    const s = slotAt(inv.slots, category, at2.x, at2.y);
    if (!s) throw new RpcError("NOT_FOUND");
    const d = get3(s.name);
    if (!d || !d.enabled) throw new RpcError("ITEM_DISABLED");
    const ped = GetPlayerPed(String(src));
    switch (d.type) {
      case "weapon": {
        if (isJailed(src)) throw new RpcError("JAILED");
        const cur = equipped.get(src);
        RemoveAllPedWeapons(ped, true);
        if (cur && cur.x === at2.x && cur.y === at2.y) {
          equipped.delete(src);
          emitNet("fw:inventory:weapon", src, { name: null });
          return { equipped: null };
        }
        GiveWeaponToPed(ped, GetHashKey(s.name), Number(s.meta.ammo ?? 0), false, true);
        equipped.set(src, { x: at2.x, y: at2.y, name: s.name, serial: String(s.meta.serial ?? "") });
        emitNet("fw:inventory:weapon", src, { name: s.name, label: d.label, image: imageOf(s.name), ammo: Number(s.meta.ammo ?? 0) });
        return { equipped: s.name };
      }
      case "ammo": {
        const cur = equipped.get(src);
        if (!cur) throw new RpcError("NO_WEAPON");
        const weapon = slotAt(inv.slots, "weapons", cur.x, cur.y);
        if (!weapon) throw new RpcError("NO_WEAPON");
        const per = Number(((_a = /(\d+)/.exec(s.name)) == null ? void 0 : _a[1]) ?? 30) || 30;
        const next = ok(remove(inv.slots, s.name, 1, { category, x: at2.x, y: at2.y }));
        const w = slotAt(next, "weapons", cur.x, cur.y);
        w.meta = { ...w.meta, ammo: Math.min(9999, Number(w.meta.ammo ?? 0) + per) };
        await saveInv(inv, next);
        GiveWeaponToPed(ped, GetHashKey(cur.name), per, false, true);
        return { ammo: w.meta.ammo };
      }
      case "gpb": {
        await saveInv(inv, ok(remove(inv.slots, s.name, 1, { category, x: at2.x, y: at2.y })));
        SetPedArmour(ped, 100);
        return { armour: 100 };
      }
      case "consumable":
      case "drugs": {
        await saveInv(inv, ok(remove(inv.slots, s.name, 1, { category, x: at2.x, y: at2.y })));
        consume2(characterId, d.data);
        emitNet("fw:inventory:consumed", src, { name: s.name, anim: d.data.anim ?? "eat", prop: d.data.prop ?? null });
        return { consumed: s.name };
      }
      case "clothes": {
        const nowWorn = await toggle(characterId, s.meta);
        const mine2 = new Set((partsOf(s.meta) ?? []).map((p) => `${p.kind}:${p.id}`));
        const next = inv.slots.map((x) => {
          if (x === s) return { ...x, meta: { ...x.meta, worn: nowWorn } };
          if (nowWorn && x.category === "clothes" && x.meta.worn === true && (partsOf(x.meta) ?? []).some((p) => mine2.has(`${p.kind}:${p.id}`))) {
            return { ...x, meta: { ...x.meta, worn: false } };
          }
          return x;
        });
        await saveInv(inv, next);
        return { worn: nowWorn };
      }
      default:
        throw new RpcError("NOT_USABLE");
    }
  });
}
function syncAmmo(src, characterId, ammo) {
  const cur = equipped.get(src);
  if (!cur) return { ok: false };
  return mutate(characterId, async (inv) => {
    const w = slotAt(inv.slots, "weapons", cur.x, cur.y);
    if (!w || w.name !== cur.name) {
      equipped.delete(src);
      return { ok: false };
    }
    const before = Number(w.meta.ammo ?? 0);
    if (ammo >= before) return { ok: true };
    const next = inv.slots.map((s) => s === w ? { ...s, meta: { ...s.meta, ammo } } : s);
    await saveInv(inv, next);
    return { ok: true };
  });
}
async function give(src, characterId, targetSrc, category, at2, count) {
  var _a;
  const t = get(targetSrc);
  if (!(t == null ? void 0 : t.characterId) || targetSrc === src) throw new RpcError("TARGET_OFFLINE");
  const a = serverPosition(src), b = serverPosition(targetSrc);
  if (!a || !b || distance(a, b) > GIVE_DISTANCE) throw new RpcError("TOO_FAR");
  const mine2 = await loadInv(characterId);
  const s = slotAt(mine2.slots, category, at2.x, at2.y);
  if (!s || count <= 0 || count > s.count) throw new RpcError("NOT_ENOUGH");
  const eq = equipped.get(src);
  if (eq && category === "weapons" && eq.x === at2.x && eq.y === at2.y) throw new RpcError("UNEQUIP_FIRST");
  if (s.meta.worn === true) throw new RpcError("UNEQUIP_FIRST");
  const { name, meta } = s;
  await mutate(t.characterId, async (inv) => {
    await saveInv(inv, ok(add(inv.slots, defs2(), name, count, inv.maxWeight, meta)));
  });
  try {
    await mutate(characterId, async (inv) => {
      await saveInv(inv, ok(remove(inv.slots, name, count, { category, ...at2 })));
    });
  } catch (e) {
    await mutate(t.characterId, async (inv) => {
      const r = Object.keys(meta).length ? remove(inv.slots, name, count, findMeta(inv.slots, name, meta)) : remove(inv.slots, name, count);
      if (r.ok) await saveInv(inv, r.value);
    }).catch((err) => log20.error("give rollback failed", { err: String(err), characterId, target: t.characterId, name, count }));
    throw e;
  }
  audit({ actorType: "PLAYER", actorId: characterId, action: "inventory.give", targetType: "CHARACTER", targetId: t.characterId, details: { name, count } });
  emitNet("fw:notify", targetSrc, { kind: "crew", key: "inventory.received", label: ((_a = get3(name)) == null ? void 0 : _a.label) ?? name, count });
  return { ok: true };
}
function findMeta(slots, name, meta) {
  const s = slots.find((x) => x.name === name && JSON.stringify(x.meta) === JSON.stringify(meta));
  return s ? { category: s.category, x: s.x, y: s.y } : void 0;
}
var serialSeq = Date.now() % 1e6;
async function giveItem2(characterId, name, count, meta = {}) {
  const d = get3(name);
  if (!d) throw new RpcError("UNKNOWN_ITEM");
  const m = d.type === "weapon" ? { serial: `W${(serialSeq++).toString(36).toUpperCase()}`, ammo: 0, ...meta } : meta;
  return mutate(characterId, async (inv) => {
    await saveInv(inv, ok(add(inv.slots, defs2(), name, count, inv.maxWeight, m)));
    return { ok: true };
  });
}
function staffGive2(src, targetSrc, name, count) {
  const acc = requirePerm(src, "items.give");
  const t = get(targetSrc);
  if (!(t == null ? void 0 : t.characterId)) throw new RpcError("TARGET_OFFLINE");
  audit({ actorType: "ADMIN", actorId: acc, action: "staff.item.give", targetType: "CHARACTER", targetId: t.characterId, details: { name, count } });
  return giveItem2(t.characterId, name, count);
}
function bind(characterId, at2, slot) {
  return mutate(characterId, async (inv) => {
    const w = slotAt(inv.slots, "weapons", at2.x, at2.y);
    if (!w) throw new RpcError("NOT_FOUND");
    const next = inv.slots.map((s) => {
      if (s === w) {
        const { bind: _b, ...meta } = s.meta;
        return { ...s, meta: slot === null ? meta : { ...meta, bind: slot } };
      }
      if (slot !== null && s.meta.bind === slot) {
        const { bind: _b, ...meta } = s.meta;
        return { ...s, meta };
      }
      return s;
    });
    await saveInv(inv, next);
    return { ok: true };
  });
}
async function useShortcut(src, characterId, slot) {
  const inv = await loadInv(characterId);
  const w = inv.slots.find((s) => s.category === "weapons" && s.meta.bind === slot);
  if (!w) throw new RpcError("NOT_FOUND");
  return useItem(src, characterId, "weapons", { x: w.x, y: w.y });
}
function label(characterId, category, at2, field, value) {
  return mutate(characterId, async (inv) => {
    const s = slotAt(inv.slots, category, at2.x, at2.y);
    if (!s) throw new RpcError("NOT_FOUND");
    const next = inv.slots.map((x) => {
      if (x !== s) return x;
      const meta = { ...x.meta };
      if (value === "") delete meta[field];
      else meta[field] = value;
      return { ...x, meta };
    });
    await saveInv(inv, next);
    return { ok: true };
  });
}
var drops = /* @__PURE__ */ new Map();
var dropSeq = 1;
var DROP_TTL_MS = 15 * 6e4;
var PICKUP_DISTANCE = 2.5;
function listDrops() {
  const now = Date.now();
  for (const [id2, d] of drops) if (d.expiresAt < now) drops.delete(id2);
  return [...drops.values()].map((d) => {
    var _a;
    return { id: d.id, label: ((_a = get3(d.name)) == null ? void 0 : _a.label) ?? d.name, count: d.count, x: d.pos.x, y: d.pos.y, z: d.pos.z };
  });
}
function broadcastDrops() {
  emitNet("fw:inventory:drops", -1, listDrops());
}
async function drop(src, characterId, category, at2, count) {
  const pos3 = serverPosition(src);
  if (!pos3) throw new RpcError("NO_POSITION");
  const eq = equipped.get(src);
  if (eq && category === "weapons" && eq.x === at2.x && eq.y === at2.y) throw new RpcError("UNEQUIP_FIRST");
  const taken = await mutate(characterId, async (inv) => {
    const s = slotAt(inv.slots, category, at2.x, at2.y);
    if (!s || count > s.count) throw new RpcError("NOT_ENOUGH");
    if (s.meta.worn === true) throw new RpcError("UNEQUIP_FIRST");
    const { bind: _b, ...meta } = s.meta;
    await saveInv(inv, ok(remove(inv.slots, s.name, count, { category, ...at2 })));
    return { name: s.name, meta };
  });
  const id2 = dropSeq++;
  drops.set(id2, { id: id2, name: taken.name, count, meta: taken.meta, pos: { ...pos3, z: pos3.z - 0.95 }, expiresAt: Date.now() + DROP_TTL_MS });
  audit({ actorType: "PLAYER", actorId: characterId, action: "inventory.drop", targetType: "ITEM", targetId: taken.name, details: { count, dropId: id2 } });
  broadcastDrops();
  return { ok: true };
}
async function pickup(src, characterId, id2) {
  const d = drops.get(id2);
  const pos3 = serverPosition(src);
  if (!d || d.expiresAt < Date.now()) throw new RpcError("NOT_FOUND");
  if (!pos3 || distance(pos3, d.pos) > PICKUP_DISTANCE + 1) throw new RpcError("TOO_FAR");
  drops.delete(id2);
  try {
    await mutate(characterId, async (inv) => {
      await saveInv(inv, ok(add(inv.slots, defs2(), d.name, d.count, inv.maxWeight, d.meta)));
    });
  } catch (e) {
    drops.set(id2, d);
    throw e;
  }
  broadcastDrops();
  return { ok: true };
}
function staffRemove(characterId, category, at2, count) {
  return mutate(characterId, async (inv) => {
    const s = slotAt(inv.slots, category, at2.x, at2.y);
    if (!s) throw new RpcError("NOT_FOUND");
    await saveInv(inv, ok(remove(inv.slots, s.name, Math.min(count, s.count), { category, ...at2 })));
    return { name: s.name, count: Math.min(count, s.count) };
  });
}
function staffClear(characterId) {
  return mutate(characterId, async (inv) => {
    const before = inv.slots;
    await saveInv(inv, []);
    const src = srcOf(characterId);
    if (src !== null && equipped.has(src)) {
      equipped.delete(src);
      RemoveAllPedWeapons(GetPlayerPed(String(src)), true);
      emitNet("fw:inventory:weapon", src, { name: null });
    }
    return before;
  });
}
var TRUNK_DISTANCE = 4.5;
function trunkEntity(t) {
  const ent = NetworkGetEntityFromNetworkId(t.netId);
  return ent && DoesEntityExist(ent) ? ent : 0;
}
async function checkTrunk(src, characterId, t) {
  if (t.type === "STASH") {
    await checkStash(src, characterId, t.id);
    return;
  }
  const ent = trunkEntity(t);
  if (!ent) throw new RpcError("NOT_FOUND");
  if (GetVehicleDoorLockStatus(ent) === 2) throw new RpcError("VEHICLE_LOCKED");
  await requireAccess(characterId, t.id);
  const p = serverPosition(src);
  const [x, y, z] = GetEntityCoords(ent);
  if (!p || distance(p, { x, y, z, heading: 0 }) > TRUNK_DISTANCE) throw new RpcError("TOO_FAR");
}
async function openTrunk(src, characterId, netId) {
  const ent = NetworkGetEntityFromNetworkId(netId);
  if (!ent || !DoesEntityExist(ent)) throw new RpcError("NOT_FOUND");
  const tag = Entity(ent).state["fw:veh"];
  if (!(tag == null ? void 0 : tag.id)) throw new RpcError("NOT_OWNED");
  const t = { type: "VEHICLE", id: tag.id, netId, label: `Coffre \xB7 ${tag.plate ?? ""}`.trim(), maxWeight: TRUNK_MAX_WEIGHT };
  await checkTrunk(src, characterId, t);
  openTargets.set(src, t);
  return view(characterId);
}
async function openStash(src, characterId, ownedId) {
  const info2 = await checkStash(src, characterId, ownedId);
  openTargets.set(src, { type: "STASH", id: ownedId, netId: 0, label: info2.label, maxWeight: info2.maxWeight });
  return view(characterId);
}
function closeTarget(src) {
  openTargets.delete(src);
  return { ok: true };
}
function pushTargetViewers(t) {
  for (const [src, o] of openTargets) {
    if (o.type === t.type && o.id === t.id) {
      const c = characterOf2(src);
      if (c !== null) push4(c).catch(() => void 0);
    }
  }
}
function mutateTarget(t, fn) {
  return locks.run(`${t.type}:${t.id}`, async () => fn(await loadOwnerInv(t.type, t.id, t.maxWeight)));
}
async function transfer2(src, characterId, from, category, at2, count) {
  const t = openTargets.get(src);
  if (!t) throw new RpcError("NO_TARGET");
  await checkTrunk(src, characterId, t);
  const source2 = from === "inventory" ? await loadInv(characterId) : await loadOwnerInv(t.type, t.id, t.maxWeight);
  const s = slotAt(source2.slots, category, at2.x, at2.y);
  if (!s || count <= 0 || count > s.count) throw new RpcError("NOT_ENOUGH");
  if (from === "inventory") {
    const eq = equipped.get(src);
    if (eq && category === "weapons" && eq.x === at2.x && eq.y === at2.y || s.meta.worn === true) throw new RpcError("UNEQUIP_FIRST");
  }
  const { name } = s;
  const { bind: _b, ...meta } = s.meta;
  const toTarget = from === "inventory";
  const addTo = (inv) => saveInv(inv, ok(add(inv.slots, defs2(), name, count, inv.maxWeight, meta)));
  const takeFrom = (inv) => saveInv(inv, ok(remove(inv.slots, name, count, { category, ...at2 })));
  if (toTarget) await mutateTarget(t, addTo);
  else await mutate(characterId, addTo);
  try {
    if (toTarget) await mutate(characterId, takeFrom);
    else await mutateTarget(t, takeFrom);
  } catch (e) {
    const undo = async (inv) => {
      const r = remove(inv.slots, name, count, findMeta(inv.slots, name, meta));
      if (r.ok) await saveInv(inv, r.value);
    };
    await (toTarget ? mutateTarget(t, undo) : mutate(characterId, undo)).catch((err) => log20.error("transfer rollback failed", { err: String(err), characterId, name, count }));
    throw e;
  }
  audit({ actorType: "PLAYER", actorId: characterId, action: toTarget ? "inventory.trunk.put" : "inventory.trunk.take", targetType: t.type, targetId: t.id, details: { name, count } });
  push4(characterId).catch(() => void 0);
  pushTargetViewers(t);
  return { ok: true };
}
async function moveInTarget(src, characterId, category, from, to) {
  const t = openTargets.get(src);
  if (!t) throw new RpcError("NO_TARGET");
  await checkTrunk(src, characterId, t);
  await mutateTarget(t, async (inv) => saveInv(inv, ok(move(inv.slots, defs2(), category, from, to))));
  pushTargetViewers(t);
  return { ok: true };
}
async function reload(src, characterId) {
  var _a;
  const cur = equipped.get(src);
  if (!cur) throw new RpcError("NO_WEAPON");
  const inv = await loadInv(characterId);
  const wanted = String(((_a = get3(cur.name)) == null ? void 0 : _a.data.ammoType) ?? "");
  const isAmmo = (s) => {
    var _a2;
    return ((_a2 = get3(s.name)) == null ? void 0 : _a2.type) === "ammo";
  };
  const ammo = inv.slots.find((s) => isAmmo(s) && wanted !== "" && s.name.startsWith(wanted)) ?? inv.slots.find(isAmmo);
  if (!ammo) throw new RpcError("NO_AMMO");
  return useItem(src, characterId, ammo.category, { x: ammo.x, y: ammo.y });
}
setGiver(giveItem2);
setDisarm((src) => {
  if (!equipped.has(src)) return;
  equipped.delete(src);
  RemoveAllPedWeapons(GetPlayerPed(String(src)), true);
  emitNet("fw:inventory:weapon", src, { name: null });
});
function forget5(src) {
  openTargets.delete(src);
  equipped.delete(src);
}

// ../../../../packages/domain/src/bank/iban.ts
var check = (id2) => String(97 - id2 * 100 % 97).padStart(2, "0");
function ibanOf(characterId) {
  if (!Number.isSafeInteger(characterId) || characterId <= 0 || characterId > 9999999) throw new Error("invalid character id");
  return `LS${String(characterId).padStart(7, "0")}${check(characterId)}`;
}
function parseIban(raw) {
  const s = raw.replace(/\s+/g, "").toUpperCase();
  const m = /^LS(\d{7})(\d{2})$/.exec(s);
  if (!m) return null;
  const id2 = Number(m[1]);
  if (id2 <= 0 || check(id2) !== m[2]) return null;
  return id2;
}

// src/server/services/bank.ts
var LABELS = {
  "bank.deposit": ["D\xE9p\xF4t", "deposit"],
  "bank.withdraw": ["Retrait", "withdraw"],
  "p2p.transfer": ["Virement", "transfer"],
  "crew.deposit": ["D\xE9p\xF4t sur le compte du crew", "transfer"],
  "crew.withdraw": ["Retrait du compte du crew", "transfer"],
  "vehicle.buy": ["Achat de v\xE9hicule", "payment"],
  "vehicle.buy.crew": ["Achat de v\xE9hicule (crew)", "payment"],
  "clothes.buy": ["Achat de v\xEAtement", "payment"],
  "clothes.outfit": ["Tenue enregistr\xE9e", "payment"],
  "mission.reward": ["R\xE9compense de mission", "deposit"],
  "staff.adjust": ["Ajustement", "transfer"]
};
var DAYS = ["Dim", "Lun", "Mar", "Mer", "Jeu", "Ven", "Sam"];
var DAY_MS = 864e5;
var stamp = (at2) => at2 instanceof Date ? at2 : /* @__PURE__ */ new Date(`${String(at2).replace(" ", "T")}Z`);
function transactions(history5) {
  return history5.map((h) => {
    const [label2, status] = LABELS[h.reason] ?? [h.reason, h.amount >= 0 ? "deposit" : "payment"];
    const n = Number(h.amount);
    const d = stamp(h.at);
    return {
      label: label2,
      status,
      img: "",
      date: Number.isNaN(d.getTime()) ? "" : d.toISOString().slice(0, 16).replace("T", " "),
      amount: `${n >= 0 ? "~g~+" : "~r~-"}${Math.abs(n).toLocaleString("fr-FR")} $`
    };
  });
}
function weekly(history5, now) {
  const days = Array.from({ length: 7 }, (_, i) => {
    const start9 = Math.floor((now - (6 - i) * DAY_MS) / DAY_MS) * DAY_MS;
    return { start: start9, name: DAYS[new Date(start9).getUTCDay()], deposit: 0, withdraw: 0 };
  });
  for (const h of history5) {
    const t = stamp(h.at).getTime();
    const d = days.find((x) => t >= x.start && t < x.start + DAY_MS);
    if (!d) continue;
    const n = Number(h.amount);
    if (n >= 0) d.deposit += n;
    else d.withdraw += -n;
  }
  return days.map(({ name, deposit: deposit2, withdraw: withdraw2 }) => ({ name, deposit: deposit2, withdraw: withdraw2 }));
}
async function screen(characterId, now) {
  const ch = await db.single("SELECT first_name, last_name FROM characters WHERE id = ?", [characterId]);
  const bal = await balances(characterId);
  const bankAcc = await ensureAccount("PLAYER", characterId, "bank");
  const hist = await history(bankAcc, 50);
  let crew = null;
  const ctx = await loadMemberContext(characterId);
  if (ctx && ctx.can("bank.view")) {
    const acc = await crewAccount(ctx.crewId);
    const ch2 = await db.single("SELECT name FROM crews WHERE id = ?", [ctx.crewId]);
    const h = await history(acc, 50);
    crew = {
      label: (ch2 == null ? void 0 : ch2.name) ?? "Crew",
      iban: `CREW-${ctx.crewId}`,
      bank: await balance(acc),
      transactions: transactions(h),
      weeklyStats: weekly(h, now),
      canDeposit: ctx.can("bank.deposit"),
      canWithdraw: ctx.can("bank.withdraw")
    };
  }
  return {
    name: `${(ch == null ? void 0 : ch.first_name) ?? ""} ${(ch == null ? void 0 : ch.last_name) ?? ""}`.trim(),
    iban: ibanOf(characterId),
    bank: bal.bank,
    cash: bal.cash,
    transactions: transactions(hist),
    weeklyStats: weekly(hist, now),
    crew
  };
}
async function transferIban(characterId, iban, amount, requestId2) {
  const target3 = parseIban(iban);
  if (target3 === null) throw new RpcError("INVALID_IBAN");
  if (target3 === characterId) throw new RpcError("CANNOT_TARGET_SELF");
  const exists = await db.single("SELECT id FROM characters WHERE id = ? AND deleted_at IS NULL", [target3]);
  if (!exists) throw new RpcError("UNKNOWN_IBAN");
  const from = await ensureAccount("PLAYER", characterId, "bank");
  const to = await ensureAccount("PLAYER", target3, "bank");
  const r = await post({
    idempotencyKey: `bank.transfer:${characterId}:${requestId2}`,
    reason: "p2p.transfer",
    origin: "fw-core:bank",
    actorCharacterId: characterId,
    postings: [{ accountId: from, amount: -amount }, { accountId: to, amount }],
    metadata: { to: target3 }
  });
  if (!r.ok) throw new RpcError(r.error === "DB_ERROR" ? "INTERNAL_ERROR" : r.error);
  if (!r.replayed) {
    const src = srcOf(target3);
    if (src !== null) emitNet("fw:notify", src, { kind: "money", key: "bank.received", amount });
    pushBalances(target3);
  }
  pushBalances(characterId);
  return { ok: true };
}

// src/server/services/staffTools.ts
async function playerDetails(src, targetSrc) {
  requirePerm(src, "players.view");
  const t = target(src, targetSrc);
  const discord = GetPlayerIdentifierByType(String(targetSrc), "discord");
  const p = pedCoords(targetSrc);
  const ch = t.characterId ? await db.single("SELECT first_name, last_name, created_at FROM characters WHERE id = ?", [t.characterId]) : null;
  return {
    src: targetSrc,
    accountId: t.accountId,
    characterId: t.characterId,
    discord: discord ? discord.replace("discord:", "") : null,
    position: p,
    character: ch ? `${ch.first_name} ${ch.last_name}` : null,
    health: GetEntityHealth(GetPlayerPed(String(targetSrc)))
  };
}
function message(src, targetSrc, text) {
  const acc = requirePerm(src, "players.message");
  target(src, targetSrc);
  emitNet("fw:announce", targetSrc, { message: text, by: `Message staff (${GetPlayerName(String(src))})` });
  act(src, acc, "message", targetSrc, { text });
  return { ok: true };
}
function returnPlayer(src, targetSrc) {
  const acc = requirePerm(src, "players.teleport");
  target(src, targetSrc);
  const p = lastPositions.get(targetSrc);
  if (!p) throw new RpcError("NOT_FOUND");
  SetEntityCoords(GetPlayerPed(String(targetSrc)), p.x, p.y, p.z, false, false, false, false);
  lastPositions.delete(targetSrc);
  act(src, acc, "return", targetSrc);
  return { ok: true };
}
function slay(src, targetSrc) {
  const acc = requirePerm(src, "players.slay");
  target(src, targetSrc);
  emitNet("fw:staff:slay", targetSrc);
  act(src, acc, "slay", targetSrc);
  return { ok: true };
}
function teleportTo(src, x, y, z) {
  const acc = requirePerm(src, "players.teleport");
  SetEntityCoords(GetPlayerPed(String(src)), x, y, z, false, false, false, false);
  act(src, acc, "tp", null, { x, y, z });
  return { ok: true };
}
function positions(src) {
  requirePerm(src, "tools.blips");
  const out = [];
  for (const s of all()) {
    if (s.src === src) continue;
    const p = pedCoords(s.src);
    out.push({ src: s.src, name: GetPlayerName(String(s.src)), x: p.x, y: p.y, z: p.z });
  }
  return out;
}
function staffList(src) {
  requirePerm(src, "menu");
  const out = [];
  for (const s of all()) {
    const r = roleOf(s.src);
    if (r) out.push({ src: s.src, name: GetPlayerName(String(s.src)), role: r.name, rank: r.rank });
  }
  return out.sort((a, b) => b.rank - a.rank);
}
async function inventoryOf(src, characterId) {
  requirePerm(src, "players.inventory");
  return (await view(characterId)).items;
}
async function removeItem(src, characterId, category, at2, count) {
  const acc = requirePerm(src, "players.inventory");
  const r = await staffRemove(characterId, category, at2, count);
  audit({ actorType: "ADMIN", actorId: acc, action: "staff.item.remove", targetType: "CHARACTER", targetId: characterId, details: r });
  return r;
}
async function clearInventory(src, characterId) {
  const acc = requirePerm(src, "players.inventory");
  const before = await staffClear(characterId);
  audit({ actorType: "ADMIN", actorId: acc, action: "staff.inventory.clear", targetType: "CHARACTER", targetId: characterId, details: { slots: before } });
  return { ok: true, removed: before.length };
}
function giveItemTo(src, characterId, name, count) {
  const acc = requirePerm(src, "items.give");
  if (!get3(name)) throw new RpcError("UNKNOWN_ITEM");
  audit({ actorType: "ADMIN", actorId: acc, action: "staff.item.give", targetType: "CHARACTER", targetId: characterId, details: { name, count } });
  return giveItem2(characterId, name, count);
}
function itemCatalogue(src) {
  requirePerm(src, "items.give");
  return [...defs2().values()].filter((d) => d.enabled).map((d) => ({ name: d.name, label: d.label, type: d.type })).sort((a, b) => a.label.localeCompare(b.label));
}
async function vehiclesOf(src, characterId) {
  requirePerm(src, "players.view");
  return list2(characterId);
}
function giveVehicle(src, characterId, model) {
  const acc = requirePerm(src, "vehicles.give");
  return staffGive(characterId, model, acc);
}
async function spawnCar(src, model) {
  const acc = requirePerm(src, "vehicles.spawn");
  const ped = GetPlayerPed(String(src));
  const [x, y, z] = GetEntityCoords(ped);
  const old = GetVehiclePedIsIn(ped, false);
  if (old && Entity(old).state["fw:staffCar"]) DeleteEntity(old);
  const ent = CreateVehicleServerSetter(GetHashKey(model), "automobile", x, y, z + 0.5, GetEntityHeading(ped));
  const deadline = Date.now() + 3e3;
  while ((!ent || !DoesEntityExist(ent)) && Date.now() < deadline) await new Promise((r) => setTimeout(r, 50));
  if (!ent || !DoesEntityExist(ent)) throw new RpcError("SPAWN_FAILED");
  SetVehicleNumberPlateText(ent, "STAFF");
  Entity(ent).state.set("fw:staffCar", true, true);
  SetPedIntoVehicle(ped, ent, -1);
  act(src, acc, "car", null, { model });
  return { netId: NetworkGetNetworkIdFromEntity(ent) };
}
function deleteVehicles(src, radius) {
  const acc = requirePerm(src, "vehicles.delete");
  const ped = GetPlayerPed(String(src));
  const current2 = GetVehiclePedIsIn(ped, false);
  let n = 0;
  if (current2) {
    DeleteEntity(current2);
    n = 1;
  } else {
    const [x, y, z] = GetEntityCoords(ped);
    for (const v of GetAllVehicles()) {
      const [vx, vy, vz] = GetEntityCoords(v);
      if (Math.hypot(vx - x, vy - y, vz - z) > radius) continue;
      if (GetPedInVehicleSeat(v, -1)) continue;
      DeleteEntity(v);
      n++;
    }
  }
  act(src, acc, "dv", null, { radius, count: n });
  return { deleted: n };
}
function deleteVehicle(src, netId) {
  const acc = requirePerm(src, "vehicles.delete");
  const ent = NetworkGetEntityFromNetworkId(netId);
  if (!ent || !DoesEntityExist(ent) || GetEntityType(ent) !== 2) throw new RpcError("NOT_FOUND");
  const driver = GetPedInVehicleSeat(ent, -1);
  if (driver && IsPedAPlayer(driver)) throw new RpcError("VEHICLE_OCCUPIED");
  DeleteEntity(ent);
  act(src, acc, "deleteVehicle", null, { netId });
  return { ok: true };
}
function repair(src) {
  const acc = requirePerm(src, "vehicles.spawn");
  emitNet("fw:staff:repair", src);
  act(src, acc, "repair", null);
  return { ok: true };
}
var WEATHER_SET = new Set(WEATHERS.map((w) => w.value));
function setWeather(src, weather) {
  const acc = requirePerm(src, "world.control");
  const w = weather.toUpperCase();
  if (!WEATHER_SET.has(w)) throw new RpcError("INVALID_WEATHER");
  return patchAs(acc, "world", { weather: w });
}
function setTime(src, hour, minute) {
  const acc = requirePerm(src, "world.control");
  return patchAs(acc, "world", { hour, minute });
}
function toggleWorld(src, field) {
  const acc = requirePerm(src, "world.control");
  return patchAs(acc, "world", { [field]: !get2("world")[field] });
}
function startWorldClock() {
  onChange("world", (v) => {
    GlobalState.set("fw:world:clock", { hour: v.hour, minute: v.minute, at: Math.floor(Date.now() / 1e3), rate: v.minutesPerRealMinute, frozen: v.freezeTime }, true);
  });
}
async function searchOffline(src, query) {
  requirePerm(src, "players.offline");
  const like = `%${query.replace(/[%_\\]/g, (c) => `\\${c}`)}%`;
  return db.query(
    `SELECT c.id, c.account_id, c.first_name, c.last_name, a.last_seen_at AS last_seen
       FROM characters c JOIN user_accounts a ON a.id = c.account_id
      WHERE c.deleted_at IS NULL AND (CONCAT(c.first_name, ' ', c.last_name) LIKE ? OR c.id = ?)
      ORDER BY c.id DESC LIMIT 30`,
    [like, Number(query) || 0]
  );
}

// src/server/services/logs.ts
var RULES2 = [
  [/^(staff\.|gestion\.)/, "staff"],
  [/^(inventory\.|clothes\.)/, "inventory"],
  [/^vehicle\./, "vehicles"],
  [/^crew\./, "society"],
  [/^(robbery\.|mission\.|police\.)/, "illegal"],
  [/^(bank\.|money\.|ledger\.|cash\.|p2p\.)/, "economy"],
  [/^(rpc\.|security\.)/, "anticheat"]
];
var WARN = /(ban|kick|warn|slay|clear|disable|freeze|violation)/;
var categoryOf2 = (action) => {
  var _a;
  return ((_a = RULES2.find(([re]) => re.test(action))) == null ? void 0 : _a[1]) ?? "players";
};
async function list3(src) {
  requirePerm(src, "gestion.logs");
  const rows = await db.query("SELECT id, at, actor_type, actor_id, action, target_type, target_id, details FROM audit_logs ORDER BY id DESC LIMIT 500");
  const ids = [...new Set(rows.filter((r) => r.actor_type === "PLAYER" && r.actor_id).map((r) => Number(r.actor_id)))].filter(Number.isInteger);
  const names = /* @__PURE__ */ new Map();
  if (ids.length) {
    const chars = await db.query(
      `SELECT id, first_name, last_name FROM characters WHERE id IN (${ids.map(() => "?").join(",")})`,
      ids
    );
    for (const c of chars) names.set(c.id, `${c.first_name} ${c.last_name}`);
  }
  return rows.map((r) => {
    let details = {};
    try {
      details = r.details ? JSON.parse(r.details) : {};
    } catch {
    }
    const metadata = {};
    for (const [k, v] of Object.entries(details)) if (k !== "slots") metadata[k] = typeof v === "string" ? v : JSON.stringify(v);
    if (r.target_type) metadata.cible = `${r.target_type} ${r.target_id ?? ""}`.trim();
    const actorName = r.actor_type === "PLAYER" ? names.get(Number(r.actor_id)) ?? `Personnage #${r.actor_id}` : r.actor_type === "ADMIN" ? `Staff (compte #${r.actor_id})` : r.actor_type === "SYSTEM" ? "Syst\xE8me" : "Service";
    const at2 = r.at instanceof Date ? r.at.toISOString() : `${String(r.at).replace(" ", "T")}Z`;
    return {
      id: String(r.id),
      category: categoryOf2(r.action),
      level: WARN.test(r.action) ? "warning" : "info",
      timestamp: at2,
      playerName: actorName,
      playerId: String(r.actor_id ?? ""),
      action: r.action,
      details: Object.entries(metadata).slice(0, 4).map(([k, v]) => `${k} : ${v}`).join(" \xB7 ").slice(0, 300),
      metadata
    };
  });
}

// src/server/services/crewUi.ts
var CREW_COLORS = [
  "#A439A2",
  "#198D31",
  "#10561F",
  "#186E94",
  "#091B51",
  "#722E21",
  "#452019",
  "#DF6F21",
  "#44C9E5",
  "#FFFFFF",
  "#A9D4AE",
  "#ECCA32",
  "#AA1E1E",
  "#151515",
  "#149690",
  "#BA7F22",
  "#6399E0",
  "#B34141",
  "#12583A",
  "#717171"
];
var PERM_LABELS = {
  "members.invite": ["Recruter un joueur", 2],
  "members.kick": ["Exclure un joueur", 2],
  "members.manage_roles": ["Promouvoir / r\xE9trograder, g\xE9rer les grades", 2],
  "crew.settings": ["Modifier le crew (couleur, devise)", 3],
  "bank.view": ["Voir la banque du crew", 3],
  "bank.deposit": ["D\xE9poser sur la banque", 3],
  "bank.withdraw": ["Retirer de la banque", 3],
  "spend.general": ["D\xE9penses g\xE9n\xE9rales", 3],
  "vehicle.buy": ["Acheter des v\xE9hicules", 3],
  "vehicle.sell": ["Vendre des v\xE9hicules", 3],
  "garage.access": ["Utiliser les v\xE9hicules du crew", 3],
  "property.buy": ["Acheter des propri\xE9t\xE9s", 3],
  "property.sell": ["Vendre des propri\xE9t\xE9s", 3],
  "business.access": ["Acc\xE8s aux entreprises", 3],
  "business.manage": ["G\xE9rer les entreprises", 3],
  "stock.access": ["Acc\xE8s aux stocks", 3],
  "diplomacy.manage": ["Diplomatie", 3],
  "war.declare": ["D\xE9clarer une guerre", 3]
};
var gradeOf = (list6, r) => list6.length - 1 - list6.findIndex((x) => x.id === r.id);
async function context(characterId) {
  const ctx = await loadMemberContext(characterId);
  if (!ctx) throw new RpcError("NOT_IN_CREW");
  return ctx;
}
async function radial(characterId) {
  const ctx = await loadMemberContext(characterId);
  if (!ctx) return null;
  const c = await db.single("SELECT name, tag, color_primary, level, xp FROM crews WHERE id = ?", [ctx.crewId]);
  const pr = progressOf(Number((c == null ? void 0 : c.xp) ?? 0), crewCurve());
  return {
    crew: (c == null ? void 0 : c.name) ?? "Crew",
    tag: (c == null ? void 0 : c.tag) ?? "",
    color: (c == null ? void 0 : c.color_primary) ?? "#33963C",
    level: pr.level,
    xp: pr.current,
    next: pr.needed,
    role: ctx.role.name,
    canManage: ctx.can("members.manage_roles") || ctx.can("crew.settings") || ctx.can("members.kick"),
    canInvite: ctx.can("members.invite")
  };
}
async function screen2(characterId) {
  const ctx = await context(characterId);
  const info2 = await info(characterId);
  if (!info2) throw new RpcError("NOT_IN_CREW");
  const list6 = await rolesOf(ctx.crewId);
  const crew = info2.crew;
  const roleById = new Map(list6.map((r) => [r.id, r]));
  const vehs = (await list2(characterId)).filter((v) => v.owner === "CREW");
  const canManage = ctx.can("members.manage_roles");
  return {
    type: "crew",
    crewType: "normal",
    name: crew.name,
    label: crew.name,
    devise: crew.description ?? "",
    colorsList: CREW_COLORS,
    color: Math.max(0, CREW_COLORS.indexOf(crew.colorPrimary)),
    menuColor: `${crew.colorPrimary}4D`,
    nextRankPercent: 0,
    infos: [
      { label: "Niveau", value: crew.level },
      { label: "R\xE9putation", value: crew.reputation },
      { label: "Membres actifs", value: info2.activeNow ?? 0 }
    ],
    permissions: list6.filter((r) => !r.isFounder).map((r) => ({
      edit: canManage && (ctx.role.isFounder || r.rankOrder > ctx.role.rankOrder),
      editRoleName: canManage,
      id: 1,
      grade: gradeOf(list6, r),
      gradeName: r.name,
      fname: r.name,
      lname: "",
      permission: CREW_PERMISSIONS.map((p) => ({ fname: PERM_LABELS[p][0], idname: p, lname: "", id: PERM_LABELS[p][1], IsAcces: r.permissions.has(p) }))
    })),
    canManageGrades: canManage,
    ownGrade: gradeOf(list6, ctx.role),
    maxRank: list6.length - 1,
    rankLabels: Object.fromEntries(list6.map((r) => [String(gradeOf(list6, r)), r.name])),
    members: info2.members.map((m) => {
      const r = roleById.get(m.roleId);
      return {
        identifier: String(m.characterId),
        id: m.characterId,
        fname: m.firstName,
        lname: m.lastName,
        time: 0,
        xp: 0,
        rank: r ? gradeOf(list6, r) : 0,
        Information: { mugshot: "", roles: (r == null ? void 0 : r.name) ?? "", seniority: String(m.joinedAt).slice(0, 10), speciality: "", status: m.online, classements: [] }
      };
    }),
    properties: [],
    territories: [],
    vehs: vehs.map((v) => ({ vehName: v.label, pounded: v.status === "impounded", plate: v.plate }))
  };
}
async function updateSettings(characterId, colorIndex, devise) {
  const ctx = await context(characterId);
  if (!ctx.can("crew.settings")) throw new RpcError("NO_PERMISSION");
  const color = CREW_COLORS[colorIndex];
  if (!color) throw new RpcError("INVALID_COLOR");
  await db.update("UPDATE crews SET color_primary = ?, description = ? WHERE id = ?", [color, devise.slice(0, 1e3), ctx.crewId]);
  audit({ actorType: "PLAYER", actorId: characterId, action: "crew.settings", targetType: "crew", targetId: ctx.crewId, details: { color } });
  await refreshPublic(ctx.crewId);
  return { ok: true };
}
function saveRolePermissions(characterId, roleName, perms, rename) {
  return withCrewLock(characterId, async (ctx) => {
    if (!ctx.can("members.manage_roles")) throw new RpcError("NO_PERMISSION");
    const list6 = await rolesOf(ctx.crewId);
    const role = list6.find((r) => r.name.toLowerCase() === roleName.toLowerCase());
    if (!role || role.isFounder) throw new RpcError("NOT_FOUND");
    if (!ctx.role.isFounder && role.rankOrder <= ctx.role.rankOrder) throw new RpcError("TARGET_PROTECTED");
    const next = Object.entries(perms).filter(([k, v]) => v === true && isPermission(k)).map(([k]) => k);
    if (!ctx.role.isFounder && next.some((p) => !ctx.role.permissions.has(p))) throw new RpcError("CANNOT_GRANT");
    const name = rename && /^[\p{L}\p{N} '-]{2,32}$/u.test(rename) ? rename : role.name;
    await db.update("UPDATE crew_roles SET permissions = ?, name = ? WHERE id = ?", [JSON.stringify(next), name, role.id]);
    audit({ actorType: "PLAYER", actorId: characterId, action: "crew.role.permissions", targetType: "crew", targetId: ctx.crewId, details: { role: role.id, name, perms: next } });
    return { ok: true };
  });
}
async function moveMember(characterId, targetId, up2) {
  const ctx = await context(characterId);
  const list6 = (await rolesOf(ctx.crewId)).filter((r) => !r.isFounder).sort((a, b) => a.rankOrder - b.rankOrder);
  const target3 = await db.single("SELECT role_id FROM crew_members WHERE character_id = ? AND crew_id = ?", [targetId, ctx.crewId]);
  if (!target3) throw new RpcError("NOT_FOUND");
  const i = list6.findIndex((r) => r.id === Number(target3.role_id));
  if (i < 0) throw new RpcError("TARGET_PROTECTED");
  const next = list6[up2 ? i - 1 : i + 1];
  if (!next) throw new RpcError(up2 ? "ALREADY_TOP" : "ALREADY_BOTTOM");
  await setRole(characterId, targetId, next.id);
  return { ok: true, newRole: next.name };
}
function tagFrom(text) {
  return text.normalize("NFD").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 5);
}
async function createFromScreen(characterId, rawName, label2, colorHex, devise, requestId2, now) {
  const name = (label2.trim().length >= 3 ? label2 : rawName).trim().replace(/\s+/g, " ");
  let tag = tagFrom(rawName);
  if (tag.length < 2) tag = tagFrom(name);
  if (tag.length < 2) throw new RpcError("INVALID_NAME");
  const r = await create(characterId, name, tag, requestId2, now);
  const ctx = await loadMemberContext(characterId);
  if (ctx) {
    const color = CREW_COLORS.includes(colorHex) ? colorHex : CREW_COLORS[0];
    await db.update("UPDATE crews SET color_primary = ?, description = ? WHERE id = ?", [color, devise.slice(0, 1e3), ctx.crewId]);
    await refreshPublic(ctx.crewId);
  }
  return r;
}
function inviteNearest(src, characterId, targetSrc, now) {
  const a = serverPosition(src), b = serverPosition(targetSrc);
  if (!a || !b || distance(a, b) > 5) throw new RpcError("TOO_FAR");
  return invite(characterId, targetSrc, now);
}

// src/server/services/gestionPlayers.ts
var CATS = ["items", "weapons", "clothes", "keys"];
var slotNumber = (c, x, y) => CATS.indexOf(c) * 1e5 + y * 4 + x;
function slotFromNumber(n) {
  const ci = Math.floor(n / 1e5), rest = n % 1e5;
  const category = CATS[ci];
  if (!category || rest < 0) return null;
  return { category, at: { x: rest % 4, y: Math.floor(rest / 4) } };
}
var LIST_SQL = `
  SELECT c.id, c.account_id, c.first_name, c.last_name, c.created_at, a.last_seen_at AS last_seen,
    (SELECT value FROM account_identifiers WHERE account_id = c.account_id AND kind = 'discord' LIMIT 1) AS discord,
    (SELECT value FROM account_identifiers WHERE account_id = c.account_id AND kind IN ('license2','license') ORDER BY kind DESC LIMIT 1) AS license,
    (SELECT cr.name FROM crew_members cm JOIN crews cr ON cr.id = cm.crew_id WHERE cm.character_id = c.id) AS crew,
    (SELECT balance FROM ledger_accounts WHERE owner_type = 'PLAYER' AND owner_id = c.id AND kind = 'bank') AS bank,
    (SELECT balance FROM ledger_accounts WHERE owner_type = 'PLAYER' AND owner_id = c.id AND kind = 'cash') AS cash,
    (SELECT COUNT(*) FROM sanctions WHERE account_id = c.account_id AND kind = 'warn' AND revoked_at IS NULL) AS warns,
    (SELECT COUNT(*) FROM sanctions WHERE account_id = c.account_id AND kind = 'ban' AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at > UTC_TIMESTAMP(3))) AS banned,
    (SELECT SUM(TIMESTAMPDIFF(MINUTE, started_at, COALESCE(ended_at, UTC_TIMESTAMP(3)))) FROM game_sessions WHERE account_id = c.account_id) AS playtime
  FROM characters c JOIN user_accounts a ON a.id = c.account_id
  WHERE c.deleted_at IS NULL`;
var day = (v) => v ? (v instanceof Date ? v.toISOString() : String(v)).slice(0, 10) : "";
function online(characterId) {
  const src = srcOf(characterId);
  return { online: src !== null, source: src ?? void 0 };
}
function summary(r) {
  const o = online(r.id);
  return {
    id: r.id,
    ...o,
    name: `${r.first_name} ${r.last_name}`,
    discord: (r.discord ?? "").replace(/^discord:/, ""),
    identifier: r.license ?? "",
    dateCreation: day(r.created_at),
    lastConnection: o.online ? "En ligne" : day(r.last_seen),
    playtime: Number(r.playtime ?? 0),
    warns: Number(r.warns),
    crew: r.crew ?? "\u2014",
    job: "\u2014",
    bank: Number(r.bank ?? 0),
    cash: Number(r.cash ?? 0),
    status: Number(r.banned) > 0 ? "Banni" : "Actif",
    image: "",
    characters: [],
    vehicles: [],
    instances: [],
    inventory: [],
    premium: { status: "", vcoins: 0, history: [] }
  };
}
async function list4(src) {
  requirePerm(src, "players.view");
  const rows = await db.query(`${LIST_SQL} ORDER BY a.last_seen_at DESC, c.id DESC LIMIT 500`);
  return rows.map(summary);
}
async function detail(src, characterId) {
  requirePerm(src, "players.view");
  const r = await db.single(`${LIST_SQL} AND c.id = ?`, [characterId]);
  if (!r) throw new RpcError("NOT_FOUND");
  const base = summary(r);
  const chars = await db.query(
    "SELECT id, first_name, last_name FROM characters WHERE account_id = ? AND deleted_at IS NULL ORDER BY slot",
    [r.account_id]
  );
  const inv = await view(characterId);
  const vehs = await list2(characterId);
  const logs = await db.query(
    "SELECT at, action, details FROM audit_logs WHERE (actor_type = 'PLAYER' AND actor_id = ?) OR (target_type = 'CHARACTER' AND target_id = ?) ORDER BY id DESC LIMIT 60",
    [String(characterId), String(characterId)]
  );
  const bucket = base.online ? GetPlayerRoutingBucket(String(base.source)) : 0;
  return {
    ...base,
    characters: chars.map((c) => ({ id: c.id, firstname: c.first_name, lastname: c.last_name })),
    inventory: inv.items.map((i) => ({ slot: slotNumber(i.type, i.position.x, i.position.y), name: i.label, count: i.count, type: i.type })),
    vehicles: vehs.map((v) => ({ model: `${v.label} \xB7 ${v.plate}`, plate: v.plate })),
    instances: bucket !== 0 ? [{ id: bucket, name: `Instance ${bucket}`, canTp: has(src, "players.teleport") }] : [],
    serverLogs: logs.map((l) => ({ date: (l.at instanceof Date ? l.at.toISOString() : String(l.at)).slice(0, 16).replace("T", " "), action: l.action }))
  };
}
async function setItemAmount(src, characterId, slot, count) {
  const acc = requirePerm(src, "players.inventory");
  const loc = slotFromNumber(slot);
  if (!loc) throw new RpcError("NOT_FOUND");
  const cur = (await view(characterId)).items.find((i) => i.type === loc.category && i.position.x === loc.at.x && i.position.y === loc.at.y);
  if (!cur) throw new RpcError("NOT_FOUND");
  if (count < cur.count) await staffRemove(characterId, loc.category, loc.at, cur.count - count);
  else if (count > cur.count) await giveItem2(characterId, cur.name, count - cur.count, cur.metadatas);
  audit({ actorType: "ADMIN", actorId: acc, action: "staff.item.set", targetType: "CHARACTER", targetId: characterId, details: { name: cur.name, from: cur.count, to: count } });
  return { ok: true };
}
async function accountOf(characterId) {
  const r = await db.single("SELECT account_id FROM characters WHERE id = ?", [characterId]);
  if (!r) throw new RpcError("NOT_FOUND");
  return Number(r.account_id);
}
async function ban2(src, characterId, reason, hours, now) {
  return ban(src, await accountOf(characterId), reason, hours, now);
}
async function unban2(src, characterId) {
  requirePerm(src, "sanctions.unban");
  const accountId = await accountOf(characterId);
  const bans = await db.query("SELECT id FROM sanctions WHERE account_id = ? AND kind = 'ban' AND revoked_at IS NULL", [accountId]);
  for (const b of bans) await unban(src, b.id);
  return { ok: true, revoked: bans.length };
}
async function warn2(src, characterId, reason) {
  const s = srcOf(characterId);
  if (s !== null) return warn(src, s, reason);
  const acc = requirePerm(src, "sanctions.warn");
  const accountId = await accountOf(characterId);
  await db.insert("INSERT INTO sanctions (account_id, kind, reason, issued_by) VALUES (?, ?, ?, ?)", [accountId, "warn", reason, acc]);
  audit({ actorType: "ADMIN", actorId: acc, action: "staff.warn", targetType: "ACCOUNT", targetId: accountId, details: { reason, offline: true } });
  return { ok: true };
}

// src/server/services/gestionCrews.ts
var CREW_SQL = `SELECT c.id, c.name, c.tag, c.description, c.logo_url, c.color_primary, c.level, c.xp, c.reputation, c.created_at,
  (SELECT CONCAT(ch.first_name, ' ', ch.last_name) FROM characters ch WHERE ch.id = c.founder_character_id) AS founder,
  (SELECT COUNT(*) FROM crew_members cm WHERE cm.crew_id = c.id) AS members
  FROM crews c WHERE c.status = 'active'`;
var view2 = (r) => ({
  id: r.id,
  name: r.name,
  tag: r.tag,
  description: r.description ?? "",
  logo: r.logo_url ?? "",
  color: r.color_primary,
  level: Number(r.level),
  xp: Number(r.xp),
  reputation: Number(r.reputation),
  founder: r.founder ?? "\u2014",
  members: Number(r.members),
  createdAt: String(r.created_at).slice(0, 10)
});
async function list5(src) {
  requirePerm(src, "gestion.crews");
  return (await db.query(`${CREW_SQL} ORDER BY c.name`)).map(view2);
}
async function detail2(src, crewId) {
  requirePerm(src, "gestion.crews");
  const r = await db.single(`${CREW_SQL} AND c.id = ?`, [crewId]);
  if (!r) throw new RpcError("CREW_NOT_FOUND");
  const roles3 = await rolesOf(crewId);
  const members = await db.query(
    `SELECT cm.character_id, ch.first_name, ch.last_name, cm.role_id, cm.joined_at FROM crew_members cm JOIN characters ch ON ch.id = cm.character_id
      WHERE cm.crew_id = ? ORDER BY cm.joined_at`,
    [crewId]
  );
  const vehicles = await db.query("SELECT model, plate, status FROM vehicles WHERE owner_type = 'CREW' AND owner_id = ? AND status <> 'destroyed'", [crewId]);
  const bank = await balance(await ensureAccount("CREW", crewId, "bank"));
  return {
    ...view2(r),
    bank,
    roles: roles3.map((x) => ({ id: x.id, name: x.name, rankOrder: x.rankOrder, isFounder: x.isFounder })),
    members: members.map((m) => ({
      id: Number(m.character_id),
      fname: m.first_name,
      lname: m.last_name,
      roleId: Number(m.role_id),
      joinedAt: String(m.joined_at).slice(0, 10),
      online: srcOf(Number(m.character_id)) !== null
    })),
    vehicles: vehicles.map((v) => ({ vehName: v.model, plate: v.plate, status: v.status }))
  };
}
async function save4(src, input) {
  const acc = requirePerm(src, "gestion.crews");
  if (validateCrewIdentity(input.name, input.tag)) throw new RpcError("INVALID_NAME");
  if (!/^#[0-9a-fA-F]{6}$/.test(input.color)) throw new RpcError("INVALID_COLOR");
  if (input.logo !== "" && !/^https:\/\/[^\s"'<>]{3,250}$/.test(input.logo)) throw new RpcError("INVALID_IMAGE");
  try {
    const n = await withCrewIdLock(input.id, () => db.update(
      "UPDATE crews SET name = ?, tag = ?, color_primary = ?, description = ?, logo_url = ?, level = ?, xp = ?, reputation = ? WHERE id = ? AND status = 'active'",
      [input.name, input.tag, input.color, input.description, input.logo || null, input.level, input.xp, input.reputation, input.id]
    ));
    if (n === 0) throw new RpcError("CREW_NOT_FOUND");
  } catch (e) {
    if (isDuplicate(e, "name") || isDuplicate(e, "tag")) throw new RpcError("NAME_TAKEN");
    throw e;
  }
  audit({ actorType: "ADMIN", actorId: acc, action: "crew.admin.save", targetType: "crew", targetId: input.id, details: { name: input.name, tag: input.tag, level: input.level, xp: input.xp } });
  await refreshPublic(input.id);
  return detail2(src, input.id);
}
async function setRole3(src, crewId, characterId, roleId) {
  const acc = requirePerm(src, "gestion.crews");
  await adminSetRole(crewId, characterId, roleId, acc);
  return detail2(src, crewId);
}
async function kick3(src, crewId, characterId, now) {
  const acc = requirePerm(src, "gestion.crews");
  await adminKick(crewId, characterId, acc, now);
  return detail2(src, crewId);
}
async function addMember(src, crewId, characterId, now) {
  const acc = requirePerm(src, "gestion.crews");
  await adminAddMember(crewId, characterId, acc, now);
  return detail2(src, crewId);
}
async function dissolve(src, crewId, now) {
  const acc = requirePerm(src, "gestion.crews");
  return adminDissolve(crewId, acc, now);
}

// src/server/services/death.ts
var log21 = logger("death");
var dead = /* @__PURE__ */ new Map();
var seq = Date.now() % 1e6;
var settings8 = () => get2("medical");
function announce2(src, d) {
  const s = settings8();
  emitNet("fw:death:state", src, { dead: true, timer: respawnRemaining(d.at, Date.now(), s.respawnSeconds), id: src });
}
function start7() {
  setInterval(() => {
    for (const s of all()) {
      if (!s.characterId) continue;
      const ped = GetPlayerPed(String(s.src));
      if (!ped) continue;
      const hp = GetEntityHealth(ped);
      const d = dead.get(s.src);
      if (!d && hp <= 0) {
        const nd = { characterId: s.characterId, at: Date.now(), seq: seq++ };
        dead.set(s.src, nd);
        audit({ actorType: "SYSTEM", action: "player.death", targetType: "CHARACTER", targetId: s.characterId, details: { seq: nd.seq } });
        announce2(s.src, nd);
      } else if (d && hp > 100 && Date.now() - d.at > 3e3) {
        dead.delete(s.src);
        emitNet("fw:death:state", s.src, { dead: false });
      }
    }
  }, 1e3);
}
async function respawn(src, characterId) {
  const d = dead.get(src);
  if (!d || d.characterId !== characterId) throw new RpcError("NOT_DEAD");
  const s = settings8();
  if (respawnRemaining(d.at, Date.now(), s.respawnSeconds) > 0) throw new RpcError("TOO_EARLY");
  dead.delete(src);
  const bal = await balances(characterId);
  const fee = medicalFee(bal.cash, s);
  const pay2 = splitPayment(fee, bal.cash, bal.bank);
  const key = `death:${characterId}:${d.seq}`;
  try {
    if (pay2.cash > 0) await charge(characterId, "cash", pay2.cash, "medical.fee", `${key}:cash`, "fw-core:death");
    if (pay2.bank > 0) await charge(characterId, "bank", pay2.bank, "medical.fee", `${key}:bank`, "fw-core:death");
  } catch (e) {
    log21.warn("medical fee failed", { characterId, err: String(e) });
  }
  if (insideOf(src)) exit(src, true);
  const pos3 = serverPosition(src) ?? { x: 0, y: 0, z: 0, heading: 0 };
  const h = nearestHospital(pos3, s.hospitals);
  const p = (h == null ? void 0 : h.position) ?? { x: 298.6, y: -584.5, z: 43.3, w: 70 };
  SetEntityCoords(GetPlayerPed(String(src)), p.x, p.y, p.z, false, false, false, false);
  audit({ actorType: "SYSTEM", action: "player.respawn", targetType: "CHARACTER", targetId: characterId, details: { hospital: h == null ? void 0 : h.id, fee, paid: pay2.cash + pay2.bank } });
  emitNet("fw:death:state", src, { dead: false });
  emitNet("fw:death:respawn", src, { x: p.x, y: p.y, z: p.z, w: p.w ?? 0, protection: s.protectionSeconds, fee: pay2.cash + pay2.bank, hospital: (h == null ? void 0 : h.label) ?? "H\xF4pital" });
  return { ok: true, fee: pay2.cash + pay2.bank };
}
function state3(src) {
  const d = dead.get(src);
  return d ? { dead: true, timer: respawnRemaining(d.at, Date.now(), settings8().respawnSeconds) } : { dead: false, timer: 0 };
}
function forget6(src) {
  dead.delete(src);
}

// src/server/services/heists.ts
var log22 = logger("heists");
var heists = () => get2("heists").list ?? [];
var missionDefs = () => get2("missions").list ?? [];
async function load4(leader, heistId) {
  const r = await db.single(
    "SELECT preps_done, cooldown_until FROM heist_progress WHERE leader_character = ? AND heist_id = ?",
    [leader, heistId]
  );
  if (!r) return EMPTY_PROGRESS;
  const until = r.cooldown_until ? r.cooldown_until instanceof Date ? r.cooldown_until.getTime() : Date.parse(`${String(r.cooldown_until).replace(" ", "T")}Z`) : 0;
  return { prepsDone: JSON.parse(r.preps_done), cooldownUntil: until };
}
async function save5(leader, heistId, p) {
  await db.update(
    `INSERT INTO heist_progress (leader_character, heist_id, preps_done, cooldown_until) VALUES (?, ?, ?, ?)
    ON DUPLICATE KEY UPDATE preps_done = VALUES(preps_done), cooldown_until = VALUES(cooldown_until), updated_at = UTC_TIMESTAMP(3)`,
    [leader, heistId, JSON.stringify(p.prepsDone), p.cooldownUntil > 0 ? sqlTime(p.cooldownUntil) : null]
  );
}
function requireHideout(src) {
  var _a;
  const i = insideOf(src);
  if (!i || ((_a = i.def) == null ? void 0 : _a.type) !== "hideout") throw new RpcError("NOT_IN_HIDEOUT");
  return i;
}
async function board(src, characterId, now) {
  var _a, _b, _c;
  requireHideout(src);
  const mdefs = new Map(missionDefs().map((m) => [m.id, m]));
  const out = [];
  for (const h of heists().filter((x) => x.enabled)) {
    const p = await load4(characterId, h.id);
    const remaining = remainingPreps(h, p);
    out.push({
      id: h.id,
      label: h.label,
      description: h.description,
      minPlayers: h.minPlayers,
      minLevel: h.minLevel ?? 0,
      cooldownSeconds: Math.max(0, Math.ceil((p.cooldownUntil - now) / 1e3)),
      preps: h.preps.map((m) => {
        var _a2;
        return { id: m, label: ((_a2 = mdefs.get(m)) == null ? void 0 : _a2.label) ?? m, done: p.prepsDone.includes(m), exists: mdefs.has(m) };
      }),
      finale: { id: h.finale, label: ((_a = mdefs.get(h.finale)) == null ? void 0 : _a.label) ?? h.finale, reward: ((_b = mdefs.get(h.finale)) == null ? void 0 : _b.reward) ?? 0, ready: remaining.length === 0, exists: mdefs.has(h.finale) }
    });
  }
  return { heists: out, players: countNearbyCrew(src, ((_c = get(src)) == null ? void 0 : _c.crewId) ?? null) };
}
async function launch(src, characterId, heistId, missionId, now) {
  var _a;
  const i = requireHideout(src);
  const h = heists().find((x) => x.id === heistId);
  if (!h) throw new RpcError("NOT_FOUND");
  if ((h.minLevel ?? 0) > 0 && await levelOf2(characterId) < (h.minLevel ?? 0)) throw new RpcError("LEVEL_TOO_LOW");
  const players2 = countNearbyCrew(src, ((_a = get(src)) == null ? void 0 : _a.crewId) ?? null);
  const err = canLaunch(h, await load4(characterId, h.id), missionId, players2, now);
  if (err) throw new RpcError(err);
  for (const o of occupants(i.ownedId)) exit(o, true);
  const r = await startMission(src, characterId, missionId, now, true);
  audit({ actorType: "PLAYER", actorId: characterId, action: "heist.launch", targetType: "HEIST", targetId: h.id, details: { missionId, runId: r.runId } });
  return r;
}
function start8() {
  onFinish(async (run, status) => {
    if (status !== "success") return;
    for (const h of heistsOfMission(heists(), run.missionId)) {
      const before = await load4(run.leader, h.id);
      const next = recordSuccess(h, before, run.missionId, Date.now());
      if (next === before) continue;
      await save5(run.leader, h.id, next);
      const src = srcOf(run.leader);
      const finale = run.missionId === h.finale;
      if (src !== null) emitNet("fw:notify", src, { kind: "crew", key: finale ? "heist.done" : "heist.prep", label: h.label, left: finale ? 0 : remainingPreps(h, next).length });
      audit({ actorType: "SYSTEM", action: finale ? "heist.finale" : "heist.prep", targetType: "HEIST", targetId: h.id, details: { leader: run.leader, missionId: run.missionId } });
      log22.info("heist progress", { heist: h.id, leader: run.leader, mission: run.missionId });
    }
  });
}

// src/server/services/boards.ts
var BOARD_LABEL = { apartment: "Ordinateur", bunker: "Ordinateur du bunker", arcade: "Borne de la salle d\u2019arcade" };
function requireBoard(src) {
  const i = insideOf(src);
  const board2 = (i == null ? void 0 : i.def) ? boardOfProperty(i.def.type) : null;
  if (!i || !board2) throw new RpcError("NO_BOARD");
  return { inside: i, board: board2 };
}
var listFor = (board2) => (get2("missions").list ?? []).filter((m) => m.enabled && !m.heistOnly && (m.board ?? "contact") === board2);
async function view3(src, characterId, now) {
  var _a, _b;
  const { inside: inside2, board: board2 } = requireBoard(src);
  const out = [];
  for (const m of listFor(board2)) {
    const last = await db.single(
      "SELECT ended_at FROM mission_runs WHERE leader_character = ? AND mission_id = ? AND ended_at IS NOT NULL ORDER BY ended_at DESC LIMIT 1",
      [characterId, m.id]
    );
    const ended = last ? last.ended_at instanceof Date ? last.ended_at.getTime() : Date.parse(`${String(last.ended_at).replace(" ", "T")}Z`) : 0;
    const cooldown = Math.max(0, Math.ceil((ended + m.cooldownMinutes * 6e4 - now) / 1e3));
    out.push({
      id: m.id,
      label: m.label,
      description: m.description,
      reward: m.reward,
      maxPlayers: m.maxPlayers,
      timeLimitMinutes: m.timeLimitMinutes,
      cooldownSeconds: cooldown,
      hostile: m.steps.some((s) => s.type === "eliminate"),
      wanted: Math.max(0, ...m.steps.map((s) => s.wantedLevel ?? 0)),
      steps: m.steps.length
    });
  }
  return {
    board: board2,
    title: BOARD_LABEL[board2],
    property: ((_a = inside2.def) == null ? void 0 : _a.label) ?? "",
    missions: out,
    players: countNearbyCrew(src, ((_b = get(src)) == null ? void 0 : _b.crewId) ?? null)
  };
}
async function launch2(src, characterId, missionId, now) {
  const { inside: inside2, board: board2 } = requireBoard(src);
  if (!listFor(board2).some((m) => m.id === missionId)) throw new RpcError("NOT_FOUND");
  for (const o of occupants(inside2.ownedId)) exit(o, true);
  const r = await startMission(src, characterId, missionId, now, true);
  audit({ actorType: "PLAYER", actorId: characterId, action: "mission.board.launch", targetType: "MISSION_RUN", targetId: r.runId, details: { missionId, board: board2 } });
  return r;
}

// src/server/services/staffCommands.ts
var log23 = logger("staff-cmd");
var reply = (src, ok2, text) => emitNet("fw:staff:reply", src, { ok: ok2, text });
var ERRORS = {
  NO_PERMISSION: "Permission insuffisante.",
  TARGET_OFFLINE: "Joueur introuvable.",
  TARGET_PROTECTED: "Grade \xE9gal ou sup\xE9rieur au v\xF4tre.",
  NO_CHARACTER: "Ce joueur n\u2019a pas de personnage charg\xE9.",
  UNKNOWN_ITEM: "Item inconnu.",
  SPAWN_FAILED: "Mod\xE8le invalide ou cr\xE9ation impossible.",
  INVALID_WEATHER: "M\xE9t\xE9o inconnue.",
  NOT_JAILED: "Ce joueur n\u2019est pas en prison.",
  NOT_FOUND: "Aucune position enregistr\xE9e.",
  TOO_HEAVY: "Inventaire trop lourd."
};
var int2 = (v) => {
  const n = Number(v);
  return Number.isInteger(n) ? n : NaN;
};
var num2 = (v) => Number(String(v ?? "").replace(",", "."));
function who(src, v) {
  if (v === void 0 || v === "me") return src;
  const n = int2(v);
  if (!Number.isInteger(n) || !get(n)) throw new RpcError("TARGET_OFFLINE");
  return n;
}
var COMMANDS = {
  car: { perm: "vehicles.spawn", usage: "/car <mod\xE8le>", help: "V\xE9hicule temporaire", run: async (src, a) => {
    if (!a[0] || !/^[a-z0-9_]{2,30}$/i.test(a[0])) return "Utilisation : /car <mod\xE8le>";
    await spawnCar(src, a[0].toLowerCase());
    return `V\xE9hicule ${a[0]} cr\xE9\xE9.`;
  } },
  dv: { perm: "vehicles.delete", usage: "/dv [rayon]", help: "Supprimer le v\xE9hicule occup\xE9 ou ceux autour", run: (src, a) => {
    const r = Math.min(50, Math.max(1, num2(a[0]) || 5));
    return `${deleteVehicles(src, r).deleted} v\xE9hicule(s) supprim\xE9(s).`;
  } },
  repair: { perm: "vehicles.spawn", usage: "/repair", help: "R\xE9parer le v\xE9hicule", run: (src) => {
    repair(src);
    return "V\xE9hicule r\xE9par\xE9.";
  } },
  tp: { perm: "players.teleport", usage: "/tp <x> <y> <z>", help: "Se t\xE9l\xE9porter", run: (src, a) => {
    const [x, y, z] = [num2(a[0]), num2(a[1]), num2(a[2])];
    if (![x, y, z].every(Number.isFinite)) return "Utilisation : /tp <x> <y> <z>";
    teleportTo(src, x, y, z);
    return "T\xE9l\xE9port\xE9.";
  } },
  goto: { perm: "players.teleport", usage: "/goto <id>", help: "Aller au joueur", run: (src, a) => {
    goto(src, who(src, a[0]));
    return "T\xE9l\xE9port\xE9 au joueur.";
  } },
  bring: { perm: "players.teleport", usage: "/bring <id>", help: "Ramener le joueur", run: (src, a) => {
    bring(src, who(src, a[0]));
    return "Joueur ramen\xE9.";
  } },
  return: { perm: "players.teleport", usage: "/return <id>", help: "Renvoyer le joueur \xE0 sa position d\u2019avant", run: (src, a) => {
    returnPlayer(src, who(src, a[0]));
    return "Joueur renvoy\xE9.";
  } },
  heal: { perm: "players.heal", usage: "/heal [id]", help: "Soigner", run: (src, a) => {
    heal(src, who(src, a[0]));
    return "Soign\xE9.";
  } },
  revive: { perm: "players.heal", usage: "/revive [id]", help: "R\xE9animer", run: (src, a) => {
    heal(src, who(src, a[0]));
    return "R\xE9anim\xE9.";
  } },
  kill: { perm: "players.slay", usage: "/kill <id>", help: "Tuer le joueur", run: (src, a) => {
    slay(src, who(src, a[0]));
    return "Fait.";
  } },
  freeze: { perm: "players.freeze", usage: "/freeze <id>", help: "Geler", run: (src, a) => {
    freeze(src, who(src, a[0]), true);
    return "Joueur gel\xE9.";
  } },
  unfreeze: { perm: "players.freeze", usage: "/unfreeze <id>", help: "D\xE9geler", run: (src, a) => {
    freeze(src, who(src, a[0]), false);
    return "Joueur d\xE9gel\xE9.";
  } },
  spectate: { perm: "players.spectate", usage: "/spectate <id>", help: "Regarder un joueur", run: (src, a) => {
    const t = who(src, a[0]);
    const r = spectate(src, t);
    emitNet("fw:staff:spectate", src, { target: t, ...r });
    return "Spectate lanc\xE9.";
  } },
  kick: { perm: "players.kick", usage: "/kick <id> <raison>", help: "Expulser", run: async (src, a) => {
    const reason = a.slice(1).join(" ");
    if (reason.length < 3) return "Utilisation : /kick <id> <raison>";
    await kick2(src, who(src, a[0]), reason);
    return "Joueur expuls\xE9.";
  } },
  warn: { perm: "sanctions.warn", usage: "/warn <id> <raison>", help: "Avertir", run: async (src, a) => {
    const reason = a.slice(1).join(" ");
    if (reason.length < 3) return "Utilisation : /warn <id> <raison>";
    await warn(src, who(src, a[0]), reason);
    return "Avertissement enregistr\xE9.";
  } },
  msg: { perm: "players.message", usage: "/msg <id> <message>", help: "Message priv\xE9", run: (src, a) => {
    const text = a.slice(1).join(" ");
    if (text.length < 2) return "Utilisation : /msg <id> <message>";
    message(src, who(src, a[0]), text.slice(0, 300));
    return "Message envoy\xE9.";
  } },
  jail: { perm: "players.jail", usage: "/jail <id> <minutes> <raison>", help: "Mettre en prison", run: async (src, a) => {
    const minutes = int2(a[1]);
    const reason = a.slice(2).join(" ");
    if (!(minutes >= 1 && minutes <= 600) || reason.length < 3) return "Utilisation : /jail <id> <minutes> <raison>";
    await staffJail(src, who(src, a[0]), minutes, reason);
    return `Joueur en prison pour ${minutes} min.`;
  } },
  unjail: { perm: "players.jail", usage: "/unjail <id>", help: "Lib\xE9rer de prison", run: async (src, a) => {
    await staffUnjail(src, who(src, a[0]));
    return "Joueur lib\xE9r\xE9.";
  } },
  giveitem: { perm: "items.give", usage: "/giveitem <id> <item> [quantit\xE9]", help: "Donner un item", run: async (src, a) => {
    var _a;
    const t = who(src, a[0]);
    const count = Math.min(1e3, Math.max(1, int2(a[2]) || 1));
    if (!a[1]) return "Utilisation : /giveitem <id> <item> [quantit\xE9]";
    const c = (_a = get(t)) == null ? void 0 : _a.characterId;
    if (!c) throw new RpcError("NO_CHARACTER");
    await giveItemTo(src, c, a[1], count);
    return `${count} \xD7 ${a[1]} donn\xE9(s).`;
  } },
  clearinventory: { perm: "players.inventory", usage: "/clearinventory <id>", help: "Vider l\u2019inventaire (contenu gard\xE9 dans les logs)", run: async (src, a) => {
    var _a;
    const t = who(src, a[0]);
    target(src, t);
    const c = (_a = get(t)) == null ? void 0 : _a.characterId;
    if (!c) throw new RpcError("NO_CHARACTER");
    return `Inventaire vid\xE9 (${(await clearInventory(src, c)).removed} cases).`;
  } },
  givemoney: { perm: "money.give", usage: "/givemoney <id> <cash|bank> <montant>", help: "Cr\xE9diter / d\xE9biter", run: async (src, a) => {
    const account = a[1] === "bank" ? "bank" : a[1] === "cash" ? "cash" : null;
    const amount = int2(a[2]);
    if (!account || !Number.isInteger(amount) || amount === 0) return "Utilisation : /givemoney <id> <cash|bank> <montant>";
    await adjustMoney(src, who(src, a[0]), account, amount, `cmd:${src}:${Date.now()}`);
    return `Ajustement de ${amount} $ (${account}).`;
  } },
  announce: { perm: "announce", usage: "/announce <message>", help: "Annonce serveur", run: (src, a) => {
    const m = a.join(" ");
    if (m.length < 3) return "Utilisation : /announce <message>";
    announce(src, m.slice(0, 300));
    return "Annonce envoy\xE9e.";
  } },
  weather: { perm: "world.control", usage: "/weather <type>", help: "M\xE9t\xE9o (EXTRASUNNY, CLEAR, RAIN, THUNDER, FOGGY, SNOW\u2026)", run: async (src, a) => {
    if (!a[0]) return "Utilisation : /weather <type>";
    await setWeather(src, a[0]);
    return `M\xE9t\xE9o : ${a[0].toUpperCase()}.`;
  } },
  time: { perm: "world.control", usage: "/time <heure> [minute]", help: "Heure du jeu", run: async (src, a) => {
    const h = int2(a[0]);
    const m = a[1] === void 0 ? 0 : int2(a[1]);
    if (!(h >= 0 && h <= 23) || !(m >= 0 && m <= 59)) return "Utilisation : /time <0-23> [0-59]";
    await setTime(src, h, m);
    return `Heure : ${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}.`;
  } },
  freezetime: { perm: "world.control", usage: "/freezetime", help: "Figer / reprendre l\u2019heure", run: async (src) => (await toggleWorld(src, "freezeTime")).freezeTime ? "Heure fig\xE9e." : "Heure reprise." },
  blackout: { perm: "world.control", usage: "/blackout", help: "Coupure de courant", run: async (src) => (await toggleWorld(src, "blackout")).blackout ? "Black-out activ\xE9." : "Black-out d\xE9sactiv\xE9." }
};
function available(src) {
  return Object.entries(COMMANDS).filter(([, c]) => has(src, c.perm)).map(([name, c]) => ({ name, usage: c.usage, help: c.help }));
}
function register2() {
  for (const [name, c] of Object.entries(COMMANDS)) {
    RegisterCommand(name, (src, args) => {
      if (!src) return;
      if (!has(src, c.perm)) return reply(src, false, ERRORS.NO_PERMISSION);
      Promise.resolve().then(() => c.run(src, args)).then((text) => reply(src, true, text)).catch((e) => {
        const code = e instanceof RpcError ? e.code : "INTERNAL_ERROR";
        if (!(e instanceof RpcError)) log23.error("command failed", { name, err: String(e) });
        reply(src, false, ERRORS[code] ?? `Erreur : ${code}`);
      });
    }, false);
  }
  log23.info("staff commands registered", { count: Object.keys(COMMANDS).length });
}

// src/server/services/identity.ts
var import_node_crypto2 = require("node:crypto");
var KINDS = ["license2", "license", "fivem", "discord", "steam", "xbl", "live"];
function readIdentifiers(src) {
  const out = {};
  for (const k of KINDS) {
    const v = GetPlayerIdentifierByType(src, k);
    if (v) out[k] = v;
  }
  return out;
}
function ipHash(src, salt) {
  const ep = GetPlayerEndpoint(src);
  if (!ep) return null;
  const ip = ep.replace(/:\d+$/, "");
  return (0, import_node_crypto2.createHash)("sha256").update(salt + ip).digest("hex");
}
async function resolveAccount(ids) {
  const primary = ids.license2 ?? ids.license;
  if (!primary) return { error: "NO_LICENSE" };
  let acc = await db.single("SELECT id, public_id FROM user_accounts WHERE primary_license = ?", [primary]);
  let created = false;
  if (!acc) {
    const publicId = ulid();
    const id2 = await db.insert("INSERT INTO user_accounts (public_id, primary_license) VALUES (?, ?)", [publicId, primary]);
    acc = { id: id2, public_id: publicId };
    created = true;
  }
  for (const [kind, value] of Object.entries(ids)) {
    const owner = await db.scalar("SELECT account_id FROM account_identifiers WHERE kind = ? AND value = ?", [kind, value]);
    if (owner == null) {
      await db.query("INSERT IGNORE INTO account_identifiers (account_id, kind, value) VALUES (?, ?, ?)", [acc.id, kind, value]);
    } else if (owner !== acc.id) {
      await db.query(
        "INSERT INTO audit_logs (actor_type, action, target_type, target_id, details) VALUES ('SYSTEM', 'identity.conflict', 'account', ?, ?)",
        [String(acc.id), JSON.stringify({ kind, otherAccount: owner })]
      );
      if (kind === "license" || kind === "license2") return { error: "IDENTIFIER_CONFLICT" };
    } else {
      await db.query("UPDATE account_identifiers SET last_seen_at = UTC_TIMESTAMP(3) WHERE kind = ? AND value = ?", [kind, value]);
    }
  }
  return { accountId: acc.id, publicId: acc.public_id, created };
}
async function activeBan(accountId) {
  return db.single(
    "SELECT reason, expires_at FROM sanctions WHERE account_id = ? AND kind = 'ban' AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at > UTC_TIMESTAMP(3)) ORDER BY issued_at DESC LIMIT 1",
    [accountId]
  );
}

// ../../../../packages/shared-config/identity.json
var identity_default = {
  $comment: "Single source of truth for the project identity. The final name is NOT decided yet; change it here only.",
  codename: "MERIDIAN",
  displayName: "Project Meridian",
  shortName: "MRD",
  tagline: "Build an empire. Together.",
  resourcePrefix: "fw",
  currency: { symbol: "$", code: "LSD", label: "Los Santos Dollar" },
  website: "https://example.invalid",
  discord: null
};

// src/server/main.ts
var log24 = logger("main");
var pendingByLicense = /* @__PURE__ */ new Map();
var PENDING_TTL_MS = 5 * 6e4;
var PRIVATE_BUCKET_BASE = 1e5;
on("playerConnecting", (_name, _setKick, deferrals) => {
  const src = String(source);
  deferrals.defer();
  (async () => {
    deferrals.update("V\xE9rification du compte\u2026");
    const ids = readIdentifiers(src);
    const res = await resolveAccount(ids);
    if ("error" in res) {
      return deferrals.done(res.error === "NO_LICENSE" ? "Identifiant Rockstar introuvable. Relancez FiveM." : "Conflit de compte d\xE9tect\xE9, contactez le support.");
    }
    const ban3 = await activeBan(res.accountId);
    if (ban3) return deferrals.done(`Acc\xE8s suspendu : ${ban3.reason}${ban3.expires_at ? ` (jusqu'au ${ban3.expires_at} UTC)` : ""}`);
    if (isActive() && get2("discord").requireMember) {
      deferrals.update("V\xE9rification Discord\u2026");
      const roles3 = await memberRoles(discordIdOf(Number(src)), true);
      if (roles3 === null) return deferrals.done("Rejoignez notre serveur Discord (et liez Discord \xE0 FiveM) pour vous connecter.");
    }
    pendingByLicense.set(ids.license2 ?? ids.license, { accountId: res.accountId, at: Date.now() });
    const screen3 = get2("loadingScreen");
    deferrals.handover({ fw: { displayName: identity_default.displayName, tagline: screen3.tagline || identity_default.tagline, shortName: identity_default.shortName, screen: screen3 } });
    deferrals.done();
  })().catch((e) => {
    log24.error("connecting failed", e);
    deferrals.done("Erreur serveur temporaire, r\xE9essayez.");
  });
});
on("playerJoining", async () => {
  const src = Number(source);
  const ids = readIdentifiers(String(src));
  const lic = ids.license2 ?? ids.license;
  const pending = lic ? pendingByLicense.get(lic) : void 0;
  if (!lic || !pending) return DropPlayer(String(src), "Session invalide, reconnectez-vous.");
  pendingByLicense.delete(lic);
  for (const s of all()) if (s.accountId === pending.accountId && s.src !== src) DropPlayer(String(s.src), "Connexion depuis un autre client.");
  const sessionId = await db.insert("INSERT INTO game_sessions (account_id, ip_hash) VALUES (?, ?)", [pending.accountId, config.ipSalt ? ipHash(String(src), config.ipSalt) : null]);
  await db.query("UPDATE user_accounts SET last_seen_at = UTC_TIMESTAMP(3) WHERE id = ?", [pending.accountId]);
  open(src, pending.accountId, sessionId);
  await load(src).catch((e) => log24.warn("staff load failed", String(e)));
  SetPlayerRoutingBucket(String(src), PRIVATE_BUCKET_BASE + src);
});
on("playerDropped", async (reason) => {
  const src = Number(source);
  const s = close(src);
  forget(src);
  forget2(src);
  forget3(src);
  forget5(src);
  forget6(src);
  void forget4(src);
  if (s == null ? void 0 : s.characterId) forgetCharacter(s.characterId);
  if (!s) return;
  try {
    if (s.characterId) await unload2(s.characterId);
    await unload(s, "drop", Date.now());
    await onDrop(src, s.characterId);
  } finally {
    await db.query("UPDATE game_sessions SET ended_at = UTC_TIMESTAMP(3), end_reason = ? WHERE id = ?", [String(reason ?? "drop").slice(0, 64), s.sessionId]);
  }
});
var NAME = str({ min: 2, max: 32, trim: true, pattern: /^[A-Za-zÀ-ÖØ-öø-ÿ' -]+$/ });
var id = () => int({ min: 1, max: Number.MAX_SAFE_INTEGER });
var serverId = () => int({ min: 1, max: 65535 });
var empty = obj({});
var slow = { capacity: 3, refillPerSec: 0.2 };
var money_ = { capacity: 5, refillPerSec: 0.5 };
register("character.list", { schema: empty, requireCharacter: false }, (ctx) => {
  const s = get(ctx.src);
  return s ? list(s.accountId) : [];
});
var appearance = { parse: (v) => validateAppearance(v) };
register(
  "character.create",
  { schema: obj({ firstName: NAME, lastName: NAME, appearance }), requireCharacter: false, rate: slow },
  (ctx, p) => create2(ctx.src, p)
);
register(
  "character.select",
  { schema: obj({ id: id() }), requireCharacter: false, rate: slow },
  async (ctx, p) => {
    const r = await select(ctx.src, p.id, ctx.now);
    await load3(p.id);
    await onCharacterLoaded2(ctx.src, p.id);
    await publish3(p.id);
    return r;
  }
);
register(
  "presence.activity",
  { schema: obj({ idleMs: num({ min: 0, max: 864e5 }), moved: bool() }), rate: { capacity: 3, refillPerSec: 0.05 } },
  (ctx, p) => onActivity(ctx.characterId, p.idleMs, p.moved, ctx.now)
);
register("bank.balances", { schema: empty }, (ctx) => balances(ctx.characterId));
register("bank.history", { schema: empty, rate: slow }, (ctx) => history3(ctx.characterId));
register(
  "bank.deposit",
  { schema: obj({ amount: money(), requestId: requestId() }), rate: money_ },
  (ctx, p) => deposit(ctx.src, ctx.characterId, p.amount, p.requestId)
);
register(
  "bank.withdraw",
  { schema: obj({ amount: money(), requestId: requestId() }), rate: money_ },
  (ctx, p) => withdraw(ctx.src, ctx.characterId, p.amount, p.requestId)
);
register(
  "bank.transfer",
  { schema: obj({ target: serverId(), amount: money(), requestId: requestId() }), rate: money_ },
  (ctx, p) => transfer(ctx.characterId, p.target, p.amount, p.requestId)
);
register("bank.screen", { schema: empty, rate: { capacity: 6, refillPerSec: 1 } }, (ctx) => screen(ctx.characterId, ctx.now));
register("bank.locations", { schema: empty, rate: slow }, () => BANK_LOCATIONS);
register(
  "bank.transferIban",
  { schema: obj({ iban: str({ min: 8, max: 20 }), amount: money(), requestId: requestId() }), rate: money_ },
  (ctx, p) => transferIban(ctx.characterId, p.iban, p.amount, p.requestId)
);
register(
  "cash.give",
  { schema: obj({ target: serverId(), amount: money(), requestId: requestId() }), rate: money_ },
  (ctx, p) => giveCash(ctx.src, ctx.characterId, p.target, p.amount, p.requestId)
);
register("crew.info", { schema: empty }, (ctx) => info(ctx.characterId));
register(
  "crew.create",
  { schema: obj({ name: str({ min: 3, max: 40 }), tag: str({ min: 2, max: 5 }), requestId: requestId() }), rate: slow },
  (ctx, p) => create(ctx.characterId, p.name, p.tag, p.requestId, ctx.now)
);
register("crew.invite", { schema: obj({ target: serverId() }), rate: slow }, (ctx, p) => invite(ctx.characterId, p.target, ctx.now));
register("crew.invitations", { schema: empty }, (ctx) => myInvitations(ctx.characterId));
register(
  "crew.respond",
  { schema: obj({ invitationId: id(), accept: bool() }), rate: slow },
  (ctx, p) => respond(ctx.characterId, p.invitationId, p.accept, ctx.now)
);
register("crew.leave", { schema: empty, rate: slow }, (ctx) => leave(ctx.characterId, ctx.now));
register("crew.kick", { schema: obj({ characterId: id() }), rate: slow }, (ctx, p) => kick(ctx.characterId, p.characterId, ctx.now));
register("crew.setRole", { schema: obj({ characterId: id(), roleId: id() }), rate: slow }, (ctx, p) => setRole(ctx.characterId, p.characterId, p.roleId));
register("crew.transferLeadership", { schema: obj({ characterId: id() }), rate: slow }, (ctx, p) => transferLeadership(ctx.characterId, p.characterId));
register("crew.radial", { schema: empty }, (ctx) => radial(ctx.characterId));
register("crew.screen", { schema: empty, rate: slow }, (ctx) => screen2(ctx.characterId));
register(
  "crew.settings",
  { schema: obj({ color: int({ min: 0, max: 50 }), devise: str({ min: 0, max: 200, trim: true }) }), rate: slow },
  (ctx, p) => updateSettings(ctx.characterId, p.color, p.devise)
);
register(
  "crew.rolePermissions",
  { schema: obj({ role: str({ min: 1, max: 32 }), permissions: json({ maxBytes: 2e3 }), rename: optional(str({ min: 2, max: 32, trim: true })) }), rate: slow },
  (ctx, p) => saveRolePermissions(ctx.characterId, p.role, p.permissions, p.rename ?? null)
);
register("crew.moveMember", { schema: obj({ characterId: id(), up: bool() }), rate: slow }, (ctx, p) => moveMember(ctx.characterId, p.characterId, p.up));
register(
  "crew.createScreen",
  { schema: obj({ name: str({ min: 2, max: 40, trim: true }), label: str({ min: 0, max: 40, trim: true }), color: str({ min: 4, max: 7 }), devise: str({ min: 0, max: 200, trim: true }), requestId: requestId() }), requireCharacter: true, rate: slow },
  (ctx, p) => createFromScreen(ctx.characterId, p.name, p.label, p.color, p.devise, p.requestId, ctx.now)
);
register("crew.inviteNearest", { schema: obj({ target: serverId() }), rate: slow }, (ctx, p) => inviteNearest(ctx.src, ctx.characterId, p.target, ctx.now));
register("crew.bank", { schema: empty }, (ctx) => crewBalance(ctx.characterId));
register(
  "crew.deposit",
  { schema: obj({ amount: money(), requestId: requestId() }), rate: money_ },
  (ctx, p) => crewDeposit(ctx.characterId, p.amount, p.requestId)
);
register(
  "crew.withdraw",
  { schema: obj({ amount: money(), requestId: requestId() }), rate: money_ },
  (ctx, p) => crewWithdraw(ctx.characterId, p.amount, p.requestId, ctx.now)
);
register("crew.approvals", { schema: empty }, (ctx) => pendingApprovals(ctx.characterId));
register(
  "crew.vote",
  { schema: obj({ approvalId: id(), vote: literal("approve", "reject") }), rate: slow },
  (ctx, p) => voteApproval(ctx.characterId, p.approvalId, p.vote)
);
var REASON = str({ min: 3, max: 200, trim: true });
var staffRate = { capacity: 10, refillPerSec: 1 };
var target2 = obj({ target: serverId() });
register("staff.me", { schema: empty, requireCharacter: false }, (ctx) => me(ctx.src));
register("staff.players", { schema: empty, requireCharacter: false, rate: staffRate }, (ctx) => players(ctx.src));
register("staff.sanctions", { schema: obj({ accountId: id() }), requireCharacter: false, rate: staffRate }, (ctx, p) => sanctionsOf(ctx.src, p.accountId));
register("staff.goto", { schema: target2, requireCharacter: false, rate: staffRate }, (ctx, p) => goto(ctx.src, p.target));
register("staff.bring", { schema: target2, requireCharacter: false, rate: staffRate }, (ctx, p) => bring(ctx.src, p.target));
register("staff.freeze", { schema: obj({ target: serverId(), frozen: bool() }), requireCharacter: false, rate: staffRate }, (ctx, p) => freeze(ctx.src, p.target, p.frozen));
register("staff.heal", { schema: target2, requireCharacter: false, rate: staffRate }, (ctx, p) => heal(ctx.src, p.target));
register("staff.spectate", { schema: target2, requireCharacter: false, rate: staffRate }, (ctx, p) => spectate(ctx.src, p.target));
register("staff.stopSpectate", { schema: empty, requireCharacter: false, rate: staffRate }, (ctx) => stopSpectate(ctx.src));
register("staff.kick", { schema: obj({ target: serverId(), reason: REASON }), requireCharacter: false, rate: staffRate }, (ctx, p) => kick2(ctx.src, p.target, p.reason));
register("staff.warn", { schema: obj({ target: serverId(), reason: REASON }), requireCharacter: false, rate: staffRate }, (ctx, p) => warn(ctx.src, p.target, p.reason));
register(
  "staff.ban",
  { schema: obj({ accountId: id(), reason: REASON, hours: optional(int({ min: 1, max: 87600 })) }), requireCharacter: false, rate: staffRate },
  (ctx, p) => ban(ctx.src, p.accountId, p.reason, p.hours ?? null, ctx.now)
);
register("staff.unban", { schema: obj({ sanctionId: id() }), requireCharacter: false, rate: staffRate }, (ctx, p) => unban(ctx.src, p.sanctionId));
register(
  "staff.money",
  { schema: obj({ target: serverId(), account: literal("cash", "bank"), amount: int({ min: -1e7, max: 1e7 }), requestId: requestId() }), requireCharacter: false, rate: staffRate },
  (ctx, p) => adjustMoney(ctx.src, p.target, p.account, p.amount, p.requestId)
);
register("staff.announce", { schema: obj({ message: str({ min: 3, max: 300, trim: true }) }), requireCharacter: false, rate: { capacity: 2, refillPerSec: 0.05 } }, (ctx, p) => announce(ctx.src, p.message));
register("staff.reports", { schema: empty, requireCharacter: false, rate: staffRate }, (ctx) => reports(ctx.src));
register("staff.reportClaim", { schema: obj({ id: id() }), requireCharacter: false, rate: staffRate }, (ctx, p) => claimReport(ctx.src, p.id));
register("staff.reportClose", { schema: obj({ id: id() }), requireCharacter: false, rate: staffRate }, (ctx, p) => closeReport(ctx.src, p.id));
register("staff.roles", { schema: empty, requireCharacter: false, rate: staffRate }, (ctx) => roles2(ctx.src));
register("staff.setRole", { schema: obj({ accountId: id(), roleId: optional(id()) }), requireCharacter: false, rate: staffRate }, (ctx, p) => setRole2(ctx.src, p.accountId, p.roleId ?? null));
var gRate = { capacity: 20, refillPerSec: 2 };
var KEY = str({ min: 2, max: 40, pattern: /^[a-zA-Z]+$/ });
register("gestion.modules", { schema: empty, requireCharacter: false, rate: gRate }, (ctx) => forStaff(ctx.src));
register(
  "gestion.save",
  { schema: obj({ key: KEY, value: json({ maxBytes: 2e5 }), version: int({ min: 0, max: 1e9 }) }), requireCharacter: false, rate: { capacity: 5, refillPerSec: 0.5 } },
  (ctx, p) => save(ctx.src, p.key, p.value, p.version)
);
register("gestion.history", { schema: obj({ key: KEY }), requireCharacter: false, rate: gRate }, (ctx, p) => history4(ctx.src, p.key));
register("gestion.permissions", { schema: empty, requireCharacter: false, rate: gRate }, (ctx) => permissionsPage(ctx.src));
register("gestion.roleSave", {
  schema: obj({
    id: optional(id()),
    name: str({ min: 2, max: 32, trim: true }),
    rank: int({ min: 1, max: 999 }),
    color: str({ min: 7, max: 7, pattern: /^#[0-9a-fA-F]{6}$/ }),
    discordRoleId: optional(str({ min: 17, max: 20, pattern: /^\d+$/ })),
    permissions: array(str({ min: 1, max: 40 }), { max: 64 })
  }),
  requireCharacter: false,
  rate: { capacity: 5, refillPerSec: 0.5 }
}, (ctx, p) => saveRole(ctx.src, { ...p, discordRoleId: p.discordRoleId ?? null, permissions: p.permissions }));
register("gestion.roleDelete", { schema: obj({ id: id() }), requireCharacter: false, rate: { capacity: 5, refillPerSec: 0.5 } }, (ctx, p) => deleteRole(ctx.src, p.id));
register("gestion.resources", { schema: empty, requireCharacter: false, rate: gRate }, (ctx) => resources(ctx.src));
register(
  "gestion.resourceAction",
  { schema: obj({ name: str({ min: 1, max: 64, pattern: /^[\w\-.\[\]]+$/ }), action: literal("start", "stop", "restart") }), requireCharacter: false, rate: { capacity: 5, refillPerSec: 0.2 } },
  (ctx, p) => resourceAction(ctx.src, p.name, p.action)
);
register(
  "gestion.scheduleRestart",
  { schema: obj({ minutes: optional(int({ min: 1, max: 120 })) }), requireCharacter: false, rate: { capacity: 2, refillPerSec: 0.05 } },
  (ctx, p) => scheduleRestart(ctx.src, p.minutes ?? null)
);
var SITE = str({ min: 3, max: 40, pattern: /^[a-z0-9-]+$/ });
var robRate = { capacity: 6, refillPerSec: 0.5 };
register("robbery.start", { schema: obj({ siteId: SITE }), rate: robRate }, (ctx, p) => startRobbery(ctx.src, ctx.characterId, p.siteId, ctx.now));
register(
  "robbery.lootBegin",
  { schema: obj({ siteId: SITE, point: int({ min: 0, max: 8 }) }), rate: robRate },
  (ctx, p) => lootBegin(ctx.src, ctx.characterId, p.siteId, p.point, ctx.now)
);
register(
  "robbery.lootFinish",
  { schema: obj({ siteId: SITE, point: int({ min: 0, max: 8 }) }), rate: robRate },
  (ctx, p) => lootFinish(ctx.src, ctx.characterId, p.siteId, p.point, ctx.now)
);
var RUN = str({ min: 26, max: 26, pattern: /^[0-9A-HJKMNP-TV-Z]{26}$/ });
var misRate = { capacity: 8, refillPerSec: 0.5 };
register("mission.start", { schema: obj({ missionId: SITE }), rate: misRate }, (ctx, p) => startMission(ctx.src, ctx.characterId, p.missionId, ctx.now));
register("mission.arrive", { schema: obj({ runId: RUN }), rate: misRate }, (ctx, p) => stepArrive(ctx.src, ctx.characterId, p.runId, ctx.now));
register("mission.interactBegin", { schema: obj({ runId: RUN }), rate: misRate }, (ctx, p) => stepInteractBegin(ctx.src, ctx.characterId, p.runId, ctx.now));
register("mission.interactFinish", { schema: obj({ runId: RUN }), rate: misRate }, (ctx, p) => stepInteractFinish(ctx.src, ctx.characterId, p.runId, ctx.now));
register("mission.abandon", { schema: obj({ runId: RUN }), rate: misRate }, (ctx, p) => abandon(ctx.characterId, p.runId, ctx.now));
register("mission.current", { schema: empty, rate: misRate }, (ctx) => myRun(ctx.characterId));
var vehRate = { capacity: 8, refillPerSec: 0.5 };
register("vehicle.list", { schema: empty, rate: vehRate }, (ctx) => list2(ctx.characterId));
register("vehicle.catalogue", { schema: empty, rate: vehRate }, () => catalogue());
register(
  "vehicle.buy",
  { schema: obj({ model: str({ min: 2, max: 30, pattern: /^[a-z0-9_]+$/ }), payWith: literal("bank", "crew"), requestId: requestId() }), rate: { capacity: 3, refillPerSec: 0.1 } },
  (ctx, p) => buy(ctx.src, ctx.characterId, p.model, p.payWith, p.requestId, ctx.now)
);
register(
  "vehicle.takeOut",
  { schema: obj({ vehicleId: id(), garageId: str({ min: 2, max: 30, pattern: /^[a-z0-9-]+$/ }) }), rate: vehRate },
  (ctx, p) => takeOut(ctx.src, ctx.characterId, p.vehicleId, p.garageId)
);
register("vehicle.store", { schema: empty, rate: vehRate }, (ctx) => store(ctx.src, ctx.characterId));
register(
  "vehicle.lock",
  { schema: obj({ netId: int({ min: 1, max: 65535 }) }), rate: { capacity: 6, refillPerSec: 1 } },
  (ctx, p) => toggleLock(ctx.src, ctx.characterId, p.netId)
);
var CAT = literal("items", "weapons", "clothes", "keys");
var POS = obj({ x: int({ min: 0, max: 3 }), y: int({ min: 0, max: 500 }) });
var invRate = { capacity: 20, refillPerSec: 4 };
register("inventory.get", { schema: empty, rate: invRate }, (ctx) => view(ctx.characterId));
register("inventory.move", { schema: obj({ category: CAT, from: POS, to: POS }), rate: invRate }, (ctx, p) => moveItem(ctx.characterId, p.category, p.from, p.to));
register(
  "inventory.split",
  { schema: obj({ category: CAT, from: POS, count: int({ min: 1, max: 1e5 }) }), rate: invRate },
  (ctx, p) => splitItem(ctx.characterId, p.category, p.from, p.count)
);
register("inventory.use", { schema: obj({ category: CAT, at: POS }), rate: { capacity: 4, refillPerSec: 1 } }, (ctx, p) => useItem(ctx.src, ctx.characterId, p.category, p.at));
register(
  "inventory.give",
  { schema: obj({ target: serverId(), category: CAT, at: POS, count: int({ min: 1, max: 1e5 }) }), rate: { capacity: 4, refillPerSec: 0.5 } },
  (ctx, p) => give(ctx.src, ctx.characterId, p.target, p.category, p.at, p.count)
);
register("inventory.syncAmmo", { schema: obj({ ammo: int({ min: 0, max: 9999 }) }), rate: { capacity: 4, refillPerSec: 1 } }, (ctx, p) => syncAmmo(ctx.src, ctx.characterId, p.ammo));
register("inventory.trunk", { schema: obj({ netId: int({ min: 1, max: 2e9 }) }), rate: invRate }, (ctx, p) => openTrunk(ctx.src, ctx.characterId, p.netId));
register("inventory.closeTarget", { schema: empty, rate: invRate }, (ctx) => closeTarget(ctx.src));
register(
  "inventory.transfer",
  { schema: obj({ from: literal("inventory", "target"), category: CAT, at: POS, count: int({ min: 1, max: 1e5 }) }), rate: invRate },
  (ctx, p) => transfer2(ctx.src, ctx.characterId, p.from, p.category, p.at, p.count)
);
register("inventory.moveTarget", { schema: obj({ category: CAT, from: POS, to: POS }), rate: invRate }, (ctx, p) => moveInTarget(ctx.src, ctx.characterId, p.category, p.from, p.to));
register("inventory.reload", { schema: empty, rate: { capacity: 3, refillPerSec: 1 } }, (ctx) => reload(ctx.src, ctx.characterId));
register("jail.state", { schema: empty, rate: { capacity: 5, refillPerSec: 1 } }, (ctx) => state2(ctx.src));
register("jail.surrender", { schema: obj({ up: bool() }), rate: { capacity: 6, refillPerSec: 1 } }, (ctx, p) => setSurrender(ctx.src, p.up));
register("jail.workBegin", { schema: obj({ point: int({ min: 0, max: 20 }) }), rate: { capacity: 4, refillPerSec: 0.5 } }, (ctx, p) => workBegin(ctx.src, p.point));
register("jail.workFinish", { schema: empty, rate: { capacity: 4, refillPerSec: 0.5 } }, (ctx) => workFinish(ctx.src));
register("jail.escapeBegin", { schema: empty, rate: { capacity: 3, refillPerSec: 0.2 } }, (ctx) => escapeBegin(ctx.src));
register("jail.escapeFinish", { schema: empty, rate: { capacity: 3, refillPerSec: 0.2 } }, (ctx) => escapeFinish(ctx.src));
register("jail.escapeCancel", { schema: empty, rate: { capacity: 3, refillPerSec: 0.5 } }, (ctx) => escapeCancel(ctx.src));
register(
  "staff.jail",
  { schema: obj({ target: serverId(), minutes: int({ min: 1, max: 600 }), reason: REASON }), requireCharacter: false, rate: staffRate },
  (ctx, p) => staffJail(ctx.src, p.target, p.minutes, p.reason)
);
register("staff.unjail", { schema: target2, requireCharacter: false, rate: staffRate }, (ctx, p) => staffUnjail(ctx.src, p.target));
var OWNED = obj({ ownedId: id() });
register("property.mine", { schema: empty, rate: { capacity: 6, refillPerSec: 1 } }, (ctx) => mine(ctx.characterId));
var CUSTOM = obj({ style: optional(str({ min: 2, max: 30 })), upgrades: array(str({ min: 2, max: 30 }), { max: 8 }) });
register("property.agency", { schema: empty, rate: { capacity: 6, refillPerSec: 1 } }, (ctx) => agency(ctx.characterId));
register(
  "property.buy",
  { schema: obj({ catalogKey: str({ min: 3, max: 64, pattern: /^[a-z0-9-]+$/ }), payWith: literal("bank", "crew"), requestId: requestId(), custom: optional(CUSTOM) }), rate: { capacity: 3, refillPerSec: 0.1 } },
  (ctx, p) => buy3(ctx.src, ctx.characterId, p.catalogKey, p.payWith, p.requestId, ctx.now, p.custom ? { style: p.custom.style ?? null, upgrades: p.custom.upgrades } : void 0)
);
register(
  "property.customize",
  { schema: obj({ ownedId: id(), custom: CUSTOM, requestId: requestId() }), rate: { capacity: 3, refillPerSec: 0.1 } },
  (ctx, p) => customize(ctx.characterId, p.ownedId, { style: p.custom.style ?? null, upgrades: p.custom.upgrades }, p.requestId, ctx.now)
);
register("property.sell", { schema: OWNED, rate: { capacity: 3, refillPerSec: 0.1 } }, (ctx, p) => sell(ctx.characterId, p.ownedId));
register("property.enter", { schema: OWNED, rate: { capacity: 4, refillPerSec: 0.5 } }, (ctx, p) => enter(ctx.src, ctx.characterId, p.ownedId));
register("property.exit", { schema: empty, rate: { capacity: 4, refillPerSec: 0.5 } }, (ctx) => exit(ctx.src));
register("property.stash", { schema: OWNED, rate: { capacity: 4, refillPerSec: 0.5 } }, (ctx, p) => openStash(ctx.src, ctx.characterId, p.ownedId));
register("board.view", { schema: empty, rate: { capacity: 4, refillPerSec: 0.5 } }, (ctx) => view3(ctx.src, ctx.characterId, ctx.now));
register("board.launch", { schema: obj({ missionId: str({ min: 3, max: 40 }) }), rate: { capacity: 3, refillPerSec: 0.2 } }, (ctx, p) => launch2(ctx.src, ctx.characterId, p.missionId, ctx.now));
register("heist.board", { schema: empty, rate: { capacity: 4, refillPerSec: 0.5 } }, (ctx) => board(ctx.src, ctx.characterId, ctx.now));
register(
  "heist.launch",
  { schema: obj({ heistId: str({ min: 3, max: 40 }), missionId: str({ min: 3, max: 40 }) }), rate: { capacity: 3, refillPerSec: 0.2 } },
  (ctx, p) => launch(ctx.src, ctx.characterId, p.heistId, p.missionId, ctx.now)
);
register("death.respawn", { schema: empty, rate: { capacity: 3, refillPerSec: 0.2 } }, (ctx) => respawn(ctx.src, ctx.characterId));
register("death.state", { schema: empty, rate: { capacity: 5, refillPerSec: 1 } }, (ctx) => state3(ctx.src));
register(
  "inventory.bind",
  { schema: obj({ at: POS, slot: int({ min: 0, max: 5 }) }), rate: invRate },
  (ctx, p) => bind(ctx.characterId, p.at, p.slot === 0 ? null : p.slot)
);
register("inventory.shortcut", { schema: obj({ slot: int({ min: 1, max: 5 }) }), rate: { capacity: 4, refillPerSec: 2 } }, (ctx, p) => useShortcut(ctx.src, ctx.characterId, p.slot));
register(
  "inventory.label",
  { schema: obj({ category: CAT, at: POS, field: literal("renamed", "note"), value: str({ min: 0, max: 120, trim: true }) }), rate: invRate },
  (ctx, p) => label(ctx.characterId, p.category, p.at, p.field, p.value)
);
register(
  "inventory.drop",
  { schema: obj({ category: CAT, at: POS, count: int({ min: 1, max: 1e5 }) }), rate: { capacity: 4, refillPerSec: 0.5 } },
  (ctx, p) => drop(ctx.src, ctx.characterId, p.category, p.at, p.count)
);
register("inventory.drops", { schema: empty, rate: { capacity: 3, refillPerSec: 0.2 } }, () => listDrops());
register("inventory.pickup", { schema: obj({ id: int({ min: 1, max: 2e9 }) }), rate: { capacity: 4, refillPerSec: 1 } }, (ctx, p) => pickup(ctx.src, ctx.characterId, p.id));
register(
  "clothes.buy",
  { schema: obj({ category: str({ min: 2, max: 20 }), drawable: int({ min: -1, max: 1023 }), texture: int({ min: 0, max: 63 }), requestId: requestId() }), rate: { capacity: 6, refillPerSec: 0.5 } },
  (ctx, p) => buy2(ctx.src, ctx.characterId, p.category, p.drawable, p.texture, p.requestId)
);
register(
  "clothes.outfit",
  { schema: obj({ name: str({ min: 0, max: 40, trim: true }), requestId: requestId() }), rate: { capacity: 3, refillPerSec: 0.2 } },
  (ctx, p) => buyOutfit(ctx.src, ctx.characterId, p.name, p.requestId)
);
register("clothes.current", { schema: empty, rate: { capacity: 6, refillPerSec: 1 } }, (ctx) => current(ctx.characterId));
var CHAR = obj({ characterId: id() });
register("staff.details", { schema: target2, requireCharacter: false, rate: staffRate }, (ctx, p) => playerDetails(ctx.src, p.target));
register("staff.message", { schema: obj({ target: serverId(), text: str({ min: 2, max: 300, trim: true }) }), requireCharacter: false, rate: staffRate }, (ctx, p) => message(ctx.src, p.target, p.text));
register("staff.return", { schema: target2, requireCharacter: false, rate: staffRate }, (ctx, p) => returnPlayer(ctx.src, p.target));
register("staff.slay", { schema: target2, requireCharacter: false, rate: staffRate }, (ctx, p) => slay(ctx.src, p.target));
register("staff.positions", { schema: empty, requireCharacter: false, rate: { capacity: 4, refillPerSec: 1 } }, (ctx) => positions(ctx.src));
register("staff.list", { schema: empty, requireCharacter: false, rate: staffRate }, (ctx) => staffList(ctx.src));
register("staff.inventory", { schema: CHAR, requireCharacter: false, rate: staffRate }, (ctx, p) => inventoryOf(ctx.src, p.characterId));
register(
  "staff.removeItem",
  { schema: obj({ characterId: id(), category: CAT, at: POS, count: int({ min: 1, max: 1e5 }) }), requireCharacter: false, rate: staffRate },
  (ctx, p) => removeItem(ctx.src, p.characterId, p.category, p.at, p.count)
);
register("staff.clearInventory", { schema: CHAR, requireCharacter: false, rate: staffRate }, (ctx, p) => clearInventory(ctx.src, p.characterId));
register(
  "staff.giveItemTo",
  { schema: obj({ characterId: id(), item: str({ min: 1, max: 50 }), count: int({ min: 1, max: 1e3 }) }), requireCharacter: false, rate: staffRate },
  (ctx, p) => giveItemTo(ctx.src, p.characterId, p.item, p.count)
);
register("staff.itemCatalogue", { schema: empty, requireCharacter: false, rate: staffRate }, (ctx) => itemCatalogue(ctx.src));
register("staff.vehiclesOf", { schema: CHAR, requireCharacter: false, rate: staffRate }, (ctx, p) => vehiclesOf(ctx.src, p.characterId));
register(
  "staff.giveVehicle",
  { schema: obj({ characterId: id(), model: str({ min: 2, max: 30, pattern: /^[a-z0-9_]+$/ }) }), requireCharacter: false, rate: staffRate },
  (ctx, p) => giveVehicle(ctx.src, p.characterId, p.model)
);
register("staff.car", { schema: obj({ model: str({ min: 2, max: 30, pattern: /^[a-z0-9_]+$/ }) }), requireCharacter: false, rate: staffRate }, (ctx, p) => spawnCar(ctx.src, p.model));
register("staff.dv", { schema: obj({ radius: num({ min: 1, max: 50 }) }), requireCharacter: false, rate: staffRate }, (ctx, p) => deleteVehicles(ctx.src, p.radius));
register("staff.deleteVehicle", { schema: obj({ netId: int({ min: 1, max: 65535 }) }), requireCharacter: false, rate: staffRate }, (ctx, p) => deleteVehicle(ctx.src, p.netId));
register(
  "staff.tp",
  { schema: obj({ x: num({ min: -1e4, max: 1e4 }), y: num({ min: -1e4, max: 1e4 }), z: num({ min: -500, max: 3e3 }) }), requireCharacter: false, rate: staffRate },
  (ctx, p) => teleportTo(ctx.src, p.x, p.y, p.z)
);
register("staff.repair", { schema: empty, requireCharacter: false, rate: staffRate }, (ctx) => repair(ctx.src));
register("staff.weather", { schema: obj({ weather: str({ min: 3, max: 20 }) }), requireCharacter: false, rate: staffRate }, (ctx, p) => setWeather(ctx.src, p.weather));
register("staff.time", { schema: obj({ hour: int({ min: 0, max: 23 }), minute: int({ min: 0, max: 59 }) }), requireCharacter: false, rate: staffRate }, (ctx, p) => setTime(ctx.src, p.hour, p.minute));
register("staff.worldToggle", { schema: obj({ field: literal("freezeTime", "blackout") }), requireCharacter: false, rate: staffRate }, (ctx, p) => toggleWorld(ctx.src, p.field));
register("staff.offline", { schema: obj({ query: str({ min: 1, max: 40, trim: true }) }), requireCharacter: false, rate: staffRate }, (ctx, p) => searchOffline(ctx.src, p.query));
register("staff.commands", { schema: empty, requireCharacter: false, rate: staffRate }, (ctx) => available(ctx.src));
register(
  "staff.giveItem",
  { schema: obj({ target: serverId(), item: str({ min: 1, max: 50 }), count: int({ min: 1, max: 1e3 }) }), requireCharacter: false, rate: staffRate },
  (ctx, p) => staffGive2(ctx.src, p.target, p.item, p.count)
);
register(
  "gestion.itemGiveSelf",
  { schema: obj({ item: str({ min: 1, max: 50 }), count: int({ min: 1, max: 1e3 }) }), requireCharacter: false, rate: staffRate },
  (ctx, p) => staffGive2(ctx.src, ctx.src, p.item, p.count)
);
register("gestion.logs", { schema: empty, requireCharacter: false, rate: gRate }, (ctx) => list3(ctx.src));
var CHARID = obj({ characterId: id() });
register("gestion.players", { schema: empty, requireCharacter: false, rate: gRate }, (ctx) => list4(ctx.src));
register("gestion.player", { schema: CHARID, requireCharacter: false, rate: gRate }, (ctx, p) => detail(ctx.src, p.characterId));
register(
  "gestion.playerItemSet",
  { schema: obj({ characterId: id(), slot: int({ min: 0, max: 1e6 }), count: int({ min: 0, max: 1e5 }) }), requireCharacter: false, rate: gRate },
  (ctx, p) => setItemAmount(ctx.src, p.characterId, p.slot, p.count)
);
register(
  "gestion.playerBan",
  { schema: obj({ characterId: id(), reason: REASON, hours: int({ min: 0, max: 87600 }) }), requireCharacter: false, rate: gRate },
  (ctx, p) => ban2(ctx.src, p.characterId, p.reason, p.hours === 0 ? null : p.hours, ctx.now)
);
register("gestion.playerUnban", { schema: CHARID, requireCharacter: false, rate: gRate }, (ctx, p) => unban2(ctx.src, p.characterId));
register("gestion.playerWarn", { schema: obj({ characterId: id(), reason: REASON }), requireCharacter: false, rate: gRate }, (ctx, p) => warn2(ctx.src, p.characterId, p.reason));
var CREWID = obj({ crewId: id() });
var CREW_MEMBER = obj({ crewId: id(), characterId: id() });
register("gestion.crews", { schema: empty, requireCharacter: false, rate: gRate }, (ctx) => list5(ctx.src));
register("gestion.crew", { schema: CREWID, requireCharacter: false, rate: gRate }, (ctx, p) => detail2(ctx.src, p.crewId));
register("gestion.crewSave", {
  schema: obj({
    id: id(),
    name: str({ min: 3, max: 40, trim: true }),
    tag: str({ min: 2, max: 5, trim: true }),
    color: str({ min: 7, max: 7 }),
    description: str({ min: 0, max: 1e3, trim: true }),
    logo: str({ min: 0, max: 255, trim: true }),
    level: int({ min: 1, max: 1e3 }),
    xp: int({ min: 0, max: 1e9 }),
    reputation: int({ min: -1e6, max: 1e6 })
  }),
  requireCharacter: false,
  rate: gRate
}, (ctx, p) => save4(ctx.src, p));
register("gestion.crewSetRole", { schema: obj({ crewId: id(), characterId: id(), roleId: id() }), requireCharacter: false, rate: gRate }, (ctx, p) => setRole3(ctx.src, p.crewId, p.characterId, p.roleId));
register("gestion.crewKick", { schema: CREW_MEMBER, requireCharacter: false, rate: gRate }, (ctx, p) => kick3(ctx.src, p.crewId, p.characterId, ctx.now));
register("gestion.crewAddMember", { schema: CREW_MEMBER, requireCharacter: false, rate: gRate }, (ctx, p) => addMember(ctx.src, p.crewId, p.characterId, ctx.now));
register("gestion.crewDissolve", { schema: CREWID, requireCharacter: false, rate: gRate }, (ctx, p) => dissolve(ctx.src, p.crewId, ctx.now));
register("gestion.items", { schema: empty, requireCharacter: false, rate: gRate }, (ctx) => listForStaff(ctx.src));
register("gestion.itemSave", {
  schema: obj({
    name: str({ min: 1, max: 50 }),
    label: str({ min: 1, max: 60, trim: true }),
    weight: num({ min: 0, max: 1e3 }),
    type: str({ min: 3, max: 12 }),
    data: json({ maxBytes: 4e3 }),
    image: str({ min: 0, max: 512 }),
    stackable: bool(),
    usable: bool(),
    enabled: bool()
  }),
  requireCharacter: false,
  rate: { capacity: 10, refillPerSec: 1 }
}, (ctx, p) => save2(ctx.src, p));
register("gestion.itemDisable", { schema: obj({ name: str({ min: 1, max: 50 }) }), requireCharacter: false, rate: { capacity: 10, refillPerSec: 1 } }, (ctx, p) => disable(ctx.src, p.name));
register(
  "police.units",
  { schema: obj({ incidentId: str({ min: 5, max: 20, pattern: /^inc-\d+$/ }), netIds: array(int({ min: 1, max: 65535 }), { max: 60 }) }), rate: { capacity: 10, refillPerSec: 1 } },
  (ctx, p) => registerUnits(ctx.src, p.incidentId, p.netIds)
);
register(
  "report.create",
  { schema: obj({ message: str({ min: 5, max: 500, trim: true }) }), requireCharacter: false, rate: { capacity: 2, refillPerSec: 0.01 } },
  (ctx, p) => createReport(ctx.src, p.message)
);
var caller = () => GetInvokingResource() ?? "unknown";
exports("HasStaffPermission", (src, perm) => has(Number(src), perm));
exports("GetCharacterId", (src) => characterOf2(Number(src)));
exports("GetCrewId", (src) => {
  var _a;
  return ((_a = get(Number(src))) == null ? void 0 : _a.crewId) ?? null;
});
exports("GetSourceOfCharacter", (characterId) => srcOf(Number(characterId)));
exports("HasCrewPermission", async (characterId, perm) => {
  const ctx = await loadMemberContext(Number(characterId));
  return !!ctx && ctx.can(perm);
});
exports("EnsureAccount", (ownerType, ownerId, kind) => ensureAccount(ownerType, ownerId, kind));
exports("GetBalance", (accountId) => balance(accountId));
exports("SystemAccount", (kind) => systemAccount(kind));
exports("Post", (req) => post({ ...req, origin: `${caller()}:${req.origin ?? "unknown"}` }));
exports("Reward", (characterId, value, reason, key) => reward(characterId, value, reason, key, caller()));
exports("Charge", (characterId, from, value, reason, key) => charge(characterId, from, value, reason, key, caller()));
exports("Audit", (action, details) => audit({ actorType: "SERVICE", actorId: caller(), action, details }));
exports("RegisterRpc", (name, handler) => {
  register(`${caller().replace(/^fw-/, "").replace(/[^a-z]/g, "")}.${name}`, { schema: json({ maxBytes: 4e3 }) }, handler);
});
setCharacterLookup(characterOf2);
install();
every("discord.roles", 5 * 6e4, async () => {
  if (isActive()) await reloadAll();
});
every("police.director", 2e3, () => tick(Date.now()));
every("missions.watch", 3e3, () => tick2(Date.now()));
every("robbery.watch", 5e3, () => tick3(Date.now()));
every("heartbeat", HEARTBEAT_MS, heartbeat);
every("positions.sample", config.positionSampleMs, samplePositions);
every("positions.persist", config.positionPersistMs, persistPositions);
every("pending.cleanup", 6e4, () => {
  const now = Date.now();
  for (const [k, v] of pendingByLicense) if (now - v.at > PENDING_TTL_MS) pendingByLicense.delete(k);
});
on("onResourceStart", async (name) => {
  if (name !== GetCurrentResourceName()) return;
  await recoverAfterBoot();
  await loadAll();
  await load2();
  startWorldClock();
  start5();
  start7();
  start6();
  start8();
  start3();
  register2();
  await bootstrapDiscordAdmin();
  await recoverAfterBoot2();
  await recoverAfterBoot3();
  start();
  log24.info(`d\xE9marr\xE9 (env=${config.env})`);
});
on("onResourceStop", async (name) => {
  if (name !== GetCurrentResourceName()) return;
  stop();
  await persistPositions();
  await onShutdown(Date.now());
});
