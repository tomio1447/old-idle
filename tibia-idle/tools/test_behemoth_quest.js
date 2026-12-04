/* Regressão: party quest "Behemoth Quest" (PARTY QUESTS, level 80+).
 *
 * Fluxo GENÉRICO de questWaves (mesmo molde do Demon Helmet):
 *   - 5 waves de composição FIXA via quest.waves (uma entrada = 1 monstro):
 *       w1: 2 dragon + 2 fire-elemental + 1 behemoth
 *       w2: 4 fire-elemental + 1 dragon + 1 behemoth
 *       w3: 2 dragon + 2 behemoth
 *       w4: 2 dragon + 2 fire-elemental + 2 behemoth
 *       w5: 4 dragon + 4 fire-elemental + 4 behemoth
 *   - SEM boss — a quest completa quando a wave 5 é limpa;
 *   - players spawn num 3×3 em volta do playerspawn abs {1026,1030,7}
 *     (local {12..14, 13..15}); mobs nascem no monsterspawnradius
 *     (abs {1023..1028, 1027..1033} → local {10..15, 11..17});
 *   - recompensa automática por conta viva: 4× demon-shield + 4×
 *     golden-armor + 4× guardian-halberd + 4× platinum-amulet no Reward
 *     Chest (fixedRewards acumula por slug no bundle) + 5.000 gold
 *     (goldReward, molde hat-of-the-mad), sem modal de escolha;
 *   - 1x por personagem (oneTimePerChar).
 *
 * Mapa `behemoth_quest.otbm` 27×26 z=7 — publicado byte-igual de
 * beta-maps/quests/ (bounds 1013..1039 × 1016..1041, 43 ids; os 2 sprites
 * faltantes 1010/2355 foram importados por tools/import_otbm_sprites.py).
 * Componente do playerspawn {13,14} tem 97 sqm.
 */
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm");
const game = path.join(__dirname, "..", "game");
const js = path.join(game, "js");
function must(v, m) { if (!v) throw Error(m); }

const OTBM = require(path.join(js, "otbm.js"));
const E = require("../server/authoritative_engine.js");
const { QUEST_DEFS } = require("../game/js/questdata.js");

/* ---------------- mapa publicado = byte-igual do beta-maps ---------------- */
const beta = fs.readFileSync(path.join(game, "beta-maps", "quests", "behemoth_quest.otbm"));
const pub = fs.readFileSync(path.join(game, "maps", "behemoth_quest.otbm"));
must(pub.equals(beta), "behemoth_quest.otbm publicado difere do beta-maps");

const ab = pub.buffer.slice(pub.byteOffset, pub.byteOffset + pub.byteLength);
const m = OTBM.read(ab, { z: 7 });
must(m.z === 7 && m.w === 27 && m.h === 26, "mapa deve ser 27×26 z=7");
const bb = m.sourceBounds;
must(bb.minX === 1013 && bb.minY === 1016 && bb.maxX === 1039 && bb.maxY === 1041,
  "bounds devem ser 1013..1039 × 1016..1041");

/* ---------------- spawns caminháveis + conectados ---------------- */
const ctx = { console, Math, Date, Map, Set };
ctx.window = ctx;
vm.createContext(ctx);
vm.runInContext("var TILEFLAGS={};", ctx);
vm.runInContext(fs.readFileSync(path.join(js, "tileflags.js"), "utf8"), ctx);
vm.runInContext("addEventListener=function(){};", ctx);
vm.runInContext(fs.readFileSync(path.join(js, "otbmhunt.js"), "utf8"), ctx);
const rt = OTBM.huntMapFromOtbm(m, ctx.TILEFLAGS);
const W = (x, y) => rt.rows[y] && rt.rows[y][x] && !rt.leg[rt.rows[y][x]].bloc &&
  !(rt.footprintBlocked && rt.footprintBlocked[x + ":" + y]);
const sx = 1026 - bb.minX, sy = 1030 - bb.minY;
must(sx === 13 && sy === 14, "playerspawn abs deve mapear para local 13,14");
must(W(sx, sy), "playerspawn {1026,1030,7} não é caminhável");
const R = new Set(), queue = [{ x: sx, y: sy }];
while (queue.length) {
  const { x, y } = queue.pop(), k = x + "," + y;
  if (R.has(k) || !W(x, y)) continue;
  R.add(k);
  for (const [a, c] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) queue.push({ x: x + a, y: y + c });
}
must(R.size === 97, "componente do playerspawn deve ter 97 sqm (achou " + R.size + ")");

