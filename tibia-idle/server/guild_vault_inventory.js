"use strict";
const Engine = require("./authoritative_engine");
const copy = (v) => JSON.parse(JSON.stringify(v));
function receive(player, slug, quantity, instance) {
  const work = copy(player);
  let result;
  if (instance) {
    work.depot.push(instance.id);
    work.itemInstances.push(Object.assign(copy(instance), { loc: "depot" }));
    result = Engine.depotActionAuth(work, { action: "retrieve", ref: instance.id });
    const actual = work.itemInstances.find((i) => String(i.id) === String(instance.id));
    if (!actual || Object.keys(instance).some((key) => key !== "loc" && JSON.stringify(actual[key]) !== JSON.stringify(instance[key]))) return { ok: false };
  } else result = { ok: Engine.authAddItemToBag(work, slug, quantity) };
  if (!result.ok) return result;
  for (const key of ["bag", "depot", "itemInstances"]) player[key] = work[key];
  return result;
}
module.exports = { items: Engine.ITEMS, needsInstance: Engine.authItemNeedsBagInstance, receive };
