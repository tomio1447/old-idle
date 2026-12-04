/* Regressão: The Inquisition Quest (WORLD QUESTS, level 100+).
 *
 * Instância GLOBAL persistente — uma única row de account_instances na
 * conta de sistema "system:inquisition"; qualquer conta entra/sai
 * dinamicamente (join/leave dentro do mutex da instância):
 *   - paths são componentes isolados do OTBM ligados por teleportes de
 *     célula (cooldown 1,5s anti-loop);
 *   - respawn por ÁREA em slots fixos de 45s (pool com pesos — juggernaut
 *     incidência menor no path3);
 *   - morte EXPULSA o char (p projetado uma vez para extração de pouch/
 *     exp/acesso; a conta volta ao templo);
 *   - Ushuriel é o primeiro bossfight: ao cair concede bossAccess
 *     "inquisition-crystals-cave" a quem está na sala, o corpo vira
 *     teleporte por 120s e depois ele resurge — a instância NUNCA
 *     termina (sem wipe, sem boss-defeated);
 *   - exp/loot escopados por conta (partyKey "inq:<accountId>").
 *
 * Mapa `inquisition_quest.otbm` 159×257 z=7 — publicado byte-igual de
 * beta-maps/inquisition_quest.otbm (bounds 1012..1170 × 988..1244,
 * 7 componentes isolados). Sala do Ungrezz: `ungrezz_room.otbm`.
 */
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm");
const assert = require("node:assert/strict");
const game = path.join(__dirname, "..", "game");
const js = path.join(game, "js");
function must(v, m) { if (!v) throw Error(m); }

const OTBM = require(path.join(js, "otbm.js"));
const E = require("../server/authoritative_engine.js");
const StateCodec = require("../server/state_codec.js");
const { QUEST_DEFS } = require("../game/js/questdata.js");
const INQ = require("../server/inquisition.js");

/* ---------------- mapas publicados ---------------- */
const inqBeta = fs.readFileSync(path.join(game, "beta-maps", "quests", "inquisition_quest.otbm"));
const inqPub = fs.readFileSync(path.join(game, "maps", "inquisition_quest.otbm"));
must(inqPub.equals(inqBeta), "inquisition_quest.otbm publicado difere do beta-maps");
const ungBeta = fs.readFileSync(path.join(game, "beta-maps", "ungrezz_room.otbm"));
const ungPub = fs.readFileSync(path.join(game, "maps", "ungrezz_room.otbm"));
must(ungPub.equals(ungBeta), "ungrezz_room.otbm publicado difere do beta-maps");

const inqAb = inqPub.buffer.slice(inqPub.byteOffset, inqPub.byteOffset + inqPub.byteLength);
const mi = OTBM.read(inqAb, { z: 7 });
must(mi.z === 7 && mi.w === 159 && mi.h === 257, "inquisition_quest deve ser 159×257 z=7");
const ib = mi.sourceBounds;
must(ib.minX === 1012 && ib.minY === 988 && ib.maxX === 1170 && ib.maxY === 1244,
  "bounds devem ser 1012..1170 × 988..1244");

const ctx = { console, Math, Date, Map, Set };
ctx.window = ctx;
vm.createContext(ctx);
vm.runInContext("var TILEFLAGS={};", ctx);
vm.runInContext(fs.readFileSync(path.join(js, "tileflags.js"), "utf8"), ctx);
const rt = OTBM.huntMapFromOtbm(mi, ctx.TILEFLAGS);
const W = (x, y) => !!(rt.rows[y] && rt.rows[y][x] !== undefined &&
  !rt.leg[rt.rows[y][x]].bloc &&
  !(rt.footprintBlocked && rt.footprintBlocked[x + ":" + y]));

/* Entradas/teleportes/saídas da spec (abs → local = abs - bounds). */
const L = (ax, ay) => ({ x: ax - ib.minX, y: ay - ib.minY });
const DF_ENTRY = L(1025, 1022), DF_EXIT1 = L(1025, 1048), DF_EXIT2 = L(1026, 1048);
const P2_DEST = L(1058, 1040), P3_DEST = L(1149, 1076), P3_EXIT = L(1149, 1011);
const USH_ENTRY = L(1109, 1002), USH_BOSS = L(1119, 1002), CC_ENTRY = L(1041, 1106);
for (const [label, c] of [["df-entry", DF_ENTRY], ["df-exit1", DF_EXIT1],
    ["df-exit2", DF_EXIT2], ["p2-dest", P2_DEST], ["p3-dest", P3_DEST],
    ["p3-exit", P3_EXIT], ["ush-entry", USH_ENTRY], ["ush-boss", USH_BOSS],
    ["cc-entry", CC_ENTRY]])
  must(W(c.x, c.y), label + " não é caminhável: " + c.x + "," + c.y);

/* Cada path é um componente isolado — os pontos de paths diferentes NÃO se
 * conectam por caminhada (só via teleporte). */
