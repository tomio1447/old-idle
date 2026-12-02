"use strict";

const assert = require("assert");
const { create } = require("../server/guild_hall_live");
let now = 1000, combat = null;
const points = [];
for (let y = 0; y < 5; y++) for (let x = 0; x < 5; x++) points.push({ x, y, z: 7 });
const template = { id: "small", version: 1, published: true, stage: 1, otbm: "fixture", sha256: "0".repeat(64),
  width: 5, height: 5, floor: 7, spawn: points[0], exit: points[0], services: [points[0]], walkable: points, decorable: points };
const dummy = { id: "dummy", published: true, price: 300, width: 1, height: 1, blocking: true, kind: "dummy", rotations: [0] };
const halls = { 1: { guildId: 1, templateId: "small", templateVersion: 1, revision: 1, stage: 1, furniture: [] },
  2: { guildId: 2, templateId: "small", templateVersion: 1, revision: 1, stage: 1, furniture: [] } };
const members = [{ guild_id: 1, account_id: 1, rank: "leader" }, { guild_id: 1, account_id: 2, rank: "member" }, { guild_id: 2, account_id: 3, rank: "leader" }];
const leases = new Map([[1, "hash1"], [2, "hash2"], [3, "hash3"]]);
const db = {
  async findAccountByToken(token) { const id = Number(token); return [1, 2, 3].includes(id) ? { id } : null; },
  async findCharacter(id) { return [1, 2, 3].includes(id) ? { id, account_id: id, name: "Char " + id, voc: "knight", data: { bag: { secret: 1 } } } : null; },
  async leaseValidate(id, holder, hash) { return holder === "holder" + id && leases.get(id) === hash; },
  async guildMemberByAccount(id) { return members.find((m) => m.account_id === id); },
  async guildMembers(id) { return members.filter((m) => m.guild_id === id); },
  async guildHallGet(id) { return halls[id]; },
  async instanceGet() { return combat; },
};
const events = [], catalog = { releaseReady: true, dummyBonus: 0.02, dummyStoreBonus: 0.15, templates: [template], furniture: [dummy] };
const live = create({ catalog, clock: () => now, publish: (id, type, data) => events.push({ id, type, data }) });
const lease = (id) => ({ holderId: "holder" + id, secretHash: "hash" + id });
const send = (id, action, fields = {}) => live.request(db, Object.assign({ token: String(id), char_id: id, action }, fields), lease(id));
(async () => {
  assert.equal((await live.request(db, null, lease(1))).code, 400);
  assert.equal((await send(0, "enter")).code, 401);
  assert.equal((await send(1, "enter", { char_id: 2 })).code, 403);
  let r = await send(1, "enter"); assert(r.body.ok); const first = r.body.sessionId;
  assert.equal(r.body.self.x, 0); assert.equal(r.body.actors.length, 1); assert(!JSON.stringify(r.body).includes("bag"));
  assert(events.every((e) => e.id !== 3));
  assert.equal((await send(1, "enter", { session_id: first })).body.sessionId, first);
  const second = (await send(2, "enter")).body.sessionId;
  const third = (await send(3, "enter")).body.sessionId;
  r = await send(1, "heartbeat", { session_id: first }); assert.equal(r.body.actors.length, 2);
  r = await send(3, "heartbeat", { session_id: third }); assert.equal(r.body.actors.length, 1);
  assert.equal((await send(1, "heartbeat", { session_id: second })).code, 403);
  assert.equal((await send(1, "move", { session_id: first, sequence: 1, x: 4, y: 4, z: 7 })).body.error, "GUILD_HALL_MOVE_INVALID");
  r = await send(1, "move", { session_id: first, sequence: 1, x: 1, y: 0, z: 7 }); assert(r.body.ok);
  const count = events.length;
  r = await send(1, "move", { session_id: first, sequence: 1, x: 1, y: 0, z: 7 }); assert(r.body.ok); assert.equal(events.length, count);
  assert.equal((await send(1, "move", { session_id: first, sequence: 2, x: 2, y: 0, z: 7 })).code, 429);
  now += 200;
  halls[1].furniture.push({ id: "a", status: "placed", catalogId: "dummy", rotation: 0, x: 2, y: 0, z: 7 });
  assert.equal((await send(1, "move", { session_id: first, sequence: 2, x: 2, y: 0, z: 7 })).body.error, "GUILD_HALL_MOVE_INVALID");
  halls[1].furniture[0].x = 1;
  await live.layoutChanged(db, 1, 2);
  r = await send(1, "heartbeat", { session_id: first }); assert.equal(r.body.self.x, 0);
  const t1 = await send(1, "train", { session_id: first, furniture_id: "a" });
  const t2 = await send(2, "train", { session_id: second, furniture_id: "a" });
  assert(t1.body.trainingContext && t2.body.trainingContext);
  assert.notEqual(t1.body.trainingContext.id, t2.body.trainingContext.id);
  const checkpoint = { accountId: 1, ids: [1], contextId: t1.body.trainingContext.id, sessionId: "train-session", lease: lease(1) };
  let advanced = 0;
  assert((await live.checkpoint(db, checkpoint, (context) => { advanced++; assert.equal(context.kind, "property-dummy");
    assert.equal(context.dummyCount, 1); assert(Math.abs(context.bonus - 0.17) < 0.000001); return { ok: true }; })).ok);
  assert.equal((await live.checkpoint(db, Object.assign({}, checkpoint, { contextId: null }), () => { advanced++; })).ok, false);
  assert.equal((await live.checkpoint(db, Object.assign({}, checkpoint, { ids: [1, 2] }), () => { advanced++; })).ok, false);
  assert.equal(advanced, 1);
  halls[1].revision++;
  await live.layoutChanged(db, 1, halls[1].revision);
  assert.equal((await live.checkpoint(db, checkpoint, () => { advanced++; })).ok, false);
  assert.equal(advanced, 1);
  assert.equal((await send(1, "heartbeat", { session_id: first })).body.trainingContext, null);
  const settledAt = [];
  const delayed = create({ catalog, clock: () => now, endTraining: async (store, actor, context, at) => { settledAt.push(at); now += 500; } });
  const delayedSend = (id, action, fields = {}) => delayed.request(db, Object.assign({ token: String(id), char_id: id, action }, fields), lease(id));
  for (const id of [1, 2]) {
    const entered = await delayedSend(id, "enter");
    assert((await delayedSend(id, "train", { session_id: entered.body.sessionId, furniture_id: "a" })).body.trainingContext);
  }
  now += 2000; const invalidatedAt = now; halls[1].revision++;
  await delayed.layoutChanged(db, 1, halls[1].revision);
  assert.deepEqual(settledAt, [invalidatedAt, invalidatedAt]);
  const beforeRevoked = events.filter((e) => e.id === 2).length;
  members.splice(members.findIndex((m) => m.account_id === 2), 1);
  r = await send(1, "heartbeat", { session_id: first }); assert.equal(r.body.actors.length, 1);
  assert.equal(events.filter((e) => e.id === 2).length, beforeRevoked);
  assert.equal((await send(2, "heartbeat", { session_id: second })).code, 403);
  leases.set(1, "new-hash");
  assert.equal((await send(1, "heartbeat", { session_id: first })).code, 423);
  leases.set(1, "hash1");
  assert.equal((await send(1, "heartbeat", { session_id: first })).code, 403);
  const replaced = (await send(1, "enter")).body.sessionId;
  assert.equal((await send(1, "exit", { session_id: first })).code, 403);
  now += 30001;
  assert.equal((await send(1, "heartbeat", { session_id: replaced })).code, 403);
  combat = { status: "active" };
  assert.equal((await send(1, "enter")).body.error, "GUILD_HALL_COMBAT_ACTIVE");
  combat = null;
  const fresh = (await send(1, "enter")).body.sessionId;
  assert((await send(1, "exit", { session_id: fresh })).body.ok);
  const gated = create({ catalog: Object.assign({}, catalog, { releaseReady: false }) });
  assert.equal((await gated.request(db, { token: "1", char_id: 1, action: "enter" }, lease(1))).body.error, "GUILD_HALL_RELEASE_PENDING");
  assert(events.every((e) => !JSON.stringify(e.data).includes("secretHash")));
  assert(events.every((e) => e.data.streamId && Number.isSafeInteger(e.data.sequence)));
  console.log("OK: Guild Hall social authority: private audiences, ownership, leases, TTL, sequence replay, anti-teleport/rate limits, furniture collision, layout repositioning and no private inventory payloads.");
})().catch((error) => { console.error(error); process.exitCode = 1; });
