"use strict";
/* Regressão: Reward Shrine da Guild Hall.
 *
 * - Catálogo: daily-reward-shrine (25721) e shiny-daily-reward-shrine
 *   (25723) viram kind "shrine" (eram "decoration") — furnitureReady
 *   aceita o kind novo (whitelist em properties.js).
 * - Live: ações "shrine" (status) e "shrine-claim" (grant) exigem sessão
 *   própria, móvel posicionado de kind shrine e alcance ≤2 SQM manhattan
 *   do footprint (mesma régua das portas). O grant em si é callback
 *   injetada (server.js) — aqui stubada; o real reusa
 *   claimDailyExerciseReward com marcadores próprios
 *   (shrineDailyRewardDay/shinyShrineRewardDay na conta,
 *   dailyRewardShrineDay/dailyRewardShinyDay no char) — cada shrine =
 *   +1 claim extra por server save, sem encostar no claim normal.
 */

const assert = require("assert");
const fs = require("fs"), path = require("path");
const { create } = require("../server/guild_hall_live");
const Catalog = require("../server/property_catalog");
const Properties = require("../server/properties");

/* ---------------- catálogo real ---------------- */
for (const id of ["daily-reward-shrine", "shiny-daily-reward-shrine"]) {
  const def = Catalog.furniture.find((d) => d.id === id);
  assert(def, "catálogo sem " + id);
  assert.equal(def.kind, "shrine", id + " deve ser kind shrine");
  assert(Properties.furnitureReady(def), id + " reprovado em furnitureReady");
  assert(def.blocking && def.placement === "floor", id + " deve bloquear no chão");
}
/* Imbuing shrines: kind "imbue" (eram "decoration"). */
for (const id of ["imbuing-shrine", "gilded-imbuing-shrine"]) {
  const def = Catalog.furniture.find((d) => d.id === id);
  assert(def, "catálogo sem " + id);
  assert.equal(def.kind, "imbue", id + " deve ser kind imbue");
  assert(Properties.furnitureReady(def), id + " reprovado em furnitureReady");
  assert(def.blocking && def.placement === "floor", id + " deve bloquear no chão");
}
/* Outras regras de kind intactas: decoration/dummy seguem válidos. */
assert(Properties.furnitureReady({ id: "x", published: true, price: 1, width: 1, height: 1,
  rotations: [0], blocking: true, kind: "decoration" }));
assert(Properties.furnitureReady({ id: "x", published: true, price: 1, width: 1, height: 1,
  rotations: [0], blocking: true, kind: "dummy" }));
assert(!Properties.furnitureReady({ id: "x", published: true, price: 1, width: 1, height: 1,
  rotations: [0], blocking: true, kind: "portal" }), "kind desconhecido deve falhar");

/* ---------------- live ---------------- */
let now = 1000, combat = null;
const points = [];
for (let y = 0; y < 6; y++) for (let x = 0; x < 6; x++) points.push({ x, y, z: 7 });
const template = { id: "small", version: 1, published: true, stage: 1, otbm: "fixture", sha256: "0".repeat(64),
  width: 6, height: 6, floor: 7, spawn: points[0], exit: points[0], services: [points[0]], walkable: points, decorable: points };
const shrineDef = { id: "daily-reward-shrine", published: true, price: 100, width: 1, height: 1,
  blocking: true, kind: "shrine", rotations: [0, 90], placement: "floor" };
const decoDef = { id: "deco", published: true, price: 100, width: 1, height: 1,
  blocking: true, kind: "decoration", rotations: [0], placement: "floor" };
const imbueDef = { id: "imbuing-shrine", published: true, price: 1250, width: 1, height: 1,
  blocking: true, kind: "imbue", rotations: [0, 90], placement: "floor" };
const hall = { guildId: 1, templateId: "small", templateVersion: 1, revision: 1, stage: 1,
  furniture: [
    { id: "s1", status: "placed", catalogId: "daily-reward-shrine", rotation: 0, x: 4, y: 4, z: 7 },
    { id: "d1", status: "placed", catalogId: "deco", rotation: 0, x: 4, y: 0, z: 7 },
    { id: "i1", status: "placed", catalogId: "imbuing-shrine", rotation: 0, x: 0, y: 5, z: 7 },
  ] };
