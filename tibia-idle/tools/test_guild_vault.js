"use strict";

const assert = require("assert"), Vault = require("../server/guild_vault"), Shared = require("../server/shared_inventory");
const copy = (v) => JSON.parse(JSON.stringify(v));
const item = { id: "ai-1", slug: "sword", loc: "bag", tier: 4, charges: 17, chargeMax: 100,
  imbuements: [{ type: "lifeLeech", tier: 3, rest: 12345 }], custom: { serial: "original", flags: [1, 2] } };
const source = Object.assign(Shared.emptySharedInventory(), { bag: { sword: 1, ore: 10 }, itemInstances: [copy(item)] });
const rows = [{ id: 1, account_id: 1, name: "Leader", data: JSON.stringify({ id: "1", equip: {}, itemInstances: [] }) }];
const rules = { items: { sword: { s: "weapon" }, ore: { s: "loot" } }, needsInstance: (slug) => slug === "sword",
  receive(p, slug, quantity, inst) {
    p.bag[slug] = (p.bag[slug] || 0) + quantity;
    if (inst) p.itemInstances.push(Object.assign(copy(inst), { loc: "bag" }));
    return { ok: true };
  } };
const ctx = { guildId: 1, accountId: 1, charId: 1, rank: "leader", now: 1000000, rules,
  newIdentity: "11111111-1111-4111-8111-111111111111" };
const command = (state, shared, fields) => Object.assign({ action: "deposit", slug: "sword", quantity: 1,
  instanceId: "ai-1", expectedRevision: state.revision, expectedInventory: Vault.inventoryFingerprint(shared) }, fields);
let state = Vault.empty(1);
const before = JSON.stringify({ state, source, rows });
for (const quantity of [0, -1, 1.1, Infinity, NaN, Number.MAX_SAFE_INTEGER + 1, "1"]) {
  assert.equal(Vault.reduce(state, source, rows, command(state, source, { quantity }), ctx).error, "GUILD_VAULT_INVALID_QUANTITY");
}
assert.equal(Vault.reduce(state, source, rows, command(state, source, { expectedRevision: 99 }), ctx).error, "GUILD_VAULT_VERSION_CONFLICT");
assert.equal(Vault.reduce(state, source, rows, command(state, source, { expectedInventory: "0".repeat(64) }), ctx).error, "GUILD_VAULT_INVENTORY_CONFLICT");
const equipped = rows.concat({ id: 2, account_id: 1, data: JSON.stringify({ equip: { weapon: { item: "sword", instId: "ai-1" } }, itemInstances: [] }) });
assert.equal(Vault.reduce(state, source, equipped, command(state, source), ctx).error, "GUILD_VAULT_ITEM_UNAVAILABLE");
assert.equal(JSON.stringify({ state, source, rows }), before);
let deposited = Vault.reduce(state, source, rows, command(state, source), Object.assign({}, ctx, { rank: "member" }));
assert(deposited.ok); assert.equal(deposited.shared.bag.sword, undefined); assert.equal(deposited.shared.itemInstances.length, 0);
assert.equal(deposited.shared.guildVaultEpoch, 1); assert.equal(deposited.vault.entries[0].instance.id, "ai-1");
const entry = deposited.vault.entries[0], identity = deposited.identity;
assert.equal(entry.id, identity.uid); assert.equal(identity.guildId, 1); assert.equal(identity.accountId, null);
for (const key of ["tier", "charges", "chargeMax", "imbuements", "custom"]) assert.deepEqual(entry.instance[key], item[key]);
const withdraw = command(deposited.vault, deposited.shared, { action: "withdraw", entryId: entry.id });
assert.equal(Vault.reduce(deposited.vault, deposited.shared, rows, withdraw, Object.assign({}, ctx, { rank: "member", identity })).error, "GUILD_VAULT_FORBIDDEN");
let retrieved = Vault.reduce(deposited.vault, deposited.shared, rows, withdraw, Object.assign({}, ctx, { identity }));
assert(retrieved.ok); assert.equal(retrieved.vault.entries.length, 0); assert.equal(retrieved.shared.bag.sword, 1);
const returned = retrieved.shared.itemInstances[0]; assert.equal(returned.id, item.id); assert.equal(returned.guildVaultIdentity, entry.id);
for (const key of Object.keys(item)) assert.deepEqual(returned[key], item[key]);
const destination = Object.assign(Shared.emptySharedInventory(), { bag: { sword: 1 }, itemInstances: [Object.assign(copy(item), { tier: 0 })] });
const other = Object.assign({}, ctx, { accountId: 2, charId: 2, identity });
const destRows = [{ id: 2, account_id: 2, data: JSON.stringify({ equip: {}, itemInstances: [] }) }];
retrieved = Vault.reduce(deposited.vault, destination, destRows, command(deposited.vault, destination, { action: "withdraw", entryId: entry.id }), other);
assert(retrieved.ok); assert.equal(retrieved.shared.itemInstances.length, 2); assert.equal(retrieved.shared.itemInstances[0].tier, 0);
const migrated = retrieved.shared.itemInstances.find((i) => i.guildVaultIdentity === entry.id);
assert.equal(migrated.id, "gvi-" + entry.id); assert.equal(migrated.custom.serial, "original");
assert.equal(retrieved.identity.uid, identity.uid); assert.equal(retrieved.identity.accountId, 2);
const rejectedCapacity = Object.assign({}, ctx, { identity, rules: Object.assign({}, rules, { receive: () => ({ ok: false }) }) });
assert.equal(Vault.reduce(deposited.vault, deposited.shared, rows, withdraw, rejectedCapacity).error, "GUILD_VAULT_CAPACITY");
let stacked = Vault.reduce(state, source, rows, command(state, source, { slug: "ore", instanceId: undefined, quantity: 5 }), ctx);
assert(stacked.ok); assert.equal(stacked.shared.bag.ore, 5); assert.equal(stacked.vault.entries[0].quantity, 5);
const stackOut = Vault.reduce(stacked.vault, stacked.shared, rows, command(stacked.vault, stacked.shared, { action: "withdraw", entryId: stacked.vault.entries[0].id, quantity: 2 }), ctx);
assert(stackOut.ok); assert.equal(stackOut.shared.bag.ore, 7); assert.equal(stackOut.vault.entries[0].quantity, 3);
assert.equal(JSON.stringify({ state, source, rows }), before);
console.log("OK: Guild Vault reducer: roles, finite quantities, exact inventory quotes, companion equip exclusion, non-mutating rejects, stack accounting, full instance attributes and stable cross-account identity with collision-safe local ids.");
