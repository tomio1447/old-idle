/* Regressão: party quest "Demon Helmet Quest" (PARTY QUESTS, level 100+).
 *
 * Fluxo GENÉRICO de questWaves (mesmo molde do Hat of The Mad):
 *   - 5 waves de composição FIXA via quest.waves (uma entrada = 1 monstro):
 *       w1: 2 banshee + 2 demon   w2: 4 banshee + 2 demon   w3: 4 demon
 *       w4: 4 demon + 2 banshee   w5: 4 demon + 4 banshee
 *   - SEM boss — a quest completa quando a wave 5 é limpa;
 *   - players spawn num 3×3 em volta do playerspawn abs {1029,1030,7}
 *     (local {17..19, 13..15}); mobs nascem no monsterspawnradius do RME
 *     (abs {1025..1033, 1026..1032} → local {14..22, 10..16});
 *   - recompensa automática por conta viva: 4× demon-helmet + 4×
 *     demon-shield + 4× giant-sword + 4× steel-boots no Reward Chest
 *     (fixedRewards acumula por slug no bundle), sem modal de escolha;
 *   - 1x por personagem (oneTimePerChar).
 *
 * Mapa `dh_quest.otbm` 36×29 z=7 — publicado byte-igual de
 * beta-maps/quests/ (bounds 1011..1046 × 1016..1044, 1033 cells/51 ids;
 * os 2 sprites faltantes 3028/3030 foram importados por
 * tools/import_otbm_sprites.py). A arena jogável é o poço de piso 463
 * (walkable no .dat) cercada por campo 101 bloqueado — componente do
 * playerspawn {18,14} tem 98 sqm, inteiramente dentro do fov 21×13
 * (noFovBound mantido por convenção das party quests).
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
const beta = fs.readFileSync(path.join(game, "beta-maps", "quests", "dh_quest.otbm"));
const pub = fs.readFileSync(path.join(game, "maps", "dh_quest.otbm"));
must(pub.equals(beta), "dh_quest.otbm publicado difere do beta-maps");

const ab = pub.buffer.slice(pub.byteOffset, pub.byteOffset + pub.byteLength);
const m = OTBM.read(ab, { z: 7 });
must(m.z === 7 && m.w === 36 && m.h === 29, "mapa deve ser 36×29 z=7");
const bb = m.sourceBounds;
must(bb.minX === 1011 && bb.minY === 1016 && bb.maxX === 1046 && bb.maxY === 1044,
  "bounds devem ser 1011..1046 × 1016..1044");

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
const sx = 1029 - bb.minX, sy = 1030 - bb.minY;
must(sx === 18 && sy === 14, "playerspawn abs deve mapear para local 18,14");
must(W(sx, sy), "playerspawn {1029,1030,7} não é caminhável");
const R = new Set(), queue = [{ x: sx, y: sy }];
while (queue.length) {
  const { x, y } = queue.pop(), k = x + "," + y;
  if (R.has(k) || !W(x, y)) continue;
  R.add(k);
  for (const [a, c] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) queue.push({ x: x + a, y: y + c });
}
must(R.size === 98, "componente do playerspawn deve ter 98 sqm (achou " + R.size + ")");

/* spawnRange dos players {17..19, 13..15}: todas as 9 células livres. */
for (let y = 13; y <= 15; y++) for (let x = 17; x <= 19; x++)
  must(W(x, y), `spawnRange: célula ${x},${y} bloqueada`);

/* mobSpawnRange {14..22, 10..16}: 58 sqm livres, todos conectados.
 * (5 células bloqueadas = pilares/estátuas reais do poço.) */
let mobWalk = 0;
for (let y = 10; y <= 16; y++) for (let x = 14; x <= 22; x++) {
  if (!W(x, y)) continue;
  mobWalk++;
  must(R.has(x + "," + y), `mobSpawnRange: célula ${x},${y} desconectada`);
}
must(mobWalk === 58, "mobSpawnRange deve ter 58 sqm livres (achou " + mobWalk + ")");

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
const q = QUEST_DEFS["demon-helmet-quest"];
must(q, "QUEST_DEFS['demon-helmet-quest'] ausente");
must(q.questType === "party" && q.playable === true, "deve ser party quest jogável");
must(q.level === 100 && q.maxPlayers === 4 && q.maxPerAccount === 4,
  "level/maxPlayers/maxPerAccount errados (design: level 100, 4 chars)");
