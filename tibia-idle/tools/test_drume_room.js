/* Regressão: Drume — sala nova (drume_room.otbm) + mecânica de invocação.
 *
 * Sala: game/maps/drume_room.otbm publicada byte-igual de
 * beta-maps/bossesroom/drume_room.otbm — z=7, crop
 * {x:1011,y:1015,w:67,h:44}, 753 sqm conectados na arena.
 *   bosspos {1049,1033,7} → local (38,18) · playerspawn {1059,1033,7} → local (48,18)
 *
 * Mecânica:
 *   - Ao nascer: escolta de 4 usurper-knight + 4 usurper-archer
 *     (engine: arenaBossBindMechanics; cliente: drumeBossInit).
 *   - Recorrente: summon de 1 oficial por vez — preceptor-lazare,
 *     grand-commander-soeren ou grand-chaplain-gaunder
 *     (summonSlugs + summonMax 1; engine e cliente com a mesma regra).
 */
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm");
const game = path.join(__dirname, "..", "game");
const js = path.join(game, "js");
function must(v, m) { if (!v) throw Error(m); }
let pass = 0;
function ok(cond, name) { if (!cond) throw Error("FALHOU: " + name); pass++; }

const OTBM = require("../game/js/otbm.js");
const MONSTERS = JSON.parse(fs.readFileSync(path.join(game, "data", "canarymonsters.json"), "utf8"));
const drume = require("../game/js/drume-boss.js");

// Flags de tiles (cliente e autoridade usam a mesma tabela).
const ctx = { window: {} };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(js, "tileflags.js"), "utf8"), ctx);
const FLAGS = ctx.window.TILEFLAGS;

// 1) Mapa publicado byte-igual ao beta-map.
const src = path.join(game, "beta-maps", "bossesroom", "drume_room.otbm");
const dst = path.join(game, "maps", "drume_room.otbm");
must(fs.existsSync(dst), "mapa não publicado em game/maps/drume_room.otbm");
ok(fs.readFileSync(src).equals(fs.readFileSync(dst)), "otbm publicado byte-igual ao beta-map");

