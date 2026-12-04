"use strict";

const assert = require("assert"), fs = require("fs"), path = require("path"), vm = require("vm");
const stored = new Map(), calls = [];
let identity = "session:1", failRequest = true;
const node = { textContent: "" };
const w = { identity, generation: 7, characterId: 1, canManage: true, preview: false, actors: new Map(),
  root: { querySelector: () => node }, data: { ok: true, streamId: "one", sequence: 3, nextMoveSequence: 2,
    template: { id: "small" }, hall: { guildId: 1, revision: 1, furniture: [] } } };
const ctx = { fixture: w, G: { p: { id: 1 } }, performance: { now: () => 100 }, crypto: require("crypto").webcrypto,
  guildHallIdentity: () => identity, accountLeaseAccountId: () => "account-1", accountLeaseFields: () => ({ holder_id: "holder" }),
  sessionStorage: { getItem: (k) => stored.get(k), setItem: (k, v) => stored.set(k, v), removeItem: (k) => stored.delete(k) },
  guildApi: async (method, route, body) => { calls.push(JSON.parse(JSON.stringify(body))); if (failRequest) throw new Error("network"); return { status: 200, data: { ok: true } }; },
};
vm.createContext(ctx);
for (const file of ["guild-hall-world.js", "guild-hall-editor.js", "guild-hall-training.js"]) vm.runInContext(fs.readFileSync(path.join(__dirname, "../game/js", file), "utf8"), ctx);
vm.runInContext("GUILD_HALL_WORLD = fixture; GUILD_HALL_WORLD_GENERATION = 7;", ctx);
const template = { floor: 7, walkable: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 2, y: 0 }, { x: 0, y: 1 }, { x: 1, y: 1 }, { x: 2, y: 1 }] };
const def = { id: "a", width: 1, height: 1, blocking: true };
let route = ctx.guildHallPath(template, { furniture: [] }, [def], { x: 0, y: 0 }, { x: 2, y: 0 });
assert.equal(route.length, 2);
route = ctx.guildHallPath(template, { furniture: [{ catalogId: "a", x: 1, y: 0, status: "placed", rotation: 0 }] }, [def], { x: 0, y: 0 }, { x: 2, y: 0 });
assert.equal(route.length, 4); assert(route.every((p) => p.x !== 1 || p.y !== 0));
assert.equal(ctx.guildHallPath(template, { furniture: [] }, [], { x: 0, y: 0 }, { x: 99, y: 99 }).length, 0);
assert(ctx.guildHallWorldCurrent(w));
identity = "other:1"; assert(!ctx.guildHallWorldCurrent(w)); identity = w.identity;
ctx.guildHallWorldApply(w, { ok: true, streamId: "one", sequence: 2, nextMoveSequence: 4, actors: [], hall: { guildId: 1, revision: 1 } });
assert.equal(w.data.sequence, 3); assert.equal(w.data.nextMoveSequence, 4);
ctx.guildHallWorldApply(w, { ok: true, streamId: "one", sequence: 4, nextMoveSequence: 4, canManage: false,
  template: { id: "small" }, actors: [{ characterId: 1, x: 2, y: 1 }], hall: { guildId: 1, revision: 2, furniture: [] } });
