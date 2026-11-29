/* Regressão: Falcon Bastion — mapa atualizado (falcons.otbm).
 *
 * Mapa: game/maps/falconbastion.otbm publicado byte-igual de
 * beta-maps/falcons.otbm — 40×34 z=7 (sem crop; sourceBounds
 * 1012,1016–1051,1049).
 *   playerspawn {1029,1034,7} → local (17,18)
 *   monsterradius {1025,1032}–{1031,1038} (7×7, 49/49 caminháveis,
 *   todas conectadas ao componente do spawn)
 * Def: game/js/falcon-bastion.js FALCON_BASTION.{center,spawn,mob} +
 * otbmFovBounds/otbmRuntimeWidth atualizados; monstros/loot inalterados.
 */
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm");
const game = path.join(__dirname, "..", "game");
const js = path.join(game, "js");
let pass = 0;
function ok(cond, name) { if (!cond) throw Error("FALHOU: " + name); pass++; }

const OTBM = require("../game/js/otbm.js");

const ctx = { window: {} };
vm.createContext(ctx);
for (const f of ["tileflags.js", "gamedata.js"])
  vm.runInContext(fs.readFileSync(path.join(js, f), "utf8"), ctx);
ctx.GAMEDATA = ctx.window.GAMEDATA;
vm.runInContext(fs.readFileSync(path.join(js, "falcon-bastion.js"), "utf8"), ctx);
const FLAGS = ctx.window.TILEFLAGS;
const GD = ctx.window.GAMEDATA;

// 1) Mapa publicado byte-igual ao beta-map.
const src = path.join(game, "beta-maps", "falcons.otbm");
const dst = path.join(game, "maps", "falconbastion.otbm");
if (!fs.existsSync(dst)) throw Error("mapa não publicado");
ok(fs.readFileSync(src).equals(fs.readFileSync(dst)), "otbm publicado byte-igual");

// 2) Walkability: playerspawn + zona conectadas.
const map = OTBM.read(fs.readFileSync(dst).buffer.slice(0));
ok(map.w === 40 && map.h === 34, "otbm 40×34");
const SB = map.sourceBounds;
ok(SB.minX === 1012 && SB.minY === 1016 && SB.maxX === 1051 && SB.maxY === 1049,
  "sourceBounds 1012,1016–1051,1049");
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
ok(walk(1029, 1034), "playerspawn {1029,1034} caminhável");
const seen = new Set(), q = [[1029, 1034]];
while (q.length) {
  const [x, y] = q.pop(), k = x + "," + y;
  if (seen.has(k) || !walk(x, y)) continue;
  seen.add(k); q.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
}
ok(seen.size >= 120, "componente do spawn >= 120 sqm (obteve " + seen.size + ")");
let zoneWalk = 0, zoneConn = 0;
for (let y = 1032; y <= 1038; y++) for (let x = 1025; x <= 1031; x++) {
  if (walk(x, y)) { zoneWalk++; if (seen.has(x + "," + y)) zoneConn++; }
}
ok(zoneWalk === 49, "zona 7×7 inteira caminhável (obteve " + zoneWalk + ")");
ok(zoneConn === zoneWalk, "zona inteira conectada ao playerspawn");

// 3) Def: coords novas no GAMEDATA.hunts.
const hunt = GD.hunts && GD.hunts["falcon-bastion"];
ok(hunt, "hunt registrada");
ok(hunt.otbm === "falconbastion", "otbm falconbastion");
ok(hunt.otbmSpawn.x === 1029 && hunt.otbmSpawn.y === 1034 && hunt.otbmSpawn.z === 7,
  "otbmSpawn novo");
ok(hunt.otbmMobBounds.x === 1025 && hunt.otbmMobBounds.y === 1032 &&
  hunt.otbmMobBounds.w === 7 && hunt.otbmMobBounds.h === 7, "otbmMobBounds novo");
ok(hunt.monsters.join(",") === "falcon-knight,falcon-paladin", "monstros inalterados");
ok((hunt.bossMobs || []).length === 4, "4 mini bosses inalterados");
// Cada mini boss 0,01% independente (1/10000 por slot) — cliente e engine.
const engHunts = (function () {
  const src = fs.readFileSync(path.join(__dirname, "..", "server", "authoritative_engine.js"), "utf8");
  const m = src.match(/"falcon-bastion":\{[\s\S]*?spawnWeights:\{([^}]+)\}/);
  return m ? m[1] : "";
})();
for (const slug of hunt.bossMobs) {
  ok(hunt.spawnWeights[slug] === 1, "cliente: " + slug + " peso 1/10000");
  ok(new RegExp('"' + slug + '":1\\b').test(engHunts), "engine: " + slug + " peso 1/10000");
}
const clientTotal = Object.values(hunt.spawnWeights).reduce((a, b) => a + b, 0);
ok(clientTotal === 10000, "cliente: pesos somam 10000 (obteve " + clientTotal + ")");

// 4) Tiles: sprite coberto.
const tilesDir = path.join(game, "assets", "tiles");
const ids = new Set();
for (const c of Object.values(map.cells)) { if (c.g) ids.add(c.g); (c.items || []).forEach((i) => ids.add(i)); }
const noPng = [...ids].filter((id) => !fs.existsSync(path.join(tilesDir, id + ".png")));
ok(noPng.length === 0, "todos os tiles têm sprite (faltam: " + noPng.join(",") + ")");

console.log("test_falcon_bastion: OK — " + pass + " asserções");
