/* Regressão: Boss Ungrezz — BOSSES 1–250, gate de acesso da Inquisition.
 *
 * Derrotar o Ungrezz concede a outfit Demonhunter (base) e o acesso ao
 * primeiro trono da The Inquisition Quest (bossAccess
 * "inquisition-demon-forge") — killReward do BOSS_DEFS, espelhado no
 * engine por BOSS_KILL_REWARDS/bossKillGrant. Sem cooldown: o boss é o
 * portão da quest e pode ser refeito a qualquer momento.
 *
 * Sala: game/maps/ungrezz_room.otbm publicada byte-igual de
 * beta-maps/ungrezz_room.otbm (z=7):
 *   playerspawn {1027,1027,7}   bossspawn {1020,1027,7}
 */
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm");
const game = path.join(__dirname, "..", "game");
const js = path.join(game, "js");
function must(v, m) { if (!v) throw Error(m); }

const E = require("../server/authoritative_engine.js");
const OTBM = require(path.join(js, "otbm.js"));

/* ---------------- mapa publicado ---------------- */
const beta = fs.readFileSync(path.join(game, "beta-maps", "ungrezz_room.otbm"));
const pub = fs.readFileSync(path.join(game, "maps", "ungrezz_room.otbm"));
must(pub.equals(beta), "ungrezz_room.otbm publicado difere do beta-maps");

const mi = OTBM.read(pub.buffer.slice(pub.byteOffset, pub.byteOffset + pub.byteLength), { z: 7 });
must(mi.z === 7, "ungrezz_room deve ser z=7");
const ib = mi.sourceBounds;
const ctx = { console, Math, Date, Map, Set };
ctx.window = ctx;
vm.createContext(ctx);
vm.runInContext("var TILEFLAGS={};", ctx);
vm.runInContext(fs.readFileSync(path.join(js, "tileflags.js"), "utf8"), ctx);
const rt = OTBM.huntMapFromOtbm(mi, ctx.TILEFLAGS);
const W = (x, y) => !!(rt.rows[y] && rt.rows[y][x] !== undefined &&
  !rt.leg[rt.rows[y][x]].bloc &&
  !(rt.footprintBlocked && rt.footprintBlocked[x + ":" + y]));
const L = (ax, ay) => ({ x: ax - ib.minX, y: ay - ib.minY });
const spawn = L(1027, 1027), boss = L(1020, 1027);
must(W(spawn.x, spawn.y), "playerspawn {1027,1027} não é caminhável");
must(W(boss.x, boss.y), "bossspawn {1020,1027} não é caminhável");
/* spawn e boss no mesmo componente (sala única). */
const R = new Set(), q0 = [spawn];
while (q0.length) {
  const { x, y } = q0.pop(), k = x + "," + y;
  if (R.has(k) || !W(x, y)) continue; R.add(k);
  for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) q0.push({ x: x + a, y: y + b });
}
must(R.has(boss.x + "," + boss.y), "bossspawn deve conectar ao playerspawn");

/* ---------------- dados do cliente ---------------- */
const cctx = { window: {}, console, Math, Date, Map, Set };
cctx.window = cctx;
vm.createContext(cctx);
for (const f of ["gamedata.js", "monsterdata.js", "mobsheetdata.js", "monsters.js"])
  vm.runInContext(fs.readFileSync(path.join(js, f), "utf8"), cctx, { filename: f });
vm.runInContext("GAMEDATA=window.GAMEDATA;", cctx);
vm.runInContext("var BOSS_DEFS={};", cctx);
vm.runInContext(fs.readFileSync(path.join(js, "ungrezz.js"), "utf8"), cctx, { filename: "ungrezz.js" });

/* hunt da sala (hidden — entra só pela boss card). */
const hunt = cctx.GAMEDATA.hunts["ungrezz-room"];
must(hunt && hunt.hidden === true && hunt.cat === "boss-room", "hunt ungrezz-room hidden/boss-room");
must(hunt.otbm === "ungrezz_room" && hunt.otbmFloor === 7, "hunt sem otbm/floor");
must(hunt.otbmSpawn && hunt.otbmSpawn.x === 1027 && hunt.otbmSpawn.y === 1027 &&
  hunt.otbmSpawn.z === 7, "otbmSpawn deve ser {1027,1027,7}");
