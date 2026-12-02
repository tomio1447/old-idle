"use strict";

const assert = require("assert");
const { advanceTrainingPlayer } = require("../server/authoritative_engine");
const PropertyTraining = require("../server/property_training");
const property = { guildId: 1, revision: 1, furniture: [{ id: "dummy", catalogId: "offer", status: "placed", x: 2, y: 2, z: 7, rotation: 0 }] };
const model = { id: "small", version: 1, floor: 7 };
const definitions = [{ id: "offer", kind: "dummy", published: true, width: 1, height: 1 }];
const adjacent = { x: 1, y: 2, z: 7 };
const validated = PropertyTraining.begin(property, model, definitions, adjacent, "dummy", 1000000);
assert(validated && PropertyTraining.valid(validated, property, model, definitions, adjacent));
assert.equal(validated.dummyCount, 1); assert(Math.abs(validated.bonus - 0.17) < 0.000001);
const stacked = PropertyTraining.begin(Object.assign({}, property, { furniture: property.furniture.concat({
  id: "stored-dummy", catalogId: "offer", status: "stored" }) }), model, definitions, adjacent, "dummy", 1000000);
assert.equal(stacked.dummyCount, 2); assert(Math.abs(stacked.bonus - 0.19) < 0.000001);
/* Alcance: até 7 SQM (Chebyshev); model sem walkable = campo aberto. */
assert(PropertyTraining.begin(property, model, definitions, { x: 0, y: 0, z: 7 }, "dummy", 1000000), "2 SQM vale");
assert(PropertyTraining.begin(property, model, definitions, { x: 9, y: 9, z: 7 }, "dummy", 1000000), "diagonal 7 SQM vale");
assert.equal(PropertyTraining.begin(property, model, definitions, { x: 10, y: 2, z: 7 }, "dummy", 1000000), null, "8 SQM não vale");
assert.equal(PropertyTraining.begin(property, model, definitions, { x: 1, y: 2, z: 6 }, "dummy", 1000000), null, "andar errado não vale");
/* Parede bloqueia a linha de visão: (1,2) fora do walkable. */
const walled = { id: "small", version: 1, floor: 7, walkable: [] };
for (let y = 0; y < 6; y++) for (let x = 0; x < 6; x++) if (!(x === 1 && y === 2)) walled.walkable.push({ x, y, z: 7 });
assert.equal(PropertyTraining.begin(property, walled, definitions, { x: 0, y: 2, z: 7 }, "dummy", 1000000), null, "parede em (1,2) bloqueia a linha reta");
assert(PropertyTraining.begin(property, walled, definitions, { x: 0, y: 0, z: 7 }, "dummy", 1000000), "diagonal por (1,1) livre passa");
assert(PropertyTraining.begin(property, walled, definitions, { x: 0, y: 4, z: 7 }, "dummy", 1000000), "caminho por baixo da parede passa");
assert.equal(PropertyTraining.valid(validated, Object.assign({}, property, { revision: 2 }), model, definitions, adjacent), false);
assert.equal(PropertyTraining.valid(validated, Object.assign({}, property, { guildId: 2 }), model, definitions, adjacent), false);
assert.equal(PropertyTraining.valid(validated, property, Object.assign({}, model, { version: 2 }), definitions, adjacent), false);
assert.equal(PropertyTraining.begin(property, model, [Object.assign({}, definitions[0], { published: false })], adjacent, "dummy", 1000000), null);
const clone = (p) => JSON.parse(JSON.stringify(p));
const context = { kind: "property-dummy", id: "trusted-context-01", since: 1000000, bonus: 0.17 };
function player(plan, skill = "magic") {
  return { voc: "sorcerer", level: 100, hp: 123, mp: 45, ml: 100, manaSpent: 0,
    skills: { sword: 100, shield: 100 }, skillTries: {},
    trainingExercise: { active: true, skill, activePlan: plan, balances: { exercise: 100, lasting: 100 } } };
}
function run(plan, trusted, skill = "magic", boosted = false) {
  const p = player(plan, skill);
  if (boosted) p.skillBoost = { leftMs: 10000, mul: 2 };
  advanceTrainingPlayer(p, 1000000, "training-session", false, "holder", false, trusted);
  const result = advanceTrainingPlayer(p, 1002000, "training-session", false, "holder", false, trusted);
  assert.equal(result.hits, 1); assert.equal(p.hp, 123); assert.equal(p.mp, 45);
  return p;
}
for (const [plan, normal, effective] of [["free", 1, 1.17], ["exercise", 1.25, 1.42], ["lasting", 1.5, 1.67]]) {
  for (const boosted of [false, true]) {
    const base = run(plan, null, "magic", boosted), dummy = run(plan, context, "magic", boosted);
    assert(Math.abs(dummy.manaSpent / base.manaSpent - effective / normal) < 0.000001, `${plan}: expected ${effective * 100}% efficacy`);
    assert(dummy.skillTries.shield > base.skillTries.shield);
    assert.deepEqual(dummy.trainingExercise.balances, base.trainingExercise.balances);
    if (boosted) assert.equal(dummy.skillBoost.leftMs, base.skillBoost.leftMs);
  }
  const base = run(plan, null, "sword"), dummy = run(plan, context, "sword");
  assert(dummy.skillTries.sword > base.skillTries.sword); assert(dummy.skillTries.shield > base.skillTries.shield);
}
{
  const base = run("free", null), twoDummies = run("free", Object.assign({}, context, { bonus: stacked.bonus }));
  assert(Math.abs(twoDummies.manaSpent / base.manaSpent - 1.19) < 0.000001, "two acquired dummies must add 19 pp");
}
const forged = player("free"), reference = clone(forged);
forged.propertyBonus = 999; forged.trainingExercise.dummyBonus = 999;
for (const p of [forged, reference]) {
  advanceTrainingPlayer(p, 1000000, "training-session", false, "holder", false);
  advanceTrainingPlayer(p, 1002000, "training-session", false, "holder", false);
}
assert.equal(forged.manaSpent, reference.manaSpent);
const p = player("free");
advanceTrainingPlayer(p, 1000000, "training-session", false, "holder", false);
assert.equal(advanceTrainingPlayer(p, 1002000, "training-session", false, "holder", false, context).hits, 0);
assert.equal(advanceTrainingPlayer(p, 1004000, "training-session", false, "holder", false, context).hits, 1);
const before = p.manaSpent;
assert.equal(advanceTrainingPlayer(p, 1006000, "training-session", false, "holder", false, null).hits, 0);
assert.equal(p.manaSpent, before);
console.log("OK: trusted dummy effectiveness +15% store flat +2 pp per acquired dummy (117/142/167% for one), stored+placed count, skill/ML/shield, boosts/charges and context isolation.");