const comp = (sx, sy) => {
  const R = new Set(), q = [{ x: sx, y: sy }];
  while (q.length) {
    const { x, y } = q.pop(), k = x + "," + y;
    if (R.has(k) || !W(x, y)) continue;
    R.add(k);
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) q.push({ x: x + a, y: y + b });
  }
  return R;
};
const cDF = comp(DF_ENTRY.x, DF_ENTRY.y);
const cP2 = comp(P2_DEST.x, P2_DEST.y);
const cP3 = comp(P3_DEST.x, P3_DEST.y);
const cUSH = comp(USH_ENTRY.x, USH_ENTRY.y);
const cCC = comp(CC_ENTRY.x, CC_ENTRY.y);
must(!cDF.has(P2_DEST.x + "," + P2_DEST.y), "path2 não deve ser alcançável a pé da Demon Forge");
must(!cP2.has(P3_DEST.x + "," + P3_DEST.y), "path3 não deve ser alcançável a pé do path2");
must(!cP3.has(USH_ENTRY.x + "," + USH_ENTRY.y), "ushuriel room isolada do path3");
must(!cP3.has(CC_ENTRY.x + "," + CC_ENTRY.y) && !cDF.has(CC_ENTRY.x + "," + CC_ENTRY.y),
  "crystals cave isolada");
must(cUSH.has(USH_BOSS.x + "," + USH_BOSS.y), "bosscell do Ushuriel deve conectar à entrada da sala");

/* Áreas de respawn do server module: rects dentro dos paths e caminháveis. */
const AREA_COMP = {
  "df": cDF, "p2-1": cP2, "p2-2": cP2, "p2-3": cP2, "p2-4": cP2, "p2-5": cP2,
  "p3-1": cP3, "p3-2": cP3, "p3-3": cP3, "p3-4": cP3, "p3-5": cP3,
};
/* Áreas cc-* são geradas do spawn.xml do RME (Crystals Cave — componente
 * da entrada do trono crystals-cave). */
for (const area of INQ.INQ_SPAWN_AREAS)
  if (/^cc-\d+$/.test(area.id)) AREA_COMP[area.id] = cCC;
must(INQ.INQ_SPAWN_AREAS.filter((a) => /^cc-\d+$/.test(a.id)).length === 15,
  "spawn.xml deve gerar 15 áreas cc-* na Crystals Cave");
for (const area of INQ.INQ_SPAWN_AREAS) {
  must(AREA_COMP[area.id], "área sem path mapeado: " + area.id);
  let free = 0;
  for (let y = area.rect.y1; y <= area.rect.y2; y++)
    for (let x = area.rect.x1; x <= area.rect.x2; x++)
      if (W(x, y) && AREA_COMP[area.id].has(x + "," + y)) free++;
  must(free >= Math.min(4, area.count),
    "área " + area.id + " com " + free + " sqm caminháveis/conectadas (quer " + area.count + " slots)");
}
/* Teleportes: origem e destino caminháveis e no path certo. */
const TELE_COMP = [
  [{ x: 13, y: 60 }, { x: 14, y: 60 }, "df-exit", cDF, { x: 46, y: 52 }, cP2],
];
for (const t of INQ.INQ_TELEPORTS) {
  must(W(t.x, t.y), "teleporte de " + t.x + "," + t.y + " bloqueado");
  must(W(t.to.x, t.to.y), "destino do teleporte bloqueado: " + t.to.x + "," + t.to.y);
}
/* DF saída → path2; path2 saída (107..114,35) → path3 (137,88); path3 (137,23) → ushuriel (97,14). */
const dfExit = INQ.INQ_TELEPORTS.filter((t) => t.x >= 13 && t.x <= 14 && t.y === 60);
must(dfExit.length === 2 && dfExit.every((t) => t.to.x === 46 && t.to.y === 52),
  "saída da Demon Forge deve teleportar para path2 {46,52}");
const p2Exit = INQ.INQ_TELEPORTS.filter((t) => t.y === 35 && t.x >= 107 && t.x <= 114);
must(p2Exit.length === 8 && p2Exit.every((t) => t.to.x === 137 && t.to.y === 88),
  "saída do path2 deve teleportar para path3 {137,88}");
const p3Exit = INQ.INQ_TELEPORTS.find((t) => t.x === 137 && t.y === 23);
must(p3Exit && p3Exit.to.x === 97 && p3Exit.to.y === 14,
  "saída do path3 deve teleportar para a sala do Ushuriel {97,14}");

/* ---------------- QUEST_DEFS ---------------- */
const q = QUEST_DEFS["the-inquisition"];
must(q, "QUEST_DEFS['the-inquisition'] ausente");
must(q.questType === "world" && q.playable === true, "deve ser world quest jogável");
must(q.level === 100 && q.maxPlayers === 4, "level/maxPlayers errados");
must(q.otbm === "inquisition_quest" && q.otbmFloor === 7, "otbm/floor errados");
must(q.otbmRuntimeWidth === 159 && q.otbmRuntimeHeight === 257, "runtime grid deve ser 159×257");
must(q.noFovBound === true, "noFovBound ausente");
must(q.otbmSpawn && q.otbmSpawn.x === 1025 && q.otbmSpawn.y === 1022 && q.otbmSpawn.z === 7,
  "otbmSpawn deve ser a entrada da Demon Forge {1025,1022,7}");
