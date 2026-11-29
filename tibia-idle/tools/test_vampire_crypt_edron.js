/* Regressão: Vampire Crypt Edron — HUNTS 100–250 (150+, último da seção).
 *
 * Mapa: game/maps/vampire_crypt_edron.otbm publicado byte-igual de
 * beta-maps/"vampires crypt edron.otbm" — 28×26 z=7 (o OTBM inteiro é o
 * recorte, estilo cobra-bastion; sourceBounds 1008,1015–1035,1040).
 *   playerspawn {1016,1028,7} → local (8,13)
 *   respawn zone {1016,1022}–{1026,1034} (11×13, 112/143 caminháveis,
 *   todas conectadas ao componente de 203 sqm)
 *
 * Monstros (dump Canary): vampire, vampire-bride, vampire-viscount —
 * respawn fixo de 8 (pedido: "de 8 em 8").
 * Loot novo: tooth-file, vampire's-cape-chain, blood-goblet,
 * velvet-tapestry, flower-bouquet, leather-whip — todos com cid
 * validado no DAT convertido + ícone 32×32 + preço oficial
 * (Yasir 60/150; Chondur 10000; Irmana 800; bouquet/whip sem comprador → 0).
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

const ctx = { window: {} };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(js, "tileflags.js"), "utf8"), ctx);
vm.runInContext(fs.readFileSync(path.join(js, "gamedata.js"), "utf8"), ctx);
ctx.GAMEDATA = ctx.window.GAMEDATA;
if (!ctx.GAMEDATA.hunts) ctx.GAMEDATA.hunts = {};
for (const f of ["vampire-crypt-edron.js", "hunt-sections.js"])
  vm.runInContext(fs.readFileSync(path.join(js, f), "utf8"), ctx);
const FLAGS = ctx.window.TILEFLAGS;
const SECTIONS = ctx.window.HUNT_MODAL_SECTIONS;

// 1) Mapa publicado byte-igual ao beta-map.
const src = path.join(game, "beta-maps", "vampires crypt edron.otbm");
const dst = path.join(game, "maps", "vampire_crypt_edron.otbm");
must(fs.existsSync(dst), "mapa não publicado em game/maps/vampire_crypt_edron.otbm");
ok(fs.readFileSync(src).equals(fs.readFileSync(dst)), "otbm publicado byte-igual");

// 2) Walkability: playerspawn + zona de respawn conectadas.
const map = OTBM.read(fs.readFileSync(dst).buffer.slice(0), { z: 7 });
ok(map.w === 28 && map.h === 26, "otbm 28×26 z=7");
const SB = map.sourceBounds;
ok(SB.minX === 1008 && SB.minY === 1015 && SB.maxX === 1035 && SB.maxY === 1040,
  "sourceBounds 1008,1015–1035,1040");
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
ok(walk(1016, 1028), "playerspawn {1016,1028} caminhável");
const seen = new Set(), q = [[1016, 1028]];
while (q.length) {
  const [x, y] = q.pop(), k = x + "," + y;
  if (seen.has(k) || !walk(x, y)) continue;
  seen.add(k); q.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
}
ok(seen.size >= 190, "componente do spawn >= 190 sqm (obteve " + seen.size + ")");
let zoneWalk = 0, zoneConn = 0;
for (let y = 1022; y <= 1034; y++) for (let x = 1016; x <= 1026; x++) {
  if (walk(x, y)) { zoneWalk++; if (seen.has(x + "," + y)) zoneConn++; }
}
ok(zoneWalk >= 105, "zona de respawn >= 105 sqm caminháveis (obteve " + zoneWalk + ")");
ok(zoneConn === zoneWalk, "zona inteira conectada ao playerspawn");

// 3) Definição cliente: spawn/mobbounds em coords absolutas e monstros.
const hunt = ctx.GAMEDATA.hunts["vampire-crypt-edron"];
ok(hunt && hunt.minLevel === 150, "hunt registrada minLevel 150");
ok(hunt.monsters.join(",") === "vampire,vampire-bride,vampire-viscount",
  "3 monstros");
ok(hunt.pack === 8 && hunt.packMin === 8 && hunt.packMax === 8,
  "respawn fixo de 8");
ok(hunt.bossMobs && hunt.bossMobs[0] === "zorvorax", "mini boss zorvorax");
const wsum = Object.values(hunt.spawnWeights).reduce((a, b) => a + b, 0);
ok(wsum === 10000 && hunt.spawnWeights["zorvorax"] === 2,
  "chance do mini boss = 2/10000 = 0,02%");
ok(hunt.otbmSpawn.x === 1016 && hunt.otbmSpawn.y === 1028 && hunt.otbmSpawn.z === 7,
  "otbmSpawn");
ok(hunt.otbmMobBounds.x === 1016 && hunt.otbmMobBounds.y === 1022 &&
  hunt.otbmMobBounds.w === 11 && hunt.otbmMobBounds.h === 13, "otbmMobBounds");

// 4) Engine: entrada espelhada no HUNTS + catálogo de itens.
const eng = fs.readFileSync(path.join(__dirname, "..", "server", "authoritative_engine.js"), "utf8");
ok(eng.includes('"vampire-crypt-edron":{monsters:["vampire","vampire-bride","vampire-viscount"]'),
  "HUNTS da engine tem vampire-crypt-edron");
ok(eng.includes('"vampire-crypt-edron.js"'),
  "engine carrega vampire-crypt-edron.js no catálogo de itens");
ok(eng.includes('"zorvorax":2'), "peso 2 na engine");
ok(eng.includes('bossMobs:["zorvorax"]'), "bossMobs na engine");
const I = engine.ITEMS || {};
ok(I["blood-goblet"] && I["blood-goblet"].sell === 10000,
  "engine conhece blood-goblet (sell 10000)");
ok(I["bones-of-zorvorax"] && I["bones-of-zorvorax"].sell === 10000,
  "engine conhece bones-of-zorvorax (sell 10000)");

// 5) Seção do modal + script tag.
const sec = SECTIONS.find((s2) => s2.title === "HUNTS 100–250");
ok(sec && sec.ids.includes("vampire-crypt-edron"), "HUNTS 100–250 inclui a hunt");
ok(sec.ids.indexOf("vampire-crypt-edron") === sec.ids.length - 1,
  "última da seção 100–250");
const html = fs.readFileSync(path.join(game, "index.html"), "utf8");
ok(html.includes("js/vampire-crypt-edron.js"), "index.html carrega o arquivo");

// 6) Slugs existem + sprites de mob.
const sprites = JSON.parse(fs.readFileSync(path.join(game, "data", "monstersprites.json"), "utf8"));
for (const s of ["vampire", "vampire-bride", "vampire-viscount", "zorvorax"]) {
  ok(MONSTERS[s] && MONSTERS[s].hp > 0, "MONSTERS[" + s + "]");
  ok(sprites.includes(s), "sprite de mob " + s);
}

// 7) Tiles: sprite coberto.
const tilesDir = path.join(game, "assets", "tiles");
const ids = new Set();
for (const c of Object.values(map.cells)) { if (c.g) ids.add(c.g); (c.items || []).forEach((i) => ids.add(i)); }
const noPng = [...ids].filter((id) => !fs.existsSync(path.join(tilesDir, id + ".png")));
ok(noPng.length === 0, "todos os tiles têm sprite (faltam: " + noPng.join(",") + ")");

// 8) Loot novo: GAMEDATA.items (client + engine) + ícone 32×32.
const lootExpect = {
  "tooth-file":           { cid: 18924, sell: 60 },
  "vampire-s-cape-chain": { cid: 18927, sell: 150 },
  "blood-goblet":         { cid: 8531,  sell: 10000 },
  "velvet-tapestry":      { cid: 8923,  sell: 800 },
  "flower-bouquet":       { cid: 649,   sell: 0 },
  "leather-whip":         { cid: 12306, sell: 0 },
  "bones-of-zorvorax":    { cid: 24942, sell: 10000 },
};
const G = ctx.GAMEDATA;
for (const [slug, exp] of Object.entries(lootExpect)) {
  const it = G.items[slug];
  ok(it && it.cid === exp.cid, "item " + slug + " cid " + exp.cid);
  ok(it && it.sell === exp.sell, "item " + slug + " sell " + exp.sell);
  ok(fs.existsSync(path.join(game, "assets", "item", slug + ".png")),
    "ícone assets/item/" + slug + ".png");
}
// todo o loot das 3 criaturas tem item registrado + ícone
const mdata = require("../game/data/canarymonsters.json");
const allLoot = new Set();
for (const s of hunt.monsters.concat(hunt.bossMobs || []))
  (mdata[s].loot || []).forEach((l) => allLoot.add(l.item));
const missingIt = [...allLoot].filter((s) => !G.items[s]);
ok(missingIt.length === 0, "todo loot registrado (faltam: " + missingIt.join(",") + ")");
const missingPng = [...allLoot].filter(
  (s) => !fs.existsSync(path.join(game, "assets", "item", s + ".png")));
ok(missingPng.length === 0, "todo loot com ícone (faltam: " + missingPng.join(",") + ")");

console.log("test_vampire_crypt_edron: OK — " + pass + " asserções");
