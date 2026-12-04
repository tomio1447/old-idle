"use strict";

const crypto = require("crypto");
const Catalog = require("./property_catalog");
const clone = (value) => JSON.parse(JSON.stringify(value));
const integer = (value, min, max) => Number.isSafeInteger(value) && value >= min && value <= max;
const key = (p) => `${p.x},${p.y}`;
const fail = (error) => ({ ok: false, error });
const manages = (rank) => rank === "leader" || rank === "vice";

function validPoint(p, template) {
  return !!p && integer(p.x, 0, template.width - 1) && integer(p.y, 0, template.height - 1) && p.z === template.floor;
}
function templateReady(template) {
  if (!template || template.published !== true || !integer(template.version, 1, 1000000) ||
      !integer(template.stage, 1, 100) || !integer(template.width, 1, 256) || !integer(template.height, 1, 256) ||
      !integer(template.floor, 0, 15) || !/^[a-z0-9_-]+$/.test(template.otbm || "") ||
      !/^[a-f0-9]{64}$/.test(template.sha256 || "") || !Array.isArray(template.walkable) ||
      !Array.isArray(template.decorable) || !Array.isArray(template.services) || !template.services.length) return false;
  const walkable = new Set();
  for (const p of template.walkable) {
    if (!validPoint(p, template) || walkable.has(key(p))) return false;
    walkable.add(key(p));
  }
  if (!validPoint(template.spawn, template) || !validPoint(template.exit, template) ||
      !walkable.has(key(template.spawn)) || !walkable.has(key(template.exit))) return false;
  if (template.decorable.some((p) => !validPoint(p, template) || !walkable.has(key(p)))) return false;
  if (template.services.some((p) => !validPoint(p, template) || !walkable.has(key(p)))) return false;
  return accessible(template, [], []);
}
function furnitureReady(def) {
  return !!def && def.published === true && integer(def.price, 1, 1000000) &&
    integer(def.width, 1, 8) && integer(def.height, 1, 8) &&
    Array.isArray(def.rotations) && def.rotations.length > 0 &&
    def.rotations.every((r) => [0, 90, 180, 270].includes(r)) && typeof def.blocking === "boolean" &&
    ["decoration", "dummy", "shrine", "imbue"].includes(def.kind) && /^[a-z0-9_-]+$/.test(def.id || "");
}
function footprint(item, def) {
  const rotated = item.rotation === 90 || item.rotation === 270;
  const width = rotated ? def.height : def.width, height = rotated ? def.width : def.height;
  const cells = [];
  for (let y = item.y; y < item.y + height; y++)
    for (let x = item.x; x < item.x + width; x++) cells.push({ x, y, z: item.z });
  return cells;
}
/* Ordem de preferência das adjacentes do spawn: sul primeiro (sentido de
 * quem entra pela porta), depois norte/oeste/leste. */
const SPAWN_NEIGHBORS = [{ x: 0, y: 1 }, { x: 0, y: -1 }, { x: -1, y: 0 }, { x: 1, y: 0 }];
function neighbors(p) {
  return SPAWN_NEIGHBORS.map((d) => ({ x: p.x + d.x, y: p.y + d.y, z: p.z }));
}
/* Ponto de nascimento: o próprio spawn quando livre, senão a primeira
 * adjacente caminhável — a célula da entrada pode ser mobiliada. */