must(q.otbm === "dh_quest" && q.otbmFloor === 7, "otbm/floor errados");
must(q.otbmRuntimeWidth === 36 && q.otbmRuntimeHeight === 29, "runtime grid deve ser 36×29");
must(q.noFovBound === true, "noFovBound ausente");
must(q.otbmSpawn && q.otbmSpawn.x === 1029 && q.otbmSpawn.y === 1030 && q.otbmSpawn.z === 7,
  "otbmSpawn deve ser {1029,1030,7}");
must(q.spawnRange && q.spawnRange.minX === 17 && q.spawnRange.maxX === 19 &&
     q.spawnRange.minY === 13 && q.spawnRange.maxY === 15 && q.spawnRange.z === 7,
  "spawnRange deve ser {17..19, 13..15, z:7}");
must(q.mobSpawnRange && q.mobSpawnRange.minX === 14 && q.mobSpawnRange.maxX === 22 &&
     q.mobSpawnRange.minY === 10 && q.mobSpawnRange.maxY === 16 && q.mobSpawnRange.z === 7,
  "mobSpawnRange deve ser {14..22, 10..16, z:7}");
must(q.baseWaves === 5 && q.wavesPerPlayers === 999,
  "waves base erradas");
must(Array.isArray(q.waves) && q.waves.length === 5, "quest.waves deve ter 5 waves fixas");
const EXPECT_WAVES = [
  { "banshee": 2, "demon": 2 },
  { "banshee": 4, "demon": 2 },
  { "demon": 4 },
  { "demon": 4, "banshee": 2 },
  { "demon": 4, "banshee": 4 },
];
q.waves.forEach((list, i) => {
  const count = {};
  for (const slug of list) count[slug] = (count[slug] || 0) + 1;
  must(JSON.stringify(count) === JSON.stringify(EXPECT_WAVES[i]),
    "wave " + (i + 1) + " diverge: " + JSON.stringify(count));
});
const SLUGS = ["banshee", "demon"];
must(SLUGS.every((s) => q.waveMonsters.includes(s)),
  "waveMonsters deve listar banshee + demon");
must(q.boss === null || q.boss === undefined, "quest NÃO deve ter boss");
const EXPECT_FIXED = []
  .concat(Array(4).fill("demon-helmet"), Array(4).fill("demon-shield"),
    Array(4).fill("giant-sword"), Array(4).fill("steel-boots"));
must(JSON.stringify(q.fixedRewards) === JSON.stringify(EXPECT_FIXED),
  "fixedRewards deve ser 4× de cada item");
must(q.kickOnDeath === false && q.oneTimePerChar === true,
  "kickOnDeath false / oneTimePerChar true esperados");

/* ---------------- monstros + itens ---------------- */
for (const slug of SLUGS) {
  must(E.MONSTERS[slug], "MONSTERS sem " + slug);
  must(fs.existsSync(path.join(game, "assets", "mob", slug + ".png")),
    "sprite ausente: assets/mob/" + slug + ".png");
}
for (const [slug, cid] of [["demon-helmet", 3387], ["demon-shield", 3420],
    ["giant-sword", 3281], ["steel-boots", 3554]]) {
  const it = E.ITEMS[slug];
  must(it && it.cid === cid, "item " + slug + " ausente ou cid errado");
  must(fs.existsSync(path.join(game, "assets", "item", slug + ".png")),
    "ícone ausente: assets/item/" + slug + ".png");
}

