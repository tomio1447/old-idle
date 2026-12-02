"use strict";
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const root = path.resolve(__dirname, "..");
const source = fs.readFileSync(path.join(root, "game/js/auto-hunt.js"), "utf8");
let time = 100000, vipUntil = 1000000, lease = true, blocked = false, starts = 0, trains = 0;
let onlineApi = false, remoteResolve;
const context = vm.createContext({
  module: { exports: {} }, navigator: { onLine: true },
  Date: { now: () => time },
  sessionAccount: () => ({ id: 1, vipUntil }),
  sessionToken: () => "test", accountApiConfigured: () => onlineApi,
  accountLeaseAllowsSimulation: () => lease, partyBlocksHunt: () => blocked,
  GAMEDATA: { hunts: { rats: { name: "Rats" }, locked: { requirement: {} } } },
  huntRequirementCheck: () => ({ ok: false }), toast: () => {},
  startHunt: () => { starts++; },
  startTrainingArea: () => { trains++; context.G.combat = null; context.G.training = {}; },
  accountLoadInstance: () => new Promise((resolve) => { remoteResolve = resolve; }),
  G: { p: { id: 10, gold: 0, stamina: 1000 }, combat: null, training: null }
});
vm.runInContext(source, context);
context.document = { getElementById: () => null };
const ah = context.module.exports;
const config = { enabled: true, huntId: "rats", lowGold: true, lowStamina: true,
  staminaMinutes: 60, resumeStaminaMinutes: 180, resumeGold: 10000 };
