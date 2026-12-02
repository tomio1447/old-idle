"use strict";
const assert = require("assert"), fs = require("fs"), path = require("path"), vm = require("vm");
const source = fs.readFileSync(path.join(__dirname, "../game/js/guild-hall-vault.js"), "utf8");
const client = fs.readFileSync(path.join(__dirname, "../game/js/account-client.js"), "utf8");
const stored = new Map(), listeners = new Map(), calls = [], replies = [];
const copy = (v) => JSON.parse(JSON.stringify(v));
class Element {
  constructor() { this.nodes = new Map(); this.isConnected = true; this.value = "1"; this.hidden = false; this.innerHTML = ""; }
  querySelector(key) { if (!this.nodes.has(key)) this.nodes.set(key, new Element()); return this.nodes.get(key); }
  setAttribute() {} appendChild() {} remove() { this.isConnected = false; }
}
let token = "current-token", cached = [], merged = 0, applied = 0;
const context = { console, Map, Set, Promise, Number, Date, JSON, crypto: { randomUUID: () => "fixture-request-000001" },
  document: { createElement: () => new Element() }, sessionStorage: { getItem: (k) => stored.get(k) || null, setItem: (k, v) => stored.set(k, v), removeItem: (k) => stored.delete(k) },
  window: { addEventListener: (k, f) => listeners.set(k, f), removeEventListener: (k) => listeners.delete(k) },
  setTimeout: () => 1, clearTimeout() {}, closeGuildHallEditor() {},
  sessionToken: () => token, accountLeaseAllowsSimulation: () => true, accountLeaseFields: () => ({ holder_id: "holder", lease_token: "lease" }),
  accountQueueSave: (task) => Promise.resolve().then(task), accountCharacterCacheRead: () => cached,
  accountMergeCharacterCache: (rows) => { merged++; cached = rows; }, accountApplySharedInventory: () => { applied++; },
  accountLeaseMarkLost() {}, _api: async (method, route, body) => { calls.push(copy(body)); return await replies.shift(); },
  guildHallWorldCurrent: (w) => w.live, guildEsc: (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])),
  GAMEDATA: { items: { ore: { n: "Ore" }, sword: { n: "Sword" } } }, itemUsesInstances: (s) => s === "sword", G: { p: { id: "1" } } };
vm.createContext(context); vm.runInContext(source, context);
vm.runInContext(client.slice(client.indexOf("function accountGuildVault("), client.indexOf("function accountSetTrainingConfig(")), context);
const world = { live: true, characterId: 1, data: { sessionId: "hall-session",
    hall: { furniture: [{ id: "f-1", catalogId: "plant", status: "stored" }] } },
  root: new Element(), path: [],
  definitions: [{ id: "table", name: "Table", sprite: "table.png" }] };
const data = { ok: true, accountId: 1, guildId: 2, available: true, canWithdraw: true, inventorySignature: "a".repeat(64),
  vault: { revision: 1, entries: [{ id: "stack:ore", slug: "ore", quantity: 8 }] },
  sharedInventory: { v: 1, bag: { ore: 10 }, itemInstances: [],
    storePurchases: [{ id: "sp-1", catalogId: "<script>bad</script>", acquiredAt: 1 }, { id: "sp-2", catalogId: "table", acquiredAt: 2 }] },
  characters: [{ id: 1, saveVersion: 2 }], history: [], historyNext: null };
const tick = () => new Promise(setImmediate);
(async () => {
  replies.push(Promise.resolve({ code: 200, data: copy(data) })); context.openGuildHallVault(world); await tick();
  const view = world.vault; assert(view && view.data); assert.equal(context.guildVaultRows(view.data.sharedInventory).length, 2);
  assert.equal(listeners.size, 1);
  view.panel.querySelector('[data-gv-row="deposit-0"]').querySelector("[data-gv-transfer]").onclick();
  assert.equal(view.confirm.quantity, 1);
  replies.push(Promise.resolve({ code: 0, data: { ok: false } }));
  view.panel.querySelector("[data-gv-confirm]").querySelector("[data-gv-confirm-transfer]").onclick(); await tick();
  assert(view.pending); assert.equal(stored.size, 1); assert.equal(calls[1].quantity, 1);
  assert.equal(calls[1].purchase_id, "sp-1"); assert.equal(calls[1].entry_id, undefined);
  const pendingId = view.pending.request_id; assert.equal(context.guildVaultPendingRead(view.data).request_id, pendingId);
  replies.push(Promise.resolve({ code: 200, data: Object.assign(copy(data), { replayed: true, vault: { revision: 3, entries: [] } }) }));
  await context.guildVaultRequest(view, view.pending);
  assert.equal(calls[2].request_id, pendingId); assert.equal(calls[2].expected_revision, calls[1].expected_revision);
  assert.equal(stored.size, 0); assert.equal(view.pending, null); assert.equal(view.data.vault.revision, 3);
  assert(view.notice.includes("sem nova transferência"));
  const html = view.panel.querySelector("[data-gv-bag]").innerHTML; assert(html.includes("&lt;script&gt;bad&lt;/script&gt;")); assert(!html.includes("<script>bad"));
  const vaultHtml = view.panel.querySelector("[data-gv-vault]").innerHTML; assert(vaultHtml.includes("Mobílias no armazém"));  let finish; replies.push(new Promise((resolve) => { finish = resolve; }));
  const before = { merged, applied }, late = context.accountGuildVault(token, 1, "hall-session", { action: "state" }, () => world.live);
  await tick(); world.live = false; finish({ code: 200, data: copy(data) }); const ignored = await late;
  assert(ignored.data.stale); assert.equal(merged, before.merged); assert.equal(applied, before.applied);
  context.closeGuildHallVault(world); assert.equal(world.vault, null); assert.equal(listeners.size, 0);
  world.live = true; let finishOld; replies.push(new Promise((resolve) => { finishOld = resolve; }));
  const oldToken = context.accountGuildVault(token, 1, "hall-session", { action: "state" }, () => true);
  await tick(); token = "new-token"; finishOld({ code: 200, data: copy(data) }); assert((await oldToken).data.stale);
  assert.equal(merged, before.merged); assert.equal(applied, before.applied);
  for (const code of [0, 408, 429, 500, 503]) assert(context.guildVaultUncertain({ code }));
  assert(!context.guildVaultUncertain({ code: 409 }));
  console.log("OK: Guild Vault UI/client: separate instance/stack rows, escaped attributes, confirmation, durable pending nonce, uncertain-network replay, current snapshot, stale world/token response rejection and listener cleanup.");
})().catch((error) => { console.error(error); process.exitCode = 1; });
