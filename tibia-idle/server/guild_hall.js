"use strict";

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const Catalog = require("./property_catalog");
const Properties = require("./properties");

const MESSAGES = {
  GUILD_HALL_FORBIDDEN: "Sua conta não tem permissão para esta Guild Hall.",
  GUILD_HALL_INVALID_REQUEST: "Identificador da operação inválido.",
  GUILD_HALL_REQUEST_REUSED: "Este identificador já foi usado em outra operação.",
  GUILD_HALL_MAP_UNAVAILABLE: "O mapa da Guild Hall ainda não foi publicado e validado.",
  GUILD_HALL_RELEASE_PENDING: "Guild Halls em preparação. Nenhum TC será debitado antes da liberação do sistema.",
  GUILD_HALL_ALREADY_OWNED: "Sua guild já possui uma Guild Hall.",
  GUILD_HALL_NOT_OWNED: "Sua guild ainda não possui uma Guild Hall.",
  GUILD_HALL_COINS_LOW: "Tibia Coins insuficientes no Guild Bank.",
  GUILD_HALL_VERSION_CONFLICT: "A Guild Hall foi alterada por outro membro. Atualize antes de tentar novamente.",
  GUILD_HALL_ITEM_UNAVAILABLE: "Este móvel ainda não está disponível para compra.",
  GUILD_HALL_CATALOG_CONFLICT: "O catálogo ou preço mudou. Reabra o painel antes de comprar.",
  GUILD_HALL_INVALID_QUANTITY: "Quantidade inválida ou limite de móveis atingido.",
  GUILD_HALL_INVALID_LAYOUT: "Posição inválida ou acesso essencial bloqueado.",
  GUILD_HALL_UPGRADE_UNAVAILABLE: "Esta ampliação ainda não está disponível.",
  GUILD_HALL_ITEM_UNFOLDED: "Recolha o carpet antes de mover ou girar.",
  LEASE_REQUIRED: "Assuma o controle da conta antes de continuar.",
};
function errorResponse(error, code = 409) {
  return { code, body: { ok: false, error, msg: MESSAGES[error] || "Não foi possível alterar a Guild Hall." } };
}
function assetReady(template) {
  if (!Properties.templateReady(template)) return false;
  try {
    const file = fs.readFileSync(path.join(__dirname, "..", "game", "maps", template.otbm + ".otbm"));
    return crypto.createHash("sha256").update(file).digest("hex") === template.sha256;
  } catch (error) {
    if (error.code === "ENOENT") return false;
    throw error;
  }
}
async function authenticate(db, token, charId) {
  const account = await db.findAccountByToken(token);
  if (!account) return { error: { code: 401, body: { ok: false, msg: "Sessão inválida" } } };
  if (!Number.isSafeInteger(Number(charId)) || Number(charId) <= 0) return { error: errorResponse("GUILD_HALL_FORBIDDEN", 403) };
  const character = await db.findCharacter(Number(charId));
  if (!character || Number(character.account_id) !== Number(account.id)) return { error: errorResponse("GUILD_HALL_FORBIDDEN", 403) };
  const member = await db.guildMemberByAccount(account.id);
  if (!member) return { error: errorResponse("GUILD_HALL_FORBIDDEN", 403) };
  return { account, character, member };
}
async function state(db, token, charId) {
  const auth = await authenticate(db, token, charId);
  if (auth.error) return auth.error;
  const guild = await db.guildById(auth.member.guild_id);
  if (!guild) return errorResponse("GUILD_HALL_FORBIDDEN", 403);
  const hall = await db.guildHallGet(guild.id);
  const initial = Catalog.templates.find((t) => t.id === Catalog.initialTemplate);
  const mapReady = assetReady(initial);
  return { code: 200, body: { ok: true, guildId: Number(guild.id), guildName: guild.name,
    myRank: auth.member.rank, canManage: Properties.manages(auth.member.rank),
    coins: Math.max(0, Number(guild.coins) || 0), points: Math.max(0, Number(guild.points) || 0),
    hall: Properties.publicHall(hall), acquisitionCoins: Catalog.acquisitionCoins,
    available: Catalog.releaseReady && mapReady,
    unavailableReason: !mapReady ? MESSAGES.GUILD_HALL_MAP_UNAVAILABLE : MESSAGES.GUILD_HALL_RELEASE_PENDING,
    dummyBonus: Catalog.dummyBonus, dummyStoreBonus: Catalog.dummyStoreBonus, catalogVersion: Catalog.version,
    templates: Catalog.templates.map((t) => ({ id: t.id, name: t.name, stage: t.stage,
      version: t.version, published: t.published, price: t.price })),
    furniture: Catalog.furniture.filter(Properties.furnitureReady).map((d) => ({ id: d.id, name: d.name,
      price: d.price, count: d.count, width: d.width, height: d.height, rotations: d.rotations, kind: d.kind, sprite: d.sprite,
      category: d.category, placement: d.placement, blocking: d.blocking, spriteIds: d.spriteIds,
      unfoldsTo: d.unfoldsTo, unfoldedSprite: d.unfoldedSprite,
      anim: d.anim, unfoldedAnim: d.unfoldedAnim })),
  } };
}
async function mutate(db, body, lease) {
  const auth = await authenticate(db, body.token, body.char_id);
  if (auth.error) return auth.error;
  if (!Properties.manages(auth.member.rank)) return errorResponse("GUILD_HALL_FORBIDDEN", 403);
  if (typeof body.request_id !== "string" || !/^[a-zA-Z0-9_-]{16,80}$/.test(body.request_id)) return errorResponse("GUILD_HALL_INVALID_REQUEST", 400);
  if (!Catalog.releaseReady) return errorResponse("GUILD_HALL_RELEASE_PENDING");
  const current = await db.guildHallGet(auth.member.guild_id);
  const templateId = body.action === "acquire" ? Catalog.initialTemplate : body.action === "upgrade" ? body.template_id : current && current.templateId;
  if (!assetReady(Catalog.templates.find((t) => t.id === templateId))) return errorResponse("GUILD_HALL_MAP_UNAVAILABLE");
  const command = { action: body.action, requestId: body.request_id, templateId: body.template_id,
    catalogId: body.catalog_id, quantity: body.quantity, furnitureId: body.furniture_id,
    expectedPrice: body.expected_price, catalogVersion: body.catalog_version,
    expectedRevision: body.expected_revision, x: body.x, y: body.y, z: body.z, rotation: body.rotation };
  const result = await db.guildHallTransact(auth.member.guild_id, auth.account.id, auth.character.id, command, lease);
  if (!result.ok) return errorResponse(result.error, result.error === "LEASE_REQUIRED" ? 423 : result.error === "GUILD_HALL_FORBIDDEN" ? 403 : 409);
  return { code: 200, body: result };
}

module.exports = { state, mutate, assetReady };
