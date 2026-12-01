/* Teste da CAP compartilhada da conta:
 *  - accountCapForLevel: 1000 + 25*level
 *  - db.accountSharedInventory carimba shared.cap com o level da conta
 *  - applySharedToPlayer espelha shared.cap em p.cap de TODOS os chars
 *  - freeCapacity fica igual entre chars de vocações diferentes (o bug:
 *    inventário compartilhado + cap individual bloqueava um e não o outro)
 *  - maxStats usa a nova fórmula 1000 + 25*level
 */
"use strict";
const SharedInv = require("../server/shared_inventory");
const ENGINE = require("../server/authoritative_engine");
const { JsonStore } = (() => {
  // JsonStore é exportado pelo db.js junto com getDb — pego o prototype.
  const dbmod = require("../server/db");
  return { JsonStore: dbmod.JsonStore || null };
})();

let pass = 0, fail = 0;
const ok = (cond, name) => { if (cond) { pass++; console.log("ok -", name); } else { fail++; console.log("FAIL -", name); } };

// 1) fórmula
ok(SharedInv.accountCapForLevel(1) === 1025, "cap lvl1 = 1025");
ok(SharedInv.accountCapForLevel(400) === 11000, "cap lvl400 = 11000");
ok(SharedInv.accountCapForLevel(1005) === 26125, "cap lvl1005 = 26125");
ok(SharedInv.accountCapForLevel(0) === 1025, "cap lvl0 clamp = 1025");
ok(SharedInv.ACCOUNT_CAP_BASE === 1000 && SharedInv.ACCOUNT_CAP_PER_LEVEL === 25, "constantes exportadas");

// 2) JsonStore.accountSharedInventory carimba cap da conta
const store = Object.create(require("../server/db").JsonStore.prototype);
store.findAccountById = (id) => id === 7 ? { id: 7, level: 400, shared_inventory: {
  v: 1, seq: 1, bag: {}, lootPouch: {}, supplyStash: {}, depot: [],
  itemInstances: [], rewardChest: {}, rewardChestBundles: [],
  legacyPouchDone: 1, forgeResourcesDone: 1, stashSharedDone: 1,
  staminaSharedDone: 1, charmsSharedDone: 1,
} } : null;
store.charactersOf = () => [];
store._save = () => {};
const shared = store.accountSharedInventory(7);
ok(shared.cap === 11000, `shared.cap carimbado (${shared.cap})`);

// 3) applySharedToPlayer espelha em p.cap nos dois chars
const pKnight = { level: 400, voc: "knight", equip: {} };
const pSorc = { level: 400, voc: "sorcerer", equip: {} };
SharedInv.applySharedToPlayer(pKnight, shared);
SharedInv.applySharedToPlayer(pSorc, shared);
ok(pKnight.cap === 11000 && pSorc.cap === 11000, `p.cap espelhado nos dois chars (${pKnight.cap}/${pSorc.cap})`);

// 4) freeCapacity idêntico com o mesmo inventário compartilhado
const items = { "gold-coin": 5000 }; // 0.1oz cada = 500oz
pKnight.bag = items; pKnight.lootPouch = {}; pKnight.supplyStash = {};
pSorc.bag = items; pSorc.lootPouch = {}; pSorc.supplyStash = {};
const fK = ENGINE.freeCapacity(pKnight), fS = ENGINE.freeCapacity(pSorc);
ok(fK === fS, `freeCapacity igual entre vocs (${fK} = ${fS})`);
ok(fK > 0, "freeCapacity positivo");

// 5) maxStats: fórmula nova (1000+25*level) e piso account cap
const mSorc = ENGINE.maxStats({ level: 400, voc: "sorcerer", equip: {} });
ok(mSorc.cap === 11000, `maxStats sorcerer 400 = 11000 (${mSorc.cap})`);
const mStamped = ENGINE.maxStats({ level: 400, voc: "knight", equip: {}, cap: 11000 });
ok(mStamped.cap === 11000, `maxStats com cap carimbada = 11000 (${mStamped.cap})`);
const mLow = ENGINE.maxStats({ level: 8, voc: "knight", equip: {} });
ok(mLow.cap === 1200, `maxStats lvl8 = 1200 (${mLow.cap})`);

// 6) DEFAULT_PLAYER_CAP
ok(ENGINE.DEFAULT_PLAYER_CAP === 1000, "DEFAULT_PLAYER_CAP = 1000");

console.log(`\n${pass} ok, ${fail} falhas`);
process.exit(fail ? 1 : 0);
