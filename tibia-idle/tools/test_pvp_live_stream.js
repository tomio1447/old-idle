"use strict";
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const root = path.resolve(__dirname, "..");
const source = fs.readFileSync(path.join(root, "server/server.js"), "utf8");
function section(start, end) { return source.slice(source.indexOf(start), source.indexOf(end, source.indexOf(start))); }
const batches = [];
let serialized = false, requireSerialized = false;
const context = vm.createContext({
  console, Date, Set, Map,
  pvpAuthCacheGet: () => null,
  instanceAudienceAccounts: async () => new Set([1, 2]),
  publishSync: (account, type, batch) => {
    if (requireSerialized) assert(serialized, "lote do tick deve ser capturado/publicado sob o mesmo mutex do avanço");
    batches.push({ account, type, batch });
  },
  requireLease: async () => null,
  resolveInstanceRow: async () => ({ pvp: true, row: { account_id: 1, instance_id: "battle", status: "active" } }),
  instancePumpMarkViewer: () => {}, leaseHash: () => "hash", instanceHotAuthApi: () => ({}),
  pvpAuthSerialize: async (_, fn) => {
    serialized = true;
    try { return await fn(); } finally { serialized = false; }
  },
  instanceSummary: (row) => ({ kind: "pvp", state: row.state }),
  slimTickInstanceSummary: (summary) => summary,
  ensureAccountWallet: async (_, account) => account,
  accountPublicView: () => ({}), charSummaryWithGold: () => (p) => p,
  publishInstanceForRow: () => { throw new Error("PvP não deve publicar refresh pesado por tick"); }
});
vm.runInContext(section("function slimLiveInstanceState", "/* Contas que veem"), context);
vm.runInContext(section("async function instancePumpPublish", "/* Avanço do pump"), context);
vm.runInContext(section("async function tickInstance", "/* Intenção leve"), context);
function result(kind, seq, events) {
  return { ok: true, elapsed: 200, characters: [], instance: {
    account_id: 1, instance_id: "battle", version: 1, status: "active", kind,
    state: { kind, state: { eventSeq: seq, authClock: seq * 200,
      pvpBattle: kind === "pvp" ? { battleId: 1 } : null,
      players: [{ id: "10", cx: seq, cy: 2, hp: 100, mp: 50,
        p: { hp: 100, mp: 50, bag: { secret: 99 } } }], events } }
  } };
}
async function main() {
  await context.instancePumpPublish({}, result("hunt", 1, []));
  assert.equal(batches.length, 0, "hunt sem eventos continua silenciosa");
  await context.instancePumpPublish({}, result("pvp", 1, []));
  assert.equal(batches.length, 2, "movimento PvP sem hit deve chegar às duas contas via SSE");
  assert.equal(batches[0].batch.state.players[0].cx, 1);
  assert.equal(batches[0].batch.state.players[0].p.bag, undefined);
  batches.length = 0;
  const live = result("pvp", 3, [{ t: "taken", n: 30 }]);
  const publish = context.instancePumpPublish({}, live);
  live.instance.state.state.eventSeq = 4;
  live.instance.state.state.events = [];
  live.instance.state.state.players[0].p.hp = 1;
  await publish;
  assert.equal(batches[0].batch.seq, 3, "lookup de audiência não pode substituir o lote enquanto aguarda I/O");
  assert.equal(batches[0].batch.state.events[0].n, 30);
  assert.equal(batches[0].batch.state.players[0].p.hp, 100);
  batches.length = 0;
  const advanced = result("pvp", 2, [{ t: "taken", targetId: "10", n: 25 }]);
  const db = { findAccountByToken: async () => ({ id: 1 }), instanceAuthorityTick: async () => advanced };
  requireSerialized = true;
  const response = await context.tickInstance(db, { token: "test", holder_id: "holder", lease_token: "lease" });
  assert.equal(response.code, 200);
  assert.equal(batches.length, 2, "avanço pelo tick de um participante deve publicar o lote aos dois viewers");
  assert.equal(batches[1].batch.seq, 2);
  assert.equal(batches[1].batch.state.events[0].n, 25);
  batches.length = 0;
  advanced.elapsed = 0;
  await context.tickInstance(db, { token: "test", holder_id: "holder", lease_token: "lease" });
  assert.equal(batches.length, 0, "tick sem avanço não republica lote");
  const game = fs.readFileSync(path.join(root, "game/js/game.js"), "utf8");
  const movement = game.slice(game.indexOf("  const pvpApplyRemoteCell="), game.indexOf("  const mergeEntity=", game.indexOf("  const pvpApplyRemoteCell=")));
  const cells = vm.createContext({ cellToScreen: (cx, cy) => ({ x: cx / 30, y: cy / 20 }) });
  vm.runInContext(movement + ";globalThis.applyCell=pvpApplyRemoteCell;", cells);
  const visual = { cx: 3, cy: 2, x: .08, y: .1, sx: .07, sy: .1, tx: .1, ty: .1,
    moving: true, stepT: 100, stepDur: 300 };
  const local = Object.assign({}, visual, { cx: 3, cy: 2, x: .1, y: .1 });
  cells.applyCell(local, visual);
  assert.equal(local.x, visual.x, "snapshot da mesma célula não pode encaixar a posição no destino antes do fim do passo");
  assert.equal(local.stepT, 100);
  assert.equal(local.moving, true);
  cells.applyCell(local, Object.assign({}, visual, { cx: 2 }));
  assert.equal(local.sx, visual.x);
  assert.equal(local.tx, .1);
  assert.equal(local.stepT, 0);
  const teleport = Object.assign({}, local, { cx: 20, cy: 10 });
  cells.applyCell(teleport, visual);
  assert.equal(teleport.moving, false);
  assert.equal(teleport.x, 20 / 30);
  // Dead-reckoning: avanço autoritativo ≤2 SQM registra direção/cadência;
  // célula parada limpa; teleporte não extrapola.
  const marching = Object.assign({}, local, { cx: 4 });
  cells.applyCell(marching, local);
  assert.equal(marching._pvpDrift && marching._pvpDrift.dx, 1,
    "avanço autoritativo deve registrar o drift para pvpRemoteDrift");
  assert.equal(marching._pvpDrift.steps, 0);
  cells.applyCell(marching, marching);
  assert.equal(marching._pvpDrift, null, "autoridade parada deve limpar o drift");
  assert.equal(teleport._pvpDrift, null, "teleporte >2 SQM não vira marcha extrapolada");
  const engine = require("../server/authoritative_engine");
  const p = { id: "10", accountId: 1, name: "Live Player", voc: "knight", level: 100,
    hp: 1000, mp: 500, gold: 0, skills: {}, equip: {}, bag: {}, config: {} };
  const descriptor = engine.initializeAuthority({ kind: "pvp", instanceMode: "pvp",
    members: [{ id: "10", p }], state: { gridW: 30, gridH: 20,
      players: [{ id: "10", p }], mobs: [], pvpBattle: { battleId: 1, endsAt: Date.now() + 60000,
        teams: {}, scores: {}, stats: {} } } }, "live-test", Date.now());
  const before = descriptor.state.players[0].p.hp;
  descriptor.authority.players[0].p.hp = before - 25;
  descriptor.authority.clock += 200;
  engine.materializeAuthority(descriptor);
  assert.equal(descriptor.state.players[0].p.hp, before - 25, "HP no save visual PvP não pode esperar o refresh pesado de 1 segundo");
  console.log("PvP live stream: movimento, lotes do tick, payload leve, interpolação e HP imediato OK");
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
