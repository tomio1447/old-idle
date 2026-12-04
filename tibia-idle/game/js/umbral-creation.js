/* umbral-creation.js — NPC Umbral Creation (Guzzlemaw). */
"use strict";

const UMBRAL_ITEMS = {
  "crude-umbral-blade": {
    "n": "Crude Umbral Blade",
    "s": "weapon",
    "t": "sword",
    "cid": 20064,
    "w": 63,
    "sell": 0,
    "atk": 48,
    "def": 26
  },
  "umbral-blade": {
    "n": "Umbral Blade",
    "s": "weapon",
    "t": "sword",
    "cid": 20065,
    "w": 59,
    "sell": 0,
    "atk": 50,
    "def": 29,
    "imbSlots": 1
  },
  "umbral-masterblade": {
    "n": "Umbral Masterblade",
    "s": "weapon",
    "t": "sword",
    "cid": 20066,
    "w": 55,
    "sell": 0,
    "atk": 52,
    "def": 31,
    "imbSlots": 1
  },
  "crude-umbral-slayer": {
    "n": "Crude Umbral Slayer",
    "s": "weapon",
    "t": "sword",
    "cid": 20067,
    "w": 100,
    "sell": 0,
    "atk": 51,
    "def": 29,
    "th": true
  },
  "umbral-slayer": {
    "n": "Umbral Slayer",
    "s": "weapon",
    "t": "sword",
    "cid": 20068,
    "w": 95,
    "sell": 0,
    "atk": 52,
    "def": 31,
    "imbSlots": 1,
    "th": true
  },
  "umbral-master-slayer": {
    "n": "Umbral Master Slayer",
    "s": "weapon",
    "t": "sword",
    "cid": 20069,
    "w": 90,
    "sell": 0,
    "atk": 54,
    "def": 35,
    "imbSlots": 2,
    "th": true
  },
  "crude-umbral-axe": {
    "n": "Crude Umbral Axe",
    "s": "weapon",
    "t": "axe",
    "cid": 20070,
    "w": 90,
    "sell": 0,
    "atk": 49,
    "def": 24
  },
  "umbral-axe": {
    "n": "Umbral Axe",
    "s": "weapon",
    "t": "axe",
    "cid": 20071,
    "w": 85,
    "sell": 0,
    "atk": 51,
    "def": 27,
    "imbSlots": 1
  },
  "umbral-master-axe": {
    "n": "Umbral Master Axe",
    "s": "weapon",
    "t": "axe",
    "cid": 20072,
    "w": 80,
    "sell": 0,
    "atk": 53,
    "def": 30,
    "imbSlots": 1
  },
  "crude-umbral-chopper": {
    "n": "Crude Umbral Chopper",
    "s": "weapon",
    "t": "axe",
    "cid": 20073,
    "w": 120,
    "sell": 0,
    "atk": 51,
    "def": 27,
    "th": true
  },
  "umbral-chopper": {
    "n": "Umbral Chopper",
    "s": "weapon",
    "t": "axe",
    "cid": 20074,
    "w": 115,
    "sell": 0,
    "atk": 52,
    "def": 30,
    "imbSlots": 1,
    "th": true
  },
  "umbral-master-chopper": {
    "n": "Umbral Master Chopper",
    "s": "weapon",
    "t": "axe",
    "cid": 20075,
    "w": 110,
    "sell": 0,
    "atk": 54,
    "def": 34,
    "imbSlots": 2,
    "th": true
  },
  "crude-umbral-mace": {
    "n": "Crude Umbral Mace",
    "s": "weapon",
    "t": "club",
    "cid": 20076,
    "w": 90,
    "sell": 0,
    "atk": 48,
    "def": 22
  },
  "umbral-mace": {
    "n": "Umbral Mace",
    "s": "weapon",
    "t": "club",
    "cid": 20077,
    "w": 85,
    "sell": 0,
    "atk": 50,
    "def": 26,
    "imbSlots": 1
  },
  "umbral-master-mace": {
    "n": "Umbral Master Mace",
    "s": "weapon",
    "t": "club",
    "cid": 20078,
    "w": 80,
    "sell": 0,
    "atk": 52,
    "def": 30,
    "imbSlots": 1
  },
  "crude-umbral-hammer": {
    "n": "Crude Umbral Hammer",
    "s": "weapon",
    "t": "club",
    "cid": 20079,
    "w": 170,
    "sell": 0,
    "atk": 51,
    "def": 27,
    "th": true
  },
  "umbral-hammer": {
    "n": "Umbral Hammer",
    "s": "weapon",
    "t": "club",
    "cid": 20080,
    "w": 165,
    "sell": 0,
    "atk": 53,
    "def": 30,
    "imbSlots": 1,
    "th": true
  },
  "umbral-master-hammer": {
    "n": "Umbral Master Hammer",
    "s": "weapon",
    "t": "club",
    "cid": 20081,
    "w": 160,
    "sell": 0,
    "atk": 55,
    "def": 34,
    "imbSlots": 2,
    "th": true
  },
  "crude-umbral-bow": {
    "n": "Crude Umbral Bow",
    "s": "distance",
    "t": "distance",
    "cid": 20082,
    "w": 50,
    "sell": 0,
    "atk": 2,
    "th": true
  },
  "umbral-bow": {
    "n": "Umbral Bow",
    "s": "distance",
    "t": "distance",
    "cid": 20083,
    "w": 45,
    "sell": 0,
    "atk": 4,
    "imbSlots": 1,
    "th": true
  },
  "umbral-master-bow": {
    "n": "Umbral Master Bow",
    "s": "distance",
    "t": "distance",
    "cid": 20084,
    "w": 40,
    "sell": 0,
    "atk": 6,
    "imbSlots": 2,
    "th": true
  },
  "crude-umbral-crossbow": {
    "n": "Crude Umbral Crossbow",
    "s": "distance",
    "t": "distance",
    "cid": 20085,
    "w": 130,
    "sell": 0,
    "atk": 3,
    "th": true
  },
  "umbral-crossbow": {
    "n": "Umbral Crossbow",
    "s": "distance",
    "t": "distance",
    "cid": 20086,
    "w": 125,
    "sell": 0,
    "atk": 6,
    "imbSlots": 1,
    "th": true
  },
  "umbral-master-crossbow": {
    "n": "Umbral Master Crossbow",
    "s": "distance",
    "t": "distance",
    "cid": 20087,
    "w": 120,
    "sell": 0,
    "atk": 9,
    "imbSlots": 2,
    "th": true
  },
  "crude-umbral-spellbook": {
    "n": "Crude Umbral Spellbook",
    "s": "amulet",
    "t": "accessory",
    "cid": 20088,
    "w": 40,
    "sell": 0,
    "def": 14,
    "ml": 1,
    "mag": 2
  },
  "umbral-spellbook": {
    "n": "Umbral Spellbook",
    "s": "amulet",
    "t": "accessory",
    "cid": 20089,
    "w": 35,
    "sell": 0,
    "def": 16,
    "imbSlots": 1,
    "ml": 2,
    "mag": 3
  },
  "umbral-master-spellbook": {
    "n": "Umbral Master Spellbook",
    "s": "amulet",
    "t": "accessory",
    "cid": 20090,
    "w": 30,
    "sell": 0,
    "def": 20,
    "imbSlots": 1,
    "ml": 4,
    "mag": 5
  },
  "cluster-of-solace": {
    "n": "cluster of solace",
    "s": null,
    "t": "loot",
    "cid": 20062,
    "w": 2.80,
    "sell": 0,
    "npcSell": 0
  },
  "dream-matter": {
    "n": "dream matter",
    "s": null,
    "t": "loot",
    "cid": 20063,
    "w": 3.90,
    "sell": 0,
    "npcSell": 0
  }
};

