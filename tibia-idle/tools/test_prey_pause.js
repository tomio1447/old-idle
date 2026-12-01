/* Teste da regra "tempo de prey só decai caçando":
 *  - extractSharedFromPlayer carimba shared.prey.at
 *  - applySharedToPlayer desliza `until` pelo intervalo desde a última
 *    escrita (tempo fora de hunt não consome o relógio de 2h)
 *  - aplicações consecutivas não deslizam em dobro
 *  - shared sem prey.at (legado) só ganha o carimbo
 */
"use strict";
const SharedInv = require("../server/shared_inventory");

let pass = 0, fail = 0;
const ok = (cond, name) => { if (cond) { pass++; console.log("ok -", name); } else { fail++; console.log("FAIL -", name); } };

const realNow = Date.now;
let fakeNow = 1_000_000;
Date.now = () => fakeNow;
try {
  const basePrey = () => ({ slots: [
    { selected: { creature: "rat", bonus: "exp", step: 1, until: fakeNow + 7200000 } },
    { selected: { creature: "rotworm", bonus: "loot", step: 2, until: fakeNow + 3600000 } },
    { selected: null },
  ], wildcards: 3 });

  // 1) extract carimba prey.at
  const shared = SharedInv.emptySharedInventory();
  const p = { prey: basePrey(), equip: {} };
  SharedInv.extractSharedFromPlayer(p, shared);
  ok(shared.prey.at === fakeNow, `extract carimba prey.at (${shared.prey.at})`);

  // 2) 1h fora de hunt → apply desliza until por 1h
  const untilBefore = shared.prey.slots[0].selected.until;
  fakeNow += 3600000;
  const p2 = { equip: {} };
  SharedInv.applySharedToPlayer(p2, shared);
  ok(p2.prey.slots[0].selected.until === untilBefore + 3600000,
    `until deslizou 1h fora da hunt (${p2.prey.slots[0].selected.until - untilBefore}ms)`);
  ok(p2.prey.slots[1].selected.until === shared.prey.slots[1].selected.until, "referência compartilhada");

  // 3) apply imediato não desliza de novo (at fresco → dt≈0)
  const u = p2.prey.slots[0].selected.until;
  const p3 = { equip: {} };
  SharedInv.applySharedToPlayer(p3, shared);
  ok(p3.prey.slots[0].selected.until === u, "sem double-slide em apply consecutivo");

  // 4) extract durante a hunt carimba de novo → apply pós-fim só desliza o gap
  const shared2 = SharedInv.emptySharedInventory();
  const ph = { prey: basePrey(), equip: {} };
  SharedInv.extractSharedFromPlayer(ph, shared2);        // join hunt: at=T
  fakeNow += 7200000;                                   // 2h caçando
  ph.prey.slots[0].selected = null;                     // expirou no combate (engine)
  ph.prey.slots[1].selected.until = fakeNow - 100000;   // já vencida no extract
  ph.prey.slots[2].selected = { creature: "orc", bonus: "exp", step: 1, until: fakeNow + 1800000 };
  SharedInv.extractSharedFromPlayer(ph, shared2);        // extract do fim: at=T+2h
  fakeNow += 3600000;                                   // 1h offline na cidade
  const ph2 = { equip: {} };
  SharedInv.applySharedToPlayer(ph2, shared2);
  ok(ph2.prey.slots[0].selected === null, "slot expirado na hunt não volta");
  ok(ph2.prey.slots[1].selected.until <= fakeNow,
    `slot vencido no extract não ressuscita (until=${ph2.prey.slots[1].selected.until})`);
  ok(ph2.prey.slots[2].selected.until === fakeNow + 1800000,
    `slot ativo preserva restante de hunt (${ph2.prey.slots[2].selected.until - fakeNow}ms)`);

  // 5) legado sem `at`: só carimba, não desliza
  const shared3 = SharedInv.emptySharedInventory();
  shared3.prey = basePrey();
  const u5 = shared3.prey.slots[0].selected.until;
  fakeNow += 60000;
  const p5 = { equip: {} };
  SharedInv.applySharedToPlayer(p5, shared3);
  ok(p5.prey.slots[0].selected.until === u5, "prey legado sem at: sem slide");
  ok(shared3.prey.at === fakeNow, "carimbo inicial no legado");

  // 6) mergeSharedFromPlayer também carimba
  const shared4 = SharedInv.emptySharedInventory();
  const pm = { prey: basePrey(), equip: {} };
  SharedInv.mergeSharedFromPlayer(pm, shared4, {});
  ok(shared4.prey.at === fakeNow, "mergeSharedFromPlayer carimba prey.at");
} finally { Date.now = realNow; }

console.log(`\n${pass} ok, ${fail} falhas`);
process.exit(fail ? 1 : 0);
