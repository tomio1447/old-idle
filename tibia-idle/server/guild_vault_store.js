"use strict";

const fs = require("fs"), path = require("path"), crypto = require("crypto");
const Vault = require("./guild_vault"), Shared = require("./shared_inventory"), Properties = require("./properties"), Catalog = require("./property_catalog");
const copy = (v) => JSON.parse(JSON.stringify(v));
const fail = (error) => ({ ok: false, error });
const emptyData = () => ({ v: 1, vaults: [], operations: [], history: [], identities: [] });
const validData = (data) => data && data.v === 1 && ["vaults", "operations", "history", "identities"].every((k) => Array.isArray(data[k]));
const journalName = "guild-vault-transaction.json", dataName = "guild-vaults.json";
const digest = (v) => crypto.createHash("sha256").update(JSON.stringify(v)).digest("hex");
function writeJson(file, value) {
  const temporary = file + ".vault-new-" + process.pid;
  const fd = fs.openSync(temporary, "w");
  try { fs.writeFileSync(fd, JSON.stringify(value)); fs.fsyncSync(fd); }
  finally { fs.closeSync(fd); }
  fs.renameSync(temporary, file);
}
function recover(dir) {
  const file = path.join(dir, journalName);
  if (!fs.existsSync(file)) return;
  const journal = JSON.parse(fs.readFileSync(file, "utf8")), images = journal.after;
  if (journal.v !== 1 || !images || !Array.isArray(images.accounts) || !Array.isArray(images.characters) ||
      !validData(images.vault) || journal.digest !== digest(images)) throw new Error("GUILD_VAULT_JOURNAL_CORRUPT");
  writeJson(path.join(dir, "accounts.json"), images.accounts);
  writeJson(path.join(dir, "characters.json"), images.characters);
  writeJson(path.join(dir, dataName), images.vault);
  fs.unlinkSync(file);
}
function load(dir) {
  const file = path.join(dir, dataName);
  if (!fs.existsSync(file)) return emptyData();
  const value = JSON.parse(fs.readFileSync(file, "utf8"));
  if (!validData(value)) throw new Error("GUILD_VAULT_DATA_CORRUPT");
  return value;
}
function commit(dir, images, apply) {
  recover(dir);
  writeJson(path.join(dir, journalName), { v: 1, after: images, digest: digest(images) });
  apply();
  recover(dir);
}
function projectCharacters(rows, shared) {
  return rows.map((row) => {
    const p = Shared.charDataOf(row);
    if (!p || typeof p !== "object") throw new Error("GUILD_VAULT_CHARACTER_CORRUPT");
    Shared.applySharedToPlayer(p, shared);
    p._guildVaultEpoch = shared.guildVaultEpoch;
    return Object.assign({}, row, { data: JSON.stringify(p), save_version: Number(row.save_version || 0) + 1 });
  });
}
function snapshot(vault, shared, rows, history, before) {
  const all = history.filter((h) => h.revision < (before || Number.MAX_SAFE_INTEGER)).sort((a, b) => b.revision - a.revision);
  const page = all.slice(0, 50);
  return { ok: true, vault: copy(vault), sharedInventory: copy(shared), inventorySignature: Vault.inventoryFingerprint(shared),
    characters: copy(rows), history: copy(page), historyNext: all.length > page.length ? page[page.length - 1].revision : null };
}
function mutation(command) { return command.action === "deposit" || command.action === "withdraw"; }
function validRequest(command) {
  return ["state", "history", "deposit", "withdraw"].includes(command.action) && (!mutation(command) ||
    typeof command.requestId === "string" && /^[a-zA-Z0-9_-]{16,80}$/.test(command.requestId));
}
function identityId(vault, shared, command) {
  if (command.action === "withdraw") { const e = vault.entries.find((e) => e.id === command.entryId); return e && e.instance ? e.id : null; }
  const inst = shared.itemInstances.find((i) => String(i.id) === String(command.instanceId));
  return inst && typeof inst.guildVaultIdentity === "string" && /^[a-f0-9-]{36}$/.test(inst.guildVaultIdentity) ? inst.guildVaultIdentity : null;
}
function installJson(proto, getDir) {
  proto.guildVaultTransact = function (guildId, accountId, charId, command, lease, rules) {
    guildId = Number(guildId); accountId = Number(accountId); charId = Number(charId);
    if (!validRequest(command)) return fail("GUILD_VAULT_INVALID_REQUEST");
    if (!lease || !this.leaseValidate(accountId, lease.holderId, lease.secretHash, Date.now())) return fail("LEASE_REQUIRED");
    const member = this.guildMemberByAccount(accountId), guild = this.guildById(guildId);
    const rows = this.charactersOf(accountId), actor = rows.find((c) => Number(c.id) === charId);
    const hall = this.guildHallGet(guildId);
    if (!member || Number(member.guild_id) !== guildId || !guild || !actor || !hall ||
      command.action === "withdraw" && !Properties.manages(member.rank)) return fail("GUILD_VAULT_FORBIDDEN");
    if (rows.some((c) => ["hunt", "boss", "quest", "pvp"].includes(c.zone)) ||
      this.instances.some((i) => Number(i.account_id) === accountId && i.status === "active")) return fail("GUILD_VAULT_IN_COMBAT");
    const shared = this.accountSharedInventory(accountId), data = this._guildVaultData;
    const vault = data.vaults.find((v) => v.guildId === guildId) || Vault.empty(guildId);
    const history = data.history.filter((h) => h.guildId === guildId);
    if (!mutation(command)) return snapshot(vault, shared, rows, history, command.before);
    const previous = data.operations.find((o) => o.guildId === guildId && o.accountId === accountId && o.requestId === command.requestId);
    const fingerprint = Vault.fingerprint(command);
    if (previous) return previous.fingerprint !== fingerprint ? fail("GUILD_VAULT_REQUEST_REUSED") :
      Object.assign(snapshot(vault, shared, rows, history), { replayed: true, receipt: copy(previous.receipt) });
    const uid = identityId(vault, shared, command), identity = data.identities.find((i) => i.uid === uid);
    const result = Vault.reduce(vault, shared, rows, command, { guildId, accountId, charId, rank: member.rank,
      now: Date.now(), newIdentity: crypto.randomUUID(), identity, rules, hall, catalog: Catalog });
    if (!result.ok) return result;
    const updated = projectCharacters(copy(rows), result.shared), replacements = new Map(updated.map((r) => [Number(r.id), r]));
    const next = copy(data);
    next.vaults = next.vaults.filter((v) => v.guildId !== guildId).concat(result.vault);
    next.operations.push({ guildId, accountId, requestId: command.requestId, fingerprint, receipt: result.receipt });
    next.history.push(Object.assign({}, result.audit, { guildId, requestId: command.requestId }));
    if (result.identity) next.identities = next.identities.filter((i) => i.uid !== result.identity.uid).concat(result.identity);
    const accounts = this.accounts.map((a) => Number(a.id) === accountId ? Object.assign({}, a, { shared_inventory: result.shared }) : a);
    const characters = this.characters.map((c) => replacements.get(Number(c.id)) || c);
    commit(getDir(), { accounts, characters, vault: next }, () => {
      this.accounts = accounts; this.characters = characters; this._guildVaultData = next;
      /* Depósito de mobília grava também guilds.json — o journal do cofre
       * cobre accounts/characters/vault; o hall fica fora dele. */
      if (result.hall) {
        this.guildHalls = this.guildHalls.filter((h) => h.guildId !== guildId).concat(result.hall);
        this._guildSave(true);
      }
    });
    return Object.assign(snapshot(result.vault, result.shared, updated, next.history.filter((h) => h.guildId === guildId)),
      { receipt: result.receipt, hall: result.hall || null });
  };
}

