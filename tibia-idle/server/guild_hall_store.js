"use strict";

const Properties = require("./properties");
const Catalog = require("./property_catalog");
const copy = (v) => JSON.parse(JSON.stringify(v));
const failure = (error) => ({ ok: false, error });
const decode = (v) => typeof v === "string" ? JSON.parse(v) : copy(v);

const schema = [
  `CREATE TABLE IF NOT EXISTS guild_halls (
    guild_id INT UNSIGNED NOT NULL PRIMARY KEY,
    state JSON NOT NULL,
    revision BIGINT UNSIGNED NOT NULL DEFAULT 1,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
  ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS guild_hall_operations (
    guild_id INT UNSIGNED NOT NULL,
    account_id INT UNSIGNED NOT NULL,
    request_id VARCHAR(80) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    fingerprint CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    result JSON NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (guild_id, account_id, request_id)
  ) ENGINE=InnoDB`,
];
function replay(operation, command) {
  if (operation.fingerprint !== Properties.fingerprint(command)) return failure("GUILD_HALL_REQUEST_REUSED");
  return Object.assign(decode(operation.result), { replayed: true });
}
function resultOf(result) {
  return { ok: true, hall: Properties.publicHall(result.hall), coins: result.coins,
    points: result.points, cost: result.cost, gained: result.gained };
}
function installJson(proto) {
  proto.guildHallGet = function (guildId) {
    const hall = this.guildHalls.find((h) => h.guildId === Number(guildId));
    return hall ? copy(hall) : null;
  };
  proto.guildHallTransact = function (guildId, accountId, charId, command, lease, catalog = Catalog) {
    if (!lease || !this.leaseValidate(accountId, lease.holderId, lease.secretHash, Date.now())) return failure("LEASE_REQUIRED");
    const guild = this.guildById(guildId), character = this.findCharacter(charId);
    const member = this.guildMemberByAccount(accountId);
    if (!guild || !character || Number(character.account_id) !== Number(accountId) ||
        !member || Number(member.guild_id) !== Number(guildId) || !Properties.manages(member.rank)) return failure("GUILD_HALL_FORBIDDEN");
    const previous = this.guildHallOperations.find((o) => o.guildId === Number(guildId) &&
      o.accountId === Number(accountId) && o.requestId === command.requestId);
    if (previous) return replay(previous, command);
    const result = Properties.reduce(guild, member, this.guildHallGet(guildId), command, catalog);
    if (!result.ok) return result;
    const old = { coins: guild.coins, points: guild.points, halls: this.guildHalls, operations: this.guildHallOperations, log: this.guildLog };
    const response = resultOf(result);
    const operation = { guildId: Number(guildId), accountId: Number(accountId), requestId: command.requestId,
      fingerprint: result.fingerprint, result: response };
    guild.coins = result.coins; guild.points = result.points;
    this.guildHalls = this.guildHalls.filter((h) => h.guildId !== Number(guildId)).concat(result.hall);
    this.guildHallOperations = this.guildHallOperations.concat(operation);
    const id = this.guildLog.reduce((m, r) => Math.max(m, Number(r.id) || 0), 0) + 1;
    this.guildLog = this.guildLog.concat({ id, guild_id: Number(guildId), account_id: Number(accountId),
      char_name: character.name, category: "purchase", detail: result.detail,
      gold_delta: 0, coins_delta: -result.cost, points_delta: result.gained, created_at: new Date().toISOString() });
    try { this._guildSave(true); }
    catch (error) {
      guild.coins = old.coins; guild.points = old.points;
      this.guildHalls = old.halls; this.guildHallOperations = old.operations; this.guildLog = old.log;
      throw error;
    }
    return copy(response);
  };
}
function installMysql(db, pool, lockValidLease) {
  db.guildHallGet = async function (guildId) {
    const rows = await this.query("SELECT state FROM guild_halls WHERE guild_id=?", [Number(guildId)]);
    return rows[0] ? decode(rows[0].state) : null;
  };
  db.guildHallTransact = async function (guildId, accountId, charId, command, lease, catalog = Catalog) {
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      const reject = async (error) => { await conn.rollback(); return failure(error); };
      if (!lease || !await lockValidLease(conn, accountId, Object.assign({}, lease, { now: Date.now() }))) return await reject("LEASE_REQUIRED");
      const [members] = await conn.query("SELECT * FROM guild_members WHERE guild_id=? ORDER BY account_id FOR UPDATE", [Number(guildId)]);
      const member = members.find((m) => Number(m.account_id) === Number(accountId));
      if (!member || !Properties.manages(member.rank)) return await reject("GUILD_HALL_FORBIDDEN");
      const [characters] = await conn.query("SELECT name FROM characters WHERE id=? AND account_id=?", [Number(charId), Number(accountId)]);
      if (!characters.length) return await reject("GUILD_HALL_FORBIDDEN");
      const [guilds] = await conn.query("SELECT id,coins,points FROM guilds WHERE id=? FOR UPDATE", [Number(guildId)]);
      if (!guilds.length) return await reject("GUILD_HALL_FORBIDDEN");
      const [operations] = await conn.query("SELECT fingerprint,result FROM guild_hall_operations WHERE guild_id=? AND account_id=? AND request_id=?",
        [Number(guildId), Number(accountId), command.requestId]);
      if (operations[0]) {
        const response = replay(operations[0], command);
        await conn.commit(); return response;
      }
      const [halls] = await conn.query("SELECT state FROM guild_halls WHERE guild_id=? FOR UPDATE", [Number(guildId)]);
      const guild = Object.assign({}, guilds[0], { id: Number(guilds[0].id) });
      const result = Properties.reduce(guild, Object.assign({}, member, { guild_id: Number(member.guild_id) }),
        halls[0] ? decode(halls[0].state) : null, command, catalog);
      if (!result.ok) return await reject(result.error);
      await conn.query("UPDATE guilds SET coins=?,points=? WHERE id=?", [result.coins, result.points, Number(guildId)]);
      await conn.query("INSERT INTO guild_halls (guild_id,state,revision) VALUES (?,?,?) ON DUPLICATE KEY UPDATE state=VALUES(state),revision=VALUES(revision)",
        [Number(guildId), JSON.stringify(result.hall), result.hall.revision]);
      await db.guildLogAdd(conn, { guild_id: Number(guildId), account_id: Number(accountId), char_name: characters[0].name,
        category: "purchase", detail: result.detail, gold_delta: 0, coins_delta: -result.cost, points_delta: result.gained });
      const response = resultOf(result);
      await conn.query("INSERT INTO guild_hall_operations (guild_id,account_id,request_id,fingerprint,result) VALUES (?,?,?,?,?)",
        [Number(guildId), Number(accountId), command.requestId, result.fingerprint, JSON.stringify(response)]);
      await conn.commit();
      return response;
    } catch (error) { await conn.rollback(); throw error; }
    finally { conn.release(); }
  };
}

module.exports = { schema, installJson, installMysql };
