"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const assert = require("assert");
const root = path.resolve(__dirname, "..");
for (const server of [false, true]) {
  const source = fs.readFileSync(path.join(root, server ? "server/authoritative_engine.js" : "game/js/echo-raid.js"), "utf8");
  const start = source.indexOf("const ECHO_KILLS_PER_ROLL");
  const end = source.indexOf(server ? "function echoSpawnRaidAuth" : "function echoRaidMakeMob", start);
  const code = server ? source.slice(start, source.indexOf("/* Fim da espera", start)) : source.slice(start, end);
  let rolls = 0, value = 0.49;
  const context = vm.createContext({
    Math: Object.assign(Object.create(Math), { random: () => { rolls++; return value; } }),
    random: () => { rolls++; return value; },
    monsterDef: () => null,
    entityGridCell: () => ({ cx: 1, cy: 1 })
  });
  vm.runInContext(code, context);
  const kill = context[server ? "echoOnKillAuth" : "echoRaidOnKill"];
  let state = { kind: "hunt", hunt: {}, events: [] };
  const mob = { slug: "rat", def: { best: { stars: 1 } }, cx: 1, cy: 1 };
  for (let i = 0; i < 999; i++) kill(state, mob, 1000);
  assert.equal(rolls, 0);
  assert.equal(state.echo.pending.length, 0);
  state = JSON.parse(JSON.stringify(state));
  kill(state, mob, 1000);
  assert.equal(rolls, 1);
  assert.equal(state.echo.pending.length, 1);
  assert.equal(state.echo.kills, 0);
  value = 0.5;
  for (let i = 0; i < 1000; i++) kill(state, mob, 1000);
  assert.equal(rolls, 2);
  assert.equal(state.echo.pending.length, 1);
  assert.equal(state.echo.kills, 0);
  /* 5★ conta (hunts BLOOD ROTTEN usam mobs 5★); mob sem bestiário não. */
  const five = Object.assign({}, mob, { slug: "sulphider", def: { best: { stars: 5 } } });
  for (let i = 0; i < 1000; i++) kill(state, five, 1000);
  assert.equal(rolls, 3);
  assert.equal(state.echo.pending.length, 1);
  const noStars = Object.assign({}, mob, { slug: "plunder-patriarch", def: {} });
  for (let i = 0; i < 1000; i++) kill(state, noStars, 1000);
  assert.equal(rolls, 3);
  kill(state, Object.assign({}, mob, { summoned: true }), 1000);
  assert.equal(state.echo.kills, 0);
  const other = { kind: "boss", events: [] };
  kill(other, mob, 1000);
  assert.equal(other.echo.kills || 0, 0);
  console.log(`${server ? "server" : "client"}: OK`);
}
