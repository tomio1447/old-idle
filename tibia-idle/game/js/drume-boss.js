/* Drume — boss "The Order of the Lion" (nível 250+).
 * Sala: game/maps/drume_room.otbm.
 * Mecânica: nasce escoltado por 4 Usurper Knights + 4 Usurper Archers e
 * invoca 1 oficial por vez — Preceptor Lazare, Grand Commander Soeren ou
 * Grand Chaplain Gaunder (summonMax 1). */
"use strict";

const DRUME_ID = "drume";
const DRUME_ROOM = {
  otbm: "drume_room",
  bounds: { x: 1011, y: 1015, w: 67, h: 44, z: 7 },
  spawn: { x: 1059, y: 1033, z: 7 },
  boss: { x: 1049, y: 1033, w: 1, h: 1, z: 7 },
};

/* Skill de summon periódico: um único oficial vivo por vez. O cap conta
 * apenas os slugs da lista — a escolta inicial (usurpers) não ocupa a
 * vaga. Espelhada no servidor via registerMonsters. */
const DRUME_SUMMON_SKILL = {
  n: "drume summon", ch: 100, int: 10000,
  summonSlugs: ["preceptor-lazare", "grand-commander-soeren", "grand-chaplain-gaunder"],
  summonCount: 1, summonMax: 1,
};

/* Escolta de nascimento: 4 cavaleiros + 4 arqueiros ao redor do boss.
 * O servidor espelha a mesma tabela em arenaBossBindMechanics. */
const DRUME_INITIAL_ADDS = [
  ["usurper-knight", -1, -1], ["usurper-knight", 1, -1],
  ["usurper-knight", -1, 1], ["usurper-knight", 1, 1],
  ["usurper-archer", -2, 0], ["usurper-archer", 2, 0],
  ["usurper-archer", 0, -2], ["usurper-archer", 0, 2],
];

/* Registro compartilhado cliente/servidor: injeta a skill de summon no
 * def do Drume (GAMEDATA.monsters/MONSTERDATA no browser, MONSTERS na
 * autoridade). Idempotente — safe chamar duas vezes. */
function drumeRegisterMonsters(monsters) {
  if (!monsters || !monsters[DRUME_ID]) return;
  const def = monsters[DRUME_ID];
  if (!Array.isArray(def.skills)) def.skills = [];
  if (!def.skills.some((sk) => sk && sk.n === DRUME_SUMMON_SKILL.n))
    def.skills.push(Object.assign({}, DRUME_SUMMON_SKILL));
}

/* Init do lado do cliente (espelho do bind da autoridade): ao aparecer,
 * o Drume entra na arena com a escolta completa. Os adds usam
 * spawnMobAt + pendingSpawns — blink de teleporte como waves normais. */
function drumeBossInit(c, player) {
  if (!c || !c.mobs || c.drumeAdds) return false;
  const boss = c.mobs.find((m) => m && m.boss && m.slug === DRUME_ID);
  if (!boss || typeof spawnMobAt !== "function") return false;
  const w = Number(c.gridW) || 30, h = Number(c.gridH) || 30;
  const bx = Number.isFinite(Number(boss.cx)) ? Number(boss.cx) : Math.floor(w / 2);
  const by = Number.isFinite(Number(boss.cy)) ? Number(boss.cy) : Math.floor(h / 2);
  const now = Date.now();
  for (const [slug, dx, dy] of DRUME_INITIAL_ADDS)
    spawnMobAt(c, slug, bx + dx, by + dy, { bossHelper: true, now: now });
  c.drumeAdds = { startedAt: now };
  return true;
}

(function registerDrume() {
  if (typeof GAMEDATA === "undefined") return;
  if (typeof BOSS_DEFS === "undefined") return;
  if (!GAMEDATA.hunts) GAMEDATA.hunts = {};

  GAMEDATA.hunts["drume-room"] = {
    name: "Drume's Room", hidden: true, level: 250, minLevel: 250,
    monsters: [DRUME_ID], color: "#5a4a3a", scene: "fortress",
    otbm: DRUME_ROOM.otbm, otbmFloor: 7, otbmBounds: DRUME_ROOM.bounds,
    otbmSpawn: DRUME_ROOM.spawn, otbmMobBounds: DRUME_ROOM.boss,
    avgHp: 80000, avgExp: 25000, avgDamage: 1100,
    avgArmor: 82, avgGold: 100, respawn: 1, pack: 1, cat: "boss-room",
  };

  BOSS_DEFS[DRUME_ID] = {
    id: DRUME_ID, name: "Drume", title: "Order of the Lion",
    hunt: "drume-room", sprite: DRUME_ID, baseMonster: DRUME_ID,
    hp: 80000, exp: 25000, damage: 1100, armor: 82, defense: 60,
    speed: 0.000055, loot: [],
    requirement: { level: 250, text: "Requer nível 250+" },
    cooldown: 16 * 60 * 60 * 1000,
  };

  drumeRegisterMonsters(GAMEDATA.monsters);
  if (typeof MONSTERDATA !== "undefined" && MONSTERDATA !== GAMEDATA.monsters)
    drumeRegisterMonsters(MONSTERDATA);
})();

if (typeof module !== "undefined" && module.exports)
  module.exports = { registerMonsters: drumeRegisterMonsters };
