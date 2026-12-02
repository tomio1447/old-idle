"use strict";

const crypto = require("crypto");
const Catalog = require("./property_catalog");
const { footprint } = require("./properties");

/* Alcance do dummy: até 7 SQM (Chebyshev, como o Tibia conta) com linha
 * de visão livre — paredes (células fora de template.walkable) bloqueiam. */
const TRAIN_RANGE = 7;
const cellKey = (p) => `${p.x},${p.y}`;
function sightline(walk, free, from, to) {
  let x = from.x, y = from.y;
  const dx = Math.abs(to.x - x), dy = Math.abs(to.y - y), sx = x < to.x ? 1 : -1, sy = y < to.y ? 1 : -1;
  let err = dx - dy;
  while (x !== to.x || y !== to.y) {
    const e2 = 2 * err, ox = x, oy = y;
    if (e2 > -dy) { err -= dy; x += sx; }
    if (e2 < dx) { err += dx; y += sy; }
    const blocked = (p) => !free.has(cellKey(p)) && !walk.has(cellKey(p));
    if (x !== ox && y !== oy && blocked({ x: ox + sx, y: oy }) && blocked({ x: ox, y: oy + sy })) return false;
    if (blocked({ x, y })) return false;
  }
  return true;
}
function trainReachable(template, position, cells) {
  const free = new Set(cells.map(cellKey));
  const walk = Array.isArray(template.walkable) ? new Set(template.walkable.map(cellKey)) : null;
  return cells.some((p) => Math.max(Math.abs(p.x - position.x), Math.abs(p.y - position.y)) <= TRAIN_RANGE &&
    (!walk || sightline(walk, free, position, p)));
}
function target(property, template, definitions, position, furnitureId) {
  if (!property || !template || !position || position.z !== template.floor) return null;
  const item = property.furniture.find((f) => f.id === furnitureId && f.status === "placed");
  const definition = item && definitions.find((d) => d.id === item.catalogId && d.kind === "dummy" && d.published === true);
  if (!definition || item.z !== template.floor || !trainReachable(template, position, footprint(item, definition))) return null;
  const ownerType = property.ownerType || "guild", ownerId = Number(ownerType === "guild" ? property.guildId : property.houseId);
  if (!["guild", "house"].includes(ownerType) || !Number.isSafeInteger(ownerId) || ownerId <= 0) return null;
  return { ownerType, ownerId, revision: property.revision, furnitureId: item.id, stamp: JSON.stringify([ownerType, ownerId, property.revision,
    template.id, template.version, item.id, item.catalogId, item.x, item.y, item.z, item.rotation]) };
}
function acquiredDummyBonus(property, definitions, perDummy) {
  const ids = new Set(definitions.filter((d) => d.kind === "dummy" && d.published === true).map((d) => d.id));
  const count = property.furniture.filter((item) => ids.has(item.catalogId)).length;
  return { count, bonus: Math.max(0, count * (Number(perDummy) || 0)) };
}
/* Treinar num dummy da store dá flatBonus fixo + perDummy por dummy
 * adquirido (guardado ou posicionado). */
function begin(property, template, definitions, position, furnitureId, now,
  perDummy = Catalog.dummyBonus, flatBonus = Catalog.dummyStoreBonus) {
  const resolved = target(property, template, definitions, position, furnitureId);
  if (!resolved) return null;
  const acquired = acquiredDummyBonus(property, definitions, perDummy);
  return Object.assign({ kind: "property-dummy", id: crypto.randomUUID(), since: now,
    dummyCount: acquired.count, bonus: acquired.count ? Math.max(0, Number(flatBonus) || 0) + acquired.bonus : 0 }, resolved);
}
function valid(context, property, template, definitions, position) {
  if (!context || context.kind !== "property-dummy") return false;
  const resolved = target(property, template, definitions, position, context.furnitureId);
  return !!resolved && resolved.stamp === context.stamp;
}

module.exports = { begin, valid, acquiredDummyBonus };
