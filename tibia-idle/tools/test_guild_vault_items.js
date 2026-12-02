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
const shared = Object.assign(S.emptySharedInventory(), { bag: { "might-ring": 4 }, itemInstances: [partial] });
const command = (vault, inv, fields) => Object.assign({ action: "deposit", slug: "might-ring", quantity: 1, instanceId: "partial",
  expectedRevision: vault.revision, expectedInventory: V.inventoryFingerprint(inv) }, fields);
const vault = V.empty(1), sourceBefore = JSON.stringify(shared);
const deposited = V.reduce(vault, shared, [row], command(vault, shared), ctx);
assert(deposited.ok); assert.equal(deposited.shared.bag["might-ring"], 4, "partial instance must not consume a full ring");
const onlyPartial = copy(shared); onlyPartial.bag = {};
assert(V.reduce(vault, onlyPartial, [row], command(vault, onlyPartial), ctx).ok, "partial instance does not need a full-count entry");
const stacks = V.reduce(vault, shared, [row], command(vault, shared, { instanceId: undefined, quantity: 2 }), ctx);
assert(stacks.ok); assert.equal(stacks.shared.bag["might-ring"], 2); assert.equal(stacks.shared.itemInstances.length, 1);
const out = V.reduce(deposited.vault, deposited.shared, [row], command(deposited.vault, deposited.shared, {
  action: "withdraw", entryId: deposited.vault.entries[0].id }), Object.assign({}, ctx, { identity: deposited.identity }));
assert(out.ok); assert.equal(out.shared.bag["might-ring"], 4);
const returned = out.shared.itemInstances.find((i) => i.id === "partial");
assert(returned); for (const key of Object.keys(partial)) assert.deepEqual(returned[key], partial[key]);
assert.equal(returned.guildVaultIdentity, deposited.identity.uid); assert.equal(JSON.stringify(shared), sourceBefore);
const full = copy(shared); full.itemInstances[0].charges = E.ITEMS["might-ring"].charges;
const fullIn = V.reduce(vault, full, [row], command(vault, full), ctx);
assert(fullIn.ok);
const fullOut = V.reduce(fullIn.vault, fullIn.shared, [row], command(fullIn.vault, fullIn.shared, {
  action: "withdraw", entryId: fullIn.vault.entries[0].id }), Object.assign({}, ctx, { identity: fullIn.identity }));
assert(fullOut.ok); assert.equal(fullOut.shared.bag["might-ring"], 4);
assert.deepEqual(fullOut.shared.itemInstances[0].custom, partial.custom);
const hydrated = copy(JSON.parse(row.data)); S.applySharedToPlayer(hydrated, fullOut.shared);
E.authSyncBagCountsFromInstances(hydrated); assert.equal(hydrated.itemInstances[0].guildVaultIdentity, fullIn.identity.uid);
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
assert.equal(local.itemInstances[0].guildVaultIdentity, fullIn.identity.uid);
assert.equal(context.carriedWeight(local), E.carriedWeight(hydrated));
console.log("OK: Guild Vault real helpers: full/partial charged instances retain identity/custom attributes, separate stacks unaffected, client/server normalization and carried weight agree.");
