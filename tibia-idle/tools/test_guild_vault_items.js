"use strict";
const assert = require("assert"), E = require("../server/authoritative_engine");
const V = require("../server/guild_vault"), S = require("../server/shared_inventory");
const copy = (v) => JSON.parse(JSON.stringify(v));
const rules = { items: E.ITEMS, needsInstance: E.authItemNeedsBagInstance,
  receive(p, slug, n, inst) {
    if (!inst) return { ok: E.authAddItemToBag(p, slug, n) };
    p.depot.push(inst.id); p.itemInstances.push(Object.assign(copy(inst), { loc: "depot" }));
    return E.depotActionAuth(p, { action: "retrieve", ref: inst.id });
  } };
const row = { id: 1, account_id: 1, name: "Fixture", data: JSON.stringify({ id: "1", voc: "knight", level: 600, cap: 5000, equip: {}, itemInstances: [] }) };
const ctx = { guildId: 1, accountId: 1, charId: 1, rank: "leader", now: Date.now(), rules, newIdentity: "11111111-1111-4111-8111-111111111111" };
const partial = { id: "partial", slug: "might-ring", loc: "bag", tier: 0, charges: 3, _chargeAcc: 400, custom: { inscription: "original" } };
const command = (vault, inv, fields) => Object.assign({ action: "deposit", slug: "might-ring", quantity: 1, instanceId: "partial",
  expectedRevision: vault.revision, expectedInventory: V.inventoryFingerprint(inv) }, fields);

/* Depósitos de itens comuns foram substituídos por mobílias (Store
 * Purchases → hall.furniture) — ver guild_vault.js. O saque de itens já
 * guardados continua coberto aqui com entradas semeadas no formato real. */
const shared = Object.assign(S.emptySharedInventory(), { bag: { "might-ring": 4 }, itemInstances: [copy(partial)] });
assert.equal(V.reduce(V.empty(1), shared, [row], command(V.empty(1), shared), ctx).error, "GUILD_VAULT_FURNITURE_ONLY");
assert.equal(V.reduce(V.empty(1), shared, [row], command(V.empty(1), shared, { instanceId: undefined, quantity: 2 }), ctx).error, "GUILD_VAULT_FURNITURE_ONLY");
assert.equal(JSON.stringify(shared), JSON.stringify(Object.assign(S.emptySharedInventory(), { bag: { "might-ring": 4 }, itemInstances: [copy(partial)] })));

const uid = "22222222-2222-4222-8222-222222222222";
const storedPartial = Object.assign(copy(partial), { loc: "depot",
  guildVaultIdentity: uid, guildVaultOrigin: { accountId: 1, instanceId: "partial" } });
const vault = { v: 1, guildId: 1, revision: 5, entries: [{ id: uid, slug: "might-ring", quantity: 1, instance: storedPartial }] };
const withdrawn = Object.assign(S.emptySharedInventory(), { bag: { "might-ring": 4 } });
const sourceBefore = JSON.stringify(withdrawn);
const identity = { uid, originAccountId: 1, originInstanceId: "partial", accountId: null, guildId: 1, instanceId: "partial" };
const out = V.reduce(vault, withdrawn, [row], command(vault, withdrawn, {
  action: "withdraw", entryId: uid, slug: undefined, instanceId: undefined }), Object.assign({}, ctx, { identity }));
assert(out.ok); assert.equal(out.shared.bag["might-ring"], 4, "partial instance returns without consuming a full ring");
const returned = out.shared.itemInstances.find((i) => i.id === "partial");
assert(returned); for (const key of Object.keys(partial)) assert.deepEqual(returned[key], partial[key]);
assert.equal(returned.guildVaultIdentity, uid); assert.equal(JSON.stringify(withdrawn), sourceBefore);

const uidFull = "33333333-3333-4333-8333-333333333333";
const fullInst = Object.assign(copy(partial), { charges: E.ITEMS["might-ring"].charges, loc: "depot",
  guildVaultIdentity: uidFull, guildVaultOrigin: { accountId: 1, instanceId: "partial" } });
const vaultFull = { v: 1, guildId: 1, revision: 6, entries: [{ id: uidFull, slug: "might-ring", quantity: 1, instance: fullInst }] };
const identityFull = { uid: uidFull, originAccountId: 1, originInstanceId: "partial", accountId: null, guildId: 1, instanceId: "partial" };
const fullOut = V.reduce(vaultFull, Object.assign(S.emptySharedInventory(), { bag: { "might-ring": 4 } }), [row],
  command(vaultFull, Object.assign(S.emptySharedInventory(), { bag: { "might-ring": 4 } }), { action: "withdraw", entryId: uidFull, slug: undefined, instanceId: undefined }),
  Object.assign({}, ctx, { identity: identityFull }));
assert(fullOut.ok); assert.equal(fullOut.shared.bag["might-ring"], 4);
assert.deepEqual(fullOut.shared.itemInstances[0].custom, partial.custom);
const hydrated = copy(JSON.parse(row.data)); S.applySharedToPlayer(hydrated, fullOut.shared);
E.authSyncBagCountsFromInstances(hydrated); assert.equal(hydrated.itemInstances[0].guildVaultIdentity, uidFull);
assert.equal(E.carriedWeight(hydrated), 5 * E.itemUnitWeight("might-ring"));
const fs = require("fs"), vm = require("vm"), path = require("path");
const client = fs.readFileSync(path.join(__dirname, "../game/js/player.js"), "utf8");
const context = { itemUsesInstances: E.authItemNeedsBagInstance, isChargeStackableAccessory: () => true,
  accessoryChargesArePartial: (slug, n) => n > 0 && n < E.ITEMS[slug].charges,
  GAMEDATA: { items: E.ITEMS }, ensurePlayerEquip: (p) => p.equip || {}, SLOTS: [] };
vm.createContext(context);
vm.runInContext(client.slice(client.indexOf("function syncBagCountsFromInstances("), client.indexOf("function ensureItemInstances(")) +
  client.slice(client.indexOf("function carriedWeight("), client.indexOf("function freeCapacity(")), context);
const local = copy(hydrated); context.syncBagCountsFromInstances(local);
assert.equal(local.itemInstances[0].guildVaultIdentity, uidFull);
assert.equal(context.carriedWeight(local), E.carriedWeight(hydrated));
console.log("OK: Guild Vault real helpers: furniture-only deposits enforced, withdrawn charged instances retain identity/custom attributes, client/server normalization and carried weight agree.");
