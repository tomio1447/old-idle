"use strict";

const assert = require("assert");
const { installMysql, schema } = require("../server/guild_hall_store");
const { fingerprint } = require("../server/properties");
const clone = (v) => JSON.parse(JSON.stringify(v));
const cells = [];
for (let y = 0; y < 3; y++) for (let x = 0; x < 3; x++) cells.push({ x, y, z: 7 });
const template = { id: "fixture", stage: 1, version: 1, published: true, width: 3, height: 3, floor: 7,
  otbm: "fixture", sha256: "0".repeat(64), spawn: cells[0], exit: cells[8], services: [cells[2]], walkable: cells, decorable: cells };
const catalog = { initialTemplate: "fixture", templates: [template], furniture: [] };
const command = { action: "acquire", requestId: "mysql-contract-acquire" };

function fixture(options = {}) {
  let state = { guild: { id: 1, coins: 1000, points: 7 }, hall: null, operation: null, log: [] }, staged;
  let commits = 0, rollbacks = 0, releases = 0;
  const conn = {
    async beginTransaction() { staged = clone(state); },
    async commit() { state = staged; commits++; },
    async rollback() { staged = null; rollbacks++; },
    release() { releases++; },
    async query(sql, params) {
      if (sql.startsWith("SELECT * FROM guild_members")) return [[{ guild_id: 1, account_id: 1, rank: options.rank || "leader" }]];
      if (sql.startsWith("SELECT name FROM characters")) return [[{ name: "Fixture" }]];
      if (sql.startsWith("SELECT id,coins,points")) return [[clone(staged.guild)]];
      if (sql.startsWith("SELECT fingerprint,result")) return [staged.operation ? [staged.operation] : []];
      if (sql.startsWith("SELECT state FROM guild_halls")) return [staged.hall ? [{ state: JSON.stringify(staged.hall) }] : []];
      if (sql.startsWith("UPDATE guilds")) { staged.guild.coins = params[0]; staged.guild.points = params[1]; return [{ affectedRows: 1 }]; }
      if (sql.startsWith("INSERT INTO guild_halls")) { staged.hall = JSON.parse(params[1]); return [{ affectedRows: 1 }]; }
      if (sql.startsWith("INSERT INTO guild_hall_operations")) {
        if (options.failOperation) throw new Error("injected operation failure");
        staged.operation = { fingerprint: params[3], result: params[4] }; return [{ affectedRows: 1 }];
      }
      throw new Error("Unexpected SQL: " + sql);
    },
  };
  const db = { async guildLogAdd(exec, entry) { assert.equal(exec, conn); staged.log.push(clone(entry)); } };
  installMysql(db, { async getConnection() { return conn; } }, async () => options.validLease !== false);
  return { db, state: () => state, counters: () => ({ commits, rollbacks, releases }) };
}
(async () => {
  assert(schema.every((sql) => sql.includes("ENGINE=InnoDB")));
  assert(schema[1].includes("ascii_bin"));
  let f = fixture();
  let r = await f.db.guildHallTransact(1, 1, 1, command, {}, catalog);
  assert(r.ok); assert.equal(f.state().guild.coins, 500); assert.equal(f.state().guild.points, 7);
  assert.equal(f.state().log.length, 1); assert.equal(f.state().operation.fingerprint, fingerprint(command));
  r = await f.db.guildHallTransact(1, 1, 1, command, {}, catalog);
  assert(r.ok && r.replayed); assert.equal(f.state().guild.coins, 500); assert.equal(f.state().log.length, 1);
  assert.deepEqual(f.counters(), { commits: 2, rollbacks: 0, releases: 2 });
  r = await f.db.guildHallTransact(1, 1, 1, Object.assign({}, command, { action: "buy" }), {}, catalog);
  assert.equal(r.error, "GUILD_HALL_REQUEST_REUSED");
  f = fixture({ failOperation: true });
  await assert.rejects(() => f.db.guildHallTransact(1, 1, 1, command, {}, catalog), /injected operation failure/);
  assert.equal(f.state().guild.coins, 1000); assert.equal(f.state().hall, null); assert.equal(f.state().log.length, 0);
  assert.deepEqual(f.counters(), { commits: 0, rollbacks: 1, releases: 1 });
  f = fixture({ rank: "member" });
  r = await f.db.guildHallTransact(1, 1, 1, command, {}, catalog);
  assert.equal(r.error, "GUILD_HALL_FORBIDDEN"); assert.equal(f.state().guild.coins, 1000);
  f = fixture({ validLease: false });
  r = await f.db.guildHallTransact(1, 1, 1, command, {}, catalog);
  assert.equal(r.error, "LEASE_REQUIRED"); assert.deepEqual(f.counters(), { commits: 0, rollbacks: 1, releases: 1 });
  console.log("OK: MySQL adapter contract: atomic writes/rollback, replay, locked authorization and connection release (fake driver; not an InnoDB integration test).");
})().catch((error) => { console.error(error); process.exitCode = 1; });
