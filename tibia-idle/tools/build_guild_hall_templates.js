"use strict";

const fs = require("fs"), path = require("path"), vm = require("vm"), crypto = require("crypto");
const assert = require("assert");
const OTBM = require("../game/js/otbm");
const Properties = require("../server/properties");
const game = path.join(__dirname, "..", "game");
const box = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(game, "js/tileflags.js"), "utf8"), box);
const specs = [
  { id: "guild-hall-small", name: "Carlin — Small", otbm: "gh_carlin_small", stage: 1, price: null, absoluteSpawn: { x: 1023, y: 1033, z: 7 } },
  { id: "guild-hall-medium", name: "Darashia — Medium", otbm: "gh_darashia_medium", stage: 2, price: 1000, absoluteSpawn: { x: 1025, y: 1027, z: 7 } },
  { id: "guild-hall-large", name: "Yalahar — Large", otbm: "dh_yalahar_big", stage: 3, price: 1500, absoluteSpawn: { x: 1028, y: 1033, z: 7 } },
];
const templates = specs.map((spec) => {
  const bytes = fs.readFileSync(path.join(game, "maps", spec.otbm + ".otbm"));
  assert(bytes.equals(fs.readFileSync(path.join(game, "beta-maps/houses", spec.otbm + ".otbm"))));
  const m = OTBM.read(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), { z: 7 });
  const runtime = OTBM.huntMapFromOtbm(m, box.window.TILEFLAGS), bounds = m.sourceBounds;
  const padX = Math.floor((runtime.rows[0].length - m.w) / 2), padY = Math.floor((runtime.rows.length - m.h) / 2);
  const spawn = { x: spec.absoluteSpawn.x - bounds.minX + padX, y: spec.absoluteSpawn.y - bounds.minY + padY, z: 7 };
  const free = (x, y) => !!runtime.rows[y] && !!runtime.rows[y][x] && !(runtime.leg[runtime.rows[y][x]] || {}).bloc;
  assert(free(spawn.x, spawn.y), spec.otbm + " spawn blocked");
  const queue = [spawn], reached = new Set([`${spawn.x},${spawn.y}`]);
  for (let i = 0; i < queue.length; i++) {
    const p = queue[i];
    for (const n of [{ x: p.x + 1, y: p.y, z: 7 }, { x: p.x - 1, y: p.y, z: 7 }, { x: p.x, y: p.y + 1, z: 7 }, { x: p.x, y: p.y - 1, z: 7 }]) {
      const k = `${n.x},${n.y}`;
      if (!free(n.x, n.y) || reached.has(k)) continue;
      reached.add(k); queue.push(n);
    }
  }
  const wallSlots = [], hooks = require("../game/data/guild-wall-hooks.json");
  for (const [k, cell] of Object.entries(m.cells)) {
    const [x, y] = k.split(",").map(Number);
    if (![cell.g, ...(cell.items || [])].some((id) => hooks[id])) continue;
    if ([[-1, 0], [1, 0], [0, -1], [0, 1]].some(([dx, dy]) => reached.has(`${x + padX + dx},${y + padY + dy}`)))
      wallSlots.push({ x: x + padX, y: y + padY, z: 7 });
  }
  const used = new Set();
  for (const cell of Object.values(m.cells)) { if (cell.g) used.add(cell.g); for (const id of cell.items || []) used.add(id); }
  for (const id of used) assert(fs.existsSync(path.join(game, "assets/tiles", `${id}.png`)), `missing tile ${id}`);
  const template = Object.assign({}, spec, { version: 1, published: true,
    sha256: crypto.createHash("sha256").update(bytes).digest("hex"), width: runtime.rows[0].length,
    height: runtime.rows.length, floor: 7, origin: { x: bounds.minX - padX, y: bounds.minY - padY },
    spawn, exit: spawn, services: [spawn], walkable: queue, decorable: queue, wallSlots });
  assert(Properties.templateReady(template), spec.otbm + " invalid template");
  console.log(`${spec.otbm}: ${template.width}x${template.height}, connected=${queue.length}, walls=${wallSlots.length}, spawn=${spawn.x},${spawn.y}`);
  return template;
});
fs.writeFileSync(path.join(game, "data/guild-halls.json"), JSON.stringify({ version: 2, templates }, null, 2) + "\n");