/* spawnRange dos players {12..14, 13..15}: todas as 9 células livres. */
for (let y = 13; y <= 15; y++) for (let x = 12; x <= 14; x++)
  must(W(x, y), `spawnRange: célula ${x},${y} bloqueada`);

/* mobSpawnRange {10..15, 11..17}: 42 sqm livres, todos conectados. */
let mobWalk = 0;
for (let y = 11; y <= 17; y++) for (let x = 10; x <= 15; x++) {
  if (!W(x, y)) { mobWalk = -1; break; }
  mobWalk++;
  must(R.has(x + "," + y), `mobSpawnRange: célula ${x},${y} desconectada`);
}
must(mobWalk === 42, "mobSpawnRange deve ter 42 sqm livres (achou " + mobWalk + ")");

/* Todos os tiles usados têm sprite importado. */
const used = new Set();
for (const c of Object.values(m.cells)) {
  if (c.g) used.add(c.g);
  for (const i of c.items || []) used.add(i);
}
const missing = [...used].filter((id) =>
  !fs.existsSync(path.join(game, "assets", "tiles", id + ".png")));
must(missing.length === 0, "tiles sem sprite: " + missing.join(","));

/* ---------------- QUEST_DEFS ---------------- */
const q = QUEST_DEFS["behemoth-quest"];
must(q, "QUEST_DEFS['behemoth-quest'] ausente");
must(q.questType === "party" && q.playable === true, "deve ser party quest jogável");
must(q.level === 80 && q.maxPlayers === 4 && q.maxPerAccount === 4,
  "level/maxPlayers/maxPerAccount errados (design: level 80, 4 chars)");
must(q.otbm === "behemoth_quest" && q.otbmFloor === 7, "otbm/floor errados");
must(q.otbmRuntimeWidth === 27 && q.otbmRuntimeHeight === 26, "runtime grid deve ser 27×26");
must(q.noFovBound === true, "noFovBound ausente");
must(q.otbmSpawn && q.otbmSpawn.x === 1026 && q.otbmSpawn.y === 1030 && q.otbmSpawn.z === 7,
  "otbmSpawn deve ser {1026,1030,7}");
must(q.spawnRange && q.spawnRange.minX === 12 && q.spawnRange.maxX === 14 &&
     q.spawnRange.minY === 13 && q.spawnRange.maxY === 15 && q.spawnRange.z === 7,
  "spawnRange deve ser {12..14, 13..15, z:7}");
must(q.mobSpawnRange && q.mobSpawnRange.minX === 10 && q.mobSpawnRange.maxX === 15 &&
     q.mobSpawnRange.minY === 11 && q.mobSpawnRange.maxY === 17 && q.mobSpawnRange.z === 7,
  "mobSpawnRange deve ser {10..15, 11..17, z:7}");
must(q.baseWaves === 5 && q.wavesPerPlayers === 999,
  "waves base erradas");
must(Array.isArray(q.waves) && q.waves.length === 5, "quest.waves deve ter 5 waves fixas");
const EXPECT_WAVES = [
  { "dragon": 2, "fire-elemental": 2, "behemoth": 1 },
  { "fire-elemental": 4, "dragon": 1, "behemoth": 1 },
  { "dragon": 2, "behemoth": 2 },
  { "dragon": 2, "fire-elemental": 2, "behemoth": 2 },
  { "dragon": 4, "fire-elemental": 4, "behemoth": 4 },
];
q.waves.forEach((list, i) => {
  const count = {};
  for (const slug of list) count[slug] = (count[slug] || 0) + 1;
  must(JSON.stringify(count) === JSON.stringify(EXPECT_WAVES[i]),
    "wave " + (i + 1) + " diverge: " + JSON.stringify(count));
});
const SLUGS = ["dragon", "fire-elemental", "behemoth"];
must(SLUGS.every((s) => q.waveMonsters.includes(s)),
  "waveMonsters deve listar dragon + fire-elemental + behemoth");
must(q.boss === null || q.boss === undefined, "quest NÃO deve ter boss");
const EXPECT_FIXED = []
  .concat(Array(4).fill("demon-shield"), Array(4).fill("golden-armor"),
    Array(4).fill("guardian-halberd"), Array(4).fill("platinum-amulet"));
must(JSON.stringify(q.fixedRewards) === JSON.stringify(EXPECT_FIXED),
  "fixedRewards deve ser 4× de cada item");
must(q.goldReward === 5000, "goldReward deve ser 5000");
must(q.kickOnDeath === false && q.oneTimePerChar === true,
  "kickOnDeath false / oneTimePerChar true esperados");

