/* Importa os spawn areas pintados no RME (canary-map-editor) para dentro do
 * SPAWN_AREAS da Inquisition.
 *
 * Fonte: game/beta-maps/quests/inquisition_quest-monster.xml — arquivo que o
 * RME grava ao lado do OTBM. Cada nó <monster centerx centery centerz radius/>
 * = uma área quadrada de lado radius*2+1 (radius 1 = 3×3). Nós filhos com
 * `name` são monstros fixos posicionados — aqui só usamos as áreas.
 *
 * Uso:
 *   node tools/import_inquisition_spawns.js [--dry] [--count N]
 *     [--xml <arquivo>] [--map <otbm>] [--prefix cc]
 *     [--pool crystals-cave] [--entry ax,ay] [--respawn ms]
 *
 * Reescreve o bloco entre /* RME-SPAWN:BEGIN *\/ e /* RME-SPAWN:END *\/ de
 * server/inquisition.js — fora dos markers nada muda. Depois basta reiniciar
 * o servidor: o ensure reconcilia as áreas na instância viva.
 *
 * Flags:
 *   --count N      mobs simultâneos por área (slots de respawn; default 2)
 *   --pool NAME    preset de pool ponderada (default crystals-cave)
 *   --entry ax,ay  ponto absoluto p/ checar conectividade (default 1041,1106)
 *   --dry          só relatório, não escreve
 */
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm");
const root = path.join(__dirname, "..");
const game = path.join(root, "game");

const ARGS = {};
for (let i = 2; i < process.argv.length; i++) {
  const a = process.argv[i];
  if (a === "--dry") { ARGS.dry = true; continue; }
  if (a.startsWith("--")) ARGS[a.slice(2)] = process.argv[++i];
}

const XML_FILE = path.resolve(root, ARGS.xml ||
  "game/beta-maps/quests/inquisition_quest-monster.xml");
const OTBM_FILE = path.resolve(root, ARGS.map || "game/maps/inquisition_quest.otbm");
const INQ_FILE = path.join(root, "server", "inquisition.js");
const PREFIX = ARGS.prefix || "cc";
const COUNT = Math.max(1, Math.min(9, Number(ARGS.count) || 2));
const RESPAWN_MS = Math.max(1000, Number(ARGS.respawn) || 45000);
const [ENTRY_AX, ENTRY_AY] = String(ARGS.entry || "1041,1106").split(",").map(Number);

/* Pools ponderadas por área da quest (mesmo molde das entradas manuais:
 * comuns w3-4, raro w1). Adicionar presets aqui para os próximos paths. */
const POOLS = {
  "crystals-cave": [
    { slug: "crystal-spider", w: 4 },
    { slug: "spectre", w: 4 },
    { slug: "ice-golem", w: 3 },
    { slug: "hand-of-cursed-fate", w: 1 },
  ],
};
const POOL = POOLS[ARGS.pool || "crystals-cave"];
if (!POOL) {
  console.error("pool desconhecida:", ARGS.pool, "— presets:", Object.keys(POOLS));
  process.exit(1);
}

/* ---------- mapa: bounds + caminháveis/conectividade ---------- */
const OTBM = require(path.join(game, "js", "otbm.js"));
const ctx = { console, Math, Date, Map, Set };
ctx.window = ctx;
vm.createContext(ctx);
vm.runInContext("var TILEFLAGS={};", ctx);
vm.runInContext(fs.readFileSync(path.join(game, "js", "tileflags.js"), "utf8"), ctx);
const parsed = OTBM.read(fs.readFileSync(OTBM_FILE), { z: 7 });
const map = OTBM.huntMapFromOtbm(parsed, ctx.TILEFLAGS);
const W = map.rows[0].length, H = map.rows.length;
const OX = parsed.sourceBounds.minX, OY = parsed.sourceBounds.minY;
const walk = (x, y) => {
  const l = map.leg[map.rows[y][x]];
  return !!l && !l.bloc && !(map.footprintBlocked && map.footprintBlocked[x + ":" + y]);
};
/* Componente do ponto de entrada (áreas fora dele não são alcançáveis). */
const entryLocal = { x: ENTRY_AX - OX, y: ENTRY_AY - OY };
const comp = new Set();
if (walk(entryLocal.x, entryLocal.y)) {
  const q = [entryLocal];
  comp.add(entryLocal.x + ":" + entryLocal.y);
  while (q.length) {
    const c = q.shift();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = c.x + dx, y = c.y + dy, k = x + ":" + y;
      if (x < 0 || y < 0 || x >= W || y >= H || comp.has(k) || !walk(x, y)) continue;
      comp.add(k); q.push({ x, y });
    }
  }
} else console.warn("AVISO: entrada " + ENTRY_AX + "," + ENTRY_AY + " não é caminhável");

