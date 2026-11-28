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