const members = [{ guild_id: 1, account_id: 1, rank: "leader" }];
const db = {
  async findAccountByToken(token) { return token === "1" ? { id: 1 } : null; },
  async findCharacter(id) { return id === 1 ? { id, account_id: 1, name: "Char 1", voc: "knight", data: {} } : null; },
  async leaseValidate(id, holder, hash) { return holder === "holder1" && hash === "hash1"; },
  async guildMemberByAccount(id) { return members.find((m) => m.account_id === id); },
  async guildMembers(id) { return members.filter((m) => m.guild_id === id); },
  async guildHallGet() { return hall; },
  async instanceGet() { return combat; },
};
const events = [], calls = [];
const live = create({
  catalog: { releaseReady: true, dummyBonus: 0, dummyStoreBonus: 0, templates: [template], furniture: [shrineDef, decoDef, imbueDef] },
  clock: () => now, publish: (id, type, data) => events.push({ id, type, data }),
  shrineStatus: async (_db, ctx, shrineId) => { calls.push(["status", shrineId]);
    return { code: 200, body: { ok: true, shrineId, available: true, reward: { type: "wildcard", cards: 10 }, retryInMs: 7200000 } }; },
  shrineClaim: async (_db, ctx, shrineId, weapon) => { calls.push(["claim", shrineId, weapon]);
    return weapon === "boom" ? { code: 400, body: { ok: false, error: "INVALID_EXERCISE_WEAPON", msg: "Arma inválida." } }
      : { code: 200, body: { ok: true, msg: "Coletado.", shrine: { shrineId, available: false, retryInMs: 7200000 } } }; },
});
const lease = { holderId: "holder1", secretHash: "hash1" };
const send = (action, fields = {}) =>
  live.request(db, Object.assign({ token: "1", char_id: 1, action }, fields), lease);
const step = async (sid, seq, x, y) => {
  now += 200;
  const r = await send("move", { session_id: sid, sequence: seq, x, y, z: 7 });
  assert(r.body.ok, "move " + x + "," + y + ": " + JSON.stringify(r.body));
};