const UMBRAL_BASES = [
  "blade",
  "slayer",
  "axe",
  "chopper",
  "mace",
  "hammer",
  "bow",
  "crossbow",
  "spellbook"
];

/* 1 Dream Matter + 50 Clusters of Solace -> Crude Umbral item */
const UMBRAL_CRAFT = {
  cost: { "dream-matter": 1, "cluster-of-solace": 50 },
  recipes: [
  {
    "to": "crude-umbral-blade"
  },
  {
    "to": "crude-umbral-slayer"
  },
  {
    "to": "crude-umbral-axe"
  },
  {
    "to": "crude-umbral-chopper"
  },
  {
    "to": "crude-umbral-mace"
  },
  {
    "to": "crude-umbral-hammer"
  },
  {
    "to": "crude-umbral-bow"
  },
  {
    "to": "crude-umbral-crossbow"
  },
  {
    "to": "crude-umbral-spellbook"
  }
]
};

/* 1 Crude Umbral item + 75 Clusters -> Umbral item */
const UMBRAL_IMPROVE = {
  cost: { "cluster-of-solace": 75 },
  recipes: [
  {
    "from": "crude-umbral-blade",
    "to": "umbral-blade"
  },
  {
    "from": "crude-umbral-slayer",
    "to": "umbral-slayer"
  },
  {
    "from": "crude-umbral-axe",
    "to": "umbral-axe"
  },
  {
    "from": "crude-umbral-chopper",
    "to": "umbral-chopper"
  },
  {
    "from": "crude-umbral-mace",
    "to": "umbral-mace"
  },
  {
    "from": "crude-umbral-hammer",
    "to": "umbral-hammer"
  },
  {
    "from": "crude-umbral-bow",
    "to": "umbral-bow"
  },
  {
    "from": "crude-umbral-crossbow",
    "to": "umbral-crossbow"
  },
  {
    "from": "crude-umbral-spellbook",
    "to": "umbral-spellbook"
  }
]
};

