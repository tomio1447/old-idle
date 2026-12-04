/* Regressão: segundo slot de arma do paladino (arco × besta). O Helper define
 * thresholds de alvos ("use crossbow com N / use bow com M") e a arma "na mão"
 * (equip.weapon) troca sozinha — maior threshold <= nº de alvos vivos, empate
 * mantém a atual, mão vazia promove a reserva. */
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm");
const root = path.join(__dirname, ".."), jsDir = path.join(root, "game", "js");
const combatSrc = fs.readFileSync(path.join(jsDir, "combat.js"), "utf8");
const accSrc = fs.readFileSync(path.join(jsDir, "accessories.js"), "utf8");
const playerSrc = fs.readFileSync(path.join(jsDir, "player.js"), "utf8");
const uiSrc = fs.readFileSync(path.join(jsDir, "ui.js"), "utf8");
const presetsSrc = fs.readFileSync(path.join(jsDir, "helper-presets.js"), "utf8");
const indexSrc = fs.readFileSync(path.join(root, "game", "index.html"), "utf8");
function must(ok, msg) { if (!ok) throw Error(msg); }
function sliceFn(src, name) {
  const start = src.indexOf("function " + name + "(");
  if (start < 0) throw Error("função " + name + " não encontrada");
  let depth = 0;
  for (let j = src.indexOf("{", start); j < src.length; j++) {
    const ch = src[j];
    if (ch === "{") depth++;
    else if (ch === "}") { depth--; if (!depth) return src.slice(start, j + 1); }
  }
  throw Error("fim de " + name + " não achado");
}

/* ---------- cliente: pick/swap em sandbox ---------- */
const ITEMS = {
  "bow":           { s: "weapon", t: "distance", n: "Bow", atk: 10 },
  "crossbow":      { s: "weapon", t: "distance", n: "Crossbow", atk: 12 },
  "spear":         { s: "weapon", t: "distance", n: "Spear", atk: 25, inf: 1 },
  "sword":         { s: "weapon", t: "sword", n: "Sword", atk: 20 },
  "arrow":         { s: "ammo", n: "arrow", atk: 20, lvl: 1 },
  "bolt":          { s: "ammo", n: "bolt", atk: 30, lvl: 1 },
  "power-bolt":    { s: "ammo", n: "power bolt", atk: 40, lvl: 1 },
  "quiver":        { s: "shield", t: "quiver", n: "Quiver" },
};
const ctx = {
  console, Math, Infinity, JSON,
  GAMEDATA: { items: ITEMS },
  itemVocationAllowed: () => true,
  canUseQuiver: () => true,
  equippedQuiver: (p) => (p.equip && p.equip.shield) || null,
  onlineAuthorityCombat: () => false,
  sessionToken: () => "tok",
  accountSelectInstanceAmmo: () => Promise.resolve({ ok: true }),
};
vm.createContext(ctx);
for (const [src, names] of [
  [combatSrc, ["weaponAmmoKind", "ammoCompatibleWithWeapon", "paladinWeaponKindOf",
               "paladinWeaponPick", "paladinWeaponSwap", "paladinAutoWeapon"]],
  [accSrc, ["paladinDualWeaponOk", "canEquipItem"]],
  [playerSrc, ["setActiveAmmo", "autoSelectAmmoForWeapon"]],
]) for (const n of names) vm.runInContext(sliceFn(src, n), ctx, { filename: n + ".js" });

const mkRp = () => ({ id: "rp1", voc: "royal paladin", level: 100, config: {},
  equip: { weapon: { item: "bow", count: 1 }, weapon2: { item: "crossbow", count: 1 },
           shield: { item: "quiver" }, ammo: { item: "arrow", count: Infinity } } });

must(ctx.paladinDualWeaponOk({ voc: "paladin" }) && ctx.paladinDualWeaponOk({ voc: "royal paladin" }) &&
     !ctx.paladinDualWeaponOk({ voc: "knight" }), "gate de vocação do segundo slot");

/* canEquipItem: só paladin, só distance no weapon2 */
{
  const rp = mkRp();
  must(ctx.canEquipItem(rp, "crossbow", "weapon2").slot === "weapon2", "crossbow deve equipar no weapon2");
  must(ctx.canEquipItem(rp, "bow", "weapon2").ok, "bow deve equipar no weapon2");
  must(!ctx.canEquipItem(rp, "sword", "weapon2").ok, "sword não pode ir pro weapon2");
  must(!ctx.canEquipItem({ voc: "knight", level: 100, equip: {} }, "crossbow", "weapon2").ok,
    "knight não tem segundo slot");
  must(ctx.canEquipItem(rp, "crossbow", "weapon").slot === "weapon", "weapon principal continua livre");
}

