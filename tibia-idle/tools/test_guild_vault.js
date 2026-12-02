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

/* Itens comuns não entram mais no cofre — apenas mobílias da aba Store
 * Purchases do depot da conta. */
assert.equal(Vault.reduce(state, source, rows, command(state, source), ctx).error, "GUILD_VAULT_FURNITURE_ONLY");
assert.equal(Vault.reduce(state, source, rows, command(state, source, { slug: "ore", instanceId: undefined, quantity: 5 }), ctx).error, "GUILD_VAULT_FURNITURE_ONLY");
assert.equal(JSON.stringify({ state, source, rows }), before);

/* Depósito de mobília: consome uma entrada de storePurchases e cria um
 * item "stored" no hall — nunca uma entry do cofre nem item na bag. */
const catalog = { furniture: [{ id: "guild-chair", name: "Guild Chair", sprite: "chair.png", published: true }] };
const hall = { guildId: 1, templateId: "t", templateVersion: 1, revision: 3, furniture: [] };
const furnShared = Object.assign(Shared.emptySharedInventory(), {
  storePurchases: [{ id: "sp-1", catalogId: "guild-chair", acquiredAt: 999 }] });
const furnCmd = (shared, fields) => Object.assign({ action: "deposit", purchaseId: "sp-1", quantity: 1,
  expectedRevision: state.revision, expectedInventory: Vault.inventoryFingerprint(shared) }, fields);
const furnCtx = Object.assign({}, ctx, { hall, catalog });
assert.equal(Vault.reduce(state, furnShared, rows, furnCmd(furnShared, { quantity: 2 }), furnCtx).error, "GUILD_VAULT_INVALID_QUANTITY");
assert.equal(Vault.reduce(state, furnShared, rows, furnCmd(furnShared, { purchaseId: "sp-missing" }), furnCtx).error, "GUILD_VAULT_ITEM_UNAVAILABLE");
assert.equal(Vault.reduce(state, furnShared, rows, furnCmd(furnShared), Object.assign({}, ctx, { catalog })).error, "GUILD_HALL_NOT_OWNED");
assert.equal(Vault.reduce(state, furnShared, rows, furnCmd(furnShared),
  Object.assign({}, furnCtx, { hall: Object.assign(copy(hall), { guildId: 2 }) })).error, "GUILD_HALL_NOT_OWNED");
const unknownShared = Object.assign(copy(furnShared), { storePurchases: [{ id: "sp-2", catalogId: "unknown-item", acquiredAt: 1 }] });
assert.equal(Vault.reduce(state, unknownShared, rows, furnCmd(unknownShared, { purchaseId: "sp-2" }), furnCtx).error, "GUILD_HALL_ITEM_UNAVAILABLE");
let deposited = Vault.reduce(state, furnShared, rows, furnCmd(furnShared), Object.assign({}, furnCtx, { rank: "member" }));
assert(deposited.ok); assert.equal(deposited.shared.storePurchases.length, 0);
assert.equal(deposited.shared.guildVaultEpoch, 1); assert.equal(deposited.vault.revision, 1);
assert.equal(deposited.vault.entries.length, 0); assert.equal(deposited.hall.revision, 4);
assert.equal(deposited.hall.furniture.length, 1);
const furn = deposited.hall.furniture[0];
assert.equal(furn.id, ctx.newIdentity); assert.equal(furn.catalogId, "guild-chair");
assert.equal(furn.status, "stored"); assert.equal(furn.purchasedBy, 1); assert.equal(furn.source, "store");
assert.equal(deposited.receipt.slug, "furniture:guild-chair"); assert.equal(deposited.receipt.entryId, ctx.newIdentity);
assert.equal(deposited.audit.furnitureName, "Guild Chair");

/* Saque: itens já guardados no cofre seguem saindo normalmente — a
 * restrição vale apenas para novos depósitos. */
const uid = "22222222-2222-4222-8222-222222222222";
const vaultWithItem = { v: 1, guildId: 1, revision: 7, entries: [{ id: uid, slug: "sword", quantity: 1,
  instance: Object.assign(copy(item), { guildVaultIdentity: uid, guildVaultOrigin: { accountId: 1, instanceId: "ai-1" } }) }] };
const emptyShared = Object.assign(Shared.emptySharedInventory(), { bag: { ore: 10 } });
const identity = { uid, originAccountId: 1, originInstanceId: "ai-1", accountId: null, guildId: 1, instanceId: "ai-1" };
const withdraw = command(vaultWithItem, emptyShared, { action: "withdraw", entryId: uid, slug: undefined, instanceId: undefined });
assert.equal(Vault.reduce(vaultWithItem, emptyShared, rows, withdraw, Object.assign({}, ctx, { rank: "member", identity })).error, "GUILD_VAULT_FORBIDDEN");
let retrieved = Vault.reduce(vaultWithItem, emptyShared, rows, withdraw, Object.assign({}, ctx, { identity }));
assert(retrieved.ok); assert.equal(retrieved.vault.entries.length, 0); assert.equal(retrieved.shared.bag.sword, 1);
const returned = retrieved.shared.itemInstances[0]; assert.equal(returned.id, item.id); assert.equal(returned.guildVaultIdentity, uid);
for (const key of Object.keys(item)) assert.deepEqual(returned[key], item[key]);
const destination = Object.assign(Shared.emptySharedInventory(), { bag: { sword: 1 }, itemInstances: [Object.assign(copy(item), { tier: 0 })] });
const other = Object.assign({}, ctx, { accountId: 2, charId: 2, identity });
const destRows = [{ id: 2, account_id: 2, name: "Other", data: JSON.stringify({ equip: {}, itemInstances: [] }) }];
retrieved = Vault.reduce(vaultWithItem, destination, destRows, command(vaultWithItem, destination, { action: "withdraw", entryId: uid, slug: undefined, instanceId: undefined }), other);
assert(retrieved.ok); assert.equal(retrieved.shared.itemInstances.length, 2); assert.equal(retrieved.shared.itemInstances[0].tier, 0);
const migrated = retrieved.shared.itemInstances.find((i) => i.guildVaultIdentity === uid);
assert.equal(migrated.id, "gvi-" + uid); assert.equal(migrated.custom.serial, "original");
assert.equal(retrieved.identity.uid, identity.uid); assert.equal(retrieved.identity.accountId, 2);
const rejectedCapacity = Object.assign({}, ctx, { identity, rules: Object.assign({}, rules, { receive: () => ({ ok: false }) }) });
assert.equal(Vault.reduce(vaultWithItem, emptyShared, rows, withdraw, rejectedCapacity).error, "GUILD_VAULT_CAPACITY");
const stackVault = { v: 1, guildId: 1, revision: 2, entries: [{ id: "ore-entry", slug: "ore", quantity: 5 }] };
const stackShared = Object.assign(Shared.emptySharedInventory(), { bag: { ore: 5 } });
const stackOut = Vault.reduce(stackVault, stackShared, rows, command(stackVault, stackShared, { action: "withdraw", entryId: "ore-entry", quantity: 2, slug: undefined, instanceId: undefined }), ctx);
assert(stackOut.ok); assert.equal(stackOut.shared.bag.ore, 7); assert.equal(stackOut.vault.entries[0].quantity, 3);
assert.equal(JSON.stringify({ state, source, rows }), before);
console.log("OK: Guild Vault reducer: furniture-only deposits via Store Purchases, roles, finite quantities, exact inventory quotes, non-mutating rejects, stack accounting, full instance attributes and stable cross-account identity with collision-safe local ids.");
