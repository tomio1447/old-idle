"use strict";

const assert = require("assert"), fs = require("fs"), os = require("os"), path = require("path"), { spawn } = require("child_process");
const Catalog = require("../server/property_catalog"), Properties = require("../server/properties");
const root = fs.mkdtempSync(path.join(os.tmpdir(), "guild-hall-online-"));
const port = 39000 + process.pid % 500, base = `http://127.0.0.1:${port}`, now = new Date().toISOString();
const leases = {}, streams = [];
let child, logs = "";
for (const [file, value] of Object.entries({
  "accounts.json": [1, 2, 3].map((id) => ({ id, login: "fixture" + id, role: "user", coins: 0, gold: 0 })),
  "characters.json": [1, 2, 3, 4, 5, 6].map((id) => ({ id, account_id: id > 3 ? 1 : id, name: "Fixture " + id, voc: "knight", zone: "city", level: 30, save_version: 1,
    data: JSON.stringify({ id, name: "Fixture " + id, hp: 37, mp: 12, bag: {}, skills: { sword: 10 } }) })),
  "sessions.json": [1, 2, 3].map((id) => ({ token: "online-fixture-" + id, account_id: id, created_at: now, expires_at: new Date(Date.now() + 3600000).toISOString() })),
  "guilds.json": { guilds: [1, 2].map((id) => ({ id, name: "Guild " + id, coins: 2000, points: 0 })), members: [
    { guild_id: 1, account_id: 1, character_id: 1, rank: "leader", joined_at: now },
    { guild_id: 1, account_id: 2, character_id: 2, rank: "member", joined_at: now },
    { guild_id: 2, account_id: 3, character_id: 3, rank: "leader", joined_at: now }] },
})) fs.writeFileSync(path.join(root, file), JSON.stringify(value));
async function post(id, route, body) {
  const r = await fetch(base + route, { method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify(Object.assign({ token: "online-fixture-" + id, char_id: id }, leases[id] || {}, body)) });
  return { status: r.status, data: await r.json() };
}
async function stream(id) {
  const ticket = await post(id, "/api/sync/ticket", {}), abort = new AbortController();
  const response = await fetch(base + "/api/sync/events?ticket=" + encodeURIComponent(ticket.data.ticket), { signal: abort.signal });
  assert.equal(response.status, 200);
  const state = { text: "", abort }; streams.push(state);
  state.done = (async () => { try { for await (const chunk of response.body) state.text += Buffer.from(chunk).toString("utf8"); } catch (error) { if (error.name !== "AbortError") throw error; } })();
  return state;
}
(async () => {
  child = spawn(process.execPath, ["-e", 'const c=require("./property_catalog");require.cache[require.resolve("./property_catalog")].exports=Object.assign({},c,{releaseReady:true});require("./server");'], {
    cwd: path.join(__dirname, "../server"), env: Object.assign({}, process.env, { GLOBAL_IDLE_DATA_DIR: root, MYSQL_HOST: "", PORT: String(port), HOST: "127.0.0.1", TEST_SERVER: "0" }), stdio: ["ignore", "pipe", "pipe"] });
  child.stdout.on("data", (v) => { logs += v; }); child.stderr.on("data", (v) => { logs += v; });
  let ready = false;
  for (let i = 0; i < 180; i++) { if (child.exitCode != null) throw new Error(logs); try { if ((await fetch(base + "/api/health")).ok) { ready = true; break; } } catch (error) {} await new Promise((r) => setTimeout(r, 60)); }
  assert(ready, logs);
  for (const id of [1, 2, 3]) {
    const r = await post(id, "/api/lease/acquire", { holder_id: "online-holder-" + id });
    assert(r.data.leaseToken, JSON.stringify(r)); leases[id] = { holder_id: r.data.holderId, lease_token: r.data.leaseToken };
  }
  const acquire = { action: "acquire", request_id: "online-acquisition-0001" };
  const acquisitions = await Promise.all([post(1, "/api/guild/hall", acquire), post(1, "/api/guild/hall", acquire)]);
  assert(acquisitions.every((r) => r.data.ok), JSON.stringify(acquisitions));
  assert((await post(3, "/api/guild/hall", acquire)).data.ok);
  const memberStream = await stream(2), foreignStream = await stream(3);
  const one = await post(1, "/api/guild/hall/live", { action: "enter" }); assert(one.data.ok, JSON.stringify(one));
  const two = await post(2, "/api/guild/hall/live", { action: "enter" }); assert(two.data.ok, JSON.stringify(two));
  assert.equal(two.data.actors.length, 5); assert.equal(two.data.canManage, false);
  assert.equal(one.data.roster.length, 4); assert.equal(two.data.roster.length, 1);
  const def = Catalog.furniture.find((d) => d.id === "ferumbras-exercise-dummy");
  const buy = { action: "buy", catalog_id: def.id, quantity: 1, expected_price: def.price, catalog_version: Catalog.version, expected_revision: 1, request_id: "online-dummy-buy-0001" };
  assert.equal((await post(2, "/api/guild/hall", buy)).status, 403);
  const staleQuote = await post(1, "/api/guild/hall", Object.assign({}, buy, { expected_price: 1 }));
  assert.equal(staleQuote.data.error, "GUILD_HALL_CATALOG_CONFLICT");
  const buys = await Promise.all([post(1, "/api/guild/hall", buy), post(1, "/api/guild/hall", buy)]);
  assert(buys.every((r) => r.data.ok), JSON.stringify(buys)); assert.equal(buys[0].data.hall.furniture.length, 1);
  const hall = buys[0].data.hall, template = Catalog.templates[0], item = hall.furniture[0];
  const target = template.walkable.find((p) => Math.abs(p.x - template.spawn.x) + Math.abs(p.y - template.spawn.y) === 1 &&
    Properties.validateLayout(template, [Object.assign({}, item, p, { status: "placed", rotation: 0 })], Catalog.furniture));
  assert(target);
  const moved = await post(2, "/api/guild/hall/live", Object.assign({ action: "move", session_id: two.data.sessionId, sequence: 1 }, target)); assert(moved.data.ok, JSON.stringify(moved));
  const placed = await post(1, "/api/guild/hall", Object.assign({ action: "place", furniture_id: item.id, rotation: 0, expected_revision: 2, request_id: "online-dummy-place-01" }, target));
  assert(placed.data.ok, JSON.stringify(placed));
  const heartbeat = await post(2, "/api/guild/hall/live", { action: "heartbeat", session_id: two.data.sessionId });
  assert(heartbeat.data.ok); assert.equal(heartbeat.data.self.x, template.spawn.x); assert.equal(heartbeat.data.self.y, template.spawn.y);
  const spoof = await post(3, "/api/guild/hall/live", { action: "heartbeat", session_id: two.data.sessionId, guild_id: 1 }); assert.equal(spoof.status, 403);
  const free = template.walkable.find((p) => Math.abs(p.x - template.spawn.x) + Math.abs(p.y - template.spawn.y) === 1 && (p.x !== target.x || p.y !== target.y)); assert(free);
  const movedParty = await post(1, "/api/guild/hall/live", Object.assign({ action: "move", session_id: one.data.sessionId, sequence: 1 }, free)); assert(movedParty.data.ok);
  assert(movedParty.data.actors.filter((a) => [1, 4, 5, 6].includes(a.characterId)).every((a) => a.x === free.x && a.y === free.y));
  await new Promise((resolve) => setTimeout(resolve, 220));
  assert((await post(1, "/api/guild/hall/live", Object.assign({ action: "move", session_id: one.data.sessionId, sequence: 2 }, template.spawn))).data.ok);
  for (const id of [1, 2]) {
    const config = await post(id, "/api/training/config", { skill: "magic", plan: "free", expected_version: 1 });
    assert(config.data.ok, JSON.stringify(config));
  }
  assert.equal((await post(1, "/api/guild/hall/live", { action: "train", session_id: one.data.sessionId, furniture_id: item.id, char_ids: [1, 2] })).status, 403);
  const trainingOne = await post(1, "/api/guild/hall/live", { action: "train", session_id: one.data.sessionId, furniture_id: item.id, char_ids: [1, 4, 5, 6] });
  const trainingTwo = await post(2, "/api/guild/hall/live", { action: "train", session_id: two.data.sessionId, furniture_id: item.id });
  assert(trainingOne.data.trainingContext && trainingTwo.data.trainingContext);
  const checkpoints = [trainingOne, trainingTwo].map((r, i) => ({ char_ids: i === 0 ? [1, 4, 5, 6] : [2], session_id: "dummy-training-session-" + (i + 1), property_context_id: r.data.trainingContext.id }));
  for (const id of [1, 2]) assert((await post(id, "/api/training/checkpoint", checkpoints[id - 1])).data.ok);
  assert.equal((await post(1, "/api/training/checkpoint", Object.assign({}, checkpoints[0], { property_context_id: undefined }))).status, 409);
  await new Promise((resolve) => setTimeout(resolve, 2100));
  for (const id of [1, 2]) assert((await post(id, "/api/training/checkpoint", checkpoints[id - 1])).data.ok);
  const trained = JSON.parse(fs.readFileSync(path.join(root, "characters.json"), "utf8"));
  assert(trained.filter((c) => c.id <= 2).every((c) => { const p = JSON.parse(c.data); return p.ml > 0 || p.manaSpent > 0; }));
  assert(trained.filter((c) => c.id >= 4).every((c) => { const p = JSON.parse(c.data); return p.skills.sword > 10 || p.skillTries.sword > 0; }));
  assert((await post(1, "/api/guild/hall/live", { action: "stop-training", session_id: one.data.sessionId, context_id: checkpoints[0].property_context_id })).data.ok);
  const restarted = await post(1, "/api/guild/hall/live", { action: "train", session_id: one.data.sessionId, furniture_id: item.id });
  assert(restarted.data.trainingContext); assert.notEqual(restarted.data.trainingContext.id, checkpoints[0].property_context_id);
  assert.equal((await post(1, "/api/guild/hall/live", { action: "stop-training", session_id: one.data.sessionId, context_id: checkpoints[0].property_context_id })).status, 409);
  const stored = await post(1, "/api/guild/hall", { action: "store", furniture_id: item.id, expected_revision: 3, request_id: "online-dummy-store-01" }); assert(stored.data.ok, JSON.stringify(stored));
  assert.equal((await post(2, "/api/training/checkpoint", checkpoints[1])).status, 409);
  assert.equal((await post(2, "/api/guild/hall/live", { action: "heartbeat", session_id: two.data.sessionId })).data.trainingContext, null);
  await new Promise((r) => setTimeout(r, 120));
  assert(memberStream.text.includes("event: guild-hall-live")); assert(memberStream.text.includes('"guildId":1'));
  assert(!foreignStream.text.includes('"guildId":1'));
  const saved = JSON.parse(fs.readFileSync(path.join(root, "guilds.json"), "utf8"));
  assert.equal(saved.guilds.find((g) => g.id === 1).coins, 1200); assert.equal(saved.guilds.find((g) => g.id === 1).points, 1);
  assert.equal(saved.halls.find((h) => h.guildId === 1).furniture.length, 1);
  const chars = JSON.parse(fs.readFileSync(path.join(root, "characters.json"), "utf8"));
  assert(chars.every((c) => JSON.parse(c.data).hp === 37 && JSON.parse(c.data).mp === 12));
  assert(!logs.includes("[server] erro:"), logs);
  console.log("OK: isolated real HTTP/SSE Guild Hall flow: concurrent acquisition/purchase replay, fixed bank debits, points once, member entry/movement, placement/reposition, foreign guild isolation and HP/MP preservation.");
})().catch((error) => { console.error(error); process.exitCode = 1; }).finally(async () => {
  for (const s of streams) s.abort.abort();
  await Promise.allSettled(streams.map((s) => s.done));
  if (child && child.exitCode == null) await new Promise((resolve) => { child.once("exit", resolve); child.kill("SIGTERM"); });
  fs.rmSync(root, { recursive: true, force: true });
});
