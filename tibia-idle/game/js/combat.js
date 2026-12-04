/*
 * combat.js — simulacao do auto-hunt: spawn, combate, loot, morte.
 * Roda em ticks de tempo real e tambem acelerado (ganhos offline).
 */
"use strict";

const TICK = 100;   // ms por tick de simulacao

/* Animacao de spawn dos monstros: o teleporte "pisca" 3x no ponto antes de
 * o bicho nascer (pedido do jogador). SPAWN_BLINK_MS e o intervalo entre
 * piscadas; o renderer toca o efeito assets/fx/teleport.png a cada uma.
 * 3 × ~667ms = ~2s para caber no lead de teleporte. */
const SPAWN_BLINK_MS = 667;
const SPAWN_BLINKS = 3;
/* Após limpar a onda: tempo até o monstro aparecer. O teleporte-blink
 * (~2s) começa quando faltam 2s (T-2s), dentro desta janela de 4s. */
const WAVE_CLEAR_RESPAWN_MS = 4000;
const WAVE_TELEPORT_LEAD_MS = 2000;
/* Boss rooms: delay antes do boss ficar atacável/visível (evita bug de câmera).
 * Megalomania mantém 15s próprio (MEGA_BOSS_SPAWN_MS em soulwar.js). */
const BOSS_SPAWN_DELAY_MS = 5000;
function bossArenaSpawnDelayMs(bossId) {
  if (String(bossId || "") === "goshnar-s-megalomania") {
    return (typeof MEGA_BOSS_SPAWN_MS === "number" && MEGA_BOSS_SPAWN_MS > 0)
      ? MEGA_BOSS_SPAWN_MS : 15000;
  }
  if (/^world-boss-wz[1-6]$/.test(String(bossId || ""))) {
    const cfg = (typeof window !== "undefined" && window.GLOBAL_IDLE_SERVER_CONFIG) || {};
    return cfg.testServer ? 5000 : 10000;
  }
  return BOSS_SPAWN_DELAY_MS;
}
function worldBossPlaceholderMap() {
  const GROUND = 1101;
  const w = 40, h = 40;
  const cells = [];
  const rows = [];
  for (let y = 0; y < h; y++) {
    const row = [];
    for (let x = 0; x < w; x++) row.push({ ground: GROUND, items: [] });
    cells.push(row);
    rows.push(".".repeat(w));
  }
  return {
    w, h, z: 7,
    name: "World Boss Arena (placeholder)",
    spawn: { x: 20, y: 28 },
    boss: { x: 20, y: 16 },
    cells,
    rows,
    leg: { ".": { v: [GROUND] } },
    mob: [{ x: 20, y: 16 }],
  };
}
function arenaBossSpawnPending(c) {
  return !!(c && c.arenaBossSpawn && !c.arenaBossSpawn.spawned && c.arenaBossSpawn.pending);
}
function arenaBossDeferSpawn(c, bossMob, delayMs, now) {
  if (!c || !bossMob) return false;
  now = now || Date.now();
  const wait = Math.max(0, Number(delayMs) || BOSS_SPAWN_DELAY_MS);
  c.arenaBossSpawn = {
    at: now + wait,
    pending: bossMob,
    spawned: false,
    startedAt: now,
    mechanicsBound: false,
  };
  c.mobs = (c.mobs || []).filter((m) => m !== bossMob);
  if (c.events) {
    c.events.push({
      t: "boss-spawn-wait",
      ms: wait,
      at: c.arenaBossSpawn.at,
      screen: true,
    });
  }
  return true;
}
/* Mecânicas Soul War / Scarlett: só ligam quando o boss está em c.mobs
 * (após BOSS_SPAWN_DELAY_MS). Init antecipado + defer limpava flags ou o
 * servidor apagava o estado enquanto o boss ainda estava pending. */
function arenaBossBindMechanics(c, now) {
  if (!c || !c.boss) return false;
  const bossLive = (c.mobs || []).find((m) => m && m.boss && m.hp > 0);
  if (!bossLive) return false;
  c._bossAppeared = true;
  if (c.arenaBossSpawn && c.arenaBossSpawn.mechanicsBound) return false;
  if (c.arenaBossSpawn) c.arenaBossSpawn.mechanicsBound = true;
  now = now || Date.now();
  const player = (c.player && c.player.p) || c.player ||
    (typeof G !== "undefined" && G && G.p) || null;
  const id = String(c.boss.id || "");
  if (id === "scarlett-etzel" && typeof scarlettBossInit === "function" && !c.scarlett)
    scarlettBossInit(c, player);
  if (id === "goshnar-s-greed" && typeof greedBossInit === "function" && !c.greed)
    greedBossInit(c, player);
  if (id === "goshnar-s-hatred" && typeof hatredBossInit === "function" && !c.hatred)
    hatredBossInit(c, player);
  if (id === "goshnar-s-spite" && typeof spiteBossInit === "function" && !c.spite)
    spiteBossInit(c, player);
  if (id === "goshnar-s-malice" && typeof maliceBossInit === "function" && !c.malice)
    maliceBossInit(c, player);
  if (id === "goshnar-s-cruelty" && typeof crueltyBossInit === "function" && !c.cruelty)
    crueltyBossInit(c, player);
  if (id === "ratmiral-blackwhiskers" && typeof ratmiralBossInit === "function" && !c.ratmiral)
    ratmiralBossInit(c, player);
  if (typeof heartBossInit === "function" && !c.heartDestruction)
    heartBossInit(c, player);
  if (id === "brain-head" && typeof brainheadBossInit === "function" && !c.brainHead)
    brainheadBossInit(c, player);
  if (id === "adventurer-group" && typeof adventurerGroupBossInit === "function" && !c.ag)
    adventurerGroupBossInit(c, player);
  if (id === "drume" && typeof drumeBossInit === "function" && !c.drumeAdds)
    drumeBossInit(c, player);
  if (id === "eldritch-dragon-lord" && typeof eldritchBossInit === "function" && !c.eld)
    eldritchBossInit(c, player);
  if (id === "ice-horror" && typeof iceHorrorBossInit === "function" && !c.iceH)
    iceHorrorBossInit(c, player);
  if (id === "the-gravedigger" && typeof gravediggerBossInit === "function" && !c.gd)
    gravediggerBossInit(c, player);
  if (id === "bonelords-phylactery" && typeof boneOverlordBossInit === "function" && !c.bo)
    boneOverlordBossInit(c, player);
  if (id === "court-warlock" && typeof courtWarlockBossInit === "function" && !c.cw)
    courtWarlockBossInit(c, player);
  if (id === "the-rootkraken" && typeof rootkrakenBossInit === "function" && !c.rootkraken)
    rootkrakenBossInit(c, player);
  return true;
}
function arenaBossSpawnTick(c, now) {
  if (!arenaBossSpawnPending(c)) return false;
  now = now || Date.now();
  const st = c.arenaBossSpawn;
  const started = Number(st.startedAt) || 0;
  const overdue = started > 0 && now >= started + bossArenaSpawnDelayMs(c.boss && c.boss.id) + 25000;
  if (!overdue && now < (Number(st.at) || 0)) return false;
  const boss = st.pending;
  st.pending = null;
  st.spawned = true;
  if (boss) {
    c.mobs = c.mobs || [];
    c.mobs.unshift(boss);
    if (c.events) {
      c.events.push({
        t: "spawn",
        slug: boss.slug,
        x: Number(boss.x) || 0.5,
        y: Number(boss.y) || 0.5,
        targetId: String(boss.id || ""),
        screen: true,
      });
    }
    if (typeof resolveSQMOccupancy === "function") resolveSQMOccupancy(c);
    arenaBossBindMechanics(c, now);
  }
  return true;
}

function huntMapSpawnBlocked() {
  return typeof G !== "undefined" && G && G.huntMapReady === false;
}

/* Spells "exori" do Knight: golpe de skill FISICO (Berserk, Fierce Berserk,
 * Front Sweep, Groundshaker, Whirlwind Throw, Brutal Strike, Annihilation,
 * Ethereal Spear, Strong Ethereal Spear, Executioner's Throw). O numero de
 * dano delas deve sair VERMELHO VIVO (cor do elemento fisico) e nao a cor da
 * raca do alvo — e o estouro usa o cinza "hit-area". O drainEvents (game.js)
 * le a flag `exori` para aplicar essas cores. */
const KNIGHT_EXORI = new Set(["exori", "exori-gran", "exori-min", "exori-mas",
  "exori-hur", "exori-ico", "exori-gran-ico", "exori-con", "exori-gran-con",
  "exori-amp-kor"]);
const INFLUENCED_BASE_CHANCE = 0.004;
const INFLUENCED_PVP_BONUS = 0.004;
const FIENDISH_BASE_CHANCE = 0.0012;
const FIENDISH_PVP_BONUS = 0.0008;

function displayMonsterName(name) {
  return String(name || "").replace(/^Influenced\s+/i, "").replace(/^Fiendish\s+/i, "");
}

/* Registra a eficiência original da criatura, sem nenhum multiplicador de XP
 * do personagem. Para Influenced/Fiendish usamos o monstro-base do catálogo;
 * bosses com definição própria usam os valores oficiais da própria instância. */
function recordRawMonsterStats(c, mob) {
  if (!c || !c.stats || !mob) return { exp: 0, hp: 0 };
  const catalog = (typeof GAMEDATA !== "undefined" && GAMEDATA.monsters && GAMEDATA.monsters[mob.slug])
    ? GAMEDATA.monsters[mob.slug]
    : ((typeof MONSTERDATA !== "undefined" && MONSTERDATA[mob.slug]) || null);
  const source = mob.boss ? (mob.def || catalog || {}) : (catalog || mob.def || {});
  const rawExp = Math.max(0, Math.floor(Number(source.exp) || 0));
  const rawHp = Math.max(0, Math.floor(Number(source.hp) || Number(mob.maxHp) || 0));
  const stats = c.stats;
  stats.rawExp = (Number(stats.rawExp) || 0) + rawExp;
  stats.rawHp = (Number(stats.rawHp) || 0) + rawHp;
  if (!stats.monsters || typeof stats.monsters !== "object") stats.monsters = {};
  const slug = String(mob.slug || "unknown");
  const bucket = stats.monsters[slug] || (stats.monsters[slug] = {
    name: displayMonsterName(source.name || (mob.def && mob.def.name) || slug),
    kills: 0, rawExp: 0, rawHp: 0,
  });
  bucket.kills = (Number(bucket.kills) || 0) + 1;
  bucket.rawExp = (Number(bucket.rawExp) || 0) + rawExp;
  bucket.rawHp = (Number(bucket.rawHp) || 0) + rawHp;
  return { exp: rawExp, hp: rawHp };
}

function applyBossMultiplier(base, mult) {
  mult = mult || 10;
  return {
    hp: Math.floor((base.hp || 1) * mult),
    exp: Math.floor((base.exp || 0) * mult),
    damage: Math.floor((base.damage || 1) * mult),
    armor: Math.floor((base.armor || 0) * mult),
  };
}

/* Spawn para mapas OTBM sem marcador: busca a célula livre mais próxima do
 * centro real da instância. Evita o antigo (3,6), que podia cair em uma
 * parede ou fora da região central em mapas grandes. */
function huntMapCenterSpawn(map) {
  const maxY = Math.min(GRID_H, map && map.rows ? map.rows.length : GRID_H);
  const maxX = Math.min(GRID_W, map && map.rows && map.rows[0] ? map.rows[0].length : GRID_W);
  const cx = Math.max(0, Math.floor((maxX - 1) / 2));
  const cy = Math.max(0, Math.floor((maxY - 1) / 2));
  if (!map || typeof huntMapBlocked !== "function") return { x: cx, y: cy };
  for (let r = 0; r <= Math.max(maxX, maxY); r++) {
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      const x = cx + dx, y = cy + dy;
      if (x >= 0 && y >= 0 && x < maxX && y < maxY && !huntMapBlocked(map, x, y)) return { x, y };
    }
  }
  return { x: cx, y: cy };
}

function newCombat(player, huntId, instanceMode, opts) {
  opts = opts && typeof opts === "object" && !Array.isArray(opts) ? opts : {};
  const hunt = (GAMEDATA.hunts && GAMEDATA.hunts[huntId]) || opts.hunt || {
    name: "Hunt", monsters: [], pack: 0, packMin: 0, packMax: 0,
  };
  const mode = instanceMode || player.instanceMode || "non-pvp";
  const pvp = mode === "pvp";
  /* mapa fechado da hunt (huntmapdata.js): paredes/agua bloqueiam o grid */
  const huntMap = opts.huntMap !== undefined ? opts.huntMap
    : ((typeof HUNTMAPS !== "undefined" && hunt.mapa) ? HUNTMAPS[hunt.mapa] : null);
  // A instância adota a largura/altura REAL do mapa antes de calcular spawn,
  // posições normalizadas, colisão ou pathfinding. Sem mapa volta a 21×13.
  if (typeof setGridForMap === "function") setGridForMap(huntMap);
  /* spawn do jogador: spawn vindo do .otbm; senao marcador "S" do mapa
   * ascii; sem mapa, canto esquerdo */
  let spx = 3, spy = 6;
  if (huntMap && huntMap.spawn) {
    spx = huntMap.spawn.x;
    spy = huntMap.spawn.y;
  } else if (huntMap) {
    if (huntMap.otbm) {
      // Em OTBM os caracteres são apenas índices da legenda e um deles pode
      // legitimamente ser "S". Nunca o confunda com marcador ASCII: sem
      // spawn explícito, procure uma célula livre no centro real do mapa.
      const pos = huntMapCenterSpawn(huntMap);
      spx = pos.x; spy = pos.y;
    } else {
      let achou = false;
      for (let y = 0; y < huntMap.rows.length && !achou; y++)
        for (let x = 0; x < huntMap.rows[y].length; x++)
          if (huntMap.rows[y][x] === "S") { spx = x; spy = y; achou = true; break; }
    }
  }
  const out = {
    huntId: huntId,
    hunt: hunt,
    huntMap: huntMap,
    // Pontos de respawn fixos (otbmFixedSpawns da hunt): cada célula mantém
    // 1 monstro extra além do pack, com id "fixed-"+i em cliente e servidor.
    fixedSpawnCells: huntMap && huntMap.fixedMob
      ? huntMap.fixedMob.map((c) => ({ x: c.x, y: c.y, i: c.i })) : null,
    // Dimensões imutáveis desta instância para o renderer/câmera. O grid
    // global acompanha estes valores enquanto este combate estiver ativo.
    gridW: GRID_W,
    gridH: GRID_H,
    camera: { x: GRID_W / 2, y: GRID_H / 2, locked: true },
    instanceMode: mode,
    pvp: pvp,
    expMul: pvp ? 1.25 : 1,
    lootMul: pvp ? 1.25 : 1,
    skillMul: pvp ? 1.25 : 1,
    // Hunts Hardcore podem multiplicar ambas as chances sem alterar as
    // tabelas globais de criaturas/hunts normais.
    influencedChance: (INFLUENCED_BASE_CHANCE + (pvp ? INFLUENCED_PVP_BONUS : 0)) * (hunt.influencedMul || 1),
    fiendishChance: (FIENDISH_BASE_CHANCE + (pvp ? FIENDISH_PVP_BONUS : 0)) * (hunt.fiendishMul || 1),
    // RAID será feito por jogadores reais no online. Não simular NPC/Player Raider aqui.
    raidEnabled: false,
    raidCd: Infinity,
    raidMode: pvp ? "real-player" : "none",
    mobs: [],
    pendingSpawns: [],   // fila de spawn com animacao de teleporte (3 piscadas)
    wave: 0,
    playerAtkCd: 0,
    spellCd: {},
    runeCd: 0,
    healCd: 0,
    // cooldown das POTIONS do 15.x: beber qualquer potion trava TODAS as
    // potions por 1s (e o cooldown compartilhado do cliente oficial — por
    // isso health e mana nao podem entrar no mesmo segundo). Runas tem o
    // cooldown proprio (runeCd) e nao participam.
    potionCd: 0,
    regenHp: 0,
    regenMp: 0,
    buffs: {},
    player: {
      // celula inicial: marcador "S" do mapa (ou canto esquerdo sem mapa).
      // x/y sao derivados dela e servem so para o render -- a verdade e
      // (cx, cy). `p` aponta para o save vivo: o Helper muta esse objeto
      // e a autoridade precisa do mesmo ponteiro no tick visual.
      cx: spx, cy: spy,
      x: (spx + 0.5) / GRID_W, y: (spy + 0.5) / GRID_H, dir: "e", moving: false,
      frame: 0, walkT: 0, attackAnim: 0, speedPts: 110,
      p: player,
      id: player && player.id != null ? player.id : undefined,
    },
    stats: {
      startedAt: Date.now(), kills: 0, exp: 0, rawExp: 0, rawHp: 0,
      gold: 0, damage: 0, taken: 0, deaths: 0, blessCost: 0,
      deathTrack: { startedAt: Date.now(), byPlayer: {} },
      loot: {}, monsters: {},
      supplyUsed: {}, supplyCost: 0, time: 0,
    },
    events: [],       // eventos visuais para a UI
    delayedHits: [],  // re-strikes agendados (Death Echo / Spiritual Outburst 15.25)
    dead: false,
    deadUntil: 0,
    players: null,    // PARTY COMBAT: todas as entidades na MESMA instância
  };
  // MODO DE HUNT (box/safe): escolhido no modal de instância ou no Helper
  // — vale para a party inteira (os aliados seguem c.huntMode)
  if (player.config && (player.config.attackMode === "box" || player.config.attackMode === "safe")) {
    out.huntMode = player.config.attackMode;
  }
  // PARTY COMBAT: o líder leva TODOS os membros para a mesma instância
  if (!opts.skipParty) maybeLoadPartyCombat(out, player, spx, spy);
  // HP na entrada: o cooldown do boss (bossFightEngaged) só vale quando o
  // char PERDEU hp dentro da luta — entrar já machucado (lobby, hunt
  // anterior, instância quebrada) não é "engajou".
  out._entryVitals = {};
  const vitalsEnts = Array.isArray(out.players) && out.players.length
    ? out.players : (out.player ? [out.player] : []);
  for (const ent of vitalsEnts) {
    const ep = ent && ent.p;
    if (ep && ep.id != null) out._entryVitals[String(ep.id)] = Number(ep.hp) || 0;
  }
  return out;
}

/* PARTY COMBAT: quando o LÍDER entra numa hunt, carrega TODOS os membros
 * da party local para a mesma instância (c.players). O jogador controla
 * todos — o ativo (c.player) é o líder por padrão e pode ser trocado pelo
 * painel OTC sem recarregar. */
function maybeLoadPartyCombat(c, player, spx, spy) {
  try {
    const online=typeof partyOnlineMode==="function"&&partyOnlineMode();
    // Qualquer membro da PT pode iniciar a caçada — a instância é do roster
    // inteiro, não do líder. Só aborta quando o char nem sequer está na PT.
    if(!online&&(typeof partyIsLeaderLocal==="function"||!partyIsLeaderLocal(player))&&
       (typeof partyIsMemberLocal!=="function"||!partyIsMemberLocal(player)))return;
    if(online&&(!player._partyOnline||(!player._partyOnline.isLeader&&
       !(player._partyOnline.members||[]).some((m)=>String(m.id)===String(player.id)))))return;
    if (typeof partyCombatLoad !== "function") return;
    const ents = partyCombatLoad(player);
    if (!ents || ents.length < 2) return;
    c.players = ents;
    // o personagem ATIVO é o save REAL em uso — mutações refletem na hora.
    // Nem sempre é o líder (qualquer char da PT pode dirigir); players[0]
    // continua sendo a entidade do líder na ordem da party.
    const me=String(player.id||characterId(player));
    let idx=ents.findIndex((ent)=>String(ent.id||(ent.p&&(ent.p.id||characterId(ent.p))))===me);
    if(idx<0)idx=0;
    c.players[idx].p = player;
    c.players[idx].id = player.id || c.players[idx].id;
    c.player = c.players[idx];
    // Cap compartilhada: todos os membros usam a maior cap da party.
    if (typeof maxStats === "function") {
      let bestCap = 0;
      for (const ent of c.players) {
        const cap = maxStats(ent.p).cap;
        if (cap > bestCap) bestCap = cap;
      }
      const shared = { value: bestCap };
      for (const ent of c.players) {
        try { Object.defineProperty(ent.p, "_sharedCap", { configurable: true, writable: true, enumerable: false, value: shared }); }
        catch (e) { ent.p._sharedCap = shared; }
      }
    }
    if (typeof partyCombatPlace === "function") partyCombatPlace(c, spx, spy);
    if (typeof addLog === "function") {
      addLog("party", `<b style="color:#9ce84a">Party na mesma instância!</b> ${c.players.length} personagens na arena — clique neles no painel para controlar cada um.`);
    }
  } catch (e) { /* sem party: segue normal */ }
}

function newBossCombat(player, boss) {
  const worldArena = boss && boss.worldBoss && boss.hunt && GAMEDATA.hunts[boss.hunt];
  const c = boss && boss.worldBoss
    ? newCombat(player, boss.hunt || null, "boss", {
        huntMap: worldArena ? undefined : worldBossPlaceholderMap(),
        skipParty: true,
        hunt: worldArena || { name: boss.name || "World Boss", monsters: [], pack: 0, packMin: 0, packMax: 0 },
      })
    : newCombat(player, boss.hunt || "rats", "non-pvp");
  const base = (GAMEDATA.monsters && GAMEDATA.monsters[boss.baseMonster || boss.sprite || "cave-rat"]) || {};
  // Boss com stats DIRETOS do Canary (hp/exp/damage/armor/defense definidos
  // no BOSS_DEFS) não passa pelo multiplicador — usa os valores oficiais.
  // Loot: se o BOSS_DEFS não define o próprio, usa o loot real do monstro
  // base (merge do canary — ex.: Timira usa o loot oficial do .lua).
  const scaled = (!boss.hp && typeof applyBossMultiplier === "function")
    ? applyBossMultiplier(base, boss.mult || 10) : null;
  const def = Object.assign({}, base, {
    name: boss.name,
    hp: boss.hp || (scaled && scaled.hp) || 1,
    exp: boss.exp || (scaled && scaled.exp) || 0,
    damage: boss.damage || (scaled && scaled.damage) || 0,
    armor: boss.armor || (scaled && scaled.armor) || 0,
    defense: boss.defense || base.defense || 0,
    loot: (boss.loot && boss.loot.length) ? boss.loot : (base.loot || []),
    attackSpeed: boss.attackSpeed || base.attackSpeed || 2000,
  });
  // Overrides do BOSS_DEFS sobre o def do monstro base (The Unwelcome:
  // resist neutra + mecânica de absorção de death).
  if (boss.resist) def.resist = Object.assign({}, base.resist || {}, boss.resist);
  if (boss.deathAbsorbs) def.deathAbsorbs = true;
  c.boss = boss;
  c.worldBoss = !!boss.worldBoss;
  c.bossDefeated = false;
  c.raidEnabled = false;
  c.instanceMode = "boss";
  c.expMul = 1;
  c.lootMul = 1;
  c.skillMul = 1;
  if (boss.worldBoss) {
    c.influencedChance = 0;
    c.fiendishChance = 0;
  }
  const bossMob = {
    slug: boss.sprite || boss.baseMonster || "cave-rat",
    def: def,
    boss: true,
    greedImmune: boss.id === "goshnar-s-greed",
    qteImmune: boss.id === "brain-head",
    fixedSpawn: !!boss.fixedSpawn,
    hp: def.hp,
    maxHp: def.hp,
    atkCd: 700,
    id: "boss-" + boss.id,
    x: 0.78,
    y: 0.50,
    dir: "w",
    moving: false,
    attackAnim: 0,
    speed: boss.speed == null ? 0.000055 : boss.speed,
    spawnAt: Date.now(),
  };
  // Sala OTBM pode declarar a célula exata do boss na zona G.
  if (c.huntMap && c.huntMap.mob && c.huntMap.mob.length) {
    bossMob.cx = c.huntMap.mob[0].x;
    bossMob.cy = c.huntMap.mob[0].y;
    const pos = typeof cellToScreen === "function"
      ? cellToScreen(bossMob.cx, bossMob.cy)
      : { x:(bossMob.cx + .5) / GRID_W, y:(bossMob.cy + .5) / GRID_H };
    bossMob.x = pos.x; bossMob.y = pos.y;
    bossMob.sx = pos.x; bossMob.sy = pos.y;
  }
  if(boss.id==="goshnar-s-hatred"){
    bossMob.allowBlockedSpawn=true;bossMob.fixedSpawnCx=bossMob.cx;bossMob.fixedSpawnCy=bossMob.cy;
  }
  if(boss.id==="goshnar-s-spite"){
    bossMob.allowBlockedSpawn=true;bossMob.fixedSpawnCx=bossMob.cx;bossMob.fixedSpawnCy=bossMob.cy;
  }
  if(boss.id==="goshnar-s-malice"){
    bossMob.allowBlockedSpawn=true;bossMob.fixedSpawnCx=bossMob.cx;bossMob.fixedSpawnCy=bossMob.cy;
  }
  if(boss.id==="goshnar-s-megalomania"){
    bossMob.allowBlockedSpawn=true;bossMob.fixedSpawnCx=bossMob.cx;bossMob.fixedSpawnCy=bossMob.cy;
    bossMob.qteImmune=true;bossMob.megaImmune=true;
  }
  if (boss.fixedSpawn) {
    bossMob.allowBlockedSpawn = true;
    bossMob.fixedSpawnCx = bossMob.cx;
    bossMob.fixedSpawnCy = bossMob.cy;
  }
  c.mobs = [bossMob];
  resolveSQMOccupancy(c);
  // Megalomania: 15s próprio (megaBossInit). Demais arenas: defer 5s e
  // *BossInit só em arenaBossSpawnTick (quando o boss entra em c.mobs).
  if (boss.id === "goshnar-s-megalomania") {
    if (typeof megaBossInit === "function") megaBossInit(c, player);
  } else {
    arenaBossDeferSpawn(c, bossMob, bossArenaSpawnDelayMs(boss.id));
  }
  return c;
}

function notifyRealPlayerRaidPending(c) {
  // Placeholder: no modo online o raid será feito por outro jogador real.
  // Não cria NPC fake para representar player.
  c.events.push({ t: "raid-real-player" });
}

function huntWaveSize(hunt, randomValue) {
  hunt = hunt || {};
  const minPack = hunt.packMin || (hunt.cat === "hard" ? 6 : 0);
  const maxPack = hunt.packMax || (hunt.cat === "hard" ? 10 : 0);
  const roll = randomValue === undefined ? Math.random() : randomValue;
  const base = (minPack && maxPack)
    ? minPack + Math.floor(Math.max(0, Math.min(0.999999, roll)) * (maxPack - minPack + 1))
    : (hunt.pack || 3);
  // Gnomprona: pack base 5 + 1 por nível de hazard ativo (gnomprona.js).
  return base + (hunt.gnomprona && typeof gnompronaPackBonus === "function"
    ? gnompronaPackBonus() : 0);
}

function pickHuntMonsterSlug(hunt) {
  // Gnomprona: Plunder Patriarch (miniboss) — chance por hazard level.
  if (hunt && hunt.gnomprona &&
      typeof gnompronaPlunderChance === "function" &&
      Math.random() < gnompronaPlunderChance())
    return "plunder-patriarch";
  // Inclui os bossMobs da hunt (ex.: 4 mini bosses do Falcon Bastion com
  // peso próprio em spawnWeights) — antes só hunt.monsters era sorteado e
  // os mini bosses nunca spawnavam.
  const list = ((hunt && hunt.monsters) || []).concat((hunt && hunt.bossMobs) || []);
  const weights = hunt && hunt.spawnWeights;
  if (weights && typeof weights === "object") {
    const rows = [];
    let total = 0;
    for (const slug of list) {
      const n = Number(weights[slug]);
      if (!(n > 0)) continue;
      rows.push({ slug: slug, n: n });
      total += n;
    }
    if (total > 0) {
      let r = Math.random() * total;
      for (const row of rows) {
        r -= row.n;
        if (r < 0) return row.slug;
      }
      return rows[rows.length - 1].slug;
    }
  }
  if (!list.length) return null;
  return list[Math.floor(Math.random() * list.length)];
}

function spawnWave(c, p) {
  if (huntMapSpawnBlocked()) return;
  const spawnNow=(c&&c._tickNow)||Date.now();
  // Categoria HARD sempre usa ondas variáveis de 6–10. Hunts podem declarar
  // outra faixa explicitamente (ex.: HARDCORE da Library usa 10–12).
  const pack = huntWaveSize(c.hunt);
  // Celulas G ja escolhidas nesta wave (para dois mobs da fila nao cairem
  // na mesma posicao designada — o occ e reconstruido a cada iteracao e
  // nao ve os pendingSpawns, que ainda nao estao em c.mobs). Reseta quando
  // a fila anterior ja nasceu (wave completa): as celulas voltam a ficar
  // disponiveis para a proxima leva.
  if (!c._spawnTaken || !(c.pendingSpawns && c.pendingSpawns.length))
    c._spawnTaken = {};
  // Occupancy uma vez por wave: rebuild a cada mob (mapas OTBM grandes)
  // travava o frame do wave-clear / último kill.
  let occ = null;
  let zona = null;
  let lx = Math.floor(GRID_W / 2), ly = Math.floor(GRID_H / 2);
  const withinLeaderRange = (x, y) => Math.abs(x - lx) <= 10 && Math.abs(y - ly) <= 10;
  if (typeof placeFree === "function") {
    if (c.player) ensureCell(c.player);
    occ = buildOccupancy(c, null);
    for (const sp of c.pendingSpawns || []) {
      if (sp && Number.isFinite(Number(sp.cx)) && Number.isFinite(Number(sp.cy)))
        occ.set(Number(sp.cx) + ":" + Number(sp.cy), true);
    }
    const leader = (c.players && c.players.length ? c.players[0] : c.player);
    if (leader && leader.cx !== undefined) lx = leader.cx;
    if (leader && leader.cy !== undefined) ly = leader.cy;
    zona = (c.huntMap && c.huntMap.mob && c.huntMap.mob.length)
      ? c.huntMap.mob.filter((z) => withinLeaderRange(z.x, z.y)) : null;
  }
  // Conta também os que estão "piscando" (fila de spawn) para não encher a
  // arena além do pack enquanto a animação de teleporte roda. A condição
  // le a fila a cada iteracao (naFila cresce a cada push).
  // Norcferatus Fortress (hunt.extraSpawn): a cada onda há chance% de 1
  // monstro EXTRA (Varg) além do pack — nunca substitui um regular. O
  // mesmo roll existe na autoridade (spawnHuntWave) para manter paridade.
  const extraSlug = (c.hunt && c.hunt.extraSpawn && c.hunt.extraSpawn.slug &&
      Math.random() < Math.max(0, Math.min(1, Number(c.hunt.extraSpawn.chance) || 0)))
    ? String(c.hunt.extraSpawn.slug) : null;
  // Pontos fixos (fixedSpawnCells): cada célula vazia entra na fila com id
  // "fixed-"+i — quem já está vivo/em pendingSpawns não é duplicado e já
  // conta no wantTotal por estar em c.mobs/pendingSpawns.
  const fixedCells = Array.isArray(c.fixedSpawnCells) ? c.fixedSpawnCells : [];
  const aliveIds = new Set();
  for (const m2 of c.mobs || []) if (m2 && m2.id !== undefined) aliveIds.add(String(m2.id));
  for (const sp of c.pendingSpawns || [])
    if (sp && sp.mob && sp.mob.id !== undefined) aliveIds.add(String(sp.mob.id));
  const fixedQueue = fixedCells.filter((cell) =>
    cell && !aliveIds.has("fixed-" + cell.i));
  const wantTotal = pack + (extraSlug ? 1 : 0) + fixedCells.length;
  while (c.mobs.length + (c.pendingSpawns ? c.pendingSpawns.length : 0) < wantTotal) {
    const filled = c.mobs.length + (c.pendingSpawns ? c.pendingSpawns.length : 0);
    const slot = fixedQueue.length ? fixedQueue.shift() : null;
    const slug = (!slot && extraSlug && filled === wantTotal - 1)
      ? extraSlug
      : pickHuntMonsterSlug(c.hunt);
    const base = GAMEDATA.monsters[slug] || (typeof MONSTERDATA !== "undefined" && MONSTERDATA[slug]);
    if (!base) break;
    const fiendish = Math.random() < (c.fiendishChance || FIENDISH_BASE_CHANCE);
    const influenced = !fiendish && (Math.random() < (c.influencedChance || INFLUENCED_BASE_CHANCE));
    const stacks = fiendish ? 15 : (influenced ? (1 + Math.floor(Math.random() * 5)) : 0);
    const m = Object.assign({}, base);
    m.name = displayMonsterName(base.name);
    if (fiendish || influenced) {
      const mult = 1.35 + (stacks * 0.15);
      m.hp = Math.floor(base.hp * mult);
      m.exp = Math.floor((base.exp || 0) * (1 + stacks * 0.25));
      m.damage = Math.floor((base.damage || 1) * (1 + stacks * 0.08));
      m.armor = Math.floor((base.armor || 0) * (1 + stacks * 0.05));
    }
    const mob = {
      slug: slug, def: m,
      boss: !!(c.hunt && c.hunt.bossMobs && c.hunt.bossMobs.indexOf(slug) !== -1),
      influenced: influenced,
      fiendish: fiendish,
      sinisterStacks: stacks,
      hp: m.hp, maxHp: m.hp,
      /* Tempo de reação + fase aleatória para mobs da mesma onda não
       * atacarem todos juntos (evita o efeito "combo"). */
      atkCd: (()=>{
        const as=Math.max(500,Number(m.attackSpeed)||2000);
        const min=Math.floor(as*0.15);
        return min+Math.random()*(as-min);
      })(),
      id: Math.random().toString(36).slice(2, 8),
      dir: "w",
      moving: false,
      attackAnim: 0,
      speed: 0.000045 + Math.random() * 0.000025,
      spawnAt: spawnNow,
    };
    if (slot) {
      mob.id = "fixed-" + slot.i;
      mob.fixedSlot = slot.i;
    }
    // --- ponto de respawn (posicao designada no RME) ---
    // A zona G do .otbm marca EXATAMENTE onde o editor quer os monstros.
    // Cada spawn sorteia uma celula G LIVRE e nasce nela (sem desviar),
    // reservando a celula para o proximo nao nascer em cima. So quando a
    // zona inteira esta ocupada e que cai no fallback (celula livre mais
    // proxima / canto da arena).
    let cx, cy;
    if (occ) {
      if (slot) {
        // Ponto fixo: nasce exatamente na célula designada (sem zona nem
        // alcance do líder); se estiver ocupada, cai na livre mais próxima.
        if (cellFree(occ, slot.x, slot.y)) {
          cx = slot.x; cy = slot.y;
        } else {
          const ent = { cx: undefined, cy: undefined };
          placeFree(ent, occ, slot.x, slot.y);
          cx = ent.cx; cy = ent.cy;
        }
        if (cx !== undefined && cy !== undefined) c._spawnTaken[cx + ":" + cy] = true;
      } else if (zona && zona.length) {
        // células G livres (respeita a posicao designada + ocupacao atual
        // + celulas ja escolhidas nesta wave)
        const livres = zona.filter((z) =>
          cellFree(occ, z.x, z.y) && !c._spawnTaken[z.x + ":" + z.y]);
        if (livres.length) {
          const z = livres[Math.floor(Math.random() * livres.length)];
          cx = z.x; cy = z.y;
          c._spawnTaken[cx + ":" + cy] = true;
        } else {
          // zona lotada: nasce na livre mais proxima de uma celula G
          const z = zona[Math.floor(Math.random() * zona.length)];
          const ent = { cx: undefined, cy: undefined };
          placeFree(ent, occ, z.x, z.y);
          cx = ent.cx; cy = ent.cy;
        }
      } else {
        // arena sem zona: qualquer celula livre (evita o canto fixo)
        const livres = [];
        for (let yy = Math.max(0, ly - 10); yy <= Math.min(GRID_H - 1, ly + 10); yy++)
          for (let xx = Math.max(0, lx - 10); xx <= Math.min(GRID_W - 1, lx + 10); xx++)
            if (withinLeaderRange(xx, yy) && cellFree(occ, xx, yy)) livres.push([xx, yy]);
        let alvo = livres[Math.floor(Math.random() * livres.length)] || [17, 5];
        const ent = { cx: undefined, cy: undefined };
        placeFree(ent, occ, alvo[0], alvo[1]);
        cx = ent.cx; cy = ent.cy;
      }
      // reserva a celula para o proximo da fila nao nascer em cima
      if (cx !== undefined && cy !== undefined) occ.set(cx + ":" + cy, true);
    } else {
      // fallback (sem grid): float como antes
      cx = Math.floor(GRID_W * 0.72) + Math.floor(Math.random() * 5);
      cy = 2 + Math.floor(Math.random() * (GRID_H - 4));
      mob.x = 0.80 + Math.random() * 0.16;
      mob.y = 0.30 + Math.random() * 0.42;
    }
    // Última rede: nunca use coordenada fixa sem validar parede. Procura em
    // toda a instância; se realmente não houver SQM livre, encerra a wave.
    if (cx === undefined || cy === undefined) {
      const fallbackOcc = occ || buildOccupancy(c, null);
      const safe = {};
      const fx = Math.floor(GRID_W / 2), fy = Math.floor(GRID_H / 2);
      if (placeFree(safe, fallbackOcc, fx, fy, Math.max(GRID_W, GRID_H))) {
        cx = safe.cx; cy = safe.cy;
        if (occ) occ.set(cx + ":" + cy, true);
      } else {
        break;
      }
    }
    c.pendingSpawns = c.pendingSpawns || [];
    c.pendingSpawns.push({
      mob: mob,
      cx: cx, cy: cy,
      startedAt: spawnNow,
      blink: 0,
      done: false,
    });
  }
  c.wave++;
}

/* Processa a fila de spawn: teleporte pisca 3× (~667ms) e o monstro só
 * nasce depois da 3ª piscada (~2s), como no Canary. */
