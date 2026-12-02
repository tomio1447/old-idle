"use strict";

const maps = require("../game/data/guild-halls.json");
const furniture = require("../game/data/guild-furniture.json");

function freeze(value) {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    Object.values(value).forEach(freeze);
    Object.freeze(value);
  }
  return value;
}

module.exports = freeze({ version: 3, releaseReady: true, acquisitionCoins: 500,
  dummyBonus: 0.02, dummyStoreBonus: 0.15, initialTemplate: "guild-hall-small", templates: maps.templates, furniture: furniture.items });
