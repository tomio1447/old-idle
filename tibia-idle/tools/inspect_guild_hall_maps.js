"use strict";

const fs = require("fs"), path = require("path"), vm = require("vm"), crypto = require("crypto");
const OTBM = require("../game/js/otbm");
const game = path.join(__dirname, "..", "game");
const sandbox = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(game, "js", "tileflags.js"), "utf8"), sandbox);
const maps = [
  { name: "gh_carlin_small", player: { x: 1023, y: 1033, z: 7 } },
  { name: "gh_darashia_medium", player: { x: 1025, y: 1027, z: 7 } },
  { name: "dh_yalahar_big", player: { x: 1028, y: 1033, z: 7 } },
];
for (const info of maps) {
  const bytes = fs.readFileSync(path.join(game, "beta-maps", "houses", info.name + ".otbm"));
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  const floors = [];
  for (let z = 0; z <= 15; z++) {
    try { const m = OTBM.read(buffer, { z }); if (m.z === z && Object.keys(m.cells).length) floors.push({ z, width: m.w, height: m.h, cells: Object.keys(m.cells).length }); }
    catch (error) { if (!/nenhum tile|nenhuma c.lula|vazio|andar/i.test(error.message)) throw error; }
  }
  const m = OTBM.read(buffer, { z: 7 }), runtime = OTBM.huntMapFromOtbm(m, sandbox.window.TILEFLAGS);
  const bounds = m.sourceBounds;
  const ox = bounds ? bounds.x == null ? bounds.minX : bounds.x : 0;
  const oy = bounds ? bounds.y == null ? bounds.minY : bounds.y : 0;
  const px = Math.floor((runtime.rows[0].length - m.w) / 2), py = Math.floor((runtime.rows.length - m.h) / 2);
  const spawn = { x: info.player.x - ox + px, y: info.player.y - oy + py };
  const walk = new Set();
  runtime.rows.forEach((row, y) => { for (let x = 0; x < row.length; x++) if (!(runtime.leg[row[x]] || {}).bloc) walk.add(`${x},${y}`); });
  const reached = new Set(), queue = [spawn];
  if (walk.has(`${spawn.x},${spawn.y}`)) reached.add(`${spawn.x},${spawn.y}`);
  for (let i = 0; i < queue.length && reached.size; i++) {
    const p = queue[i];
    for (const n of [{ x: p.x - 1, y: p.y }, { x: p.x + 1, y: p.y }, { x: p.x, y: p.y - 1 }, { x: p.x, y: p.y + 1 }]) {
      const k = `${n.x},${n.y}`; if (!walk.has(k) || reached.has(k)) continue;
      reached.add(k); queue.push(n);
    }
  }
  const ids = new Set(), serviceCandidates = [];
  for (const [k, cell] of Object.entries(m.cells)) {
    if (cell.g) ids.add(cell.g);
    for (const id of cell.items || []) { ids.add(id); if ([3502, 3497, 3498, 3500, 3501, 2589, 2590, 2591, 2592, 14404].includes(id)) serviceCandidates.push({ pos: k, id }); }
  }
  const missing = [...ids].filter((id) => !fs.existsSync(path.join(game, "assets", "tiles", id + ".png")));
  console.log(JSON.stringify({ name: info.name, sha256: crypto.createHash("sha256").update(bytes).digest("hex"),
    floors, bounds, spawn, runtime: { width: runtime.rows[0].length, height: runtime.rows.length }, walkable: walk.size,
    connectedToSpawn: reached.size, ids: ids.size, missingSprites: missing, serviceCandidates }, null, 2));
}