(async () => {
  const enter = await send("enter"); assert(enter.body.ok);
  const sid = enter.body.sessionId;

  /* Sessão + móvel + alcance validados antes do handler. */
  assert.equal((await send("shrine", { session_id: sid, furniture_id: "inexistente" })).body.error,
    "GUILD_HALL_SHRINE_INVALID");
  assert.equal((await send("shrine", { session_id: sid, furniture_id: "d1" })).body.error,
    "GUILD_HALL_SHRINE_INVALID", "móvel de outro kind não é shrine");
  /* Shrine em (4,4); spawn (0,0) → manhattan 8 → FAR. */
  assert.equal((await send("shrine", { session_id: sid, furniture_id: "s1" })).body.error,
    "GUILD_HALL_SHRINE_FAR");
  assert.equal(calls.length, 0, "handler não deve rodar sem alcance");

  /* Aproxima: (0,0)→(1,0)→(2,0)→(3,0)→(4,0) não — deco ocupa (4,0) e é
   * blocking; vai por baixo: (0,0)→(1,0)→(2,0)→(3,0)→(3,1)→(3,2)→(3,3)→(4,3).
   * distância do footprint (4,4) a (4,3) = 1 → ok. */
  let seq = 1;
  for (const [x, y] of [[1,0],[2,0],[3,0],[3,1],[3,2],[3,3],[4,3]]) await step(sid, seq++, x, y);

  /* Status: handler recebe o catalogId do móvel; resposta vai embutida
   * no snapshot como body.shrine. */
  let r = await send("shrine", { session_id: sid, furniture_id: "s1" });
  assert(r.body.ok, "status: " + JSON.stringify(r.body));
  assert.deepEqual(calls[calls.length - 1], ["status", "daily-reward-shrine"]);
  assert(r.body.shrine && r.body.shrine.available === true &&
    r.body.shrine.retryInMs === 7200000, "snapshot deve embutir body.shrine do handler");
  assert(r.body.actors, "snapshot completo preservado");

  /* Claim: repassa weapon; sucesso devolve body.shrine com o grant. */
  r = await send("shrine-claim", { session_id: sid, furniture_id: "s1", weapon: "exercise-sword" });
  assert(r.body.ok, "claim: " + JSON.stringify(r.body));
  assert.deepEqual(calls[calls.length - 1], ["claim", "daily-reward-shrine", "exercise-sword"]);
  assert.equal(r.body.shrine && r.body.shrine.msg, "Coletado.");
  assert.equal(r.body.shrine.shrine.available, false, "pós-claim marca indisponível");

  /* Falha do handler (ex.: arma inválida) devolve o corpo cru — sem
   * snapshot — e o cliente trata via status/toast. */
  r = await send("shrine-claim", { session_id: sid, furniture_id: "s1", weapon: "boom" });
  assert.equal(r.code, 400);
  assert.equal(r.body.error, "INVALID_EXERCISE_WEAPON");

  /* Sem sessão própria a ação nem chega ao handler. */
  r = await send("shrine", { session_id: "errado", furniture_id: "s1" });
  assert.equal(r.body.error, "GUILD_HALL_SESSION_LOST");

  /* ---------------- Imbuing Shrine (ação "imbue") ----------------
   * Gate idêntico (sessão + móvel + alcance ≤2) mas sem handler de
   * grant — o servidor só confirma o acesso; o bônus de +12h é aplicado
   * pelo cliente ao abrir o modal com viaShrine. */
  assert.equal((await send("imbue", { session_id: sid, furniture_id: "inexistente" })).body.error,
    "GUILD_HALL_IMBUE_INVALID");
  assert.equal((await send("imbue", { session_id: sid, furniture_id: "d1" })).body.error,
    "GUILD_HALL_IMBUE_INVALID", "móvel de outro kind não é imbue");
  assert.equal((await send("imbue", { session_id: sid, furniture_id: "s1" })).body.error,
    "GUILD_HALL_IMBUE_INVALID", "reward shrine não é imbue");
  /* Shrine imbue em (0,5); player em (4,3) → manhattan 6 → FAR. */
  assert.equal((await send("imbue", { session_id: sid, furniture_id: "i1" })).body.error,
    "GUILD_HALL_IMBUE_FAR");
  /* Caminha até (1,4): distância do footprint (0,5) = 2 → ok. */
  for (const [x, y] of [[3,3],[2,3],[1,3],[1,4]]) await step(sid, seq++, x, y);
  r = await send("imbue", { session_id: sid, furniture_id: "i1" });
  assert(r.body.ok, "imbue: " + JSON.stringify(r.body));
  assert(r.body.imbue && r.body.imbue.ok === true &&
    r.body.imbue.shrineId === "imbuing-shrine" && r.body.imbue.furnitureId === "i1",
    "snapshot deve embutir body.imbue");
  r = await send("imbue", { session_id: "errado", furniture_id: "i1" });
  assert.equal(r.body.error, "GUILD_HALL_SESSION_LOST");

  /* ---------------- asserts de fonte ---------------- */
  const serverSrc = fs.readFileSync(path.join(__dirname, "..", "server", "server.js"), "utf8");
  assert(serverSrc.includes("shrineStatus: guildHallShrineStatus") &&
    serverSrc.includes("shrineClaim: guildHallShrineClaim"),
    "server: handlers de shrine não injetados no GUILD_HALL_LIVE");
  assert(serverSrc.includes('"daily-reward-shrine"') && serverSrc.includes('"shiny-daily-reward-shrine"'),
    "server: SHRINE_REWARD_DEFS sem os dois itens");
  assert(serverSrc.includes("spec.accountDayField") && serverSrc.includes("spec.charDayField") &&
    serverSrc.includes("spec.lease"),
    "server: claimDailyExerciseReward sem spec de shrine (dayFields + lease)");
  assert(serverSrc.includes("accountCosmeticsObj(acc)") && serverSrc.includes("[accountDayField]"),
    "server: claim deve ler/marcar cosmetics[accountDayField]");

  const liveSrc = fs.readFileSync(path.join(__dirname, "..", "server", "guild_hall_live.js"), "utf8");
  assert(liveSrc.includes('body.action === "shrine" || body.action === "shrine-claim"'),
    "live: ações shrine ausentes");
  assert(liveSrc.includes("GUILD_HALL_SHRINE_FAR") && liveSrc.includes("GUILD_HALL_SHRINE_INVALID"),
    "live: erros de shrine ausentes");
  assert(liveSrc.includes('body.action === "imbue"') &&
    liveSrc.includes("GUILD_HALL_IMBUE_FAR") && liveSrc.includes("GUILD_HALL_IMBUE_INVALID"),
    "live: ação/erros de imbue ausentes");
  assert(liveSrc.includes("Properties.footprint(item, def)"),
    "live: alcance deve medir o footprint do móvel");

  const worldSrc = fs.readFileSync(path.join(__dirname, "..", "game", "js", "guild-hall-world.js"), "utf8");
  assert(worldSrc.includes("guildHallShrineAt") && worldSrc.includes("guildHallShrineInteract"),
    "cliente: clique/hover da shrine não ligado no world");
  assert(worldSrc.includes("guildHallImbueShrineAt") && worldSrc.includes("guildHallImbueShrineInteract"),
    "cliente: clique/hover da imbuing shrine não ligado no world");
  /* "!" de ação (gh-dummy-tip, mesmo do dummy) deve cobrir shrine+imbue. */
  const hoverIdx = worldSrc.indexOf("tipState(over)");
  const hoverBlock = hoverIdx >= 0 ? worldSrc.slice(Math.max(0, hoverIdx - 600), hoverIdx) : "";
  assert(hoverBlock.includes("guildHallShrineAt") && hoverBlock.includes("guildHallImbueShrineAt"),
    "cliente: o '!' do cursor (gh-dummy-tip) deve aparecer sobre shrine e imbuing shrine");
  const shrineSrc = fs.readFileSync(path.join(__dirname, "..", "game", "js", "guild-hall-shrine.js"), "utf8");
  assert(shrineSrc.includes('"shrine"') && shrineSrc.includes('"shrine-claim"') &&
    shrineSrc.includes("Coletar Recompensa") && shrineSrc.includes("Tempo restante:"),
    "cliente: menu da shrine incompleto");
  /* Coleta livre de arma: o select da shrine lista TODAS as exercise
   * weapons (DAILY_REWARD_WEAPONS), não só as da vocação. */
  assert(shrineSrc.includes("DAILY_REWARD_WEAPONS"),
    "cliente: select de arma da shrine deve listar todas as weapons, não só as da vocação");
  assert(shrineSrc.includes('"imbue"') && shrineSrc.includes("Imbuir") &&
    shrineSrc.includes("openImbueModal(true)"),
    "cliente: menu da imbuing shrine deve abrir o modal com viaShrine");

  /* +12h de bônus: const no cliente + repasse nos applies + cap do
   * sanitizer do servidor precisa comportar 20h+12h (36h com margem). */
  const imbSrc = fs.readFileSync(path.join(__dirname, "..", "game", "js", "imbuement.js"), "utf8");
  assert(imbSrc.includes("IMB_SHRINE_BONUS_MS") && imbSrc.includes("12 * 3600 * 1000") &&
    /imbAdd\(p, slot, key, tier, protection, bonusMs\)/.test(imbSrc) &&
    /imbAddTc\(p, slot, key, tier, bonusMs\)/.test(imbSrc),
    "imbuement.js: bônus de +12h não parametrizado nos applies");
  const imbUiSrc = fs.readFileSync(path.join(__dirname, "..", "game", "js", "imbuement-ui.js"), "utf8");
  assert(imbUiSrc.includes("viaShrine") && imbUiSrc.includes("IMB_SHRINE_BONUS_MS"),
    "imbuement-ui.js: flag viaShrine ausente");
  const engSrc = fs.readFileSync(path.join(__dirname, "..", "server", "authoritative_engine.js"), "utf8");
  assert(engSrc.includes("REST_MAX=36*3600*1000"),
    "engine: cap de rest deve ser 36h (20h base + 12h shrine + margem)");

  const idx = fs.readFileSync(path.join(__dirname, "..", "game", "index.html"), "utf8");
  assert(/js\/guild-hall-shrine\.js\?v=/.test(idx), "index.html sem tag do guild-hall-shrine.js");

  console.log("ok: Shrines da GH — reward (kind shrine, grant com marcadores próprios) e " +
    "imbuing (kind imbue, gate live + bônus +12h cliente-side, REST_MAX 36h)");
})().catch((e) => { console.error(e); process.exit(1); });
