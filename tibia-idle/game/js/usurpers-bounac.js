/* Usurpers Bounac — HUNTS 250+.
 * Sala: game/maps/usurper_bounac.otbm (80×61 z=7 — o OTBM inteiro é o
 * recorte, estilo cobra-bastion). A área jogável é o pátio central
 * (~737 sqm conectados, 1021–1068 × 1023–1065); as alas da fortaleza
 * ficam muradas ao redor.
 *   playerspawn {1055,1057,7} · respawn {1042,1038}–{1053,1047} (12×10)
 * Monstros: usurper-warlock, usurper-knight, usurper-archer — pack 8–10.
 * Mini boss: ancient-lion-knight com peso 1/10000 ≈ 0,01% por slot
 * (mesma convenção do ugly-monster/mawhawk). */
"use strict";

(function registerUsurpersBounac() {
  if (typeof GAMEDATA === "undefined") return;
  if (!GAMEDATA.hunts) GAMEDATA.hunts = {};

  /* Loot novo + preços NPC oficiais (TibiaWiki): os três creature products
   * dos usurpers vendem ao Yasir; bug-meat não tem comprador NPC
   * (sell=0, sem valor inventado). */
  const items = GAMEDATA.items;
  const registerLootItem = (slug, def) => {
    const sell = Math.max(0, Math.floor(Number(def.sell) || 0));
    const npcSell = def.npcSell != null
      ? Math.max(0, Math.floor(Number(def.npcSell) || 0))
      : sell;
    const base = Object.assign({ s: null, t: "loot" }, def, { sell, npcSell });
    if (!items[slug]) items[slug] = base;
    else {
      items[slug].sell = sell;
      items[slug].npcSell = npcSell;
      if (def.n && !items[slug].n) items[slug].n = def.n;
      if (def.cid && items[slug].cid == null) items[slug].cid = def.cid;
      if (def.w != null && items[slug].w == null) items[slug].w = def.w;
    }
  };
  const bounacLootItems = {
    "lion-crest":       { n: "lion crest", cid: 34160, w: 2, sell: 270 },
    "broken-longbow":   { n: "broken longbow", cid: 34161, w: 5, sell: 130 },
    "lion-cloak-patch": { n: "lion cloak patch", cid: 34162, w: 5, sell: 190 },
    "bug-meat":         { n: "bug meat", cid: 24382, w: 11, sell: 0 },
  };
  Object.keys(bounacLootItems).forEach(
    (slug) => registerLootItem(slug, bounacLootItems[slug]));

  GAMEDATA.hunts["usurpers-bounac"] = {
    name: "Usurpers Bounac",
    level: 250,
    minLevel: 250,
    cat: "hard",
    pack: 9, packMin: 8, packMax: 10,
    monsters: ["usurper-warlock", "usurper-knight", "usurper-archer"],
    bossMobs: ["ancient-lion-knight"],
    spawnWeights: {
      "usurper-warlock": 3333,
      "usurper-knight": 3333,
      "usurper-archer": 3333,
      "ancient-lion-knight": 1,
    },
    color: "#5a4a3a",
    scene: "fortress",
    otbm: "usurper_bounac",
    otbmFloor: 7,
    otbmSpawn: { x: 1055, y: 1057, z: 7 },
    otbmMobBounds: { x: 1042, y: 1038, w: 12, h: 10, z: 7 },
    avgHp: 7667,
    avgExp: 6900,
    avgDamage: 431,
    avgArmor: 81,
    avgGold: 100,
    respawn: 1,
  };
})();
