"use strict";
const Catalog = require("./property_catalog"), Store = require("./guild_vault_store"), Rules = require("./guild_vault_inventory");
const MESSAGES = {
  GUILD_HALL_RELEASE_PENDING: "Guild Depot em preparação. Nenhum item será transferido antes da liberação.",
  GUILD_VAULT_FORBIDDEN: "Você não tem permissão para esta operação. Somente líderes e vices podem sacar.",
  GUILD_VAULT_VERSION_CONFLICT: "Outro membro alterou o cofre. Atualize e confira os itens antes de confirmar novamente.",
  GUILD_VAULT_INVENTORY_CONFLICT: "Seu inventário mudou. Atualize e confira os itens antes de confirmar novamente.",
  GUILD_VAULT_ITEM_UNAVAILABLE: "O item não está mais disponível nesta posição.",
  GUILD_VAULT_INSTANCE_REQUIRED: "Selecione a instância exata do equipamento.",
  GUILD_VAULT_INVALID_QUANTITY: "Informe uma quantidade inteira, positiva e válida.",
  GUILD_VAULT_REQUEST_REUSED: "Este identificador já foi usado em outra transferência.",
  GUILD_VAULT_CAPACITY: "Não foi possível receber o item. Verifique a capacidade e os espaços da mochila.",
  GUILD_VAULT_IN_COMBAT: "Saia do combate antes de usar o Guild Depot.",
  LEASE_REQUIRED: "Assuma o controle da conta antes de continuar.",
};
const error = (name, code = 409) => ({ code, body: { ok: false, error: name, msg: MESSAGES[name] || "Não foi possível concluir a operação do Guild Depot." } });
async function handle(db, body, lease, options) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return error("GUILD_VAULT_INVALID_REQUEST", 400);
  const command = { action: body.action, requestId: body.request_id, slug: body.slug, quantity: body.quantity,
    instanceId: body.instance_id, entryId: body.entry_id, expectedRevision: body.expected_revision,
    expectedInventory: body.expected_inventory, before: body.before_revision };
  if (!Store.validRequest(command) || command.before !== undefined && (!Number.isSafeInteger(command.before) || command.before <= 0)) return error("GUILD_VAULT_INVALID_REQUEST", 400);
  const mutation = Store.mutation(command);
  if (mutation && (!Number.isSafeInteger(command.quantity) || command.quantity <= 0)) return error("GUILD_VAULT_INVALID_QUANTITY", 400);
  if (mutation && (!Number.isSafeInteger(command.expectedRevision) || command.expectedRevision < 0 ||
      typeof command.expectedInventory !== "string" || !/^[a-f0-9]{64}$/.test(command.expectedInventory) ||
      [command.slug, command.instanceId, command.entryId].some((v) => v !== undefined && (typeof v !== "string" || v.length > 160)))) return error("GUILD_VAULT_INVALID_REQUEST", 400);
  return options.live.access(db, body, lease, async (scope) => {
    if (mutation && !Catalog.releaseReady) return error("GUILD_HALL_RELEASE_PENDING");
    const result = await db.guildVaultTransact(scope.guildId, scope.accountId, scope.characterId, command, lease, Rules);
    if (!result.ok) return error(result.error, result.error === "LEASE_REQUIRED" ? 423 : result.error === "GUILD_VAULT_FORBIDDEN" ? 403 : 409);
    const rows = result.characters;
    if (mutation && options.publish) {
      const notification = { guildId: scope.guildId, revision: result.vault.revision };
      const changed = rows.map((r) => ({ id: Number(r.id), saveVersion: Number(r.save_version), source: "guild-vault" }));
      for (const payload of changed) await options.publish(scope.accountId, "character", payload);
      const members = await db.guildMembers(scope.guildId);
      for (const id of new Set(members.map((m) => Number(m.account_id)))) await options.publish(id, "guild-hall-vault", notification);
    }
    if (options.formatCharacters) result.characters = await options.formatCharacters(rows, scope);
    return { code: 200, body: Object.assign(result, { accountId: scope.accountId, guildId: scope.guildId,
      canWithdraw: scope.canManage, available: !!Catalog.releaseReady }) };
  });
}
module.exports = { handle, error };