must(q.boss === "ushuriel" && q.bossSprite === "ushuriel", "boss/sprite devem ser ushuriel");
must(typeof q.renderDetail === "function", "renderDetail (hub de tronos) ausente");

/* ---------------- monstros ---------------- */
const MOB_SLUGS = ["ushuriel", "hellfire-fighter", "fire-devil", "fire-elemental",
  "massive-fire-elemental", "behemoth", "gargoyle", "juggernaut", "crystal-spider", "spectre",
  "ice-golem", "hand-of-cursed-fate"];
for (const slug of MOB_SLUGS) {
  must(E.MONSTERS[slug], "MONSTERS sem " + slug);
  must(fs.existsSync(path.join(game, "assets", "mob", slug + ".png")),
    "sprite ausente: assets/mob/" + slug + ".png");
}

/* ---------------- engine: instância persistente ---------------- */
const mkPlayer = (id, accId, cx, cy) => ({
  id: String(id), accountId: accId,
  p: { id: String(id), accountId: accId, name: "Hero " + id, voc: "knight",
    level: 150, hp: 999999, mp: 500, bosses: {}, bossAccess: {}, wardrobe: {},
    kills: {}, totalKills: 0, exp: 0, config: {} },
  hp: 999999, mp: 500,
});
const mkDescriptor = () => ({
  v: 1, kind: "quest", huntId: null, bossId: null, instanceMode: "quest",
  questId: "the-inquisition", inquisition: true, activeCharacterId: null, members: [],
  state: {
    questId: "the-inquisition", inquisition: true, instanceMode: "quest",
    gridW: 159, gridH: 257, blockedCells: {},
    raidEnabled: false, influencedChance: 0, fiendishChance: 0,
    players: [], mobs: [], pendingSpawns: [],
    spawnAreas: JSON.parse(JSON.stringify(INQ.INQ_SPAWN_AREAS)),
    teleports: JSON.parse(JSON.stringify(INQ.INQ_TELEPORTS)),
    throneEntries: { "demon-forge": { x: 13, y: 34 }, "crystals-cave": { x: 29, y: 118 } },
    ushuriel: { room: { x1: 95, y1: 8, x2: 113, y2: 20 }, bossCell: { x: 107, y: 14 },
      slug: "ushuriel", access: "inquisition-crystals-cave", toThrone: "crystals-cave",
      outfitAddon: 1,
      corpseMs: 120000, alive: false, respawnAt: 0 },
    expelled: [],
  },
});
const init = E.initializeAuthority(JSON.parse(JSON.stringify(mkDescriptor())), "inq-test", Date.now());
let auth = init.authority;
must(auth && auth.inquisition === true, "authority sem flag inquisition");
must(Array.isArray(auth.inqAreas) && auth.inqAreas.length === INQ.INQ_SPAWN_AREAS.length,
  "authority deve carregar todas as " + INQ.INQ_SPAWN_AREAS.length + " áreas de respawn");
must(auth.inqTeleports.length === INQ.INQ_TELEPORTS.length, "teleportes não chegaram na authority");
must(auth.inqThrones["demon-forge"] && auth.inqThrones["crystals-cave"], "thrones ausentes");
must(auth.inqUshuriel && auth.inqUshuriel.slug === "ushuriel" &&
  auth.inqUshuriel.access === "inquisition-crystals-cave", "ushuriel mal configurado");
must(auth.inqAreas.every((a) => Array.isArray(a.slots) && a.slots.length === a.count),
  "cada área deve ter exatamente `count` slots");

const advance = (ms) => E.advanceAuthorityState(init, ms, Date.now(), null,
  { inPlace: true, rawState: true });
const join = (id, accId, cx, cy) => {
  const pl = mkPlayer(id, accId, cx, cy);
  pl.partyKey = "inq:" + accId;
  pl.cx = cx; pl.cy = cy;
  pl.x = (cx + .5) / 159; pl.y = (cy + .5) / 257;
  pl.sx = pl.x; pl.sy = pl.y;
  auth.players.push(pl);
  return pl;
};

/* 1) Slot respawn: primeiro tick nasce todos os slots + Ushuriel. */
advance(400);
must(auth.mobs.some((m) => m.boss && m.slug === "ushuriel"), "Ushuriel não nasceu no bossCell");
const totalSlots = auth.inqAreas.reduce((s, a) => s + a.slots.length, 0);
must(auth.mobs.filter((m) => !m.boss).length === totalSlots,
  "todas as " + totalSlots + " vagas devem nascer no primeiro avanço (achou " +
  auth.mobs.filter((m) => !m.boss).length + ")");
const ush = auth.mobs.find((m) => m.boss);
must(ush.cx === 107 && ush.cy === 14, "Ushuriel deve nascer no bossCell {107,14}");

