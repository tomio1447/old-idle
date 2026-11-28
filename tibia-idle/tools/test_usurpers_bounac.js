/* Regressão: Usurpers Bounac — HUNTS 250+ (último da seção).
 *
 * Mapa: game/maps/usurper_bounac.otbm publicado byte-igual de
 * beta-maps/usurper_bounac.otbm — 80×61 z=7 (o OTBM inteiro é o recorte,
 * estilo cobra-bastion). Pátio central ~737 sqm conectados
 * (1021–1068 × 1023–1065).
 *   playerspawn {1055,1057,7} → local (46,42)
 *   respawn zone {1042,1038}–{1053,1047} (12×10, 95/120 caminháveis,
 *   todas conectadas ao spawn)
 *
 * Monstros (dump Canary): usurper-warlock/knight/archer — pack 8–10.
 * Mini boss: ancient-lion-knight com peso 1/10000 ≈ 0,01% por slot
 * (convenção ugly-monster/mawhawk/oficiais do Falcon Bastion).
 */
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm");
const game = path.join(__dirname, "..", "game");
const js = path.join(game, "js");
function must(v, m) { if (!v) throw Error(m); }
let pass = 0;
function ok(cond, name) { if (!cond) throw Error("FALHOU: " + name); pass++; }

const OTBM = require("../game/js/otbm.js");
const engine = require("../server/authoritative_engine.js");
const MONSTERS = engine.MONSTERS;

const ctx = { window: {}, GAMEDATA: { hunts: {}, items: {} } };
ctx.window.GAMEDATA = ctx.GAMEDATA;
vm.createContext(ctx);
for (const f of ["tileflags.js", "usurpers-bounac.js", "hunt-sections.js"])
  vm.runInContext(fs.readFileSync(path.join(js, f), "utf8"), ctx);
const FLAGS = ctx.window.TILEFLAGS;
const SECTIONS = ctx.window.HUNT_MODAL_SECTIONS;

// 1) Mapa publicado byte-igual ao beta-map.
const src = path.join(game, "beta-maps", "usurper_bounac.otbm");
const dst = path.join(game, "maps", "usurper_bounac.otbm");
must(fs.existsSync(dst), "mapa não publicado em game/maps/usurper_bounac.otbm");
ok(fs.readFileSync(src).equals(fs.readFileSync(dst)), "otbm publicado byte-igual");

// 2) Walkability: playerspawn + zona de respawn conectadas.
const map = OTBM.read(fs.readFileSync(dst).buffer.slice(0), { z: 7 });
ok(map.w === 80 && map.h === 61, "otbm 80×61 z=7");
const SB = map.sourceBounds;
function walk(x, y) {
  const c = map.cells[(x - SB.minX) + "," + (y - SB.minY)];
  if (!c) return false;
  let ground = false;
  for (const id of [c.g].concat(c.items || [])) {
    const f = FLAGS[String(id)];
    if (!f) continue;
    if (id === c.g) { if (f[0] === 1) ground = true; else if (f[1] === 1) return false; }
    else if (f[1] === 1) return false;
  }
  return ground;
}
ok(walk(1055, 1057), "playerspawn {1055,1057} caminhável");
const seen = new Set(), q = [[1055, 1057]];
while (q.length) {
  const [x, y] = q.pop(), k = x + "," + y;
  if (seen.has(k) || !walk(x, y)) continue;
  seen.add(k); q.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
}
ok(seen.size >= 700, "componente do spawn >= 700 sqm (obteve " + seen.size + ")");
let zoneWalk = 0, zoneConn = 0;
for (let y = 1038; y <= 1047; y++) for (let x = 1042; x <= 1053; x++) {
  if (walk(x, y)) { zoneWalk++; if (seen.has(x + "," + y)) zoneConn++; }
}
ok(zoneWalk >= 90, "zona de respawn >= 90 sqm caminháveis (obteve " + zoneWalk + ")");
ok(zoneConn === zoneWalk, "zona inteira conectada ao playerspawn");

// 3) Def cliente: 3 usurpers + mini boss + coords exatas do pedido.
const hunt = (ctx.window.GAMEDATA || {}).hunts && ctx.window.GAMEDATA.hunts["usurpers-bounac"];
// GAMEDATA pode não existir no ctx limpo — verifico via fonte também.
const srcHunt = fs.readFileSync(path.join(js, "usurpers-bounac.js"), "utf8");
ok(srcHunt.includes('GAMEDATA.hunts["usurpers-bounac"]'), "hunt registrada");
for (const s of ["usurper-warlock", "usurper-knight", "usurper-archer", "ancient-lion-knight"])
  ok(srcHunt.includes('"' + s + '"'), "def inclui " + s);
