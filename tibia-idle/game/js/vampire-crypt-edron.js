/* Vampire Crypt Edron — HUNT 150+ (Edron Undead Lairs).
 * Sala: game/maps/vampire_crypt_edron.otbm (28×26 z=7 — o OTBM inteiro é
 * o recorte, estilo cobra-bastion; sourceBounds 1008,1015–1035,1040).
 *   playerspawn {1016,1028,7} → local (8,13)
 *   respawn zone {1016,1022}–{1026,1034} (11×13, 112 sqm caminháveis,
 *   todas conectadas ao spawn — componente de 203 sqm)
 * Criaturas: vampire, vampire-bride, vampire-viscount — respawn fixo de
 * 8 monstros (pedido do usuário: "respawn de 8 em 8").
 * Mini boss: Zorvorax com peso 2/10000 ≈ 0,02% por slot (mesma
 * convenção do ancient-lion-knight/ugly-monster/mawhawk). */
"use strict";

(function registerVampireCryptEdron() {
  if (typeof GAMEDATA === "undefined") return;
  if (!GAMEDATA.hunts) GAMEDATA.hunts = {};

  /* Loot novo + preços NPC oficiais (TibiaWiki): tooth-file e
   * vampire's-cape-chain vendem ao Yasir (creature products);
   * blood-goblet ao Chondur (10k), velvet-tapestry à Irmana (800);
   * flower-bouquet e leather-whip não têm comprador NPC (sell=0, sem
   * valor inventado). */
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
  const cryptLootItems = {
    "tooth-file":           { n: "tooth file", cid: 18924, w: 5.1, sell: 60 },
    "vampire-s-cape-chain": { n: "vampire's cape chain", cid: 18927, w: 6.2, sell: 150 },
    "blood-goblet":         { n: "blood goblet", cid: 8531, w: 4.9, sell: 10000 },
    "velvet-tapestry":      { n: "velvet tapestry", cid: 8923, w: 10, sell: 800 },
    "flower-bouquet":       { n: "flower bouquet", cid: 649, w: 0.8, sell: 0 },
    "leather-whip":         { n: "leather whip", cid: 12306, w: 2, sell: 0 },
    /* Zorvorax (mini boss 0,02%): creature product do Yasir. */
    "bones-of-zorvorax":    { n: "bones of zorvorax", cid: 24942, w: 10, sell: 10000 },
  };
  Object.keys(cryptLootItems).forEach(
    (slug) => registerLootItem(slug, cryptLootItems[slug]));

  GAMEDATA.hunts["vampire-crypt-edron"] = {
    name: "Vampire Crypt Edron",
    level: 150,
    minLevel: 150,
    cat: "mid",
    pack: 8, packMin: 8, packMax: 8,
    monsters: ["vampire", "vampire-bride", "vampire-viscount"],
    bossMobs: ["zorvorax"],
    spawnWeights: {
      "vampire": 3332,
      "vampire-bride": 3333,
      "vampire-viscount": 3333,
      "zorvorax": 2,
    },
    color: "#4a2a3a",
    scene: "crypt",
    otbm: "vampire_crypt_edron",
    otbmFloor: 7,
    otbmSpawn: { x: 1016, y: 1028, z: 7 },
    otbmMobBounds: { x: 1016, y: 1022, w: 11, h: 13, z: 7 },
    avgHp: 958,
    avgExp: 718,
    avgDamage: 163,
    avgArmor: 42,
    avgGold: 60,
    respawn: 1,
  };
})();