/* ---------------- engine: waves fixas, mobSpawnCells, sem boss ---------------- */
const p = { id: "1", accountId: 9, name: "Tester", voc: "sorcerer", level: 150, hp: 99999, mp: 100 };
const mkDescriptor = () => ({
  v: 1, kind: "quest", huntId: null, bossId: null, instanceMode: "quest",
  questId: "demon-helmet-quest", activeCharacterId: "1",
  members: [{ id: "1", p, hp: 99999, mp: 100, accountId: 9 }],
  state: {
    questId: "demon-helmet-quest", instanceMode: "quest", gridW: 36, gridH: 29,
    huntId: null, blockedCells: {},
    raidEnabled: false, influencedChance: 0, fiendishChance: 0,
    players: [{ id: "1", p, hp: 99999, mp: 100, accountId: 9,
      cx: 18, cy: 14, x: 18.5 / 36, y: 14.5 / 29, dir: "s" }],
    mobs: [], pendingSpawns: [],
    questWaves: {
      total: q.baseWaves, current: 0, monstersPerWave: q.baseMonstersPerWave,
      monsterPool: q.waveMonsters, waves: q.waves, bossSlug: q.boss,
      bossSpawned: false, spawnCells: [{ x: 18, y: 14 }],
      mobSpawnCells: [{ x: 20, y: 12 }, { x: 15, y: 15 }],
      kickOnDeath: false, countdownUntil: 0,
    },
  },
});
const init = E.initializeAuthority(JSON.parse(JSON.stringify(mkDescriptor())), "dh-test", Date.now());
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
        const ok = (sp.mob.cx === 20 && sp.mob.cy === 12) || (sp.mob.cx === 15 && sp.mob.cy === 15);
        must(ok, label + " mob fora do mobSpawnCells: " + sp.mob.cx + "," + sp.mob.cy);
      }
      return;
    }
  }
  must(auth.ended, label + " não spawnou e a quest não terminou");
};

// Wave 1: composição fixa (2 banshee + 2 demon).
advance(400);
must(auth.questWaves.current === 1, "wave 1 não iniciou");
must(auth.pendingSpawns.length === 4, "wave 1 deve ter 4 mobs, achou " + auth.pendingSpawns.length);
const w1 = {};
for (const sp of auth.pendingSpawns) w1[sp.mob.slug] = (w1[sp.mob.slug] || 0) + 1;
must(JSON.stringify(w1) === JSON.stringify(EXPECT_WAVES[0]),
  "wave 1 diverge da composição fixa: " + JSON.stringify(w1));
for (const sp of auth.pendingSpawns)
  must((sp.mob.cx === 20 && sp.mob.cy === 12) || (sp.mob.cx === 15 && sp.mob.cy === 15),
    "wave 1 spawnou fora do mobSpawnCells");
for (let t = 0; t < 20 && (auth.pendingSpawns || []).length; t++) advance(400);
must((auth.mobs || []).length === 4, "wave 1 não materializou os 4 mobs");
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

/* ---------------- asserts de fonte (engine/server/controller/ui) ---------------- */
const engineSrc = fs.readFileSync(path.join(__dirname, "..", "server", "authoritative_engine.js"), "utf8");
must(engineSrc.includes("qw.waves[qw.current-1]"), "engine: spawnQuestWave sem suporte a waves fixas");
must(engineSrc.includes("qw.mobSpawnCells"), "engine: mobs devem usar mobSpawnCells");
must(/!qw\.bossSlug\)\{auth\.ended=true;auth\.terminalReason="quest-completed"/.test(engineSrc),
  "engine: quest sem boss deve completar ao limpar a última wave");

const serverSrc = fs.readFileSync(path.join(__dirname, "..", "server", "server.js"), "utf8");
must(serverSrc.includes("quest.mobSpawnRange") && serverSrc.includes("mobSpawnCells"),
  "server: createQuestSharedInstance deve calcular mobSpawnCells");
must(serverSrc.includes("waves:quest.waves||null"),
  "server: questWaves descriptor deve carregar waves");

const ctrlSrc = fs.readFileSync(path.join(__dirname, "..", "server", "quest_controller.js"), "utf8");
must(ctrlSrc.includes("quest.fixedRewards") && ctrlSrc.includes('"reward-granted"'),
  "controller: branch fixedRewards + publish reward-granted");

const uiSrc = fs.readFileSync(path.join(game, "js", "quest-ui.js"), "utf8");
must(uiSrc.includes('case "reward-granted"'), "quest-ui: case reward-granted ausente");

