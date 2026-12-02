"use strict";

const assert = require("assert"), fs = require("fs"), path = require("path"), vm = require("vm"), crypto = require("crypto");
const OTBM = require("../game/js/otbm");
const Catalog = require("../server/property_catalog");
const Properties = require("../server/properties");
const { assetReady } = require("../server/guild_hall");
const game = path.join(__dirname, "../game"), box = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(game, "js/tileflags.js"), "utf8"), box);
const expected = [["gh_carlin_small", 33, 28, 14, 16, 71, null], ["gh_darashia_medium", 24, 22, 16, 11, 98, 1000], ["dh_yalahar_big", 32, 31, 15, 16, 215, 1500]];
assert.equal(Catalog.releaseReady, false);
for (let i = 0; i < expected.length; i++) {
  const [name, width, height, sx, sy, connected, expectedPrice] = expected[i], template = Catalog.templates[i];
  assert.equal(template.otbm, name); assert(Properties.templateReady(template)); assert(assetReady(template));
  const bytes = fs.readFileSync(path.join(game, "maps", name + ".otbm"));
  assert(bytes.equals(fs.readFileSync(path.join(game, "beta-maps/houses", name + ".otbm"))));
  assert.equal(crypto.createHash("sha256").update(bytes).digest("hex"), template.sha256);
  const m = OTBM.read(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), { z: 7 });
  const runtime = OTBM.huntMapFromOtbm(m, box.window.TILEFLAGS);
  assert.equal(m.z, 7); assert.equal(runtime.rows[0].length, width); assert.equal(runtime.rows.length, height);
  assert.equal(template.spawn.x, sx); assert.equal(template.spawn.y, sy); assert.equal(template.walkable.length, connected);
  assert.equal(template.spawn.x + template.origin.x, template.absoluteSpawn.x);
  assert.equal(template.spawn.y + template.origin.y, template.absoluteSpawn.y);
  for (const p of template.walkable) assert(!(runtime.leg[runtime.rows[p.y][p.x]] || {}).bloc);
  assert(Properties.validateLayout(template, [], Catalog.furniture));
  const wallDef = Catalog.furniture.find((d) => d.published && d.placement === "wall");
  const slot = template.wallSlots[0]; assert(slot);
  const wall = Object.assign({ id: "wall-test", status: "placed", catalogId: wallDef.id, rotation: wallDef.rotations[0] }, slot);
  assert(Properties.validateLayout(template, [wall], Catalog.furniture));
  assert(!Properties.validateLayout(template, [wall, Object.assign({}, wall, { id: "duplicate" })], Catalog.furniture));
  assert(!Properties.validateLayout(template, [Object.assign({}, wall, template.spawn)], Catalog.furniture));
  const ids = new Set(); for (const c of Object.values(m.cells)) { if (c.g) ids.add(c.g); (c.items || []).forEach((id) => ids.add(id)); }
  for (const id of ids) assert(fs.existsSync(path.join(game, "assets/tiles", id + ".png")), `${name}: missing ${id}`);
  assert.equal(template.price, expectedPrice);
}
const source = require("../game/data/guild-furniture.json");
assert.equal(source.version, 2); assert.equal(Catalog.version, 3); assert.equal(Catalog.dummyBonus, 0.02);
assert.equal(source.items.length, 369); assert.equal(new Set(source.items.map((d) => d.id)).size, 369);
for (const def of source.items) {
  assert.equal(def.price, def.kind === "dummy" ? 300 : 100); assert.equal(def.count, 1);
  assert(def.sourceItemId > 0); assert(def.componentIds.includes(def.sourceItemId));
  if (def.published) {
    assert(Properties.furnitureReady(def));
    for (const rotation of def.rotations) assert(fs.existsSync(path.join(game, "assets/furniture", `${def.id}-${rotation}.png`)));
  } else assert(def.unavailableReason);
}
for (const name of ["demon-exercise-dummy", "ferumbras-exercise-dummy", "monk-exercise-dummy"]) {
  const def = source.items.find((d) => d.id === name);
  assert(def.published && def.kind === "dummy"); assert.equal(def.price, 300);
}
assert(Object.isFrozen(Catalog.furniture)); assert(Object.isFrozen(Catalog.templates[0].spawn));
console.log("OK: three real Guild Hall maps: source hashes, floor, exact spawns, connected walkable areas, sprites, safe empty layouts and sourced 369-offer catalog.");