/* slots marcados com mobId; pools por área (path3 tem juggernaut com peso baixo). */
const p3 = auth.inqAreas.find((a) => a.id === "p3-1");
must(p3.pool.some((e) => e.slug === "juggernaut" && e.w < 3),
  "path3 deve ter juggernaut com incidência menor");
must(auth.mobs.filter((m) => m._inqArea === "p3-1").every((m) =>
  ["behemoth", "gargoyle", "juggernaut"].includes(m.slug)), "path3 spawnou slug fora do pool");

/* 2) Respawn 45s: matar um mob de slot → renasce só após 45s. */
const victim = auth.mobs.find((m) => !m.boss && m._inqArea === "df");
const dfArea = auth.inqAreas.find((a) => a.id === "df");
const slot = dfArea.slots[victim._inqSlot];
victim.hp = 0;
advance(400);
must(slot.respawnAt > 0, "slot morto deve agendar respawn");
const dfCount = () => auth.mobs.filter((m) => m._inqArea === "df" && m.hp > 0).length;
must(dfCount() === 19, "DF deve ficar com 19 vivos após a morte");
advance(4000);
must(dfCount() === 19, "respawn NÃO pode ocorrer antes de 45s");
/* Empurra o relógio do slot para além dos 45s (simular 45s de combate no
 * engine é pesado — a branch de respawn é a mesma). */
slot.respawnAt = Date.now() - 1;
advance(400);
must(dfCount() === 20, "respawn deve repor o slot após 45s");

/* 3) Teleporte de célula: pisar na saída da DF warpa para o path2. */
const me = join(1, 9, 13, 34);
const place = (pl, cx, cy) => {
  pl.cx = cx; pl.cy = cy;
  pl.x = (cx + .5) / 159; pl.y = (cy + .5) / 257;
  pl.sx = pl.x; pl.sy = pl.y; pl._inqTeleAt = 0;
};
/* A IA de hunt continua andando dentro do mesmo avanço — a prova do warp
 * é a REGIÃO de destino (o cell exato sai do alcance em poucos passos). */
const inBox = (pl, x1, y1, x2, y2) =>
  pl.cx >= x1 && pl.cx <= x2 && pl.cy >= y1 && pl.cy <= y2;
place(me, 13, 60);
advance(400);
must(inBox(me, 44, 50, 50, 54), "saída da DF deve warpar para ~{46,52} (path2), foi " + me.cx + "," + me.cy);
/* cooldown anti-loop: o destino pisa num teleporte? (46,52) não é tele — ok.
 * Reabastece _inqTeleAt e testa tele de path2→path3. */
place(me, 107, 35);
advance(400);
must(inBox(me, 134, 85, 141, 91), "saída do path2 deve warpar para ~{137,88} (path3), foi " + me.cx + "," + me.cy);
place(me, 137, 23);
advance(400);
must(inBox(me, 95, 12, 100, 16), "saída do path3 deve warpar para a sala do Ushuriel ~{97,14}, foi " + me.cx + "," + me.cy);

/* 4) Kill do Ushuriel: instância NÃO termina; acesso + corpo-teleporte. */
const other = join(2, 10, 96, 15);   // conta 2, dentro da sala
place(me, 13, 34);                   // conta 1, FORA da sala (Demon Forge)
ush.hp = 0;
advance(400);
must(auth.ended !== true, "a instância global não pode terminar no kill do Ushuriel");
must(auth.inqUshuriel.corpse && auth.inqUshuriel.corpse.expiresAt > 0,
  "corpo do Ushuriel deve virar teleporte com expiresAt");
must(other.p.bossAccess["inquisition-crystals-cave"] === true,
  "quem está na sala deve ganhar acesso à Crystals Cave");
must(me.p.bossAccess["inquisition-crystals-cave"] !== true,
  "quem está FORA da sala não ganha o acesso");
must(other.p.wardrobe && other.p.wardrobe.outfits &&
  other.p.wardrobe.outfits["demon-hunter-m"] === 1,
  "kill do Ushuriel deve liberar Demonhunter addon 1 para quem está na sala");
must(!(me.p.wardrobe && me.p.wardrobe.outfits &&
  me.p.wardrobe.outfits["demon-hunter-m"] >= 1),
  "quem está fora da sala não ganha o addon 1");
must(INQ.INQ_USHURIEL.outfitAddon === 1,
  "USHURIEL do servidor deve conceder outfitAddon 1");

/* 5) Corpo-teleporte: pisar na célula do corpo → Crystals Cave. */
place(other, auth.inqUshuriel.corpse.x, auth.inqUshuriel.corpse.y);
advance(400);
must(inBox(other, 27, 116, 33, 122),
  "corpo-teleporte deve levar para a Crystals Cave ~{29,118}, foi " + other.cx + "," + other.cy);

/* 6) Janela de 120s fecha → corpo some → Ushuriel resurge. (Simular 121s
 * reais de combate é pesado no engine — a transição é testada empurrando
 * o relógio para além do expiresAt, mesma branch do tick.) */