/* ---------------- controller: reward fixa por conta viva ---------------- */
(async () => {
  const assert = require("node:assert/strict");
  const events = [], saved = {}, goldCalls = [];
  const chars = [1, 2, 3, 4].map((id) => ({
    id, account_id: 9, level: 120, name: "Hero " + id, voc: "knight",
    data: { level: 120, name: "Hero " + id, voc: "knight", hp: 10, mp: 10 },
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
  const listed = ctrl.listQuests().find((it) => it.id === "demon-helmet-quest");
  assert.ok(listed && listed.maxPlayers === 4 && listed.level === 100,
    "listQuests deve expor demon-helmet-quest (party, 4 jogadores, lvl 100)");
  // Lobby privado da party + join dos 4 chars da conta.
  const r = await ctrl.apiCreateLobby(db, {
    token: "test", questId: "demon-helmet-quest", characterIds: [1, 2, 3, 4],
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
  assert.equal(goldCalls.length, 0, "quest sem goldReward não deve creditar gold");
  const target = saved[granted[0].charId];
  assert.ok(target && target.quests && target.quests["demon-helmet-quest"].completed,
    "quest deve nascer completada no storage do char alvo");
  assert.equal(target.rewardChest["demon-helmet"], 4);
  assert.equal(target.rewardChest["demon-shield"], 4);
  assert.equal(target.rewardChest["giant-sword"], 4);
  assert.equal(target.rewardChest["steel-boots"], 4);

  /* ---------------- intro + countdown da wave 1 ----------------
   * countdownSec:10 na quest def → questWaves.countdownUntil no
   * descriptor (server.js) → banner no topo do canvas (render.js) com
   * introText + "Wave 1 nasce em Ns". */
  assert.ok(QUEST_DEFS["demon-helmet-quest"].countdownSec === 10,
    "quest def: countdownSec deve ser 10 (preparo antes da wave 1)");
  assert.ok(QUEST_DEFS["demon-helmet-quest"].introText === "Sobreviva a 5 waves.",
    "quest def: introText ausente");
  assert.ok(serverSrc.includes("countdownUntil:Date.now()+(quest.countdownSec||30)*1000"),
    "server: descriptor questWaves deve carregar countdownUntil do countdownSec");
  const renderSrc = fs.readFileSync(path.join(game, "js", "render.js"), "utf8");
  assert.ok(renderSrc.includes("questWaveCountdownSeconds") &&
    renderSrc.includes("qw.countdownUntil") && renderSrc.includes("introText"),
    "render: banner de countdown da wave 1 ausente");

  /* ---------------- UX do modal de detalhe ----------------
   * fundo verde/vermelho por conclusão do char ativo, status "Concluída"
   * na summary, seção RECOMPENSA POR PERSONAGEM lendo os snapshots da
   * conta e toast do reward-granted apontando o Reward Chest. */
  const questUiSrc = fs.readFileSync(path.join(game, "js", "quest-ui.js"), "utf8");
  assert.ok(questUiSrc.includes("questCharStates") && questUiSrc.includes("accountCharacterCacheRead"),
    "quest-ui: leitura de progresso por personagem ausente");
  assert.ok(questUiSrc.includes("quest-completed") && questUiSrc.includes("quest-not-completed"),
    "quest-ui: classes de fundo por conclusão ausentes");
  assert.ok(questUiSrc.includes("RECOMPENSA POR PERSONAGEM"),
    "quest-ui: seção de recompensa por personagem ausente");
  assert.ok(questUiSrc.includes("Recompensa entregue no Reward Chest"),
    "quest-ui: toast do reward-granted deve apontar o Reward Chest");
  const layoutSrc = fs.readFileSync(path.join(game, "css", "layout.css"), "utf8");
  assert.ok(/quest-detail-shell\.quest-completed/.test(layoutSrc) &&
    /quest-detail-shell\.quest-not-completed/.test(layoutSrc),
    "layout.css: fundos verde/vermelho do detalhe ausentes");

  /* ---------------- index.html ---------------- */
  const idx = fs.readFileSync(path.join(game, "index.html"), "utf8");
  assert.ok(/js\/questdata\.js\?v=/.test(idx), "index.html sem tag do questdata.js");

  console.log("ok: Demon Helmet Quest — party quest 100+ (4 jogadores), 5 waves fixas " +
    "banshee/demon sem boss, mobSpawnRange próprio, recompensa 4×4 itens por conta viva, " +
    "mapa 36×29 publicado byte-igual (componente 98 sqm)");
})().catch((e) => { console.error(e); process.exit(1); });