const schema = [
  `CREATE TABLE IF NOT EXISTS guild_vaults (
    guild_id INT UNSIGNED NOT NULL PRIMARY KEY, state JSON NOT NULL,
    revision BIGINT UNSIGNED NOT NULL DEFAULT 0,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
  ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS guild_vault_operations (
    guild_id INT UNSIGNED NOT NULL, account_id INT UNSIGNED NOT NULL,
    request_id VARCHAR(80) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    fingerprint CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL, receipt JSON NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY(guild_id,account_id,request_id)
  ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS guild_vault_history (
    guild_id INT UNSIGNED NOT NULL, revision BIGINT UNSIGNED NOT NULL,
    payload JSON NOT NULL, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY(guild_id,revision)
  ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS guild_vault_identities (
    uid CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
    origin_account_id INT UNSIGNED NOT NULL, origin_instance_id VARCHAR(160) NOT NULL,
    account_id INT UNSIGNED NULL, guild_id INT UNSIGNED NULL, instance_id VARCHAR(160) NOT NULL
  ) ENGINE=InnoDB`,
];

const decode = (value) => typeof value === "string" ? JSON.parse(value) : copy(value);
function sqlIdentity(row) {
  return row && { uid: row.uid, originAccountId: Number(row.origin_account_id), originInstanceId: row.origin_instance_id,
    accountId: row.account_id == null ? null : Number(row.account_id), guildId: row.guild_id == null ? null : Number(row.guild_id), instanceId: row.instance_id };
}
function installMysql(db, pool, lockValidLease) {
  db.guildVaultTransact = async function (guildId, accountId, charId, command, lease, rules) {
    guildId = Number(guildId); accountId = Number(accountId); charId = Number(charId);
    if (!validRequest(command)) return fail("GUILD_VAULT_INVALID_REQUEST");
    if (!lease) return fail("LEASE_REQUIRED");
    await this.accountSharedInventory(accountId);
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      const reject = async (error) => { await conn.rollback(); return fail(error); };
      if (!await lockValidLease(conn, accountId, Object.assign({}, lease, { now: Date.now() }))) return await reject("LEASE_REQUIRED");
      const [members] = await conn.query("SELECT * FROM guild_members WHERE guild_id=? ORDER BY account_id FOR UPDATE", [guildId]);
      const member = members.find((m) => Number(m.account_id) === accountId);
      if (!member || command.action === "withdraw" && !Properties.manages(member.rank)) return await reject("GUILD_VAULT_FORBIDDEN");
      const [guilds] = await conn.query("SELECT id FROM guilds WHERE id=? FOR UPDATE", [guildId]);
      const [halls] = await conn.query("SELECT guild_id,state FROM guild_halls WHERE guild_id=? FOR UPDATE", [guildId]);
      if (!guilds.length || !halls.length) return await reject("GUILD_VAULT_FORBIDDEN");
      const hall = decode(halls[0].state);
      const [instances] = await conn.query("SELECT status FROM account_instances WHERE account_id=? FOR UPDATE", [accountId]);
      const [rows] = await conn.query("SELECT * FROM characters WHERE account_id=? ORDER BY id FOR UPDATE", [accountId]);
      if (!rows.some((r) => Number(r.id) === charId)) return await reject("GUILD_VAULT_FORBIDDEN");
      if (instances.some((r) => r.status === "active") || rows.some((r) => ["hunt", "boss", "quest", "pvp"].includes(r.zone))) return await reject("GUILD_VAULT_IN_COMBAT");
      const [accounts] = await conn.query("SELECT shared_inventory,level FROM accounts WHERE id=? FOR UPDATE", [accountId]);
      if (!accounts.length) return await reject("GUILD_VAULT_FORBIDDEN");
      const shared = Shared.normalizeSharedInventory(decode(accounts[0].shared_inventory));
      shared.cap = Shared.accountCapForLevel(accounts[0].level);
      const [vaults] = await conn.query("SELECT state FROM guild_vaults WHERE guild_id=? FOR UPDATE", [guildId]);
      const vault = vaults.length ? decode(vaults[0].state) : Vault.empty(guildId);
      const history = async (before) => {
        const [items] = await conn.query("SELECT payload FROM guild_vault_history WHERE guild_id=? AND revision<? ORDER BY revision DESC LIMIT 51",
          [guildId, before || Number.MAX_SAFE_INTEGER]);
        return items.map((i) => decode(i.payload));
      };
      if (!mutation(command)) {
        const result = snapshot(vault, shared, rows, await history(command.before), command.before);
        await conn.commit(); return result;
      }
      const [previous] = await conn.query("SELECT fingerprint,receipt FROM guild_vault_operations WHERE guild_id=? AND account_id=? AND request_id=?",
        [guildId, accountId, command.requestId]);
      const fingerprint = Vault.fingerprint(command);
      if (previous.length) {
        if (previous[0].fingerprint !== fingerprint) return await reject("GUILD_VAULT_REQUEST_REUSED");
        const result = Object.assign(snapshot(vault, shared, rows, await history()), { replayed: true, receipt: decode(previous[0].receipt) });
        await conn.commit(); return result;
      }
      const uid = identityId(vault, shared, command);
      const [identities] = uid ? await conn.query("SELECT * FROM guild_vault_identities WHERE uid=? FOR UPDATE", [uid]) : [[]];
      const result = Vault.reduce(vault, shared, rows, command, { guildId, accountId, charId, rank: member.rank,
        now: Date.now(), newIdentity: crypto.randomUUID(), identity: sqlIdentity(identities[0]), rules, hall, catalog: Catalog });
      if (!result.ok) return await reject(result.error);
      const updated = projectCharacters(copy(rows), result.shared);
      if (result.hall) await conn.query("UPDATE guild_halls SET state=?,revision=? WHERE guild_id=?",
        [JSON.stringify(result.hall), result.hall.revision, guildId]);
      await conn.query("UPDATE accounts SET shared_inventory=? WHERE id=?", [JSON.stringify(result.shared), accountId]);
      for (const row of updated) await conn.query("UPDATE characters SET data=?,save_version=save_version+1 WHERE id=? AND account_id=?", [row.data, Number(row.id), accountId]);
      await conn.query("INSERT INTO guild_vaults(guild_id,state,revision) VALUES(?,?,?) ON DUPLICATE KEY UPDATE state=VALUES(state),revision=VALUES(revision)",
        [guildId, JSON.stringify(result.vault), result.vault.revision]);
      if (result.identity) {
        const i = result.identity;
        await conn.query("INSERT INTO guild_vault_identities(uid,origin_account_id,origin_instance_id,account_id,guild_id,instance_id) VALUES(?,?,?,?,?,?) ON DUPLICATE KEY UPDATE account_id=VALUES(account_id),guild_id=VALUES(guild_id),instance_id=VALUES(instance_id)",
          [i.uid, i.originAccountId, i.originInstanceId, i.accountId, i.guildId, i.instanceId]);
      }
      const audit = Object.assign({}, result.audit, { guildId, requestId: command.requestId });
      await conn.query("INSERT INTO guild_vault_history(guild_id,revision,payload) VALUES(?,?,?)", [guildId, result.vault.revision, JSON.stringify(audit)]);
      await conn.query("INSERT INTO guild_vault_operations(guild_id,account_id,request_id,fingerprint,receipt) VALUES(?,?,?,?,?)", [guildId, accountId, command.requestId, fingerprint, JSON.stringify(result.receipt)]);
      const response = Object.assign(snapshot(result.vault, result.shared, updated, await history()), { receipt: result.receipt, hall: result.hall || null });
      await conn.commit(); return response;
    } catch (error) { try { await conn.rollback(); } catch (rollbackError) {} throw error; }
    finally { conn.release(); }
  };
}

module.exports = { installJson, installMysql, schema, recover, load, commit, writeJson, projectCharacters, snapshot, identityId, validRequest, mutation };
