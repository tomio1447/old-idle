"use strict";
const assert = require("assert"), Store = require("../server/guild_vault_store"), Shared = require("../server/shared_inventory");
const copy = (v) => JSON.parse(JSON.stringify(v));
let base = { account: { level: 1, shared_inventory: JSON.stringify(Object.assign(Shared.emptySharedInventory(), { bag: { ore: 10 },
    storePurchases: [{ id: "sp-1", catalogId: "alchemistic-bookstand", acquiredAt: 1 },
      { id: "sp-2", catalogId: "alchemistic-bookstand", acquiredAt: 2 }] })) },
  rows: [{ id: 1, account_id: 1, name: "Fixture", save_version: 1, data: "{}", zone: "city" }],
  hall: { guildId: 1, revision: 1, furniture: [] }, vault: null, operations: [], history: [], identities: [] };
let work, fault = false, released = 0, rollbacks = 0;
const queries = [];
const conn = { async beginTransaction() { work = copy(base); }, async commit() { base = work; },
  async rollback() { rollbacks++; work = copy(base); }, release() { released++; },
  async query(sql, args) {
    queries.push(sql);
    if (sql.startsWith("SELECT * FROM guild_members")) return [[{ account_id: 1, guild_id: 1, rank: "leader" }]];
    if (sql.startsWith("SELECT id FROM guilds")) return [[{ id: 1 }]];
    if (sql.startsWith("SELECT guild_id,state FROM guild_halls")) return [[{ guild_id: 1, state: JSON.stringify(work.hall) }]];
    if (sql.startsWith("SELECT status FROM account_instances")) return [[]];
    if (sql.startsWith("SELECT * FROM characters")) return [copy(work.rows)];
    if (sql.startsWith("SELECT shared_inventory,level")) return [[copy(work.account)]];
    if (sql.startsWith("SELECT state FROM guild_vaults")) return [work.vault ? [{ state: JSON.stringify(work.vault) }] : []];
    if (sql.startsWith("SELECT payload FROM guild_vault_history")) return [work.history.filter((h) => h.revision < args[1]).slice().reverse().slice(0, 51).map((h) => ({ payload: JSON.stringify(h) }))];
    if (sql.startsWith("SELECT fingerprint,receipt")) return [work.operations.filter((o) => o.request_id === args[2])];
    if (sql.startsWith("SELECT * FROM guild_vault_identities")) return [work.identities.filter((i) => i.uid === args[0])];
    if (sql.startsWith("UPDATE accounts SET shared_inventory")) work.account.shared_inventory = args[0];
    else if (sql.startsWith("UPDATE characters SET data")) { const row = work.rows.find((r) => r.id === args[1]); row.data = args[0]; row.save_version++; }
    else if (sql.startsWith("UPDATE guild_halls SET state")) work.hall = JSON.parse(args[0]);
    else if (sql.startsWith("INSERT INTO guild_vaults")) work.vault = JSON.parse(args[1]);
    else if (sql.startsWith("INSERT INTO guild_vault_history")) work.history.push(JSON.parse(args[2]));
    else if (sql.startsWith("INSERT INTO guild_vault_operations")) {
      if (fault) throw new Error("fixture insert failure");
      work.operations.push({ request_id: args[2], fingerprint: args[3], receipt: args[4] });
    } else throw new Error("Unexpected query: " + sql);
    return [{ affectedRows: 1 }];
  } };
const db = { accountSharedInventory: async () => JSON.parse(base.account.shared_inventory) };
Store.installMysql(db, { getConnection: async () => conn }, async (c, id, lease) => lease.secretHash === "hash");
const rules = { items: { ore: {} }, needsInstance: () => false, receive(p, slug, n) { p.bag[slug] = (p.bag[slug] || 0) + n; return { ok: true }; } };
const lease = { holderId: "holder", secretHash: "hash" };
const call = (command, proof = lease) => db.guildVaultTransact(1, 1, 1, command, proof, rules);
(async () => {
  let state = await call({ action: "state" });
  /* Depósito de item comum é rejeitado — só mobília de Store Purchases. */
  const item = { action: "deposit", requestId: "contract-item-000001", slug: "ore", quantity: 3,
    expectedRevision: 0, expectedInventory: state.inventorySignature };
  assert.equal((await call(item)).error, "GUILD_VAULT_FURNITURE_ONLY");
  const command = { action: "deposit", requestId: "contract-deposit-001", purchaseId: "sp-1", quantity: 1,
    expectedRevision: 0, expectedInventory: state.inventorySignature };
  assert.equal((await call(command, { secretHash: "bad" })).error, "LEASE_REQUIRED");
  const r = await call(command); assert(r.ok);
  assert.equal(r.sharedInventory.storePurchases.length, 1);
  assert.equal(base.hall.furniture.length, 1); assert.equal(base.hall.furniture[0].status, "stored");
  assert.equal(base.hall.furniture[0].catalogId, "alchemistic-bookstand");
  assert.equal(r.receipt.slug, "furniture:alchemistic-bookstand"); assert.equal(r.hall.revision, 2);
  assert.equal(r.characters[0].save_version, 2); assert.equal(base.history.length, 1);
  assert((await call(command)).replayed); assert.equal(base.history.length, 1);
  assert.equal((await call(Object.assign({}, command, { purchaseId: "sp-2" }))).error, "GUILD_VAULT_REQUEST_REUSED");
  state = await call({ action: "state" });
  const second = Object.assign({}, command, { requestId: "contract-failure-001", purchaseId: "sp-2",
    expectedRevision: state.vault.revision, expectedInventory: state.inventorySignature });
  const before = JSON.stringify(base); fault = true;
  await assert.rejects(() => call(second), /insert failure/); assert.equal(JSON.stringify(base), before);
  fault = false; assert((await call(second)).ok); assert.equal(base.history.length, 2);
  assert(queries.some((q) => q.includes("FROM accounts") && q.endsWith("FOR UPDATE")));
  assert(queries.some((q) => q.includes("FROM characters") && q.endsWith("FOR UPDATE")));
  assert(queries.some((q) => q.includes("FROM guild_vaults") && q.endsWith("FOR UPDATE")));
  assert(queries.some((q) => q.includes("FROM guild_halls") && q.endsWith("FOR UPDATE")));
  assert(queries.some((q) => q.startsWith("UPDATE guild_halls SET state")));
  assert(rollbacks >= 3); assert(released >= 8);
  console.log("OK: Guild Vault MySQL contract (simulated driver): furniture-only deposits persist hall, row locks, ledger replay, all-character versions, rollback after staged writes and connection release. Not a real InnoDB concurrency test.");
})().catch((error) => { console.error(error); process.exitCode = 1; });