/* ---------------- monstros + itens ---------------- */
for (const slug of SLUGS) {
  must(E.MONSTERS[slug], "MONSTERS sem " + slug);
  must(fs.existsSync(path.join(game, "assets", "mob", slug + ".png")),
    "sprite ausente: assets/mob/" + slug + ".png");
}
for (const [slug, cid] of [["demon-shield", 3420], ["golden-armor", 3360],
    ["guardian-halberd", 3315], ["platinum-amulet", 3055]]) {
  const it = E.ITEMS[slug];
  must(it && it.cid === cid, "item " + slug + " ausente ou cid errado");
  must(fs.existsSync(path.join(game, "assets", "item", slug + ".png")),
    "ícone ausente: assets/item/" + slug + ".png");
}

/* ---------------- engine: waves fixas, mobSpawnCells, sem boss ---------------- */
const p = { id: "1", accountId: 9, name: "Tester", voc: "sorcerer", level: 150, hp: 99999, mp: 100 };
const mkDescriptor = () => ({
  v: 1, kind: "quest", huntId: null, bossId: null, instanceMode: "quest",
  questId: "behemoth-quest", activeCharacterId: "1",
  members: [{ id: "1", p, hp: 99999, mp: 100, accountId: 9 }],
  state: {
    questId: "behemoth-quest", instanceMode: "quest", gridW: 27, gridH: 26,
    huntId: null, blockedCells: {},
    raidEnabled: false, influencedChance: 0, fiendishChance: 0,
    players: [{ id: "1", p, hp: 99999, mp: 100, accountId: 9,
      cx: 13, cy: 14, x: 13.5 / 27, y: 14.5 / 26, dir: "s" }],
    mobs: [], pendingSpawns: [],
    questWaves: {
      total: q.baseWaves, current: 0, monstersPerWave: q.baseMonstersPerWave,
      monsterPool: q.waveMonsters, waves: q.waves, bossSlug: q.boss,
      bossSpawned: false, spawnCells: [{ x: 13, y: 14 }],
      mobSpawnCells: [{ x: 12, y: 13 }, { x: 14, y: 15 }],
      kickOnDeath: false, countdownUntil: 0,
    },
  },
});
const init = E.initializeAuthority(JSON.parse(JSON.stringify(mkDescriptor())), "bq-test", Date.now());
let auth = init.authority;
must(auth && auth.questWaves, "initializeAuthority não preservou questWaves");
must(Array.isArray(auth.questWaves.waves) && auth.questWaves.waves.length === 5,
  "questWaves.waves não chegou na authority");
for (const slug of SLUGS)
  must(auth.spawnPool.includes(slug), "spawnPool sem " + slug + " (waves explícitas)");

const advance = (ms) => E.advanceAuthorityState(init, ms, Date.now(), null,
  { inPlace: true, rawState: true });
const settleWave = (expected, label) => {
  // mobs da wave nascem (pendingSpawns → mobs em ~2s de blink) e morrem;
  // a próxima wave (ou o fim da quest) sai no respawn de 4s (telegraph -2s).
  for (const mob of auth.mobs || []) mob.hp = 0;
  for (let t = 0; t < 60 && !auth.ended; t++) {
    advance(400);
    if (auth.pendingSpawns && auth.pendingSpawns.length) {
      const slugs = auth.pendingSpawns.map((sp) => sp.mob && sp.mob.slug);
      must(JSON.stringify([...slugs].sort()) === JSON.stringify([...expected].sort()),
        label + " spawnou composição errada: " + JSON.stringify(slugs));
      for (const sp of auth.pendingSpawns) {
        const ok = (sp.mob.cx === 12 && sp.mob.cy === 13) || (sp.mob.cx === 14 && sp.mob.cy === 15);
        must(ok, label + " mob fora do mobSpawnCells: " + sp.mob.cx + "," + sp.mob.cy);
      }
      return;
    }
  }
  must(auth.ended, label + " não spawnou e a quest não terminou");
};

// Wave 1: composição fixa (2 dragon + 2 fire-elemental + 1 behemoth).
advance(400);
must(auth.questWaves.current === 1, "wave 1 não iniciou");
must(auth.pendingSpawns.length === 5, "wave 1 deve ter 5 mobs, achou " + auth.pendingSpawns.length);
const w1 = {};
for (const sp of auth.pendingSpawns) w1[sp.mob.slug] = (w1[sp.mob.slug] || 0) + 1;
must(JSON.stringify(w1) === JSON.stringify(EXPECT_WAVES[0]),
  "wave 1 diverge da composição fixa: " + JSON.stringify(w1));
for (const sp of auth.pendingSpawns)
  must((sp.mob.cx === 12 && sp.mob.cy === 13) || (sp.mob.cx === 14 && sp.mob.cy === 15),
    "wave 1 spawnou fora do mobSpawnCells");