assert.equal(w.data.sequence, 4); assert.equal(w.actors.size, 1); assert.equal(w.canManage, false);
ctx.guildHallWorldCall = async () => w.data;
(async () => {
  w.canManage = true;
  await ctx.guildHallEditorCommand(w, "buy", { catalog_id: "dummy", quantity: 1 });
  assert.equal(calls.length, 1); assert.equal(stored.size, 1); const id = calls[0].request_id;
  await ctx.guildHallEditorCommand(w, "buy", { catalog_id: "dummy", quantity: 1 });
  assert.equal(calls.length, 1);
  failRequest = false;
  await ctx.guildHallEditorCommand(w, "retry");
  assert.equal(calls.length, 2); assert.equal(calls[1].request_id, id); assert.equal(stored.size, 0);
  assert.equal(calls[1].expected_revision, 2);
  w.preview = true; await ctx.guildHallEditorCommand(w, "buy", { catalog_id: "dummy", quantity: 1 }); assert.equal(calls.length, 2);
  w.preview = false; w.canManage = false; await ctx.guildHallEditorCommand(w, "buy", { catalog_id: "dummy", quantity: 1 }); assert.equal(calls.length, 2);
  w.canManage = true;
  w.preview = true; w.moving = false; w.path = [{ x: 5, y: 5 }];
  w.data.self = { characterId: 1, x: 4, y: 5, facing: "s" };
  w.actors.set(1, { characterId: 1, x: 4, y: 5, fromX: 4, fromY: 5, at: 0 });
  ctx.guildHallWorldWalkPreview(w);
  assert.equal(w.data.self.x, 5); assert.equal(w.data.self.facing, "e");
  assert.equal(w.actors.get(1).x, 5); assert.equal(w.actors.get(1).fromX, 4);
  const tpl = { spawn: { x: 0, y: 0 }, exit: { x: 0, y: 1 }, services: [], floor: 7,
    walkable: [{ x: 0, y: 0 }, { x: 0, y: 1 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 2, y: 0 }, { x: 2, y: 1 }],
    decorable: [{ x: 0, y: 0 }, { x: 0, y: 1 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 2, y: 0 }, { x: 2, y: 1 }], wallSlots: [{ x: 3, y: 0 }] };
  const defs = [{ id: "d1", width: 1, height: 1, placement: "floor", rotations: [0], blocking: true },
    { id: "w1", width: 1, height: 1, placement: "wall", rotations: [0], blocking: false }];
  w.definitions = defs; w.data.template = tpl;
  w.data.hall.furniture = [{ id: "f1", catalogId: "d1", status: "placed", x: 1, y: 0, rotation: 0 }];
  /* guildHallPlacementCheck retorna null (válido) ou o motivo da recusa. */
  const ghost = (def, x, y, item) => !ctx.guildHallPlacementCheck(w, item || { id: "f2", catalogId: def.id, status: "stored", rotation: 0 }, def, x, y, 4, 4);
  assert(ghost(defs[0], 2, 0), "célula decorable livre aceita");
  assert(!ghost(defs[0], 1, 0), "célula ocupada recusa");
  /* Spawn/exit são mobiliáveis: a entrada nasce na adjacente livre e o
   * serviço é usável por alcance — não existem mais células protegidas. */
  assert(ghost(defs[0], 0, 0), "spawn mobiliável — entrada cai na adjacente");
  assert(ghost(defs[0], 0, 1), "exit mobiliável — usável pela adjacente");
  assert(ghost(defs[1], 3, 0), "wall slot aceita item de parede");
  assert(!ghost(defs[1], 2, 0), "parede fora do slot recusa");
  assert(!ghost(defs[0], 9, 9), "fora do mapa recusa");
  assert(!ctx.guildHallPlacementCheck(w, w.data.hall.furniture[0], defs[0], 1, 0, 4, 4), "mover o próprio item não colide consigo");
  /* Animação de mobília: frame escolhido pelo relógio global com wrap. */
  const anim = { frames: 4, durations: [100, 200, 300, 400], total: 1000 };
  assert.equal(ctx.guildHallAnimFrame(anim, 0), 0);
  assert.equal(ctx.guildHallAnimFrame(anim, 99), 0);
  assert.equal(ctx.guildHallAnimFrame(anim, 100), 1);
  assert.equal(ctx.guildHallAnimFrame(anim, 299), 1);
  assert.equal(ctx.guildHallAnimFrame(anim, 300), 2);
  assert.equal(ctx.guildHallAnimFrame(anim, 599), 2);
  assert.equal(ctx.guildHallAnimFrame(anim, 600), 3);
  assert.equal(ctx.guildHallAnimFrame(anim, 999), 3);
  assert.equal(ctx.guildHallAnimFrame(anim, 1000), 0, "loop volta ao frame 0");
  assert.equal(ctx.guildHallAnimFrame(anim, 2350), 2, "fase global continua após wraps");
  assert.equal(ctx.guildHallAnimFrame(null, 500), 0);
  assert.equal(ctx.guildHallAnimFrame({ frames: 1 }, 500), 0);
  /* Alcance do dummy: até 7 SQM com linha de visão inicia direto; mais
   * longe agenda caminho até a célula mais próxima com alcance+visão;
   * parede força contorno; inalcançável devolve null. */
  const reachTpl = { floor: 7, walkable: [] };
  for (let y = 0; y < 12; y++) for (let x = 0; x < 12; x++) reachTpl.walkable.push({ x, y });
  const dummyDef = { id: "dd", width: 1, height: 1, placement: "floor", rotations: [0], blocking: true, kind: "dummy" };
  const rw = { path: [], data: { self: { x: 1, y: 0 }, template: reachTpl,
    hall: { furniture: [{ id: "rg", catalogId: "dd", status: "placed", x: 0, y: 0, rotation: 0 }] } }, definitions: [dummyDef] };
  assert.equal(ctx.guildHallDummyReach(rw, rw.data.hall.furniture[0], dummyDef), true, "dentro de 7 SQM inicia direto");
  rw.data.self = { x: 7, y: 0 };
  assert.equal(ctx.guildHallDummyReach(rw, rw.data.hall.furniture[0], dummyDef), true, "7 SQM exatos inicia direto");
  rw.data.self = { x: 9, y: 9 };
  const tgt = ctx.guildHallDummyReach(rw, rw.data.hall.furniture[0], dummyDef);
  assert(tgt && typeof tgt === "object", "fora de alcance agenda caminho");
  const last = rw.path[rw.path.length - 1];
  assert(rw.path.length && Math.max(Math.abs(last.x), Math.abs(last.y)) <= 7, "caminho termina dentro do alcance");
  /* Parede: coluna x=6 fechada até y=10 (gap em y=11) — o caminho
   * precisa contornar até uma célula com visão do dummy. */
  const walledTpl = { floor: 7, walkable: [] };
  for (let y = 0; y < 12; y++) for (let x = 0; x < 12; x++) if (!(x === 6 && y < 11)) walledTpl.walkable.push({ x, y });
  rw.data.template = walledTpl; rw.data.self = { x: 0, y: 5 }; rw.path = [];
  rw.data.hall.furniture[0].x = 9; rw.data.hall.furniture[0].y = 5;
  const tgt2 = ctx.guildHallDummyReach(rw, rw.data.hall.furniture[0], dummyDef);
  assert(tgt2 && typeof tgt2 === "object", "contorna a parede até ter visão");
  const last2 = rw.path[rw.path.length - 1];
  assert(last2.x > 6 && Math.max(Math.abs(last2.x - 9), Math.abs(last2.y - 5)) <= 7, "termina do lado com visão livre");
  rw.data.template = { floor: 7, walkable: [{ x: 9, y: 9 }] }; rw.data.self = { x: 9, y: 9 }; rw.path = [];
  assert.equal(ctx.guildHallDummyReach(rw, rw.data.hall.furniture[0], dummyDef), null, "sem caminho/visão devolve null");
  w.preview = false; w.canManage = false;
  w.canManage = true;
  assert.equal(ctx.guildHallPendingKey(w), ctx.guildHallPendingKey(Object.assign({}, w, { characterId: 4 })), "pending purchase belongs to the account, not the pilot");
  for (const code of [0, 429, 500]) {
    ctx.guildApi = async () => ({ code, data: { ok: false, error: "UNCONFIRMED" } });
    await ctx.guildHallEditorCommand(w, "buy", { catalog_id: "dummy", quantity: 1 });
    assert.equal(stored.size, 1, `uncertain HTTP ${code} must preserve the request id`);
    const pending = ctx.guildHallPending(w);
    ctx.guildApi = async (method, route, body) => { assert.equal(body.request_id, pending.request_id); return { code: 200, data: { ok: true } }; };
    await ctx.guildHallEditorCommand(w, "retry"); assert.equal(stored.size, 0);
  }
  let unsafeSends = 0;
  ctx.guildApi = async () => { unsafeSends++; return { code: 200, data: { ok: true } }; };
  const store = ctx.sessionStorage.setItem;
  ctx.sessionStorage.setItem = () => { throw new Error("storage unavailable"); };
  await ctx.guildHallEditorCommand(w, "buy", { catalog_id: "dummy", quantity: 1 });
  assert.equal(unsafeSends, 0, "never send a purchase before the journal is durable");
  ctx.sessionStorage.setItem = store;
  const world = fs.readFileSync(path.join(__dirname, "../game/js/guild-hall-world.js"), "utf8");
  assert(world.includes("!isPreview && (G.combat || G.training)"), "preview must open regardless of combat/training");
  assert(world.includes("if (!w.preview) { G.guildHall = w; G.paused = true; }"), "preview must not pause or hijack the game");
  assert(world.includes("onmousemove") && world.includes("guildHallWorldDrawGhost"), "editor ghost must track hover and draw");
  const game = fs.readFileSync(path.join(__dirname, "../game/js/game.js"), "utf8");
  const branch = game.indexOf("} else if (G.guildHall) {");
  assert(branch > 0 && branch < game.indexOf("regenInCity(G.p, dt)", branch));
  const sync = fs.readFileSync(path.join(__dirname, "../game/js/account-client.js"), "utf8");
  assert(sync.includes('if(type==="guild-hall-live")'));
  const html = fs.readFileSync(path.join(__dirname, "../game/index.html"), "utf8");
  assert(html.includes("guild-hall-world.js?v=") && html.includes("guild-hall-editor.js?v="));
  console.log("OK: Guild Hall client: collision-aware paths, stale-session/snapshot guards, rank updates, preview read-only, persistent same-key mutation retries and social/city integration.");
})().catch((error) => { console.error(error); process.exitCode = 1; });