/* ---------- parse do spawn.xml (RME) ---------- */
const xml = fs.readFileSync(XML_FILE, "utf8");
const spawns = [];
for (const m of xml.matchAll(/<monster\b([^>]*?)\/?>/g)) {
  const attrs = {};
  for (const am of m[1].matchAll(/(\w+)="([^"]*)"/g)) attrs[am[1]] = am[2];
  if (!("centerx" in attrs)) continue; // nó filho = monstro fixo, ignora
  spawns.push({
    cx: Number(attrs.centerx), cy: Number(attrs.centery),
    cz: Number(attrs.centerz), r: Number(attrs.radius) || 0,
  });
}
spawns.sort((a, b) => a.cy - b.cy || a.cx - b.cx);
if (!spawns.length) {
  console.error("nenhum spawn area em", XML_FILE);
  process.exit(1);
}

/* ---------- conversão abs → local + validação ---------- */
const areas = [];
let bad = 0;
for (const s of spawns) {
  const abs = s.cx + "," + s.cy + "," + s.cz;
  if (s.cz !== 7) { console.warn("SKIP " + abs + ": z≠7"); bad++; continue; }
  if (s.r < 1) { console.warn("SKIP " + abs + ": radius<1"); bad++; continue; }
  const rect = {
    x1: s.cx - s.r - OX, y1: s.cy - s.r - OY,
    x2: s.cx + s.r - OX, y2: s.cy + s.r - OY,
  };
  let free = 0, conn = 0;
  for (let y = rect.y1; y <= rect.y2; y++) for (let x = rect.x1; x <= rect.x2; x++) {
    if (x < 0 || y < 0 || x >= W || y >= H) continue;
    if (walk(x, y)) { free++; if (comp.has(x + ":" + y)) conn++; }
  }
  const side = s.r * 2 + 1;
  if (!free) { console.warn("SKIP " + abs + ": 0/" + (side * side) + " caminháveis"); bad++; continue; }
  if (!conn) console.warn("AVISO " + abs + ": área fora do componente da entrada (mobs inalcançáveis)");
  else if (conn < free) console.warn("AVISO " + abs + ": só " + conn + "/" + free + " conectadas");
  if (free < COUNT) console.warn("AVISO " + abs + ": " + free + " livres < count " + COUNT);
  areas.push({ abs, rect, free, conn, side });
}

console.log("\n=== " + areas.length + " spawn areas (" + XML_FILE + ") ===");
console.log("origem OTBM: " + OX + "," + OY + " | grid " + W + "×" + H +
  " | componente da entrada: " + comp.size + " cells");
for (let i = 0; i < areas.length; i++) {
  const a = areas[i], r = a.rect;
  console.log(PREFIX + "-" + (i + 1) + "  abs(" + a.abs + ")  " + a.side + "×" + a.side +
    " → local " + r.x1 + "," + r.y1 + "-" + r.x2 + "," + r.y2 +
    "  livres=" + a.free + " conectadas=" + a.conn);
}
if (bad) console.log(bad + " áreas descartadas (ver avisos)");
console.log("total: " + areas.length + " áreas × " + COUNT + " = " + (areas.length * COUNT) +
  " mobs simultâneos (pool: " + POOL.map((e) => e.slug + "×" + e.w).join(", ") + ")");
if (ARGS.dry) { console.log("--dry: nada escrito"); process.exit(0); }

/* ---------- reescreve o bloco marcado em server/inquisition.js ---------- */
const src = fs.readFileSync(INQ_FILE, "utf8");
const BEGIN = "/* RME-SPAWN:BEGIN */", END = "/* RME-SPAWN:END */";
const i = src.indexOf(BEGIN), j = src.indexOf(END);
if (i < 0 || j < 0 || j < i) { console.error("markers RME-SPAWN ausentes em", INQ_FILE); process.exit(1); }
const gen = "SPAWN_AREAS.push(\n" + areas.map((a, k) => {
  const r = a.rect;
  return "  {id:\"" + PREFIX + "-" + (k + 1) + "\",rect:{x1:" + r.x1 + ",y1:" + r.y1 +
    ",x2:" + r.x2 + ",y2:" + r.y2 + "},count:" + COUNT + ",respawnMs:" + RESPAWN_MS +
    ", /* abs " + a.abs + " */\n    pool:[" +
    POOL.map((e) => "{slug:\"" + e.slug + "\",w:" + e.w + "}").join(",") + "]}";
}).join(",\n") + "\n);";
fs.writeFileSync(INQ_FILE, src.slice(0, i + BEGIN.length) + "\n" + gen + "\n" + src.slice(j));
console.log("escrito:", INQ_FILE, "(" + areas.length + " áreas no bloco RME-SPAWN)");
console.log("→ reinicie o servidor: o ensure reconcilia a instância viva.");