// 2) Crop + walkability de bosspos/playerspawn.
const map = OTBM.read(fs.readFileSync(dst).buffer.slice(0), { z: 7 });
const BOUNDS = { x: 1011, y: 1015, w: 67, h: 44, z: 7 };
const crop = OTBM.crop(map, BOUNDS);
ok(crop.w === 67 && crop.h === 44, "crop 67×44");
const ox = crop.sourceBounds.minX ?? crop.sourceBounds.x;
const oy = crop.sourceBounds.minY ?? crop.sourceBounds.y;
function walkLocal(lx, ly) {
  const c = crop.cells[lx + "," + ly];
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
const bossLocal = { x: 1049 - ox, y: 1033 - oy };
const spawnLocal = { x: 1059 - ox, y: 1033 - oy };
ok(walkLocal(bossLocal.x, bossLocal.y), "bosspos {1049,1033} caminhável");
ok(walkLocal(spawnLocal.x, spawnLocal.y), "playerspawn {1059,1033} caminhável");
// Flood fill a partir do boss: a arena é um componente conexo contendo os dois.
const seen = new Set(), queue = [[bossLocal.x, bossLocal.y]];
while (queue.length) {
  const [x, y] = queue.pop(), k = x + "," + y;
  if (seen.has(k) || !walkLocal(x, y)) continue;
  seen.add(k);
  queue.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
}
ok(seen.has(spawnLocal.x + "," + spawnLocal.y), "playerspawn no componente do boss");
ok(seen.size >= 700, "arena conectada >= 700 sqm (obteve " + seen.size + ")");

// 3) Def do boss/hunt: otbm novo + coords do usuário.
const drumeSrc = fs.readFileSync(path.join(js, "drume-boss.js"), "utf8");
ok(drumeSrc.includes('otbm: "drume_room"'), "hunt usa otbm drume_room");
ok(drumeSrc.includes("x: 1059, y: 1033"), "playerspawn {1059,1033}");
ok(drumeSrc.includes("x: 1049, y: 1033"), "bosspos {1049,1033}");
for (const s of ["preceptor-lazare", "grand-commander-soeren", "grand-chaplain-gaunder"])
  ok(drumeSrc.includes('"' + s + '"'), "summonSlugs inclui " + s);
ok(/summonMax:\s*1/.test(drumeSrc), "summonMax 1");
ok(/summonCount:\s*1/.test(drumeSrc), "summonCount 1");

// 4) registerMonsters idempotente (cliente + autoridade).
drume.registerMonsters(MONSTERS);
drume.registerMonsters(MONSTERS);
const skills = MONSTERS.drume.skills.filter((s) => s && s.n === "drume summon");
ok(skills.length === 1, "skill 'drume summon' injetada 1x (idempotente)");
ok(skills[0].summonSlugs.length === 3 && skills[0].summonMax === 1, "slugs 3 oficiais + cap 1");

// 4b) MONSTERS interno da engine já nasce com a skill (require no load).
const { MONSTERS: ENG_MONSTERS } = require("../server/authoritative_engine.js");
const engSkills = (ENG_MONSTERS.drume.skills || []).filter((s) => s && s.n === "drume summon");
ok(engSkills.length === 1, "MONSTERS.drume da engine tem a skill no load");

// 5) Engine: summon com summonSlugs/summonMax + escolta no bind.
const eng = fs.readFileSync(path.join(__dirname, "..", "server", "authoritative_engine.js"), "utf8");
ok(eng.includes('require("../game/js/drume-boss.js").registerMonsters(MONSTERS)'),
  "engine registra drume-boss.js");
ok(eng.includes("sk.summonSlugs"), "engine suporta summonSlugs");
ok(eng.includes("sk.summonMax"), "engine suporta summonMax");
ok(eng.includes('auth.bossId==="drume"') && eng.includes("auth.drumeAdds"),
  "bind de mecânica do Drume no servidor");
ok((eng.match(/usurper-knight/g) || []).length >= 4, "4 usurper-knight na escolta");
ok((eng.match(/usurper-archer/g) || []).length >= 4, "4 usurper-archer na escolta");

// 6) Cliente: drumeBossInit existe e é chamada no bind.
const combat = fs.readFileSync(path.join(js, "combat.js"), "utf8");
ok(combat.includes("drumeBossInit"), "combat.js chama drumeBossInit");
ok(typeof global.drumeBossInit !== "undefined" || drumeSrc.includes("function drumeBossInit"),
  "drumeBossInit definida");
ok(drumeSrc.includes("DRUME_INITIAL_ADDS"), "tabela de escolta no cliente");
ok((drumeSrc.match(/\["usurper-knight"/g) || []).length === 4, "4 knights no cliente");
ok((drumeSrc.match(/\["usurper-archer"/g) || []).length === 4, "4 archers no cliente");

// 7) Slugs existem no MONSTERS e têm sprite de mob.
const sprites = JSON.parse(fs.readFileSync(path.join(game, "data", "monstersprites.json"), "utf8"));
for (const s of ["drume", "preceptor-lazare", "grand-commander-soeren",
  "grand-chaplain-gaunder", "usurper-knight", "usurper-archer"]) {
  ok(MONSTERS[s] && MONSTERS[s].hp > 0, "MONSTERS[" + s + "]");
  ok(sprites.includes(s), "sprite de mob " + s);
}

// 8) Tiles do mapa: todos com sprite importado.
const tilesDir = path.join(game, "assets", "tiles");
const ids = new Set();
for (const c of Object.values(map.cells)) { if (c.g) ids.add(c.g); (c.items || []).forEach((i) => ids.add(i)); }
const noPng = [...ids].filter((id) => !fs.existsSync(path.join(tilesDir, id + ".png")));
ok(noPng.length === 0, "todos os tiles têm sprite (faltam: " + noPng.join(",") + ")");

console.log("test_drume_room: OK — " + pass + " asserções");
