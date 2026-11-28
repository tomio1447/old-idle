"use strict";
/* Aba FORJA do Helper (VIP) — substitui a aba MAGIAS. Cobre o wiring
 * (tab/painel/renderer/whitelist) e a lógica funcional de
 * forgeHelperAutoRun + authForgeHelperAutoRun (paridade cliente×engine). */
const fs = require("fs"), path = require("path"), vm = require("vm");
const ROOT = path.join(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");

let n = 0;
const ok = (cond, msg) => { n++; if (!cond) { console.error("FALHOU:", msg); process.exit(1); } };

// --- index.html: tab/painel Forja no lugar de Magias ---
const html = read("game/index.html");
ok(html.includes('data-panel="forge"'), "tab Forja ausente");
ok(html.includes('id="helper-forge"'), "painel #helper-forge ausente");
ok(!html.includes('data-panel="spells"'), "tab Magias ainda presente");
ok(!html.includes('id="helper-spells"'), "painel #helper-spells ainda presente");
ok(!html.includes("renderSpells"), "renderSpells ainda referenciado no html");

// --- i18n ---
const i18n = read("game/js/i18n.js");
ok(i18n.includes('"tab.forge": "Forja"'), "i18n PT tab.forge");
ok(i18n.includes('"tab.forge": "Forge"'), "i18n EN tab.forge");
ok(!i18n.includes('"tab.spells"'), "i18n tab.spells deveria sair junto com a aba");

// --- helper-presets: chaves na whitelist (propaga pos.cfg -> authority) ---
const hp = read("game/js/helper-presets.js");
ok(hp.includes('"forgeAutoDustLimit"'), "forgeAutoDustLimit fora da whitelist");
ok(hp.includes('"forgeAutoCore"'), "forgeAutoCore fora da whitelist");

// --- ui.js: renderer da aba com gate VIP ---
const ui = read("game/js/ui.js");
ok(ui.includes("function renderForgeHelper"), "renderForgeHelper ausente");
ok(ui.includes("renderForgeHelper(p)"), "renderForgeHelper não chamada no renderHelper");
ok(ui.includes('data-forge-auto'), "botões data-forge-auto ausentes");
ok(ui.includes("isVip()") && ui.includes("disabled"), "gate VIP/tooltip ausente");
ok(!ui.includes("function renderSpells"), "renderSpells deveria ter sido removida");

// --- game.js: sem chamada a renderSpells ---
ok(!read("game/js/game.js").includes("renderSpells("), "game.js ainda chama renderSpells");

// --- engine: espelho server-side ---
const eng = read("server/authoritative_engine.js");
ok(eng.includes("function authForgeHelperAutoRun"), "authForgeHelperAutoRun ausente");
ok(eng.includes("authForgeHelperAutoRun(leader,auth,stepTs)"), "auto-run não chamado no ganho de dust");
ok(eng.includes("accountIsVip(leader)"), "engine sem gate VIP no auto-run");
ok(eng.includes("leader._forgeDirty=1"), "auto-run não marca _forgeDirty p/ flush no shared");

// --- combat.js: auto-run offline após o ganho ---
const combat = read("game/js/combat.js");
ok(combat.includes("forgeHelperAutoRun(p)"), "combat.js não chama forgeHelperAutoRun");
ok(combat.includes('"helper-forge"') || combat.includes('nome: "helper-forge"'), "evento helper-forge ausente");

// --- ícones das tabs do Helper ---
ok(html.includes('assets/item/ultimate-health-potion.gif'), "ícone Cura (ultimate health potion)");
ok(html.includes('assets/item/stone-skin-amulet.png'), "ícone Equipamento (stoneskin amulet)");
ok(html.includes('id="helper-atk-icon"'), "ícone dinâmico da aba Ataque");
ok(html.includes('assets/spell/icon-48.png'), "ícone Combo (exevo gran mas flam)");
ok(html.includes('assets/item/exalted-core.gif'), "ícone Forja (exalted core)");
ok(ui.includes("helper-atk-icon") && ui.includes("stanceIconByVoc"), "mapa de postura por vocação ausente");
// Regressão: renderForgeHelper não pode estar dentro de comentário não
// fechado (/* sem */) — a função inteira era engolida e a aba ficava vazia.
const beforeFn = ui.slice(0, ui.indexOf("function renderForgeHelper"));
ok(beforeFn.lastIndexOf("/*") < beforeFn.lastIndexOf("*/"),
  "comentário não fechado engole renderForgeHelper");
for (const v of ["knight: \"187\"", "paladin: \"189\"", "sorcerer: \"198\"", "druid: \"203\"", "monk: \"163\""])
  ok(ui.includes(v), "stanceIconByVoc falta " + v);
// ícones existem em disco
for (const a of ["game/assets/spell/icon-187.png", "game/assets/spell/icon-189.png",
  "game/assets/spell/icon-198.png", "game/assets/spell/icon-203.png", "game/assets/spell/icon-163.png",
  "game/assets/spell/icon-48.png", "game/assets/spell/icon-7.png", "game/assets/spell/icon-123.png",
  "game/assets/item/ultimate-health-potion.gif", "game/assets/item/stone-skin-amulet.png",
  "game/assets/item/exalted-core.gif"])
  ok(fs.existsSync(path.join(ROOT, a)), "asset ausente: " + a);
// label dentro de span (data-i18n usa textContent — mataria o <img>)
ok(html.includes('helper-tab-icon" src="assets/item/ultimate-health-potion.gif" alt=""><span data-i18n="tab.heal">'),
  "label de Cura sem span (i18n apagaria o ícone)");
ok(read("game/css/layout.css").includes(".helper-tab-icon"), "CSS .helper-tab-icon ausente");

// --- funcional: forgeHelperAutoRun no sandbox com forge.js/forgedata.js reais ---
const sandbox = {
  window: {}, isVip: () => true,
  console, Math, Number, String, Object, Array, JSON, Date, parseInt, parseFloat,
};
sandbox.window = sandbox;
vm.createContext(sandbox);
for (const f of ["game/js/forgedata.js", "game/js/forge.js"])
  vm.runInContext(read(f), sandbox, { filename: f });

const p = { dust: 300, dustLimit: 110, slivers: 120, exaltedCores: 0, config: { forgeAutoDustLimit: true, forgeAutoCore: true }, itemInstances: [], depot: [], equip: {}, bag: {}, forge: {} };
const r = vm.runInContext("forgeHelperAutoRun", sandbox)(p);
// dustLimit 110 -> custo 35/36/37...: 300 dust sobe vários níveis; slivers 120 -> 2 cores
ok(r && r.dustUps > 0, "dustUps = 0 com dust suficiente");
ok(p.dustLimit > 110, "dustLimit não subiu");
ok(r.cores === 2 && p.slivers === 20 && p.exaltedCores === 2, "slivers→cores errado: " + JSON.stringify({ cores: p.exaltedCores, slivers: p.slivers }));

// sem flags -> nada
const p2 = { dust: 300, dustLimit: 110, slivers: 120, config: {}, itemInstances: [], depot: [], equip: {}, bag: {}, forge: {} };
ok(vm.runInContext("forgeHelperAutoRun", sandbox)(p2) === null, "auto-run rodou sem flags");
ok(p2.dust === 300 && p2.slivers === 120, "sem flags mutou recursos");

// sem VIP -> nada
sandbox.isVip = () => false;
const p3 = { dust: 300, dustLimit: 110, slivers: 120, config: { forgeAutoDustLimit: true, forgeAutoCore: true }, itemInstances: [], depot: [], equip: {}, bag: {}, forge: {} };
ok(vm.runInContext("forgeHelperAutoRun", sandbox)(p3) === null, "auto-run rodou sem VIP");
ok(p3.dust === 300 && p3.slivers === 120, "sem VIP mutou recursos");

console.log(`OK: aba Forja (VIP) no lugar de Magias — ${n} asserções`);