must(hunt.otbmMobBounds && hunt.otbmMobBounds.x === 1020 && hunt.otbmMobBounds.y === 1027,
  "otbmMobBounds deve apontar o bossspawn {1020,1027}");
must(JSON.stringify(hunt.monsters) === '["ungreez"]', "hunt deve spawnar só ungreez");

/* ---------------- BOSS_DEFS ---------------- */
const b = cctx.BOSS_DEFS["ungrezz"];
must(b, "BOSS_DEFS['ungrezz'] ausente");
must(b.hunt === "ungrezz-room" && b.baseMonster === "ungreez" && b.sprite === "ungreez",
  "hunt/baseMonster/sprite errados");
must(b.requirement && b.requirement.level === 100, "requirement deve ser nível 100+");
must(b.cooldown === 0, "cooldown deve ser 0 (portão da quest é refazível)");
must(b.killReward && b.killReward.bossAccess === "inquisition-demon-forge",
  "killReward deve conceder acesso ao trono Demon Forge");
must(b.killReward.outfit && b.killReward.outfit.base === "demon-hunter" &&
  b.killReward.outfit.addons === 0,
  "killReward deve conceder outfit demon-hunter base (addon 1 sai no Ushuriel)");
must(b.hp === 8200 && b.exp === 500 && b.damage === 480 && b.armor === 55,
  "stats divergentes do def");

/* seção BOSSES 1–250 inclui o boss. */
const gameSrc = fs.readFileSync(path.join(js, "game.js"), "utf8");
must(/"urmahlullu-the-weakened"[\s\S]{0,200}"ungrezz"/.test(gameSrc),
  "ungrezz ausente da seção BOSSES 1–250");

/* ---------------- monstro base (Canary) + engine ---------------- */
const m = E.MONSTERS["ungreez"];
must(m && m.hp === 8200 && m.exp === 500 && m.looktype === 35,
  "ungreez ausente no MONSTERS do engine ou stats divergentes");
must(fs.existsSync(path.join(game, "assets", "mob", "ungreez.png")),
  "sprite ausente: assets/mob/ungreez.png");
const base = cctx.GAMEDATA.monsters["ungreez"];
must(base, "ungreez ausente no GAMEDATA.monsters");

/* ---------------- grant do abate (espelho engine↔cliente) ---------------- */
const p = { id: "1", name: "Hero", sexo: "m", bossAccess: {}, wardrobe: { outfits: {} } };
const grant = E.bossKillGrant(p, "ungrezz");
must(grant && p.bossAccess["inquisition-demon-forge"] === true,
  "bossKillGrant deve marcar bossAccess inquisition-demon-forge");
must(p.wardrobe.outfits["demon-hunter-m"] === 0,
  "bossKillGrant deve liberar outfit demon-hunter-m (base, addons 0)");
const pf = { id: "2", sexo: "f", bossAccess: {}, wardrobe: { outfits: {} } };
E.bossKillGrant(pf, "ungrezz");
must(pf.wardrobe.outfits["demon-hunter-f"] === 0,
  "variante feminina demon-hunter-f (base, addons 0)");
/* sem reward para boss desconhecido; idempotente (não rebaixa addon 2). */
must(E.bossKillGrant({ bossAccess: {}, wardrobe: { outfits: {} } }, "nope") === null,
  "boss sem killReward não deve conceder nada");
p.wardrobe.outfits["demon-hunter-m"] = 2;
E.bossKillGrant(p, "ungrezz");
must(p.wardrobe.outfits["demon-hunter-m"] === 2, "grant não pode rebaixar addon existente");

/* index.html carrega o módulo. */
const idx = fs.readFileSync(path.join(game, "index.html"), "utf8");
must(/js\/ungrezz\.js\?v=/.test(idx), "index.html sem tag do ungrezz.js");

console.log("ok: Ungrezz — sala byte-igual, spawn/boss caminháveis e conectados, " +
  "BOSS_DEFS c/ killReward (outfit demon-hunter base + bossAccess " +
  "inquisition-demon-forge), seção BOSSES 1–250, grant engine idempotente");