/* 1 Umbral item + 150 Clusters -> Master Umbral item */
const UMBRAL_MASTER = {
  cost: { "cluster-of-solace": 150 },
  recipes: [
  {
    "from": "umbral-blade",
    "to": "umbral-masterblade"
  },
  {
    "from": "umbral-slayer",
    "to": "umbral-master-slayer"
  },
  {
    "from": "umbral-axe",
    "to": "umbral-master-axe"
  },
  {
    "from": "umbral-chopper",
    "to": "umbral-master-chopper"
  },
  {
    "from": "umbral-mace",
    "to": "umbral-master-mace"
  },
  {
    "from": "umbral-hammer",
    "to": "umbral-master-hammer"
  },
  {
    "from": "umbral-bow",
    "to": "umbral-master-bow"
  },
  {
    "from": "umbral-crossbow",
    "to": "umbral-master-crossbow"
  },
  {
    "from": "umbral-spellbook",
    "to": "umbral-master-spellbook"
  }
]
};

(function registerUmbralCreation() {
  if (typeof GAMEDATA === "undefined" || !GAMEDATA.items) return;
  for (const slug in UMBRAL_ITEMS) {
    if (!GAMEDATA.items[slug]) GAMEDATA.items[slug] = UMBRAL_ITEMS[slug];
  }
})();

(function registerUmbralNpc() {
  if (typeof NPCS === "undefined") return;
  if (!NPCS["umbral-creation"]) {
    NPCS["umbral-creation"] = {
      name: "Umbral Creation",
      role: "Roshamuul Forge",
      sprite: "umbral-creation",
      greet: "Use o poder umbral para forjar equipamentos superiores.",
      type: "umbral-creation",
    };
  }
})();

