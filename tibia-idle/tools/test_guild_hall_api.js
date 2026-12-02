"use strict";

const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawn } = require("child_process");
const root = fs.mkdtempSync(path.join(os.tmpdir(), "guild-hall-http-"));
const port = 38200 + process.pid % 500;
const base = `http://127.0.0.1:${port}`;
const token = "guild-hall-fixture-session";
const now = new Date().toISOString();
let child, logs = "";
fs.writeFileSync(path.join(root, "accounts.json"), JSON.stringify([{ id: 1, login: "hallfixture", role: "player", gold: 0, coins: 100,
  vip_until: Date.now() + 86400000, level: 30, exp: 0 }]));
fs.writeFileSync(path.join(root, "characters.json"), JSON.stringify([{ id: 1, account_id: 1, name: "Hall Fixture", voc: "knight", level: 30,
  zone: "city", data: "{}", save_version: 1 }]));
fs.writeFileSync(path.join(root, "guilds.json"), JSON.stringify({ guilds: [{ id: 1, name: "Fixture Guild", coins: 1000, points: 5, exp: 0 }],
  members: [{ guild_id: 1, account_id: 1, character_id: 1, rank: "leader", joined_at: now }] }));
fs.writeFileSync(path.join(root, "sessions.json"), JSON.stringify([{ token, account_id: 1, created_at: now,
  expires_at: new Date(Date.now() + 3600000).toISOString() }]));

async function request(route, body, auth = token) {
  const response = await fetch(base + route, { method: body ? "POST" : "GET",
    headers: { "content-type": "application/json", authorization: "Bearer " + auth },
    body: body ? JSON.stringify(body) : undefined });
  return { code: response.status, data: await response.json() };
}
async function start() {
  child = spawn(process.execPath, ["server.js"], { cwd: path.join(__dirname, "..", "server"),
    env: Object.assign({}, process.env, { PORT: String(port), HOST: "127.0.0.1", MYSQL_HOST: "", TEST_SERVER: "0", GLOBAL_IDLE_DATA_DIR: root }),
    stdio: ["ignore", "pipe", "pipe"] });
  child.stdout.on("data", (s) => { logs += s; }); child.stderr.on("data", (s) => { logs += s; });
  for (let i = 0; i < 150; i++) {
    if (child.exitCode != null) throw new Error(logs);
    try { if ((await request("/api/health")).data.ok) return; } catch (error) {}
    await new Promise((resolve) => setTimeout(resolve, 60));
  }
  throw new Error("Startup failed: " + logs);
}
(async () => {
  await start();
  let r = await request("/api/guild/hall?char_id=1", null, "bad-token");
  assert.equal(r.code, 401);
  r = await request("/api/guild/hall?char_id=NaN"); assert.equal(r.code, 403);
  r = await request("/api/guild/hall?char_id=2"); assert.equal(r.code, 403);
  r = await request("/api/guild/hall?char_id=1&guild_id=999");
  assert.equal(r.code, 200, JSON.stringify(r));
  assert.equal(r.data.guildId, 1); assert.equal(r.data.hall, null);
  assert.equal(r.data.acquisitionCoins, 500); assert.equal(r.data.available, true);
  assert.equal(r.data.templates.length, 3); assert(r.data.templates.every((t) => t.published));
  assert.deepEqual(r.data.templates.map((t) => t.price), [null, 1000, 1500]);
  assert(r.data.furniture.length > 250); assert(r.data.furniture.some((d) => d.kind === "dummy" && d.price === 300));
  assert(r.data.furniture.every((d) => d.kind === "dummy" ? d.price === 300 : d.price === 100));
  assert.equal(r.data.coins, 1000); assert.equal(r.data.myRank, "leader");
  let body = { token, char_id: 1, action: "acquire", request_id: "hall-acquisition-0001" };
  r = await request("/api/guild/hall", body); assert.equal(r.code, 423);
  const acquired = await request("/api/lease/acquire", { token, holder_id: "guild-hall-api-holder" });
  assert(acquired.data.leaseToken, JSON.stringify(acquired));
  body = Object.assign(body, { holder_id: acquired.data.holderId, lease_token: acquired.data.leaseToken });
  r = await request("/api/guild/hall", Object.assign({}, body, { request_id: "bad" })); assert.equal(r.code, 400);
  r = await request("/api/guild/hall", Object.assign({}, body, { request_id: ["hall-acquisition-0001"] })); assert.equal(r.code, 400);
  r = await request("/api/guild/hall", Object.assign({}, body, { guild_id: 999, price: 0, coins: 9999999 }));
  assert.equal(r.code, 200, JSON.stringify(r)); assert.equal(r.data.ok, true); assert.equal(r.data.cost, 500); assert.equal(r.data.hall.stage, 1);
  r = await request("/api/guild/hall?char_id=1"); assert.equal(r.data.coins, 500); assert.equal(r.data.points, 5); assert.equal(r.data.hall.guildId, 1);
  const saved = JSON.parse(fs.readFileSync(path.join(root, "guilds.json"), "utf8"));
  assert.equal(saved.guilds[0].coins, 500); assert.equal(saved.halls.length, 1); assert.equal(saved.hallOperations.length, 1);
  console.log("OK: Guild Hall HTTP: authentication, ownership, lease, request validation and released acquisition debit.");
})().catch((error) => { console.error(error); process.exitCode = 1; }).finally(async () => {
  if (child && child.exitCode == null) await new Promise((resolve) => { child.once("exit", resolve); child.kill("SIGTERM"); });
  fs.rmSync(root, { recursive: true, force: true });
});
