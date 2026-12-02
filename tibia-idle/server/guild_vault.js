"use strict";

const crypto = require("crypto"), Shared = require("./shared_inventory"), Properties = require("./properties");
const copy = (v) => JSON.parse(JSON.stringify(v));
const fail = (error) => ({ ok: false, error });
const canonical = (v) => Array.isArray(v) ? v.map(canonical) : v && typeof v === "object"
  ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canonical(v[k])])) : v;
const hash = (v) => crypto.createHash("sha256").update(JSON.stringify(canonical(v))).digest("hex");
const empty = (guildId) => ({ v: 1, guildId: Number(guildId), revision: 0, entries: [] });
const validCount = (n) => typeof n === "number" && Number.isSafeInteger(n) && n > 0;
function inventoryFingerprint(shared) {
  return hash(Object.fromEntries(["bag", "itemInstances", "depot", "lootPouch", "supplyStash", "rewardChest", "rewardChestBundles", "storePurchases"].map((k) => [k, shared[k]])));
}
function fingerprint(command) {
  return hash(Object.fromEntries(["action", "slug", "quantity", "instanceId", "entryId", "purchaseId", "expectedRevision", "expectedInventory"].map((k) => [k, command[k] === undefined ? null : command[k]])));
}
function reduce(current, inventory, characters, command, ctx) {
  if (!["deposit", "withdraw"].includes(command.action)) return fail("GUILD_VAULT_INVALID_REQUEST");
  if (!validCount(command.quantity)) return fail("GUILD_VAULT_INVALID_QUANTITY");
  if (command.action === "withdraw" && !Properties.manages(ctx.rank)) return fail("GUILD_VAULT_FORBIDDEN");
  if (!current || current.v !== 1 || current.guildId !== ctx.guildId || !Array.isArray(current.entries) || !Shared.isSharedInventory(inventory)) return fail("GUILD_VAULT_CORRUPT");
  if (!Number.isSafeInteger(command.expectedRevision) || command.expectedRevision !== current.revision) return fail("GUILD_VAULT_VERSION_CONFLICT");
  if (typeof command.expectedInventory !== "string" || command.expectedInventory !== inventoryFingerprint(inventory)) return fail("GUILD_VAULT_INVENTORY_CONFLICT");
  if (!ctx.rules || !ctx.rules.items || typeof ctx.rules.receive !== "function") return fail("GUILD_VAULT_UNAVAILABLE");
  const vault = copy(current), shared = Shared.normalizeSharedInventory(copy(inventory)), quantity = command.quantity;
  const equipped = new Set(), localIds = new Set(shared.itemInstances.map((i) => String(i.id)).concat(shared.depot.map(String)));
  const ownedIdentities = new Set(shared.itemInstances.map((i) => i.guildVaultIdentity).filter(Boolean));
  let actor;
  try {
    for (const row of characters) {
      if (Number(row.account_id) !== ctx.accountId) return fail("GUILD_VAULT_FORBIDDEN");
      const p = Shared.charDataOf(row);
      if (!p || typeof p !== "object") return fail("GUILD_VAULT_CORRUPT");
      for (const id of Shared.equippedIdsAndSlugs(p).ids) { equipped.add(String(id)); localIds.add(String(id)); }
      for (const inst of p.itemInstances || []) if (String(inst.loc || "").startsWith("equip:") && inst.guildVaultIdentity) ownedIdentities.add(inst.guildVaultIdentity);
      if (Number(row.id) === ctx.charId) actor = copy(p);
    }
  } catch (error) { return fail("GUILD_VAULT_CORRUPT"); }
  if (!actor) return fail("GUILD_VAULT_FORBIDDEN");
  let entry, identity = null, sourceInstanceId = null;
  /* Depósito de mobília: consome uma compra de STORE do depot da conta
   * (shared.storePurchases) e vira item guardado no armazém da Guild Hall.
   * Itens comuns não entram mais no cofre — apenas mobília é depositável. */
  if (command.action === "deposit" && command.purchaseId != null && command.purchaseId !== "") {
    if (quantity !== 1) return fail("GUILD_VAULT_INVALID_QUANTITY");
    const purchaseId = String(command.purchaseId);
    const index = shared.storePurchases.findIndex((p) => p && String(p.id) === purchaseId);
    const purchase = index >= 0 ? shared.storePurchases[index] : null;
    if (!purchase) return fail("GUILD_VAULT_ITEM_UNAVAILABLE");
    const hall = ctx.hall && copy(ctx.hall);
    if (!hall || !Array.isArray(hall.furniture) || Number(hall.guildId) !== ctx.guildId) return fail("GUILD_HALL_NOT_OWNED");
    const def = ((ctx.catalog && ctx.catalog.furniture) || []).find((d) => d.id === purchase.catalogId);
    if (!def || hall.furniture.length >= 2000) return fail("GUILD_HALL_ITEM_UNAVAILABLE");
    shared.storePurchases.splice(index, 1);
    const furnitureId = ctx.newIdentity;
    hall.furniture.push({ id: furnitureId, catalogId: def.id, status: "stored",
      purchasedAt: purchase.acquiredAt || ctx.now, purchasedBy: ctx.accountId, source: "store" });
    const epoch = Number(shared.guildVaultEpoch) || 0;
    if (!Number.isSafeInteger(epoch) || !Number.isSafeInteger(vault.revision + 1) ||
        !Number.isSafeInteger(epoch + 1) || !Number.isSafeInteger(Number(hall.revision) + 1)) return fail("GUILD_VAULT_CORRUPT");
    vault.revision++; shared.guildVaultEpoch = epoch + 1; hall.revision = Number(hall.revision || 0) + 1;
    const receipt = { revision: vault.revision, action: "deposit", slug: "furniture:" + def.id, quantity: 1,
      entryId: furnitureId, catalogId: def.id, furnitureId };
    const audit = Object.assign({}, receipt, { at: new Date(ctx.now).toISOString(), accountId: ctx.accountId,
      characterId: ctx.charId, characterName: characters.find((c) => Number(c.id) === ctx.charId).name,
      furnitureName: def.name, sourceInstanceId: null, instance: null });
    return { ok: true, vault, shared, hall, receipt, audit };
  }
  if (command.action === "deposit") return fail("GUILD_VAULT_FURNITURE_ONLY");
  {
    entry = vault.entries.find((e) => e.id === command.entryId);
    if (!entry || !validCount(entry.quantity) || quantity > entry.quantity || entry.instance && quantity !== 1) return fail("GUILD_VAULT_ITEM_UNAVAILABLE");
    if (!Object.prototype.hasOwnProperty.call(ctx.rules.items, entry.slug)) return fail("GUILD_VAULT_ITEM_UNAVAILABLE");
    if (!Number.isSafeInteger((Number(shared.bag[entry.slug]) || 0) + quantity)) return fail("GUILD_VAULT_INVALID_QUANTITY");
    let incoming = entry.instance && copy(entry.instance);
    if (incoming) {
      identity = ctx.identity && copy(ctx.identity);
      if (!identity || identity.uid !== entry.id || identity.guildId !== ctx.guildId || identity.accountId != null) return fail("GUILD_VAULT_CORRUPT");
      if (ownedIdentities.has(entry.id)) return fail("GUILD_VAULT_ID_COLLISION");
      const exported = (shared.guildVaultExports || []).find((e) => e.id === String(incoming.id));
      if (localIds.has(String(incoming.id)) || exported && exported.identity !== entry.id) incoming.id = "gvi-" + entry.id;
      if (localIds.has(String(incoming.id))) return fail("GUILD_VAULT_ID_COLLISION");
      const sequence = /^(?:ai|i)-([a-z0-9]+)$/.exec(String(incoming.id));
      if (sequence) {
        const value = parseInt(sequence[1], 36);
        if (Number.isSafeInteger(value) && value < Number.MAX_SAFE_INTEGER) shared.seq = Math.max(shared.seq, value);
        else incoming.id = "gvi-" + entry.id;
      }
      incoming.loc = "bag";
      identity.accountId = ctx.accountId; identity.guildId = null; identity.instanceId = String(incoming.id);
    }
    Shared.applySharedToPlayer(actor, shared);
    const received = ctx.rules.receive(actor, entry.slug, quantity, incoming);
    if (!received || !received.ok) return fail("GUILD_VAULT_CAPACITY");
    Shared.extractSharedFromPlayer(actor, shared);
    if (incoming) shared.guildVaultExports = (shared.guildVaultExports || []).filter((e) => e.id !== String(incoming.id));
    entry.quantity -= quantity;
    if (!entry.quantity) vault.entries = vault.entries.filter((e) => e.id !== entry.id);
  }
  const epoch = Number(shared.guildVaultEpoch) || 0;
  if (epoch < 0 || !Number.isSafeInteger(epoch) || !Number.isSafeInteger(current.revision + 1) || !Number.isSafeInteger(epoch + 1)) return fail("GUILD_VAULT_CORRUPT");
  vault.revision++; shared.guildVaultEpoch = epoch + 1;
  const receipt = { revision: vault.revision, action: command.action, slug: entry.slug, quantity,
    entryId: entry.id, identity: identity && identity.uid };
  const audit = Object.assign({}, receipt, { at: new Date(ctx.now).toISOString(), accountId: ctx.accountId,
    characterId: ctx.charId, characterName: characters.find((c) => Number(c.id) === ctx.charId).name,
    sourceInstanceId, instance: entry.instance ? copy(entry.instance) : null });
  return { ok: true, vault, shared, identity, receipt, audit };
}

module.exports = { empty, reduce, fingerprint, inventoryFingerprint };