auth.inqUshuriel.corpse.expiresAt = auth.clock - 1;
auth.inqUshuriel.respawnAt = auth.clock - 1;
advance(400);
must(!auth.inqUshuriel.corpse, "corpo deve sumir após a janela de 120s");
must(auth.inqUshuriel.alive === true, "Ushuriel deve resurgir após a janela");
must(auth.mobs.some((m) => m.boss && m.slug === "ushuriel" && m.hp > 0),
  "Ushuriel vivo deve estar de volta na sala");

/* 7) Morte = expulso (não wipe): char a 0 hp sai do roster; a projeção de
 * save (`p`) sai UMA vez via `characters` do próprio avanço (o materialize
 * embutido drena e solta o p — pouch/exp/acesso vão para o save). */
me.p.hp = 0;
const killRes = advance(400);
must(!auth.players.some((pl) => String(pl.id) === "1"), "char morto deve sair do roster");
const exp = auth.inqExpelled.find((e) => String(e.id) === "1");
must(exp && exp.accountId === 9 && exp.saved === true,
  "expulso deve estar marcado e já projetado (saved)");
must(auth.ended !== true, "instância nunca termina por wipe");
const expelledOut = (killRes.characters || []).filter((ch) => Number(ch.id) === 1);
must(expelledOut.length === 1 && JSON.parse(expelledOut[0].data).hp === 0,
  "o `p` do expulso deve projetar uma vez com hp=0 no characters do tick");

/* 8) Segunda materialização: nada novo projeta (p solto, saved round-trip). */
const mat = E.materializeAuthority(init);
const savedChars = (mat.characters || []).filter((ch) => Number(ch.id) === 1);
must(savedChars.length === 0,
  "expulso já projetado não pode ressalvar na próxima materialização");
must(auth.inqExpelled.find((e) => e.id === "1").p === null,
  "`p` do expulso deve ser solto após projetar (não infla o blob)");

/* 9) materialize round-trips os campos inq + inqRender. */
must(mat.state && mat.state.inquisition === true, "state sem flag inquisition");
must(Array.isArray(mat.state.spawnAreas) && mat.state.spawnAreas.length ===
  INQ.INQ_SPAWN_AREAS.length, "spawnAreas deve round-tripar");
must(mat.state.teleports.length === INQ.INQ_TELEPORTS.length, "teleports deve round-tripar");
must(mat.state.throneEntries["crystals-cave"], "throneEntries deve round-tripar");
must(mat.state.ushuriel && mat.state.ushuriel.slug === "ushuriel", "ushuriel deve round-tripar");
must(Array.isArray(mat.state.expelled) && mat.state.expelled.length === 1,
  "expelled deve round-tripar");
must(mat.state.inqRender && Array.isArray(mat.state.inqRender.teleports) &&
  mat.state.inqRender.teleports.length === INQ.INQ_TELEPORTS.length,
  "inqRender.teleports ausente para o overlay do cliente");

/* 10) Reidratação: descriptor materializado → novo authority mantém inq. */
const re = E.initializeAuthority(JSON.parse(JSON.stringify(mat)), "inq-test", Date.now());
must(re.authority.inquisition === true &&
  re.authority.inqAreas.length === INQ.INQ_SPAWN_AREAS.length,
  "reidratação perdeu a configuração da Inquisition");
must(re.authority.inqUshuriel.alive === true, "reidratação deve manter ushuriel.alive");
must(re.authority.inqExpelled.length === 1 && re.authority.inqExpelled[0].saved === true,
  "expulso já projetado não pode ressalvar");

/* 11) Reward escopado por conta: matança divide só dentro da partyKey
 * (âncora = alvo do mob / vivo mais próximo — a outra conta fica longe). */
const killMob = auth.mobs.find((m) => !m.boss && m.hp > 0 && m._inqArea === "p2-1");
must(killMob, "sem mob em p2-1 para o teste de escopo");
const p1 = join(3, 20, 29, 118);                                   // Crystals Cave (sem mobs)
const p2 = join(4, 30, 31, 118);                                   // idem — outra conta
advance(400);   // normaliza p.exp dos dois (piso do nível) antes do kill
const expBefore = [p1.p.exp || 0, p2.p.exp || 0];
place(p1, Number(killMob.cx) + 1, Number(killMob.cy));             // cola no mob
killMob.hp = 0;
advance(400);
must((p1.p.exp || 0) > expBefore[0], "a conta engajada deve receber a exp");
must((p2.p.exp || 0) === expBefore[1], "a conta estranha NÃO pode receber a exp");