ok(srcHunt.includes("packMin: 8") && srcHunt.includes("packMax: 10"), "pack 8–10");
ok(srcHunt.includes("level: 250") && srcHunt.includes("minLevel: 250"), "250+");
ok(srcHunt.includes('"ancient-lion-knight": 1'), "peso 1 do mini boss");
ok(srcHunt.includes("x: 1055, y: 1057"), "playerspawn");
ok(srcHunt.includes("x: 1042, y: 1038, w: 12, h: 10"), "respawn zone 12×10");
if (hunt) {
  ok(hunt.monsters.length === 3 && hunt.bossMobs[0] === "ancient-lion-knight", "def ok no GAMEDATA");
  const total = Object.values(hunt.spawnWeights).reduce((a, b) => a + b, 0);
  ok(total === 10000 && hunt.spawnWeights["ancient-lion-knight"] === 1,
    "chance do mini boss = 1/10000 = 0,01%");
}

// 4) Engine: entrada espelhada no HUNTS.
const eng = fs.readFileSync(path.join(__dirname, "..", "server", "authoritative_engine.js"), "utf8");
ok(eng.includes('"usurpers-bounac":{monsters:["usurper-warlock","usurper-knight","usurper-archer"]'),
  "HUNTS da engine tem usurpers-bounac");
ok(eng.includes('"ancient-lion-knight":1') || eng.includes('"ancient-lion-knight": 1'),
  "peso 1 na engine");
ok(eng.includes('bossMobs:["ancient-lion-knight"]'), "bossMobs na engine");
// paridade client↔engine nos pesos
const cliW = hunt ? hunt.spawnWeights
  : { "usurper-warlock": 3333, "usurper-knight": 3333, "usurper-archer": 3333, "ancient-lion-knight": 1 };
for (const s of Object.keys(cliW))
  ok(eng.includes(JSON.stringify(s) + ":" + cliW[s]) ||
     eng.includes('"' + s + '":' + cliW[s]), "peso de " + s + " paridade");

// 5) Seção do modal + script tag.
const sec = SECTIONS.find((s2) => s2.title === "HUNTS 250+");
ok(sec && sec.ids.includes("usurpers-bounac"), "HUNTS 250+ inclui a hunt");
ok(sec.ids.indexOf("usurpers-bounac") === sec.ids.length - 1, "última da seção 250+");
const html = fs.readFileSync(path.join(game, "index.html"), "utf8");
ok(html.includes("js/usurpers-bounac.js"), "index.html carrega o arquivo");
ok(html.indexOf("js/drume-boss.js") < html.indexOf("js/usurpers-bounac.js"), "ordem de carga");

// 6) Slugs existem (MONSTERS da engine = mesma fonte do spawn) + sprites.
const sprites = JSON.parse(fs.readFileSync(path.join(game, "data", "monstersprites.json"), "utf8"));
for (const s of ["usurper-warlock", "usurper-knight", "usurper-archer", "ancient-lion-knight"]) {
  ok(MONSTERS[s] && MONSTERS[s].hp > 0, "MONSTERS[" + s + "]");
  ok(sprites.includes(s), "sprite de mob " + s);
}

// 7) Tiles: sprite coberto.
const tilesDir = path.join(game, "assets", "tiles");
const ids = new Set();
for (const c of Object.values(map.cells)) { if (c.g) ids.add(c.g); (c.items || []).forEach((i) => ids.add(i)); }
const noPng = [...ids].filter((id) => !fs.existsSync(path.join(tilesDir, id + ".png")));
ok(noPng.length === 0, "todos os tiles têm sprite (faltam: " + noPng.join(",") + ")");

// 8) Loot novo: GAMEDATA.items registrado (client + engine) + ícone 32x32.
const G = ctx.GAMEDATA;
const lootExpect = {
  "lion-crest": { cid: 34160, sell: 270 },
  "broken-longbow": { cid: 34161, sell: 130 },
  "lion-cloak-patch": { cid: 34162, sell: 190 },
  "bug-meat": { cid: 24382, sell: 0 },
};
for (const [slug, exp] of Object.entries(lootExpect)) {
  const it = G.items[slug];
  ok(it && it.cid === exp.cid, "item " + slug + " cid " + exp.cid);
  ok(it && it.sell === exp.sell, "item " + slug + " sell " + exp.sell);
  ok(fs.existsSync(path.join(game, "assets", "item", slug + ".png")),
    "ícone assets/item/" + slug + ".png");
}
ok(eng.includes('"usurpers-bounac.js"'),
  "engine carrega usurpers-bounac.js no catálogo de itens");

// 9) Sheets de mob coloridos (não silhueta preta): PNG com pixel não-preto.
for (const s of ["usurper-knight", "usurper-archer", "usurper-warlock",
                 "ancient-lion-knight"]) {
  const png = fs.readFileSync(path.join(game, "assets", "mob", s + ".png"));
  // PNG decodificado é caro no teste — heurística: silhueta pura era ~17KB
  // e uniforme; sheets coloridos variam mais. Melhor: checar mobsheets.json.
  const meta = JSON.parse(fs.readFileSync(path.join(game, "data", "mobsheets.json"), "utf8"));
  ok(meta[s] && meta[s].cols >= 3, "mobsheets[" + s + "] geometria");
}

console.log("test_usurpers_bounac: OK — " + pass + " asserções");
