"use strict";
const assert = require("assert"), fs = require("fs"), os = require("os"), path = require("path"), { spawn } = require("child_process");
const Shared = require("../server/shared_inventory"), Catalog = require("../server/property_catalog");
const root = fs.mkdtempSync(path.join(os.tmpdir(), "guild-vault-http-"));
const port = 41500 + process.pid % 500, base = `http://127.0.0.1:${port}`, now = new Date().toISOString();
const leases = {}, sessions = {}, streams = []; let child, logs = "";
const copy = (v) => JSON.parse(JSON.stringify(v));
const sourceItem = { id: "ai-1", slug: "demon-armor", tier: 4, charges: 77, loc: "bag",
  imbuements: [{ type: "lifeLeech", tier: 3, rest: 12345 }], custom: { serial: "original" } };
const oldData = (id) => ({ id, name: "Fixture " + id, hp: 37, mp: 12, bag: {}, equip: {}, itemInstances: [], skills: { sword: 10 } });
for (const [file, value] of Object.entries({
  "accounts.json": [1, 2, 3].map((id) => ({ id, login: "fixture" + id, level: 30, role: "user", coins: 0, gold: 0,
    shared_inventory: Object.assign(Shared.emptySharedInventory(), { seq: 1, bag: id === 2 ? { "demon-armor": 1, "gold-coin": 20 } : id === 1 ? { "plate-armor": 1 } : {},
      itemInstances: id === 2 ? [sourceItem] : id === 1 ? [{ id: "ai-1", slug: "plate-armor", tier: 0, loc: "bag" }] : [],
      legacyPouchDone: 1, forgeResourcesDone: 1, stashSharedDone: 1, staminaSharedDone: 1, charmsSharedDone: 1 }) })),
  "characters.json": Array.from({ length: 12 }, (_, n) => n + 1).map((id) => ({ id, account_id: id > 9 ? 3 : id > 6 ? 2 : id > 3 ? 1 : id, name: "Fixture " + id, voc: "knight", zone: "city", level: 30,
    save_version: 1, data: JSON.stringify(oldData(id)) })),
  "sessions.json": [1, 2, 3].map((id) => ({ token: "vault-fixture-" + id, account_id: id, created_at: now, expires_at: new Date(Date.now() + 3600000).toISOString() })),
  "guilds.json": { guilds: [1, 2].map((id) => ({ id, name: "Guild " + id, coins: 2000, points: 0 })), members: [
    { guild_id: 1, account_id: 1, character_id: 1, rank: "leader", joined_at: now },
    { guild_id: 1, account_id: 2, character_id: 2, rank: "member", joined_at: now },
    { guild_id: 2, account_id: 3, character_id: 3, rank: "leader", joined_at: now }] },
})) fs.writeFileSync(path.join(root, file), JSON.stringify(value));
async function request(id, route, body, method = "POST") {
  const r = await fetch(base + route, { method, headers: { "content-type": "application/json", authorization: "Bearer vault-fixture-" + id },
    body: method === "GET" ? undefined : JSON.stringify(Object.assign({ token: "vault-fixture-" + id, char_id: id }, leases[id], body)) });
  return { status: r.status, data: await r.json() };
}
const vault = (id, body) => request(id, "/api/guild/hall/vault", Object.assign({ session_id: sessions[id] }, body));
async function start(released = true) {
  child = spawn(process.execPath, ["-e", 'const c=require("./property_catalog");require.cache[require.resolve("./property_catalog")].exports=Object.assign({},c,{releaseReady:' + released + '});require("./server");'], {
    cwd: path.join(__dirname, "../server"), env: Object.assign({}, process.env, { GLOBAL_IDLE_DATA_DIR: root, MYSQL_HOST: "", PORT: String(port), HOST: "127.0.0.1", TEST_SERVER: "0" }), stdio: ["ignore", "pipe", "pipe"] });
  child.stdout.on("data", (v) => { logs += v; }); child.stderr.on("data", (v) => { logs += v; });
  for (let i = 0; i < 180; i++) {
    if (child.exitCode != null) throw new Error(logs);
    try { if ((await fetch(base + "/api/health")).ok) return; } catch (error) {}
    await new Promise((r) => setTimeout(r, 60));
  }
  throw new Error("Server not ready: " + logs);
}
async function stop() { if (child && child.exitCode == null) { const done = new Promise((r) => child.once("exit", r)); child.kill(); await done; } }
async function acquire(id) { const r = await request(id, "/api/lease/acquire", { holder_id: "vault-holder-" + id }); assert(r.data.leaseToken, JSON.stringify(r)); leases[id] = { holder_id: r.data.holderId, lease_token: r.data.leaseToken }; }
async function enter(id) { const r = await request(id, "/api/guild/hall/live", { action: "enter" }); assert(r.data.ok, JSON.stringify(r)); sessions[id] = r.data.sessionId; }
async function stream(id) {
  const ticket = await request(id, "/api/sync/ticket", {}), abort = new AbortController();
  const response = await fetch(base + "/api/sync/events?ticket=" + encodeURIComponent(ticket.data.ticket), { signal: abort.signal });
  const state = { text: "", abort }; streams.push(state);
  state.done = (async () => { try { for await (const chunk of response.body) state.text += Buffer.from(chunk).toString("utf8"); } catch (e) { if (e.name !== "AbortError") throw e; } })();
  return state;
}
function quote(s, fields) { return Object.assign({ expected_revision: s.data.vault.revision, expected_inventory: s.data.inventorySignature }, fields); }
(async () => {
  await start();
  for (const id of [1, 2, 3]) {
    const r = await request(id, "/api/lease/acquire", { holder_id: "vault-holder-" + id }); assert(r.data.leaseToken, JSON.stringify(r));
    leases[id] = { holder_id: r.data.holderId, lease_token: r.data.leaseToken };
  }
  for (const id of [1, 3]) assert((await request(id, "/api/guild/hall", { action: "acquire", request_id: "vault-hall-acquire-001" })).data.ok);
  for (const id of [1, 2, 3]) await enter(id);
  const ownStream = await stream(1), foreignStream = await stream(3);
  let s = await vault(2, { action: "state" }); assert(s.data.ok, JSON.stringify(s)); assert.equal(s.data.canWithdraw, false);
  const deposit = quote(s, { action: "deposit", request_id: "vault-http-deposit-001", slug: "demon-armor", instance_id: "ai-1", quantity: 1 });
  const double = await Promise.all([vault(2, deposit), vault(2, deposit)]);
  assert(double.every((r) => r.data.ok), JSON.stringify(double)); assert(double.some((r) => r.data.replayed));
  const entry = double[0].data.vault.entries[0]; assert.equal(entry.instance.custom.serial, "original");
  assert.equal((await vault(2, quote(double[0], { action: "withdraw", request_id: "vault-member-denied-01", entry_id: entry.id, quantity: 1 }))).status, 403);
  s = await vault(1, { action: "state" });
  const withdrawal = quote(s, { action: "withdraw", request_id: "vault-http-withdraw-01", entry_id: entry.id, quantity: 1 });
  const withdrawals = await Promise.all([vault(1, withdrawal), vault(1, Object.assign({}, withdrawal, { request_id: "vault-http-withdraw-02" }))]);
  assert.equal(withdrawals.filter((r) => r.data.ok).length, 1, JSON.stringify(withdrawals));
  const success = withdrawals.find((r) => r.data.ok), received = success.data.sharedInventory.itemInstances.find((i) => i.slug === "demon-armor");
  assert(received && received.id !== "ai-1"); assert.equal(received.guildVaultIdentity, entry.id);
  for (const key of ["tier", "charges", "imbuements", "custom"]) assert.deepEqual(received[key], sourceItem[key]);
  assert.equal(success.data.characters.length, 4); assert(success.data.characters.every((c) => c.saveVersion > 1));
  s = await vault(2, deposit); assert(s.data.replayed); assert.equal(s.data.vault.entries.length, 0);
  assert.equal(s.data.sharedInventory.bag["demon-armor"], undefined);
  const forged = Object.assign(oldData(2), { bag: { "demon-armor": 999 }, itemInstances: [sourceItem], _guildVaultEpoch: 999 });
  let saved = await request(2, "/api/characters/2", { expected_version: 1, data: JSON.stringify(forged) }, "PUT"); assert.equal(saved.status, 409);
  const current = await request(2, "/api/characters/2", null, "GET"); assert.equal(current.status, 200, JSON.stringify(current)); assert(current.data.character, JSON.stringify(current));
  saved = await request(2, "/api/characters/2", { expected_version: current.data.character.saveVersion, data: JSON.stringify(forged) }, "PUT");
  assert.equal(saved.status, 200, JSON.stringify(saved));
  s = await vault(2, { action: "state" }); assert.equal(s.data.sharedInventory.bag["demon-armor"], undefined); assert.equal(s.data.sharedInventory.itemInstances.length, 0);
  assert.equal((await vault(3, Object.assign({}, withdrawal, { session_id: sessions[1] }))).status, 403);
  await new Promise((r) => setTimeout(r, 150));
  assert(ownStream.text.includes("event: guild-hall-vault")); assert(!foreignStream.text.includes('"guildId":1'));
  const vaultEvents = ownStream.text.split("\n\n").filter((v) => v.includes("event: guild-hall-vault"));
  assert(vaultEvents.every((v) => !/custom|itemInstances|sharedInventory|lease_token/.test(v)));
  for (const stream of streams) { stream.abort.abort(); await stream.done; }
  await stop(); await start(); await acquire(2); await enter(2);
  s = await vault(2, deposit); assert(s.data.ok && s.data.replayed); assert.equal(s.data.vault.entries.length, 0);
  assert.equal(s.data.history.length, 2); assert.equal(s.data.sharedInventory.bag["demon-armor"], undefined);
  await stop(); await start(false); await acquire(2);
  const blockedEntry = await request(2, "/api/guild/hall/live", { action: "enter" });
  assert.equal(blockedEntry.data.error, "GUILD_HALL_RELEASE_PENDING");
  const blocked = await vault(2, quote(s, { action: "deposit", request_id: "vault-release-blocked01", slug: "gold-coin", quantity: 1 }));
  assert(!blocked.data.ok); assert.equal(blocked.data.error, "GUILD_HALL_RELEASE_PENDING");
  const persisted = JSON.parse(fs.readFileSync(path.join(root, "guild-vaults.json"), "utf8"));
  assert.equal(persisted.operations.length, 2);
  assert(!logs.includes("[server] erro:"), logs);
  console.log("OK: isolated real HTTP/SSE Guild Vault: member deposits, officer withdrawals, concurrent clicks/withdrawals, full attributes/collision-safe identity, all-four revisions, forged and stale saves, current-state replay, private slim events, restart and production gate.");
})().catch((error) => { console.error(error, logs); process.exitCode = 1; }).finally(async () => {
  for (const stream of streams) stream.abort.abort(); await stop(); fs.rmSync(root, { recursive: true, force: true });
});
