/* ungrezz.js — Boss Ungrezz (categoria BOSSES 1–250).
 *
 * Gate de acesso da The Inquisition Quest: derrotar o Ungrezz concede a
 * outfit Demonhunter (addon 1) e o acesso ao primeiro trono, o Demon Forge
 * (`killReward.bossAccess = "inquisition-demon-forge"`). Stats, skills,
 * resistências e loot vêm do Canary (monsterdata.js / canarymonsters.json).
 * Sem cooldown: o boss é o portão da quest, pode ser refeito a qualquer
 * momento (como no Tibia, onde ele respawna na sala).
 *
 * Coordenadas absolutas do RME:
 *   playerspawn {1027,1027,7}
 *   bossspawn   {1020,1027,7}
 */
"use strict";

const UNGREZZ_ROOM = {
  otbm: "ungrezz_room",
  name: "Ungrezz Room",
  spawn: { x: 1027, y: 1027, z: 7 },
  boss:  { x: 1020, y: 1027, z: 7 },
};

(function registerUngrezz() {
  if (typeof GAMEDATA === "undefined") return;

  if (!GAMEDATA.hunts) GAMEDATA.hunts = {};
  GAMEDATA.hunts["ungrezz-room"] = {
    name: UNGREZZ_ROOM.name,
    hidden: true,
    level: 100,
    minLevel: 100,
    monsters: ["ungreez"],
    color: "#7a2e1f",
    scene: "cave",
    otbm: UNGREZZ_ROOM.otbm,
    otbmFloor: 7,
    otbmSpawn: UNGREZZ_ROOM.spawn,
    otbmMobBounds: Object.assign({ w: 1, h: 1 }, UNGREZZ_ROOM.boss),
    avgHp: 8200,
    avgExp: 500,
    avgDamage: 480,
    avgArmor: 55,
    avgGold: 300,
    respawn: 1,
    pack: 1,
    cat: "boss-room",
  };

  if (typeof BOSS_DEFS === "undefined") return;

  BOSS_DEFS["ungrezz"] = {
    id: "ungrezz",
    name: "Ungrezz",
    title: "Guardião do Trono Demon Forge (Inquisition)",
    hunt: "ungrezz-room",
    baseMonster: "ungreez",
    sprite: "ungreez",
    hp: 8200,
    exp: 500,
    damage: 480,
    armor: 55,
    defense: 55,
    requirement: {
      level: 100,
      text: "Requer nível 100+",
    },
    cooldown: 0,
    /* Recompensa do portão da Inquisition: concedida a todos os chars da
     * party quando o boss cai (engine + cliente — ver bossKillGrant).
     * Base da Demonhunter outfit — addon 1 sai no Ushuriel, addon 2 ao
     * finalizar a quest. */
    killReward: {
      outfit: { base: "demon-hunter", addons: 0 },
      bossAccess: "inquisition-demon-forge",
      bossName: "Trono Demon Forge (Inquisition)",
    },
    loot: [
      { item: "gold-coin", chance: 21, max: 90 },
      { item: "fire-mushroom", chance: 10, max: 6 },
      { item: "great-mana-potion", chance: 20, max: 1 },
      { item: "great-health-potion", chance: 20, max: 1 },
    ],
  };
})();