/* ---------------- controller: enter/leave/state/share ---------------- */
(async () => {
  const savedChars = [];
  const chars = [
    { id: 11, account_id: 9, level: 150, name: "Alfa", voc: "knight", hp: 5000,
      data: { id: "11", name: "Alfa", voc: "knight", level: 150, hp: 5000, mp: 200,
        bossAccess: { "inquisition-demon-forge": true } } },
    { id: 12, account_id: 9, level: 99, name: "Beta", voc: "druid", hp: 3000,
      data: { id: "12", name: "Beta", voc: "druid", level: 99, hp: 3000, mp: 600,
        bossAccess: { "inquisition-demon-forge": true } } },
    { id: 13, account_id: 9, level: 150, name: "Gama", voc: "sorcerer", hp: 3000,
      data: { id: "13", name: "Gama", voc: "sorcerer", level: 150, hp: 3000, mp: 700,
        bossAccess: {} } },
    { id: 14, account_id: 9, level: 150, name: "Delta", voc: "paladin", hp: 4000,
      data: { id: "14", name: "Delta", voc: "paladin", level: 150, hp: 4000, mp: 500,
        bossAccess: { "inquisition-complete": true } } },
    { id: 15, account_id: 50, level: 150, name: "Echo", voc: "knight", hp: 5000,
      data: { id: "15", name: "Echo", voc: "knight", level: 150, hp: 5000, mp: 200,
        bossAccess: {} } },
  ];
  let row = null;
  const sysChars = [];   // placeholder da conta de sistema (active_character_id NOT NULL)
  const db = {
    findAccountByLogin: async (l) => l === INQ.INQ_SYSTEM_LOGIN ? { id: 777 } : null,
    createAccount: async () => ({ id: 777 }),
    charactersOf: async (accId) => accId === 777 ? sysChars
      : chars.filter((c) => c.account_id === Number(accId)),
    createCharacter: async (accId, name, voc, level, data) => {
      const c = { id: 9001, account_id: Number(accId), name, voc, level, data };
      sysChars.push(c); return c;
    },
    findCharacter: async (id) => chars.find((c) => c.id === Number(id)) ||
      sysChars.find((c) => c.id === Number(id)),
    findAccountByToken: async (t) => t === "t9" ? acc : null,
    updateCharacter: async (id, voc, level, data) => {
      const c = chars.find((x) => x.id === Number(id));
      if (c) { c.voc = voc; c.level = level; c.data = data; }
      return c;
    },
    instanceGet: async (accId) => accId === 777 ? row : null,
    instanceReplaceForced: async (accId, instId, fields, stateJson) => {
      row = Object.assign({ account_id: accId, instance_id: instId, version: 1,
        status: "active", saved_at: new Date(), started_at: new Date(),
        worker_cursor_at: new Date(), worker_total_ms: 0, state: stateJson }, fields);
      return { ok: true, instance: row };
    },
    instanceAuthorityTick: async (accId, expected, now, maxStep, fn, lease, opts) => {
      const parsed = JSON.parse(row.state);
      const hotAuth = opts && opts.hotAuth;
      const hot = hotAuth && hotAuth.peek ? hotAuth.peek(row) : null;
      const out = fn(parsed, 1, now, hot) || {};
      const st = out.state || parsed;
      row.state = typeof st === "string" ? st : JSON.stringify(st);
      row.version = (row.version || 0) + 1;
      return { ok: true, characters: out.characters || [], instance: row };
    },
    instanceEnd: async () => ({ ok: true }),
  };
  const hot = new Map();
  /* Espelha instanceHotAuthApi: peek semear=nil; get devolve o descritor
   * vivo cacheado (mutações join/leave caem in-place nele). */
  const hotAuthApi = () => ({
    peek: (r) => hot.get(r && r.instance_id) || null,
    get: async (r) => hot.get(r && r.instance_id) || null,
  });
  const ctrl = INQ.createInquisitionController({
    getDb: () => db, staticDir: game,
    engine: { initializeAuthority: E.initializeAuthority,
      materializeAuthority: E.materializeAuthority, maxStats: E.maxStats,
      rewardChestAdd: E.rewardChestAdd },
    StateCodec, hotAuthApi,
    serialize: (k, fn) => fn(),
    cacheSet: (id, d) => hot.set(id, d), cacheGet: (id) => hot.get(id) || null,
    newToken: () => "inq-inst-" + Math.floor(Math.random() * 1e9),
    cloneJson: (o) => JSON.parse(JSON.stringify(o)),
    publishInstanceForRow: async () => {},
    markViewer: () => {},
    endOwnActiveInstance: async () => {},
  });
  const acc = { id: 9, gold: 1000, vip_until: 0 };

  /* ensure cria a instância global na conta de sistema. */
  const ensured = await ctrl.ensure(db);
  assert.ok(ensured.ok && ensured.instanceId, "ensure deve criar a instância global");
  assert.equal(ensured.hostAccountId, 777);
  assert.equal(row.kind, "quest");
  assert.equal(row.instance_mode, "quest");
  assert.equal(row.active_character_id, 9001,
    "a conta de sistema precisa de char placeholder (coluna NOT NULL)");
  const stored = StateCodec.decodeInstanceRow(row);
  assert.equal(stored.questId, "the-inquisition");
  assert.ok(stored.state.inquisition === true && stored.state.gridW === 159,
    "descriptor salvo sem config da Inquisition");

  /* Enter: conta sem nenhum char com acesso → INQ_ACCESS; char_ids
   * explícito valida nível; trono trancado → INQ_THRONE; sem char_ids →
   * a party inteira apta entra (acesso é da CONTA). */
  const acc2 = { id: 50, gold: 0, vip_until: 0 };
  let r = await ctrl.enter(db, acc2, { throne: "demon-forge" });
  assert.equal(r.body.error, "INQ_ACCESS",
    "conta sem nenhum char com acesso deve ser barrada");
  r = await ctrl.enter(db, acc, { throne: "demon-forge", char_ids: [12] });
  assert.equal(r.body.error, "INQ_LEVEL", "char nível <100 explícito deve ser barrado");
  r = await ctrl.enter(db, acc, { throne: "the-vats" });
  assert.equal(r.body.error, "INQ_THRONE", "trono trancado deve ser barrado");
  /* Char 13 sem acesso próprio entra — a conta tem acesso pelo char 11. */
  r = await ctrl.enter(db, acc, { throne: "demon-forge" });
  assert.ok(r.code === 200 && r.body.ok, "enter da party inteira deve entrar");
  assert.ok(ctrl.sharedForAccount(9), "conta deve ficar bound à instância global");
  let st = ctrl.stateFor(acc);
  assert.ok(st.bound && st.instanceId, "stateFor deve reportar a conta dentro");
  assert.deepEqual([...st.charsInside].sort(), [11, 13, 14],
    "party inteira apta deve entrar (11,13,14 — char 12 é lvl 99)");
  assert.equal(st.thrones.length, 7, "stateFor deve listar os 7 tronos");
  assert.equal(st.thrones.filter((t) => t.locked).length, 5,
    "5 tronos devem estar trancados (só demon-forge e crystals-cave abertos)");
  const dfT = st.thrones.find((t) => t.id === "demon-forge");
  assert.equal(dfT.inside, 3, "demon-forge deve contar os 3 chars no entry");
  assert.ok(dfT.monsters.includes("juggernaut") && dfT.monsters.includes("ushuriel"),
    "monstros da demon-forge devem incluir o pool + o boss Ushuriel");
  const ccT = st.thrones.find((t) => t.id === "crystals-cave");
  assert.equal(ccT.inside, 0, "crystals-cave deve começar vazia");
  assert.ok(ccT.monsters.includes("crystal-spider") && ccT.monsters.includes("hand-of-cursed-fate"),
    "monstros da crystals-cave devem vir do pool cc-*");

  /* Os chars entraram no roster vivo do descriptor salvo. */
  const after = StateCodec.decodeInstanceRow(row);
  assert.ok((after.authority.players || []).length === 3,
    "join deve injetar os 3 chars no authority");
  assert.ok((after.authority.players || []).every((pl) =>
    Number(pl.accountId) === 9 && String(pl.partyKey) === "inq:9"),
    "join deve injetar com accountId/partyKey no authority");
  assert.ok((after.state.players || []).some((pl) => String(pl.id) === "11"),
    "materialize deve espelhar o char em state.players");
  assert.ok((after.members || []).some((m) => String(m.id) === "11"),
    "materialize deve espelhar o char em members (resume do cliente)");

  /* Posição de entrada: dentro da Demon Forge (entry local {13,34}). */
  const pl = after.authority.players.find((x) => String(x.id) === "11");
  assert.equal(pl.cx, 13); assert.equal(pl.cy, 34);

  /* Double-enter → INQ_ALREADY_IN. */
  r = await ctrl.enter(db, acc, { throne: "demon-forge" });
  assert.equal(r.body.error, "INQ_ALREADY_IN");

  /* Leave: char sai do roster e projeta o save. */
  r = await ctrl.leave(db, acc);
  assert.ok(r.body.ok, "leave deve sair");
  assert.ok(!ctrl.sharedForAccount(9), "conta deve sair do share");
  const left = StateCodec.decodeInstanceRow(row);
  assert.ok(!(left.authority.players || []).some((x) => String(x.id) === "11"),
    "leave deve remover o char do roster");

  /* OTBM mudou de dimensão → ensure encerra a row velha (drenando os
   * players) e recria a instância global com a grade fresca. */
  r = await ctrl.enter(db, acc, { throne: "demon-forge", char_ids: [11] });
  assert.ok(r.code === 200, "re-enter para o cenário de mapa mudado");
  const stale = JSON.parse(row.state);
  stale.state.gridH = 149;   // grade da versão anterior do OTBM
  row.state = JSON.stringify(stale);
  row.version++;
  hot.clear();               // cache morre junto com o processo (restart)
  const idBefore = ctrl.getInstanceId();
  /* Controller novo = processo reiniciado: ensure reidrata do banco,
   * detecta a grade velha e recria. */
  const ctrl2 = INQ.createInquisitionController({
    getDb: () => db, staticDir: game,
    engine: { initializeAuthority: E.initializeAuthority,
      materializeAuthority: E.materializeAuthority, maxStats: E.maxStats },
    StateCodec, hotAuthApi,
    serialize: (k, fn) => fn(),
    cacheSet: (id, d) => hot.set(id, d), cacheGet: (id) => hot.get(id) || null,
    newToken: () => "inq-inst-re" + Math.floor(Math.random() * 1e9),
    cloneJson: (o) => JSON.parse(JSON.stringify(o)),
    publishInstanceForRow: async () => {},
    markViewer: () => {},
    endOwnActiveInstance: async () => {},
  });
  const re2 = await ctrl2.ensure(db);
  assert.ok(re2.ok && re2.instanceId !== idBefore,
    "mapa mudado → instância global deve ser recriada");
  const reRow = StateCodec.decodeInstanceRow(row);
  assert.equal(reRow.state.gridH, 257, "nova row deve ter a grade do OTBM atual");
  assert.ok(!(reRow.authority.players || []).some((x) => String(x.id) === "11"),
    "recriação deve nascer com o roster vazio (chars drenados no save)");
  assert.ok(!ctrl2.sharedForAccount(9), "recriação deve nascer sem shares");

  /* Sync de spawnAreas: instância salva ANTES das áreas cc-* (11 áreas)
   * deve reconciliar para a lista completa preservando slots por id. */
  const staleInq = { authority: { inqAreas: [
    { id: "df", rect: { x1: 11, y1: 37, x2: 16, y2: 54 }, count: 20, respawnMs: 45000,
      pool: [{ slug: "hellfire-fighter", w: 4 }],
      slots: [{ mobId: "inq-df-0", respawnAt: 0 }] },
  ] } };
  must(INQ.inqAreasInSync(staleInq.authority) === false,
    "instância com áreas antigas deve acusar dessincronia");
  const staleDesc = { authority: staleInq.authority };
  INQ.syncInqAreasMutator()(staleDesc);
  must(staleDesc.authority.inqAreas.length === INQ.INQ_SPAWN_AREAS.length,
    "sync deve carregar todas as áreas (cc-* incluídas)");
  const dfSynced = staleDesc.authority.inqAreas.find((a) => a.id === "df");
  must(dfSynced.slots[0].mobId === "inq-df-0",
    "sync deve preservar mobId do slot por id+índice");
  must(staleDesc.authority.inqAreas.every((a) => a.slots.length === a.count),
    "sync deve materializar `count` slots por área");
  must(INQ.inqAreasInSync(staleDesc.authority) === true,
    "após o sync a instância deve estar em dia");

  /* Rewards: char sem completeAccess rejeita; com acesso escolhe até
   * INQ_REWARD_PICKS itens (acumulativo), vai pro Reward Chest. */
  let rw = await ctrl.chooseRewards(db, { token: "t9", char_id: 13,
    rewards: ["emerald-sword"] });
  assert.equal(rw.body.error, "INQ_NOT_FINISHED",
    "char sem inquisition-complete não pode resgatar rewards");
  rw = await ctrl.chooseRewards(db, { token: "t9", char_id: 14,
    rewards: ["emerald-sword", "royal-crossbow"] });
  assert.ok(rw.code === 200 && rw.body.ok, "resgate válido deve passar");
  assert.equal(rw.body.rewards.length, 2, "2 rewards resgatadas");
  const ch14 = chars.find((c) => c.id === 14);
  assert.ok(ch14.data.quests && ch14.data.quests["the-inquisition"] &&
    ch14.data.quests["the-inquisition"].rewards.length === 2,
    "p.quests deve acumular as rewards resgatadas");
  assert.ok(ch14.data.rewardChest || ch14.data.reward_chest,
    "os itens devem ter ido para o Reward Chest");
  rw = await ctrl.chooseRewards(db, { token: "t9", char_id: 14,
    rewards: ["warsinger-bow", "obsidian-truncheon", "hellforged-axe"] });
  assert.equal(rw.body.error, "INQ_REWARDS",
    "não pode ultrapassar o teto de " + INQ.INQ_REWARD_PICKS + " rewards");
  rw = await ctrl.chooseRewards(db, { token: "t9", char_id: 14,
    rewards: ["warsinger-bow", "obsidian-truncheon"] });
  assert.ok(rw.code === 200 && rw.body.ok, "segundo resgate até o teto deve passar");
  assert.equal(rw.body.rewards.length, 4, "acumulado deve bater o teto");
  rw = await ctrl.chooseRewards(db, { token: "t9", char_id: 14,
    rewards: ["spellbook-of-dark-mysteries"] });
  assert.equal(rw.body.error, "INQ_REWARDS", "teto atingido não aceita mais picks");

  /* index.html: scripts novos carregados. */
  const idx = fs.readFileSync(path.join(game, "index.html"), "utf8");
  assert.ok(/js\/inquisition\.js\?v=/.test(idx), "index.html sem tag do inquisition.js");
  assert.ok(/js\/ungrezz\.js\?v=/.test(idx), "index.html sem tag do ungrezz.js");

  console.log("ok: Inquisition — instância global persistente (host system, " +
    "share por conta, join/leave sob mutex), paths isolados por teleporte, " +
    "respawn 45s/slot, Ushuriel corpo-teleporte 120s + respawn + acesso à " +
    "Crystals Cave, expulso projetado uma vez, reward escopado por conta");
})().catch((e) => { console.error(e); process.exit(1); });