for (let t = 0; t < 20 && (auth.pendingSpawns || []).length; t++) advance(400);
must((auth.mobs || []).length === 5, "wave 1 não materializou os 5 mobs");
settleWave(q.waves[1], "wave 2");
for (let t = 0; t < 20 && (auth.pendingSpawns || []).length; t++) advance(400);
for (const i of [2, 3, 4]) {
  settleWave(q.waves[i], "wave " + (i + 1));
  for (let t = 0; t < 20 && (auth.pendingSpawns || []).length; t++) advance(400);
}
// Última wave limpa → sem boss → quest completa na hora.
for (const mob of auth.mobs || []) mob.hp = 0;
advance(400);
must(auth.ended === true && auth.terminalReason === "quest-completed",
  "quest sem boss deve terminar com 'quest-completed' após a wave 5");

/* ---------------- controller: reward fixa por conta viva + gold ---------------- */
(async () => {
  const assert = require("node:assert/strict");
  const events = [], saved = {}, goldCalls = [];
  const chars = [1, 2, 3, 4].map((id) => ({
    id, account_id: 9, level: 90, name: "Hero " + id, voc: "knight",
    data: { level: 90, name: "Hero " + id, voc: "knight", hp: 10, mp: 10 },
  }));
  const db = {
    findAccountByToken: async () => ({ id: 9 }),
    findCharacter: async (id) => chars.find((c) => c.id === id),
    updateCharacter: async (id, voc, level, data) => { saved[id] = data; },
    addAccountMarketGold: async (accountId, amount) => { goldCalls.push([accountId, amount]); },
  };
  const ctrl = require("../server/quest_controller").createQuestController({
    getDb: () => db,
    publishAccount: (id, type, data) => events.push(data),
    endSharedInstance: async () => {},
  });
  // listQuests expõe a quest nova.
  const listed = ctrl.listQuests().find((it) => it.id === "behemoth-quest");
  assert.ok(listed && listed.maxPlayers === 4 && listed.level === 80,
    "listQuests deve expor behemoth-quest (party, 4 jogadores, lvl 80)");
  // Lobby privado da party + join dos 4 chars da conta.
  const r = await ctrl.apiCreateLobby(db, {
    token: "test", questId: "behemoth-quest", characterIds: [1, 2, 3, 4],
  });
  assert.equal(r.code, 200);
  const lobby = ctrl.findLobbyById(r.body.lobbyId);
  assert.ok(lobby && lobby.lobbyType === "private", "lobby party deve ser privado");
  assert.equal(lobby.joins.get(9).chars.length, 4);
  // Fim da instância com sucesso → recompensa automática (sem reward-choice).
  lobby.phase = "combat"; lobby.instanceId = "i1";
  await ctrl.onSharedEnded(lobby.id, "quest-completed");
  const granted = events.filter((e) => e.action === "reward-granted");
  assert.equal(granted.length, 1, "deve publicar 1 reward-granted por conta viva");
  assert.deepEqual(granted[0].rewards, EXPECT_FIXED);
  assert.deepEqual(goldCalls, [[9, 5000]],
    "goldReward deve creditar 5000 no ouro da conta");
  const target = saved[granted[0].charId];
  assert.ok(target && target.quests && target.quests["behemoth-quest"].completed,
    "quest deve nascer completada no storage do char alvo");
  assert.equal(target.rewardChest["demon-shield"], 4);
  assert.equal(target.rewardChest["golden-armor"], 4);
  assert.equal(target.rewardChest["guardian-halberd"], 4);
  assert.equal(target.rewardChest["platinum-amulet"], 4);

  /* ---------------- ordem crescente por nível no catálogo ---------------- */
  const questUiSrc = fs.readFileSync(path.join(game, "js", "quest-ui.js"), "utf8");
  assert.ok(/sort\(\(a, b\) => \(a\.level \|\| 0\) - \(b\.level \|\| 0\)/.test(questUiSrc),
    "quest-ui: catálogo deve ordenar por nível crescente");

  /* ---------------- index.html ---------------- */
  const idx = fs.readFileSync(path.join(game, "index.html"), "utf8");
  assert.ok(/js\/questdata\.js\?v=/.test(idx), "index.html sem tag do questdata.js");

  console.log("ok: Behemoth Quest — party quest 80+ (4 jogadores), 5 waves fixas " +
    "dragon/fire-elemental/behemoth sem boss, mobSpawnRange próprio, recompensa " +
    "4×4 itens + 5k gold por conta viva, mapa 27×26 publicado byte-igual (componente 97 sqm)");
})().catch((e) => { console.error(e); process.exit(1); });