function pickEntry(template, freeKeys) {
  const s = template.spawn;
  if (freeKeys.has(key(s))) return s;
  for (const n of neighbors(s)) if (freeKeys.has(key(n))) return n;
  return null;
}
function accessible(template, blockedCells, dummies) {
  const blocked = new Set(blockedCells.map(key));
  const walkable = new Set(template.walkable.map(key));
  const free = new Set([...walkable].filter((k) => !blocked.has(k)));
  const start = pickEntry(template, free);
  if (!start) return false;
  const reached = new Set([key(start)]), queue = [start];
  for (let i = 0; i < queue.length; i++) {
    const p = queue[i];
    for (const n of neighbors(p)) {
      const k = key(n);
      if (!free.has(k) || reached.has(k)) continue;
      reached.add(k); queue.push(n);
    }
  }
  /* Saída/serviços podem estar mobiliados — contam como alcançados quando a
   * célula é livre OU tem um vizinho alcançável (uso por alcance). */
  const usable = (p) => reached.has(key(p)) || neighbors(p).some((n) => reached.has(key(n)));
  if (![template.exit, ...template.services].every(usable)) return false;
  return dummies.every((cells) => cells.some((p) =>
    neighbors(p).some((n) => reached.has(key(n)))));
}
function validateLayout(template, items, definitions) {
  const decorable = new Set(template.decorable.map(key));
  const wallSlots = new Set((template.wallSlots || []).map(key));
  /* Spawn/saída/serviços deixaram de ser protegidos — a casa pode ser
   * mobiliada inteira; o acesso essencial passa a valer pela entrada
   * adjacente (pickEntry) e pelo uso a partir de célula vizinha. */
  const occupied = new Set(), blocked = [], dummies = [];
  for (const item of items) {
    if (item.status !== "placed") continue;
    const def = definitions.find((d) => d.id === item.catalogId);
    if (!furnitureReady(def) || !validPoint(item, template) || !def.rotations.includes(item.rotation)) return false;
    /* Carpet aberto é cobertura de piso (GroundBorder): não ocupa a célula —
     * outros móveis podem ser posicionados por cima dele. */
    if (item.unfolded && def.unfoldsTo) continue;
    const cells = footprint(item, def);
    for (const p of cells) {
      const k = key(p);
      const wall = def.placement === "wall", layerKey = (wall ? "wall:" : "floor:") + k;
      if (!(wall ? wallSlots : decorable).has(k) || occupied.has(layerKey)) return false;
      occupied.add(layerKey);
    }
    if (def.blocking && def.placement !== "wall") blocked.push(...cells);
    if (def.kind === "dummy") dummies.push(cells);
  }
  return accessible(template, blocked, dummies);
}
function fingerprint(command) {
  return crypto.createHash("sha256").update(JSON.stringify([
    command.action, command.templateId, command.catalogId, command.quantity, command.furnitureId,
    command.x, command.y, command.z, command.rotation, command.expectedRevision, command.expectedPrice, command.catalogVersion,
  ])).digest("hex");
}
function publicHall(hall) {
  if (!hall) return null;
  return { ownerType: "guild", guildId: hall.guildId, templateId: hall.templateId,
    templateVersion: hall.templateVersion, stage: hall.stage, revision: hall.revision,
    furniture: clone(hall.furniture), createdAt: hall.createdAt };
}
function reduce(guild, member, hall, command, catalog = Catalog, now = Date.now()) {
  if (!member || member.guild_id !== guild.id || !manages(member.rank)) return fail("GUILD_HALL_FORBIDDEN");
  if (!command || typeof command.requestId !== "string" || !/^[a-zA-Z0-9_-]{16,80}$/.test(command.requestId)) return fail("GUILD_HALL_INVALID_REQUEST");
  const coins = Number(guild.coins), points = Number(guild.points || 0);
  if (!integer(coins, 0, Number.MAX_SAFE_INTEGER) || !integer(points, 0, Number.MAX_SAFE_INTEGER)) return fail("GUILD_HALL_INVALID_BALANCE");
  let next = hall ? clone(hall) : null, cost = 0, gained = 0, detail = "";
  if (command.action === "acquire") {
    if (hall) return fail("GUILD_HALL_ALREADY_OWNED");
    const template = catalog.templates.find((t) => t.id === catalog.initialTemplate);
    if (!templateReady(template)) return fail("GUILD_HALL_MAP_UNAVAILABLE");
    cost = Catalog.acquisitionCoins;
    next = { guildId: guild.id, templateId: template.id, templateVersion: template.version,
      stage: template.stage, revision: 1, furniture: [], createdAt: now };
    detail = "Aquisição de Guild Hall";
  } else {
    if (!next) return fail("GUILD_HALL_NOT_OWNED");
    const template = catalog.templates.find((t) => t.id === next.templateId && t.version === next.templateVersion);
    if (!templateReady(template)) return fail("GUILD_HALL_MAP_UNAVAILABLE");
    if (command.expectedRevision !== next.revision) return fail("GUILD_HALL_VERSION_CONFLICT");
    if (command.action === "buy") {
      const def = catalog.furniture.find((d) => d.id === command.catalogId);
      if (!furnitureReady(def)) return fail("GUILD_HALL_ITEM_UNAVAILABLE");
      if (command.expectedPrice !== def.price || command.catalogVersion !== (catalog.version || 1)) return fail("GUILD_HALL_CATALOG_CONFLICT");
      /* def.count = unidades por pacote (carpets: 5 por 100 TC) — quantity
       * conta PACOTES, o hall recebe quantity×count móveis. */
      const pack = Math.max(1, Math.floor(Number(def.count) || 1));
      const units = command.quantity * pack;
      if (!integer(command.quantity, 1, 100) || units > 500 || next.furniture.length + units > 2000) return fail("GUILD_HALL_INVALID_QUANTITY");
      cost = def.price * command.quantity; gained = units;
      for (let i = 0; i < units; i++) next.furniture.push({ id: crypto.randomUUID(), catalogId: def.id,
        status: "stored", purchasedAt: now, purchasedBy: member.account_id });
      detail = `Guild Store: ${units} x ${def.id}`;
    } else if (["place", "move", "rotate", "store", "unfold", "fold"].includes(command.action)) {
      const item = next.furniture.find((f) => f.id === command.furnitureId);
      if (!item) return fail("GUILD_HALL_FURNITURE_NOT_FOUND");
      if (command.action === "store") {
        item.status = "stored";
        for (const k of ["x", "y", "z", "rotation", "unfolded"]) delete item[k];
      } else if (command.action === "unfold" || command.action === "fold") {
        /* Carpet: abrir vira cobertura de piso (NotMoveable no cliente
         * Tibia — precisa recolher antes de mover ou guardar posição). */
        const def = catalog.furniture.find((d) => d.id === item.catalogId);
        if (item.status !== "placed" || !def || !def.unfoldsTo) return fail("GUILD_HALL_ITEM_UNAVAILABLE");
        if (command.action === "unfold" ? item.unfolded : !item.unfolded) return fail("GUILD_HALL_INVALID_LAYOUT");
        if (command.action === "unfold") item.unfolded = true; else delete item.unfolded;
        /* Recolher devolve a ocupação: rejeita se houver móvel sobre o carpet. */
        if (!validateLayout(template, next.furniture, catalog.furniture)) return fail("GUILD_HALL_INVALID_LAYOUT");
      } else {
        if (command.action !== "place" && item.status !== "placed") return fail("GUILD_HALL_NOT_PLACED");
        if (item.unfolded) return fail("GUILD_HALL_ITEM_UNFOLDED");
        Object.assign(item, { status: "placed", x: command.x, y: command.y, z: command.z, rotation: command.rotation });
        if (!validateLayout(template, next.furniture, catalog.furniture)) return fail("GUILD_HALL_INVALID_LAYOUT");
      }
      detail = `Guild Hall: ${command.action} ${item.catalogId}`;
    } else if (command.action === "upgrade") {
      const target = catalog.templates.find((t) => t.id === command.templateId);
      if (!templateReady(target) || target.stage !== next.stage + 1 || !integer(target.price, 1, 1000000)) return fail("GUILD_HALL_UPGRADE_UNAVAILABLE");
      if (command.expectedPrice !== target.price || command.catalogVersion !== (catalog.version || 1)) return fail("GUILD_HALL_CATALOG_CONFLICT");
      cost = target.price;
      const retained = [];
      for (const item of next.furniture) {
        if (item.status === "placed" && !validateLayout(target, [...retained, item], catalog.furniture)) {
          item.status = "stored";
          for (const k of ["x", "y", "z", "rotation"]) delete item[k];
        }
        retained.push(item);
      }
      Object.assign(next, { templateId: target.id, templateVersion: target.version, stage: target.stage });
      detail = `Ampliação de Guild Hall: ${target.id}`;
    } else return fail("GUILD_HALL_INVALID_ACTION");
    next.revision++;
  }
  if (coins < cost) return fail("GUILD_HALL_COINS_LOW");
  if (!integer(points + gained, 0, 4294967295)) return fail("GUILD_HALL_POINTS_LIMIT");
  return { ok: true, hall: next, coins: coins - cost, points: points + gained,
    cost, gained, detail, fingerprint: fingerprint(command) };
}

module.exports = { templateReady, furnitureReady, footprint, validateLayout, fingerprint, publicHall, reduce, manages, pickEntry };
