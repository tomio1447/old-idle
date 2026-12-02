"use strict";

const crypto = require("crypto");
const Catalog = require("./property_catalog");
const { footprint } = require("./properties");

function target(property, template, definitions, position, furnitureId) {
  if (!property || !template || !position || position.z !== template.floor) return null;
  const item = property.furniture.find((f) => f.id === furnitureId && f.status === "placed");
  const definition = item && definitions.find((d) => d.id === item.catalogId && d.kind === "dummy" && d.published === true);
  if (!definition || item.z !== template.floor || !footprint(item, definition).some((p) => Math.abs(p.x - position.x) + Math.abs(p.y - position.y) <= 1)) return null;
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