/* pick por nº de alvos: defaults crossbow=1, bow=2 */
{
  const rp = mkRp();
  /* setup: bow na mão + crossbow na reserva. 1 alvo pede bolt (threshold 1)
   * → troca; 3 alvos pede arrow (threshold 2 = maior <= 3) → já na mão. */
  must(ctx.paladinWeaponPick(rp, 1) === "weapon2", "1 alvo pede crossbow (bolt) → troca pra reserva");
  must(ctx.paladinWeaponPick(rp, 3) === "weapon", "3 alvos mantém bow na mão");
}

/* swap real: arma e munição acompanham */
{
  const rp = mkRp();
  rp.config.rpXbowTargets = 1; rp.config.rpBowTargets = 2;
  const c = { mobs: [{ hp: 10 }, { hp: 5 }] };   // 2 alvos → bow
  ctx.paladinAutoWeapon(c, rp);
  must(rp.equip.weapon.item === "bow" && rp.equip.weapon2.item === "crossbow",
    "2 alvos mantém bow na mão");
  c.mobs = [{ hp: 10 }];                          // 1 alvo → crossbow
  ctx.paladinAutoWeapon(c, rp);
  must(rp.equip.weapon.item === "crossbow" && rp.equip.weapon2.item === "bow",
    "1 alvo troca pra crossbow na mão");
  must(rp.equip.ammo.item === "bolt", "munição deve virar bolt com a crossbow");
  c.mobs = [{ hp: 1 }, { hp: 1 }, { hp: 1 }, { hp: 1 }]; // 4 alvos → bow volta
  ctx.paladinAutoWeapon(c, rp);
  must(rp.equip.weapon.item === "bow" && rp.equip.ammo.item === "arrow",
    "4 alvos volta pra bow + arrow");
}

/* munição preferida lembrada por tipo (refillBolt) */
{
  const rp = mkRp();
  rp.config.refillBolt = "power-bolt";
  const c = { mobs: [{ hp: 10 }] };
  ctx.paladinAutoWeapon(c, rp);
  must(rp.equip.ammo.item === "power-bolt", "troca pra crossbow usa a última bolt lembrada");
}

/* instâncias: loc acompanha o slot depois do swap */
{
  const rp = mkRp();
  rp.equip.weapon2 = { item: "crossbow", count: 1, instId: "i42" };
  rp.itemInstances = [{ id: "i42", slug: "crossbow", loc: "equip:weapon2" }];
  const c = { mobs: [{ hp: 10 }] };
  ctx.paladinAutoWeapon(c, rp);
  const inst = rp.itemInstances[0];
  must(inst.loc === "equip:weapon", "instância da crossbow deve seguir pro equip:weapon");
  must(rp.equip.weapon.instId === "i42", "instId segue na entrada da mão");
}

/* mesma regra em empate/edge cases */
{
  const rp = mkRp();
  rp.config.rpXbowTargets = 3; rp.config.rpBowTargets = 3;
  must(ctx.paladinWeaponPick(rp, 5) === "weapon", "empate de threshold mantém a arma atual");
  const two = mkRp(); two.equip.weapon2 = { item: "elvish-bow", count: 1 };
  must(ctx.paladinWeaponPick(two, 1) === null, "dois arcos não alterna");
  const empty = mkRp(); delete empty.equip.weapon;
  must(ctx.paladinWeaponPick(empty, 1) === "weapon2", "mão vazia promove a reserva");
  const spear = mkRp(); spear.equip.weapon = { item: "spear", count: 1 };
  must(ctx.paladinWeaponPick(spear, 1) === null, "spear na mão é escolha explícita — não troca");
  const knight = { voc: "knight", equip: mkRp().equip, config: {} };
  must(ctx.paladinWeaponPick(knight, 1) === null, "knight não usa a regra");
}