function tickSpawnQueue(c, now) {
  if (huntMapSpawnBlocked()) return;
  if (!c.pendingSpawns || !c.pendingSpawns.length) return;
  now=now||Date.now();
  const gridW = Number(c.gridW) || (typeof GRID_W === "number" ? GRID_W : 30);
  const gridH = Number(c.gridH) || (typeof GRID_H === "number" ? GRID_H : 30);
  for (const sp of c.pendingSpawns) {
    const elapsed = now - (Number(sp.startedAt) || now);
    if (elapsed < 0) continue;
    const due = Math.min(SPAWN_BLINKS, Math.floor(elapsed / SPAWN_BLINK_MS) + 1);
    while ((Number(sp.blink) || 0) < due) {
      sp.blink = (Number(sp.blink) || 0) + 1;
      const s = (typeof cellToScreen === "function")
        ? cellToScreen(sp.cx, sp.cy) : null;
      c.events = c.events || [];
      c.events.push({
        t: "spawn-blink",
        x: s ? s.x : (sp.cx + 0.5) / gridW,
        y: s ? s.y : (sp.cy + 0.5) / gridH,
        blink: sp.blink,
      });
    }
    if (elapsed >= SPAWN_BLINKS * SPAWN_BLINK_MS && !sp.done) {
      sp.done = true;
      const m = sp.mob;
      m.cx = sp.cx; m.cy = sp.cy;
      const s = (typeof cellToScreen === "function")
        ? cellToScreen(sp.cx, sp.cy) : null;
      if (s) { m.x = s.x; m.y = s.y; m.sx = s.x; m.sy = s.y; }
      else { m.x = (sp.cx + 0.5) / gridW; m.y = (sp.cy + 0.5) / gridH; }
      m.speedPts = typeof monsterSpeedPts === "function" ? monsterSpeedPts(m) : 100;
      m.spawnAt = now;
      c.mobs.push(m);
      c.events.push({ t: "spawn", slug: m.slug, x: m.x, y: m.y, targetId: String(m.id || "") });
    }
  }
  c.pendingSpawns = c.pendingSpawns.filter((sp) => !sp.done);
}

/* Velocidade de ataque do jogador em ms.
 *
 * Base de 1 ataque a cada 1.2s, a pedido do jogador. O Canary segue o
 * Tibia atual: 2s fixos para toda arma desde a unificacao dos speeds
 * (weapons em .lua nao declaram attackSpeed proprio). O idle anda no dobro
 * do ritmo oficial para a cena nao ficar parada — os multiplicadores de
 * haste/equip e o piso de 800ms continuam os mesmos de antes. */
function attackInterval(c, p) {
  let base = 1200;
  const g = gearStats(p);
  // `c` pode vir vazio quando a Cyclopedia consulta a velocidade fora de
  // uma cacada; sem a guarda isso quebrava a aba de combate
  const bf = c && c.buffs;
  if (bf && bf.haste && bf.haste > 0) base *= 0.8;
  base -= Math.min(400, g.speed * 4);
  return Math.max(800, base);
}

/* Distancia em SQM com fallback para o modo antigo.
 * Enquanto houver entidade sem celula (cena de treino, testes antigos), a
 * conta de tela continua valendo. */
function sqmDist(a, b) {
  if (typeof sqmDistance === "function" &&
      a && b && a.cx !== undefined && b.cx !== undefined) {
    return sqmDistance(a, b);
  }
  const dx = ((a.x || 0) - (b.x || 0)) * GRID_W;
  const dy = ((a.y || 0) - (b.y || 0)) * GRID_H;
  return Math.max(Math.abs(dx), Math.abs(dy));
}

/* Bresenham em SQM: FX da corrente nos tiles vazios entre saltos (Canary). */
function bresenhamCells(x0, y0, x1, y1) {
  const cells = [];
  let x = Math.round(Number(x0) || 0), y = Math.round(Number(y0) || 0);
  const tx = Math.round(Number(x1) || 0), ty = Math.round(Number(y1) || 0);
  const dx = Math.abs(tx - x), sx = x < tx ? 1 : -1;
  const dy = -Math.abs(ty - y), sy = y < ty ? 1 : -1;
  let err = dx + dy;
  for (;;) {
    cells.push({ cx: x, cy: y });
    if (x === tx && y === ty) break;
    const e2 = 2 * err;
    if (e2 >= dy) { err += dy; x += sx; }
    if (e2 <= dx) { err += dx; y += sy; }
  }
  return cells;
}
function spellChainPathCells(fromCell, toCell) {
  if (!fromCell || !toCell) return [];
  const line = bresenhamCells(fromCell.cx, fromCell.cy, toCell.cx, toCell.cy);
  if (line.length <= 2) return [];
  return line.slice(1, -1);
}
function spellChainVisualPath(caster, targets) {
  const path = [], nodes = [caster].concat(targets || []);
  for (let i = 0; i < nodes.length - 1; i++) {
    const a = nodes[i], b = nodes[i + 1];
    if (!a || !b || a.cx === undefined || b.cx === undefined) continue;
    for (const cell of spellChainPathCells(a, b)) {
      path.push({ cx: cell.cx, cy: cell.cy, hop: i });
    }
  }
  return path;
}

function pointDistance(a, b) {
  const dx = (a.x || 0) - (b.x || 0);
  const dy = (a.y || 0) - (b.y || 0);
  return Math.sqrt(dx * dx + dy * dy);
}

