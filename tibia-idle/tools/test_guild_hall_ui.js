"use strict";

const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const button = { hidden: true, listeners: {}, addEventListener(type, fn) { this.listeners[type] = fn; } };
const host = { innerHTML: "", isConnected: true, querySelector() { return null; } };
const listeners = {}, intervals = [];
let charId = "1", token = "session-one", response;
let calls = 0;
const data = { ok: true, guildId: 1, guildName: "<script>bad</script>", canManage: true, hall: null,
  acquisitionCoins: 500, coins: 1000, points: 7, available: false,
  unavailableReason: "Mapa indisponível", furniture: [], templates: [
    { id: "small", name: "Small", stage: 1, published: false, price: null },
    { id: "medium", name: "Medium", stage: 2, published: false, price: 1000 },
    { id: "large", name: "Large", stage: 3, published: false, price: null },
  ] };
const ctx = {
  document: { hidden: false, getElementById() { return button; } },
  window: { addEventListener(type, fn) { listeners[type] = fn; } },
  G: { p: { id: 1 } }, GUILD_UI: {},
  guildOnlineMode: () => !!token, sessionToken: () => token, sessionCharId: () => charId,
  guildApi: async () => { calls++; return response || { data }; },
  guildEsc: (v) => String(v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"),
  fmtFull: (v) => String(v),
  setInterval: (fn) => { intervals.push(fn); },
};
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname, "../game/js/guild-hall-ui.js"), "utf8"), ctx);
(async () => {
  await ctx.refreshGuildHallButton(); assert.equal(button.hidden, true);
  response = { data: Object.assign({}, data, { hall: { guildId: 1 } }) };
  await ctx.refreshGuildHallButton(); assert.equal(button.hidden, false);
  token = ""; await ctx.refreshGuildHallButton(); assert.equal(button.hidden, true);
  token = "session-one"; response = null;
  await ctx.renderGuildHallPanel(host, 1);
  assert(host.innerHTML.includes("&lt;script&gt;bad&lt;/script&gt;"));
  assert(!host.innerHTML.includes("<script>bad"));
  assert(host.innerHTML.includes('data-gh-acquire disabled'));
  assert(host.innerHTML.includes("Nenhum TC será debitado"));
  assert(host.innerHTML.includes("1000 TC")); assert(host.innerHTML.includes("Preço ainda não definido"));
  assert(host.innerHTML.includes("Lasting 150%"));
  assert(host.innerHTML.includes("Transferências indisponíveis"));
  await ctx.renderGuildHallPanel(host, 99);
  assert(!host.innerHTML.includes("gh-summary"));
  let resolve;
  ctx.guildApi = () => new Promise((done) => { resolve = done; });
  host.innerHTML = "";
  const stale = ctx.renderGuildHallPanel(host, 1);
  charId = "2"; resolve({ data }); await stale;
  assert(!host.innerHTML.includes("gh-summary"));
  ctx.guildApi = async () => ({ data });
  ctx.bindGuildHallButton(); ctx.bindGuildHallButton();
  assert.equal(intervals.length, 1); assert(button.listeners.click);
  assert(listeners["tibia-idle-session-invalid"]);
  await Promise.resolve(); listeners["tibia-idle-session-invalid"](); assert.equal(button.hidden, true);
  const html = fs.readFileSync(path.join(__dirname, "../game/index.html"), "utf8");
  const training = html.indexOf('id="btn-training"'), hall = html.indexOf('id="btn-guild-hall"');
  assert(hall > training && hall < html.indexOf("</nav>", training));
  assert(calls >= 3);
  console.log("OK: Guild Hall UI: conditional button, acquisition disabled, escaped content, ownership and stale response isolation.");
})().catch((error) => { console.error(error); process.exitCode = 1; });
