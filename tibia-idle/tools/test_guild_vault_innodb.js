"use strict";
const assert = require("assert"), mysql = require("mysql2/promise");
const Store = require("../server/guild_vault_store"), Shared = require("../server/shared_inventory"), Rules = require("../server/guild_vault_inventory");
const copy = (v) => JSON.parse(JSON.stringify(v));
const database = process.env.MYSQL_DATABASE || "";
if (process.env.GUILD_VAULT_INNODB_TEST !== "1" || !/^guild_vault_qa_[a-z0-9_]+$/.test(database) || !process.env.MYSQL_HOST)
  throw new Error("Requires explicit GUILD_VAULT_INNODB_TEST=1 and an empty isolated MYSQL_DATABASE named guild_vault_qa_*. Never use production.");
const pool = mysql.createPool({ host: process.env.MYSQL_HOST, port: Number(process.env.MYSQL_PORT || 3306),
  user: process.env.MYSQL_USER || "root", password: process.env.MYSQL_PASSWORD || "", database, connectionLimit: 8 });
let fault = false;
const wrapped = { async getConnection() {
  const c = await pool.getConnection();
  return { beginTransaction: () => c.beginTransaction(), commit: () => c.commit(), rollback: () => c.rollback(), release: () => c.release(),
    query(sql, args) { if (fault && sql.startsWith("INSERT INTO guild_vault_operations")) throw new Error("fixture staged-write failure"); return c.query(sql, args); } };
} };
const proof = { holderId: "qa-holder", secretHash: "qa-proof" };
const db = { async accountSharedInventory(id) { const [r] = await pool.query("SELECT shared_inventory FROM accounts WHERE id=?", [id]); return typeof r[0].shared_inventory === "string" ? JSON.parse(r[0].shared_inventory) : copy(r[0].shared_inventory); } };
Store.installMysql(db, wrapped, async (c, id, lease) => {
  const [r] = await c.query("SELECT * FROM qa_leases WHERE account_id=? FOR UPDATE", [id]);
  return !!r[0] && r[0].holder_id === lease.holderId && r[0].secret_hash === lease.secretHash && Number(r[0].expires_at) > lease.now;
});
const call = (id, command, lease = proof) => db.guildVaultTransact(1, id, id * 10 + 1, command, lease, Rules);
const state = (id) => call(id, { action: "state" });
function command(s, action, requestId, fields) {
  return Object.assign({ action, requestId, quantity: 1, expectedRevision: s.vault.revision, expectedInventory: s.inventorySignature }, fields);
}
async function snapshot() {
  const tables = ["accounts", "characters", "guild_vaults", "guild_vault_operations", "guild_vault_history", "guild_vault_identities"];
  const result = {};
  for (const table of tables) { const [r] = await pool.query("SELECT * FROM " + table); result[table] = r; }
  return JSON.stringify(result);
}
(async () => {
  const [[identity]] = await pool.query("SELECT DATABASE() AS name,VERSION() AS version"); assert.equal(identity.name, database);
  const [[count]] = await pool.query("SELECT COUNT(*) AS n FROM information_schema.tables WHERE table_schema=DATABASE()");
  assert.equal(Number(count.n), 0, "Refusing to run against any nonempty database");
  for (const sql of [
    "CREATE TABLE accounts(id INT UNSIGNED PRIMARY KEY,level INT,shared_inventory JSON) ENGINE=InnoDB",
    "CREATE TABLE characters(id INT UNSIGNED PRIMARY KEY,account_id INT UNSIGNED NOT NULL,name VARCHAR(80),zone VARCHAR(20),data LONGTEXT,save_version INT NOT NULL,INDEX(account_id)) ENGINE=InnoDB",
    "CREATE TABLE guilds(id INT UNSIGNED PRIMARY KEY) ENGINE=InnoDB",
    "CREATE TABLE guild_members(guild_id INT UNSIGNED,account_id INT UNSIGNED,`rank` VARCHAR(20),PRIMARY KEY(guild_id,account_id)) ENGINE=InnoDB",
    "CREATE TABLE guild_halls(guild_id INT UNSIGNED PRIMARY KEY) ENGINE=InnoDB",
    "CREATE TABLE account_instances(account_id INT UNSIGNED PRIMARY KEY,status VARCHAR(20)) ENGINE=InnoDB",
    "CREATE TABLE qa_leases(account_id INT UNSIGNED PRIMARY KEY,holder_id VARCHAR(40),secret_hash VARCHAR(40),expires_at BIGINT) ENGINE=InnoDB",
    ...Store.schema,
  ]) await pool.query(sql);
  const [engines] = await pool.query("SELECT ENGINE FROM information_schema.tables WHERE table_schema=DATABASE()");
  assert(engines.every((r) => r.ENGINE === "InnoDB"));
  await pool.query("INSERT INTO guilds(id) VALUES(1)"); await pool.query("INSERT INTO guild_halls(guild_id) VALUES(1)");
  const original = { id: "ai-1", slug: "demon-armor", loc: "bag", tier: 4, charges: 77,
    imbuements: [{ type: "lifeLeech", tier: 3, rest: 12345 }], custom: { inscription: "unique original" } };
  for (const id of [1, 2, 3]) {
    const inventory = Object.assign(Shared.emptySharedInventory(), { seq: 1,
      bag: id === 1 ? { "demon-armor": 1, "gold-coin": 100 } : id === 2 ? { "plate-armor": 1 } : {},
      itemInstances: id === 1 ? [original] : id === 2 ? [{ id: "ai-1", slug: "plate-armor", loc: "bag", tier: 0 }] : [] });
    await pool.query("INSERT INTO accounts(id,level,shared_inventory) VALUES(?,100,?)", [id, JSON.stringify(inventory)]);
    await pool.query("INSERT INTO guild_members(guild_id,account_id,`rank`) VALUES(1,?,?)", [id, id === 1 ? "member" : id === 2 ? "leader" : "vice"]);
    await pool.query("INSERT INTO qa_leases VALUES(?,?,?,?)", [id, proof.holderId, proof.secretHash, Date.now() + 3600000]);
    for (let i = 1; i <= 4; i++) await pool.query("INSERT INTO characters(id,account_id,name,zone,data,save_version) VALUES(?,?,?,'city',?,1)",
      [id * 10 + i, id, "Fixture " + id + ":" + i, JSON.stringify({ id: String(id * 10 + i), voc: "knight", level: 100, equip: {}, bag: {}, itemInstances: [] })]);
  }
  const first = await state(1); assert(first.ok);
  assert.equal((await call(1, { action: "state" }, { holderId: "invalid" })).error, "LEASE_REQUIRED");
  const deposit = command(first, "deposit", "innodb-deposit-0001", { slug: "demon-armor", instanceId: "ai-1" });
  const simultaneous = await Promise.all([call(1, deposit), call(1, deposit)]);
  assert(simultaneous.every((r) => r.ok)); assert.equal(simultaneous.filter((r) => r.replayed).length, 1);
  const entry = simultaneous[0].vault.entries[0];
  assert.equal((await call(1, command(await state(1), "withdraw", "innodb-member-denied", { entryId: entry.id }))).error, "GUILD_VAULT_FORBIDDEN");
  const out = await call(2, command(await state(2), "withdraw", "innodb-armor-out-01", { entryId: entry.id })); assert(out.ok);
  const received = out.sharedInventory.itemInstances.find((i) => i.slug === original.slug);
  assert(received && received.id !== original.id && received.guildVaultIdentity === entry.id);
  for (const key of ["tier", "charges", "imbuements", "custom"]) assert.deepEqual(received[key], original[key]);
  assert(out.characters.length === 4 && out.characters.every((c) => c.save_version === 2));
  const reused = await call(1, Object.assign({}, deposit, { quantity: 2 })); assert.equal(reused.error, "GUILD_VAULT_REQUEST_REUSED");
  const stale = await state(1);
  const changed = copy(stale.sharedInventory); changed.bag["gold-coin"] = 90;
  await pool.query("UPDATE accounts SET shared_inventory=? WHERE id=1", [JSON.stringify(changed)]);
  assert.equal((await call(1, command(stale, "deposit", "innodb-stale-quote01", { slug: "gold-coin" }))).error, "GUILD_VAULT_INVENTORY_CONFLICT");
  const gold = await call(1, command(await state(1), "deposit", "innodb-gold-in-0001", { slug: "gold-coin" })); assert(gold.ok);
  const [a, b] = await Promise.all([state(2), state(3)]);
  const race = await Promise.all([call(2, command(a, "withdraw", "innodb-race-out-001", { entryId: "stack:gold-coin" })),
    call(3, command(b, "withdraw", "innodb-race-out-002", { entryId: "stack:gold-coin" }))]);
  assert.equal(race.filter((r) => r.ok).length, 1);
  assert.equal(race.filter((r) => r.error === "GUILD_VAULT_VERSION_CONFLICT").length, 1);
  const failed = command(await state(1), "deposit", "innodb-rollback-001", { slug: "gold-coin" });
  const before = await snapshot(); fault = true;
  await assert.rejects(() => call(1, failed), /fixture staged-write failure/); fault = false;
  assert.equal(await snapshot(), before, "all staged account/character/vault/history writes must roll back");
  const replay = await call(1, deposit); assert(replay.ok && replay.replayed);
  assert.equal(replay.vault.entries.length, 0); assert.equal(replay.sharedInventory.bag["demon-armor"], undefined);
  const [[ledger]] = await pool.query("SELECT COUNT(*) AS n FROM guild_vault_operations"); assert.equal(Number(ledger.n), 4);
  console.log("OK: real isolated InnoDB " + identity.version + ": concurrent duplicate deposit, cross-account withdrawals, row-lock serialization, rollback after staged writes, exact attributes/identity, all-character versions and current-state replay.");
})().catch((error) => { console.error(error); process.exitCode = 1; }).finally(() => pool.end());