function npcUmbralCreationHtml(p) {
  // Ícone + badge de quantidade (sem o texto do nome — menos poluição visual;
  // o nome fica no tooltip do ícone). A quantidade aparece UMA vez, no badge
  // do canto do ícone (como o contador de stacks da backpack); ícone sem
  // recursos suficientes fica esmaecido (umbral-icon-miss).
  const icon = (slug, qty, ok) => `
    <div class="umbral-icon ${ok ? "" : "umbral-icon-miss"}" data-tip="${slug}" title="${qty}x ${itemName(slug)}" style="position:relative;display:inline-block;cursor:help">
      ${typeof itemImg === "function" ? itemImg(slug, { size: 32 }) : ""}
      ${qty > 1 ? `<span class="cnt" style="position:absolute;right:-4px;bottom:-2px">${qty}</span>` : ""}
    </div>`;

  const renderRecipe = (r, tab, cost) => {
    let canCraft = true;
    const from = r.from || null;
    const to = r.to;

    // Dois slots de ingrediente, em colunas fixas: base (item de origem ou
    // Dream Matter) + Cluster of Solace.
    const slots = [];
    if (from) {
      const haveFrom = (p.bag && p.bag[from] || 0) >= 1;
      canCraft = canCraft && haveFrom;
      slots.push(icon(from, 1, haveFrom));
    }
    for (const [mat, qty] of Object.entries(cost)) {
      const have = (p.bag && p.bag[mat] || 0) >= qty;
      canCraft = canCraft && have;
      slots.push(icon(mat, qty, have));
    }
    const [ingA, ingB] = slots;

    return `
      <div class="umbral-recipe">
        <div class="umbral-ing">${ingA}</div>
        <span class="umbral-op">+</span>
        <div class="umbral-ing">${ingB}</div>
        <span class="umbral-op">=</span>
        <div class="umbral-res">${icon(to, 1, true)}<span class="umbral-res-name">${itemName(to)}</span></div>
        <button class="sm primary umbral-btn" data-umbral-craft="${tab}" data-umbral-to="${to}" data-umbral-from="${from || ''}"
          data-umbral-dream="${cost['dream-matter'] || 0}" data-umbral-cluster="${cost['cluster-of-solace'] || 0}" ${canCraft ? "" : "disabled"}>
          Craft
        </button>
      </div>`;
  };

  const tabBtn = (id, label, active) => `
    <div class="umbral-tab ${active ? 'active' : ''}" data-umbral-tab="${id}">${label}</div>`;

  const craftRows = UMBRAL_CRAFT.recipes.map((r) => renderRecipe(r, "craft", UMBRAL_CRAFT.cost)).join("");
  const improveRows = UMBRAL_IMPROVE.recipes.map((r) => renderRecipe(r, "improve", UMBRAL_IMPROVE.cost)).join("");
  const masterRows = UMBRAL_MASTER.recipes.map((r) => renderRecipe(r, "master", UMBRAL_MASTER.cost)).join("");

  return `
    <div class="umbral-root">
      <div class="umbral-tabs">
        ${tabBtn("craft", "Craft Umbral", true)}
        ${tabBtn("improve", "Upgrade to Umbral", false)}
        ${tabBtn("master", "Master Umbral", false)}
      </div>
      <div data-umbral-panel="craft" class="umbral-panel">
        <div class="umbral-rule">Combine 1 Dream Matter + 50 Clusters of Solace to create a Crude Umbral item of your choice.</div>
        <div class="umbral-recipes">${craftRows}</div>
      </div>
      <div data-umbral-panel="improve" class="umbral-panel" style="display:none">
        <div class="umbral-rule">Upgrade a Crude Umbral item to its Umbral version with 75 Clusters of Solace.</div>
        <div class="umbral-recipes">${improveRows}</div>
      </div>
      <div data-umbral-panel="master" class="umbral-panel" style="display:none">
        <div class="umbral-rule">Transform an Umbral item into its Master version with 150 Clusters of Solace.</div>
        <div class="umbral-recipes">${masterRows}</div>
      </div>
    </div>`;
}

function tryUmbralCraft(p, tab, to, from, dream, cluster) {
  const cost = {};
  if (dream) cost["dream-matter"] = Number(dream);
  if (cluster) cost["cluster-of-solace"] = Number(cluster);

  if (from && (!p.bag || (p.bag[from] || 0) < 1)) return { ok: false, msg: `Missing ${itemName(from)}.` };
  for (const [mat, qty] of Object.entries(cost)) {
    if ((p.bag[mat] || 0) < qty) return { ok: false, msg: `Not enough ${itemName(mat)}.` };
  }

  for (const [mat, qty] of Object.entries(cost)) removeItem(p, mat, qty);
  if (from) removeItem(p, from, 1);
  addItem(p, to, 1);

  const action = tab === "craft" ? "created" : (tab === "improve" ? "improved" : "mastered");
  return { ok: true, msg: `You ${action} <b>${itemName(to)}</b>!` };
}
