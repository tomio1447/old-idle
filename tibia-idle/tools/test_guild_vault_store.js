"use strict";
const assert = require("assert"), fs = require("fs"), os = require("os"), path = require("path");
const root = fs.mkdtempSync(path.join(os.tmpdir(), "guild-vault-store-"));
process.env.GLOBAL_IDLE_DATA_DIR = root; process.env.MYSQL_HOST = "";
const { JsonStore } = require("../server/db"), Shared = require("../server/shared_inventory");
const Vault = require("../server/guild_vault"), Store = require("../server/guild_vault_store");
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
  db.guildHalls.push({ guildId: 1, revision: 1 }); db._guildSave();
  for (let id = 1; id <= 2; id++) {
    const shared = db.accountSharedInventory(id); shared.bag.ore = id === 1 ? 10 : 0;
    db.setAccountSharedInventory(id, shared);
  }
  const state = (id) => db.guildVaultTransact(1, id, id, { action: "state" }, lease, rules);
  const cmd = (id, requestId, action, quantity) => {
    const s = state(id);
    return { requestId, action, quantity, slug: "ore", entryId: "stack:ore", expectedRevision: s.vault.revision, expectedInventory: s.inventorySignature };
  };
  const deposit = cmd(1, "deposit-once-0000001", "deposit", 5);
  assert.equal(db.guildVaultTransact(1, 1, 1, deposit, null, rules).error, "LEASE_REQUIRED");
  let r = db.guildVaultTransact(1, 1, 1, deposit, lease, rules);
  assert(r.ok); assert.equal(r.vault.entries[0].quantity, 5); assert.equal(r.sharedInventory.bag.ore, 5);
  assert.equal(r.characters[0].save_version, 2); assert.equal(JSON.parse(r.characters[0].data)._guildVaultEpoch, 1);
  const denied = cmd(1, "withdraw-member-0001", "withdraw", 1);
  assert.equal(db.guildVaultTransact(1, 1, 1, denied, lease, rules).error, "GUILD_VAULT_FORBIDDEN");
  const withdrawal = cmd(2, "withdraw-once-000001", "withdraw", 2);
  assert(db.guildVaultTransact(1, 2, 2, withdrawal, lease, rules).ok);
  r = db.guildVaultTransact(1, 1, 1, deposit, lease, rules);
  assert(r.ok && r.replayed); assert.equal(r.receipt.revision, 1); assert.equal(r.vault.revision, 2);
  assert.equal(r.vault.entries[0].quantity, 3); assert.equal(db._guildVaultData.history.length, 2);
  assert.equal(db.guildVaultTransact(1, 1, 1, Object.assign({}, deposit, { quantity: 1 }), lease, rules).error, "GUILD_VAULT_REQUEST_REUSED");
  db = new JsonStore(); assert.equal(state(1).vault.entries[0].quantity, 3);
  const old = { bag: { ore: 999 }, itemInstances: [], lootPouch: { ore: 999 }, equip: {}, _guildVaultEpoch: 0 };
  let shared = copy(state(1).sharedInventory);
  Shared.extractSharedFromPlayer(copy(old), shared); assert.equal(shared.bag.ore, 5); assert.equal(shared.lootPouch.ore, undefined);
  shared = copy(state(1).sharedInventory); Shared.mergeSharedFromPlayer(copy(old), shared); assert.equal(shared.bag.ore, 5);
  const fault = cmd(1, "deposit-fault-000001", "deposit", 1), before = JSON.stringify(state(1));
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
  assert(r.ok && r.replayed); assert.equal(r.vault.entries[0].quantity, 4); assert.equal(r.sharedInventory.bag.ore, 4);
  assert.equal(db._guildVaultData.history.length, 3); assert(!fs.existsSync(path.join(root, "guild-vault-transaction.json")));
  assert(Store.load(root).operations.length === 3);
  console.log("OK: Guild Vault JsonStore: authorization, current-state replay, request reuse, durable ledger/history, stale snapshots, precommit failure, postcommit recovery and restart without duplicate transfers.");
} finally { fs.rmSync(root, { recursive: true, force: true }); }