function pointDistanceSQM(a, b) {
  const dx = ((a.x || 0) - (b.x || 0)) * GRID_W;
  const dy = ((a.y || 0) - (b.y || 0)) * GRID_H;
  return Math.sqrt(dx * dx + dy * dy);
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function entityCell(ent) {
  return {
    x: clamp(Math.floor((ent.x || 0) * GRID_W), 0, GRID_W - 1),
    y: clamp(Math.floor((ent.y || 0) * GRID_H), 0, GRID_H - 1),
  };
}

function cellKey(cell) { return cell.x + ":" + cell.y; }
function sameSQM(a, b) {
  const ca = entityCell(a), cb = entityCell(b);
  return ca.x === cb.x && ca.y === cb.y;
}
function cellCenter(cell) {
  return { x: (cell.x + 0.5) / GRID_W, y: (cell.y + 0.5) / GRID_H };
}
function isCellFree(cell, occupied) {
  if (cell.x < 0 || cell.y < 0 || cell.x >= GRID_W || cell.y >= GRID_H) return false;
  return !occupied.has(cellKey(cell));
}
function nearestFreeCell(origin, occupied, prefer) {
  let best = null, bestScore = Infinity;
  for (let r = 1; r <= 4; r++) {
    for (let y = origin.y - r; y <= origin.y + r; y++) {
      for (let x = origin.x - r; x <= origin.x + r; x++) {
        const cell = { x, y };
        if (!isCellFree(cell, occupied)) continue;
        const score = Math.abs(x - origin.x) + Math.abs(y - origin.y) -
          (prefer ? ((x - origin.x) * prefer.x + (y - origin.y) * prefer.y) * 0.25 : 0);
        if (score < bestScore) { bestScore = score; best = cell; }
      }
    }
    if (best) return best;
  }
  return null;
}

function resolveSQMOccupancy(c) {
  if (!c.player) return;
  if (typeof ensureCell === "function") ensureCell(c.player);
  if (typeof repairBlockedMapPosition === "function") repairBlockedMapPosition(c, c.player);
  const occupied = new Set(typeof mapBlockKeys === "function" ? mapBlockKeys(c) : []);
  occupied.add(cellKey(entityCell(c.player)));
  for (const m of c.mobs) {
    let cell = entityCell(m);
    const keepFixed=!!(m.allowBlockedSpawn&&cell.x===m.fixedSpawnCx&&cell.y===m.fixedSpawnCy);
    if (!keepFixed && !isCellFree(cell, occupied)) {
      const pc = entityCell(c.player);
      const prefer = { x: Math.sign(cell.x - pc.x) || 1, y: Math.sign(cell.y - pc.y) || 0 };
      const free = nearestFreeCell(cell, occupied, prefer) || nearestFreeCell(pc, occupied, prefer);
      if (free) {
        const p = cellCenter(free);
        m.x = p.x; m.y = p.y;
        cell = free;
      }
    }
    occupied.add(cellKey(cell));
  }
}

function playerAttackRange(p) {
  const d = playerDamage(p);
  let r = d.type === "distance" ? 0.58 : d.type === "magic" ? 0.52 : 0.145;
  // Annihilator: alcance máximo de visão/ataque = 9 SQM — o jogador não
  // acerta demons fora desse raio (luta em linha reta).
  if (typeof G !== "undefined" && G.combat && G.combat.questId === "annihilator")
    r = Math.min(r, 9 / (G.combat.gridW || 24));
  return r;
}

/* Palavras magicas faladas ao conjurar: usa o proprio id da spell
 * ("exura-gran" -> "exura gran"). */
function spellWords(id, s) {
  if (id && typeof id === "string") return id.replace(/-/g, " ");
  return (s && s.name ? s.name : "").toLowerCase();
}

function spellRange() { return 0.60; }
function runeRange() { return 0.62; }

/* Alcance de ataque do monstro.
 * O Tibia separa quem luta em melee de quem usa magia/distancia — isso NAO
 * depende do elemento: bear e snake batem corpo-a-corpo, mesmo a snake
 * causando veneno. A flag `ranged` no gamedata manda; o resto e melee. */
function monsterAttackRange(m) {
  const def = m.def || {};
  if (def.ranged) return def.ranged === 2 ? 0.34 : 0.26;
  return 0.115;
}

function faceDir(from, to) {
  const dx = to.x - from.x, dy = to.y - from.y;
  if (Math.abs(dx) > Math.abs(dy)) return dx >= 0 ? "e" : "w";
  return dy >= 0 ? "s" : "n";
}

function movePoint(ent, target, speed, dt, stopRange) {
  const d = pointDistance(ent, target);
  ent.moving = false;
  if (d <= stopRange || d <= 0.001) return d;
  const step = Math.min(d - stopRange, speed * dt);
  ent.x += ((target.x - ent.x) / d) * step;
  ent.y += ((target.y - ent.y) / d) * step;
  ent.x = clamp(ent.x, 0.08, 0.96);
  ent.y = clamp(ent.y, 0.22, 0.78);
  // o passo é sempre na direção do destino, então esta é a direção da caminhada
  ent.dir = faceDir(ent, target);
  ent.moving = true;
  ent.walkT = (ent.walkT || 0) + dt;
  // alterna só entre os dois frames de passo (0 é a pose parada)
  ent.frame = 1 + (Math.floor(ent.walkT / 170) % 2);
  return pointDistance(ent, target);
}

/* Em boss fights, runas/spells/ataques do Helper focam o boss antes dos
 * summons. A única exceção é uma fase explicitamente imune (Greed/QTE),
 * quando os adds da mecânica precisam ser eliminados primeiro.
 * Fora de boss: prioriza o pack mais denso na tela (~10 SQM), não o
 * singleton adjacente (evita SD em mob isolado com box a 3 SQM). */
const PACK_SEARCH_R = 10, PACK_CLUSTER_R = 2, PACK_HYSTERESIS = 1.25;
function helperMobDist(a, b) {
  if (!a || !b) return 99;
  if (Number.isFinite(Number(a.cx)) && Number.isFinite(Number(b.cx)) &&
      Number.isFinite(Number(a.cy)) && Number.isFinite(Number(b.cy)))
    return Math.max(Math.abs(a.cx - b.cx), Math.abs(a.cy - b.cy));
  return Math.max(Math.abs((Number(a.x) || 0) - (Number(b.x) || 0)),
    Math.abs((Number(a.y) || 0) - (Number(b.y) || 0)));
}
function helperClusterDensity(mobs, mob, r) {
  if (!mob || !(mob.hp > 0)) return 0;
  const rr = r == null ? PACK_CLUSTER_R : r;
  let n = 0;
  for (const m of mobs || []) {
    if (!m || !(m.hp > 0)) continue;
    if (helperMobDist(mob, m) <= rr) n++;
  }
  return n;
}
function densestPackTargetClient(c, caster, vivos) {
  const list = (vivos || (c && c.mobs) || []).filter((m) => m && m.hp > 0);
  if (!list.length) return null;
  const from = caster || (c && c.player);
  const scoreOf = (mob) => {
    const dens = helperClusterDensity(list, mob, PACK_CLUSTER_R);
    const dist = helperMobDist(from, mob);
    if (dist > PACK_SEARCH_R) return -Infinity;
    return dens * 100 - dist * 4;
  };
  let best = null, bestScore = -Infinity;
  for (const mob of list) {
    const sc = scoreOf(mob);
    if (sc > bestScore) { best = mob; bestScore = sc; }
  }
  if (!best) return list.slice().sort((a, b) => helperMobDist(from, a) - helperMobDist(from, b))[0];
  const sticky = from && from._packTargetId
    ? list.find((m) => String(m.id) === String(from._packTargetId)) : null;
  if (sticky) {
    const stickyScore = scoreOf(sticky);
    if (Number.isFinite(stickyScore) && bestScore < stickyScore * PACK_HYSTERESIS) best = sticky;
  }
  if (from) from._packTargetId = String(best.id);
  return best;
}
/* TARGET CALL global: clique num monstro designa o alvo da instância
 * inteira (hunts, bosses e quests) — a party foca e a box vermelha marca
 * o SQM. Reclique limpa. Retorna true quando o clique caiu num monstro
 * vivo (o SQM ou um vizinho) — o caller não anda. Fora de batalha PvP
 * (lá o papel é do pvpHandleCombatClick). */
function huntTargetClick(c, cell) {
  if (!c || !cell || c.pvpBattle) return false;
  const vivos = (c.mobs || []).filter((m) => m && m.hp > 0);
  const dist = (m) => Math.max(
    Math.abs(Math.round(Number(m.cx)) - cell.cx),
    Math.abs(Math.round(Number(m.cy)) - cell.cy));
  const hit = vivos.filter((m) => dist(m) <= 1)
    .sort((a, b) => dist(a) - dist(b))[0];
  if (!hit) return false;
  const id = String(hit.id);
  c._mobTarget = c._mobTarget === id ? "" : id;
  const name = (hit.def && hit.def.name) || hit.slug || "monstro";
  if (typeof toast === "function")
    toast(c._mobTarget ? `Alvo: <b>${name}</b>` : "Alvo liberado (IA escolhe).");
  return true;
}

function helperPriorityTarget(c, caster) {
  if (!c || !c.mobs || !c.mobs.length) return null;
  const from = caster || c.player;
  const vivos = c.mobs.filter((m) => m && m.hp > 0);
  if (!vivos.length) return null;
  // Target call: o monstro clicado tem prioridade absoluta até morrer.
  const manual = c._mobTarget !== undefined ? c._mobTarget : c.mobTarget;
  if (manual) {
    const t = vivos.find((m) => String(m.id) === String(manual));
    if (t) return t;
    c._mobTarget = "";
  }
  const bossFight = !!(c.boss || c.worldBoss || vivos.some((m) => m.boss));
  if (c.brainHead && c.brainHead.immune) {
    const cerebellaAlive = typeof brainheadCerebellumAlive === "function"
      ? brainheadCerebellumAlive(c) : true;
    const cerebella = vivos.filter((m) => m.cerebellum && m.hp > 0);
    if (cerebellaAlive && cerebella.length)
      return cerebella.sort((a, b) => helperMobDist(from, a) - helperMobDist(from, b))[0];
  }
  if (bossFight) {
    // Hatred exige controlar os summons; Hateful Soul tem prioridade por
    // zerar todos os contadores, depois vêm os Harvesters.
    if (c.hatred && c.hatred.active) {
      const hateful=c.mobs.find(m=>m&&m.hatredSummon&&m.slug==="hateful-soul"&&m.hp>0);
      const summon=hateful||c.mobs.find(m=>m&&m.hatredSummon&&m.hp>0);
      if(summon)return summon;
    }
    // Greed ativo (boss imune): Helper SEMPRE foca Greedy Beasts — nunca o
    // boss nem adds irrelevantes (Harvester/Soulsnatcher) enquanto houver beast.
    if (c.greed && c.greed.immune) {
      const beasts = vivos.filter((m) => m.slug === "greedbeast");
      if (beasts.length)
        return densestPackTargetClient(c, from, beasts) || beasts[0];
      const adds = vivos.filter((m) => !m.boss);
      if (adds.length) return densestPackTargetClient(c, from, adds) || adds[0];
      return null;
    }
    const boss = vivos.find((mob) => mob.boss);
    const immune = !!((c.scarlett && c.scarlett.immune) ||
      (boss && (boss.greedImmune || boss.qteImmune || boss.megaImmune)));
    if (boss && !immune) return boss;
    if (immune) {
      const adds = vivos.filter((m) => !m.boss);
      if (adds.length) return densestPackTargetClient(c, from, adds) || adds[0];
    }
  }
  return densestPackTargetClient(c, from, vivos) || vivos[0];
}

function updateCombatMovement(c, p, dt) {
  if (!c.player) return;
  const pl = c.player;
  pl.attackAnim = Math.max(0, (pl.attackAnim || 0) - dt);
  pl.moving = false;
  if (!c.mobs.length) return;

  const target = helperPriorityTarget(c, pl);
  if (!target) return;
  const desired = playerAttackRange(p);
  const cur = pointDistance(pl, target);
  const playerSpeed = 0.000070 + Math.min(0.000035, gearStats(p).speed * 0.0000012);

  const mode = p.config.attackMode || "chase";
  if (mode !== "stand") {
    if (mode === "kiting" && desired >= 0.2) {
      const kiteSQM = clamp(parseInt(p.config.kiteDistance, 10) || 3, 1, 5);
      const curSQM = pointDistanceSQM(pl, target);
      const kiteStopNorm = kiteSQM / GRID_W;
      if (curSQM < kiteSQM) {
        const away = { x: clamp(pl.x - (target.x - pl.x) * 1.35, 0.08, 0.40),
                       y: clamp(pl.y - (target.y - pl.y) * 0.65, 0.25, 0.75) };
        movePoint(pl, away, playerSpeed * 1.18, dt, 0.02);
      } else if (curSQM > kiteSQM + 0.8) {
        movePoint(pl, target, playerSpeed, dt, Math.max(0.02, kiteStopNorm));
      }
    } else if (desired < 0.2) {
      movePoint(pl, target, playerSpeed, dt, desired * 0.82);
    } else {
      if (cur > desired * 0.92) movePoint(pl, target, playerSpeed, dt, desired * 0.82);
      else if (cur < 0.22) {
        const away = { x: clamp(pl.x - (target.x - pl.x), 0.08, 0.36),
                       y: clamp(pl.y - (target.y - pl.y) * 0.35, 0.25, 0.75) };
        movePoint(pl, away, playerSpeed, dt, 0.02);
      }
    }
  }
  // Andando, o sprite olha para onde caminha (movePoint já definiu a direção);
  // parado, encara o alvo. Sem isso o personagem fugia de costas no kiting.
  if (!pl.moving) pl.dir = faceDir(pl, target);

  c.mobs.forEach((m, i) => {
    m.attackAnim = Math.max(0, (m.attackAnim || 0) - dt);
    const range = monsterAttackRange(m);
    const laneTarget = {
      x: pl.x + 0.012 * Math.min(i, 3),
      y: clamp(pl.y + (i - (c.mobs.length - 1) / 2) * 0.055, 0.26, 0.76),
    };
    const mobSpeed = (m.speed == null ? 0.00005 : Number(m.speed))
      * ((m.slowUntil && m.slowUntil > Date.now()) ? (m.slowMul || 0.5) : 1);
    if (mobSpeed > 0 && !m.fixedSpawn) movePoint(m, laneTarget, mobSpeed, dt, range * 0.90);
    else m.moving = false;
    if (!m.moving) m.dir = faceDir(m, pl);
  });
  resolveSQMOccupancy(c);
}

function combatSkillGain(c, amount) {
  return (amount || 1) * (c.skillMul || 1);
}
function combatManaSkillGain(c, mana) {
  return mana * (c.skillMul || 1);
}

/* Estoque de uma supply = unidades na bag + loot pouch (+ p.supplies legado
 * de saves antigos — o normalizePlayer migra tudo para a bag, mas o engine
 * autoritativo pode rodar em saves ainda não migrados). Supplies são itens
 * reais: compra vai para a bag, loot vai para a pouch (e é vendido pelo
 * autoseller ao preço de compra do NPC). */
function supplyStockCount(p, slug) {
  if (!p || !slug) return 0;
  return ((p.bag && p.bag[slug]) || 0) +
         ((p.lootPouch && p.lootPouch[slug]) || 0) +
         ((p.supplies && p.supplies[slug]) || 0);
}

/* Consome 1 unidade: legado p.supplies → bag → pouch. */
function consumeSupplyUnit(p, slug) {
  const sup = p.supplies && p.supplies[slug];
  if (sup > 0) { p.supplies[slug] = sup - 1; if (!p.supplies[slug]) delete p.supplies[slug]; return true; }
  const bag = p.bag && p.bag[slug];
  if (bag > 0) { p.bag[slug] = bag - 1; if (!p.bag[slug]) delete p.bag[slug]; return true; }
  const pouch = p.lootPouch && p.lootPouch[slug];
  if (pouch > 0) { p.lootPouch[slug] = pouch - 1; if (!p.lootPouch[slug]) delete p.lootPouch[slug]; return true; }
  return false;
}

/* Slugs de supply com estoque (para scans "melhor potion disponível"). */
function supplyStockSlugs(p) {
  const out = [];
  for (const slug in SUPPLIES) {
    if (supplyStockCount(p, slug) > 0) out.push(slug);
  }
  return out;
}

function hasSelectedSupply(p, slug) {
  if (!slug || !p) return false;
  if (supplyStockCount(p, slug) > 0) return true;
  const cfg = p.config || {};
  return cfg.healSupply === slug || cfg.manaSupply === slug || cfg.shooterRune === slug;
}

function canRechargeSupply(p, slug) {
  const s = SUPPLIES[slug];
  if (!s || (s.lvl || 1) > p.level) return false;
  if (supplyStockCount(p, slug) > 0) return true;
  // Helper selecionou a potion/runa: permite auto-compra no uso (mesmo com
  // estoque 0).
  return hasSelectedSupply(p, slug) && p.gold >= supplyPrice(s, p.level);
}

/*
 * Consome 1 unidade de runa/potion. Se o estoque (bag + pouch) zerou,
 * compra exatamente a próxima unidade no momento do uso, descontando do
 * gold — a unidade comprada é usada na hora, sem entrar no inventário.
 * Assim não existe restock periódico secando o saldo do jogador.
 */
function consumeSupplyCharge(c, p, slug) {
  const s = SUPPLIES[slug];
  if (!s || !hasSelectedSupply(p, slug) || (s.lvl || 1) > p.level) return false;
  // no treino nada e cobrado nem consumido: o dummy da academia serve para
  // subir skill, nao para gastar o estoque de runa e potion do jogador
  if (c && c.training) return true;

  if (supplyStockCount(p, slug) <= 0) {
    const cost = supplyPrice(s, p.level);
    if (!spendGold(p, cost)) {
      p._autoHuntSupplyFailure = { slug, cost, at: Date.now() };
      return false;
    }
    if (c && c.stats) {
      c.stats.supplyCost += cost;
      c.stats.supplyBought = c.stats.supplyBought || {};
      c.stats.supplyBought[slug] = (c.stats.supplyBought[slug] || 0) + 1;
    }
    if (c && c.events)
      c.events.push({ t: "supply-buy", name: s.name, cost: cost });
  } else if (!consumeSupplyUnit(p, slug)) {
    return false;
  }

  if (p._autoHuntSupplyFailure && p._autoHuntSupplyFailure.slug === slug) delete p._autoHuntSupplyFailure;
  if (c && c.stats) {
    c.stats.supplyUsed[slug] = (c.stats.supplyUsed[slug] || 0) + 1;
  }
  return true;
}

/* Preco de 1 unidade de municao */
function ammoPrice(slug) {
  const it = GAMEDATA.items[slug];
  if (!it) return 0;
  return it.shotCost || it.buy || it.sell || 0;
}

/* Canary items.xml ammotype: bow=arrow, crossbow=bolt. Arremesso
 * (spear/star/knife) não tem ammotype — a arma É a munição. */
function weaponAmmoKind(wp, slug) {
  if (!wp) return null;
  const explicit = wp.ammoKind || wp.ammoType || wp.ammotype;
  if (explicit) {
    const k = String(explicit).toLowerCase();
    return k === "bolt" ? "bolt" : k === "arrow" ? "arrow" : null;
  }
  const id = String(slug || wp.sprite || "");
  // Arcos que atiram flechas mas não têm "bow" no slug
  if (/soulbleeder|soulpiercer|thorn-spitter/.test(id)) return "arrow";
  if (/crossbow|arbalest|bolter|spitter|ironworker|devileye/.test(id)) return "bolt";
  if (/bow/.test(id) && !/crossbow/.test(id)) return "arrow";
  return null;
}

function ammoCompatibleWithWeapon(ammo, weapon) {
  if (!ammo || !weapon) return false;
  const wid = weapon.item || weapon || "";
  const wp = (typeof GAMEDATA !== "undefined" && GAMEDATA.items)
    ? GAMEDATA.items[wid] : null;
  const need = weaponAmmoKind(wp, wid);
  if (!need) return false;
  const kind = ammo.ammoKind || (ammo.n && ammo.n.indexOf("bolt") !== -1 ? "bolt" : "arrow");
  return kind === need;
}

/* --------------------------------------------------- dual-weapon do RP
 * O paladino equipa arco E crossbow ao mesmo tempo (slots weapon/weapon2,
 * empilhados). O Helper define "use crossbow com N alvos" / "use bow com
 * M alvos": a arma "na mão" (equip.weapon) é a do tipo cujo threshold é o
 * MAIOR <= nº de alvos vivos; se a contagem ficar abaixo dos dois, vale o
 * threshold MENOR. Em empate de threshold, a arma atual fica (sem churn).
 * Sem os dois tipos equipados a regra não faz nada. */
function paladinWeaponKindOf(p, slot) {
  const e = p && p.equip && p.equip[slot];
  if (!e || !e.item) return null;
  const it = (typeof GAMEDATA !== "undefined" && GAMEDATA.items) ? GAMEDATA.items[e.item] : null;
  if (!it || it.t !== "distance") return null;
  return (typeof weaponAmmoKind === "function" ? weaponAmmoKind(it, e.item) : null);
}

function paladinWeaponPick(p, targets) {
  if (typeof paladinDualWeaponOk !== "function" || !paladinDualWeaponOk(p)) return null;
  const k1 = paladinWeaponKindOf(p, "weapon");
  const k2 = paladinWeaponKindOf(p, "weapon2");
  if (!k1 && !k2) return null;
  if (!k2) return null;                     // arma única: sem troca
  if (!k1) {
    // Mão vazia promove a reserva; mão com arma não-distance (spear/melee)
    // é escolha explícita do jogador — a regra bow×crossbow não interfere.
    return (p.equip.weapon && p.equip.weapon.item) ? null : "weapon2";
  }
  if (k1 === k2) return null;               // mesmo tipo nos dois slots: nada a decidir
  const cfg = p.config || {};
  const bowThr = Math.max(1, Math.floor(Number(cfg.rpBowTargets) || 2));
  const xbowThr = Math.max(1, Math.floor(Number(cfg.rpXbowTargets) || 1));
  const n = Math.max(0, Math.floor(Number(targets) || 0));
  // Maior threshold que a contagem alcança; abaixo dos dois vale o menor.
  let want;
  if (n >= bowThr && n >= xbowThr) want = bowThr >= xbowThr ? "arrow" : "bolt";
  else if (n >= bowThr) want = "arrow";
  else if (n >= xbowThr) want = "bolt";
  else want = bowThr <= xbowThr ? "arrow" : "bolt";
  if (bowThr === xbowThr && n >= bowThr) want = k1;   // empate: sem churn
  return k1 === want ? "weapon" : "weapon2";
}

/* Troca as entradas weapon <-> weapon2 (a arma "na mão" é sempre
 * equip.weapon: dano/munição/proficiência leem de lá sem exceção) e ajusta
 * o loc das instâncias + a munição ativa para o tipo da nova arma. */
function paladinWeaponSwap(p) {
  const eq = p.equip;
  const tmp = eq.weapon;
  eq.weapon = eq.weapon2;
  eq.weapon2 = tmp;
  for (const slot of ["weapon", "weapon2"]) {
    const e = eq[slot];
    if (!e || !e.instId || !Array.isArray(p.itemInstances)) continue;
    const inst = p.itemInstances.find((i) => i && String(i.id) === String(e.instId));
    if (inst) inst.loc = "equip:" + slot;
  }
  const w = eq.weapon;
  if (!w || !w.item) return;
  const cur = eq.ammo && eq.ammo.item ? GAMEDATA.items[eq.ammo.item] : null;
  if (cur && ammoCompatibleWithWeapon(cur, { item: w.item })) return;
  // Online a autoridade já trocou a munição no estado — não persistir de
  // novo (setActiveAmmo com persist=false: evita spam do endpoint por hit).
  const online = typeof onlineAuthorityCombat === "function" && onlineAuthorityCombat();
  if (online) {
    const it = GAMEDATA.items[w.item];
    const kind = weaponAmmoKind(it, w.item);
    const cfg = p.config || {};
    const slug = (kind === "bolt" ? cfg.refillBolt : cfg.refillArrow) ||
                 (kind === "bolt" ? "bolt" : "arrow");
    if (kind && GAMEDATA.items[slug] && ammoCompatibleWithWeapon(GAMEDATA.items[slug], { item: w.item }))
      setActiveAmmo(p, slug, false);
    return;
  }
  if (typeof autoSelectAmmoForWeapon === "function") autoSelectAmmoForWeapon(p, w.item);
}

/* Avalia a regra do Helper a cada golpe: o nº de alvos decide qual arma está
 * na mão NESTE hit — o jogador nunca alterna manualmente. */
function paladinAutoWeapon(c, p) {
  if (!p || !p.equip || !p.equip.weapon2) return;
  const targets = (c && Array.isArray(c.mobs) ? c.mobs : [])
    .filter((m) => m && m.hp > 0).length;
  const pick = paladinWeaponPick(p, targets);
  if (pick === "weapon2") paladinWeaponSwap(p);
}

/* Consome 1 unidade de munição do contador.
 * Se o contador zerar, compra a próxima unidade no ato descontando do gold.
 * Sem gold, o ataque não sai e o personagem fica exposto. */
function consumeAmmoCharge(c, p) {
  // modo treino: bater no dummy da academia nao gasta nem compra municao,
  // igual ao exercise weapon do servidor, que so consome cargas do proprio
  // exercise. Sem isso treinar distance drenava o gold do jogador.
  if (c && c.training) return true;
  // armas com munição infinita (spear / throwing) nunca gastam gold
  const weapon = p.equip.weapon || null;
  const wp = weapon ? GAMEDATA.items[weapon.item] : null;
  if (wp && wp.inf) return true;
  if (wp && !weaponAmmoKind(wp, weapon.item)) return true;
  if (!equippedQuiver(p)) {
    if (c && c.events) c.events.push({ t: "no-ammo", name: "quiver" });
    return false;
  }
  const ammo = p.equip.ammo;
  if (!ammo || !ammo.item) {
    if (c && c.events) c.events.push({ t: "no-ammo", name: "munição" });
    return false;
  }
  const slug = ammo.item;
  const it = GAMEDATA.items[slug];
  if (!it || it.s !== "ammo" || !ammoCompatibleWithWeapon(it, weapon)) {
    if (c && c.events) c.events.push({ t: "no-ammo", name: it ? it.n : "munição" });
    return false;
  }
  if ((it.lvl || 1) > p.level) {
    if (c && c.events) c.events.push({ t: "no-ammo", name: it.n + " requer nível " + it.lvl });
    return false;
  }
  const cost = ammoPrice(slug);
  if (cost <= 0 || !spendGold(p, cost)) {
    if (c && c.events) c.events.push({ t: "no-ammo", name: it.n });
    return false;
  }
  ammo.count = Infinity;
  if (c && c.stats) {
    c.stats.supplyCost += cost;
    c.stats.supplyUsed[slug] = (c.stats.supplyUsed[slug] || 0) + 1;
  }
  return true;
}

/* ---------------------------------------------------------- condicoes
 * Conditions do Tibia 15.x (CONDITION_* do Canary). Cada uma tira HP por
 * turno enquanto durar, com o elemento e o efeito visual proprios.
 * As cures (exana pox/flam/vis/kor/mort) removem a condition
 * correspondente.
 */
const CONDITION_TURN_MS = 2000;

const CONDITIONS = {
  poison:  { nome: "Envenenado",   el: "earth",  fx: "hit-by-poison",
             cor: "#8ac83c", cure: "exana-pox" },
  fire:    { nome: "Queimando",    el: "fire",   fx: "hit-by-fire",
             cor: "#ff8a3c", cure: "exana-flam" },
  energy:  { nome: "Eletrificado", el: "energy", fx: "energy-damage",
             cor: "#c07cff", cure: "exana-vis" },
  bleed:   { nome: "Sangrando",    el: "physical", fx: "draw-blood",
             cor: "#d84040", cure: "exana-kor" },
  cursed:  { nome: "Amaldiçoado",  el: "death",  fx: "mort-area",
             cor: "#8a5aa8", cure: "exana-mort" },
  // congelamento nao tem exana proprio no Tibia: passa com o tempo
  freezing:{ nome: "Congelado",    el: "ice",    fx: "ice-attack",
             cor: "#7ec8ff", cure: null },
  // Agony (TibiaWiki): dano verdadeiro que não pode ser curado nem
  // protegido — só esperar acabar.
  agony:   { nome: "Agony",        el: "agony",  fx: "draw-blood",
             cor: "#9a6a3a", cure: null },
  // Feared (Canary CONDITION_FEARED / TibiaWiki): foge da criatura que
  // aplicou o efeito e não pode usar magias nem itens. Sem DoT.
  feared:  { nome: "Feared",       el: "death",  fx: "mort-area",
             cor: "#c9a0ff", cure: null, control: true },
  // Rooted (Canary CONDITION_ROOTED / TibiaWiki): impede movimento por
  // 3s. Magias e itens continuam liberados. Sem DoT.
  rooted:  { nome: "Rooted",       el: "earth",  fx: "rooting-effect",
             cor: "#8b6a3a", cure: null, control: true },
};

const FEAR_DURATION_TURNS = 3; // ~6s (CONDITION_TURN_MS = 2s)
const EBB_FEAR_ON_HIT_CHANCE = 12; // % por hit na hunt Ebb and Flow
// Canary root.lua: CONDITION_PARAM_TICKS = 3000. Com turnos de 2s usamos
// `until` em ms para bater os 3s oficiais; turns=2 cobre a barra de status.
const ROOT_DURATION_MS = 3000;
const ROOT_DURATION_TURNS = 2;

/* Aplica (ou renova) uma condition num alvo — monstro ou jogador. */
function applyCondition(alvo, tipo, dmg, turns, meta) {
  if (!alvo || !CONDITIONS[tipo]) return false;
  if (alvo.hp !== undefined && alvo.hp <= 0) return false;
  alvo.conditions = alvo.conditions || {};
  const cur = alvo.conditions[tipo];
  const turnsN = Math.max(1, Math.floor(Number(turns) || 1));
  const dmgN = Math.max(0, Math.floor(Number(dmg) || 0));
  if (cur) {
    // reaplicar mantem o pior dano e a maior duracao, como no servidor
    cur.dmg = Math.max(cur.dmg, dmgN);
    cur.turns = Math.max(cur.turns, turnsN);
    if (meta && typeof meta === "object") Object.assign(cur, meta);
  } else {
    alvo.conditions[tipo] = Object.assign({ dmg: dmgN, turns: turnsN, acc: 0 }, meta || {});
  }
  return true;
}

/* Fear do Canary: marca o jogador, conta na missão Ebb (15×) e emite HUD. */
function applySoulwarFear(c, p, mob, now) {
  if (!p || p.hp <= 0) return false;
  if (hasCondition(p, "feared")) {
    // Renova duração sem contar de novo na missão (já está sob Fear).
    applyCondition(p, "feared", 0, FEAR_DURATION_TURNS, {
      fromId: mob && mob.id != null ? String(mob.id) : null,
      fromCx: mob && mob.cx, fromCy: mob && mob.cy,
      since: now || Date.now(),
    });
    return false;
  }
  applyCondition(p, "feared", 0, FEAR_DURATION_TURNS, {
    fromId: mob && mob.id != null ? String(mob.id) : null,
    fromCx: mob && mob.cx, fromCy: mob && mob.cy,
    since: now || Date.now(),
  });
  if (c && c.events) {
    c.events.push({
      t: "player-condition", tipo: "feared",
      targetId: (p && p.id) || (c.player && c.player.id) || "player",
      x: c.player ? c.player.x : 0.13, y: c.player ? c.player.y : 0.6, screen: true,
      fx: "mort-area",
    });
  }
  if (typeof recordFearHit === "function") recordFearHit(p, 1);
  if (typeof renderMission === "function") renderMission();
  return true;
}

function tryEbbFearOnHit(c, p, mob) {
  if (!c || !p || !mob) return false;
  const hunt = c.hunt || (typeof GAMEDATA !== "undefined" && GAMEDATA.hunts && GAMEDATA.hunts[c.huntId]);
  if (!(hunt && hunt.soulWarFear) && c.huntId !== "ebb-and-flow") return false;
  if (Math.random() * 100 >= EBB_FEAR_ON_HIT_CHANCE) return false;
  return applySoulwarFear(c, p, mob, c._tickNow || Date.now());
}

function playerIsFeared(p) {
  return hasCondition(p, "feared");
}

/* Posição da criatura que aplicou Fear (para fuga Canary). */
function fearSourceEntity(c, p) {
  const co = p && p.conditions && p.conditions.feared;
  if (!co) return null;
  if (co.fromId != null && c && c.mobs) {
    const id = String(co.fromId);
    const live = c.mobs.find((m) => m && m.hp > 0 && String(m.id) === id);
    if (live && live.cx !== undefined) return live;
  }
  if (co.fromCx !== undefined && co.fromCy !== undefined)
    return { cx: co.fromCx, cy: co.fromCy };
  return null;
}

/* Rooted (Canary root.lua / Rotten Wasteland): trava o movimento por 3s. */
function applySoulwarRoot(c, p, mob, now) {
  if (!p || p.hp <= 0) return false;
  now = now || Date.now();
  const until = now + ROOT_DURATION_MS;
  if (hasCondition(p, "rooted")) {
    applyCondition(p, "rooted", 0, ROOT_DURATION_TURNS, { until: until });
    return false;
  }
  applyCondition(p, "rooted", 0, ROOT_DURATION_TURNS, { until: until });
  // Cancela passo em andamento (Canary: internalMoveCreature bloqueia).
  if (c && c.players && c.players.length) {
    for (const ent of c.players) {
      if (ent && ent.p === p) {
        ent.moving = false;
        ent.stepT = 0;
        if (typeof snapIdleToCell === "function") snapIdleToCell(ent);
      }
    }
  } else if (c && c.player && c.player.p === p) {
    c.player.moving = false;
    c.player.stepT = 0;
    if (typeof snapIdleToCell === "function") snapIdleToCell(c.player);
  } else if (c && c.player && !c.player.p) {
    c.player.moving = false;
    c.player.stepT = 0;
    if (typeof snapIdleToCell === "function") snapIdleToCell(c.player);
  }
  if (c && c.events) {
    c.events.push({
      t: "player-condition", tipo: "rooted",
      targetId: (p && p.id) || (c.player && c.player.id) || "player",
      x: c.player ? c.player.x : 0.13, y: c.player ? c.player.y : 0.6, screen: true,
      fx: "rooting-effect",
    });
  }
  if (typeof renderStatusBar === "function") {
    try { renderStatusBar(p); } catch (e) { /* UI opcional */ }
  }
  return true;
}

function playerIsRooted(p) {
  if (!hasCondition(p, "rooted")) return false;
  const co = p.conditions.rooted;
  if (co && co.until && Date.now() >= co.until) {
    clearCondition(p, "rooted");
    return false;
  }
  return true;
}

/* compatibilidade: veneno continua tendo atalho proprio */
function applyPoison(mob, dmg, turns) {
  applyCondition(mob, "poison", dmg, turns);
}

function hasCondition(alvo, tipo) {
  return !!(alvo && alvo.conditions && alvo.conditions[tipo]);
}

function clearCondition(alvo, tipo) {
  if (alvo && alvo.conditions && alvo.conditions[tipo]) {
    delete alvo.conditions[tipo];
    return true;
  }
  return false;
}

/* Templo / retorno à cidade: limpa só conditions (poison/burn/…).
 * Mantém buffs (p.buffs) e máculas Soul War (p.soulWarTaints). */
function clearPlayerCombatConditions(p) {
  if (!p) return false;
  const had = !!(p.conditions && Object.keys(p.conditions).length);
  p.conditions = {};
  return had;
}

function conditionList(alvo) {
  if (!alvo || !alvo.conditions) return [];
  return Object.keys(alvo.conditions);
}

/* Drena o HP de todas as conditions ativas nos monstros e no jogador. */
function tickConditions(c, p, dt) {
  // --- monstros
  for (const m of c.mobs) {
    if (m.hp <= 0 || !m.conditions) continue;
    if (typeof bossCanTakePlayerDamage === "function" &&
        !bossCanTakePlayerDamage(c, m)) continue;
    for (const tipo of Object.keys(m.conditions)) {
      const co = m.conditions[tipo];
      const def = CONDITIONS[tipo];
      co.acc += dt;
      while (co.acc >= CONDITION_TURN_MS && co.turns > 0 && m.hp > 0) {
        co.acc -= CONDITION_TURN_MS;
        co.turns--;
        if (def.control) continue; // Fear/Root etc. não drenam HP
        const dmg = mobAbsorbElement(m, def.el, unwelcomeAbsorbDeath(m, def.el, Math.max(1, co.dmg), c), c);
        if (dmg > 0) {
          m.hp -= dmg;
          c.stats.damage += dmg;
          c.events.push({ t: "hit", dmg: dmg, x: m.x, y: m.y, targetId:m.id,
                          screen: true, el: def.el, condition: tipo });
        }
      }
      if (co.turns <= 0) delete m.conditions[tipo];
    }
  }
  // --- jogador
  if (p.conditions) {
    for (const tipo of Object.keys(p.conditions)) {
      const co = p.conditions[tipo];
      const def = CONDITIONS[tipo];
      co.acc += dt;
      while (co.acc >= CONDITION_TURN_MS && co.turns > 0 && p.hp > 0) {
        co.acc -= CONDITION_TURN_MS;
        co.turns--;
        if (def && def.control) continue; // Fear/Root: só controla, sem DoT
        let dmg = Math.max(1, co.dmg);
        // Agony: true damage — o Magic Shield NÃO protege contra ele
        // (TibiaWiki: "can not be cured or protected against").
        if (def.el !== "agony" && typeof applyMagicShieldAbsorb === "function") {
          dmg = applyMagicShieldAbsorb(c, p, dmg, {
            el: def.el,
            x: c.player ? c.player.x : 0.13,
            y: c.player ? c.player.y : 0.6,
          });
        }
        if (dmg <= 0) continue;
        p.hp -= dmg;
        c.stats.taken += dmg;
        c.events.push({ t: "taken", dmg: dmg, el: def.el, condition: tipo,
                        targetId:(p&&p.id)||(c.player&&c.player.id)||"player",
                        x: c.player ? c.player.x : 0.13,
                        y: c.player ? c.player.y : 0.6, screen: true });
      }
      if (co.turns <= 0) delete p.conditions[tipo];
      else if (co.until && Date.now() >= co.until) delete p.conditions[tipo];
    }
    if (p.hp <= 0) playerDeath(c, p);
  }
}

/* compatibilidade com o nome antigo */
function tickPoison(c, p, dt) { tickConditions(c, p, dt); }

/* O monstro aplica a condition dele ao acertar (dados do Canary). */
function applyMonsterCondition(c, p, mob) {
  const def = mob.def || {};
  // condition do golpe corpo-a-corpo importada do Canary (ex.: veneno da
  // aranha, escorpiao, cobra) — o parser antigo perdia essa info e o bicho
  // mordia sem nunca envenenar
  if (def.meleeCond && def.meleeCond.tipo) {
    const mc = def.meleeCond;
    const tipo = mc.tipo === "poison" ? "poison"
      : mc.tipo === "fire" ? "fire"
      : mc.tipo === "energy" ? "energy"
      : mc.tipo === "bleed" ? "bleed"
      : mc.tipo === "freezing" ? "freezing"
      : null;
    if (tipo && typeof CONDITIONS !== "undefined" && CONDITIONS[tipo]) {
      const dmg = mc.dano || Math.max(1, Math.round((def.damage || 10) * 0.08));
      applyCondition(p, tipo, dmg, 4);
      c.events.push({ t: "player-condition", tipo: tipo });
      return;
    }
  }
  // veneno vem do campo `poison` importado do Canary
  if (def.poison) {
    applyCondition(p, "poison", def.poison.dmg, def.poison.turns);
    c.events.push({ t: "player-condition", tipo: "poison" });
    return;
  }
  // demais elementos tem chance de aplicar a condition correspondente
  const porElemento = { fire: "fire", energy: "energy", ice: "freezing",
                        death: "cursed" };
  const tipo = porElemento[def.element];
  if (!tipo) return;
  if (Math.random() > 0.18) return;             // 18% de chance
  const dano = Math.max(1, Math.round((def.damage || 10) * 0.08));
  applyCondition(p, tipo, dano, 4);
  c.events.push({ t: "player-condition", tipo: tipo });
}

/* Municao ativa (null quando a arma nao usa municao) */
/* Casa vizinha para onde o tiro perdido cai.
 *
 * Porte do bloco `destList` de WeaponDistance::useWeapon: o servidor
 * embaralha as 9 posicoes do 3x3 em volta do alvo e fica com a primeira que
 * tenha chao e nao seja bloqueada. Aqui devolvemos um alvo "fantasma" com
 * celula propria, que serve de centro para a area da municao.
 */
function tileVizinho(c, target) {
  if (target.cx === undefined) return target;
  const volta = [
    [-1, -1], [0, -1], [1, -1], [-1, 0], [0, 0],
    [1, 0], [-1, 1], [0, 1], [1, 1],
  ];
  // embaralha, como o std::ranges::shuffle do servidor
  for (let i = volta.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const t = volta[i]; volta[i] = volta[j]; volta[j] = t;
  }
  for (const [dx, dy] of volta) {
    const cx = target.cx + dx, cy = target.cy + dy;
    if (typeof inBounds === "function" && !inBounds(cx, cy)) continue;
    const s = (typeof cellToScreen === "function")
      ? cellToScreen(cx, cy) : { x: target.x, y: target.y };
    // objeto so de posicao: nao e criatura, so o ponto onde a flecha caiu
    return { cx: cx, cy: cy, x: s.x, y: s.y, fantasma: true };
  }
  return target;
}

function activeAmmoItem(p) {
  const wp = p.equip.weapon ? GAMEDATA.items[p.equip.weapon.item] : null;
  if (!wp || wp.t !== "distance" || wp.inf || !equippedQuiver(p)) return null;
  const a = p.equip.ammo;
  if (!a || !a.item) return null;
  const it = GAMEDATA.items[a.item];
  return it && it.s === "ammo" ? it : null;
}

/* Missile (projetil) que cada municao/elemento usa, pelos nomes do
 * CONST_ANI_* do Canary. */
const AMMO_MISSILE = {
  "arrow": "arrow", "simple-arrow": "arrow", "flash-arrow": "flash-arrow",
  "shiver-arrow": "shiver-arrow",
  // slug oficial e "flaming-arrow" mas o sprite importado ficou com o nome
  // "flamming-arrow" (2 m); mapeia pro arquivo que existe de fato.
  "flaming-arrow": "flamming-arrow", "earth-arrow": "earth-arrow",
  "envenomed-arrow": "poison-arrow", "sniper-arrow": "sniper-arrow", "tarsal-arrow": "arrow",
  "diamond-arrow": "diamond-arrow", "onyx-arrow": "onyx-arrow", "crystalline-arrow": "arrow",
  "poison-arrow": "poison-arrow", "burst-arrow": "burst-arrow",
  // flechas AoE do 15.25: nao tem sprite de projetil proprio no cliente —
  // voam como flecha comum e explodem com o areaFx do elemento
  "shatterstorm-arrow": "arrow", "firestorm-arrow": "arrow",
  "terrastorm-arrow": "arrow", "froststorm-arrow": "arrow",
  "thunderstorm-arrow": "arrow",
  "bolt": "bolt", "piercing-bolt": "piercing-bolt", "vortex-bolt": "bolt",
  "power-bolt": "power-bolt", "drill-bolt": "bolt", "prismatic-bolt": "bolt",
  "infernal-bolt": "infernal-bolt", "spectral-bolt": "spectral-bolt",
  "spear": "spear", "royal-spear": "royal-spear", "hunting-spear": "hunting-spear",
};

const ELEMENT_MISSILE = {
  fire: "fire", energy: "energy", earth: "earth", ice: "ice",
  death: "death", holy: "holy", physical: "small-stone",
};

/* items.xml shootType -> PNG em assets/missile. smallice != ice. */
const SHOOT_TO_MISSILE = {
  energy: "energy", fire: "fire", death: "death", holy: "holy",
  ice: "ice", earth: "earth", poison: "earth",
  smallice: "small-ice", smallearth: "small-earth", smallholy: "small-holy",
  energyball: "energy-ball", suddendeath: "sudden-death",
  smallstone: "small-stone",
};

function wandMissileOf(it, element) {
  if (it && it.shoot) {
    const k = String(it.shoot).toLowerCase().replace(/[-_]/g, "");
    return SHOOT_TO_MISSILE[k] || it.shoot;
  }
  const table = typeof WAND_SHOOT !== "undefined" ? WAND_SHOOT : {};
  const id = it && it.id;
  const mapped = id !== undefined && id !== null
    ? (table[id] || table[String(id)]) : null;
  if (mapped) return mapped;
  return ELEMENT_MISSILE[element || (it && it.el) || "energy"] || "energy";
}

function racePhysicalFx(race) {
  if (typeof fisicoPorRaca === "function") {
    const r = fisicoPorRaca(race);
    if (r && r.fx) return r.fx;
  }
  return "draw-blood";
}

function monkBasicHitFx(p, element) {
  const bond = typeof elementalBond === "function" ? elementalBond(p) : null;
  if (bond && bond !== "physical")
    return ((typeof ELEMENTS !== "undefined" && ELEMENTS[bond]) || {}).fx
      || "energy-damage";
  if (element && element !== "physical")
    return ((typeof ELEMENTS !== "undefined" && ELEMENTS[element]) || {}).fx
      || "whirlwind-blow-white";
  return "whirlwind-blow-white";
}

/* Escolhe o sprite de projetil de um ataque a distancia do jogador. */
function playerMissile(p, element) {
  const wp = p.equip.weapon ? GAMEDATA.items[p.equip.weapon.item] : null;
  if (wp && (wp.t === "magic" || wp.t === "wand" || wp.t === "rod"))
    return wandMissileOf(wp, element);
  if (wp && wp.inf && AMMO_MISSILE[p.equip.weapon.item])
    return AMMO_MISSILE[p.equip.weapon.item];      // spear arremessada
  const a = p.equip.ammo;
  if (a && a.item && AMMO_MISSILE[a.item]) return AMMO_MISSILE[a.item];
  return ELEMENT_MISSILE[element] || "arrow";
}

/* CONST_ANI_WEAPONTYPE (brutal_strike.lua, annihilation.lua,
 * whirlwind_throw.lua, executioners_throw.lua): o client arremessa uma
 * copia giratoria da ARMA de melee equipada — whirlwind-sword/axe/club. */
function weaponMissile(p) {
  const wp = p && p.equip && p.equip.weapon
    ? GAMEDATA.items[p.equip.weapon.item] : null;
  const cat = wp && wp.cat;
  if (cat === "axe" || cat === "club" || cat === "sword")
    return "whirlwind-" + cat;
  return "whirlwind-sword";        // punho/desarmado: espada generica
}

/* Projetil de um monstro que ataca a distancia. Arqueiros atiram flecha,
 * casters cospem o elemento e o resto arremessa pedra. */
function monsterMissile(mob) {
  const def = mob.def || {};
  // 1) O servidor declara o arremessavel de cada habilidade no shootEffect
  //    (CONST_ANI_*) do .lua, e o importador guardou em skills[].miss. ESSA
  //    e a sprite certa: o behemoth atira large-rock, nao a pedrinha
  //    generica. Vale a habilidade a distancia de MAIOR dano — o arremesso
  //    "basico" do bicho (o boulder throw do behemoth, nao um buff).
  let base = null;
  for (const sk of def.skills || []) {
    if (!sk.miss || (sk.range || 1) <= 1) continue;
    if (!base || (sk.max || 0) > (base.max || 0)) base = sk;
  }
  /* `miss` pode vir com nome de elemento ("physical") em vez de sprite —
   * resolve via ELEMENT_MISSILE antes de virar nome de arquivo. */
  if (base) return ELEMENT_MISSILE[base.miss] || base.miss;
  // 2) Monstro sem habilidades importadas: heuristicas antigas.
  if (!def.ranged) return null;
  const slug = mob.slug || "";
  if (/archer|scout|spearman|hunter/.test(slug))
    return slug.indexOf("spearman") !== -1 ? "spear" : "arrow";
  if (/goblin/.test(slug)) return "small-stone";
  return ELEMENT_MISSILE[def.element] || "small-stone";
}

/* Aplica a resistencia elemental do monstro (dados do Canary).
 * percent > 0 = toma MENOS dano; negativo = fraqueza. 100 = imune.
 *
 * 15.25: Expose Weakness (crippling stance do Sorcerer) concede 8% de
 * elemental pierce contra o alvo marcado — "atacantes recebem 8%
 * elemental pierce contra o alvo". Implementado como -8 pontos na
 * resistencia do monstro enquanto a marca durar (so dano elemental —
 * fisico nao e elemento). */
/* Life/mana leech de Augments (TibiaWiki/Augments): aplica o leech extra
 * da spell sobre o dano causado, curando/recarregando o personagem. */
function augmentApplyLeech(c, p, aug, dano) {
  if (!aug || !p) return;
  const max = typeof maxStats === "function" ? maxStats(p) : null;
  if (aug.lifeLeech > 0) {
    const cura = Math.max(1, Math.floor(dano * aug.lifeLeech / 100));
    if (max) p.hp = Math.min(max.hp, p.hp + cura);
    else p.hp = (p.hp || 0) + cura;
    if (c) c.stats.healed = (c.stats.healed || 0) + cura;
  }
  if (aug.manaLeech > 0) {
    const mana = Math.max(1, Math.floor(dano * aug.manaLeech / 100));
    if (max) p.mp = Math.min(max.mp, p.mp + mana);
    else p.mp = (p.mp || 0) + mana;
  }
}




/* ====================================================== Mitigation
 * TibiaWiki/Mitigation: propriedade defensiva que reduz TODOS os tipos de
 * dano comuns (Physical, Earth, Ice, Fire, Energy, Holy e Death) por uma
 * porcentagem. Agony (true damage) e DOT de condições NÃO são reduzidos.
 * Os valores das criaturas vêm do Bestiary (campo `mitigation` do Canary,
 * em %: ~0.01 a ~5.4 no jogo; ver List_of_Creatures_by_Mitigation_Value).
 */

/* % de mitigation da criatura (0 se não tiver). */
function monsterMitigationPct(mob) {
  const mit = mob && mob.def ? mob.def.mitigation : 0;
  return (mit && mit > 0) ? mit : 0;
}

/* Aplica a mitigation da criatura a um golpe (todos os tipos comuns;
 * agony e dano no tempo não passam por aqui). */
function applyMonsterMitigation(mob, element, dano) {
  const mit = monsterMitigationPct(mob);
  if (!mit || element === "agony") return dano;
  return Math.max(1, Math.floor(dano * (1 - mit / 100)));
}

/* Mitigation do JOGADOR (TibiaWiki/Mitigation): calculada de
 *   - a skill de Shielding;
 *   - a Defense do escudo/spellbook (ou da ARMA quando two-handed ou
 *     one-handed sem escudo — com penalidade para two-handed);
 * Fórmula aproximada (o client não divulga a exata): shielding*0.04 +
 * def*0.2, teto 25%. Reduz todos os tipos comuns no dano recebido. */
function playerMitigationPct(p) {
  const e = p.equip || {};
  const shield = e.shield ? GAMEDATA.items[e.shield.item] : null;
  const weapon = e.weapon ? GAMEDATA.items[e.weapon.item] : null;
  const temEscudo = !!(shield && (shield.t === "shield" || shield.t === "spellbook"));
  const duasMaos = !!(weapon && weapon.th);
  let defEquip = 0;
  if (temEscudo) {
    defEquip = shield.def || 0;
  } else if (weapon) {
    // arma cobre a defesa quando não há escudo — two-handed vale menos
    defEquip = (weapon.def || 0) * (duasMaos ? 0.6 : 1);
  }
  // Weapon Proficiency: perk Defence/Weapon Shield Mod soma na defesa do
  // equipamento que alimenta a mitigation.
  if (typeof proficiencyTotals === "function") {
    const pr = proficiencyTotals(p);
    defEquip += (pr.defense || 0) + (pr.weaponDef || 0);
  }
  // shielding: usa playerDefense quando o personagem está completo (tem
  // skills); senão cai no valor cru da skill para players parciais.
  let sh = 0;
  if (p && p.skills && typeof effSkill === "function") {
    sh = effSkill(p, "shield") || 0;
  } else if (p && p.skills) {
    sh = p.skills.shield || 0;
  }
  // Wheel of Destiny: mitigacao extra dos nos (0.03 por ponto, em %)
  let wheelMit = 0;
  if (typeof wheelTotals === "function" && p.wheel) {
    const wt = wheelTotals(p);
    wheelMit = wt.mitigation * 100 + (wt.gemMitigation || 0);
  }
  return Math.min(50, Math.max(0, sh * 0.04 + defEquip * 0.2 + wheelMit));
}

/* Aplica a mitigation do jogador ao dano recebido (tipos comuns apenas). */
function applyPlayerMitigation(p, element, dano) {
  if (element === "agony") return dano;
  const mit = (typeof playerMitigationPct === "function") ? playerMitigationPct(p) : 0;
  if (mit <= 0) return dano;
  return Math.max(1, Math.floor(dano * (1 - mit / 100)));
}

/* Resistência por ELEMENTO do jogador (TibiaWiki: Anéis / Amuletos e
 * Colares). Soma o `res[element]` de TODOS os equipamentos (anel, amuleto,
 * armadura, escudo etc.). Proteção positiva reduz o dano; negativa (fraqueza,
 * ex.: terra amulet -10% fogo) aumenta. */
function playerResistPct(p, element) {
  if (!p || !element) return 0;
  let total = 0;
  if (p.equip && typeof GAMEDATA !== "undefined") {
    for (const s in p.equip) {
      const e = p.equip[s];
      if (!e || !e.item) continue;
      const it = GAMEDATA.items[e.item];
      if (!it || !it.res) continue;
      total += Number(it.res[element]) || 0;
    }
  }
  if (typeof wheelTotals === "function" && p.wheel) {
    const r = wheelTotals(p).resist || {};
    total += Number(r[element]) || 0;
  }
  return total;
}

/* Aplica a resistência por elemento do jogador ao dano recebido.
 * CARGAS POR GOLPE: itens com chargeMode "hits" (o might ring de 20 cargas)
 * gastam 1 carga a cada golpe recebido. A carga é descontada DEPOIS da
 * redução — o último golpe (20º) ainda é absorvido e só então o anel
 * quebra, como no Tibia. */
function applyPlayerResist(p, element, dano) {
  if (element === "agony") return dano;   // true damage: nunca reduz
  const pc = (typeof playerResistPct === "function") ? playerResistPct(p, element) : 0;
  const reduzido = pc ? Math.max(1, Math.floor(dano * (1 - pc / 100))) : dano;
  if (dano > 0 && p && p.equip && typeof consumeAccessoryHitCharge === "function") {
    try { consumeAccessoryHitCharge(p); } catch (e) { /* não bloqueia o dano */ }
  }
  return reduzido;
}

/* ====================================================== Elemental Pierce
 * TibiaWiki/Elemental_Pierce (Winter Update 2025): aumenta a sensibilidade
 * do inimigo por uma porcentagem. Regras:
 *   - o aumento é METADE acima de sensibilidade 100% (arredondado p/ cima);
 *   - sensibilidade 0% nunca aumenta;
 *   - no máximo, DOBRA a sensibilidade;
 *   - não afeta dano de Charms.
 * "Sensibilidade" = resistência NEGATIVA do alvo (pc < 0).
 */

/* Soma o Elemental Pierce dos itens equipados para um elemento (%). */
function playerPiercePct(p, element) {
  if (!p || !p.equip || typeof GAMEDATA === "undefined") return 0;
  let total = 0;
  for (const slot in p.equip) {
    const e = p.equip[slot];
    if (!e || !e.item) continue;
    const it = GAMEDATA.items[e.item];
    if (!it || !it.pierce) continue;
    total += Number(it.pierce[element]) || 0;
  }
  // Weapon Proficiency: perk Elemental Pierce da arma empunhada
  if (typeof proficiencyTotals === "function") {
    total += proficiencyTotals(p).pierce[element] || 0;
  }
  return total;
}

/* Aplica o pierce a um valor de RESISTÊNCIA (pc). Retorna a nova resist. */
function applyPierceToResist(pc, piercePct) {
  if (!piercePct || piercePct <= 0) return pc;
  const sens = -(pc || 0);
  // sensibilidade 0% (ou resistência >= 0) nunca aumenta
  if (sens <= 0) return pc;
  let novo;
  if (sens > 100) {
    novo = sens + Math.ceil(piercePct / 2);
  } else {
    const extra = sens + piercePct;
    novo = extra > 100 ? 100 + Math.ceil((extra - 100) / 2) : extra;
  }
  novo = Math.min(novo, 2 * sens);   // no máximo dobra
  return -novo;
}

/* The Unwelcome (Feast of Souls): imune a dano de death — o golpe zera e o
 * boss CURA 200% do dano de death que sofreria (pré-resistência). Espelho
 * do servidor em authoritative_engine.js (applyOutgoingDamage). */
function unwelcomeAbsorbDeath(mob, element, dmg, c) {
  if (!mob || !(dmg > 0) || element !== "death") return dmg;
  if (!(mob.def && mob.def.deathAbsorbs)) return dmg;
  const cap = Number(mob.def.hp || mob.maxHp) || 0;
  const heal = cap > 0 ? Math.min(dmg * 2, Math.max(0, cap - mob.hp)) : dmg * 2;
  mob.hp += heal;
  if (c && c.events) {
    c.events.push({ t: "mobheal", x: mob.x, y: mob.y, targetId: mob.id,
                    heal, screen: true, absorb: 1 });
  }
  return 0;
}

/* Absorção por elemento (def.absorbs = {elemento: %}): o monstro CURA o
 * percentual do dano que sofreria e o golpe não entra. Canary: Leiden cura
 * com qualquer dano elemental (death/holy/ice/fire/energy/earth -100%).
 * Espelho do servidor em authoritative_engine.js (applyOutgoingDamage). */
function mobAbsorbElement(mob, element, dmg, c) {
  if (!mob || !(dmg > 0) || !element) return dmg;
  if (!(mob.def && mob.def.absorbs)) return dmg;
  const pct = Number(mob.def.absorbs[element]) || 0;
  if (pct <= 0) return dmg;
  const cap = Number(mob.maxHp || (mob.def && mob.def.hp)) || 0;
  const heal = cap > 0 ? Math.min(Math.floor(dmg * pct / 100), Math.max(0, cap - mob.hp))
                       : Math.floor(dmg * pct / 100);
  if (heal > 0) {
    mob.hp += heal;
    if (c && c.events) {
      c.events.push({ t: "mobheal", x: mob.x, y: mob.y, targetId: mob.id,
                      heal, screen: true, absorb: 1 });
    }
  }
  return 0;
}

function applyResist(mob, element, dano, piercePct) {
  // Agony é "true damage": não pode ser mitigado nem reduzido por
  // resistência (TibiaWiki: "Can not be mitigated or reduced").
  if (element === "agony") return Math.max(1, Math.floor(dano));
  const def = mob && mob.def;
  const r = def && def.resist;
  if (!r || !element) return dano;
  // Imunidade declarada no array `imune` (ex.: "physical", "fire") zera o
  // golpe, como os mobs imunes a físico do client (Ghost, Pirate Ghost,
  // Spectre, Phantasm, Dipthrah...).
  if (Array.isArray(def.imune) && def.imune.indexOf(element) !== -1) return 0;
  let pc = r[element];
  if (!pc && element !== "physical" &&
      !(mob.exposeUntil && mob.exposeUntil > Date.now())) return dano;
  if (element !== "physical" && mob.exposeUntil && mob.exposeUntil > Date.now())
    pc = (pc || 0) - 8;
  // Elemental Pierce (TibiaWiki): aumenta a sensibilidade (resist negativa)
  // do alvo antes do cálculo — mesmas regras do Expose Weakness.
  if (piercePct && piercePct > 0) pc = applyPierceToResist(pc, piercePct);
  if (!pc) return dano;
  const escala = Math.max(0, 1 - pc / 100);
  return Math.max(pc >= 100 ? 0 : 1, Math.floor(dano * escala));
}

/* Multiplicador de dano SOFRIDO do mob (def.damageTakenMul) — usado pelos
 * avatares do Adventurer Group (sofrem menos dano). Espelho do servidor. */
function mobTakenMul(mob, dmg) {
  if (mob && mob.eldritchImmune) return 0;
  const mul = mob && mob.def && Number(mob.def.damageTakenMul);
  if (mul === 0) return 0; // Bonelord Totem: oficial 0% em tudo (invulnerável)
  return (mul > 0 && mul !== 1) ? Math.max(1, Math.floor(dmg * mul)) : dmg;
}

/* Bonus de dano dos charms da Cyclopedia, por elemento.
 * Aplicado ANTES da resistencia, como no servidor: o charm aumenta o golpe
 * e o monstro resiste ao total. */
function applyCharmDamage(p, element, dano) {
  /* Canary: charms ofensivos são proc por raça assignada, não % passivo. */
  return dano;
}

/* Executa um ataque do jogador no alvo */
function playerAttack(c, p, target) {
  // RP dual-weapon: a regra do Helper decide bow/crossbow pelo nº de alvos.
  if (typeof paladinAutoWeapon === "function") paladinAutoWeapon(c, p);
  const d = playerDamage(p);
  const isMagic = d.type === "magic";
  const isDist = d.type === "distance";
  const pos = c.player || { x: 0.18, y: 0.62 };
  // Alcance em SQM (Chebyshev), nao em fracao de tela. Antes "1 SQM" valia
  // distancias diferentes no eixo X e no Y, porque a grade e 21x13.
  if (typeof sqmDistance === "function" && c.player && c.player.cx !== undefined
      && target.cx !== undefined
      ? sqmDistance(c.player, target) > playerRangeSQM(p)
      : pointDistance(pos, target) > playerAttackRange(p)) {
    // (o antigo evento "range" mostrava "fora de alcance" na tela — foi
    // removido; a falha fica silenciosa no log de quem chamou)
    return false;
  }
  // Boss com gate/mecânica pode rejeitar todo dano sem consumir munição.
  if (typeof bossCanTakePlayerDamage === "function" &&
      !bossCanTakePlayerDamage(c, target)) return 0;
  if (typeof soulwarTaintSpawnNearPlayer === "function")
    soulwarTaintSpawnNearPlayer(c, p, Date.now());

  // Mirror Image revela a Apparition correspondente à vocação que iniciou o ataque.
  if (target && target.slug === "mirror-image" && typeof soulwarMirrorTransform === "function") soulwarMirrorTransform(c, target, p);

  // Distância usa cargas de ammo. Se acabou, compra 1 carga no uso;
  // se não houver gold, o ataque não sai.
  if (isDist && !consumeAmmoCharge(c, p)) {
    c.events.push({ t: "miss", x: target.x, y: target.y, reason: "ammo", fx: "poff" });
    return 0;
  }

  const ammo = isDist ? activeAmmoItem(p) : null;

  // Perfect Shot (TibiaWiki/Perfect_Shot): quando o alvo esta EXATAMENTE na
  // distancia que o equipamento configura, o golpe ganha dano fixo e nao
  // pode errar. Fonte: quivers (paladinos, ex.: eldritch +20 @4) e wands
  // (sorcerers, ex.: eldritch wand +65 @4). Fora dessa distancia exata nao
  // ha bonus nenhum. So vale para o ALVO PRINCIPAL (area/cleave nao somam).
  let perfeito = 0;
  if ((isDist || isMagic) && c.player) {
    const eq = isDist ? equippedQuiver(p) : null;
    const q = eq ? GAMEDATA.items[eq.item] : null;
    const arma = p.equip && p.equip.weapon ? GAMEDATA.items[p.equip.weapon.item] : null;
    const src = (q && q.shotDmg) ? q : ((arma && arma.shotDmg) ? arma : null);
    if (src && src.shotDmg) {
      // distancia real em SQM (Chebyshev). Antes era uma divisao por 0.085
      // que so acertava no eixo X: a grade e 21x13, entao o mesmo valor de
      // tela valia SQMs diferentes na horizontal e na vertical.
      const sqm = (typeof sqmDistance === "function" && c.player.cx !== undefined
                   && target.cx !== undefined)
        ? sqmDistance(c.player, target)
        : Math.round(pointDistance(c.player, target) / 0.085);
      if (sqm === src.shotRange) perfeito = src.shotDmg;
    }
    // Proficiency: perk Perfect Shot da arma (dano fixo na distância exata)
    if (!perfeito && typeof proficiencyTotals === "function") {
      const sqm = (typeof sqmDistance === "function" && c.player.cx !== undefined
                   && target.cx !== undefined)
        ? sqmDistance(c.player, target)
        : Math.round(pointDistance(c.player, target) / 0.085);
      const prf = proficiencyTotals(p).perfectShot;
      for (const ps of prf) if (sqm === ps.range) perfeito = ps.dmg;
    }
  }

  // Rolagem de acerto da distancia, com a tabela real do weapons.cpp: a
  // chance depende da DISTANCIA e do maxHitChance da municao, e nao de uma
  // curva unica de skill como antes.
  //
  // O que muda de comportamento: errar NAO cancela o disparo. No servidor o
  // tiro que erra e resolvido numa casa vizinha ao alvo (o bloco `destList`
  // de useWeapon). Para municao com area isso e o que garante que a
  // explosao aconteca de qualquer jeito, so que centrada no lugar errado —
  // era esta a queixa de a diamond arrow nao causar o dano em area.
  let alvoTiro = target;         // onde a flecha realmente cai
  let errou = false;
  // maxHitChance 100 e o "nunca erra" do servidor: burst, diamond, sniper e
  // spectral entram aqui e pulam a rolagem inteira.
  const nuncaErra = !!(ammo && ammo.noMiss);
  if (isDist && !perfeito && !nuncaErra) {
    const maxHit = (ammo && ammo.hit) ? ammo.hit : 90;
    // A tabela do weapons.cpp e indexada por SQM inteiro. O sqmDist cai num
    // valor fracionario quando a criatura nao tem celula (cena de treino e
    // testes antigos, que so usam coordenada de tela); arredondar para cima
    // com minimo 1 mantem esse caminho valendo em vez de virar distancia 0.
    const sqm = Math.max(1, Math.ceil(sqmDist(c.player || pos, target)));
    let chance = (typeof hitChanceDistance === "function")
      ? hitChanceDistance(effSkill(p, "dist"), sqm, maxHit)
      : 90;
    // Proficiency: perk ranged hit chance soma à chance de acerto
    if (typeof proficiencyTotals === "function") {
      chance += proficiencyTotals(p).hitChance || 0;
    }
    if (chance < Math.floor(Math.random() * 100) + 1) {
      errou = true;
      // desvia para uma casa vizinha, como o destList do servidor
      alvoTiro = tileVizinho(c, target);
    }
  }

  // Sem area o tiro perdido simplesmente nao acerta ninguem. Com area, o
  // disparo continua e explode na casa desviada.
  if (errou && !(ammo && (ammo.areaMatrix || ammo.area))) {
    c.events.push({ t: "miss", x: target.x, y: target.y, fx: "poff" });
    addSkillTries(p, "dist", combatSkillGain(c, 1));
    return 0;
  }

  const element = ammo && ammo.el ? ammo.el : d.element;
  // Weapon Proficiency: totais dos perks ativos da arma empunhada.
  const prof = (typeof proficiencyTotals === "function") ? proficiencyTotals(p) : null;
  const rollDamage = (alvoPrincipal) => {
    let v = d.min + Math.random() * (d.max - d.min);
    // Agony é true damage: a Armor do alvo não reduz (TibiaWiki).
    if (!isMagic && element !== "agony") {
      // Proficiency: armor penetration ignora X% da armor do alvo
      const armor = (prof && prof.armorPen > 0)
        ? target.def.armor * (1 - Math.min(1, prof.armorPen)) : target.def.armor;
      // Mitigation dos MONSTROS foi aumentada no 15.25 ("Mitigation foi
      // ajustada... Mitigation dos monstros foi aumentada"): o redutor de
      // armadura sobe de 30-70% para 45-95% e o teto de 55% para 62%.
      const red = Math.min(v * 0.62,
                           armor * (0.45 + Math.random() * 0.5));
      v -= red;
    }
    // charm da Cyclopedia aumenta o golpe antes da resistencia — mas desde
    // o 15.25 os auto attacks so ativam charms no ALVO PRINCIPAL, entao o
    // bonus nao vale para cleave nem para a area da municao.
    v = Math.max(1, Math.floor(v));
    if (alvoPrincipal) v = applyCharmDamage(p, element, v);
    v = applyResist(target, element, Math.max(1, v), playerPiercePct(p, element));
    // Mitigation do monstro reduz TODOS os tipos comuns (TibiaWiki).
    // O perfect shot é somado FORA deste roll — por isso ele bypassa a
    // mitigation (regra oficial).
    return applyMonsterMitigation(target, element, v);
  };

  let raw = rollDamage(true);
  // dano extra do perfect shot, somado depois da resistencia
  if (perfeito) raw += perfeito;

  // ---- multiplicadores de stance/haste do 15.25: Protector (-15% dano
  // causado) e a nova Swift Foot, que agora permite atacar mas reduz 30%
  if (raw > 0) {
    if (typeof stanceTotals === "function") {
      const dst = stanceTotals(p).dmgDealt;
      if (dst !== 1) raw = Math.max(1, Math.floor(raw * dst));
    }
    if (typeof swiftFootMul === "function") {
      const swf = swiftFootMul(p);
      if (swf !== 1) raw = Math.max(1, Math.floor(raw * swf));
    }
  }

  // ---- Monk: o mantra vira dano no golpe de punho (perk Ascetic /
  // santuarios da quest). So no auto-ataque corpo a corpo, como no
  // combat.cpp: o servidor testa damage.origin == ORIGIN_FIST.
  if (!isDist && !isMagic && typeof mantraAtaqueBonus === "function") {
    const extra = mantraAtaqueBonus(p, c);
    if (extra > 0) raw += extra;
  }

  // ---- bonus do Bosstiary: o nivel da dano extra contra bosses. E o que o
  // sistema faz no jogo original — subir o nivel precisa valer alguma coisa.
  if (target.def && target.def.boss &&
      typeof bosstiaryDamageBonus === "function") {
    const mul = bosstiaryDamageBonus(p);
    if (mul !== 1) raw = Math.max(1, Math.floor(raw * mul));
  }
  // ---- Weapon Proficiency: multiplicadores condicionais do golpe
  //   alpha  : +X% contra alvos com >= 95% HP
  //   omega  : +X% contra alvos com <= 30% HP
  //   bossDmg: +X% contra bosses E influenced/fiendish (Sinister Embraced)
  //   bestiary: +X% contra a classe de bestiario especifica
  if (prof && raw > 0) {
    const maxHpT = target.maxHp || (target.def && target.def.hp) || 0;
    const hpT = target.hp != null ? target.hp : maxHpT;
    if (prof.alpha > 0 && maxHpT > 0 && hpT >= maxHpT * 0.95) {
      raw = Math.max(1, Math.floor(raw * (1 + prof.alpha)));
    }
    if (prof.omega > 0 && maxHpT > 0 && hpT <= maxHpT * 0.30) {
      raw = Math.max(1, Math.floor(raw * (1 + prof.omega)));
    }
    if (prof.bossDmg > 0 &&
        ((target.def && target.def.boss) || target.influenced || target.fiendish)) {
      raw = Math.max(1, Math.floor(raw * (1 + prof.bossDmg / 100)));
    }
    const classe = target.def && target.def.best && target.def.best.classe;
    if (classe && prof.bestiary[classe]) {
      raw = Math.max(1, Math.floor(raw * (1 + prof.bestiary[classe] / 100)));
    }
  }
  if (typeof spiteIncomingDamageMultiplier === "function") {
    const spiteMul = spiteIncomingDamageMultiplier(c, target);
    if (spiteMul !== 1 && raw > 0) raw = Math.max(1, Math.floor(raw * spiteMul));
  }

  // ---- buffs de vocacao (Virtudes, Protector)
  const bf = typeof buffTotals === "function" ? buffTotals(p) : null;
  if (bf) {
    if (bf.dmgDealt !== 1) raw = Math.max(1, Math.floor(raw * bf.dmgDealt));
    if (bf.lifeOnHit) {
      const mx = maxStats(p);
      p.hp = Math.min(mx.hp, p.hp + Math.max(1, Math.floor(raw * bf.lifeOnHit)));
    }
    if (bf.manaOnHit) {
      const mx = maxStats(p);
      p.mp = Math.min(mx.mp, p.mp + Math.max(1, Math.floor(raw * bf.manaOnHit)));
    }
  }

  // ---- charms defensivos/utilitarios da Cyclopedia (só contra a raça associada)
  const ch = typeof charmTotals === "function" ? charmTotals(p, target && target.slug) : null;
  if (ch && ch.vampirismo) {
    const mx = maxStats(p);
    const h = Math.min(mx.hp - p.hp, Math.max(1, Math.floor(raw * ch.vampirismo / 100)));
    if (h > 0) {
      p.hp += h;
      c.events.push({ t: "charm", id: "vampiric", heal: h, slug: (target && target.slug) || null,
                      whoId: String(p.id || ""), x: pos.x, y: pos.y });
    }
  }
  if (ch && ch.manaLeech) {
    const mx = maxStats(p);
    const h = Math.min(mx.mp - p.mp, Math.max(1, Math.floor(raw * ch.manaLeech / 100)));
    if (h > 0) {
      p.mp += h;
      c.events.push({ t: "charm", id: "voidcall", mana: h, slug: (target && target.slug) || null,
                      whoId: String(p.id || ""), x: pos.x, y: pos.y });
    }
  }

  // ---- imbuements do 15.x (usado abaixo: leech, elemental, strike)
  const imb = typeof imbTotals === "function" ? imbTotals(p) : null;

  // ---- crítico do golpe (Summer Update 2025): 5% intrínseco + Strike
  // imbuement, com 10% de dano extra intrínseco. O roll é o MESMO do
  // Critical Heal (funções playerCritChancePct/playerCritExtraPct).
  let critou = false;
  let fatalou = false;
  let extraPct = 0;
  const critRoll = typeof rollPlayerCrit === "function" ? rollPlayerCrit(p, "auto") : { crit: false, extraPct: 0 };
  if (critRoll.crit) {
    extraPct += critRoll.extraPct;
    critou = true;
  }

  // Exaltation Forge oficial: Onslaught soma +60% ao bônus do golpe.
  const forgeOnslaught = (typeof forgeTryOnslaught === "function") ? forgeTryOnslaught(p) : null;
  if (forgeOnslaught) {
    extraPct += (forgeOnslaught.bonusPct || 60);
    fatalou = true;
    c.events.push({ t: "forge", nome: "onslaught", whoId: String(p.id || "") });
  }

  // Transcendence (avatar): todos os ataques viram críticos com +15% extra.
  const transcendencePct = (typeof forgeTranscendenceDamagePct === "function")
    ? forgeTranscendenceDamagePct(p, Date.now()) : 0;
  if (transcendencePct > 0) {
    extraPct += transcendencePct;
    critou = true;
  }

  if (extraPct > 0) raw = Math.max(1, Math.floor(raw * (1 + extraPct / 100)));
  // Wheel of Destiny: bonus de dano % (revelation dos estagios)
  if (typeof wheelDamageMul === "function" && p.wheel) {
    raw = Math.max(1, Math.floor(raw * wheelDamageMul(p)));
  }

  if (imb) {
    if (imb.lifeLeech) {
      const max = maxStats(p);
      const cura = Math.max(1, Math.floor(raw * imb.lifeLeech / 100));
      p.hp = Math.min(max.hp, p.hp + cura);
    }
    if (imb.manaLeech) {
      const max = maxStats(p);
      const mana = Math.max(1, Math.floor(raw * imb.manaLeech / 100));
      p.mp = Math.min(max.mp, p.mp + mana);
    }
  }
  // Leech FIXO dos itens equipados (TibiaWiki/Siphoning e /Draining):
  // as armas Siphoning Inferniarch concedem 10% de Mana Leech permanente e
  // as Draining Inferniarch concedem 29% de Life Leech permanente (atributo
  // do Doomforge, sem imbuement). Somado ao leech dos imbuements.
  if (typeof equipmentLeechTotals === "function") {
    const eqLeech = equipmentLeechTotals(p);
    if (eqLeech.lifeLeech) {
      const max = maxStats(p);
      const cura = Math.max(1, Math.floor(raw * eqLeech.lifeLeech / 100));
      p.hp = Math.min(max.hp, p.hp + cura);
    }
    if (eqLeech.manaLeech) {
      const max = maxStats(p);
      const mana = Math.max(1, Math.floor(raw * eqLeech.manaLeech / 100));
      p.mp = Math.min(max.mp, p.mp + mana);
    }
  }
  // Wheel of Destiny: life/mana leech dos nos da wheel
  if (typeof wheelLeechTotals === "function" && p.wheel) {
    const wl = wheelLeechTotals(p);
    if (wl.lifeLeech) {
      const max = maxStats(p);
      const cura = Math.max(1, Math.floor(raw * wl.lifeLeech / 100));
      p.hp = Math.min(max.hp, p.hp + cura);
    }
    if (wl.manaLeech) {
      const max = maxStats(p);
      const mana = Math.max(1, Math.floor(raw * wl.manaLeech / 100));
      p.mp = Math.min(max.mp, p.mp + mana);
    }
  }
  // Weapon Proficiency: skill% como dano flat, leech e ganhos por hit.
  // Mesma mecanica do servidor: bonus = skillLevel * percentual.
  if (prof) {
    for (const sk in prof.skillPctAuto) {
      const lvl = (sk === "magic")
        ? ((typeof effMagic === "function") ? effMagic(p) : (p.ml || 0))
        : ((typeof effSkill === "function") ? effSkill(p, sk)
           : (p.skills ? p.skills[sk] || 0 : 0));
      raw += Math.ceil(lvl * prof.skillPctAuto[sk]);
    }
    if (prof.lifeLeech || prof.manaLeech || prof.lifeOnHit || prof.manaOnHit) {
      const max = maxStats(p);
      if (prof.lifeLeech) {
        p.hp = Math.min(max.hp, p.hp + Math.max(1, Math.floor(raw * prof.lifeLeech / 100)));
      }
      if (prof.manaLeech) {
        p.mp = Math.min(max.mp, p.mp + Math.max(1, Math.floor(raw * prof.manaLeech / 100)));
      }
      if (prof.lifeOnHit) p.hp = Math.min(max.hp, p.hp + prof.lifeOnHit);
      if (prof.manaOnHit) p.mp = Math.min(max.mp, p.mp + prof.manaOnHit);
    }
    // Homing Missile (perk 32): chance de míssil elemental =
    // multiplicador * level do jogador, como no player.cpp.
    for (const pr of prof.procs) {
      if (pr.prob > 0 && pr.mult > 0 && Math.random() < pr.prob) {
        const mDmg = Math.max(1, Math.floor(pr.mult * (p.level || 1)));
        const mFinal = Math.max(1, applyMonsterMitigation(target, pr.el,
          applyResist(target, pr.el, mDmg, playerPiercePct(p, pr.el))));
        target.hp -= mobTakenMul(target, mFinal);
        c.stats.damage += mFinal;
        c.events.push({ t: "hit", dmg: mFinal, x: target.x, y: target.y,
                        targetId: target.id, el: pr.el, fx: pr.el });
      }
    }
  }

  // Imbuement de dano elemental (Scorch/Venom/Frost/Electrify/Reap):
  // converte X% do golpe FISICO no elemento escolhido. Vale para melee e
  // distance (como o secondary damage das armas — mesma mecanica), nao
  // vale para magias e nao se acumula com arma elemental (essa ja reparte).
  let imbEl = null, imbProp = 1;
  if (imb && imb.elemental && imb.elementalType &&
      !d.elemento2 && element === "physical" && !errou && !isMagic) {
    imbEl = imb.elementalType;
    imbProp = 1 - Math.min(100, imb.elemental) / 100;
  }

  // Tiro perdido nao acerta o alvo: o dano direto e descartado e so a area
  // (resolvida mais abaixo, na casa desviada) continua valendo. Sem isto o
  // "erro" ainda causaria dano cheio no alvo e nao seria erro nenhum.
  if (errou) raw = 0;

  if (c.player) c.player.attackAnim = 180;
  if (typeof forgeRegisterOffensiveAction === "function") {
    forgeRegisterOffensiveAction(p, Date.now());
    if (typeof forgeTryTranscendence === "function") {
      const tr = forgeTryTranscendence(p, Date.now());
      if (tr) c.events.push({ t: "buff", nome: "Transcendence", whoId: String(p.id || "") });
    }
  }
  if (raw > 0) {
    // Arma elemental: o golpe se divide em dois tipos de dano, como o
    // Weapon::getCombatDamage do servidor faz com primary/secondary. Uma
    // naga sword (atk 8, elDmg 44) entrega ~15% fisico e ~85% gelo do MESMO
    // valor rolado — nao dois golpes somados. Cada parte sofre a resistencia
    // do seu proprio elemento e aparece como um numero separado na tela.
    const convEl = d.elemento2 ? d.elemento2 : imbEl;
    const convProp = (d.elemento2 && d.propFisica !== undefined)
      ? d.propFisica : imbProp;
    const parte2 = (convEl && !errou) ? convEl : null;
    if (parte2) {
      const fisBruto = Math.max(1, Math.round(raw * convProp));
      const elemBruto = Math.max(1, raw - fisBruto);
      // a resistencia ja foi aplicada com o elemento fisico no rollDamage,
      // entao aqui so a parte elemental precisa ser reavaliada
      const elemFinal = mobAbsorbElement(target, parte2, unwelcomeAbsorbDeath(target, parte2, Math.max(1,
        applyResist(target, parte2, applyCharmDamage(p, parte2, elemBruto),
                         playerPiercePct(p, parte2))), c), c);
      target.hp -= mobTakenMul(target, fisBruto + elemFinal);
      c.stats.damage += fisBruto + elemFinal;
      // dano fisico: efeito da raca (sangue / hit-area / veneno), nao slash cinza
      c.events.push({ t: "hit", dmg: fisBruto, x: target.x, y: target.y, targetId:target.id,
                      sx: pos.x, sy: pos.y, screen: true,
                      projectile: false, el: "physical", crit: critou, fatal: fatalou,
                      race: target.def && target.def.race,
                      fx: racePhysicalFx(target.def && target.def.race) });
      // dano elemental: cor e animacao do elemento (gelo = azul + ice-attack)
      c.events.push({ t: "hit", dmg: elemFinal, x: target.x, y: target.y, targetId:target.id,
                      sx: pos.x, sy: pos.y, screen: true,
                      projectile: false, el: parte2, dual: 1,
                      fx: (ELEMENTS[parte2] || ELEMENTS.physical).fx });
    } else {
      const effRaw = unwelcomeAbsorbDeath(target, element, raw, c);
      target.hp -= mobTakenMul(target, effRaw);
      c.stats.damage += effRaw;
      const race = target.def && target.def.race;
      const hitFx = ammo && ammo.areaFx
        ? ammo.areaFx
        : (isMagic
          ? ((ELEMENTS[element] || ELEMENTS.physical).fx)
          : (!isDist && p.voc === "monk"
            ? monkBasicHitFx(p, element)
            : (element === "physical"
              ? racePhysicalFx(race)
              : ((ELEMENTS[element] || ELEMENTS.physical).fx))));
      c.events.push({ t: "hit", dmg: effRaw, x: target.x, y: target.y, targetId:target.id,
                      sx: pos.x, sy: pos.y, screen: true,
                      projectile: isDist || isMagic, el: element, crit: critou, fatal: fatalou,
                      race: race, fx: hitFx,
                      missile: (isDist || isMagic) ? playerMissile(p, element) : null });
    }
    // Charms ofensivos (Canary): procs elementais só no ALVO PRINCIPAL —
    // cleave/area não disparam (mesmo gate do afterPlayerHit do servidor).
    if (target.slug && typeof charmOffensiveProc === "function") {
      const procs = charmOffensiveProc(p, target.slug,
        Math.max(1, Number(target.maxHp) || Number(target.def && target.def.hp) || 1),
        p.level || 1);
      for (const pr of (procs || [])) {
        const d = Math.max(1, applyMonsterMitigation(target, pr.elemento || pr.element,
          applyResist(target, pr.elemento || pr.element, pr.dmg,
            playerPiercePct(p, pr.elemento || pr.element))));
        target.hp -= mobTakenMul(target, d);
        c.stats.damage += d;
        c.events.push({ t: "charm", id: pr.id, dmg: d, el: pr.elemento || pr.element,
                        slug: target.slug, whoId: String(p.id || ""),
                        x: target.x, y: target.y, screen: true,
                        fx: (ELEMENTS[pr.elemento || pr.element] || ELEMENTS.physical).fx });
      }
      // Cripple (minor): chance de paralisar — no idle vira slow pesado.
      const chOff = typeof charmTotals === "function" ? charmTotals(p, target.slug) : null;
      if (chOff && chOff.lentidao && Math.random() * 100 < chOff.lentidao
          && !(target.def && target.def.imune && target.def.imune.indexOf("paralyze") >= 0)) {
        target.slowUntil = Date.now() + 3000;
        target.slowMul = 0.5;
        c.events.push({ t: "charm", id: "cripple", aplicado: 1, slug: target.slug,
                        whoId: String(p.id || ""), x: target.x, y: target.y,
                        screen: true, fx: "poff" });
      }
    }
    // 15.25: as crippling stances do Sorcerer aplicam Sap Strength /
    // Expose Weakness em qualquer golpe que acerte (auto attack incluso)
    if (typeof stanceApplyDebuffs === "function") stanceApplyDebuffs(p, target);
    // 15.25: wands e rods passam a GERAR mana em vez de consumir. A
    // pagina oficial diz apenas "restauram uma pequena quantidade, quanto
    // maior o poder, maior a quantidade": atamos 2% do dano causado.
    if (isMagic) {
      const mw = Math.max(1, Math.floor(raw * 0.02));
      p.mp = Math.min(maxStats(p).mp, p.mp + mw);
      c.events.push({ t: "mana-wisp", amount: mw,
                      x: pos.x, y: pos.y, screen: true });
    }
  } else if (errou) {
    // o projetil ainda voa, mas cai na casa desviada
    c.events.push({ t: "miss", x: target.x, y: target.y, fx: "poff" });
  }

  // Cleave (15.x): certas armas atingem alvos adjacentes por 50% do dano
  const wpItem = p.equip.weapon ? GAMEDATA.items[p.equip.weapon.item] : null;
  if (wpItem && wpItem.cleave && !isDist && !isMagic) {
    for (const m of c.mobs) {
      if (m === target || m.hp <= 0) continue;
      if (typeof bossCanTakePlayerDamage === "function" && !bossCanTakePlayerDamage(c, m)) continue;
      if (sqmDist(m, target) > 1) continue;   // so os 8 tiles vizinhos
      const corte = unwelcomeAbsorbDeath(m, element, Math.max(1, Math.floor(rollDamage(false) * 0.5)), c);
      m.hp -= corte;
      c.stats.damage += corte;
      // crippling stance tambem marca quem tomou o respingo
      if (typeof stanceApplyDebuffs === "function") stanceApplyDebuffs(p, m);
      c.events.push({ t: "hit", dmg: corte, x: m.x, y: m.y, targetId:m.id,
                      screen: true, el: element, race: m.def && m.def.race,
                      crit: critou, fatal: fatalou,
                      fx: element === "physical"
                        ? racePhysicalFx(m.def && m.def.race)
                        : ((ELEMENTS[element] || ELEMENTS.physical).fx) });
    }
    c.events.push({ t: "cleave", x: target.x, y: target.y });
  }

  if (ammo) {
    // poison arrow: envenena o alvo por alguns turnos
    if (ammo.poison) {
      applyPoison(target, ammo.poison.dmg, ammo.poison.turns);
      c.events.push({ t: "poisoned", x: target.x, y: target.y,
                      name: target.def.name });
    }
    // Municao com area: a matriz vem do script da arma no Canary (burst
    // arrow = 3x3 cheio, diamond arrow = 5x5 SEM os cantos). Antes isso era
    // um raio circular unico lido de `ammo.area`, que nao consegue desenhar
    // a cruz da diamond — e a diamond arrow nem existia no catalogo, entao
    // nunca explodia coisa nenhuma.
    // A area explode onde a FLECHA CAIU. Num tiro certeiro isso e o proprio
    // alvo; num tiro perdido e a casa vizinha sorteada, e por isso a
    // explosao acontece mesmo quando o disparo erra.
    const centro = alvoTiro || target;
    const matriz = ammo.areaMatrix;
    let atingidos = null;
    if (matriz && typeof matrixMobs === "function") {
      atingidos = matrixMobs(c, matriz, centro);
    }
    if (!atingidos && ammo.area) {
      // Fallback para quem nao tem celula (cena de treino, testes antigos):
      // o matrixMobs devolve null nesses casos porque depende de cx/cy.
      // `area` guarda o LADO do quadrado (3 = 3x3, 5 = 5x5), entao o raio e
      // metade disso. Tratar o lado como raio dobrava o tamanho da explosao.
      const R = Math.max(1, Math.floor(ammo.area / 2));
      atingidos = c.mobs.filter((m) => m.hp > 0 && sqmDist(m, centro) <= R);
    }
    if (atingidos) {
      const splashFx = ammo.areaFx || "explosion-area";
      // pinta o efeito em TODA celula da area. Sem areafx o burst antigo
      // caia em explosion-area no centro — a diamond arrow virava sangue
      // no alvo + explosao, nao Blue Electricity em cada SQM.
      if (matriz && typeof matrixCells === "function") {
        const cells = matrixCells(matriz, centro);
        if (cells.length) {
          c.events.push({ t: "areafx", cells: cells, screen: true,
                          fx: splashFx, el: element });
        } else {
          c.events.push({ t: "burst", x: centro.x, y: centro.y, fx: splashFx });
        }
      } else {
        c.events.push({ t: "burst", x: centro.x, y: centro.y, fx: splashFx });
      }
      for (const m of atingidos) {
        // o alvo principal ja levou o golpe direto; nao conta duas vezes
        if (m === target && !errou) continue;
        if (m.hp <= 0) continue;
        if (typeof bossCanTakePlayerDamage === "function" && !bossCanTakePlayerDamage(c, m)) continue;
        // Rolagem CHEIA em cada alvo. O 0.75 que estava aqui era invencao
        // nossa: no Canary a municao de area executa a mesma formula em
        // todas as casas cobertas, sem desconto por ser respingo.
        // Crit/Fatal do swing principal valem para toda a explosao.
        let splash = Math.max(1, Math.floor(rollDamage(false)));
        if (extraPct > 0) splash = Math.max(1, Math.floor(splash * (1 + extraPct / 100)));
        splash = unwelcomeAbsorbDeath(m, element, splash, c);
        m.hp -= splash;
        c.stats.damage += splash;
        // crippling stance tambem marca quem estava na area da flecha
        if (typeof stanceApplyDebuffs === "function") stanceApplyDebuffs(p, m);
        c.events.push({ t: "hit", dmg: splash, x: m.x, y: m.y, targetId:m.id,
                        screen: true, el: element, fx: splashFx,
                        crit: critou, fatal: fatalou,
                        race: m.def && m.def.race });
      }
    }
  }

  // ganho de skill
  if (isMagic) {
    // magia sobe ML pelo gasto de mana (feito no cast)
  } else if (isDist) {
    addSkillTries(p, "dist", combatSkillGain(c, 1));
  } else {
    addSkillTries(p, weaponSkill(p), combatSkillGain(c, 1));
  }
  return raw;
}

/* Tenta lancar uma spell ofensiva.
 *
 * O dano vem de spellValues() (js/spells.js), que aplica a formula real do
 * canary para aquela magia. Antes o dano era `power * (level/5 + ml*1.8)`,
 * um numero inventado igual para todas — por isso Exori Con e Exevo Mas San
 * batiam quase o mesmo. Agora Exori Con usa skill de distance e Exevo Mas San
 * usa magic level, como no servidor.
 *
 * A magia usada e a que o jogador marcou no Helper (multiseleção: ele pode
 * marcar varias e o motor usa a de maior dano fora de cooldown). */
function tryCastSpell(c, p, target, now) {
  if (!p.config.spellAttack) return false;
  // Mesma exaustão das runas ofensivas: não alterna SD → spell no ciclo seguinte.
  if (entCd(c, p, "offensiveCd") > now) return false;

  // Barra de COMBO: quando o jogador montou uma rotacao, ela manda em tudo.
  // A ordem dos slots e a prioridade e cada slot pode exigir um numero
  // minimo de alvos, entao a escolha ja considera o tamanho do pack.
  // Se o #1 falhar no cast (alcance / escudo), tenta o proximo slot pronto
  // — senao um ST fora de range engolia a rotacao inteira neste swing.
  if (typeof comboAtivo === "function" && comboAtivo(p)) {
    const skip = Object.create(null);
    const slots = typeof COMBO_SLOTS === "number" ? COMBO_SLOTS : 6;
    for (let i = 0; i < slots; i++) {
      const escolha = comboEscolhe(c, p, target, now, skip);
      if (!escolha) return false;
      skip[escolha.kind + ":" + escolha.id] = 1;
      if (escolha.kind === "rune") {
        if (tryUseRune(c, p, target, now, escolha.id)) return true;
        continue;
      }
      if (castSpellById(c, p, target, now, escolha.id)) return true;
    }
    return false;
  }

  const escolhidas = p.config.attackSpells;   // lista marcada no Helper
  const usaLista = Array.isArray(escolhidas) && escolhidas.length > 0;
  // Sem seleção explícita, não escolhe "a melhor" magia sozinho.
  // O antigo fallback era justamente o módulo Configurar forçando spells.
  if (!usaLista && !(p.config.shooterType === "spell" && p.config.shooterSpell)) return false;

  const avail = [];
  for (const id in SPELLS) {
    const s = SPELLS[id];
    if (s.type !== "attack") continue;
    if (typeof spellForVoc === "function" ? !spellForVoc(s, p.voc)
        : (s.vocs.indexOf(p.voc) === -1)) continue;
    if (p.level < s.lvl) continue;
    if (s.ml && effMagic(p) < s.ml) continue;
    if (p.mp < s.mana) continue;
    // cooldown proprio da magia E do grupo dela, como no servidor
    if (!cdReady(p, id, now)) continue;
    // magia que exige arma (exori, exori min...) nao sai de maos vazias
    if (s.needWeapon && !(p.equip && p.equip.weapon)) continue;
    // magia de ESCUDO do knight (15.25) nao sai sem escudo na secundaria
    if (s.shieldSpell) {
      const ess = p.equip && p.equip.shield;
      const iss = ess ? GAMEDATA.items[ess.item] : null;
      if (!iss || iss.t === "quiver") continue;
    }
    if (usaLista && escolhidas.indexOf(id) === -1) continue;
    avail.push([id, s]);
  }
  if (!avail.length) return false;
  // Alcance: 5 SQM e o padrao de magia. A checagem por magia especifica
  // acontece depois de escolher qual sera lancada -- aqui so descarta o caso
  // de o alvo estar longe de QUALQUER magia.
  if (c.player && c.player.cx !== undefined && target.cx !== undefined
      && typeof sqmDistance === "function") {
    if (sqmDistance(c.player, target) > 7) return false;
  } else if (c.player && pointDistance(c.player, target) > spellRange()) return false;

  // Self-AoE / area do caster: so entra na disputa se a matriz pega >=1 vivo.
  // Sem isso exevo mas san (maior DPS) ganhava de SD/missile com alvo a 5+ SQM.
  const spellHitsNow = (sid, sp) => {
    const nome = typeof areaNameOf === "function" ? areaNameOf("spell", sid) : null;
    const st = (typeof SPELLTARGET !== "undefined") ? SPELLTARGET[sid] : null;
    const fromCaster = !!(st && st.self) || (nome && typeof areaSaiDoConjurador === "function"
      && areaSaiDoConjurador(nome, sid));
    if (fromCaster && nome && typeof areaCount === "function" && c.player) {
      const n = areaCount(c, nome, c.player, target, sid);
      if (n !== null) return n;
    }
    if (sp && (sp.area || Number(sp.chain) > 1) && nome && typeof areaCount === "function" && c.player) {
      const n = areaCount(c, nome, c.player, target, sid);
      if (n !== null) return n;
    }
    return target && target.hp > 0 ? 1 : 0;
  };
  const availHit = avail.filter(([sid, sp]) => {
    const st = (typeof SPELLTARGET !== "undefined") ? SPELLTARGET[sid] : null;
    const nome = typeof areaNameOf === "function" ? areaNameOf("spell", sid) : null;
    const fromCaster = !!(st && st.self) || (nome && typeof areaSaiDoConjurador === "function"
      && areaSaiDoConjurador(nome, sid));
    if (!fromCaster && !(sp && sp.area)) return true;
    return spellHitsNow(sid, sp) >= 1;
  });
  const pool = availHit.length ? availHit : avail.filter(([sid]) => {
    const st = (typeof SPELLTARGET !== "undefined") ? SPELLTARGET[sid] : null;
    return !(st && st.self);
  });
  if (!pool.length) return false;

  // compatibilidade com a config antiga de shooter unico
  let selected = null;
  if (!usaLista && p.config.shooterType === "spell" && p.config.shooterSpell)
    selected = pool.find((a) => a[0] === p.config.shooterSpell);
  if (!selected) {
    if (!usaLista && p.config.shooterType === "rune") return false;
    // escolhe pelo dano estimado NESTE personagem, nao por um peso fixo
    pool.sort((a, b) => spellValues(p, b[1]).max - spellValues(p, a[1]).max);
    selected = pool[0];
  }
  const [id] = selected;
  return castSpellById(c, p, target, now, id);
}

/* Lanca UMA magia especifica, ja escolhida.
 *
 * Separado de tryCastSpell porque agora existem dois caminhos de escolha: a
 * barra de combo (ordem do jogador) e a selecao automatica antiga. O que
 * acontece DEPOIS de escolher e identico, entao mora aqui. */
function castSpellById(c, p, target, now, id) {
  // Feared (Canary): sem magias enquanto o controle estiver ativo.
  if (typeof playerIsFeared === "function" && playerIsFeared(p)) return false;
  const s = SPELLS[id];
  if (!s) return false;
  if (typeof spellForVoc === "function" ? !spellForVoc(s, p.voc)
      : (s.vocs && s.vocs.indexOf(p.voc) === -1)) return false;
  // stances nao sao magias de ataque: ligam/desligam pela aba ATAQUE do
  // Helper (toggleStance). Sem o guard uma stance esquecida na rotacao
  // sairia como se fosse golpe.
  if (s.stance) return false;
  if ((s.aggr || s.type === "attack") &&
      typeof bossCanTakePlayerDamage === "function" &&
      !bossCanTakePlayerDamage(c, target)) return true;

  // 15.25: Shield Bash/Slam precisam de um ESCUDO na mao secundaria (a
  // aljava do paladin nao conta). Sem escudo a magia simplesmente nao sai.
  if (s.shieldSpell) {
    const esh = p.equip && p.equip.shield;
    const ish = esh ? GAMEDATA.items[esh.item] : null;
    if (!ish || ish.t === "quiver") return false;
  }

  // agora que a magia esta escolhida, o alcance dela e que manda.
  // MONKSPELLS traz o spell:range() do .lua (Mystic Repulse alcanca 7).
  // Self-AoE (exevo mas san, UE, Hell's Core…): distancia ate o alvo
  // apontado NAO libera o cast — so sai se pelo menos 1 monstro vivo
  // estiver dentro da matriz ancorada no caster (Canary isSelfTarget).
  if (c.player && c.player.cx !== undefined && target.cx !== undefined
      && typeof sqmDistance === "function") {
    const md0 = (typeof MONKSPELLS !== "undefined") ? MONKSPELLS[id] : null;
    const alc = (md0 && md0.range) ? Math.min(7, md0.range)
              : (s.range && s.range > 1 ? Math.min(7, s.range) : 5);
    const ehSelf = (typeof SPELLTARGET !== "undefined" && SPELLTARGET[id])
      ? !!SPELLTARGET[id].self : false;
    const nomeSelf = typeof areaNameOf === "function" ? areaNameOf("spell", id) : null;
    const fromCaster = ehSelf || (nomeSelf && typeof areaSaiDoConjurador === "function"
      && areaSaiDoConjurador(nomeSelf, id));
    if (fromCaster && nomeSelf && typeof areaMobs === "function") {
      const inArea = areaMobs(c, nomeSelf, c.player, target, id);
      if (Array.isArray(inArea) && inArea.length === 0) return false;
    } else if (!ehSelf && sqmDistance(c.player, target) > alc) {
      return false;
    }
  }

  // Wheel of Destiny: reducao de custo de mana (%) da magia (upgrade da wheel)
  let wheelManaCost = s.mana;
  if (typeof wheelApplySpellBoost === "function" && p.wheel) {
    const _wb = wheelApplySpellBoost(p, id);
    if (_wb.manaPct) wheelManaCost = Math.max(0, Math.round(s.mana * (1 - _wb.manaPct / 100)));
    if (_wb.manaFlat) wheelManaCost = Math.max(0, wheelManaCost - _wb.manaFlat);
  }
  p.mp -= wheelManaCost;
  addManaSpent(p, combatManaSkillGain(c, wheelManaCost));
  // Augments (TibiaWiki): modificadores de magia vindos dos itens equipados.
  // O bônus de dano/cura é aplicado SOMENTE sobre o dano/cura base da spell.
  const aug = (typeof augmentTotals === "function") ? augmentTotals(p, id) : null;
  // Augment "cooldown" (TibiaWiki): reduz o cooldown da spell (ms).
  let cdReal = Math.max(1000, (s.cd || 2000) - ((aug && aug.cdReduction) || 0));
  // Wheel of Destiny: reducao de cooldown (ms) da magia (upgrade da wheel)
  if (typeof wheelApplySpellBoost === "function" && p.wheel) {
    const _wcd = wheelApplySpellBoost(p, id);
    if (_wcd.cooldownMs) cdReal = Math.max(1000, cdReal - _wcd.cooldownMs);
  }
  // VIP: 30% menos cooldown em Gift of Life e Avatar
  if (typeof vipWheelCooldown === "function" && vipWheelCooldown() < 1) {
    const isWheelSpell = id === "utura-tio" || id.startsWith("uteta-res-");
    if (isWheelSpell) cdReal = Math.max(1000, Math.floor(cdReal * vipWheelCooldown()));
  }
  cdStart(p, id, (cdReal !== (s.cd || 2000))
    ? Object.assign({}, s, { cd: cdReal }) : s, now);
  c.spellCd[id] = now + cdReal;   // mantido: testes antigos leem esse mapa
  if (s.aggr || s.type === "attack") entCdSet(c, p, "offensiveCd", now + 2000);
  if (typeof forgeTryMomentum === "function") {
    const momentum = forgeTryMomentum(p, now);
    if (momentum) c.events.push({ t: "buff", nome: "Momentum", whoId: String(p.id || "") });
  }
  if (s.aggr || s.type === "attack") {
    if (typeof forgeRegisterOffensiveAction === "function") forgeRegisterOffensiveAction(p, now);
    if (typeof forgeTryTranscendence === "function") {
      const tr = forgeTryTranscendence(p, now);
      if (tr) c.events.push({ t: "buff", nome: "Transcendence", whoId: String(p.id || "") });
    }
  }

  // Alvos e elemento.
  //
  // Monk tem regras proprias em tres pontos e por isso desvia daqui:
  //   * a lista de alvos sai de monkSpellTargets(), que sabe fazer CHAIN
  //     (saltar para o vizinho mais proximo) alem de area;
  //   * o elemento vem do Elemental Bond da arma, que SUBSTITUI o tipo de
  //     dano declarado no script;
  //   * o efeito visual muda de cor conforme esse bond.
  const md = (typeof MONKSPELLS !== "undefined") ? MONKSPELLS[id] : null;
  const usaMonk = md && typeof monkSpellTargets === "function";

  let targets;
  // matriz real da area (o leque do sweeping, a onda, o feixe). Quando a
  // matriz existe ela manda: o raio circular so vale de fallback.
  const nomeArea = typeof areaNameOf === "function" ? areaNameOf("spell", id) : null;
  const porMatriz = nomeArea && typeof areaMobs === "function"
    ? areaMobs(c, nomeArea, c.player, target, id) : null;
  if (porMatriz) {
    // Numa magia selfTarget quem manda e a MATRIZ, nada mais: o Divine
    // Caldera explode em volta do conjurador e nao tem por que acertar um
    // alvo apontado a 10 SQM. Forcar o alvo aqui (como se fazia para
    // corrigir arredondamento de direcao) fazia a magia bater em quem
    // estava visivelmente fora do circulo.
    const soMatriz = (typeof SPELLTARGET !== "undefined" && SPELLTARGET[id])
      ? !!SPELLTARGET[id].self : false;
    const fromCaster = typeof areaSaiDoConjurador === "function" &&
      areaSaiDoConjurador(nomeArea, id);
    if (soMatriz || fromCaster) {
      targets = porMatriz;
    } else {
      targets = porMatriz.indexOf(target) === -1
        ? [target].concat(porMatriz) : porMatriz;
    }
  } else if (usaMonk) {
    targets = monkSpellTargets(p, id, c, target);
  } else if (s.chain && s.chain > 1) {
    // Chain generica do 15.25 (Lightning, Forked Glacier/Thorns):
    // acerta o primario e ate N-1 vizinhos, saltando ao mais proximo.
    // Forked usa chainDist 4 SQM (Canary); sem chainDist o salto e livre.
    const vistos = new Set([target]);
    const lista = [target];
    let atual = target;
    while (lista.length < s.chain) {
      let perto = null, menor = Infinity;
      const maxDist = Number(s.chainDist) || 0;
      for (const m of c.mobs) {
        if (m.hp <= 0 || vistos.has(m)) continue;
        const dd = sqmDist(m, atual);
        if (maxDist && dd > maxDist) continue;
        if (dd < menor) { menor = dd; perto = m; }
      }
      if (!perto) break;
      lista.push(perto);
      vistos.add(perto);
      atual = perto;
    }
    targets = lista;
  } else {
    const nAlvos = typeof spellTargets === "function" ? spellTargets(s) : (s.area ? 4 : 1);
    targets = nAlvos > 1 ? c.mobs.slice(0, nAlvos) : [target];
  }
  // a magia encadeia (monk ou generica)? guia o visual do projetil, que
  // sai do alvo ANTERIOR em vez do jogador, e o evento de raio em cadeia.
  // Magia com MATRIZ DE AREA nunca encadeia: a area manda nos alvos e no
  // visual (exori/exori gran batem na box sem ativar corrente).
  const ehChain = !nomeArea && ((md && md.chain) || (s.chain && s.chain > 1));
  // fracao do re-strike do 15.25: Death Echo tem 0.5 na propria magia e o
  // Spiritual Outburst do Monk ganhou o mesmo no MONKSPELLDATA
  const echoFrac = s.echo || (md && md.echo) || 0;

  const originalElement = s.element || "energy";
  let elemento = originalElement;
  // golpe de skill fisico do Knight (exori): numero vermelho vivo + estouro
  // cinza (o drainEvents em game.js le a flag)
  const ehExori = KNIGHT_EXORI.has(id);
  if (typeof monkSpellElement === "function") {
    elemento = monkSpellElement(p, s, elemento);
  }
  // stance elemental do Sorcerer (15.25): a conversao e um gatilho UNICO
  // por conjuracao — se a magia anterior era do elemento da stance, esta
  // sai convertida; se esta for do elemento, arma a proxima (stances.js)
  if (typeof stanceConvert === "function") {
    elemento = stanceConvert(p, elemento);
  }
  // Efeito visual: o Monk manda primeiro (o Elemental Bond troca a cor do
  // golpe), depois o efeito proprio da magia vindo do Canary (s.fx) e so
  // entao o fallback por elemento. Sem o s.fx toda magia do mesmo elemento
  // usava a mesma animacao.
  //
  // Conversao elemental (Master of Flames/Thunder/Decay): quando a stance
  // troca o elemento da magia, a sprite TAMBEM precisa trocar — dano de
  // MORTE nao pode explodir laranja (bug visto com exevo gran mas flam
  // sob Master of Decay). s.fx/s.missile valem so para o elemento
  // ORIGINAL, entao a magia convertida cai no efeito/projetil generico do
  // elemento novo (ELEMENTS/ELEMENT_MISSILE no fallback do evento/render).
  const converteuEl = !md && elemento !== originalElement;
  let fxMagia = (md && md.fx && typeof monkFx === "function")
    ? monkFx(p, md.fx) : (converteuEl ? null : (s.fx || null));
  if (!fxMagia && !converteuEl && typeof SPELLFX !== "undefined" && SPELLFX) {
    const fxd = (s.words && SPELLFX.words[String(s.words).toLowerCase()]) ||
                (s.name && SPELLFX.names[String(s.name).toLowerCase()]) || null;
    if (fxd && fxd.fx) fxMagia = fxd.fx;
  }
  if (!fxMagia && ehExori) fxMagia = id === "exori-mas" ? "groundshaker" : "hit-area";
  if (!md && typeof stanceDamageFx === "function") {
    fxMagia = stanceDamageFx(p, s, originalElement, elemento, fxMagia);
  }
  // Projetil (COMBAT_PARAM_DISTANCEEFFECT do .lua): magia de mana sai com
  // o missil do elemento (strikes & cia); magia de skill do knight NAO tem
  // distance effect — berserk/fierce berserk/groundshaker/front sweep nao
  // declaram nenhum nos .lua, entao o golpe acontece no SQM atingido sem
  // nada voando ate o alvo (antes caia o "small-stone" do fallback fisico
  // e a animacao parecia "voar"). "$weapon" = CONST_ANI_WEAPONTYPE.
  const modoMagia = !s.f || s.f.modo !== "skill";
  let missMagia = converteuEl ? null : (s.missile || null);
  if (missMagia === "$weapon") missMagia = weaponMissile(p);
  if (!missMagia && modoMagia && !md) missMagia = ELEMENT_MISSILE[elemento] || "energy";
  // celulas cobertas pela area: o efeito visual precisa aparecer em TODAS,
  // nao so onde havia monstro. Era esse o bug de "a magia so pinta o alvo".
  // Waves/beams: virar o sprite para o alvo; a matriz usa caster→alvo.
  if (c.player && target && nomeArea && typeof areaSaiDoConjurador === "function"
      && areaSaiDoConjurador(nomeArea, id) && typeof dirTo === "function") {
    c.player.dir = dirTo(c.player, target);
  }
  const areaTiles = nomeArea && typeof areaCells === "function"
    ? areaCells(nomeArea, c.player, target, id) : [];

  // Ciclo builder/spender do Monk. O spender precisa LER a harmonia antes de
  // gastar, senao o bonus sairia sempre 1x: gastaHarmony() zera o contador e
  // devolve quanto havia, e o multiplicador e calculado com esse valor.
  let monkMult = 1;
  const kind = typeof monkSpellKind === "function" ? monkSpellKind(id) : null;
  if (kind === "spender") {
    monkMult = harmonyBonus(p, c);
    const gastou = gastaHarmony(p, c);
    if (gastou > 0) {
      c.events.push({ t: "harmony", spent: gastou, screen: true });
    }
  }

  // faixa de dano do Monk: BASE_POWER * (fist/100) * (attack/10) + flat.
  // Calculada uma vez fora do laco porque nao muda entre alvos.
  const faixaMonk = (md && typeof monkSpellDamage === "function")
    ? monkSpellDamage(p, id) : null;

  // Elemento que a arma equipada acrescenta as magias de skill (knight com
  // naga sword, fire sword...). Resolvido uma vez fora do laco.
  const armaElemento = (typeof spellWeaponElement === "function")
    ? spellWeaponElement(p) : null;
  const forgeOnslaughtSpell = (typeof forgeTryOnslaught === "function") ? forgeTryOnslaught(p) : null;
  if (forgeOnslaughtSpell) c.events.push({ t: "forge", nome: "onslaught", whoId: String(p.id || "") });
  const transcendSpellPct = (typeof forgeTranscendenceDamagePct === "function")
    ? forgeTranscendenceDamagePct(p, now) : 0;

  // Crit/Fatal: UM roll por cast. Em AoE (exevo vis hur, mas san, exori gran,
  // chain…), se proc, o bônus e o FX valem para TODOS os alvos desta magia.
  let castCrit = false;
  let castFatal = false;
  let castExtraPct = 0;
  if (typeof stanceTotals === "function") {
    const stCrit = stanceTotals(p);
    const crCh = stCrit.elemCrit[elemento] || 0;
    const crDg = stCrit.elemCritDmg[elemento] || 0;
    if (crCh && Math.random() < crCh / 100) {
      castExtraPct += 50;
      castCrit = true;
    } else if (crDg && Math.random() < 0.10) {
      castExtraPct += crDg;
      castCrit = true;
    }
  }
  if (!castCrit && typeof rollPlayerCrit === "function") {
    const critSpell = rollPlayerCrit(p, "spell", elemento);
    if (critSpell.crit) {
      castExtraPct += critSpell.extraPct;
      castCrit = true;
    }
  }
  if (aug) {
    if (!castCrit && aug.critChance > 0 &&
        Math.random() * 100 < aug.critChance) {
      castCrit = true;
    }
    if (castCrit && aug.critDmg > 0) castExtraPct += aug.critDmg;
  }
  if (forgeOnslaughtSpell) {
    castExtraPct += (forgeOnslaughtSpell.bonusPct || 60);
    castFatal = true;
  }
  if (transcendSpellPct > 0) {
    castExtraPct += transcendSpellPct;
    castCrit = true;
  }
  if (typeof wheelApplySpellBoost === "function" && p.wheel) {
    const wbCast = wheelApplySpellBoost(p, id);
    if (wbCast.critChance > 0 && !castCrit &&
        Math.random() * 100 < wbCast.critChance) {
      castCrit = true;
      castExtraPct += (wbCast.critDamage || 0);
    }
  }

  // Weapon Proficiency: skill% como dano flat nas spells — uma vez por
  // cast, somado DEPOIS de todas as reduções, como no combat.cpp.
  let profSpellFlat = 0;
  if (typeof proficiencyTotals === "function" && s && s.type === "attack") {
    const prt = proficiencyTotals(p);
    for (const sk in prt.skillPctSpell) {
      const lvl = (sk === "magic")
        ? ((typeof effMagic === "function") ? effMagic(p) : (p.ml || 0))
        : ((typeof effSkill === "function") ? effSkill(p, sk)
           : (p.skills ? p.skills[sk] || 0 : 0));
      profSpellFlat += Math.ceil(lvl * prt.skillPctSpell[sk]);
    }
  }

  // Knight AoE (exori / gran / mas / min): UM roll por cast, mesmo dano
  // em todos os monstros da área (sem re-rolar nem variar por resist).
  const shareKnightArea = !!(nomeArea && ehExori);
  let knightAreaDmg = null;

  targets.forEach((t, idx) => {
    if (typeof bossCanTakePlayerDamage === "function" && !bossCanTakePlayerDamage(c, t)) return;
    let dmg;
    if (shareKnightArea && knightAreaDmg != null) {
      dmg = knightAreaDmg;
    } else if (faixaMonk) {
      dmg = faixaMonk.min +
            Math.floor(Math.random() * (faixaMonk.max - faixaMonk.min + 1));
      // sweeping takedown bate 75% fora do quadrado central
      if (md.powBorda && idx > 0) dmg = Math.floor(dmg * md.powBorda);
    } else {
      dmg = rollSpell(p, s);
    }
    if (!(shareKnightArea && knightAreaDmg != null)) {
    // Augment "base damage" (Impact): +% sobre o dano base, antes de
    // stances/forja/crítico (regra oficial confirmada em 17/05/2024).
    if (aug && aug.baseDmg > 0) {
      dmg = Math.max(1, Math.floor(dmg * (1 + aug.baseDmg / 100)));
    }
    if (monkMult !== 1) dmg = Math.floor(dmg * monkMult);
    // buff de vocacao (Virtude, Protector) tambem afeta magia
    if (typeof buffTotals === "function") {
      dmg = Math.floor(dmg * buffTotals(p, now).dmgDealt);
    }
    // ---- efeitos de stance do 15.25 sobre a magia (multiplicadores por
    // alvo). Critico/Fatal ja foram rolados uma vez no cast acima.
    //   - Protector: -15% de dano causado (mesmo multiplicador do ataque);
    //   - Master of Flames: +4% base power nas magias de fogo;
    const critSt = castCrit;
    const fatalSpell = castFatal;
    const extraSpellPct = castExtraPct;
    if (typeof stanceTotals === "function") {
      const stT = stanceTotals(p);
      if (stT.dmgDealt !== 1) dmg = Math.floor(dmg * stT.dmgDealt);
      const pEl = stT.elemPct[elemento] || 0;
      if (pEl) dmg = Math.max(1, Math.floor(dmg * (1 + pEl / 100)));
    }
    // Swift Foot (15.25): conjurar durante o buff custa -30% de dano
    if (typeof swiftFootMul === "function") dmg = Math.floor(dmg * swiftFootMul(p));
    if (extraSpellPct > 0) dmg = Math.max(1, Math.floor(dmg * (1 + extraSpellPct / 100)));
    // Wheel of Destiny: bonus de dano % da magia (upgrade da wheel)
    if (typeof wheelApplySpellBoost === "function" && p.wheel) {
      const wb = wheelApplySpellBoost(p, id);
      if (wb.damagePct) dmg = Math.max(1, Math.floor(dmg * (1 + wb.damagePct / 100)));
    }
    if (typeof wheelDamageMul === "function" && p.wheel) {
      dmg = Math.max(1, Math.floor(dmg * wheelDamageMul(p)));
    }
    if (!shareKnightArea && typeof spiteIncomingDamageMultiplier === "function") {
      const spiteMul = spiteIncomingDamageMultiplier(c, t);
      if (spiteMul !== 1) dmg = Math.max(1, Math.floor(dmg * spiteMul));
    }
    dmg = applyCharmDamage(p, elemento, dmg);
    if (shareKnightArea) knightAreaDmg = dmg;
    }
    const critSt = castCrit;
    const fatalSpell = castFatal;
    // Magia de skill com arma elemental: o servidor manda o golpe em duas
    // partes (damage.primary do weapon->getWeaponDamage e damage.secondary
    // do weapon->getElementType), entao um knight de naga sword ve exori
    // sair como fisico + gelo. So vale para as magias de melee que usam a ARMA:
    // magias de mana (modo "magic") e magias de paladino nao carregam elemento de arma.
    const armaEl = (s.f && s.f.modo !== "magic" && !faixaMonk && (!s.vocs || !s.vocs.includes("paladin")))
      ? armaElemento : null;
    if (armaEl) {
      const fis = Math.max(1, Math.round(dmg * armaEl.propFisica));
      const ele = Math.max(1, dmg - fis);
      const fisFinal = shareKnightArea ? fis : applyMonsterMitigation(t, elemento,
        applyResist(t, elemento, fis, playerPiercePct(p, elemento)));
      const eleFinal = shareKnightArea ? ele : unwelcomeAbsorbDeath(t, armaEl.el, Math.max(1,
        applyMonsterMitigation(t, armaEl.el,
          applyResist(t, armaEl.el, applyCharmDamage(p, armaEl.el, ele),
                      playerPiercePct(p, armaEl.el)))), c);
      t.hp -= fisFinal + eleFinal + profSpellFlat;
      c.stats.damage += fisFinal + eleFinal + profSpellFlat;
      // Augments de life/mana leech (TibiaWiki): leech extra da spell.
      if (aug && (aug.lifeLeech > 0 || aug.manaLeech > 0)) {
        augmentApplyLeech(c, p, aug, fisFinal + eleFinal + profSpellFlat);
      }
      if (s.cond && typeof applyCondition === "function") {
        applyCondition(t, s.cond.tipo, s.cond.dano, s.cond.golpes);
      }
      // 15.25, por alvo: crippling stance marca o alvo; a magia de escudo
      // enfraquece o proximo auto attack; o eco re-bate em 1s
      if (typeof stanceApplyDebuffs === "function") stanceApplyDebuffs(p, t, now);
      if (s.weakNext) t.weakNextUntil = now + 10000;
      if (echoFrac) {
        c.delayedHits.push({ at: now + 1000, mobId: t.id,
          dmg: Math.max(1, Math.floor((fisFinal + eleFinal) * echoFrac)),
          el: elemento, fx: fxMagia });
      }
      c.events.push({ t: "hit", dmg: fisFinal, x: t.x, y: t.y, targetId:t.id,
                      sx: (ehChain && idx > 0 && targets[idx - 1]) ? targets[idx - 1].x
                        : (c.player ? c.player.x : 0.18),
                      sy: (ehChain && idx > 0 && targets[idx - 1]) ? targets[idx - 1].y
                        : (c.player ? c.player.y : 0.62), screen: true,
                      projectile: (idx === 0 || !!ehChain) && !!missMagia,
                      el: elemento, spell: s.name, fx: fxMagia,
                      race: t.def && t.def.race, crit: critSt, fatal: fatalSpell,
                      chain: ehChain && idx > 0 ? 1 : 0,
                      fromId: ehChain && idx > 0 ? targets[idx - 1].id : undefined,
                      exori: ehExori ? 1 : 0,
                      missile: missMagia });
      c.events.push({ t: "hit", dmg: eleFinal, x: t.x, y: t.y, targetId:t.id,
                      sx: c.player ? c.player.x : 0.18,
                      sy: c.player ? c.player.y : 0.62, screen: true,
                      projectile: false, el: armaEl.el, dual: 1,
                      // Crit/Fatal só no hit principal do alvo — o dual não
                      // reemite o sprite (drainEvents dedupeia por targetId).
                      crit: false, fatal: false,
                      fx: (ELEMENTS[armaEl.el] || ELEMENTS.physical).fx });
      return;
    }
    dmg = shareKnightArea ? dmg : unwelcomeAbsorbDeath(t, elemento,
      applyMonsterMitigation(t, elemento, applyResist(t, elemento, dmg, playerPiercePct(p, elemento))), c);
    dmg += profSpellFlat;
    t.hp -= dmg;
    c.stats.damage += dmg;
    // Augments de life/mana leech (TibiaWiki): leech extra da spell.
    if (aug && (aug.lifeLeech > 0 || aug.manaLeech > 0)) {
      augmentApplyLeech(c, p, aug, dmg);
    }
    // Wheel of Destiny: life/mana leech extra da magia (upgrade da wheel)
    if (typeof wheelApplySpellBoost === "function" && p.wheel) {
      const wb = wheelApplySpellBoost(p, id);
      if (wb.lifeLeech || wb.manaLeech) {
        augmentApplyLeech(c, p, { lifeLeech: wb.lifeLeech, manaLeech: wb.manaLeech }, dmg);
      }
    }
    // magias que aplicam condition (Ignite, Envenom, Curse...)
    if (s.cond && typeof applyCondition === "function") {
      applyCondition(t, s.cond.tipo, s.cond.dano, s.cond.golpes);
    }
    // 15.25, por alvo: crippling stance (Sap Strength / Expose Weakness),
    // weakNext do Shield Bash/Slam ("reduz em 50% o dano do proximo
    // ataque automatico do alvo realizado em ate 10 segundos") e o eco —
    // "apos 1 segundo a mesma area e atingida novamente por 50% do dano
    // inicial" (Death Echo / Spiritual Outburst).
    if (typeof stanceApplyDebuffs === "function") stanceApplyDebuffs(p, t, now);
    if (s.weakNext) t.weakNextUntil = now + 10000;
    if (echoFrac) {
      c.delayedHits.push({ at: now + 1000, mobId: t.id,
        dmg: Math.max(1, Math.floor(dmg * echoFrac)),
        el: elemento, fx: fxMagia });
    }
    c.events.push({ t: "hit", dmg: dmg, x: t.x, y: t.y, targetId:t.id,
                    sx: (ehChain && idx > 0 && targets[idx - 1]) ? targets[idx - 1].x
                      : (c.player ? c.player.x : 0.18),
                    sy: (ehChain && idx > 0 && targets[idx - 1]) ? targets[idx - 1].y
                      : (c.player ? c.player.y : 0.62),
                    screen: true,
                    // no chain o projetil sai do alvo ANTERIOR, nao do
                    // jogador: e o golpe saltando de inimigo em inimigo.
                    // Sem DISTANCEEFFECT na magia (modo skill), nada voa.
                    projectile: (idx === 0 || !!ehChain) && !!missMagia,
                    el: elemento, spell: s.name, fx: fxMagia,
                    crit: critSt, fatal: fatalSpell,
                    chain: ehChain && idx > 0 ? 1 : 0,
                    fromId: ehChain && idx > 0 ? targets[idx - 1].id : undefined,
                    exori: ehExori ? 1 : 0,
                    missile: missMagia });
  });
  if (areaTiles.length) {
    const st = (typeof SPELLTARGET !== "undefined" && SPELLTARGET[id]) ? SPELLTARGET[id] : null;
    const fromCaster = !!(st && st.self) ||
      (typeof areaSaiDoConjurador === "function" && areaSaiDoConjurador(nomeArea, id));
    const origin = fromCaster && c.player ? c.player : target;
    c.events.push({ t: "areafx", cells: areaTiles, screen: true,
                    fx: fxMagia || (ehExori ? (id === "exori-mas" ? "groundshaker" : "hit-area")
                      : (ELEMENTS[elemento] || ELEMENTS.physical).fx),
                    el: elemento,
                    whoId: c.player && (c.player.id !== undefined ? c.player.id : (c.player.p && c.player.p.id)),
                    anchor: fromCaster ? "caster" : "target",
                    base: origin ? { cx: origin.cx, cy: origin.cy } : null,
                    targetId: target && target.id });
  }
  if (ehChain && targets.length) {
    const pathFx = (md && md.chainFx) || s.chainFx || "white-energy-spark";
    const path = (c.player && typeof spellChainVisualPath === "function")
      ? spellChainVisualPath(c.player, targets) : [];
    c.events.push({ t: "chain", n: targets.length, x: target.x, y: target.y,
                    screen: true,
                    fx: fxMagia || pathFx,
                    impactFx: fxMagia || null,
                    chainFx: pathFx,
                    spell: s.name, spellId: id, path: path,
                    links: targets.map((m) => ({
                      x: m.x, y: m.y, id: m.id, cx: m.cx, cy: m.cy
                    })) });
    // SQMs vazios do caminho (Bresenham), stagger leve por hop.
    const byHop = new Map();
    for (const cell of path) {
      const hop = Number(cell.hop) || 0;
      if (!byHop.has(hop)) byHop.set(hop, []);
      byHop.get(hop).push({ cx: cell.cx, cy: cell.cy });
    }
    const nowTs = Date.now();
    for (const [hop, cells] of byHop) {
      if (!cells.length) continue;
      c.events.push({ t: "areafx", cells: cells, screen: true, chainPath: 1,
                      fx: pathFx, spell: s.name, spellId: id,
                      whoId: c.player && (c.player.id !== undefined ? c.player.id
                        : (c.player.p && c.player.p.id)),
                      ts: nowTs + 25 + hop * 45 });
    }
  }
  // builder gera a harmonia DEPOIS do golpe, como o postCastSpell do servidor
  if (kind === "builder") {
    const antes = typeof harmonyAtual === "function" ? harmonyAtual(p) : 0;
    const agora = ganhaHarmony(p, c);
    if (agora !== antes) c.events.push({ t: "harmony", gained: 1, screen: true });
  }

  if (c.player) c.player.attackAnim = 220;
  // `nAlvos` era uma variavel do ramo antigo, que agora vive dentro do else.
  // O que o evento precisa saber e apenas se o golpe pegou mais de um alvo.
  c.events.push({ t: "cast", name: s.name, area: targets.length > 1,
                  x: target.x, y: target.y, screen: true });
  c.events.push({ t: "say", text: spellWords(id, s) });
  return true;
}

/* Usa runa de ataque se configurado */
function tryUseRune(c, p, target, now, forcada) {
  // Feared: sem itens/runas (TibiaWiki Feared).
  if (typeof playerIsFeared === "function" && playerIsFeared(p)) return false;
  // `forcada` vem da barra de combo: o slot ja decidiu qual runa usar, entao
  // pula a escolha automatica abaixo.
  if (!forcada && typeof comboAtivo === "function" && comboAtivo(p)) {
    // com combo montado quem dispara runa e o tryCastSpell, para respeitar a
    // ordem dos slots. Sem esta guarda a runa saia duas vezes por tick.
    return false;
  }
  if (!p.config.useRunes && !forcada) return false;
  if (entCd(c, p, "runeCd") > now) return false;
  if (entCd(c, p, "offensiveCd") > now) return false;
  if (c.player && c.player.cx !== undefined && target.cx !== undefined
      && typeof sqmDistance === "function") {
    if (sqmDistance(c.player, target) > 6) return false;   // runa: 6 SQM
  } else if (c.player && pointDistance(c.player, target) > runeRange()) return false;
  if (typeof bossCanTakePlayerDamage === "function" &&
      !bossCanTakePlayerDamage(c, target)) return true;
  let best = null;
  if (forcada) {
    const sf = SUPPLIES[forcada];
    if (!sf || sf.type !== "attack") return false;
    if (!canRechargeSupply(p, forcada)) return false;
    best = forcada;
  } else if (p.config.shooterType === "rune" && p.config.shooterRune) {
    const s = SUPPLIES[p.config.shooterRune];
    if (s && s.type === "attack" && canRechargeSupply(p, p.config.shooterRune))
      best = p.config.shooterRune;
  }
  // Sem shooterRune/combo: não escolhe a "melhor runa" do estoque sozinho.
  if (!best) return false;
  const s = SUPPLIES[best];
  if (!consumeSupplyCharge(c, p, best)) return false;
  // cooldown proprio da runa (o Canary declara em rune:cooldown), nao um
  // 2000 fixo para todas
  entCdSet(c, p, "runeCd", now + (s.cd || 2000));
  entCdSet(c, p, "offensiveCd", now + 2000);
  p._lastRuneId = best;
  p._runeCd = now + (s.cd || 2000);
  if (typeof cdStart === "function") {
    const g = (s.grupo === "healing" || s.group === "healing") ? "2"
      : (s.grupo === "support" || s.group === "support") ? "3" : "1";
    cdStart(p, best, { cd: s.cd || 2000, grupos: { [g]: s.gcd || 2000 } }, now);
  }
  if (typeof forgeRegisterOffensiveAction === "function") forgeRegisterOffensiveAction(p, now);
  if (typeof forgeTryTranscendence === "function") {
    const tr = forgeTryTranscendence(p, now);
    if (tr) c.events.push({ t: "buff", nome: "Transcendence", whoId: String(p.id || "") });
  }
  const forgeOnslaughtRune = (typeof forgeTryOnslaught === "function") ? forgeTryOnslaught(p) : null;
  if (forgeOnslaughtRune) c.events.push({ t: "forge", nome: "onslaught", whoId: String(p.id || "") });
  const transcendRunePct = (typeof forgeTranscendenceDamagePct === "function")
    ? forgeTranscendenceDamagePct(p, now) : 0;
  // Crit/Fatal da runa: um roll por uso — em área vale para todos os alvos.
  const rolledRuneCrit = (typeof rollPlayerCrit === "function")
    ? rollPlayerCrit(p, "rune", s.el) : { crit: false, extraPct: 0 };
  let runeCastExtra = 0;
  let runeCastCrit = false;
  let runeCastFatal = false;
  if (rolledRuneCrit.crit) {
    runeCastExtra += rolledRuneCrit.extraPct;
    runeCastCrit = true;
  }
  if (forgeOnslaughtRune) {
    runeCastExtra += (forgeOnslaughtRune.bonusPct || 60);
    runeCastFatal = true;
  }
  if (transcendRunePct > 0) {
    runeCastExtra += transcendRunePct;
    runeCastCrit = true;
  }

  // Alvos: as runas de area do Canary cobrem uma GRADE (avalanche e great
  // fireball pegam 37 SQMs). Como a cena da caçada tem poucos monstros, o
  // que limita e quem esta dentro do raio, medido a partir do alvo — e o
  // mesmo criterio do servidor, que monta a lista de tiles em volta.
  const alvos = [target];
  const nomeAreaR = typeof areaNameOf === "function" ? areaNameOf("rune", best) : null;
  const porMatrizR = nomeAreaR && typeof areaMobs === "function"
    ? areaMobs(c, nomeAreaR, c.player, target) : null;
  const tilesR = nomeAreaR && typeof areaCells === "function"
    ? areaCells(nomeAreaR, c.player, target) : [];
  if (porMatrizR) {
    for (const m of porMatrizR) if (m !== target) alvos.push(m);
  } else if (s.area && s.area.raio > 0) {
    // 0.13 por SQM e a escala usada no resto do combate (burst arrow, cleave)
    const R = s.area.raio;                   // raio ja vem em SQM do lua
    for (const m of c.mobs) {
      if (m === target || m.hp <= 0) continue;
      if (sqmDist(m, target) <= R) alvos.push(m);
    }
  }

  const missile = s.missile || ELEMENT_MISSILE[s.element] || "energy";
  let total = 0;
  for (const alvo of alvos) {
    if (typeof bossCanTakePlayerDamage === "function" && !bossCanTakePlayerDamage(c, alvo)) continue;
    let dmg = 0;
    if (s.f) {
      // formula real do .lua: (level/5) + (magicLevel * K) + C
      const pw = supplyPowerFor(p, best);
      dmg = Math.floor(pw[0] + Math.random() * (pw[1] - pw[0]));
      if (runeCastExtra > 0) dmg = Math.max(1, Math.floor(dmg * (1 + runeCastExtra / 100)));
      // charms e resistencia do monstro, na mesma ordem do ataque normal
      if (typeof applyCharmDamage === "function") {
        dmg = applyCharmDamage(p, s.element, Math.max(1, dmg));
      }
      dmg = unwelcomeAbsorbDeath(alvo, s.element,
        applyMonsterMitigation(alvo, s.element,
          applyResist(alvo, s.element, Math.max(1, dmg), playerPiercePct(p, s.element))), c);
      alvo.hp -= dmg;
      c.stats.damage += dmg;
      total += dmg;
      c.events.push({ t: "hit", dmg: dmg, x: alvo.x, y: alvo.y, targetId:alvo.id,
                      sx: c.player ? c.player.x : 0.18,
                      sy: c.player ? c.player.y : 0.62,
                      screen: true,
                      projectile: alvo === target,
                      el: s.element, rune: s.name,
                      crit: runeCastCrit, fatal: runeCastFatal,
                      fx: s.fx || null, missile: missile });
    }
    // crippling stances do Sorcerer (15.25): "spells, runes e auto
    // attacks aplicam Sap Strength / Expose Weakness"
    if (typeof stanceApplyDebuffs === "function") stanceApplyDebuffs(p, alvo, now);
    // conditions (soulfire queima, poison bomb envenena): o dano vem no
    // tempo, entao a runa pode nem ter dano direto
    if (s.cond && typeof applyCondition === "function") {
      applyCondition(alvo, s.cond.tipo, s.cond.dano || 1, s.cond.golpes || 5);
      c.events.push({ t: "poisoned", x: alvo.x, y: alvo.y,
                      name: alvo.def ? alvo.def.name : "" });
    }
    if (!s.f) {
      c.events.push({ t: "hit", dmg: dmg, x: alvo.x, y: alvo.y, targetId:alvo.id,
                      sx: c.player ? c.player.x : 0.18,
                      sy: c.player ? c.player.y : 0.62,
                      screen: true,
                      // so o primeiro alvo mostra o projetil: a runa e
                      // arremessada uma vez e explode em area
                      projectile: alvo === target,
                      el: s.element, rune: s.name,
                      crit: runeCastCrit, fatal: runeCastFatal,
                      fx: s.fx || null, missile: missile });
    }
  }
  if (tilesR.length > 1) {
    c.events.push({ t: "areafx", cells: tilesR, screen: true,
                    fx: s.fx || (ELEMENTS[s.element] || ELEMENTS.physical).fx,
                    el: s.element });
  } else if (s.area && alvos.length > 1) {
    c.events.push({ t: "burst", x: target.x, y: target.y, fx: s.fx || null });
  }

  if (c.player) c.player.attackAnim = 180;
  c.events.push({ t: "say", text: s.name.toLowerCase(), supply: true, icon: best });
  return total > 0 || !!s.cond;
}

/* ====================================================== Critical Heal (2026)
 * Vocation Adjustments 2026: Druids com o perk "Blessing of the Grove"
 * (Revelation Perk) podem curar além do normal — a cura usa a MESMA chance
 * de Critical Hit e o MESMO dano crítico extra do personagem para melhorar
 * o valor curado.
 * https://tibia.fandom.com/wiki/Critical_Heal
 */

/* Fontes de crítico do personagem (Critical Hit — Summer Update 2025):
 * todo personagem tem 5% de chance intrínseca de 10% de dano extra; o
 * Strike imbuement soma a chance fixa de 10% e o bônus de dano.
 * https://tibia.fandom.com/wiki/Critical_Hit
 */
function playerCritChancePct(p) {
  const imb = typeof imbTotals === "function" ? imbTotals(p) : null;
  let base = 5 + ((imb && imb.critChance) ? imb.critChance : 0);
  // Weapon Proficiency: chance de crítico genérica da arma empunhada
  if (typeof proficiencyTotals === "function") {
    base += proficiencyTotals(p).crit.chance || 0;
  }
  return base + (typeof vipCritBonus === "function" ? vipCritBonus() * 100 : 0);
}

function playerCritExtraPct(p) {
  const imb = typeof imbTotals === "function" ? imbTotals(p) : null;
  let extra = 10 + ((imb && imb.crit) ? imb.crit : 0);
  if (typeof wheelTotals === "function" && p && p.wheel) extra += wheelTotals(p).critDamage || 0;
  if (typeof proficiencyTotals === "function") {
    extra += proficiencyTotals(p).crit.dmg || 0;
  }
  return extra;
}

/* Rola o crítico do golpe: { crit, extraPct }.
 * kind: "auto" | "spell" | "rune" — soma os perks específicos do contexto
 * (auto-attack, runas ofensivas e crítico por elemento). */
function rollPlayerCrit(p, kind, element) {
  let chance = playerCritChancePct(p);
  let extra = playerCritExtraPct(p);
  if (typeof proficiencyTotals === "function") {
    const pr = proficiencyTotals(p);
    if (kind === "auto") {
      chance += pr.critAuto.chance || 0;
      extra += pr.critAuto.dmg || 0;
    } else if (kind === "rune") {
      chance += pr.critRune.chance || 0;
      extra += pr.critRune.dmg || 0;
    }
    if ((kind === "spell" || kind === "rune") && element) {
      chance += pr.critEl.chance[element] || 0;
      extra += pr.critEl.dmg[element] || 0;
    }
  }
  if (chance <= 0 || Math.random() * 100 >= chance) return { crit: false, extraPct: 0 };
  return { crit: true, extraPct: extra };
}

/* O critical heal é exclusivo do Druid (Blessing of the Grove). O toggle
 * p.config.criticalHeal permite desligar no Helper, se um dia houver o
 * sistema de perks; por padrão nasce ligado para o Druid. */
function criticalHealEnabled(p) {
  return !!(p && p.voc === "druid" && (!p.config || p.config.criticalHeal !== false));
}

/* Chance de critical heal em %: 10% BASE para o Druid (pedido do dono) +
 * Strike imbuement (que soma à chance de crit hit). */
function criticalHealChancePct(p) {
  // 10% base do druid + o bônus do Strike (imbutido no crit hit chance).
  return 10 + Math.max(0, playerCritChancePct(p) - 5);
}

/* Dano crítico extra em % usado no critical heal: as mesmas fontes do
 * golpe crítico (10% intrínseco + Strike) + Transcendence ativa. */
function criticalHealExtraPct(p) {
  let extra = playerCritExtraPct(p);
  if (typeof forgeTranscendenceDamagePct === "function") {
    extra += forgeTranscendenceDamagePct(p, Date.now());
  }
  return extra;
}

/* Rola o critical heal: { crit, extraPct }. Retorna crit=false quando o
 * personagem não pode (não é druid), a chance é 0 ou o roll falhou. */
function tryCriticalHeal(p) {
  if (!criticalHealEnabled(p)) return { crit: false, extraPct: 0 };
  const chance = criticalHealChancePct(p);
  if (chance <= 0) return { crit: false, extraPct: 0 };
  if (Math.random() * 100 >= chance) return { crit: false, extraPct: 0 };
  return { crit: true, extraPct: criticalHealExtraPct(p) };
}

/* Cura: spell primeiro, depois runa/pocao.
 *
 * Cooldowns do 15.x, como no cliente oficial:
 *   - magia de cura: trava por 1s o caminho de MAGIA (healCd) — e o grupo
 *     Healing — alem do cooldown proprio da spell;
 *   - potion: trava por 1s TODAS as potions (potionCd), mas NAO trava
 *     magia: no Tibia da para beber a potion e soltar exura no mesmo segundo.
 */
function tryHeal(c, p, now) {
  if (typeof playerIsFeared === "function" && playerIsFeared(p)) return false;
  const max = maxStats(p);
  const pct = (p.hp / max.hp) * 100;
  const spellAt = p.config.healSpellAt === undefined ? (p.config.healAt || 90) : p.config.healSpellAt;
  const itemAt = p.config.healItemAt === undefined ? (p.config.healAt || 90) : p.config.healItemAt;
  // healSpellAt guarda só o último input editado — a janela precisa abrir
  // também no maior "at" configurado na lista, senão a spell mais alta morre.
  const listMaxAt = Array.isArray(p.config.healSpells)
    ? p.config.healSpells.reduce((m, c) => Math.max(m, Number(c && c.at) || 0), 0) : 0;
  if (pct > Math.max(spellAt, itemAt, listMaxAt)) return false;

  // 1. magia de cura: HEAL CONDITION — percorre a lista de spells configurada
  // (healSpells) ordenada por threshold crescente. A primeira cuja % de HP seja
  // atingida, que a vocação possa usar, que tenha mana e que esteja fora de
  // cooldown é lançada. Se a mais forte estiver em cooldown, o Helper cai
  // para a próxima da condição, respeitando o cooldown global healCd (1s).
  if (!(entCd(c, p, "healCd") > now)) {
    const spells = Array.isArray(p.config.healSpells) ? p.config.healSpells.slice() : [];
    // compat com saves antigos que ainda usam healSpell/healSpellAt
    if (!spells.length && p.config.healSpell && SPELLS[p.config.healSpell]) {
      spells.push({ id: p.config.healSpell, at: p.config.healSpellAt || p.config.healAt || 90 });
    }
    spells.sort((a, b) => (a && a.at || 99) - (b && b.at || 99));
    let chosenHeal = null;
    for (const cfg of spells) {
      if (!cfg || !cfg.id || pct > (cfg.at || 99)) continue;
      const idCura = cfg.id;
      const s = SPELLS[idCura];
      if (!s || s.type !== "heal") continue;
      const friendOnly = typeof healFriendSpells === "function" && healFriendSpells(p).includes(idCura);
      if (friendOnly) continue;
      const allowed = typeof spellForVoc === "function" ? spellForVoc(s, p.voc) : s.vocs.indexOf(p.voc) !== -1;
      if (!allowed || p.level < s.lvl || p.mp < s.mana || !cdReady(p, idCura, now)) continue;
      chosenHeal = [idCura, s];
      break;
    }

    if (chosenHeal) {
      const [idCura, s] = chosenHeal;
      let amount = Math.max(1, rollSpell(p, s));
      // Weapon Proficiency: skill% como cura flat nas spells de cura
      // (perk Healing Skill Percentage — soma statLevel * % ao final).
      if (typeof proficiencyTotals === "function") {
        const prt = proficiencyTotals(p);
        for (const sk in prt.skillPctHeal) {
          const lvl = (sk === "magic")
            ? ((typeof effMagic === "function") ? effMagic(p) : (p.ml || 0))
            : ((typeof effSkill === "function") ? effSkill(p, sk)
               : (p.skills ? p.skills[sk] || 0 : 0));
          amount += Math.ceil(lvl * prt.skillPctHeal[sk]);
        }
      }
      // Augment "base healing" (TibiaWiki): +% sobre a cura base da spell,
      // antes de stances/crítico (regra oficial de 17/05/2024).
      if (typeof augmentTotals === "function") {
        const augCura = augmentTotals(p, idCura);
        if (augCura.baseHeal > 0) {
          amount = Math.max(1, Math.floor(amount * (1 + augCura.baseHeal / 100)));
        }
      }
      // stances 15.25: Sharpshooter ativa reduz 25% a cura CONJURADA do
      // paladin; Shared Conservation soma 10% de autocura
      if (typeof stanceTotals === "function") {
        const stH = stanceTotals(p);
        if (stH.healMul !== 1) amount = Math.max(1, Math.floor(amount * stH.healMul));
        if (stH.healSelf) amount = Math.max(1, Math.floor(amount * (1 + stH.healSelf)));
      }
      // Critical Heal (Vocation Adjustments 2026): o Druid com Blessing of
      // the Grove usa a chance de Critical Hit e o dano crítico extra do
      // personagem para curar além do normal.
      let ch = { crit: false, extraPct: 0 };
      if (typeof tryCriticalHeal === "function") ch = tryCriticalHeal(p);
      if (ch.crit && ch.extraPct > 0) {
        amount = Math.max(1, Math.floor(amount * (1 + ch.extraPct / 100)));
      }
      // Wheel of Destiny: cura % da magia (upgrade da wheel) + cura global
      if (typeof wheelApplySpellBoost === "function" && p.wheel) {
        const _wh = wheelApplySpellBoost(p, idCura);
        if (_wh.healPct) amount = Math.max(1, Math.floor(amount * (1 + _wh.healPct / 100)));
      }
      if (typeof wheelHealMul === "function" && p.wheel) {
        amount = Math.max(1, Math.floor(amount * wheelHealMul(p)));
      }
      // Wheel of Destiny: reducao de custo de mana (%) da cura
      let _curaMana = s.mana;
      if (typeof wheelApplySpellBoost === "function" && p.wheel) {
        const _wm = wheelApplySpellBoost(p, idCura);
        if (_wm.manaPct) _curaMana = Math.max(0, Math.round(s.mana * (1 - _wm.manaPct / 100)));
        if (_wm.manaFlat) _curaMana = Math.max(0, _curaMana - _wm.manaFlat);
      }
      cdStart(p, idCura, s, now);
      if (typeof forgeTryMomentum === "function") {
        const momentum = forgeTryMomentum(p, now);
        if (momentum) c.events.push({ t: "buff", nome: "Momentum", whoId: String(p.id || "") });
      }
      p.mp -= _curaMana;
      addManaSpent(p, combatManaSkillGain(c, _curaMana));
      p.hp = Math.min(max.hp, p.hp + amount);
      entCdSet(c, p, "healCd", now + 1000);
      c.events.push({ t: "heal", amount: amount, targetId:p.id||"player", spell: s.name, crit: ch.crit, critExtraPct: ch.extraPct });
      c.events.push({ t: "say", text: spellWords(idCura, s) });
      return true;
    }
  }
  // 2. item/runa/potion de cura: usa apenas se HP estiver no limite de item
  //    e se as potions nao estiverem no cooldown compartilhado de 1s.
  //    "NÃO USAR POTIONS" (helper) desliga este bloco inteiro.
  if (!p.config.noHealthPotions && !p.config.noPotions && p.config.useRunes && pct <= itemAt && !(entCd(c, p, "potionCd") > now)) {
    let best = null;
    const selectedHealSupply = p.config.healSupply;
    if (selectedHealSupply) {
      const s = SUPPLIES[selectedHealSupply];
      if (s && s.type === "heal" && canRechargeSupply(p, selectedHealSupply))
        best = selectedHealSupply;
    } else {
      for (const slug of supplyStockSlugs(p)) {
        const s = SUPPLIES[slug];
        if (!s || s.type !== "heal" || !canRechargeSupply(p, slug)) continue;
        if (!best || s.tier > SUPPLIES[best].tier) best = slug;
      }
    }
    if (best) {
      const s = SUPPLIES[best];
      if (!consumeSupplyCharge(c, p, best)) return false;
      const pw = supplyPower(s, p.level);
      // potion de HP que tambem da mana (spirit/great spirit) restaura os
      // dois no mesmo gole — no canary potions.lua as spirit fazem as duas
      // rolagens. Antes a mana extra era ignorada pelo motor.
      let manaAmount = 0;
      if (s.mana) {
        manaAmount = Math.floor(s.mana[0] + Math.random() * (s.mana[1] - s.mana[0]));
        p.mp = Math.min(max.mp, p.mp + manaAmount);
      }
      let amount = Math.floor(pw[0] + Math.random() * (pw[1] - pw[0]));
      // Shared Conservation (15.25): +10% de autocura vale tambem para
      // potion/runa usada em si mesmo
      if (typeof stanceTotals === "function" && stanceTotals(p).healSelf) {
        amount = Math.max(1, Math.floor(amount * (1 + stanceTotals(p).healSelf)));
      }
      // Critical Heal (2026): a runa de cura (UH/IH) e uma magia de cura
      // conjurada — o Druid com Blessing of the Grove critica ela também.
      // Potions NÃO críticam (como no oficial).
      let chR = { crit: false, extraPct: 0 };
      if (s.kind === "rune" && typeof tryCriticalHeal === "function") {
        chR = tryCriticalHeal(p);
        if (chR.crit && chR.extraPct > 0) {
          amount = Math.max(1, Math.floor(amount * (1 + chR.extraPct / 100)));
        }
      }
      // Wheel of Destiny: cura global (revelation)
      if (typeof wheelHealMul === "function" && p.wheel) {
        amount = Math.max(1, Math.floor(amount * wheelHealMul(p)));
      }
      p.hp = Math.min(max.hp, p.hp + amount);
      // potion trava TODAS as potions por 1s; runa de cura (UH/IH) nao bebe,
      // entao usa o cooldown de runa e mantem o healCd antigo
      if (s.kind === "rune") entCdSet(c, p, "healCd", now + 1000);
      else entCdSet(c, p, "potionCd", now + 1000);
      // icone do item na barra de cooldown (oficial: potion/runa de cura
      // aparecem com o cooldown de 1s)
      if (typeof cdItemStart === "function") cdItemStart(p, best, 1000, now);
      if (typeof forgeTryMomentum === "function") {
        const momentum = forgeTryMomentum(p, now);
        if (momentum) c.events.push({ t: "buff", nome: "Momentum", whoId: String(p.id || "") });
      }
      c.events.push({ t: "heal", amount: amount, targetId:p.id||"player", rune: s.name,
                      mana: manaAmount, supply: best, drunk: s.kind !== "rune",
                      crit: chR.crit, critExtraPct: chR.extraPct });
      // o famoso "Aahhh..." do Tibia: beber potion NAO fala o nome do item;
      // runa continua anunciando o nome (el e uma conjuracao, nao um gole)
      if (s.kind === "rune") {
        c.events.push({ t: "say", text: s.name.toLowerCase(), supply: true, icon: best });
      } else {
        c.events.push({ t: "say", text: "Aahhh...", supply: true, drunk: 1, icon: best });
      }
      return true;
    }
  }
  return false;
}

/* Mantem o buff de vocacao ativo (Virtude do Monk, Protector do Knight,
 * Divine Dazzle do Paladin). O jogador escolhe qual no Helper. */
/* Lanca a magia de velocidade quando ela nao esta ativa.
 *
 * Fica separada do tryBuff porque este so aceita UM buff (o escolhido em
 * p.config.buff, que e a Virtude do monk ou o Protector do knight). Haste
 * nao deve competir por esse slot: no Tibia o jogador mantem as duas coisas
 * ao mesmo tempo. SO lanca a magia escolhida em p.config.hasteSpell no
 * helper (sem selecao, o personagem nao usa velocidade sozinho).
 */
function tryHaste(c, p, now) {
  if (typeof playerIsFeared === "function" && playerIsFeared(p)) return false;
  if (typeof HASTEDATA === "undefined") return false;
  if (p.config && p.config.autoHaste === false) return false;
  // SO usa velocidade quando o jogador escolheu uma magia no helper
  // (p.config.hasteSpell). Antes o tryHaste pegava a MELHOR haste
  // disponivel sozinho e o paladin lancava utamo tempo san / Swift Foot
  // sem ter configurado nada — a UI dizia "sem seleção não usa", mas o
  // codigo nao respeitava.
  const escolhida = p.config && p.config.hasteSpell;
  if (!escolhida || !SPELLS[escolhida]) return false;
  if (entCd(c, p, "hasteCd") > now) return false;
  // ja tem uma ativa? nao gasta mana de novo
  if (typeof hasteAtiva === "function" && hasteAtiva(p, now)) return false;

  const sp = SPELLS[escolhida];
  if (typeof spellForVoc === "function" ? !spellForVoc(sp, p.voc)
      : (sp.vocs && sp.vocs.indexOf(p.voc) === -1)) return false;
  if (p.level < (sp.lvl || 1) || p.mp < sp.mana) return false;
  if (!cdReady(p, escolhida, now)) return false;

  p.mp -= sp.mana;
  addManaSpent(p, combatManaSkillGain(c, sp.mana));
  cdStart(p, escolhida, sp, now);
  if (typeof forgeTryMomentum === "function") {
    const momentum = forgeTryMomentum(p, now);
    if (momentum) c.events.push({ t: "buff", nome: "Momentum", whoId: String(p.id || "") });
  }
  if (!p.buffs) p.buffs = {};
  p.buffs[escolhida] = now + (HASTEDATA[escolhida].dur || 30000);
  entCdSet(c, p, "hasteCd", now + 2000);
  c.events.push({ t: "say", text: spellWords(escolhida, sp) });
  c.events.push({ t: "buff", nome: HASTEDATA[escolhida].nome || sp.name });
  return true;
}

function tryBuff(c, p, now) {
  if (typeof playerIsFeared === "function" && playerIsFeared(p)) return false;
  if (typeof BUFFS === "undefined") return false;
  const chave = p.config && p.config.buff;
  if (!chave || !BUFFS[chave]) return false;
  if (hasBuff(p, chave, now)) return false;
  if (entCd(c, p, "buffCd") > now) return false;
  const s = SPELLS[chave];
  if (!s) return false;
  if (typeof spellForVoc === "function" ? !spellForVoc(s, p.voc)
      : (s.vocs && s.vocs.indexOf(p.voc) === -1)) return false;
  if (p.level < (s.lvl || 1) || p.mp < s.mana) return false;
  if (!cdReady(p, chave, now)) return false;
  p.mp -= s.mana;
  addManaSpent(p, combatManaSkillGain(c, s.mana));
  cdStart(p, chave, s, now);
  if (typeof forgeTryMomentum === "function") {
    const momentum = forgeTryMomentum(p, now);
    if (momentum) c.events.push({ t: "buff", nome: "Momentum", whoId: String(p.id || "") });
  }
  applyBuff(p, chave, now);
  entCdSet(c, p, "buffCd", now + Math.max(1000, s.cd || 2000));
  c.events.push({ t: "say", text: spellWords(chave, s) });
  c.events.push({ t: "buff", nome: BUFFS[chave].nome });
  return true;
}

/* Usa a magia de cura de condition (exana ...) quando o jogador esta
 * sofrendo um efeito e conhece a magia. Prioriza o efeito mais nocivo. */
const CURE_ORDEM = ["cursed", "fire", "energy", "bleed", "poison", "freezing"];

function tryCureCondition(c, p, now) {
  // Exana só é automática quando o jogador habilitar explicitamente essa
  // automação; sem isso nenhuma magia não marcada no Helper é conjurada.
  if (typeof playerIsFeared === "function" && playerIsFeared(p)) return false;
  if (!p.config || !p.config.autoCure) return false;
  if (!p.conditions) return false;
  if (entCd(c, p, "cureCd") > now) return false;
  for (const tipo of CURE_ORDEM) {
    if (!p.conditions[tipo]) continue;
    const def = CONDITIONS[tipo];
    if (!def.cure) continue;
    const s = SPELLS[def.cure];
    if (!s) continue;
    if (typeof spellForVoc === "function" ? !spellForVoc(s, p.voc)
        : (s.vocs && s.vocs.indexOf(p.voc) === -1)) continue;
    if (p.level < (s.lvl || 1) || p.mp < s.mana) continue;
    if (!cdReady(p, def.cure, now)) continue;
    p.mp -= s.mana;
    addManaSpent(p, combatManaSkillGain(c, s.mana));
    cdStart(p, def.cure, s, now);
    if (typeof forgeTryMomentum === "function") {
      const momentum = forgeTryMomentum(p, now);
      if (momentum) c.events.push({ t: "buff", nome: "Momentum", whoId: String(p.id || "") });
    }
    clearCondition(p, tipo);
    entCdSet(c, p, "cureCd", now + 1000);
    c.events.push({ t: "say", text: spellWords(def.cure, s) });
    c.events.push({ t: "cured", tipo: tipo, nome: def.nome });
    return true;
  }
  return false;
}

/* Existe alguma forma de cura disponivel agora? (spell com mana ou runa) */
function canHeal(c, p) {
  const spells = Array.isArray(p.config.healSpells) ? p.config.healSpells.slice() : [];
  if (!spells.length && p.config.healSpell && SPELLS[p.config.healSpell]) {
    spells.push({ id: p.config.healSpell, at: p.config.healSpellAt || p.config.healAt || 90 });
  }
  for (const cfg of spells) {
    if (!cfg || !cfg.id) continue;
    const s = SPELLS[cfg.id];
    if (s && s.type === "heal"
        && (typeof spellForVoc === "function" ? spellForVoc(s, p.voc) : s.vocs.indexOf(p.voc) !== -1) &&
        p.level >= s.lvl && p.mp >= s.mana) return true;
  }
  if (p.config.useRunes) {
    if (p.config.healSupply) {
      const s = SUPPLIES[p.config.healSupply];
      if (s && s.type === "heal" && canRechargeSupply(p, p.config.healSupply)) return true;
    } else {
      for (const slug of supplyStockSlugs(p)) {
        const s = SUPPLIES[slug];
        if (s && s.type === "heal" && canRechargeSupply(p, slug)) return true;
      }
    }
  }
  return false;
}

/*
 * Legado: antes havia restock automático a cada 15s, que gastava o gold sem
 * ação direta do jogador. Agora supplies são itens reais: só desconta gold
 * quando o estoque selecionado chega a 0 e uma unidade precisa ser comprada
 * no uso.
 */
function autoRestock() {
  return 0;
}

/* Repoe mana com potions.
 *
 * Antes esta funcao nao tinha cooldown NENHUM: como combate roda em ticks
 * de 100ms, uma mana potion era bebida a cada tick enquanto a mana estivesse
 * abaixo do limite — 10 goles por segundo. No Tibia a potion trava todas as
 * potions por 1s (o mesmo potionCd da cura de item), entao uma mana potion
 * por segundo e o maximo. */
/* EXETA AMP RES / EXETA RES (Chivalrous Challenge / Challenge) do Knight.
 * Marca os monstros ao alcance para focarem o knight e, como o Challenge do
 * Tibia, os marcados causam 20% MENOS dano a ele. Exeta res marca 1 (o mais
 * próximo); exeta amp res marca TODOS ao alcance (7 SQM). Os dois são
 * ligados/desligados na aba Ataque do Helper (p.config.exetaRes /
 * p.config.exetaAmpRes) e PODEM ficar ligados juntos — o amp res tem
 * prioridade e o exeta res cobre quando ele está em cooldown. */
function tryChallenge(c, p, now) {
  now = now || Date.now();
  if (typeof playerIsFeared === "function" && playerIsFeared(p)) return false;
  if (!c || !c.mobs || !c.mobs.length) return false;
  // só knight (e elite knight)
  if (p.voc !== "knight" && p.voc !== "elite knight") return false;
  const cfg = p.config || {};
  // MODO BOX: o knight na formação SEMPRE casta os dois (exeta res + amp
  // res) — faz parte da função dele na box (pedido do dono). O modo pode
  // vir do modal de instância (c.huntMode).
  const boxForca = cfg.attackMode === "box" ||
    (typeof formationMode === "function" && formationMode(c, { p: p }) === "box");
  const useAmp = !!cfg.exetaAmpRes || boxForca;
  const useRes = !!cfg.exetaRes || boxForca;
  if (!useAmp && !useRes) return false;
  const ids = useAmp ? ["exeta-amp-res", useRes ? "exeta-res" : null]
                     : ["exeta-res"];
  for (const id of ids) {
    if (!id) continue;
    const s = (typeof SPELLS !== "undefined") ? SPELLS[id] : null;
    if (!s || p.level < s.lvl || p.mp < s.mana) continue;
    if (typeof cdReady === "function" && !cdReady(p, id, now)) continue;
    if (doChallengeCast(c, p, now, id, s)) return true;
  }
  return false;
}

/* Casta a spell de challenge escolhida (exeta res = 1 alvo; exeta amp res =
 * TODOS ao alcance) e emite os eventos com o efeito oficial de cada uma. */
function doChallengeCast(c, p, now, id, s) {
  const amp = id === "exeta-amp-res";
  const caster = (c.players || []).find((ent) => ent && ent.p === p) ||
    (c.players || []).find((ent) => String(ent && (ent.id || (ent.p && ent.p.id))) === String(p && p.id)) ||
    c.player || { x: 0.18, y: 0.62 };
  const casterId = String(caster.id || (p && p.id) || "");
  const pl = caster;
  let marcou = 0;
  for (const m of c.mobs) {
    if (m.hp <= 0) continue;
    const d = (pl.cx !== undefined && m.cx !== undefined &&
               typeof sqmDistance === "function")
      ? sqmDistance(pl, m) : 1;
    if (d > (s.range || 7)) continue;
    // pedido do dono (v24): o exeta RES também pega TODOS os monstros ao
    // alcance (antes marcava só 1)
    m.challengedUntil = now + 10000;   // 10s de Challenge
    m.challengeTargetId = casterId;
    m.targetId = casterId;
    if (caster && caster.p) m.target = caster;
    // Amp Res força melee em todo marcado (Chivalrous Challenge).
    if (amp) m.forceMeleeUntil = now + 10000;
    // A animação do Chivalrous Challenge é aplicada em CADA alvo marcado.
    if (c.events) c.events.push({ t: "challenge-target", x: m.x, y: m.y,
      screen: true, amp: amp, targetId: String(m.id), whoId: casterId });
    marcou++;
  }
  if (!marcou) return false;

  p.mp -= s.mana;
  if (typeof addManaSpent === "function") addManaSpent(p, s.mana);
  if (typeof cdStart === "function") cdStart(p, id, s, now);
  c.events.push({ t: "challenge", x: pl.x, y: pl.y, screen: true,
                  count: marcou, spell: s.name, id: id });
  c.events.push({ t: "say", text: s.words || (amp ? "exeta amp res" : "exeta res") });
  return true;
}

function tryMana(c, p, now) {
  now = now || Date.now();
  if (typeof playerIsFeared === "function" && playerIsFeared(p)) return false;
  if (entCd(c, p, "potionCd") > now) return false;
  // Magic Shield (utamo vita): a POOL do escudo NÃO sobe com potion — só
  // recast. A mana do personagem (p.mp) continua bebendo normalmente, senão
  // o mage fica com HP cheio + 0 mana e não consegue atacar. Energy Ring
  // drena p.mp no dano: potions são ainda mais necessárias.
  const max = maxStats(p);
  const manaAt = (p.config.manaAt === undefined ? 50 : p.config.manaAt) / 100;
  if (p.mp > max.mp * manaAt) return false;
  // "NÃO USAR POTIONS MANA" (helper) — noManaPotions / noPotions true = OFF
  if (p.config.noManaPotions || p.config.noPotions) return false;
  // Só 1 tipo ativo: sem seleção explícita, não bebe (sem fallback auto).
  const slug0 = p.config.manaSupply;
  if (!slug0) return false;
  // Seleção vedada pela vocação/nível (config antiga/bugada): cai na
  // melhor potion de mana que o char pode beber — paridade com o
  // authoritative engine (EK com ultimate-mana-potion não pode secar).
  let cands = [slug0];
  if (typeof suppliesOf === "function") {
    const alts = suppliesOf(p, "mana", true)
      .sort((a, b) => supplyRefPower(b[1]) - supplyRefPower(a[1]))
      .map((x) => x[0]);
    cands = (typeof supplyAllowed === "function" && !supplyAllowed(p, slug0))
      ? alts : [slug0].concat(alts);
  }
  for (const slug of cands) {
    const s = SUPPLIES[slug];
    if (!s || !s.mana) continue;
    if (!(canRechargeSupply(p, slug) && consumeSupplyCharge(c, p, slug))) continue;
    const amount = Math.floor(s.mana[0] + Math.random() * (s.mana[1] - s.mana[0]));
    p.mp = Math.min(max.mp, p.mp + amount);
    // spirit tambem cura HP no mesmo gole
    let healAmount = 0;
    if (s.both && s.heal) {
      healAmount = Math.floor(s.heal[0] + Math.random() * (s.heal[1] - s.heal[0]));
      p.hp = Math.min(max.hp, p.hp + healAmount);
    }
    entCdSet(c, p, "potionCd", now + 1000);   // cooldown por personagem (party combat)
    if (typeof cdItemStart === "function") cdItemStart(p, slug, 1000, now);
    if (typeof forgeTryMomentum === "function") {
      const momentum = forgeTryMomentum(p, now);
      if (momentum) c.events.push({ t: "buff", nome: "Momentum", whoId: String(p.id || "") });
    }
    c.events.push({ t: "mana", amount: amount, supply: slug,
                    heal: healAmount, drunk: 1 });
    // o gole do Tibia: "Aahhh..." — nunca o nome da potion
    c.events.push({ t: "say", text: s.kind === "food" ? "Munch." : "Aahhh...",
                    supply: true, drunk: 1, icon: s.kind === "food" ? null : slug });
    return true;
  }
  return false;
}

/* Monstro ataca o jogador */
/* Fala periodica do monstro, portada do Monster::onThinkYell do Canary.
 *
 * O servidor acumula o tempo desde a ultima checagem em yellTicks; quando
 * passa de yellSpeedTicks (o `interval` do monster.voices), zera o contador
 * e faz UMA rolagem de yellChance. Passando, sorteia uma fala do vetor e a
 * envia como TALKTYPE_MONSTER_YELL (`yell = true`) ou TALKTYPE_MONSTER_SAY.
 *
 * Detalhe que importa: o contador zera mesmo quando a rolagem falha, entao
 * a criatura nao "acumula" chance ao longo do tempo.
 */
function monsterThinkYell(mob, dt) {
  const v = mob.def && mob.def.voices;
  if (!v || !v.list || !v.list.length) return;
  const intervalo = v.int || 5000;
  if (!intervalo) return;
  mob.yellTicks = (mob.yellTicks || 0) + dt;
  if (mob.yellTicks < intervalo) return;
  mob.yellTicks = 0;
  // uniform_random(1, 100) <= chance
  if ((v.ch || 0) < Math.floor(Math.random() * 100) + 1) return;
  const fala = v.list[Math.floor(Math.random() * v.list.length)];
  if (!fala) return;
  if (typeof creatureSay === "function") {
    creatureSay(mob, fala.t,
                fala.y ? TALK.MONSTER_YELL : TALK.MONSTER_SAY);
  }
}

/* ================================================================== skills *
 * Habilidades do monstro, do .lua da criatura (MONSTERDATA.skills e
 * defSkills — o tools/import_monsters.py le os blocos attacks/defenses).
 *
 * Cada habilidade rola UMA vez por intervalo proprio (spell:interval do
 * .lua), como no Canary — o acumulador por skill fica em mob.skillAccs
 * (paridade com runMobSkills do servidor). O corpo-a-corpo segue no tick
 * do attackSpeed, desacoplado das skills.
 *
 * O que cada campo significa (espelha os parametros do spell:... do lua):
 *   el     elemento (CombatType)
 *   min/max faixa de dano, ou de cura nas defensivas
 *   int    intervalo proprio (spell:interval)
 *   ch     chance por turno (spell:chance)
 *   range  alcance do arremesso (spell:range)
 *   radius raio da explosao (spell:radius): sem `alvo` explode NO MONSTRO
 *          (a GFB do demon), com `alvo` explode NO JOGADOR
 *   length onda que sai do monstro na direcao do alvo (spell:length/spread)
 *   fx     efeito no impacto (COMBAT_PARAM_EFFECT)
 *   miss   arremessavel (COMBAT_PARAM_DISTANCEEFFECT)
 *   n      nome da condition/efeito (texto do spell:name)
 *
 * Removido a pedido do jogador:
 *   - "invisible": nao existe mais invisibilidade no jogo, entao o utana
 *     vid dos monstros (warlock, stalker...) nunca e usado;
 *   - fuga com hp baixo (runHealth/runAt): ver gridai.js.
 * Sem correspondente num idle solo (habilidade ignorada, documentado):
 *   - summon/challenge/outfit: o import nao guarda quem seria invocado e
 *     a arena segue o proprio respawn;
 *   - debuffs de stat (speed/drunk): o conditions do jogador cobre so
 *     dano no tempo — a habilidade entra so com a animacao oficial.
 * ===================================================================== */

/* Alcance da habilidade em SQM (o canUseAttack compara Chebyshev).
 *
 *  - range explicito > 0  -> usa o range (teto 7, alcance do grid)
 *  - length (onda)        -> comprimento da onda
 *  - radius (explosao)    -> raio (o dano da explosao centrada no mob so
 *                            acerta dentro do raio — checado no mobSkillHit)
 *  - range ausente        -> alcance de ATAQUE do proprio monstro
 *                            (monsterRangeSQM): monstro melee so acerta de
 *                            colado (1 SQM), monstro ranged mantem o alcance
 *                            dele. O "range == 0 = sem limite" do Canary
 *                            deixava o hit melee basico de muitos monstros
 *                            acertar o jogador de qualquer distancia.
 */
function mobSkillRangeSQM(sk, mob) {
  if ((sk.range || 0) > 0) return Math.min(7, sk.range);
  if (sk.areaPattern && sk.areaPattern.length) return sk.areaPattern.length;
  if (sk.length) return sk.length;                    // onda
  if (sk.radius) return Math.max(1, sk.radius);       // explosao (propria ou no alvo)
  if (sk.range === undefined || sk.range === null) {
    // Sem range declarado: usa o alcance de ataque do monstro (melee = 1).
    return typeof monsterRangeSQM === "function"
      ? monsterRangeSQM(mob || { def: {} }) : 1;
  }
  return 1;                                           // sem dado: colado
}

/* Faixa min/max do dado do .lua (dano ou cura). */
function mobSkillRoll(sk) {
  const mn = sk.min || 0, mx = sk.max === undefined ? mn : sk.max;
  return mn + Math.floor(Math.random() * (mx - mn + 1));
}

/* Matriz oficial do Canary (AreaCombat::setupArea(radius)): o valor de cada
 * celula e a "distancia" ao centro num grid 13x13. A explosao de raio r
 * cobre as celulas com valor 1..r — o CIRCULO do servidor (diamante com
 * cantos cortados). Antes o jogo pintava um QUADRADO cheio (Chebyshev), e
 * era isso que deixava a death explosion do grimeleech e cia "quadrada". */
const SKILL_RADIUS_GRID = [
  [0, 0, 0, 0, 0, 0, 8, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 0, 8, 8, 7, 8, 8, 0, 0, 0, 0],
  [0, 0, 0, 8, 7, 6, 6, 6, 7, 8, 0, 0, 0],
  [0, 0, 8, 7, 6, 5, 5, 5, 6, 7, 8, 0, 0],
  [0, 8, 7, 6, 5, 4, 4, 4, 5, 6, 7, 8, 0],
  [0, 8, 6, 5, 4, 3, 2, 3, 4, 5, 6, 8, 0],
  [8, 7, 6, 5, 4, 2, 1, 2, 4, 5, 6, 7, 8],
  [0, 8, 6, 5, 4, 3, 2, 3, 4, 5, 6, 8, 0],
  [0, 8, 7, 6, 5, 4, 4, 4, 5, 6, 7, 8, 0],
  [0, 0, 8, 7, 6, 5, 5, 5, 6, 7, 8, 0, 0],
  [0, 0, 0, 8, 7, 6, 6, 6, 7, 8, 0, 0, 0],
  [0, 0, 0, 0, 8, 8, 7, 8, 8, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 8, 0, 0, 0, 0, 0, 0],
];

function skillRadiusValue(dx, dy) {
  const row = SKILL_RADIUS_GRID[dy + 6];
  if (!row) return 0;
  return row[dx + 6] || 0;
}

/* Celulas de uma explosao de raio r: o circulo oficial do Canary
 * (diamante com cantos cortados), centrado em (cx0, cy0). */
function skillRadiusCells(cx0, cy0, r) {
  const out = [];
  r = Math.max(0, r | 0);
  for (let dy = -r; dy <= r; dy++)
    for (let dx = -r; dx <= r; dx++) {
      if (dx < -6 || dx > 6 || dy < -6 || dy > 6) continue;
      const v = skillRadiusValue(dx, dy);
      if (v > 0 && v <= r) out.push({ cx: (cx0 | 0) + dx, cy: (cy0 | 0) + dy });
    }
  return out;
}

/* A celula (px, py) esta dentro da explosao de raio r centrada em (cx0, cy0)?
 * Usado para o DANO: no servidor a explosao so acerta quem esta numa celula
 * coberta pelo formato — antes o dano usava Chebyshev (quadrado). */
function skillRadiusHas(cx0, cy0, r, px, py) {
  const dx = (px | 0) - (cx0 | 0);
  const dy = (py | 0) - (cy0 | 0);
  if (dx < -6 || dx > 6 || dy < -6 || dy > 6) return false;
  const v = skillRadiusValue(dx, dy);
  return v > 0 && v <= (r | 0);
}

/* Direcao cardinal da onda: a que o monstro ESTÁ VIRADO (sprite).
 * Sem dir válida, cai no eixo dominante até o alvo. */
function skillActorCell(ent, gw, gh) {
  let cx = Number(ent && ent.cx), cy = Number(ent && ent.cy);
  const w = Number(gw) || (typeof GRID_W !== "undefined" ? GRID_W : 30);
  const h = Number(gh) || (typeof GRID_H !== "undefined" ? GRID_H : 30);
  if (!Number.isFinite(cx))
    cx = Math.floor((Number(ent && ent.x) || 0.5) * w);
  if (!Number.isFinite(cy))
    cy = Math.floor((Number(ent && ent.y) || 0.5) * h);
  return {
    cx: Math.max(0, Math.min(w - 1, Math.round(cx))),
    cy: Math.max(0, Math.min(h - 1, Math.round(cy))),
  };
}
function skillCardinalVec(dir) {
  const d = String(dir || "").toLowerCase();
  if (d === "e") return { dx: 1, dy: 0 };
  if (d === "w") return { dx: -1, dy: 0 };
  if (d === "n") return { dx: 0, dy: -1 };
  if (d === "s") return { dx: 0, dy: 1 };
  return null;
}
function skillWaveDir(mob, pl, gw, gh) {
  // Se há alvo em combate, a magia sai na direção DELE. O mob.dir fica preso
  // no spawn/movimento (bosses parados tipo Jaul/Obujos nascem com dir "w"):
  // usar ele primeiro fazia ondas/beams irem para o lado errado — efeito
  // visual aparecia, mas o dano nunca era contabilizado (nada no alvo).
  if (pl) {
    const from = skillActorCell(mob, gw, gh), to = skillActorCell(pl, gw, gh);
    const dx = to.cx - from.cx, dy = to.cy - from.cy;
    if (dx !== 0 || dy !== 0) {
      if (Math.abs(dx) > Math.abs(dy)) return dx >= 0 ? { dx: 1, dy: 0 } : { dx: -1, dy: 0 };
      return dy > 0 ? { dx: 0, dy: 1 } : { dx: 0, dy: -1 };
    }
  }
  const faced = skillCardinalVec(mob && mob.dir);
  if (faced) return faced;
  const from2 = skillActorCell(mob, gw, gh), to2 = skillActorCell(pl, gw, gh);
  if (typeof areaDir === "function") {
    const d = areaDir(from2, to2);
    return d === "e" ? { dx: 1, dy: 0 } : d === "w" ? { dx: -1, dy: 0 }
      : d === "n" ? { dx: 0, dy: -1 } : { dx: 0, dy: 1 };
  }
  const dx = to2.cx - from2.cx, dy = to2.cy - from2.cy;
  if (Math.abs(dx) > Math.abs(dy)) return dx >= 0 ? { dx: 1, dy: 0 } : { dx: -1, dy: 0 };
  if (dy !== 0) return dy > 0 ? { dx: 0, dy: 1 } : { dx: 0, dy: -1 };
  return dx >= 0 ? { dx: 1, dy: 0 } : { dx: -1, dy: 0 };
}

/* Celulas de uma onda: mesma ancora/rotação das magias do jogador
 * (area.js): sai do caster na direção do alvo, pula o SQM de origem e
 * ABRE na ponta — AreaCombat::setupArea (length, spread) com a boca
 * longe, igual AREA_WAVE4. O loop antigo começava largo no caster. */
function skillWaveCells(mob, pl, len, spread, gw, gh) {
  const from = skillActorCell(mob, gw, gh);
  len = Math.max(1, len | 0);
  spread = spread | 0;
  const d = skillWaveDir(mob, pl, gw, gh);
  if (!spread && typeof areaCells === "function") {
    const mapped = areaCells("AREA_BEAM" + len, from, {
      cx: from.cx + d.dx, cy: from.cy + d.dy
    });
    if (mapped && mapped.length) return mapped;
  }
  const out = [];
  const cols = spread > 0 ? Math.floor((len - (len % spread)) / spread) * 2 + 1 : 1;
  const centro = Math.floor(cols / 2);
  let colSpread = cols;
  for (let y = 1; y <= len; y++) {
    const dist = len - y + 1;
    const minOff = cols - colSpread - centro;
    const maxOff = colSpread - 1 - centro;
    for (let h = minOff; h <= maxOff; h++) {
      out.push({
        cx: from.cx + d.dx * dist + (d.dy !== 0 ? h : 0),
        cy: from.cy + d.dy * dist + (d.dx !== 0 ? h : 0),
      });
    }
    if (spread > 0 && y % spread === 0) colSpread--;
  }
  return out;
}

/* O alvo esta numa celula coberta pela onda reta? (dano fiel ao servidor:
 * so acerta quem a onda realmente cruza). */
function skillWaveHas(mob, pl, len, spread, px, py, gw, gh) {
  const cells = skillWaveCells(mob, pl, len, spread, gw, gh);
  const k = (px | 0) + ":" + (py | 0);
  for (const q of cells) if (q.cx + ":" + q.cy === k) return true;
  return false;
}

/* Matriz direcional compacta para spells nomeadas do Canary. Cada linha do
 * pattern é um passo à frente do caster e contém offsets laterais. */
function skillPatternCells(mob, pl, pattern, gw, gh) {
  const out = [];
  const from = skillActorCell(mob, gw, gh);
  const d = skillWaveDir(mob, pl, gw, gh);
  for (let step = 0; step < (pattern || []).length; step++) {
    for (const side of pattern[step]) {
      out.push({
        cx: from.cx + d.dx * (step + 1) + (d.dy !== 0 ? side : 0),
        cy: from.cy + d.dy * (step + 1) + (d.dx !== 0 ? side : 0),
      });
    }
  }
  return out;
}

function skillPatternHas(mob, pl, pattern, px, py, gw, gh) {
  const key = (px | 0) + ":" + (py | 0);
  return skillPatternCells(mob, pl, pattern, gw, gh)
    .some((q) => q.cx + ":" + q.cy === key);
}

/* A animacao oficial da habilidade (area, onda ou impacto), sem dano. */
function mobSkillFx(c, mob, pl, sk) {
  const el = inferSkillElement(sk);
  const fx = sk.fx || (ELEMENTS[el] || ELEMENTS.physical).fx;
  const gw = c && c.gridW, gh = c && c.gridH;
  if (sk.areaPattern && sk.areaPattern.length) {
    c.events.push({ t: "areafx",
                    cells: skillPatternCells(mob, pl, sk.areaPattern, gw, gh),
                    fx: fx, screen: true });
    return;
  }
  if (sk.length) {
    // onda RETA saindo do monstro, boca na ponta — igual AREA_WAVE do player
    c.events.push({ t: "areafx",
                    cells: skillWaveCells(mob, pl, sk.length, sk.spread || 0, gw, gh),
                    fx: fx, screen: true });
    return;
  }
  if (sk.radius) {
    // com alcance+alvo a explosao cai NO JOGADOR; senao, no proprio monstro
    const centro = sk.alvo && (sk.range || 1) > 1 ? pl : mob;
    const cell = skillActorCell(centro, gw, gh);
    c.events.push({ t: "areafx",
                    cells: skillRadiusCells(cell.cx, cell.cy, sk.radius),
                    fx: fx, screen: true });
    return;
  }
  const noAlvo = !!sk.alvo || (sk.range || 1) > 1;
  const onde = noAlvo ? pl : mob;
  c.events.push({ t: "effect", x: onde.x, y: onde.y, fx: fx, screen: true,
                  projectile: noAlvo, sx: mob.x, sy: mob.y,
                  missile: sk.miss || ELEMENT_MISSILE[el] || null });
}

/* O dano da habilidade. O corpo-a-corpo passa por armor/defense/shielding
 * (meleeCombat do servidor); o dano de SPELL nao passa — o Combat executa
 * com block type None e o que segura o dano sao as RESISTENCIAS:
 * protection geral, protecao elemental de imbuement, redutores "dano
 * recebido" (Virtue/Protector/stances), a bolha do utamo vita, a Mantra
 * elementar do Monk e, no golpe letal, o Mana Buffer do 15.25 — na mesma
 * ordem em que o auto attack os aplica. */
function mobSkillHit(c, p, mob, sk, dmg) {
  // PARTY COMBAT: o dano da skill vai para a entidade que o monstro está
  // atacando (m.target) — rebate o save dela em `p` para as resistências.
  const tgt = (mob.target && mob.target.p && mob.target.p.hp > 0)
    ? mob.target : (c.player || null);
  const pl = tgt || c.player;
  if (tgt && tgt.p) p = tgt.p;
  const agora = Date.now();
  let raw = dmg;
  if (typeof greedBossOutgoingDamageMultiplier === "function")
    raw *= greedBossOutgoingDamageMultiplier(c, mob);
  if (typeof hatredBossOutgoingDamageMultiplier === "function")
    raw *= hatredBossOutgoingDamageMultiplier(c, mob, p);
  if (typeof rootkrakenBossOutgoingDamageMultiplier === "function")
    raw *= rootkrakenBossOutgoingDamageMultiplier(c, mob, p);
  if (typeof soulwarTaintDamageMultiplier === "function")
    raw *= soulwarTaintDamageMultiplier(c, p);
  // Tipos especiais de dano (TibiaWiki/Damage):
  //  - "mana drain": ataca a MANA (cor azul), não é reduzido por armor;
  //  - "life drain": remove HP (cor vermelha) e transfere ao atacante;
  //  - "agony": true damage, não pode ser mitigado nem reduzido.
  const nomeSk = String(sk.n || sk.name || "").toLowerCase();
  const ehManaDrain = /mana\s*drain|manadrain/i.test(nomeSk);
  const ehLifeDrain = /life\s*drain|lifedrain/i.test(nomeSk);
  const ehAgony = sk.el === "agony" || /agony/i.test(nomeSk);
  const tipoEl = ehManaDrain ? "manadrain" : ehLifeDrain ? "lifedrain" : inferSkillElement(sk);
  // Sap Strength (15.25): monstro marcado causa 10% menos — vale para todo
  // dano causado, nao so o auto attack (o debuff marca o ALVO, nao o golpe)
  if (mob.sapStrUntil && mob.sapStrUntil > agora) raw = Math.floor(raw * 0.9);
  const def0 = playerDefense(p);
  // Agony ignora TODAS as reduções (armor, proteção %, imbuement, mantra).
  if (!ehAgony) {
    // basic_attack físico (name=combat, sem área) usa armor/defense como melee.
    if (typeof skillUsesMeleeBlock === "function" && skillUsesMeleeBlock(sk)
        && typeof mitigate === "function") {
      raw = mitigate(raw, def0.armor, def0.defense, def0.shielding);
    }
    raw = raw * (1 - Math.min(0.7, def0.protection / 100));
    if (typeof imbProtection === "function") {
      const prot = imbProtection(p, tipoEl);
      if (prot > 0) raw = Math.max(1, Math.floor(raw * (1 - prot / 100)));
    }
    // Mitigation do jogador: reduz TODOS os tipos comuns por % (shielding +
    // def do escudo/spellbook/arma — TibiaWiki/Mitigation).
    if (typeof applyPlayerMitigation === "function") {
      raw = applyPlayerMitigation(p, tipoEl, raw);
    }
    // Resistência por ELEMENTO dos anéis/amuletos/equipamentos (TibiaWiki:
    // proteção física +80% do stone skin amulet, +20% terra do terra amulet
    // etc.). Aplica após a mitigation, como no client.
    if (raw > 0 && typeof applyPlayerResist === "function") {
      raw = applyPlayerResist(p, tipoEl, raw);
    }
    // Prey de DEFESA (TibiaWiki/Prey_System): −12~30% do dano recebido da
    // criatura alvo; o tempo da prey gasta um pouco extra a cada hit.
    if (raw > 0 && typeof preyDefenseBonus === "function") {
      const pDef = preyDefenseBonus(p, mob.slug);
      if (pDef > 0) {
        raw = Math.max(1, Math.floor(raw * (1 - pDef / 100)));
        if (typeof preyDefenseTickOnHit === "function") preyDefenseTickOnHit(p, mob.slug);
      }
    }



  }
  const bfd = typeof buffTotals === "function" ? buffTotals(p) : null;
  if (bfd && bfd.dmgReceived !== 1)
    raw = Math.max(1, Math.floor(raw * bfd.dmgReceived));
  if (typeof stanceTotals === "function") {
    const stD = stanceTotals(p).dmgReceived;
    if (stD !== 1) raw = Math.max(1, Math.floor(raw * stD));
  }
  if (typeof forgeIncomingDamageMul === "function") {
    const trMul = forgeIncomingDamageMul(p, agora);
    if (trMul !== 1) raw = Math.max(1, Math.floor(raw * trMul));
  }
  raw = Math.max(1, Math.floor(raw));
  // Avatares do Adventurer Group (Roost): crítico em TODOS os ataques.
  if (mob && mob.critAll) raw = Math.max(1, Math.round(raw * 1.3));
  if (c.buffs.shield && c.buffs.shield > 0) {
    const absorbed = Math.min(raw, c.buffs.shield);
    c.buffs.shield -= absorbed;
    raw -= absorbed;
  }
  // Agony (true damage): nem o mantra do Monk reduz.
  if (raw > 0 && !ehAgony && typeof mantraAbsorve === "function") {
    raw = mantraAbsorve(p, raw, tipoEl, c);



  }
  if (raw > 0 && typeof applyMagicShieldAbsorb === "function") {
    raw = applyMagicShieldAbsorb(c, p, raw, {
      el: tipoEl,
      x: pl.x, y: pl.y, sx: mob.x, sy: mob.y,
    });
  }
  if (raw > 0) {
    if ((p.voc === "sorcerer" || p.voc === "druid") && raw >= p.hp && p.hp > 0) {
      const excesso = raw - p.hp + 1;
      const taxa = (agora - (p.manaBufferAt || 0) >= 2000)
        ? Math.floor(maxStats(p).mp * 0.25) : 0;
      const custo = excesso * 8 + taxa;
      if (p.mp >= custo) {
        p.mp -= custo;
        p.hp = 1;
        if (taxa) p.manaBufferAt = agora;
        c.events.push({ t: "manabuffer", vida: excesso, mana: custo,
                        x: pl.x, y: pl.y, screen: true, sx: mob.x, sy: mob.y });
        return 0;
      }
    }
  }
  // Matriz nomeada/direcional (ex.: explosion wave e wave t das Cobras).
  if (sk.areaPattern && typeof skillPatternHas === "function" &&
      pl.cx !== undefined && mob.cx !== undefined) {
    if (!skillPatternHas(mob, pl, sk.areaPattern, pl.cx, pl.cy, c && c.gridW, c && c.gridH)) return 0;
  }
  // Explosao CENTRADA NO MONSTRO (radius sem `alvo`): o dano so entra se o
  // player estiver dentro do FORMATO OFICIAL (circulo do Canary, diamante
  // com cantos cortados) — antes usava sqmDistance (Chebyshev), que e um
  // QUADRADO cheio e deixava a death explosion do grimeleech "quadrada".
  if (sk.radius && !sk.alvo && typeof skillRadiusHas === "function" &&
      pl.cx !== undefined && mob.cx !== undefined) {
    if (!skillRadiusHas(mob.cx, mob.cy, sk.radius, pl.cx, pl.cy)) return 0;
  }
  // ONDA: o dano so entra se o alvo estiver numa celula coberta pela onda
  // RETA (a onda vai no eixo dominante; quem esta na diagonal fora dela
  // nao leva dano, como no servidor).
  if (sk.length && typeof skillWaveHas === "function" &&
      pl.cx !== undefined && mob.cx !== undefined) {
    if (!skillWaveHas(mob, pl, sk.length, sk.spread || 0, pl.cx, pl.cy, c && c.gridW, c && c.gridH)) return 0;
  }

  // condition aplicada pela magia (veneno/fogo/energia do *field e das
  // magias `condition` do .lua) — drena no tempo depois do impacto
  if (sk.cond && typeof CONDITIONS !== "undefined" && CONDITIONS[sk.cond]) {
    const dmgCond = sk.condDano ||
      Math.max(1, Math.round(raw * 0.25));
    applyCondition(p, sk.cond, dmgCond, 4);
    c.events.push({ t: "player-condition", tipo: sk.cond });
  }

  const bolt = !sk.radius && !sk.areaPattern && ((sk.range || 1) > 1 || !!sk.length);
  const miss = (sk.miss && (ELEMENT_MISSILE[sk.miss] || sk.miss)) ||
    ELEMENT_MISSILE[sk.el || "physical"] || null;
  if (raw <= 0) {
    c.events.push({ t: "block", x: pl.x, y: pl.y, sx: mob.x, sy: mob.y,
                    screen: true, mantra: true, fx: "block-hit",
                    projectile: bolt, missile: miss });
    return 0;
  }
  if (ehManaDrain) {
    // Mana Drain (TibiaWiki): perde MANA em vez de vida — cor azul.
    const mx = maxStats(p);
    const drenado = Math.min(p.mp, raw);
    p.mp = Math.max(0, p.mp - drenado);
    c.stats.taken += drenado;
    c.events.push({ t: "taken", dmg: drenado, el: "manadrain",
                    targetId:(tgt&&tgt.id)||(p&&p.id)||"player",
                    x: pl.x, y: pl.y, sx: mob.x, sy: mob.y, screen: true,
                    fx: sk.fx || null, projectile: bolt, missile: miss });
    if (drenado > 0 && mob.hp > 0) {
      // transferência: o dreno alimenta o atacante
      mob.hp = Math.min(mob.def.hp || mob.maxHp, mob.hp + Math.floor(drenado / 2));
    }
    return drenado;
  }
  if (mob.def && mob.def.name) p._lastHitBy = mob.def.name;
  p.hp -= raw;
  c.stats.taken += raw;
  if (tgt) tgt.taken = (tgt.taken || 0) + raw;
  if (ehLifeDrain && mob.hp > 0) {
    // Life Drain: remove HP e transfere ao atacante (cura o mob).
    mob.hp = Math.min(mob.def.hp || mob.maxHp, mob.hp + raw);
  }
  c.events.push({ t: "taken", dmg: raw, el: tipoEl,
                  targetId:(tgt&&tgt.id)||(p&&p.id)||"player",
                  x: pl.x, y: pl.y, sx: mob.x, sy: mob.y, screen: true,
                  // COMBAT_PARAM_EFFECT do .lua (fire-area, mort area,
                  // ice attack...) em vez do generico do elemento
                  fx: sk.fx || null,
                  projectile: bolt, missile: miss });
  if (typeof tryEbbFearOnHit === "function") tryEbbFearOnHit(c, p, mob);
  return raw;
}

/* O import só extrai name="melee" para `damage`. Monstros novos (naga,
 * makara...) declaram o basic_attack como name="combat"; o campo damage
 * vira max(skills) e um melee extra somaria a magia mais forte no mesmo
 * turno. */
function mobHasExtractedMelee(def) {
  def = def || {};
  const dmg = Number(def.damage) || 0;
  if (dmg <= 0) return false;
  if (def.noMelee) return false;
  if (def.hasMelee) return true;
  const skills = def.skills || [];
  if (!skills.length) return true;
  let skillMax = 0;
  for (let i = 0; i < skills.length; i++)
    skillMax = Math.max(skillMax, Number(skills[i].max) || 0);
  if (skillMax > 0 && dmg === skillMax) return false;
  return true;
}

function skillUsesMeleeBlock(sk) {
  if (!sk) return false;
  if ((sk.el || "physical") !== "physical") return false;
  if (sk.radius || sk.length || sk.areaPattern) return false;
  const n = String(sk.n || sk.name || "");
  if (n && n !== "combat") return false;
  return (Number(sk.max) || 0) > 0;
}

function inferSkillElement(sk) {
  const named = String((sk && (sk.n || sk.name)) || "").toLowerCase();
  const el = (sk && sk.el) || "physical";
  if (el !== "physical" || !named) return el;
  if (/death|mort/.test(named)) return "death";
  if (/water|splash|ice|frost|frigo/.test(named)) return "ice";
  if (/fire|flam/.test(named)) return "fire";
  if (/energy|electr/.test(named)) return "energy";
  if (/earth|poison|stone/.test(named)) return "earth";
  return el;
}

/* Rola a lista de habilidades do monstro (defensivas antes, na ordem do
 * servidor; depois ofensivas na ordem do .lua).
 *
 * IMPORTANTE — fiel ao Canary (Monster::commitCombatIntention): o servidor
 * NÃO para na primeira magia que passar na chance. Ele percorre TODAS as
 * attackSpells do .lua e cada uma rola a própria chance de forma
 * independente — todas as que passarem castam no mesmo turno. O basic
 * attack (chance=100) sempre passa, mas NÃO bloqueia as magias especiais
 * (era esse o bug: o jogo dava return na primeira skill e o naga-warrior,
 * makara etc. nunca usavam as magias).
 *
 * Devolve true quando QUALQUER habilidade entrou em cena — o corpo-a-corpo
 * (mobAttack) só roda se nenhuma skill da lista passar (monstros sem basic
 * attack ch=100 na lista). */
function mobCastSkill(c, p, mob, now, dt) {
  // PARTY COMBAT: o monstro ataca a entidade mais próxima (m.target), não
  // só o personagem ativo — todos na mesma instância levam dano de verdade.
  const tgt = (mob.target && mob.target.p && mob.target.p.hp > 0)
    ? mob.target : (c.player || null);
  if (tgt && tgt.p) p = tgt.p;
  if (mob.hp <= 0 || p.hp <= 0) return false;
  const def = mob.def || {};
  const skills = def.skills || [];
  const defS = def.defSkills || [];
  if (!skills.length && !defS.length) return false;
  const pl = tgt || c.player;
  if (!pl) return false;
  const dist = (pl.cx !== undefined && mob.cx !== undefined &&
                typeof sqmDistance === "function")
    ? sqmDistance(mob, pl) : 1;
  /* Canary: cada attackSpell tem o próprio timer e rola a chance UMA vez
   * por intervalo — paridade com o servidor (runMobSkills). Antes as
   * skills só rolavam no tick do melee e, ao falhar, re-rolavam todo
   * swing até passar. */
  if (!mob.skillAccs) mob.skillAccs = {};
  const stepDt = Math.max(0, Number(dt) || 0);
  const accRoll = (key, sk) => {
    const iv = Math.max(200, Number(sk.int) || 2000);
    mob.skillAccs[key] = (Number(mob.skillAccs[key]) || 0) + stepDt;
    if (mob.skillAccs[key] < iv) return false;
    mob.skillAccs[key] = 0;
    return true;
  };
  let usou = false;

  // ---- defensivas (o bloco defenses do .lua): cura propria.
  // Uma cura por turno (a primeira que passar) — suficiente para o idle.
  for (let i = 0; i < defS.length; i++) {
    const sk = defS[i];
    const key = "d" + i;
    if (!accRoll(key, sk)) continue;
    if (Math.random() * 100 >= (sk.ch === undefined ? 15 : sk.ch)) continue;
    if (sk.n === "healing") {
      if (mob.maxHp && mob.hp >= mob.maxHp) continue;   // vida cheia
      const cura = Math.max(0, mobSkillRoll(sk));
      if (!cura) continue;
      mob.hp = Math.min(mob.maxHp || (mob.hp + cura), mob.hp + cura);
      c.events.push({ t: "mobheal", x: mob.x, y: mob.y, targetId:mob.id, heal: cura,
                      fx: sk.fx || "magic-green", screen: true });
      usou = true;
    }
    // "speed" proprio: o import nao guarda duracao/magnitude do buff, e
    // inventar valor aqui quebraria a regra dos dados oficiais — ignorado.
  }

  // ---- ofensivas, na ordem do .lua. TODAS as que passarem na chance
  // castam (sem return no meio) — ver comentario do cabecalho.
  for (let i = 0; i < skills.length; i++) {
    const sk = skills[i];
    const key = "s" + i;
    if (!accRoll(key, sk)) continue;
    const nomeFx = sk.n || "";
    // removido a pedido: invisibilidade (warlock, stalker, ferumbras...)
    if (/invisib/i.test(nomeFx)) continue;
    // Summon genérico do Canary (ex.: Leiden invoca 1-2 Barkless Fanatic).
    // O skill carrega summonSlug/summonCount quando o import encontra o
    // <summon name="..."/> no XML do monstro. Espelho do servidor.
    // Suporte a multiplos slugs e limite maximo de summons vivos (ex.: Drume).
    if (/summon/i.test(nomeFx) && (sk.summonSlug || sk.summonSlugs) &&
        typeof spawnMobAt === "function" && c && c.huntMap) {
      const slugs = sk.summonSlugs && sk.summonSlugs.length ? sk.summonSlugs : [sk.summonSlug];
      const cap = Number(sk.summonMax) || 0;
      let current = 0;
      if (cap > 0 && c.mobs) {
        current = c.mobs.filter((m2) => m2 && m2.hp > 0 && m2.bossHelper &&
          slugs.indexOf(m2.slug) !== -1).length;
      }
      let count = Math.max(1, Number(sk.summonCount) || 1);
      if (cap > 0) count = Math.min(count, cap - current);
      const bx = Number.isFinite(Number(mob.cx)) ? Number(mob.cx) : Math.floor((c.gridW || 30) / 2);
      const by = Number.isFinite(Number(mob.cy)) ? Number(mob.cy) : Math.floor((c.gridH || 30) / 2);
      for (let n = 0; n < count; n++) {
        const slug = slugs.length > 1 ? slugs[Math.floor(Math.random() * slugs.length)] : slugs[0];
        spawnMobAt(c, String(slug), bx + ((n % 3) - 1), by + Math.floor(n / 3), { bossHelper: true, now: now });
      }
      if (count > 0) usou = true;
      continue;
    }
    // sem correspondente no idle solo: ver o cabecalho do bloco
    if (/summon|challenge|outfit|skill reducer|cancel invisib/i.test(nomeFx)) continue;
    // magias de nome com efeito implicito (o parser so pega o nome, sem
    // dano nem cond): "djinn electrify" eletrifica, "paralyze" congela o
    // passo. Sem correspondente (drunk, speed) entra so a animacao.
    if (!sk.cond && !sk.campo && !((sk.max || 0) > 0)) {
      if (/electrif/i.test(nomeFx)) sk.cond = "energy";
      else if (/paralyz/i.test(nomeFx)) sk.cond = "freezing";
    }
    if (dist > mobSkillRangeSQM(sk, mob)) continue;
    // Chance única por intervalo: accRoll já consumiu o período — falhar a
    // chance adia para o próximo intervalo (comportamento oficial).
    if (Math.random() * 100 >= (sk.ch === undefined ? 15 : sk.ch)) continue;
    mob.attackAnim = 220;
    // magia sem dano direto (faixa zerada): entra a animacao oficial e,
    // quando a magia carrega um efeito no tempo (campo de fogo/veneno do
    // *field, ou as magias `condition` do .lua), aplica a condition
    // correspondente — antes essas magias "não faziam nada" e pareciam
    // bugadas
    if (!((sk.max || 0) > 0)) {
      mobSkillFx(c, mob, pl, sk);
      const nomeLower = String(nomeFx || "").toLowerCase();
      if (/soulwars\s*fear|^fear$|feared/.test(nomeLower)) {
        applySoulwarFear(c, p, mob, now);
        usou = true;
        continue;
      }
      if (/^root$|^roots$|rooted|rooting/.test(nomeLower)) {
        applySoulwarRoot(c, p, mob, now);
        usou = true;
        continue;
      }
      const tipoEfeito = sk.campo || sk.cond;
      if (tipoEfeito && typeof CONDITIONS !== "undefined" &&
          CONDITIONS[tipoEfeito]) {
        const danoC = sk.condDano ||
          Math.max(1, Math.round((mob.def.damage || 10) * 0.1));
        applyCondition(p, tipoEfeito, danoC, 4);
        c.events.push({ t: "player-condition", tipo: tipoEfeito });
      }
      usou = true;
      continue;
    }
    mobSkillFx(c, mob, pl, sk);
    const rawSkill = Math.max(0, mobSkillRoll(sk));
    if (sk.chain && c.players && c.players.length > 1) {
      const original = mob.target;
      const base = pl.p ? pl : c.players.find((e) => e.p === p);
      const victims = [base].concat(c.players.filter((e) => e !== base && e.p && e.p.hp > 0)
        .filter((e) => typeof sqmDistance !== "function" || sqmDistance(e, base) <= (sk.range || 7))
        .slice(0, Math.max(0, sk.chain - 1)));
      for (const ent of victims) { if (!ent || !ent.p) continue; mob.target = ent; mobSkillHit(c, ent.p, mob, sk, rawSkill); }
      mob.target = original;
      c.events.push({ t:'chain', n:victims.length, x:pl.x, y:pl.y, screen:true, fx:sk.fx || 'ice-attack' });
    } else mobSkillHit(c, p, mob, sk, rawSkill);
    usou = true;
  }
  return usou;
}

function mobAttack(c, p, mob) {
  // PARTY COMBAT: o melee acerta quem o monstro está perseguindo (m.target)
  // — o alvo mais próximo entre líder + membros da mesma instância.
  const tgt = (mob.target && mob.target.p && mob.target.p.hp > 0)
    ? mob.target : null;
  const pl = tgt || c.player || { x: 0.18, y: 0.62 };
  if (tgt && tgt.p) p = tgt.p;
  // o monstro so bate se o alvo estiver dentro do alcance EM SQM. Melee = 1,
  // e a diagonal conta como colado (Chebyshev), igual ao canUseAttack().
  if (typeof sqmDistance === "function" && pl.cx !== undefined && mob.cx !== undefined) {
    if (sqmDistance(pl, mob) > monsterRangeSQM(mob)) return false;
  } else if (pointDistance(pl, mob) > monsterAttackRange(mob)) return false;

  // Divine Dazzle (exana amp res): o alvo ofuscado erra golpes
  const bfm = typeof buffTotals === "function" ? buffTotals(p) : null;
  if (bfm && bfm.mobMissChance && Math.random() < bfm.mobMissChance) {
    c.events.push({ t: "miss", x: pl.x, y: pl.y, dazzle: true, fx: "poff" });
    return 0;
  }
  // charm Dodge: esquiva total do golpe (só contra a raça associada)
  const chm = typeof charmTotals === "function" ? charmTotals(p, mob.slug) : null;
  if (chm && chm.esquiva && Math.random() * 100 < chm.esquiva) {
    c.events.push({ t: "miss", x: pl.x, y: pl.y, dodge: true, charm: "dodge",
                    mitigated: Math.max(0, Math.floor(raw)),
                    targetId: (tgt && tgt.id) || (p && p.id) || "player", fx: "poff" });
    return 0;
  }
  if (typeof wheelTotals === "function" && p.wheel) {
    const dodge = wheelTotals(p).dodge || 0;
    if (dodge && Math.random() * 100 < dodge) {
      c.events.push({ t: "miss", x: pl.x, y: pl.y, dodge: true, fx: "poff" });
      return 0;
    }
  }
  // Exaltation Forge oficial: Ruse (armor)
  if (typeof forgeTryRuse === "function") {
    const ruse = forgeTryRuse(p);
    if (ruse) {
      c.events.push({ t: "miss", x: pl.x, y: pl.y, dodge: true, ruse: true,
                      targetId: (tgt && tgt.id) || (p && p.id) || "player" });
      return 0;
    }
  }
  // Divine Defiance (stance do Paladin, 15.25): 12% de esquiva contra
  // inimigos NAO adjacentes. Golpe corpo-a-corpo ignora a esquiva.
  if (typeof stanceTotals === "function" &&
      typeof sqmDistance === "function" &&
      pl.cx !== undefined && mob.cx !== undefined) {
    const dod = stanceTotals(p).dodgeRanged;
    if (dod && sqmDistance(pl, mob) > 1 && Math.random() < dod) {
      c.events.push({ t: "miss", x: pl.x, y: pl.y, dodge: true, fx: "poff" });
      return 0;
    }
  }
  const def = playerDefense(p);
  let raw = mob.def.damage * (0.6 + Math.random() * 0.8);
  if (typeof greedBossOutgoingDamageMultiplier === "function")
    raw *= greedBossOutgoingDamageMultiplier(c, mob);
  if (typeof hatredBossOutgoingDamageMultiplier === "function")
    raw *= hatredBossOutgoingDamageMultiplier(c, mob, p);
  if (typeof rootkrakenBossOutgoingDamageMultiplier === "function")
    raw *= rootkrakenBossOutgoingDamageMultiplier(c, mob, p);
  if (typeof soulwarTaintDamageMultiplier === "function")
    raw *= soulwarTaintDamageMultiplier(c, p);
  if (mob.critAll) raw *= 1.3;
  const agora = Date.now();
  // Exeta (Challenge / Chivalrous Challenge) do Knight: monstro marcado
  // causa 20% MENOS dano ao knight enquanto o Challenge durar.
  if (mob.challengedUntil && mob.challengedUntil > agora) {
    raw = Math.floor(raw * 0.8);
  }
  // Shield Bash/Slam (15.25): o proximo auto attack do alvo em ate 10s
  // sai pela METADE. O debuff e consumido neste golpe.
  if (mob.weakNextUntil) {
    if (mob.weakNextUntil > agora) raw = Math.floor(raw * 0.5);
    delete mob.weakNextUntil;
  }
  // Sap Strength (crippling stance do Sorcerer, 15.25): o alvo marcado
  // causa 10% menos dano.
  if (mob.sapStrUntil && mob.sapStrUntil > agora) {
    raw = Math.floor(raw * 0.9);
  }
  // The Way of the Monk expandido (15.25): cada santuario da quest reduz
  // em 2% o dano de MELEE auto attacks recebidos. No oficial sao 10
  // santuarios (teto de 20%); o jogo tem 3, entao o teto aqui e 6%.
  if (p.monkShrines && monsterAttackRange(mob) <= 0.16) {
    const rs = Math.min(0.20, p.monkShrines * 0.02);
    if (rs > 0) raw = Math.floor(raw * (1 - rs));
  }
  raw = mitigate(raw, def.armor, def.defense, def.shielding);
  raw = raw * (1 - Math.min(0.7, def.protection / 100));
  // Prey de DEFESA: também reduz o auto attack da criatura alvo
  if (raw > 0 && typeof preyDefenseBonus === "function") {
    const pDef = preyDefenseBonus(p, mob.slug);
    if (pDef > 0) {
      raw = Math.max(1, Math.floor(raw * (1 - pDef / 100)));
      if (typeof preyDefenseTickOnHit === "function") preyDefenseTickOnHit(p, mob.slug);
    }
  }
  // Mitigation do jogador: reduz todos os tipos comuns por % (o auto attack
  // do mob é físico — TibiaWiki/Mitigation).
  if (typeof applyPlayerMitigation === "function") {
    raw = applyPlayerMitigation(p, "physical", raw);
  }
  // Resistência física dos anéis/amuletos (ex.: stone skin amulet +80%,
  // might ring +20%, protection amulet +6%).
  if (raw > 0 && typeof applyPlayerResist === "function") {
    raw = applyPlayerResist(p, "physical", raw);
  }
  raw = Math.max(0, Math.floor(raw));

  if (c.buffs.shield && c.buffs.shield > 0) {
    const absorbed = Math.min(raw, c.buffs.shield);
    c.buffs.shield -= absorbed;
    raw -= absorbed;
  }

  mob.attackAnim = 180;
  if (raw <= 0) {
    c.events.push({ t: "block", x: pl.x, y: pl.y, sx: mob.x, sy: mob.y,
                    screen: true, fx: "block-hit",
                    projectile: monsterAttackRange(mob) > 0.16,
                    missile: monsterMissile(mob) });
    addSkillTries(p, "shield", combatSkillGain(c, 1));
    return 0;
  }
  // charm Parry: devolve parte do dano ao agressor
  if (chm && chm.reflete &&
      (typeof bossCanTakePlayerDamage !== "function" || bossCanTakePlayerDamage(c, mob))) {
    const volta = Math.max(1, Math.floor(raw * chm.reflete / 100));
    mob.hp -= mobTakenMul(mob, volta);
    c.stats.damage += volta;
    c.events.push({ t: "charm", id: "parry", dmg: volta, slug: mob.slug,
                    whoId: String(p.id || ""), x: mob.x, y: mob.y, screen: true });
  }
  // ATENCAO A ORDEM: o `p.hp -= raw` ficava AQUI, antes das reducoes abaixo.
  // O resultado e que Protector e protecao de imbuement mudavam so o numero
  // exibido no log — a vida perdida continuava sendo o dano cheio. Agora
  // todas as reducoes acontecem primeiro e o desconto vem por ultimo.

  // buffs: reduz o dano recebido (Protector, Virtue of Sustain)
  const bfd = typeof buffTotals === "function" ? buffTotals(p) : null;
  if (bfd && bfd.dmgReceived !== 1)
    raw = Math.max(1, Math.floor(raw * bfd.dmgReceived));

  // stances do 15.25: Blood Rage AUMENTA o dano recebido em 15% e o
  // Protector reduz 15% — multiplicador proprio, separado dos buffs
  if (typeof stanceTotals === "function") {
    const stD = stanceTotals(p).dmgReceived;
    if (stD !== 1) raw = Math.max(1, Math.floor(raw * stD));
  }
  if (typeof forgeIncomingDamageMul === "function") {
    const trMul = forgeIncomingDamageMul(p, agora);
    if (trMul !== 1) raw = Math.max(1, Math.floor(raw * trMul));
  }

  // protecao elemental vinda dos imbuements
  if (typeof imbProtection === "function") {
    const prot = imbProtection(p, mob.def.element);
    if (prot > 0) raw = Math.max(1, Math.floor(raw * (1 - prot / 100)));
  }

  // Mantra do Monk: armadura elemental de valor FIXO, aplicada por ultimo
  // como no applyMantraAbsorb() do servidor. Diferente das outras reducoes,
  // pode zerar o golpe — e o que torna o Monk forte contra chip damage.
  if (typeof mantraAbsorve === "function") {
    const antesMantra = raw;
    raw = mantraAbsorve(p, raw, mob.def.element, c);
    if (raw <= 0) {
      c.events.push({ t: "block", x: pl.x, y: pl.y, sx: mob.x, sy: mob.y,
                      screen: true, mantra: true, fx: "block-hit",
                      projectile: monsterAttackRange(mob) > 0.16,
                      missile: monsterMissile(mob) });
      addSkillTries(p, "shield", combatSkillGain(c, 1));
      return 0;
    }
    if (raw < antesMantra) c.stats.mantraAbsorvido =
      (c.stats.mantraAbsorvido || 0) + (antesMantra - raw);
  }

  // Magic Shield / Energy Ring: absorve dano com mana antes de chegar na vida.
  if (raw > 0 && typeof applyMagicShieldAbsorb === "function") {
    raw = applyMagicShieldAbsorb(c, p, raw, {
      el: mob.def.element,
      x: pl.x, y: pl.y, sx: mob.x, sy: mob.y,
    });
    if (raw <= 0) return 0;
  }

  // Mana Buffer (15.25, so Sorcerer/Druid): diante de um golpe LETAL o
  // dano excedente sai da MANA, nao da vida — 8 de mana por ponto de vida
  // evitado, mais uma taxa extra de 25% da mana maxima que so pode ser
  // cobrada uma vez a cada 2 segundos (boletim oficial do update). Se a
  // mana nao cobrir, o personagem morre normalmente.
  if ((p.voc === "sorcerer" || p.voc === "druid") && raw >= p.hp && p.hp > 0) {
    const excesso = raw - p.hp + 1;              // o necessario para zerar
    const taxa = (agora - (p.manaBufferAt || 0) >= 2000)
      ? Math.floor(maxStats(p).mp * 0.25) : 0;
    const custo = excesso * 8 + taxa;
    if (p.mp >= custo) {
      p.mp -= custo;
      p.hp = 1;                                  // sobrevive no limite
      if (taxa) p.manaBufferAt = agora;
      c.events.push({ t: "manabuffer", vida: excesso, mana: custo,
                      x: pl.x, y: pl.y, screen: true,
                      sx: mob.x, sy: mob.y });
      return 0;   // golpe absorvido: nada sai da vida nem dos stats
    }
  }

  if (mob.def && mob.def.name) p._lastHitBy = mob.def.name;
  p.hp -= raw;
  c.stats.taken += raw;
  if (tgt) tgt.taken = (tgt.taken || 0) + raw;
  applyMonsterCondition(c, p, mob);
  addSkillTries(p, "shield", combatSkillGain(c, 1));
  c.events.push({ t: "taken", dmg: raw, el: mob.def.element,
                  targetId:(tgt&&tgt.id)||(p&&p.id)||"player",
                  x: pl.x, y: pl.y, sx: mob.x, sy: mob.y,
                  screen: true, projectile: monsterAttackRange(mob) > 0.16,
                  missile: monsterMissile(mob) });
  // Charms reativos (Canary): procs ao SOFRER o golpe da raça associada.
  if (chm) {
    const agora = Date.now();
    // Numb: chance de paralisar o agressor após ele te atacar.
    if (chm.numb && Math.random() * 100 < chm.numb
        && !(mob.def && mob.def.imune && mob.def.imune.indexOf("paralyze") >= 0)
        && mob.hp > 0) {
      mob.slowUntil = agora + 3000;
      mob.slowMul = 0.5;
      c.events.push({ t: "charm", id: "numb", aplicado: 1, slug: mob.slug,
                      whoId: String(p.id || ""), x: mob.x, y: mob.y,
                      screen: true, fx: "poff" });
    }
    // Adrenaline Burst: chance de ganhar haste ao ser atingido.
    if (chm.adrenaline && Math.random() * 100 < chm.adrenaline) {
      p.buffs = p.buffs || {};
      p.buffs["utani-hur"] = agora + 10000;
      c.events.push({ t: "charm", id: "adrenaline", aplicado: 1, slug: mob.slug,
                      whoId: String(p.id || ""), x: pl.x, y: pl.y,
                      screen: true, fx: "haste" });
    }
    // Cleanse: chance de remover UMA condition negativa ao ser atingido.
    if (chm.cleanse && p.conditions && Math.random() * 100 < chm.cleanse) {
      const neg = Object.keys(p.conditions)[0];
      if (neg) {
        delete p.conditions[neg];
        c.events.push({ t: "charm", id: "cleanse", aplicado: 1, removido: neg,
                        slug: mob.slug, whoId: String(p.id || ""),
                        x: pl.x, y: pl.y, screen: true, fx: "holy-effect" });
      }
    }
  }
  if (typeof tryEbbFearOnHit === "function") tryEbbFearOnHit(c, p, mob);
  return raw;
}

/* Quantidade oficial do drop. Entradas sem `min` preservam a regra antiga
 * de 1..max; bosses como Hatred podem declarar 70..75 ou 50..100. */
function lootStackCount(entry,randomValue){
  const max=Math.max(1,Math.floor(Number(entry&&entry.max)||1));
  const min=Math.max(1,Math.min(max,Math.floor(Number(entry&&entry.min)||1)));
  const roll=randomValue===undefined?Math.random():Math.max(0,Math.min(.999999,randomValue));
  return min+Math.floor(roll*(max-min+1));
}

/* Gera o loot de um monstro morto */
function rollLoot(c, p, mob) {
  // Online: crédito só via creditHuntLoot no servidor. Catch-up local não pode
  // empilhar qty na pouch em cima do snapshot autoritativo.
  if (typeof onlineAuthorityCombat === "function" && onlineAuthorityCombat()) return [];
  // Party combat: a Loot Pouch do líder é o destino ÚNICO de todo loot,
  // mesmo quando o membro ativo/quem deu o último hit é outro personagem.
  // Equipamentos, imbuements e Forge continuam calculados pelo `p` atacante
  // nos seus respectivos ataques; só a propriedade do drop muda aqui.
  if (c && c.players && c.players.length > 1 && c.players[0] && c.players[0].p) {
    p = c.players[0].p;
  }
  const got = [];
  // Cada boss gera um pacote próprio no Reward Chest. Todos os drops desta
  // morte compartilham o mesmo bundleId para a tela inicial listar o boss.
  let rewardSource = null;
  if (mob.boss) {
    const bossId = (c.boss && c.boss.id) || mob.slug;
    // Boss de arena (c.boss): um bundle por luta. Mini boss de HUNT (sem
    // c.boss): bundle PRÓPRIO por morte — o Reward Chest lista cada boss
    // derrotado separadamente.
    if (mob.boss && (!c.boss || !c.rewardBundleId))
      c.rewardBundleId = bossId + "-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2,7);
    rewardSource = {
      bundleId:c.rewardBundleId, bossId,
      name:(c.boss && c.boss.name) || mob.def.name || bossId,
      sprite:(c.boss && c.boss.sprite) || mob.slug,
    };
  }
  // Rate de loot do servidor: multiplica a chance de drop
  const lootRate = (typeof SERVER_LOOT_RATE !== "undefined") ? SERVER_LOOT_RATE : 1;
  // Abaixo de 3h de stamina o loot cai pela metade (só a chance, como no auth).
  const staminaLootMul = Math.max(0, Number(p && p.stamina) || 0) < 3 * 3600 ? 0.5 : 1;
  for (const l of (mob.def.loot || [])) {
    // Chance efetiva = chance base * lootRate (cap 100%)
    const effectiveChance = Math.min(100, l.chance * lootRate * (mob.boss ? 2 : 1) * (c.lootMul || 1) * staminaLootMul);
    if (Math.random() * 100 > effectiveChance) continue;
    // Multiplicadores aumentam SOMENTE a chance. A quantidade respeita o
    // max original do Canary; não multiplicar aqui evita 15 blank runes.
    const count = typeof lootStackCount === "function" ? lootStackCount(l) :
      (l.max > 1 ? 1 + Math.floor(Math.random() * l.max) : 1);
    const it = GAMEDATA.items[l.item];
    if (!it) continue;
    if (!mob.boss && isNoCollect(p, l.item)) continue;
    // filtro de loot
    if (!mob.boss && p.config.lootFilter === "valuable" && (it.sell || 0) < 20 &&
        !currencyValue(l.item)) continue;
    if (!mob.boss && p.config.lootFilter === "equip" && !it.s && !currencyValue(l.item))
      continue;
    if (mob.boss) {
      // TODO drop do boss, inclusive moedas, fica selado no pacote até o
      // jogador clicar na imagem do boss no Reward Chest.
      if (typeof rewardChestAdd === "function") rewardChestAdd(p, l.item, count, rewardSource);
      else if (typeof routeLootItem === "function") routeLootItem(p, l.item, count);
      else addLootPouch(p, l.item, count);
    } else if (l.item === "gold-coin") {
      const g = Math.floor(count * goldStage(c.hunt.level));
      p.gold += g;
      c.stats.gold += g;
      if (typeof handleMissionCounter === "function") handleMissionCounter(p, c.huntId, "gold", g);
    } else if (currencyValue(l.item)) {
      const g = creditCurrency(p, l.item, count);
      c.stats.gold += g;
      c.stats.loot[l.item] = (c.stats.loot[l.item] || 0) + count;
      if (typeof handleMissionCounter === "function") handleMissionCounter(p, c.huntId, "gold", g);
      got.push({ item: l.item, count: count });
      continue;
    } else if (it.s === "ammo") {
      addAmmo(p, l.item, count);
    } else {
      /* Supplies são itens reais agora (sem CARGAS): caem na pouch como
       * qualquer loot — o autoseller vende ao preço de compra do NPC e o
       * consumo em combate drena bag/pouch. */
      const ok = (typeof routeLootItem === "function")
        ? routeLootItem(p, l.item, count)
        : addLootPouch(p, l.item, count);
      if (!ok) continue;
    }
    c.stats.loot[l.item] = (c.stats.loot[l.item] || 0) + count;
    got.push({ item: l.item, count: count });
  }
  // Charm Gut (Canary): % de chance de dropar UM creature product extra
  // da tabela da criatura associada (não conta currency/supply/equip).
  const chGut = typeof charmTotals === "function" ? charmTotals(p, mob.slug) : null;
  if (chGut && chGut.gut && !mob.boss && Math.random() * 100 < chGut.gut) {
    const elegiveis = (mob.def.loot || []).filter((l) => {
      const it = GAMEDATA.items[l.item];
      return it && !it.s && it.s !== "ammo" && !SUPPLIES[l.item]
        && !currencyValue(l.item) && l.item !== "gold-coin";
    });
    if (elegiveis.length) {
      const extra = elegiveis[Math.floor(Math.random() * elegiveis.length)];
      const ok = (typeof routeLootItem === "function")
        ? routeLootItem(p, extra.item, 1)
        : addLootPouch(p, extra.item, 1);
      if (ok) {
        c.stats.loot[extra.item] = (c.stats.loot[extra.item] || 0) + 1;
        got.push({ item: extra.item, count: 1 });
        c.events.push({ t: "charm", id: "gut", extra: 1, item: extra.item,
                        slug: mob.slug, whoId: String(p.id || "") });
      }
    }
  }
  // Prey de LOOT (TibiaWiki/Prey_System): com bônus de X%, há X% de chance
  // de o monstro gerar OUTRO conjunto de loot (como se matasse dois).
  if (typeof preyLootChance === "function") {
    const pLoot = preyLootChance(p, mob.slug);
    if (pLoot > 0 && Math.random() * 100 < pLoot) {
      for (const l of mob.def.loot) {
        if (Math.random() * 100 > l.chance) continue;
        const count = typeof lootStackCount === "function" ? lootStackCount(l) :
          (l.max > 1 ? 1 + Math.floor(Math.random() * l.max) : 1);
        const it = GAMEDATA.items[l.item];
        if (!it) continue;
        if (!mob.boss && isNoCollect(p, l.item)) continue;
        if (mob.boss) {
          if (typeof rewardChestAdd === "function") rewardChestAdd(p, l.item, count, rewardSource);
          else if (typeof routeLootItem === "function") routeLootItem(p, l.item, count);
          else addLootPouch(p, l.item, count);
        } else if (l.item === "gold-coin") {
          const g = Math.floor(count * goldStage(c.hunt.level));
          p.gold += g; c.stats.gold += g;
        } else if (currencyValue(l.item)) {
          const g = creditCurrency(p, l.item, count);
          c.stats.gold += g;
          c.stats.loot[l.item] = (c.stats.loot[l.item] || 0) + count;
          got.push({ item: l.item, count: count });
          continue;
        } else if (it.s === "ammo") {
          addAmmo(p, l.item, count);
        } else {
          const ok = (typeof routeLootItem === "function")
            ? routeLootItem(p, l.item, count)
            : addLootPouch(p, l.item, count);
          if (!ok) continue;
        }
        c.stats.loot[l.item] = (c.stats.loot[l.item] || 0) + count;
        got.push({ item: l.item, count: count });
      }
    }
  }
  if (mob.influenced || mob.fiendish) {
    let dustRoll = 0;
    const stacks = mob.fiendish ? 15 : Math.max(1, mob.sinisterStacks || 1);
    for (let i = 0; i < stacks; i++) dustRoll += 1 + Math.floor(Math.random() * 3);
    if (typeof forgeGainDust === "function") {
      const dg = forgeGainDust(p, dustRoll);
      if (dg.gained > 0) {
        c.stats.loot["dust"] = (c.stats.loot["dust"] || 0) + dg.gained;
        got.push({ item: "dust", count: dg.gained });
      }
      if (dg.gained > 0 || dg.overflow > 0) {
        c.events.push({ t: "dust", dust: dg.gained, overflow: dg.overflow, fiendish: !!mob.fiendish });
      }
    }
    if (mob.fiendish) {
      const stars = mob.def && mob.def.best ? (mob.def.best.stars || 3) : 3;
      const slivers = Math.max(1, Math.floor(1 + Math.random() * Math.max(1, stars)));
      p.slivers = (p.slivers || 0) + slivers;
      c.stats.loot["slivers"] = (c.stats.loot["slivers"] || 0) + slivers;
      got.push({ item: "slivers", count: slivers });
      c.events.push({ t: "dust", dust: 0, slivers: slivers, fiendish: true });
    }
    // Helper Forja (VIP): auto limite de dust / auto slivers→cores.
    if (typeof forgeHelperAutoRun === "function") {
      const far = forgeHelperAutoRun(p);
      if (far) c.events.push({ t: "forge", nome: "helper-forge", dustUps: far.dustUps, cores: far.cores });
    }
  }
  // Deathstrike, Gnomevil e The Abyssador: 3 major crystalline tokens para
  // cada participante, sempre. Online não passa daqui (crédito no servidor).
  if (mob && mob.boss && warzoneCrystalBoss(mob, c)) {
    const token = "major-crystalline-token";
    const participants = (c && c.players && c.players.length)
      ? c.players.map((ent) => ent && ent.p).filter(Boolean)
      : (p ? [p] : []);
    for (const who of participants) {
      if (typeof rewardChestAdd === "function") rewardChestAdd(who, token, 3, rewardSource);
      else if (typeof addLootPouch === "function") addLootPouch(who, token, 3);
    }
    if (participants.length) {
      c.stats.loot[token] = (c.stats.loot[token] || 0) + 3 * participants.length;
      got.push({ item: token, count: 3, eachParticipant: true });
    }
  }
  return got;
}

function warzoneCrystalBoss(mob, c) {
  const slug = String(mob && mob.slug || "").toLowerCase();
  const bossId = String(c && c.boss && c.boss.id || "").toLowerCase();
  return slug === "deathstrike" || slug === "gnomevil" || slug === "abyssador" ||
    bossId === "world-boss-wz1" || bossId === "world-boss-wz2" || bossId === "world-boss-wz3";
}

/* ======================================================================
 * PARTY COMBAT — aliados na mesma instância
 * ====================================================================== */

/* Entidade viva do party combat de um personagem (null = fora de party). */
function entByPlayer(c, p) {
  if (!c || !p) return null;
  if (c.players && c.players.length > 1) {
    const id = String(p.id || "");
    for (const e of c.players) {
      if (e.p === p || String(e.id) === id) return e;
    }
  }
  return null;
}

/* Cooldowns do HELPER POR PERSONAGEM (party combat): o líder e cada membro
 * têm o próprio healCd/potionCd/runeCd/cureCd/buffCd/hasteCd/magicShieldCd —
 * um aliado bebendo potion não trava a potion do outro. Sem party, cai no
 * campo antigo do combate (c.healCd etc.) e nada muda. */
function entCd(c, p, key) {
  const ent = entByPlayer(c, p);
  if (ent && ent[key] !== undefined) return ent[key];
  return c[key] || 0;
}
function entCdSet(c, p, key, val) {
  const ent = entByPlayer(c, p);
  if (ent) ent[key] = val;
  else c[key] = val;
}

/* Posição do ator de um evento (c.player no momento do push — para aliados
 * o c.player é temporariamente o aliado, então x/y já saem certos). */
function actorPos(c, p) {
  const pl = c.player || { x: 0.13, y: 0.6 };
  const ent = entByPlayer(c, p);
  return {
    x: pl.x, y: pl.y,
    whoId: ent ? String(ent.id) : null,
    who: (p && p.name) ? p.name : "",
  };
}

function combatDeathCause(c) {
  return c && c.deathCause === "raid" ? "raid" : "monster";
}

/* Contadores da sessão (Hunt Session Analyser): mortes por personagem. */
function recordCombatSessionDeath(c, p) {
  if (!c || !c.stats || !p) return;
  const id = String(p.id != null ? p.id : "player");
  c.stats.deaths = (Number(c.stats.deaths) || 0) + 1;
  if (!c.stats.deathTrack || typeof c.stats.deathTrack !== "object") {
    c.stats.deathTrack = { startedAt: Date.now(), byPlayer: {} };
  }
  if (!c.stats.deathTrack.byPlayer || typeof c.stats.deathTrack.byPlayer !== "object") {
    c.stats.deathTrack.byPlayer = {};
  }
  const row = c.stats.deathTrack.byPlayer[id] || (c.stats.deathTrack.byPlayer[id] = {
    id, name: p.name || "Player", voc: p.voc || "none", deaths: 0, blessGold: 0,
  });
  row.deaths = (Number(row.deaths) || 0) + 1;
  if (p.name) row.name = p.name;
  if (p.voc) row.voc = p.voc;
}

/* Gold de bless gasto na sessão (wipe/retorno), atribuído por personagem. */
function recordCombatSessionBless(c, byPlayer) {
  if (!c || !c.stats || !byPlayer) return 0;
  if (!c.stats.deathTrack || typeof c.stats.deathTrack !== "object") {
    c.stats.deathTrack = { startedAt: Date.now(), byPlayer: {} };
  }
  if (!c.stats.deathTrack.byPlayer || typeof c.stats.deathTrack.byPlayer !== "object") {
    c.stats.deathTrack.byPlayer = {};
  }
  let total = 0;
  for (const key of Object.keys(byPlayer)) {
    const amount = Math.max(0, Math.round(Number(byPlayer[key]) || 0));
    if (!amount) continue;
    const id = String(key);
    const meta = (c.players || []).find((e) => String(e && e.id) === id);
    const p = (meta && meta.p) || {};
    const row = c.stats.deathTrack.byPlayer[id] || (c.stats.deathTrack.byPlayer[id] = {
      id, name: p.name || "Player", voc: p.voc || "none", deaths: 0, blessGold: 0,
    });
    row.blessGold = (Number(row.blessGold) || 0) + amount;
    if (p.name) row.name = p.name;
    if (p.voc) row.voc = p.voc;
    total += amount;
  }
  if (total) c.stats.blessCost = (Number(c.stats.blessCost) || 0) + total;
  return total;
}

/* Toda morte consome a bless. Fora de PVP nunca há perda de experiência;
 * em PVP a penalidade é 3% para monstros e 8% para raid de outro jogador. */
function applyCharacterDeathConsequences(c, p, cause) {
  if (!p) return {exp:0,rate:0,cause:"monster",blessed:false};
  cause = cause || combatDeathCause(c);
  const hadBless = !!p.blessed;
  p.blessed = false;
  p.deaths = (p.deaths || 0) + 1;
  recordCombatSessionDeath(c, p);
  if (typeof surviveMissionOnDeath === "function")
    surviveMissionOnDeath((c && c.player && c.player.p) || p, c && c.huntId);
  const isPvp = !!(c && (c.pvp || c.instanceMode === "pvp"));
  const rate = isPvp ? (cause === "raid" ? .08 : .03) : 0;
  const lostExp = Math.floor((p.exp || 0) * rate);
  if (lostExp > 0) {
    p.exp = Math.max(0, p.exp - lostExp);
    while (p.level > 1 && p.exp < expForLevel(p.level)) p.level--;
  }
  // Histórico de mortes (aba Deaths): campo protegido no save do servidor,
  // alimentado aqui (combate local) e pelo motor autoritativo (hunts online).
  if (!Array.isArray(p.deathLog)) p.deathLog = [];
  p.deathLog.unshift({
    at: Date.now(),
    by: p._lastHitBy || null,
    where: (c && (c.bossName || (c.boss && (c.boss.name || c.boss.id)) ||
      c.huntId || (c.hunt && (c.hunt.name || c.hunt)))) || null,
    level: p.level || 1,
    blessed: hadBless,
    lost: lostExp,
  });
  if (p.deathLog.length > 20) p.deathLog.length = 20;
  p._lastHitBy = null;
  return {exp:lostExp,rate,cause,blessed:hadBless};
}

/* Tick dos aliados (membros da party que NÃO são o personagem ativo):
 * roda o HELPER COMPLETO de cada um com a configuração DELE — cura (spell
 * + potion), mana, cura de condition, anel/amuleto emergencial, magic
 * shield, buff/haste, exeta (knight) e ataque (runa → spell → arma). */
function partyTickAllies(c, now, dt) {
  if (!c || !c.players || c.players.length < 2) return;
  for (const ent of c.players) {
    if (ent === c.player || !ent.p) continue;
    // aliado caiu: em hunt agenda reviveAt; em boss fica permadead (corpo).
    if (ent.p.hp <= 0) {
      if (c.boss) {
        if (!ent.permadead) {
          ent.downedAt = now;
          ent.permadead = true;
          ent.reviveAt = 0;
          ent.deathPos = { x: ent.x, y: ent.y, dir: ent.dir || "e" };
          const loss = applyCharacterDeathConsequences(c, ent.p);
          if (typeof saveCharacterToRoster === "function") saveCharacterToRoster(ent.p);
          if (typeof addLog === "function") {
            addLog("death", `<b>${ent.name}</b> caiu na bossroom e não renasce — corpo permanece no chão${loss.exp ? ` (−${loss.exp} XP)` : ""}.`);
          }
        }
        if (c.players.every((e) => !e.p || e.p.hp <= 0) && typeof bossFailAndReturnTemple === "function")
          bossFailAndReturnTemple(c);
      } else if (!ent.reviveAt) {
        ent.downedAt = now;
        ent.reviveAt = now + ((typeof reviveTime === "function") ? reviveTime() : 30000);
        ent.deathPos = { x: ent.x, y: ent.y, dir: ent.dir || "e" };
        const loss = applyCharacterDeathConsequences(c, ent.p);
        if (typeof saveCharacterToRoster === "function") saveCharacterToRoster(ent.p);
        if (typeof addLog === "function") {
          addLog("death", `<b>${ent.name}</b> caiu em combate e perdeu a bless${loss.exp ? ` e ${loss.exp} XP` : ""} — renasce no local em ${Math.round((typeof reviveTime === "function" ? reviveTime() : 30000) / 1000)}s.`);
        }
      }
      continue;
    }
    partyHelperTick(c, ent, now, dt);
  }
}

/* HELPER INDIVIDUAL de um personagem do party combat. Troca o c.player
 * para o aliado durante o tick (as funções do helper usam c.player para
 * posição/alcance) e anexa whoId/posição aos eventos gerados, para o
 * drainEvents desenhar no lugar certo (e o log no nome certo). */
function partyHelperTick(c, ent, now, dt) {
  const p = ent.p;
  if (!p) return;
  const n0 = c.events.length;
  const prev = c.player;
  c.player = ent;
  try {
    // ---- helper completo com o config DELE (cada personagem controla
    // individualmente o próprio auto-hunt) ----
    if (typeof tryCureCondition === "function") { try { tryCureCondition(c, p, now); } catch (e) { /* segue */ } }
    if (typeof tryAccessoryHelper === "function") { try { tryAccessoryHelper(c, p, now); } catch (e) { /* segue */ } }
    if (typeof tryMagicShield === "function") { try { tryMagicShield(c, p, now); } catch (e) { console.error("MagicShield helper", e); } }
    if (p.config.healFriendPriority === "self") {
      if (typeof tryHeal === "function") { try { tryHeal(c, p, now); } catch (e) { console.error("Heal helper", e); } }
      if (typeof tryHealFriend === "function") { try { tryHealFriend(c, p, now); } catch (e) { console.error("HealFriend helper", e); } }
    } else {
      if (typeof tryHealFriend === "function") { try { tryHealFriend(c, p, now); } catch (e) { console.error("HealFriend helper", e); } }
      if (typeof tryHeal === "function") { try { tryHeal(c, p, now); } catch (e) { console.error("Heal helper", e); } }
    }
    if (typeof tryMana === "function") { try { tryMana(c, p, now); } catch (e) { console.error("Mana helper", e); } }
    if (typeof tryChallenge === "function") { try { tryChallenge(c, p, now); } catch (e) { /* segue */ } }
    if (typeof tryBuff === "function") { try { tryBuff(c, p, now); } catch (e) { /* segue */ } }
    if (typeof tryHaste === "function") { try { tryHaste(c, p, now); } catch (e) { /* segue */ } }
    // ---- ataque com a arma/magias DELE: runa > spell > ataque básico ----
    ent.atkCd -= dt;
    if (ent.atkCd <= 0 && c.mobs.length) {
      const alvo = helperPriorityTarget(c, ent);
      let acted = false;
      if (typeof tryUseRune === "function") { try { acted = tryUseRune(c, p, alvo, now); } catch (e) { /* segue */ } }
      if (!acted && typeof tryCastSpell === "function") { try { acted = tryCastSpell(c, p, alvo, now); } catch (e) { /* segue */ } }
      if (!acted && typeof playerAttack === "function") {
        try { const r = playerAttack(c, p, alvo); acted = r !== false; } catch (e) { /* segue */ }
      }
      ent.atkCd = acted ? ((typeof attackInterval === "function") ? attackInterval(c, p) : 2000) : 250;
    }
  } finally {
    c.player = prev;
    // anexa whoId/posição aos eventos gerados pelo aliado para o drain
    // desenhar no lugar certo e logar o nome certo
    for (let i = n0; i < c.events.length; i++) {
      const ev = c.events[i];
      if (ev.whoId === undefined) { ev.whoId = String(ent.id); ev.who = ent.name; }
      if (ev.x === undefined && ev.screen) { ev.x = ent.x; ev.y = ent.y; }
    }
  }
}

/* Wipe de boss: sem revive/bless de retorno — falha, limpa a instância e
 * manda a party de volta ao templo. */
function bossFailAndReturnTemple(c) {
  if (!c || !c.boss || c.bossFailed || c.instanceFinished) return false;
  c.bossFailed = true;
  c.instanceFinished = true;
  const name = (c.boss && (c.boss.name || c.boss.id)) || "Boss";
  if (typeof addLog === "function")
    addLog("death", `<b>Party wipe!</b> Todos morreram no boss <b>${name}</b> — boss falhou, voltando ao templo.`);
  if (typeof toast === "function") toast("Party wipe! Boss falhou.", "death");
  if (typeof clearInstanceSession === "function") clearInstanceSession("party-wipe-boss");
  if (typeof stopHunt === "function") {
    setTimeout(() => { try { stopHunt(); } catch (e) { /* ignore */ } }, 1500);
  }
  return true;
}

/* Personagem da party caiu (hp <= 0): vira INCONSCIENTE (revive no local
 * depois de reviveTime) e o controle passa para o próximo membro vivo.
 * Dentro da bossroom mortos NÃO renascem (permadead / corpo no chão).
 * Quando a PT toda morre, o boss falha e volta pro templo. */
function partyHandleDown(c, fallenP, now) {
  now = now || Date.now();
  const members = (c.players && c.players.length) ? c.players : (c.player ? [c.player] : []);
  const ent = members.find((e) => e.p === fallenP) || c.player;
  let consequence = null;
  const isBoss = !!(c && c.boss);
  if (ent) {
    if (!ent.reviveAt && !ent.permadead) {
      ent.downedAt = now;
      ent.deathPos = { x: ent.x, y: ent.y, dir: ent.dir || "e" };
      if (isBoss) {
        ent.permadead = true;
        ent.reviveAt = 0;
      } else {
        ent.reviveAt = ent.downedAt + ((typeof reviveTime === "function") ? reviveTime() : 30000);
      }
      ent.p.hp = 0;
      consequence = applyCharacterDeathConsequences(c, ent.p);
      if (typeof saveCharacterToRoster === "function") saveCharacterToRoster(ent.p);
      if (typeof addLog === "function") {
        if (isBoss) {
          addLog("death", `<b>${ent.name || (fallenP && fallenP.name) || "Personagem"}</b> caiu na bossroom e não renasce — corpo permanece no chão.`);
        } else {
          addLog("death", `<b>${ent.name}</b> caiu em combate e perdeu a bless${consequence.exp ? ` e ${consequence.exp} XP` : ""} — renasce no local em ${Math.round((ent.reviveAt - now) / 1000)}s.`);
        }
      }
    }
  }
  const proximo = members.find((e) => e !== ent && e.p && e.p.hp > 0);
  if (proximo) {
    if (typeof addLog === "function") {
      addLog("party", `Controlando agora: <b>${proximo.name}</b> (${(fallenP && fallenP.name) || "aliado"} inconsciente).`);
    }
    if (typeof G !== "undefined" && G && G._idleCatchup) { c.player = proximo; G.p = proximo.p; }
    else if (typeof partyCombatSwitchTo === "function") partyCombatSwitchTo(proximo.id);
  } else if (members.every((e) => !e.p || e.p.hp <= 0)) {
    if (c.boss) bossFailAndReturnTemple(c);
    else if (c.huntId) {
      if (typeof addLog === "function") addLog("death", `<b>Party wipe!</b> Todos morreram na hunt — voltando ao templo.`);
      if (typeof clearInstanceSession === "function") clearInstanceSession("party-wipe-hunt");
      if (typeof stopHunt === "function") {
        setTimeout(() => { try { stopHunt(); } catch (e) { /* ignore */ } }, 1500);
      }
    }
  }
  return consequence;
}

/* Morte do jogador: perde exp, skills e renasce no local */
function playerDeath(c, p, consequencesApplied) {
  // Wheel of Destiny — Gift of Life (estágio VERDE): revive no local, sem
  // perder XP/ouro, 1 vez a cada 2h (como a magia do jogo).
  if (typeof wheelStage === "function" && p.wheel && wheelStage(p, "green") >= 1) {
    const agora = Date.now();
    const GIFT_CD = 2 * 3600 * 1000;
    if (!p.wheel.giftOfLifeAt || (agora - p.wheel.giftOfLifeAt) >= GIFT_CD) {
      p.wheel.giftOfLifeAt = agora;
      const max = maxStats(p);
      p.hp = max.hp; p.mp = max.mp;
      c.events.push({ t: "heal", amount: max.hp, targetId:p.id||"player", spell: "Gift of Life" });
      if (typeof addLog === "function") addLog("skill", "Gift of Life salvou você de <b>morrer</b>! (cooldown de 2h)");
      return { exp: 0, gold: 0, giftOfLife: true };
    }
  }

  const loss = consequencesApplied || applyCharacterDeathConsequences(c,p);
  // Guarda posição da morte para o corpse
  const deathX = c.player ? c.player.x : 0.18;
  const deathY = c.player ? c.player.y : 0.62;
  const deathDir = c.player ? c.player.dir : "e";
  c.dead = true;
  c.deadAt = c._tickNow || Date.now();
  c.deadUntil = c.deadAt + reviveTime();   // 30s normal, 15s VIP
  c.deathPos = { x: deathX, y: deathY, dir: deathDir };
  c.events.push({
    t: "death",
    exp: loss.exp,
    gold: 0,
    blessed: loss.blessed,
    cause: loss.cause,
    rate: loss.rate,
    whoId: p && p.id != null ? String(p.id) : null,
    targetId: p && p.id != null ? String(p.id) : null,
    who: (p && p.name) || "",
  });
  return loss;
}

/* --------------------------------------------------- tick principal */

function combatTick(c, p, dt, now) {
  now=now||Date.now();c._tickNow=now;
  c.stats.time += dt;
  p.playtime += dt;
  // Spawn adiado antes das mecânicas (Hatred/Spite/Malice/Mega).
  arenaBossSpawnTick(c, now);
  if (typeof bloodrottenBossTick === "function") bloodrottenBossTick(c, now);
  if (typeof scarlettBossTick === "function" && scarlettBossTick(c, now) === false) return;
  if (typeof greedBossTick === "function" && greedBossTick(c, now) === false) return;
  if (typeof hatredBossTick === "function" && hatredBossTick(c, now) === false) return;
  if (typeof spiteBossTick === "function" && spiteBossTick(c, now) === false) return;
  if (typeof maliceBossTick === "function" && maliceBossTick(c, now) === false) return;
  if (typeof crueltyBossTick === "function" && crueltyBossTick(c, now) === false) return;
  if (typeof ratmiralBossTick === "function" && ratmiralBossTick(c, now) === false) return;
  if (typeof heartBossTick === "function" && heartBossTick(c, now) === false) return;
  if (typeof megaBossTick === "function" && megaBossTick(c, now) === false) return;
  if (typeof adventurerGroupBossTick === "function" && adventurerGroupBossTick(c, now) === false) return;
  if (typeof eldritchBossTick === "function" && eldritchBossTick(c, now) === false) return;
  if (typeof iceHorrorBossTick === "function" && iceHorrorBossTick(c, now) === false) return;
  if (typeof gravediggerBossTick === "function" && gravediggerBossTick(c, now) === false) return;
  if (typeof boneOverlordBossTick === "function" && boneOverlordBossTick(c, now) === false) return;
  if (typeof courtWarlockBossTick === "function" && courtWarlockBossTick(c, now) === false) return;
  if (typeof rootkrakenBossTick === "function" && rootkrakenBossTick(c, now) === false) return;
  if (typeof oberonBossTick === "function") oberonBossTick(c, p, dt, now);
  if (typeof echoRaidTick === "function") echoRaidTick(c, p, dt, now);
  if (typeof soulwarTaintTick === "function") soulwarTaintTick(c, p, dt, now);
  if (typeof surviveMissionTick === "function") surviveMissionTick(c, p, dt);
  if (typeof huntTimeMissionTick === "function") huntTimeMissionTick(c, p, dt);

  const staminaPlayers=(c.players&&c.players.length)?c.players:[{p}];
  const boostHunt=!!c.huntId&&!c.boss&&!c.worldBoss&&!c.questId&&!c.pvp;
  for(const ent of staminaPlayers)if(ent&&ent.p){
    // Caça só drena; o carimbo avança para o tempo caçando não contar como
    // "ocioso" no próximo regen do load/save.
    ent.p.stamina=Math.max(0,(Number(ent.p.stamina)||0)-dt/1000);
    ent.p.staminaAt=Date.now();
    // Boost semanal de EXP: o relógio só corre em hunt.
    if(boostHunt&&ent.p.expBoost&&Number(ent.p.expBoost.leftMs)>0)
      ent.p.expBoost.leftMs=Math.max(0,Number(ent.p.expBoost.leftMs)-dt);
  }
  // O pool da conta acompanha o dreno local — sem isto o sync de cidade
  // "ressuscitaria" a stamina gasta na caça (modo online o dreno é
  // autoritativo no engine e este trecho nem executa).
  if(typeof accountStaminaPoolWrite==="function"&&staminaPlayers[0]&&staminaPlayers[0].p)
    accountStaminaPoolWrite(staminaPlayers[0].p.stamina);

  if (c.dead) return;

  const max = maxStats(p);

  // Regeneração Canary (vocation.xml): cada personagem usa o tick da VOC.
  if (typeof CanaryVocation !== "undefined" && CanaryVocation.applyVocationRegenTo) {
    const ents = (c.players && c.players.length) ? c.players : null;
    if (ents) {
      for (const ent of ents) {
        if (!ent || !ent.p || ent.p.hp <= 0) continue;
        CanaryVocation.applyVocationRegenTo(ent, ent.p, dt, maxStats(ent.p));
      }
    } else {
      CanaryVocation.applyVocationRegenTo(c, p, dt, max);
    }
  } else {
    const g = gearStats(p);
    const rr = regenRate(p.voc, g.hpreg > 0);
    c.regenHp += dt;
    c.regenMp += dt;
    const hpEvery = Math.max(1000, (rr.hp * 1000) / (1 + g.hpreg * 0.4));
    const mpEvery = Math.max(800, (rr.mp * 1000) / (1 + g.mpreg * 0.4));
    while (c.regenHp >= hpEvery) {
      c.regenHp -= hpEvery;
      p.hp = Math.min(max.hp, p.hp + 1);
    }
    while (c.regenMp >= mpEvery) {
      c.regenMp -= mpEvery;
      p.mp = Math.min(max.mp, p.mp + 2);
    }
  }
  // VIP: regeneração extra (+10 HP e +20 MP a cada 3s)
  if (typeof vipRegenHp === "function" && vipRegenHp() > 0) {
    c.vipRegenAcc = (c.vipRegenAcc || 0) + dt;
    if (c.vipRegenAcc >= 3000) {
      c.vipRegenAcc -= 3000;
      p.hp = Math.min(max.hp, p.hp + vipRegenHp());
      p.mp = Math.min(max.mp, p.mp + vipRegenMp());
    }
  }

  // buffs decaem
  if (c.buffs.haste > 0) c.buffs.haste -= dt;

  // spawn — só depois do mapa 100% pronto (G.huntMapReady).
  // Após limpar a onda, agenda WAVE_CLEAR_RESPAWN_MS até o monstro nascer.
  // Em T-2s (WAVE_TELEPORT_LEAD_MS) enfileira pendingSpawns e começa o blink.
  if (!c.mobs.length && !(c.pendingSpawns && c.pendingSpawns.length)) {
    // Boss / World Boss: nunca repor wave de hunt (evita fusão cobra↔warzone).
    if (c.boss || c.worldBoss || (c.boss && c.boss.worldBoss)) return;
    const teleportAt = c._nextWaveAt
      ? (Number(c._nextWaveAt) - WAVE_TELEPORT_LEAD_MS) : 0;
    if (c._nextWaveAt && now < teleportAt) {
      /* ainda no intervalo pós-wave (antes do teleporte) */
    } else if (!huntMapSpawnBlocked()) {
      c._nextWaveAt = 0;
      spawnWave(c, p);
    }
  } else if (c.mobs.length || (c.pendingSpawns && c.pendingSpawns.length)) {
    c._nextWaveAt = 0;
  }
  // fila de spawn: teleporte piscando 3x (1/s) antes do monstro nascer
  if (!huntMapSpawnBlocked() && c.pendingSpawns && c.pendingSpawns.length) tickSpawnQueue(c,now);
  if (c.raidEnabled) {
    c.raidCd -= dt;
    if (c.raidCd <= 0) {
      notifyRealPlayerRaidPending(c);
      c.raidCd = 60000 + Math.random() * 90000;
    }
  }

  // movimentação: NAO roda mais no tick. O passo em SQM (grid.js +
  // gridai.js) e avancado a cada FRAME no loop do game.js, como no client
  // do Tibia: o servidor so alinha o INICIO dos passos no beat de 50ms,
  // mas a animacao do trajeto acompanha os frames da tela. Rodando no tick
  // de 100ms, as criaturas so mudavam de posicao 10x por segundo e a cena
  // andava "aos trancos".

  // conditions (veneno, fogo, energia, sangramento, maldicao) drenando
  tickConditions(c, p, dt);

  // buff de vocacao: mantem a Virtude / Protector sempre ativos
  tryBuff(c, p, now);
  tryHaste(c, p, now);

  // cura de conditions (exana) antes da cura de HP
  tryCureCondition(c, p, now);

  // helper de equipamento e magic shield do painel Helper (antes da cura de HP,
  // para equipar o anel emergencial no instante em que a vida cai abaixo do threshold)
  if (typeof tryAccessoryHelper === "function") tryAccessoryHelper(c, p, now);
  if (typeof tryMagicShield === "function") tryMagicShield(c, p, now);

  // O jogador escolhe quem recebe primeiro o grupo Healing: ele próprio
  // ou o aliado do Exura Sio. Sem escolha, aliado é o padrão idle.
  if (p.config.healFriendPriority === "self") {
    tryHeal(c, p, now);
    if (typeof tryHealFriend === "function") tryHealFriend(c, p, now);
  } else {
    if (typeof tryHealFriend === "function") tryHealFriend(c, p, now);
    tryHeal(c, p, now);
  }
  tryMana(c, p, now);

  // EXETA AMP RES (Chivalrous Challenge, knight): marca os monstros para
  // focarem o knight. Neste idle single-player o player já é o único alvo,
  // então o efeito mecânico é o do Challenge do Tibia: os monstros marcados
  // causam 20% MENOS dano ao knight (e o exeta amp res marca TODOS ao
  // alcance de 7 SQM). Auto-cast com o cooldown da magia.
  if (typeof tryChallenge === "function") tryChallenge(c, p, now);

  // Sem recuo automático: se ficar sem cura, o HP zera e o personagem morre,
  // voltando ao templo/cidade pelo fluxo normal de morte.

  // ataque do jogador (personagem ATIVO)
  c.playerAtkCd -= dt;
  if (c.playerAtkCd <= 0 && c.mobs.length) {
    const target = helperPriorityTarget(c, c.player);
    // prioridade: runa > spell > arma, respeitando alcance
    let acted = tryUseRune(c, p, target, now) ||
                tryCastSpell(c, p, target, now);
    if (!acted) {
      // playerAttack devolve o dano causado, e 0 quando o golpe SAIU mas
      // errou (rolagem de acerto da distancia, sem municao). Isso e um turno
      // gasto: so `false` — alvo fora de alcance — significa que nao houve
      // ataque. Com o `!!` que estava aqui o 0 virava false e o cooldown
      // caia para 250ms, entao o arqueiro que errava reatirava quase 8x mais
      // rapido que o intervalo da arma e nunca parava para curar.
      const r = playerAttack(c, p, target);
      acted = r !== false;
    }
    c.playerAtkCd = acted ? attackInterval(c, p) : 250;
  }

  // PARTY COMBAT: os ALIADOS (membros na mesma instância) lutam sozinhos —
  // atacam com a arma deles e o Druid/Monk cura a party (HEAL FRIEND).
  if (c.players && c.players.length > 1 &&
      typeof partyTickAllies === "function") {
    partyTickAllies(c, now, dt);
  }

  // monstros agem: no Canary (Monster::commitCombatIntention) o ataque
  // BÁSICO (melee, chance 100 no .lua) roda SEMPRE e as skills rolam a
  // própria chance ADICIONAL — cada attackSpell da lista tem o próprio
  // timer de intervalo, independente do tick do melee.
  for (const m of c.mobs) {
    // PARTY COMBAT: escolhe o alvo (mais próximo entre líder + membros)
    if (typeof partyNearestTarget === "function") m.target = partyNearestTarget(c, m);
    const pp = (m.target && m.target.p) ? m.target.p : p;
    // 1) skills do .lua — cada uma rola chance no PRÓPRIO intervalo
    //    (acumulador por skill, paridade com o servidor), não no tick do melee.
    if (typeof mobCastSkill === "function") mobCastSkill(c, pp, m, now, dt);
    m.atkCd -= dt;
    if (m.atkCd <= 0) {
      // 2) melee extraído do name="melee". Sem melee real (naga combat
      // basic_attack) o damage é cópia do maior spell — não somar de novo.
      if ((m.def && (m.def.damage || 0) > 0) &&
          (typeof mobHasExtractedMelee !== "function" || mobHasExtractedMelee(m.def)))
        mobAttack(c, pp, m);
      m.atkCd = (m.def && m.def.attackSpeed) || 2000;
    }
    monsterThinkYell(m, dt);
  }

  // Re-strikes do 15.25 (Death Echo / Spiritual Outburst): 1 segundo apos
  // o primeiro impacto, o MESMO alvo recebe a fracao do dano inicial.
  // Alvo morto ou fora de cena simplesmente perde o eco.
  if (c.delayedHits && c.delayedHits.length) {
    const pend = [];
    for (const h of c.delayedHits) {
      if (h.at > now) { pend.push(h); continue; }
      const mob = c.mobs.find((m) => m.id === h.mobId);
      if (mob && mob.hp > 0 &&
          (typeof bossCanTakePlayerDamage !== "function" || bossCanTakePlayerDamage(c, mob))) {
        const dmg = unwelcomeAbsorbDeath(mob, h.el, Math.max(1, h.dmg), c);
        mob.hp -= mobTakenMul(mob, dmg);
        c.stats.damage += dmg;
        c.events.push({ t: "hit", dmg: dmg, x: mob.x, y: mob.y, targetId:mob.id,
                        screen: true, el: h.el, fx: h.fx || "death-echo" });
      }
    }
    c.delayedHits = pend;
  }

  // morte do jogador. PARTY COMBAT: o personagem que caiu vira
  // INCONSCIENTE e renasce no local depois de um tempo; o controle passa
  // para o próximo membro vivo. Só quando TODOS caem é que vale a morte
  // normal (perda + revive da instância inteira).
  // BOSS: sem revive/contador — permadead + corpo; wipe encerra a instância.
  if (p.hp <= 0) {
    if (c.boss && c.boss.noRevive && typeof bossHandlePermanentDown === "function") {
      bossHandlePermanentDown(c, p, "dano do boss");
      return;
    }
    if (c.boss && typeof partyHandleDown === "function") {
      partyHandleDown(c, p, now);
      return;
    }
    if (c.players && c.players.length > 1 &&
        typeof partyHandleDown === "function") {
      const consequence = partyHandleDown(c, p, now);
      const vivos = c.players.some((e) => e.p && e.p.hp > 0);
      if (!vivos) { playerDeath(c, p, consequence || { exp: 0, rate: 0, cause: combatDeathCause(c), blessed: false }); return; }
    } else {
      playerDeath(c, p); return;
    }
  }

  // Gates de HP do boss são aplicados antes da coleta de mortos para um hit
  // alto não pular a mecânica nem matar Scarlett durante a imunidade.
  if (typeof scarlettBossEnforceThreshold === "function")
    scarlettBossEnforceThreshold(c, now);

  // monstros mortos
  const alive = [];
  for (const m of c.mobs) {
    if (m.hp > 0) { alive.push(m); continue; }
    if (typeof soulwarTaintPreventMonsterDeath === "function" &&
        soulwarTaintPreventMonsterDeath(c, m, p)) { alive.push(m); continue; }
    if (typeof greedBossHandleKill === "function")
      greedBossHandleKill(c, m, now);
    if (typeof hatredBossHandleKill === "function")
      hatredBossHandleKill(c, m, now);
    if (typeof spiteBossHandleKill === "function")
      spiteBossHandleKill(c, m, now);
    if (typeof maliceBossHandleKill === "function")
      maliceBossHandleKill(c, m, now);
    if (typeof megaBossHandleKill === "function")
      megaBossHandleKill(c, m, now);
    if (typeof oberonBossHandleKill === "function" && oberonBossHandleKill(c, m, now))
      { alive.push(m); continue; }
    // Raw XP/HP é registrado antes de stage, PvP, Prey, VIP, taints e party.
    recordRawMonsterStats(c, m);
    // recompensa
    const staminaNow = Math.max(0, Number(p.stamina) || 0);
    // Regras: 0 -> sem exp; <3h -> metade; 13h~15h -> VIP +50%; demais -> 1x.
    const vipStamina = Number(p.vipUntil) > Date.now() || (typeof isVip === "function" && isVip());
    const staminaMul = staminaNow <= 0 ? 0 : (staminaNow < 3 * 3600 ? 0.5 :
      (staminaNow > 13 * 3600 && vipStamina ? 1.5 : 1));
    let exp = Math.floor(m.def.exp * staminaMul * expStage(p.level) * (c.expMul || 1));
    // Boost semanal de EXP (terça +25%/sexta +100%) — só em hunt.
    if (boostHunt && p.expBoost && Number(p.expBoost.leftMs) > 0)
      exp = Math.floor(exp * Math.max(1, Number(p.expBoost.mul) || 1));
    if (typeof soulwarTaintExpMultiplier === "function")
      exp = Math.floor(exp * soulwarTaintExpMultiplier(c, p));
    // Prey de EXP (TibiaWiki/Prey_System): +13~40% de experiência
    if (typeof preyExpBonus === "function") {
      const pExp = preyExpBonus(p, m.slug);
      if (pExp > 0) exp = Math.floor(exp * (1 + pExp / 100));
    }
    // VIP: bônus de +10% EXP
    if (typeof vipExpBonus === "function" && vipExpBonus() > 1) {
      exp = Math.floor(exp * vipExpBonus());
    }
    // Loyalty: bônus % EXP do rank (Warden+)
    if (typeof loyaltyExpMultiplier === "function") {
      const loyaltyMul = loyaltyExpMultiplier(p);
      if (loyaltyMul > 1) exp = Math.floor(exp * loyaltyMul);
    }
    // Party — Shared Experience (TibiaWiki/Party): Exp = M * S / P * C.
    // O exp calculado já é o M*C do líder (stamina/prey); cada membro do
    // party recebe M*S/P aplicado de verdade no save dele (com level-up).
    const partyShare = (typeof partyShareExp === "function") ? partyShareExp(p, exp) : null;
    if (partyShare) {
      exp = partyShare.leaderExp;
      for (const mem of partyShare.members) {
        // Boost semanal de EXP é por char — multiplica a parte do membro.
        let memExp = mem.exp;
        const memEnt = (c.players || []).find((ent) => ent && ent.p && String(ent.id) === String(mem.id));
        if (boostHunt && memEnt && memEnt.p.expBoost && Number(memEnt.p.expBoost.leftMs) > 0)
          memExp = Math.floor(memExp * Math.max(1, Number(memEnt.p.expBoost.mul) || 1));
        const ups = (typeof partyApplyToMember === "function")
          ? partyApplyToMember(mem.id, memExp) : 0;
        // PARTY COMBAT: o membro em cena (entidade viva) também ganha o XP
        // na hora — o save do roster é cópia e não refletiria o level-up
        if (typeof partyApplyToMemberLive === "function") {
          partyApplyToMemberLive(mem.id, memExp);
        }
        if (typeof partyRecordKill === "function") {
          partyRecordKill(p, mem.id, memExp, 0, ups);
        }
      }
      if (typeof partyRecordKill === "function") partyRecordKill(p, null, exp, 0, 0);
    }
    addExp(p, exp);
    c.stats.exp += exp;
    c.stats.kills++;
    p.totalKills++;
    p.kills[m.slug] = (p.kills[m.slug] || 0) + 1;
    // Só boss de ARENA (c.boss) encerra a luta; mini boss de HUNT
    // (m.boss sem c.boss — ex.: os 4 mini bosses do Falcon Bastion) não
    // marca bossDefeated, senão o save encerraria a caçada.
    if (m.boss && c.boss) c.bossDefeated = true;
    // bestiario da Cyclopedia: cada abate conta e pode render charm points
    let charmGanho = 0;
    if (typeof bestiaryKill === "function") {
      charmGanho = bestiaryKill(p, m.slug, 1);
    }
    // bosstiary: boss abatido rende boss points, que sobem o nivel
    let bossGanho = 0;
    if (m.def && m.def.boss && typeof bosstiaryKill === "function") {
      bossGanho = bosstiaryKill(p, m.slug, 1);
    }
    if (m.boss && c.boss && typeof soulwarGrantBossTaint === "function")
      soulwarGrantBossTaint(p, c.boss.id);
    // Grants de abate (Ungrezz: outfit + acesso ao trono): vale para TODA a
    // party presente, não só para quem deu o last hit.
    if (m.boss && c.boss && typeof bossKillGrant === "function") {
      const kMembers = (c.players && c.players.length) ? c.players : (c.player ? [c.player] : []);
      for (const km of kMembers) if (km && km.p) bossKillGrant(km.p, c.boss.id);
    }
    // Weapon Proficiency: XP por abate vai para a arma empunhada (tabela
    // oficial por estrelas do bestiario); aplica tambem life/mana on kill.
    let profKill = null;
    if (typeof proficiencyOnKill === "function") {
      profKill = proficiencyOnKill(c, p, m);
    }
    const loot = rollLoot(c, p, m);
    if (typeof partyRecordKill === "function" && partyShare) {
      partyRecordKill(p, null, 0, loot.length, 0);
    }
    c.events.push({ t: "kill", mob: m.slug, name: displayMonsterName(m.def.name),
                    exp: exp, loot: loot, x: m.x, y: m.y, screen: true,
                    charm: charmGanho, bossPts: bossGanho, boss: !!m.boss,
                    fiendish: !!m.fiendish, influenced: !!m.influenced,
                    profXp: profKill ? profKill.xp : 0,
                    profSlug: profKill ? profKill.slug : null,
                    profUps: profKill ? profKill.ups : 0 });
    // Echo Raid: roll do portal (monstros 1–2★) + recompensa do warden.
    if (typeof echoRaidOnKill === "function") echoRaidOnKill(c, m, now);
  }
  c.mobs = alive;
  // Wave clear: agenda o blink/respawn da próxima onda (evita spawnWave /
  // occupancy no frame do kill+loot+XP).
  if (!alive.length && !(c.pendingSpawns && c.pendingSpawns.length) && !c.boss)
    c._nextWaveAt = (c._tickNow || now || Date.now()) +
      (Math.max(0, Number(c.hunt && c.hunt.respawnMs) || 0) || WAVE_CLEAR_RESPAWN_MS);
  if (typeof greedBossAfterDeaths === "function") greedBossAfterDeaths(c);

  // auto sell / equip periodicos sao chamados pelo game loop
}