function reset() {
  ah.cancel(); ah.apply(config); ah.runtime.blocked = false; ah.runtime.identity = "1:10";
  ah.runtime.retryAt = 0;
  context.G.p = { id: 10, accountId: 1, gold: 0, stamina: 10000 };
  context.G.combat = null; context.G.training = null; context.G.guildHall = null;
  vipUntil = 1000000; lease = true; blocked = false; onlineApi = false; starts = 0; trains = 0;
}
async function main() {
  assert.throws(() => ah.normalize({ ...config, resumeStaminaMinutes: 60 }));
  assert.throws(() => ah.normalize({ ...config, resumeGold: Infinity }));
  assert.throws(() => ah.normalize({ ...config, staminaMinutes: -1 }));
  assert.equal(ah.normalize({ ...config, injected: true }).injected, undefined);
  assert.equal(ah.pauseReasons(ah.normalize(config), 3600, [], time).stamina, true);
  assert.equal(ah.pauseReasons(ah.normalize(config), 5000, [{ cost: 100, at: time - 7000 }], time).gold, false);
  assert.equal(ah.recovered(ah.normalize(config), { gold: true, stamina: true }, 10800, 10000, 20), true);
  assert.equal(ah.recovered(ah.normalize(config), { gold: true, stamina: true }, 10799, 10000, 20), false);
  assert.equal(ah.recovered(ah.normalize(config), { gold: true }, 10800, 10000, 15000), false);
  reset(); ah.terminal("boss-defeated"); ah.terminal("boss-defeated"); ah.tick();
  assert.equal(starts, 1);
  ah.tick(); assert.equal(starts, 1);
  reset(); ah.terminal("party-wipe"); ah.tick(); assert.equal(starts, 1);
  reset(); ah.terminal("quest-completed"); const release = ah.hold(); ah.tick(); assert.equal(starts, 0);
  release(); ah.tick(); assert.equal(starts, 1);
  reset(); ah.terminal("boss-defeated"); ah.cancel(); ah.tick(); assert.equal(starts, 0);
  reset(); ah.stopped({}); ah.tick(); assert.equal(starts, 0);
  reset(); ah.terminal("boss-defeated"); context.G.p.id = 11; ah.tick(); assert.equal(starts, 0);
  reset(); ah.terminal("boss-defeated"); vipUntil = time; ah.tick(); assert.equal(starts, 0);
  reset(); onlineApi = true; lease = false; ah.terminal("boss-defeated"); ah.tick(); assert.equal(starts, 0);
  reset(); blocked = true; ah.terminal("boss-defeated"); ah.tick(); assert.equal(starts, 0);
  reset(); context.G.guildHall = {}; ah.terminal("boss-defeated"); ah.tick(); assert.equal(starts, 0); assert.equal(ah.runtime.pending, null);
  reset(); ah.runtime.config.huntId = "locked"; ah.terminal("boss-defeated"); ah.tick(); assert.equal(starts, 0);
  reset(); context.G.combat = { players: [{ p: context.G.p }] };
  ah.tick(); assert.equal(trains, 0);
  context.G.p._autoHuntSupplyFailure = { cost: 100, at: time };
  ah.tick(); assert.equal(trains, 1);
  ah.tick(); assert.equal(starts, 0);
  context.G.p.gold = 10000; ah.tick(); assert.equal(starts, 1);
  reset(); context.G.p.stamina = 3500; context.G.combat = {};
  ah.tick(); assert.equal(trains, 1);
  context.G.p.stamina = 10799; ah.tick(); assert.equal(starts, 0);
  context.G.p.stamina = 10800; ah.tick(); assert.equal(starts, 1);
  reset(); onlineApi = true; ah.terminal("boss-defeated"); ah.tick();
  ah.cancel(); remoteResolve({ ok: true, instance: null });
  await Promise.resolve(); await Promise.resolve(); assert.equal(starts, 0);
  reset(); onlineApi = true; ah.terminal("boss-defeated"); ah.tick();
  remoteResolve({ ok: true, stale: true, instance: null });
  await Promise.resolve(); await Promise.resolve(); assert.equal(starts, 0);

  const engine = fs.readFileSync(path.join(root, "server/authoritative_engine.js"), "utf8");
  const supplyCode = engine.slice(engine.indexOf("function consumeSupply(auth"), engine.indexOf("function ammoCompatible(weaponSlug"));
  const supplyContext = vm.createContext({ Date, supplyPriceOf: () => 100, authSupplyStock: (p) => p.stock || 0,
    supplySelected: (p) => !!p.selected, ensureSupplyStats: () => {}, recordSupplyUse: () => {} });
  vm.runInContext(supplyCode, supplyContext);
  const auth = { clock: time, stats: { supplyBought: {} } };
  const p = { id: 10, gold: 99, selected: true, bag: {} };
  assert.equal(supplyContext.consumeSupply(auth, p, "mana-potion"), false);
  assert.equal(p._autoHuntSupplyFailure.cost, 100);
  p.gold = 100; assert.equal(supplyContext.consumeSupply(auth, p, "mana-potion"), true);
  assert.equal(p._autoHuntSupplyFailure, undefined);
  p.gold = 0; p.stock = 1; p.bag["mana-potion"] = 1;
  assert.equal(supplyContext.consumeSupply(auth, p, "mana-potion"), true);
  assert.equal(p._autoHuntSupplyFailure, undefined);
  p.stock = 0; p.selected = false;
  assert.equal(supplyContext.consumeSupply(auth, p, "mana-potion"), false);
  assert.equal(p._autoHuntSupplyFailure, undefined);
  const account = fs.readFileSync(path.join(root, "game/js/account-client.js"), "utf8");
  let token = "old-token", resolveSave, applied = 0;
  const saveContext = vm.createContext({ sessionToken: () => token, sessionCharId: () => "10", accountLeaseFields: () => ({}),
    AutoHunt: { apply: () => { applied++; } }, _api: () => new Promise((resolve) => { resolveSave = resolve; }) });
  vm.runInContext(account.slice(account.indexOf("async function accountAutoHuntSave("), account.indexOf("async function accountPreyCardsRequest(")), saveContext);
  const lateSave = saveContext.accountAutoHuntSave(config); token = "new-token";
  resolveSave({ data: { ok: true, autoHunt: config } }); await lateSave;
  assert.equal(applied, 0, "old-session config must not change the current account runtime");
  console.log("Auto hunt: configuração, VIP, término, cancelamento, lease, treino, recuperação e suprimentos OK");
  await testApi();
}
async function testApi() {
  const { spawn } = require("child_process");
  const dir = fs.mkdtempSync(path.join(require("os").tmpdir(), "gi-auto-hunt-"));
  process.env.GLOBAL_IDLE_DATA_DIR = dir;
  const { JsonStore } = require("../server/db");
  const db = new JsonStore();
  const vip = db.createAccount("autohuntvip", "unused", "player", 0, "", "Auto Vip");
  const free = db.createAccount("autohuntfree", "unused", "player", 0, "", "Auto Free");
  db.setAccountVipUntil(vip.id, Date.now() + 600000);
  db.createSession(vip.id, "auto-hunt-vip-test", Date.now() + 600000);
  db.createSession(free.id, "auto-hunt-free-test", Date.now() + 600000);
  const port = 8137, base = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, ["server/server.js"], { cwd: root,
    env: { ...process.env, PORT: String(port), HOST: "127.0.0.1", GLOBAL_IDLE_DATA_DIR: dir,
      MYSQL_HOST: "", MYSQL_USER: "", MYSQL_PASSWORD: "", MYSQL_DATABASE: "" },
    stdio: ["ignore", "pipe", "pipe"] });
  let logs = "";
  child.stdout.on("data", (d) => { logs += d; });
  child.stderr.on("data", (d) => { logs += d; });
  async function api(url, body, token) {
    const r = await fetch(base + url, { method: body ? "POST" : "GET",
      headers: { "content-type": "application/json", ...(token ? { authorization: "Bearer " + token } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(10000) });
    return { code: r.status, data: await r.json() };
  }
  try {
    let ready = false;
    for (let i = 0; i < 90; i++) {
      if (logs.includes("bootId")) { ready = true; break; }
      if (child.exitCode !== null) break;
      await new Promise((r) => setTimeout(r, 500));
    }
    assert(ready, logs);
    const config = { enabled: true, huntId: "rats", lowStamina: true, staminaMinutes: 60, resumeStaminaMinutes: 180 };
    let r = await api("/api/account/auto-hunt", { token: "invalid", autoHunt: config });
    assert.equal(r.code, 401);
    for (const token of ["auto-hunt-free-test", "auto-hunt-vip-test"]) {
      const acquired = await api("/api/lease/acquire", { token, holder_id: "auto-hunt-test-holder" });
      assert.equal(acquired.data.ok, true, JSON.stringify(acquired));
      const payload = { token, holder_id: "auto-hunt-test-holder", lease_token: acquired.data.leaseToken, autoHunt: config };
      r = await api("/api/account/auto-hunt", payload);
      assert.equal(r.code, token.includes("free") ? 403 : 200, JSON.stringify(r));
      if (token.includes("vip")) {
        r = await api("/api/account/auto-hunt", { ...payload, autoHunt: { ...config, resumeStaminaMinutes: 59 } });
        assert.equal(r.code, 400);
        r = await api("/api/account/auto-hunt", { ...payload, lease_token: "wrong" });
        assert.equal(r.code, 423);
        const saved = JSON.parse(fs.readFileSync(path.join(dir, "accounts.json"), "utf8"));
        const shared = saved.find((a) => a.id === vip.id).shared_inventory;
        const parsed = typeof shared === "string" ? JSON.parse(shared) : shared;
        assert.equal(parsed.autoHunt.huntId, "rats");
        assert.equal(parsed.autoHunt.enabled, true);
      }
    }
    console.log("API Auto hunt: autenticação, VIP, lease, validação e persistência por conta OK");
  } finally {
    child.kill();
    await new Promise((resolve) => { if (child.exitCode !== null) resolve(); else child.once("exit", resolve); });
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
main().catch((e) => { console.error(e); process.exitCode = 1; });
