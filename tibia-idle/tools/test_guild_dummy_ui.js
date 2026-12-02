"use strict";

const assert = require("assert"), fs = require("fs"), path = require("path"), vm = require("vm");
let token = "token-a", apiCalls = 0, merges = 0, release;
const p = { id: 1, ml: 100, skills: { sword: 100 }, trainingExercise: { activePlan: "free" } };
const tr = { members: [{ id: 1, p }], checkpointSession: "training-session", propertyContextId: "dummy-context" };
const response = { code: 200, data: { ok: true, characters: [{ id: 1, saveVersion: 2, snapshot: { ml: 101, skills: { sword: 101 } } }] } };
const timers = new Map(), status = [], stop = { hidden: true };
const ctx = { G: { p }, crypto: require("crypto").webcrypto,
  sessionToken: () => token, accountQueueSave: (fn) => fn(), accountLeaseAllowsSimulation: () => true,
  accountCharacterCacheRead: () => [{ id: 1, saveVersion: 1 }], accountMergeCharacterCache: () => { merges++; },
  accountLeaseFields: () => ({}), helperPresetClone: (v) => JSON.parse(JSON.stringify(v)),
  _api: async (method, route, body) => { apiCalls++; assert.equal(body.property_context_id, "dummy-context"); return new Promise((resolve) => { release = resolve; }); },
  guildHallWorldCurrent: (w) => w.active, guildHallWorldStatus: (w, text) => status.push(text),
  TRAINING_PLANS: { free: { bonus: 1 } }, setTimeout: (fn) => { const id = timers.size + 1; timers.set(id, fn); return id; }, clearTimeout: (id) => timers.delete(id),
};
vm.createContext(ctx);
const account = fs.readFileSync(path.join(__dirname, "../game/js/account-client.js"), "utf8");
vm.runInContext(account.slice(account.indexOf("function accountTrainingCheckpoint("), account.indexOf("function accountDailyRewardStatus(")), ctx);
(async () => {
  assert.equal(await ctx.accountTrainingCheckpoint(tr, false, () => false), false); assert.equal(apiCalls, 0);
  let pending = ctx.accountTrainingCheckpoint(tr, false, () => true);
  token = "token-b"; release(response); assert.equal(await pending, false); assert.equal(merges, 0); assert.equal(p.ml, 100);
  token = "token-a"; let active = true;
  pending = ctx.accountTrainingCheckpoint(tr, false, () => active);
  active = false; release(response); assert.equal(await pending, false); assert.equal(merges, 0);
  pending = ctx.accountTrainingCheckpoint(tr, false, () => true);
  release(response); assert.equal(await pending, true); assert.equal(merges, 1); assert.equal(p.ml, 101);
  vm.runInContext(fs.readFileSync(path.join(__dirname, "../game/js/guild-hall-training.js"), "utf8"), ctx);
  const w = { active: true, characterId: 1, data: { self: { characterId: 1 } }, root: { querySelector: () => stop } };
  let checkpointCalls = 0, stopCalls = 0, beginRelease;
  ctx.accountTrainingCheckpoint = async () => { checkpointCalls++; return true; };
  ctx.guildHallWorldCall = async (world, action, fields) => {
    if (action === "stop-training") { stopCalls++; assert.equal(fields.context_id, "context-one"); return { ok: true }; }
    return new Promise((resolve) => { beginRelease = resolve; });
  };
  let scope = true;
  pending = ctx.startGuildHallDummyTraining(w, { id: "dummy" }, () => scope);
  scope = false; beginRelease({ trainingContext: { id: "context-one" } });
  assert.equal(await pending, false); assert.equal(checkpointCalls, 0); assert.equal(stopCalls, 1); assert(!w.propertyTraining);
  ctx.guildHallWorldCall = async (world, action, fields) => {
    if (action === "stop-training") { stopCalls++; return { ok: true }; }
    return { trainingContext: { id: "context-one" } };
  };
  scope = true;
  assert(await ctx.startGuildHallDummyTraining(w, { id: "dummy" }, () => scope));
  assert.equal(checkpointCalls, 1); assert.equal(timers.size, 1); assert.equal(stop.hidden, false); assert.equal(ctx.G.training, undefined);
  const oldTimer = [...timers.values()][0];
  await ctx.stopGuildHallDummyTraining(w, false); assert.equal(timers.size, 0); assert.equal(w.propertyTraining, null); assert.equal(stop.hidden, true);
  await oldTimer(); assert.equal(checkpointCalls, 1);
  assert(await ctx.startGuildHallDummyTraining(w, { id: "dummy" }, () => true));
  ctx.guildHallDummySnapshot(w, { trainingContext: null }); assert.equal(w.propertyTraining, null); assert.equal(timers.size, 0);
  let checkpointRelease;
  ctx.accountTrainingCheckpoint = async () => new Promise((resolve) => { checkpointRelease = resolve; });
  scope = true; pending = ctx.startGuildHallDummyTraining(w, { id: "dummy" }, () => scope);
  await new Promise((resolve) => setImmediate(resolve));
  assert(checkpointRelease); scope = false; checkpointRelease(true);
  assert.equal(await pending, false); assert.equal(w.propertyTraining, null); assert.equal(timers.size, 0);
  console.log("OK: dummy UI: same authoritative checkpoint, no local progression, stale token/scope replies ignored, canceled modal cannot start training, canceled timers cannot resume it.");
})().catch((error) => { console.error(error); process.exitCode = 1; });
