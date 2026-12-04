"use strict";

const fs = require("fs"), path = require("path"), vm = require("vm"), crypto = require("crypto");
const assert = require("assert");
const OTBM = require("../game/js/otbm");
const Properties = require("../server/properties");
const game = path.join(__dirname, "..", "game");
const box = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(game, "js/tileflags.js"), "utf8"), box);
const specs = [
  { id: "guild-hall-small", name: "Carlin — Small", otbm: "gh_carlin_small", stage: 1, price: null, absoluteSpawn: { x: 1023, y: 1033, z: 7 },
    /* Faixa decorável da casa (coords absolutas RME) — fora dela o jogador
     * caminha mas não posiciona itens (jardim, lagoa, quintal). */
    houseRange: { x0: 1020, y0: 1024, x1: 1026, y1: 1034, z: 7 },
    /* Portas clicáveis (coords LOCAIS do mapa) — par fechada/aberta do
     * tiledata. O estado inicial vem do item presente na célula. */
    doors: [
      { x: 14, y: 18, z: 7, closedId: 9359, openId: 9360 }, // saída sul
      { x: 15, y: 10, z: 7, closedId: 9359, openId: 9360 }, // ante-sala -> sala
    ] },
  { id: "guild-hall-medium", name: "Darashia — Medium", otbm: "gh_darashia_medium", stage: 2, price: 1000, absoluteSpawn: { x: 1025, y: 1027, z: 7 },
    houseRange: { x0: 1015, y0: 1021, x1: 1026, y1: 1032, z: 7 },
    doors: [{ x: 18, y: 11, z: 7, closedId: 5514, openId: 5515 }] },
  { id: "guild-hall-large", name: "Yalahar — Large", otbm: "dh_yalahar_big", stage: 3, price: 1500, absoluteSpawn: { x: 1028, y: 1033, z: 7 },
    /* Sem houseRange: a decoração segue os tiles marcados como casa 3218
     * no RME (HOUSETILE) — resolve o formato irregular da mansão. */
    doors: [
      { x: 11, y: 21, z: 7, closedId: 1668, openId: 1670 }, // entrada oeste
      { x: 18, y: 17, z: 7, closedId: 5514, openId: 5515 }, // quarto superior
      { x: 24, y: 21, z: 7, closedId: 5514, openId: 5515 }, // quarto inferior
    ] },
];
const templates = specs.map((spec) => {
  const bytes = fs.readFileSync(path.join(game, "maps", spec.otbm + ".otbm"));
  const m = OTBM.read(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), { z: 7 });
  const bounds = m.sourceBounds;
  const doors = (spec.doors || []).map((d) => Object.assign({}, d));
  /* Mapa com portas no estado ABERTO: a BFS de walkable precisa enxergar
   * através das portas (senão o quintal nunca entra no conjunto e abrir a
   * porta em jogo não libera a passagem). O arquivo em disco mantém o
   * estado padrão do RME; o servidor remove as células fechadas em cells(). */
  const mOpen = Object.assign({}, m, { cells: {} });
  for (const [k, c] of Object.entries(m.cells)) {
    const door = doors.find((d) => k === `${d.x},${d.y}`);
    mOpen.cells[k] = door
      ? { g: c.g, h: c.h, items: (c.items || []).map((id) => id === door.closedId ? door.openId : id) }
      : c;
  }
  const runtime = OTBM.huntMapFromOtbm(mOpen, box.window.TILEFLAGS);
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
  /* Casa dona do hall = a que cobre o spawn (ou a maior com o spawn dentro
   * do bbox; mapas Canary marcam os tiles da casa com HOUSETILE/houseId). */
  const spawnLocal = m.cells[`${spawn.x - padX},${spawn.y - padY}`];
  let hallHouseId = spawnLocal && spawnLocal.h;
  if (!hallHouseId) {
    const groups = {};
    for (const c of Object.values(m.cells)) if (c.h) (groups[c.h] = groups[c.h] || []).push(c);
    const lx = spawn.x - padX, ly = spawn.y - padY;
    hallHouseId = Object.entries(groups).sort((a, b) => b[1].length - a[1].length)
      .map(([id, cells]) => {
        let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
        for (const c of cells) { x0 = Math.min(x0, c.x); x1 = Math.max(x1, c.x); y0 = Math.min(y0, c.y); y1 = Math.max(y1, c.y); }
        return { id: Number(id), inside: lx >= x0 && lx <= x1 && ly >= y0 && ly <= y1, n: cells.length };
      }).find((h) => h.inside)?.id || Number(Object.keys(groups).sort((a, b) => groups[b].length - groups[a].length)[0]) || 0;
  }
  const houseMask = new Set();
  for (const [k, c] of Object.entries(m.cells)) {
    if (!c.h || c.h !== hallHouseId) continue;
    const [lx, ly] = k.split(",").map(Number);
    houseMask.add(`${lx + padX},${ly + padY}`);
  }
  let houseRange = null;
  if (spec.houseRange) {
    const r = spec.houseRange;
    houseRange = { x0: r.x0 - bounds.minX + padX, y0: r.y0 - bounds.minY + padY,
      x1: r.x1 - bounds.minX + padX, y1: r.y1 - bounds.minY + padY, z: r.z };
  }
  const doorKeys = new Set(doors.map((d) => `${d.x + padX},${d.y + padY}`));
  const decorable = queue.filter((p) => {
    if (doorKeys.has(`${p.x},${p.y}`)) return false; // vão de porta nunca recebe decoração
    if (houseRange) return p.x >= houseRange.x0 && p.x <= houseRange.x1 && p.y >= houseRange.y0 && p.y <= houseRange.y1;
    return houseMask.size ? houseMask.has(`${p.x},${p.y}`) : true;
  });
  const templateDoors = doors.map((d) => {
    const cell = m.cells[`${d.x},${d.y}`] || { items: [] };
    assert(cell.items.includes(d.closedId) || cell.items.includes(d.openId),
      `${spec.otbm} door @${d.x},${d.y} sem o item esperado`);
    return { x: d.x + padX, y: d.y + padY, z: d.z, closedId: d.closedId, openId: d.openId,
      open: !cell.items.includes(d.closedId) };
  });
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
    spawn, exit: spawn, services: [spawn], walkable: queue, decorable, wallSlots,
    houseRange, doors: templateDoors });
  assert(Properties.templateReady(template), spec.otbm + " invalid template");
  console.log(`${spec.otbm}: ${template.width}x${template.height}, connected=${queue.length}, decorable=${decorable.length}, walls=${wallSlots.length}, doors=${templateDoors.length}, house=${hallHouseId}, spawn=${spawn.x},${spawn.y}`);
  return template;
});
fs.writeFileSync(path.join(game, "data/guild-halls.json"), JSON.stringify({ version: 2, templates }, null, 2) + "\n");
