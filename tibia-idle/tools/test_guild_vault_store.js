"use strict";
const assert = require("assert"), fs = require("fs"), os = require("os"), path = require("path");
const root = fs.mkdtempSync(path.join(os.tmpdir(), "guild-vault-store-"));
process.env.GLOBAL_IDLE_DATA_DIR = root; process.env.MYSQL_HOST = "";
const { JsonStore } = require("../server/db"), Shared = require("../server/shared_inventory");
const Store = require("../server/guild_vault_store");
const copy = (v) => JSON.parse(JSON.stringify(v));
const rules = { items: { ore: {} }, needsInstance: () => false,
  receive(p, slug, n) { p.bag[slug] = (p.bag[slug] || 0) + n; return { ok: true }; } };
const lease = { holderId: "fixture-holder", secretHash: "fixture-hash" };
try {
  let db = new JsonStore();
  for (let id = 1; id <= 2; id++) {
    db.accounts.push({ id, login: "fixture-" + id, level: 1, gold: 0 });
    db.characters.push({ id, account_id: id, name: "Fixture " + id, data: "{}", save_version: 1, zone: "city" });
    db.leases.push({ account_id: id, holder_id: lease.holderId, secret_hash: lease.secretHash,
      expires_at: new Date(Date.now() + 600000).toISOString() });
    db._guildMembers.push({ guild_id: 1, account_id: id, rank: id === 1 ? "member" : "leader" });
  }
  db.guilds.push({ id: 1, name: "Fixture", coins: 500, points: 0 });
  db.guildHalls.push({ guildId: 1, revision: 1, furniture: [] }); db._guildSave();
  /* Item já guardado no cofre: cobre o saque, que segue permitido. */
  db._guildVaultData.vaults.push({ v: 1, guildId: 1, revision: 0, entries: [{ id: "stack:ore", slug: "ore", quantity: 5 }] });
  /* Depósito agora só aceita mobília — compras STORE do depot da conta. */
  for (let id = 1; id <= 2; id++) {
    const shared = db.accountSharedInventory(id);
    shared.storePurchases = id === 1 ? [
      { id: "sp-1", catalogId: "alchemistic-bookstand", acquiredAt: 1 },
      { id: "sp-2", catalogId: "alchemistic-bookstand", acquiredAt: 2 },
      { id: "sp-3", catalogId: "alchemistic-bookstand", acquiredAt: 3 }] : [];
    db.setAccountSharedInventory(id, shared);
  }
  const state = (id) => db.guildVaultTransact(1, id, id, { action: "state" }, lease, rules);
  const deposit = (id, requestId, purchaseId) => {
    const s = state(id);
    return { requestId, action: "deposit", purchaseId, quantity: 1,
      expectedRevision: s.vault.revision, expectedInventory: s.inventorySignature };
  };
  const withdraw = (id, requestId, quantity) => {
    const s = state(id);
    return { requestId, action: "withdraw", quantity, entryId: "stack:ore",
      expectedRevision: s.vault.revision, expectedInventory: s.inventorySignature };
  };
  /* Item comum rejeitado — só mobília entra no cofre. */
  const itemCmd = deposit(1, "deposit-item-0000001"); delete itemCmd.purchaseId; itemCmd.slug = "ore";
  assert.equal(db.guildVaultTransact(1, 1, 1, itemCmd, lease, rules).error, "GUILD_VAULT_FURNITURE_ONLY");
  const cmd = deposit(1, "deposit-once-0000001", "sp-1");
  assert.equal(db.guildVaultTransact(1, 1, 1, cmd, null, rules).error, "LEASE_REQUIRED");
  let r = db.guildVaultTransact(1, 1, 1, cmd, lease, rules);
  assert(r.ok); assert.equal(r.sharedInventory.storePurchases.length, 2);
  const storedHall = db.guildHallGet(1);
  assert.equal(storedHall.furniture.length, 1); assert.equal(storedHall.furniture[0].status, "stored");
  assert.equal(storedHall.furniture[0].catalogId, "alchemistic-bookstand"); assert.equal(storedHall.revision, 2);
  assert.equal(r.receipt.slug, "furniture:alchemistic-bookstand");
  assert.equal(JSON.parse(r.characters[0].data)._guildVaultEpoch, 1);
  const denied = withdraw(1, "withdraw-member-0001", 1);
  assert.equal(db.guildVaultTransact(1, 1, 1, denied, lease, rules).error, "GUILD_VAULT_FORBIDDEN");
  assert(db.guildVaultTransact(1, 2, 2, withdraw(2, "withdraw-once-000001", 2), lease, rules).ok);
  r = db.guildVaultTransact(1, 1, 1, cmd, lease, rules);
  assert(r.ok && r.replayed); assert.equal(r.receipt.revision, 1); assert.equal(r.vault.revision, 2);
  assert.equal(r.vault.entries[0].quantity, 3); assert.equal(db._guildVaultData.history.length, 2);
  assert.equal(db.guildVaultTransact(1, 1, 1, Object.assign({}, cmd, { purchaseId: "sp-2" }), lease, rules).error, "GUILD_VAULT_REQUEST_REUSED");
  db = new JsonStore(); assert.equal(state(1).vault.entries[0].quantity, 3);
  assert.equal(db.guildHallGet(1).furniture.length, 1);
  const old = { bag: { ore: 999 }, itemInstances: [], lootPouch: { ore: 999 }, equip: {}, _guildVaultEpoch: 0 };
  let shared = copy(state(1).sharedInventory);
  Shared.extractSharedFromPlayer(copy(old), shared); assert.equal(shared.bag.ore, undefined);
  shared = copy(state(1).sharedInventory); Shared.mergeSharedFromPlayer(copy(old), shared); assert.equal(shared.bag.ore, undefined);
  const fault = deposit(1, "deposit-fault-000001", "sp-3"), before = JSON.stringify(state(1));
  const rename = fs.renameSync;
  fs.renameSync = function (a, b) { if (b === path.join(root, "guild-vault-transaction.json")) throw new Error("fixture precommit"); return rename(a, b); };
  try { assert.throws(() => db.guildVaultTransact(1, 1, 1, fault, lease, rules), /precommit/); }
  finally { fs.renameSync = rename; }
  assert.equal(JSON.stringify(state(1)), before);
  fs.renameSync = function (a, b) { if (b === path.join(root, "characters.json")) throw new Error("fixture postcommit"); return rename(a, b); };
  try { assert.throws(() => db.guildVaultTransact(1, 1, 1, fault, lease, rules), /postcommit/); }
  finally { fs.renameSync = rename; }
  assert(fs.existsSync(path.join(root, "guild-vault-transaction.json")));
  db = new JsonStore();
  r = db.guildVaultTransact(1, 1, 1, fault, lease, rules);
  assert(r.ok && r.replayed); assert.equal(db.guildHallGet(1).furniture.length, 2); assert.equal(r.sharedInventory.storePurchases.length, 1);
  assert.equal(db._guildVaultData.history.length, 3); assert(!fs.existsSync(path.join(root, "guild-vault-transaction.json")));
  assert(Store.load(root).operations.length === 3);
  console.log("OK: Guild Vault JsonStore: furniture-only deposits, hall persistence, authorization, current-state replay, request reuse, durable ledger/history, stale snapshots, precommit failure, postcommit recovery and restart without duplicate transfers.");
} finally { fs.rmSync(root, { recursive: true, force: true }); }