/* ---------- servidor: espelho no authoritative_engine ---------- */
const E = require(path.join(root, "server", "authoritative_engine.js"));
{
  const p = { voc: "royal paladin", level: 200, config: {}, itemInstances: [], bag: {},
    equip: { weapon: { item: "bow", count: 1 }, weapon2: { item: "crossbow", count: 1 },
             shield: { item: "quiver" }, ammo: { item: "arrow" } } };
  must(E.paladinWeaponPickAuth(p, 1) === "weapon2", "server: 1 alvo pede crossbow");
  must(E.paladinWeaponPickAuth(p, 4) === "weapon", "server: 4 alvos mantém bow");
  E.paladinAutoWeaponAuth(p, [{ hp: 9 }]);
  must(p.equip.weapon.item === "crossbow" && p.equip.weapon2.item === "bow",
    "server: swap real na autoridade");
  must(p.equip.ammo.item === "bolt", "server: munição troca pra bolt");
  const nonRp = { voc: "knight", level: 200, config: {}, equip: Object.assign({}, p.equip) };
  must(E.paladinWeaponPickAuth(nonRp, 1) === null, "server: knight fora da regra");
}

/* equipFromContainerAuth com opts.slot=weapon2 (crossbow tem imbSlots →
 * presença é a instância em loc:"bag", não o contador p.bag) */
{
  const p = { voc: "paladin", level: 200, config: {},
    itemInstances: [{ id: "xw1", slug: "crossbow", loc: "bag" }],
    bag: { sword: 1 }, equip: {}, gold: 0 };
  const r1 = E.equipFromContainerAuth(p, "crossbow", "bag", { slot: "weapon2" });
  must(r1.ok && p.equip.weapon2 && p.equip.weapon2.item === "crossbow" &&
       p.equip.weapon2.instId === "xw1" && p.itemInstances[0].loc === "equip:weapon2",
    "server: crossbow equipa no weapon2 via opts.slot");
  const r2 = E.equipFromContainerAuth(p, "sword", "bag", { slot: "weapon2" });
  must(!r2.ok, "server: sword rejeitado no weapon2");
  const knight = { voc: "knight", level: 200, config: {},
    itemInstances: [{ id: "xw2", slug: "crossbow", loc: "bag" }], bag: {}, equip: {} };
  const r3 = E.equipFromContainerAuth(knight, "crossbow", "bag", { slot: "weapon2" });
  must(!r3.ok, "server: knight rejeitado no weapon2");
}

/* ---------- asserts de fonte ---------- */
must(/const SLOT_ORDER_PALADIN\s*=[\s\S]*"weapon", "armor", "shield",[\s\S]*"weapon2", "legs"/.test(uiSrc),
  "ui.js: SLOT_ORDER_PALADIN deve empilhar weapon2 embaixo de weapon");
must(/SLOT_LABELS[\s\S]*weapon2:\s*"arma 2"/.test(uiSrc), "ui.js: label do slot weapon2");
must(/rp-xbow-targets[\s\S]*rp-bow-targets/.test(uiSrc), "ui.js: scrollbars do helper ATAQUE");
must(/paladinDualWeaponOk\(p\)[\s\S]{0,400}rp-xbow-targets/.test(uiSrc),
  "ui.js: bloco do helper deve ser gated por paladinDualWeaponOk");
must(/paladinAutoWeapon\(c,\s*p\)/.test(combatSrc), "combat.js: pick deve rodar no playerAttack");
const engSrc = fs.readFileSync(path.join(root, "server", "authoritative_engine.js"), "utf8");
must(/paladinAutoWeaponAuth\(item\.p,living\)/.test(engSrc), "engine: pick deve rodar no step");
must(/opts\.slot[\s\S]{0,120}weapon2/.test(engSrc), "engine: equipFromContainerAuth deve honrar opts.slot");
const srvSrc = fs.readFileSync(path.join(root, "server", "server.js"), "utf8");
must((srvSrc.match(/slot:body\.slot\?String\(body\.slot\):null/g) || []).length >= 2,
  "server.js: ambos os call sites devem repassar body.slot");
must(/"rpBowTargets",\s*"rpXbowTargets"/.test(presetsSrc),
  "helper-presets: thresholds precisam estar na whitelist do cfg");
must(/js\/accessories\.js\?v=rp-dual-v1/.test(indexSrc) && /js\/combat\.js\?v=rp-dual-v1/.test(indexSrc) &&
     /js\/ui\.js\?v=rp-dual-v1/.test(indexSrc) && /js\/helper-presets\.js\?v=rp-dual-v1/.test(indexSrc),
  "index.html: cache-bust rp-dual-v1 nos 4 scripts");

console.log("OK: dual-weapon do RP — slot weapon2, gate de vocação, pick por nº de alvos, " +
  "swap arma+munição+instância, espelho no servidor e UI do helper.");
