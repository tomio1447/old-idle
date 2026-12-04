/* Combate online autoritativo e determinístico (browser + worker). */
"use strict";
const fs=require("fs"),path=require("path"),crypto=require("crypto"),vm=require("vm");
const DATA=path.join(__dirname,"..","game","data");
const ANNIHILATOR_DATA=require("../game/js/annihilator-data");
let WAND_SHOOT={};
try{WAND_SHOOT=require(path.join(__dirname,"..","game","js","wandshootdata.js"))||{};}
catch(e){WAND_SHOOT={};}
const CanaryVocation=require(path.join(__dirname,"..","game","js","canary-vocation.js"));
let HELPER_PRESET_CONFIG_FIELDS=[],HELPER_PRESETS_MAX=5,AUTHORITY_CONFIG_EXTRA_FIELDS=[];
try{const hp=require(path.join(__dirname,"..","game","js","helper-presets.js"));
  HELPER_PRESET_CONFIG_FIELDS=Array.isArray(hp.HELPER_PRESET_CONFIG_FIELDS)?hp.HELPER_PRESET_CONFIG_FIELDS:[];
  HELPER_PRESETS_MAX=Math.max(1,Math.floor(Number(hp.HELPER_PRESETS_MAX)||5));
  AUTHORITY_CONFIG_EXTRA_FIELDS=Array.isArray(hp.AUTHORITY_CONFIG_EXTRA_FIELDS)?hp.AUTHORITY_CONFIG_EXTRA_FIELDS:[];
}catch(e){HELPER_PRESET_CONFIG_FIELDS=[];}
const Loyalty=require(path.join(__dirname,"..","game","js","loyalty.js"));
const loyaltySkillBonus=Loyalty.loyaltySkillBonus;
const loyaltyExpMultiplier=Loyalty.loyaltyExpMultiplier;
const spellAllowedForVoc=CanaryVocation.spellAllowedForVoc;
const vocationRegenSpec=CanaryVocation.vocationRegenSpec;
const applyVocationRegen=CanaryVocation.applyVocationRegen;
const applyVocationRegenTo=CanaryVocation.applyVocationRegenTo;
const friendHealSpellIds=CanaryVocation.friendHealSpellIds;
const selfHealSpellIds=CanaryVocation.selfHealSpellIds;
const sanitizePlayerSpells=(p,spells)=>CanaryVocation.sanitizePlayerSpells(p,spells||ALL_SPELLS);
/* PvP Tactical AI — Control Manager (FASE 1). Módulo puro: não requer o
 * engine (evita ciclo); o engine o chama nos pontos de integração. */
const PVP_AI=require("./pvp-ai.js");
function read(name){return JSON.parse(fs.readFileSync(path.join(DATA,name),"utf8"));}
const MONSTERS=Object.assign({},read("monsters.json"),read("canarymonsters.json"));
const BLOODROTTEN_DATA=require("../game/js/bloodrotten.js");
MONSTERS["pillar-of-dark-energy"]=BLOODROTTEN_DATA.pillar;
BLOODROTTEN_DATA.registerBagLoot(MONSTERS);
// Putrefactory: o Canary publica o Sopping Carcass com loot vazio e sem os
// drops de mar/2025 — mesma correção aplicada ao catálogo do cliente.
require("../game/js/putrefactory.js").registerLoot(MONSTERS);
// Darklight Core: drops muito raros ausentes do dump Canary (crystalline
// armor / white gem / dwarven ring) — mesma correção do cliente.
require("../game/js/darklight-core.js").registerLoot(MONSTERS);
// Gloom Pillars: drops oficiais ausentes do dump Canary (might ring /
// ultimate mana potion / lightning legs / green gem).
require("../game/js/gloom-pillars.js").registerLoot(MONSTERS);
// Stonerefiner (Corym Mines): loot reduzido em 50% — chance de cada
// entrada dividida por 2, mesma redução aplicada no cliente.
require("../game/js/stonerefiner.js").registerLoot(MONSTERS);
// Roshamuul: o miniboss Mawhawk sempre dropa 1x Dream Matter — mesma
// correção de loot aplicada no catálogo do cliente.
require("../game/js/roshamuul.js").registerLoot(MONSTERS);
// Dream Courts: o dump Canary não traz Brain in a Jar nem Purple Tendril
// Lantern no loot do Maxxenius (drops "Raro" oficiais) — mesma correção
// de loot aplicada no catálogo do cliente.
require("../game/js/dream-courts-bosses.js").registerLoot(MONSTERS);
// True Asuras - Thalassara (400+): a True Feverbloom Asura é do update
// Forbidden Gardens (15.30) e não existe no dump Canary — a ficha vem do
// patch da hunt (stats oficiais tibia.com/TibiaWiki balanceados sobre as
// outras True Asuras).
require("../game/js/true-asuras.js").registerMonsters(MONSTERS);
// Mimar Haffar (Moonstone Crater, 400+): boss novo do update 15.30,
// ausente do dump Canary — ficha oficial no patch.
require("../game/js/mimar-haffar.js").registerMonsters(MONSTERS);
// Moonstone Castle (400+): criaturas de quest do update 15.30,
// ausentes do dump Canary — fichas oficiais no patch da hunt.
require("../game/js/moonstone-castle.js").registerMonsters(MONSTERS);
require("../game/js/radiant-skyhold.js").registerMonsters(MONSTERS);
// Final Radiant (800+): Maior Domus + Phosphorus (update 15.30).
require("../game/js/final-radiant.js").registerMonsters(MONSTERS);
// Book World (150+): 6 Inkborn do update 15.10, ausentes do dump
// Canary — fichas oficiais no patch da hunt.
require("../game/js/book-world.js").registerMonsters(MONSTERS);
require("../game/js/the-void.js").registerMonsters(MONSTERS);
// Sir Leonard (Book World, 150+): boss final da Book World Quest do
// update 15.10, ausente do dump Canary — ficha oficial no patch.
require("../game/js/sir-leonard.js").registerMonsters(MONSTERS);
/* Norcferatus Fortress (update 15.10): 7 criaturas ausentes do dump
 * Canary — fichas oficiais registradas no MONSTERS. */
require("../game/js/norcferatus-fortress.js").registerMonsters(MONSTERS);
/* Unhallowed Crypt (update 15.20): 3 criaturas ausentes do dump Canary
 * — fichas oficiais registradas no MONSTERS. */
require("../game/js/unhallowed-crypt.js").registerMonsters(MONSTERS);
/* Roost of the Graveborn Quest (update 15.20): 5 bosses ausentes do
 * dump Canary — fichas oficiais registradas no MONSTERS. */
require("../game/js/roost-graveborn.js").registerMonsters(MONSTERS);
/* Court Warlock (Order of the Stag, update 15.20): boss + Raubritters
 * — fichas oficiais registradas no MONSTERS. */
require("../game/js/court-warlock.js").registerMonsters(MONSTERS);
/* Drume (Order of the Lion, 250+): a skill de summon dos oficiais
 * (summonSlugs/summonMax) é injetada pelo patch — sem isto a autoridade
 * lutava só com as skills do dump e o Drume nunca invocava. */
require("../game/js/drume-boss.js").registerMonsters(MONSTERS);
/* The Mega Magmaoid (Dwelling of the Forgotten, 250+): boss oficial do
 * update 12.70 ausente do dump Canary — ficha oficial no patch. */
require("../game/js/mega-magmaoid-boss.js").registerMonsters(MONSTERS);
/* Dragon Pack (20 Years a Cook Quest / Nimmersatt, 400+): boss oficial do
 * update 13.30 ausente do dump Canary — ficha oficial no patch. */
require("../game/js/dragon-pack-boss.js").registerMonsters(MONSTERS);
/* The Rootkraken (The Rise of Podzilla, 400+): o boss já está no dump
 * Canary; o patch registra os 3 plant things (adds do Root Deep) no
 * MONSTERS. */
require("../game/js/rootkraken-boss.js").registerMonsters(MONSTERS);
const {isDailyMonster,isDailyBoss,dailyMonsterExpMul,dailyBossLootMul}=require("./dailyboost");
function ensureWorldBossMonster(slug,name,hp){
  const cur=MONSTERS[slug];
  if(cur&&Number(cur.hp)>0)return;
  MONSTERS[slug]=Object.assign({},cur||{},{
    name:name,hp:hp,exp:0,damage:Math.max(80,Math.floor(hp/8000)),
    armor:80,defense:80,attackSpeed:2000,speed:230,loot:[],
  });
}
ensureWorldBossMonster("deathstrike","The Deathstrike",200000);
ensureWorldBossMonster("gnomevil","Gnomevil",250000);
ensureWorldBossMonster("abyssador","The Abyssador",340000);
/* Deathstrike, Gnomevil e The Abyssador: 3 major crystalline tokens por
 * participante, sempre. O slug não está no items.json do servidor. */
const WARZONE_CRYSTAL_TOKEN="major-crystalline-token";
const WARZONE_CRYSTAL_COUNT=3;
function isWarzoneCrystalBoss(slug,bossId){
  const s=String(slug||"").toLowerCase();
  const id=String(bossId||"").toLowerCase();
  return s==="deathstrike"||s==="gnomevil"||s==="abyssador"||
    id==="world-boss-wz1"||id==="world-boss-wz2"||id==="world-boss-wz3"||
    id==="wz1"||id==="wz2"||id==="wz3";
}
/* Megalomania: Bag You Desire +50% vs mini-bosses (0.1% → 0.15%). */
for(const slug of ["goshnar-s-megalomania-green","goshnar-s-megalomania-blue"]){
  const m=MONSTERS[slug];if(!m||!Array.isArray(m.loot))continue;
  for(const drop of m.loot)if(drop&&drop.item==="bag-you-desire")drop.chance=0.15;
}
const ITEMS=read("items.json"),AMMO=read("ammo.json"),QUIVER_DATA=read("quivers.json"),QUIVERS=QUIVER_DATA.quivers||{};
const SPELLS_RAW=read("spells.json"),ALL_SPELLS=SPELLS_RAW.spells||SPELLS_RAW,SPELL_FX=read("spellfx.json"),
  AREA_DATA=read("areas.json"),SPELL_TARGET=read("spelltarget.json");
if(ALL_SPELLS["exeta-res"]){ALL_SPELLS["exeta-res"].cd=5000;ALL_SPELLS["exeta-res"].range=7;}
if(ALL_SPELLS["exeta-amp-res"]){ALL_SPELLS["exeta-amp-res"].range=7;ALL_SPELLS["exeta-amp-res"].alvos=9;}
/* 15.25 runtime patches (mesmo contrato do cliente em spelldata_1525.js).
 * O motor lê só JSON estático; AREA_BARRAGE / AREA_ECHO, magias novas e
 * chain não existem no import Canary. Não vm-roda o JS do cliente: ele
 * depende de window.SPELLDATA / SPELLTARGET / AREADATA / MONKSPELLDATA. */
(function applySpellPatch1525(){
  const barr=[];
  for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++){
    if(Math.abs(dx)===2&&Math.abs(dy)===2)continue;
    barr.push([dx,dy]);
  }
  const echo=[];
  for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++)echo.push([dx,dy]);
  AREA_DATA.AREA_BARRAGE={e:barr,n:barr,s:barr,w:barr,sqm:21};
  AREA_DATA.AREA_ECHO={e:echo,n:echo,s:echo,w:echo,sqm:25};
  Object.assign(SPELL_TARGET,{
    "exevo-dir-san":{areaNome:"AREA_BARRAGE",blockWalls:1,needTarget:1,nome:"Divine Barrage",range:5,words:"exevo dir san"},
    "exevo-dir-moe":{areaNome:"AREA_BARRAGE",blockWalls:1,needTarget:1,nome:"Ethereal Barrage",range:5,words:"exevo dir moe"},
    "exevo-fur-frigo":{blockWalls:1,needTarget:1,nome:"Forked Glacier",range:7,words:"exevo fur frigo"},
    "exevo-fur-tera":{blockWalls:1,needTarget:1,nome:"Forked Thorns",range:7,words:"exevo fur tera"},
    "exevo-mort-ora":{areaNome:"AREA_ECHO",blockWalls:1,needTarget:1,nome:"Death Echo",range:5,words:"exevo mort ora"},
  });
  if(SPELL_TARGET["exori-amp-vis"])SPELL_TARGET["exori-amp-vis"].range=7;
  if(SPELL_TARGET["exevo-gran-frigo-hur"])SPELL_TARGET["exevo-gran-frigo-hur"].areaNome="AREA_WAVE7";
  /* Ondas/feixes Canary: a matriz mora em spells.json, mas spelltarget.json
   * omite areaNome em vis hur / vis lux / gran vis lux. Sem o nome a
   * autoridade ainda resolve s.area; o cliente (areaNameOf) e o FX caem
   * no fallback N-nearest. Length×width = a matriz do register_spells.lua. */
  const CANARY_DIR_AREAS={
    "exevo-flam-hur":"AREA_WAVE4","exevo-frigo-hur":"AREA_WAVE4",
    "exevo-infir-flam-hur":"AREA_WAVE4","exevo-infir-frigo-hur":"AREA_WAVE4",
    "exevo-dis-flam-hur":"AREA_WAVE4","exevo-gran-flam-hur":"AREA_WAVE7",
    "exevo-gran-frigo-hur":"AREA_WAVE7","exevo-vis-hur":"AREA_SQUAREWAVE5",
    "exevo-tera-hur":"AREA_SQUAREWAVE5","exevo-vis-lux":"AREA_BEAM5",
    "exevo-gran-vis-lux":"AREA_BEAM8","exevo-max-mort":"AREA_BEAM6",
    "exori-min":"AREA_WAVE6",
  };
  for(const id of Object.keys(CANARY_DIR_AREAS)){
    const nome=CANARY_DIR_AREAS[id],s=ALL_SPELLS[id],meta=SPELL_TARGET[id]||(SPELL_TARGET[id]={});
    if(s)s.area=nome;
    meta.areaNome=nome;
  }
  function escala(id,fator){
    const s=ALL_SPELLS[id],f=s&&s.f;if(!f)return;
    for(const k of ["mlMin","mlMax","flatMin","flatMax","saMin","saMax","skMin","skMax","atMin","atMax"])
      if(typeof f[k]==="number")f[k]*=fator;
  }
  if(ALL_SPELLS["exori"])ALL_SPELLS["exori"].mana=125;
  if(ALL_SPELLS["exori-gran"])ALL_SPELLS["exori-gran"].mana=360;
  if(ALL_SPELLS["exori-mas"])ALL_SPELLS["exori-mas"].mana=200;
  if(ALL_SPELLS["exura-infir-ico"]){
    const s=ALL_SPELLS["exura-infir-ico"];
    s.f={modo:"magic",lvlMin:0.2,mlMin:1.795,flatMin:15,lvlMax:0.2,mlMax:1.795,flatMax:30};
    s.grupos={"2":2000};s.gcd=2000;
  }
  if(ALL_SPELLS["exura-ico"]){
    const s=ALL_SPELLS["exura-ico"];s.mana=60;
    s.f={modo:"magic",lvlMin:0.2,mlMin:4,flatMin:70,lvlMax:0.2,mlMax:7.95,flatMax:143};
    s.grupos={"2":2000};s.gcd=2000;
  }
  if(ALL_SPELLS["exura-med-ico"]){
    const s=ALL_SPELLS["exura-med-ico"];s.mana=135;
    s.f={modo:"magic",lvlMin:0.4,mlMin:8,flatMin:225,lvlMax:0.4,mlMax:15.9,flatMax:459};
    s.grupos={"2":2000};s.gcd=2000;
  }
  if(ALL_SPELLS["exura-gran-ico"]){
    const s=ALL_SPELLS["exura-gran-ico"];s.mana=300;s.cd=120000;
    s.f={modo:"magic",lvlMin:0.2,mlMin:70,flatMin:500,lvlMax:0.2,mlMax:92,flatMax:620};
    s.grupos={"2":2000};s.gcd=2000;
  }
  for(const [id,r] of [["exori-gran-flam",125/90],["exori-gran-vis",125/90],
    ["exori-gran-tera",115/90],["exori-gran-frigo",115/90],
    ["exori-max-flam",210/150],["exori-max-vis",210/150],
    ["exori-max-tera",195/150],["exori-max-frigo",195/150]]){
    escala(id,r);
    if(ALL_SPELLS[id])ALL_SPELLS[id].range=7;
    if(SPELL_TARGET[id])SPELL_TARGET[id].range=7;
  }
  if(ALL_SPELLS["exori-amp-vis"]){
    const s=ALL_SPELLS["exori-amp-vis"];
    escala("exori-amp-vis",110/70);s.range=7;s.chain=3;
  }
  escala("exevo-mas-san",(160/140)*1.30); // 15.25 base + idle +30%
  escala("exevo-gran-mas-tera",175/150);
  escala("exura-gran-san",500/400);
  escala("exori-min",80/72);
  if(ALL_SPELLS["exevo-max-mort"])ALL_SPELLS["exevo-max-mort"].lvl=66;
  if(ALL_SPELLS["exana-amp-res"])ALL_SPELLS["exana-amp-res"].range=7;
  if(SPELL_TARGET["exana-amp-res"])SPELL_TARGET["exana-amp-res"].range=7;
  if(ALL_SPELLS["utamo-tempo-san"]){
    ALL_SPELLS["utamo-tempo-san"].cd=4000;
    ALL_SPELLS["utamo-tempo-san"].grupos={"3":2000,"7":2000};
  }
  if(ALL_SPELLS["exori-amp-pug"]){ALL_SPELLS["exori-amp-pug"].cd=12000;ALL_SPELLS["exori-amp-pug"].monkPow=85;}
  if(ALL_SPELLS["exura-mas-nia"]){ALL_SPELLS["exura-mas-nia"].mana=400;ALL_SPELLS["exura-mas-nia"].icon=206;}
  if(ALL_SPELLS["utito-tempo"])Object.assign(ALL_SPELLS["utito-tempo"],{
    lvl:20,mana:20,icon:187,stance:1,cd:2000,grupos:{"3":2000,"7":2000},gcd:2000});
  if(ALL_SPELLS["utamo-tempo"])Object.assign(ALL_SPELLS["utamo-tempo"],{
    lvl:20,mana:20,icon:188,stance:1,cd:2000,grupos:{"3":2000,"7":2000},gcd:2000});
  if(ALL_SPELLS["utito-tempo-san"]){
    ALL_SPELLS["utori-con"]=Object.assign({},ALL_SPELLS["utito-tempo-san"],{
      id:"utori-con",words:"utori con",name:"Sharpshooter",
      lvl:20,mana:250,icon:189,stance:1,cd:10000,grupos:{"3":2000,"7":10000},gcd:2000});
    delete ALL_SPELLS["utito-tempo-san"];
  }
  if(ALL_SPELLS["exevo-gran-frigo-hur"]){
    ALL_SPELLS["exevo-gran-frigo-hur"].cd=4000;
    ALL_SPELLS["exevo-gran-frigo-hur"].area="AREA_WAVE7";
    ALL_SPELLS["exevo-gran-frigo-hur"].alvos=17;
  }
  if(ALL_SPELLS["exura-gran-sio"]){
    const s=ALL_SPELLS["exura-gran-sio"];
    escala("exura-gran-sio",2000/650);s.lvl=275;s.cd=15000;
  }
  if(!ALL_SPELLS["exura-gran-tio-sio"]){
    const src=ALL_SPELLS["exura-gran-sio"]||{};
    ALL_SPELLS["exura-gran-tio-sio"]={
      id:"exura-gran-tio-sio",name:"Restore Friend",words:"exura gran tio sio",
      type:"heal",vocs:["druid"],mana:500,lvl:275,cd:30000,needTarget:true,range:7,premium:true,
      f:src.f?Object.assign({},src.f):undefined,
      grupos:src.grupos?Object.assign({},src.grupos):{"2":1000},gcd:src.gcd||1000};
  }else ALL_SPELLS["exura-gran-tio-sio"].cd=30000;
  Object.assign(ALL_SPELLS,{
    "exori-ico-scu":{id:"exori-ico-scu",sid:298,name:"Shield Bash",words:"exori ico scu",type:"attack",
      lvl:18,mana:30,soul:0,ml:0,icon:191,vocs:["knight"],cd:4000,grupos:{"1":2000},gcd:2000,
      premium:true,needTarget:true,param:false,group:"attack",element:"physical",range:1,
      shieldSpell:1,weakNext:0.5,fx:"shield-bash-effect",
      f:{modo:"skill",saMin:0,skMin:0.35,atMin:0.35,lvlMin:0.2,flatMin:44,saMax:0,skMax:0.6,atMax:0.6,lvlMax:0.2,flatMax:66},aggr:true},
    "exori-scu":{id:"exori-scu",sid:299,name:"Shield Slam",words:"exori scu",type:"attack",
      lvl:30,mana:110,soul:0,ml:0,icon:192,vocs:["knight"],cd:6000,grupos:{"1":2000},gcd:2000,
      premium:true,needTarget:false,param:false,group:"attack",element:"physical",
      area:"AREA_SQUARE1X1",alvos:8,shieldSpell:1,weakNext:0.5,fx:"shield-bash-effect",
      f:{modo:"skill",saMin:0,skMin:0.3,atMin:0.3,lvlMin:0.2,flatMin:42,saMax:0,skMax:0.5,atMax:0.5,lvlMax:0.2,flatMax:62},aggr:true},
    "exevo-dir-san":{id:"exevo-dir-san",sid:300,name:"Divine Barrage",words:"exevo dir san",type:"attack",
      lvl:70,mana:175,soul:0,ml:0,icon:193,vocs:["paladin"],cd:4000,grupos:{"1":2000},gcd:2000,
      premium:true,needTarget:true,param:false,group:"attack",element:"holy",
      area:"AREA_BARRAGE",alvos:21,range:5,fx:"divine-barrage-effect",
      f:{modo:"magic",lvlMin:0.2,mlMin:4,flatMin:112,lvlMax:0.2,mlMax:6,flatMax:168},aggr:true},
    "exevo-dir-moe":{id:"exevo-dir-moe",sid:301,name:"Ethereal Barrage",words:"exevo dir moe",type:"attack",
      lvl:60,mana:135,soul:0,ml:0,icon:194,vocs:["paladin"],cd:4000,grupos:{"1":2000},gcd:2000,
      premium:true,needTarget:true,param:false,group:"attack",element:"physical",
      area:"AREA_BARRAGE",alvos:21,range:5,fx:"ethereal-barrage-effect",
      f:{modo:"skill",saMin:0,skMin:0.33333,atMin:0,lvlMin:0.2,flatMin:32,saMax:0,skMax:1,atMax:0,lvlMax:0.2,flatMax:48},aggr:true},
    "exevo-fur-frigo":{id:"exevo-fur-frigo",sid:302,name:"Forked Glacier",words:"exevo fur frigo",type:"attack",
      lvl:90,mana:180,soul:0,ml:0,icon:195,vocs:["druid"],cd:6000,grupos:{"1":2000},gcd:2000,
      premium:true,needTarget:true,param:false,group:"attack",element:"ice",chain:7,chainDist:4,range:7,
      fx:"forked-glacier-effect",missile:"ice",chainFx:"chain-effect-blue",
      f:{modo:"magic",lvlMin:0.2,mlMin:3,flatMin:78,lvlMax:0.2,mlMax:4.5,flatMax:116},aggr:true},
    "exevo-fur-tera":{id:"exevo-fur-tera",sid:303,name:"Forked Thorns",words:"exevo fur tera",type:"attack",
      lvl:80,mana:180,soul:0,ml:0,icon:196,vocs:["druid"],cd:6000,grupos:{"1":2000},gcd:2000,
      premium:true,needTarget:true,param:false,group:"attack",element:"earth",chain:6,chainDist:4,range:7,
      fx:"forked-thorns-effect",missile:"earth",chainFx:"chain-effect-green",
      f:{modo:"magic",lvlMin:0.2,mlMin:3,flatMin:84,lvlMax:0.2,mlMax:4.5,flatMax:126},aggr:true},
    "exevo-mort-ora":{id:"exevo-mort-ora",sid:304,name:"Death Echo",words:"exevo mort ora",type:"attack",
      lvl:120,mana:150,soul:0,ml:0,icon:197,vocs:["sorcerer"],cd:6000,grupos:{"1":2000},gcd:2000,
      premium:true,needTarget:true,param:false,group:"attack",element:"death",
      area:"AREA_ECHO",alvos:25,range:5,echo:0.5,fx:"death-echo-effect",missile:"death",
      f:{modo:"magic",lvlMin:0.2,mlMin:3,flatMin:68,lvlMax:0.2,mlMax:5,flatMax:102},aggr:true},
    "exori-mas-amp-pug":{id:"exori-mas-amp-pug",sid:305,name:"Thousand Fist Blows",words:"exori mas amp pug",type:"attack",
      lvl:120,mana:145,soul:0,ml:0,icon:205,vocs:["monk"],cd:12000,grupos:{"1":2000},gcd:2000,
      premium:true,needTarget:true,param:false,group:"attack",element:"physical",range:1,
      monk:"builder",monkPow:62,area:"AREA_SQUARE1X1",alvos:9,fx:"thousand-fist-effect",aggr:true},
    "exori-infir-amp-pug":{id:"exori-infir-amp-pug",sid:306,name:"Lesser Mystic Repulse",words:"exori infir amp pug",type:"attack",
      lvl:6,mana:30,soul:0,ml:0,icon:207,vocs:["monk"],cd:20000,grupos:{"1":2000},gcd:2000,
      premium:false,needTarget:true,param:false,group:"attack",element:"physical",range:7,
      monk:"builder",monkPow:25,fx:"blow-white",aggr:true},
    "utori-hur":{id:"utori-hur",sid:307,name:"Divine Defiance",words:"utori hur",type:"support",
      lvl:20,mana:250,soul:0,ml:0,icon:190,vocs:["paladin"],cd:10000,grupos:{"3":2000,"7":10000},gcd:2000,
      premium:true,needTarget:false,param:false,group:"support",stance:1,fx:"stance-divine-defiance",aggr:false},
    "uteta-flam":{id:"uteta-flam",sid:308,name:"Master of Flames",words:"uteta flam",type:"support",
      lvl:20,mana:400,soul:0,ml:0,icon:198,vocs:["sorcerer"],cd:10000,grupos:{"3":2000,"7":10000},gcd:2000,
      premium:true,needTarget:false,param:false,group:"support",stance:1,fx:"stance-master-flames",aggr:false},
    "uteta-vis":{id:"uteta-vis",sid:309,name:"Master of Thunder",words:"uteta vis",type:"support",
      lvl:20,mana:400,soul:0,ml:0,icon:199,vocs:["sorcerer"],cd:10000,grupos:{"3":2000,"7":10000},gcd:2000,
      premium:true,needTarget:false,param:false,group:"support",stance:1,fx:"stance-master-thunder",aggr:false},
    "uteta-mort":{id:"uteta-mort",sid:310,name:"Master of Decay",words:"uteta mort",type:"support",
      lvl:20,mana:400,soul:0,ml:0,icon:200,vocs:["sorcerer"],cd:10000,grupos:{"3":2000,"7":10000},gcd:2000,
      premium:true,needTarget:false,param:false,group:"support",stance:1,fx:"stance-master-decay",aggr:false},
    "exori-kor-tempo":{id:"exori-kor-tempo",sid:311,name:"Aura of Sapped Strength",words:"exori kor tempo",type:"support",
      lvl:175,mana:1500,soul:0,ml:0,icon:201,vocs:["sorcerer"],cd:10000,grupos:{"3":2000,"7":10000},gcd:2000,
      premium:true,needTarget:false,param:false,group:"support",stance:1,fx:"stance-sapped-strength",aggr:false},
    "exori-moe-tempo":{id:"exori-moe-tempo",sid:312,name:"Aura of Exposed Weakness",words:"exori moe tempo",type:"support",
      lvl:175,mana:1500,soul:0,ml:0,icon:202,vocs:["sorcerer"],cd:10000,grupos:{"3":2000,"7":10000},gcd:2000,
      premium:true,needTarget:false,param:false,group:"support",stance:1,fx:"stance-exposed-weakness",aggr:false},
    "utura-sio":{id:"utura-sio",sid:313,name:"Shared Conservation",words:"utura sio",type:"support",
      lvl:20,mana:400,soul:0,ml:0,icon:203,vocs:["druid"],cd:10000,grupos:{"3":2000,"7":10000},gcd:2000,
      premium:true,needTarget:false,param:false,group:"support",stance:1,fx:"stance-shared-conservation",aggr:false},
    "utito-dru":{id:"utito-dru",sid:314,name:"Elemental Synthesis",words:"utito dru",type:"support",
      lvl:20,mana:400,soul:0,ml:0,icon:204,vocs:["druid"],cd:10000,grupos:{"3":2000,"7":10000},gcd:2000,
      premium:true,needTarget:false,param:false,group:"support",stance:1,fx:"stance-elemental-synthesis",aggr:false},
  });
  Object.assign(SPELL_TARGET,{
    "exori-ico-scu":{blockWalls:1,needTarget:1,nome:"Shield Bash",range:1,words:"exori ico scu"},
    "exori-scu":{areaNome:"AREA_SQUARE1X1",self:1,nome:"Shield Slam",words:"exori scu"},
    "exori-mas-amp-pug":{areaNome:"AREA_SQUARE1X1",blockWalls:1,needTarget:1,nome:"Thousand Fist Blows",range:1,words:"exori mas amp pug"},
    "exori-infir-amp-pug":{blockWalls:1,needTarget:1,nome:"Lesser Mystic Repulse",range:7,words:"exori infir amp pug"},
  });
  for(const id of ["exori","exori-gran","exori-mas","exori-min"]){
    SPELL_TARGET[id]=Object.assign({},SPELL_TARGET[id]||{},{self:1});
    const s=ALL_SPELLS[id],meta=SPELL_TARGET[id];
    if(s&&meta&&meta.areaNome)s.area=meta.areaNome;
  }
  for(const id of Object.keys(SPELL_TARGET)){
    const s=ALL_SPELLS[id],meta=SPELL_TARGET[id];
    if(s&&meta&&meta.areaNome&&typeof s.area!=="string")s.area=meta.areaNome;
  }
  SPELL_FX.words=SPELL_FX.words||{};SPELL_FX.names=SPELL_FX.names||{};
  Object.assign(SPELL_FX.words,{
    "exori ico scu":{fx:"shield-bash-effect"},"exori scu":{fx:"shield-bash-effect"},
    "exevo dir san":{fx:"divine-barrage-effect"},"exevo dir moe":{fx:"ethereal-barrage-effect"},
    "exevo tempo mas san":{fx:"divine-grenade-effect"},
    "exevo fur frigo":{fx:"forked-glacier-effect",miss:"ice"},
    "exevo fur tera":{fx:"forked-thorns-effect",miss:"earth"},
    "exevo mort ora":{fx:"death-echo-effect",miss:"death"},
    "exori mas amp pug":{fx:"thousand-fist-effect"},
    // Canary CONST_ANI_ETHEREALSPEAR — never the wooden spear strip.
    "exori con":{fx:"hit-area",miss:"ethereal-spear"},
    "exori gran con":{fx:"hit-area",miss:"ethereal-spear"},
    "exori infir con":{fx:"hit-area",miss:"ethereal-spear"},
    "utito tempo":{fx:"stance-blood-rage"},"utamo tempo":{fx:"stance-protector"},
    "utori con":{fx:"stance-sharpshooter"},"utori hur":{fx:"stance-divine-defiance"},
    "uteta flam":{fx:"stance-master-flames"},"uteta vis":{fx:"stance-master-thunder"},
    "uteta mort":{fx:"stance-master-decay"},
    "exori kor tempo":{fx:"stance-sapped-strength"},"exori moe tempo":{fx:"stance-exposed-weakness"},
    "utura sio":{fx:"stance-shared-conservation"},"utito dru":{fx:"stance-elemental-synthesis"},
  });
  Object.assign(SPELL_FX.names,{
    "forked glacier":{fx:"forked-glacier-effect",miss:"ice"},
    "forked thorns":{fx:"forked-thorns-effect",miss:"earth"},
    "ethereal spear":{fx:"hit-area",miss:"ethereal-spear"},
    "strong ethereal spear":{fx:"hit-area",miss:"ethereal-spear"},
    "lesser ethereal spear":{fx:"hit-area",miss:"ethereal-spear"},
  });
  if(ALL_SPELLS["utito-tempo"])ALL_SPELLS["utito-tempo"].fx="stance-blood-rage";
  if(ALL_SPELLS["utamo-tempo"])ALL_SPELLS["utamo-tempo"].fx="stance-protector";
  if(ALL_SPELLS["utori-con"])ALL_SPELLS["utori-con"].fx="stance-sharpshooter";
  if(ALL_SPELLS["exevo-tempo-mas-san"])ALL_SPELLS["exevo-tempo-mas-san"].fx="divine-grenade-effect";
  delete ALL_SPELLS["exori-dir-san"];
  delete ALL_SPELLS["exori-dir-moe"];
  delete ALL_SPELLS["uteta-tio"];
})();
let POTIONS={},RUNES={};
try{
  const ctx={window:{}};vm.runInNewContext(fs.readFileSync(path.join(__dirname,"..","game","js","supplydata.js"),"utf8"),ctx);
  POTIONS=(ctx.window.SUPPLYDATA&&ctx.window.SUPPLYDATA.potions)||{};
  RUNES=(ctx.window.SUPPLYDATA&&ctx.window.SUPPLYDATA.runas)||{};
}catch(e){POTIONS={};RUNES={};}
let RUNEDATA={};
try{
  const ctx={window:{}};vm.runInNewContext(fs.readFileSync(path.join(__dirname,"..","game","js","runedata.js"),"utf8"),ctx);
  RUNEDATA=ctx.window.RUNEDATA||{};
}catch(e){RUNEDATA={};}
(function applyRunePatch1525(){
  for(const id of ["avalanche-rune","great-fireball-rune","thunderstorm-rune","stone-shower-rune"]){
    const r=RUNEDATA[id];if(!r||!r.f)continue;
    for(const k of ["mlMin","mlMax","flatMin","flatMax"])if(typeof r.f[k]==="number")r.f[k]*=1.25;
  }
  if(RUNEDATA["explosion-rune"]){
    RUNEDATA["explosion-rune"].area={h:3,raio:1,sqm:9,w:3};
    RUNEDATA["explosion-rune"].areaNome="AREA_SQUARE1X1";
  }
})();
let MONKSPELLDATA={};
try{
  const ctx={window:{}};vm.runInNewContext(fs.readFileSync(path.join(__dirname,"..","game","js","monkspelldata.js"),"utf8"),ctx);
  MONKSPELLDATA=ctx.window.MONKSPELLDATA||{};
}catch(e){MONKSPELLDATA={};}
if(MONKSPELLDATA["exori-amp-pug"]){MONKSPELLDATA["exori-amp-pug"].pow=85;MONKSPELLDATA["exori-amp-pug"].cd=12000;}
if(MONKSPELLDATA["exori-med-pug"]){
  MONKSPELLDATA["exori-med-pug"].chain={alvos:16,dist:2,flood:1,seedAdj:1,maxRange:10};
}
if(MONKSPELLDATA["exori-gran-mas-nia"]){
  MONKSPELLDATA["exori-gran-mas-nia"].chain={alvos:8,dist:2};
  MONKSPELLDATA["exori-gran-mas-nia"].echo=0.5;
  MONKSPELLDATA["exori-gran-mas-nia"].lvl=300;
}
if(MONKSPELLDATA["exori-infir-nia"])MONKSPELLDATA["exori-infir-nia"].mana=18;
if(MONKSPELLDATA["exori-mas-nia"])MONKSPELLDATA["exori-mas-nia"].mana=195;
if(MONKSPELLDATA["exura-mas-nia"]){
  delete MONKSPELLDATA["exura-mas-nia"].monk;
  MONKSPELLDATA["exura-mas-nia"].mana=400;
}
if(MONKSPELLDATA["utevo-nia"])MONKSPELLDATA["utevo-nia"].cd=120000;
if(MONKSPELLDATA["utamo-tio"])MONKSPELLDATA["utamo-tio"].cd=600000;
if(MONKSPELLDATA["uteta-res-tio"])MONKSPELLDATA["uteta-res-tio"].cd=7200000;
delete MONKSPELLDATA["uteta-tio"];
MONKSPELLDATA["exori-mas-amp-pug"]={
  cd:12000,element:"physical",fx:"thousand-fist-effect",gcd:2000,lvl:120,mana:145,
  monk:"builder",nome:"Thousand Fist Blows",pow:62,range:1,area:{raio:1,sqm:9},words:"exori mas amp pug"};
MONKSPELLDATA["exori-infir-amp-pug"]={
  cd:20000,element:"physical",fx:"blow-white",gcd:2000,lvl:6,mana:30,
  monk:"builder",nome:"Lesser Mystic Repulse",pow:25,range:7,words:"exori infir amp pug"};
/* Weapon Proficiency: árvores + tabela de XP oficiais (mesmo arquivo do
 * cliente, gerado por tools/build_proficiency.js). */
let PROFDATA=null;
try{
  const ctx={window:{}};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,"..","game","js","proficiencydata.js"),"utf8"),ctx);
  PROFDATA=ctx.window.PROFDATA||null;
}catch(e){PROFDATA=null;}
if(ALL_SPELLS["exori-med-pug"]&&MONKSPELLDATA["exori-med-pug"]&&MONKSPELLDATA["exori-med-pug"].chain){
  const ch=MONKSPELLDATA["exori-med-pug"].chain;
  ALL_SPELLS["exori-med-pug"].chain=ch.alvos;
  ALL_SPELLS["exori-med-pug"].chainDist=ch.dist;
  if(ch.flood)ALL_SPELLS["exori-med-pug"].chainFlood=1;
  if(ch.seedAdj)ALL_SPELLS["exori-med-pug"].chainSeedAdj=1;
  if(ch.maxRange)ALL_SPELLS["exori-med-pug"].chainMaxRange=ch.maxRange;
}
if(ALL_SPELLS["exori-gran-mas-nia"]&&MONKSPELLDATA["exori-gran-mas-nia"]){
  const md=MONKSPELLDATA["exori-gran-mas-nia"];
  if(md.chain){ALL_SPELLS["exori-gran-mas-nia"].chain=md.chain.alvos;ALL_SPELLS["exori-gran-mas-nia"].chainDist=md.chain.dist;}
  if(md.echo)ALL_SPELLS["exori-gran-mas-nia"].echo=md.echo;
}
Object.assign(POTIONS,{
  // Fallbacks alinhados ao Canary potions.lua (15.x) — só usados se supplydata falhar.
  "supreme-health-potion":POTIONS["supreme-health-potion"]||{hp:[875,1125],mp:null,lvl:200,tipo:"hp",vocs:["knight"]},
  "ultimate-health-potion":POTIONS["ultimate-health-potion"]||{hp:[650,850],mp:null,lvl:130,tipo:"hp",vocs:["knight"]},
  "ultimate-spirit-potion":POTIONS["ultimate-spirit-potion"]||{hp:[420,580],mp:[250,350],lvl:130,tipo:"hpmp",vocs:["paladin","monk"]},
  "great-spirit-potion":POTIONS["great-spirit-potion"]||{hp:[250,350],mp:[100,200],lvl:80,tipo:"hpmp",vocs:["paladin","monk"]},
  "superior-mana-potion":POTIONS["superior-mana-potion"]||{mp:[240,360],lvl:100,tipo:"mp",vocs:["sorcerer","druid","paladin","monk"]},
  "distilled-superior-mana-potion":POTIONS["distilled-superior-mana-potion"]||{mp:[240,360],lvl:130,tipo:"mp",
    vocs:["sorcerer","druid","paladin","knight","monk"]},
  "distilled-ultimate-mana-potion":POTIONS["distilled-ultimate-mana-potion"]||{mp:[425,575],lvl:200,tipo:"mp",
    vocs:["sorcerer","druid","paladin","knight","monk"]},
});
// 15.25.3a4a52: great mana potion passou a ser de todas as vocações (EK incluso).
if(POTIONS["great-mana-potion"]){
  POTIONS["great-mana-potion"].vocs=["sorcerer","druid","paladin","knight","monk"];
}
// Distilled superior: patch de nível se supplydata antigo ainda tiver lvl 100.
if(POTIONS["distilled-superior-mana-potion"]){
  POTIONS["distilled-superior-mana-potion"].lvl=130;
  POTIONS["distilled-superior-mana-potion"].vocs=["sorcerer","druid","paladin","knight","monk"];
}
const POTION_CD_MS=1000; // Canary EX_ACTIONS / OTC: HP+mana+spirit compartilham 1s
const SUPPLY_PRICE={
  "lightest-missile-rune":5,"lightest-magic-missile-rune":5,"light-stone-shower-rune":5,"light-magic-missile-rune":12,
  "intense-healing-rune":95,"ultimate-healing-rune":175,"stalagmite-rune":12,"heavy-magic-missile-rune":25,
  "fireball-rune":30,"holy-missile-rune":16,"icicle-rune":30,"stone-shower-rune":37,"thunderstorm-rune":37,
  "avalanche-rune":57,"great-fireball-rune":57,"explosion-rune":31,"sudden-death-rune":162,
  "small-health-potion":20,"health-potion":45,"mana-potion":50,"strong-health-potion":100,"strong-mana-potion":80,
  "great-health-potion":190,"great-mana-potion":120,"great-spirit-potion":190,"ultimate-health-potion":310,
  "ultimate-mana-potion":438,"supreme-health-potion":625,"ultimate-spirit-potion":488,"superior-mana-potion":254,
  "distilled-superior-mana-potion":381,"distilled-ultimate-mana-potion":732,
};
const HEALTH_POTION_ORDER=["supreme-health-potion","ultimate-health-potion","ultimate-spirit-potion",
  "great-health-potion","great-spirit-potion","strong-health-potion","health-potion","small-health-potion",
  "ultimate-healing-rune","intense-healing-rune"];
const MANA_POTION_ORDER=["distilled-ultimate-mana-potion","ultimate-mana-potion","distilled-superior-mana-potion",
  "superior-mana-potion","great-mana-potion","strong-mana-potion","mana-potion"];

for(const slug of Object.keys(AMMO)){const raw=AMMO[slug];ITEMS[slug]=Object.assign({},ITEMS[slug]||{},raw,
  {name:raw.n||slug,slot:"ammo",type:"ammo",attack:Number(raw.atk)||0,level:Number(raw.lvl)||0});}
for(const slug of Object.keys(QUIVERS)){const raw=QUIVERS[slug];ITEMS[slug]=Object.assign({},ITEMS[slug]||{},raw,
  {name:raw.nome||slug,slot:"shield",type:"quiver",level:Number(raw.lvl)||0});}
try{
  const js=path.join(__dirname,"..","game","js");
  const sandbox={window:{},console};
  vm.runInNewContext(fs.readFileSync(path.join(js,"gamedata.js"),"utf8"),sandbox);
  sandbox.GAMEDATA=sandbox.window.GAMEDATA;
  // Canary full monster dump: as hunts do 15.x usam MONSTERDATA para spawn
  // e loot, mas o gamedata base só traz os 102 monstros clássicos.
  try{
    vm.runInNewContext(fs.readFileSync(path.join(js,"monsterdata.js"),"utf8"),sandbox);
    sandbox.MONSTERDATA=sandbox.window.MONSTERDATA;
  }catch(_md){sandbox.MONSTERDATA={};}
  // hard-hunts registra loot Cobra/MOTA (preços NPC) ausente do gamedata base —
  // sem isso Sell All online não encontra o item e a pouch “trava”.
  try{vm.runInNewContext(fs.readFileSync(path.join(js,"hard-hunts.js"),"utf8"),sandbox);}catch(_hh){/* opcional */}
  // Materiais de imbue (mat-*): npcSell para VENDER manual; sell=0 + _imbMat
  // para Sell All / autoseller pularem no servidor.
  try{vm.runInNewContext(fs.readFileSync(path.join(js,"patch_imbuement.js"),"utf8"),sandbox);}catch(_imb){/* opcional */}
  // Soul War boss loot stubs (sem preço) + tabela Yasir (TibiaWiki) — Sell All
  // online precisa de greed-s-arm / figurines etc. no catálogo ITEMS.
  try{vm.runInNewContext(fs.readFileSync(path.join(js,"soulwar.js"),"utf8"),sandbox);}catch(_sw){/* opcional */}
  try{vm.runInNewContext(fs.readFileSync(path.join(js,"yasir-prices.js"),"utf8"),sandbox);}catch(_yp){/* opcional */}
  // Secret Library: itens de loot (silken bookmark, book page, glowing rune
  // etc.) — sem isso o Sell All online não precifica e pula esses drops.
  try{vm.runInNewContext(fs.readFileSync(path.join(js,"hardcore-library.js"),"utf8"),sandbox);}catch(_hl){/* opcional */}
  // The Dread Maiden (Feast of Souls): carregado no loop "Conteúdo novo"
  // abaixo (const top-level quebraria numa segunda execução no sandbox).
  // Deeplings World Change: itens de loot (broccoli, true book of death) +
  // hunt da bossroom — sem isso o Sell All online não precifica os drops.
  try{vm.runInNewContext(fs.readFileSync(path.join(js,"deepling-bosses.js"),"utf8"),sandbox);}catch(_dp){/* opcional */}
  // Buried Cathedral: itens de loot (ectoplasms, hexagonal ruby etc.) +
  // hunt 250+ — sem isso o Sell All online não precifica os drops.
  try{vm.runInNewContext(fs.readFileSync(path.join(js,"buried-cathedral.js"),"utf8"),sandbox);}catch(_bc){/* opcional */}
  // Ingol Terrain: creature products (harpy feathers, liodile fang etc.) +
  // hunt 250+ — sem isso o Sell All online não precifica os drops.
  try{vm.runInNewContext(fs.readFileSync(path.join(js,"ingol-terrain.js"),"utf8"),sandbox);}catch(_ig){/* opcional */}
  try{vm.runInNewContext(fs.readFileSync(path.join(js,"roshamuul.js"),"utf8"),sandbox);}catch(_rh){/* opcional */}
  // The Prison (Roshamuul): 3 andares 250+ + itens de loot (unholy bone,
  // skeleton decoration etc.) — sem isso o Sell All online não precifica.
  try{vm.runInNewContext(fs.readFileSync(path.join(js,"prison.js"),"utf8"),sandbox);}catch(_pr){/* opcional */}
  // Salamander's Cave (Venore): hunt 0–100 + itens de loot (swampling moss,
  // damselfly wing etc.) — sem isso o Sell All online não precifica.
  try{vm.runInNewContext(fs.readFileSync(path.join(js,"salamander-cave.js"),"utf8"),sandbox);}catch(_sc){/* opcional */}
  // Stonerefiner (Corym Mines): hunt 1–100 + itens de loot (rare earth,
  // poisonous slime etc.) — sem isso o Sell All online não precifica.
  try{vm.runInNewContext(fs.readFileSync(path.join(js,"stonerefiner.js"),"utf8"),sandbox);}catch(_st){/* opcional */}
  // Faceless Bane: boss simples da Buried Cathedral (acesso pela missão).
  try{vm.runInNewContext(fs.readFileSync(path.join(js,"faceless-bane.js"),"utf8"),sandbox);}catch(_fb){/* opcional */}
  // Leiden: boss de entrada (nível 150+), sem mecânica própria.
  try{vm.runInNewContext(fs.readFileSync(path.join(js,"leiden.js"),"utf8"),sandbox);}catch(_ld){/* opcional */}
  // Deathlings - Sunken Temple: hunt 250+ (Deathling Spellsinger / Scout).
  try{vm.runInNewContext(fs.readFileSync(path.join(js,"deathlings-sunken-temple.js"),"utf8"),sandbox);}catch(_dt){/* opcional */}
  // Deeplings Deeper: hunt 100–250 (Deepling Guard / Warrior / Tyrant).
  try{vm.runInNewContext(fs.readFileSync(path.join(js,"deeplings-deeper.js"),"utf8"),sandbox);}catch(_dd){/* opcional */}
  // Falcon Bastion: hunt 250+ (Falcon Knight/Paladin + mini bosses).
  try{vm.runInNewContext(fs.readFileSync(path.join(js,"falcon-bastion.js"),"utf8"),sandbox);}catch(_fb){/* opcional */}
  // Grand Master Oberon: boss 250+ com mecânica de debate + NPC Falcon Forge.
  try{vm.runInNewContext(fs.readFileSync(path.join(js,"grandmaster-oberon.js"),"utf8"),sandbox);}catch(_ob){/* opcional */}
  // (debate do Oberon removido — OBERON_DEBATE não existe mais)
  // Doctor Marrow: boss de The Cradle of Monsters (nível 250+).
  try{vm.runInNewContext(fs.readFileSync(path.join(js,"doctor-marrow.js"),"utf8"),sandbox);}catch(_dm){/* opcional */}
  vm.runInNewContext(fs.readFileSync(path.join(js,"weapondata.js"),"utf8"),sandbox);
  sandbox.WEAPONDATA=sandbox.window.WEAPONDATA;
  vm.runInNewContext(fs.readFileSync(path.join(js,"weapons.js"),"utf8"),sandbox);
  if(typeof sandbox.fundirWeaponData==="function")sandbox.fundirWeaponData();
  vm.runInNewContext(fs.readFileSync(path.join(js,"accessorydata.js"),"utf8"),sandbox);
  vm.runInNewContext(fs.readFileSync(path.join(js,"supply-stash-data.js"),"utf8"),sandbox);
  // Dawnport starter items (scorcher, chiller, spellbook, simple-jo-staff):
  // supplies.js registra os itens extras em GAMEDATA; sem isso o servidor
  // nao conhece a arma dos magos recém-criados.
  try{vm.runInNewContext(fs.readFileSync(path.join(js,"supplydata.js"),"utf8"),sandbox);}catch(_sd){/* opcional */}
  try{vm.runInNewContext(fs.readFileSync(path.join(js,"supplies.js"),"utf8"),sandbox);}catch(_sp){/* opcional */}
  vm.runInNewContext(fs.readFileSync(path.join(js,"grimvale.js"),"utf8"),sandbox);
  vm.runInNewContext(fs.readFileSync(path.join(js,"grimvale-bosses.js"),"utf8"),sandbox);
  // Lion Sanctum Archfoe + Mitmah Vanguard: registram itens de loot em
  // GAMEDATA.items — sem isso o servidor vende por 0/ignora no Sell All.
  try{vm.runInNewContext(fs.readFileSync(path.join(js,"ravenous-bosses.js"),"utf8"),sandbox);}catch(_rv){/* opcional */}
  try{vm.runInNewContext(fs.readFileSync(path.join(js,"mitmah-vanguard.js"),"utf8"),sandbox);}catch(_mv){/* opcional */}
  // Conteúdo novo: cada arquivo registra itens de loot em GAMEDATA.items —
  // sem carregar aqui o servidor não conhece os slugs e o Sell All ignora.
  // A ORDEM replica a sequência de <script> do index.html ("último escritor
  // vence"): quando dois arquivos reprecificam o mesmo slug o resultado
  // final tem que ser o mesmo do cliente (ex.: potions sell 1 de
  // pirat-lower/the-void são zeradas depois por bashmuul/mimar; death-toll
  // 1000 do brain-head é zerado por feast-of-souls; onyx-chip 500 do
  // pirat-lower é zerado por azzilon-castle).
  for(const f of ["scarlett-boss.js","brain-head-boss.js","feast-of-souls.js",
    "tentugly-boss.js","brainstealer-boss.js","mega-magmaoid-boss.js",
    "dragon-pack-boss.js","dream-courts-bosses.js","ratmiral-boss.js",
    "pirat-lower.js","the-void.js","rotworm-darashia.js","lions-rock-darashia.js",
    "hyaena-lairs.js","dl-darashia.js","wyrm-lb.js","medusa-tower-ph.js",
    "glooth-cave.js","buster-darashia.js","bashmuul-issavi.js","true-asuras.js",
    "mimar-haffar.js","moonstone-castle.js","radiant-skyhold.js",
    "final-radiant.js","book-world.js","sir-leonard.js",
    "norcferatus-fortress.js","unhallowed-crypt.js","roost-graveborn.js",
    "court-warlock.js","jade-roots.js","putrefactory.js","darklight-core.js",
    "gloom-pillars.js","carniphilas-ph.js","asura-palace.js","arbaziloth.js",
    "magma-bubble.js","sugar-daddy.js","sugar-mommy.js","gnomprona.js",
    "azzilon-castle.js","lion-sanctum.js","elder-wyrm-darashia.js",
    "warzone9.js","nimmersatt.js","podzilla-bottom.js","rootkraken-boss.js",
    "umbral-creation.js","urmahlullu.js","bloodrotten.js",
    "usurpers-bounac.js","vampire-crypt-edron.js"]){
    try{vm.runInNewContext(fs.readFileSync(path.join(js,f),"utf8"),sandbox);}catch(_f){/* opcional */}
  }
  const gd=sandbox.GAMEDATA&&sandbox.GAMEDATA.items||{};
  for(const slug of Object.keys(gd)){
    const src=gd[slug]||{},cur=ITEMS[slug]||{};
    ITEMS[slug]=Object.assign({},cur,src,{
      attack:cur.attack!==undefined?cur.attack:(src.atk||src.attack),
      type:cur.type||src.t||src.type,
    });
  }
}catch(e){/* catalogo Canary opcional: o combate cai nos campos de items.json */}
const WAND_PERFECT_SHOT={"eldritch-wand":{shotDmg:65,shotRange:4},"gilded-eldritch-wand":{shotDmg:65,shotRange:4}};
for(const slug of Object.keys(WAND_PERFECT_SHOT)){
  if(ITEMS[slug])Object.assign(ITEMS[slug],WAND_PERFECT_SHOT[slug]);
}
/* Supplies são itens reais (CARGAS removido): alinha `sell` ao preço de
 * compra do NPC — espelho do registrarItens do cliente — para que potions/
 * runas na pouch sejam vendidas pelo autoseller pelo mesmo valor do NPC.
 * Runes fora da tabela ficam com sell do catálogo (ou 0 → não vende). */
for(const slug of Object.keys(POTIONS)){
  const price=SUPPLY_PRICE[slug]||supplyPriceOf(slug);
  const cur=ITEMS[slug]||{};
  ITEMS[slug]=Object.assign({},cur,{name:cur.name||slug,type:cur.type||"supply",
    sell:price,buy:cur.buy||price});
}
for(const slug of Object.keys(RUNES)){
  if(!SUPPLY_PRICE[slug])continue;
  const cur=ITEMS[slug]||{};
  ITEMS[slug]=Object.assign({},cur,{name:cur.name||slug,type:cur.type||"supply",
    sell:SUPPLY_PRICE[slug],buy:cur.buy||SUPPLY_PRICE[slug]});
}
let WHEEL_SLOTS={},WHEEL_SPELL_UPGRADES={},WHEEL_SKILL_VOC={},WHEEL_LEECH={life:0.75,mana:0.25},WHEEL_FN=null;
try{
  const wd=require(path.join(__dirname,"..","game","js","wheeldata.js"));
  WHEEL_SLOTS=wd.WHEEL_SLOTS||{};WHEEL_SPELL_UPGRADES=wd.WHEEL_SPELL_UPGRADES||{};
  WHEEL_SKILL_VOC=wd.WHEEL_SKILL||{};WHEEL_LEECH=wd.WHEEL_LEECH||WHEEL_LEECH;
  WHEEL_FN=require(path.join(__dirname,"..","game","js","wheel.js"));
}catch(e){/* wheel opcional */}
/* Weapon Proficiency: o módulo do cliente (proficiency.js) tem
 * module.exports — basta ligar os globals que ele consulta (PROFDATA,
 * GAMEDATA.items, SPELLS, itemLiberado com o campo `level` do servidor). */
let PROF_FN=null;
try{
  global.window=global.window||{};
  global.window.PROFDATA=PROFDATA;
  global.GAMEDATA=global.GAMEDATA||{items:ITEMS};
  if(!global.GAMEDATA.items)global.GAMEDATA.items=ITEMS;
  global.SPELLS=global.SPELLS||ALL_SPELLS;
  global.itemLiberado=(p,it)=>{
    if(!it)return false;
    const lvl=it.lvl!==undefined?it.lvl:it.level;
    if(lvl&&Number(p&&p.level)<lvl)return false;
    if(it.vocs&&it.vocs.length&&it.vocs.indexOf(p&&p.voc)===-1)return false;
    return true;
  };
  global.bagCount=global.bagCount||(()=>0);
  /* proficiency.js consulta maxStats via global (life/mana on kill) */
  global.maxStats=global.maxStats||maxStats;
  PROF_FN=require(path.join(__dirname,"..","game","js","proficiency.js"));
}catch(e){PROF_FN=null;}
for(const slug of Object.keys(AMMO)){
  const raw=AMMO[slug],it=ITEMS[slug]||(ITEMS[slug]={});
  if(raw.areaMatrix)it.areaMatrix=raw.areaMatrix;
  if(raw.areaFx)it.areaFx=raw.areaFx;
  if(raw.noMiss)it.noMiss=raw.noMiss;
  if(raw.hit!==undefined)it.hit=raw.hit;
  if(raw.ammoKind)it.ammoKind=raw.ammoKind;
  if(raw.poison)it.poison=raw.poison;
  if(raw.dmgMul!==undefined)it.dmgMul=raw.dmgMul;
  it.s=it.s||"ammo";it.type=it.type||"ammo";it.slot=it.slot||"ammo";
}
if(ITEMS["diamond-arrow"]){
  ITEMS["diamond-arrow"].areaFx="blue-electricity";
  ITEMS["diamond-arrow"].dmgMul=1.15; // idle: +15% no resultado da fórmula
}
for(const slug of Object.keys(ITEMS)){
  const it=ITEMS[slug];if(!it)continue;
  const miss=WAND_SHOOT[it.id]||WAND_SHOOT[String(it.id)];
  if(miss)it.shoot=miss;
}
const QAMMO=QUIVER_DATA.ammo||{};
for(const slug of Object.keys(QAMMO)){
  const raw=QAMMO[slug],it=ITEMS[slug]||(ITEMS[slug]={});
  if(raw.poison)it.poison=raw.poison;
  if(raw.custo&&!it.buy)it.buy=Number(raw.custo)||it.buy;
  if(raw.hit!==undefined&&it.hit===undefined)it.hit=raw.hit;
  if(raw.tipo&&!it.ammoKind)it.ammoKind=raw.tipo;
}
const HUNTS=Object.assign(read("hunts.json"),{
  "mota-extension":{monsters:["floating-savant","retching-horror","fury","hellhound","demon"],cat:"hard",pack:10,packMin:6,packMax:10,
    bossMobs:["furyosa"],
    spawnWeights:{"floating-savant":2000,"retching-horror":2000,"fury":2000,"hellhound":2000,"demon":2000,"furyosa":1}},
  "cobra-bastion":{monsters:["cobra-vizier","cobra-scout","cobra-assassin"],cat:"hard",pack:10,packMin:6,packMax:10,
    bossMobs:["ugly-monster"],
    spawnWeights:{"cobra-vizier":3334,"cobra-scout":3333,"cobra-assassin":3333,"ugly-monster":1}},
  "buried-cathedral":{monsters:["ripper-spectre","gazer-spectre","burster-spectre","arachnophobica"],cat:"hard",pack:10,packMin:6,packMax:10},
  "ingol-terrain":{monsters:["harpy","crape-man","liodile","boar-man","carnivostrich"],cat:"hard",pack:10,packMin:6,packMax:10},
  "roshamuul":{monsters:["guzzlemaw","frazzlemaw","silencer"],cat:"hard",pack:10,packMin:6,packMax:10,
    bossMobs:["mawhawk"],
    spawnWeights:{guzzlemaw:4000,frazzlemaw:4000,silencer:2000,mawhawk:1}},
  "prison-1":{monsters:["lost-soul","plaguesmith","demon-outcast","betrayed-wraith","dark-torturer"],cat:"hard",pack:10,packMin:6,packMax:10},
  "prison-2":{monsters:["lost-soul","hellhound","demon-outcast","betrayed-wraith","dark-torturer","blightwalker"],cat:"hard",pack:10,packMin:6,packMax:10},
  "prison-3":{monsters:["lost-soul","hellhound","demon-outcast","betrayed-wraith","dark-torturer","blightwalker","plaguesmith","juggernaut"],cat:"hard",pack:10,packMin:6,packMax:10},
  "salamander-cave":{monsters:["emerald-damselfly","marsh-stalker","swampling","salamander"],cat:"aventureiro",pack:4},
  "glooth-cave":{monsters:["glooth-bandit","glooth-brigand"],cat:"mid",pack:12,packMin:6,packMax:12,
    spawnWeights:{"glooth-bandit":50,"glooth-brigand":50}},
  "buster-darashia":{monsters:["burster-spectre"],cat:"mid",pack:8,packMin:5,packMax:8},
  "jade-roots":{monsters:["bloated-man-maggot","mycobiontic-beetle","sopping-corpus"],cat:"hardcore",pack:12,packMin:8,packMax:12,
    spawnWeights:{"bloated-man-maggot":25,"mycobiontic-beetle":50,"sopping-corpus":25}},
  "putrefactory":{monsters:["meandering-mushroom","oozing-carcass","rotten-man-maggot","sopping-carcass"],cat:"hardcore",pack:12,packMin:8,packMax:12,
    spawnWeights:{"meandering-mushroom":25,"oozing-carcass":25,"rotten-man-maggot":25,"sopping-carcass":25}},
  "darklight-core":{monsters:["darklight-matter","darklight-source","darklight-striker","walking-pillar"],cat:"hardcore",pack:12,packMin:8,packMax:12,
    spawnWeights:{"darklight-matter":25,"darklight-source":25,"darklight-striker":25,"walking-pillar":25}},
  "gloom-pillars":{monsters:["converter","darklight-construct","darklight-emitter","wandering-pillar"],cat:"hardcore",pack:12,packMin:8,packMax:12,
    spawnWeights:{"converter":25,"darklight-construct":25,"darklight-emitter":25,"wandering-pillar":25}},
  "falcon-bastion":{monsters:["falcon-knight","falcon-paladin"],cat:"hard",pack:7,packMin:6,packMax:8,
    bossMobs:["grand-commander-soeren","preceptor-lazare","grand-chaplain-gaunder","grand-canon-dominus"],
    spawnWeights:{"falcon-knight":4998,"falcon-paladin":4998,
      "grand-commander-soeren":1,"preceptor-lazare":1,"grand-chaplain-gaunder":1,"grand-canon-dominus":1}},
  "usurpers-bounac":{monsters:["usurper-warlock","usurper-knight","usurper-archer"],cat:"hard",pack:9,packMin:8,packMax:10,
    bossMobs:["ancient-lion-knight"],
    spawnWeights:{"usurper-warlock":3333,"usurper-knight":3333,"usurper-archer":3333,"ancient-lion-knight":1}},
  "vampire-crypt-edron":{monsters:["vampire","vampire-bride","vampire-viscount"],cat:"mid",pack:8,packMin:8,packMax:8,
    bossMobs:["zorvorax"],
    spawnWeights:{"vampire":3332,"vampire-bride":3333,"vampire-viscount":3333,"zorvorax":2}},
  "faceless-bane-room":{monsters:["faceless-bane"]},
  "doctor-marrow-room":{monsters:["doctor-marrow"]},
  "urmahlullu-the-weakened-room":{monsters:["urmahlullu-the-weakened"]},
  "mimar-haffar-room":{monsters:["mimar-haffar"]},
  "sir-leonard-room":{monsters:["sir-leonard"]},
  "norcferatus-fortress":{monsters:["dworc-shadowstalker","gloom-maw","norcferatu-heartless","norcferatu-nightweaver","orclops-bloodbreaker"],
    cat:"hard",pack:10,packMin:8,packMax:10,respawnMs:8000,
    extraSpawn:{slug:"varg",chance:0.03},
    spawnWeights:{"dworc-shadowstalker":20,"gloom-maw":20,"norcferatu-heartless":20,"norcferatu-nightweaver":20,"orclops-bloodbreaker":20}},
  "vladrukh-room":{monsters:["vladrukh"]},
  "unhallowed-crypt":{monsters:["creepy-crawler","crypt-construct","crypt-fiend"],
    cat:"hard",pack:10,packMin:8,packMax:12,
    spawnWeights:{"creepy-crawler":20,"crypt-construct":20,"crypt-fiend":20}},
  "adventurer-group-room":{monsters:["adventurer-group"]},
  "eldritch-dragon-lord-room":{monsters:["eldritch-dragon-lord"]},
  "ice-horror-room":{monsters:["ice-horror"]},
  "the-gravedigger-room":{monsters:["the-gravedigger"]},
  "bonelords-phylactery-room":{monsters:["bonelords-phylactery"]},
  "maior-domus-room":{monsters:["maior-domus"]},
  "moonstone-castle":{monsters:["moonsilver-custodian","moonstone-miner"],cat:"hard",pack:14,packMin:6,packMax:14,
    spawnWeights:{"moonsilver-custodian":50,"moonstone-miner":50}},
  "radiant-skyhold":{monsters:["radiant-acolyte","radiant-paragon","radiant-warden",
    "devoted-radiant-acolyte","devoted-radiant-paragon","devoted-radiant-warden"],
    cat:"hard",pack:10,packMin:8,packMax:10,
    spawnWeights:{"radiant-acolyte":20,"radiant-paragon":20,"radiant-warden":20,
      "devoted-radiant-acolyte":13,"devoted-radiant-paragon":13,"devoted-radiant-warden":14}},
  "book-world":{monsters:["bluebeak","bramble-wyrmling","crusader",
    "hawk-hopper","headwalker","lion-hydra"],
    cat:"mid",pack:8,packMin:6,packMax:8,
    bossMobs:["sir-leopold"],
    spawnWeights:{"bluebeak":1600,"bramble-wyrmling":1700,"crusader":1700,
      "hawk-hopper":1700,"headwalker":1700,"lion-hydra":1600,
      "sir-leopold":1}},
  "bashmuul-issavi":{monsters:["bashmu","juvenile-bashmu"],cat:"hard",pack:10,packMin:8,packMax:10,
    spawnWeights:{"bashmu":50,"juvenile-bashmu":50}},
  "true-asuras":{monsters:["true-dawnfire-asura","true-midnight-asura","true-frost-flower-asura","true-feverbloom-asura"],
    cat:"hard",pack:10,packMin:8,packMax:10,
    spawnWeights:{"true-dawnfire-asura":25,"true-midnight-asura":25,"true-frost-flower-asura":25,"true-feverbloom-asura":25}},
  "warzone-9":{monsters:["cave-chimera","tremendous-tyrant","varnished-diremaw"],cat:"hard",pack:10,packMin:8,packMax:10,
    spawnWeights:{"cave-chimera":34,"tremendous-tyrant":33,"varnished-diremaw":33}},
  "nimmersatt-breeding-ground":{monsters:["dragolisk","mega-dragon","wardragon"],cat:"hard",pack:10,packMin:8,packMax:10,
    spawnWeights:{"dragolisk":34,"mega-dragon":33,"wardragon":33}},
  "podzilla-bottom":{monsters:["quara-looter","quara-plunderer","quara-raider"],cat:"hard",pack:12,packMin:8,packMax:12,
    spawnWeights:{"quara-looter":34,"quara-plunderer":33,"quara-raider":33}},
  "timira-room":{monsters:["timira-the-many-headed"]},
  "mega-magmaoid-room":{monsters:["the-mega-magmaoid"],cat:"boss-room",pack:1},
  "dragon-pack-room":{monsters:["dragon-pack"],cat:"boss-room",pack:1},
  "the-rootkraken-room":{monsters:["the-rootkraken"],cat:"boss-room",pack:1},
  "library-fire":{monsters:["burning-book","rage-squid","biting-book"],cat:"hardcore",pack:12,packMin:10,packMax:12},
  "library-energy":{monsters:["energetic-book","biting-book"],cat:"hardcore",pack:12,packMin:10,packMax:12},
  "library-ice":{monsters:["icecold-book","squid-warden","ink-blob"],cat:"hardcore",pack:12,packMin:10,packMax:12},
  "library-earth":{monsters:["cursed-book","biting-book"],cat:"hardcore",pack:12,packMin:10,packMax:12},
  "dark-thais":{monsters:["many-faces","knight-s-apparition","paladin-s-apparition","sorcerer-s-apparition","druid-s-apparition","monk-s-apparition","distorted-phantom"],cat:"hardcore",pack:10,packMin:8,packMax:10,soulWarZone:true,soulWarZoneMonster:"many-faces"},
  "rotten-wasteland":{monsters:["rotten-golem","branchy-crawler","mould-phantom"],cat:"hardcore",pack:10,packMin:8,packMax:10,soulWarZone:true,soulWarZoneMonster:"rotten-golem",soulWarRoot:true},
  "claustrophobic-inferno":{monsters:["brachiodemon","infernal-demon","infernal-phantom"],cat:"hardcore",pack:10,packMin:8,packMax:10,soulWarZone:true,soulWarZoneMonster:"brachiodemon"},
  "ebb-and-flow":{monsters:["bony-sea-devil","capricious-phantom","hazardous-phantom","turbulent-elemental"],cat:"hardcore",pack:10,packMin:8,packMax:10,soulWarZone:true,soulWarZoneMonster:"bony-sea-devil",soulWarFear:true},
  "goshnars-greed-room":{monsters:["goshnar-s-greed","dreadful-harvester","soulsnatcher","greedbeast","powerful-soul"],soulWarZone:true,soulWarZoneMonster:"many-faces"},
  "goshnars-hatred-room":{monsters:["goshnar-s-hatred","dreadful-harvester","hateful-soul"],soulWarZone:true,soulWarZoneMonster:"rotten-golem"},
  "goshnars-spite-room":{monsters:["goshnar-s-spite","dreadful-harvester","spiteful-spitter","weeping-soul"],soulWarZone:true,soulWarZoneMonster:"bony-sea-devil"},
  "goshnars-malice-room":{monsters:["goshnar-s-malice","dreadful-harvester","malicious-soul"],soulWarZone:true,soulWarZoneMonster:"dreadful-harvester"},
  "goshnars-megalomania-room":{monsters:["goshnar-s-megalomania-purple","goshnar-s-megalomania-green","goshnar-s-megalomania-blue","aspect-of-power"],soulWarZone:true,soulWarZoneMonster:"aspect-of-power"},
  "gnomprona-weagon1":{monsters:["nighthunter","stalking-stalk","sulphider","sulphur-spouter","undertaker"],cat:"gnomprona",gnomprona:true,pack:5,packMin:5,packMax:5,bossMobs:["plunder-patriarch"],
    spawnWeights:{"nighthunter":20,"stalking-stalk":20,"sulphider":20,"sulphur-spouter":20,"undertaker":20,"plunder-patriarch":0}},
  "gnomprona-weagon2":{monsters:["headpecker","mantosaurus","mercurial-menace","noxious-ripptor","shrieking-cry-stal"],cat:"gnomprona",gnomprona:true,pack:5,packMin:5,packMax:5,bossMobs:["plunder-patriarch"],
    spawnWeights:{"headpecker":20,"mantosaurus":20,"mercurial-menace":20,"noxious-ripptor":20,"shrieking-cry-stal":20,"plunder-patriarch":0}},
  "gnomprona-weagon3":{monsters:["emerald-tortoise","gore-horn","gorerilla","hulking-prehemoth","sabretooth"],cat:"gnomprona",gnomprona:true,pack:5,packMin:5,packMax:5,bossMobs:["plunder-patriarch"],
    spawnWeights:{"emerald-tortoise":20,"gore-horn":20,"gorerilla":20,"hulking-prehemoth":20,"sabretooth":20,"plunder-patriarch":0}},
  "the-primal-menace-room":{monsters:["the-primal-menace","nighthunter","stalking-stalk","sulphider","sulphur-spouter","undertaker"],cat:"gnomprona",gnomprona:true,pack:1},
  "scarlett-room":{monsters:["scarlett-etzel"]},
  "the-dread-maiden-room":{monsters:["the-dread-maiden"]},
  "the-fear-feaster-room":{monsters:["the-fear-feaster"]},
  "the-unwelcome-room":{monsters:["the-unwelcome"]},
  "the-pale-worm-room":{monsters:["the-pale-worm"]},
});
Object.assign(HUNTS,require("../game/js/grimvale").hunts,
  require("../game/js/grimvale-bosses").createRooms(MONSTERS));
for(const slug of ["marapur-nagas","dt-seal","juggerseal","ferumbras-way","catacombs-oramond","minotaur-oramond-east"]){
  if(HUNTS[slug])Object.assign(HUNTS[slug],{cat:"hard",pack:10,packMin:6,packMax:10});
}
if(HUNTS["minotaur-oramond-east"])HUNTS["minotaur-oramond-east"].cat="medium";
if(HUNTS["ferumbras-way"])HUNTS["ferumbras-way"].spawnWeights={"grimeleech":33,"vexclaw":33,"demon":25,"hellflayer":13};
const VOC={none:{hp:5,mp:5,cap:10,magic:3.0},knight:{hp:15,mp:5,cap:25,magic:3.0},paladin:{hp:10,mp:15,cap:20,magic:1.4},
  druid:{hp:5,mp:30,cap:10,magic:1.1},sorcerer:{hp:5,mp:30,cap:10,magic:1.1},monk:{hp:10,mp:10,cap:25,magic:1.3}};
/* vocations.xml do Canary: menor multiplier = sobe mais rápido.
 * Bases: Vocation::skillBase = fist/club/sword/axe 50, dist 30, shield 100. */
const SKILL_MUL={
  knight:{melee:1.1,dist:1.4,shield:1.1,fist:1.1},
  paladin:{melee:1.2,dist:1.1,shield:1.1,fist:1.2},
  druid:{melee:1.8,dist:1.8,shield:1.5,fist:1.5},
  sorcerer:{melee:2.0,dist:2.0,shield:1.5,fist:1.5},
  monk:{melee:1.5,dist:2.0,shield:1.2,fist:1.1},
  none:{melee:1.5,dist:2.0,shield:1.5,fist:1.5},
};
function serverSkillRate(level){return 2;}
function serverMagicRate(ml){return 2;}
const START_HP=185,START_MP=5,FULL_STAMINA=15*3600;
const INFLUENCED_BASE_CHANCE=.004,INFLUENCED_PVP_BONUS=.004,
  FIENDISH_BASE_CHANCE=.0012,FIENDISH_PVP_BONUS=.0008;
const ELEMENT_FX={physical:"draw-blood",fire:"hit-by-fire",ice:"ice-attack",energy:"energy-damage",
  earth:"hit-by-poison",death:"mort-area",holy:"holy-damage",drown:"water-splash-effect",
  manadrain:"mana-wisp",lifedrain:"draw-blood",agony:"draw-blood"};
const ELEMENT_MISSILE={physical:"small-stone",fire:"fire",ice:"ice",energy:"energy",earth:"earth",
  death:"death",holy:"holy",drown:"small-stone",manadrain:"energy",lifedrain:"death",agony:"death"};
const SHOOT_TO_MISSILE={energy:"energy",fire:"fire",death:"death",holy:"holy",ice:"ice",earth:"earth",
  poison:"earth",smallice:"small-ice",smallearth:"small-earth",smallholy:"small-holy",
  energyball:"energy-ball",suddendeath:"sudden-death",smallstone:"small-stone"};
const RACE_HIT_FX={blood:"draw-blood",venom:"hit-by-poison",undead:"hit-area",ink:"hit-area",
  fire:"draw-blood",energy:"energy-hit",candy:"hit-area",chocolate:"hit-area"};
function clone(v){return JSON.parse(JSON.stringify(v||{}));}
function clonePlayerState(p){const out=clone(p||{});out.conditions=out.conditions&&typeof out.conditions==="object"?out.conditions:{};return out;}
function finitePosition(value,fallback){const n=Number(value);return Number.isFinite(n)?n:fallback;}
function entityPosition(entity,fallbackX,fallbackY){return{x:finitePosition(entity&&entity.x,fallbackX),y:finitePosition(entity&&entity.y,fallbackY)};}
function entityVisual(entity){const out={};for(const key of ["cx","cy","x","y","sx","sy","dir"])
  if(entity&&entity[key]!==undefined)out[key]=entity[key];return out;}
const TRANSIENT_VISUAL_KEYS=["tx","ty","moving","frame","walkT","stepT","stepDur","nextStepAt","attackAnim",
  "target","path","pathIndex","moveFrom","moveTo","moveProgress"];
function stripStaleVisualStep(entity){
  // O servidor recebe posição/célula, mas não simula o trajeto entre elas.
  // Nunca republique o passo que ficou no checkpoint inicial: numa aba nova
  // ele faria a criatura interpolar de volta para um destino já vencido.
  for(const key of TRANSIENT_VISUAL_KEYS)delete entity[key];
  return entity;
}
function playerPosition(auth,p){const item=(auth.players||[]).find((entry)=>entry.p===p||String(entry.id)===String(p&&p.id));
  return entityPosition(item,.13,.6);}
function authorityVisualDistance(a,b,auth){
  const acx=Number(a&&a.cx),acy=Number(a&&a.cy),bcx=Number(b&&b.cx),bcy=Number(b&&b.cy);
  if([acx,acy,bcx,bcy].every(Number.isFinite))return Math.max(Math.abs(acx-bcx),Math.abs(acy-bcy));
  const ap=entityPosition(a,.5,.5),bp=entityPosition(b,.5,.5),w=Number(auth&&auth.gridW)||30,h=Number(auth&&auth.gridH)||30;
  return Math.max(Math.abs(ap.x-bp.x)*w,Math.abs(ap.y-bp.y)*h);
}
/* Paredes estáticas da instância (otbm/testes). Occupancy de criaturas é
 * montada em authorityOccupancy; isto só marca tiles inatravessáveis. */
/* Magic Wall viva na célula (batalha PvP)? Bloqueia os DOIS times —
 * verificada antes do mapa para cobrir pathfinding, follow e walkIntent. */
/* Linha de visão na grade (Bresenham): magic walls e paredes do mapa
 * bloqueiam missiles/sio — sem corner-cutting na diagonal. */
function pvpLosClear(auth,ax,ay,bx,by){
  let x=ax|0,y=ay|0;const x1=bx|0,y1=by|0;
  const dx=Math.abs(x1-x),dy=Math.abs(y1-y),sx=x<x1?1:-1,sy=y<y1?1:-1;
  let err=dx-dy,guard=dx+dy+4;
  while(guard-->0){
    if(x===x1&&y===y1)return true;
    const e2=2*err,ox=x,oy=y;
    if(e2>-dy){err-=dy;x+=sx;}
    if(e2<dx){err+=dx;y+=sy;}
    // Canto diagonal: se ambos os vizinhos ortogonais do passo diagonal
    // bloqueiam, o projétil não passa pelo canto — mesmo chegando ao alvo.
    if(x!==ox&&y!==oy&&authorityCellBlocked(auth,x,oy)&&authorityCellBlocked(auth,ox,y))return false;
    if(x===x1&&y===y1)return true;
    if(authorityCellBlocked(auth,x,y))return false;
  }
  return true;
}
function pvpWallAt(auth,cx,cy){
  const pb=auth&&auth.pvpBattle,ws=pb&&pb.walls;
  if(!ws||!ws.length)return false;
  const now=Number(auth.clock)||Date.now();
  for(const w of ws)if(w&&w.cx===cx&&w.cy===cy&&(Number(w.until)||0)>now)return true;
  return false;
}
function authorityCellBlocked(auth,cx,cy){
  if(auth&&auth.pvpBattle&&pvpWallAt(auth,cx,cy))return true;
  const blocked=auth&&auth.blockedCells;
  if(!blocked)return false;
  const key=cx+":"+cy;
  if(blocked instanceof Set)return blocked.has(key);
  return !!blocked[key];
}
/* Componentes conexos da grade estática (só blockedCells do mapa — mobs
 * não usam teleporte). 4-direções: um corte de canto diagonal exige os 2
 * ortogonais livres, então 4-comp ≡ alcançabilidade do A*. Responde
 * "inalcançável" em O(1) — sem isso, mobs de uma área isolada mirando um
 * alvo de outra componente faziam o A* inundar o componente inteiro (teto
 * w*h ≈ 40k nós na Inquisition) a cada avaliação de alvo: um único step
 * de simulação travava o event loop por minutos. O mapa é estático por
 * instância — cacheia no próprio auth (não enumerável: não vai pro blob
 * nem pro clone de tick — recomputa uma vez por advance). */
const _COMP_DIRS=[[1,0],[-1,0],[0,1],[0,-1]];
function authorityComponents(auth){
  const w=Number(auth&&auth.gridW)||0,h=Number(auth&&auth.gridH)||0;
  if(!w||!h)return null;
  const c=auth._comps;
  if(c&&c.w===w&&c.h===h&&c.blocked===auth.blockedCells)return c.m;
  const blocked=auth&&auth.blockedCells;
  const isB=(x,y)=>!blocked?false:
    (blocked instanceof Set?blocked.has(x+":"+y):!!blocked[x+":"+y]);
  const m=new Int32Array(w*h).fill(-1);
  const sx=new Int32Array(w*h),sy=new Int32Array(w*h);
  let nc=0;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    if(m[y*w+x]>=0||isB(x,y))continue;
    let sp=0;sx[sp]=x;sy[sp]=y;sp++;m[y*w+x]=nc;
    while(sp>0){
      sp--;const cx=sx[sp],cy=sy[sp];
      for(let d=0;d<4;d++){
        const nx=cx+_COMP_DIRS[d][0],ny=cy+_COMP_DIRS[d][1];
        if(nx<0||ny<0||nx>=w||ny>=h||m[ny*w+nx]>=0||isB(nx,ny))continue;
        m[ny*w+nx]=nc;sx[sp]=nx;sy[sp]=ny;sp++;
      }
    }
    nc++;
  }
  try{Object.defineProperty(auth,"_comps",
    {value:{w,h,m,blocked},enumerable:false,writable:true,configurable:true});}catch(e){}
  return m;
}
/* A* Canary-lite: destino pode estar ocupado pelo alvo; paredes nunca.
 * Devolve o 1º passo {dx,dy,diag} ou null se não há rota (hasFollowPath=false). */
function authorityFindPathStep(auth,from,gx,gy,occ,ignore){
  const start=entityGridCell(from,auth);
  if(start.cx===gx&&start.cy===gy)return null;
  const w=Number(auth.gridW)||30,h=Number(auth.gridH)||30;
  const comps=authorityComponents(auth);
  if(comps&&comps[start.cy*w+start.cx]!==comps[gy*w+gx])return null;
  const used=occ||authorityOccupancy(auth,ignore||from);
  const blocked=(cx,cy)=>{
    if(cx<0||cy<0||cx>=w||cy>=h)return true;
    if(authorityCellBlocked(auth,cx,cy))return true;
    if(cx===gx&&cy===gy)return false;
    return used.has(cx+":"+cy);
  };
  const corner=(cx,cy,d)=>{
    if(!d.diag)return false;
    return authorityCellBlocked(auth,cx+d.dx,cy)||authorityCellBlocked(auth,cx,cy+d.dy)||
      used.has((cx+d.dx)+":"+cy)||used.has(cx+":"+(cy+d.dy));
  };
  const inicio=start.cx+":"+start.cy;
  /* Min-heap por f: a lista com scan linear + splice era O(n²) por busca
   * (até ~40k nós × 40k varreduras numa grade grande). */
  const abertos=[];
  const hpush=(it)=>{abertos.push(it);let i=abertos.length-1;
    while(i>0){const par=(i-1)>>1;if(abertos[par].f<=abertos[i].f)break;
      const t=abertos[par];abertos[par]=abertos[i];abertos[i]=t;i=par;}};
  const hpop=()=>{const top=abertos[0],last=abertos.pop();
    if(abertos.length){abertos[0]=last;let i=0;
      for(;;){const l=2*i+1,r=l+1;let s=i;
        if(l<abertos.length&&abertos[l].f<abertos[s].f)s=l;
        if(r<abertos.length&&abertos[r].f<abertos[s].f)s=r;
        if(s===i)break;const t=abertos[s];abertos[s]=abertos[i];abertos[i]=t;i=s;}}
    return top;};
  hpush({cx:start.cx,cy:start.cy,g:0,f:Math.max(Math.abs(gx-start.cx),Math.abs(gy-start.cy))});
  const veioDe=new Map(),custo=new Map([[inicio,0]]),fechados=new Set();
  let nos=0;const teto=Math.max(400,w*h);
  while(abertos.length&&nos<teto){
    const atual=hpop(),chave=atual.cx+":"+atual.cy;
    if(fechados.has(chave))continue;
    fechados.add(chave);nos++;
    if(atual.cx===gx&&atual.cy===gy){
      let cur=chave,passo=null;
      while(veioDe.has(cur)){
        const ant=veioDe.get(cur);
        if(ant.chave===inicio){passo=ant.dir;break;}
        cur=ant.chave;
      }
      return passo;
    }
    for(const d of AUTH_STEP_DIRS){
      const nx=atual.cx+d.dx,ny=atual.cy+d.dy,nk=nx+":"+ny;
      if(fechados.has(nk)||blocked(nx,ny)||corner(atual.cx,atual.cy,d))continue;
      const g=atual.g+(d.diag?3:1);
      if(custo.has(nk)&&custo.get(nk)<=g)continue;
      custo.set(nk,g);veioDe.set(nk,{chave,dir:d});
      hpush({cx:nx,cy:ny,g,f:g+Math.max(Math.abs(gx-nx),Math.abs(gy-ny))});
    }
  }
  return null;
}
function authorityMobCanAttack(auth,mob,target){
  if(!mob||!target)return false;
  return chebyshevCells(entityGridCell(mob,auth),entityGridCell(target,auth))<=mobMeleeRangeSQM(mob);
}
/* Espelha Monster::hasFollowPath: em alcance de ataque OU há rota A*. */
function authorityMobHasFollowPath(auth,mob,target){
  if(!mob||!target)return false;
  if(authorityMobCanAttack(auth,mob,target))return true;
  const to=entityGridCell(target,auth);
  const from=entityGridCell(mob,auth);
  const key=from.cx+":"+from.cy+">"+to.cx+":"+to.cy+":"+String(target.id);
  const now=Number(auth.clock)||0;
  if(mob._reachKey===key&&now-Number(mob._reachAt||0)<400)return !!mob._hasFollowPath;
  const step=authorityFindPathStep(auth,mob,to.cx,to.cy,null,mob);
  mob._reachKey=key;mob._reachAt=now;mob._hasFollowPath=!!step;
  return !!step;
}
/* Canary Monster::onThink_async + searchTargetImmediate (#3922):
 * O alvo padrão é o personagem vivo MAIS PRÓXIMO (distância Chebyshev).
 * Challenge/Provoke força o alvo marcado enquanto for alcançável; se não
 * puder atacá-lo, o monstro muda para o personagem mais próximo alcançável.
 * Sticky leve evita flicker, mas monstros trocam de alvo aleatoriamente a
 * cada ~5–10s e também quando outro personagem ficar significativamente mais
 * perto (>=3 SQM de diferença) ou quando o alvo atual não for alcançável. */
function authorityMobTarget(auth,mob){
  const alive=(auth.players||[]).filter((item)=>item&&item.p&&item.p.hp>0&&!item.downUntil);
  if(!alive.length){if(mob)delete mob.targetId;return null;}
  const now=Number(auth.clock)||0;
  const td=authorityTargetDistance(mob,now);

  const byDist=()=>alive.slice().sort((a,b)=>authorityVisualDistance(mob,a,auth)-authorityVisualDistance(mob,b,auth)||
    String(a.id).localeCompare(String(b.id)));
  const nearest=byDist()[0];
  const nearestReachable=()=>{
    for(const cand of byDist())if(authorityMobHasFollowPath(auth,mob,cand))return cand;
    return null;
  };
  const canAttack=(p)=>authorityMobCanAttack(auth,mob,p);
  const hasPath=(p)=>authorityMobHasFollowPath(auth,mob,p);

  // Challenge/Provoke: força o alvo marcado enquanto puder atacá-lo ou
  // chegar até ele. Se estiver bloqueado/inacessível, cai para o mais próximo.
  if(mob&&Number(mob.challengedUntil||0)>now){
    const forced=alive.find((item)=>String(item.id)===String(mob.challengeTargetId||""));
    if(forced&&forced.p.hp>0&&(td>1?canAttack(forced)||hasPath(forced):hasPath(forced))){
      mob.targetId=String(forced.id);mob._hasFollowPath=true;delete mob._pathFailCount;delete mob._pathFailAt;return forced;
    }
  }

  let target=alive.find((item)=>String(item.id)===String(mob.targetId||""));

  // Retarget periódico aleatório: a cada ~5–10s o monstro pode reconsiderar
  // e escolher o alvo mais próximo (Canary Monster::onThink_async).
  const lastRetarget=Number(mob._retargetAt)||0;
  const retargetInterval=5000+Math.floor(random(auth)*5000); // 5–10s
  if(now-lastRetarget>=retargetInterval){
    mob._retargetAt=now;
    if(nearest&&(!target||String(nearest.id)!==String(target.id))){
      const picked=nearestReachable()||nearest;
      if(picked){
        mob.targetId=String(picked.id);delete mob._pathFailCount;delete mob._pathFailAt;
        mob._hasFollowPath=hasPath(picked);
        return picked;
      }
    }
  }

  if(target){
    const distCur=authorityVisualDistance(mob,target,auth);
    const distNear=nearest?authorityVisualDistance(mob,nearest,auth):Infinity;
    const attackable=canAttack(target);
    const pathOk=hasPath(target);
    // Se outro personagem ficar muito mais perto, troca imediatamente.
    if(nearest&&String(nearest.id)!==String(target.id)&&distCur-distNear>=3){
      const picked=nearestReachable()||nearest;
      if(picked){
        mob.targetId=String(picked.id);delete mob._pathFailCount;delete mob._pathFailAt;
        mob._hasFollowPath=hasPath(picked);
        return picked;
      }
    }
    // Melee: sem caminho ⇒ stuck. Ranged: só stuck se também não puder atacar.
    const meleeStuck=td<=1&&!pathOk;
    const rangedStuck=td>1&&!attackable&&!pathOk;
    if(!meleeStuck&&!rangedStuck){mob._pathFailCount=0;return target;}
    if((Number(mob._pathFailAt)||0)!==now){
      mob._pathFailAt=now;
      mob._pathFailCount=(Number(mob._pathFailCount)||0)+1;
    }
    mob._hasFollowPath=false;
    if(mob._pathFailCount<2)return target;
    // Após 2 ticks presos: pega o alvo mais próximo alcançável.
    const alt=nearestReachable();
    if(alt&&String(alt.id)!==String(target.id)){
      mob.targetId=String(alt.id);mob._pathFailCount=0;mob._hasFollowPath=true;
      delete mob._reachKey;
      return alt;
    }
    return target;
  }

  // Sem alvo atual: escolhe o personagem mais próximo alcançável; senão,
  // o absolutamente mais próximo (pode ficar parado esperando path).
  mob._pathFailCount=0;
  target=nearestReachable()||nearest;
  if(target){
    mob.targetId=String(target.id);
    mob._hasFollowPath=hasPath(target);
  }
  return target||null;
}
/* Densidade de pack: quantos vivos no raio Chebyshev do SQM do monstro. */
const PACK_SEARCH_R=10,PACK_CLUSTER_R=2,PACK_HYSTERESIS=1.25;
function mobClusterDensity(auth,mob,r){
  if(!mob||!(mob.hp>0))return 0;
  const cell=entityGridCell(mob,auth);
  return boxCountMobs(auth,cell.cx,cell.cy,r==null?PACK_CLUSTER_R:r);
}
/* Melhor alvo de hunt: pack denso dentro da tela (~10 SQM), não o singleton
 * adjacente. Histerese evita trocar 3-pack por 4-pack do outro lado. */
function densestPackTarget(auth,item,living,opts){
  const list=(living||auth.mobs||[]).filter((mob)=>mob&&mob.hp>0);
  if(!list.length)return null;
  const search=Number(opts&&opts.searchR)||PACK_SEARCH_R;
  const clusterR=Number(opts&&opts.clusterR)||PACK_CLUSTER_R;
  const scoreOf=(mob)=>{
    const dens=mobClusterDensity(auth,mob,clusterR);
    const dist=authorityVisualDistance(item,mob,auth);
    if(dist>search)return -Infinity;
    return dens*100-dist*4;
  };
  let best=null,bestScore=-Infinity;
  for(const mob of list){
    const sc=scoreOf(mob);
    if(sc>bestScore||(sc===bestScore&&best&&String(mob.id).localeCompare(String(best.id))<0)){
      best=mob;bestScore=sc;
    }
  }
  if(!best)return list.slice().sort((a,b)=>authorityVisualDistance(item,a,auth)-authorityVisualDistance(item,b,auth)||
    String(a.id).localeCompare(String(b.id)))[0];
  const stickyId=item&&item._packTargetId;
  if(stickyId){
    const sticky=list.find((m)=>String(m.id)===String(stickyId));
    if(sticky){
      const stickyScore=scoreOf(sticky);
      if(Number.isFinite(stickyScore)&&bestScore<stickyScore*PACK_HYSTERESIS)best=sticky;
    }
  }
  if(item)item._packTargetId=String(best.id);
  return best;
}
function packOpportunity(auth,item,living){
  const list=(living||auth.mobs||[]).filter((m)=>m&&m.hp>0);
  let density=0,dist=99,mob=null;
  for(const m of list){
    const d=authorityVisualDistance(item,m,auth);
    if(d>PACK_SEARCH_R)continue;
    const dens=mobClusterDensity(auth,m,PACK_CLUSTER_R);
    if(dens>density||(dens===density&&d<dist)){density=dens;dist=d;mob=m;}
  }
  return {density,dist,mob};
}
/* Cada personagem escolhe o próprio alvo pelo Helper: pack mais denso perto
 * DELE (não só o singleton adjacente), com as mesmas exceções de boss/
 * imunidade do cliente. Sem isso a party inteira disparava no living[0].
 * Greed imune → Greedy Beasts primeiro; demais boss fights → boss. */
function authorityPlayerTarget(auth,item,living){
  const list=(living||auth.mobs||[]).filter((mob)=>mob&&mob.hp>0);
  if(!list.length)return null;
  // Batalha PvP: alvo manual do time primeiro, senão menor HP máximo.
  if(auth&&auth.pvpBattle){const t=pvpBattleTarget(auth,item,list);if(t)return t;}
  // TARGET CALL global: o monstro clicado tem prioridade absoluta para
  // todos os atacantes da instância até morrer (auto-limpa).
  if(auth&&auth.manualTarget){
    const t=list.find((mob)=>String(mob.id)===String(auth.manualTarget));
    if(t)return t;
    auth.manualTarget=null;
  }
  if(auth.hatred&&auth.hatred.active){
    const hateful=list.find((mob)=>mob.slug==="hateful-soul");
    const summon=hateful||list.find((mob)=>mob.hatredSummon);
    if(summon)return summon;
  }
  if(auth.greed&&auth.greed.immune){
    const beasts=list.filter((mob)=>mob.slug==="greedbeast");
    if(beasts.length)return densestPackTarget(auth,item,beasts)||beasts[0];
    const add=list.find((mob)=>!mob.boss);if(add)return add;
    return null;
  }
  // Brain Head: enquanto houver Cerebellum vivo o boss se cura de todo
  // dano — o Helper foca os Cerebellum primeiro (mesma regra do cliente).
  if(auth.bh&&brainHeadCerebellumAlive(auth)){
    const cer=list.filter((mob)=>mob.brainHeadAdd);
    if(cer.length)return densestPackTarget(auth,item,cer)||cer[0];
  }
  const boss=list.find((mob)=>mob.boss);
  const bossFight=!!(auth.kind==="boss"||auth.bossId||auth.worldBoss||boss);
  if(boss&&bossFight&&!boss.greedImmune&&!boss.qteImmune&&!boss.megaImmune)return boss;
  if(boss&&(boss.greedImmune||boss.qteImmune||boss.megaImmune)){
    const adds=list.filter((mob)=>!mob.boss);
    if(adds.length)return densestPackTarget(auth,item,adds)||adds[0];
  }
  return densestPackTarget(auth,item,list);
}
/* O payload visual não altera dano, chance, HP ou recompensa; ele só alinha
 * posição e seleção do alvo mais próximo. Limites e faixas impedem snapshots
 * arbitrariamente grandes ou coordenadas não renderizáveis. */
function sanitizeCombo(raw,voc){
  const out=[];
  for(const slot of Array.isArray(raw)?raw.slice(0,6):[]){
    if(!slot||!slot.id){out.push(null);continue;}
    const kind=slot.kind==="rune"?"rune":"spell";
    let id=String(slot.id).slice(0,80);
    if(kind==="spell"){
      if(id==="exori-dir-san")id="exevo-dir-san";
      else if(id==="exori-dir-moe")id="exevo-dir-moe";
      else if(id==="ethereal-spear"||id==="exori con")id="exori-con";
      else if(id==="strong-ethereal-spear"||id==="exori gran con")id="exori-gran-con";
      const s=ALL_SPELLS[id];
      if(!s||(voc&&!spellAllowedForVoc(s,voc))){out.push(null);continue;}
      const isMulti=spellIsMultiHit(s);
      const min=isMulti?Math.max(1,Math.min(9,Number(slot.min)||1)):1;
      out.push({kind,id,min});
      continue;
    }
    out.push({kind,id,min:Math.max(1,Math.min(9,Number(slot.min)||1))});
  }
  while(out.length<6)out.push(null);
  return out;
}
/* Presets do Helper trafegam pelo visual_state (preferências do cliente).
 * Sanitiza estrutura e limita config à mesma whitelist do cfg do tick. */
function sanitizeHelperPresets(raw){
  const out=[],allowed=new Set(HELPER_PRESET_CONFIG_FIELDS);
  for(const pr of Array.isArray(raw)?raw:[]){
    if(out.length>=HELPER_PRESETS_MAX)break;
    if(!pr||typeof pr!=="object"||Array.isArray(pr))continue;
    const id=String(pr.id||"").slice(0,64);if(!id)continue;
    const config={},src=pr.config&&typeof pr.config==="object"&&!Array.isArray(pr.config)?pr.config:{};
    for(const k of Object.keys(src)){
      if(!allowed.has(k))continue;const v=src[k];if(v===undefined)continue;
      config[k]=(v&&typeof v==="object")?JSON.parse(JSON.stringify(v)):v;
    }
    out.push({id,name:String(pr.name||"").slice(0,16),config,
      stances:(Array.isArray(pr.stances)?pr.stances:[]).slice(0,32).map((s)=>String(s))});
  }
  return out;
}
function normalizeVisualState(raw,auth){
  auth=auth||{};const normalize=(list,limit)=>{const out=[];
    for(const input of Array.isArray(list)?list:[]){if(out.length>=limit)break;
      const id=String(input&&input.id||"");
      if(!id||id.length>128||input.x===null||input.x===undefined||input.y===null||input.y===undefined)continue;
      const x=Number(input.x),y=Number(input.y);if(!Number.isFinite(x)||!Number.isFinite(y)||x<0||x>1||y<0||y>1)continue;
      const gw=Number(auth.gridW)||30,gh=Number(auth.gridH)||30;
      const item={id,x,y},cx=input.cx===null||input.cx===undefined?NaN:Number(input.cx),
        cy=input.cy===null||input.cy===undefined?NaN:Number(input.cy);
      // Combate usa SQM. Se o cliente manda x/y interpolados, derive a célula
      // da posição visível para o melee não ficar preso no spawn antigo.
      item.cx=Math.max(0,Math.min(gw-1,Number.isFinite(cx)?Math.round(cx):Math.floor(x*gw)));
      item.cy=Math.max(0,Math.min(gh-1,Number.isFinite(cy)?Math.round(cy):Math.floor(y*gh)));
      if(input.self)item.self=1; // PvP: char realmente pilotado do cliente
      if(input.combo)item.combo=sanitizeCombo(input.combo);
      if(input.stances&&typeof input.stances==="object")item.stances=input.stances;
      if(typeof input.autoWalk==="boolean")item.autoWalk=input.autoWalk;
      if(input.cfg&&typeof input.cfg==="object")item.cfg=input.cfg;
      if(input.helperPresets!==undefined)item.helperPresets=sanitizeHelperPresets(input.helperPresets);
      if(input.helperActivePreset!==undefined)
        item.helperActivePreset=input.helperActivePreset?String(input.helperActivePreset).slice(0,64):null;
      if(input.wheel!==undefined)item.wheel=input.wheel;
      if(input.imbuements!==undefined)item.imbuements=input.imbuements;
      const wdx=Number(input.walkIntent&&input.walkIntent.dx),wdy=Number(input.walkIntent&&input.walkIntent.dy);
      if(Number.isFinite(wdx)&&Number.isFinite(wdy)&&(wdx||wdy)){
        item.walkIntent={dx:Math.max(-1,Math.min(1,Math.round(wdx))),dy:Math.max(-1,Math.min(1,Math.round(wdy)))};
      }
      if(input.teamTarget!==undefined)
        item.teamTarget=input.teamTarget===null||input.teamTarget===""?null:String(input.teamTarget).slice(0,64);
      if(input.mobTarget!==undefined)
        item.mobTarget=input.mobTarget===null||input.mobTarget===""?null:String(input.mobTarget).slice(0,64);
      if(input.pvpAtk!==undefined)item.pvpAtk=input.pvpAtk?1:0;
      if(input.pvpRegroup)item.pvpRegroup=1;
      if(input.wallTarget&&typeof input.wallTarget==="object"){
        const wcx=Number(input.wallTarget.cx),wcy=Number(input.wallTarget.cy);
        if(Number.isFinite(wcx)&&Number.isFinite(wcy))
          item.wallTarget={cx:Math.round(wcx),cy:Math.round(wcy)};
      }
      // Drag-to-push (Canary playerMoveThing): {push:{id,cx,cy}} — a célula
      // de destino é adjacente ao alvo; a execução valida tudo no tick.
      if(input.push&&typeof input.push==="object"){
        const pid=String(input.push.id||"").slice(0,64),
          pcx=Number(input.push.cx),pcy=Number(input.push.cy);
        if(pid&&Number.isFinite(pcx)&&Number.isFinite(pcy))
          item.push={id:pid,cx:Math.round(pcx),cy:Math.round(pcy)};
      }
      if(input.pvpCtrl&&typeof input.pvpCtrl==="object"){
        item.pvpCtrl={chase:input.pvpCtrl.chase===undefined?1:(input.pvpCtrl.chase?1:0),
          mode:String(input.pvpCtrl.mode||"").slice(0,16)};
      }
      // Mapa de controles pra AFKs aliados ({charId:{chase,mode}}) — o
      // servidor aplica só em AI_HARD do mesmo time (validação no sync).
      if(input.pvpCtrlMap&&typeof input.pvpCtrlMap==="object"){
        const m={},keys=Object.keys(input.pvpCtrlMap).slice(0,32);
        for(const k of keys){const cc=input.pvpCtrlMap[k];
          if(cc&&typeof cc==="object"&&String(k).length<=64)
            m[String(k)]={chase:cc.chase===undefined?1:(cc.chase?1:0),
              mode:String(cc.mode||"").slice(0,16)};}
        if(Object.keys(m).length)item.pvpCtrlMap=m;
      }
      // Atividade humana explícita (o cliente pode carimbar interações reais).
      if(Number.isFinite(Number(input.actAt)))item.actAt=Number(input.actAt);
      if(input.challenge&&typeof input.challenge==="object"){
        const hunt=String(input.challenge.huntMode||"");
        item.challenge={
          res:!!input.challenge.res,amp:!!input.challenge.amp,box:!!input.challenge.box,
          huntMode:hunt==="box"||hunt==="safe"||hunt==="kiting"?hunt:(input.challenge.box?"box":""),
          kiteDistance:Math.max(1,Math.min(5,Number(input.challenge.kiteDistance)||0))};
      }
      out.push(item);}
    return out;};
  raw=raw&&typeof raw==="object"?raw:{};
  const scarlettIntent=raw.scarlettIntent&&typeof raw.scarlettIntent==="object"?raw.scarlettIntent:null;
  const intentDir=scarlettIntent?String(scarlettIntent.dir||""):"";
  const rawPress=scarlettIntent?scarlettIntent.pressAuth:null;
  const pressAuth=rawPress==null||rawPress===""?NaN:Number(rawPress);
  const spiteIntent=raw.spiteIntent&&typeof raw.spiteIntent==="object"?raw.spiteIntent:null;
  const bubbleIdx=spiteIntent&&spiteIntent.bubble!==undefined&&spiteIntent.bubble!==null
    ?Number(spiteIntent.bubble):NaN;
  const maliceIntent=raw.maliceIntent&&typeof raw.maliceIntent==="object"?raw.maliceIntent:null;
  const mx=maliceIntent?Number(maliceIntent.x):NaN,my=maliceIntent?Number(maliceIntent.y):NaN;
  let maliceMoves=null;
  if(maliceIntent&&Array.isArray(maliceIntent.moves)){
    maliceMoves=maliceIntent.moves.slice(0,16).map((m)=>({
      x:Math.floor(Number(m&&m.x)),y:Math.floor(Number(m&&m.y))
    })).filter((m)=>Number.isFinite(m.x)&&Number.isFinite(m.y));
    if(!maliceMoves.length)maliceMoves=null;
  }else if(Number.isFinite(mx)&&Number.isFinite(my)){
    maliceMoves=[{x:Math.floor(mx),y:Math.floor(my)}];
  }
  const megaIntent=raw.megaIntent&&typeof raw.megaIntent==="object"?raw.megaIntent:null;
  const sanitizeMegaIntent=(src)=>{
    if(!src||typeof src!=="object")return null;
    const megaKind=String(src.kind||"");
    const megaDir=String(src.dir||"");
    const megaBubble=src.bubble!==undefined&&src.bubble!==null?Number(src.bubble):NaN;
    const megaPress=Number(src.pressAuth);
    const megaPlayerId=src.playerId!=null?String(src.playerId):"";
    if(megaKind==="scarlett"&&(megaDir==="up"||megaDir==="down"||megaDir==="left"||megaDir==="right"))
      return{kind:"scarlett",dir:megaDir,pressAuth:Number.isFinite(megaPress)?megaPress:undefined,playerId:megaPlayerId||undefined};
    if(megaKind==="spite"&&Number.isFinite(megaBubble)&&megaBubble>=0&&megaBubble<32)
      return{kind:"spite",bubble:Math.floor(megaBubble),playerId:megaPlayerId||undefined};
    return null;
  };
  const megaOut=sanitizeMegaIntent(megaIntent);
  const megaIntentsRaw=Array.isArray(raw.megaIntents)?raw.megaIntents:[];
  const megaIntentsOut=[];
  for(const item of megaIntentsRaw){
    const clean=sanitizeMegaIntent(item);
    if(clean)megaIntentsOut.push(clean);
    if(megaIntentsOut.length>=24)break;
  }
  const scarlettIntentsRaw=Array.isArray(raw.scarlettIntents)?raw.scarlettIntents:[];
  const scarlettIntents=[];
  for(const it of scarlettIntentsRaw){
    const d=String(it&&it.dir||"");
    if(d!=="up"&&d!=="down"&&d!=="left"&&d!=="right")continue;
    const pa=it?it.pressAuth:null,pan=pa==null||pa===""?NaN:Number(pa);
    scarlettIntents.push({dir:d,pressAuth:Number.isFinite(pan)&&pan>0?pan:undefined});
    if(scarlettIntents.length>=8)break;
  }
  return{players:normalize(raw.players,8),mobs:normalize(raw.mobs,64),
    scarlettIntent:intentDir==="up"||intentDir==="down"||intentDir==="left"||intentDir==="right"
      ?{dir:intentDir,pressAuth:Number.isFinite(pressAuth)&&pressAuth>0?pressAuth:undefined}:null,
    scarlettIntents,
    spiteIntent:{
      stomp:!!(spiteIntent&&spiteIntent.stomp),
      bubble:Number.isFinite(bubbleIdx)&&bubbleIdx>=0&&bubbleIdx<32?Math.floor(bubbleIdx):undefined},
    maliceIntent:maliceMoves?{moves:maliceMoves}:null,
    megaIntent:megaOut,
    megaIntents:megaIntentsOut,
    megaIntents:megaIntentsOut};
}
function snapAuthorityEntityToCell(auth,ent){
  if(!ent)return;
  const w=Number(auth&&auth.gridW)||30,h=Number(auth&&auth.gridH)||30;
  const cell=entityGridCell(ent,auth);
  ent.cx=cell.cx;ent.cy=cell.cy;
  ent.x=(cell.cx+.5)/w;ent.y=(cell.cy+.5)/h;
  ent.sx=ent.x;ent.sy=ent.y;
}
function syncAuthorityVisualState(auth,raw){const visual=normalizeVisualState(raw,auth),players=new Map(visual.players.map((v)=>[v.id,v])),
  mobs=new Map(visual.mobs.map((v)=>[v.id,v]));
  // Cliente antigo sem flag `self`: o primeiro char da conta é o pilotado.
  if(auth&&auth.pvpBattle&&visual.players.length&&!visual.players.some((v)=>v.self))visual.players[0].self=1;
  // Verificação de instância do boss: a entrada só é confirmada quando um
  // cliente manda a pose do char pilotado (`self`) — o combate montou de
  // verdade. Instância quebrada (loading eterno) envia visual nulo/vazio e
  // nunca confirma → authMarkBossEngaged não carimba o cooldown. Dano/wipe
  // que aconteceu ANTES da confirmação é promovido: foi luta de verdade.
  if(auth&&String(auth.kind||"")==="boss"&&!auth._entryConfirmed&&
     visual.players.some((v)=>v&&v.self)){
    auth._entryConfirmed=auth.clock;
    if(auth._engagePending){auth._engagePending=false;authMarkBossEngaged(auth);}
  }
  const applyPose=(ent,pos)=>{
    if(!ent||!pos)return;
    if(Number.isFinite(Number(pos.cx)))ent.cx=pos.cx;
    if(Number.isFinite(Number(pos.cy)))ent.cy=pos.cy;
    snapAuthorityEntityToCell(auth,ent);
    const x=Number(pos.x),y=Number(pos.y);
    if(Number.isFinite(x)&&Number.isFinite(y)){ent.x=x;ent.y=y;}
  };
  for(const item of auth.players||[]){const pos=players.get(String(item.id));if(pos){
    const combo=pos.combo,stances=pos.stances,challenge=pos.challenge;
    /* Batalha PvP: só o char CONTROLADO (self) é pilotado. Auxiliares da
     * mesma conta viram IA do servidor — a pose que o cliente ecoa chega
     * atrasada um tick e regrediria o passo da IA. Só o alvo do time
     * passa (o clique pode cair em qualquer char da conta). */
    if(auth.pvpBattle&&!pos.self){
      if(pos.teamTarget!==undefined){
        const team=pvpBattleTeamOf(item);
        const leaderAcc=team&&auth.pvpBattle.teams&&auth.pvpBattle.teams[team]?
          Number(auth.pvpBattle.teams[team].leaderAccountId)||0:0;
        const acc=Number(item.accountId||(item.p&&item.p.accountId))||0;
        if(team&&leaderAcc&&acc===leaderAcc){
          const tgt=pos.teamTarget?String(pos.teamTarget):null;
          if(!tgt)auth.pvpBattle.teams[team].targetId=null;
          else{
            const ent=(auth.players||[]).find((o)=>o&&String(o.id)===tgt&&o.p&&
              o.p.hp>0&&!o.downUntil&&pvpBattleTeamOf(o)&&pvpBattleTeamOf(o)!==team);
            if(ent&&chebyshevCells(entityGridCell(item,auth),entityGridCell(ent,auth))<=PVP_BATTLE_TARGET_RANGE)
              auth.pvpBattle.teams[team].targetId=tgt;
          }
        }
      }
      // TARGET OFF vale por char — chega em todos os visuais da conta.
      // Também vira flag DE TIME: chars AFK (AI_HARD) de qualquer conta
      // aliada obedecem (pvpAttackOffEff) — o painel não é mais só da PT.
      if(pos.pvpAtk!==undefined){item._pvpAttackOff=!pos.pvpAtk;
        if(auth.pvpBattle){const _t=pvpBattleTeamOf(item);
          if(_t&&auth.pvpBattle.teams&&auth.pvpBattle.teams[_t])
            auth.pvpBattle.teams[_t].attackOff=!pos.pvpAtk;}}
      // Painel PvP por char: chase/prioridade/equip do auxiliar (IA do servidor).
      if(pos.pvpCtrl!==undefined){item._pvpCtrl=sanitizePvpCtrl(pos.pvpCtrl);
        pvpEquipPreset(auth,item,item.p,Number(auth.clock)||Date.now());}
      continue;
    }
    if(auth.pvpBattle)item._pvpDrivenAt=Number(auth.clock)||Date.now();
    /* Atividade intencional (PvP AI FASE 1): pose que MUDOU vs o ECO anterior
     * do cliente (andar/clicar conta — pose idêntica ecoando é a aba aberta
     * = AFK). Comparado ao último visual recebido, não à posição autoritativa:
     * sob AI_HARD a IA move o char e o eco parado do cliente NÃO pode parecer
     * movimento (senão oscila HARD↔HUMAN pra sempre). */
    const _actAt=Number(auth.clock)||Date.now();
    const _lpCx=item._pvpLastPoseCx,_lpCy=item._pvpLastPoseCy,
      _lpX=item._pvpLastPoseX,_lpY=item._pvpLastPoseY;
    if(Number.isFinite(Number(pos.cx)))item._pvpLastPoseCx=Math.round(Number(pos.cx));
    if(Number.isFinite(Number(pos.cy)))item._pvpLastPoseCy=Math.round(Number(pos.cy));
    if(Number.isFinite(Number(pos.x)))item._pvpLastPoseX=Number(pos.x);
    if(Number.isFinite(Number(pos.y)))item._pvpLastPoseY=Number(pos.y);
    const _moved=_lpCx!==undefined&&(
      (Number.isFinite(Number(pos.cx))&&Math.round(Number(pos.cx))!==_lpCx)||
      (Number.isFinite(Number(pos.cy))&&Math.round(Number(pos.cy))!==_lpCy)||
      (Number.isFinite(Number(pos.x))&&Math.abs(Number(pos.x)-_lpX)>1e-4)||
      (Number.isFinite(Number(pos.y))&&Math.abs(Number(pos.y)-_lpY)>1e-4));
    if(auth.pvpBattle&&(_moved||pos.walkIntent||Number.isFinite(Number(pos.actAt))))
      PVP_AI.pvpAiNoteActivity(item,_actAt);
    if(Number.isFinite(Number(pos.actAt))&&Number(pos.actAt)>Number(item._pvpHumanActAt||0))
      item._pvpHumanActAt=Number(pos.actAt);
    // IA no controle (AI_HARD) ou PARALYZE: a pose do cliente não atravessa.
    const _poseGate=auth.pvpBattle&&(PVP_AI.pvpAiBlocksPose(item)||
      Number(item._pvpParalyzeUntil||0)>_actAt);
    if(!_poseGate)applyPose(item,pos);
    if(pos.pvpCtrl!==undefined&&auth.pvpBattle){item._pvpCtrl=sanitizePvpCtrl(pos.pvpCtrl);
      pvpEquipPreset(auth,item,item.p,Number(auth.clock)||Date.now());}
    // Painel estendido pros AFK DO TIME: pvpCtrlMap {charId:{chase,mode}}
    // controla chars AI_HARD de contas aliadas. Validações: mesmo time,
    // AI_HARD (não sequestra char pilotado), inimigo impossível por team.
    if(pos.pvpCtrlMap&&auth.pvpBattle){
      const _t=pvpBattleTeamOf(item);
      for(const rid of Object.keys(pos.pvpCtrlMap)){
        const o=(auth.players||[]).find((x)=>x&&String(x.id)===rid&&pvpBattleTeamOf(x)===_t);
        if(!o||o===item)continue;
        if(!(o._aiCtl&&o._aiCtl.mode==="AI_HARD"))continue;
        const cc=sanitizePvpCtrl(pos.pvpCtrlMap[rid]);if(!cc)continue;
        o._pvpCtrl=cc;
        pvpEquipPreset(auth,o,o.p,Number(auth.clock)||Date.now());
      }
    }
    if(combo){
      item.p=item.p||{};item.p.config=item.p.config||{};
      item.p.config.combo=sanitizeCombo(combo,item.p.voc);
    }
    if(stances){item.p=item.p||{};item.p.stances=sanitizeStances(stances,item.p);}
    if(typeof pos.autoWalk==="boolean"){item.p=item.p||{};item.p.config=item.p.config||{};
      if(accountIsVip(item.p)||auth.pvpBattle)item.p.config.autoWalk=pos.autoWalk;
      else item.p.config.autoWalk=true;
    }
    if(pos.walkIntent&&!_poseGate&&(accountIsVip(item.p)||auth.pvpBattle))item.walkIntent=pos.walkIntent;else delete item.walkIntent;
    // Clique em inimigo: target manual compartilhado pelo time inteiro.
    // Só o LÍDER da guild designa — IA e demais membros não escrevem targetId.
    if(pos.teamTarget!==undefined&&auth.pvpBattle){
      const team=pvpBattleTeamOf(item);
      const leaderAcc=team&&auth.pvpBattle.teams&&auth.pvpBattle.teams[team]?
        Number(auth.pvpBattle.teams[team].leaderAccountId)||0:0;
      const acc=Number(item.accountId||(item.p&&item.p.accountId))||0;
      if(team&&leaderAcc&&acc===leaderAcc){
        const tgt=pos.teamTarget?String(pos.teamTarget):null;
        if(!tgt)auth.pvpBattle.teams[team].targetId=null;
        else{
          // Range de designação (11 sqm do char do líder) + alvo hostil vivo:
          // id inválido/morto/aliado/longe NÃO sobrescreve o alvo válido.
          const ent=(auth.players||[]).find((o)=>o&&String(o.id)===tgt&&o.p&&
            o.p.hp>0&&!o.downUntil&&pvpBattleTeamOf(o)&&pvpBattleTeamOf(o)!==team);
          if(ent&&chebyshevCells(entityGridCell(item,auth),entityGridCell(ent,auth))<=PVP_BATTLE_TARGET_RANGE)
            auth.pvpBattle.teams[team].targetId=tgt;
        }
      }
    }
    /* TARGET CALL global (hunts/bosses/quests): clique num monstro designa
     * o alvo de TODA a instância — party, world boss e quests
     * compartilhadas veem a box vermelha e focam o mesmo mob. Fora de
     * batalha PvP (lá o papel é do teamTarget de guild). "" limpa. */
    if(pos.mobTarget!==undefined&&!auth.pvpBattle){
      const tgt=pos.mobTarget?String(pos.mobTarget):null;
      if(!tgt)auth.manualTarget=null;
      else{
        const mob=(auth.mobs||[]).find((m)=>m&&String(m.id)===tgt&&m.hp>0);
        if(mob)auth.manualTarget=tgt;
      }
    }
    /* Drag-to-push (Canary playerMoveThing): arrastar um char pra um SQM
     * adjacente agenda o empurrão — a execução (delay + validações) roda em
     * pvpPushTick. Novo drag SUBSTITUI o pendente (setNextActionPushTask
     * cancels o anterior); o eco do mesmo push não reseta o delay. */
    if(pos.push&&auth.pvpBattle){
      const cur=item._pushReq;
      if(!cur||String(cur.id)!==String(pos.push.id)||cur.cx!==pos.push.cx||cur.cy!==pos.push.cy)
        item._pushReq={id:String(pos.push.id),cx:pos.push.cx,cy:pos.push.cy,
          at:Number(auth.clock)||Date.now()};
    }
    // TARGET OFF: desliga magias E runas de ataque só deste char (transiente,
    // não toca config.spellAttack salva) — a sequência de cooldowns fica
    // livre pra Magic Wall entrar na hora certa.
    if(pos.pvpAtk!==undefined&&auth.pvpBattle){item._pvpAttackOff=!pos.pvpAtk;
      const _t=pvpBattleTeamOf(item);
      if(_t&&auth.pvpBattle.teams&&auth.pvpBattle.teams[_t])
        auth.pvpBattle.teams[_t].attackOff=!pos.pvpAtk;}
    // WALL: a conta marca a célula; qualquer char da PT com runa+cooldown
    // livre conjura (pvpProcessWallCalls). Não exige líder — cada conta
    // controla os próprios muros.
    if(pos.wallTarget&&auth.pvpBattle){
      const acc=Number(item.accountId!==undefined?item.accountId:(item.p&&item.p.accountId))||0;
      const wcx=Math.floor(Number(pos.wallTarget.cx)),wcy=Math.floor(Number(pos.wallTarget.cy));
      if(acc&&Number.isFinite(wcx)&&Number.isFinite(wcy)){
        auth.pvpBattle.wallCalls=auth.pvpBattle.wallCalls||{};
        auth.pvpBattle.wallCalls[String(acc)]={cx:wcx,cy:wcy,at:Number(auth.clock)||Date.now()};
      }
    }
    // REGROUP: a conta chama — todo AI_HARD do time larga o alvo e vem
    // pra célula do char que chamou (pvpProcessRegroupCalls; cooldown por
    // conta: 60s free / 10s VIP).
    if(pos.pvpRegroup&&auth.pvpBattle){
      const acc=Number(item.accountId!==undefined?item.accountId:(item.p&&item.p.accountId))||0;
      if(acc){
        auth.pvpBattle.regroupCalls=auth.pvpBattle.regroupCalls||{};
        auth.pvpBattle.regroupCalls[String(acc)]={charId:String(item.id),
          at:Number(auth.clock)||Date.now()};
      }
    }
    if(challenge){item.p=item.p||{};item.p.config=item.p.config||{};
      item.p.config.exetaRes=!!challenge.res;item.p.config.exetaAmpRes=!!challenge.amp;
      const mode=challenge.huntMode||(challenge.box?"box":"");
      if(mode==="box"||mode==="safe"||mode==="kiting")item.p.config.attackMode=mode;
      if(challenge.kiteDistance)item.p.config.kiteDistance=challenge.kiteDistance;
      if(mode==="box"||mode==="safe")auth.huntMode=mode;
      else if(mode==="kiting")auth.huntMode="";}
    /* Aplica as demais configurações do Helper enviadas pelo cliente no tick.
     * Whitelist evita que campos estranhos entrem na autoridade. */
    if(pos.cfg&&typeof pos.cfg==="object"){
      item.p=item.p||{};item.p.config=item.p.config||{};
      const allowed=new Set([...HELPER_PRESET_CONFIG_FIELDS,...AUTHORITY_CONFIG_EXTRA_FIELDS]);
      for(const k of Object.keys(pos.cfg)){
        if(!allowed.has(k))continue;
        const v=pos.cfg[k];
        if(v===undefined)continue;
        item.p.config[k]=(v&&typeof v==="object")?JSON.parse(JSON.stringify(v)):v;
      }
    }
    /* helperPresets são preferências do cliente salvas no personagem — sem
     * este espelho, o snapshot da instância regrava a lista antiga no save. */
    if(pos.helperPresets!==undefined){item.p=item.p||{};item.p.helperPresets=pos.helperPresets;}
    if(pos.helperActivePreset!==undefined){item.p=item.p||{};item.p.helperActivePreset=pos.helperActivePreset;}
    /* Wheel of Destiny: preferência do cliente — sanitiza contra o budget
     * real (nível + scrolls + grade IV) e espelha em item.p para a
     * autoridade regravá-la no save da instância. */
    if(pos.wheel!==undefined){
      const w=sanitizeWheelState(pos.wheel,item.p);
      if(w){item.p=item.p||{};item.p.wheel=w;}
    }
    /* Imbuements: preferência do cliente (apply é client-side) — sanitiza
     * e espelha em item.p para a autoridade calcular os bônus e regravar
     * a lista no save da instância. */
    if(pos.imbuements!==undefined){
      const im=sanitizeImbuementState(pos.imbuements);
      if(im){item.p=item.p||{};item.p.imbuements=im;}
    }
  }}
  const clock=Number(auth.clock)||0;
  // Posição dos MOBS é autoritativa no servidor (advanceAuthorityMovement
  // move todo mob com pathfinding próprio). Aplicar a posição prevista do
  // cliente fazia o boss "voltar" para onde o cliente o mostrava (1 tick
  // atrás, interpolação/predição) — as spells saíam da posição travada e o
  // mob ficava dessincronizado do dano. Só o Challenge (puxar para o
  // knight) continua usando a posição enviada pelo cliente.
  for(const mob of auth.mobs||[]){
    const pos=mobs.get(String(mob.id));if(!pos)continue;
    if((Number(mob.challengedUntil)||0)>clock||(Number(mob.forceMeleeUntil)||0)>clock)
      applyPose(mob,pos);
  }
  // Dança da Scarlett: intents entram numa FILA — antes era slot único e
  // um segundo press no mesmo tick sobrescrevia o primeiro (dir errada
  // julgada → morte injusta). `scarlettIntent` single fica por legado.
  if(auth.scarlett){
    const inc=[];
    if(visual.scarlettIntent&&visual.scarlettIntent.dir)inc.push(visual.scarlettIntent);
    if(Array.isArray(visual.scarlettIntents))for(const it of visual.scarlettIntents)inc.push(it);
    if(inc.length){
      const q=auth.scarlett.pendingIntents=Array.isArray(auth.scarlett.pendingIntents)
        ?auth.scarlett.pendingIntents:[];
      for(const it of inc){
        if(q.length>=16)break;
        const pi={dir:String(it.dir)};
        const pa=Number(it.pressAuth);
        if(Number.isFinite(pa))pi.pressAuth=pa;
        q.push(pi);
      }
    }
  }
  if(auth.spite&&visual.spiteIntent){
    if(visual.spiteIntent.stomp)auth.spite.pendingStomp=true;
    if(visual.spiteIntent.bubble!==undefined)auth.spite.pendingBubble=visual.spiteIntent.bubble;
  }
  if(auth.malice&&visual.maliceIntent){
    const moves=Array.isArray(visual.maliceIntent.moves)?visual.maliceIntent.moves:[];
    if(moves.length){
      auth.malice.pendingMoves=Array.isArray(auth.malice.pendingMoves)?auth.malice.pendingMoves:[];
      for(const mv of moves)auth.malice.pendingMoves.push({x:mv.x,y:mv.y});
      if(auth.malice.pendingMoves.length>64)
        auth.malice.pendingMoves.splice(0,auth.malice.pendingMoves.length-64);
    }
  }
  if(auth.mega&&(visual.megaIntent||(Array.isArray(visual.megaIntents)&&visual.megaIntents.length))){
    auth.mega.pendingIntents=auth.mega.pendingIntents||[];
    if(visual.megaIntent)auth.mega.pendingIntents.push(Object.assign({},visual.megaIntent));
    if(Array.isArray(visual.megaIntents)){
      for(const intent of visual.megaIntents)if(intent)auth.mega.pendingIntents.push(Object.assign({},intent));
    }
  }
  // (Mecânica de debate do Oberon removida: sem intents a processar.)
  return visual;
}
function expForLevel(level){return Math.floor((50/3)*(level**3-6*level**2+17*level-12));}
function maxStats(p){ensurePlayerCapacity(p);const level=Math.max(1,Number(p.level)||1),v=VOC[p.voc]||VOC.none;
  const rook=Math.min(level-1,7),voc=Math.max(0,level-1-rook);let hp=START_HP+rook*5+voc*v.hp,mp=START_MP+rook*5+voc*v.mp;
  let cap=1000+level*25;
  for(const slot of Object.keys(p.equip||{})){const e=p.equip[slot],it=e&&ITEMS[e.item];if(it){hp+=Number(it.hp)||0;mp+=Number(it.mp)||0;}}
  if(WHEEL_FN&&typeof WHEEL_FN.wheelTotals==="function"){
    const w=WHEEL_FN.wheelTotals(p);hp+=Number(w&&w.hp)||0;mp+=Number(w&&w.mp)||0;cap+=Number(w&&w.cap)||0;
  }
  cap=Math.max(cap,ensurePlayerCapacity(p));
  return {hp:Math.max(1,Math.floor(hp)),mp:Math.max(0,Math.floor(mp)),cap:Math.max(0,Math.floor(cap))};}
const DEFAULT_PLAYER_CAP=1000;
function ensurePlayerCapacity(p){
  if(!p)return DEFAULT_PLAYER_CAP;
  const n=Math.floor(Number(p.cap));
  if(!Number.isFinite(n)||n<=0)p.cap=DEFAULT_PLAYER_CAP;
  else p.cap=n;
  return p.cap;
}
function itemUnitWeight(slug){
  const it=ITEMS[slug];
  const w=Number(it&&(it.w!==undefined?it.w:it.weight));
  return Number.isFinite(w)&&w>=0?w:0.1;
}
function containerWeight(map){
  let w=0;for(const slug of Object.keys(map||{})){
    const n=Math.max(0,Math.floor(Number(map[slug])||0));if(!n)continue;
    w+=itemUnitWeight(slug)*n;
  }
  return w;
}
/* Equip + bag + loot pouch + supply stash. Supplies/ammo são contadores idle. */
function carriedWeight(p){
  if(!p)return 0;
  let w=0;
  for(const slot of Object.keys(p.equip||{})){
    const e=p.equip[slot];if(e&&e.item)w+=itemUnitWeight(e.item);
  }
  w+=containerWeight(p.bag);
  w+=containerWeight(p.lootPouch);
  w+=containerWeight(p.supplyStash);
  for(const inst of p.itemInstances||[])if(inst&&inst.loc==="bag"&&!authItemNeedsBagInstance(inst.slug))w+=itemUnitWeight(inst.slug);
  return w;
}
function freeCapacity(p){
  // Cap compartilhada da party: usa o maior cap entre todos os membros.
  const ownCap=maxStats(p).cap;
  const max=(p&&p._sharedCap)?Math.max(ownCap,p._sharedCap.value):ownCap;
  return Math.max(0,max-carriedWeight(p));
}
/* Compartilha a CAP da party: todos os personagens usam o maior cap entre
 * os membros. O objeto {value} é mutável — quando alguém sobe de level ou
 * troca equip, recalcular com sharePartyCapacity atualiza todo mundo.
 * A propriedade _sharedCap é non-enumerable para não poluir JSON.stringify. */
function sharePartyCapacity(auth){
  if(!auth||!Array.isArray(auth.players))return;
  let best=0;
  for(const item of auth.players){
    if(!item||!item.p)continue;
    const cap=maxStats(item.p).cap;
    if(cap>best)best=cap;
  }
  if(auth.players.length<2)return;
  const shared={value:best};
  for(const item of auth.players){
    if(!item||!item.p)continue;
    try{Object.defineProperty(item.p,"_sharedCap",{configurable:true,writable:true,enumerable:false,value:shared});}
    catch(e){item.p._sharedCap=shared;}
  }
}
function accountIsVip(p){
  const until=Number(p&&p.vipUntil)||0;
  return until>Date.now();
}
function shareAccountGoldWallets(auth){
  if(!auth||!Array.isArray(auth.players))return;
  const wallets=auth.wallets&&typeof auth.wallets==="object"?auth.wallets:{};
  auth.wallets=wallets;
  for(const item of auth.players){
    if(!item||!item.p)continue;
    const aid=String(item.accountId||item.p.accountId||("solo:"+item.id));
    item.accountId=aid.startsWith("solo:")?undefined:Number(aid)||item.accountId;
    item.p.accountId=item.accountId||item.p.accountId;
    if(!wallets[aid])wallets[aid]={gold:Math.max(0,Math.floor(Number(item.p.gold)||0))};
    else{
      // Mantém o maior valor ao reidratar (evita zerar se um snapshot veio atrasado).
      wallets[aid].gold=Math.max(wallets[aid].gold,Math.max(0,Math.floor(Number(item.p.gold)||0)));
    }
    const wallet=wallets[aid];
    try{
      Object.defineProperty(item.p,"gold",{
        configurable:true,enumerable:true,
        get(){return wallet.gold;},
        set(v){wallet.gold=Math.max(0,Math.floor(Number(v)||0));},
      });
    }catch(e){item.p.gold=wallet.gold;}
  }
}
function pouchUnitSellPrice(it){
  if(!it)return 0;
  const npc=Number(it.npcSell);
  if(Number.isFinite(npc)&&npc>0)return Math.floor(npc);
  const sell=Number(it.sell);
  if(Number.isFinite(sell)&&sell>0)return Math.floor(sell);
  return 0;
}
function ensureLootConfig(p){
  if(!p)return {noCollect:[],noSell:[]};
  if(!p.lootConfig||typeof p.lootConfig!=="object"||Array.isArray(p.lootConfig))
    p.lootConfig={noCollect:[],noSell:[]};
  if(!Array.isArray(p.lootConfig.noCollect))p.lootConfig.noCollect=[];
  if(!Array.isArray(p.lootConfig.noSell))p.lootConfig.noSell=[];
  return p.lootConfig;
}
function normalizeLootRule(text){return String(text||"").trim().toLowerCase();}
function itemLootDisplayName(slug){
  const it=ITEMS[slug];
  return it?(it.n||it.name||slug):slug;
}
function lootRuleMatches(slug,rule){
  rule=normalizeLootRule(rule);if(!rule)return false;
  const name=normalizeLootRule(itemLootDisplayName(slug));
  const id=normalizeLootRule(slug);
  return id===rule||name===rule||id.indexOf(rule)!==-1||name.indexOf(rule)!==-1;
}
/** NÃO COLETAR — mesma semântica do cliente (`lootConfig.noCollect`). */
function isAuthNoCollect(p,slug){
  if(!p||!slug)return false;
  return ensureLootConfig(p).noCollect.some((r)=>lootRuleMatches(slug,r));
}
/** NÃO VENDER — lootConfig.noSell + legado config.noSell[slug]. */
function isAuthNoSell(p,slug){
  if(!p||!slug)return false;
  if(p.config&&p.config.noSell&&p.config.noSell[slug])return true;
  return ensureLootConfig(p).noSell.some((r)=>lootRuleMatches(slug,r));
}
/** Substitui a lista completa de regras (patch autoritativo / save). */
function setAuthLootConfig(p,lootConfig){
  if(!p)return false;
  const next=lootConfig&&typeof lootConfig==="object"&&!Array.isArray(lootConfig)?lootConfig:{};
  const noCollect=Array.isArray(next.noCollect)?next.noCollect.map(normalizeLootRule).filter(Boolean):[];
  const noSell=Array.isArray(next.noSell)?next.noSell.map(normalizeLootRule).filter(Boolean):[];
  p.lootConfig={noCollect,noSell};
  return true;
}
function sellAuthPouchItem(p,slug){
  const it=ITEMS[slug],count=Math.max(0,Math.floor(Number(p.lootPouch&&p.lootPouch[slug])||0));
  if(!it||count<=0)return 0;
  if(Number(it.cls)>=3)return 0;
  if(isAuthNoSell(p,slug))return 0;
  const unit=pouchUnitSellPrice(it);
  if(unit<=0)return 0;
  const value=unit*count;
  if(!Number.isFinite(value)||value<=0)return 0;
  p.gold=Math.max(0,(Number(p.gold)||0)+value);
  delete p.lootPouch[slug];
  return value;
}
/** Sell All / autoseller: pula materiais de imbue (VENDER manual usa sellAuthPouchItem). */
function isAuthImbueMat(slug,it){
  if(it&&it._imbMat!=null)return true;
  return typeof slug==="string"&&/^mat-/.test(slug);
}
function sellAuthAllPouch(p){
  let total=0;p.lootPouch=p.lootPouch||{};
  for(const slug of Object.keys(p.lootPouch)){
    if(isAuthImbueMat(slug,ITEMS[slug]))continue;
    total+=sellAuthPouchItem(p,slug);
  }
  return total;
}
/** Reconta bag[slug] a partir de instâncias (espelha syncBagCountsFromInstances do cliente). */
function authSyncBagCountsFromInstances(p){
  if(!p)return;
  p.bag=p.bag||{};
  p.itemInstances=Array.isArray(p.itemInstances)?p.itemInstances:[];
  const nextBag={};
  for(const slug of Object.keys(p.bag)){
    if(!p.bag[slug]||authItemNeedsBagInstance(slug))continue;
    nextBag[slug]=Math.max(0,Math.floor(Number(p.bag[slug])||0));
  }
  const rest=[];
  for(const inst of p.itemInstances){
    if(!inst)continue;
    if(inst.loc!=="bag"){rest.push(inst);continue;}
    const slug=String(inst.slug||"");
    if(!slug)continue;
    if(inst.guildVaultIdentity&&!authItemNeedsBagInstance(slug)){rest.push(inst);continue;}
    // Acessórios com carga parcial ficam só como instância (não entram no stack).
    const it=ITEMS[slug];
    const chargeable=!!(it&&it.charges&&(it.s==="ring"||it.s==="amulet"||it.s==="boots")&&!it.imbSlots);
    if(chargeable){
      const full=Math.floor(Number(it.charges)||0);
      const ch=inst.charges==null?full:Math.floor(Number(inst.charges)||0);
      if(full>0&&ch>0&&ch<full){rest.push(inst);continue;}
      nextBag[slug]=(Number(nextBag[slug])||0)+1;
      continue;
    }
    nextBag[slug]=(Number(nextBag[slug])||0)+1;
    if(authItemNeedsBagInstance(slug))rest.push(inst);
  }
  p.bag=nextBag;
  p.itemInstances=rest;
}
/* Contagens órfãs na bag de itens instanciados (grant SQL/admin que gravou
 * só bag[slug] sem itemInstances): materializa as instâncias faltantes na
 * hidratação — authSyncBagCountsFromInstances descartaria a contagem e o
 * item sumiria. Roda em canonicalPlayer/loadCityPlayer, NUNCA dentro do
 * sync: quem remove instância (sellAuthBagItem & cia) confia no sync para
 * derrubar a contagem. O tier legado de p.forge vai para a 1ª instância
 * criada, mesmo critério da migração do cliente. */
function authReconcileOrphanBagCounts(p){
  if(!p)return;
  p.bag=p.bag||{};p.itemInstances=Array.isArray(p.itemInstances)?p.itemInstances:[];
  // Dedup por id ANTES de contar: merges shared↔equipadas e remoções
  // parciais podiam deixar a mesma instância 2× no array (refs do mesmo
  // objeto ou cópias com o id igual) — virava item fantasma na mochila e
  // sumia ao equipar. A entrada preferida é a que o equip referencia
  // (instId + loc casado); sem referência, a 1ª ocorrência.
  const equipLocByInstId={};
  for(const slot of Object.keys(p.equip||{})){
    const e=p.equip[slot];
    if(e&&e.instId)equipLocByInstId[String(e.instId)]="equip:"+slot;
  }
  const prefById={};
  for(const inst of p.itemInstances){
    if(!inst||inst.id===undefined||inst.id===null)continue;
    const id=String(inst.id);
    const wantLoc=equipLocByInstId[id];
    const prev=prefById[id];
    if(!prev||(wantLoc&&inst.loc===wantLoc&&prev.loc!==wantLoc))prefById[id]=inst;
  }
  const placedIds={};
  const droppedBag={};
  const deduped=[];
  for(const inst of p.itemInstances){
    if(!inst)continue;
    const id=inst.id!==undefined&&inst.id!==null?String(inst.id):null;
    if(!id){deduped.push(inst);continue;}
    if(placedIds[id]){
      /* A contagem bag[slug] é DERIVADA das entradas (o sync a reconta) —
       * descartar uma entrada de bag fantasma exige derrubar a contagem
       * junto, senão o reconcile abaixo lê o número inflado como órfão
       * e materializa uma instância nova (o bug de novo). */
      if(inst.loc==="bag")droppedBag[inst.slug]=(droppedBag[inst.slug]||0)+1;
      continue;
    }
    placedIds[id]=true;
    deduped.push(prefById[id]);
  }
  p.itemInstances=deduped;
  for(const slug of Object.keys(droppedBag)){
    p.bag[slug]=Math.max(0,Math.floor(Number(p.bag[slug])||0)-droppedBag[slug]);
    if(!p.bag[slug])delete p.bag[slug];
  }
  const tierClaimed={};
  for(const slug of Object.keys(p.bag)){
    if(!authItemNeedsBagInstance(slug))continue;
    let want=Math.max(0,Math.floor(Number(p.bag[slug])||0));
    for(const inst of p.itemInstances){
      if(!inst||inst.loc!=="bag"||inst.slug!==slug)continue;
      const it=ITEMS[slug];
      const chargeable=!!(it&&it.charges&&(it.s==="ring"||it.s==="amulet"||it.s==="boots")&&!it.imbSlots);
      if(chargeable){
        const full=Math.floor(Number(it.charges)||0);
        const ch=inst.charges==null?full:Math.floor(Number(inst.charges)||0);
        if(full>0&&ch>0&&ch<full)continue;
      }
      want--;
    }
    for(let i=0;i<want;i++){
      let tier=0;
      if(!tierClaimed[slug]&&p.forge&&typeof p.forge==="object"){
        tier=Math.max(0,Math.floor(Number(p.forge[slug])||0));
        if(tier>0)tierClaimed[slug]=true;
      }
      p.itemInstances.push({
        id:"srv-"+Date.now().toString(36)+"-"+Math.floor(Math.random()*1e6).toString(36)+"-"+i,
        slug,loc:"bag",tier,
      });
    }
  }
}
/**
 * Vende um stack/instância da mochila (autoritativo).
 * slug+instId → uma instância; só slug → stack inteiro (ou moeda).
 */
function sellAuthBagItem(p,slug,instId){
  if(!p||!slug)return 0;
  const it=ITEMS[slug];
  if(!it)return 0;
  p.bag=p.bag||{};
  p.itemInstances=Array.isArray(p.itemInstances)?p.itemInstances:[];
  if(instId&&authItemNeedsBagInstance(slug)){
    const idx=p.itemInstances.findIndex((inst)=>inst&&String(inst.id)===String(instId)&&inst.loc==="bag"&&inst.slug===slug);
    if(idx<0)return 0;
    const inst=p.itemInstances[idx];
    const valueOne=Math.max(0,Math.floor(Number(it.sell)||0));
    if(valueOne<=0)return 0;
    if(Number(inst.tier)>0)return 0;
    if(isAuthNoSell(p,slug))return 0;
    p.itemInstances.splice(idx,1);
    authSyncBagCountsFromInstances(p);
    p.gold=Math.max(0,(Number(p.gold)||0)+valueOne);
    return valueOne;
  }
  const count=Math.max(0,Math.floor(Number(p.bag[slug])||0));
  if(count<=0)return 0;
  const face=CURRENCY_GOLD[slug];
  if(face){
    const value=face*count;
    if(!Number.isFinite(value)||value<=0)return 0;
    delete p.bag[slug];
    p.gold=Math.max(0,(Number(p.gold)||0)+value);
    return value;
  }
  if(authItemNeedsBagInstance(slug))return 0;
  const unit=Math.max(0,Math.floor(Number(it.sell)||0));
  if(unit<=0||isAuthNoSell(p,slug))return 0;
  const value=unit*count;
  if(!Number.isFinite(value)||value<=0)return 0;
  delete p.bag[slug];
  p.gold=Math.max(0,(Number(p.gold)||0)+value);
  return value;
}
/** Sell All da mochila: stacks com sell>0 + instâncias bag sem tier; respeita NÃO VENDER. */
function sellAuthAllBag(p){
  if(!p)return 0;
  p.bag=p.bag||{};
  p.itemInstances=Array.isArray(p.itemInstances)?p.itemInstances:[];
  let total=0;
  for(const slug of Object.keys(p.bag)){
    if(authItemNeedsBagInstance(slug))continue;
    const it=ITEMS[slug];
    const count=Math.max(0,Math.floor(Number(p.bag[slug])||0));
    if(!it||count<=0)continue;
    if((Number(it.sell)||0)<=0||isAuthNoSell(p,slug))continue;
    total+=sellAuthBagItem(p,slug,null);
  }
  let instGold=0;
  const rest=[];
  for(const inst of p.itemInstances){
    if(!inst||inst.loc!=="bag"){rest.push(inst);continue;}
    const it=ITEMS[inst.slug];
    if(!it||(Number(it.sell)||0)<=0||Number(inst.tier)>0||isAuthNoSell(p,inst.slug)){
      rest.push(inst);
      continue;
    }
    instGold+=Math.max(0,Math.floor(Number(it.sell)||0));
  }
  p.itemInstances=rest;
  authSyncBagCountsFromInstances(p);
  if(instGold>0)p.gold=Math.max(0,(Number(p.gold)||0)+instGold);
  return total+instGold;
}
/** Remove item da loot pouch (destroy/discard). Retorna qty removida. */
function destroyAuthPouchItem(p,slug){
  if(!p||!slug)return 0;
  p.lootPouch=p.lootPouch||{};
  const count=Math.max(0,Math.floor(Number(p.lootPouch[slug])||0));
  if(count<=0)return 0;
  delete p.lootPouch[slug];
  return count;
}
/* Destrói um stack/instância da mochila (autoritativo). Suporta instâncias
 * (slug+instId remove 1 instância) e stacks (só slug remove tudo). */
function destroyAuthBagItem(p,slug,instId){
  if(!p||!slug)return 0;
  if(authItemNeedsBagInstance(slug)){
    const arr=p.itemInstances||[];
    if(instId){
      const idx=arr.findIndex((inst)=>inst&&inst.loc==="bag"&&String(inst.slug)===String(slug)&&
        String(inst.id)===String(instId));
      if(idx<0)return 0;
      p.itemInstances=arr.filter((_,i)=>i!==idx);
      p.bag=p.bag||{};
      p.bag[slug]=Math.max(0,(Number(p.bag[slug])||0)-1);
      if(!p.bag[slug])delete p.bag[slug];
      return 1;
    }
    // Sem instId: destrói TODAS as instâncias do slug na bag (stack inteiro).
    const removed=arr.filter((inst)=>inst&&inst.loc==="bag"&&String(inst.slug)===String(slug)).length;
    if(removed){
      p.itemInstances=arr.filter((inst)=>!(inst&&inst.loc==="bag"&&String(inst.slug)===String(slug)));
      if(p.bag)delete p.bag[slug];
      return removed;
    }
    // Mirror/legado: count na bag sem instâncias (ex.: grant admin) — apaga o
    // count mesmo assim (o item some do inventário).
    const count=Math.max(0,Math.floor(Number(p.bag&&p.bag[slug])||0));
    if(count<=0)return 0;
    delete p.bag[slug];
    return count;
  }
  const count=Math.max(0,Math.floor(Number(p.bag&&p.bag[slug])||0));
  if(count<=0)return 0;
  delete p.bag[slug];
  return count;
}
/** Pool oficial da Bag You Desire — sincronizado com window.soulwarOpenBag do
 * cliente (soulwar.js). */
const SOUL_BAG_POOL=["soulbastion","soulbleeder","soulcrusher","soulcutter","soulhexer",
  "soulmaimer","soulpiercer","soulshredder","soulshroud","soulstrider","soulmantle",
  "pair-of-soulwalkers","soulbiter","soulful-legs","soulshell"];
/** Abre uma Bag You Desire: remove 1 da Loot Pouch e sorteia 1 item Soul War
 * para o Depot (cap de 30 slots). */
function openAuthBagYouDesire(p){
  if(!p)return {ok:false,msg:"Personagem inválido"};
  p.lootPouch=p.lootPouch||{};
  const count=Math.max(0,Math.floor(Number(p.lootPouch["bag-you-desire"])||0));
  if(count<=0)return {ok:false,msg:"Bag You Desire não encontrada na Loot Pouch"};
  p.depot=Array.isArray(p.depot)?p.depot:[];
  if(p.depot.length>=30)return {ok:false,msg:"Depot cheio (30 slots)"};
  if(count<=1)delete p.lootPouch["bag-you-desire"];
  else p.lootPouch["bag-you-desire"]=count-1;
  const item=SOUL_BAG_POOL[Math.floor(Math.random()*SOUL_BAG_POOL.length)];
  p.depot.push(item);
  return {ok:true,item:item};
}
/** Pool da Primal Bag (Gnomprona): equipamentos da Primal Ordeal — o
 * equivalente gnomprona da Bag You Desire. */
const PRIMAL_BAG_POOL=["arboreal-tome","arboreal-crown","spiritthorn-armor",
  "spiritthorn-helmet","alicorn-headguard","alicorn-quiver","arcanomancer-regalia",
  "arcanomancer-folio","charged-arcanomancer-sigil","charged-arboreal-ring",
  "charged-alicorn-ring","charged-spiritthorn-ring"];
/** Abre uma Primal Bag: remove 1 da Loot Pouch e sorteia 1 item do set de
 * Gnomprona para o Depot (cap de 30 slots). */
function openAuthPrimalBag(p){
  if(!p)return {ok:false,msg:"Personagem inválido"};
  p.lootPouch=p.lootPouch||{};p.bag=p.bag||{};
  // Consome da mochila ou da Loot Pouch (a recompensa de missão/marco
  // pode cair em qualquer um dos dois containers).
  const inBag=Math.max(0,Math.floor(Number(p.bag["primal-bag"])||0));
  const inPouch=Math.max(0,Math.floor(Number(p.lootPouch["primal-bag"])||0));
  if(inBag<=0&&inPouch<=0)
    return {ok:false,msg:"Primal Bag não encontrada na mochila nem na Loot Pouch"};
  p.depot=Array.isArray(p.depot)?p.depot:[];
  if(p.depot.length>=30)return {ok:false,msg:"Depot cheio (30 slots)"};
  if(inBag>0){if(inBag<=1)delete p.bag["primal-bag"];else p.bag["primal-bag"]=inBag-1;}
  else{if(inPouch<=1)delete p.lootPouch["primal-bag"];else p.lootPouch["primal-bag"]=inPouch-1;}
  const item=PRIMAL_BAG_POOL[Math.floor(Math.random()*PRIMAL_BAG_POOL.length)];
  p.depot.push(item);
  return {ok:true,item:item};
}
/** Itens que ocupam 1 slot/instância na bag (armas, armaduras…).
 * `s` é a categoria do slot de EQUIP: só slots equipáveis carregam
 * instância (tier/charges/imbuements). Categorias de UI como "potion"
 * ou "loot" são empilháveis — antes qualquer `s` truthy virava
 * instância e um stack de potions pedia 1 slot por unidade (pouch→bag
 * falhava com "mochila cheia" mesmo com slots livres). */
const AUTH_INSTANCE_SLOTS=["weapon","armor","legs","helmet","boots",
  "shield","ring","amulet","backpack","quiver"];
function authItemNeedsBagInstance(slug){
  const it=ITEMS[slug];
  if(!it||!it.s||it.s==="ammo")return false;
  if(it.t==="distance"&&!it.imbSlots)return false;
  if(it.charges&&(it.s==="ring"||it.s==="amulet"||it.s==="boots")&&!it.imbSlots)return false;
  return AUTH_INSTANCE_SLOTS.indexOf(it.s)>=0;
}
function authBagUsedSlots(p){
  let used=(Array.isArray(p.itemInstances)?p.itemInstances:[]).filter((i)=>i&&i.loc==="bag").length;
  used+=Object.keys(p.bag||{}).filter((s)=>(Number(p.bag[s])||0)>0&&!authItemNeedsBagInstance(s)).length;
  return used;
}
/* Mesma regra do cliente (bagSlots): capacidade = slots da backpack
 * equipada do próprio personagem — nunca a soma da party. */
function authBagSlots(p){
  const bp=p&&p.equip&&p.equip.backpack;
  const slug=(bp&&(bp.item||bp.slug))||"bag";
  const it=ITEMS[slug];
  return Math.max(1,Math.floor(Number(it&&it.slots)||8));
}
function authAddItemToBag(p,slug,count){
  if(!p||!slug)return false;
  count=Math.max(1,Math.floor(Number(count)||1));
  p.bag=p.bag||{};p.itemInstances=Array.isArray(p.itemInstances)?p.itemInstances:[];
  const weight=itemUnitWeight(slug)*count;
  if(weight>freeCapacity(p)+1e-9)return false;
  if(authItemNeedsBagInstance(slug)){
    if(authBagUsedSlots(p)+count>authBagSlots(p))return false;
    for(let i=0;i<count;i++){
      p.itemInstances.push({
        id:"srv-"+Date.now().toString(36)+"-"+Math.floor(Math.random()*1e6).toString(36)+"-"+i,
        slug,loc:"bag",tier:0,
      });
      p.bag[slug]=(Number(p.bag[slug])||0)+1;
    }
    return true;
  }
  const had=(Number(p.bag[slug])||0)>0;
  if(!had&&authBagUsedSlots(p)>=authBagSlots(p))return false;
  p.bag[slug]=(Number(p.bag[slug])||0)+count;
  return true;
}
/**
 * Move stack da Loot Pouch → backpack (autoritativo).
 * Necessário porque lootPouch é protected no PUT comum — mover só no
 * cliente duplicava o item (bag no save + pouch antiga no servidor).
 */
function moveLootPouchToBag(p,slug,qty){
  if(!p||!slug)return false;
  p.lootPouch=p.lootPouch||{};
  const have=Math.max(0,Math.floor(Number(p.lootPouch[slug])||0));
  if(have<=0)return false;
  const count=qty==null?have:Math.max(1,Math.min(have,Math.floor(Number(qty)||have)));
  p.lootPouch[slug]-=count;
  if(p.lootPouch[slug]<=0)delete p.lootPouch[slug];
  if(!authAddItemToBag(p,slug,count)){
    p.lootPouch[slug]=(Number(p.lootPouch[slug])||0)+count;
    return false;
  }
  /* Mesmo resync: aproveita para curar contagens fantasmas deixadas por
   * movimentos anteriores (bag[slug] sempre igual ao nº de instâncias). */
  authSyncBagCountsFromInstances(p);
  return true;
}
/* MOVE backpack → Loot Pouch (autoritativo, espelho do moveLootPouchToBag).
 * Itens com instância (imbSlots etc.): remove 1 instância da bag (tierado
 * fica na bag) e soma na pouch. Stacks normais: move qty (padrão tudo). */
function moveBagToPouchAuth(p,slug,qty,instId){
  if(!p||!slug)return false;
  p.bag=p.bag||{};p.lootPouch=p.lootPouch||{};
  if(authItemNeedsBagInstance(slug)||instId){
    const arr=p.itemInstances||[];
    const idx=arr.findIndex((inst)=>inst&&inst.loc==="bag"&&String(inst.slug)===String(slug)&&
      (!instId||String(inst.id)===String(instId)));
    if(idx<0){
      if(authItemNeedsBagInstance(slug))return false;
    }else{
      const inst=arr[idx];
      if(Number(inst.tier)>0)return false;
      p.itemInstances=arr.filter((_,i)=>i!==idx);
      /* bag[slug] espelha o nº de instâncias do slug (mesmo invariante do
       * syncBagCountsFromInstances do cliente): sem o resync, o count ficava
       * para trás — fantasma invisível na bag e o item parecia "sumir". */
      authSyncBagCountsFromInstances(p);
      p.lootPouch[slug]=(Number(p.lootPouch[slug])||0)+1;
      return true;
    }
  }
  const have=Math.max(0,Math.floor(Number(p.bag[slug])||0));
  if(have<=0)return false;
  const count=qty==null?have:Math.max(1,Math.min(have,Math.floor(Number(qty)||have)));
  p.bag[slug]-=count;
  if(p.bag[slug]<=0)delete p.bag[slug];
  p.lootPouch[slug]=(Number(p.lootPouch[slug])||0)+count;
  return true;
}
/** Liga/desliga Auto Supply Stash por item na autoridade. */
function setAuthAutoSupplyStash(p,slug,on){
  if(!p||!slug||!isSupplyStashableItem(slug))return false;
  ensureSupplyStash(p);
  if(on)p.config.autoSupplyStash[slug]=true;
  else delete p.config.autoSupplyStash[slug];
  return true;
}
/* Loot Pouch sem limite de slots: gatilho do autoseller = QUANTIDADE total
 * de itens (soma das contagens), mesma regra do cliente. */
function lootPouchFillPct(p){
  let n=0;for(const slug of Object.keys(p.lootPouch||{}))n+=Math.max(0,Math.floor(Number(p.lootPouch[slug])||0));
  return n;
}
/* Autoseller da Loot Pouch: automático por TEMPO — 5 min VIP, 15 min FREE.
 * O timestamp fica no save do personagem, então o cooldown sobrevive a
 * reload do servidor/reconexão. */
function tryAuthAutoSell(auth,item,now){
  const p=item&&item.p;if(!p||!p.config||!p.config.pouchAutoSell)return;
  const cd=accountIsVip(p)?5*60*1000:15*60*1000;
  if((Number(p._pouchAutoSellAt)||0)+cd>(now||Date.now()))return;
  if(!lootPouchFillPct(p))return;
  const gold=sellAuthAllPouch(p);
  // _pouchDirty: o tick do db faz flush do delta da pouch pro shared sem
  // esperar o terminal — itens autosold não podem "reaparecer" nem ser
  // revendidos por outra sessão da conta antes do fim da caçada.
  if(gold>0){p._pouchAutoSellAt=now||Date.now();p._pouchDirty=1;
    auth.events.push({t:"sell",gold,msg:"Autoseller",targetId:String(item.id),ts:now});}
}
function blessingPrice(level){level=Math.max(1,Math.floor(Number(level)||1));return level*(level<=120?500:level<400?700:1000);}
function recordAuthSessionDeath(auth,item){
  if(!auth||!auth.stats||!item)return;
  const p=item.p||{};
  const id=String(item.id!=null?item.id:(p.id!=null?p.id:"player"));
  auth.stats.deaths=(Number(auth.stats.deaths)||0)+1;
  if(!auth.stats.deathTrack||typeof auth.stats.deathTrack!=="object")
    auth.stats.deathTrack={startedAt:Number(auth.clock)||Date.now(),byPlayer:{}};
  if(!auth.stats.deathTrack.byPlayer||typeof auth.stats.deathTrack.byPlayer!=="object")
    auth.stats.deathTrack.byPlayer={};
  const row=auth.stats.deathTrack.byPlayer[id]||(auth.stats.deathTrack.byPlayer[id]={
    id,name:p.name||"Player",voc:p.voc||"none",deaths:0,blessGold:0});
  row.deaths=(Number(row.deaths)||0)+1;
  if(p.name)row.name=p.name;
  if(p.voc)row.voc=p.voc;
}
function recordAuthSessionBless(auth,byPlayer){
  if(!auth||!auth.stats||!byPlayer)return 0;
  if(!auth.stats.deathTrack||typeof auth.stats.deathTrack!=="object")
    auth.stats.deathTrack={startedAt:Number(auth.clock)||Date.now(),byPlayer:{}};
  if(!auth.stats.deathTrack.byPlayer||typeof auth.stats.deathTrack.byPlayer!=="object")
    auth.stats.deathTrack.byPlayer={};
  let total=0;
  for(const key of Object.keys(byPlayer)){
    const amount=Math.max(0,Math.round(Number(byPlayer[key])||0));
    if(!amount)continue;
    const id=String(key);
    const ent=(auth.players||[]).find((e)=>String(e&&e.id)===id);
    const p=(ent&&ent.p)||{};
    const row=auth.stats.deathTrack.byPlayer[id]||(auth.stats.deathTrack.byPlayer[id]={
      id,name:p.name||"Player",voc:p.voc||"none",deaths:0,blessGold:0});
    row.blessGold=(Number(row.blessGold)||0)+amount;
    if(p.name)row.name=p.name;
    if(p.voc)row.voc=p.voc;
    total+=amount;
  }
  if(total)auth.stats.blessCost=(Number(auth.stats.blessCost)||0)+total;
  return total;
}
function seedFor(id){return parseInt(crypto.createHash("sha256").update(String(id)).digest("hex").slice(0,8),16)||1;}
function random(auth){let x=Number(auth.rngState)||1;x^=x<<13;x^=x>>>17;x^=x<<5;auth.rngState=x>>>0;return auth.rngState/4294967296;}
function roll(auth,min,max){return Math.floor(min+random(auth)*(max-min+1));}
function monsterDef(slug){return MONSTERS[String(slug)]||null;}
function weaponAttack(p){const e=p.equip&&p.equip.weapon,it=e&&ITEMS[e.item],a=p.equip&&p.equip.ammo,ammo=a&&ITEMS[a.item];
  const ranged=it&&(it.type==="distance"||it.t==="distance");
  const base=Number(it&&(it.attack!==undefined?it.attack:it.atk))||0,shot=ranged&&ammo?Number(ammo.attack||ammo.atk)||0:0;
  return Math.max(7,base+shot||7);}
function gearSpeedBonus(p){
  let speed=0;for(const slot of Object.keys(p&&p.equip||{})){
    const it=ITEMS[p.equip[slot]&&p.equip[slot].item];speed+=Number(it&&(it.spd||it.speed))||0;}
  return speed;}
/* Intervalo de auto-ataque: mesma base do cliente (combat.js attackInterval).
 * Arma pode declarar attackSpeed (ms); senão 1200. Haste/equip abaixam até 800. */
function playerAttackInterval(p,now){
  const it=ITEMS[p&&p.equip&&p.equip.weapon&&p.equip.weapon.item];
  let base=Math.max(800,Number(it&&it.attackSpeed)||1200);
  if(hasteActive(p,now))base*=0.8;
  base-=Math.min(400,gearSpeedBonus(p)*4);
  return Math.max(800,Math.floor(base));}
function swingVisualTs(stepTs,dt,acc,interval,swing){
  const overshoot=Math.max(0,Number(acc)||0)-Math.max(1,Number(interval)||1200);
  return (Number(stepTs)||0)-Math.min(Math.max(1,Number(dt)||1000),Math.max(0,overshoot))+swing*30;}
function equippedQuiver(p){
  const e=p&&p.equip&&p.equip.shield,it=e&&ITEMS[e.item];
  if(it&&(it.type==="quiver"||it.t==="quiver"||it.s==="quiver"))return e;
  if(e&&QUIVERS[e.item])return e;
  return null;}
function ammoKindOf(it){
  if(!it)return "arrow";
  const explicit=it.ammoKind||it.tipo||it.ammoType||it.ammotype;
  if(explicit){const k=String(explicit).toLowerCase();if(k==="bolt")return "bolt";if(k==="arrow")return "arrow";}
  return /bolt/i.test(String(it.n||it.name||it.sprite||""))?"bolt":"arrow";}
/* Canary items.xml ammotype: bow=arrow, crossbow=bolt. Arremesso (spear/star)
 * não tem ammotype — a arma É a munição e não usa quiver. */
function weaponAmmoKind(wp,slug){
  if(!wp)return null;
  const explicit=wp.ammoKind||wp.ammoType||wp.ammotype;
  if(explicit){const k=String(explicit).toLowerCase();return k==="bolt"?"bolt":k==="arrow"?"arrow":null;}
  const id=String(slug||"");
  // Bows especiais sem a palavra 'bow' no slug
  if(/soulbleeder|thorn-spitter|crypt-spine/.test(id))return "arrow";
  // Crossbows/bestas e armas de bolt sem a palavra 'crossbow' no slug
  if(/soulpiercer|crossbow|arbalest|bolter|ironworker|devileye/.test(id))return "bolt";
  if(/bow/.test(id)&&!/crossbow/.test(id))return "arrow";
  return null;}
function ammoCompatibleWithWeapon(ammoIt,weaponSlug){
  if(!ammoIt||!weaponSlug)return false;
  const need=weaponAmmoKind(ITEMS[weaponSlug],weaponSlug);
  if(!need)return false;
  return ammoKindOf(ammoIt)===need;}
function consumeDistanceAmmo(auth,p){
  const weapon=p&&p.equip&&p.equip.weapon,wp=weapon&&ITEMS[weapon.item];
  if(!wp||(wp.type!=="distance"&&wp.t!=="distance"))return {ok:true,ranged:false};
  const need=weaponAmmoKind(wp,weapon.item);
  if(wp.inf||!need)return {ok:true,ranged:true,infinite:true,throwing:!need};
  if(!equippedQuiver(p))return {ok:false,ranged:true};
  const ammo=p.equip&&p.equip.ammo,it=ammo&&ITEMS[ammo.item];
  if(!it||(it.s!=="ammo"&&it.type!=="ammo"&&it.slot!=="ammo"))return {ok:false,ranged:true};
  if(!ammoCompatibleWithWeapon(it,weapon.item))return {ok:false,ranged:true};
  const needLvl=Number(it.lvl!==undefined?it.lvl:it.level)||0;
  if(needLvl>(Number(p.level)||1))return {ok:false,ranged:true};
  const slug=ammo.item,cost=supplyPriceOf(slug);
  if(cost>0){
    if((Number(p.gold)||0)<cost){p._autoHuntSupplyFailure={slug,cost,at:Number(auth&&auth.clock)||Date.now()};return {ok:false,ranged:true};}
    p.gold=Math.max(0,(Number(p.gold)||0)-cost);
  }
  if(p._autoHuntSupplyFailure&&p._autoHuntSupplyFailure.slug===slug)delete p._autoHuntSupplyFailure;
  recordSupplyUse(auth,slug,cost);
  return {ok:true,ranged:true,ammo:it,slug};}
function ammoMatrixTargets(auth,matrix,center,living){
  if(!Array.isArray(matrix)||!matrix.length||!center)return [];
  const origin=entityGridCell(center,auth);let or=Math.floor(matrix.length/2),oc=Math.floor((matrix[0]||[]).length/2);
  for(let r=0;r<matrix.length;r++)for(let c=0;c<(matrix[r]||[]).length;c++)if(Number(matrix[r][c])===3){or=r;oc=c;}
  const hit=new Set();
  for(let r=0;r<matrix.length;r++)for(let c=0;c<(matrix[r]||[]).length;c++){
    if(!matrix[r][c])continue;hit.add((origin.cx+(c-oc))+":"+(origin.cy+(r-or)));}
  return (living||[]).filter((m)=>{if(!m||!(m.hp>0))return false;const g=entityGridCell(m,auth);return hit.has(g.cx+":"+g.cy);});}
function ammoMatrixCells(auth,matrix,center){
  if(!Array.isArray(matrix)||!matrix.length||!center)return [];
  const origin=entityGridCell(center,auth);let or=Math.floor(matrix.length/2),oc=Math.floor((matrix[0]||[]).length/2);
  for(let r=0;r<matrix.length;r++)for(let c=0;c<(matrix[r]||[]).length;c++)if(Number(matrix[r][c])===3){or=r;oc=c;}
  const w=Number(auth&&auth.gridW)||30,h=Number(auth&&auth.gridH)||30,cells=[],seen=new Set();
  for(let r=0;r<matrix.length;r++)for(let c=0;c<(matrix[r]||[]).length;c++){
    if(!matrix[r][c])continue;
    const cx=origin.cx+(c-oc),cy=origin.cy+(r-or),key=cx+":"+cy;
    if(cx<0||cy<0||cx>=w||cy>=h||seen.has(key))continue;
    seen.add(key);cells.push({cx,cy});
  }
  return cells;
}
function quiverPerfectShot(p,sqm){
  const q=equippedQuiver(p),it=q&&ITEMS[q.item];
  if(!it||!(Number(it.shotDmg)>0))return 0;
  return Number(sqm)===Number(it.shotRange)?Number(it.shotDmg):0;}
function wandPerfectShot(p,sqm){
  const it=ITEMS[p&&p.equip&&p.equip.weapon&&p.equip.weapon.item];
  if(!it||!(Number(it.shotDmg)>0))return 0;
  return Number(sqm)===Number(it.shotRange)?Number(it.shotDmg):0;}
function weaponPerfectShot(p,sqm,profile){
  if(profile&&profile.type==="distance")return quiverPerfectShot(p,sqm);
  if(profile&&profile.type==="magic")return wandPerfectShot(p,sqm);
  return quiverPerfectShot(p,sqm)||wandPerfectShot(p,sqm);}
function distanceHitChance(auth,p,ammoIt,sqm,weaponIt){
  if(ammoIt&&(ammoIt.noMiss||Number(ammoIt.hit)>=100))return true;
  const maxHit=ammoIt?Math.max(1,Number(ammoIt.hit)||90):Math.max(1,Number(weaponIt&&weaponIt.hit)||75);
  const skill=Math.max(0,stanceSkill(p,"dist"));
  const d=Math.max(1,Math.round(Number(sqm)||1));
  const m=Math.min.bind(Math);
  let chance=maxHit;
  if(maxHit>=100){
    switch(d){case 1:case 5:chance=m(skill,73)*1.35+1;break;case 2:chance=m(skill,30)*3.20+4;break;
      case 3:chance=m(skill,48)*2.05+2;break;case 4:chance=m(skill,65)*1.50+2;break;
      case 6:chance=m(skill,87)*1.20-4;break;case 7:chance=m(skill,90)*1.10+1;break;default:chance=maxHit;}
  }else if(maxHit<=75){
    switch(d){case 1:case 5:chance=m(skill,74)+1;break;case 2:chance=m(skill,28)*2.40+8;break;
      case 3:chance=m(skill,45)*1.55+6;break;case 4:chance=m(skill,58)*1.25+3;break;
      case 6:chance=m(skill,90)*0.80+3;break;case 7:chance=m(skill,104)*0.70+2;break;default:chance=maxHit;}
  }else{
    switch(d){case 1:case 5:chance=m(skill,74)*1.20+1;break;case 2:chance=m(skill,28)*3.20;break;
      case 3:chance=m(skill,45)*2;break;case 4:chance=m(skill,58)*1.55;break;
      case 6:case 7:chance=m(skill,90);break;default:chance=90;}
  }
  return (random(auth)*100)<Math.max(1,Math.min(100,chance));}
const HASTEDATA={
  "utamo-tempo-san":{cd:4000,dur:10000,lvl:55,mana:400,maxa:1.8,maxb:72,mina:1.8,minb:72,nome:"Swift Foot"},
  "utani-gran-hur":{cd:2000,dur:22000,lvl:20,mana:100,maxa:1.7,maxb:40,mina:1.7,minb:40,nome:"Strong Haste"},
  "utani-hur":{cd:2000,dur:30000,lvl:14,mana:60,maxa:1.3,maxb:40,mina:1.3,minb:40,nome:"Haste"},
  "utani-tempo-hur":{cd:2000,dur:5000,lvl:25,mana:100,maxa:1.9,maxb:40,mina:1.9,minb:40,nome:"Charge"},
};
const BUFFS={
  "utura-tio":{id:"virtue-sustain",nome:"Virtue of Sustain",grupo:"virtue",voc:"monk",dur:3600000},
  "utito-virtu":{id:"virtue-justice",nome:"Virtue of Justice",grupo:"virtue",voc:"monk",dur:3600000},
  "utori-virtu":{id:"virtue-harmony",nome:"Virtue of Harmony",grupo:"virtue",voc:"monk",dur:3600000},
  "exana-amp-res":{id:"divine-dazzle",nome:"Divine Dazzle",grupo:"support",voc:"paladin",dur:16000,mobMissChance:0.35},
};
const CHARMS={
  wound:{tipo:"ofensivo",elemento:"physical",percent:5,chance:5,custo:240},
  enflame:{tipo:"ofensivo",elemento:"fire",percent:5,chance:5,custo:400},
  poison:{tipo:"ofensivo",elemento:"earth",percent:5,chance:5,custo:240},
  freeze:{tipo:"ofensivo",elemento:"ice",percent:5,chance:5,custo:320},
  zap:{tipo:"ofensivo",elemento:"energy",percent:5,chance:5,custo:320},
  curse:{tipo:"ofensivo",elemento:"death",percent:5,chance:5,custo:360},
  cripple:{tipo:"ofensivo",chance:6,custo:100},
  parry:{tipo:"defesa",chance:5,custo:400},
  dodge:{tipo:"defesa",chance:5,custo:240},
  adrenaline:{tipo:"defesa",chance:6,custo:100},
  numb:{tipo:"defesa",chance:6,custo:100},
  cleanse:{tipo:"defesa",chance:6,custo:100},
  bless:{tipo:"passivo",percent:10,custo:100},
  scavenge:{tipo:"passivo",chance:60,custo:100},
  gut:{tipo:"passivo",percent:20,custo:100},
  lowblow:{tipo:"passivo",chance:4,custo:800},
  divine:{tipo:"ofensivo",elemento:"holy",percent:5,chance:5,custo:600},
  vampiric:{tipo:"passivo",chance:1.6,custo:100},
  voidcall:{tipo:"passivo",chance:0.8,custo:100},
  savage:{tipo:"passivo",chance:20,custo:800},
  fatal:{tipo:"passivo",chance:30,custo:100},
  voidinversion:{tipo:"passivo",chance:20,custo:100},
  carnage:{tipo:"ofensivo",percent:15,chance:10,custo:600},
  overpower:{tipo:"ofensivo",elemento:"physical",percent:5,chance:5,custo:600},
  overflux:{tipo:"ofensivo",elemento:"physical",percent:2.5,chance:5,custo:600},
};
/* Tiers oficiais (WU 2024): custo do estágio e efeito por estágio.
 * p.charms[id] guarda o tier (1-3); `true` legado = 1. */
const CHARM_TIERS={
  wound:{cost:[240,360,1200],chance:[5,10,11]},
  enflame:{cost:[400,600,2000],chance:[5,10,11]},
  poison:{cost:[240,360,1200],chance:[5,10,11]},
  freeze:{cost:[320,480,1600],chance:[5,10,11]},
  zap:{cost:[320,480,1600],chance:[5,10,11]},
  curse:{cost:[360,540,1800],chance:[5,10,11]},
  cripple:{cost:[100,150,225],chance:[6,9,12]},
  parry:{cost:[400,600,2000],chance:[5,10,11]},
  dodge:{cost:[240,360,1200],chance:[5,10,11]},
  adrenaline:{cost:[100,150,225],chance:[6,9,12]},
  numb:{cost:[100,150,225],chance:[6,9,12]},
  cleanse:{cost:[100,150,225],chance:[6,9,12]},
  bless:{cost:[100,150,225],percent:[6,9,12]},
  scavenge:{cost:[100,150,225],chance:[60,90,120]},
  gut:{cost:[100,150,225],percent:[6,9,12]},
  lowblow:{cost:[800,1200,4000],chance:[4,8,9]},
  divine:{cost:[600,900,3000],chance:[5,10,11]},
  vampiric:{cost:[100,150,225],chance:[1.6,2.4,3.2]},
  voidcall:{cost:[100,150,225],chance:[0.8,1.2,1.6]},
  savage:{cost:[800,1200,4000],chance:[20,40,44]},
  fatal:{cost:[100,150,225],chance:[30,45,60]},
  voidinversion:{cost:[100,150,225],chance:[20,30,40]},
  carnage:{cost:[600,900,3000],chance:[10,20,22]},
  overpower:{cost:[600,900,3000],chance:[5,10,11]},
  overflux:{cost:[600,900,3000],chance:[5,10,11]},
};
function charmTierOf(p,id){
  const v=p&&p.charms?p.charms[id]:0;if(!v)return 0;
  const n=Math.floor(Number(v));return Math.min(3,Math.max(1,Number.isFinite(n)?n:1));
}
function charmFx(id,key,tier){
  const c=CHARMS[id];if(!c)return 0;
  const arr=(CHARM_TIERS[id]||{})[key];
  if(Array.isArray(arr))return arr[Math.min(3,Math.max(1,tier||1))-1];
  return Number(c[key])||0;
}
const IMB_SKILL_FX={
  Strike:{crit:[0,15,25,50],critChance:[0,10,10,10]},
  Chop:{axe:[0,1,2,4]},Slash:{sword:[0,1,2,4]},Bash:{club:[0,1,2,4]},
  Precision:{dist:[0,1,2,4]},Punch:{fist:[0,1,2,4]},Epiphany:{magic:[0,1,2,4]},
  Swiftness:{speed:[0,10,15,30]},
};
const CURE_ORDEM=["cursed","fire","energy","bleed","poison","freezing"];
/* Augments multi-magia da wheel (Winter Update 2026) — espelha wheeldata.js */
const WHEEL_FOCUS_SPELLS=["exevo-gran-mas-flam","exevo-gran-mas-vis"];           // Hell's Core + Rage of the Skies
const WHEEL_SPECIAL_SPELLS=["exori-amp-vis","exori-gran-vis","exori-gran-flam"]; // Lightning + Strong Energy/Flame Strike
const WHEEL_FORKED_SPELLS=["exevo-fur-frigo","exevo-fur-tera"];                  // Forked Glacier + Forked Thorns
const SERVER_BESTIARY_RATE=2;
const BOSS_CATS={bane:{kills:30,pts:5},archfoe:{kills:10,pts:15},nemesis:{kills:5,pts:50}};
function hasteActive(p,now){
  now=Number(now)||Date.now();if(!p||!p.buffs)return null;
  let best=null,bestDelta=-1;
  for(const id of Object.keys(HASTEDATA)){
    if(!(Number(p.buffs[id])>now)&&!(Number(p.buffs.haste)>now&&id==="utani-hur"))continue;
    const d=hasteDelta(p,id);if(d>bestDelta){bestDelta=d;best=id;}
  }
  if(!best&&Number(p.buffs.haste)>now)best="utani-hur";
  return best;
}
function hasteDelta(p,id){
  const h=HASTEDATA[id];if(!h)return 0;
  const base=200,dif=base-40;
  const lo=h.mina*dif+h.minb,hi=h.maxa*dif+h.maxb;
  return Math.round((lo+hi)/2-base);
}
function swiftFootMul(p,now){
  now=Number(now)||Date.now();
  return (p&&p.buffs&&Number(p.buffs["utamo-tempo-san"])>now)?0.7:1;
}
const STANCES={
  "utito-tempo":{voc:"knight",grupo:"knight",meleePct:25,noBlock:1,dmgReceived:1.15},
  "utamo-tempo":{voc:"knight",grupo:"knight",shieldPct:30,dmgDealt:0.85,dmgReceived:0.85},
  "utori-con":{voc:"paladin",grupo:"paladin",distPct:32,healMul:0.75},
  "utori-hur":{voc:"paladin",grupo:"paladin",defianceML:6,dodgeRanged:0.12},
  "uteta-flam":{voc:"sorcerer",grupo:"sorcelem",elemento:"fire",elemPct:4,convert:"fire"},
  "uteta-vis":{voc:"sorcerer",grupo:"sorcelem",elemento:"energy",elemCrit:4,convert:"energy"},
  "uteta-mort":{voc:"sorcerer",grupo:"sorcelem",elemento:"death",elemCritDmg:30,convert:"death"},
  "exori-kor-tempo":{voc:"sorcerer",grupo:"sorcrip",sapStr:0.10},
  "exori-moe-tempo":{voc:"sorcerer",grupo:"sorcrip",expose:8},
  "utura-sio":{voc:"druid",grupo:"druid",healSelf:0.10},
  "utito-dru":{voc:"druid",grupo:"druid",iceEarthML:10},
};
const MANTRA_SLOTS=["helmet","amulet","armor","legs","boots","ring","extra"];
const MANTRA_ELEMENTOS=["fire","ice","energy","earth"];
const MONK_BUILDERS=["exori-infir-pug","exori-pug","exori-infir-amp-pug","exori-amp-pug","exori-mas-pug","exori-med-pug","exori-gran-mas-pug","exori-gran-pug","exori-mas-amp-pug"];
const MONK_SPENDERS=["exori-infir-nia","exori-nia","exori-mas-nia","exori-gran-nia","exori-gran-mas-nia"];
const MONK_FX_CORES={
  "claw-white":{earth:"claw-green",fire:"claw-pink"},
  "whirlwind-white":{earth:"whirlwind-green",fire:"whirlwind-pink"},
  "pulse-white":{earth:"pulse-green",fire:"pulse-pink"},
  "outburst-white":{earth:"outburst-green",fire:"outburst-pink"},
  "blow-white":{earth:"blow-green",ice:"blow-blue",fire:"blow-pink"},
};
function stanceTotals(p){
  const t={meleePct:0,distPct:0,shieldPct:0,dmgDealt:1,dmgReceived:1,healMul:1,healSelf:0,
    noBlock:false,dodgeRanged:0,defianceML:0,elemPct:{},elemCrit:{},elemCritDmg:{},convert:null,
    sapStr:0,expose:0,iceEarthML:0};
  if(!p||!p.stances)return t;
  for(const id of Object.keys(p.stances)){
    if(!p.stances[id])continue;const st=STANCES[id];if(!st)continue;
    if(st.meleePct)t.meleePct+=st.meleePct;if(st.distPct)t.distPct+=st.distPct;
    if(st.shieldPct)t.shieldPct+=st.shieldPct;if(st.dmgDealt)t.dmgDealt*=st.dmgDealt;
    if(st.dmgReceived)t.dmgReceived*=st.dmgReceived;if(st.healMul)t.healMul*=st.healMul;
    if(st.healSelf)t.healSelf+=st.healSelf;if(st.noBlock)t.noBlock=true;
    if(st.dodgeRanged)t.dodgeRanged=Math.max(t.dodgeRanged,st.dodgeRanged);
    if(st.defianceML)t.defianceML=Math.max(t.defianceML,st.defianceML);
    if(st.elemPct)t.elemPct[st.elemento]=(t.elemPct[st.elemento]||0)+st.elemPct;
    if(st.elemCrit)t.elemCrit[st.elemento]=(t.elemCrit[st.elemento]||0)+st.elemCrit;
    if(st.elemCritDmg)t.elemCritDmg[st.elemento]=(t.elemCritDmg[st.elemento]||0)+st.elemCritDmg;
    if(st.convert)t.convert=st.convert;if(st.sapStr)t.sapStr=Math.max(t.sapStr,st.sapStr);
    if(st.expose)t.expose=Math.max(t.expose,st.expose);
    if(st.iceEarthML)t.iceEarthML=Math.max(t.iceEarthML,st.iceEarthML);
  }
  return t;
}
function sanitizeStances(raw,p){
  const out={},used=new Set();
  if(!raw||typeof raw!=="object")return out;
  for(const id of Object.keys(STANCES)){
    if(!raw[id])continue;const st=STANCES[id];
    if(p&&st.voc!==p.voc)continue;if(used.has(st.grupo))continue;
    used.add(st.grupo);out[id]=true;
  }
  return out;
}
function stanceConvert(p,elemento){const t=stanceTotals(p);return t&&t.convert?t.convert:elemento;}
function sorcererElementalStance(p){
  if(!p||p.voc!=="sorcerer"||!p.stances)return null;
  for(const id of ["uteta-flam","uteta-vis","uteta-mort"])if(p.stances[id])return STANCES[id]||null;
  return null;
}
function spellLooksLikeFire(s,originalElement,baseFx){
  const words=String((s&&s.words)||"").toLowerCase(),name=String((s&&s.name)||"").toLowerCase();
  return originalElement==="fire"||baseFx==="fire-area"||baseFx==="fire-attack"||
    baseFx==="hit-by-fire"||baseFx==="fire-effect"||baseFx==="fireball-effect"||baseFx==="flame-effect"||
    words.indexOf("flam")>=0||name.indexOf("fire")>=0||name.indexOf("flame")>=0||name.indexOf("hell")>=0;
}
function spellLooksLikeDeathEcho(s,baseFx){
  const words=String((s&&s.words)||"").toLowerCase(),name=String((s&&s.name)||"").toLowerCase();
  return baseFx==="death-echo-effect"||baseFx==="death-echo"||words==="exevo mort ora"||name.indexOf("death echo")>=0;
}
function stanceDamageFx(p,s,originalElement,effectiveElement,baseFx){
  const st=sorcererElementalStance(p);if(!st)return baseFx;
  const converted=effectiveElement!==originalElement;
  const fireLike=spellLooksLikeFire(s,originalElement,baseFx),deathEcho=spellLooksLikeDeathEcho(s,baseFx);
  if(deathEcho){
    if(st.elemento==="fire")return "death-echo-effect-orange";
    if(st.elemento==="energy")return "death-echo-effect-purple";
    return baseFx||"death-echo-effect";
  }
  if(fireLike){
    if(st.elemento==="death")return "fire-effect-black";
    if(st.elemento==="energy")return "fire-effect-purple";
    if(st.elemento==="fire")return baseFx||"fire-effect";
  }
  if(!converted)return baseFx;
  if(st.elemento==="death")return "fire-effect-black";
  if(st.elemento==="energy")return "purple-electricity-effect";
  if(st.elemento==="fire")return "fire-effect";
  return baseFx;
}
function stanceApplyDebuffs(p,mob,now){
  const t=stanceTotals(p);if(!t||!mob)return;now=Number(now)||0;
  if(t.sapStr)mob.sapStrUntil=now+10000;
  if(t.expose)mob.exposeUntil=now+10000;
}
function stanceMLBonus(p,s,ml){
  const t=stanceTotals(p);if(!t)return ml;
  if(t.defianceML&&p.voc==="paladin"&&s&&(s.type==="heal"||s.element==="holy"))
    ml+=Math.floor(stanceSkill(p,"dist")*t.defianceML/100);
  if(t.iceEarthML&&s&&(s.element==="ice"||s.element==="earth"))ml+=Math.floor(ml*t.iceEarthML/100);
  return ml;
}
function gearSkillBonus(p,which){
  let n=0;
  for(const slot of Object.keys(p&&p.equip||{})){
    const it=ITEMS[p.equip[slot]&&p.equip[slot].item];if(!it)continue;
    if(which==="mag"){n+=Number(it.mag||it.ml)||0;continue;}
    n+=Number(it[which])||0;
    if(which==="sword"||which==="axe"||which==="club"||which==="fist")n+=Number(it.melee)||0;
  }
  const imb=imbCombatTotals(p);
  if(which==="mag")n+=Number(imb.magic)||0;
  else n+=Number(imb[which])||0;
  n+=wheelSkillBonus(p,which);
  n+=loyaltySkillBonus(p)|0;
  return n;
}
function stanceSkill(p,which){
  let v=(Number(p&&p.skills&&p.skills[which])||10)+gearSkillBonus(p,which);
  const t=stanceTotals(p);
  if(t.meleePct&&["sword","axe","club","fist"].includes(which))v=Math.floor(v*(1+t.meleePct/100));
  if(t.distPct&&which==="dist")v=Math.floor(v*(1+t.distPct/100));
  if(t.shieldPct&&which==="shield")v=Math.floor(v*(1+t.shieldPct/100));
  return v;
}
function stanceHealAmount(p,amount){
  const t=stanceTotals(p);amount=Math.max(1,Math.floor(Number(amount)||0));
  if(t.healMul!==1)amount=Math.max(1,Math.floor(amount*t.healMul));
  if(t.healSelf)amount=Math.max(1,Math.floor(amount*(1+t.healSelf)));
  return amount;
}
function stanceCritExtra(auth,p,element){
  const t=stanceTotals(p),ch=t.elemCrit[element]||0,dg=t.elemCritDmg[element]||0;
  if(ch&&random(auth)<ch/100)return 50;
  if(dg&&random(auth)<0.10)return dg;
  return 0;
}
function mantraTotal(p){
  let total=0;if(!p||!p.equip)return 0;
  for(const slot of MANTRA_SLOTS){const e=p.equip[slot],it=e&&ITEMS[e.item];if(it)total+=Number(it.mantra)||0;}
  return total;
}
function monkSereno(p){return !!(p&&p.voc==="monk"&&p.forceSerene!==false);}
function mantraAbsorve(p,dano,elemento){
  if(!p||p.voc!=="monk")return dano;
  if(MANTRA_ELEMENTOS.indexOf(elemento)===-1)return dano;
  let m=mantraTotal(p);if(m<=0)return dano;
  if(monkSereno(p))m*=2;
  return Math.max(0,dano-m);
}
function elementalBond(p){
  if(!p||p.voc!=="monk")return null;
  const w=p.equip&&p.equip.weapon,it=w&&ITEMS[w.item];
  return (it&&it.bond)||null;
}
function monkSpellElement(p,s,padrao){
  const base=padrao||(s&&s.element)||"physical";
  if(!p||p.voc!=="monk"||(s&&s.type==="heal"))return base;
  return elementalBond(p)||base;
}
function monkFx(p,fx){
  if(!fx||!p||p.voc!=="monk")return fx;
  const tabela=MONK_FX_CORES[fx];if(!tabela)return fx;
  const bond=elementalBond(p);return (bond&&tabela[bond])||fx;
}
function mantraAtaqueBonus(p){
  if(!p||p.voc!=="monk")return 0;
  const estagio=Math.max(0,Math.min(3,Number(p.monkShrines)||0));if(!estagio)return 0;
  const bonus=mantraTotal(p)*estagio;return monkSereno(p)?bonus:Math.floor(bonus/2);
}
function monkSpellKind(id){
  if(MONK_BUILDERS.indexOf(id)!==-1)return "builder";
  if(MONK_SPENDERS.indexOf(id)!==-1)return "spender";
  const md=MONKSPELLDATA[id];
  if(md&&md.monk==="builder")return "builder";
  if(md&&md.monk==="spender")return "spender";
  return null;
}
function harmonyAtual(p){return Math.max(0,Math.min(5,Number(p&&p.harmony)||0));}
function harmonyBonus(p){const h=harmonyAtual(p);return h?1+(8*Math.pow(2,h-1))/100:1;}
function ganhaHarmony(p){if(!p||p.voc!=="monk")return;p.harmony=Math.min(5,harmonyAtual(p)+1);}
function gastaHarmony(p){
  if(!p||p.voc!=="monk")return 0;const tinha=harmonyAtual(p);p.harmony=0;
  if(tinha>0&&p.buffs&&p.buffs["utori-virtu"])p.harmony=1;return tinha;
}
function attackSkillName(p){
  const e=p&&p.equip&&p.equip.weapon,it=e&&ITEMS[e.item],type=itemTypeOf(it);
  if(type==="distance")return "dist";
  if(type==="magic"||type==="wand"||type==="rod")return "magic";
  if(["sword","axe","club"].includes(type))return type;
  return "fist";
}
function playerSkill(p){const which=attackSkillName(p);return which==="magic"?0:stanceSkill(p,which);}
function skillFactorOf(p,which){
  const voc=SKILL_MUL[p&&p.voc]||SKILL_MUL.none;
  if(which==="shield")return voc.shield;if(which==="dist")return voc.dist;if(which==="fist")return voc.fist;return voc.melee;
}
function skillBaseOf(which){if(which==="shield")return 100;if(which==="dist")return 30;return 50;}
function skillTriesNeeded(p,which){
  const lvl=Math.max(10,Number(p&&p.skills&&p.skills[which])||10);
  return Math.max(1,Math.floor(skillBaseOf(which)*Math.pow(skillFactorOf(p,which),lvl-10)));
}
function mlTriesNeeded(p){
  const ml=Math.max(0,Number(p&&p.ml)||0),factor=(VOC[p&&p.voc]||VOC.none).magic||3;
  return Math.max(1,Math.floor(1600*Math.pow(factor,ml)));
}
/* Canary Vocation::getReqSkillTries + stages do idle (rate multiplica tries). */
function addSkillTries(p,which,tries,keepFraction){
  if(!p||!which||which==="magic")return false;
  p.skills=p.skills||{};p.skillTries=p.skillTries||{};
  p.skills[which]=Math.max(10,Number(p.skills[which])||10);
  const rate=serverSkillRate(p.skills[which])*(1+guildBonusLevel(p,"skill")*0.01)
    *(guildTempBonusOn(p,"skill")?1.25:1)
    *(Number(p.skillBoostUntil)>Date.now()?1.5:1);
  const amount=Math.max(0,(Number(tries)||0)*rate);
  p.skillTries[which]=(Number(p.skillTries[which])||0)+(keepFraction?amount:Math.floor(amount));
  let up=false,need=skillTriesNeeded(p,which);
  while(p.skillTries[which]>=need){p.skillTries[which]-=need;p.skills[which]++;up=true;need=skillTriesNeeded(p,which);}
  return up;
}
/* Canary Vocation::getReqMana: 1600 * manamultiplier^ml. Potions não entram. */
function addManaSpent(p,mana,auth){
  if(!p)return false;
  const gained=Math.max(0,Math.floor((Number(mana)||0)*instanceSkillMul(auth)));
  const rate=serverMagicRate(Number(p.ml)||0)*(1+guildBonusLevel(p,"skill")*0.01)
    *(guildTempBonusOn(p,"skill")?1.25:1)
    *(Number(p.skillBoostUntil)>Date.now()?1.5:1);
  p.manaSpent=(Number(p.manaSpent)||0)+Math.max(0,Math.floor(gained*rate));
  let up=false,need=mlTriesNeeded(p);
  while(p.manaSpent>=need){p.manaSpent-=need;p.ml=(Number(p.ml)||0)+1;up=true;need=mlTriesNeeded(p);}
  return up;
}
function advanceTrainingPlayer(p, now, sessionId, vip, holderId, stop, context) {
  p.ml = Math.max(0, Math.floor(Number(p.ml) || 0));
  p.manaSpent = Math.max(0, Number(p.manaSpent) || 0);
  p.skills = p.skills || {};
  p.skillTries = p.skillTries || {};
  for (const skill of ["fist", "sword", "axe", "club", "dist", "shield"])
    p.skills[skill] = Math.max(10, Math.floor(Number(p.skills[skill]) || 10));
  const contextId = context && context.kind === "property-dummy" && typeof context.id === "string" &&
    /^[a-zA-Z0-9-]{8,80}$/.test(context.id) && Number.isFinite(context.since) && context.since <= now ? context.id : null;
  const previous = p.trainingClock;
  const same = previous && previous.sessionId === sessionId && previous.holderId === holderId &&
    (previous.contextId || null) === contextId && (!contextId || Number(previous.at) >= context.since);
  const elapsed = same ? Math.max(0, now - Number(previous.at || now)) : 0;
  const clock = { sessionId, holderId, at: same ? Math.max(now, Number(previous.at) || now) : now,
    carry: same && elapsed <= 15000 ? Number(previous.carry) || 0 : 0 };
  if (contextId) clock.contextId = contextId;
  p.trainingClock = stop ? null : clock;
  // Stamina: sessão ativa regenera 1s/s (1:1); gap, pausa ou stop contam
  // como tempo ocioso (0,5s/s). Aplica antes dos early-returns.
  const stActive = same && elapsed <= 15000 && !stop &&
    !(p.trainingExercise && p.trainingExercise.active === false);
  staminaRegenPlayer(p, now, stActive ? 1 : 0.5);
  if (!same || elapsed > 15000) return { hits: 0, advances: [] };
  const state = p.trainingExercise = p.trainingExercise || {};
  const skill = ["sword", "axe", "club", "dist", "magic", "shield", "fist"].includes(state.skill) ? state.skill :
    /druid|sorcerer/.test(p.voc) ? "magic" : p.voc === "paladin" ? "dist" : p.voc === "monk" ? "fist" : "sword";
  state.skill = skill;
  /* Cargas DA CONTA por skill: balances é mapa {skill:{exercise,lasting}} —
   * o char drena só o bucket da skill que está treinando. Migra flat v1 +
   * legado plan/charges para o bucket do skill atual. */
  const balances = state.balances = state.balances && typeof state.balances === "object" &&
    !Array.isArray(state.balances) ? state.balances : {};
  if (state.plan && state.plan !== "free" && state.charges != null) {
    const bk = balances[skill] = balances[skill] && typeof balances[skill] === "object" ? balances[skill] : {};
    if (bk[state.plan] == null) bk[state.plan] = Math.max(0, Math.floor(Number(state.charges) || 0));
  }
  if (typeof balances.exercise === "number" || typeof balances.lasting === "number") {
    const bk = balances[skill] = balances[skill] && typeof balances[skill] === "object" ? balances[skill] : {};
    if (bk.exercise == null) bk.exercise = Math.max(0, Math.floor(Number(balances.exercise) || 0));
    if (bk.lasting == null) bk.lasting = Math.max(0, Math.floor(Number(balances.lasting) || 0));
    delete balances.exercise;
    delete balances.lasting;
  }
  if (!state.activePlan) state.activePlan = state.plan || "free";
  delete state.plan;
  delete state.charges;
  const bucket = balances[skill] = balances[skill] && typeof balances[skill] === "object" &&
    !Array.isArray(balances[skill]) ? balances[skill] : {};
  for (const plan of ["exercise", "lasting"]) bucket[plan] = Math.max(0, Math.floor(Number(bucket[plan]) || 0));
  if (state.active === false) { clock.carry = 0; return { hits: 0, advances: [] }; }
  const interval = 2000 / (vip ? 1.1 : 1);
  const available = clock.carry + elapsed;
  const hits = Math.floor(available / interval);
  /* Boost semanal de skill (sábado): o relógio corre só enquanto o char
   * treina — cobre os primeiros ms desta janela; hits além do saldo saem
   * sem multiplicador. */
  const sbMs=Math.max(0,Number(p.skillBoost&&p.skillBoost.leftMs)||0);
  const boostedHits=sbMs>0?Math.min(hits,Math.floor((clock.carry+Math.min(sbMs,available))/interval)):0;
  if(p.skillBoost)p.skillBoost.leftMs=Math.max(0,sbMs-Math.min(sbMs,available));
  clock.carry = available - hits * interval;
  const before = { ml: Number(p.ml) || 0, skills: Object.assign({}, p.skills || {}) };
  for (let i = 0; i < hits; i++) {
    let plan = ["exercise", "lasting"].includes(state.activePlan) ? state.activePlan : "free";
    if (plan !== "free" && bucket[plan] <= 0) plan = "free";
    state.activePlan = plan;
    /* Exercise weapons são desbloqueio permanente: bucket > 0 = possui —
     * não há mais consumo de carga por golpe. */
    const dummyBonus = contextId ? Math.max(0, Number(context.bonus) || 0) : 0;
    const bonus = ((plan === "lasting" ? 150 : plan === "exercise" ? 125 : 100) + dummyBonus * 100) / 100;
    const boostMul=i<boostedHits?Math.max(1,Number(p.skillBoost.mul)||1):1;
    const keepFraction=dummyBonus>0;
    if (skill === "magic") addManaSpent(p, Math.floor(600 * bonus * boostMul));
    else addSkillTries(p, skill, 7 * bonus * boostMul, keepFraction);
    if (skill !== "shield") addSkillTries(p, "shield", 7 * bonus * boostMul, keepFraction);
  }
  const advances = [];
  if ((Number(p.ml) || 0) > before.ml) advances.push({ type: "magic", from: before.ml, to: p.ml });
  for (const key of Object.keys(p.skills || {}))
    if (Number(p.skills[key]) > (Number(before.skills[key]) || 10))
      advances.push({ type: key, from: Number(before.skills[key]) || 10, to: p.skills[key] });
  return { hits, advances };
}
function progressWeaponSkill(p,auth){
  const which=attackSkillName(p);
  if(which==="magic")return false;
  return addSkillTries(p,which,Math.max(0,Math.floor(1*instanceSkillMul(auth))));
}
function progressAttack(p,auth){return progressWeaponSkill(p,auth);}
/* Weapons::getMaxWeaponDamage (Canary weapons.cpp). */
function meleeDamage(skill,attack,factor,level){
  const f=factor===undefined?1:factor,lv=level||1;
  const max=attack>0?Math.round(0.085*f*attack*skill+Math.floor(lv/5)):0;
  const min=attack>0?Math.floor(lv/5):0;
  return {min:min,max:Math.max(1,max)};
}
function distanceDamage(skill,attack,factor,level,temElemento){
  const f=factor===undefined?1:factor;
  let min=Math.floor((level||1)/5),max=Math.round(0.09*f*skill*attack+min);
  if(temElemento){max=Math.floor(max/2);min=Math.floor(min/2);}
  return {min:Math.max(0,min),max:Math.max(1,max)};
}
function playerDamage(auth,p,mob){
  const level=Number(p.level)||1,profile=playerWeaponProfile(p),it=ITEMS[p&&p.equip&&p.equip.weapon&&p.equip.weapon.item];
  const baseVoc=CanaryVocation.baseVocName(p&&p.voc);
  const idleMul=CanaryVocation.idleBaseDamageMul(p&&p.voc);
  let dmg;
  if(profile.type==="magic"){
    const lv=Math.floor(level/5),mdmg=Number(it&&(it.dmgMin!==undefined?it.dmgMin:(it.mdmg||it.magicDamage)))||10;
    const hi=Number(it&&(it.dmgMax!==undefined?it.dmgMax:(it.mdmg||it.magicDamage)))||mdmg;
    dmg=roll(auth,mdmg+lv,Math.max(mdmg,hi)+lv);
  }else if(profile.type==="distance"){
    const wslug=p.equip&&p.equip.weapon&&p.equip.weapon.item;
    const throwW=!weaponAmmoKind(it,wslug);
    const ammo=(!throwW&&p.equip&&p.equip.ammo),ammoIt=ammo&&ITEMS[ammo.item];
    let atk=(Number(it&&(it.atk!==undefined?it.atk:it.attack))||0)+(ammoIt?Number(ammoIt.atk||ammoIt.attack)||0:0);
    atk=Math.floor(atk*1.2);
    const temEl=!!(ammoIt&&ammoIt.el&&ammoIt.el!=="physical");
    const d=distanceDamage(stanceSkill(p,"dist"),atk,1,level,temEl);
    dmg=d.max<=d.min?d.min:roll(auth,d.min,d.max);
    const ammoMul=Number(ammoIt&&ammoIt.dmgMul);
    if(ammoMul>0&&ammoMul!==1)dmg=Math.max(1,Math.floor(dmg*ammoMul));
  }else{
    let fis=it?Math.floor((Number(it.atk!==undefined?it.atk:it.attack)||0)*1.2):7;
    // Knight / Elite Knight: +30% attack value (pedido do dono) antes da rolagem.
    if(baseVoc==="knight")fis=Math.floor(fis*1.3);
    const elDmg=(it&&it.el&&it.el!=="physical")?(Number(it.elDmg)||0):0;
    const d=meleeDamage(playerSkill(p),fis+elDmg,1,level);
    dmg=d.max<=d.min?d.min:roll(auth,d.min,d.max);
  }
  dmg=Math.max(1,Math.floor(dmg));
  // Idle balance: Knight / Sorcerer +15% no resultado (preview cliente alinhado).
  if(idleMul!==1)dmg=Math.max(1,Math.floor(dmg*idleMul));
  const preyDmg=preyDamageBonus(p,mob&&mob.slug);
  if(preyDmg>0)dmg=Math.floor(dmg*(1+preyDmg/100));
  return dmg;
}

/* ---------- elementos e resistências (Canary) ---------- */
const ELEMENT_KEYS=["physical","fire","energy","earth","ice","holy","death","lifedrain","manadrain","heal"];
function mobResist(mob,element){
  const r=mob.def&&mob.def.resist;
  if(!r)return 0;
  const v=Number(r[element]);
  if(!isFinite(v))return 0;
  return v; // percent: 50 = toma 50% menos; -12 = toma 12% mais
}
function applyResist(dmg,mob,element,piercePct,now){
  dmg=Math.max(0,Math.floor(Number(dmg)||0));
  if(element==="agony")return Math.max(1,dmg);
  const def=mob&&mob.def;
  if(Array.isArray(def&&def.imune)&&def.imune.indexOf(element)!==-1)return 0;
  let pc=mobResist(mob,element);
  if(element!=="physical"&&mob&&mob.exposeUntil&&mob.exposeUntil>(Number(now)||0))pc=(pc||0)-8;
  if(piercePct&&piercePct>0&&pc<0){
    const sens=-pc;let novo;
    if(sens>100)novo=sens+Math.ceil(piercePct/2);
    else{const extra=sens+piercePct;novo=extra>100?100+Math.ceil((extra-100)/2):extra;}
    pc=-Math.min(novo,2*sens);
  }
  if(!pc)return dmg;
  if(pc>=100)return 0;
  return Math.max(pc>0?0:1,Math.floor(dmg*(1-pc/100)));
}
function applyMonsterMitigation(mob,element,dmg){
  dmg=Math.max(0,Math.floor(Number(dmg)||0));
  if(dmg<=0||element==="agony")return dmg;
  const mit=Number(mob&&mob.def&&mob.def.mitigation)||0;
  if(!(mit>0))return dmg;
  return Math.max(1,Math.floor(dmg*(1-mit/100)));
}
/* Weapon Proficiency: elemental pierce (perk tipo 31) — % da resistencia
 * elemental do alvo ignorada para o elemento do perk. */
function profPiercePctFor(p,el){
  if(!PROF_FN||typeof PROF_FN.proficiencyTotals!=="function"||!p)return 0;
  const pr=PROF_FN.proficiencyTotals(p);
  return Number(pr&&pr.pierce&&pr.pierce[el])||0;
}
/* Armor penetration (perk tipo 30): % da armor do alvo ignorada (0..1). */
function profArmorPenFrac(p){
  if(!PROF_FN||typeof PROF_FN.proficiencyTotals!=="function"||!p)return 0;
  return Math.min(1,Math.max(0,Number(PROF_FN.proficiencyTotals(p).armorPen)||0));
}
function applyOutgoingDamage(mob,element,dmg,now,piercePct){
  if(mob&&mob._playerEnt){
    let out=Math.max(0,Math.floor(Number(dmg)||0));
    const auth=mob._auth,ent=mob._playerEnt;
    if(auth&&ent&&ent.p){
      if(!canPlayerDamagePlayer(auth,mob._attacker,ent))return 0;
      if((element||"physical")==="physical")out=mitigateIncoming(auth,out,ent.p);
      const pos=entityPosition(ent,.13,.6);
      out=absorbIncomingDamage(auth,ent,ent.p,out,now||auth.clock,pos,element||"physical",null);
      auth.lastDamageSource="player-raid";
    }
    return out;
  }
  if(mob&&(mob.greedImmune||mob.qteImmune||mob.eldritchImmune))return 0;
  /* Hazard dodge (Gnomprona, crystalserver): 0,85%/nível de anular por
   * completo o dano recebido do jogador (qualquer fonte de combate). */
  if(mob&&Number(mob.hazard)>0){
    const auth=mob._auth;
    if(auth&&random(auth)<0.0085*Math.min(12,Number(mob.hazard))){
      if(mob.x!=null)auth.events.push({t:"miss",x:mob.x,y:mob.y,
        targetId:String(mob.id),hazardDodge:true,screen:true,fx:"poff",
        ts:now||auth.clock});
      return 0;
    }
  }
  // The Unwelcome: imune a death — cura 200% do dano de death que sofreria
  // (pré-resistência). Espelho do cliente (combat.js unwelcomeAbsorbDeath).
  if(mob&&mob.def&&mob.def.deathAbsorbs&&(element||"physical")==="death"&&dmg>0){
    const cap=Number(mob.def.hp||mob.maxHp)||0;
    const heal=cap>0?Math.min(dmg*2,Math.max(0,cap-mob.hp)):dmg*2;
    if(heal>0){
      mob.hp+=heal;
      const auth=mob._auth||null;
      if(auth){
        auth.events=auth.events||[];
        auth.events.push({t:"mobheal",heal,x:Number(mob.x)||.5,y:Number(mob.y)||.5,
          targetId:String(mob.id||""),screen:true,absorb:1,ts:now||auth.clock||Date.now()});
      }
    }
    return 0;
  }
  // Absorção por elemento (def.absorbs = {elemento: %}): o monstro CURA o
  // percentual do dano que sofreria (Canary: Leiden cura com qualquer dano
  // elemental — death/holy/ice/fire/energy/earth -100%).
  if(mob&&mob.def&&mob.def.absorbs&&dmg>0){
    const pct=Number(mob.def.absorbs[element||"physical"])||0;
    if(pct>0){
      const cap=Number(mob.maxHp||mob.def.hp)||0;
      const heal=cap>0?Math.min(Math.floor(dmg*pct/100),Math.max(0,cap-mob.hp)):Math.floor(dmg*pct/100);
      if(heal>0){
        mob.hp+=heal;
        const auth=mob._auth||null;
        if(auth){
          auth.events=auth.events||[];
          auth.events.push({t:"mobheal",heal,x:Number(mob.x)||.5,y:Number(mob.y)||.5,
            targetId:String(mob.id||""),screen:true,absorb:1,ts:now||auth.clock||Date.now()});
        }
      }
      return 0;
    }
  }
  let out=applyMonsterMitigation(mob,element,applyResist(dmg,mob,element,piercePct||0,now));
  if(mob&&mob.boss&&Number(mob.spiteDamageTakenMul)>0&&Number(mob.spiteDamageTakenMul)!==1)
    out=Math.max(1,Math.floor(out*Number(mob.spiteDamageTakenMul)));
  /* Avatares do Adventurer Group (Roost): sofrem menos dano — multiplicador
   * declarado no def trocado na transformação (def.damageTakenMul). O
   * Bonelord Totem usa 0 = invulnerável oficial (dmg mods 0%). */
  const agMul=Number(mob&&mob.def&&mob.def.damageTakenMul);
  if(agMul===0)return 0;
  if(agMul>0&&agMul!==1)out=Math.max(1,Math.floor(out*agMul));
  /* Brain Head (Feast of Souls): enquanto houver Cerebellum vivo, eles
   * "doam" vida — o dano que o boss sofre é curado no mesmo instante (o
   * floater de dano aparece e a cura o anula; hp nunca desce). A flag
   * mob.brainHeal é sincronizada a cada step em syncBossImmunityFlags e
   * _bhHeal é drenado em brainheadTick (o mob._auth nem sempre existe
   * quando o boss veio do state e não de makeMob). */
  if(out>0&&mob&&mob.boss&&mob.brainHeal){
    mob.hp+=out;
    mob._bhHeal=(Number(mob._bhHeal)||0)+out;
  }
  return out;
}
function itemTypeOf(it){return String((it&&(it.t||it.type))||"");}
function isMagicWeapon(it){
  const type=itemTypeOf(it);
  return type==="magic"||type==="wand"||type==="rod";
}
function wandMissileOf(it,element){
  if(it&&it.shoot){
    const k=String(it.shoot).toLowerCase().replace(/[-_]/g,"");
    return SHOOT_TO_MISSILE[k]||it.shoot;
  }
  const id=it&&it.id;
  const mapped=id!==undefined&&id!==null?(WAND_SHOOT[id]||WAND_SHOOT[String(id)]):null;
  if(mapped)return mapped;
  return ELEMENT_MISSILE[element||(it&&it.el)||"energy"]||"energy";
}
function physicalHitFx(race){return RACE_HIT_FX[race]||RACE_HIT_FX.blood;}
function basicHitFx(p,profile,tgt,el,ammoIt){
  if(ammoIt&&ammoIt.areaFx)return ammoIt.areaFx;
  if(profile&&profile.type==="magic")return ELEMENT_FX[el]||ELEMENT_FX.energy;
  const fist=!!(profile&&profile.fist)||(p&&p.voc==="monk"&&attackSkillName(p)==="fist");
  if(fist){
    if(el&&el!=="physical")return ELEMENT_FX[el]||ELEMENT_FX.physical;
    return "whirlwind-blow-white";
  }
  if(el==="physical")return physicalHitFx(tgt&&tgt.def&&tgt.def.race);
  return ELEMENT_FX[el]||ELEMENT_FX.physical;
}
const AMMO_MISSILE={
  "arrow":"arrow","simple-arrow":"arrow","flash-arrow":"flash-arrow",
  "shiver-arrow":"shiver-arrow","flaming-arrow":"flamming-arrow",
  "earth-arrow":"earth-arrow","envenomed-arrow":"poison-arrow",
  "sniper-arrow":"sniper-arrow","tarsal-arrow":"arrow",
  "diamond-arrow":"diamond-arrow","onyx-arrow":"onyx-arrow",
  "crystalline-arrow":"arrow","poison-arrow":"poison-arrow",
  "burst-arrow":"burst-arrow","shatterstorm-arrow":"arrow",
  "firestorm-arrow":"arrow","terrastorm-arrow":"arrow",
  "froststorm-arrow":"arrow","thunderstorm-arrow":"arrow",
  "bolt":"bolt","piercing-bolt":"piercing-bolt","vortex-bolt":"bolt",
  "power-bolt":"power-bolt","drill-bolt":"bolt","prismatic-bolt":"bolt",
  "infernal-bolt":"infernal-bolt","spectral-bolt":"spectral-bolt",
  "spear":"spear","royal-spear":"royal-spear","hunting-spear":"hunting-spear",
};
function ammoMissileOf(slug,fallback){
  if(slug&&AMMO_MISSILE[slug])return AMMO_MISSILE[slug];
  return fallback||slug||"arrow";
}
function playerWeaponProfile(p){
  const e=p&&p.equip&&p.equip.weapon,it=e&&ITEMS[e.item];
  const ammo=p&&p.equip&&p.equip.ammo,ammoIt=ammo&&ITEMS[ammo.item];
  const type=itemTypeOf(it);
  if(it&&isMagicWeapon(it)){
    const el=it.el&&it.el!=="physical"?it.el:"energy";
    return {element:el,type:"magic",projectile:true,missile:wandMissileOf(it,el)};
  }
  if(it&&type==="distance"){
    const throwW=!weaponAmmoKind(it,e.item);
    const shot=(!throwW&&ammoIt);
    const el=(shot&&shot.el&&shot.el!=="physical")?shot.el:((it.el&&it.el!=="physical")?it.el:"physical");
    // CONST_ANI_DIAMONDARROW etc.: map slug → missile strip (never spear/arrow fallback).
    const missile=throwW
      ?ammoMissileOf(e.item,e.item||"spear")
      :ammoMissileOf(ammo&&ammo.item,"arrow");
    return {element:el,type:"distance",projectile:true,missile};
  }
  const fist=attackSkillName(p)==="fist";
  const bond=elementalBond(p);
  if(bond)return {element:bond,type:"melee",projectile:false,missile:null,bond:true,fist:true};
  const elDmg=(it&&it.el&&it.el!=="physical")?(Number(it.elDmg)||0):0;
  const fis=Number(it&&(it.atk!==undefined?it.atk:it.attack))||7;
  const out={element:"physical",type:"melee",projectile:false,missile:null,fist:!!fist};
  if(elDmg>0){const total=fis+elDmg;out.elemento2=it.el;out.propFisica=total>0?fis/total:1;}
  return out;
}
function spellWeaponElement(p,s){
  if(!s||(s.f&&s.f.modo==="magic"))return null;
  if(s.vocs&&s.vocs.includes("paladin"))return null;
  const it=ITEMS[p&&p.equip&&p.equip.weapon&&p.equip.weapon.item];
  if(it&&it.el&&it.el!=="physical"){
    const elDmg=Number(it.elDmg)||0;
    if(elDmg){
      const fis=Number(it.atk!==undefined?it.atk:it.attack)||0,total=fis+elDmg;
      return {el:it.el,propFisica:total>0?fis/total:1};
    }
  }
  return imbElementalConvert(p);
}
function splitDualParts(raw,propFisica){
  const fis=Math.max(1,Math.round(raw*propFisica));
  return {fis,ele:Math.max(1,raw-fis)};
}

/* ---------- spells (Canary formulas) ---------- */
function spellSkillFor(p,s){
  if(s&&s.shieldSpell)return "shield";
  const e=p.equip&&p.equip.weapon,it=e&&ITEMS[e.item],type=it&&String(it.type||it.t||"");
  if(s&&s.range&&s.range>1&&p.voc==="paladin")return "dist";
  if(s&&p.voc==="monk"&&/pug|nia/.test(s.words||""))return "fist";
  return ["sword","axe","club"].includes(type)?type:"fist";
}
function spellAttackValue(p,s){
  if(s&&s.shieldSpell){const e=p.equip&&p.equip.shield,it=e&&ITEMS[e.item];if(!it||it.t==="quiver")return 1;return Math.floor((Number(it.def)||1)*1.3);}
  const w=p.equip&&p.equip.weapon;if(!w)return 7;
  const it=ITEMS[w.item];if(!it)return 7;
  if(it.t==="distance"){const a=p.equip&&p.equip.ammo,am=a&&ITEMS[a.item];return Math.max(7,((it.atk||0)+(am?(am.atk||am.attack||0):0))*1.2)||7;}
  const elDmg=(it.el&&it.el!=="physical")?(it.elDmg||0):0;
  return Math.floor(((it.atk||0)+elDmg)*1.2)||7;
}
function spellValues(auth,p,s){
  const pow=Number(s&&s.monkPow)||0;
  let min,max;
  if(pow>0){
    const skill=stanceSkill(p,spellSkillFor(p,s)),atk=spellAttackValue(p,s);
    const base=pow*(skill/100)*(atk/10)+Math.floor((Number(p.level)||1)/5);
    min=Math.floor(base-base/10);max=Math.floor(base+base/10);
  }else{
    const f=s&&s.f;
    if(!f){const base=Math.max(4,(s&&s.mana?s.mana:20)*.9);min=Math.floor(base*.7);max=Math.floor(base*1.3);}
    else{
      const level=Number(p.level)||1;
      const lvlMul=CanaryVocation.knightSpellLevelMul?CanaryVocation.knightSpellLevelMul(p&&p.voc,s):1;
      let lo,hi;
      if(f.modo==="magic"){let ml=stanceMLBonus(p,s,(Number(p.ml)||0)+gearSkillBonus(p,"mag"));
        // 15.25: curas de knight escalam com Shielding (mesmo shield/4 do
        // cliente) — com Protector ativo o stanceSkill ja inclui o +30%.
        if(s&&s.type==="heal"&&p&&p.voc==="knight")ml+=Math.floor(stanceSkill(p,"shield")/4);
        lo=(f.lvlMin||0)*level*lvlMul+(f.mlMin||0)*ml+(f.flatMin||0);
        hi=(f.lvlMax||0)*level*lvlMul+(f.mlMax||0)*ml+(f.flatMax||0);
      }else{const skill=stanceSkill(p,spellSkillFor(p,s));const atk=spellAttackValue(p,s);const sa=skill*atk;
        lo=(f.saMin||0)*sa+(f.skMin||0)*skill+(f.atMin||0)*atk+(f.lvlMin||0)*level*lvlMul+(f.flatMin||0);
        hi=(f.saMax||0)*sa+(f.skMax||0)*skill+(f.atMax||0)*atk+(f.lvlMax||0)*level*lvlMul+(f.flatMax||0);}
      lo=Math.max(0,lo);hi=Math.max(lo,hi);
      min=Math.floor(lo);max=Math.floor(hi);
    }
  }
  // Idle balance: Knight/Sorcerer +15% e Monk +25% no dano base das magias.
  if(s&&s.type==="attack"){
    const mul=CanaryVocation.idleSpellDamageMul
      ?CanaryVocation.idleSpellDamageMul(p&&p.voc)
      :CanaryVocation.idleBaseDamageMul(p&&p.voc);
    if(mul!==1){min=Math.max(0,Math.floor(min*mul));max=Math.max(1,Math.floor(max*mul));}
  }
  return{min:min,max:max};
}
function rollSpell(auth,p,s){
  const v=spellValues(auth,p,s);
  if(v.max<=v.min)return v.min;
  return v.min+roll(auth,0,v.max-v.min);
}
function spellTargets(s){if(!s.area)return 1;return Math.max(2,Math.min(6,Math.round((s.alvos||8)/3)));}
const AREA_ANCHORED_ON_TARGET=new Set(["AREA_CIRCLE1X1","AREA_CIRCLE2X2","AREA_CIRCLE3X3",
  "AREA_CIRCLE4X4","AREA_CIRCLE5X5","AREA_CIRCLE6X6","AREA_SQUARE1X1","AREA_CROSS1X1"]);
function entityGridCell(entity,auth){
  let cx=Number(entity&&entity.cx),cy=Number(entity&&entity.cy);
  const w=Number(auth&&auth.gridW)||30,h=Number(auth&&auth.gridH)||30;
  if(!Number.isFinite(cx))cx=Math.floor(finitePosition(entity&&entity.x,.5)*w);
  if(!Number.isFinite(cy))cy=Math.floor(finitePosition(entity&&entity.y,.5)*h);
  return{cx:Math.max(0,Math.min(w-1,Math.round(cx))),cy:Math.max(0,Math.min(h-1,Math.round(cy)))};
}
function spellAreaDirection(origin,target){
  /* Sempre caster→alvo. `origin.dir` antigo (spawn "n" / passo sem facing)
   * fazia waves/beams saírem sempre pro norte — coluna vertical de FX. */
  const dx=target.cx-origin.cx,dy=target.cy-origin.cy;
  if(Math.abs(dx)>Math.abs(dy))return dx>=0?"e":"w";
  if(dy!==0)return dy>0?"s":"n";
  return dx>=0?"e":"w";
}
function faceTowardCell(ent,aim,auth){
  if(!ent||!aim)return;
  const from=entityGridCell(ent,auth),to=aim.cx!=null?aim:entityGridCell(aim,auth),
    dx=to.cx-from.cx,dy=to.cy-from.cy;
  if(Math.abs(dx)>Math.abs(dy))ent.dir=dx>=0?"e":"w";
  else if(dy!==0)ent.dir=dy>0?"s":"n";
}
function spellAreaName(s){
  if(typeof(s&&s.area)==="string"&&s.area)return s.area;
  const meta=SPELL_TARGET[String(s&&s.id||"")]||{};
  return meta.areaNome||null;
}
/* Knight self-AoE: box/circulo em volta do caster (Canary isSelfTarget). */
const SPELL_AREA_FROM_CASTER=new Set([
  "exori","exori-gran","exori-mas","exori-min","exori-scu",
  "exori-mas-pug","exori-gran-mas-pug","exori-med-pug",
  "exori-infir-min","exori-mas-nia","exori-gran-mas-nia",
]);
function areaDirecionalDoCaster(name){
  return !!(name&&/(WAVE|BEAM|FLURRY|SWEEPING|SHORTWAVE|SQUAREWAVE|BALANCED_BRAWL|SPIRITUAL_OUTBURST)/i.test(name));
}
function spellAreaFromCaster(name,s){
  const id=String(s&&s.id||"");
  if(SPELL_AREA_FROM_CASTER.has(id))return true;
  if(areaDirecionalDoCaster(name))return true;
  const meta=SPELL_TARGET[id]||{};
  if(meta.self)return true;
  if(meta.needTarget||s&&s.needTarget)return false;
  if(AREA_ANCHORED_ON_TARGET.has(name))return false;
  const area=AREA_DATA[name],north=area&&area.n;
  return Array.isArray(north)&&!north.some((cell)=>Number(cell&&cell[1])>0);
}
/* Geometria oficial importada do register_spells.lua. A autoridade usa as
 * mesmas células do cliente: ondas/feixes começam 1 SQM à frente do caster
 * (centro da matriz = ancora, nunca dano) e círculos self ficam ao redor
 * dele; áreas com target são ancoradas no alvo. */
function spellAreaCells(auth,s,caster,target){
  const name=spellAreaName(s),area=name&&AREA_DATA[name];
  if(!area||!caster||!target)return[];
  const origin=entityGridCell(caster,auth),aim=entityGridCell(target,auth),
    dir=spellAreaDirection(origin,aim),
    offsets=area[dir]||area.n;if(!Array.isArray(offsets))return[];
  const fromCaster=spellAreaFromCaster(name,s),base=fromCaster?origin:aim,
    skipOrigin=fromCaster&&/(WAVE|BEAM)/i.test(name),w=Number(auth&&auth.gridW)||30,h=Number(auth&&auth.gridH)||30,
    seen=new Set(),cells=[];
  for(const offset of offsets){
    const dx=Number(offset&&offset[0])||0,dy=Number(offset&&offset[1])||0;
    if(skipOrigin&&dx===0&&dy===0)continue;
    const cx=base.cx+dx,cy=base.cy+dy,key=cx+":"+cy;
    if(skipOrigin&&cx===origin.cx&&cy===origin.cy)continue;
    if(cx<0||cy<0||cx>=w||cy>=h||seen.has(key))continue;
    seen.add(key);cells.push({cx,cy});
  }
  return cells;
}
/* Linha de grade (Bresenham) entre dois SQMs — usada só para FX da corrente
 * (CONST_ME nos tiles vazios entre saltos), sem alterar dano/alvo. */
function bresenhamCells(x0,y0,x1,y1){
  const cells=[];let x=Math.round(Number(x0)||0),y=Math.round(Number(y0)||0);
  const tx=Math.round(Number(x1)||0),ty=Math.round(Number(y1)||0);
  const dx=Math.abs(tx-x),sx=x<tx?1:-1,dy=-Math.abs(ty-y),sy=y<ty?1:-1;let err=dx+dy;
  for(;;){
    cells.push({cx:x,cy:y});
    if(x===tx&&y===ty)break;
    const e2=2*err;
    if(e2>=dy){err+=dy;x+=sx;}
    if(e2<=dx){err+=dx;y+=sy;}
  }
  return cells;
}
/* Células vazias ENTRE A e B (exclui endpoints: impacto já pinta os alvos). */
function spellChainPathCells(fromCell,toCell){
  if(!fromCell||!toCell)return[];
  const line=bresenhamCells(fromCell.cx,fromCell.cy,toCell.cx,toCell.cy);
  if(line.length<=2)return[];
  return line.slice(1,-1);
}
/* Caminho visual caster→1º alvo + cada salto A→B (hop index para stagger). */
function spellChainVisualPath(auth,caster,targets){
  const path=[],nodes=[caster].concat(targets||[]);
  for(let i=0;i<nodes.length-1;i++){
    const a=entityGridCell(nodes[i],auth),b=entityGridCell(nodes[i+1],auth);
    for(const cell of spellChainPathCells(a,b))path.push({cx:cell.cx,cy:cell.cy,hop:i});
  }
  return path;
}
/* Chain 15.25:
 *   - salto ao vizinho mais próximo (Lightning, Forked, Spiritual Outburst);
 *   - flood a partir dos adjacentes ao caster (Chained Penance): seedAdj +
 *     BFS em ≤chainDist de qualquer já incluído, com cap/maxRange.
 * Forked usa chainDist 4 SQM; flood do Penance usa 2. Com 1 alvo a lista
 * ainda contém o primário — a magia nunca "falha" por falta de cadeia. */
function spellChainTargets(auth,s,target,living,caster){
  const cap=Math.max(1,Math.floor(Number(s&&s.chain)||1));
  const maxDist=Number(s&&s.chainDist)||0;
  const flood=!!(s&&s.chainFlood);
  const seedAdj=!!(s&&s.chainSeedAdj);
  const maxRange=Number(s&&s.chainMaxRange)||0;
  const lista=[],vistos=new Set();
  const inCasterRange=(mob)=>{
    if(!maxRange||!caster)return true;
    return authorityVisualDistance(mob,caster,auth)<=maxRange;
  };
  if(flood){
    if(seedAdj&&caster){
      for(const mob of living||[]){
        if(!mob||mob.hp<=0||vistos.has(mob))continue;
        if(authorityVisualDistance(mob,caster,auth)<=1){
          lista.push(mob);vistos.add(mob);
          if(lista.length>=cap)return lista;
        }
      }
    }
    if(!lista.length&&target&&target.hp>0){
      lista.push(target);vistos.add(target);
    }
    let i=0;
    while(i<lista.length&&lista.length<cap){
      const atual=lista[i++];
      for(const mob of living||[]){
        if(!mob||mob.hp<=0||vistos.has(mob))continue;
        if(!inCasterRange(mob))continue;
        const dd=authorityVisualDistance(mob,atual,auth);
        if(maxDist&&dd>maxDist)continue;
        lista.push(mob);vistos.add(mob);
        if(lista.length>=cap)break;
      }
    }
    return lista;
  }
  let atual=target;
  if(atual&&atual.hp>0){lista.push(atual);vistos.add(atual);}
  while(lista.length<cap){
    let perto=null,menor=Infinity;
    for(const mob of living||[]){
      if(!mob||mob.hp<=0||vistos.has(mob))continue;
      const dd=authorityVisualDistance(mob,atual,auth);
      if(maxDist&&dd>maxDist)continue;
      if(dd<menor){menor=dd;perto=mob;}
    }
    if(!perto)break;
    lista.push(perto);vistos.add(perto);atual=perto;
  }
  return lista;
}
function spellAreaTargets(auth,s,caster,target,living){
  const cells=spellAreaCells(auth,s,caster,target);
  if(!cells.length){
    const md=s&&MONKSPELLDATA[s.id];
    if(md&&md.chain){
      const ch=md.chain;
      return spellChainTargets(auth,{
        chain:ch.alvos,chainDist:ch.dist,
        chainFlood:ch.flood?1:0,chainSeedAdj:ch.seedAdj?1:0,
        chainMaxRange:ch.maxRange||0
      },target,living,caster);
    }
    if(Number(s&&s.chain)>1)return spellChainTargets(auth,s,target,living,caster);
    const count=spellTargets(s);
    return [target].concat((living||[]).filter((mob)=>mob!==target&&mob.hp>0)
      .sort((a,b)=>authorityVisualDistance(a,target,auth)-authorityVisualDistance(b,target,auth))
      .slice(0,count-1));
  }
  const covered=new Set(cells.map((cell)=>cell.cx+":"+cell.cy)),inside=(living||[]).filter((mob)=>{
    if(!mob||mob.hp<=0)return false;const cell=entityGridCell(mob,auth);return covered.has(cell.cx+":"+cell.cy);
  });
  const meta=SPELL_TARGET[String(s&&s.id||"")]||{},name=typeof(s&&s.area)==="string"?s.area:meta.areaNome;
  if(meta.self||spellAreaFromCaster(name,s))return inside;
  return inside.includes(target)?inside:[target].concat(inside);
}
function spellReach(s){if(s.range&&s.range>0)return s.range;if(s.area)return 4;return 1;}
const KNIGHT_EXORI=new Set(["exori","exori-gran","exori-min","exori-mas",
  "exori-hur","exori-ico","exori-gran-ico","exori-con","exori-gran-con","exori-amp-kor"]);
function knightSpellFx(s,fx){
  if(!s||!KNIGHT_EXORI.has(s.id))return fx||null;
  if(fx&&fx!=="draw-blood")return fx;
  return s.id==="exori-mas"?"groundshaker":"hit-area";
}
function spellVisual(s){const words=String(s&&s.words||"").toLowerCase(),name=String(s&&s.name||"").toLowerCase(),
  imported=SPELL_FX.words&&SPELL_FX.words[words]||SPELL_FX.names&&SPELL_FX.names[name]||{};
  return{fx:knightSpellFx(s,s&&s.fx||imported.fx||null),missile:s&&s.missile||imported.miss||null};}
function spellAreaAnchor(auth,s,caster,target,cells){
  const meta=SPELL_TARGET[String(s&&s.id||"")]||{},name=typeof(s&&s.area)==="string"?s.area:meta.areaNome;
  const fromCaster=!!(meta.self||spellAreaFromCaster(name,s));
  const origin=fromCaster?caster:target;
  return {fromCaster,base:entityGridCell(origin,auth),cells:cells||[]};
}

/* Lista de spells de ataque habilitadas pelo jogador no Helper/barra de
 * combo, com compatibilidade para attackSpells/shooter/config.spells antigos.
 * Sem seleção explícita do Helper: lista vazia (não injeta spell padrão). */
function playerSpellList(p){
  const config=p.config||{},legacy=config.spells||{},voc=p.voc,out=[],ids=[];
  if(config.spellAttack===false)return out;
  // Mesma configuração usada pelo Helper/barra de combo do browser. O mapa
  // `config.spells` é mantido apenas para saves antigos com magias marcadas.
  for(const slot of Array.isArray(config.combo)?config.combo:[])if(slot&&slot.kind==="spell"&&slot.id)ids.push(slot.id);
  for(const id of Array.isArray(config.attackSpells)?config.attackSpells:[])ids.push(id);
  if(config.shooterType==="spell"&&config.shooterSpell)ids.push(config.shooterSpell);
  for(const id of Object.keys(legacy))if(legacy[id])ids.push(id);
  for(const id of [...new Set(ids)]){
    const s=ALL_SPELLS[id];if(!s)continue;
    if(s.type!=="attack"&&!s.aggr)continue;
    if(!spellAllowedForVoc(s,voc))continue;
    if(Number(s.lvl||0)>Number(p.level||1))continue;
    if(Number(s.mana||0)>Number(p.mp||0))continue;
    out.push(s);
  }
  return out;
}
const IMB_LEECH={Vampirism:[0,5,10,25],Void:[0,3,5,8]};
const IMB_ELEM={Scorch:{el:"fire",tiers:[0,10,25,50]},Venom:{el:"earth",tiers:[0,10,25,50]},
  Frost:{el:"ice",tiers:[0,10,25,50]},Electrify:{el:"energy",tiers:[0,10,25,50]},Reap:{el:"death",tiers:[0,10,25,50]}};
const IMB_PROT={"Lich Shroud":{el:"death",tiers:[0,2,5,10]},"Snake Skin":{el:"earth",tiers:[0,3,8,15]},
  "Dragon Hide":{el:"fire",tiers:[0,3,8,15]},"Quara Scale":{el:"ice",tiers:[0,3,8,15]},
  "Cloud Fabric":{el:"energy",tiers:[0,3,8,15]},"Demon Presence":{el:"holy",tiers:[0,3,8,15]}};
const IMB_CAT={Vampirism:1,Void:2,Scorch:0,Venom:0,Frost:0,Electrify:0,Reap:0,
  "Lich Shroud":4,"Snake Skin":5,"Dragon Hide":6,"Quara Scale":7,"Cloud Fabric":8,"Demon Presence":9};
const IMB_SKILL_CAT={axe:11,sword:12,club:13,distance:15,fist:18};
const IMB_PROT_CAT_EL={4:"death",5:"earth",6:"fire",7:"ice",8:"energy",9:"holy"};
const IMB_STRIKE_MAGIC={
  "falcon-wand":1,"falcon-rod":1,"wand-of-destruction":1,"rod-of-destruction":1,
  "cobra-wand":1,"cobra-rod":1,"lion-wand":1,"lion-rod":1,"naga-wand":1,"naga-rod":1,
  "jungle-wand":1,"jungle-rod":1,"soulhexer":1,"soultainter":1,"eldritch-wand":1,"eldritch-rod":1,
  "gilded-eldritch-wand":1,"gilded-eldritch-rod":1,"amber-wand":1,"amber-rod":1,
  "sanguine-coil":1,"sanguine-rod":1,"grand-sanguine-coil":1,"grand-sanguine-rod":1};
function imbKeyBase(key){return String(key||"").split("|")[0].split(" (")[0];}
function imbAllowedCats(slot,itemSlug){
  const it=ITEMS[itemSlug]||{};
  const t=it.t||it.type||"";
  let cats=[];
  if(slot==="weapon"){
    if(t==="distance")cats=it.th?[0,1,2,3,15]:[1,2,3,15];
    else if(t==="magic"){cats=[2,16];if(IMB_STRIKE_MAGIC[itemSlug])cats.push(3);}
    else cats=[0,1,2,3,IMB_SKILL_CAT[t]||12];
  }else if(slot==="shield"){
    if(t==="spellbook")cats=[4,5,6,7,8,9,14,16];
    else if(t==="quiver")cats=[];
    else cats=[4,5,6,7,8,9,14];
  }else if(slot==="armor")cats=[1,4,5,6,7,8,9];
  else if(slot==="helmet")cats=[2,11,12,13,14,15,16,18];
  else if(slot==="boots")cats=[10,19];
  else if(slot==="backpack")cats=[17];
  const res=it.res||{};
  return cats.filter((cat)=>{
    const el=IMB_PROT_CAT_EL[cat];
    if(el&&Number(res[el])>0)return false;
    if(cat===1&&Number(it.lifeLeech)>0)return false;
    if(cat===2&&Number(it.manaLeech)>0)return false;
    if(cat===0&&(it.el||it.elDmg))return false;
    return true;
  });
}
function imbCombatKeyAllowed(p,slotKey,im){
  const slot=String(slotKey||"").replace(/^equip:/,"");
  const slug=p&&p.equip&&p.equip[slot]&&p.equip[slot].item;
  const cat=IMB_CAT[imbKeyBase(im&&im.key)];
  if(cat===undefined)return true;
  return imbAllowedCats(slot,slug).indexOf(cat)>=0;
}
function runeUsable(p,id,now){
  const rd=RUNEDATA[id];if(!rd)return false;
  const tipo=rd.tipo||(RUNES[id]&&RUNES[id].tipo);
  if(tipo!=="attack"&&tipo!=="ataque")return false;
  if(Number(rd.lvl||0)>Number(p.level||1))return false;
  if(rd.ml&&Number(p.ml||0)<Number(rd.ml))return false;
  if((Number(p._runeCd)||0)>now)return false;
  if((Number(p._offensiveCd)||0)>now)return false;
  p._groupCd=p._groupCd||{};
  const group=String(rd.grupo||rd.group||"1");
  if((p._groupCd[group]||p._groupCd["1"]||0)>now)return false;
  p.supplies=p.supplies||{};p.lootPouch=p.lootPouch||{};
  if((Number(p.supplies[id])||0)>0||(Number(p.bag&&p.bag[id])||0)>0||(Number(p.lootPouch[id])||0)>0)return true;
  const cost=supplyPriceOf(id),selected=supplySelected(p,id);
  if(selected&&cost>0&&(Number(p.gold)||0)<cost)p._autoHuntSupplyFailure={slug:id,cost,at:now};
  return selected&&(Number(p.gold)||0)>=cost;
}
function spellIsMultiHit(s){
  if(!s)return false;
  if(spellAreaName(s))return true;
  if(Number(s.chain)>1)return true;
  if(Number(s.alvos)>1&&s.area)return true;
  const md=MONKSPELLDATA[s.id];
  if(md&&(md.area||md.chain))return true;
  return false;
}
function runeIsMultiHit(id){
  const rd=RUNEDATA[id];
  return !!(rd&&(rd.areaNome||(rd.area&&(rd.area.raio||rd.area.sqm>1))));
}
function nextComboSpell(auth,item,p,now,primary,living){
  const config=p.config||{};
  const combo=Array.isArray(config.combo)?config.combo:[];
  const usable=(s)=>{
    if(!s)return false;
    if(s.type!=="attack"&&!s.aggr)return false;
    if(s.stance)return false;
    if(!spellAllowedForVoc(s,p.voc))return false;
    if(Number(s.lvl||0)>Number(p.level||1))return false;
    if(s.ml&&Number(p.ml||0)<Number(s.ml))return false;
    if(Number(s.mana||0)>Number(p.mp||0))return false;
    if(s.needWeapon&&!(p.equip&&p.equip.weapon))return false;
    if(s.shieldSpell){
      const sh=p.equip&&p.equip.shield,it=sh&&ITEMS[sh.item];
      if(!it||it.t==="quiver")return false;
    }
    if((Number(p._offensiveCd)||0)>(now||0))return false;
    if((p._spellCd&&p._spellCd[s.id])>(now||0))return false;
    if(s.grupos){p._groupCd=p._groupCd||{};
      for(const g of Object.keys(s.grupos))if((p._groupCd[g]||0)>(now||0))return false;}
    return true;
  };
  const livingList=(living||[]).filter((m)=>m&&m.hp>0);
  const livingN=livingList.length;
  const multi=livingN>1;
  const opp=packOpportunity(auth,item,livingList);
  const preferPack=multi&&opp.density>=2;
  const hitsForSpell=(s)=>{
    if(!s||!primary)return 0;
    if(spellIsMultiHit(s)||s.area||Number(s.chain)>1)
      return spellAreaTargets(auth,s,item,primary,livingList).length;
    return primary&&primary.hp>0?1:0;
  };
  const hitsForRune=(id)=>{
    if(!primary||!runeIsMultiHit(id))return primary&&primary.hp>0?1:0;
    const rd=RUNEDATA[id];if(!rd)return 0;
    const fake={id,area:rd.areaNome,needTarget:!!rd.needTarget};
    const cells=rd.areaNome?spellAreaCells(auth,fake,item,primary):[];
    if(!cells.length)return 1;
    return spellAreaTargets(auth,fake,item,primary,livingList).length;
  };
  /* Combo: ordem dos slots = prioridade absoluta. Single-target (#1 gran
   * con / exori con / SD / strikes) NÃO é silenciado por pack denso — quem
   * quer AoE no pack coloca a área primeiro com min>=2. Preferência de pack
   * só evita AoE com min=1 quando a matriz atual pega <2 (deixa andar).
   * min>1 em spell single-target NÃO a transforma em AoE (senão hits=1
   * nunca satisfaz need=2 e a magia some da rotação). */
  if(combo.some((slot)=>slot&&slot.id)){
    const spellInRange=(s)=>{
      if(!s||!primary)return false;
      const meta=SPELL_TARGET[String(s.id||"")]||{};
      const areaName=spellAreaName(s);
      const fromCaster=!!(meta.self||(areaName&&spellAreaFromCaster(areaName,s)));
      if(fromCaster)return true; // self-AoE: hitsForSpell decide
      if(!(s.needTarget||meta.needTarget||(Number(s.range)>1&&!areaName)))return true;
      const reach=Math.max(1,spellReach(s));
      const _f=entityGridCell(item,auth),_t=entityGridCell(primary,auth);
      if(chebyshevCells(_f,_t)>reach)return false;
      // Na guerra, spell de alvo não atravessa muro/parede.
      if(auth&&auth.pvpBattle&&!pvpLosClear(auth,_f.cx,_f.cy,_t.cx,_t.cy))return false;
      return true;
    };
    const spellFits=(slot)=>{
      if(!slot||!slot.id||slot.kind==="rune")return false;
      if(slot.kind&&slot.kind!=="spell")return false;
      if(config.spellAttack===false)return false;
      const s=ALL_SPELLS[slot.id];if(!usable(s))return false;
      if(!spellInRange(s))return false;
      const isMulti=spellIsMultiHit(s);
      const hits=hitsForSpell(s);
      const need=Math.max(1,Number(slot.min)||1);
      if(!isMulti){
        if(need>1&&livingN<need)return false;
        return s;
      }
      // Self-AoE (mas san / UE): 0 monstro na matriz = não castar.
      if(hits<need)return false;
      if(preferPack&&need<=1&&hits<2)return false;
      return s;
    };
    const runeFits=(slot)=>{
      if(!slot||slot.kind!=="rune"||!slot.id)return false;
      if(!runeUsable(p,slot.id,now))return false;
      const isMulti=runeIsMultiHit(slot.id);
      const hits=hitsForRune(slot.id);
      const need=Math.max(1,Number(slot.min)||1);
      if(!isMulti){
        if(need>1&&livingN<need)return false;
        return true;
      }
      if(hits<need)return false;
      if(preferPack&&need<=1&&hits<2)return false;
      return true;
    };
    const spellReady=combo.some((slot)=>!!spellFits(slot));
    for(const slot of combo){
      if(!slot||!slot.id)continue;
      if(slot.kind==="rune"){
        if(spellReady)continue;
        if(runeFits(slot))return {rune:true,id:slot.id};
        continue;
      }
      const s=spellFits(slot);if(s)return s;
    }
    return null;
  }
  if(config.spellAttack===false)return null;
  // Na guerra, magia respeita o alcance do spell (sem combo não havia gate e
  // a magia atravessava o mapa inteiro).
  const pvpReach=(s)=>{
    if(!auth||!auth.pvpBattle||!s||!primary)return true;
    const meta=SPELL_TARGET[String(s.id||"")]||{},areaName=spellAreaName(s);
    if(meta.self||(areaName&&spellAreaFromCaster(areaName,s)))return true;
    if(!(s.needTarget||meta.needTarget||(Number(s.range)>1&&!areaName)))return true;
    const _f=entityGridCell(item,auth),_t=entityGridCell(primary,auth);
    if(chebyshevCells(_f,_t)>Math.max(1,spellReach(s)))return false;
    if(!pvpLosClear(auth,_f.cx,_f.cy,_t.cx,_t.cy))return false;
    return true;
  };
  const list=playerSpellList(p).filter((s)=>usable(s)&&pvpReach(s));
  if(!list.length)return null;
  let best=null,bestScore=-1;
  for(const s of list){
    const sv=spellValues(auth,p,s),avg=(sv.min+sv.max)/2;
    const rawHits=hitsForSpell(s);
    const isMulti=spellIsMultiHit(s);
    // Não forçar hits>=1: caldera vazia tem score 0 e sai da disputa.
    if(isMulti&&rawHits<1)continue;
    if(preferPack&&!isMulti)continue;
    if(preferPack&&isMulti&&rawHits<2)continue;
    const hits=Math.max(1,rawHits);
    const score=preferPack?(hits*1000+avg):(avg);
    if(score>bestScore){best=s;bestScore=score;}
  }
  if(best)return best;
  // Sem AoE útil: cai no single-target de maior DPS (último mob / mana).
  let fallback=null,bestDmg=-1;
  for(const s of list){
    if(spellIsMultiHit(s)&&hitsForSpell(s)<1)continue;
    const sv=spellValues(auth,p,s),avg=(sv.min+sv.max)/2;
    if(avg>bestDmg){fallback=s;bestDmg=avg;}
  }
  return fallback;
}
function imbCombatTotals(p){
  const t={life:0,mana:0,elemental:0,elementalType:null,prot:{},crit:0,critChance:0,
    axe:0,sword:0,club:0,dist:0,fist:0,magic:0,speed:0};
  const groups=p&&typeof p.imbuements==="object"&&!Array.isArray(p.imbuements)?p.imbuements:{};
  for(const slot of Object.keys(groups)){
    for(const im of Array.isArray(groups[slot])?groups[slot]:[]){
      if(!im||!im.key)continue;
      if(!imbCombatKeyAllowed(p,slot,im))continue;
      const base=imbKeyBase(im.key),tier=Math.max(0,Math.min(3,Number(im.tier)||0));
      const fromBonus=Number(im.bonus);
      if(base==="Vampirism"||IMB_LEECH[im.key]){
        t.life+=Number.isFinite(fromBonus)&&fromBonus>0?fromBonus/100:(IMB_LEECH[base]||IMB_LEECH[im.key]||[0])[tier]||0;
      }else if(base==="Void"||im.key==="Void"){
        t.mana+=Number.isFinite(fromBonus)&&fromBonus>0?fromBonus/100:(IMB_LEECH.Void[tier]||0);
      }
      const elem=IMB_ELEM[base];
      if(elem){t.elemental+=elem.tiers[tier]||0;t.elementalType=elem.el;}
      const prot=IMB_PROT[base]||IMB_PROT[im.key];
      if(prot)t.prot[prot.el]=(t.prot[prot.el]||0)+(prot.tiers[tier]||0);
      const sk=IMB_SKILL_FX[base];
      if(sk){
        if(sk.crit)t.crit+=sk.crit[tier]||0;
        if(sk.critChance)t.critChance=Math.max(t.critChance,sk.critChance[tier]||0);
        for(const k of ["axe","sword","club","dist","fist","magic","speed"])
          if(sk[k])t[k]+=(sk[k][tier]||0);
      }
    }
  }
  for(const slot of Object.keys(p&&p.equip||{})){
    const it=ITEMS[p.equip[slot]&&p.equip[slot].item];
    if(it){t.life+=Number(it.lifeLeech)||0;t.mana+=Number(it.manaLeech)||0;}
  }
  return t;
}
function charmRaceOf(p,id){
  return p&&p.charmRace&&typeof p.charmRace==="object"?p.charmRace[id]||null:null;
}
function charmUnlocked(p,id){if(!p)return false;ensurePlayerCharms(p);const cid=resolveCharmId(id);return !!(cid&&p.charms[cid]);}
function charmTotals(p,slug){
  const t={dano:{},reflete:0,esquiva:0,vampirismo:0,manaLeech:0,critChance:0,critExtra:0,gut:0,numb:0,adrenaline:0,cleanse:0,lentidao:0};
  if(!p||!p.charms||typeof p.charms!=="object")return t;
  p.charmRace=p.charmRace&&typeof p.charmRace==="object"?p.charmRace:{};
  for(const id of Object.keys(p.charms)){
    if(!p.charms[id])continue;const c=CHARMS[id];if(!c)continue;
    const race=p.charmRace[id];if(!race)continue;
    if(slug&&race!==slug)continue;
    const tier=charmTierOf(p,id);
    if(id==="parry")t.reflete+=charmFx(id,"chance",tier)||5;
    else if(id==="dodge")t.esquiva+=charmFx(id,"chance",tier)||5;
    else if(id==="vampiric")t.vampirismo+=charmFx(id,"chance",tier)||1.6;
    else if(id==="voidcall")t.manaLeech+=charmFx(id,"chance",tier)||0.8;
    else if(id==="lowblow")t.critChance+=charmFx(id,"chance",tier)||4;
    else if(id==="savage")t.critExtra+=charmFx(id,"chance",tier)||20;
    else if(id==="gut")t.gut+=charmFx(id,"percent",tier)||6;
    else if(id==="cripple")t.lentidao+=charmFx(id,"chance",tier)||6;
    else if(id==="numb")t.numb+=charmFx(id,"chance",tier)||6;
    else if(id==="adrenaline")t.adrenaline+=charmFx(id,"chance",tier)||6;
    else if(id==="cleanse")t.cleanse+=charmFx(id,"chance",tier)||6;
  }
  return t;
}
/* Legado: % passivo removido. Charms ofensivos viram proc em tryCharmOffensive. */
function applyCharmDamage(p,element,dmg,slug){
  return Math.max(0,Math.floor(Number(dmg)||0));
}
function tryCharmOffensive(auth,p,mob,now){
  if(!p||!mob||!mob.slug||mob.hp<=0)return 0;
  p.charmRace=p.charmRace&&typeof p.charmRace==="object"?p.charmRace:{};
  const slug=mob.slug,maxHp=Number(mob.maxHp||mob.hp||(mob.def&&mob.def.hp)||0)||0;
  const level=Number(p.level)||1;let total=0;
  for(const id of Object.keys(p.charmRace||{})){
    if(p.charmRace[id]!==slug||!charmUnlocked(p,id))continue;
    const c=CHARMS[id];if(!c||c.tipo!=="ofensivo")continue;
    const tier=charmTierOf(p,id);
    if(id==="cripple"){
      if(random(auth)*100<(charmFx(id,"chance",tier)||6)&&!(mob.def&&mob.def.imune&&mob.def.imune.indexOf("paralyze")>=0)){
        mob.slowUntil=now+3000;mob.slowMul=0.5;
        auth.events.push({t:"charm",id:"cripple",aplicado:1,slug:slug,whoId:String(p.id||""),
          x:mob.x,y:mob.y,screen:true,fx:"poff",ts:now});
      }
      continue;
    }
    if(!c.elemento)continue;
    if(random(auth)*100>=(charmFx(id,"chance",tier)||5))continue;
    let dmg;
    if(id==="overpower"){
      const max=maxStats(p).hp;
      dmg=Math.min(Math.ceil(maxHp*0.08),Math.ceil(max*(charmFx(id,"percent",tier)||5)/100));
    }else if(id==="overflux"){
      const max=maxStats(p).mp;
      dmg=Math.min(Math.ceil(maxHp*0.08),Math.ceil(max*(charmFx(id,"percent",tier)||2.5)/100));
    }else{
      dmg=Math.min(Math.ceil(level*2),Math.ceil(maxHp*(charmFx(id,"percent",tier)||5)/100));
    }
    if(!(dmg>0))continue;
    const dealt=applyOutgoingDamage(mob,c.elemento,dmg,now,profPiercePctFor(p,c.elemento));
    if(dealt>0){mob.hp-=dealt;total+=dealt;}
    const pos=mob.x!=null?{x:mob.x,y:mob.y}:playerPosition(auth,p);
    auth.events.push({t:"charm",id:id,element:c.elemento,dmg:dealt,slug:slug,
      whoId:String(p.id||""),x:pos.x,y:pos.y,screen:true,ts:now});
  }
  return total;
}
function resolveCharmId(raw){
  if(raw==null||raw==="")return null;
  const s=String(raw).trim();if(!s)return null;
  if(CHARMS[s])return s;
  const low=s.toLowerCase();if(CHARMS[low])return low;
  return null;
}
function normalizeCharmUnlockMap(raw){
  const out={};
  if(!raw)return out;
  const put=(key,val)=>{if(!key)return;const id=resolveCharmId(key);if(!id)return;
    const t=Math.min(3,Math.max(1,Math.floor(Number(val))||1));
    out[id]=Math.max(out[id]||0,t);};
  if(Array.isArray(raw)){
    for(const item of raw){
      if(typeof item==="string")put(item);
      else if(item&&typeof item==="object")put(item.id||item.slug,item.tier);
    }
    for(const key of Object.keys(raw)){if(!/^\d+$/.test(key)&&raw[key])put(key,raw[key]);}
    return out;
  }
  if(typeof raw!=="object")return out;
  for(const key of Object.keys(raw)){if(raw[key])put(key,raw[key]);}
  return out;
}
function normalizeCharmRaceMap(raw){
  const out={};
  if(!raw||typeof raw!=="object"||Array.isArray(raw))return out;
  for(const key of Object.keys(raw)){
    const slug=raw[key];if(!slug||typeof slug!=="string")continue;
    const id=resolveCharmId(key);if(id)out[id]=slug;
  }
  return out;
}
function ensurePlayerCharms(p){
  if(!p||typeof p!=="object")return p;
  p.charms=normalizeCharmUnlockMap(p.charms);
  p.charmRace=normalizeCharmRaceMap(p.charmRace);
  p.charmPoints=Math.max(0,Number(p.charmPoints)||0);
  return p;
}
function buyCharm(p,id){
  ensurePlayerCharms(p);
  const cid=resolveCharmId(id);const c=cid&&CHARMS[cid];
  if(!c)return{ok:false,erro:"Charm desconhecido."};
  if(p.charms[cid])return{ok:false,erro:"Você já tem esse charm."};
  if(p.charmPoints<(c.custo||0))return{ok:false,erro:"Charm points insuficientes."};
  p.charmPoints-=c.custo||0;p.charms[cid]=1;return{ok:true,id:cid};
}
/* Melhoria oficial (WU 2024): estágio 2/3 debita do pool de charm points. */
function upgradeCharm(p,id){
  ensurePlayerCharms(p);
  const cid=resolveCharmId(id);const c=cid&&CHARMS[cid];
  if(!c)return{ok:false,erro:"Charm desconhecido."};
  const tier=charmTierOf(p,cid);
  if(!tier)return{ok:false,erro:"Desbloqueie o charm primeiro."};
  if(tier>=3)return{ok:false,erro:"Charm já está no nível máximo."};
  const cost=(CHARM_TIERS[cid]&&CHARM_TIERS[cid].cost||[])[tier]||((c.custo||0)*2);
  if(p.charmPoints<cost)return{ok:false,erro:"Charm points insuficientes."};
  p.charmPoints-=cost;p.charms[cid]=tier+1;return{ok:true,id:cid,tier:tier+1};
}
/* Limite oficial de charms ativos: free 2 / VIP 6 / Charm Expansion
 * (cosmetics.charmExpansion da conta) ilimitado — o chamador passa
 * maxActive resolvido a partir da conta. */
function assignCharm(p,id,slug,maxActive){
  ensurePlayerCharms(p);
  const cid=resolveCharmId(id);const c=cid&&CHARMS[cid];
  if(!c)return{ok:false,erro:"Charm desconhecido."};
  if(!p.charms[cid])return{ok:false,erro:"Desbloqueie o charm primeiro."};
  if(!slug||!monsterDef(slug))return{ok:false,erro:"Criatura inválida."};
  for(const other of Object.keys(p.charmRace)){
    if(p.charmRace[other]===slug&&other!==cid)return{ok:false,erro:"Essa criatura já tem outra runa."};
  }
  const max=Number.isFinite(maxActive)?maxActive:2;
  if(!p.charmRace[cid]&&Object.keys(p.charmRace).length>=max)
    return{ok:false,erro:max===6
      ?"Limite de 6 charms ativos (VIP). Charm Expansion (Store) remove o limite."
      :"Limite de 2 charms ativos. VIP libera 6; Charm Expansion (Store) remove o limite."};
  p.charmRace[cid]=slug;return{ok:true,id:cid};
}
function clearCharm(p,id){
  ensurePlayerCharms(p);
  const cid=resolveCharmId(id);
  if(!cid||!p.charmRace[cid])return{ok:false,erro:"Charm sem assign."};
  delete p.charmRace[cid];return{ok:true,id:cid};
}
/* Sanitiza o `wheel` enviado pelo cliente no tick: só ids conhecidos,
 * inteiros ≥0 ≤ spec.max e gasto total ≤ wheelPoints (nível + scrolls +
 * grade IV). Campos não-slot (scrolls, gems, sockets, frags…) passam por
 * clone — são gravados pelo mesmo canal do save comum de cidade. Retorna
 * null quando o payload não é objeto (a autoridade mantém a roda atual). */
function sanitizeWheelState(raw,p){
  if(!raw||typeof raw!=="object"||Array.isArray(raw))return null;
  const out=JSON.parse(JSON.stringify(raw));
  const src=raw.slots&&typeof raw.slots==="object"?raw.slots:{};
  const base={level:Math.max(1,Number(p&&p.level)||1),voc:(p&&p.voc)||"knight",wheel:{slots:{},scrolls:(out.scrolls&&typeof out.scrolls==="object")?out.scrolls:{},gems:Array.isArray(out.gems)?out.gems:[]}};
  const budget=WHEEL_FN&&typeof WHEEL_FN.wheelPoints==="function"?Number(WHEEL_FN.wheelPoints(base))||0:0;
  const slots={};let spent=0;
  for(const id of Object.keys(src)){
    const spec=WHEEL_SLOTS[id];if(!spec)continue;
    const v=Math.max(0,Math.min(Number(spec.max)||0,Math.floor(Number(src[id])||0)));
    if(v<=0)continue;
    if(spent+v>budget)continue; // estourou o budget: ignora o restante
    slots[id]=v;spent+=v;
  }
  out.slots=slots;
  return out;
}
/* Sanitiza o mapa `imbuements` enviado pelo cliente (tick/save): objeto
 * {storeKey: [{key, tier, rest, bonus?}]}, storeKey "inst:<id>" ou
 * "equip:<slot>" ≤80 chars, entries com key ≤64, tier int 1-3, rest
 * 0..36h (20h base + 12h de bônus da Imbuing Shrine da GH + margem),
 * bonus opcional finito. Máx 4 por storeKey (cap oficial é 3).
 * Retorna null quando o payload não é objeto — mantém o estado atual. */
function sanitizeImbuementState(raw){
  if(!raw||typeof raw!=="object"||Array.isArray(raw))return null;
  const REST_MAX=36*3600*1000,out={};
  for(const k of Object.keys(raw)){
    const key=String(k).slice(0,80),list=raw[k];
    if(!key.startsWith("inst:")&&!key.startsWith("equip:"))continue;
    if(!Array.isArray(list)||!list.length)continue;
    const clean=[];
    for(const e of list){
      if(clean.length>=4)break;
      if(!e||typeof e!=="object"||!e.key)continue;
      const im={key:String(e.key).slice(0,64),
        tier:Math.max(1,Math.min(3,Math.floor(Number(e.tier)||1))),
        rest:Math.max(0,Math.min(REST_MAX,Number(e.rest)||0))};
      if(Number.isFinite(Number(e.bonus))&&Number(e.bonus)>0)im.bonus=Number(e.bonus);
      clean.push(im);
    }
    if(clean.length)out[key]=clean;
  }
  return out;
}
function wheelSkillBonus(p,which){
  if(!p||!p.wheel||!p.wheel.slots)return 0;
  const voc=p.voc||"knight",target=WHEEL_SKILL_VOC[voc];if(!target)return 0;
  let bonus=0;
  for(const id of Object.keys(WHEEL_SLOTS)){
    const spec=WHEEL_SLOTS[id];if(!spec||!spec.skill)continue;
    if((p.wheel.slots[id]||0)<(spec.max||0))continue;
    if(target==="melee"&&["sword","axe","club","fist"].includes(which))bonus++;
    else if(target==="distance"&&which==="dist")bonus++;
    else if(target==="fist"&&which==="fist")bonus++;
    else if(target==="magic"&&which==="mag")bonus++;
  }
  return bonus;
}
function wheelApplySpellBoost(p,spellId){
  if(WHEEL_FN&&typeof WHEEL_FN.wheelApplySpellBoost==="function")return WHEEL_FN.wheelApplySpellBoost(p,spellId);
  const out={damagePct:0,healPct:0,cooldownMs:0,manaPct:0,manaFlat:0,lifeLeech:0,manaLeech:0,critChance:0,critDamage:0};
  if(!p||!p.wheel||!p.wheel.slots||!spellId)return out;
  const voc=p.voc||"knight";
  let baseId=spellId;
  if(voc==="sorcerer"&&WHEEL_FOCUS_SPELLS.indexOf(spellId)!==-1)baseId="__focus__";
  if(voc==="sorcerer"&&WHEEL_SPECIAL_SPELLS.indexOf(spellId)!==-1)baseId="__special__";
  if(voc==="druid"&&WHEEL_FORKED_SPELLS.indexOf(spellId)!==-1)baseId="__forked__";
  const list=WHEEL_SPELL_UPGRADES[voc];if(!Array.isArray(list))return out;
  const u=list.find((row)=>row&&row.name===baseId);if(!u)return out;
  let grade=0;
  for(const id of Object.keys(WHEEL_SLOTS)){
    const spec=WHEEL_SLOTS[id];
    if(!spec||!spec.spell||spec.spell[voc]!==baseId)continue;
    if((p.wheel.slots[id]||0)>=(spec.max||0))grade++;
  }
  const bonus={};
  const merge=(src)=>{if(!src)return;for(const k of Object.keys(src))bonus[k]=(bonus[k]||0)+src[k];};
  if(grade>=1)merge(u.g1);if(grade>=2)merge(u.g2);
  out.damagePct=bonus.damage||0;out.healPct=bonus.heal||0;
  out.cooldownMs=(bonus.cooldown||0)*1000;out.manaPct=bonus.manaCost||0;out.manaFlat=bonus.manaFlat||0;
  out.lifeLeech=bonus.lifeLeech||0;out.manaLeech=bonus.manaLeech||0;
  out.critChance=bonus.criticalChance||0;out.critDamage=bonus.criticalDamage||0;
  return out;
}
function augmentSpellId(raw){
  const n=String(raw||"").toLowerCase().replace(/\s+/g,"-");
  if(ALL_SPELLS[n])return n;
  const plain=String(raw||"").toLowerCase();
  for(const id of Object.keys(ALL_SPELLS)){
    if(String(ALL_SPELLS[id].name||"").toLowerCase()===plain)return id;
  }
  return n;
}
function augmentTotals(p,spellId){
  const t={baseDmg:0,baseHeal:0,critDmg:0,critChance:0,cdReduction:0,lifeLeech:0,manaLeech:0};
  if(!p||!p.equip||!spellId)return t;
  for(const slot of Object.keys(p.equip)){
    const e=p.equip[slot],it=e&&ITEMS[e.item];
    if(!it||!Array.isArray(it.aug))continue;
    for(const a of it.aug){
      if(!a||augmentSpellId(a.s)!==spellId)continue;
      const v=Number(a.v)||0,k=String(a.k||"").toLowerCase();
      if(k==="base damage"||k==="damage"||k==="impact")t.baseDmg+=v;
      else if(k==="base healing"||k==="healing")t.baseHeal+=v;
      else if(k==="critical extra damage")t.critDmg+=v;
      else if(k==="critical hit chance"||k==="crit chance")t.critChance+=v;
      else if(k==="cooldown")t.cdReduction+=v;
      else if(k==="life leech")t.lifeLeech+=v;
      else if(k==="mana leech")t.manaLeech+=v;
    }
  }
  return t;
}
/* GUILD SHOP — data.guildBonus guarda NÍVEIS (0..10) por chave; cada
 * nível vale 0.1% (leech/crit/dodge) ou 1% (exp/skill). Os níveis são
 * propagados pela DB a todos os chars das contas membro. */
function guildBonusLevel(p,key){
  let g=p&&p.guildBonus;
  if(typeof g==="string"){try{g=JSON.parse(g);}catch(e){g=null;}}
  if(!g||typeof g!=="object")return 0;
  return Math.max(0,Math.min(10,Math.floor(Number(g[key])||0)));
}
/* Bônus temporário da guild (24h): data.guildTempBonus {key: untilMs}. */
function guildTempBonusOn(p,key){
  let g=p&&p.guildTempBonus;
  if(typeof g==="string"){try{g=JSON.parse(g);}catch(e){g=null;}}
  if(!g||typeof g!=="object")return false;
  return Number(g[key])>Date.now();
}
function playerCritChancePct(p){return 5+(imbCombatTotals(p).critChance||0)+guildBonusLevel(p,"critChance")*0.1;}
function playerCritExtraPct(p){
  let extra=10+(imbCombatTotals(p).crit||0)+guildBonusLevel(p,"critDamage")*0.1;
  if(WHEEL_FN)extra+=Number(WHEEL_FN.wheelTotals(p).critDamage)||0;
  return extra;
}
function rollPlayerCrit(auth,p,spellId,slug){
  let chance=playerCritChancePct(p),extra=playerCritExtraPct(p);
  if(spellId){
    const aug=augmentTotals(p,spellId),wh=wheelApplySpellBoost(p,spellId);
    chance+=Number(aug.critChance)||0;chance+=Number(wh.critChance)||0;
    extra+=Number(aug.critDmg)||0;extra+=Number(wh.critDamage)||0;
  }
  const ch=charmTotals(p,slug);
  chance+=Number(ch.critChance)||0;extra+=Number(ch.critExtra)||0;
  if(chance<=0||random(auth)*100>=chance)return {crit:false,extraPct:0};
  return {crit:true,extraPct:extra};
}
function scalePlayerDamage(p,mob,element,dmg,now){
  dmg=applyCharmDamage(p,element,Math.max(0,Math.floor(Number(dmg)||0)));
  if(mob&&(mob.boss||(mob.def&&mob.def.boss)))dmg=Math.max(1,Math.floor(dmg*bosstiaryDamageBonus(p)));
  const swf=swiftFootMul(p,now);if(swf!==1)dmg=Math.max(1,Math.floor(dmg*swf));
  if(WHEEL_FN)dmg=Math.max(1,Math.floor(dmg*WHEEL_FN.wheelDamageMul(p)));
  return dmg;
}
function boostHealAmount(auth,p,s,amount){
  amount=Math.max(1,Math.floor(Number(amount)||0));
  const aug=augmentTotals(p,s&&s.id);
  if(aug.baseHeal)amount=Math.max(1,Math.floor(amount*(1+aug.baseHeal/100)));
  const wh=wheelApplySpellBoost(p,s&&s.id);
  if(wh.healPct)amount=Math.max(1,Math.floor(amount*(1+wh.healPct/100)));
  if(WHEEL_FN)amount=Math.max(1,Math.floor(amount*WHEEL_FN.wheelHealMul(p)));
  if(p&&p.voc==="druid"&&(!p.config||p.config.criticalHeal!==false)){
    const chance=10+Math.max(0,playerCritChancePct(p)-5);
    if(random(auth)*100<chance)amount=Math.max(1,Math.floor(amount*(1+playerCritExtraPct(p)/100)));
  }
  return amount;
}
function boostSpellDamage(p,s,dmg){
  dmg=Math.max(1,Math.floor(Number(dmg)||0));
  const aug=augmentTotals(p,s&&s.id);
  if(aug.baseDmg)dmg=Math.max(1,Math.floor(dmg*(1+aug.baseDmg/100)));
  const wh=wheelApplySpellBoost(p,s&&s.id);
  if(wh.damagePct)dmg=Math.max(1,Math.floor(dmg*(1+wh.damagePct/100)));
  return dmg;
}
function bosstiaryCategory(slug){
  const m=monsterDef(slug);if(!m)return "bane";
  const hp=Number(m.hp)||0;if(hp>=150000)return "nemesis";if(hp>=30000)return "archfoe";return "bane";
}
function bosstiaryLevel(p){return Math.floor(Math.sqrt((Number(p&&p.bossPoints)||0)/25));}
function bosstiaryDamageBonus(p){return 1+Math.min(0.25,bosstiaryLevel(p)*0.01);}
/* Boss Slots (molde io_bosstiary do Crystalserver): 2 slots por char, o 2º
 * exige 1500 boss points. Um boss slotted dá chance extra de loot ao ser
 * abatido: bônus dos pontos (curva oficial) + 25% se nível 3. Remoções
 * 1-2 grátis; depois 300k*vezes-500k. Marcos por categoria escalados aos
 * alvos do jogo (Bane 10/20/30, Archfoe 3/7/10, Nemesis 1/3/5). */
const BOSS_SLOT_LEVELS={bane:[10,20,30],archfoe:[3,7,10],nemesis:[1,3,5]};
const BOSS_SLOT2_POINTS=1500;
const BOSS_SLOT3_COINS=150; // slot 3: desbloqueio único por conta (Tibia Coins)
const BOSS_SLOT_DAILY_KILLS=3; // boss do dia conta 3× no bosstiário
function ensureBossSlots(p){
  if(!p.bossSlots||typeof p.bossSlots!=="object"||Array.isArray(p.bossSlots))
    p.bossSlots={1:null,2:null,3:null};
  p.bossSlotRemoves=Math.max(0,Number(p.bossSlotRemoves)||0);
  p.bossSlot3=p.bossSlot3?1:0;return p;
}
function bossSlotLevel(p,slug){
  p.bosstiary=p.bosstiary&&typeof p.bosstiary==="object"?p.bosstiary:{};
  const kills=Number(p.bosstiary[slug])||0;
  const lv=BOSS_SLOT_LEVELS[bosstiaryCategory(slug)]||BOSS_SLOT_LEVELS.bane;
  let lvl=0;for(const k of lv)if(kills>=k)lvl++;return lvl;
}
function bossLootBonusPct(points){
  const pts=Math.max(0,Number(points)||0);
  if(pts<=250)return Math.floor(25+pts/10);
  if(pts<1250)return Math.floor(37.5+pts/20);
  return Math.floor(100+0.5*(Math.sqrt(8*((pts-1250)/5)+81)-9));
}
function bossSlotBonusPct(p,slug){
  ensureBossSlots(p);const sl=p.bossSlots;
  if(sl[1]!==slug&&sl[2]!==slug&&sl[3]!==slug)return 0;
  return bossLootBonusPct(p.bossPoints)+(bossSlotLevel(p,slug)>=3?25:0);
}
function bossSlotRemovePrice(removes){
  removes=Math.max(0,Number(removes)||0);
  return removes<2?0:300000*removes-500000;
}
function bossSlotAssignError(p,slot,slug){
  ensureBossSlots(p);slot=Number(slot);
  if(slot!==1&&slot!==2&&slot!==3)return "slot inválido";
  const def=monsterDef(slug);if(!def||!def.boss)return "não é um boss";
  if(bossSlotLevel(p,slug)<1)return "boss bloqueado — complete o nível 1 do bosstiário dele";
  if(slot===2&&(Number(p.bossPoints)||0)<BOSS_SLOT2_POINTS)return "o slot 2 exige 1500 boss points";
  if(slot===3&&!p.bossSlot3)return "o slot 3 exige o desbloqueio de "+BOSS_SLOT3_COINS+" Tibia Coins";
  if([1,2,3].some((s)=>s!==slot&&p.bossSlots[s]===slug))return "este boss já ocupa outro slot";
  return null;
}
function authBossSlotAssign(p,slot,slug){
  const erro=bossSlotAssignError(p,slot,slug);if(erro)return{ok:false,erro};
  p.bossSlots[Number(slot)]=slug;return{ok:true,slot:Number(slot),slug};
}
function authBossSlotRemove(p,slot){
  ensureBossSlots(p);slot=Number(slot);
  if(slot!==1&&slot!==2&&slot!==3)return{ok:false,erro:"slot inválido"};
  if(!p.bossSlots[slot])return{ok:false,erro:"slot vazio"};
  const preco=bossSlotRemovePrice(p.bossSlotRemoves);
  if(preco>0){
    if((Number(p.gold)||0)<preco)return{ok:false,erro:"gold insuficiente ("+preco+" gp)"};
    p.gold=Math.max(0,(Number(p.gold)||0)-preco);
  }
  p.bossSlots[slot]=null;p.bossSlotRemoves++;
  return{ok:true,preco};
}
function bestiaryKill(p,slug,n){
  if(!p||!slug)return 0;
  p.bestiary=p.bestiary&&typeof p.bestiary==="object"?p.bestiary:{};
  p.charmsPagos=p.charmsPagos&&typeof p.charmsPagos==="object"?p.charmsPagos:{};
  p.charmPoints=Number(p.charmPoints)||0;
  const kills=Math.floor((n||1)*SERVER_BESTIARY_RATE);
  const antes=Number(p.bestiary[slug])||0,depois=antes+kills;
  p.bestiary[slug]=depois;
  const def=monsterDef(slug),b=def&&def.best,total=Number(b&&b.toKill)||250;
  const u1=Math.max(1,Math.min(Number(b&&b.u1)||Math.ceil(total/10),total));
  const u2=Math.max(u1,Math.min(Number(b&&b.u2)||Math.ceil(total/2),total));
  const marcos=[1,u1,u2,total],charmTotal=Number(b&&b.charm)||25;
  const pontos=[0,Math.round(charmTotal*0.2),Math.round(charmTotal*0.4),charmTotal];
  let ganhos=0;
  for(let i=0;i<marcos.length;i++){
    const chave=slug+":"+i;
    if(depois>=marcos[i]&&!p.charmsPagos[chave]){p.charmsPagos[chave]=1;ganhos+=pontos[i];}
  }
  if(ganhos)p.charmPoints+=ganhos;
  return ganhos;
}
function bosstiaryKill(p,slug,n){
  if(!p||!slug)return 0;
  const def=monsterDef(slug);if(!def||!def.boss)return 0;
  p.bosstiary=p.bosstiary&&typeof p.bosstiary==="object"?p.bosstiary:{};
  p.bossPoints=Number(p.bossPoints)||0;
  const cat=BOSS_CATS[bosstiaryCategory(slug)],antes=Number(p.bosstiary[slug])||0,depois=antes+(n||1);
  p.bosstiary[slug]=depois;
  // Gnomprona: kill do The Primal Menace libera +1 hazard (cap 12) SÓ se
  // a luta foi no nível desbloqueado atual (sel travado ao level).
  if(slug==="the-primal-menace"){p.hazardKills=depois;
    const lvl=Math.max(0,Math.min(12,Number(p.hazardLevel)||0));
    const fought=Math.max(0,Math.min(12,Number(p.hazardSel!==undefined?p.hazardSel:lvl)||0));
    if(fought>=lvl&&lvl<12)p.hazardLevel=lvl+1;}
  const pagosAntes=Math.min(antes,cat.kills),pagosAgora=Math.min(depois,cat.kills);
  const ganho=(pagosAgora-pagosAntes)*cat.pts;
  if(ganho>0)p.bossPoints+=ganho;
  return ganho;
}
function imbLeechTotals(p){const t=imbCombatTotals(p);return {life:t.life,mana:t.mana};}
function imbProtectionPct(p,element){return Number(imbCombatTotals(p).prot[element])||0;}
function imbElementalConvert(p){
  const t=imbCombatTotals(p);
  if(!t.elemental||!t.elementalType)return null;
  return {el:t.elementalType,propFisica:1-Math.min(100,t.elemental)/100};
}
/* Emite evento de charm pro Analyzer/UI: sem auth (caminhos legados) o
   * efeito mecânico continua valendo — só o telemetry é opcional. */
function authCharmEvent(auth,e){if(auth&&auth.events)auth.events.push(e);}
function applyOutgoingLeech(auth,p,dmg,slug,now){
  if(!p||!(dmg>0))return;
  const leech=imbLeechTotals(p),max=maxStats(p);
  if(leech.life>0)p.hp=Math.min(max.hp,p.hp+Math.max(1,Math.floor(dmg*leech.life/100)));
  if(leech.mana>0)p.mp=Math.min(max.mp,p.mp+Math.max(1,Math.floor(dmg*leech.mana/100)));
  if(WHEEL_FN){
    const wl=WHEEL_FN.wheelLeechTotals(p);
    if(wl.lifeLeech)p.hp=Math.min(max.hp,p.hp+Math.max(1,Math.floor(dmg*wl.lifeLeech/100)));
    if(wl.manaLeech)p.mp=Math.min(max.mp,p.mp+Math.max(1,Math.floor(dmg*wl.manaLeech/100)));
  }
  const ch=charmTotals(p,slug);
  if(ch.vampirismo>0){
    const h=Math.min(max.hp-p.hp,Math.max(1,Math.floor(dmg*ch.vampirismo/100)));
    if(h>0){p.hp+=h;authCharmEvent(auth,{t:"charm",id:"vampiric",heal:h,slug:slug||null,whoId:String(p.id||""),ts:now});}
  }
  if(ch.manaLeech>0){
    const h=Math.min(max.mp-p.mp,Math.max(1,Math.floor(dmg*ch.manaLeech/100)));
    if(h>0){p.mp+=h;authCharmEvent(auth,{t:"charm",id:"voidcall",mana:h,slug:slug||null,whoId:String(p.id||""),ts:now});}
  }
  const gl=guildBonusLevel(p,"lifeLeech"),gm=guildBonusLevel(p,"manaLeech");
  if(gl>0)p.hp=Math.min(max.hp,p.hp+Math.max(1,Math.floor(dmg*gl*0.1/100)));
  if(gm>0)p.mp=Math.min(max.mp,p.mp+Math.max(1,Math.floor(dmg*gm*0.1/100)));
}
function afterPlayerHit(auth,p,tgt,dealt,now){
  if(!(dealt>0)||!p)return;
  if(tgt&&tgt.boss)authMarkBossEngaged(auth);
  applyOutgoingLeech(auth,p,dealt,tgt&&tgt.slug,now);
  tryCharmOffensive(auth,p,tgt,now);
}
function playerMitigationPct(p){
  const e=p.equip||{},shield=e.shield&&ITEMS[e.shield.item],weapon=e.weapon&&ITEMS[e.weapon.item];
  const temEscudo=!!(shield&&(String(shield.t||shield.type||"")==="shield"||String(shield.t||"")==="spellbook"));
  const duasMaos=!!(weapon&&(weapon.th||weapon.twoHanded));
  let defEquip=0;
  if(temEscudo)defEquip=Number(shield.def||shield.defense)||0;
  else if(weapon)defEquip=(Number(weapon.def||weapon.defense)||0)*(duasMaos?0.6:1);
  /* Weapon Proficiency: perks Defence / Weapon Shield Mod somam na
   * defesa de equipamento que alimenta a mitigation (espelho do cliente). */
  if(PROF_FN&&typeof PROF_FN.proficiencyTotals==="function"){
    const pr=PROF_FN.proficiencyTotals(p);
    defEquip+=(Number(pr.defense)||0)+(Number(pr.weaponDef)||0);
  }
  const st=stanceTotals(p);
  if(st.noBlock)return Math.min(50,Math.max(0,defEquip*0.2));
  let sh=st.noBlock?0:stanceSkill(p,"shield");
  let wheelMit=0;
  if(WHEEL_FN){
    const wt=WHEEL_FN.wheelTotals(p);
    wheelMit=(Number(wt.mitigation)||0)*100+(Number(wt.gemMitigation)||0);
  }
  return Math.min(50,Math.max(0,sh*0.04+defEquip*0.2+wheelMit));
}
function applyPlayerMitigation(p,element,dmg){
  dmg=Math.max(0,Math.floor(Number(dmg)||0));
  if(dmg<=0||element==="agony")return dmg;
  const mit=playerMitigationPct(p);if(mit<=0)return dmg;
  return Math.max(1,Math.floor(dmg*(1-mit/100)));
}
function magicShieldCapacity(p){
  const L=Math.max(1,Number(p.level)||1),M=Math.max(0,Number(p.ml)||0);
  return Math.max(1,Math.floor(7*M+7.6*L+Math.max(300,0.4*L)));
}
const MAGIC_SHIELD_POTION_COST=50000,MAGIC_SHIELD_POTION_CD_MS=15000,MAGIC_SHIELD_POTION_LVL=14;
function accessoryVocOk(p,it){
  if(!it||!Array.isArray(it.vocs)||!it.vocs.length)return true;
  const mine=String(p&&p.voc||"").toLowerCase().replace(/[^a-z]/g,"");
  return it.vocs.some((v)=>{
    const want=String(v||"").toLowerCase().replace(/[^a-z]/g,"");
    return mine===want||mine.indexOf(want)>=0||want.indexOf(mine)>=0;
  });
}
/* Mesma regra do cliente (itemVocationAllowed): normaliza os nomes e aceita a
 * vocação base + o nome promovido (knight→elite knight, paladin→royal
 * paladin, druid→elder druid, sorcerer→master sorcerer, monk→exalted monk).
 * O check antigo comparava a string exata de p.voc contra it.vocs e
 * rejeitava "elite knight"/"royal paladin" quando o save trazia o nome
 * promovido (e era insensível a maiúsculas). */
const VOC_PROMOTED_MAP={knight:"eliteknight",paladin:"royalpaladin",druid:"elderdruid",
  sorcerer:"mastersorcerer",monk:"exaltedmonk"};
const VOC_BASE_OF_PROMOTED={eliteknight:"knight",royalpaladin:"paladin",elderdruid:"druid",
  mastersorcerer:"sorcerer",exaltedmonk:"monk"};
function authVocAllowed(p,it){
  if(!it||!Array.isArray(it.vocs)||!it.vocs.length)return true;
  const base=String(p&&p.voc||"").toLowerCase().replace(/[^a-z]/g,"");
  if(!base)return false;
  const mine=new Set([base]);
  if(VOC_PROMOTED_MAP[base])mine.add(VOC_PROMOTED_MAP[base]);
  if(VOC_BASE_OF_PROMOTED[base])mine.add(VOC_BASE_OF_PROMOTED[base]);
  return it.vocs.some((v)=>mine.has(String(v||"").toLowerCase().replace(/[^a-z]/g,"")));
}
function energyRingOn(p){
  const e=p&&p.equip&&p.equip.ring;if(!e||e.item!=="energy-ring")return false;
  return accessoryVocOk(p,ITEMS["energy-ring"]);
}
function isChargeStackableAccessory(slug){
  const it=ITEMS[slug];if(!it||!it.charges)return false;
  if(it.s!=="ring"&&it.s!=="amulet"&&it.s!=="boots")return false;
  if(it.imbSlots)return false;return true;
}
function accessoryCatalogCharges(slug){
  const it=ITEMS[slug];const n=Math.floor(Number(it&&it.charges)||0);return n>0?n:0;
}
function accessoryChargesArePartial(slug,charges){
  const full=accessoryCatalogCharges(slug);if(!full)return false;
  const n=Math.floor(Number(charges));return Number.isFinite(n)&&n>0&&n<full;
}
function accessoryChargesLedger(p){
  if(!p.ringCharges||typeof p.ringCharges!=="object")p.ringCharges={};
  return p.ringCharges;
}
function accessoryChargesOnEquip(p,slug,fromCharges){
  const it=ITEMS[slug];if(!it||!it.charges)return null;
  if(fromCharges!==undefined&&fromCharges!==null){
    return Math.min(it.charges,Math.max(0,Math.floor(Number(fromCharges)||0)));
  }
  const ledger=accessoryChargesLedger(p);
  const resto=parseInt(ledger[slug],10);
  if(resto>0){delete ledger[slug];return Math.min(resto,it.charges);}
  return it.charges;
}
function rememberAccessoryCharges(p,slug,charges){
  if(!slug)return;
  // Chargeables: não usam ledger compartilhado.
  if(isChargeStackableAccessory(slug))return;
  const ledger=accessoryChargesLedger(p);
  if(parseInt(charges,10)>0)ledger[slug]=parseInt(charges,10);else delete ledger[slug];
}
function takeInventoryCount(p,slug){
  if(!p||!slug)return false;
  p.bag=p.bag||{};p.lootPouch=p.lootPouch||{};p.supplies=p.supplies||{};p.supplyStash=p.supplyStash||{};
  const full=accessoryCatalogCharges(slug);
  const ratioOf=(ch)=>{
    if(!full)return 1;
    let n=(ch===undefined||ch===null)?full:Math.floor(Number(ch));
    if(!Number.isFinite(n)||n<0)n=0;
    return Math.min(1,n/full);
  };
  // Helper: prioriza a cópia com MENOS cargas/% restante (time e hits usam charges).
  // Empate: bag instance/stack > pouch > stash > supplies.
  const cands=[];
  if(Array.isArray(p.itemInstances)){
    for(let i=0;i<p.itemInstances.length;i++){
      const inst=p.itemInstances[i];
      if(!inst||inst.loc!=="bag"||inst.slug!==slug)continue;
      const ch=inst.charges!==undefined?Math.floor(Number(inst.charges)):full;
      if(full&&(!Number.isFinite(ch)||ch<=0))continue;
      cands.push({kind:"inst",idx:i,charges:Number.isFinite(ch)?ch:full,ratio:ratioOf(ch),locPri:0});
    }
  }
  if((Number(p.bag[slug])||0)>0)cands.push({kind:"bag",charges:full,ratio:ratioOf(full),locPri:0});
  if((Number(p.lootPouch[slug])||0)>0)cands.push({kind:"pouch",charges:full,ratio:ratioOf(full),locPri:1});
  if((Number(p.supplyStash[slug])||0)>0)cands.push({kind:"stash",charges:full,ratio:ratioOf(full),locPri:2});
  if((Number(p.supplies[slug])||0)>0)cands.push({kind:"supplies",charges:full,ratio:ratioOf(full),locPri:3});
  if(!cands.length)return false;
  cands.sort((a,b)=>a.ratio-b.ratio||(Math.floor(Number(a.charges)||0)-Math.floor(Number(b.charges)||0))||a.locPri-b.locPri||(a.idx||0)-(b.idx||0));
  const best=cands[0];
  if(best.kind==="inst"){
    const inst=p.itemInstances[best.idx];
    p.itemInstances.splice(best.idx,1);
    return{ok:true,charges:inst.charges!==undefined?inst.charges:accessoryCatalogCharges(slug)};
  }
  if(best.kind==="bag"){p.bag[slug]--;if(!p.bag[slug])delete p.bag[slug];return{ok:true,charges:accessoryCatalogCharges(slug)};}
  if(best.kind==="pouch"){p.lootPouch[slug]--;if(!p.lootPouch[slug])delete p.lootPouch[slug];return{ok:true,charges:accessoryCatalogCharges(slug)};}
  if(best.kind==="stash"){p.supplyStash[slug]--;if(!p.supplyStash[slug])delete p.supplyStash[slug];return{ok:true,charges:accessoryCatalogCharges(slug)};}
  if(best.kind==="supplies"){p.supplies[slug]--;if(!p.supplies[slug])delete p.supplies[slug];return{ok:true,charges:accessoryCatalogCharges(slug)};}
  return false;
}
function stashAccessoryToBag(p,slot){
  const e=p.equip&&p.equip[slot];if(!e||!e.item)return;
  const slug=e.item,ch=e.charges,full=accessoryCatalogCharges(slug);
  p.bag=p.bag||{};p.itemInstances=Array.isArray(p.itemInstances)?p.itemInstances:[];
  if(isChargeStackableAccessory(slug)&&accessoryChargesArePartial(slug,ch)){
    // Parcial: instância isolada — NÃO empilha, NÃO grava ledger.
    p.itemInstances.push({
      id:"srv-"+Date.now().toString(36)+"-"+Math.floor(Math.random()*1e6).toString(36),
      slug,loc:"bag",tier:0,charges:Math.floor(Number(ch)),maxCharges:full,
    });
  }else{
    // Cheio: empilha. Sem ledger compartilhado.
    p.bag[slug]=(Number(p.bag[slug])||0)+1;
  }
  if(e.instId&&Array.isArray(p.itemInstances)){
    p.itemInstances=p.itemInstances.filter((inst)=>!inst||inst.id!==e.instId);
  }
  delete p.equip[slot];
}
function accessoryEquipConfigured(p,slot,slug){
  const cur=p.equip&&p.equip[slot]&&p.equip[slot].item||"";
  if(!slug){if(cur)stashAccessoryToBag(p,slot);return true;}
  if(cur===slug)return true;
  const it=ITEMS[slug];if(!it||!accessoryVocOk(p,it))return false;
  const taken=takeInventoryCount(p,slug);if(!taken||taken.ok===false)return false;
  if(cur)stashAccessoryToBag(p,slot);
  const fromCh=taken&&taken.charges!==undefined?taken.charges:undefined;
  const charges=accessoryChargesOnEquip(p,slug,fromCh);
  p.equip=p.equip||{};p.equip[slot]={item:slug};
  if(charges!=null){p.equip[slot].charges=charges;p.equip[slot].maxCharges=it.charges||charges;}
  return true;
}
function accessoryNormalizeCharges(e,it){
  let n=Math.floor(Number(e.charges));
  if(!Number.isFinite(n))n=Math.floor(Number(it&&it.charges)||0);
  if(n<0)n=0;
  e.charges=n;return n;
}
function accessoryBreak(auth,p,slot,now){
  const e=p.equip&&p.equip[slot];if(!e||!e.item)return;
  const slug=e.item,it=ITEMS[slug],nome=(it&&it.n)||slug,instId=e.instId||null;
  // Supply Analyser: contabiliza ring/amulet consumido e seu custo.
  if(auth&&auth.stats&&it){
    auth.stats.supplyUsed=auth.stats.supplyUsed||{};
    auth.stats.supplyUsed[slug]=(auth.stats.supplyUsed[slug]||0)+1;
    const cost=Number(it.sell)||Number(it.npcSell)||0;
    if(cost>0)auth.stats.supplyCost=(Number(auth.stats.supplyCost)||0)+cost;
  }
  // Só limpa ledger legado deste slug — NÃO apaga bag/stash/outras cópias.
  delete accessoryChargesLedger(p)[slug];
  const decay=it&&(it.decayToSlug||(typeof it.decayTo==="string"?it.decayTo:""));
  if(decay&&ITEMS[decay]){
    if(instId&&Array.isArray(p.itemInstances))
      p.itemInstances=p.itemInstances.filter((inst)=>!inst||inst.id!==instId);
    p.equip[slot]={item:decay,count:1};
  }else{
    delete p.equip[slot];
    if(instId&&Array.isArray(p.itemInstances))
      p.itemInstances=p.itemInstances.filter((inst)=>!inst||inst.id!==instId);
  }
  if(auth){const pos=playerPosition(auth,p);
    auth.events.push({t:"break",item:slug,name:nome,slot,targetId:String(p.id||""),x:pos.x,y:pos.y,screen:true,ts:now||auth.clock,decayTo:decay||""});}
  tryAccessoryHelper(auth,p,now||(auth&&auth.clock)||0);
}
function accessoryConsumeCharge(auth,p,slot,now){
  const e=p.equip&&p.equip[slot];if(!e||!e.item)return false;
  const it=ITEMS[e.item];if(!it||!it.charges)return false;
  if(e.charges===undefined)e.charges=it.charges;
  if(e.maxCharges===undefined)e.maxCharges=it.charges;
  let n=accessoryNormalizeCharges(e,it);
  n-=1;
  if(n<=0){e.charges=0;accessoryBreak(auth,p,slot,now);return true;}
  e.charges=n;return true;
}
function consumeAccessoryHitCharge(auth,p,now){
  if(!p||!p.equip)return;
  for(const slot of ["ring","amulet"]){
    const e=p.equip[slot];if(!e||!e.item)continue;
    const it=ITEMS[e.item];if(!it||it.chargeMode!=="hits"||!it.charges)continue;
    if(accessoryConsumeCharge(auth,p,slot,now))break;
  }
}
function tickAccessoryCharges(auth,p,dt,now){
  if(!p||!p.equip||!(dt>0))return;
  // Migração: saves antigos podem ter collar of plasma no slot fantasma
  // "neck" (o def antigo usava s:"neck"). Move para "amulet" ou bag.
  const neck=p.equip.neck;
  if(neck&&neck.item){
    if(!p.equip.amulet||!p.equip.amulet.item){p.equip.amulet=neck;delete p.equip.neck;}
    else{
      p.bag=p.bag||{};p.itemInstances=Array.isArray(p.itemInstances)?p.itemInstances:[];
      const full=accessoryCatalogCharges(neck.item);
      const ch=neck.charges;
      const partial=full&&ch!==undefined&&Math.floor(Number(ch))>0&&Math.floor(Number(ch))<full;
      let inst=null;
      if(neck.instId)inst=p.itemInstances.find((i)=>i&&i.id===neck.instId)||null;
      if(inst){inst.loc="bag";}
      else if(partial){
        // Carga parcial: instância isolada na bag (não empilha).
        p.itemInstances.push({id:"srv-"+Date.now().toString(36)+"-"+Math.floor(Math.random()*1e6).toString(36),
          slug:neck.item,loc:"bag",tier:0,charges:Math.floor(Number(ch))});
      }else{
        p.bag[neck.item]=(Number(p.bag[neck.item])||0)+(Math.floor(Number(neck.count))||1);
      }
      delete p.equip.neck;
      authSyncBagCountsFromInstances(p);
    }
  }
  for(const slot of ["ring","amulet","boots"]){
    const e=p.equip[slot];if(!e||!e.item)continue;
    const it=ITEMS[e.item];if(!it||!it.charges||it.chargeMode!=="time")continue;
    if(e.charges===undefined)e.charges=it.charges;
    if(e.maxCharges===undefined)e.maxCharges=it.charges;
    let n=accessoryNormalizeCharges(e,it);
    if(n<=0){accessoryBreak(auth,p,slot,now);continue;}
    e._chargeAcc=Math.max(0,Number(e._chargeAcc)||0)+dt;
    while(n>0&&e._chargeAcc>=3000){
      e._chargeAcc-=3000;
      n-=1;
    }
    e.charges=n;
    if(n<=0||(n*3000-e._chargeAcc)<=0){
      e.charges=0;e._chargeAcc=0;accessoryBreak(auth,p,slot,now);
    }
  }
}
function tryAccessoryHelper(auth,p,now){
  if(!p)return false;
  let swapped=tryWeaponSwitch(auth,p,now);
  const helper=p.config&&p.config.equipHelper;if(!helper)return swapped;
  const max=maxStats(p),hpPct=max.hp?(p.hp/max.hp)*100:100;
  for(const slot of ["amulet","ring"]){
    const cfg=helper[slot];if(!cfg||cfg.enabled===false)continue;
    const below=Math.max(1,Math.min(99,Number(cfg.equipBelow)||50));
    const above=Math.max(below,Math.min(99,Number(cfg.restoreAbove)||80));
    if(hpPct<=below&&cfg.emergency)swapped=accessoryEquipConfigured(p,slot,cfg.emergency)||swapped;
    else if(hpPct>=above){
      const cur=p.equip&&p.equip[slot]&&p.equip[slot].item||"";
      if(cfg.normal||cur===cfg.emergency)swapped=accessoryEquipConfigured(p,slot,cfg.normal||"")||swapped;
    }
  }
  return swapped;
}
/* Troca single ⇄ área (paladino): conta monstros vivos na instância e veste a
 * arma configurada — até singleMax → arma single; areaMin+ → arma de área.
 * Preserva instâncias (tier/imbuement) das armas: inst volta com loc="bag" e
 * a nova assume loc="equip:weapon" + equip.instId. */
function weaponSwitchCfg(p){
  const c=p&&p.config&&p.config.weaponSwitch||{};
  const num=(v,d)=>{const n=parseInt(v,10);return Number.isFinite(n)?Math.max(0,Math.min(30,n)):d;};
  return{enabled:!!c.enabled,singleItem:c.singleItem||"",singleMax:num(c.singleMax,2),
    areaItem:c.areaItem||"",areaMin:num(c.areaMin,3)};
}
function weaponSwitchStashCurrent(p){
  const e=p.equip&&p.equip.weapon;if(!e||!e.item)return;
  p.bag=p.bag||{};p.itemInstances=Array.isArray(p.itemInstances)?p.itemInstances:[];
  let inst=null;
  if(e.instId)inst=p.itemInstances.find((i)=>i&&i.id===e.instId)||null;
  if(inst){inst.loc="bag";}
  else if(authItemNeedsBagInstance(e.item)){
    // Arma de imbuement sem instância vinculada: cria uma (preserva a peça).
    p.itemInstances.push({id:"srv-"+Date.now().toString(36)+"-"+Math.floor(Math.random()*1e6).toString(36),
      slug:e.item,loc:"bag",tier:(p.forge&&p.forge[e.item])||0});
  }else{
    p.bag[e.item]=(Number(p.bag[e.item])||0)+1;
  }
  delete p.equip.weapon;
}
function weaponSwitchEquip(p,slug){
  const cur=p.equip&&p.equip.weapon&&p.equip.weapon.item||"";
  if(cur===slug)return true;
  const it=ITEMS[slug];
  if(!it||it.s!=="weapon")return false;
  if(!accessoryVocOk(p,it))return false;
  if(it.lvl&&(Number(p.level)||1)<Number(it.lvl))return false;
  p.bag=p.bag||{};p.lootPouch=p.lootPouch||{};p.supplyStash=p.supplyStash||{};p.supplies=p.supplies||{};
  p.itemInstances=Array.isArray(p.itemInstances)?p.itemInstances:[];
  let inst=null;
  for(const cand of p.itemInstances){
    if(cand&&cand.loc==="bag"&&cand.slug===slug&&(!inst||(Number(cand.tier)||0)>(Number(inst.tier)||0)))inst=cand;
  }
  if(!inst){
    let found=false;
    for(const src of["bag","lootPouch","supplyStash","supplies"]){
      const m=p[src];if(m&&(Number(m[slug])||0)>0){found=true;break;}
    }
    if(!found)return false;
  }
  weaponSwitchStashCurrent(p);
  p.equip=p.equip||{};
  const needsInst=authItemNeedsBagInstance(slug);
  if(inst){
    inst.loc="equip:weapon";
    p.equip.weapon={item:slug,count:1,instId:inst.id};
  }else{
    for(const src of["bag","lootPouch","supplyStash","supplies"]){
      const m=p[src];
      if(m&&(Number(m[slug])||0)>0){m[slug]--;if(!m[slug])delete m[slug];break;}
    }
    if(needsInst){
      // Stack legado de item-instanciado: vira instância ao equipar.
      const ni={id:"srv-"+Date.now().toString(36)+"-"+Math.floor(Math.random()*1e6).toString(36),
        slug,loc:"equip:weapon",tier:(p.forge&&p.forge[slug])||0};
      p.itemInstances.push(ni);
      p.equip.weapon={item:slug,count:1,instId:ni.id};
    }else{
      p.equip.weapon={item:slug,count:1};
    }
  }
  authSyncBagCountsFromInstances(p);
  return true;
}
function tryWeaponSwitch(auth,p,now){
  if(!p||String(p.voc||"")!=="paladin")return false;
  const cfg=weaponSwitchCfg(p);if(!cfg.enabled)return false;
  now=now||(auth&&auth.clock)||0;
  if((p._wsNextTry||0)>now)return false;
  const n=((auth&&auth.mobs)||[]).filter((m)=>m&&m.hp>0).length;
  let want="";
  if(cfg.areaItem&&n>=cfg.areaMin)want=cfg.areaItem;
  else if(cfg.singleItem&&n<=cfg.singleMax)want=cfg.singleItem;
  if(!want)return false;
  const ok=weaponSwitchEquip(p,want);
  if(!ok)p._wsNextTry=now+8000;
  return ok;
}
function magicShieldActive(p,now){
  if(energyRingOn(p))return true;
  return ((Number(p.magicShieldUntil)||0)>now)&&((Number(p.magicShieldPool)||0)>0);
}
function applyMagicShieldPool(p,now,source){
  p.magicShieldCap=magicShieldCapacity(p);p.magicShieldPool=p.magicShieldCap;p.magicShieldUntil=now+60000;
  p.magicShieldFrom=source||"spell";
}
function spellGroupBusy(p,s,now){
  if(!s||!s.grupos)return false;p._groupCd=p._groupCd||{};
  for(const g of Object.keys(s.grupos))if((p._groupCd[g]||0)>now)return true;
  return false;
}
function startSpellCooldown(p,s,now){
  if(!s)return;
  let cd=Number(s.cd||1000);
  const wh=p&&p.wheel?wheelApplySpellBoost(p,s.id):null;
  if(wh&&wh.cooldownMs)cd=Math.max(1000,cd-wh.cooldownMs);
  p._spellCd=p._spellCd||{};p._spellCd[s.id]=now+cd;
  if(s.grupos){p._groupCd=p._groupCd||{};
    for(const g of Object.keys(s.grupos))p._groupCd[g]=now+Number(s.grupos[g]||s.cd||1000);}
}
function tryMagicShieldPotion(auth,item,p,now){
  const voc=String(p.voc||"");if(!/sorcerer|druid/.test(voc))return false;
  if(Number(p.level||1)<MAGIC_SHIELD_POTION_LVL)return false;
  if((Number(p.magicShieldPotionUntil)||0)>now)return false;
  if((Number(p.gold)||0)<MAGIC_SHIELD_POTION_COST)return false;
  p.gold=Math.max(0,(Number(p.gold)||0)-MAGIC_SHIELD_POTION_COST);
  p.magicShieldPotionUntil=now+MAGIC_SHIELD_POTION_CD_MS;
  applyMagicShieldPool(p,now,"potion");
  if(auth&&auth.stats){
    auth.stats.supplyCost=(Number(auth.stats.supplyCost)||0)+MAGIC_SHIELD_POTION_COST;
    auth.stats.supplyUsed=auth.stats.supplyUsed||{};
    auth.stats.supplyUsed["magic-shield-potion"]=(auth.stats.supplyUsed["magic-shield-potion"]||0)+1;
  }
  const pos=playerPosition(auth,p);
  auth.events.push({t:"say",text:"Aaaah...",supply:true,icon:"magic-shield-potion",
    whoId:String(item.id),x:pos.x,y:pos.y,screen:true,ts:now});
  auth.events.push({t:"magic-shield-on",cap:p.magicShieldCap,source:"Magic Shield Potion",
    targetId:String(item.id),x:pos.x,y:pos.y,screen:true,ts:now});
  return true;
}
function tryMagicShield(auth,item,p,now){
  const voc=String(p.voc||"");if(!/sorcerer|druid/.test(voc))return false;
  const cfg=(p.config&&p.config.magicShield)||{};
  const forceOnce=!!cfg.forceOnce;if(cfg.forceOnce)cfg.forceOnce=false;
  const mode=cfg.mode||(cfg.enabled?"hp":"off");
  if(mode==="off"&&!forceOnce)return false;
  const max=maxStats(p),hpPct=max.hp?(p.hp/max.hp)*100:100,mpPct=max.mp?(p.mp/max.mp)*100:0;
  if(!forceOnce&&mode==="hp"&&(mpPct<(Number(cfg.mpAbove)||15)||hpPct>(Number(cfg.hpBelow)||45)))return false;
  if(!forceOnce&&magicShieldActive(p,now)){
    const cap=p.magicShieldCap||magicShieldCapacity(p);
    if((p.magicShieldPool||0)>=cap*0.5)return false;
  }
  if(forceOnce)return tryMagicShieldPotion(auth,item,p,now);
  const s=ALL_SPELLS["utamo-vita"];
  if(s&&Number(p.level||1)>=Number(s.lvl||1)&&p.mp>=Number(s.mana||50)&&
     !((p._spellCd&&p._spellCd["utamo-vita"])>now)&&!spellGroupBusy(p,s,now)){
    p.mp-=Number(s.mana)||50;startSpellCooldown(p,s,now);
    applyMagicShieldPool(p,now,"spell");
    const pos=playerPosition(auth,p);
    auth.events.push({t:"say",text:s.words||"utamo vita",whoId:String(item.id),x:pos.x,y:pos.y,screen:true,ts:now});
    auth.events.push({t:"magic-shield-on",cap:p.magicShieldCap,targetId:String(item.id),x:pos.x,y:pos.y,screen:true,ts:now});
    return true;
  }
  if(cfg.usePotion)return tryMagicShieldPotion(auth,item,p,now);
  return false;
}
function playerResistPct(p,element){
  let total=0;
  for(const slot of Object.keys(p&&p.equip||{})){
    const it=ITEMS[p.equip[slot]&&p.equip[slot].item];
    if(it&&it.res)total+=Number(it.res[element])||0;
  }
  if(WHEEL_FN){
    const r=WHEEL_FN.wheelTotals(p).resist||{};
    total+=Number(r[element])||0;
  }
  return total;
}
function absorbMagicShield(auth,item,p,dmg,now,pos,element){
  if(element==="agony"||dmg<=0||!magicShieldActive(p,now))return dmg;
  if(energyRingOn(p)){
    const mana=Math.min(Math.max(0,Math.floor(p.mp||0)),dmg);if(mana<=0)return dmg;
    p.mp-=mana;const rest=dmg-mana;
    auth.events.push({t:"magic-shield",mana,rest,targetId:String(item.id),x:pos.x,y:pos.y,screen:true,source:"Energy Ring",ts:now});
    return rest;
  }
  const pool=Math.max(0,Math.floor(p.magicShieldPool||0));if(pool<=0)return dmg;
  const absorvido=Math.min(pool,dmg);p.magicShieldPool=pool-absorvido;const rest=dmg-absorvido;
  auth.events.push({t:"magic-shield",mana:absorvido,rest,pool:p.magicShieldPool,cap:p.magicShieldCap||0,
    targetId:String(item.id),x:pos.x,y:pos.y,screen:true,source:"Magic Shield",ts:now});
  if(p.magicShieldPool<=0)p.magicShieldUntil=0;
  return rest;
}
function absorbIncomingDamage(auth,item,p,dmg,now,pos,element,mob){
  dmg=Math.max(0,Math.floor(Number(dmg)||0));
  if(mob&&mob.boss)authMarkBossEngaged(auth); // boss atacando a PT = luta engajada
  if(dmg<=0)return 0;
  /* Hazard (Gnomprona, crystalserver): todo hit do monstro hazard leva
   * damage boost +2%/nível e tem 7,5% de chance de CRIT (+50% de dano
   * +0,25%/nível) com janela de 2s por monstro. */
  if(mob&&Number(mob.hazard)>0){
    const hz=Math.max(0,Math.min(12,Number(mob.hazard)||0));
    dmg=Math.max(0,Math.floor(dmg*(1+hz*0.02)));
    const nowMs=Number(now)||0;
    if(random(auth)<0.075&&Number(mob._hazardCritAt||0)<=nowMs){
      mob._hazardCritAt=nowMs+2000;
      dmg=Math.max(0,Math.floor(dmg*(1.5+Math.max(0,hz-1)*0.0025)));
    }
  }
  const attackerSlug=mob&&mob.slug||null;
  const chDef=charmTotals(p,attackerSlug);
  const dodge=chDef.esquiva+(WHEEL_FN?Number(WHEEL_FN.wheelTotals(p).dodge)||0:0)
    +guildBonusLevel(p,"dodge")*0.1;
  if(dodge>0&&random(auth)*100<dodge){
    auth.events.push({t:"miss",x:pos.x,y:pos.y,reason:"dodge",targetId:String(item.id),screen:true,fx:"poff",ts:now,
      charm:chDef.esquiva>0?"dodge":null,mitigated:Math.max(0,Math.floor(dmg))});
    return 0;
  }
  if(forgeTryRuse(auth,p)){
    auth.events.push({t:"miss",x:pos.x,y:pos.y,dodge:true,ruse:true,targetId:String(item.id),screen:true,ts:now});
    return 0;
  }
  const dazzle=p&&p.buffs&&Number(p.buffs["exana-amp-res"])>now?0.35:0;
  if(dazzle&&random(auth)<dazzle){
    auth.events.push({t:"miss",x:pos.x,y:pos.y,reason:"dazzle",targetId:String(item.id),screen:true,fx:"poff",ts:now});
    return 0;
  }
  if(dmg>0)consumeAccessoryHitCharge(auth,p,now);
  /* Parry (charm, Canary): reflete a % do dano recebido de volta no
   * atacante quando a runa está associada à raça que bateu. */
  if(chDef.reflete>0&&mob&&mob.hp>0){
    const volta=Math.max(1,Math.floor(dmg*chDef.reflete/100));
    mob.hp-=volta;
    auth.events.push({t:"charm",id:"parry",dmg:volta,slug:attackerSlug,
      whoId:String(item.id),x:pos.x,y:pos.y,screen:true,ts:now});
  }
  /* Charms reativos menores (Canary): procs ao sofrer o golpe da raça
   * associada — numb paralisa o agressor, adrenaline dá haste, cleanse
   * remove uma condition negativa. */
  if(chDef.numb>0&&mob&&mob.hp>0&&random(auth)*100<chDef.numb
    &&!(mob.def&&mob.def.imune&&mob.def.imune.indexOf("paralyze")>=0)){
    mob.slowUntil=now+3000;mob.slowMul=0.5;
    auth.events.push({t:"charm",id:"numb",aplicado:1,slug:attackerSlug,
      whoId:String(item.id),x:pos.x,y:pos.y,screen:true,fx:"poff",ts:now});
  }
  if(chDef.adrenaline>0&&random(auth)*100<chDef.adrenaline){
    p.buffs=p.buffs||{};p.buffs["utani-hur"]=now+10000;
    auth.events.push({t:"charm",id:"adrenaline",aplicado:1,slug:attackerSlug,
      whoId:String(item.id),x:pos.x,y:pos.y,screen:true,fx:"haste",ts:now});
  }
  if(chDef.cleanse>0&&p.conditions&&random(auth)*100<chDef.cleanse){
    const neg=Object.keys(p.conditions)[0];
    if(neg){delete p.conditions[neg];
      auth.events.push({t:"charm",id:"cleanse",aplicado:1,removido:neg,slug:attackerSlug,
        whoId:String(item.id),x:pos.x,y:pos.y,screen:true,fx:"holy-effect",ts:now});}
  }
  const st=stanceTotals(p);
  if(st.dmgReceived!==1)dmg=Math.max(0,Math.floor(dmg*st.dmgReceived));
  {
    const incMul=forgeIncomingDamageMul(p,now);
    if(incMul!==1)dmg=Math.max(0,Math.floor(dmg*incMul));
  }
  if(auth.hatred&&mob&&(mob.boss||mob.slug==="hateful-soul")){
    const n=Number(auth.hatred.counters&&auth.hatred.counters[String(item.id)])||0;
    if(n>0)dmg=Math.max(0,Math.floor(dmg*(1+n*0.10)));
  }
  /* Root Deep (Rootkraken): dano SOFRIDO escala counter/100 para
   * qualquer fonte; golpe da Frenzied Plant Thing ainda soma +25 ao
   * contador do alvo (oficial). */
  if(auth.rootkraken&&mob){
    const k=String(item.id);
    const n=Number(auth.rootkraken.counters&&auth.rootkraken.counters[k])||0;
    if(n>0){
      dmg=Math.max(0,Math.floor(dmg*n/RK_COUNTER_START));
      if(mob.slug==="frenzied-plant-thing")
        auth.rootkraken.counters[k]=n+RK_COUNTER_HIT_STEP;
    }
  }
  if(auth.greed&&auth.greed.immune&&mob&&mob.boss)dmg=Math.max(0,Math.floor(dmg*0.7));
  {
    const taintMul=soulwarTaintDamageMultiplier(auth,p);
    if(taintMul!==1)dmg=Math.max(0,Math.floor(dmg*taintMul));
  }
  if(mob&&mob.challengedUntil&&mob.challengedUntil>now)dmg=Math.max(0,Math.floor(dmg*0.8));
  if(mob&&mob.sapStrUntil&&mob.sapStrUntil>now)dmg=Math.max(0,Math.floor(dmg*0.9));
  if(mob&&mob.weakNextUntil){
    if(mob.weakNextUntil>now)dmg=Math.max(0,Math.floor(dmg*0.5));
    delete mob.weakNextUntil;
  }
  if(element!=="agony"){
    const prot=imbProtectionPct(p,element);
    if(prot>0)dmg=Math.max(1,Math.floor(dmg*(1-prot/100)));
    const res=playerResistPct(p,element);
    if(res)dmg=Math.max(1,Math.floor(dmg*(1-res/100)));
    dmg=applyPlayerMitigation(p,element,dmg);
    const def=mob&&preyDefenseBonus(p,mob.slug);
    if(def>0){dmg=Math.max(1,Math.floor(dmg*(1-def/100)));preyDefenseTickOnHit(p,mob.slug);}
    dmg=mantraAbsorve(p,dmg,element);
  }
  let out=absorbMagicShield(auth,item,p,dmg,now,pos,element);
  /* Mana Buffer (15.25, oficial — espelho do cliente em combat.js): um
   * golpe LETAL em Sorcerer/Druid desvia o dano excedente para a MANA —
   * 8 de mana por ponto de vida evitado + taxa de 25% da mana máxima,
   * cobrável uma vez a cada 2s. Se a mana não cobrir, morre normalmente. */
  if(out>0&&(p.voc==="sorcerer"||p.voc==="druid")&&out>=p.hp&&p.hp>0){
    const excesso=out-p.hp+1;
    const taxa=(now-(p.manaBufferAt||0)>=2000)?Math.floor(maxStats(p).mp*0.25):0;
    const custo=excesso*8+taxa;
    if((Number(p.mp)||0)>=custo){
      p.mp-=custo;
      if(taxa)p.manaBufferAt=now;
      auth.events.push({t:"manabuffer",vida:excesso,mana:custo,
        x:pos.x,y:pos.y,targetId:String(item.id),screen:true,ts:now});
      return p.hp-1;   // o caller aplica p.hp-=out → cai exatamente em 1
    }
  }
  return out;
}
function ensureSupplyStats(auth){
  if(!auth)return;
  auth.stats=auth.stats||{};
  auth.stats.supplyUsed=auth.stats.supplyUsed&&typeof auth.stats.supplyUsed==="object"?auth.stats.supplyUsed:{};
  auth.stats.supplyBought=auth.stats.supplyBought&&typeof auth.stats.supplyBought==="object"?auth.stats.supplyBought:{};
  auth.stats.supplyCost=Number(auth.stats.supplyCost)||0;
}
function supplyPriceOf(slug){
  if(SUPPLY_PRICE[slug])return SUPPLY_PRICE[slug];
  const qAmmo=QUIVER_DATA.ammo&&QUIVER_DATA.ammo[slug];
  if(qAmmo&&Number(qAmmo.custo)>0)return Number(qAmmo.custo);
  const it=ITEMS[slug];
  if(it&&Number(it.shotCost)>0)return Number(it.shotCost);
  if(it&&Number(it.buy)>0)return Number(it.buy);
  const pot=POTIONS[slug];
  if(pot){
    const hp=pot.hp?(Number(pot.hp[0])+Number(pot.hp[1]))/2:0,mp=pot.mp?(Number(pot.mp[0])+Number(pot.mp[1]))/2:0;
    return Math.max(20,Math.round(hp*.4+mp*.6));
  }
  return 0;
}
/* Estoque de uma supply = unidades na bag + loot pouch + p.supplies legado
 * (saves ainda não migrados pelo cliente). Supplies são itens reais: compra
 * vai para a bag, loot vai para a pouch (vendida pelo autoseller). */
function authSupplyStock(p,slug){
  if(!p||!slug)return 0;
  return (Number(p.bag&&p.bag[slug])||0)+(Number(p.lootPouch&&p.lootPouch[slug])||0)
    +(Number(p.supplies&&p.supplies[slug])||0);
}
function supplySelected(p,slug){
  if(!slug||!p)return false;
  const cfg=p.config||{};
  // Helper "USANDO" conta mesmo com estoque 0 (auto-compra no uso).
  if(cfg.healSupply===slug||cfg.manaSupply===slug||cfg.shooterRune===slug)return true;
  if(authSupplyStock(p,slug)>0)return true;
  return Array.isArray(cfg.combo)&&cfg.combo.some((slot)=>slot&&slot.kind==="rune"&&slot.id===slug);
}
function recordSupplyUse(auth,slug,cost){
  if(!auth||!slug)return;
  ensureSupplyStats(auth);
  auth.stats.supplyUsed[slug]=(Number(auth.stats.supplyUsed[slug])||0)+1;
  if(cost>0)auth.stats.supplyCost+=cost;
}
function consumeSupply(auth,p,slug){
  if(!slug||!p)return false;
  p.supplies=p.supplies||{};p.bag=p.bag||{};p.lootPouch=p.lootPouch||{};
  const cost=supplyPriceOf(slug);
  if(authSupplyStock(p,slug)<=0){
    /* Estoque zerado: compra a unidade no uso (gold direto, sem criar item —
     * a unidade comprada é gasta na hora, como antes). */
    if(!supplySelected(p,slug)||cost<=0)return false;
    if((Number(p.gold)||0)<cost){
      p._autoHuntSupplyFailure={slug,cost,at:Number(auth&&auth.clock)||Date.now()};
      return false;
    }
    p.gold=Math.max(0,(Number(p.gold)||0)-cost);
    if(auth){ensureSupplyStats(auth);auth.stats.supplyBought[slug]=(Number(auth.stats.supplyBought[slug])||0)+1;}
  }else{
    if((p.supplies[slug]||0)>0){p.supplies[slug]--;if(!p.supplies[slug])delete p.supplies[slug];}
    else if((p.bag[slug]||0)>0){p.bag[slug]--;if(!p.bag[slug])delete p.bag[slug];}
    else if((p.lootPouch[slug]||0)>0){p.lootPouch[slug]--;if(!p.lootPouch[slug])delete p.lootPouch[slug];}
    else return false;
  }
  if(p._autoHuntSupplyFailure&&p._autoHuntSupplyFailure.slug===slug)delete p._autoHuntSupplyFailure;
  recordSupplyUse(auth,slug,cost);
  return true;
}
function ammoCompatible(weaponSlug,ammoIt){return ammoCompatibleWithWeapon(ammoIt,weaponSlug);}
function consumeAmmo(auth,p){
  const shot=consumeDistanceAmmo(auth,p);
  return !!(shot&&shot.ok);
}
function runeAsSpell(slug){
  const raw=Object.assign({},RUNEDATA[slug]||{},RUNES[slug]||{});
  const tipo=raw.tipo;if(!tipo||(tipo!=="attack"&&tipo!=="heal"))return null;
  return {id:slug,name:raw.nome||slug,words:String(raw.nome||slug).toLowerCase(),_rune:true,_runeSlug:slug,
    type:tipo==="heal"?"heal":"attack",element:raw.element||"physical",area:raw.areaNome||raw.area||null,f:raw.f||null,
    cd:raw.cd||2000,needTarget:true,cond:raw.cond,lvl:raw.lvl||1,ml:raw.ml||0,range:6,alvos:raw.area?9:1,
    aggr:tipo==="attack"};
}
function runeReady(p,slug,now){
  const s=runeAsSpell(slug);if(!s||s.type!=="attack")return false;
  if(Number(s.lvl||0)>Number(p.level||1))return false;
  if(s.ml&&Number(p.ml||0)<Number(s.ml))return false;
  if((Number(p._offensiveCd)||0)>now)return false;
  if((Number(p._runeCd)||0)>now)return false;
  if(authSupplyStock(p,slug)>0)return true;
  const cost=supplyPriceOf(slug),selected=supplySelected(p,slug);
  if(selected&&cost>0&&(Number(p.gold)||0)<cost)p._autoHuntSupplyFailure={slug,cost,at:now};
  return selected&&(Number(p.gold)||0)>=cost;
}
function potionAllowed(p,slug,pot){
  if(!pot)return false;
  if((Number(pot.lvl)||1)>Number(p.level||1))return false;
  const vocs=pot.vocs;
  if(Array.isArray(vocs)&&vocs.length&&!authVocAllowed(p,pot))return false;
  return true;
}

/* ---------- Exaltation Forge (Canary / cliente forge.js) ---------- */
/* Helper Forja (VIP) — espelho de forgeHelperAutoRun do cliente: roda as
 * automações de p.config (whitelist via AUTHORITY_CONFIG_EXTRA_FIELDS do
 * pos.cfg do tick) depois de cada ganho de dust/slivers no líder.
 * "forgeAutoDustLimit": gasta dust para +1 dustLimit (custo dustLimit-75,
 * cap 325 — paridade forgeIncreaseDustLimit). "forgeAutoCore": cada lote
 * de 50 slivers vira 1 exalted core (paridade sliversToCore). Dust/slivers/
 * cores são da CONTA (shared): o _forgeDirty flusheia o delta no tick. */
function authForgeHelperAutoRun(leader,auth,stepTs){
  if(!leader||!auth||!accountIsVip(leader))return;
  const cfg=leader.config||{};
  let dustUps=0,cores=0;
  if(cfg.forgeAutoDustLimit){
    leader.dustLimit=Math.max(100,Math.min(325,Math.floor(Number(leader.dustLimit)||100)));
    leader.dust=Math.max(0,Math.floor(Number(leader.dust)||0));
    while(leader.dustLimit<325){
      const cost=Math.max(1,leader.dustLimit-75);
      if(leader.dust<cost)break;
      leader.dust-=cost;leader.dustLimit+=1;dustUps++;
    }
  }
  if(cfg.forgeAutoCore){
    leader.slivers=Math.max(0,Math.floor(Number(leader.slivers)||0));
    while(leader.slivers>=50){leader.slivers-=50;
      leader.exaltedCores=Math.max(0,Math.floor(Number(leader.exaltedCores)||0))+1;cores++;}
  }
  if(dustUps||cores){leader._forgeDirty=1;
    auth.events.push({t:"forge",nome:"helper-forge",dustUps:dustUps,cores:cores,screen:true,ts:stepTs+900});}
}
/* Onslaught (Fatal): chance = tabela weapon[tier] (+ Amplification das boots).
 * Sem tier / T0 → chance 0. NÃO vem de crítico base nem de chance flat.
 * Bônus no golpe: +60% (soma com crítico), igual ao cliente. */
const FORGE_PROC_CHANCES={
  armor:{1:0.50,2:1.03,3:1.62,4:2.28,5:3.00,6:3.78,7:4.62,8:5.52,9:6.48,10:7.51},
  helmet:{1:2.00,2:4.05,3:6.20,4:8.45,5:10.80,6:13.25,7:15.80,8:18.45,9:21.20,10:24.05},
  weapon:{1:0.50,2:1.05,3:1.70,4:2.45,5:3.30,6:4.25,7:5.30,8:6.45,9:7.70,10:9.05},
  legs:{1:0.13,2:0.27,3:0.44,4:0.64,5:0.86,6:1.11,7:1.38,8:1.68,9:2.00,10:2.35},
};
const FORGE_AMPLIFICATION={
  1:2.50,2:5.40,3:9.10,4:13.60,5:18.90,6:25.00,7:31.90,8:39.60,9:48.10,10:57.40,
};
const FORGE_ONSLAUGHT_BONUS_PCT=60;
function forgeFindEquippedInstance(p,slot){
  const eq=p&&p.equip&&p.equip[slot];
  if(!eq||eq.instId==null||eq.instId==="")return null;
  const want=String(eq.instId);
  const list=p.itemInstances||[];
  for(let i=0;i<list.length;i++){
    const inst=list[i];
    if(inst&&String(inst.id)===want)return inst;
  }
  return null;
}
function forgeEquippedTier(p,slot){
  /* Paridade forgeProcChanceForEquipped do cliente: só lê tier da INSTÂNCIA
   * equipada (bloqueia vazamento de p.forge[slug] legado). */
  const eq=p&&p.equip&&p.equip[slot];
  if(!eq||!eq.instId)return 0;
  const inst=forgeFindEquippedInstance(p,slot);
  return inst?Math.max(0,Number(inst.tier)||0):0;
}
function forgeBootAmplificationPct(p){
  const tier=forgeEquippedTier(p,"boots");
  return tier?(FORGE_AMPLIFICATION[tier]||0):0;
}
function forgeProcChanceForEquipped(p,slot){
  const tier=forgeEquippedTier(p,slot);
  if(!tier)return 0;
  if(slot==="boots")return FORGE_AMPLIFICATION[tier]||0;
  const base=(FORGE_PROC_CHANCES[slot]&&FORGE_PROC_CHANCES[slot][tier])||0;
  if(!base)return 0;
  return base*(1+forgeBootAmplificationPct(p)/100);
}
function forgeOnslaughtChancePct(p){
  return forgeProcChanceForEquipped(p,"weapon");
}
function forgeRollOnslaught(auth,p){
  const chance=forgeOnslaughtChancePct(p);
  if(!(chance>0))return false;
  return random(auth)*100<chance;
}
function forgeEnsureMeta(p){
  if(!p._forgeMeta||typeof p._forgeMeta!=="object")p._forgeMeta={};
  return p._forgeMeta;
}
function forgeEnsureAvatar(p){
  p._avatar=p._avatar||{active:false,started:0,duration:7000,damageTakenMul:0.85,critBonusPct:15};
  return p._avatar;
}
function forgeAvatarTick(p,now){
  const av=forgeEnsureAvatar(p);
  now=now||Date.now();
  if(av.active&&now-av.started>=av.duration)av.active=false;
}
function forgeAvatarActive(p,now){
  forgeAvatarTick(p,now||Date.now());
  return !!(p&&p._avatar&&p._avatar.active);
}
function forgeTryRuse(auth,p){
  const chance=forgeProcChanceForEquipped(p,"armor");
  if(!(chance>0))return false;
  return random(auth)*100<chance;
}
function forgeReduceMomentumCooldowns(p,amountMs,now){
  now=now||Date.now();
  const cut=(t)=>{const n=Number(t)||0;return n<=now?n:Math.max(now,n-amountMs);};
  if(p._spellCd)for(const id of Object.keys(p._spellCd))p._spellCd[id]=cut(p._spellCd[id]);
  if(p._groupCd)for(const g of Object.keys(p._groupCd))p._groupCd[g]=cut(p._groupCd[g]);
  if(p._runeCd)p._runeCd=cut(p._runeCd);
  if(p._offensiveCd)p._offensiveCd=cut(p._offensiveCd);
}
function forgeTryMomentum(auth,p,now){
  const chance=forgeProcChanceForEquipped(p,"helmet");
  if(!(chance>0))return false;
  const meta=forgeEnsureMeta(p);
  now=now||Date.now();
  if(now-(meta.lastMomentumRollAt||0)<2000)return false;
  meta.lastMomentumRollAt=now;
  if(random(auth)*100>=chance)return false;
  forgeReduceMomentumCooldowns(p,2000,now);
  return true;
}
function forgeRegisterOffensiveAction(p,now){
  forgeEnsureMeta(p).lastOffensiveActionAt=now||Date.now();
}
function forgeTryTranscendence(auth,p,now){
  const chance=forgeProcChanceForEquipped(p,"legs");
  if(!(chance>0))return false;
  now=now||Date.now();
  const meta=forgeEnsureMeta(p);
  forgeAvatarTick(p,now);
  if(forgeAvatarActive(p,now))return false;
  if(now-(meta.lastTransCheckAt||0)<2000)return false;
  if(!meta.lastOffensiveActionAt||meta.lastOffensiveActionAt<=(meta.lastTransCheckAt||0))return false;
  meta.lastTransCheckAt=now;
  if(random(auth)*100>=chance)return false;
  const av=forgeEnsureAvatar(p);
  av.active=true;av.started=now;
  return true;
}
function forgeTranscendenceDamagePct(p,now){
  return forgeAvatarActive(p,now)?(forgeEnsureAvatar(p).critBonusPct||15):0;
}
function forgeIncomingDamageMul(p,now){
  return forgeAvatarActive(p,now)?(forgeEnsureAvatar(p).damageTakenMul||0.85):1;
}
function forgeEmitBuff(auth,item,p,nome,now){
  const pos=playerPosition(auth,p);
  auth.events.push({t:"buff",nome,x:pos.x,y:pos.y,whoId:String(item&&item.id||p&&p.id||""),
    screen:true,ts:now||auth.clock});
}
function forgeNoteCombatAction(auth,item,p,now,opts){
  if(!p)return;
  now=now||Date.now();
  if(opts&&opts.offensive){
    forgeRegisterOffensiveAction(p,now);
    if(forgeTryTranscendence(auth,p,now))forgeEmitBuff(auth,item,p,"Transcendence",now);
  }
  if(forgeTryMomentum(auth,p,now))forgeEmitBuff(auth,item,p,"Momentum",now);
}
/* Canary: Momentum reduz CD (não multiplica dano). Transcendence = avatar
 * (críticos +15% extra, -15% incoming). Onslaught é Fatal por golpe. */
function forgeDamageMult(){return 1;}
function forgeGuaranteedCrit(p,now){return forgeAvatarActive(p,now);}

/* ---------- conditions (Canary CONDITION_* : 2s/tick, MS absorve DOT) ---------- */
const CONDITION_TURN_MS=2000;
const CONDITIONS={
  poison:{el:"earth",fx:"hit-by-poison",cure:"exana-pox"},
  fire:{el:"fire",fx:"hit-by-fire",cure:"exana-flam"},
  energy:{el:"energy",fx:"energy-damage",cure:"exana-vis"},
  bleed:{el:"physical",fx:"draw-blood",cure:"exana-kor"},
  cursed:{el:"death",fx:"mort-area",cure:"exana-mort"},
  freezing:{el:"ice",fx:"ice-attack",cure:null},
  agony:{el:"agony",fx:"draw-blood",cure:null},
};
function normalizeCondition(tipo){
  const t=String(tipo||"").toLowerCase();
  if(t==="curse"||t==="cursed")return "cursed";
  if(t==="bleeding"||t==="bleed")return "bleed";
  if(t==="electrified"||t==="electrify"||t==="energy")return "energy";
  if(t==="poisoned"||t==="poison")return "poison";
  if(t==="burning"||t==="fire")return "fire";
  if(t==="paralyze"||t==="paralyz"||t==="freezing")return "freezing";
  return CONDITIONS[t]?t:null;
}
function applyCondition(alvo,el,dmg,turns,auth,item){
  const tipo=normalizeCondition(el);if(!alvo||!tipo||!CONDITIONS[tipo])return null;
  if(alvo.hp!==undefined&&alvo.hp<=0)return null;
  alvo.conditions=alvo.conditions||{};
  const existing=alvo.conditions[tipo],hit=Math.max(1,Math.floor(Number(dmg)||0)),dur=Math.max(1,Math.floor(Number(turns)||0));
  if(existing){existing.turns=Math.max(existing.turns,dur);existing.dmg=Math.max(existing.dmg,hit);}
  else alvo.conditions[tipo]={dmg:hit,turns:dur,acc:0};
  if(auth&&item)auth.events.push({t:"player-condition",tipo:tipo,targetId:String(item.id||alvo.id||""),screen:true,ts:auth.clock});
  return tipo;
}
function tickEntityConditions(auth,alvo,kind,item){
  if(!alvo||!alvo.conditions||alvo.hp<=0)return;
  if(alvo.conditions.curse&&!alvo.conditions.cursed){alvo.conditions.cursed=alvo.conditions.curse;delete alvo.conditions.curse;}
  if(alvo.conditions.bleeding&&!alvo.conditions.bleed){alvo.conditions.bleed=alvo.conditions.bleeding;delete alvo.conditions.bleeding;}
  const now=auth.clock,pos=kind==="player"?playerPosition(auth,alvo):entityPosition(alvo,.5,.5);
  for(const tipo of Object.keys(alvo.conditions)){
    const def=CONDITIONS[tipo],co=alvo.conditions[tipo];
    if(!def||!co){delete alvo.conditions[tipo];continue;}
    co.acc=(Number(co.acc)||0)+Math.max(1,Number(auth._stepDt)||AUTH_STEP_MS);
    while(co.acc>=CONDITION_TURN_MS&&co.turns>0&&alvo.hp>0){
      co.acc-=CONDITION_TURN_MS;co.turns--;
      let dmg=Math.max(1,Math.floor(Number(co.dmg)||0));
      if(kind==="player"&&item&&def.el!=="agony")dmg=absorbMagicShield(auth,item,alvo,dmg,now,pos,def.el);
      if(dmg<=0)continue;
      // The Unwelcome: DoT de death também é absorvido (imune + cura 200%).
      if(kind!=="player"&&alvo&&alvo.def&&alvo.def.deathAbsorbs&&(def.el||"physical")==="death"){
        const cap=Number(alvo.def.hp||alvo.maxHp)||0;
        const heal=cap>0?Math.min(dmg*2,Math.max(0,cap-alvo.hp)):dmg*2;
        if(heal>0){
          alvo.hp+=heal;
          auth.events.push({t:"mobheal",heal,x:pos.x,y:pos.y,
            targetId:String(alvo.id),screen:true,absorb:1,ts:now});
        }
        continue;
      }
      alvo.hp=Math.max(0,alvo.hp-dmg);
      if(kind==="player"){
        auth.events.push({t:"taken",dmg,el:def.el,fx:def.fx,condition:tipo,x:pos.x,y:pos.y,
          targetId:String(item&&item.id||""),screen:true,ts:now});
      }else{
        auth.events.push({t:"hit",dmg,el:def.el,fx:def.fx,condition:tipo,x:pos.x,y:pos.y,
          targetId:String(alvo.id),mobId:String(alvo.id),screen:true,ts:now});
      }
    }
    if(co.turns<=0)delete alvo.conditions[tipo];
  }
  if(kind==="player"&&item&&alvo.hp<=0){
    authMarkPlayerDeath(auth,item,now);
    auth.events.push({t:"death",x:pos.x,y:pos.y,targetId:String(item.id),
      permadead:!!item.permadead,screen:true,ts:now});
  }
}
function tickPlayerConditions(auth,p,item){
  tickEntityConditions(auth,p,"player",item||{id:p&&p.id,p});
}
function applyMonsterMeleeCondition(auth,item,p,mob){
  const def=mob&&mob.def||{};
  if(def.meleeCond&&def.meleeCond.tipo){
    const tipo=normalizeCondition(def.meleeCond.tipo);
    if(tipo){
      const dmg=def.meleeCond.dano||Math.max(1,Math.round((Number(def.damage||mob.damage)||10)*.08));
      applyCondition(p,tipo,dmg,4,auth,item);return;
    }
  }
  if(def.poison){
    applyCondition(p,"poison",def.poison.dmg||def.poison,def.poison.turns||4,auth,item);return;
  }
  const porElemento={fire:"fire",energy:"energy",ice:"freezing",death:"cursed"};
  const tipo=porElemento[def.element];
  if(!tipo)return;
  if(random(auth)>0.18)return;
  applyCondition(p,tipo,Math.max(1,Math.round((Number(def.damage||mob.damage)||10)*.08)),4,auth,item);
}
function playerArmor(p){let armor=0;for(const slot of Object.keys(p.equip||{})){const e=p.equip[slot],it=e&&ITEMS[e.item];armor+=Number(it&&(it.armor||it.arm))||0;}return armor;}
/* Import: damage = melee OR max(skills) quando o .lua não tem name="melee"
 * (nagas usam name="combat" -- basic_attack). Nesse caso o golpe extra
 * copiava a magia mais forte e somava no mesmo turno. */
function mobHasExtractedMelee(def){
  def=def||{};
  const dmg=Number(def.damage)||0;
  if(dmg<=0)return false;
  if(def.noMelee)return false;
  if(def.hasMelee)return true;
  const skills=Array.isArray(def.skills)?def.skills:[];
  if(!skills.length)return true;
  let skillMax=0;
  for(const sk of skills)skillMax=Math.max(skillMax,Number(sk.max)||0);
  if(skillMax>0&&dmg===skillMax)return false;
  return true;
}
function skillUsesMeleeBlock(sk){
  if(!sk)return false;
  if((sk.el||"physical")!=="physical")return false;
  if(sk.radius||sk.length||sk.areaPattern)return false;
  const n=String(sk.n||sk.name||"");
  if(n&&n!=="combat")return false;
  return (Number(sk.max)||0)>0;
}
function inferSkillElement(sk){
  const named=String(sk&&(sk.n||sk.name)||"").toLowerCase();
  const el=sk&&sk.el||"physical";
  if(el!=="physical"||!named)return el;
  if(/death|mort/.test(named))return "death";
  if(/water|splash|ice|frost|frigo/.test(named))return "ice";
  if(/fire|flam/.test(named))return "fire";
  if(/energy|electr/.test(named))return "energy";
  if(/earth|poison|stone/.test(named))return "earth";
  if(/holy|holy/.test(named))return "holy";
  return el;
}
function playerMeleeDefense(p){
  let armor=0,defense=0,protection=0;
  const e=p&&p.equip||{};
  for(const slot of Object.keys(e)){
    const it=ITEMS[e[slot]&&e[slot].item];if(!it)continue;
    armor+=Number(it.armor||it.arm)||0;
    protection+=Number(it.prot)||0;
  }
  const shield=e.shield&&ITEMS[e.shield.item],weapon=e.weapon&&ITEMS[e.weapon.item];
  if(shield&&String(shield.t||shield.type||"")!=="quiver"){
    const mag=!!(shield.mag||shield.ml);
    defense+=Math.floor((Number(shield.def||shield.defense)||0)*(mag?1.6:1.3));
  }else if(weapon)defense+=Number(weapon.def||weapon.defense)||0;
  const st=stanceTotals(p);
  let shielding=st.noBlock?0:stanceSkill(p,"shield");
  return {armor,defense,shielding,protection};
}
function mitigateIncoming(auth,raw,p){
  const def=playerMeleeDefense(p);
  const armorRed=def.armor*0.5+random(auth)*def.armor*0.5;
  const blockPower=def.defense*(1+def.shielding/100);
  let dmg=Number(raw)||0;
  dmg-=armorRed;
  if(random(auth)*100<Math.min(65,blockPower*0.6))dmg-=blockPower*(0.4+random(auth)*0.6);
  dmg=Math.max(0,dmg)*(1-Math.min(0.7,def.protection/100));
  if(p&&!stanceTotals(p).noBlock)addSkillTries(p,"shield",Math.max(0,Math.floor(1*instanceSkillMul(auth))));
  return Math.max(0,Math.floor(dmg));
}
function mobMeleeRangeSQM(mob){
  const td=Number(mob&&mob.def&&mob.def.targetDistance)||1;
  if(td>1)return Math.min(7,Math.max(td,4));
  return 1;
}
function mobDamage(auth,mob,p){return mitigateIncoming(auth,(Number(mob.damage)||1)*(.6+random(auth)*.8),p);}
/* Monster spells: geometria Canary (AreaCombat::setupArea) + interval/chance
 * iguais ao combat.js local. Sem isso o servidor spamava skill a cada melee
 * e ignorava onda/explosão/cura de defSkills. */
const SKILL_RADIUS_GRID=[
  [0,0,0,0,0,0,8,0,0,0,0,0,0],[0,0,0,0,8,8,7,8,8,0,0,0,0],[0,0,0,8,7,6,6,6,7,8,0,0,0],
  [0,0,8,7,6,5,5,5,6,7,8,0,0],[0,8,7,6,5,4,4,4,5,6,7,8,0],[0,8,6,5,4,3,2,3,4,5,6,8,0],
  [8,7,6,5,4,2,1,2,4,5,6,7,8],[0,8,6,5,4,3,2,3,4,5,6,8,0],[0,8,7,6,5,4,4,4,5,6,7,8,0],
  [0,0,8,7,6,5,5,5,6,7,8,0,0],[0,0,0,8,7,6,6,6,7,8,0,0,0],[0,0,0,0,8,8,7,8,8,0,0,0,0],
  [0,0,0,0,0,0,8,0,0,0,0,0,0],
];
function skillRadiusValue(dx,dy){const row=SKILL_RADIUS_GRID[dy+6];return row?row[dx+6]||0:0;}
function skillRadiusHas(cx0,cy0,r,px,py){
  const dx=(px|0)-(cx0|0),dy=(py|0)-(cy0|0);
  if(dx<-6||dx>6||dy<-6||dy>6)return false;
  const v=skillRadiusValue(dx,dy);return v>0&&v<=(r|0);
}
function skillRadiusCells(cx0,cy0,r){
  const out=[];r=Math.max(0,r|0);
  for(let dy=-r;dy<=r;dy++)for(let dx=-r;dx<=r;dx++){
    if(dx<-6||dx>6||dy<-6||dy>6)continue;
    const v=skillRadiusValue(dx,dy);if(v>0&&v<=r)out.push({cx:(cx0|0)+dx,cy:(cy0|0)+dy});
  }
  return out;
}
function skillCardinalVec(dir){
  const d=String(dir||"").toLowerCase();
  if(d==="e")return{dx:1,dy:0};
  if(d==="w")return{dx:-1,dy:0};
  if(d==="n")return{dx:0,dy:-1};
  if(d==="s")return{dx:0,dy:1};
  return null;
}
function skillWaveDir(mob,pl,auth){
  // Se há alvo em combate, a magia sai na direção DELE. O mob.dir fica preso
  // no spawn/movimento (bosses parados tipo Jaul/Obujos nascem com dir "w"):
  // usar ele primeiro fazia ondas/beams irem para o lado errado — efeito
  // visual aparecia, mas o dano nunca era contabilizado (nada no alvo).
  if(pl){
    const from=entityGridCell(mob,auth),to=entityGridCell(pl,auth);
    const dx=to.cx-from.cx,dy=to.cy-from.cy;
    if(dx!==0||dy!==0){
      if(Math.abs(dx)>Math.abs(dy))return dx>=0?{dx:1,dy:0}:{dx:-1,dy:0};
      return dy>0?{dx:0,dy:1}:{dx:0,dy:-1};
    }
  }
  const faced=skillCardinalVec(mob&&mob.dir);
  if(faced)return faced;
  const from=entityGridCell(mob,auth),to=entityGridCell(pl,auth);
  const d=spellAreaDirection(from,to);
  return d==="e"?{dx:1,dy:0}:d==="w"?{dx:-1,dy:0}:d==="n"?{dx:0,dy:-1}:{dx:0,dy:1};
}
function skillWaveCells(mob,pl,len,spread,auth){
  const from=entityGridCell(mob,auth);
  const d=skillWaveDir(mob,pl,auth);
  len=Math.max(1,len|0);spread=spread|0;
  if(!spread){
    const aim={cx:from.cx+d.dx,cy:from.cy+d.dy};
    const beam=spellAreaCells(auth,{area:"AREA_BEAM"+len},from,aim);
    if(beam&&beam.length)return beam;
  }
  const out=[],
    cols=spread>0?Math.floor((len-(len%spread))/spread)*2+1:1,
    centro=Math.floor(cols/2);let colSpread=cols;
  for(let y=1;y<=len;y++){
    const dist=len-y+1,minOff=cols-colSpread-centro,maxOff=colSpread-1-centro;
    for(let h=minOff;h<=maxOff;h++)out.push({
      cx:from.cx+d.dx*dist+(d.dy!==0?h:0),cy:from.cy+d.dy*dist+(d.dx!==0?h:0)});
    if(spread>0&&y%spread===0)colSpread--;
  }
  return out;
}
function skillPatternCells(mob,pl,pattern,auth){
  const out=[],from=entityGridCell(mob,auth),d=skillWaveDir(mob,pl,auth);
  for(let step=0;step<(pattern||[]).length;step++)for(const side of pattern[step]||[])
    out.push({cx:from.cx+d.dx*(step+1)+(d.dy!==0?side:0),
      cy:from.cy+d.dy*(step+1)+(d.dx!==0?side:0)});
  return out;
}
function mobSkillRangeSQM(sk,mob){
  if((sk.range||0)>0)return Math.min(7,sk.range);
  if(sk.areaPattern&&sk.areaPattern.length)return sk.areaPattern.length;
  if(sk.length)return sk.length;
  if(sk.radius)return Math.max(1,sk.radius);
  // Sem range declarado: usa o alcance de ATAQUE do proprio monstro
  // (melee = 1 SQM). O "range==0 = sem limite" antigo deixava o hit melee
  // basico acertar o jogador de qualquer distancia.
  if(sk.range===undefined||sk.range===null)return mobMeleeRangeSQM(mob);
  return 1;
}
function mobSkillCells(mob,sk,victim,auth){
  if(sk.areaPattern&&sk.areaPattern.length)return skillPatternCells(mob,victim,sk.areaPattern,auth);
  if(sk.length)return skillWaveCells(mob,victim,sk.length,sk.spread||0,auth);
  if(sk.radius){
    const centro=sk.alvo&&(sk.range||1)>1?victim:mob;
    const cell=entityGridCell(centro,auth);
    return skillRadiusCells(cell.cx,cell.cy,sk.radius);
  }
  return [];
}
function mobSkillHitsTarget(mob,sk,victim,auth){
  const cells=mobSkillCells(mob,sk,victim,auth);
  if(!cells.length)return true;
  const cell=entityGridCell(victim,auth),key=cell.cx+":"+cell.cy;
  return cells.some((c)=>c.cx+":"+c.cy===key);
}
function runMobSkills(auth,mob,victim,now,stepTs,mobHitIdx,dt){
  const def=mob.def||{},skills=Array.isArray(def.skills)?def.skills:[],defS=Array.isArray(def.defSkills)?def.defSkills:[];
  if(!skills.length&&!defS.length)return;
  /* Canary: cada attackSpell do .lua tem o PROPRIO timer (spellBlock.speed)
   * e rola a chance uma vez por intervalo — não no tick do melee. Antes a
   * skill só rolava a cada golpe corpo-a-corpo: int<attackSpeed ficava
   * pela metade da frequência oficial e, ao falhar a chance, re-rolava a
   * cada swing até passar (int>attackSpeed ficava frequente demais).
   * skillAccs acumula dt por skill e consome o intervalo a cada rolagem
   * (pass ou fail) — mesma semântica do chLock, agora para todas. */
  mob.skillAccs=mob.skillAccs||{};
  const stepDt=Math.max(0,Number(dt)||0);
  const accRoll=(key,sk)=>{
    const iv=Math.max(200,Number(sk.int)||2000);
    mob.skillAccs[key]=(Number(mob.skillAccs[key])||0)+stepDt;
    if(mob.skillAccs[key]<iv)return false;
    mob.skillAccs[key]=0;
    return true;
  };
  const dist=authorityVisualDistance(mob,victim,auth);
  const pushFx=(sk)=>{
    const cells=mobSkillCells(mob,sk,victim,auth),el=inferSkillElement(sk),fx=sk.fx||ELEMENT_FX[el]||ELEMENT_FX.physical;
    if(cells.length>1){
      const origin=entityGridCell(mob,auth);
      auth.events.push({t:"areafx",cells,fx,screen:true,sourceId:String(mob.id),
        base:{cx:origin.cx,cy:origin.cy},ts:stepTs+mobHitIdx*200});return;}
    const noAlvo=!!sk.alvo||(Number(sk.range)||1)>1,onde=noAlvo?victim:mob;
    const pos=entityPosition(onde,noAlvo?.13:.5,noAlvo?.6:.5),src=entityPosition(mob,.5,.5);
    auth.events.push({t:"effect",x:pos.x,y:pos.y,fx,screen:true,projectile:noAlvo,sx:src.x,sy:src.y,
      missile:(sk.miss&&(ELEMENT_MISSILE[sk.miss]||sk.miss))||ELEMENT_MISSILE[el]||null,sourceId:String(mob.id),ts:stepTs+mobHitIdx*200});
  };
  const hitPlayer=(item,sk,raw,el)=>{
    if(!item||!item.p||item.p.hp<=0||item.downUntil)return;
    const nome=String(sk.n||sk.name||"");
    const manaDrain=/mana\s*drain|manadrain/i.test(nome)||el==="manadrain";
    const lifeDrain=/life\s*drain|lifedrain/i.test(nome)||el==="lifedrain";
    const pos=entityPosition(item,.13,.6),source=entityPosition(mob,.5,.5);
    let dmg=Math.max(0,Math.floor(raw||0));
    if(manaDrain){
      const mana=Math.min(Math.max(0,Math.floor(item.p.mp||0)),dmg);
      item.p.mp=Math.max(0,(item.p.mp||0)-mana);
      auth.events.push({t:"taken",dmg:mana,x:pos.x,y:pos.y,targetId:String(item.id),
        sx:source.x,sy:source.y,sourceId:String(mob.id),el:"manadrain",screen:true,fx:sk.fx||ELEMENT_FX.manadrain,
        projectile:!!sk.miss,missile:(sk.miss&&(ELEMENT_MISSILE[sk.miss]||sk.miss))||ELEMENT_MISSILE.manadrain,ts:stepTs+mobHitIdx*200});
      return;
    }
    if(el!=="agony"&&skillUsesMeleeBlock(sk))dmg=mitigateIncoming(auth,dmg,item.p);
    dmg=absorbIncomingDamage(auth,item,item.p,dmg,now,pos,el==="agony"?"agony":el,mob);
    if(dmg>0&&mob.def)item.p._lastHitBy=mob.def.name||mob.slug||null;
    item.p.hp-=dmg;
    if(lifeDrain&&dmg>0)mob.hp=Math.min(mob.maxHp||mob.hp,mob.hp+dmg);
    auth.events.push({t:"taken",dmg:dmg,x:pos.x,y:pos.y,targetId:String(item.id),
      sx:source.x,sy:source.y,sourceId:String(mob.id),el:el,screen:true,fx:sk.fx||ELEMENT_FX[el]||ELEMENT_FX.physical,
      projectile:!!sk.miss,missile:(sk.miss&&(ELEMENT_MISSILE[sk.miss]||sk.miss))||null,ts:stepTs+mobHitIdx*200});
    if(item.p.hp<=0){authMarkPlayerDeath(auth,item,now);
      auth.events.push({t:"death",x:pos.x,y:pos.y,targetId:String(item.id),
        permadead:!!item.permadead,screen:true,ts:stepTs+mobHitIdx*200});}
  };
  for(let i=0;i<defS.length;i++){
    const sk=defS[i],key="d"+i;
    if(!accRoll(key,sk))continue;
    if(random(auth)*100>=(sk.ch===undefined?15:sk.ch))continue;
    if(sk.n==="healing"){
      if(mob.maxHp&&mob.hp>=mob.maxHp)continue;
      const cura=sk.min<sk.max?roll(auth,Number(sk.min)||0,Number(sk.max)||0):Number(sk.min)||0;
      if(!cura)continue;
      mob.hp=Math.min(mob.maxHp||(mob.hp+cura),mob.hp+cura);
      const pos=entityPosition(mob,.5,.5);
      auth.events.push({t:"mobheal",heal:cura,x:pos.x,y:pos.y,targetId:String(mob.id),
        fx:sk.fx||"magic-green",screen:true,ts:stepTs+mobHitIdx*200});
    }
  }
  for(let i=0;i<skills.length;i++){
    const sk=skills[i],key="s"+i,nomeFx=sk.n||"";
    if(!accRoll(key,sk))continue;
    if(/invisib/i.test(nomeFx))continue;
    if(/summon/i.test(nomeFx)){
      // Summon genérico do Canary (ex.: Leiden invoca 1-2 Barkless Fanatic).
      // O skill carrega summonSlug/summonCount quando o import encontra o
      // <summon name="..."/> no XML do monstro.
      // summonSlugs + summonMax (ex.: Drume alterna entre os 3 oficiais e
      // mantém no máximo 1 vivo) — paridade do cliente (combat.js).
      const slugs=sk.summonSlugs&&sk.summonSlugs.length?sk.summonSlugs:(sk.summonSlug?[sk.summonSlug]:[]);
      const valid=slugs.filter((s)=>monsterDef(s));
      if(valid.length){
        if(random(auth)*100>=(sk.ch===undefined?15:sk.ch))continue;
        const cap=Number(sk.summonMax)||0;
        let count=Math.max(1,Number(sk.summonCount)||1);
        if(cap>0){
          const current=(auth.mobs||[]).filter((m2)=>m2&&m2.hp>0&&
            valid.indexOf(m2.slug)!==-1).length;
          count=Math.min(count,cap-current);
        }
        const w=Number(auth.gridW)||30,h=Number(auth.gridH)||30;
        const bx=Number.isFinite(Number(mob.cx))?Number(mob.cx):Math.floor(w/2);
        const by=Number.isFinite(Number(mob.cy))?Number(mob.cy):Math.floor(h/2);
        for(let n=0;n<count;n++){
          const slug=valid.length>1?valid[Math.floor(random(auth)*valid.length)]:valid[0];
          const add=makeMob(auth,String(slug),false);
          if(!add)break;
          add.summoned=true;
          const cell=claimSpawnCell(auth,bx+((n%3)-1),by+Math.floor(n/3));
          add.cx=cell.cx;add.cy=cell.cy;
          add.x=(add.cx+.5)/w;add.y=(add.cy+.5)/h;add.sx=add.x;add.sy=add.y;
          auth.mobs=auth.mobs||[];auth.mobs.unshift(add);
          auth.events=auth.events||[];
          auth.events.push({t:"spawn",slug:String(slug),x:add.x,y:add.y,
            targetId:String(add.id),screen:true,ts:stepTs});
        }
      }
      continue;
    }
    if(/challenge|outfit|skill reducer|cancel invisib/i.test(nomeFx))continue;
    if(!sk.cond&&!sk.campo&&!((sk.max||0)>0)){
      if(/electrif/i.test(nomeFx))sk.cond="energy";
      else if(/paralyz/i.test(nomeFx))sk.cond="freezing";
    }
    if(dist>mobSkillRangeSQM(sk,mob))continue;
    /* Chance única por intervalo: accRoll já consumiu o período — falhar a
     * chance adia para o próximo intervalo (comportamento oficial). */
    if(random(auth)*100>=(sk.ch===undefined?15:sk.ch))continue;
    const el=inferSkillElement(sk);
    pushFx(sk);
    if(!((sk.max||0)>0)){
      const tipo=sk.campo||sk.cond;
      if(tipo&&mobSkillHitsTarget(mob,sk,victim,auth)){
        const danoC=sk.condDano||Math.max(1,Math.round((Number(mob.damage)||10)*.1));
        applyCondition(victim.p,tipo,danoC,4,auth,victim);
      }
      continue;
    }
    let raw=sk.min<sk.max?roll(auth,Number(sk.min)||0,Number(sk.max)||0):Number(sk.min)||0;
    /* Avatar do Adventurer Group: crítico em todos os ataques (incl. skills). */
    if(mob.critAll)raw=Math.round(raw*1.3);
    const cells=mobSkillCells(mob,sk,victim,auth);
    const victims=cells.length?(auth.players||[]).filter((item)=>item.p&&item.p.hp>0&&!item.downUntil&&mobSkillHitsTarget(mob,sk,item,auth)):[victim];
    for(const item of victims)hitPlayer(item,sk,raw,el);
    const campo=sk.campo||sk.cond;
    if(campo&&raw>0)for(const item of victims)applyCondition(item.p,campo,Math.max(1,Math.floor(raw*.1)),4,auth,item);
  }
}
function syncPlayerProgress(p){
  if(!p)return p;
  p.level=Math.max(1,Number(p.level)||1);
  p.exp=Math.max(0,Number(p.exp)||0);
  const floor=expForLevel(p.level);
  if(p.exp<floor)p.exp=floor;
  while(p.exp>=expForLevel(p.level+1))p.level++;
  return p;
}
function addExp(p,amount){
  syncPlayerProgress(p);
  const before=p.level;
  p.exp+=Math.max(0,Math.floor(amount));
  while(p.exp>=expForLevel(p.level+1))p.level++;
  const max=maxStats(p);
  if(p.level>before){p.hp=max.hp;p.mp=max.mp;}
  else{p.hp=Math.min(max.hp,Math.max(0,Number(p.hp)||0));p.mp=Math.min(max.mp,Math.max(0,Number(p.mp)||0));}
}
function applyPvpLoss(p,source){const rate=source==="player-raid"?.08:.03,loss=Math.floor(Math.max(0,Number(p.exp)||0)*rate);p.exp=Math.max(0,(Number(p.exp)||0)-loss);return loss;}
/* Instâncias PVP do idle: +25% EXP/loot/skills, chance extra de Influenced/
 * Fiendish, e raiders reais podem ferir quem não é aliado da party. Non-PVP
 * nunca aplica dano jogador→jogador. Membros da mesma party nunca FF. */
function isPvpInstance(auth){return !!(auth&&(auth.pvp||auth.instanceMode==="pvp"));}
function instanceRewardMul(auth){return isPvpInstance(auth)?1.25:1;}
function instanceSkillMul(auth){return Number(auth&&auth.skillMul)||instanceRewardMul(auth);}
function playerPartyKey(item){
  if(!item)return "";
  if(item.raidHostile||item.hostile)return "raid:"+String(item.id);
  if(item.partyKey!==undefined&&item.partyKey!==null)return String(item.partyKey);
  return "party";
}
function playersAreAllies(a,b){
  if(!a||!b)return true;
  if(String(a.id)===String(b.id))return true;
  if(a.raidHostile||b.raidHostile||a.hostile||b.hostile)return false;
  return playerPartyKey(a)===playerPartyKey(b);
}
function canPlayerDamagePlayer(auth,attacker,victim){
  if(!auth||!attacker||!victim||!victim.p)return false;
  if(String(attacker.id)===String(victim.id))return false;
  if(!(victim.p.hp>0)||victim.downUntil)return false;
  if(!isPvpInstance(auth))return false;
  if(playersAreAllies(attacker,victim))return false;
  // Safezones de batalha em modo PZ (Ankrahmun): dentro de QUALQUER sz
  // ninguém ataca nem é atacado. Em Venore (invasion) o combate é livre.
  if(auth.pvpBattle&&auth.pvpBattle.pz&&
     (pvpBattleInAnySafezone(auth,attacker)||pvpBattleInAnySafezone(auth,victim)))return false;
  return true;
}
function livingHostilePlayers(auth,attacker){
  return (auth.players||[]).filter((item)=>canPlayerDamagePlayer(auth,attacker,item));
}
function playerReviveDelay(p, now) {
  return (Number(p && p.vipUntil) || 0) > (Number(now) || Date.now()) ? 15000 : 30000;
}
function playerCombatProxy(item){
  const proxy={
    id:String(item.id),slug:"player",_playerEnt:item,
    cx:item.cx,cy:item.cy,x:item.x,y:item.y,sx:item.sx,sy:item.sy,
    def:{name:(item.p&&item.p.name)||"Player",race:"blood"},
    greedImmune:false,qteImmune:false
  };
  /* Batalha de guild: ataques/spells/runas chegam pelo proxy. O HP é exposto
   * na escala "sem redução" (hp/0.65): o código genérico faz max(0,hp-dmg)
   * e decide a letalidade certo; o setter converte de volta = dano ×0.65.
   * (Reduzir depois do clamp deixava o alvo eternamente com 1 HP.) */
  const inBattle=()=>!!(proxy._auth&&proxy._auth.pvpBattle);
  Object.defineProperty(proxy,"hp",{
    get(){const hp=Math.max(0,Number(item.p&&item.p.hp)||0);return inBattle()?hp/PVP_BATTLE_DMG_MUL:hp;},
    set(v){
      const prev=Math.max(0,Number(item.p&&item.p.hp)||0),raw=Math.max(0,Number(v)||0);
      let next=raw;
      if(inBattle())next=raw<=0?0:Math.min(prev,Math.max(0,Math.round(raw*PVP_BATTLE_DMG_MUL)));
      // credita dano/kill/frag (antes só o caminho direto applyPlayerPvpDamage contava).
      const battle=inBattle()&&next<prev;
      item.p.hp=next;
      if(proxy._auth&&next<prev)proxy._auth.lastDamageSource="player-raid";
      if(next<=0&&prev>0){
        const at=Number(proxy._auth&&proxy._auth.clock)||Number(item._pvpDeathAt)||Date.now();
        if(proxy._auth)authMarkPlayerDeath(proxy._auth,item,at);
        else{item.p.blessed=false;item.downUntil=at+playerReviveDelay(item.p,at);}
        if(proxy._auth){
          const pos=entityPosition(item,.13,.6);
          proxy._auth.events=proxy._auth.events||[];
          proxy._auth.events.push({t:"death",x:pos.x,y:pos.y,targetId:String(item.id),
            permadead:!!item.permadead,screen:true,pvp:true,ts:at});
        }
      }
      if(battle){
        if(prev>next)item.p._lastHitBy=(proxy._attacker&&proxy._attacker.p&&proxy._attacker.p.name)||"Player";
        pvpBattleCredit(proxy._auth,proxy._attacker,item,prev-next);
      }
    },
    configurable:true
  });
  Object.defineProperty(proxy,"maxHp",{get(){const m=maxStats(item.p).hp;return inBattle()?m/PVP_BATTLE_DMG_MUL:m;},configurable:true});
  return proxy;
}
function combatLivingFor(auth,attacker){
  const mobs=(auth.mobs||[]).filter((m)=>m&&m.hp>0);
  const hostiles=livingHostilePlayers(auth,attacker).map((item)=>{
    const proxy=playerCombatProxy(item);
    proxy._auth=auth;proxy._attacker=attacker;
    item._pvpDeathAt=Number(auth&&auth.clock)||Date.now();
    return proxy;
  });
  return mobs.concat(hostiles);
}
function markPlayerRaidDamage(auth,tgt){
  if(tgt&&tgt._playerEnt)auth.lastDamageSource="player-raid";
}
function applyPlayerPvpDamage(auth,attacker,victim,rawDmg,el,now){
  if(!canPlayerDamagePlayer(auth,attacker,victim))return 0;
  now=Number(now)||Number(auth.clock)||Date.now();
  let dmg=Math.max(0,Math.floor(Number(rawDmg)||0));
  const pos=entityPosition(victim,.13,.6),source=entityPosition(attacker,.13,.6);
  const element=el||"physical";
  if(element==="physical")dmg=mitigateIncoming(auth,dmg,victim.p);
  dmg=absorbIncomingDamage(auth,victim,victim.p,dmg,now,pos,element,null);
  // Batalha de guild: dano PvP reduzido em 35% (regra do warzone).
  if(auth.pvpBattle)dmg=Math.max(0,Math.floor(dmg*PVP_BATTLE_DMG_MUL));
  if(dmg>0)victim.p._lastHitBy=(attacker&&attacker.p&&attacker.p.name)||"Player";
  victim.p.hp=Math.max(0,(Number(victim.p.hp)||0)-dmg);
  // PvP AI FASE 2: memória de dano recente (janela 6s) pra percepção.
  if(auth.pvpBattle&&dmg>0)PVP_AI.pvpAiNoteDamage(victim,dmg,attacker&&attacker.id,now);
  if(auth.pvpBattle)pvpBattleCredit(auth,attacker,victim,dmg);
  auth.lastDamageSource="player-raid";
  auth.events=auth.events||[];
  auth.events.push({t:"taken",dmg,x:pos.x,y:pos.y,targetId:String(victim.id),
    sx:source.x,sy:source.y,sourceId:String(attacker.id),el:element,screen:true,pvp:true,ts:now});
  if(victim.p.hp<=0){authMarkPlayerDeath(auth,victim,now);
    auth.events.push({t:"death",x:pos.x,y:pos.y,targetId:String(victim.id),
      permadead:!!victim.permadead,screen:true,pvp:true,ts:now});}
  return dmg;
}
/* ===================== GUILD PvP BATTLE =====================
 * auth.pvpBattle: instância compartilhada de guerra guild-vs-guild.
 * Dois times (1/2) com safezones PZ próprias. Mapas "frags" (Ankrahmun:
 * alvo 100 frags) e "control" (Venore: segundos de domínio da área de
 * controle). Fim do tempo: maior placar vence, empate sem prorrogação.
 * Dano jogador→jogador reduzido em 35%, sem perda de XP/loot — a aposta
 * da guild é a penalidade. Morto renasce na própria sz em ~10s. */
const PVP_BATTLE_DMG_MUL=0.65;
const PVP_WALL_MS=14000;            // muro dura 14–20s (roll 0–6s em cima)
const PVP_WALL_CALL_TTL=6000;       // chamada de muro expira se ninguém castar
const PVP_WALL_MAX_PER_ACC=10;      // muros vivos simultâneos por conta
const PVP_REGROUP_CALL_TTL=2000;    // chamada de regroup expira rápido (clique único)
const PVP_REGROUP_CD_FREE=60000;    // cooldown do botão REGROUP — conta free
const PVP_REGROUP_CD_VIP=10000;     // cooldown do botão REGROUP — conta VIP
const PVP_REGROUP_ACTIVE_MS=8000;   // janela em que a ordem de convergir vale
/* Alcance máximo de runa na guerra (runes.json não tem campo range) —
 * balance: 10 SQM em cada direção (SD, paralyze, runas de área, wall). */
const PVP_BATTLE_RUNE_RANGE=10;
/* Guerra de guild: Royal Paladin (bolt/crossbow + spells de distância)
 * tem alcance PvP de ATÉ 10 SQM — pedido de balance. */
const PVP_BATTLE_RP_RANGE=10;
/* Exura sio/gran sio/mas res na guerra: 10 SQM de alcance (antes não
 * havia gate — o sio cruzava o mapa inteiro). */
const PVP_BATTLE_SIO_RANGE=10;
/* TARGET OFF efetivo: o flag próprio do char OU a flag do time — esta
 * alcança chars AFK (AI_HARD) de contas aliadas; o painel do líder não
 * desarma chars HUMANOS de outras contas (autonomia preservada). */
function pvpAttackOffEff(auth,item){
  if(item&&item._pvpAttackOff)return true;
  const pb=auth&&auth.pvpBattle,t=item?pvpBattleTeamOf(item):0;
  return !!(t&&pb&&pb.teams&&pb.teams[t]&&pb.teams[t].attackOff&&
    item&&item._aiCtl&&item._aiCtl.mode==="AI_HARD");
}
/* O líder só designa alvo a até 11 sqm do próprio char (meia FOV). */
const PVP_BATTLE_TARGET_RANGE=11;
/* Formação: o time acompanha o líder a até 5 sqm. */
const PVP_BATTLE_FOLLOW_RANGE=5;
const PVP_BATTLE_RESPAWN_MS=10000;
/* Paralyze de guerra: trava o passo do alvo (movimento — cast/arma seguem). */
const PVP_BATTLE_PARALYZE_MS=4000;
/* Prioridades forçadas por vocação (botões do painel PvP):
 * sorcerer UE → runas de área antes da SD; paladin xbow → exori con/gran con;
 * paladin bow → magia de área + hit de diamond arrow (a munição já respinga). */
const PVP_UE_RUNES=["thunderstorm-rune","avalanche-rune","great-fireball-rune"];
const PVP_PRIO_XBOW=["exori-gran-con","exori-con"];
const PVP_PRIO_BOW=["exevo-mas-san"];
const PVP_CTRL_MODES={ue:1,sd:1,paralyze:1,heal:1,bow:1,xbow:1};
function sanitizePvpCtrl(raw){
  if(!raw||typeof raw!=="object")return null;
  const mode=PVP_CTRL_MODES[String(raw.mode||"")]?String(raw.mode):"sd";
  return {chase:raw.chase===undefined?true:!!raw.chase,mode};
}
/* Mesma janela de prontidão do combo — spell liberada p/ prioridade de guerra. */
function pvpSpellReady(p,s,now){
  if(!s||(s.type!=="attack"&&!s.aggr))return false;
  if(s.stance)return false;
  if(!spellAllowedForVoc(s,p.voc))return false;
  if(Number(s.lvl||0)>Number(p.level||1))return false;
  if(s.ml&&Number(p.ml||0)<Number(s.ml))return false;
  if(Number(s.mana||0)>Number(p.mp||0))return false;
  if((Number(p._offensiveCd)||0)>(now||0))return false;
  if((p._spellCd&&p._spellCd[s.id])>(now||0))return false;
  if(s.grupos){p._groupCd=p._groupCd||{};
    for(const g of Object.keys(s.grupos))if((p._groupCd[g]||0)>(now||0))return false;}
  return true;
}
function pvpPrioritySpell(p,sids,now){
  for(const id of sids||[]){const s=ALL_SPELLS[String(id)];
    if(s&&pvpSpellReady(p,s,now))return s;}
  return null;
}
/* UE: sorcerer em modo "ue" gasta as runas de área na ordem antes da SD. */
function pvpTryUeRunes(auth,item,p,now,primary,living,visualTs){
  for(const id of PVP_UE_RUNES){
    if(!runeUsable(p,id,now))continue;
    if(tryUseRune(auth,item,p,now,id,primary,living,visualTs))return true;
  }
  return false;
}
/* PARALYZE: druida em modo "paralyze" trava o alvo chamado do time
 * (alcance de runa, sem desperdiçar em quem já está paralisado). */
function pvpTryParalyze(auth,item,p,now,living,visualTs){
  const pb=auth&&auth.pvpBattle;if(!pb)return false;
  const t=pvpBattleTeamOf(item);
  const tid=String((pb.teams&&pb.teams[t]&&pb.teams[t].targetId)||"");
  if(!tid)return false;
  const ent=(auth.players||[]).find((o)=>o&&String(o.id)===tid&&o.p&&o.p.hp>0&&!o.downUntil);
  if(!ent)return false;
  const _f=entityGridCell(item,auth),_t=entityGridCell(ent,auth);
  if(chebyshevCells(_f,_t)>PVP_BATTLE_RUNE_RANGE||
    !pvpLosClear(auth,_f.cx,_f.cy,_t.cx,_t.cy))return false;
  if(Number(ent._pvpParalyzeUntil||0)>now+1500)return false;
  if(!runeUsable(p,"paralyze-rune",now))return false;
  const rd=RUNEDATA["paralyze-rune"];if(!rd)return false;
  if(!consumeSupply(auth,p,"paralyze-rune"))return false;
  const cd=Number(rd.cd||6000);
  p._runeCd=now+cd;p._offensiveCd=now+2000;p._lastRuneId="paralyze-rune";
  p._groupCd=p._groupCd||{};
  const group=String(rd.grupo||rd.group||"support");
  p._groupCd[group]=now+Number(rd.gcd||2000);
  p._groupCd["1"]=Math.max(p._groupCd["1"]||0,now+2000);
  ent._pvpParalyzeUntil=now+PVP_BATTLE_PARALYZE_MS;
  const src=playerPosition(auth,p),dst=playerPosition(auth,ent.p);
  auth.events.push({t:"effect",fx:"magic-red",x:dst.x,y:dst.y,screen:true,ts:visualTs+20});
  auth.events.push({t:"say",text:"paralyze rune",icon:"paralyze-rune",whoId:String(item.id),x:src.x,y:src.y,screen:true,ts:visualTs+40});
  return true;
}
/* Equip de guerra (paladin, botões BOW/XBOW): troca pra melhor arma
 * compatível que o char TEM (bag, instâncias, loot pouch, supply stash,
 * supplies — nunca cria item), garante quiver e seta a melhor munição
 * do tipo: diamond arrow / spectral bolt (ou a melhor que o nível
 * permite). Memoiza só no SUCESSO — falha re-tenta a cada 3s (ex.: item
 * chegou na pouch depois). Sem arma do tipo: evento pvp-equip-fail. */
const PVP_EQUIP_SOURCES=["bag","lootPouch","supplyStash","supplies"];
const PVP_EQUIP_RETRY_MS=3000;
function pvpEquipHas(p,slug){
  for(const src of PVP_EQUIP_SOURCES){const m=p[src];if(m&&(Number(m[slug])||0)>0)return true;}
  return (p.itemInstances||[]).some((i)=>i&&i.slug===slug&&i.loc==="bag");
}
function pvpEquipTake(p,slug){
  const inst=(p.itemInstances||[]).filter((i)=>i&&i.slug===slug&&i.loc==="bag")
    .sort((x,y)=>(Number(y.tier)||0)-(Number(x.tier)||0))[0];
  if(inst)return inst;
  for(const src of PVP_EQUIP_SOURCES){const m=p[src];
    if(m&&(Number(m[slug])||0)>0){m[slug]--;if(!m[slug])delete m[slug];
      if(authItemNeedsBagInstance(slug)){const ni={id:"srv-"+Date.now().toString(36)+"-"+
        Math.floor(Math.random()*1e6).toString(36),slug,loc:"bag",tier:(p.forge&&p.forge[slug])||0};
        (p.itemInstances=p.itemInstances||[]).push(ni);return ni;}
      return true;}}
  return null;
}
function pvpEquipStash(p,slot){
  const e=p.equip&&p.equip[slot];if(!e||!e.item)return;
  const inst=e.instId&&(p.itemInstances||[]).find((x)=>x&&String(x.id)===String(e.instId));
  if(inst)inst.loc="bag";
  else if(authItemNeedsBagInstance(e.item))(p.itemInstances=p.itemInstances||[]).push({id:"srv-"+
    Date.now().toString(36)+"-"+Math.floor(Math.random()*1e6).toString(36),slug:e.item,loc:"bag",
    tier:(p.forge&&p.forge[e.item])||0});
  else{p.bag=p.bag||{};p.bag[e.item]=(Number(p.bag[e.item])||0)+1;}
  delete p.equip[slot];
}
function pvpEquipPut(p,slot,slug,got){
  p.equip=p.equip||{};
  if(got&&typeof got==="object"){got.loc="equip:"+slot;p.equip[slot]={item:slug,count:1,instId:got.id};}
  else p.equip[slot]={item:slug,count:1};
}
/* Melhor munição do tipo que o nível permite — prioridade explícita
 * diamond arrow / spectral bolt (topo), depois maior ataque. */
function pvpBestAmmo(p,kind){
  const top=kind==="arrow"?"diamond-arrow":"spectral-bolt",lvl=Number(p.level)||1;
  const okLvl=(slug)=>{const it=ITEMS[slug];return it&&(Number(it.lvl!==undefined?it.lvl:it.level)||0)<=lvl;};
  if(okLvl(top))return top;
  let best=null,bestAtk=-1;
  for(const slug of Object.keys(ITEMS)){const it=ITEMS[slug];
    if(!it||(it.s!=="ammo"&&it.type!=="ammo"&&it.t!=="ammo"))continue;
    if(ammoKindOf(it)!==kind||!okLvl(slug))continue;
    const atk=Number(it.atk)||0;if(atk>bestAtk){bestAtk=atk;best=slug;}}
  return best||(kind==="arrow"?"arrow":"bolt");
}
function pvpEquipPreset(auth,item,p,now){
  const mode=String((item._pvpCtrl&&item._pvpCtrl.mode)||"");
  now=Number(now)||Number(auth&&auth.clock)||Date.now();
  if(item._pvpEquipMode===mode)return;
  if(item._pvpEquipFailMode===mode&&(Number(item._pvpEquipRetryAt)||0)>now)return;
  if(mode!=="bow"&&mode!=="xbow"){item._pvpEquipMode=mode;return;}
  if(CanaryVocation.baseVocName(p.voc)!=="paladin"){item._pvpEquipMode=mode;return;}
  const kind=mode==="bow"?"arrow":"bolt",lvl=Number(p.level)||1;
  const usable=(slug)=>{const it=ITEMS[slug];
    if(!it||(it.type!=="distance"&&it.t!=="distance"))return false;
    if(weaponAmmoKind(it,slug)!==kind)return false;
    return (Number(it.lvl||it.level)||0)<=lvl;};
  const score=(slug)=>{const it=ITEMS[slug]||{};return (Number(it.atk)||0)*1000+(Number(it.lvl||it.level)||0);};
  const wp=p.equip&&p.equip.weapon;
  const cands=new Set();
  if(wp&&wp.item&&usable(wp.item))cands.add(wp.item);
  for(const src of PVP_EQUIP_SOURCES)for(const slug of Object.keys(p[src]||{}))
    if((Number(p[src][slug])||0)>0&&usable(slug))cands.add(slug);
  for(const inst of p.itemInstances||[])if(inst&&inst.loc==="bag"&&usable(inst.slug))cands.add(inst.slug);
  const src=playerPosition(auth,p);
  if(!cands.size){
    item._pvpEquipFailMode=mode;item._pvpEquipRetryAt=now+PVP_EQUIP_RETRY_MS;
    if(item._pvpEquipFailNotified!==mode){item._pvpEquipFailNotified=mode;
      auth.events.push({t:"pvp-equip-fail",whoId:String(item.id),mode,
        name:String(p.name||""),accId:Number(item.accountId||p.accountId)||0,ts:now,screen:true});}
    return;
  }
  const best=[...cands].sort((x,y)=>score(y)-score(x))[0];
  if(String(wp&&wp.item)!==best){
    const got=pvpEquipTake(p,best);
    if(!got){item._pvpEquipFailMode=mode;item._pvpEquipRetryAt=now+PVP_EQUIP_RETRY_MS;return;}
    pvpEquipStash(p,"weapon");
    pvpEquipPut(p,"weapon",best,got);
    auth.events.push({t:"say",text:String((ITEMS[best]&&ITEMS[best].n)||best).toLowerCase(),
      whoId:String(item.id),x:src.x,y:src.y,screen:true,ts:now});
  }
  // Quiver: munição exige quiver no slot do escudo — equipa o melhor que
  // o char tiver se o slot não estiver com um.
  if(!equippedQuiver(p)){
    let q=null,qs=-1;
    const consider=(slug)=>{const it=ITEMS[slug];
      if(!it||!(it.type==="quiver"||it.t==="quiver"||it.s==="quiver"||QUIVERS[slug]))return;
      if((Number(it.lvl||it.level)||0)>lvl)return;
      const sc=(Number(it.arm)||0)*100+(Number(it.lvl||it.level)||0);if(sc>qs){qs=sc;q=slug;}};
    for(const s2 of PVP_EQUIP_SOURCES)for(const slug of Object.keys(p[s2]||{}))
      if((Number(p[s2][slug])||0)>0)consider(slug);
    for(const inst of p.itemInstances||[])if(inst&&inst.loc==="bag")consider(inst.slug);
    if(q){const got=pvpEquipTake(p,q);if(got){pvpEquipStash(p,"shield");pvpEquipPut(p,"shield",q,got);}}
  }
  const ammo=pvpBestAmmo(p,kind);
  if(ammo&&ammoCompatibleWithWeapon(ITEMS[ammo],best)){
    p.equip.ammo={item:ammo,count:null};
    const cfg=p.config=p.config||{};
    if(kind==="arrow")cfg.refillArrow=ammo;else cfg.refillBolt=ammo;
  }
  authSyncBagCountsFromInstances(p);
  item._pvpEquipMode=mode;item._pvpEquipFailMode=null;item._pvpEquipFailNotified=null;
}
function pvpBattleCellInRect(cx,cy,rect){
  return !!(rect&&cx>=rect.x1&&cx<=rect.x2&&cy>=rect.y1&&cy<=rect.y2);
}
function pvpBattleTeamOf(ent){
  const t=Number(ent&&(ent.pvpTeam!==undefined?ent.pvpTeam:ent.team));
  return t===1||t===2?t:0;
}
/* Retângulo da sz do PRÓPRIO time (1/2) ou do time inimigo. */
function pvpBattleSz(auth,team){
  const pb=auth&&auth.pvpBattle,sz=pb&&pb.safezones;
  return sz?sz[team===2?2:1]:null;
}
function pvpBattleInSafezone(auth,ent,which){
  const pb=auth&&auth.pvpBattle;if(!pb)return false;
  const cell=entityGridCell(ent,auth),t=pvpBattleTeamOf(ent);
  const rect=which==="enemy"?pvpBattleSz(auth,t===1?2:1):pvpBattleSz(auth,t);
  return pvpBattleCellInRect(cell.cx,cell.cy,rect);
}
function pvpBattleInAnySafezone(auth,ent){
  const pb=auth&&auth.pvpBattle;if(!pb)return false;
  const cell=entityGridCell(ent,auth);
  return pvpBattleCellInRect(cell.cx,cell.cy,pb.safezones&&pb.safezones[1])||
    pvpBattleCellInRect(cell.cx,cell.cy,pb.safezones&&pb.safezones[2]);
}
function pvpBattleStat(auth,ent){
  const pb=auth&&auth.pvpBattle;if(!pb||!ent)return null;
  pb.stats=pb.stats||{};const id=String(ent.id);
  return pb.stats[id]||(pb.stats[id]={name:(ent.p&&ent.p.name)||"Player",
    team:pvpBattleTeamOf(ent),accountId:Number(ent.accountId||(ent.p&&ent.p.accountId))||0,
    kills:0,deaths:0,damage:0});
}
/* Placar por frags: kill → +1 no score do time do killer. Invasão:
 * pontos acumulam no tick (pvpBattleTick). */
function pvpBattleCredit(auth,attacker,victim,dmg){
  const pb=auth&&auth.pvpBattle;if(!pb||pb.finished)return;
  const sa=pvpBattleStat(auth,attacker);if(sa)sa.damage+=Math.max(0,Math.floor(dmg));
  if(victim&&victim.p&&victim.p.hp<=0){
    const sv=pvpBattleStat(auth,victim);if(sv)sv.deaths++;
    if(sa)sa.kills++;
    if(String(pb.mode)==="frags"){
      const t=sa?Number(sa.team):0;
      if(t===1||t===2){
        pb.scores=pb.scores||{1:0,2:0};pb.scores[t]=(Number(pb.scores[t])||0)+1;
        auth.events=auth.events||[];
        auth.events.push({t:"pvp-score",team:t,scores:Object.assign({},pb.scores),
          screen:true,ts:Number(auth.clock)||Date.now()});
        const target=Math.max(1,Number(pb.fragTarget)||100);
        if(pb.scores[t]>=target)pb.finished={winnerTeam:t,reason:"frags",at:Number(auth.clock)||Date.now()};
      }
    }
  }
}
/* Target de combate: prioriza o alvo manual do time (clique no inimigo),
 * senão o inimigo vivo com menor HP máximo (regra da IA de batalha). */
function pvpBattleTarget(auth,item,living){
  const pb=auth&&auth.pvpBattle;if(!pb)return null;
  const list=(living||[]).filter((t)=>t&&t.hp>0&&t._playerEnt);
  if(!list.length)return null;
  const t=pvpBattleTeamOf(item);
  const wanted=t?String((pb.teams&&pb.teams[t]&&(pb.teams[t].targetId||pb.teams[t].aiTargetId))||""):"";
  if(wanted){const forced=list.find((x)=>String(x.id)===wanted);if(forced)return forced;}
  // FASE 3: alvo individual escolhido pela IA (só sem target call ativo).
  if(item._aiTargetId){const aiT=list.find((x)=>String(x.id)===String(item._aiTargetId));if(aiT)return aiT;}
  return list.slice().sort((a,b)=>(Number(a.maxHp)||1)-(Number(b.maxHp)||1))[0];
}
/* Distância de aproximação na guerra por vocação: knight/monk SEMPRE melee
 * (1 sqm); paladin/druid/sorcerer lutam a 3 sqm do alvo. Vocação fora da
 * lista cai na menor entre o alcance da arma e o das magias configuradas. */
function pvpApproachRange(p){
  const base=CanaryVocation.baseVocName(p&&p.voc);
  if(base==="knight"||base==="monk")return 1;
  if(base==="paladin"||base==="druid"||base==="sorcerer")return 3;
  const weapon=playerAttackRangeSQM(p);let reach=weapon;
  for(const s of playerSpellList(p)){
    if(!s||Number(s.lvl||0)>Number(p&&p.level||1))continue;
    const r=Math.max(1,spellReach(s));if(r<reach)reach=r;
  }
  return Math.max(1,reach);
}
/* Char "âncora" do time: o char PILOTADO da conta líder da guild (é o
 * humano que dita o avanço da formação — sem ele o time orbitava um char
 * parado na safezone). Sem pilotado vivo, cai no primeiro vivo da conta.
 * Retorna null quando o item é o próprio âncora — ele não segue ninguém. */
function pvpBattleLeaderChar(auth,item){
  const pb=auth&&auth.pvpBattle,t=pvpBattleTeamOf(item);
  const acc=t&&pb&&pb.teams&&pb.teams[t]?Number(pb.teams[t].leaderAccountId)||0:0;
  if(!acc)return null;
  const now=Number(auth.clock)||Date.now();
  const cand=(auth.players||[]).filter((o)=>o&&o.p&&o.p.hp>0&&!o.downUntil&&
    pvpBattleTeamOf(o)===t&&
    Number(o.accountId!==undefined?o.accountId:(o.p&&o.p.accountId))===acc);
  const leader=cand.find((o)=>(Number(o._pvpDrivenAt)||0)>now-5000)||cand[0]||null;
  return leader&&leader!==item?leader:null;
}
/* Célula livre e alcançável no anel de até 5 sqm do líder. Cada seguidor
 * mira a célula mais próxima de si — o time se espalha em anel em vez de
 * fazer fila atrás da mesma célula do líder (deadlock em corredor). */
/* Célula livre e alcançável no anel do líder. `pref` é o raio preferido da
 * vocação (melee 1 = colado no líder, ranged 3 = segunda linha); anéis
 * vizinhos até 5 sqm servem de transbordo quando o preferido lota. Cada
 * seguidor mira a célula mais próxima de si no raio certo — o time se
 * espalha em vez de fazer fila atrás da mesma célula (deadlock em corredor). */
function pvpFollowCell(auth,item,lc,pref){
  const w=Number(auth.gridW)||30,h=Number(auth.gridH)||30;
  const field=pvpDistanceField(auth,lc.cx,lc.cy);
  const taken=new Set();
  for(const o of auth.players||[]){
    if(!o||o===item||!o.p||o.p.hp<=0||o.downUntil)continue;
    const c=entityGridCell(o,auth);taken.add(c.cx+":"+c.cy);
  }
  const here=entityGridCell(item,auth),R=PVP_BATTLE_FOLLOW_RANGE;
  const want=Math.max(1,Math.min(R,Number(pref)||R));
  const sz1=pvpBattleSz(auth,1),sz2=pvpBattleSz(auth,2);
  let best=null,bestScore=Infinity;
  for(let dx=-R;dx<=R;dx++)for(let dy=-R;dy<=R;dy++){
    const d=Math.max(Math.abs(dx),Math.abs(dy));if(d<1||d>R)continue;
    const cx=lc.cx+dx,cy=lc.cy+dy;
    if(cx<0||cy<0||cx>=w||cy>=h||authorityCellBlocked(auth,cx,cy))continue;
    if(field[cx+cy*w]<0||taken.has(cx+":"+cy))continue;
    // Safezone inimiga é inalcançável (o passo é bloqueado); dentro de
    // qualquer sz não se luta em mapa PZ — prefere célula de fora.
    if(pvpBattleStepBlocked(auth,item,cx,cy))continue;
    let score=(Math.abs(cx-here.cx)+Math.abs(cy-here.cy))*10+Math.abs(d-want)*100;
    if((sz1&&pvpBattleCellInRect(cx,cy,sz1))||(sz2&&pvpBattleCellInRect(cx,cy,sz2)))score+=500;
    if(score<bestScore){bestScore=score;best={cx,cy};}
  }
  return best;
}
/* Goal de movimento do jogador automático na guerra. Regras:
 * 1) Alvo designado pelo líder (teams[t].targetId) = PUSH: o time inteiro
 *    avança naquele alvo — melee a 1 sqm, ranged a 3 — sem formação nem
 *    gate de engajamento.
 * 2) Sem alvo chamado: seguidor só engaja hostis a até 5+alcance do líder
 *    (melee 6, ranged 8). Alvo mais longe = segura a linha.
 * 3) Sem alvo ao alcance: o seguidor ocupa o anel da própria vocação em
 *    volta do líder — knight/monk a 1 sqm, ranged a 3 (`pvpFollowCell`). */
function pvpBattleGoal(auth,item){
  // PvP Tactical AI FASE 3: AI_HARD serve o goal decidido pela utility AI;
  // undefined = fluxo normal (humano, auxiliar sem takeover ou FOLLOW).
  const _aiGate=PVP_AI.pvpAiGateGoal(auth,item,Number(auth.clock)||Date.now());
  if(_aiGate!==undefined)return _aiGate;
  const pb=auth&&auth.pvpBattle;if(!pb||pb.finished)return null;
  // PARALYZE de guerra: o passo trava — cast/arma continuam valendo.
  if(Number(item._pvpParalyzeUntil||0)>(Number(auth.clock)||Date.now()))return null;
  const leader=pvpBattleLeaderChar(auth,item);
  const alcance=pvpApproachRange(item.p);
  const myTeam=pvpBattleTeamOf(item);
  // O time da guerra decide a hostilidade — mesmo sem partyKey o aliado
  // nunca vira alvo de combate do próprio time.
  let hostiles=livingHostilePlayers(auth,item).filter((o)=>pvpBattleTeamOf(o)!==myTeam);
  // Dentro da PZ ninguém é "atacável": sem isso a IA nunca saía da safezone
  // (Ankrahmun começava parado). Marcha até o inimigo vivo mais adequado.
  if(!hostiles.length){
    const t=pvpBattleTeamOf(item);
    hostiles=(auth.players||[]).filter((o)=>o&&o!==item&&o.p&&o.p.hp>0&&!o.downUntil&&
      pvpBattleTeamOf(o)&&pvpBattleTeamOf(o)!==t);
  }
  // Controle (Venore): a IA disputa a zona — vai até ela e, lá dentro, só
  // persegue inimigos que também estejam na zona (não abandona o domínio).
  const zone=String(pb.mode)==="control"&&pb.controlZone;
  if(zone){
    const here=entityGridCell(item,auth);
    if(!pvpBattleCellInRect(here.cx,here.cy,zone))
      return {cx:Math.round((zone.x1+zone.x2)/2),cy:Math.round((zone.y1+zone.y2)/2),td:0,zone:true};
    hostiles=hostiles.filter((h)=>{const c=entityGridCell(h,auth);return pvpBattleCellInRect(c.cx,c.cy,zone);});
  }
  if(!hostiles.length)return null;
  const target=pvpBattleTarget(auth,item,hostiles.map((h)=>playerCombatProxy(h)));
  const ent=target&&target._playerEnt?target._playerEnt:null;
  if(!ent)return null;
  const here=entityGridCell(item,auth),to=entityGridCell(ent,auth);
  const t=pvpBattleTeamOf(item);
  const wanted=String((pb.teams&&pb.teams[t]&&pb.teams[t].targetId)||"");
  /* CHASE OFF (knight/monk, botão do painel): o char não sai atrás do alvo
   * chamado nem engaja fora da formação — segura o anel da vocação. */
  const chaseOff=!!(item._pvpCtrl&&item._pvpCtrl.chase===false);
  // 1) Alvo chamado pelo líder: todo o time avança junto naquele alvo.
  if(wanted&&String(ent.id)===wanted&&!chaseOff)
    return chebyshevCells(here,to)===alcance?null:{cx:to.cx,cy:to.cy,td:alcance,push:true};
  if(leader){
    const lc=entityGridCell(leader,auth);
    const inSz=pvpBattleInAnySafezone(auth,item);
    // 2) Engajamento limitado pela formação: seguidor só persegue alvo
    // dentro do raio do líder (melee: até 6, ranged: até 8). Dentro de
    // safezone nunca engaja — precisa sair p/ lutar.
    if(!chaseOff&&!inSz&&chebyshevCells(to,lc)<=PVP_BATTLE_FOLLOW_RANGE+alcance)
      return chebyshevCells(here,to)===alcance?null:{cx:to.cx,cy:to.cy,td:alcance};
    // 3) Sem alvo ao alcance: ocupa o anel da vocação em volta do líder
    // (EK/monk a 1 sqm, ranged a 3). Quem está em sz sai marchando.
    const pref=Math.min(alcance,PVP_BATTLE_FOLLOW_RANGE);
    if(inSz||chebyshevCells(here,lc)>pref){
      const cell=pvpFollowCell(auth,item,lc,pref);
      if(cell)return {cx:cell.cx,cy:cell.cy,td:0,follow:true};
      return {cx:lc.cx,cy:lc.cy,td:pref,follow:true};
    }
    return null; // em formação, ninguém ao alcance — segura a linha
  }
  // Sem âncora viva: perseguição livre no alvo resolvido — menos com CHASE
  // OFF: sem formação pra segurar, o char simplesmente fica onde está.
  return chaseOff?null:(chebyshevCells(here,to)===alcance?null:{cx:to.cx,cy:to.cy,td:alcance});
}
/* Respawn da batalha: célula livre dentro da própria safezone. */
function pvpBattleRespawn(auth,item,now){
  const pb=auth&&auth.pvpBattle;if(!pb)return;
  const t=pvpBattleTeamOf(item),rect=pvpBattleSz(auth,t);
  const gw=Number(auth.gridW)||30,gh=Number(auth.gridH)||30;
  let cell=null;
  if(rect){
    const cx=Math.round((rect.x1+rect.x2)/2),cy=Math.round((rect.y1+rect.y2)/2);
    cell=claimSpawnCell(auth,cx,cy);
    if(pvpBattleCellInRect(cell.cx,cell.cy,rect)===false){
      // varre a sz atrás de uma célula livre
      outer:for(let x=rect.x1;x<=rect.x2;x++)for(let y=rect.y1;y<=rect.y2;y++){
        if(authorityCellBlocked(auth,x,y))continue;
        const taken=(auth.players||[]).some((o)=>o!==item&&o.p&&o.p.hp>0&&o.cx===x&&o.cy===y);
        if(!taken){cell={cx:x,cy:y};break outer;}
      }
    }
  }
  cell=cell||claimSpawnCell(auth,gw>>1,gh>>1);
  item.cx=cell.cx;item.cy=cell.cy;item.x=(cell.cx+.5)/gw;item.y=(cell.cy+.5)/gh;
  item.sx=item.x;item.sy=item.y;item.walkAcc=0;
  auth.events=auth.events||[];
  auth.events.push({t:"pvp-respawn",targetId:String(item.id),x:item.x,y:item.y,
    screen:true,ts:Number(now)||Number(auth.clock)||Date.now()});
}
/* Contagem de chars vivos por time dentro da área de controle. */
function pvpBattleControlCounts(auth){
  const pb=auth&&auth.pvpBattle,zone=pb&&pb.controlZone,out={1:0,2:0};
  if(!zone)return out;
  for(const item of auth.players||[]){
    if(!item||!item.p||item.p.hp<=0||item.downUntil)continue;
    const t=pvpBattleTeamOf(item);if(!t)continue;
    const cell=entityGridCell(item,auth);
    if(pvpBattleCellInRect(cell.cx,cell.cy,zone))out[t]++;
  }
  return out;
}
/* Magic Wall pronta pra conjurar? Mesma sequência de cooldowns de runa
 * (runeUsable exige tipo "attack"; magic-wall-rune é "suporte" — por isso
 * a checagem própria de _runeCd/_offensiveCd/_groupCd). */
function pvpWallRuneReady(p,now){
  const rd=RUNEDATA["magic-wall-rune"];if(!rd)return false;
  if(Number(rd.lvl||0)>Number(p.level||1))return false;
  if(rd.ml&&Number(p.ml||0)<Number(rd.ml))return false;
  if((Number(p._runeCd)||0)>now)return false;
  if((Number(p._offensiveCd)||0)>now)return false;
  p._groupCd=p._groupCd||{};
  const group=String(rd.grupo||rd.group||"1");
  if((p._groupCd[group]||p._groupCd["1"]||0)>now)return false;
  // A runa NÃO é exigida: na guerra a wall é mecânica de cooldown da PT.
  // Se o char tem a carga, ela é consumida no cast (tema de runa).
  return true;
}
function pvpCastMagicWall(auth,item,cx,cy,now){
  const p=item.p,rd=RUNEDATA["magic-wall-rune"];
  if(!rd)return false;
  consumeSupply(auth,p,"magic-wall-rune"); // best-effort: consome se houver
  const cd=Number(rd.cd||rd.gcd||2000);
  p._runeCd=now+cd;p._offensiveCd=now+2000;p._lastRuneId="magic-wall-rune";
  p._groupCd=p._groupCd||{};
  p._groupCd[String(rd.grupo||"1")]=now+Number(rd.gcd||2000);
  p._groupCd["1"]=Math.max(p._groupCd["1"]||0,now+2000);
  const pb=auth.pvpBattle;
  pb.walls=pb.walls||[];
  pb.walls.push({cx,cy,accId:Number(item.accountId||(p&&p.accountId))||0,
    by:String(item.id),until:now+PVP_WALL_MS+roll(auth,0,6000)});
  auth.events=auth.events||[];
  auth.events.push({t:"wall",cx,cy,whoId:String(item.id),
    whoName:(p&&p.name)||"",ts:now,screen:true});
  return true;
}
/* Chamadas de muro (botão WALL do cliente): o primeiro char VIVO da conta
 * com runa + cooldown livre + alcance da célula conjura. Se ninguém está
 * livre ainda, a chamada espera até PVP_WALL_CALL_TTL — é isso que faz a
 * wall "respeitar a sequência de cooldowns" da PT inteira. */
function pvpProcessWallCalls(auth,now){
  const pb=auth&&auth.pvpBattle,calls=pb&&pb.wallCalls;
  if(!calls)return;
  for(const acc of Object.keys(calls)){
    const call=calls[acc];
    if(!call){delete calls[acc];continue;}
    if((now-call.at)>PVP_WALL_CALL_TTL){
      // Ninguém da PT tinha runa/cooldown/alcance na janela — avisa a conta.
      delete calls[acc];
      auth.events=auth.events||[];
      auth.events.push({t:"wall-fail",cx:call.cx,cy:call.cy,accId:Number(acc)||0,
        ts:now,screen:true});
      continue;
    }
    const cx=call.cx|0,cy=call.cy|0;
    // Célula inválida (fora/mapa bloqueado/já murada) ou ocupada: descarta.
    if(cx<0||cy<0||cx>=(Number(auth.gridW)||30)||cy>=(Number(auth.gridH)||30)||
       authorityCellBlocked(auth,cx,cy)){delete calls[acc];continue;}
    const occupied=(auth.players||[]).some((o)=>o&&o.p&&o.p.hp>0&&!o.downUntil&&
      entityGridCell(o,auth).cx===cx&&entityGridCell(o,auth).cy===cy);
    if(occupied){delete calls[acc];continue;}
    const accN=Number(acc)||0;
    const mine=(pb.walls||[]).filter((w)=>Number(w.accId)===accN).length;
    if(mine>=PVP_WALL_MAX_PER_ACC){delete calls[acc];continue;}
    const here=entityGridCell;
    /* Caster: chars da conta que chamou (como antes) + AFKs do MESMO time
     * — qualquer AI_HARD aliado com runa+cooldown+alcance conjura. Chars
     * HUMANOS de outras contas não são forçados (autonomia). */
    const accTeam=(auth.players||[]).reduce((t,o)=>t||(o&&
      Number(o.accountId!==undefined?o.accountId:(o.p&&o.p.accountId))===accN
      ?pvpBattleTeamOf(o):0),0);
    const caster=(auth.players||[]).filter((o)=>o&&o.p&&o.p.hp>0&&!o.downUntil&&
      (Number(o.accountId!==undefined?o.accountId:(o.p&&o.p.accountId))===accN||
        (accTeam&&pvpBattleTeamOf(o)===accTeam&&o._aiCtl&&o._aiCtl.mode==="AI_HARD"))&&
      chebyshevCells(here(o,auth),{cx,cy})<=PVP_BATTLE_RUNE_RANGE)
      .sort((a,b)=>chebyshevCells(here(a,auth),{cx,cy})-chebyshevCells(here(b,auth),{cx,cy}))
      .find((o)=>pvpWallRuneReady(o.p,now));
    if(!caster)continue;
    pvpCastMagicWall(auth,caster,cx,cy,now);
    delete calls[acc];
  }
}
/* REGROUP: a conta que chamou tem cooldown próprio (60s free / 10s VIP).
 * Ao disparar, team.recall vira a ordem do painel — todos os AI_HARD do
 * time largam alvo e convergem pra célula do caller. */
function pvpProcessRegroupCalls(auth,now){
  const pb=auth&&auth.pvpBattle,calls=pb&&pb.regroupCalls;
  if(!calls)return;
  pb.regroupCd=pb.regroupCd||{};
  for(const acc of Object.keys(calls)){
    const call=calls[acc];delete calls[acc];
    if(!call)continue;
    if((now-call.at)>PVP_REGROUP_CALL_TTL)continue;
    const accN=Number(acc)||0;
    const cdUntil=Number(pb.regroupCd[acc])||0;
    if(now<cdUntil)continue;
    const caller=(auth.players||[]).find((o)=>o&&String(o.id)===String(call.charId)&&
      o.p&&o.p.hp>0&&!o.downUntil&&
      (Number(o.accountId!==undefined?o.accountId:(o.p&&o.p.accountId))===accN));
    if(!caller)continue;
    const team=pvpBattleTeamOf(caller);
    if(!team||!pb.teams||!pb.teams[team])continue;
    const cell=entityGridCell(caller,auth);
    pb.teams[team].recall={cx:cell.cx,cy:cell.cy,by:String(caller.id),accId:accN,
      until:now+PVP_REGROUP_ACTIVE_MS};
    pb.regroupCd[acc]=now+(accountIsVip(caller.p)?PVP_REGROUP_CD_VIP:PVP_REGROUP_CD_FREE);
    auth.events=auth.events||[];
    auth.events.push({t:"regroup",team,cx:cell.cx,cy:cell.cy,accId:accN,ts:now,screen:true});
  }
}
/* Tick por step (200ms): domínio da área de controle e timer principal. */
function pvpBattleTick(auth,now,dt){
  const pb=auth&&auth.pvpBattle;if(!pb||auth.ended)return;
  // Resultado decidido (por frag ou timer) → encerra a instância.
  if(pb.finished){auth.ended=true;auth.terminalReason="pvp-battle-end";return;}
  // PvP Tactical AI FASE 1: máquina de estados de controle (HUMAN→AI_HARD)
  // roda por tick — O(players), comparações de carimbo apenas.
  PVP_AI.pvpAiControlTick(auth,now);
  // FASE 2: percepção compartilhada por time, 1× por tick (cache por clock).
  // maxStats resolve hp/mp máximos reais (não persistidos no p).
  PVP_AI.pvpAiPerception(auth,now,(p)=>maxStats(p));
  // FASE 6: comandante estratégico por time — 1×/s (estratégia, consenso
  // de alvo sem líder, eventos TEAM_*).
  PVP_AI.pvpAiCoordinatorTick(auth,now);
  dt=Math.max(1,Number(dt)||AUTH_STEP_MS);
  // Magic walls: expiração + chamadas pendentes (qualquer membro da conta
  // pode chamar — o caster é quem da PT tem runa e cooldown livre).
  if(pb.walls&&pb.walls.length)pb.walls=pb.walls.filter((w)=>(Number(w.until)||0)>now);
  pvpProcessWallCalls(auth,now);
  // Regroup (botão do painel): ordem de convergência do time, com
  // cooldown por conta.
  pvpProcessRegroupCalls(auth,now);
  // Drag-to-push: empurrões pendentes (delay Canary + validações no tile).
  pvpPushTick(auth,now);
  // Controle (Venore): domina quem tem mais chars vivos na zona; o placar
  // é o total de segundos de domínio (zona disputada/vazia não conta).
  if(String(pb.mode)==="control"&&pb.controlZone){
    const c=pvpBattleControlCounts(auth);
    const holder=c[1]>c[2]?1:c[2]>c[1]?2:0;
    pb.dominationMs=pb.dominationMs||{1:0,2:0};pb.scores=pb.scores||{1:0,2:0};
    if(holder){
      pb.dominationMs[holder]=(Number(pb.dominationMs[holder])||0)+dt;
      const secs=Math.floor(pb.dominationMs[holder]/1000);
      if(secs!==Number(pb.scores[holder])){
        pb.scores[holder]=secs;
        auth.events=auth.events||[];
        auth.events.push({t:"pvp-score",team:holder,scores:Object.assign({},pb.scores),
          screen:true,ts:now});
      }
    }
    if(holder!==(Number(pb.holder)||0)){
      pb.holder=holder;
      auth.events=auth.events||[];
      auth.events.push({t:"pvp-control",holder,counts:c,screen:true,ts:now});
    }
  }
  // Fim dos 10min: maior placar vence; empate = resultado empatado (as
  // apostas são devolvidas pelo controlador) — sem prorrogação.
  const endsAt=Number(pb.endsAt)||0;
  if(endsAt&&now>=endsAt){
    const s1=Number(pb.scores&&pb.scores[1])||0,s2=Number(pb.scores&&pb.scores[2])||0;
    pb.finished=s1!==s2?{winnerTeam:s1>s2?1:2,reason:"time",at:now}:{draw:true,reason:"time-draw",at:now};
  }
}
/* Passo bloqueado se o destino está dentro da sz inimiga (só em mapas PZ). */
function pvpBattleStepBlocked(auth,ent,nx,ny){
  const pb=auth&&auth.pvpBattle;
  if(!pb||!pb.pz||!ent||!ent.p)return false;
  const t=pvpBattleTeamOf(ent);if(!t)return false;
  const enemy=pvpBattleSz(auth,t===1?2:1);
  return pvpBattleCellInRect(nx,ny,enemy);
}
/* ===================== PUSH (drag-to-push, Canary playerMoveThing) =====================
 * Arrastar uma criatura pra um SQM adjacente empurra ela 1 tile. Regras
 * fiéis ao Canary (game.cpp playerMoveCreature + config.lua.dist):
 *  - pushDelay=1000ms: o push agenda e cai ~1s depois do drag (novo drag
 *    substitui o pendente — setNextActionPushTask);
 *  - à distância: o pusher anda até o alvo e a tentativa re-avalia a cada
 *    600ms (o autowalk do char pilotado é client-side — walkGoal);
 *  - toPos tem que ser adjacente ao alvo (throwRange=1), caminhável e
 *    SEM criatura em cima ("not enough room");
 *  - alvo em PZ só pode ser empurrado pra dentro de PZ
 *    (ZONE_PROTECTION && !toTile PZ → cancel) — aqui PZ = safezones;
 *  - sz inimiga: o empurrado obedece o mesmo bloqueio de passo;
 *  - rooted (CONDITION_ROOTED) não é empurrável.
 * Desvio consciente: pushWhenAttacking=false faria cast cancelar o push —
 * no auto-combate (cast contínuo) o push nunca cairia; aqui cast não
 * cancela (equivale a rodar com pushWhenAttacking=true). */
const PVP_PUSH_DELAY_MS=1000,PVP_PUSH_RETRY_MS=600,PVP_PUSH_TIMEOUT_MS=15000;
function pvpPushTick(auth,now){
  const pb=auth&&auth.pvpBattle;if(!pb||pb.finished)return;
  auth.events=auth.events||[];
  for(const item of auth.players||[]){
    const req=item&&item._pushReq;if(!req)continue;
    if(!item.p||item.p.hp<=0||item.downUntil){item._pushReq=null;continue;}
    const fail=(reason)=>{item._pushReq=null;
      auth.events.push({t:"pvp-push-fail",sourceId:String(item.id),targetId:String(req.id),reason,
        x:item.x,y:item.y,screen:true,ts:now});};
    if(now-req.at>PVP_PUSH_TIMEOUT_MS){fail("noway");continue;}
    if(now<req.at+PVP_PUSH_DELAY_MS)continue; // delay do push ainda correndo
    const target=(auth.players||[]).find((o)=>o&&String(o.id)===String(req.id));
    if(!target||!target.p||target.p.hp<=0||target.downUntil){fail("gone");continue;}
    const tc=entityGridCell(target,auth),pc=entityGridCell(item,auth);
    if(chebyshevCells(pc,tc)>1){
      // Distância: o pusher precisa alcançar primeiro (autowalk no cliente)
      // — re-avalia no ritmo do Canary (600ms).
      req.at=now-PVP_PUSH_DELAY_MS+PVP_PUSH_RETRY_MS;continue;
    }
    const dx=req.cx-tc.cx,dy=req.cy-tc.cy,gw=Number(auth.gridW)||30,gh=Number(auth.gridH)||30;
    if(!dx&&!dy||Math.abs(dx)>1||Math.abs(dy)>1||
      req.cx<0||req.cy<0||req.cx>=gw||req.cy>=gh){fail("range");continue;}
    if(authorityCellBlocked(auth,req.cx,req.cy)){fail("room");continue;}
    const occupied=(auth.players||[]).some((o)=>o!==target&&o.p&&o.p.hp>0&&
        entityGridCell(o,auth).cx===req.cx&&entityGridCell(o,auth).cy===req.cy)||
      (auth.mobs||[]).some((m)=>m&&m.hp>0&&m.cx===req.cx&&m.cy===req.cy);
    if(occupied){fail("room");continue;}
    // PZ: alvo dentro de safezone só sai pra outra safezone.
    const inSz=pvpBattleCellInRect(tc.cx,tc.cy,pb.safezones&&pb.safezones[1])||
      pvpBattleCellInRect(tc.cx,tc.cy,pb.safezones&&pb.safezones[2]);
    const destSz=pvpBattleCellInRect(req.cx,req.cy,pb.safezones&&pb.safezones[1])||
      pvpBattleCellInRect(req.cx,req.cy,pb.safezones&&pb.safezones[2]);
    if(pb.pz&&inSz&&!destSz){fail("pz");continue;}
    if(pvpBattleStepBlocked(auth,target,req.cx,req.cy)){fail("pz");continue;}
    const rooted=target.p.conditions&&target.p.conditions.rooted;
    if(rooted&&(Number(rooted.until)||0)>now){fail("rooted");continue;}
    target.cx=req.cx;target.cy=req.cy;
    snapAuthorityEntityToCell(auth,target);
    target.walkAcc=0;
    item._pushReq=null;
    auth.events.push({t:"pvp-push",sourceId:String(item.id),targetId:String(target.id),
      source:(item.p&&item.p.name)||"Player",target:(target.p&&target.p.name)||"Player",
      x:target.x,y:target.y,screen:true,ts:now});
  }
}
/* ===================== FIM GUILD PvP BATTLE ===================== */

/* Stamina: regenera pelo RELÓGIO — `staminaAt` marca a última contagem.
 * Treino ativo = 1s/s (1min → +1min); fora de caça/treino (templo, offline)
 * = 0,5s/s (2min → +1min). Em caça a stamina só drena (tick da instância). */
function staminaRegenPlayer(p,now,perSec){
  if(!p)return;
  p.stamina=Number.isFinite(Number(p.stamina))?Math.max(0,Math.min(FULL_STAMINA,Number(p.stamina))):FULL_STAMINA;
  const at=Number(p.staminaAt)||0;
  if(at>0&&now>at&&perSec>0)p.stamina=Math.min(FULL_STAMINA,p.stamina+(now-at)/1000*perSec);
  p.staminaAt=now;
}
function canonicalPlayer(member){const p=clone(member&&member.p||{});p.id=String(member.id);syncPlayerProgress(p);
  p.gold=Math.max(0,Number(p.gold)||0);p.skills=p.skills||{fist:10,sword:10,axe:10,club:10,dist:10,shield:10};
  p.skillTries=p.skillTries||{};p.supplies=p.supplies||{};p.lootPouch=p.lootPouch||{};p.ammo=p.ammo||{};p.kills=p.kills||{};p.bosses=p.bosses||{};
  staminaRegenPlayer(p,Date.now(),0.5);
  p.conditions=p.conditions&&typeof p.conditions==="object"?p.conditions:{};
  rewardChestEnsure(p);
  const max=maxStats(p);p.hp=Math.min(max.hp,Math.max(1,Number(p.hp)||max.hp));p.mp=Math.min(max.mp,Math.max(0,Number(p.mp)||max.mp));
  p.config=p.config||{};
  sanitizePlayerSpells(p,ALL_SPELLS);
  if(Array.isArray(p.config.combo))p.config.combo=sanitizeCombo(p.config.combo,p.voc);
  authReconcileOrphanBagCounts(p);
  return p;}
function claimSpawnCell(auth,cx,cy){
  const w=Number(auth.gridW)||30,h=Number(auth.gridH)||30;
  const used=new Set();
  const mark=(ent)=>{if(ent&&Number.isFinite(Number(ent.cx))&&Number.isFinite(Number(ent.cy)))
    used.add(Number(ent.cx)+","+Number(ent.cy));};
  for(const ent of (auth.mobs||[]).concat(auth.players||[]))mark(ent);
  for(const sp of auth.pendingSpawns||[])mark(sp.mob||sp);
  cx=Math.max(0,Math.min(w-1,Math.round(Number(cx)||0)));cy=Math.max(0,Math.min(h-1,Math.round(Number(cy)||0)));
  if(!used.has(cx+","+cy))return {cx,cy};
  const dirs=[[1,0],[0,1],[-1,0],[0,-1],[1,1],[-1,-1],[1,-1],[-1,1],[2,0],[0,2],[-2,0],[0,-2],
    [2,1],[1,2],[-2,1],[-1,2]];
  for(const [dx,dy] of dirs){
    const nx=Math.max(0,Math.min(w-1,cx+dx)),ny=Math.max(0,Math.min(h-1,cy+dy));
    if(!used.has(nx+","+ny))return {cx:nx,cy:ny};
  }
  return {cx,cy};
}
function makeMob(auth,slug,boss,id,source,slot){
  if(boss&&BLOODROTTEN_DATA.bosses.includes(slug)&&MONSTERS[slug])source=Object.assign({},source,{
    def:MONSTERS[slug],hp:MONSTERS[slug].hp,maxHp:MONSTERS[slug].hp});
  // Boss de arena: a definição real (stats + loot próprio) vive no BOSS_DEFS
  // do cliente e chega em source.def. Sem este merge a autoridade lutava com
  // o def do sprite-base: Leiden (slug próprio, sem MONSTERS.loot) não
  // dropava NADA no reward chest, e The Monster (sprite cave-rat) entregava
  // a tabela do rato em vez da do boss. Campos numéricos inválidos voltam ao
  // def base; entradas de loot são sanitizadas.
  const bossSrc=boss&&source&&source.def&&typeof source.def==="object"&&!Array.isArray(source.def)?source.def:null;
  let def=monsterDef(slug);
  if(bossSrc){
    const base=def||{};
    def=Object.assign({},base,bossSrc);
    const srcLoot=Array.isArray(bossSrc.loot)&&bossSrc.loot.length?bossSrc.loot:(Array.isArray(base.loot)?base.loot:[]);
    def.loot=srcLoot.map((e)=>e&&typeof e==="object"?{
      item:String(e.item||""),
      chance:Math.max(0,Math.min(100,Number(e.chance)||0)),
      min:Math.max(1,Math.floor(Number(e.min)||1)),
      max:Math.max(1,Math.floor(Number(e.max)||1)),
    }:null).filter((e)=>e&&e.item&&e.chance>0&&e.max>=e.min);
    for(const k of ["hp","exp","armor","defense","damage","attackSpeed","mitigation","speed"])
      if(!Number.isFinite(Number(def[k])))def[k]=base[k];
    if(def.damage&&typeof def.damage==="object")
      def.damage=Number(def.damage.max)||Number(def.damage.min)||0;
  }
  if(!def)return null;const greedAdd=["dreadful-harvester","soulsnatcher","greedbeast","powerful-soul"].includes(String(slug));
  const stripGreedDef=!!(auth&&auth.greed&&greedAdd&&!boss);
  const hasSlot=Number.isFinite(Number(slot));
  const sequence=hasSlot?Number(slot)+1:Math.max(1,Number(auth.nextMobId)||1);
  if(!hasSlot)auth.nextMobId=sequence+1;
  const sinisterEligible=auth.kind==="hunt"&&!boss;
  let fiendish=sinisterEligible&&!!(source&&source.fiendish),influenced=!fiendish&&sinisterEligible&&!!(source&&source.influenced),
    stacks=fiendish?15:(influenced?Math.max(1,Math.min(5,Number(source.sinisterStacks)||1)):0);
  if(sinisterEligible&&!fiendish&&!influenced){fiendish=random(auth)<Math.max(0,Number(auth.fiendishChance)||0);
    influenced=!fiendish&&random(auth)<Math.max(0,Number(auth.influencedChance)||0);
    stacks=fiendish?15:(influenced?roll(auth,1,5):0);}
  const mult=stacks?1.35+stacks*.15:1,hp=Math.max(1,Math.floor((Number(def.hp)||1)*mult));
  const useDef=stripGreedDef?Object.assign({},def,{armor:0,defense:0,mitigation:0,resist:{},imune:[]}):def;
  const attackSpeed=Math.max(500,Number(def.attackSpeed)||2000);
  /* Cada monstro nasce com um offset aleatório no relógio de ataque, para
   * que mobs da mesma onda não ataquem todos no mesmo tick (efeito "combo").
   * O offset funciona como tempo de reação inicial (mínimo 15% do intervalo)
   * e mantém uma fase própria em todos os ataques seguintes. */
  const reactionMin=Math.floor(attackSpeed*0.15);
  const reactionOffset=reactionMin+Math.floor(random(auth)*(attackSpeed-reactionMin));
  const mob={id:id||("srv-"+sequence),slug:String(slug),boss:!!boss,influenced,fiendish,sinisterStacks:stacks,
    hp,maxHp:hp,armor:stripGreedDef||greedAdd?0:Math.max(0,Math.floor((Number(def.armor)||0)*(stacks?1+stacks*.05:1))),
    damage:Math.max(0,Math.floor((Number(def.damage)||0)*(stacks?1+stacks*.08:1))),
    exp:Math.max(0,Math.floor((Number(def.exp)||0)*(stacks?1+stacks*.25:1))),
    attackSpeed,attackAcc:reactionOffset,def:useDef};
  // Referência ao auth para eventos (mobheal do Unwelcome etc.) — NÃO
  // enumerável: JSON.stringify do estado serializa mobs e um ciclo
  // auth→mob→auth quebraria o save da instância.
  Object.defineProperty(mob,"_auth",{value:auth,enumerable:false,writable:true,configurable:true});
  if(source&&Number(source.maxHp||source.hp)>0){
    const forced=Math.max(1,Math.floor(Number(source.maxHp||source.hp)));
    mob.hp=forced;mob.maxHp=forced;
  }
  // Espalha cada spawn: mobs empilhados no mesmo tile ficam invisíveis uns
  // sob os outros e o pathfinding do cliente não consegue separá-los. Poucos
  // spawnPoints (ou nenhum) precisam de deslocamento próprio por criatura.
  const points=auth.spawnPoints||[],point=points.length?points[(sequence-1)%points.length]:null;
  const w=Number(auth.gridW)||30,h=Number(auth.gridH)||30;
  const ring=Math.floor((sequence-1)/Math.max(1,points.length||1)),
    spread=[[0,0],[1,0],[0,1],[-1,0],[0,-1],[1,1],[-1,-1],[1,-1],[-1,1]][((sequence-1)+ring)%9];
  let cx,cy;
  if(point){cx=Number(point.cx)+spread[0]*(ring?ring:0);cy=Number(point.cy)+spread[1]*(ring?ring:0);}
  else{cx=Math.floor(w/2)+spread[0]*(1+ring);cy=Math.floor(h/2)+spread[1]*(1+ring);}
  const cell=claimSpawnCell(auth,cx,cy);mob.cx=cell.cx;mob.cy=cell.cy;
  mob.x=(mob.cx+.5)/w;mob.y=(mob.cy+.5)/h;mob.sx=mob.x;mob.sy=mob.y;
  mob.dir="w";
  return mob;}
function partyCanShareExp(players){players=Array.isArray(players)?players:[];if(players.length<2)return false;
  const levels=players.map((item)=>Math.max(1,Number(item&&item.p&&item.p.level)||1));
  return Math.min(...levels)*3>=Math.max(...levels)*2;
}
function partyExpBonusPct(players){
  players=Array.isArray(players)?players:[];if(!partyCanShareExp(players))return 0;
  const vocs=new Set(players.map((item)=>String(item&&item.p&&item.p.voc||"none")));
  if(players.length===5&&vocs.size===5&&["knight","paladin","druid","sorcerer","monk"].every((voc)=>vocs.has(voc)))return 102;
  if(vocs.size>=4)return 100;if(vocs.size===3)return 70;if(vocs.size===2)return 35;return 20;
}
function partyExpShare(players,baseExp){const bonus=partyExpBonusPct(players),total=Math.floor(Math.max(0,Number(baseExp)||0)*(1+bonus/100));
  return {bonusPct:bonus,total,each:Math.floor(total/Math.max(1,players.length))};}
/* ---------- multiplicadores de EXP (rates.js do cliente) ---------- */
const SERVER_EXP_STAGES=[
  {min:1,max:8,rate:50},{min:9,max:50,rate:80},{min:51,max:100,rate:60},
  {min:101,max:150,rate:40},{min:151,max:200,rate:30},{min:201,max:300,rate:15},
  {min:301,max:400,rate:12},{min:401,max:500,rate:10},{min:501,max:600,rate:7},
  {min:601,max:700,rate:6},{min:701,max:800,rate:5},{min:801,max:900,rate:4},
  {min:901,max:1000,rate:3},{min:1001,max:1200,rate:2},{min:1201,max:1400,rate:1.5},
  {min:1401,max:Infinity,rate:1.2},
];
function expStage(level){return 2;}
/* Prey EXP bonus: p.prey.slots[].selected = {creature, bonus, step, until} */
const PREY_BONUSES={exp:{base:13,step:3,max:40},damage:{base:7,step:2,max:25},
  defense:{base:12,step:2,max:30},loot:{base:13,step:3,max:40}};
function preyBonusValue(tipo,step){
  const b=PREY_BONUSES[tipo];if(!b)return 0;
  return Math.min(b.max,b.base+b.step*Math.max(0,Math.min(9,step||0)));
}
function preyForCreature(p,slug){
  if(!p.prey||!Array.isArray(p.prey.slots))return null;
  const now=Date.now();
  for(const slot of p.prey.slots){
    const s=slot.selected;if(!s)continue;
    if(s.until<=now){slot.selected=null;continue;}
    if(s.creature===slug)return s;
  }
  return null;
}
function preyExpBonus(p,slug){
  const s=preyForCreature(p,slug);
  return s&&s.bonus==="exp"?preyBonusValue("exp",s.step):0;
}
function preyDamageBonus(p,slug){
  const s=preyForCreature(p,slug);
  return s&&s.bonus==="damage"?preyBonusValue("damage",s.step):0;
}
function preyDefenseBonus(p,slug){
  const s=preyForCreature(p,slug);
  return s&&s.bonus==="defense"?preyBonusValue("defense",s.step):0;
}
function preyLootBonus(p,slug){
  const s=preyForCreature(p,slug);
  return s&&s.bonus==="loot"?preyBonusValue("loot",s.step):0;
}
function preyDefenseTickOnHit(p,slug){
  const s=preyForCreature(p,slug);
  if(s)s.until=Math.max(Date.now(),s.until-10000);
}
/* VIP EXP bonus (1.10 = +10%) */
function vipExpBonus(p){
  if(!p||!p.vipUntil)return 1;
  return Number(p.vipUntil)>Date.now()?1.10:1;
}
/* Calcula EXP final com todos os multiplicadores */
function finalExp(p,mobExp,mobSlug,expMul){
  let exp=Math.max(0,Math.floor(Number(mobExp)||0));
  const stamina=Math.max(0,Number(p.stamina)||0);
  // Regras: 0 -> sem exp; <3h -> metade; 13h~15h -> VIP +50%; demais -> 1x.
  const staminaMul=stamina<=0?0:(stamina<3*3600?.5:(stamina>13*3600&&accountIsVip(p)?1.5:1));
  exp=Math.floor(exp*staminaMul);
  // Stage multiplier (rates.js)
  exp=Math.floor(exp*expStage(Number(p.level)||1));
  // Instância PVP do idle: +25% EXP (antes de prey/VIP, como c.expMul).
  const modeMul=Number(expMul);exp=Math.floor(exp*(Number.isFinite(modeMul)&&modeMul>0?modeMul:1));
  // Prey EXP bonus
  const prey=preyExpBonus(p,mobSlug);
  if(prey>0)exp=Math.floor(exp*(1+prey/100));
  // VIP EXP bonus
  exp=Math.floor(exp*vipExpBonus(p));
  // Loyalty EXP bonus (rank %)
  const loyaltyMul=loyaltyExpMultiplier(p);
  if(loyaltyMul>1)exp=Math.floor(exp*loyaltyMul);
  // GUILD SHOP: +1% EXP por nível do bônus "exp" + 25% temporário
  const gExp=guildBonusLevel(p,"exp");
  if(gExp>0)exp=Math.floor(exp*(1+gExp*0.01));
  if(guildTempBonusOn(p,"exp"))exp=Math.floor(exp*1.25);
  // DAILY MONSTER: +100% EXP no monstro do dia (fixo).
  if(isDailyMonster(mobSlug))exp=Math.floor(exp*dailyMonsterExpMul());
  return exp;
}

function rewardChestEnsure(p){
  if(!p)return p;
  p.rewardChestBundles=Array.isArray(p.rewardChestBundles)?p.rewardChestBundles:[];
  if(Array.isArray(p.rewardChest)){
    const rows=p.rewardChest;p.rewardChest={};
    for(const row of rows){
      if(!row||!row.item)continue;
      const n=Math.max(0,Number(row.count)||0);if(!n)continue;
      const bossId=row.bossId||null;
      rewardChestAdd(p,row.item,n,{
        bundleId:row.bundleId||(String(bossId||"boss")+"-migrated"),
        bossId,name:row.name||bossId||"Recompensa de boss",
        sprite:row.sprite||bossId||null});
    }
  }else if(!p.rewardChest||typeof p.rewardChest!=="object")p.rewardChest={};
  return p;
}
function rewardChestAdd(p,slug,count,source){
  if(!p||!slug||!(count>0))return;
  rewardChestEnsure(p);
  p.rewardChest[slug]=(Number(p.rewardChest[slug])||0)+count;
  source=source||{};
  const id=String(source.bundleId||source.id||"unassigned-reward");
  let bundle=p.rewardChestBundles.find((b)=>String(b.id)===id);
  if(!bundle){
    bundle={id,bossId:source.bossId||null,name:source.name||"Recompensa de boss",
      sprite:source.sprite||source.bossId||null,createdAt:Date.now(),items:{}};
    p.rewardChestBundles.push(bundle);
  }
  bundle.items[slug]=(Number(bundle.items[slug])||0)+count;
}
function rewardChestRemoveBundleIfEmpty(p,bundle){
  if(!bundle||Object.keys(bundle.items||{}).some((slug)=>bundle.items[slug]>0))return;
  /* splice in-place (não filter+reatribuir): dentro de instância o array é
   * REF COMPARTILHADA entre os membros da conta (shareInstanceContainers).
   * Um array novo só valia no p clameado — a ref antiga ressuscitava o
   * bundle no próximo tick para os demais personagens. */
  const arr=p.rewardChestBundles||[];const i=arr.indexOf(bundle);
  if(i>=0)arr.splice(i,1);
}
function rewardChestCompactBundles(p){
  const arr=p.rewardChestBundles||[];
  for(let i=arr.length-1;i>=0;i--){const b=arr[i];
    if(!b||!b.items||!Object.keys(b.items).some((k)=>b.items[k]>0))arr.splice(i,1);}
  return arr;
}
function rewardChestAddPouch(p,slug,count){
  if(!p||!slug||!(count>0))return 0;
  const unit=itemUnitWeight(slug);
  // Peso 0 = item sem peso (ex: moeda convertida). Trata como cabendo tudo.
  const fit=unit>0?Math.floor(freeCapacity(p)/unit):Math.floor(count);
  const n=Math.min(Math.floor(count),fit);
  if(n<=0)return 0;
  p.lootPouch=p.lootPouch||{};
  p.lootPouch[slug]=(Number(p.lootPouch[slug])||0)+n;
  return n;
}
const CURRENCY_GOLD={"gold-coin":1,"platinum-coin":100,"crystal-coin":10000};
const SUPPLY_STASH_MAX_SLOTS=20;
function isSupplyItem(slug){return !!(POTIONS[slug]||RUNES[slug]);}
function isAmmoItem(slug){
  const it=ITEMS[slug];
  return !!(AMMO[slug]||(it&&(it.s==="ammo"||it.type==="ammo"||it.slot==="ammo")));
}
function isSupplyStashableItem(slug){
  const it=ITEMS[slug];
  if(!it)return false;
  if(it.supplyStashable)return true;
  return !!(it.charges&&(it.s==="ring"||it.s==="amulet"||it.slot==="ring"||it.slot==="necklace"));
}
function ensureSupplyStash(p){
  if(!p.supplyStash||typeof p.supplyStash!=="object"||Array.isArray(p.supplyStash))p.supplyStash={};
  if(!p.config)p.config={};
  if(!p.config.autoSupplyStash||typeof p.config.autoSupplyStash!=="object"||Array.isArray(p.config.autoSupplyStash))
    p.config.autoSupplyStash={};
  return p.supplyStash;
}
function isAutoSupplyStash(p,slug){
  if(!p||!slug||!isSupplyStashableItem(slug))return false;
  ensureSupplyStash(p);
  return !!p.config.autoSupplyStash[slug];
}
function supplyStashSlotsUsed(p){
  ensureSupplyStash(p);
  let n=0;for(const slug of Object.keys(p.supplyStash))if((p.supplyStash[slug]||0)>0)n++;
  return n;
}
function addSupplyStash(p,slug,count,opts){
  if(!p||!slug||!isSupplyStashableItem(slug))return false;
  count=Math.max(1,Math.floor(Number(count)||1));
  const allowOverflow=!(opts&&opts.allowPouchOverflow===false);
  ensureSupplyStash(p);
  const had=(p.supplyStash[slug]||0)>0;
  if(!had&&supplyStashSlotsUsed(p)>=SUPPLY_STASH_MAX_SLOTS){
    if(!allowOverflow)return false;
    p.lootPouch=p.lootPouch||{};p.lootPouch[slug]=(Number(p.lootPouch[slug])||0)+count;return true;
  }
  p.supplyStash[slug]=(Number(p.supplyStash[slug])||0)+count;return true;
}
/** Move bag/pouch → supply stash (autoritativo). Remove da origem antes de adicionar. */
function moveItemToSupplyStash(p,payload){
  if(!p||!payload||!payload.slug)return false;
  const slug=String(payload.slug),source=String(payload.source||"");
  if(!isSupplyStashableItem(slug))return false;
  const addOpts={allowPouchOverflow:false};
  if(source==="bag"){
    const count=Math.max(0,Math.floor(Number(p.bag&&p.bag[slug])||0));
    if(count<=0)return false;
    p.bag=p.bag||{};delete p.bag[slug];
    if(!addSupplyStash(p,slug,count,addOpts)){p.bag[slug]=(Number(p.bag[slug])||0)+count;return false;}
    return true;
  }
  if(source==="pouch"){
    const count=Math.max(0,Math.floor(Number(p.lootPouch&&p.lootPouch[slug])||0));
    if(count<=0)return false;
    p.lootPouch=p.lootPouch||{};
    p.lootPouch[slug]-=count;if(p.lootPouch[slug]<=0)delete p.lootPouch[slug];
    if(!addSupplyStash(p,slug,count,addOpts)){
      p.lootPouch[slug]=(Number(p.lootPouch[slug])||0)+count;return false;
    }
    return true;
  }
  return false;
}
/** Remove N unidades da Supply Stash (mapa slug→qty de itens cheios). */
function removeSupplyStashCount(p,slug,count){
  if(!p||!slug)return false;
  count=Math.max(1,Math.floor(Number(count)||1));
  ensureSupplyStash(p);
  const have=Math.max(0,Math.floor(Number(p.supplyStash[slug])||0));
  if(have<count)return false;
  p.supplyStash[slug]=have-count;
  if(p.supplyStash[slug]<=0)delete p.supplyStash[slug];
  return true;
}
/**
 * Retira da Supply Stash (autoritativo). dest: "bag" | "pouch" | "destroy".
 * qty null = stack inteira. supplyStash é protected no PUT — sem isto o
 * cliente decrementa e o tick/save restaura o contador fantasma.
 */
function moveItemFromSupplyStash(p,payload){
  if(!p||!payload||!payload.slug)return false;
  const slug=String(payload.slug),dest=String(payload.dest||"bag");
  ensureSupplyStash(p);
  const have=Math.max(0,Math.floor(Number(p.supplyStash[slug])||0));
  if(have<=0)return false;
  const count=payload.qty==null?have:Math.max(1,Math.min(have,Math.floor(Number(payload.qty)||have)));
  if(!removeSupplyStashCount(p,slug,count))return false;
  if(dest==="destroy")return true;
  if(dest==="pouch"){
    p.lootPouch=p.lootPouch||{};
    p.lootPouch[slug]=(Number(p.lootPouch[slug])||0)+count;
    return true;
  }
  if(dest==="bag"){
    if(!authAddItemToBag(p,slug,count)){
      p.supplyStash[slug]=(Number(p.supplyStash[slug])||0)+count;
      return false;
    }
    return true;
  }
  p.supplyStash[slug]=(Number(p.supplyStash[slug])||0)+count;
  return false;
}
/**
 * Equipa 1 unidade da Supply Stash no slot do item (ring/amulet).
 * Força origem stash (não prefere bag/pouch). Item anterior vai para a bag.
 */
function equipFromSupplyStash(p,slug,targetSlot){
  if(!p||!slug)return false;
  const it=ITEMS[slug];
  if(!it||!it.s)return false;
  const slot=String(it.s);
  if(targetSlot&&String(targetSlot)!==slot)return false;
  if(slot!=="ring"&&slot!=="amulet")return false;
  if(it.lvl&&(Number(p.level)||1)<Number(it.lvl))return false;
  if(!accessoryVocOk(p,it))return false;
  ensureSupplyStash(p);
  if((Number(p.supplyStash[slug])||0)<=0)return false;
  if(!removeSupplyStashCount(p,slug,1))return false;
  const cur=p.equip&&p.equip[slot]&&p.equip[slot].item||"";
  if(cur)stashAccessoryToBag(p,slot);
  const charges=accessoryChargesOnEquip(p,slug,undefined);
  p.equip=p.equip||{};
  p.equip[slot]={item:slug,count:1};
  if(charges!=null){p.equip[slot].charges=charges;p.equip[slot].maxCharges=it.charges||charges;}
  return true;
}

/* ----------------------------------------------- equip em instância online
 * O PUT da instância protege equip/lootPouch: troca de equipamento durante o
 * combate precisa passar pela autoridade, senão o tick (200ms) restaura o
 * snapshot anterior — era isso que "forçava" o falcon bow de volta no RP.
 * Espelha equipItemFromContainer do cliente sem recriar o modelo completo de
 * instâncias: a instância equipada só muda de `loc` (bag <-> equip:<slot>),
 * preservando id/tier para o cliente não perder a forja ao receber o tick. */

/* Cabe 1 unidade no bag? (mesma regra de authAddItemToBag, sem mexer no p) */
function authCanAddToBag(p,slug){
  if(!p||!slug)return false;
  const weight=itemUnitWeight(slug);
  if(weight>freeCapacity(p)+1e-9)return false;
  if(authItemNeedsBagInstance(slug))return authBagUsedSlots(p)<authBagSlots(p);
  const had=(Number(p.bag&&p.bag[slug])||0)>0;
  return had||authBagUsedSlots(p)<authBagSlots(p);
}

/* Guarda o item equipado no destino. Preserva instância/tier (loc bag) —
 * nunca deleta a instância de um item tierado, igual ao cliente. */
function stashEquippedAuth(p,slot,dest){
  const e=p.equip&&p.equip[slot];
  if(!e||!e.item){if(p.equip)delete p.equip[slot];return true;}
  const inst=e.instId&&Array.isArray(p.itemInstances)
    ?p.itemInstances.find((i)=>i&&String(i.id)===String(e.instId)):null;
  delete p.equip[slot];
  if(inst){
    if(dest==="bag"||Number(inst.tier)>0){
      inst.loc="bag";
      /* A contagem é DERIVADA das instâncias — escrever bag++ aqui deixava
       * um órfão transitório que o reconcile de hidratação materializava
       * em instância fantasma (item duplicado). O sync recalcula certo. */
      authSyncBagCountsFromInstances(p);
      return true;
    }
    // pouch só aceita sem tier: instância tier 0 vira stack na pouch
    p.itemInstances=p.itemInstances.filter((i)=>i!==inst);
    p.lootPouch=p.lootPouch||{};
    p.lootPouch[e.item]=(Number(p.lootPouch[e.item])||0)+1;
    return true;
  }
  if(dest==="bag"){
    if(!authAddItemToBag(p,e.item,1)){p.equip[slot]=e;return false;}
    return true;
  }
  p.lootPouch=p.lootPouch||{};
  p.lootPouch[e.item]=(Number(p.lootPouch[e.item])||0)+1;
  return true;
}

function depotActionAuth(p,opts){
  opts=opts||{};
  const action=String(opts.action||""),ref=String(opts.ref||"");
  if(!p||!["store","retrieve","equip"].includes(action)||!ref||ref.length>160)
    return {ok:false,msg:"Operação do Depot inválida"};
  const q=JSON.parse(JSON.stringify(p));
  q.bag=q.bag||{};q.equip=q.equip||{};
  q.depot=Array.isArray(q.depot)?q.depot:[];
  q.itemInstances=Array.isArray(q.itemInstances)?q.itemInstances:[];
  const fail=(msg)=>({ok:false,msg});
  const equippedToDepot=(slot,replaceDefault)=>{
    const entry=q.equip[slot];if(!entry)return true;
    if(slot==="ammo")return false;
    if(slot==="backpack"&&entry.item==="bag"){
      if(!replaceDefault)return false;
      delete q.equip[slot];return true;
    }
    if(q.depot.length>=30)return false;
    let inst=entry.instId&&q.itemInstances.find((i)=>i&&String(i.id)===String(entry.instId));
    if(entry.instId&&(!inst||inst.loc!=="equip:"+slot))return false;
    if(!inst&&(authItemNeedsBagInstance(entry.item)||entry.charges!=null||Number(entry.tier)>0)){
      inst={id:"srv-"+crypto.randomBytes(12).toString("hex"),slug:entry.item,tier:Number(entry.tier)||0};
      q.itemInstances.push(inst);
    }
    if(inst){
      for(const key of ["charges","_chargeAcc"])if(entry[key]!=null)inst[key]=entry[key];
      inst.loc="depot";q.depot.push(inst.id);
    }else q.depot.push(entry.item);
    delete q.equip[slot];return true;
  };
  let slug="";
  if(action==="store"){
    if(q.depot.length>=30)return fail("Depot cheio (30 slots)");
    const inst=q.itemInstances.find((i)=>i&&String(i.id)===ref);
    const slot=Object.keys(q.equip).find((s)=>{
      const e=q.equip[s];return e&&(inst?String(e.instId)===ref:e.item===ref)&&
        (!opts.slot||opts.slot===s);
    });
    if(opts.source==="equip"||(inst&&String(inst.loc).startsWith("equip:"))||
        (!inst&&!(Number(q.bag[ref])>0)&&slot)){
      if(!slot||!equippedToDepot(slot,false))return fail("Não foi possível guardar o equipamento");
      slug=inst?inst.slug:ref;
    }else if(inst){
      if(inst.loc!=="bag")return fail("Item não está na mochila");
      slug=inst.slug;inst.loc="depot";q.depot.push(inst.id);
    }else{
      const have=Number(q.bag[ref])||0;
      if(!ITEMS[ref]||have<=0)return fail("Item não está na mochila");
      const n=Math.min(Math.max(1,Math.floor(Number(opts.qty)||1)),have,30-q.depot.length);
      if(n<=0)return fail("Depot cheio (30 slots)");
      slug=ref;q.bag[ref]-=n;if(q.bag[ref]<=0)delete q.bag[ref];
      for(let i=0;i<n;i++)q.depot.push(ref);
    }
  }else{
    const index=q.depot.findIndex((entry)=>String(entry)===ref);
    if(index<0)return fail("Item não está no Depot");
    const inst=q.itemInstances.find((i)=>i&&String(i.id)===ref);
    if(inst&&inst.loc!=="depot")return fail("Instância não está no Depot");
    slug=inst?String(inst.slug):ref;
    const it=ITEMS[slug];if(!it)return fail("Item desconhecido");
    q.depot.splice(index,1);
    if(action==="equip"){
      if(!it.s||it.s==="ammo")return fail("Item não pode ser equipado");
      if(!equippedToDepot(String(it.s),true))return fail("Depot cheio para guardar o item anterior");
      if(it.s==="weapon"&&it.th&&q.equip.shield){
        const shield=ITEMS[q.equip.shield.item];
        if((!shield||shield.t!=="quiver")&&!equippedToDepot("shield",false))
          return fail("Depot cheio para guardar o escudo");
      }
    }
    if(itemUnitWeight(slug)>freeCapacity(q)+1e-9)return fail("Capacidade insuficiente");
    let incoming=inst;
    if(incoming){
      incoming.loc="bag";
      if(authItemNeedsBagInstance(slug))q.bag[slug]=(Number(q.bag[slug])||0)+1;
    }else if(action==="equip"){
      if(authItemNeedsBagInstance(slug)){
        incoming={id:"srv-"+crypto.randomBytes(12).toString("hex"),slug,loc:"bag",tier:0};
        q.itemInstances.push(incoming);
      }
      q.bag[slug]=(Number(q.bag[slug])||0)+1;
    }else if(!authAddItemToBag(q,slug,1))return fail("Mochila cheia");
    if(action==="equip"){
      const result=equipFromContainerAuth(q,slug,"bag",{instId:incoming&&incoming.id});
      if(!result.ok)return result;
    }
  }
  authSyncBagCountsFromInstances(q);
  if(authBagUsedSlots(q)>authBagSlots(q))return fail("Mochila cheia");
  for(const key of ["bag","depot","equip","itemInstances","config"])p[key]=q[key];
  const name=ITEMS[slug]&&(ITEMS[slug].n||ITEMS[slug].name)||slug;
  return {ok:true,msg:name+(action==="store"?" guardado no Depot.":action==="equip"?" equipado.":" retirado do Depot.")};
}

/* Troca de equipamento com fonte bag/pouch (espelho do equipItemFromContainer).
 * Também aplica a munição automática por tipo de arma (autoAmmoForWeaponAuth). */
function equipFromContainerAuth(p,slug,source,opts){
  opts=opts||{};
  const it=ITEMS[slug];
  if(!p||!it||!it.s)return {ok:false,msg:"Esse item não é equipável"};
  let slot=String(it.s);
  if(slot==="ammo")return {ok:false,msg:"Use a seleção de munição do quiver"};
  /* Segundo slot de arma do paladino (arco/besta reserva — o helper alterna
   * a arma "na mão" por nº de alvos). Só distance e só paladin/RP. */
  if(String(opts.slot||"")==="weapon2"){
    const vocW2=String(p.voc||"").toLowerCase().replace(/[^a-z]/g,"");
    if(vocW2!=="paladin"&&vocW2!=="royalpaladin")
      return {ok:false,msg:"Somente paladins têm o segundo slot de arma"};
    if(slot!=="weapon"||!(it.t==="distance"||it.type==="distance"))
      return {ok:false,msg:"O segundo slot só aceita arco ou crossbow"};
    slot="weapon2";
  }
  const fromPouch=source==="pouch";
  if(fromPouch)return {ok:false,msg:"Mova o item da Loot Pouch para a mochila antes de equipar"};
  // Presença ANTES dos requisitos: se o item não está no container informado
  // (ex.: drag de pouch→bag que ainda não persistiu no servidor), o erro
  // verdadeiro é "item não está na mochila/pouch" — não "vocação/nível".
  // Isso evitava o toast enganoso de "Vocação incompatível" em desync.
  let takenInst=null;
  if(fromPouch){
    const n=Number(p.lootPouch&&p.lootPouch[slug])||0;
    if(n<=0)return {ok:false,msg:"Item não está na Loot Pouch"};
  }else if(authItemNeedsBagInstance(slug)||opts.instId){
    // Itens instanciados: a presença é o itemInstances (loc "bag"), não o
    // contador p.bag[slug] — o contador diverge quando a bag vem do shared
    // inventory (instância compartilhada sem entrada no mapa de stacks),
    // e o equip falhava com "Item não está na mochila" estando visível.
    const arr=p.itemInstances||[];
    const idx=arr.findIndex((inst)=>inst&&inst.loc==="bag"&&String(inst.slug)===String(slug)&&
      (!opts.instId||String(inst.id)===String(opts.instId)));
    if(idx<0)return {ok:false,msg:"Item não está na mochila"};
    takenInst=arr[idx];
    p.itemInstances=arr.filter((_,i)=>i!==idx);
  }else{
    const n=Number(p.bag&&p.bag[slug])||0;
    if(n<=0)return {ok:false,msg:"Item não está na mochila"};
  }
  const lvl=Number(it.lvl!==undefined?it.lvl:it.level)||0;
  if(lvl>(Number(p.level)||1))return {ok:false,msg:"Nível insuficiente"};
  if(!authVocAllowed(p,it))
    return {ok:false,msg:"Vocação incompatível"};
  const vocNorm=String(p&&p.voc||"").toLowerCase().replace(/[^a-z]/g,"");
  if((it.t==="quiver"||it.type==="quiver"||it.s==="quiver")&&vocNorm!=="paladin"&&vocNorm!=="royalpaladin")
    return {ok:false,msg:"Somente paladins podem equipar quiver"};
  if(slot==="shield"&&it.t!=="quiver"){
    const w=p.equip&&p.equip.weapon,wi=w&&ITEMS[w.item];
    if(wi&&wi.th)return {ok:false,msg:"Arma de duas mãos impede escudo/spellbook"};
  }
  // Arma 2H também devolve o escudo (não o quiver) — valida espaço antes.
  const old=p.equip&&p.equip[slot];
  const shieldBack=slot==="weapon"&&it.th&&p.equip&&p.equip.shield&&(()=>{
    const sh=ITEMS[p.equip.shield.item];
    return !sh||(sh.t!=="quiver"&&sh.type!=="quiver"&&sh.s!=="quiver");
  })()?p.equip.shield:null;
  const toStash=[];
  const oldIsDefaultBackpack=slot==="backpack"&&old&&old.item==="bag";
  if(old&&old.item&&old.item!==slug&&!oldIsDefaultBackpack)toStash.push({slot:slot,entry:old});
  if(shieldBack)toStash.push({slot:"shield",entry:shieldBack});
  for(const s of toStash){
    const toBag=!fromPouch||s.entry.instId;
    if(toBag&&!authCanAddToBag(p,s.entry.item))
      return {ok:false,msg:"Mochila cheia para guardar o item anterior"};
  }
  // retira o novo do bag/pouch (presença já validada acima)
  if(fromPouch){
    const n=Number(p.lootPouch&&p.lootPouch[slug])||0;
    if(n>1)p.lootPouch[slug]=n-1;else delete p.lootPouch[slug];
  }else if(!takenInst||authItemNeedsBagInstance(slug)){
    const n=Number(p.bag&&p.bag[slug])||0;
    if(n>1)p.bag[slug]=n-1;else delete p.bag[slug];
  }
  for(const s of toStash){
    if(!stashEquippedAuth(p,s.slot,fromPouch?"pouch":"bag")){
      // rollback do item retirado
      if(fromPouch)p.lootPouch[slug]=(Number(p.lootPouch[slug])||0)+1;
      else{p.bag[slug]=(Number(p.bag[slug])||0)+1;if(takenInst)p.itemInstances.push(takenInst);}
      return {ok:false,msg:"Não foi possível guardar o item anterior"};
    }
  }
  p.equip=p.equip||{};
  p.equip[slot]={item:slug,count:1};
  if(takenInst){
    takenInst.loc="equip:"+slot;
    p.itemInstances=p.itemInstances||[];
    p.itemInstances.push(takenInst);
    p.equip[slot].instId=takenInst.id;
    p.equip[slot].tier=takenInst.tier||0;
    for(const key of ["charges","_chargeAcc"])if(takenInst[key]!=null)p.equip[slot][key]=takenInst[key];
  }
  autoAmmoForWeaponAuth(p,slug,it);
  return {ok:true};
}

function unequipFromContainerAuth(p,slot,dest){
  if(!p||!slot||slot==="backpack"||slot==="ammo")return {ok:false,msg:"Slot não pode ser removido"};
  if(!p.equip||!p.equip[slot])return {ok:false,msg:"Nada equipado neste slot"};
  const ok=stashEquippedAuth(p,String(slot),dest||"bag");
  return {ok:ok,msg:ok?"":"Não foi possível guardar o item"};
}

/* Ao equipar bow/crossbow, seleciona a munição do tipo certo usando a última
 * usada daquele tipo (config.refillArrow / refillBolt — o estado pedido pelo
 * jogador). Sem registro anterior cai na arrow/bolt base. Armas de arremesso
 * e personagens sem quiver não mudam de munição. */
function autoAmmoForWeaponAuth(p,slug,it){
  if(!p||!it)return;
  const kind=weaponAmmoKind(it,slug);
  if(!kind)return;
  if(!equippedQuiver(p))return;
  const cfg=p.config=p.config||{};
  const want=kind==="bolt"?cfg.refillBolt:cfg.refillArrow;
  const ammoSlug=want||(kind==="bolt"?"bolt":"arrow");
  const am=ITEMS[ammoSlug];
  if(!am||!(am.s==="ammo"||am.slot==="ammo"||am.type==="ammo"))return;
  const amLvl=Number(am.lvl!==undefined?am.lvl:am.level)||0;
  if(amLvl>(Number(p.level)||1))return;
  if(!ammoCompatibleWithWeapon(am,slug))return;
  p.equip=p.equip||{};
  p.equip.ammo={item:ammoSlug,count:null};
  if(kind==="arrow"){cfg.refillArrow=ammoSlug;if(!cfg.refillBolt)cfg.refillBolt="";}
  else{cfg.refillBolt=ammoSlug;if(!cfg.refillArrow)cfg.refillArrow="";}
  return ammoSlug;
}

/* --------------------------------------------------- dual-weapon do RP
 * Espelho do combat.js do cliente (paladinWeaponPick/Swap): equip.weapon é
 * sempre a arma "na mão"; weapon2 a reserva. O Helper define "use crossbow
 * com N alvos" / "use bow com M alvos" — a arma ativa é a do tipo com o
 * MAIOR threshold <= nº de alvos vivos (abaixo dos dois, o MENOR; empate,
 * a atual). O jogador nunca alterna manualmente. */
function paladinDualWeaponOkAuth(p){
  const v=String(p&&p.voc||"").toLowerCase().replace(/[^a-z]/g,"");
  return v==="paladin"||v==="royalpaladin";}
function paladinWeaponKindOfAuth(p,slot){
  const e=p&&p.equip&&p.equip[slot];
  if(!e||!e.item)return null;
  const it=ITEMS[e.item];
  if(!it||!(it.t==="distance"||it.type==="distance"))return null;
  return weaponAmmoKind(it,e.item);}
function paladinWeaponPickAuth(p,targets){
  if(!paladinDualWeaponOkAuth(p))return null;
  const k1=paladinWeaponKindOfAuth(p,"weapon");
  const k2=paladinWeaponKindOfAuth(p,"weapon2");
  if(!k1||!k2){
    // Mão vazia + reserva carregada promove a reserva; arma não-distance na
    // mão (spear/melee) ou slot único = escolha explícita, a regra não toca.
    if(!k2)return null;
    return (!k1&&p.equip.weapon&&p.equip.weapon.item)?null:"weapon2";}
  if(k1===k2)return null;
  const cfg=p.config||{};
  const bowThr=Math.max(1,Math.floor(Number(cfg.rpBowTargets)||2));
  const xbowThr=Math.max(1,Math.floor(Number(cfg.rpXbowTargets)||1));
  const n=Math.max(0,Math.floor(Number(targets)||0));
  let want;
  if(n>=bowThr&&n>=xbowThr)want=bowThr>=xbowThr?"arrow":"bolt";
  else if(n>=bowThr)want="arrow";
  else if(n>=xbowThr)want="bolt";
  else want=bowThr<=xbowThr?"arrow":"bolt";
  if(bowThr===xbowThr&&n>=bowThr)want=k1;
  return k1===want?"weapon":"weapon2";}
function paladinWeaponSwapAuth(p){
  const eq=p.equip,tmp=eq.weapon;
  eq.weapon=eq.weapon2;eq.weapon2=tmp;
  for(const slot of ["weapon","weapon2"]){
    const e=eq[slot];
    if(!e||!e.instId||!Array.isArray(p.itemInstances))continue;
    const inst=p.itemInstances.find((i)=>i&&String(i.id)===String(e.instId));
    if(inst)inst.loc="equip:"+slot;
  }
  const w=eq.weapon;
  if(!w||!w.item)return;
  const cur=eq.ammo&&eq.ammo.item?ITEMS[eq.ammo.item]:null;
  if(cur&&ammoCompatibleWithWeapon(cur,w.item))return;
  autoAmmoForWeaponAuth(p,w.item,ITEMS[w.item]);}
function paladinAutoWeaponAuth(p,living){
  if(!p||!p.equip||!p.equip.weapon2)return;
  const targets=(Array.isArray(living)?living:[]).filter((m)=>m&&m.hp>0).length;
  if(paladinWeaponPickAuth(p,targets)==="weapon2")paladinWeaponSwapAuth(p);}
function creditHuntLoot(p,slug,count){
  if(!p||!slug)return {ok:false,discarded:true};
  count=Math.max(1,Math.floor(Number(count)||1));
  // NÃO COLETAR: ignora o drop (não pouch/stash/bag). Moedas/supplies/ammo
  // também respeitam a lista — o jogador pediu skip explícito.
  if(isAuthNoCollect(p,slug))return {ok:true,discarded:false,skipped:true,noCollect:true};
  const unit=CURRENCY_GOLD[slug];
  if(unit){
    const gained=unit*count;
    p.gold=(Number(p.gold)||0)+gained;
    return {ok:true,discarded:false,gold:gained,currency:true};
  }
  /* Supplies são itens reais (CARGAS removido): seguem o caminho normal de
   * loot — pouch com checagem de capacidade — e são vendidas pelo
   * autoseller ao preço de compra do NPC. */
  if(isAmmoItem(slug)){p.ammo=p.ammo||{};p.ammo[slug]=(Number(p.ammo[slug])||0)+count;return {ok:true,discarded:false};}
  const weight=itemUnitWeight(slug)*count;
  if(weight>freeCapacity(p)+1e-9)return {ok:false,discarded:true,reason:"cap"};
  if(isAutoSupplyStash(p,slug)){addSupplyStash(p,slug,count);return {ok:true,discarded:false,stash:true};}
  p.lootPouch=p.lootPouch||{};p.lootPouch[slug]=(Number(p.lootPouch[slug])||0)+count;
  return {ok:true,discarded:false};
}
function rewardChestClaimOne(p,slug,bundleId){
  if(!p||!slug)return false;
  rewardChestEnsure(p);
  let count=0;
  if(bundleId){
    const bundle=(p.rewardChestBundles||[]).find((b)=>String(b.id)===String(bundleId));
    if(!bundle||!bundle.items||!bundle.items[slug])return false;
    count=Number(bundle.items[slug])||0;if(!count)return false;
    const n=rewardChestAddPouch(p,slug,count);if(n<=0)return false;
    bundle.items[slug]=count-n;
    if(bundle.items[slug]<=0)delete bundle.items[slug];
    rewardChestRemoveBundleIfEmpty(p,bundle);
  }else{
    count=Number(p.rewardChest[slug])||0;if(!count)return false;
    const n=rewardChestAddPouch(p,slug,count);if(n<=0)return false;
    let remaining=n;
    for(const bundle of p.rewardChestBundles||[]){
      if(remaining<=0)break;
      const bcount=Number(bundle.items[slug])||0;
      if(bcount<=0)continue;
      const take=Math.min(bcount,remaining);
      bundle.items[slug]-=take;
      if(bundle.items[slug]<=0)delete bundle.items[slug];
      remaining-=take;
    }
    rewardChestCompactBundles(p);
  }
  p.rewardChest[slug]=Math.max(0,(Number(p.rewardChest[slug])||0)-n);
  if(!p.rewardChest[slug])delete p.rewardChest[slug];
  return true;
}
function rewardChestClaimBundle(p,bundleId){
  rewardChestEnsure(p);
  const bundle=(p.rewardChestBundles||[]).find((b)=>String(b.id)===String(bundleId));
  if(!bundle)return 0;
  let types=0;
  for(const slug of Object.keys(bundle.items||{})){
    const count=Number(bundle.items[slug])||0;if(count<=0)continue;
    const n=rewardChestAddPouch(p,slug,count);
    if(n<=0)continue;
    bundle.items[slug]=count-n;
    if(bundle.items[slug]<=0)delete bundle.items[slug];
    p.rewardChest[slug]=Math.max(0,(Number(p.rewardChest[slug])||0)-n);
    if(!p.rewardChest[slug])delete p.rewardChest[slug];
    types++;
  }
  rewardChestRemoveBundleIfEmpty(p,bundle);
  return types;
}
/* Descarte de pacote vazio ("NOTHING"): só remove se o bundle não tiver item
 * com contagem — um discard de pacote com drops não pode sumir com o loot. */
function rewardChestDiscardBundle(p,bundleId){
  if(!p||bundleId==null)return 0;
  rewardChestEnsure(p);
  const bundle=(p.rewardChestBundles||[]).find((b)=>String(b.id)===String(bundleId));
  if(!bundle)return 0;
  if(Object.keys(bundle.items||{}).some((k)=>Number(bundle.items[k])>0))return 0;
  const i=p.rewardChestBundles.indexOf(bundle);
  if(i>=0)p.rewardChestBundles.splice(i,1);
  return 1;
}
/* COLLECT ALL drena os bundles UM BOSS POR VEZ, na ordem em que entraram no
 * baú: o boss totalmente recolhido some da lista; o que sobrar parcial fica
 * visível com o restante. Sem limite artificial — apenas a cap livre do
 * personagem (rewardChestAddPouch) restringe a coleta. */
function rewardChestClaimAll(p){
  if(!p)return 0;
  rewardChestEnsure(p);
  let total=0;
  const noRoom=()=>freeCapacity(p)<0.01;
  const takeFromBundle=(bundle)=>{
    for(const slug of Object.keys(bundle.items||{})){
      if(noRoom())return;
      const count=Number(bundle.items[slug])||0;if(count<=0)continue;
      const n=rewardChestAddPouch(p,slug,count);
      if(n<=0)continue;
      bundle.items[slug]=count-n;
      if(bundle.items[slug]<=0)delete bundle.items[slug];
      p.rewardChest[slug]=Math.max(0,(Number(p.rewardChest[slug])||0)-n);
      if(!p.rewardChest[slug])delete p.rewardChest[slug];
      total+=n;
    }
  };
  for(const bundle of p.rewardChestBundles||[]){
    if(noRoom())break;
    if(bundle&&bundle.items)takeFromBundle(bundle);
  }
  // Sobra agregada sem bundle (legado): mesma lógica, deduz na ordem.
  for(const slug of Object.keys(p.rewardChest||{})){
    if(noRoom())break;
    const count=Number(p.rewardChest[slug])||0;if(count<=0)continue;
    const n=rewardChestAddPouch(p,slug,count);
    if(n<=0)continue;
    p.rewardChest[slug]=count-n;
    if(!p.rewardChest[slug])delete p.rewardChest[slug];
    let remaining=n;
    for(const bundle of p.rewardChestBundles||[]){
      if(remaining<=0)break;
      const bcount=Number(bundle.items[slug])||0;
      if(bcount<=0)continue;
      const take=Math.min(bcount,remaining);
      bundle.items[slug]-=take;
      if(bundle.items[slug]<=0)delete bundle.items[slug];
      remaining-=take;
    }
    total+=n;
  }
  rewardChestCompactBundles(p);
  return total;
}
/* Goshnar's Taints — port do soulwar.js (idle). Só atuam em Soul War zones /
 * bosses Goshnar e expiram 14 dias após a primeira mácula. */
const SOULWAR_TAINT_DURATION=14*24*60*60*1000;
const SOULWAR_TAINTS=[
  {id:"teleport",name:"Taint of Teleportation",icon:"goshnar-taint-1",exp:1.045},
  {id:"spawn",name:"Taint of Duplication",icon:"goshnar-taint-2",exp:1.092},
  {id:"damage",name:"Taint of Pain",icon:"goshnar-taint-3",exp:1.141},
  {id:"heal",name:"Taint of Renewal",icon:"goshnar-taint-4",exp:1.192},
  {id:"loss",name:"Taint of Loss",icon:"goshnar-taint-5",exp:1.246},
];
const SOULWAR_TAINT_BOSSES=["goshnar-s-malice","goshnar-s-spite","goshnar-s-greed","goshnar-s-hatred","goshnar-s-cruelty"];
function soulwarTaintState(p,now){
  if(!p)return null;
  p.soulWarTaints=p.soulWarTaints||{level:0,firstAt:0,bosses:{}};
  const st=p.soulWarTaints;st.bosses=st.bosses||{};
  const ts=Number(now)||Date.now();
  if(st.firstAt&&ts-Number(st.firstAt)>=SOULWAR_TAINT_DURATION){st.level=0;st.firstAt=0;st.bosses={};}
  return st;
}
function soulwarTaintLevel(p,now){
  const st=soulwarTaintState(p,now);
  return st?Math.max(0,Math.min(5,Number(st.level)||0)):0;
}
function soulwarInTaintZone(auth){
  if(!auth)return false;
  if(auth.bossId&&SOULWAR_TAINT_BOSSES.indexOf(String(auth.bossId))!==-1)return true;
  const hunt=HUNTS[auth.huntId];
  return !!(hunt&&hunt.soulWarZone);
}
function soulwarTaintDamageMultiplier(auth,p){
  return soulwarInTaintZone(auth)&&soulwarTaintLevel(p,auth&&auth.clock)>=3?1.15:1;
}
function soulwarTaintExpMultiplier(auth,p){
  if(!soulwarInTaintZone(auth))return 1;
  const level=soulwarTaintLevel(p,auth&&auth.clock);
  return level?SOULWAR_TAINTS[level-1].exp:1;
}
/* Grants disparados pelo ABATE de um boss de arena (espelho do
 * bossKillGrant do cliente, que lê BOSS_DEFS[id].killReward). O engine não
 * carrega game.js — a tabela fica duplicada aqui e cobre o que a luta
 * autoritativa precisa persistir no save dos membros. */
const BOSS_KILL_REWARDS={
  "ungrezz":{
    outfit:{base:"demon-hunter",addons:0},
    bossAccess:"inquisition-demon-forge",
  },
};
function bossKillGrant(p,bossId){
  const reward=p&&BOSS_KILL_REWARDS[String(bossId||"")];
  if(!reward)return null;
  if(reward.bossAccess){
    p.bossAccess=p.bossAccess||{};
    p.bossAccess[reward.bossAccess]=true;
  }
  if(reward.outfit&&reward.outfit.base){
    p.wardrobe=p.wardrobe||{outfits:{},mounts:{}};
    p.wardrobe.outfits=p.wardrobe.outfits||{};
    const outfitId=reward.outfit.base+"-"+(p.sexo==="f"?"f":"m");
    const cur=Number(p.wardrobe.outfits[outfitId])||0;
    p.wardrobe.outfits[outfitId]=Math.max(cur,Number(reward.outfit.addons)||0);
  }
  return reward;
}

/* ================== THE INQUISITION (instância global) ==================
 * Uma única sala persistente compartilhada por todas as contas: paths
 * isolados ligados por teleportes de célula, respawn por área em slots
 * fixos de 45s, morte expulsa o char da quest e o Ushuriel ressurge após a
 * janela do corpo-teleporte (120s). Nada aqui encerra a instância. */
const INQ_RESPAWN_MS=45000,INQ_TELEPORT_COOLDOWN_MS=1500;

function sanitizeInqAreas(list,w,h){
  const out=[];
  if(!Array.isArray(list))return out;
  for(const a of list){
    if(!a||typeof a!=="object")continue;
    const r=a.rect||{};
    const rect={x1:Math.max(0,Math.min(w-1,Math.floor(Number(r.x1)||0))),
      y1:Math.max(0,Math.min(h-1,Math.floor(Number(r.y1)||0))),
      x2:Math.max(0,Math.min(w-1,Math.floor(Number(r.x2)||0))),
      y2:Math.max(0,Math.min(h-1,Math.floor(Number(r.y2)||0)))};
    if(rect.x2<rect.x1||rect.y2<rect.y1)continue;
    const pool=(Array.isArray(a.pool)?a.pool:[]).map((e)=>({
      slug:String(e&&e.slug||""),w:Math.max(0,Number(e&&e.w)||1)}))
      .filter((e)=>e.slug&&e.w>0&&monsterDef(e.slug));
    if(!pool.length)continue;
    const count=Math.max(1,Math.min(64,Math.floor(Number(a.count)||1)));
    const slots=[];
    /* Reidratação: slots round-tripados carregam o mobId vivo — sem isso o
     * restart enxergaria todos os slots vazios e spawnaria duplicatas. */
    const oldSlots=Array.isArray(a.slots)?a.slots:[];
    for(let i=0;i<count;i++){
      const os=oldSlots[i]||{};
      slots.push({mobId:os.mobId?String(os.mobId):null,
        respawnAt:Math.max(0,Number(os.respawnAt)||0)});
    }
    out.push({id:String(a.id||("area-"+out.length)),rect,pool,count,
      respawnMs:Math.max(1000,Number(a.respawnMs)||INQ_RESPAWN_MS),slots});
  }
  return out.slice(0,32);
}
function sanitizeInqTeleports(list,w,h){
  const out=[];
  if(!Array.isArray(list))return out;
  for(const t of list){
    if(!t||!t.to)continue;
    const x=Math.floor(Number(t.x)),y=Math.floor(Number(t.y)),
      dx=Math.floor(Number(t.to.x)),dy=Math.floor(Number(t.to.y));
    if(!Number.isFinite(x)||!Number.isFinite(y)||!Number.isFinite(dx)||!Number.isFinite(dy))continue;
    if(x<0||y<0||x>=w||y>=h||dx<0||dy<0||dx>=w||dy>=h)continue;
    out.push({x,y,to:{x:dx,y:dy}});
  }
  return out.slice(0,64);
}
function sanitizeInqThrones(obj,w,h){
  const out={};
  if(!obj||typeof obj!=="object")return out;
  for(const k of Object.keys(obj)){
    const e=obj[k]||{},x=Math.floor(Number(e.x)),y=Math.floor(Number(e.y));
    if(!Number.isFinite(x)||!Number.isFinite(y)||x<0||y<0||x>=w||y>=h)continue;
    out[String(k)]={x,y};
  }
  return out;
}
function sanitizeInqUshuriel(obj,w,h){
  if(!obj||typeof obj!=="object")return null;
  const room=obj.room||null,cell=obj.bossCell||null;
  if(!room||!cell)return null;
  const x1=Math.max(0,Math.min(w-1,Math.floor(Number(room.x1)||0))),
    y1=Math.max(0,Math.min(h-1,Math.floor(Number(room.y1)||0))),
    x2=Math.max(0,Math.min(w-1,Math.floor(Number(room.x2)||0))),
    y2=Math.max(0,Math.min(h-1,Math.floor(Number(room.y2)||0)));
  if(x2<x1||y2<y1)return null;
  return {
    room:{x1,y1,x2,y2},
    bossCell:{x:Math.max(x1,Math.min(x2,Math.floor(Number(cell.x)||x1))),
      y:Math.max(y1,Math.min(y2,Math.floor(Number(cell.y)||y1)))},
    slug:String(obj.slug||"ushuriel"),
    access:String(obj.access||"inquisition-crystals-cave"),
    toThrone:String(obj.toThrone||"crystals-cave"),
    outfitAddon:Math.max(0,Math.min(3,Number(obj.outfitAddon)||0)),
    completeAccess:String(obj.completeAccess||""),
    corpseMs:Math.max(10000,Number(obj.corpseMs)||120000),
    alive:!!obj.alive,respawnAt:Math.max(0,Number(obj.respawnAt)||0),
    corpse:obj.corpse&&obj.corpse.to?{
      x:Math.floor(Number(obj.corpse.x)),y:Math.floor(Number(obj.corpse.y)),
      expiresAt:Math.max(0,Number(obj.corpse.expiresAt)||0),
      to:{x:Math.floor(Number(obj.corpse.to.x)),y:Math.floor(Number(obj.corpse.to.y))},
    }:null,
  };
}
/* Célula livre e caminhável dentro do rect (scan + fallback aleatório). */
function inqFreeCellInRect(auth,rect){
  const used=authorityOccupancy(auth,null);
  const cells=[];
  for(let y=rect.y1;y<=rect.y2;y++)for(let x=rect.x1;x<=rect.x2;x++){
    if(authorityCellBlocked(auth,x,y))continue;
    if(used.has(x+":"+y))continue;
    cells.push({cx:x,cy:y});
  }
  if(!cells.length)return null;
  return cells[Math.floor(random(auth)*cells.length)]||cells[0];
}
function inqPickSlug(auth,pool){
  let total=0;for(const e of pool)total+=e.w;
  let roll=random(auth)*total;
  for(const e of pool){roll-=e.w;if(roll<=0)return e.slug;}
  return pool[pool.length-1].slug;
}
function inqSpawnMob(auth,slug,boss,id,cx,cy){
  const mob=makeMob(auth,String(slug),!!boss,String(id||""),null);
  if(!mob)return null;
  const gw=Number(auth.gridW)||30,gh=Number(auth.gridH)||30;
  mob.cx=cx;mob.cy=cy;mob.x=(cx+.5)/gw;mob.y=(cy+.5)/gh;mob.sx=mob.x;mob.sy=mob.y;
  auth.mobs.push(mob);
  return mob;
}
/* Escopo de recompensa na instância global: a "party" engajada no mob —
 * partyKey do alvo atual do mob (quem ele está atacando); sem alvo, o
 * jogador vivo mais próximo. */
function inqRewardScope(auth,mob){
  if(!auth||!mob)return [];
  let anchor=null;
  try{anchor=authorityMobTarget(auth,mob);}catch(e){anchor=null;}
  if(!anchor){
    let bd=1e9;
    for(const item of auth.players||[]){
      if(!item||!item.p||!(item.p.hp>0))continue;
      const d=Math.abs((Number(item.cx)||0)-(Number(mob.cx)||0))+
        Math.abs((Number(item.cy)||0)-(Number(mob.cy)||0));
      if(d<bd){bd=d;anchor=item;}
    }
  }
  if(!anchor)return [];
  const key=playerPartyKey(anchor);
  return (auth.players||[]).filter((item)=>item&&playerPartyKey(item)===key);
}
/* Ushuriel cai: acesso ao próximo trono para quem está na sala, corpo vira
 * teleporte por corpseMs e o boss ressurge quando a janela fecha. */
function inqOnBossDeath(auth,mob,stepTs,now){
  const u=auth.inqUshuriel;
  if(u&&mob&&String(mob.slug||"")===u.slug){
    const expires=Number(now)+u.corpseMs;
    for(const item of auth.players||[]){
      if(!item||!item.p||!(item.p.hp>0))continue;
      const g=entityGridCell(item,auth);
      if(g.cx<u.room.x1||g.cx>u.room.x2||g.cy<u.room.y1||g.cy>u.room.y2)continue;
      item.p.bossAccess=item.p.bossAccess||{};
      item.p.bossAccess[u.access]=true;
      if(u.outfitAddon>0){
        item.p.wardrobe=item.p.wardrobe||{outfits:{},mounts:{}};
        item.p.wardrobe.outfits=item.p.wardrobe.outfits||{};
        const oid="demon-hunter-"+(item.p.sexo==="f"?"f":"m");
        const cur=Number(item.p.wardrobe.outfits[oid])||0;
        item.p.wardrobe.outfits[oid]=Math.max(cur,u.outfitAddon);
      }
      if(u.completeAccess)item.p.bossAccess[u.completeAccess]=true;
      const pos=entityPosition(item,.5,.5);
      auth.events.push({t:"effect",id:String(item.id),access:u.access,
        x:pos.x,y:pos.y,screen:true,fx:"magic-green",ts:stepTs+200});
    }
    const dest=auth.inqThrones[u.toThrone]||{x:mob.cx,y:mob.cy};
    u.corpse={x:Number(mob.cx),y:Number(mob.cy),expiresAt:expires,
      to:{x:Number(dest.x),y:Number(dest.y)}};
    u.alive=false;u.respawnAt=expires;
    const deadPos=entityPosition(mob,.5,.5);
    auth.events.push({t:"effect",x:deadPos.x,y:deadPos.y,screen:true,
      fx:"magic-blue",ts:stepTs+300});
  }
}
function inqWarpPlayer(auth,item,to,now,fx){
  const gw=Number(auth.gridW)||30,gh=Number(auth.gridH)||30;
  item.cx=Math.max(0,Math.min(gw-1,Math.floor(Number(to.x))));
  item.cy=Math.max(0,Math.min(gh-1,Math.floor(Number(to.y))));
  item.x=(item.cx+.5)/gw;item.y=(item.cy+.5)/gh;
  item.sx=item.x;item.sy=item.y;
  item.targetId=null;item.aimId=null;item._inqTeleAt=Number(now);
  auth.events.push({t:"effect",id:String(item.id),x:item.x,y:item.y,
    screen:true,fx:fx||"magic-blue",ts:Number(now)});
}
/* Tick da quest persistente — roda dentro do step quando auth.inquisition. */
function inquisitionTick(auth,now){
  if(!auth||!auth.inquisition)return;
  /* 1) Respawn por slot: mob morto desmarca o slot; 45s depois nasce um
   * novo slug sorteado do pool em célula livre da área. */
  for(const area of auth.inqAreas||[]){
    for(let i=0;i<area.slots.length;i++){
      const slot=area.slots[i];
      const alive=slot.mobId&&(auth.mobs||[]).some((m)=>m&&m.hp>0&&String(m.id)===String(slot.mobId));
      if(alive)continue;
      if(slot.mobId&&!slot.respawnAt)slot.respawnAt=Number(now)+area.respawnMs;
      if(!slot.respawnAt)slot.respawnAt=Number(now);
      if(slot.respawnAt>now)continue;
      const cell=inqFreeCellInRect(auth,area.rect);
      if(!cell){slot.respawnAt=Number(now)+3000;continue;}
      const slug=inqPickSlug(auth,area.pool);
      const mob=inqSpawnMob(auth,slug,false,"inq-"+area.id+"-"+i,cell.cx,cell.cy);
      if(mob){
        mob._inqArea=area.id;mob._inqSlot=i;
        slot.mobId=mob.id;slot.respawnAt=0;
      }else slot.respawnAt=Number(now)+3000;
    }
  }
  /* 2) Teleportes de célula (saídas de path + corpo do Ushuriel): piso
   * no tile warpa o char para o destino. Cooldown anti-loop de 1,5s. */
  const u=auth.inqUshuriel;
  const corpse=u&&u.corpse&&Number(u.corpse.expiresAt)>now?u.corpse:null;
  if(u&&u.corpse&&!corpse){
    u.corpse=null;
  }
  for(const item of auth.players||[]){
    if(!item||!item.p||!(item.p.hp>0))continue;
    if(Number(item._inqTeleAt)&&now-Number(item._inqTeleAt)<INQ_TELEPORT_COOLDOWN_MS)continue;
    const g=entityGridCell(item,auth);
    if(corpse&&g.cx===corpse.x&&g.cy===corpse.y){
      inqWarpPlayer(auth,item,corpse.to,now,"magic-blue");
      continue;
    }
    for(const t of auth.inqTeleports||[]){
      if(g.cx===t.x&&g.cy===t.y){inqWarpPlayer(auth,item,t.to,now,"magic-blue");break;}
    }
  }
  /* 3) Ushuriel: janela do corpo fechou → ressurge no bossCell. */
  if(u&&!u.alive&&(!u.respawnAt||u.respawnAt<=now)){
    const cell=inqFreeCellInRect(auth,{x1:u.bossCell.x,y1:u.bossCell.y,x2:u.bossCell.x,y2:u.bossCell.y})||
      inqFreeCellInRect(auth,u.room)||u.bossCell;
    const mob=inqSpawnMob(auth,u.slug,true,"ushuriel",cell.cx,cell.cy);
    if(mob){u.alive=true;u.respawnAt=0;
      const pos=entityPosition(mob,.5,.5);
      auth.events.push({t:"effect",mob:u.slug,mobId:String(mob.id),
        x:pos.x,y:pos.y,screen:true,fx:"magic-purple",ts:Number(now)});}
  }
  /* 4) Morte expulsa: hp<=0 sai da instância (a conta resolve o retorno
   * à cidade via inqExpelled — espelhado no descriptor). */
  const players=auth.players||[];
  for(let i=players.length-1;i>=0;i--){
    const item=players[i];
    if(!item||!item.p||Number(item.p.hp)>0)continue;
    players.splice(i,1);
    auth.inqExpelled=auth.inqExpelled||[];
    /* O p expulso viaja na fila até o server extrair (pouch/exp/access) —
     * sem isso o loot do char dentro da quest se perderia. */
    auth.inqExpelled.push({id:String(item.id),at:Number(now),
      accountId:Number(item.accountId)||(item.p&&Number(item.p.accountId))||0,
      p:clonePlayerState(item.p)});
    if(auth.inqExpelled.length>64)auth.inqExpelled.shift();
    const pos=entityPosition(item,.5,.5);
    auth.events.push({t:"effect",id:String(item.id),name:(item.p&&item.p.name)||"",
      x:pos.x,y:pos.y,screen:true,fx:"teleport",ts:Number(now)});
  }
}

function soulwarGrantBossTaint(p,bossId,now){
  if(!p||SOULWAR_TAINT_BOSSES.indexOf(String(bossId||""))===-1)return 0;
  const st=soulwarTaintState(p,now);
  if(st.bosses[bossId])return st.level||0;
  st.bosses[bossId]=true;if(!st.firstAt)st.firstAt=Number(now)||Date.now();
  st.level=Math.min(5,(Number(st.level)||0)+1);
  return st.level;
}
function soulwarHasAllBossTaints(p,now){
  // TEMP TEST: remove before release — mesma flag do lobby/client (máculas).
  const MEGA_TEST_BYPASS=true;
  if(MEGA_TEST_BYPASS)return true;
  const st=soulwarTaintState(p,now);
  if(!st||soulwarTaintLevel(p,now)<5)return false;
  for(let i=0;i<SOULWAR_TAINT_BOSSES.length;i++)
    if(!st.bosses[SOULWAR_TAINT_BOSSES[i]])return false;
  return true;
}
function soulwarTaintPreventMonsterDeath(auth,mob,p){
  if(!soulwarInTaintZone(auth)||soulwarTaintLevel(p,auth&&auth.clock)<4||!mob||mob.boss)return false;
  if(random(auth)>=.10)return false;
  mob.hp=mob.maxHp;
  const pos=entityPosition(mob,.5,.5);
  auth.events=auth.events||[];
  auth.events.push({t:"effect",x:pos.x,y:pos.y,screen:true,fx:"magic-green",ts:Number(auth.clock)||Date.now()});
  return true;
}
function soulwarTaintNearCell(auth,item,radius){
  const w=Number(auth.gridW)||30,h=Number(auth.gridH)||30;
  const px=Number.isFinite(Number(item&&item.cx))?Number(item.cx):Math.floor(w/2);
  const py=Number.isFinite(Number(item&&item.cy))?Number(item.cy):Math.floor(h/2);
  const used=new Set();
  for(const m of auth.mobs||[])if(m&&m.hp>0)used.add(m.cx+","+m.cy);
  for(const pl of auth.players||[])if(pl&&Number.isFinite(Number(pl.cx)))used.add(pl.cx+","+pl.cy);
  const r=Math.max(1,Number(radius)||2);
  const cells=[];
  for(let dy=-r;dy<=r;dy++)for(let dx=-r;dx<=r;dx++){
    if(!dx&&!dy)continue;
    const cx=Math.max(0,Math.min(w-1,px+dx)),cy=Math.max(0,Math.min(h-1,py+dy));
    if(auth.blockedCells&&auth.blockedCells[cy]&&auth.blockedCells[cy][cx])continue;
    if(used.has(cx+","+cy))continue;
    cells.push({cx,cy});
  }
  if(!cells.length)return null;
  return cells[Math.min(cells.length-1,Math.floor(random(auth)*cells.length))];
}
function soulwarTaintSpawnNearPlayer(auth,item,now){
  if(!soulwarInTaintZone(auth)||!item||!item.p||item.p.hp<=0||item.downUntil)return false;
  if(soulwarTaintLevel(item.p,now)<2)return false;
  auth.soulwarTaintSpawnCd=auth.soulwarTaintSpawnCd||0;
  if(now<auth.soulwarTaintSpawnCd||random(auth)>=.005)return false;
  const hunt=HUNTS[auth.huntId]||{};
  const slug=String(hunt.soulWarZoneMonster||"many-faces");
  if(!monsterDef(slug))return false;
  const cell=soulwarTaintNearCell(auth,item,3);if(!cell)return false;
  const mob=makeMob(auth,slug,false);if(!mob)return false;
  const w=Number(auth.gridW)||30,h=Number(auth.gridH)||30;
  mob.cx=cell.cx;mob.cy=cell.cy;mob.x=(mob.cx+.5)/w;mob.y=(mob.cy+.5)/h;mob.sx=mob.x;mob.sy=mob.y;
  auth.mobs.push(mob);auth.soulwarTaintSpawnCd=now+30000;
  auth.events=auth.events||[];
  auth.events.push({t:"effect",x:mob.x,y:mob.y,screen:true,fx:"teleport",ts:now});
  return true;
}
function soulwarTaintTick(auth,dt,now){
  if(!soulwarInTaintZone(auth)||auth.ended)return;
  const players=(auth.players||[]).filter((item)=>item&&item.p&&item.p.hp>0&&!item.downUntil);
  if(!players.length)return;
  let maxLevel=0;
  for(const item of players)maxLevel=Math.max(maxLevel,soulwarTaintLevel(item.p,now));
  if(!maxLevel)return;
  if(maxLevel>=1){
    auth.soulwarTeleportAcc=(Number(auth.soulwarTeleportAcc)||0)+dt;
    if(auth.soulwarTeleportAcc>=2000){
      auth.soulwarTeleportAcc=0;
      if(random(auth)<.10){
        const mobs=(auth.mobs||[]).filter((m)=>m&&!m.boss&&m.hp>0);
        if(mobs.length){
          const mob=mobs[Math.min(mobs.length-1,Math.floor(random(auth)*mobs.length))];
          const anchor=players[Math.min(players.length-1,Math.floor(random(auth)*players.length))];
          const cell=soulwarTaintNearCell(auth,anchor,2);
          if(cell){
            const w=Number(auth.gridW)||30,h=Number(auth.gridH)||30;
            mob.cx=cell.cx;mob.cy=cell.cy;mob.x=(mob.cx+.5)/w;mob.y=(mob.cy+.5)/h;mob.sx=mob.x;mob.sy=mob.y;
            auth.events=auth.events||[];
            auth.events.push({t:"effect",x:mob.x,y:mob.y,screen:true,fx:"teleport",ts:now});
          }
        }
      }
    }
  }
  if(maxLevel>=2){
    for(const item of players)if(soulwarTaintLevel(item.p,now)>=2)soulwarTaintSpawnNearPlayer(auth,item,now);
  }
  if(maxLevel>=5){
    auth.soulwarLossAcc=(Number(auth.soulwarLossAcc)||0)+dt;
    if(auth.soulwarLossAcc>=10000){
      auth.soulwarLossAcc-=10000;
      for(const item of players){
        if(soulwarTaintLevel(item.p,now)<5)continue;
        const p=item.p;
        p.hp=Math.max(0,p.hp-Math.ceil(p.hp*.10));
        p.mp=Math.max(0,p.mp-Math.ceil(p.mp*.10));
        const pos=playerPosition(auth,p);
        auth.events=auth.events||[];
        auth.events.push({t:"effect",x:pos.x,y:pos.y,screen:true,fx:"mort-area",targetId:String(item.id),ts:now});
        if(p.hp<=0){authMarkPlayerDeath(auth,item,now);
          auth.events.push({t:"death",x:pos.x,y:pos.y,targetId:String(item.id),
            permadead:!!item.permadead,screen:true,ts:now});}
      }
    }
  }
}

/* Missão Lizards Town (autoridade): 50 de cada lizard → +25k EXP para CADA
 * membro da party — o progresso é individual por player, então cada um
 * recebe ao completar. Flag permanente: uma vez por personagem. Os itens
 * (zaoan set) ficam a cargo do claim no cliente. */
const MISSION_PARTY_EXP={
  "lizardstown":{mobs:["lizard-high-guard","lizard-zaogun","lizard-legionnaire","lizard-dragon-priest"],target:50,exp:25000},
};
function missionPartyExpReward(p,huntId){
  const def=MISSION_PARTY_EXP[huntId];if(!def||!p||!p.missions)return;
  const st=p.missions[huntId];if(!st||st.partyExpGranted)return;
  const prog=st.progress||{};
  if(!def.mobs.every((s)=>(Number(prog[s])||0)>=def.target))return;
  st.partyExpGranted=true;
  addExp(p,def.exp);
}
function reward(auth,mob,players,stepTs){const alive=players.filter((x)=>x&&x.p&&x.p.hp>0);
  const receivers=alive.length?alive:(players[0]?[players[0]]:[]);
  const eligible=partyCanShareExp(players);
  const baseExp=Number(mob.exp)||0;
  const split=partyExpShare(players,baseExp);
  auth.stats=auth.stats||{};auth.stats.rawExp=(Number(auth.stats.rawExp)||0)+Math.max(0,baseExp);
  auth.stats.rawHp=(Number(auth.stats.rawHp)||0)+Math.max(0,Number(mob.maxHp)||0);auth.stats.monsters=auth.stats.monsters||{};
  const raw=auth.stats.monsters[mob.slug]||(auth.stats.monsters[mob.slug]={name:mob.def.name||mob.slug,kills:0,rawExp:0,rawHp:0});
  raw.kills=(Number(raw.kills)||0)+1;raw.rawExp=(Number(raw.rawExp)||0)+Math.max(0,baseExp);
  raw.rawHp=(Number(raw.rawHp)||0)+Math.max(0,Number(mob.maxHp)||0);
  let totalShare=0;const shares=[];
  for(const item of receivers){
    const portion=eligible?split.each:baseExp;
    // Boost semanal de EXP: multiplica só em hunt e só enquanto há tempo.
    const eb=(auth.kind==="hunt"&&item.p.expBoost&&Number(item.p.expBoost.leftMs)>0)
      ?Math.max(1,Number(item.p.expBoost.mul)||1):1;
    let share=finalExp(item.p,portion,mob.slug,(auth.expMul||1)*eb);
    const taintExp=soulwarTaintExpMultiplier(auth,item.p);
    if(taintExp!==1)share=Math.floor(share*taintExp);
    // Hazard exp bonus (crystalserver): +3,5% por nível de hazard.
    if(Number(mob.hazard)>0)share=Math.floor(share*(1+0.035*Math.min(12,Number(mob.hazard))));
    totalShare+=share;
    const beforeLevel=Number(item.p.level)||1;
    addExp(item.p,share);item.p.totalKills=(Number(item.p.totalKills)||0)+1;item.p.kills[mob.slug]=(Number(item.p.kills[mob.slug])||0)+1;
    bestiaryKill(item.p,mob.slug,1);
    if(mob.boss||(mob.def&&mob.def.boss))
      bosstiaryKill(item.p,mob.slug,isDailyBoss(mob.slug)?BOSS_SLOT_DAILY_KILLS:1);
    // Weapon Proficiency: XP por abate na arma empunhada + life/mana on kill.
    const profK=(PROF_FN&&typeof PROF_FN.proficiencyOnKill==="function")
      ?PROF_FN.proficiencyOnKill(auth,item.p,mob):null;
    shares.push({id:String(item.id),exp:share,level:item.p.level,leveled:item.p.level>beforeLevel,
      profXp:profK?profK.xp:0,profSlug:profK?profK.slug:null,profUps:profK?profK.ups:0});
    if(auth.huntId){item.p.missions=item.p.missions||{};const mission=item.p.missions[auth.huntId]||(item.p.missions[auth.huntId]={progress:{},claimed:{},completeClaimed:false});
      mission.progress=mission.progress||{};mission.progress[mob.slug]=(Number(mission.progress[mob.slug])||0)+1;
      // counter "kills": total de abates na hunt (missões estilo
      // "eliminar N criaturas" — Make Believe: 2500/5000 kills).
      mission.progress.kills=(Number(mission.progress.kills)||0)+1;
      missionPartyExpReward(item.p,auth.huntId);}}
  auth._lastKillExp=shares[0]?shares[0].exp:0;auth._lastKillShares=shares;
  // Loot: UM crédito por kill no líder (players[0]). Nunca por membro da party.
  const leader=players[0]&&players[0].p;if(!leader)return [];
  const lootDrops=[];
  // Rate idle global (mesmo SERVER_LOOT_RATE=2.5 do cliente). NÃO é o 2.5×
  // extra do reward chest — boss chest só muda o destino (chest vs pouch).
  // IMPORTANTE: rate/prey/lootMul multiplicam SÓ a chance (cap 100%).
  // Nunca count*rate — isso gerava Timira com 14*2.5=35 potions / rares qty 2–3.
  const lootRate=2.5;
  const preyLoot=preyLootBonus(leader,mob.slug);
  // Abaixo de 3h de stamina o loot cai pela metade (stamina do líder, que
  // é quem recebe os drops). Chance é multiplicada, nunca a quantidade.
  const staminaLoot=Math.max(0,Number(leader.stamina)||0)<3*3600?.5:1;
  // GUILD TEMP: +25% loot de monstros / +25% loot de boss (24h cada)
  const gTempLoot=guildTempBonusOn(leader,mob&&mob.boss?"bossLoot":"loot")?1.25:1;
  // DAILY BOSS: +50% chance de loot no boss do dia (fixo).
  const dailyLoot=(mob&&mob.boss&&isDailyBoss(mob.slug))?dailyBossLootMul():1;
  // BOSS SLOT: boss slotted do líder dá chance extra de loot — bônus dos
  // boss points (curva oficial) + 25% se o boss está no nível 3.
  const slotLoot=(mob&&mob.boss)?(1+bossSlotBonusPct(leader,mob.slug)/100):1;
  // idle: l.chance * lootRate * (c.lootMul || 1) — PVP usa lootMul 1.25
  // Boss: rate de loot dobrada (2x a chance — quantidade nunca multiplica).
  const bossRateMul=mob&&mob.boss?2:1;
  const chanceMult=lootRate*bossRateMul*(Number(auth.lootMul)||1)*(1+preyLoot/100)*staminaLoot*gTempLoot*dailyLoot*slotLoot;
  if(mob.boss&&(auth.kind==="hunt"||!auth.rewardBundleId))
    auth.rewardBundleId=String(auth.bossId||mob.slug)+"-"+String(auth.clock||stepTs||Date.now());
  // Mini boss de hunt: bundle PRÓPRIO por morte (o reward chest lista cada
  // boss derrotado separadamente). Boss de arena mantém o bundle da luta.
  const bossMeta=mob.def||monsterDef(mob.slug)||{};
  const rewardSource=mob.boss?{
    bundleId:auth.rewardBundleId,bossId:auth.bossId||mob.slug,
    name:bossMeta.name||mob.slug,
    sprite:auth.kind==="hunt"||auth.worldBoss?mob.slug:(auth.bossId||mob.slug)}:null;
  // Hazard loot bonus (crystalserver ondroploot_hazard): 4% por nível de
  // rolagem extra da tabela completa (só monstros hazard, nunca o miniboss).
  const hazardLootRolls=(()=>{const pts=Math.max(0,Math.min(12,Number(mob&&mob.hazard)||0));
    if(!pts||mob.boss)return 0;const c=4*pts/100;
    return Math.floor(c)+(random(auth)<c%1?1:0);})();
  for(let lootPass=0;lootPass<1+hazardLootRolls;lootPass++)
  for(const entry of mob.def.loot||[]){
    const chance=Math.min(100,(Number(entry.chance)||0)*chanceMult);
    if(random(auth)*100>chance)continue;
    // Quantidade = min–max da entrada (Canary/wiki). Sem boost por rate.
    const min=Math.max(1,Number(entry.min)||1),max=Math.max(min,Number(entry.max)||1),count=roll(auth,min,max);
    lootDrops.push({item:entry.item,count});
    if(mob.boss)rewardChestAdd(leader,entry.item,count,rewardSource);
    else{
      const credited=creditHuntLoot(leader,entry.item,count);
      if(credited&&credited.skipped)continue;
      if(credited&&credited.discarded){
        let who="";for(const x of auth.players||[])if(x&&x.p===leader){who=String(x.id);break;}
        auth.events.push({t:"cap-drop",item:entry.item,count,msg:"You cannot carry more.",
          targetId:who,ts:stepTs});
        continue;
      }
      if(credited&&credited.gold)auth.stats.gold=(Number(auth.stats.gold)||0)+credited.gold;
    }
    auth.stats.loot[entry.item]=(Number(auth.stats.loot[entry.item])||0)+count;
  }
  // Charm Gut (Canary): % de chance de dropar UM creature product extra
  // da tabela da criatura associada (sem currency/supply/ammo/equip).
  if(!mob.boss){
    const gutTotals=charmTotals(leader,mob.slug);
    if(gutTotals.gut>0&&random(auth)*100<gutTotals.gut){
      const elegiveis=(mob.def.loot||[]).filter((l)=>{
        const it=ITEMS[l.item];
        return it&&!(it.s||it.slot)&&!CURRENCY_GOLD[l.item]
          &&!isSupplyItem(l.item)&&!isAmmoItem(l.item);
      });
      if(elegiveis.length){
        const extra=elegiveis[Math.floor(random(auth)*elegiveis.length)];
        const credited=creditHuntLoot(leader,extra.item,1);
        if(credited&&credited.ok&&!credited.skipped&&!credited.discarded){
          lootDrops.push({item:extra.item,count:1});
          auth.stats.loot[extra.item]=(Number(auth.stats.loot[extra.item])||0)+1;
          let who="";for(const x of auth.players||[])if(x&&x.p===leader){who=String(x.id);break;}
          auth.events.push({t:"charm",id:"gut",extra:1,item:extra.item,slug:mob.slug,
            whoId:who,ts:stepTs});
        }
      }
    }
  }
  // Boss sem NENHUM drop ainda entrega um BAÚ VAZIO no Reward Chest (o
  // jogador vê que o boss foi derrotado e pode abrir/recolher o bundle).
  if(mob.boss&&rewardSource&&leader){
    const bundleId=String(rewardSource.bundleId||"");
    const bundles=leader.rewardChestBundles||(leader.rewardChestBundles=[]);
    let bundle=bundles.find((b)=>b&&String(b.id)===bundleId);
    if(!bundle){
      bundle={id:bundleId,bossId:rewardSource.bossId||null,
        name:rewardSource.name||mob.slug,sprite:rewardSource.sprite||mob.slug,
        createdAt:Date.now(),items:{}};
      bundles.push(bundle);
    }
  }
  if(mob.influenced||mob.fiendish){
    const stacks=mob.fiendish?15:Math.max(1,Number(mob.sinisterStacks)||1);let dust=0;
    for(let i=0;i<stacks;i++)dust+=roll(auth,1,3);
    leader.dustLimit=Math.max(100,Number(leader.dustLimit)||100);leader.dust=Math.max(0,Number(leader.dust)||0);
    const gained=Math.min(Math.max(0,leader.dustLimit-leader.dust),dust);leader.dust+=gained;
    if(gained)auth.stats.loot.dust=(Number(auth.stats.loot.dust)||0)+gained;
    let sliversGained=0;
    if(mob.fiendish){const stars=Math.max(1,Number(mob.def&&mob.def.best&&mob.def.best.stars)||3);sliversGained=roll(auth,1,stars);
      leader.slivers=(Number(leader.slivers)||0)+sliversGained;auth.stats.loot.slivers=(Number(auth.stats.loot.slivers)||0)+sliversGained;}
    // _forgeDirty: o tick do db faz flush do delta dos recursos da forja pro
    // shared da conta no MESMO tick (sem esperar o fim da luta) — o dust do
    // kill entra na conta imediatamente e sobrevive a ends forçados.
    if(gained||sliversGained)leader._forgeDirty=1;
    // Evento de dust para o cliente mostrar o floater
    if(gained||sliversGained)auth.events.push({t:"dust",dust:gained,slivers:sliversGained,
      stacks:stacks,x:Number(mob.x)||0.5,y:Number(mob.y)||0.5,targetId:String(mob.id),
      fiendish:!!mob.fiendish,screen:true,ts:stepTs+900});
    authForgeHelperAutoRun(leader,auth,stepTs);
  }
  // Deathstrike / Gnomevil / The Abyssador: 3 major crystalline tokens para
  // CADA participante (vivo ou morto), não só o líder. Sem isso o loot
  // aleatório do monstro nunca entrega o token, e o crédito único no líder
  // deixa o resto da raid sem recompensa.
  if(mob.boss&&isWarzoneCrystalBoss(mob.slug,auth.bossId)){
    const tokenSource=rewardSource||{
      bundleId:auth.rewardBundleId,bossId:auth.bossId||mob.slug,
      name:bossMeta.name||mob.slug,sprite:mob.slug};
    let tokenPlayers=0;
    for(const item of players||[]){
      if(!item||!item.p)continue;
      rewardChestAdd(item.p,WARZONE_CRYSTAL_TOKEN,WARZONE_CRYSTAL_COUNT,tokenSource);
      tokenPlayers++;
    }
    if(tokenPlayers){
      lootDrops.push({item:WARZONE_CRYSTAL_TOKEN,count:WARZONE_CRYSTAL_COUNT,eachParticipant:true});
      auth.stats.loot=auth.stats.loot||{};
      auth.stats.loot[WARZONE_CRYSTAL_TOKEN]=(Number(auth.stats.loot[WARZONE_CRYSTAL_TOKEN])||0)+WARZONE_CRYSTAL_COUNT*tokenPlayers;
    }
  }
  auth.stats.exp+=totalShare;auth.stats.partyExpBonusPct=split.bonusPct;auth.stats.kills++;
  return lootDrops;
}
/* Ícone do item usado sobe no caster (runa/potion) — o cliente troca o
 * texto do "say" pelo sprite do item deslizante. */
function authSayUseIcon(auth,p,slug,now){
  const pos=playerPosition(auth,p);
  auth.events.push({t:"say",text:"",icon:String(slug),supply:true,
    whoId:String(p&&p.id),x:pos.x,y:pos.y,screen:true,ts:now});
}
function usePotion(auth,p){
  const now=Number(auth.clock)||Date.now();
  if(!p||p.hp<=0)return false;
  if((Number(p._potionCd)||0)>now)return false;
  const max=maxStats(p),cfg=p.config||{};
  p.supplies=p.supplies||{};
  const hpPct=max.hp?(p.hp/max.hp)*100:100,mpPct=max.mp?(p.mp/max.mp)*100:100;
  /* PvP AI FASE 5: chars sob AI_HARD ganham defaults de combate TRANSIENTES
   * — threshold mais cedo + melhor potion presente na supply (o config
   * salvo do jogador nunca é modificado e sempre tem prioridade). */
  const _aiCfg=p._aiCtlMode==="AI_HARD"?PVP_AI.pvpAiPotionCfg(p,
    {health:HEALTH_POTION_ORDER,mana:MANA_POTION_ORDER}):null;
  const itemAt=Math.max(1,Math.min(99,Number(cfg.healItemAt!==undefined?cfg.healItemAt:cfg.healAt)||(_aiCfg?_aiCfg.healItemAt:0)||60));
  const manaAt=Math.max(1,Math.min(99,Number(cfg.manaAt)||(_aiCfg?_aiCfg.manaAt:0)||50));
  const orderOf=(selected,fallback)=>{
    if(selected)return [selected];
    return fallback.filter((slug)=>authSupplyStock(p,slug)>0);
  };
  const drink=(slug)=>{
    const pot=POTIONS[slug];
    if(pot&&(pot.hp||pot.mp)){
      if(!potionAllowed(p,slug,pot)||!consumeSupply(auth,p,slug))return false;
      if(pot.hp)p.hp=Math.min(max.hp,p.hp+roll(auth,pot.hp[0],pot.hp[1]));
      if(pot.mp)p.mp=Math.min(max.mp,p.mp+roll(auth,pot.mp[0],pot.mp[1]));
      p._potionCd=now+POTION_CD_MS;authSayUseIcon(auth,p,slug,now);return true;
    }
    const rune=runeAsSpell(slug);
    if(rune&&rune.type==="heal"){
      if(Number(rune.lvl||0)>Number(p.level||1))return false;
      if(rune.ml&&Number(p.ml||0)<Number(rune.ml))return false;
      if(!consumeSupply(auth,p,slug))return false;
      p.hp=Math.min(max.hp,p.hp+Math.max(1,rollSpell(auth,p,rune)));
      // UH/IH: no Tibia o exhaust de item (1s) e o mesmo das potions.
      p._potionCd=now+POTION_CD_MS;authSayUseIcon(auth,p,slug,now);return true;
    }
    return false;
  };
  if(!cfg.noHealthPotions&&!cfg.noPotions&&hpPct<=itemAt){
    for(const slug of orderOf(cfg.healSupply||(_aiCfg&&_aiCfg.healSupply),HEALTH_POTION_ORDER))if(drink(slug))return true;
  }
  // Magic Shield NÃO bloqueia mana potion: a pool do utamo vita não sobe
  // com potion, mas p.mp sim. Sem isso o mage online fica HP cheio + 0 mana.
  // Só 1 potion de mana: a selecionada no Helper. Sem seleção = não bebe
  // (não cair em mana-potion / cascade automático).
  if(!cfg.noManaPotions&&!cfg.noPotions&&mpPct<=manaAt){
    const selected=cfg.manaSupply||(_aiCfg&&_aiCfg.manaSupply);
    if(selected){
      if(!drink(selected)){
        // Seleção vedada (vocação/nível) ou indisponível: cai na melhor
        // potion de mana permitida pela MANA_POTION_ORDER — sem isso um
        // EK configurado com ultimate-mana-potion nunca bebe mana.
        for(const slug of MANA_POTION_ORDER){
          if(slug===selected||!potionAllowed(p,slug,POTIONS[slug]||{}))continue;
          if(drink(slug))break;
        }
      }
    }
  }
  return false;
}
function healPlayers(auth,now){
  now=Number(now)||auth.clock||Date.now();
  for(const item of auth.players){
    const p=item.p;if(p.hp<=0||item.downUntil)continue;const max=maxStats(p);
    tryMagicShield(auth,item,p,now);
    const dt=Math.max(1,Number(auth._stepDt)||AUTH_STEP_MS);
    applyVocationRegenTo(item,p,dt,max);
    const spellAt=Math.max(1,Math.min(99,Number(p.config&&(p.config.healSpellAt!==undefined?p.config.healSpellAt:p.config.healAt))||90));
    const itemAt=Number(p.config&&(p.config.healItemAt!==undefined?p.config.healItemAt:p.config.healAt))||60;
    const hpPct=max.hp?(p.hp/max.hp)*100:100;
    item.healAcc=(Number(item.healAcc)||0)+dt;
    // HEAL CONDITION igual ao cliente: a lista healSpells ({id,at}) é
    // percorrida por threshold crescente — a primeira cuja % de HP foi
    // atingida e que esteja pronta (vocação, nível, mana, cooldown) é
    // lançada. Se a mais forte estiver em cooldown, cai para a próxima.
    // healSpell (singular) permanece só como compat de saves antigos.
    const healList=Array.isArray(p.config&&p.config.healSpells)?p.config.healSpells.slice():[];
    if(!healList.length&&p.config&&p.config.healSpell&&ALL_SPELLS[p.config.healSpell])
      healList.push({id:p.config.healSpell,at:spellAt});
    healList.sort((a,b)=>(Number(a&&a.at)||99)-(Number(b&&b.at)||99));
    // a janela de cura considera o maior "at" da lista — healSpellAt guarda
    // só o último input editado e pode ficar abaixo de uma spell ativa.
    const gateAt=healList.reduce((m,c)=>Math.max(m,Number(c&&c.at)||0),spellAt);
    if(item.healAcc>=1000&&hpPct<=gateAt){
      const friendIds=friendHealSpellIds(p.voc);
      let casted=false;
      for(const cfg of healList){
        if(!cfg||!cfg.id||hpPct>(Number(cfg.at)||99))continue;
        const sid=String(cfg.id),s=ALL_SPELLS[sid];
        if(!s||s.type!=="heal")continue;
        if(friendIds.indexOf(sid)!==-1||/sio$/.test(sid))continue;
        if(!spellAllowedForVoc(s,p.voc)||Number(s.lvl||0)>Number(p.level||1)||p.mp<Number(s.mana||0))continue;
        if((p._spellCd&&p._spellCd[sid])>now||spellGroupBusy(p,s,now))continue;
        const amount=boostHealAmount(auth,p,s,stanceHealAmount(p,rollSpell(auth,p,s)));
        let manaCost=Number(s.mana||0);
        const wh=wheelApplySpellBoost(p,s.id);
        if(wh.manaPct)manaCost=Math.max(0,Math.round(manaCost*(1-wh.manaPct/100)));
        if(wh.manaFlat)manaCost=Math.max(0,manaCost-wh.manaFlat);
        p.mp=Math.max(0,p.mp-manaCost);
        addManaSpent(p,manaCost,auth);
        p.hp=Math.min(max.hp,p.hp+amount);
        startSpellCooldown(p,s,now);
        const pos=playerPosition(auth,p);
        auth.events.push({t:"heal",amount,targetId:String(item.id),spell:s.name,x:pos.x,y:pos.y,screen:true,ts:now});
        auth.events.push({t:"say",text:s.words||s.name,whoId:String(item.id),x:pos.x,y:pos.y,screen:true,ts:now});
        casted=true;
        break;
      }
      // magia nenhuma pronta: item de cura só no limite de item (mesma regra
      // do cliente — acima dele a espera é pelo cooldown da spell).
      if(!casted&&hpPct<=Math.max(20,itemAt))usePotion(auth,p);
      item.healAcc=0;
    }else if(hpPct<=Math.max(20,itemAt))usePotion(auth,p);
  }
  for(const healer of auth.players){
    const voc=String(healer.p.voc||"");
    if(!/druid|monk/.test(voc)||healer.p.hp<=0||healer.downUntil)continue;
    const nested=healer.p.config&&healer.p.config.healFriend&&healer.p.config.healFriend.spells;
    const spells=Object.assign({},nested||{},(healer.p.config&&healer.p.config.healFriendSpells)||{});
    const order=friendHealSpellIds(healer.p.voc);
    if(!order.length)continue;
    // Guerra: sem gate, o sio curaria char do time inimigo — restringe ao próprio time.
    const healerTeam=auth.pvpBattle?pvpBattleTeamOf(healer):0;
    // Painel PvP (druida HEAL): habilita TODAS as sio aplicáveis sem mexer
    // na config salva — mass pega quando há 2+ feridos, single quando há 1.
    if(auth.pvpBattle&&healer._pvpCtrl&&healer._pvpCtrl.mode==="heal"){
      for(const sid of order){const s=ALL_SPELLS[sid];
        if(!s||!spellAllowedForVoc(s,healer.p.voc)||Number(s.lvl||0)>Number(healer.p.level||1))continue;
        if(!spells[sid]||spells[sid].enabled!==true)spells[sid]={enabled:true,hpBelow:92};
      }
    }
    healer.friendHealAcc=(Number(healer.friendHealAcc)||0)+Math.max(1,Number(auth._stepDt)||AUTH_STEP_MS);if(healer.friendHealAcc<1000)continue;
    const living=auth.players.filter((x)=>x.p.hp>0&&!x.downUntil&&
      (!healerTeam||pvpBattleTeamOf(x)===healerTeam));
    for(const sid of order){
      const rule=spells[sid];
      // Sem regra habilitada no Helper: não conjura sio “de emergência”.
      if(!rule||rule.enabled!==true)continue;
      const s=ALL_SPELLS[sid];
      if(!s||!spellAllowedForVoc(s,healer.p.voc)||Number(s.lvl||0)>Number(healer.p.level||1)||healer.p.mp<Number(s.mana||0))continue;
      if((healer.p._spellCd&&healer.p._spellCd[sid])>now||spellGroupBusy(healer.p,s,now))continue;
      const below=Number(rule&&(rule.hpBelow!==undefined?rule.hpBelow:rule.at))||70;
      /* healFriendTargets (UI "curar"/prio por aliado): desmarcado = nunca
       * curado; prioridade menor entra primeiro (empate: menor % de HP). */
      const targetsCfg=healer.p.config&&healer.p.config.healFriendTargets||{};
      const hurt=living.filter((x)=>{
        if(x===healer)return false;
        const t=targetsCfg[String(x.id)];
        if(t&&t.enabled===false)return false;
        if((x.p.hp/maxStats(x.p).hp)*100>=below)return false;
        // Guerra: sio precisa de linha de visão — magic wall e parede
        // bloqueiam a cura em aliado.
        if(auth.pvpBattle){
          const _f=entityGridCell(healer,auth),_t=entityGridCell(x,auth);
          if(chebyshevCells(_f,_t)>PVP_BATTLE_SIO_RANGE||
            !pvpLosClear(auth,_f.cx,_f.cy,_t.cx,_t.cy))return false;
        }
        return true;
      }).sort((a,b)=>{
        const pa=Number((targetsCfg[String(a.id)]||{}).priority)||99;
        const pb=Number((targetsCfg[String(b.id)]||{}).priority)||99;
        if(pa!==pb)return pa-pb;
        return a.p.hp/maxStats(a.p).hp-b.p.hp/maxStats(b.p).hp;
      });
      const mass=sid==="exura-gran-mas-res";
      if(!hurt.length||(mass&&hurt.length<(Number(rule&&rule.minTargets)||2)))continue;
      const amount=Math.max(1,rollSpell(auth,healer.p,s));
      healer.p.mp-=Number(s.mana||0);
      addManaSpent(healer.p,s.mana,auth);
      startSpellCooldown(healer.p,s,now);
      const targets=mass?hurt:[hurt[0]];
      for(const target of targets){
        target.p.hp=Math.min(maxStats(target.p).hp,target.p.hp+amount);
        const pos=playerPosition(auth,target.p);
        auth.events.push({t:"heal-friend",amount,targetId:String(target.id),spell:s.name,mass,
          x:pos.x,y:pos.y,screen:true,ts:now});
      }
      const src=playerPosition(auth,healer.p);
      const targetName=String((targets[0]&&targets[0].p&&targets[0].p.name)||"").replace(/"/g,"");
      const sayText=mass?(s.words||s.name):`${s.words||s.name} "${targetName}"`;
      auth.events.push({t:"say",text:sayText,whoId:String(healer.id),x:src.x,y:src.y,screen:true,ts:now});
      healer.friendHealAcc=0;break;
    }
  }
}
function fillGreed(auth){if(!auth.greed||!auth.greed.immune||auth.ended)return;const choices=["dreadful-harvester","soulsnatcher","powerful-soul"];
  while(auth.mobs.filter((m)=>!m.boss&&m.hp>0).length<6){const r=random(auth),slug=r<.60?"greedbeast":choices[Math.min(2,Math.floor(((r-.60)/.40)*3))];
    const mob=makeMob(auth,slug,false);if(!mob)break;auth.mobs.unshift(mob);}}
function hatredMakeSummon(auth,slug){
  const mob=makeMob(auth,slug,false);if(!mob)return null;
  mob.hatredSummon=true;mob.hp=mob.maxHp=slug==="hateful-soul"?50000:15000;mob.exp=0;
  mob.def=Object.assign({},mob.def,{loot:[],exp:0,hp:mob.hp});
  auth.mobs.unshift(mob);return mob;
}
function fillHatred(auth){
  if(!auth.hatred||!auth.hatred.active||auth.ended)return;
  while(auth.mobs.filter((m)=>m.hatredSummon&&m.hp>0).length<5){
    const slug=random(auth)<.10?"hateful-soul":"dreadful-harvester";
    if(!hatredMakeSummon(auth,slug))break;
  }
}
/* The Primal Menace (Gnomprona): invoca até 5 monstros das hunts de
 * Gnomprona enquanto o boss vive. Os adds nascem hazard-flagged quando
 * a instância tem hazardLevel>0 (mesma regra do spawn das hunts). */
const PRIMAL_ADDS=["nighthunter","stalking-stalk","sulphider","sulphur-spouter","undertaker"];
function fillPrimalAdds(auth){
  if(!auth||auth.bossId!=="the-primal-menace"||auth.ended)return;
  const boss=(auth.mobs||[]).find((m)=>m.boss&&m.hp>0);
  if(!boss&&!arenaBossSpawnPending(auth))return;
  while(auth.mobs.filter((m)=>m.primalAdd&&m.hp>0).length<5){
    const slug=PRIMAL_ADDS[roll(auth,0,PRIMAL_ADDS.length-1)];
    const mob=makeMob(auth,slug,false);if(!mob)break;
    mob.primalAdd=true;
    if(Number(auth.hazardLevel)>0)mob.hazard=Math.max(0,Math.min(12,Number(auth.hazardLevel)));
    auth.mobs.unshift(mob);
    const pos=entityPosition(mob,.5,.5);
    auth.events.push({t:"spawn",slug,x:pos.x,y:pos.y,targetId:String(mob.id),screen:true,ts:auth.clock});
  }
}
/* The Rootkraken — "Root Deep" (The Rise of Podzilla, update 13.40).
 * Contador por jogador: começa em 100, +25 a cada 8s (passivo) e +25 por
 * golpe recebido de Frenzied Plant Thing (oficial: a frenzied "faz seu
 * contador aumentar"); sem teto. Dano sofrido escala counter/100 —
 * aplicado em absorbIncomingDamage. A sala mantém até 9 Rotten Plant
 * Thing vivas; não mortas transformam em Angry (20s) e depois Frenzied
 * (+20s). DESIGN CALLs: taxas de crescimento/spawn/transformação (as
 * fontes oficiais só descrevem o comportamento, não as taxas). Espelho
 * do cliente (rootkrakenBossTick em rootkraken-boss.js). */
const RK_COUNTER_START=100,RK_COUNTER_STEP=25,RK_COUNTER_GROWTH_MS=8000,
  RK_COUNTER_HIT_STEP=25,RK_PLANT_CAP=9,RK_PLANT_SPAWN_MS=9000,
  RK_TRANSFORM_MS=20000,RK_COUNTER_MARKS=[250,500,750,1000];
const RK_PLANT_CHAIN={"rotten-plant-thing":"angry-plant-thing",
  "angry-plant-thing":"frenzied-plant-thing"};
function tickRootkraken(auth,now){
  if(!auth.rootkraken)return;
  const st=auth.rootkraken,boss=(auth.mobs||[]).find((m)=>m.boss&&m.hp>0);
  // Durante BOSS_SPAWN_DELAY_MS o boss fica em arenaBossSpawn.pending.
  if(!boss){if(arenaBossSpawnPending(auth))return;auth.rootkraken=null;return;}
  st.counters=st.counters||{};
  for(const item of auth.players||[])if(st.counters[String(item.id)]===undefined)st.counters[String(item.id)]=RK_COUNTER_START;
  while(now>=st.nextCounterAt){st.nextCounterAt+=RK_COUNTER_GROWTH_MS;
    for(const item of auth.players||[]){const k=String(item.id);
      if(item.p&&item.p.hp>0)st.counters[k]=(Number(st.counters[k])||RK_COUNTER_START)+RK_COUNTER_STEP;}}
  // Thresholds → floater "say" na tela (UI minimal viable, mesmo
  // caminho das palavras de spell).
  st.marks=st.marks||{};
  for(const item of auth.players||[]){const k=String(item.id);
    const n=Number(st.counters[k])||RK_COUNTER_START;
    let mark=0;for(const m of RK_COUNTER_MARKS)if(n>=m)mark=m;
    if(n>1000)mark=Math.floor(n/250)*250;
    if(mark>(st.marks[k]||0)){st.marks[k]=mark;
      const pos=entityPosition(item,.5,.5);
      auth.events.push({t:"say",text:"ROOT DEEP "+n,whoId:k,x:pos.x,y:pos.y,screen:true,ts:now});}}
  // Transformação rotten → angry → frenzied (20s por estágio).
  for(const m of auth.mobs||[]){
    if(!m||!m.rkPlant||m.hp<=0)continue;
    const next=RK_PLANT_CHAIN[m.slug];
    if(!next||now-(Number(m.rkSpawnedAt)||now)<RK_TRANSFORM_MS)continue;
    const def=MONSTERS[next];if(!def)continue;
    m.slug=next;m.def=Object.assign({},def);
    m.maxHp=Math.max(m.hp,Number(def.hp)||m.hp);m.rkSpawnedAt=now;
    const pos=entityPosition(m,.5,.5);
    auth.events.push({t:"transform",slug:next,x:pos.x,y:pos.y,targetId:String(m.id),screen:true,ts:now});
  }
  // Spawn: até 9 plant things vivas (oficial: a sala invoca até 9).
  while(now>=st.nextPlantAt){st.nextPlantAt+=RK_PLANT_SPAWN_MS;
    if(auth.mobs.filter((m)=>m.rkPlant&&m.hp>0).length>=RK_PLANT_CAP)break;
    const mob=makeMob(auth,"rotten-plant-thing",false);if(!mob)break;
    mob.rkPlant=true;mob.rkSpawnedAt=now;
    auth.mobs.unshift(mob);
    const pos=entityPosition(mob,.5,.5);
    auth.events.push({t:"spawn",slug:mob.slug,x:pos.x,y:pos.y,targetId:String(mob.id),screen:true,ts:auth.clock});
  }
}
function tickHatred(auth,now){
  if(!auth.hatred)return;
  const st=auth.hatred,boss=(auth.mobs||[]).find((m)=>m.boss&&m.hp>0);
  // Durante BOSS_SPAWN_DELAY_MS o boss fica em arenaBossSpawn.pending — não
  // apagar hatred (senão Dread's Torment nunca ativa após o spawn).
  if(!boss){if(arenaBossSpawnPending(auth))return;auth.hatred=null;return;}
  st.counters=st.counters||{};
  for(const item of auth.players||[])if(st.counters[String(item.id)]===undefined)st.counters[String(item.id)]=0;
  if(!st.active&&now>=(Number(st.nextActivationAt)||0)){
    st.active=true;st.nextCounterAt=now+5000;fillHatred(auth);
    auth.events=auth.events||[];
    auth.events.push({t:"effect",x:Number(boss.x)||.5,y:Number(boss.y)||.5,screen:true,fx:"magic-green",ts:now});
  }
  while(st.active&&now>=st.nextCounterAt){
    for(const item of auth.players||[])if(item.p&&item.p.hp>0&&!item.downUntil)
      st.counters[String(item.id)]=(Number(st.counters[String(item.id)])||0)+1;
    fillHatred(auth);st.nextCounterAt+=5000;
  }
  if(st.active)fillHatred(auth);
}
const SPITE_TRASH=["dreadful-harvester","spiteful-spitter","weeping-soul"];
const SPITE_MAX_TRASH=8,SPITE_TRASH_RESPAWN_MS=15000;
const SPITE_FIRE_INTERVAL=14000,SPITE_FIRE_TIMEOUT=5000,SPITE_FIRE_STOMP_CD=56000,SPITE_FIRE_DEFENSE=10;
const SPITE_HEAL_CHANCE=10,SPITE_HEAL_PCT=10;
const SPITE_QTE_INTERVAL=40000,SPITE_QTE_DURATION=5500,SPITE_QTE_BUBBLES=7,SPITE_QTE_FAIL_MUL=.75;
function spiteMakeTrash(auth,slug){
  const mob=makeMob(auth,slug,false);if(!mob)return null;
  mob.spiteTrash=true;auth.mobs.unshift(mob);return mob;
}
function fillSpiteTrash(auth){
  if(!auth.spite||auth.ended)return;
  while(auth.mobs.filter((m)=>m.spiteTrash&&m.hp>0).length<SPITE_MAX_TRASH){
    const slug=SPITE_TRASH[Math.min(2,Math.floor(random(auth)*3))];
    if(!spiteMakeTrash(auth,slug))break;
  }
}
function spiteApplyDefense(auth){
  const boss=(auth.mobs||[]).find((m)=>m.boss);if(!boss||!boss.def||!auth.spite)return;
  if(boss._spiteBaseArmor===undefined)boss._spiteBaseArmor=Number(boss.def.armor)||0;
  if(boss._spiteBaseDefense===undefined)boss._spiteBaseDefense=Number(boss.def.defense)||0;
  const n=Math.max(0,Number(auth.spite.defenseStacks)||0);
  boss.def.armor=boss._spiteBaseArmor+n*SPITE_FIRE_DEFENSE;
  boss.def.defense=boss._spiteBaseDefense+n*SPITE_FIRE_DEFENSE;
  boss.spiteDefenseStacks=n;
  boss.spiteDamageTakenMul=auth.spite.qtePenalty?SPITE_QTE_FAIL_MUL:1;
}
function spiteStartQte(auth,now){
  const st=auth.spite;if(!st)return;
  st.qtePhase="active";st.qteUntil=now+SPITE_QTE_DURATION;st.bubblesLeft=SPITE_QTE_BUBBLES;
  st.bubbles=Array.from({length:SPITE_QTE_BUBBLES},()=>({
    x:8+Math.floor(random(auth)*84),y:10+Math.floor(random(auth)*70),popped:false}));
  delete st.pendingBubble;delete st.pendingStomp;
  auth.events=auth.events||[];
  auth.events.push({t:"spite-qte",phase:"start",screen:true,ts:now});
}
function spiteResolveQte(auth,success,now){
  const st=auth.spite;if(!st||st.qtePhase!=="active")return;
  st.qtePhase="idle";st.nextQteAt=now+SPITE_QTE_INTERVAL;st.bubbles=[];st.bubblesLeft=0;
  delete st.qteUntil;delete st.pendingBubble;
  st.qtePenalty=!success;
  spiteApplyDefense(auth);
  auth.events=auth.events||[];
  auth.events.push({t:"spite-qte",result:success?"success":"fail",screen:true,ts:now});
}
function spiteAcceptIntents(auth,now){
  const st=auth.spite;if(!st)return;
  if(st.pendingStomp&&st.fire){
    if(!(st.stompReadyAt&&now<st.stompReadyAt)){
      st.fire=null;st.stompReadyAt=now+SPITE_FIRE_STOMP_CD;st.nextFireAt=now+SPITE_FIRE_INTERVAL;
    }
    delete st.pendingStomp;
  }
  if(st.qtePhase==="active"&&st.pendingBubble!==undefined&&st.pendingBubble!==null){
    const idx=Number(st.pendingBubble);delete st.pendingBubble;
    const bubble=st.bubbles&&st.bubbles[idx];
    if(bubble&&!bubble.popped){
      bubble.popped=true;st.bubblesLeft=Math.max(0,(Number(st.bubblesLeft)||0)-1);
      if(st.bubblesLeft<=0)spiteResolveQte(auth,true,now);
    }
  }
}
function tickSpite(auth,now){
  if(!auth.spite)return;
  const st=auth.spite,boss=(auth.mobs||[]).find((m)=>m.boss&&m.hp>0);
  if(!boss){if(arenaBossSpawnPending(auth))return;auth.spite=null;return;}
  spiteAcceptIntents(auth,now);
  st.pendingRespawns=(st.pendingRespawns||[]).filter((job)=>{
    if(now<job.at)return true;
    if(auth.mobs.filter((m)=>m.spiteTrash&&m.hp>0).length<SPITE_MAX_TRASH){
      const slug=SPITE_TRASH[Math.min(2,Math.floor(random(auth)*3))];
      spiteMakeTrash(auth,slug);
    }
    return false;
  });
  fillSpiteTrash(auth);
  if(st.fire&&now>=st.fire.expiresAt){
    st.defenseStacks=(Number(st.defenseStacks)||0)+1;st.fire=null;st.nextFireAt=now+SPITE_FIRE_INTERVAL;
    spiteApplyDefense(auth);
  }else if(!st.fire&&now>=(Number(st.nextFireAt)||0)){
    const pads=["N","W","E","S"];
    st.fire={id:pads[Math.min(3,Math.floor(random(auth)*4))],expiresAt:now+SPITE_FIRE_TIMEOUT};
  }
  if(st.qtePhase==="active"){
    if(now>=st.qteUntil)spiteResolveQte(auth,false,now);
  }else if(now>=(Number(st.nextQteAt)||0))spiteStartQte(auth,now);
  spiteApplyDefense(auth);
}
const MALICE_TRASH=["dreadful-harvester","malicious-soul"];
const MALICE_MAX_TRASH=8,MALICE_TRASH_RESPAWN_MS=20000;
const MALICE_QTE_INTERVAL=30000,MALICE_QTE_DURATION=12000,MALICE_QTE_SIZE=30;
const MALICE_QTE_FAIL_DMG=6000,MALICE_SLIDE_MS=140,MALICE_BLOCK_COUNT=10;
const MALICE_GOAL_MIN_DIST=12;
function maliceMakeTrash(auth,slug){
  const mob=makeMob(auth,slug,false);if(!mob)return null;
  mob.maliceTrash=true;auth.mobs.unshift(mob);return mob;
}
function fillMaliceTrash(auth){
  if(!auth.malice||auth.ended)return;
  while(auth.mobs.filter((m)=>m.maliceTrash&&m.hp>0).length<MALICE_MAX_TRASH){
    const slug=MALICE_TRASH[Math.min(1,Math.floor(random(auth)*2))];
    if(!maliceMakeTrash(auth,slug))break;
  }
}
function maliceCellBlocked(st,x,y){
  if(!st||!st.blocks)return false;
  const N=MALICE_QTE_SIZE;
  if(x<0||y<0||x>=N||y>=N)return true;
  for(const b of st.blocks){
    if(b.x===x&&y>=b.y&&y<b.y+(b.len||1))return true;
  }
  return false;
}
function maliceRandomBoardPoint(auth,N,avoid,minDist){
  const dist=Math.max(1,Number(minDist)||MALICE_GOAL_MIN_DIST);
  let x=1,y=1,guard=0;
  do{
    x=1+Math.floor(random(auth)*(N-2));
    y=1+Math.floor(random(auth)*(N-2));
    guard++;
  }while(guard<80&&avoid&&(Math.abs(x-avoid.x)+Math.abs(y-avoid.y)<dist));
  if(avoid&&(Math.abs(x-avoid.x)+Math.abs(y-avoid.y)<dist)){
    x=Math.max(1,Math.min(N-2,N-1-avoid.x));
    y=Math.max(1,Math.min(N-2,N-1-avoid.y));
  }
  return{x,y};
}
function maliceBuildMaze(auth){
  const N=MALICE_QTE_SIZE;
  const start=maliceRandomBoardPoint(auth,N,null,0);
  const goal=maliceRandomBoardPoint(auth,N,start,MALICE_GOAL_MIN_DIST);
  const blocks=[],used=new Set();
  for(let i=0;i<MALICE_BLOCK_COUNT;i++){
    let x=1+Math.floor(random(auth)*(N-2)),guard=0;
    while((x===start.x||x===goal.x||used.has(x))&&guard++<40)x=1+Math.floor(random(auth)*(N-2));
    used.add(x);
    const len=2+Math.floor(random(auth)*3);
    const fromTop=random(auth)<.5;
    const dy=fromTop?1:-1;
    const y=fromTop?(-len-Math.floor(random(auth)*12)):(N+Math.floor(random(auth)*12));
    blocks.push({x,y,len,dy});
  }
  return {start,goal,px:start.x,py:start.y,blocks};
}
function maliceSlideBlocks(auth,st){
  let hit=false;
  const N=MALICE_QTE_SIZE;
  for(const b of st.blocks||[]){
    const dy=b.dy===-1?-1:1;
    b.dy=dy;
    b.y+=dy;
    if(b.x===st.px&&st.py>=b.y&&st.py<b.y+(b.len||1))hit=true;
  }
  const forbidden=new Set();
  if(st.start)forbidden.add(st.start.x);
  if(st.goal)forbidden.add(st.goal.x);
  if(Number.isFinite(Number(st.px)))forbidden.add(Number(st.px));
  for(const b of st.blocks||[]){
    const dy=b.dy===-1?-1:1;
    const len=b.len||1;
    const exited=dy>0?(b.y>=N):(b.y+len<=0);
    if(!exited)continue;
    b.dy=random(auth)<.5?1:-1;
    b.y=b.dy>0?(-len-Math.floor(random(auth)*8)):(N+Math.floor(random(auth)*8));
    let x=1+Math.floor(random(auth)*(N-2)),guard=0;
    while(forbidden.has(x)&&guard++<40)x=1+Math.floor(random(auth)*(N-2));
    b.x=x;
  }
  return hit;
}
function maliceApplyCurse(auth,now){
  const dmg=MALICE_QTE_FAIL_DMG;
  auth.events=auth.events||[];
  for(const item of auth.players||[]){
    if(!item||!item.p||item.p.hp<=0||item.downUntil||item.permadead)continue;
    item.p._lastHitBy="Goshnar's Malice";
    item.p.hp=Math.max(0,item.p.hp-dmg);
    const pos=entityPosition(item,.13,.6);
    auth.events.push({t:"taken",dmg,el:"death",fx:"mort-area",screen:true,
      x:pos.x,y:pos.y,targetId:String(item.id),ts:now});
    if(item.p.hp<=0){
      authMarkPlayerDeath(auth,item,now);
      auth.events.push({t:"death",x:pos.x,y:pos.y,targetId:String(item.id),
        permadead:!!item.permadead,screen:true,ts:now});
    }
  }
}
function maliceStartQte(auth,now){
  const st=auth.malice;if(!st)return;
  const maze=maliceBuildMaze(auth);
  st.qtePhase="active";st.qteUntil=now+MALICE_QTE_DURATION;
  st.start=maze.start;st.goal=maze.goal;st.px=maze.px;st.py=maze.py;
  st.blocks=maze.blocks;st.nextSlideAt=now+MALICE_SLIDE_MS;
  delete st.pendingMove;st.pendingMoves=[];
  auth.events=auth.events||[];
  auth.events.push({t:"malice-qte",phase:"start",screen:true,ts:now});
}
function maliceResolveQte(auth,success,now){
  const st=auth.malice;if(!st||st.qtePhase!=="active")return;
  st.qtePhase="idle";st.nextQteAt=now+MALICE_QTE_INTERVAL;
  st.blocks=[];delete st.qteUntil;delete st.nextSlideAt;delete st.pendingMove;st.pendingMoves=[];
  if(!success)maliceApplyCurse(auth,now);
  auth.events=auth.events||[];
  auth.events.push({t:"malice-qte",result:success?"success":"fail",screen:true,ts:now});
}
function maliceAcceptIntents(auth,now){
  const st=auth.malice;if(!st||st.qtePhase!=="active")return;
  const queue=Array.isArray(st.pendingMoves)?st.pendingMoves:[];
  if(st.pendingMove){
    queue.unshift({x:Number(st.pendingMove.x),y:Number(st.pendingMove.y)});
    delete st.pendingMove;
  }
  st.pendingMoves=queue;
  while(st.pendingMoves.length){
    const mv=st.pendingMoves.shift();
    const nx=Number(mv&&mv.x),ny=Number(mv&&mv.y);
    if(!Number.isFinite(nx)||!Number.isFinite(ny))continue;
    if(Math.abs(nx-st.px)+Math.abs(ny-st.py)!==1)continue;
    if(maliceCellBlocked(st,nx,ny))continue;
    st.px=nx;st.py=ny;
    if(nx===st.goal.x&&ny===st.goal.y){maliceResolveQte(auth,true,now);return;}
  }
}
function tickMalice(auth,now){
  if(!auth.malice)return;
  const st=auth.malice,boss=(auth.mobs||[]).find((m)=>m.boss&&m.hp>0);
  if(!boss){if(arenaBossSpawnPending(auth))return;auth.malice=null;return;}
  maliceAcceptIntents(auth,now);
  st.pendingRespawns=(st.pendingRespawns||[]).filter((job)=>{
    if(now<job.at)return true;
    if(auth.mobs.filter((m)=>m.maliceTrash&&m.hp>0).length<MALICE_MAX_TRASH){
      const slug=MALICE_TRASH[Math.min(1,Math.floor(random(auth)*2))];
      maliceMakeTrash(auth,slug);
    }
    return false;
  });
  fillMaliceTrash(auth);
  if(st.qtePhase==="active"){
    if(now>=st.qteUntil)maliceResolveQte(auth,false,now);
    else{
      while(st.nextSlideAt&&now>=st.nextSlideAt){
        st.nextSlideAt+=MALICE_SLIDE_MS;
        if(maliceSlideBlocks(auth,st)){maliceResolveQte(auth,false,now);break;}
      }
    }
  }else if(now>=(Number(st.nextQteAt)||0))maliceStartQte(auth,now);
}
const MEGA_BOSS_SPAWN_MS=15000;
const BOSS_SPAWN_DELAY_MS=5000;
function bossArenaSpawnDelayMs(bossId){
  if(String(bossId||"")==="goshnar-s-megalomania")return MEGA_BOSS_SPAWN_MS;
  if(/^world-boss-wz[123]$/.test(String(bossId||""))){
    const n=parseInt(process.env.WB_SPAWN_DELAY_MS||"",10);
    return Number.isFinite(n)&&n>0?n:(process.env.TEST_SERVER==="1"?5000:10000);
  }
  return BOSS_SPAWN_DELAY_MS;
}
function arenaBossSpawnPending(auth){
  return !!(auth&&auth.arenaBossSpawn&&!auth.arenaBossSpawn.spawned&&auth.arenaBossSpawn.pending);
}
function arenaBossDeferSpawn(auth,boss,delayMs){
  if(!auth||!boss)return false;
  const wait=Math.max(0,Number(delayMs)||BOSS_SPAWN_DELAY_MS);
  auth.arenaBossSpawn={at:auth.clock+wait,pending:boss,spawned:false,startedAt:auth.clock,mechanicsBound:false};
  auth.mobs=(auth.mobs||[]).filter((m)=>m!==boss);
  auth.events=auth.events||[];
  auth.events.push({t:"boss-spawn-wait",ms:wait,at:auth.arenaBossSpawn.at,screen:true,ts:auth.clock});
  return true;
}
/* Brain Head (Feast of Souls): boss estático em {1024,1027,7} e 8
 * Cerebellum estáticos "doam" vida — enquanto houver um vivo, todo dano
 * que o boss sofre é curado de volta (ver applyOutgoingDamage).
 * Offsets relativos à célula do boss (a sala é fixa, o boss não anda). */
const BRAINHEAD_CEREBELLA=[[-1,-1],[1,-1],[1,1],[-1,1],[-8,-5],[7,-5],[-7,8],[7,6]];
function brainHeadCerebellumAlive(auth){
  if(!auth||!auth.bh)return false;
  return (auth.mobs||[]).some((m)=>m&&m.brainHeadAdd&&m.hp>0);
}
/* Drena a cura acumulada do Brain Head em evento mobheal (um por step). */
function brainheadTick(auth,now){
  if(!auth||!auth.bh)return;
  for(const m of auth.mobs||[]){
    const healed=Number(m&&m._bhHeal)||0;
    if(healed<=0)continue;
    m._bhHeal=0;
    auth.events=auth.events||[];
    auth.events.push({t:"mobheal",heal:healed,x:Number(m.x)||.5,y:Number(m.y)||.5,
      targetId:String(m.id||""),screen:true,brainHeadHeal:true,
      ts:now||auth.clock||Date.now()});
  }
}
/* TEMP: mecânica da dança da Scarlett Etzel DESLIGADA — a luta roda como
 * boss comum (sem imunidade/QTE/morte permanente da sequência). Para
 * religar basta voltar a flag para true; todo o código da dança
 * (scarlettStartQte/tickScarlett/scarlettQteFail) permanece intacto. */
const SCARLETT_MECHANIC_ENABLED=false;
/* Liga mecânicas só com boss vivo em auth.mobs (pós delay). Mega usa caminho próprio. */
function arenaBossBindMechanics(auth,now){
  if(!auth||!auth.bossId)return false;
  const boss=(auth.mobs||[]).find((m)=>m&&m.boss&&m.hp>0);
  if(!boss)return false;
  auth._bossAppeared=true;
  if(auth._engagePending){auth._engagePending=false;authMarkBossEngaged(auth);}
  if(auth.arenaBossSpawn&&auth.arenaBossSpawn.mechanicsBound)return false;
  if(auth.arenaBossSpawn)auth.arenaBossSpawn.mechanicsBound=true;
  now=Number(now)||auth.clock;
  const players=auth.players||[];
  if(auth.bossId==="goshnar-s-greed"&&!auth.greed){
    auth.greed={immune:true,greedbeastKills:0,vulnerableUntil:0};
    boss.greedImmune=true;fillGreed(auth);
  }
  if(auth.bossId==="goshnar-s-hatred"&&!auth.hatred){
    const delay=20000+Math.min(20000,Math.floor(random(auth)*20001));
    auth.hatred={active:false,nextActivationAt:now+delay,nextCounterAt:0,counters:{}};
    for(const item of players)auth.hatred.counters[String(item.id)]=0;
    boss.allowBlockedSpawn=true;boss.fixedSpawnCx=boss.cx;boss.fixedSpawnCy=boss.cy;
  }
  if(auth.bossId==="the-rootkraken"&&!auth.rootkraken){
    /* Root Deep (The Rise of Podzilla): contador por jogador começa em
     * 100 e cresce durante a luta; dano sofrido escala counter/100.
     * Espelho do cliente (rootkrakenBossInit em rootkraken-boss.js). */
    auth.rootkraken={counters:{},nextCounterAt:now+RK_COUNTER_GROWTH_MS,
      nextPlantAt:now+RK_PLANT_SPAWN_MS,marks:{}};
    for(const item of players)auth.rootkraken.counters[String(item.id)]=RK_COUNTER_START;
  }
  if(auth.bossId==="goshnar-s-spite"&&!auth.spite){
    auth.spite={defenseStacks:0,qtePenalty:false,qtePhase:"idle",
      nextFireAt:now+SPITE_FIRE_INTERVAL,nextQteAt:now+SPITE_QTE_INTERVAL,
      fire:null,stompReadyAt:0,pendingRespawns:[],bubbles:[],bubblesLeft:0};
    boss.allowBlockedSpawn=true;boss.fixedSpawnCx=boss.cx;boss.fixedSpawnCy=boss.cy;
    boss._spiteBaseArmor=Number(boss.def&&boss.def.armor)||0;
    boss._spiteBaseDefense=Number(boss.def&&boss.def.defense)||0;
    fillSpiteTrash(auth);spiteApplyDefense(auth);
  }
  if(auth.bossId==="goshnar-s-malice"&&!auth.malice){
    auth.malice={qtePhase:"idle",nextQteAt:now+MALICE_QTE_INTERVAL,
      pendingRespawns:[],blocks:[],px:2,py:14,
      start:{x:2,y:14},goal:{x:27,y:14}};
    boss.allowBlockedSpawn=true;boss.fixedSpawnCx=boss.cx;boss.fixedSpawnCy=boss.cy;
    fillMaliceTrash(auth);
  }
  if(SCARLETT_MECHANIC_ENABLED&&auth.bossId==="scarlett-etzel"&&!auth.scarlett){
    auth.scarlett={immune:true,phase:"waiting",nextAt:now+5000+Math.floor(random(auth)*5001),
      thresholdIndex:0,thresholds:[0.75,0.50,0.25]};
    boss.qteImmune=true;
  }
  if(auth.bossId==="brain-head"&&!auth.bh){
    auth.bh={startedAt:now};
    // Boss estático na célula de spawn (oficial: não se move).
    boss.speed=0;if(boss.def)boss.def=Object.assign({},boss.def,{speed:0});
    boss.staticAttack=100;boss.noMove=true;
    boss.allowBlockedSpawn=true;boss.fixedSpawnCx=boss.cx;boss.fixedSpawnCy=boss.cy;
    const bx=Number(boss.cx)||0,by=Number(boss.cy)||0;
    const w=Number(auth.gridW)||30,h=Number(auth.gridH)||30;
    for(const [dx,dy] of BRAINHEAD_CEREBELLA){
      const m=makeMob(auth,"cerebellum",false);if(!m)continue;
      m.brainHeadAdd=true;m.exp=0;m.speed=0;
      if(m.def)m.def=Object.assign({},m.def,{speed:0});
      m.staticAttack=100;m.noMove=true;
      const cell=claimSpawnCell(auth,bx+dx,by+dy);
      m.cx=cell.cx;m.cy=cell.cy;m.x=(m.cx+.5)/w;m.y=(m.cy+.5)/h;
      m.sx=m.x;m.sy=m.y;
      auth.mobs.unshift(m);
      auth.events.push({t:"spawn",slug:m.slug,x:m.x,y:m.y,
        targetId:String(m.id),screen:true,ts:now});
    }
  }
  /* Drume (Order of the Lion): nasce escoltado por 4 Usurper Knights +
   * 4 Usurper Archers ao redor da célula do boss. Espelho do cliente
   * (drumeBossInit em drume-boss.js). */
  if(auth.bossId==="drume"&&!auth.drumeAdds){
    auth.drumeAdds={startedAt:now};
    const bx=Number(boss.cx)||0,by=Number(boss.cy)||0;
    const w=Number(auth.gridW)||30,h=Number(auth.gridH)||30;
    const DRUME_ADDS=[["usurper-knight",-1,-1],["usurper-knight",1,-1],
      ["usurper-knight",-1,1],["usurper-knight",1,1],
      ["usurper-archer",-2,0],["usurper-archer",2,0],
      ["usurper-archer",0,-2],["usurper-archer",0,2]];
    for(const [slug,dx,dy] of DRUME_ADDS){
      const m=makeMob(auth,slug,false);if(!m)continue;
      m.summoned=true;m.bossHelper=true;
      const cell=claimSpawnCell(auth,bx+dx,by+dy);
      m.cx=cell.cx;m.cy=cell.cy;m.x=(m.cx+.5)/w;m.y=(m.cy+.5)/h;
      m.sx=m.x;m.sy=m.y;
      auth.mobs.unshift(m);
      auth.events.push({t:"spawn",slug:m.slug,x:m.x,y:m.y,
        targetId:String(m.id),screen:true,ts:now});
    }
  }
  // Grand Master Oberon: precisa ser derrotado 4 vezes. Cada morte revive
  // com HP cheio e invoca 4 falcons; a quarta é a morte real.
  if(auth.bossId==="grand-master-oberon"&&!auth.oberon){
    auth.oberon={lives:4};
    boss.allowBlockedSpawn=true;boss.fixedSpawnCx=boss.cx;boss.fixedSpawnCy=boss.cy;
  }
  /* Adventurer Group (Roost of the Graveborn): a sala abre com os 5
   * aventureiros + a Bright Crystal — o Fatal Bug (o bossMob) só entra
   * quando todos os membros/avatares caem. */
  if(auth.bossId==="adventurer-group"&&!auth.ag){
    auth.ag={pendingBoss:boss};
    auth.mobs=auth.mobs.filter((m)=>m!==boss);
    const bx=Number(boss.cx)||0,by=Number(boss.cy)||0;
    const AG_SPAWNS=[["yorik-youngbook",0,0],["fiona-firstdream",2,0],
      ["grendel-greenlunch",-2,0],["percy-peacetinker",1,2],["nigel-neverguess",-1,2]];
    const w=Number(auth.gridW)||30,h=Number(auth.gridH)||30;
    const place=(mob,dx,dy)=>{
      const cell=claimSpawnCell(auth,bx+dx,by+dy);
      mob.cx=cell.cx;mob.cy=cell.cy;mob.x=(mob.cx+.5)/w;mob.y=(mob.cy+.5)/h;
      mob.sx=mob.x;mob.sy=mob.y;auth.mobs.unshift(mob);
      auth.events.push({t:"spawn",slug:mob.slug,x:mob.x,y:mob.y,
        targetId:String(mob.id),screen:true,ts:now});
    };
    for(const [slug,dx,dy] of AG_SPAWNS){
      const m=makeMob(auth,slug,false);if(!m)continue;
      m.agMember=true;place(m,dx,dy);
    }
    const cry=makeMob(auth,"bright-crystal",false);
    if(cry){cry.agCrystal=true;place(cry,-1,6);}
  }
  /* Eldritch Dragon Lord (Roost): 4 vulcões oficiais nos pontos fixos
   * da sala — evoluem lava→eruption→totem a cada ELD_STAGE_MS; 3+
   * Flame Totems vivos → boss imortal (mob.eldritchImmune). */
  if(auth.bossId==="eldritch-dragon-lord"&&!auth.eld){
    auth.eld={vents:[]};
    const bx=Number(boss.cx)||0,by=Number(boss.cy)||0;
    const w=Number(auth.gridW)||30,h=Number(auth.gridH)||30;
    const offs=[[-4,0],[5,0],[-5,10],[5,9]];
    offs.forEach(([dx,dy],i)=>{
      const m=makeMob(auth,"pulsating-lava",false);if(!m)return;
      m.eldVent=true;m._ventId=i;m.eldStageAt=now;
      m._wanderAt=now+500+Math.floor(random(auth)*1500);
      const cell=claimSpawnCell(auth,bx+dx,by+dy);
      m.cx=cell.cx;m.cy=cell.cy;m.x=(m.cx+.5)/w;m.y=(m.cy+.5)/h;
      m.sx=m.x;m.sy=m.y;m.speed=0;
      auth.mobs.unshift(m);
      auth.events.push({t:"spawn",slug:m.slug,x:m.x,y:m.y,
        targetId:String(m.id),screen:true,ts:now});
      auth.eld.vents.push({cx:cell.cx,cy:cell.cy,respawnAt:0});
    });
  }
  /* Ice Horror (Roost): invoca Ice Crawlers durante a batalha —
   * até IH_CRAWLER_MAX vivos, um a cada IH_SUMMON_MS. */
  if(auth.bossId==="ice-horror"&&!auth.iceH)
    auth.iceH={nextAt:now+6000};
  /* The Gravedigger (Roost): Summon Bonelord Totem x2 oficial —
   * até GD_TOTEM_MAX vivos, um a cada GD_SUMMON_MS. */
  if(auth.bossId==="the-gravedigger"&&!auth.gd)
    auth.gd={nextAt:now+8000};
  /* Bone Overlord / Bonelord's Phylactery (Roost): a sala abre com 4
   * Soulcages (pool de HP compartilhado) + 4 dragon Spirits imunes;
   * o boss (Phylactery) fica retido até o pool zerar — então entra com
   * 4 Enthralled Dragons. Gazes rolam durante toda a luta. */
  /* Court Warlock (Order of the Stag): fase 1 — waves de Raubritters
   * spawnando na posição do jogador + terreno especial mortal +
   * teleporte periódico; fase 2 — Falcons; fase 3 — o boss entra. */
  if(auth.bossId==="court-warlock"&&!auth.cw){
    auth.cw={pendingBoss:boss,phase:1,wave:0,transforms:0,
      nextWaveAt:now+2500,nextTeleportAt:now+CW_TELEPORT_MS,hzAt:0};
    auth.mobs=auth.mobs.filter((m)=>m!==boss);
    auth.cw.hazards=[];
    const bx=Number(boss.cx)||0,by=Number(boss.cy)||0;
    for(const [dx,dy] of CW_HAZARD_OFFSETS)
      auth.cw.hazards.push((bx+dx)+","+(by+dy));
  }
  if(auth.bossId==="bonelords-phylactery"&&!auth.bo){
    auth.bo={pendingBoss:boss,cagePool:BO_CAGE_POOL,eyes:[],
      manaDrain:null,curse:null,gazeAt:now+BO_GAZE_MS};
    auth.mobs=auth.mobs.filter((m)=>m!==boss);
    const bx=Number(boss.cx)||0,by=Number(boss.cy)||0;
    const w=Number(auth.gridW)||30,h=Number(auth.gridH)||30;
    for(const s of BO_CAGE_SPAWNS){
      const cage=makeMob(auth,s.slug,false);
      if(cage){
        cage.boCage=s.slug;cage._boSyncHp=BO_CAGE_POOL;
        const cell=claimSpawnCell(auth,bx+s.dx,by+s.dy);
        cage.cx=cell.cx;cage.cy=cell.cy;
        cage.x=(cage.cx+.5)/w;cage.y=(cage.cy+.5)/h;cage.sx=cage.x;cage.sy=cage.y;
        cage.speed=0;
        auth.mobs.unshift(cage);
        auth.events.push({t:"spawn",slug:cage.slug,x:cage.x,y:cage.y,
          targetId:String(cage.id),screen:true,ts:now});
        const sp=makeMob(auth,s.spirit,false);
        if(sp){
          sp.boSpirit=s.slug;sp.boCageSlug=s.slug;
          const sc=claimSpawnCell(auth,bx+s.dx+1,by+s.dy+1);
          sp.cx=sc.cx;sp.cy=sc.cy;
          sp.x=(sp.cx+.5)/w;sp.y=(sp.cy+.5)/h;sp.sx=sp.x;sp.sy=sp.y;
          auth.mobs.unshift(sp);
          auth.events.push({t:"spawn",slug:sp.slug,x:sp.x,y:sp.y,
            targetId:String(sp.id),screen:true,ts:now});
        }
      }
    }
  }
  syncBossImmunityFlags(auth);
  return true;
}
function arenaBossSpawnTick(auth,now){
  if(!arenaBossSpawnPending(auth))return false;
  now=Number(now)||auth.clock;
  const st=auth.arenaBossSpawn;
  // Failsafe: se o pending ficou preso (> delay+25s), força o spawn.
  const started=Number(st.startedAt)||0;
  const overdue=started>0&&now>=started+bossArenaSpawnDelayMs(auth.bossId)+25000;
  if(!overdue&&now<(Number(st.at)||0))return false;
  const boss=st.pending;st.pending=null;st.spawned=true;
  if(boss){
    auth.mobs=auth.mobs||[];auth.mobs.unshift(boss);
    auth.events=auth.events||[];
    auth.events.push({t:"spawn",slug:boss.slug,x:Number(boss.x)||.5,y:Number(boss.y)||.5,
      targetId:String(boss.id||""),screen:true,ts:now});
    arenaBossBindMechanics(auth,now);
  }
  return true;
}
/* Ajustes de entrada por boss para um mob fabricado (init tardio ou
 * ensureBossArenaMob) — espelha os fixups do initializeAuthority. */
function applyFabricatedBossFixes(auth,boss){
  if(!auth||!boss)return;
  // The Unwelcome: imune a TODO dano — só cai pela vida compartilhada com a
  // Brother Worm (unwelcomeTick). Sem isso o boss fabricado nascia matável.
  if(String(auth.bossId||"")==="the-unwelcome"){
    boss.def=Object.assign({},boss.def,{resist:{physical:100,energy:100,earth:100,
      fire:100,ice:100,holy:100,death:100,lifedrain:100,manadrain:100,drown:100}});
  }
}
/* "O boss sempre nasce": se uma arena de boss ficou sem mob boss vivo e sem
 * pendência de spawn (pending perdido no checkpoint, create sem
 * arenaBossSpawn, bug de mecânica), fabrica um novo e agenda — antes a sala
 * podia ficar vazia pra sempre com o banner travado em "0s" até a instância
 * cair no watchdog. Não fabrica nas mecânicas que seguram o boss fora de
 * mobs legitimamente (ag/cw/bo/mega pendingBoss e world boss). */
function ensureBossArenaMob(auth,now){
  if(!auth||auth.ended||auth.terminalReason||auth.bossDefeated)return;
  if(String(auth.kind||"")!=="boss"||!auth.bossId)return;
  if(auth.mega||(typeof authIsWorldBoss==="function"&&authIsWorldBoss(auth)))return;
  if(arenaBossSpawnPending(auth))return;
  // Qualquer mob boss — até morto: a janela hp=0→ended (Unwelcome: a Brother
  // Worm derruba o boss no step N e o kill processa no N+1) não pode
  // fabricar um duplicado.
  if((auth.mobs||[]).some((m)=>m&&m.boss))return;
  if(auth.ag&&auth.ag.pendingBoss)return;
  if(auth.cw&&auth.cw.pendingBoss)return;
  if(auth.bo&&auth.bo.pendingBoss)return;
  const slug=String(auth.bossSlug||auth.bossId);
  const boss=makeMob(auth,slug,true);
  if(!boss)return;
  auth.bossSlug=slug;
  applyFabricatedBossFixes(auth,boss);
  const gw=Number(auth.gridW)||30,gh=Number(auth.gridH)||30;
  const sp=auth.spawnPoints&&auth.spawnPoints[0];
  boss.cx=sp?Number(sp.cx):Math.floor(gw/2);
  boss.cy=sp?Number(sp.cy):Math.floor(gh/2);
  boss.x=(boss.cx+.5)/gw;boss.y=(boss.cy+.5)/gh;boss.sx=boss.x;boss.sy=boss.y;
  boss.allowBlockedSpawn=true;boss.fixedSpawnCx=boss.cx;boss.fixedSpawnCy=boss.cy;
  arenaBossDeferSpawn(auth,boss,1500);
}
/* Adventurer Group (Roost of the Graveborn): enquanto auth.ag vive,
 * membros em vida vermelha (<=30%) viram o avatar da vocação (crítico em
 * todos os ataques + sofrem menos dano via def.damageTakenMul), a Bright
 * Crystal explode em Mana Drain ao morrer e o Fatal Bug entra quando os
 * 5 caem. Espelho do cliente (roost-graveborn.js). */
const AG_TRANSFORM_PCT=0.30,AG_CRYSTAL_MANA_DRAIN_PCT=35,AG_CRYSTAL_RADIUS=2;
function tickAdventurerGroup(auth,now){
  const st=auth&&auth.ag;if(!st||auth.ended)return;
  const mobs=auth.mobs||[];
  for(const m of mobs){
    if(!m.agMember||!(m.hp>0)||m.agTransformed)continue;
    const to=m.def&&m.def.agTransform;if(!to)continue;
    if(m.hp/Math.max(1,m.maxHp)<=AG_TRANSFORM_PCT){
      const def=monsterDef(to);
      m.agTransformed=true;
      if(def){m.slug=to;m.def=def;
        m.damage=Math.max(0,Number(def.damage)||m.damage);
        m.armor=Math.max(0,Number(def.armor)||m.armor);
        m.attackSpeed=Math.max(500,Number(def.attackSpeed)||m.attackSpeed);}
      m.critAll=true;
      const pos=entityPosition(m,.5,.5);
      auth.events.push({t:"effect",x:pos.x,y:pos.y,targetId:String(m.id),
        fx:"magic-yellow",screen:true,ts:now});
    }
  }
  /* Bright Crystal: quando morre explode em Mana Drain (raio 2) — oficial:
   * "explodirá, causando dano de Mana Drain aos jogadores próximos". */
  const cry=mobs.find((m)=>m.agCrystal&&!m.agExploded);
  if(cry&&cry.hp<=0){
    cry.agExploded=true;
    auth.events.push({t:"effect",x:Number(cry.x)||.5,y:Number(cry.y)||.5,
      screen:true,fx:"magic-blue",ts:now});
    for(const item of auth.players||[]){
      if(!item||!item.p||item.p.hp<=0||item.downUntil)continue;
      if(authorityVisualDistance(cry,item,auth)>AG_CRYSTAL_RADIUS)continue;
      const max=Math.max(0,Number(maxStats(item.p).mp)||0);
      const drain=Math.min(Math.max(0,Number(item.p.mp)||0),
        Math.max(500,Math.round(max*AG_CRYSTAL_MANA_DRAIN_PCT/100)));
      item.p.mp=Math.max(0,(Number(item.p.mp)||0)-drain);
      const pos=entityPosition(item,.13,.6);
      auth.events.push({t:"taken",dmg:drain,x:pos.x,y:pos.y,
        targetId:String(item.id),sx:Number(cry.x)||.5,sy:Number(cry.y)||.5,
        el:"manadrain",fx:"magic-blue",screen:true,ts:now});
    }
  }
  /* Todos os 5 (membros+avatares = mesma entidade) mortos → Fatal Bug. */
  if(st.pendingBoss&&!mobs.some((m)=>m.agMember&&m.hp>0)){
    const boss=st.pendingBoss;st.pendingBoss=null;
    const cell=claimSpawnCell(auth,Number(boss.cx)||0,Number(boss.cy)||0);
    boss.cx=cell.cx;boss.cy=cell.cy;
    const w=Number(auth.gridW)||30,h=Number(auth.gridH)||30;
    boss.x=(boss.cx+.5)/w;boss.y=(boss.cy+.5)/h;boss.sx=boss.x;boss.sy=boss.y;
    mobs.unshift(boss);
    auth.events.push({t:"spawn",slug:boss.slug,x:boss.x,y:boss.y,
      targetId:String(boss.id),screen:true,ts:now});
  }
  if(!st.pendingBoss&&!mobs.some((m)=>m.agMember&&m.hp>0)&&
     !mobs.some((m)=>m.boss&&m.hp>0))auth.ag=null;
}

/* Eldritch Dragon Lord (Roost): vulcões evoluem lava→eruption→totem a
 * cada ELD_STAGE_MS, vent morto respawna após ELD_RESPAWN_MS, e com 3+
 * Flame Totems vivos o boss fica imortal (eldritchImmune → dano 0 no
 * funnel applyOutgoingDamage). Espelho do cliente (roost-graveborn.js). */
const ELD_STAGE_MS=18000,ELD_RESPAWN_MS=30000,ELD_TOTEM_IMMUNE=3;
/* pulsating-lava vaga pela sala (1 cell a cada ~1.5s); eruption/totem
 * ficam parados. speed do mob segue 0 — o passo é o wander abaixo. */
const ELD_WANDER_MS=1500;
function eldWanderTick(auth,mobs,now){
  const w=Number(auth.gridW)||30,h=Number(auth.gridH)||30;
  const occ=authorityOccupancy(auth,null);
  for(const m of mobs){
    if(!m.eldVent||!(m.hp>0))continue;
    if(m.slug!=="pulsating-lava"){m._wanderTo=null;continue;}
    if(now<(Number(m._wanderAt)||0))continue;
    m._wanderAt=now+ELD_WANDER_MS*(0.7+random(auth)*0.9);
    const dirs=AUTH_STEP_DIRS.slice();
    for(let i=dirs.length-1;i>0;i--){
      const j=Math.floor(random(auth)*(i+1)),t=dirs[i];dirs[i]=dirs[j];dirs[j]=t;}
    for(const dir of dirs){
      if(!authorityStepFree(auth,occ,m.cx,m.cy,dir,m))continue;
      occ.delete(m.cx+":"+m.cy);
      m.cx+=dir.dx;m.cy+=dir.dy;m.sx=m.x;m.sy=m.y;
      m.x=(m.cx+.5)/w;m.y=(m.cy+.5)/h;
      occ.add(m.cx+":"+m.cy);
      break;
    }
  }
}
function tickEldritch(auth,now){
  const st=auth&&auth.eld;if(!st||auth.ended)return;
  const mobs=auth.mobs||[];
  const boss=mobs.find((m)=>m.boss);
  for(const m of mobs){
    if(!m.eldVent||!(m.hp>0))continue;
    const nx=m.def&&m.def.eldStage&&m.def.eldStage.next;
    if(nx&&now-(Number(m.eldStageAt)||0)>=ELD_STAGE_MS){
      const def=monsterDef(nx);m.eldStageAt=now;
      if(def){m.slug=nx;m.def=def;
        const hp=Math.max(1,Number(def.hp)||1);m.hp=hp;m.maxHp=hp;}
      const pos=entityPosition(m,.5,.5);
      auth.events.push({t:"effect",x:pos.x,y:pos.y,targetId:String(m.id),
        fx:"fire-area",screen:true,ts:now});
    }
  }
  eldWanderTick(auth,mobs,now);
  const alive=new Set(mobs.filter((m)=>m.eldVent&&m.hp>0).map((m)=>m._ventId));
  const w=Number(auth.gridW)||30,h=Number(auth.gridH)||30;
  st.vents.forEach((v,i)=>{
    if(alive.has(i)){v.respawnAt=0;return;}
    v.respawnAt=v.respawnAt||now+ELD_RESPAWN_MS;
    if(now>=v.respawnAt){
      const m=makeMob(auth,"pulsating-lava",false);
      if(!m)return;
      m.eldVent=true;m._ventId=i;m.eldStageAt=now;m.speed=0;
      m._wanderAt=now+500+Math.floor(random(auth)*1500);
      const cell=claimSpawnCell(auth,v.cx,v.cy);
      m.cx=cell.cx;m.cy=cell.cy;m.x=(m.cx+.5)/w;m.y=(m.cy+.5)/h;m.sx=m.x;m.sy=m.y;
      mobs.unshift(m);
      auth.events.push({t:"spawn",slug:m.slug,x:m.x,y:m.y,
        targetId:String(m.id),screen:true,ts:now});
      v.respawnAt=0;
    }
  });
  const totems=mobs.filter((m)=>m.eldVent&&m.hp>0&&m.slug==="flame-totem").length;
  if(boss)boss.eldritchImmune=totems>=ELD_TOTEM_IMMUNE;
  if(!boss&&!st.vents.length)auth.eld=null;
}

/* Ice Horror (Roost): "Ele invoca Ice Crawlers para a batalha" — até
 * IH_CRAWLER_MAX crawlers vivos, um por IH_SUMMON_MS. Espelho do cliente
 * (iceHorrorBossTick em roost-graveborn.js). */
const IH_CRAWLER_MAX=3,IH_SUMMON_MS=12000;
function tickIceHorror(auth,now){
  const st=auth&&auth.iceH;if(!st||auth.ended)return;
  const boss=(auth.mobs||[]).find((m)=>m.boss&&m.hp>0);
  if(!boss){if(arenaBossSpawnPending(auth))return;auth.iceH=null;return;}
  const alive=(auth.mobs||[]).filter((m)=>m.iceCrawler&&m.hp>0).length;
  if(alive<IH_CRAWLER_MAX&&now>=(Number(st.nextAt)||0)){
    const m=makeMob(auth,"ice-crawler",false);
    if(m){
      m.iceCrawler=true;
      const cell=claimSpawnCell(auth,Number(boss.cx)||0,Number(boss.cy)||0);
      const w=Number(auth.gridW)||30,h=Number(auth.gridH)||30;
      m.cx=cell.cx;m.cy=cell.cy;m.x=(m.cx+.5)/w;m.y=(m.cy+.5)/h;m.sx=m.x;m.sy=m.y;
      auth.mobs.unshift(m);
      auth.events=auth.events||[];
      auth.events.push({t:"spawn",slug:m.slug,x:m.x,y:m.y,
        targetId:String(m.id),screen:true,ts:now});
      st.nextAt=now+IH_SUMMON_MS;
    }else st.nextAt=now+2000;
  }
}

/* Bone Overlord (Roost): soulcages compartilham pool (BO_CAGE_POOL);
 * espírito a <=2 sqm da sua cage cura o pool; pool <50% → teleporta à
 * cage. Pool zerado → Phylactery + 4 Enthralled Dragons entram. Gazes:
 * eye (30% maxHP), wraithfire (15% hp atual), mana drain (5%x5), curse
 * (4 explosões), bone barrier (4 barreiras ao redor do jogador).
 * Espelho do cliente (boneOverlordBossTick em roost-graveborn.js). */
const BO_CAGE_POOL=120000,BO_GAZE_MS=20000,BO_EYE_FUSE_MS=5000,
  BO_EYE_RADIUS=2,BO_EYE_PCT=30,BO_WRAITH_PCT=15,
  BO_MANA_TICKS=5,BO_MANA_PCT=5,BO_MANA_MS=2000,
  BO_CURSE_TICKS=4,BO_CURSE_MS=4000,
  BO_CAGE_HEAL=5000,BO_SCARITH_HEAL=3500,BO_SPIRIT_LINK_RADIUS=2,BO_TELEPORT_PCT=0.5;
const BO_CAGE_SPAWNS=[
  {slug:"zharvorins-soulcage",spirit:"zharvorins-spirit",dx:8,dy:-5},
  {slug:"myzareths-soulcage",spirit:"myzareths-spirit",dx:-12,dy:-5},
  {slug:"scariths-soulcage",spirit:"scariths-spirit",dx:-12,dy:12},
  {slug:"elyraxs-soulcage",spirit:"elyraxs-spirit",dx:8,dy:12}];
const BO_DRAGON_SPAWNS=[[0,12],[2,12],[-2,12],[4,12]];
function boSpawnMob(auth,slug,cx,cy,now){
  const m=makeMob(auth,slug,false);if(!m)return null;
  const cell=claimSpawnCell(auth,cx,cy);
  const w=Number(auth.gridW)||30,h=Number(auth.gridH)||30;
  m.cx=cell.cx;m.cy=cell.cy;m.x=(m.cx+.5)/w;m.y=(m.cy+.5)/h;m.sx=m.x;m.sy=m.y;
  if(m.def&&m.def.speed===0)m.speed=0;
  auth.mobs.unshift(m);
  auth.events.push({t:"spawn",slug:m.slug,x:m.x,y:m.y,
    targetId:String(m.id),screen:true,ts:now});
  return m;
}
function boHitPlayer(auth,item,dmg,el,sx,sy,fx,now){
  const p=item&&item.p;if(!p||p.hp<=0||item.downUntil)return;
  const hit=Math.max(1,Math.round(dmg));
  p.hp=Math.max(0,(Number(p.hp)||0)-hit);
  const pos=entityPosition(item,.13,.6);
  auth.events.push({t:"taken",dmg:hit,x:pos.x,y:pos.y,
    targetId:String(item.id),sx:sx,sy:sy,el:el||"agony",
    fx:fx||"draw-blood",screen:true,ts:now});
}
function tickBoneOverlord(auth,now){
  const st=auth&&auth.bo;if(!st||auth.ended)return;
  const mobs=auth.mobs||[];
  /* Pool compartilhado AUTORITATIVO: o dano em qualquer cage drena o
   * pool (delta desde o último sync — nunca recomputa por min(), ou a
   * morte de uma cage ressuscitaria o pool das outras). */
  const cages=mobs.filter((m)=>m.boCage);
  const live=cages.filter((m)=>m.hp>0);
  /* O delta de uma cage morta no step também drena o pool: o hit final
   * saía do dano antes do sync e o resto do pool morria com a cage —
   * live ficava vazio com cagePool>0 e o pendingBoss nunca nascia. */
  for(const m of cages){
    const prev=Number(m._boSyncHp);
    if(Number.isFinite(prev)&&prev>m.hp)
      st.cagePool=Math.max(0,st.cagePool-(prev-m.hp));
    if(!(m.hp>0))m._boSyncHp=m.hp;
  }
  /* Sem cage viva não há mais o que drenar (o hit final removeu todas
   * antes do sync): zera o pool e libera a fase do boss em vez de travar. */
  if(st.pendingBoss&&!live.length){
    st.cagePool=0;
    for(const s of mobs)if(s.boSpirit)s.hp=0;
  }
  if(live.length){
    for(const m of live){m.hp=st.cagePool;m.maxHp=BO_CAGE_POOL;
      m._boSyncHp=st.cagePool;}
    if(st.cagePool<=0){
      for(const m of cages)m.hp=0;
      for(const s of mobs)if(s.boSpirit)s.hp=0;
    }else for(const s of mobs){
      if(!s.boSpirit||!(s.hp>0))continue;
      const cage=live.find((m)=>m.boCage===s.boCageSlug);if(!cage)continue;
      const d=Math.max(Math.abs(s.cx-cage.cx),Math.abs(s.cy-cage.cy));
      if(d<=BO_SPIRIT_LINK_RADIUS&&st.cagePool<BO_CAGE_POOL){
        // Scarith cura 30% menos que as outras cages (oficial: up to 5k/turn).
        const healAmt=(s.boCageSlug==="scariths-soulcage"?BO_SCARITH_HEAL:BO_CAGE_HEAL)/10;
        st.cagePool=Math.min(BO_CAGE_POOL,st.cagePool+healAmt);
        for(const m of live){m.hp=st.cagePool;m._boSyncHp=st.cagePool;}
      }
      if(st.cagePool<BO_CAGE_POOL*BO_TELEPORT_PCT&&now-(Number(s._boTpAt)||0)>30000&&d>2){
        const cell=claimSpawnCell(auth,cage.cx+1,cage.cy);
        s._boTpAt=now;s.cx=cell.cx;s.cy=cell.cy;
        const w=Number(auth.gridW)||30,h=Number(auth.gridH)||30;
        s.x=(s.cx+.5)/w;s.y=(s.cy+.5)/h;s.sx=s.x;s.sy=s.y;
        const pos=entityPosition(s,.5,.5);
        auth.events.push({t:"effect",x:pos.x,y:pos.y,targetId:String(s.id),
          fx:"teleport",screen:true,ts:now});
      }
    }
  }
  if(st.pendingBoss&&st.cagePool<=0){
    const boss=st.pendingBoss;st.pendingBoss=null;
    const cell=claimSpawnCell(auth,Number(boss.cx)||0,Number(boss.cy)||0);
    boss.cx=cell.cx;boss.cy=cell.cy;
    const w=Number(auth.gridW)||30,h=Number(auth.gridH)||30;
    boss.x=(boss.cx+.5)/w;boss.y=(boss.cy+.5)/h;boss.sx=boss.x;boss.sy=boss.y;
    mobs.unshift(boss);
    auth.events.push({t:"spawn",slug:boss.slug,x:boss.x,y:boss.y,
      targetId:String(boss.id),screen:true,ts:now});
    for(const [dx,dy] of BO_DRAGON_SPAWNS){
      const dr=boSpawnMob(auth,"enthralled-dragon",cell.cx+dx,cell.cy+dy,now);
      if(dr)dr.boDragon=true;
    }
  }
  const liveBoss=mobs.find((m)=>m.boss&&m.hp>0);
  const players=(auth.players||[]).filter((it)=>it&&it.p&&it.p.hp>0&&!it.downUntil);
  if(players.length&&now>=st.gazeAt&&(cages.length||liveBoss)){
    st.gazeAt=now+BO_GAZE_MS;
    const item=players[Math.floor(random(auth)*players.length)];
    const pick=["eye","wraithfire","manadrain","curse","barrier"][
      Math.floor(random(auth)*5)];
    const px=Number(item.cx)||0,py=Number(item.cy)||0;
    if(pick==="eye"){
      const eye=boSpawnMob(auth,"an-eye",px,py,now);
      if(eye){eye.boEye=true;st.eyes.push({id:eye.id,explodeAt:now+BO_EYE_FUSE_MS});}
    }else if(pick==="wraithfire"){
      boHitPlayer(auth,item,(Number(item.p.hp)||0)*BO_WRAITH_PCT/100,"agony",
        null,null,"fire-area",now);
      const f=boSpawnMob(auth,"wraithfire",px,py,now);if(f)f.boField=true;
    }else if(pick==="manadrain"){
      st.manaDrain={left:BO_MANA_TICKS,nextAt:now+BO_MANA_MS,targetId:String(item.id)};
    }else if(pick==="curse"){
      st.curse={left:BO_CURSE_TICKS,nextAt:now+BO_CURSE_MS,targetId:String(item.id)};
    }else{
      for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){
        const b=boSpawnMob(auth,"bone-barrier",px+dx,py+dy,now);
        if(b)b.boBarrier=true;
      }
    }
  }
  for(const e of st.eyes){
    if(e.done||now<e.explodeAt)continue;
    e.done=true;
    const eye=mobs.find((m)=>m.id===e.id);
    if(eye)eye.hp=0;
    if(!eye)continue;
    for(const item of players){
      if(authorityVisualDistance(eye,item,auth)<=BO_EYE_RADIUS){
        const max=Math.max(1,Number(maxStats(item.p).hp)||Number(item.p.hp)||1);
        boHitPlayer(auth,item,max*BO_EYE_PCT/100,"agony",
          Number(eye.x)||.5,Number(eye.y)||.5,"mist",now);
      }
    }
  }
  if(st.manaDrain&&now>=st.manaDrain.nextAt){
    const item=(auth.players||[]).find((it)=>String(it.id)===st.manaDrain.targetId)||players[0];
    if(item&&item.p){
      const max=Math.max(0,Number(maxStats(item.p).mp)||0);
      const drain=Math.min(Math.max(0,Number(item.p.mp)||0),
        Math.max(1,Math.round(max*BO_MANA_PCT/100)));
      item.p.mp=Math.max(0,(Number(item.p.mp)||0)-drain);
      const pos=entityPosition(item,.13,.6);
      auth.events.push({t:"taken",dmg:drain,x:pos.x,y:pos.y,
        targetId:String(item.id),el:"manadrain",fx:"magic-blue",screen:true,ts:now});
    }
    if(--st.manaDrain.left<=0)st.manaDrain=null;
    else st.manaDrain.nextAt=now+BO_MANA_MS;
  }
  if(st.curse&&now>=st.curse.nextAt){
    const item=(auth.players||[]).find((it)=>String(it.id)===st.curse.targetId)||players[0];
    if(item)boHitPlayer(auth,item,550,"physical",null,null,"explosion",now);
    if(--st.curse.left<=0)st.curse=null;
    else st.curse.nextAt=now+BO_CURSE_MS;
  }
  for(const m of mobs)
    if(m.boField&&now-(Number(m.spawnAt)||now)>5000)m.hp=0;
  if(!st.pendingBoss&&!live.length&&!liveBoss)auth.bo=null;
}
/* Court Warlock (Order of the Stag): fase 1 — waves de Raubritters na
 * posição do jogador (CW_WAVE_MS/CW_WAVE_SIZE), 4 do mesmo tipo vivos →
 * forma enraivecida; teleporte periódico + terreno especial (ground 500,
 * anel central) com Death Damage alto por exposição; fase 2 — Falcons
 * enchem a sala; fase 3 — Court Warlock entra com hp ajustado pelos
 * transforms (oficial: "spawns with less HP depending on how the fight
 * went"). Espelho do cliente (courtWarlockBossTick em court-warlock.js). */
const CW_WAVE_MS=14000,CW_WAVE_SIZE=3,CW_WAVES=5,CW_TRANSFORM_AT=4,
  CW_TELEPORT_MS=25000,CW_HAZARD_MS=1200,CW_FALCON_COUNT=8,
  CW_BOSS_HP_PER_TRANSFORM=15000,CW_HAZARD_DMG=[800,1500];
const CW_HAZARD_OFFSETS=[
  [-3,+3],[-3,+4],[-2,+2],[-2,+5],[-1,+2],[-1,+5],
  [0,+2],[0,+5],[+1,+2],[+1,+5],[+2,+3],[+2,+4]];
const CW_RAUB_TYPES={
  earth:{base:"poisoned-raubritter",strong:"enraged-poisoned-raubritter"},
  ice:{base:"frozen-raubritter",strong:"enraged-frozen-raubritter"},
  fire:{base:"raging-raubritter",strong:"enraged-raging-raubritter"},
  energy:{base:"energised-raubritter",strong:"enraged-energised-raubritter"}};
function cwTypeOf(m){
  if(m.cwType)return m.cwType;
  for(const t in CW_RAUB_TYPES)
    if(m.slug===CW_RAUB_TYPES[t].base||m.slug===CW_RAUB_TYPES[t].strong)return t;
  return null;
}
function cwSpawnMob(auth,slug,cx,cy,now){
  const m=makeMob(auth,slug,false);if(!m)return null;
  const cell=claimSpawnCell(auth,cx,cy);
  const w=Number(auth.gridW)||30,h=Number(auth.gridH)||30;
  m.cx=cell.cx;m.cy=cell.cy;m.x=(m.cx+.5)/w;m.y=(m.cy+.5)/h;m.sx=m.x;m.sy=m.y;
  auth.mobs.unshift(m);
  auth.events.push({t:"spawn",slug:m.slug,x:m.x,y:m.y,
    targetId:String(m.id),screen:true,ts:now});
  return m;
}
function cwDamagePlayer(auth,item,dmg,el,fx,now){
  const p=item&&item.p;if(!p||p.hp<=0||item.downUntil)return;
  const hit=Math.max(1,Math.round(dmg));
  p.hp=Math.max(0,(Number(p.hp)||0)-hit);
  const pos=entityPosition(item,.13,.6);
  auth.events.push({t:"taken",dmg:hit,x:pos.x,y:pos.y,
    targetId:String(item.id),el:el||"death",fx:fx||"mort-area",screen:true,ts:now});
}
function tickCourtWarlock(auth,now){
  const st=auth&&auth.cw;if(!st||auth.ended)return;
  const mobs=auth.mobs||[];
  const players=(auth.players||[]).filter((it)=>it&&it.p&&it.p.hp>0&&!it.downUntil);
  /* Terreno especial: Death Damage por exposição (oficial: "each step
   * deals high Death Damage"). */
  if(st.phase===1&&st.hazards&&now>=st.hzAt){
    for(const item of players){
      if(st.hazards.indexOf((Number(item.cx)||0)+","+(Number(item.cy)||0))<0)continue;
      st.hzAt=now+CW_HAZARD_MS;
      cwDamagePlayer(auth,item,
        CW_HAZARD_DMG[0]+random(auth)*(CW_HAZARD_DMG[1]-CW_HAZARD_DMG[0]),
        "death","mort-area",now);
    }
  }
  /* Teleporte periódico (oficial: "at intervals, all players will be
   * teleported around the room"). */
  if(st.phase===1&&now>=st.nextTeleportAt){
    st.nextTeleportAt=now+CW_TELEPORT_MS;
    const w=Number(auth.gridW)||30,h=Number(auth.gridH)||30;
    for(const item of players){
      const cell=claimSpawnCell(auth,
        (Number(item.cx)||0)+3,(Number(item.cy)||0)-4);
      if(!cell||st.hazards.indexOf(cell.cx+","+cell.cy)>=0)continue;
      item.cx=cell.cx;item.cy=cell.cy;
      item.x=(item.cx+.5)/w;item.y=(item.cy+.5)/h;
      item.sx=item.x;item.sy=item.y;
      auth.events.push({t:"effect",x:item.x,y:item.y,
        targetId:String(item.id),fx:"teleport",screen:true,ts:now});
    }
  }
  if(st.phase===1){
    /* Waves: raubritters spawnam na posição do jogador (oficial). */
    if(now>=st.nextWaveAt){
      st.nextWaveAt=now+CW_WAVE_MS;
      st.wave++;
      const keys=Object.keys(CW_RAUB_TYPES);
      for(const item of players.slice(0,1)||players){
        for(let i=0;i<CW_WAVE_SIZE;i++){
          const t=keys[Math.floor(random(auth)*keys.length)];
          const m=cwSpawnMob(auth,CW_RAUB_TYPES[t].base,
            (Number(item.cx)||0)+(i%2?1:-1),
            (Number(item.cy)||0)+(i===2?1:0),now);
          if(m)m.cwType=t;
        }
      }
    }
    /* 4 do mesmo tipo vivos → forma enraivecida (oficial). */
    const alive={};
    for(const m of mobs){
      if(!(m.hp>0))continue;
      const t=cwTypeOf(m);if(!t||m.cwStrong)continue;
      (alive[t]=alive[t]||[]).push(m);
    }
    for(const t in alive){
      if(alive[t].length<CW_TRANSFORM_AT)continue;
      for(const m of alive[t]){
        const to=CW_RAUB_TYPES[t].strong;
        const nd=MONSTERS[to];if(!nd)continue;
        m.slug=to;m.def=nd;m.name=nd.name;m.cwStrong=true;
        m.hp=m.maxHp=Math.max(1,Number(nd.hp)||1);
        m.damage=Number(nd.damage)||m.damage;
        const pos=entityPosition(m,.5,.5);
        auth.events.push({t:"effect",x:pos.x,y:pos.y,targetId:String(m.id),
          fx:"levelup",screen:true,ts:now});
      }
      st.transforms++;
    }
    /* "After a few waves" → fase dos Falcons; terreno especial some. */
    if(st.wave>=CW_WAVES){
      st.phase=2;st.hazards=[];
      const boss=st.pendingBoss||{};
      const bx=Number(boss.cx)||0,by=Number(boss.cy)||0;
      const falc=["falcon-knight","falcon-paladin"];
      for(let i=0;i<CW_FALCON_COUNT;i++){
        const f=cwSpawnMob(auth,falc[i%2],
          bx-4+(i%4)*2,by+2+Math.floor(i/4)*3,now);
        if(f)f.cwFalcon=true;
      }
    }
  }else if(st.phase===2){
    if(!mobs.some((m)=>m.cwFalcon&&m.hp>0)){
      st.phase=3;
      const boss=st.pendingBoss;st.pendingBoss=null;
      const bonus=st.transforms*CW_BOSS_HP_PER_TRANSFORM;
      boss.hp=boss.maxHp=(Number(boss.maxHp)||120000)+bonus;
      const cell=claimSpawnCell(auth,Number(boss.cx)||0,Number(boss.cy)||0);
      const w=Number(auth.gridW)||30,h=Number(auth.gridH)||30;
      boss.cx=cell.cx;boss.cy=cell.cy;
      boss.x=(boss.cx+.5)/w;boss.y=(boss.cy+.5)/h;boss.sx=boss.x;boss.sy=boss.y;
      mobs.unshift(boss);
      auth.events.push({t:"spawn",slug:boss.slug,x:boss.x,y:boss.y,
        targetId:String(boss.id),screen:true,ts:now});
    }
  }
  if(!st.pendingBoss&&!mobs.some((m)=>m.cwRaub&&m.hp>0)&&
     !mobs.some((m)=>m.boss&&m.hp>0)&&st.phase===3)auth.cw=null;
}

/* The Gravedigger (Roost): {{Summon|Bonelord Totem|amount=2}} oficial —
 * até GD_TOTEM_MAX totens vivos, um por GD_SUMMON_MS; os totens são
 * objetos estáticos invulneráveis (damageTakenMul 0) que fazem a área
 * de morte. Espelho do cliente (gravediggerBossTick). */
const GD_TOTEM_MAX=2,GD_SUMMON_MS=15000;
function tickGravedigger(auth,now){
  const st=auth&&auth.gd;if(!st||auth.ended)return;
  const boss=(auth.mobs||[]).find((m)=>m.boss&&m.hp>0);
  if(!boss){if(arenaBossSpawnPending(auth))return;auth.gd=null;return;}
  const alive=(auth.mobs||[]).filter((m)=>m.gdTotem&&m.hp>0).length;
  if(alive<GD_TOTEM_MAX&&now>=(Number(st.nextAt)||0)){
    const m=makeMob(auth,"bonelord-totem",false);
    if(m){
      m.gdTotem=true;m.speed=0;
      const cell=claimSpawnCell(auth,Number(boss.cx)||0,Number(boss.cy)||0);
      const w=Number(auth.gridW)||30,h=Number(auth.gridH)||30;
      m.cx=cell.cx;m.cy=cell.cy;m.x=(m.cx+.5)/w;m.y=(m.cy+.5)/h;m.sx=m.x;m.sy=m.y;
      auth.mobs.unshift(m);
      auth.events=auth.events||[];
      auth.events.push({t:"spawn",slug:m.slug,x:m.x,y:m.y,
        targetId:String(m.id),screen:true,ts:now});
      st.nextAt=now+GD_SUMMON_MS;
    }else st.nextAt=now+2000;
  }
}

const MEGA_PERSONAL_MIN_MS=10000,MEGA_PERSONAL_MAX_MS=25000;
const MEGA_QTE_TYPES=["scarlett","spite"];
const MEGA_SCARLETT_KEYS=["up","down","left","right"];
const MEGA_SCARLETT_LEAD_MS=1000,MEGA_SCARLETT_NOTE_GAP=560,MEGA_SCARLETT_WINDOW_MS=520;
const MEGA_SPITE_BUBBLES=5,MEGA_SPITE_QTE_MS=5000;
const MEGA_FAIL_DMG_MIN=3000,MEGA_FAIL_DMG_MAX=6000;
const MEGA_FORM={purple:"goshnar-s-megalomania-purple",green:"goshnar-s-megalomania-green",blue:"goshnar-s-megalomania-blue"};
function megaFailDmg(auth){
  return MEGA_FAIL_DMG_MIN+Math.floor(random(auth)*(MEGA_FAIL_DMG_MAX-MEGA_FAIL_DMG_MIN+1));
}
function megaNextPersonalAt(auth,now){
  return now+MEGA_PERSONAL_MIN_MS+Math.floor(random(auth)*(MEGA_PERSONAL_MAX_MS-MEGA_PERSONAL_MIN_MS+1));
}
function megaFormDef(form){
  const slug=MEGA_FORM[form]||MEGA_FORM.green,base=monsterDef(slug);if(!base)return null;
  return Object.assign({},base,{name:"Goshnar's Megalomania"});
}
function megaApplyForm(auth,form,now){
  const st=auth.mega,boss=(auth.mobs||[]).find((m)=>m.boss);if(!st||!boss)return;
  const def=megaFormDef(form);if(!def)return;
  const hpPct=boss.maxHp?boss.hp/boss.maxHp:1;
  boss.slug=MEGA_FORM[form]||MEGA_FORM.green;
  boss.def=Object.assign({},def,{hp:boss.maxHp||def.hp});
  boss.hp=Math.max(1,Math.floor((boss.maxHp||def.hp)*hpPct));
  st.phase=form;st.immune=false;
  boss.qteImmune=false;boss.megaImmune=false;boss.megaPendingSpawn=false;
  auth.events=auth.events||[];
  auth.events.push({t:"effect",x:Number(boss.x)||.5,y:Number(boss.y)||.5,screen:true,fx:"magic-green",ts:now||auth.clock});
}
function megaPersonalSlot(auth,playerId){
  const st=auth.mega;if(!st)return null;
  st.personal=st.personal||{};
  const id=String(playerId);
  if(!st.personal[id])st.personal[id]={nextAt:0,active:null};
  return st.personal[id];
}
function megaEnsurePersonalSchedulers(auth,now){
  const st=auth.mega;if(!st)return;
  for(const item of auth.players||[]){
    if(!item)continue;
    const slot=megaPersonalSlot(auth,item.id);
    if(slot&&!slot.nextAt&&!slot.active)slot.nextAt=megaNextPersonalAt(auth,now);
  }
}
function megaSpawnBoss(auth,now){
  const st=auth.mega;if(!st||st.bossSpawned)return;
  let boss=(auth.mobs||[]).find((m)=>m.boss);
  if(!boss&&st.pendingBoss){
    boss=st.pendingBoss;delete st.pendingBoss;
    auth.mobs=auth.mobs||[];auth.mobs.unshift(boss);
  }
  // Cliente remove o boss de mobs antes do PUT (mega.pendingBoss). Se o
  // pending sumiu no roundtrip, reconstrói a forma green no ponto de spawn.
  if(!boss){
    const slug=MEGA_FORM.green,seed=st._pendingSeed||null;
    boss=makeMob(auth,slug,true,String((seed&&seed.id)||"mega-boss"),seed||undefined);
    if(boss){
      const gw=Number(auth.gridW)||30,gh=Number(auth.gridH)||30;
      if(seed){
        for(const key of ["cx","cy","x","y","sx","sy"])if(seed[key]!==undefined)boss[key]=seed[key];
      }else if(auth.spawnPoints&&auth.spawnPoints[0]){
        const p=auth.spawnPoints[0];boss.cx=Number(p.cx);boss.cy=Number(p.cy);
        boss.x=(boss.cx+.5)/gw;boss.y=(boss.cy+.5)/gh;boss.sx=boss.x;boss.sy=boss.y;
      }
      boss.allowBlockedSpawn=true;boss.fixedSpawnCx=boss.cx;boss.fixedSpawnCy=boss.cy;
      auth.mobs=auth.mobs||[];auth.mobs.unshift(boss);
    }
  }
  if(!boss)return;
  boss.maxHp=boss.maxHp||boss.hp||620000;
  megaApplyForm(auth,"green",now);
  st.bossSpawned=true;st.immune=false;delete st._pendingSeed;
  auth.events=auth.events||[];
  auth.events.push({t:"spawn",slug:boss.slug,x:Number(boss.x)||.5,y:Number(boss.y)||.5,screen:true,ts:now});
}
function megaBuildScarlett(auth,now){
  const sequence=Array.from({length:5},()=>MEGA_SCARLETT_KEYS[Math.min(3,Math.floor(random(auth)*4))]);
  return{type:"scarlett",until:now+MEGA_SCARLETT_LEAD_MS+4*MEGA_SCARLETT_NOTE_GAP+MEGA_SCARLETT_WINDOW_MS+400,
    sequence,index:0,
    notes:sequence.map((dir,i)=>({dir,due:now+MEGA_SCARLETT_LEAD_MS+i*MEGA_SCARLETT_NOTE_GAP,hit:false}))};
}
function megaBuildSpite(auth,now){
  const bubbles=Array.from({length:MEGA_SPITE_BUBBLES},(_,i)=>({
    i,x:8+Math.floor(random(auth)*84),y:12+Math.floor(random(auth)*70),popped:false}));
  return{type:"spite",until:now+MEGA_SPITE_QTE_MS,bubbles,bubblesLeft:MEGA_SPITE_BUBBLES};
}
function megaStartPersonal(auth,playerId,now){
  const st=auth.mega;if(!st)return;
  const slot=megaPersonalSlot(auth,playerId);if(!slot||slot.active)return;
  const type=MEGA_QTE_TYPES[Math.min(MEGA_QTE_TYPES.length-1,Math.floor(random(auth)*MEGA_QTE_TYPES.length))];
  slot.active=type==="scarlett"?megaBuildScarlett(auth,now):megaBuildSpite(auth,now);
  slot.nextAt=0;
  auth.events=auth.events||[];
  auth.events.push({t:"mega-qte",phase:"start",kind:type,playerId:String(playerId),screen:true,ts:now});
}
function megaResolvePersonal(auth,playerId,success,now){
  const st=auth.mega;if(!st)return;
  const slot=megaPersonalSlot(auth,playerId);if(!slot||!slot.active)return;
  const kind=slot.active.type;slot.active=null;
  slot.nextAt=megaNextPersonalAt(auth,now);
  if(!success){
    const dmg=megaFailDmg(auth);
    const item=(auth.players||[]).find((p)=>String(p.id)===String(playerId));
    if(item&&item.p&&item.p.hp>0&&!item.downUntil&&!item.permadead){
      item.p._lastHitBy=kind==="scarlett"?"Scarlett Etzel":"Goshnar's Spite";
      item.p.hp=Math.max(0,item.p.hp-dmg);
      const pos=entityPosition(item,.5,.5);
      auth.events=auth.events||[];
      auth.events.push({t:"taken",dmg,el:"death",fx:"mort-area",screen:true,
        x:pos.x,y:pos.y,targetId:String(item.id),ts:now});
      if(item.p.hp<=0)authMarkPlayerDeath(auth,item,now,{permadead:true});
    }
  }
  auth.events=auth.events||[];
  auth.events.push({t:"mega-qte",result:success?"success":"fail",kind,playerId:String(playerId),screen:true,ts:now});
}
function megaAcceptIntents(auth,now){
  const st=auth.mega;if(!st)return;
  const queue=st.pendingIntents||[];
  st.pendingIntents=[];
  for(const intent of queue){
    if(!intent)continue;
    const playerId=String(intent.playerId||(auth.players&&auth.players[0]&&auth.players[0].id)||"");
    if(!playerId)continue;
    const slot=megaPersonalSlot(auth,playerId);if(!slot||!slot.active)continue;
    const act=slot.active;
    if(intent.kind==="scarlett"&&act.type==="scarlett"){
      const note=act.notes&&act.notes[act.index];
      const press=Number(intent.pressAuth)||now;
      if(!note||String(intent.dir)!==String(note.dir)||Math.abs(press-note.due)>MEGA_SCARLETT_WINDOW_MS+320){
        megaResolvePersonal(auth,playerId,false,now);continue;
      }
      note.hit=true;act.index=(act.index||0)+1;
      if(act.index>=(act.sequence||[]).length)megaResolvePersonal(auth,playerId,true,now);
    }else if(intent.kind==="spite"&&act.type==="spite"){
      const idx=Number(intent.bubble);const bubble=(act.bubbles||[])[idx];
      if(!bubble||bubble.popped)continue;
      bubble.popped=true;act.bubblesLeft=Math.max(0,(act.bubblesLeft||1)-1);
      if(act.bubblesLeft<=0)megaResolvePersonal(auth,playerId,true,now);
    }
  }
}
function tickMega(auth,now){
  if(!auth.mega)return;
  const st=auth.mega;
  megaAcceptIntents(auth,now);
  if(!st.bossSpawned){
    if(now>=(Number(st.bossSpawnAt)||0))megaSpawnBoss(auth,now);
  }
  const boss=(auth.mobs||[]).find((m)=>m.boss&&m.hp>0);
  if(st.bossSpawned&&!boss){auth.mega=null;return;}
  megaEnsurePersonalSchedulers(auth,now);
  for(const pid of Object.keys(st.personal||{})){
    const slot=st.personal[pid];if(!slot)continue;
    if(slot.active){
      if(now>=(Number(slot.active.until)||0))megaResolvePersonal(auth,pid,false,now);
    }else if(now>=(Number(slot.nextAt)||0))megaStartPersonal(auth,pid,now);
  }
}
function authIsWorldBoss(auth){
  return !!(auth&&(auth.worldBoss||/^world-boss-wz[123]$/.test(String(auth.bossId||""))));
}
function authIsBossFight(auth){
  return !!(auth&&(auth.kind==="boss"||auth.bossId));
}
/* Marca morte autoritativa: hunt = revive 30s; boss = permadead (sem revive).
 * World Boss (warzone): revive 30s enquanto houver alguém vivo; wipe = fail. */
function authMarkPlayerDeath(auth,item,now,opts){
  opts=opts||{};
  if(!item||!item.p)return false;
  const ts=Number(now)||Number(auth&&auth.clock)||Date.now();
  const wasDown=item.p.hp<=0&&(item.permadead||item.downUntil);
  const hadBless=!!item.p.blessed;
  item.p.hp=0;
  /* A bless NÃO é consumida em morte individual — só quando a PT inteira
   * morre (fullWipe é quem cobra a bless e revoga o flag). */
  const stillAlive=(auth.players||[]).some((pl)=>pl&&pl.p&&pl!==item&&pl.p.hp>0&&!pl.downUntil&&!pl.permadead);
  if(!stillAlive)item.p.blessed=false;
  if(opts.permadead||(authIsBossFight(auth)&&!authIsWorldBoss(auth))){
    item.permadead=true;
    item.downUntil=ts+365*86400000;
  }else if(auth&&auth.pvpBattle){
    // Respawn rápido na safezone do time (sem permadeath em batalha).
    item.downUntil=ts+PVP_BATTLE_RESPAWN_MS;
  }else{
    item.downUntil=ts+playerReviveDelay(item.p,ts);
  }
  if(!item.downedAt)item.downedAt=ts;
  if(!item.deathPos)item.deathPos={x:item.x,y:item.y,dir:item.dir||"e"};
  if(!wasDown&&!(auth&&auth.pvpBattle)){
    recordAuthSessionDeath(auth,item);
    // Histórico de mortes (aba Deaths do cliente): campo protegido no save,
    // só o motor escreve. Cap em 20 entradas, mais novas primeiro.
    item.p.deaths=(Number(item.p.deaths)||0)+1;
    if(!Array.isArray(item.p.deathLog))item.p.deathLog=[];
    item.p.deathLog.unshift({at:ts,by:item.p._lastHitBy||opts.by||null,
      where:(auth&&(auth.bossId||auth.huntId))||null,level:item.p.level||1,
      blessed:hadBless,lost:0});
    if(item.p.deathLog.length>20)item.p.deathLog.length=20;
    item.p._lastHitBy=null;
  }
  return true;
}
const SCARLETT_KEYS=["up","down","left","right"];
/* Timing alinhado ao cliente (scarlett-boss.js): lead, gap, janela ±ms e
 * folga online (~1.5×AUTH_STEP + RTT). pressAuth julga o instante do tecla,
 * não o atraso do tick — anti-cheat ainda rejeita pressAuth no futuro. */
const SCARLETT_LEAD_MS=1400,SCARLETT_NOTE_GAP=800,SCARLETT_TIMING_WINDOW=750,SCARLETT_ONLINE_SLACK=320;
function scarlettBuildSequence(auth){
  return Array.from({length:5},()=>SCARLETT_KEYS[Math.min(3,Math.floor(random(auth)*4))]);
}
function scarlettAlivePlayers(auth){
  return (auth.players||[]).filter((item)=>item&&item.p&&item.p.hp>0&&!item.downUntil&&!item.permadead);
}
function scarlettPermanentKill(auth,item,now,reason){
  if(!item||!item.p||item.permadead||item.p.hp<=0)return false;
  authMarkPlayerDeath(auth,item,now,{permadead:true});
  auth.events=auth.events||[];
  auth.events.push({t:"death",whoId:String(item.id),name:item.p.name||"Player",
    reason:reason||"scarlett-qte",permadead:true,screen:true,ts:now||auth.clock});
  return true;
}
function scarlettKillLowestMaxHp(auth,now){
  const alive=scarlettAlivePlayers(auth);
  if(!alive.length)return null;
  const hpMax=(e)=>maxStats(e.p).hp;
  const min=Math.min(...alive.map(hpMax));
  const priority=alive.filter((e)=>hpMax(e)===min);
  const victim=priority[Math.min(priority.length-1,Math.floor(random(auth)*priority.length))];
  scarlettPermanentKill(auth,victim,now,"sequência incorreta");
  return victim;
}
function scarlettStartQte(auth,now){
  const st=auth.scarlett;if(!st)return;
  const sequence=scarlettBuildSequence(auth);
  st.phase="qte";st.immune=true;st.sequence=sequence;st.index=0;
  st.notes=sequence.map((dir,i)=>({dir,due:now+SCARLETT_LEAD_MS+i*SCARLETT_NOTE_GAP,hit:false}));
  st.noteDues=st.notes.map((n)=>n.due);
  st.qteStartedAt=now;
  const last=st.notes[st.notes.length-1];
  st.qteUntil=(last?last.due:now)+SCARLETT_TIMING_WINDOW+SCARLETT_ONLINE_SLACK+200;
  delete st.pendingIntent;delete st.pendingIntents;
}
function scarlettQteSuccess(auth,now){
  const st=auth.scarlett;if(!st)return;
  st.phase="vulnerable";st.immune=false;st.sequence=[];st.notes=[];st.noteDues=[];st.index=0;
  delete st.pendingIntent;delete st.pendingIntents;delete st.qteUntil;
  auth.events=auth.events||[];
  auth.events.push({t:"scarlett-qte",result:"success",screen:true,ts:now||auth.clock});
}
function scarlettQteFail(auth,now){
  const st=auth.scarlett;if(!st||st.phase!=="qte")return;
  st.phase="waiting";st.immune=true;st.nextAt=(Number(now)||auth.clock)+3500;
  st.sequence=[];st.notes=[];st.noteDues=[];st.index=0;
  delete st.pendingIntent;delete st.pendingIntents;delete st.qteUntil;
  const victim=scarlettKillLowestMaxHp(auth,now);
  auth.events=auth.events||[];
  auth.events.push({t:"scarlett-qte",result:"fail",victimId:victim?String(victim.id):null,
    screen:true,ts:now||auth.clock});
  if(!scarlettAlivePlayers(auth).length)fullWipe(auth);
}
function scarlettAcceptIntent(auth,now){
  const st=auth.scarlett;if(!st||st.phase!=="qte")return;
  // Migração do slot legado + fila de intents (vários press por tick).
  if(st.pendingIntent){
    st.pendingIntents=Array.isArray(st.pendingIntents)?st.pendingIntents:[];
    st.pendingIntents.unshift(st.pendingIntent);delete st.pendingIntent;
  }
  const q=st.pendingIntents;
  if(!Array.isArray(q)||!q.length)return;
  while(q.length&&st.phase==="qte"){
    const intent=q.shift();
    const dir=String(intent.dir||"");
    const note=st.notes&&st.notes[st.index];
    if(!note||SCARLETT_KEYS.indexOf(dir)<0){scarlettQteFail(auth,now);break;}
    const window=SCARLETT_TIMING_WINDOW+SCARLETT_ONLINE_SLACK;
    const serverNow=Number(now)||0;
    const rawPress=intent.pressAuth;
    const pressAuth=rawPress==null||rawPress===""?NaN:Number(rawPress);
    // pressAuth do cliente: só confia se for número real e não estiver no futuro.
    const usePress=Number.isFinite(pressAuth)&&pressAuth>0&&pressAuth<=serverNow+80;
    const judgeAt=usePress?pressAuth:serverNow;
    const delta=judgeAt-note.due;
    // Intent chegou cedo demais (tick antes da nota): espera a janela abrir.
    if(delta<-window){
      if(!usePress){q.unshift(intent);break;}
      // Press no LEAD-IN (antes da 1ª janela abrir) = toque de movimento,
      // não resposta — ignora em vez de matar o personagem.
      if(st.index===0&&judgeAt<st.notes[0].due-window)continue;
      scarlettQteFail(auth,now);break;
    }
    if(dir!==note.dir||delta>window){scarlettQteFail(auth,now);break;}
    note.hit=true;st.index=(Number(st.index)||0)+1;
    if(st.index>=st.notes.length){scarlettQteSuccess(auth,now);break;}
  }
  if(!q.length)delete st.pendingIntents;
}
function tickScarlett(auth,now){
  if(!auth.scarlett)return;
  const st=auth.scarlett,boss=(auth.mobs||[]).find((m)=>m.boss);
  if(!boss||boss.hp<=0){if(arenaBossSpawnPending(auth))return;auth.scarlett=null;return;}
  // Revive automático não ressuscita mortos da dança nesta luta.
  for(const item of auth.players||[]){
    if(item&&item.permadead){item.p.hp=0;item.downUntil=Math.max(Number(item.downUntil)||0,now+1000);}
  }
  if(st.phase==="waiting"&&now>=st.nextAt)scarlettStartQte(auth,now);
  if(st.phase==="qte"){
    scarlettAcceptIntent(auth,now);
    if(st.phase==="qte"){
      const note=st.notes&&st.notes[st.index];
      if(note&&now>note.due+SCARLETT_TIMING_WINDOW+SCARLETT_ONLINE_SLACK)
        scarlettQteFail(auth,now);
    }
  }
  if(st.phase==="vulnerable"&&st.thresholdIndex<st.thresholds.length){
    const gate=st.thresholds[st.thresholdIndex];
    if(boss.hp/boss.maxHp<=gate){
      boss.hp=Math.max(boss.hp,Math.ceil(boss.maxHp*gate));
      st.thresholdIndex++;st.phase="waiting";st.immune=true;st.nextAt=now+650;
    }
  }
}
function syncBossImmunityFlags(auth){
  for(const m of auth.mobs||[]){
    if(!m.boss){m.greedImmune=false;m.qteImmune=false;m.megaImmune=false;m.brainHeal=false;continue;}
    m.greedImmune=!!(auth.greed&&auth.greed.immune);
    m.qteImmune=!!(auth.scarlett&&auth.scarlett.immune)||!!(auth.mega&&auth.mega.immune);
    m.megaImmune=!!(auth.mega&&auth.mega.immune);
    m.brainHeal=!!(auth.bh&&brainHeadCerebellumAlive(auth));
  }
}
/* Spawna os ajudantes de Oberon ao redor do boss (2 Falcon Knights + 2
 * Falcon Paladins), espelhando o cliente (oberonSpawnHelpers). */
const OBERON_MINI_BOSS_CHANCE=0.10;
const OBERON_MINI_BOSSES=["grand-commander-soeren","preceptor-lazare","grand-chaplain-gaunder","grand-canon-dominus"];
function oberonSpawnHelpersAuth(auth,now){
  if(!auth||!Array.isArray(auth.mobs))return;
  const boss=auth.mobs.find((m)=>m&&m.boss&&(m.slug==="grand-master-oberon"||String(m.id)==="grand-master-oberon"));
  if(!boss)return;
  const w=Number(auth.gridW)||30,h=Number(auth.gridH)||30;
  const bx=Number.isFinite(Number(boss.cx))?Number(boss.cx):Math.floor(w/2);
  const by=Number.isFinite(Number(boss.cy))?Number(boss.cy):Math.floor(h/2);
  // 10% de chance de nascer 1 mini boss do Falcon Bastion em vez dos helpers
  if(random(auth)<OBERON_MINI_BOSS_CHANCE){
    const slug=OBERON_MINI_BOSSES[Math.floor(random(auth)*OBERON_MINI_BOSSES.length)];
    const add=makeMob(auth,slug,true);
    if(!add)return;
    const cell=claimSpawnCell(auth,bx,by);
    add.cx=cell.cx;add.cy=cell.cy;
    add.x=(add.cx+.5)/w;add.y=(add.cy+.5)/h;add.sx=add.x;add.sy=add.y;
    auth.mobs.unshift(add);
    auth.events=auth.events||[];
    auth.events.push({t:"spawn",slug:slug,x:add.x,y:add.y,targetId:String(add.id),screen:true,ts:now||auth.clock});
    return;
  }
  const helpers=[
    {slug:"falcon-knight",cx:bx-1,cy:by},
    {slug:"falcon-knight",cx:bx+1,cy:by},
    {slug:"falcon-paladin",cx:bx,cy:by-1},
    {slug:"falcon-paladin",cx:bx,cy:by+1},
  ];
  for(const hp of helpers){
    const add=makeMob(auth,hp.slug,false);
    if(!add)continue;
    const cell=claimSpawnCell(auth,hp.cx,hp.cy);
    add.cx=cell.cx;add.cy=cell.cy;
    add.x=(add.cx+.5)/w;add.y=(add.cy+.5)/h;add.sx=add.x;add.sy=add.y;
    auth.mobs.unshift(add);
    auth.events=auth.events||[];
    auth.events.push({t:"spawn",slug:hp.slug,x:add.x,y:add.y,targetId:String(add.id),screen:true,ts:now||auth.clock});
  }
}
/* ================================================================ ECHO RAID
 * Port do sistema do crystalserver (data-global/lib/core/echo_warden.lua):
 * kill de monstro 1–5★ do bestiário (sem boss/summon/forge stack) rola
 * — estendido de 1–2★ oficial para cobrir todas as hunts (5★ inclui
 * as BLOOD ROTTEN).
 * 100/200000 (0.05%) → portal nasce no tile do cadáver 30s depois e fica
 * 2min no chão. Jogador pisando arma a raid: portal some, aguarda 60s e
 * nascem 1 Echo Warden (4x HP) + 7–12 minions (1.5x HP) no tile.
 * Warden morto → charm points 1ª vez por espécie/personagem. */
const ECHO_KILLS_PER_ROLL=1000;
const ECHO_PORTAL_CHANCE_NUM=1,ECHO_PORTAL_CHANCE_DEN=2;
const ECHO_PORTAL_DELAY_MS=30000,ECHO_PORTAL_TTL_MS=120000,ECHO_ARM_DELAY_MS=60000;
const ECHO_WARDEN_HP_MULT=4,ECHO_MINION_HP_MULT=1.5,ECHO_ADDS_MIN=7,ECHO_ADDS_MAX=12;
const ECHO_CHARM_BY_STARS={0:1,1:10,2:15,3:20,4:25,5:30};
function echoAuthState(auth){
  auth.echo=auth.echo&&typeof auth.echo==="object"?auth.echo:{pending:[],portals:[],armed:[]};
  if(!Array.isArray(auth.echo.pending))auth.echo.pending=[];
  if(!Array.isArray(auth.echo.portals))auth.echo.portals=[];
  if(!Array.isArray(auth.echo.armed))auth.echo.armed=[];
  return auth.echo;
}
function echoMobStarsAuth(mob){
  const def=(mob&&mob.def)||monsterDef(mob&&mob.slug);
  const s=def&&def.best&&Number(def.best.stars);
  return Number.isFinite(s)?s:0;
}
function echoEligibleAuth(mob){
  if(!mob||mob.boss||mob.bossHelper||mob.summoned)return false;
  if(mob.echoSpawned||mob.echoWarden||mob.echoMinion)return false;
  if(mob.fiendish||mob.influenced||Number(mob.sinisterStacks)>0)return false;
  /* 1–5★ — as hunts BLOOD ROTTEN (Darklight/Putrefactory/Jade/Gloom) usam
   * mobs 5★; sem isso o roll nunca acontecia nelas (a tabela de charm já
   * previa 5:30 para o warden). */
  const s=echoMobStarsAuth(mob);return s>=1&&s<=5;
}
/* Chamado no loop de mortes: warden → recompensa; elegível → roll do portal. */
function echoOnKillAuth(auth,mob,now){
  if(!auth||!mob)return;
  const st=echoAuthState(auth);
  if(mob.echoWarden){
    const stars=echoMobStarsAuth(mob),pts=ECHO_CHARM_BY_STARS[stars]||ECHO_CHARM_BY_STARS[0];
    for(const item of auth.players||[]){
      const pl=item&&item.p;if(!pl)continue;
      pl.echoWardenFirst=pl.echoWardenFirst&&typeof pl.echoWardenFirst==="object"?pl.echoWardenFirst:{};
      if(pl.echoWardenFirst[mob.slug])continue;
      pl.echoWardenFirst[mob.slug]=1;
      pl.charmPoints=(Number(pl.charmPoints)||0)+pts;
    }
    auth.events.push({t:"echo-reward",points:pts,slug:String(mob.slug),
      x:Number(mob.x)||.5,y:Number(mob.y)||.5,screen:true,ts:now});
    return;
  }
  if(auth.kind!=="hunt"||!echoEligibleAuth(mob))return;
  st.kills=(Math.max(0,Math.floor(Number(st.kills)||0))%ECHO_KILLS_PER_ROLL)+1;
  if(st.kills<ECHO_KILLS_PER_ROLL)return;
  st.kills=0;
  if(random(auth)*ECHO_PORTAL_CHANCE_DEN>=ECHO_PORTAL_CHANCE_NUM)return;
  const cell=entityGridCell(mob,auth);
  st.pending.push({slug:String(mob.slug),cx:cell.cx,cy:cell.cy,at:now+ECHO_PORTAL_DELAY_MS});
}
/* Fim da espera de 60s: warden no tile + 7–12 minions ao redor. */
function echoRunRaidAuth(auth,ar,now){
  const slug=String(ar.slug||"");if(!monsterDef(slug))return;
  const w=Number(auth.gridW)||30,h=Number(auth.gridH)||30;
  const spawn=(mult,warden)=>{
    const add=makeMob(auth,slug,false);
    if(!add)return;
    if(mult&&mult!==1){add.maxHp=Math.max(1,Math.floor(Number(add.maxHp)*mult));add.hp=add.maxHp;}
    add.echoSpawned=true;
    if(warden)add.echoWarden=true;else add.echoMinion=true;
    const cell=claimSpawnCell(auth,ar.cx,ar.cy);
    add.cx=cell.cx;add.cy=cell.cy;
    add.x=(add.cx+.5)/w;add.y=(add.cy+.5)/h;add.sx=add.x;add.sy=add.y;
    auth.mobs.unshift(add);
    auth.events.push({t:"spawn",slug:slug,x:add.x,y:add.y,targetId:String(add.id),screen:true,ts:now});
  };
  spawn(ECHO_WARDEN_HP_MULT,true);
  const adds=ECHO_ADDS_MIN+Math.floor(random(auth)*(ECHO_ADDS_MAX-ECHO_ADDS_MIN+1));
  for(let i=0;i<adds;i++)spawn(ECHO_MINION_HP_MULT,false);
}
function tickEchoRaid(auth,now){
  const st=echoAuthState(auth);
  const w=Number(auth.gridW)||30,h=Number(auth.gridH)||30;
  // 1) Portais agendados nascem no tile do cadáver.
  for(let i=st.pending.length-1;i>=0;i--){const pd=st.pending[i];
    if(now<pd.at)continue;st.pending.splice(i,1);
    st.portals.push({id:"echo-"+Math.floor(now)+"-"+i,slug:String(pd.slug),cx:pd.cx,cy:pd.cy,
      x:(pd.cx+.5)/w,y:(pd.cy+.5)/h,bornAt:now,expiresAt:now+ECHO_PORTAL_TTL_MS});
    auth.events.push({t:"echo-portal",x:(pd.cx+.5)/w,y:(pd.cy+.5)/h,slug:String(pd.slug),screen:true,ts:now});
  }
  // 2) Jogador pisando no portal arma a raid (portal some).
  for(let i=st.portals.length-1;i>=0;i--){const po=st.portals[i];
    if(now>=po.expiresAt){st.portals.splice(i,1);continue;}
    const stepper=(auth.players||[]).find((it)=>it&&it.p&&Number(it.p.hp)>0&&
      Number.isFinite(Number(it.cx))&&Number.isFinite(Number(it.cy))&&
      Math.round(it.cx)===po.cx&&Math.round(it.cy)===po.cy);
    if(!stepper)continue;
    st.portals.splice(i,1);
    st.armed.push({slug:po.slug,cx:po.cx,cy:po.cy,x:po.x,y:po.y,armedAt:now,spawnAt:now+ECHO_ARM_DELAY_MS});
    auth.events.push({t:"echo-armed",x:po.x,y:po.y,at:now+ECHO_ARM_DELAY_MS,slug:String(po.slug),armedAt:now,screen:true,ts:now});
  }
  // 3) Raids armadas: warden + minions após o delay de 60s.
  for(let i=st.armed.length-1;i>=0;i--){const ar=st.armed[i];
    if(now<ar.spawnAt)continue;st.armed.splice(i,1);echoRunRaidAuth(auth,ar,now);}
}
/* ============================ Annihilator =============================
 * Mecânica dedicada (server/annihilator.js + annihilator-data.js):
 * preparo nos 4 SQMs → alavanca automática (3s) → 6 Demons → caminhada de
 * saída → rewards (o fluxo genérico de questWaves é ignorado). */
const ANNIHILATOR_CELLS={
  prep:[[16,23],[17,23],[18,23],[19,23]],
  entrance:[[13,11],[14,11],[15,11],[16,11]],
  demons:[[13,9],[15,9],[14,13],[16,13],[17,11],[18,11]],
  exit:[[22,11],[23,11],[24,11],[25,11]],
};
function annihilatorInit(auth){
  auth.annihilator={phase:"prep",arrived:[],demonIds:[],prepSince:0};
  auth.events=auth.events||[];
  auth.events.push({t:"annihilator-start"});
}
function bloodrottenTick(auth,now){
  BLOODROTTEN_DATA.tick(auth,now,{
    random:()=>random(auth),
    blocked:(cx,cy)=>cx<0||cy<0||cx>=auth.gridW||cy>=auth.gridH||authorityCellBlocked(auth,cx,cy),
    spawn:(slug,cell)=>{
      const mob=makeMob(auth,slug,false);if(!mob)return null;
      mob.cx=cell.cx;mob.cy=cell.cy;
      mob.x=(cell.cx+.5)/auth.gridW;mob.y=(cell.cy+.5)/auth.gridH;mob.sx=mob.x;mob.sy=mob.y;
      auth.mobs.push(mob);
      auth.events.push({t:"spawn",slug,targetId:String(mob.id),x:mob.x,y:mob.y,screen:true,ts:now});
      return mob;
    },
    warn:(mob,cells,duration)=>auth.events.push({t:"areafx",cells,fx:"magic-blue",duration,screen:true,ts:now}),
    explode:(mob,cells,raw)=>{
      auth.events.push({t:"areafx",cells,fx:"energy-area",screen:true,ts:now});
      const targets=new Set(cells.map((p)=>p.cx+":"+p.cy));
      for(const item of auth.players||[]){
        if(!(item.p?.hp>0)||item.downUntil||!targets.has(item.cx+":"+item.cy))continue;
        const pos=entityPosition(item,.5,.5),damage=absorbIncomingDamage(auth,item,item.p,raw,now,pos,"energy",mob);
        item.p.hp-=damage;item.p._lastHitBy=mob.def.name;
        auth.events.push({t:"taken",dmg:damage,x:pos.x,y:pos.y,targetId:String(item.id),sourceId:String(mob.id),
          el:"energy",fx:"energy-area",screen:true,ts:now});
        if(item.p.hp<=0){authMarkPlayerDeath(auth,item,now);
          auth.events.push({t:"death",x:pos.x,y:pos.y,targetId:String(item.id),permadead:!!item.permadead,screen:true,ts:now});}
      }
    },
  });
}
function annihilatorTick(auth,now){
  const st=auth.annihilator;if(!st)return;
  const alive=(auth.players||[]).filter((pl)=>pl&&pl.p&&Number(pl.p.hp)>0);
  auth.events=auth.events||[];
  if(st.phase==="prep"){
    const prepSet=new Set(ANNIHILATOR_CELLS.prep.map((c)=>c[0]+":"+c[1]));
    const ready=alive.length>0&&alive.every((pl)=>prepSet.has(Math.round(pl.cx)+":"+Math.round(pl.cy)));
    if(!ready){st.prepSince=0;return;}
    if(!st.prepSince){st.prepSince=now;return;}
    if(now-st.prepSince<3000)return;
    // Alavanca automática: players teleportados para a entrada + 6 demons.
    // A ordem nos SQMs de preparo determina a posição na entrada (esq→dir).
    st.phase="combat";st.prepSince=0;
    const prepIdx=new Map(ANNIHILATOR_CELLS.prep.map((cc,ii)=>[cc[0]+":"+cc[1],ii]));
    alive.sort((a,b)=>((prepIdx.get(Math.round(a.cx)+":"+Math.round(a.cy))!=null?prepIdx.get(Math.round(a.cx)+":"+Math.round(a.cy)):9)-
                       (prepIdx.get(Math.round(b.cx)+":"+Math.round(b.cy))!=null?prepIdx.get(Math.round(b.cx)+":"+Math.round(b.cy)):9)));
    alive.forEach((pl,i)=>{
      const e=ANNIHILATOR_CELLS.entrance[i%ANNIHILATOR_CELLS.entrance.length];
      pl.cx=e[0];pl.cy=e[1];pl.x=(e[0]+0.5)/auth.gridW;pl.y=(e[1]+0.5)/auth.gridH;
    });
    st.demonIds=[];
    ANNIHILATOR_CELLS.demons.forEach(([cx,cy],i)=>{
      const mob=makeMob(auth,"demon",false);if(!mob)return;
      mob.id="annihilator-demon-"+i;mob.cx=cx;mob.cy=cy;
      // Demons da Annihilator não andam: ficam estáticos no SQM escolhido.
      mob.staticAttack=100;mob.noMove=true;
      mob.x=(cx+0.5)/auth.gridW;mob.y=(cy+0.5)/auth.gridH;
      auth.mobs.unshift(mob);st.demonIds.push(mob.id);
    });
    auth.events.push({t:"annihilator-lever",screen:true,ts:now});
  }else if(st.phase==="combat"){
    if(st.demonIds.length&&st.demonIds.every((id)=>!(auth.mobs||[]).some((m)=>m&&m.id===id&&m.hp>0))){
      st.phase="rewards";
      auth.events.push({t:"annihilator-exit",screen:true,ts:now});
    }
  }else if(st.phase==="exit"||st.phase==="rewards"){
    st.phase="rewards";
    const exit=ANNIHILATOR_DATA.teleport,bounds=ANNIHILATOR_DATA.bounds;
    if(alive.some((pl)=>Math.round(pl.cx)===exit.x-bounds.x&&Math.round(pl.cy)===exit.y-bounds.y)){
      st.phase="completed";
      auth.ended=true;auth.terminalReason="quest-completed";
    }
  }
}
function annihilatorRewardOffer(auth,characterId,previousClaims=[]){
  const actor=auth?.players?.find((p)=>String(p.id)===String(characterId));
  const phase=auth?.annihilator?.phase,point=ANNIHILATOR_DATA.rewardTrigger,b=ANNIHILATOR_DATA.bounds;
  if(auth?.questId!=="annihilator"||auth.ended||!["exit","rewards"].includes(phase)||!(actor?.p?.hp>0))
    return {ok:false,msg:"Derrote os seis Demons antes de escolher as recompensas."};
  if(!Number.isFinite(actor.cx)||!Number.isFinite(actor.cy)||Math.round(actor.cx)!==point.x-b.x||Math.round(actor.cy)!==point.y-b.y)
    return {ok:false,msg:"Pise no SQM de recompensas (1027, 1026, 7)."};
  const accountId=Number(actor.accountId||actor.p.accountId),claimed=new Set(previousClaims.map(String));
  const members=auth.players.filter((p)=>Number(p.accountId||p.p?.accountId)===accountId);
  for(const p of members)if(p.p?.quests?.annihilator?.completed)claimed.add(String(p.id));
  const ids=members.filter((p)=>!claimed.has(String(p.id))).map((p)=>String(p.id));
  const count=Math.max(0,Math.min(ids.length,ANNIHILATOR_DATA.accountRewardLimit-claimed.size));
  return {ok:true,count,claimed:claimed.size,characterIds:ids.slice(0,count)};
}
function claimAnnihilatorCart(auth,characterId,quantities,previousClaims=[]){
  const offer=annihilatorRewardOffer(auth,characterId,previousClaims);
  if(!offer.ok)return offer;
  if(!offer.count)return {ok:false,msg:"A conta já resgatou todas as recompensas disponíveis."};
  if(!quantities||typeof quantities!=="object"||Array.isArray(quantities)||Object.entries(quantities).some(([slug,n])=>
    !ANNIHILATOR_DATA.rewards.includes(slug)||!Number.isSafeInteger(n)||n<0||n>ANNIHILATOR_DATA.accountRewardLimit))
    return {ok:false,msg:"Quantidades de recompensas inválidas."};
  const selected=ANNIHILATOR_DATA.rewards.flatMap((slug)=>Array(quantities[slug]||0).fill(slug));
  if(selected.length!==offer.count)return {ok:false,msg:"Escolha exatamente "+offer.count+" recompensas."};
  shareInstanceContainers(auth);
  const actor=auth.players.find((p)=>String(p.id)===String(characterId)),claimedAt=Date.now();
  for(let i=0;i<offer.characterIds.length;i++){
    const pl=auth.players.find((p)=>String(p.id)===offer.characterIds[i]);
    pl.p.quests=pl.p.quests||{};
    pl.p.quests.annihilator={completed:true,completedAt:claimedAt,reward:selected[i]};
  }
  for(const slug of ANNIHILATOR_DATA.rewards)if(quantities[slug]>0)rewardChestAdd(actor.p,slug,quantities[slug],{
    bundleId:"quest-annihilator-cart-"+(actor.accountId||actor.p.accountId),bossId:"annihilator",name:ANNIHILATOR_DATA.name,sprite:"demon"});
  return {ok:true,count:offer.count,rewards:quantities};
}
function claimAnnihilatorReward(auth,characterId,reward,previousClaims=[]){
  const st=auth&&auth.annihilator;
  const pl=auth&&(auth.players||[]).find((p)=>String(p.id)===String(characterId));
  const chest=ANNIHILATOR_DATA.chests.find((c)=>c.reward===reward),b=ANNIHILATOR_DATA.bounds;
  if(auth?.questId!=="annihilator"||auth.ended||!st||!["exit","rewards"].includes(st.phase)||!pl||!(pl.p?.hp>0)||!chest)
    return {ok:false,msg:"Recompensa indisponível. Derrote os seis Demons primeiro."};
  if(!Number.isFinite(pl.cx)||!Number.isFinite(pl.cy)||Math.max(Math.abs(pl.cx-(chest.x-b.x)),Math.abs(pl.cy-(chest.y-b.y)))>1)
    return {ok:false,msg:"Aproxime-se do baú para retirar a recompensa."};
  const claimed=new Set(previousClaims.map(String));
  for(const p of auth.players||[])
    if(Number(p.accountId||p.p?.accountId)===Number(pl.accountId||pl.p?.accountId)&&p.p?.quests?.annihilator?.completed)claimed.add(String(p.id));
  if(claimed.has(String(pl.id))||pl.p.quests?.annihilator?.completed)
    return {ok:false,msg:"Este personagem já recebeu sua recompensa."};
  if(claimed.size>=ANNIHILATOR_DATA.accountRewardLimit)return {ok:false,msg:"A conta já recebeu quatro recompensas."};
  shareInstanceContainers(auth);
  rewardChestAdd(pl.p,reward,1,{bundleId:"quest-annihilator-"+pl.id,bossId:"annihilator",name:ANNIHILATOR_DATA.name,sprite:"demon"});
  pl.p.quests=pl.p.quests||{};
  pl.p.quests.annihilator={completed:true,completedAt:Date.now(),reward};
  return {ok:true,reward,charId:String(pl.id)};
}
function tryFerumbrasSummon(auth,mob,now,stepTs){
  if(auth.bossId!=="ferumbras-mortal-shell"||!mob||!mob.boss)return false;
  const living=(auth.mobs||[]).filter((m)=>m.ferumbrasSummon&&m.hp>0).length;
  if(living>=3)return true;
  const add=makeMob(auth,"demon",false);if(!add)return true;
  add.ferumbrasSummon=true;auth.mobs.unshift(add);
  const pos=entityPosition(add,.5,.5);
  auth.events.push({t:"spawn",slug:"demon",x:pos.x,y:pos.y,targetId:String(add.id),screen:true,ts:now||stepTs});
  return true;
}
function ensureSpawnIds(auth){
  const pack=Math.max(1,auth.pack||3);
  if(!Array.isArray(auth.spawnIds))auth.spawnIds=[];
  // Ids "fixed-N" são dos pontos fixos: ficam fora do spawnIds do pack
  // regular — se entrassem, o loop regular pularia o slot ocupado e a onda
  // nasceria com menos monstros que auth.pack.
  for(const m of auth.mobs||[]){
    const id=String(m&&m.id||"");
    if(id&&!id.startsWith("fixed-")&&!auth.spawnIds.includes(id))auth.spawnIds.push(id);
  }
  for(const sp of auth.pendingSpawns||[]){
    const id=String(sp&&sp.mob&&sp.mob.id||"");
    if(id&&!id.startsWith("fixed-")&&!auth.spawnIds.includes(id))auth.spawnIds.push(id);
  }
  while(auth.spawnIds.length<pack)auth.spawnIds.push("srv-slot-"+auth.spawnIds.length);
}
/* Hunts OTBM/externas não existem em HUNTS: o cliente serializa combat.hunt
 * no descriptor e a autoridade guarda os campos relevantes em auth.hunt*.
 * Sem isso o spawnPool ficava CONGELADO com as espécies da 1ª leva hidratada
 * (ex.: instância hidratada sem mutated-human nunca mais o spawnava). */
function captureAuthHuntDef(auth,hunt){
  if(!auth||!hunt||typeof hunt!=="object")return;
  if(Array.isArray(hunt.monsters)&&hunt.monsters.length)auth.huntMonsters=hunt.monsters.slice();
  if(Array.isArray(hunt.bossMobs)&&hunt.bossMobs.length)auth.huntBossMobs=hunt.bossMobs.slice();
  if(hunt.spawnWeights&&typeof hunt.spawnWeights==="object")auth.huntSpawnWeights=Object.assign({},hunt.spawnWeights);
  if(Number(hunt.packMin)>0)auth.huntPackMin=Number(hunt.packMin);
  if(Number(hunt.packMax)>0)auth.huntPackMax=Number(hunt.packMax);
  if(Number(hunt.pack)>0)auth.huntPack=Number(hunt.pack);
  if(hunt.cat)auth.huntCat=String(hunt.cat);
  if(hunt.gnomprona)auth.huntGnomprona=true;
  if(Number(hunt.respawnMs)>0)auth.huntRespawnMs=Number(hunt.respawnMs);
  if(hunt.extraSpawn&&hunt.extraSpawn.slug&&Number(hunt.extraSpawn.chance)>0)
    auth.huntExtraSpawn={slug:String(hunt.extraSpawn.slug),chance:Number(hunt.extraSpawn.chance)};
}
function authHuntDef(auth){
  if(!auth)return null;
  const hunt=HUNTS[auth.huntId];
  if(hunt)return hunt;
  const out={};
  if(Array.isArray(auth.huntMonsters)&&auth.huntMonsters.length)out.monsters=auth.huntMonsters;
  if(Array.isArray(auth.huntBossMobs)&&auth.huntBossMobs.length)out.bossMobs=auth.huntBossMobs;
  if(auth.huntSpawnWeights&&typeof auth.huntSpawnWeights==="object")out.spawnWeights=auth.huntSpawnWeights;
  if(Number(auth.huntPackMin)>0)out.packMin=Number(auth.huntPackMin);
  if(Number(auth.huntPackMax)>0)out.packMax=Number(auth.huntPackMax);
  if(Number(auth.huntPack)>0)out.pack=Number(auth.huntPack);
  if(auth.huntCat)out.cat=String(auth.huntCat);
  if(auth.huntGnomprona)out.gnomprona=true;
  if(Number(auth.huntRespawnMs)>0)out.respawnMs=Number(auth.huntRespawnMs);
  if(auth.huntExtraSpawn&&auth.huntExtraSpawn.slug)
    out.extraSpawn={slug:String(auth.huntExtraSpawn.slug),chance:Number(auth.huntExtraSpawn.chance)||0};
  return (out.monsters||out.spawnWeights||out.packMin)?out:null;
}
/* Hazard level (Gnomprona): a instância usa o MENOR hazard efetivo entre
 * os membros (mesma regra do crystalserver — points do jogador com menor
 * nível). efetivo = sel da conta travado ao desbloqueio (p.hazardLevel,
 * hidratado da conta em applyAccountMissionsToPlayer). */
function authHazardLevel(auth){
  const hunt=authHuntDef(auth);
  if(!hunt||!hunt.gnomprona)return 0;
  let lvl=null;
  for(const item of auth.players||[]){
    const p=item&&item.p;
    // Todas as contas já começam com hazard 1 desbloqueado.
    const max=Math.max(1,Math.min(12,Number(p&&p.hazardLevel)||0));
    const sel=p&&p.hazardSel!==undefined?Number(p.hazardSel):max;
    const eff=Math.max(0,Math.min(max,Number(sel)||0));
    lvl=lvl===null?eff:Math.min(lvl,eff);
  }
  return Math.max(0,Math.min(12,lvl===null?0:lvl));
}
/* Plunder Patriarch (miniboss): hazard<10 → (1%+1%/nível)/10;
 * ≥10 → (10%+10%/nível)/10 — chance pedida reduzida 10× pelo usuário. */
function hazardPlunderChance(level){
  const l=Math.max(0,Math.min(12,Number(level)||0));
  return Math.min(1,(l<10?0.01+0.01*l:0.1+0.1*l)/10);
}
function huntWaveSize(auth){
  const hunt=authHuntDef(auth)||{};
  const cat=String(hunt.cat||"");
  const hard=cat==="hard"||cat==="hardcore";
  const minPack=Number(hunt.packMin)||(hard?6:0);
  const maxPack=Number(hunt.packMax)||(hard?(cat==="hardcore"?12:10):0);
  const base=(minPack&&maxPack)?minPack+roll(auth,0,maxPack-minPack)
    :Math.max(1,Number(hunt.pack)||Number(auth&&auth.pack)||3);
  // Gnomprona: 5 base + 1 por hazard level ativo na instância.
  return base+(hunt.gnomprona?Math.max(0,Math.min(12,Number(auth&&auth.hazardLevel)||0)):0);
}
function pickHuntSpawnSlug(auth){
  const hunt=authHuntDef(auth),pool=auth&&auth.spawnPool||[];
  // Gnomprona: Plunder Patriarch (miniboss) — chance escala com o hazard.
  if(hunt&&hunt.gnomprona&&monsterDef("plunder-patriarch")&&
     random(auth)<hazardPlunderChance(auth&&auth.hazardLevel))
    return "plunder-patriarch";
  const weights=hunt&&hunt.spawnWeights;
  if(weights&&typeof weights==="object"){
    // Inclui os bossMobs da hunt (ex.: 4 mini bosses do Falcon Bastion com
    // peso próprio em spawnWeights) — antes só hunt.monsters era sorteado e
    // os mini bosses NUNCA spawnavam.
    const slugs=(hunt.monsters||[]).concat(hunt.bossMobs||[]);
    const rows=[];let total=0;
    for(const slug of slugs){
      const n=Number(weights[slug]);
      if(!(n>0)||!monsterDef(slug))continue;
      rows.push({slug,n});total+=n;
    }
    if(total>0){
      let r=roll(auth,0,total-1);
      for(const row of rows){if(r<row.n)return row.slug;r-=row.n;}
      return rows[rows.length-1].slug;
    }
  }
  if(!pool.length)return null;
  return pool[roll(auth,0,pool.length-1)];
}
function sanitizeFixedSpawnCells(raw,gw,gh){
  if(!Array.isArray(raw))return null;
  const w=Math.max(1,Number(gw)||30),h=Math.max(1,Number(gh)||30),out=[];
  for(const cell of raw){
    if(out.length>=32)break;
    if(!cell||typeof cell!=="object")continue;
    const x=Number(cell.x),y=Number(cell.y),i=Number(cell.i);
    if(!Number.isFinite(x)||!Number.isFinite(y))continue;
    const cx=Math.floor(x),cy=Math.floor(y);
    if(cx<0||cy<0||cx>=w||cy>=h)continue;
    out.push({x:cx,y:cy,i:Number.isFinite(i)?Math.floor(i):out.length});
  }
  return out.length?out:null;
}
function spawnHuntWave(auth,now,opts){
  opts=opts||{};
  if(!auth||auth.kind==="boss"||auth.ended||auth.greed)return;
  // Pool completo a cada onda: o pool inicial era montado só com os slugs da
  // 1ª leva do cliente e ficava CONGELADO pelo resto da instância — monstro
  // ausente da primeira leva (ex.: paladin-s-apparition na Mirrored
  // Nightmare) nunca mais spawnava, mesmo estando na lista do hunt.
  const hunt=authHuntDef(auth);
  if(hunt&&Array.isArray(hunt.monsters)){
    for(const slug of hunt.monsters){
      if(!auth.spawnPool.includes(slug)&&monsterDef(slug))auth.spawnPool.push(slug);
    }
    // BossMobs (mini bosses) também entram no pool — spawn raro com o peso
    // declarado em spawnWeights.
    if(Array.isArray(hunt.bossMobs)){
      for(const slug of hunt.bossMobs){
        if(!auth.spawnPool.includes(slug)&&monsterDef(slug))auth.spawnPool.push(slug);
      }
    }
  }
  if(hunt&&hunt.gnomprona&&auth.hazardLevel===undefined)
    auth.hazardLevel=authHazardLevel(auth);
  const living=(auth.mobs||[]).filter((m)=>m&&m.hp>0);
  if(!opts.force&&(living.length||(auth.pendingSpawns&&auth.pendingSpawns.length)))return;
  auth.mobs=living;
  auth.pendingSpawns=auth.pendingSpawns||[];
  auth.wave=(Number(auth.wave)||0)+1;
  if(!opts.keepPack)auth.pack=huntWaveSize(auth);
  ensureSpawnIds(auth);
  const occupied=new Set(auth.mobs.map((m)=>String(m.id)));
  for(const sp of auth.pendingSpawns)if(sp&&sp.mob&&sp.mob.id)occupied.add(String(sp.mob.id));
  const count=Math.max(1,auth.pack||3);
  now=now||auth.clock;
  /* Pontos de respawn fixos (otbmFixedSpawns → combat.fixedSpawnCells):
   * cada célula mantém 1 monstro EXTRA além do pack, id "fixed-"+i (mesmo
   * esquema do cliente). Quem está vivo/em pendingSpawns já está em
   * `occupied` e não é duplicado; ao morrer volta na próxima onda, na mesma
   * célula. Roda ANTES do pack regular — igual ao cliente (spawnWave drena
   * a fila de fixos primeiro) — para um mob regular não roubar a célula
   * designada. */
  const fixedCells=Array.isArray(auth.fixedSpawnCells)?auth.fixedSpawnCells:[];
  if(fixedCells.length){
    const gw=Number(auth.gridW)||30,gh=Number(auth.gridH)||30;
    fixedCells.forEach((cell,idx)=>{
      const id="fixed-"+cell.i;
      if(occupied.has(id))return;
      const slug=pickHuntSpawnSlug(auth);if(!slug)return;
      const isMiniBoss=!!(hunt&&Array.isArray(hunt.bossMobs)&&hunt.bossMobs.indexOf(slug)!==-1);
      const m=makeMob(auth,slug,isMiniBoss,id,null,count+1+idx);
      if(!m)return;
      // makeMob posiciona por spawnPoints; o ponto fixo manda (claimSpawnCell
      // é puro — só lê mobs/pendingSpawns, não deixa claim resíduo).
      const c2=claimSpawnCell(auth,cell.x,cell.y);
      m.cx=c2.cx;m.cy=c2.cy;m.x=(m.cx+.5)/gw;m.y=(m.cy+.5)/gh;m.sx=m.x;m.sy=m.y;
      if(hunt&&hunt.gnomprona&&!isMiniBoss&&Number(auth.hazardLevel)>0)
        m.hazard=Math.max(0,Math.min(12,Number(auth.hazardLevel)));
      occupied.add(id);
      auth.pendingSpawns.push({mob:m,cx:m.cx,cy:m.cy,startedAt:now,blink:0,done:false});
    });
  }
  for(let i=0;i<count;i++){
    const id=auth.spawnIds[i];if(occupied.has(id)||!auth.spawnPool.length)continue;
    const slug=pickHuntSpawnSlug(auth);if(!slug)break;
    // Mini bosses da hunt (hunt.bossMobs) nascem com boss:true — o loot
    // deles vai para o Reward Chest (não para a Loot Pouch).
    const isMiniBoss=!!(hunt&&Array.isArray(hunt.bossMobs)&&hunt.bossMobs.indexOf(slug)!==-1);
    const m=makeMob(auth,slug,isMiniBoss,id,null,i);
    if(!m)break;
    // Gnomprona: monstros comuns viram "hazard monsters" (crit/dodge/
    // damage boost no combate); o miniboss Plunder não é hazard.
    if(hunt&&hunt.gnomprona&&!isMiniBoss&&Number(auth.hazardLevel)>0)
      m.hazard=Math.max(0,Math.min(12,Number(auth.hazardLevel)));
    occupied.add(id);
    auth.pendingSpawns.push({mob:m,cx:m.cx,cy:m.cy,startedAt:now,blink:0,done:false});
  }
  /* Norcferatus Fortress (hunt.extraSpawn): a cada onda há chance% de 1
   * monstro EXTRA além do pack (Varg) — nunca substitui um regular.
   * Mesma regra do cliente (combat.spawnWave). */
  const extra=hunt&&hunt.extraSpawn;
  if(extra&&extra.slug&&monsterDef(extra.slug)&&
     random(auth)<Math.max(0,Math.min(1,Number(extra.chance)||0))){
    const id="srv-extra-"+auth.wave;
    if(!occupied.has(id)){
      const m=makeMob(auth,extra.slug,false,id,null,count);
      if(m){
        occupied.add(id);
        auth.pendingSpawns.push({mob:m,cx:m.cx,cy:m.cy,startedAt:now,blink:0,done:false});
      }
    }
  }
}
/* ---- Quest wave spawners ---- */
function spawnQuestWave(auth,now,qw){
  if(!auth||!qw)return;
  /* Waves com composição fixa (qw.waves[current-1] = lista exata de slugs,
   * uma entrada por monstro) — quests como a Hat of The Mad. Sem a lista,
   * cai no pool aleatório de sempre. */
  const fixed=Array.isArray(qw.waves)?qw.waves[qw.current-1]:null;
  const pool=qw.monsterPool||[];
  if(!fixed&&!pool.length)return;
  const slugs=fixed&&fixed.length?fixed.slice():null;
  const count=slugs?slugs.length:Math.max(1,qw.monstersPerWave||8);
  auth.pendingSpawns=auth.pendingSpawns||[];
  ensureSpawnIds(auth);
  const occupied=new Set((auth.mobs||[]).map((m)=>String(m.id)));
  for(const sp of auth.pendingSpawns)if(sp&&sp.mob&&sp.mob.id)occupied.add(String(sp.mob.id));
  const gw=Number(auth.gridW)||30,gh=Number(auth.gridH)||30;
  for(let i=0;i<count;i++){
    const slug=slugs?slugs[i]:pool[Math.floor(Math.random()*pool.length)];
    if(!slug||!monsterDef(slug))continue;
    const id="qw-"+qw.current+"-"+i;
    if(occupied.has(id))continue;
    const m=makeMob(auth,slug,false,id,null,i);
    if(!m)continue;
    const cells=Array.isArray(qw.mobSpawnCells)&&qw.mobSpawnCells.length?qw.mobSpawnCells
      :(Array.isArray(qw.spawnCells)?qw.spawnCells:[]);
    if(cells.length){
      const cell=cells[Math.floor(random(auth)*cells.length)];
      m.cx=cell.x;m.cy=cell.y;m.x=(m.cx+.5)/gw;m.y=(m.cy+.5)/gh;m.sx=m.x;m.sy=m.y;
    }
    occupied.add(id);
    auth.pendingSpawns.push({mob:m,cx:m.cx,cy:m.cy,startedAt:now,blink:0,done:false});
  }
  auth.events=auth.events||[];
  auth.events.push({t:"quest-wave",wave:qw.current,total:qw.total,ts:now});
}
function spawnQuestBoss(auth,now,qw){
  if(!auth||!qw||!qw.bossSlug)return;
  const slug=qw.bossSlug;
  if(!monsterDef(slug))return;
  auth.pendingSpawns=auth.pendingSpawns||[];
  const gw=Number(auth.gridW)||30,gh=Number(auth.gridH)||30;
  const cells=Array.isArray(qw.mobSpawnCells)&&qw.mobSpawnCells.length?qw.mobSpawnCells
    :(Array.isArray(qw.spawnCells)?qw.spawnCells:[]);
  const cell=cells.length?cells[Math.floor(random(auth)*cells.length)]:{x:Math.floor(gw/2),y:Math.floor(gh/2)};
  const cx=cell.x,cy=cell.y;
  const m=makeMob(auth,slug,true,"quest-boss",null,0);
  if(!m)return;
  m.cx=cx;m.cy=cy;m.x=(cx+.5)/gw;m.y=(cy+.5)/gh;m.sx=m.x;m.sy=m.y;
  auth.pendingSpawns.push({mob:m,cx:m.cx,cy:m.cy,startedAt:now,blink:0,done:false});
  auth.events=auth.events||[];
  auth.events.push({t:"quest-boss-spawn",slug,ts:now});
}

/* 3 piscadas em ~2s (lead de teleporte). */
const AUTH_SPAWN_BLINK_MS=667,AUTH_SPAWN_BLINKS=3;
/* Tempo até o monstro nascer após limpar a onda. Blink começa em T-2s. */
const AUTH_WAVE_CLEAR_RESPAWN_MS=4000;
const AUTH_WAVE_TELEPORT_LEAD_MS=2000;
function tickAuthSpawnQueue(auth,now){
  if(!auth||!Array.isArray(auth.pendingSpawns)||!auth.pendingSpawns.length)return;
  now=Number(now)||auth.clock;
  auth.events=auth.events||[];
  const gw=Number(auth.gridW)||30,gh=Number(auth.gridH)||30;
  for(const sp of auth.pendingSpawns){
    const elapsed=now-(Number(sp.startedAt)||now);
    if(elapsed<0)continue;
    const due=Math.min(AUTH_SPAWN_BLINKS,Math.floor(elapsed/AUTH_SPAWN_BLINK_MS)+1);
    while((Number(sp.blink)||0)<due){
      sp.blink=(Number(sp.blink)||0)+1;
      auth.events.push({t:"spawn-blink",x:(Number(sp.cx)+.5)/gw,y:(Number(sp.cy)+.5)/gh,
        blink:sp.blink,screen:true,ts:now});
    }
    if(elapsed>=AUTH_SPAWN_BLINKS*AUTH_SPAWN_BLINK_MS&&!sp.done){
      sp.done=true;
      const m=sp.mob;
      m.cx=sp.cx;m.cy=sp.cy;m.x=(m.cx+.5)/gw;m.y=(m.cy+.5)/gh;m.sx=m.x;m.sy=m.y;
      auth.mobs.push(m);
      auth.events.push({t:"spawn",slug:m.slug,x:m.x,y:m.y,targetId:String(m.id),screen:true,ts:now});
    }
  }
  auth.pendingSpawns=auth.pendingSpawns.filter((sp)=>!sp.done);
}
function respawn(auth,now){spawnHuntWave(auth,now,{force:true,keepPack:true});}
/* ---- The Unwelcome (Feast of Souls) ----
 * Mecânica oficial (TibiaWiki): o boss é IMUNE a todo dano — só cai pela
 * vida compartilhada com a Brother Worm (ela morrendo, ele morre). Poucos
 * segundos após a entrada, Wormlings nascem e respawnam sem parar — ao
 * morrer explodem ~750 earth em raio 2. A Brother Worm aparece/some na
 * sala repetidamente (oficialmente no centro). */
const UNWELCOME_WORMLING_CAP=4,UNWELCOME_WORMLING_FIRST_MS=6000,
  UNWELCOME_WORMLING_RESPAWN_MS=8000,UNWELCOME_BROTHER_FIRST_MS=15000,
  UNWELCOME_BROTHER_VISIBLE_MS=30000,UNWELCOME_BROTHER_HIDDEN_MS=20000,
  UNWELCOME_WORMLING_EXPLODE_DMG=750,UNWELCOME_WORMLING_EXPLODE_RADIUS=2;
function unwelcomeQueueSpawn(auth,mob,cx,cy){
  const gw=Number(auth.gridW)||30,gh=Number(auth.gridH)||30;
  const cell=claimSpawnCell(auth,cx,cy);
  mob.cx=cell.cx;mob.cy=cell.cy;mob.x=(mob.cx+.5)/gw;mob.y=(mob.cy+.5)/gh;
  mob.sx=mob.x;mob.sy=mob.y;
  auth.pendingSpawns=auth.pendingSpawns||[];
  auth.pendingSpawns.push({mob,cx:mob.cx,cy:mob.cy,startedAt:auth.clock,blink:0,done:false});
}
function unwelcomeMakeBrother(auth){
  const m=makeMob(auth,"brother-worm",false,null,{hp:290000,maxHp:290000});
  if(!m)return null;
  // Oficial (TibiaWiki): 290k hp, neutro a tudo, fraco a fire (+10%),
  // cura com dano de death (-100%), exp/loot 0 — o loot cai do Unwelcome.
  m.exp=0;m.unwelcomeLinked=true;
  m.def=Object.assign({},m.def,{
    resist:{physical:0,energy:0,earth:0,fire:-10,ice:0,holy:0,lifedrain:0,manadrain:0,drown:0},
    absorbs:{death:100},imune:["paralyze","invisible"],loot:[]});
  return m;
}
function unwelcomeWormlingExplode(auth,mob,stepTs,now){
  if(!auth||!mob)return;
  const ts=Number(stepTs)||Number(now)||auth.clock;
  auth.events=auth.events||[];
  const from=entityGridCell(mob,auth);
  auth.events.push({t:"effect",x:Number(mob.x)||.5,y:Number(mob.y)||.5,screen:true,
    fx:"hit-by-poison",ts});
  for(const victim of auth.players||[]){
    if(!victim||!victim.p||victim.p.hp<=0||victim.permadead)continue;
    const to=entityGridCell(victim,auth);
    if(Math.max(Math.abs(to.cx-from.cx),Math.abs(to.cy-from.cy))>UNWELCOME_WORMLING_EXPLODE_RADIUS)continue;
    const target=entityPosition(victim,.13,.6);
    const dmg=absorbIncomingDamage(auth,victim,victim.p,UNWELCOME_WORMLING_EXPLODE_DMG,now,target,"earth",mob);
    if(dmg<=0)continue;
    victim.p.hp-=dmg;
    auth.events.push({t:"taken",dmg,x:target.x,y:target.y,targetId:String(victim.id),
      el:"earth",fx:ELEMENT_FX.earth,screen:true,ts});
    if(victim.p.hp<=0){authMarkPlayerDeath(auth,victim,now);
      auth.events.push({t:"death",x:target.x,y:target.y,targetId:String(victim.id),
        permadead:!!victim.permadead,screen:true,ts});}
  }
}
function unwelcomeTick(auth,now){
  if(!auth||String(auth.bossId||"")!=="the-unwelcome"||auth.ended)return;
  now=Number(now)||auth.clock;
  const st=auth.unwelcome||(auth.unwelcome={startedAt:now});
  if(!st.startedAt)st.startedAt=now;
  // Após desserializar, st.brother e o mob em auth.mobs viram cópias
  // distintas — reconcilia pelo vivo (flag unwelcomeLinked).
  let brother=st.brother||null;
  const live=(auth.mobs||[]).find((m)=>m&&m.unwelcomeLinked);
  if(live&&live!==brother)brother=live;
  const pend=(auth.pendingSpawns||[]).find((s)=>s&&s.mob&&s.mob.unwelcomeLinked);
  if(pend&&pend.mob!==brother)brother=pend.mob;
  st.brother=brother;
  // _auth não serializa — religa após reload do descritor quente.
  if(brother&&!brother._auth)
    Object.defineProperty(brother,"_auth",{value:auth,enumerable:false,writable:true,configurable:true});
  const boss=(auth.mobs||[]).find((m)=>m&&m.boss&&m.hp>0);
  // Brother Worm morta → pool compartilhada: o boss imune cai junto (o
  // bloco de morte do próximo passo encerra com loot/crédito do boss).
  if(brother&&brother.hp<=0){
    if(boss)boss.hp=0;
    st.brotherDone=true;
  }else if(boss&&brother&&Number(brother.maxHp)>0){
    // A barra do boss espelha a pool compartilhada (o próprio é intocável).
    boss.maxHp=Number(brother.maxHp);
    boss.hp=Math.max(1,Math.min(boss.maxHp,Number(brother.hp)||0));
  }
  // Wormlings: nascem segundos após entrar e respawnam sem parar.
  const wormlings=(auth.mobs||[]).filter((m)=>m&&m.unwelcomeWormling&&m.hp>0).length+
    (auth.pendingSpawns||[]).filter((s)=>s&&s.mob&&s.mob.unwelcomeWormling).length;
  if(wormlings<UNWELCOME_WORMLING_CAP&&
     now>=Math.max(Number(st.startedAt)+UNWELCOME_WORMLING_FIRST_MS,Number(st.wormlingNextAt)||0)){
    const m=makeMob(auth,"wormling",false);
    if(m){m.unwelcomeWormling=true;m.exp=0;unwelcomeQueueSpawn(auth,m,m.cx,m.cy);}
    st.wormlingNextAt=now+UNWELCOME_WORMLING_RESPAWN_MS;
  }
  // Brother Worm: aparece/some na sala (oficialmente no centro).
  if(!st.brotherDone){
    const gw=Number(auth.gridW)||30,gh=Number(auth.gridH)||30;
    const inField=!!live;
    const pending=!!pend;
    if(inField&&st.brotherHideAt&&now>=Number(st.brotherHideAt)){
      auth.mobs=auth.mobs.filter((m)=>m!==brother);
      auth.events=auth.events||[];
      auth.events.push({t:"effect",x:Number(brother.x)||.5,y:Number(brother.y)||.5,
        screen:true,fx:"poff",ts:now});
      st.brotherHideAt=0;st.brotherNextAt=now+UNWELCOME_BROTHER_HIDDEN_MS;
    }else if(brother&&!inField&&!pending&&brother.hp>0&&st.brotherNextAt&&
             now>=Number(st.brotherNextAt)){
      unwelcomeQueueSpawn(auth,brother,Math.floor(gw/2),Math.floor(gh/2));
      st.brotherNextAt=0;st.brotherHideAt=now+UNWELCOME_BROTHER_VISIBLE_MS;
    }else if(!brother&&now>=Number(st.startedAt)+UNWELCOME_BROTHER_FIRST_MS){
      const m=unwelcomeMakeBrother(auth);
      if(m){
        st.brother=m;
        unwelcomeQueueSpawn(auth,m,Math.floor(gw/2),Math.floor(gh/2));
        st.brotherHideAt=now+UNWELCOME_BROTHER_VISIBLE_MS;
      }
    }
  }
}
/* Cooldown do boss só conta quando a luta ENGAGE numa instância CONFIRMADA:
 * a entrada só é válida depois que um cliente enviou visual_state com o
 * char pilotado (`self`) — prova de que o combate montou na tela. Uma
 * instância quebrada (cliente preso no loading, visual nulo) não queima
 * a tentativa: o dano/wipe fica pendente (_engagePending) e só carimba se
 * a confirmação chegar depois — dano real antes de confirmar ainda conta.
 * `force` (boss-defeated) fura o gate: a própria vitória prova a luta.
 * Carimba TODOS os membros: a tentativa é por personagem (party.js gate). */
function authMarkBossEngaged(auth,force){
  if(!auth||auth._bossFightEngaged||String(auth.kind||"")!=="boss"||!auth.bossId||
     (typeof authIsWorldBoss==="function"&&authIsWorldBoss(auth)))return;
  // Sem o boss nascido (_bossAppeared) não existe tentativa a consumir:
  // dano de adds/sala vazia/instância quebrada nunca queima o cooldown.
  if(!force&&(!auth._entryConfirmed||!auth._bossAppeared)){auth._engagePending=true;return;}
  auth._bossFightEngaged=true;
  for(const item of auth.players||[]){
    const p=item&&item.p;if(!p)continue;
    p.bosses=p.bosses||{};p.bosses[auth.bossId]=p.bosses[auth.bossId]||{};
    p.bosses[auth.bossId].lastFight=auth.clock;
  }
}
function fullWipe(auth){
  // Nunca sobrescreve um terminal já decidido no mesmo step: o boss pode
  // morrer no tick em que a PT está toda caída — "party-wipe" apagava o
  // "boss-defeated" e o fluxo de vitória (loot/toast/retorno) morria junto.
  if(auth.ended)return;
  // Wipe dentro de uma arena de boss = tentativa consumida (mesmo se o
  // grupo morreu pros adds sem encostar no boss).
  authMarkBossEngaged(auth);
  // Wipe = custo da bless: o flag comprado é consumido aqui (não em morte
  // individual). Os caminhos de revive pago re-setam blessed=true abaixo.
  for(const item of auth.players||[]){if(item&&item.p)item.p.blessed=false;}
  // World Boss: wipe só se todos estiverem caídos — encerra a warzone (fail).
  if(authIsWorldBoss(auth)){
    auth.ended=true;auth.terminalReason="party-wipe";return;
  }
  // Boss: wipe = falha da tentativa. Sem bless/retorno à sala — encerra instância.
  if(authIsBossFight(auth)){
    for(const item of auth.players||[]){
      if(!item||!item.p)continue;
      if(item.p.hp<=0||item.downUntil||item.permadead){
        item.permadead=true;item.p.hp=0;
        item.downUntil=Math.max(Number(item.downUntil)||0,(Number(auth.clock)||Date.now())+365*86400000);
      }
    }
    auth.ended=true;auth.terminalReason="party-wipe";return;
  }
  // Store BLESS: carga comprada com TC espelhada no wallet da conta
  // (accounts.cosmetics.bless, sincronizada pelo checkpoint do db). Se a PT
  // inteira morre, uma carga de qualquer conta presente é consumida e todos
  // revivem sem custo de gold e sem perda de XP (inclusive em PvP).
  const blessItem=(auth.players||[]).find((item)=>{
    const w=item&&auth.wallets&&auth.wallets[String(item.accountId||"")];
    return w&&Math.floor(Number(w.bless)||0)>0;
  });
  if(blessItem){
    const w=auth.wallets[String(blessItem.accountId)];
    w.bless=Math.max(0,Math.floor(Number(w.bless)||0)-1);
    w.blessSpent=Math.max(0,Math.floor(Number(w.blessSpent)||0))+1;
    for(const item of auth.players){const max=maxStats(item.p);item.p.hp=max.hp;item.p.mp=max.mp;item.p.blessed=true;item.downUntil=0;item.permadead=false;}
    auth.events.push({t:"store-bless",accountId:Number(blessItem.accountId)||0,screen:true,ts:auth.clock});
    auth.wipes++;auth.mobs=[];spawnHuntWave(auth,auth.clock,{force:true});return;}
  const pvp=auth.instanceMode==="pvp"&&!auth.pvpBattle;if(pvp)for(const item of auth.players){const loss=applyPvpLoss(item.p,auth.lastDamageSource||"monster");if(loss&&item.p&&Array.isArray(item.p.deathLog)&&item.p.deathLog[0])item.p.deathLog[0].lost=loss;}
  const byPlayer={};let cost=0;
  for(const item of auth.players||[]){
    if(!item||!item.p)continue;
    const id=String(item.id);
    const price=blessingPrice(item.p.level);
    byPlayer[id]=(Number(byPlayer[id])||0)+price;
    cost+=price;
  }
  const leader=auth.players[0]&&auth.players[0].p;
  if(leader&&leader.gold>=cost){
    leader.gold-=cost;
    for(const item of auth.players){const max=maxStats(item.p);item.p.hp=max.hp;item.p.mp=max.mp;item.p.blessed=true;item.downUntil=0;item.permadead=false;}
    recordAuthSessionBless(auth,byPlayer);
    auth.events.push({t:"bless",gold:cost,byPlayer:Object.assign({},byPlayer),screen:true,ts:auth.clock});
    auth.wipes++;auth.mobs=[];spawnHuntWave(auth,auth.clock,{force:true});return;}
  auth.ended=true;auth.terminalReason="party-wipe";
}
function chebyshevCells(a,b){
  return Math.max(Math.abs((a&&a.cx||0)-(b&&b.cx||0)),Math.abs((a&&a.cy||0)-(b&&b.cy||0)));
}
/* Passo Canary (creature.cpp getStepDuration): beat 50ms, diagonal ×3,
 * monstro colado ×2. Sem loop de 50ms: o tick de 1s gasta walkAcc nisso. */
const AUTH_SPEED_A=857.36,AUTH_SPEED_B=261.29,AUTH_SPEED_C=-4795.01,AUTH_BEAT=50,AUTH_GROUND=150;
const AUTH_STEP_MS=200;
const AUTH_STEP_DIRS=[{dx:0,dy:-1,diag:false},{dx:1,dy:0,diag:false},{dx:0,dy:1,diag:false},{dx:-1,dy:0,diag:false},
  {dx:1,dy:-1,diag:true},{dx:1,dy:1,diag:true},{dx:-1,dy:1,diag:true},{dx:-1,dy:-1,diag:true}];
function authorityStepSpeed(speed){
  if(!(speed>-AUTH_SPEED_B))return 1;
  return Math.max(1,Math.round(AUTH_SPEED_A*Math.log(speed+AUTH_SPEED_B)+AUTH_SPEED_C));
}
function authorityStepDuration(speed,diagonal,nearby){
  const base=Math.floor(1000*AUTH_GROUND/authorityStepSpeed(Number(speed)||110));
  let d=Math.ceil(base/AUTH_BEAT)*AUTH_BEAT;
  if(diagonal)d*=3;else if(nearby)d*=2;
  return Math.max(AUTH_BEAT,d);
}
function authorityOccupancy(auth,ignore){
  const used=new Set(),w=Number(auth.gridW)||30,h=Number(auth.gridH)||30;
  const mark=(ent)=>{if(!ent||ent===ignore)return;const c=entityGridCell(ent,auth);
    if(c.cx<0||c.cy<0||c.cx>=w||c.cy>=h)return;used.add(c.cx+":"+c.cy);};
  for(const item of auth.players||[])if(item&&item.p&&item.p.hp>0&&!item.downUntil)mark(item);
  for(const mob of auth.mobs||[])if(mob&&mob.hp>0)mark(mob);
  return used;
}
function authorityStepFree(auth,occ,cx,cy,dir,ent){
  const w=Number(auth.gridW)||30,h=Number(auth.gridH)||30,nx=cx+dir.dx,ny=cy+dir.dy;
  if(nx<0||ny<0||nx>=w||ny>=h||occ.has(nx+":"+ny)||authorityCellBlocked(auth,nx,ny))return false;
  if(dir.diag&&(occ.has(nx+":"+cy)||occ.has(cx+":"+ny)||
    authorityCellBlocked(auth,nx,cy)||authorityCellBlocked(auth,cx,ny)))return false;
  if(pvpBattleStepBlocked(auth,ent,nx,ny))return false;
  return true;
}
function authorityStepToward(auth,occ,from,gx,gy){
  const cell=entityGridCell(from,auth),dx=gx-cell.cx,dy=gy-cell.cy;
  if(!dx&&!dy)return null;
  const sx=Math.sign(dx),sy=Math.sign(dy),cand=[];
  if(Math.abs(dx)>=Math.abs(dy)){if(sx)cand.push({dx:sx,dy:0,diag:false});if(sy)cand.push({dx:0,dy:sy,diag:false});}
  else{if(sy)cand.push({dx:0,dy:sy,diag:false});if(sx)cand.push({dx:sx,dy:0,diag:false});}
  if(sx&&sy)cand.push({dx:sx,dy:sy,diag:true});
  if(sx){cand.push({dx:sx,dy:1,diag:true});cand.push({dx:sx,dy:-1,diag:true});}
  if(sy){cand.push({dx:1,dy:sy,diag:true});cand.push({dx:-1,dy:sy,diag:true});}
  for(const dir of cand)if(authorityStepFree(auth,occ,cell.cx,cell.cy,dir,from))return dir;
  return null;
}
/* Batalha PvP: mapas de guerra têm corredores — o passo guloso travava o
 * time contra as paredes. Campo de distância BFS (8 direções, sem cortar
 * quina) a partir do destino, cacheado por mapa+destino: 40 chars andando
 * custam um BFS por destino distinto, não um A* por passo. */
const PVP_FIELD_CACHE=new Map();
function pvpDistanceField(auth,gx,gy){
  const w=Number(auth.gridW)||30,h=Number(auth.gridH)||30,pb=auth.pvpBattle||{};
  if(auth._pvpBlkSig===undefined)auth._pvpBlkSig=auth.blockedCells?Object.keys(auth.blockedCells).length:0;
  const key=String(pb.mapId||"")+":"+w+"x"+h+":"+auth._pvpBlkSig+":"+gx+":"+gy;
  let field=PVP_FIELD_CACHE.get(key);
  if(field)return field;
  field=new Int32Array(w*h).fill(-1);
  if(gx>=0&&gy>=0&&gx<w&&gy<h){
    const q=[gx+gy*w];field[q[0]]=0;
    for(let i=0;i<q.length;i++){
      const idx=q[i],cx=idx%w,cy=(idx-cx)/w,d=field[idx]+1;
      for(const dir of AUTH_STEP_DIRS){
        const nx=cx+dir.dx,ny=cy+dir.dy;
        if(nx<0||ny<0||nx>=w||ny>=h)continue;
        const n=nx+ny*w;if(field[n]>=0||authorityCellBlocked(auth,nx,ny))continue;
        if(dir.diag&&(authorityCellBlocked(auth,nx,cy)||authorityCellBlocked(auth,cx,ny)))continue;
        field[n]=d;q.push(n);
      }
    }
  }
  if(PVP_FIELD_CACHE.size>=256)PVP_FIELD_CACHE.delete(PVP_FIELD_CACHE.keys().next().value);
  PVP_FIELD_CACHE.set(key,field);
  return field;
}
function pvpStepToward(auth,occ,ent,gx,gy){
  const w=Number(auth.gridW)||30,field=pvpDistanceField(auth,gx,gy),c=entityGridCell(ent,auth);
  const here=field[c.cx+c.cy*w];
  if(here<0)return authorityStepToward(auth,occ,ent,gx,gy);
  let best=null,bestD=here,side=null;
  for(const dir of AUTH_STEP_DIRS){
    const nx=c.cx+dir.dx,ny=c.cy+dir.dy,d=nx>=0&&ny>=0&&nx<w?field[nx+ny*w]:-1;
    if(d<0||d>here||!authorityStepFree(auth,occ,c.cx,c.cy,dir,ent))continue;
    if(d<bestD||(d===bestD&&best&&best.diag&&!dir.diag)){best=dir;bestD=d;}
    else if(d===here&&!side)side=dir;
  }
  // Aliado ocupando o corredor: anda de lado na mesma distância para contornar.
  return best||side;
}
/* Posicionamento no anel do alvo: quando o char está mais perto do que a
 * distância da vocação, escolhe o passo livre que mais se aproxima de td —
 * inclusive lateral/diagonal. O recuo "reto" de authorityStepAway travava
 * no crowd e deixava RP/druid preso no melee. */
function pvpStepToRange(auth,occ,ent,gx,gy,td){
  const c=entityGridCell(ent,auth);
  let best=null,bestD=-1;
  for(const dir of AUTH_STEP_DIRS){
    const nx=c.cx+dir.dx,ny=c.cy+dir.dy,d=Math.max(Math.abs(nx-gx),Math.abs(ny-gy));
    if(d<1||d>td)continue;
    if(!authorityStepFree(auth,occ,c.cx,c.cy,dir,ent))continue;
    if(d>bestD){best=dir;bestD=d;}
  }
  return best||authorityStepAway(auth,occ,ent,{cx:gx,cy:gy});
}
function authorityApplyStep(auth,ent,dir,occ){
  const cell=entityGridCell(ent,auth),nx=cell.cx+dir.dx,ny=cell.cy+dir.dy,w=Number(auth.gridW)||30,h=Number(auth.gridH)||30;
  occ.delete(cell.cx+":"+cell.cy);ent.cx=nx;ent.cy=ny;ent.x=(nx+.5)/w;ent.y=(ny+.5)/h;ent.sx=ent.x;ent.sy=ent.y;
  // Espelha beginStep do cliente: facing acompanha o passo (sprite + legado).
  if(dir){
    if(dir.dx&&!dir.dy)ent.dir=dir.dx>0?"e":"w";
    else if(dir.dy&&!dir.dx)ent.dir=dir.dy>0?"s":"n";
    else if(dir.dx)ent.dir=dir.dx>0?"e":"w";
  }
  occ.add(nx+":"+ny);
}
function authorityTargetDistance(ent,now){
  if(ent&&ent.forceMeleeUntil&&ent.forceMeleeUntil>(Number(now)||0))return 1;
  const td=Number(ent&&ent.def&&ent.def.targetDistance)||1;
  return td>1?Math.min(3,td):1;
}
function authoritySpeedPts(ent,isPlayer,now){
  if(isPlayer){
    const p=ent&&ent.p;
    let spd=200+gearSpeedBonus(p)+(imbCombatTotals(p).speed||0);
    const hid=hasteActive(p,now);if(hid)spd+=hasteDelta(p,hid);
    return Math.max(10,spd);
  }
  let spd=Number(ent&&((ent.def&&ent.def.speed)||ent.speedPts||ent.speed))||110;
  if(ent&&Number(ent.slowUntil)>now)spd*=Number(ent.slowMul)||0.5;
  return spd;
}
function playerAttackRangeSQM(p){
  const profile=playerWeaponProfile(p),it=ITEMS[p&&p.equip&&p.equip.weapon&&p.equip.weapon.item];
  if(profile.type==="distance")return (it&&it.range)?Math.min(7,Number(it.range)):6;
  if(profile.type==="magic")return 6;
  return 1;
}
/* Alcance de ataque DENTRO da guerra: RP com arma de distância ganha o
 * cap PvP de 10 SQM (bolt/crossbow); demais perfis seguem o normal. */
function pvpAttackRangeSQM(auth,item){
  const base=playerAttackRangeSQM(item&&item.p);
  if(!(auth&&auth.pvpBattle)||!item||!item.p)return base;
  if(CanaryVocation.baseVocName(item.p.voc)==="paladin"&&
    playerWeaponProfile(item.p).type==="distance")
    return Math.max(base,PVP_BATTLE_RP_RANGE);
  return base;
}
function huntModeOf(auth,item){
  /* Modo de hunt é por personagem: só o attackMode gravado no config do
   * próprio char conta. auth.huntMode é o do último self que tickou —
   * herdá-lo fazia o modo escolhido num char trocar o de outro. */
  const m=item&&item.p&&item.p.config?String(item.p.config.attackMode||""):"";
  if(m==="box"||m==="safe")return m;
  return m==="kiting"?"kiting":"";
}
function boxCenter(auth){
  const pts=auth&&auth.spawnPoints||[];
  if(pts.length)return {cx:Number(pts[0].cx)||0,cy:Number(pts[0].cy)||0};
  return {cx:Math.floor((Number(auth&&auth.gridW)||30)/2),cy:Math.floor((Number(auth&&auth.gridH)||30)/2)};
}
function boxKnightEnt(auth){
  return (auth.players||[]).find((e)=>e&&e.p&&e.p.hp>0&&!e.downUntil&&/knight/.test(String(e.p.voc||"")))||null;
}
function boxCountMobs(auth,cx,cy,r){
  let n=0;
  for(const m of auth.mobs||[]){
    if(!m||m.hp<=0)continue;
    const c=entityGridCell(m,auth);
    if(Math.max(Math.abs(c.cx-cx),Math.abs(c.cy-cy))<=r)n++;
  }
  return n;
}
function boxCellLivre(auth,cx,cy,occ){
  const w=Number(auth.gridW)||30,h=Number(auth.gridH)||30;
  if(cx<0||cy<0||cx>=w||cy>=h)return false;
  return !(occ&&occ.has(cx+":"+cy));
}
function knightBoxScore(auth,cell,occ,base){
  const n7=boxCountMobs(auth,cell.cx,cell.cy,7),n1=boxCountMobs(auth,cell.cx,cell.cy,1);
  let livres=0;
  for(const d of AUTH_STEP_DIRS)if(boxCellLivre(auth,cell.cx+d.dx,cell.cy+d.dy,occ))livres++;
  return n7*100+n1*65+livres*35-(Math.abs(cell.cx-base.cx)+Math.abs(cell.cy-base.cy));
}
function boxKnightSpot(auth,occ,base){
  base=base||boxCenter(auth);
  let melhor=null,melhorScore=-Infinity;
  for(let dy=-3;dy<=3;dy++)for(let dx=-3;dx<=3;dx++){
    const cell={cx:base.cx+dx,cy:base.cy+dy};
    if(occ&&!boxCellLivre(auth,cell.cx,cell.cy,occ))continue;
    const score=knightBoxScore(auth,cell,occ,base);
    if(score>melhorScore){melhorScore=score;melhor=cell;}
  }
  return melhor||{cx:base.cx,cy:base.cy};
}
function adjacentMobs(auth,cell){return boxCountMobs(auth,cell.cx,cell.cy,1);}
function waveLineHits(auth,from,knight){
  if(!knight)return 0;
  const horizontal=from.cx!==knight.cx;
  const sign=horizontal?Math.sign(knight.cx-from.cx):Math.sign(knight.cy-from.cy);
  let hits=0;
  for(const m of auth.mobs||[]){
    if(!m||m.hp<=0)continue;
    const c=entityGridCell(m,auth);
    const forward=horizontal?(c.cx-from.cx)*sign:(c.cy-from.cy)*sign;
    const lateral=horizontal?Math.abs(c.cy-from.cy):Math.abs(c.cx-from.cx);
    if(forward>=1&&forward<=7&&lateral<=1)hits++;
  }
  return hits;
}
function mageBoxScore(auth,cell,knight){
  return boxCountMobs(auth,cell.cx,cell.cy,3)*10+waveLineHits(auth,cell,knight)*28-adjacentMobs(auth,cell)*80;
}
function monkFlurryHits(auth,cell,focus){
  if(!cell||!auth)return 0;
  const dx0=(focus&&focus.cx!=null?focus.cx:cell.cx)-cell.cx;
  const dy0=(focus&&focus.cy!=null?focus.cy:cell.cy)-cell.cy;
  let dir="e";
  if(Math.abs(dx0)>Math.abs(dy0))dir=dx0>=0?"e":"w";
  else if(dy0!==0)dir=dy0>0?"s":"n";
  const area=AREA_DATA&&(AREA_DATA.AREA_FLURRY_OF_BLOWS||AREA_DATA.AREA_GREATER_FLURRY_OF_BLOWS);
  const offs=area&&(area[dir]||area.n);
  if(!offs||!offs.length)return boxCountMobs(auth,cell.cx,cell.cy,1);
  const keys=new Set();
  for(const offset of offs)keys.add((cell.cx+(Number(offset&&offset[0])||0))+":"+(cell.cy+(Number(offset&&offset[1])||0)));
  let n=0;
  for(const m of auth.mobs||[]){
    if(!m||m.hp<=0)continue;
    const c=entityGridCell(m,auth);
    if(keys.has(c.cx+":"+c.cy))n++;
  }
  return n;
}
function monkBoxScore(auth,cell,focus){
  const flurry=monkFlurryHits(auth,cell,focus);
  const perto=boxCountMobs(auth,cell.cx,cell.cy,1);
  const medio=boxCountMobs(auth,cell.cx,cell.cy,2);
  return flurry*100+perto*40+medio*8-(Math.abs(cell.cx-focus.cx)+Math.abs(cell.cy-focus.cy));
}
function boxMonkSpot(auth,occ,base){
  base=base||boxCenter(auth);
  let melhor=null,melhorScore=-Infinity;
  for(let dy=-3;dy<=3;dy++)for(let dx=-3;dx<=3;dx++){
    const cell={cx:base.cx+dx,cy:base.cy+dy};
    if(occ&&!boxCellLivre(auth,cell.cx,cell.cy,occ))continue;
    const score=monkBoxScore(auth,cell,base);
    if(score>melhorScore){melhorScore=score;melhor=cell;}
  }
  return melhor||{cx:base.cx,cy:base.cy};
}
function boxTargetCell(auth,item,occ){
  const p=item&&item.p;if(!p)return null;
  const voc=String(p.voc||""),centro=boxCenter(auth),knight=boxKnightEnt(auth);
  const base=knight?entityGridCell(knight,auth):centro;
  if(/knight/.test(voc))return boxKnightSpot(auth,occ,base);
  if(/monk/.test(voc))return boxMonkSpot(auth,occ,base);
  const distancia=/paladin/.test(voc)?2:3;
  const retas=[
    {cx:base.cx+distancia,cy:base.cy},{cx:base.cx-distancia,cy:base.cy},
    {cx:base.cx,cy:base.cy+distancia},{cx:base.cx,cy:base.cy-distancia}];
  let melhor=null,scoreMelhor=-Infinity;
  for(const r of retas){
    if(!boxCellLivre(auth,r.cx,r.cy,occ))continue;
    const score=distancia===2?boxCountMobs(auth,r.cx,r.cy,6)*12-adjacentMobs(auth,r)*35:mageBoxScore(auth,r,base);
    if(score>scoreMelhor){scoreMelhor=score;melhor=r;}
  }
  return melhor||retas.find((r)=>boxCellLivre(auth,r.cx,r.cy,occ))||base;
}
function boxTargetScore(auth,item,cell,occ){
  if(!cell||!item||!item.p)return -Infinity;
  const knight=boxKnightEnt(auth),base=knight?entityGridCell(knight,auth):boxCenter(auth);
  const voc=String(item.p.voc||"");
  if(/knight/.test(voc))return knightBoxScore(auth,cell,occ,base);
  if(/monk/.test(voc))return monkBoxScore(auth,cell,base);
  if(/paladin/.test(voc))return boxCountMobs(auth,cell.cx,cell.cy,6)*12-adjacentMobs(auth,cell)*35;
  return mageBoxScore(auth,cell,base);
}
function safeTargetCell(auth,item,occ){
  const w=Number(auth.gridW)||30,h=Number(auth.gridH)||30,centro=boxCenter(auth);
  const cantos=[{cx:2,cy:2},{cx:w-3,cy:2},{cx:2,cy:h-3},{cx:w-3,cy:h-3}];
  let melhor=null,melhorN=-1,melhorDist=-1;
  for(const q of cantos){
    if(!boxCellLivre(auth,q.cx,q.cy,occ))continue;
    const n=boxCountMobs(auth,q.cx,q.cy,7);
    const dist=Math.max(Math.abs(q.cx-centro.cx),Math.abs(q.cy-centro.cy));
    if(n>melhorN||(n===melhorN&&dist>melhorDist)){melhorN=n;melhorDist=dist;melhor=q;}
  }
  if(!melhor){
    for(let r=1;r<=4;r++)for(const q of cantos)for(let dy=-r;dy<=r;dy++)for(let dx=-r;dx<=r;dx++){
      if(Math.max(Math.abs(dx),Math.abs(dy))!==r)continue;
      const cx=q.cx+dx,cy=q.cy+dy;
      if(boxCellLivre(auth,cx,cy,occ))return {cx,cy};
    }
    return {cx:2,cy:2};
  }
  return melhor;
}
function formationReservations(auth){
  if(!auth._formationReservations||typeof auth._formationReservations!=="object"||Array.isArray(auth._formationReservations))
    auth._formationReservations={};
  return auth._formationReservations;
}
function pickFormationCell(auth,item,now,targetFn){
  if(!item._boxAt||now-item._boxAt>1800){
    item._boxAt=now;
    const planning=authorityOccupancy(auth,item);
    const reserved=formationReservations(auth);
    delete reserved[String(item.id)];
    for(const cell of Object.values(reserved))if(cell)planning.add(cell.cx+":"+cell.cy);
    const candidato=targetFn(auth,item,planning);
    const scored=targetFn===boxTargetCell;
    const novo=scored?boxTargetScore(auth,item,candidato,planning):0;
    const atual=scored?boxTargetScore(auth,item,item._boxTarget,planning):-Infinity;
    if(!item._boxTarget||novo>=atual*1.20)item._boxTarget=candidato;
    if(item._boxTarget)reserved[String(item.id)]=item._boxTarget;
  }
  return item._boxTarget;
}
function authorityStepAway(auth,occ,from,awayFrom){
  const cell=entityGridCell(from,auth),other=entityGridCell(awayFrom,auth);
  const dx=Math.sign(cell.cx-other.cx)||1,dy=Math.sign(cell.cy-other.cy)||0;
  const cand=[{dx,dy,diag:!!(dx&&dy)},{dx,dy:0,diag:false},{dx:0,dy,diag:false}];
  for(const dir of cand)if((dir.dx||dir.dy)&&authorityStepFree(auth,occ,cell.cx,cell.cy,dir,from))return dir;
  return null;
}
/* Perseguição Canary dentro do tick de 1s: monstros rápidos dão mais SQMs
 * que os lentos (stagger por speed), respeitam targetDistance e não entram
 * no mesmo tile. BOX/SAFE posicionam por vocação; kiting mantém a distância. */
function advanceAuthorityMovement(auth,now,opts){
  const livingPlayers=(auth.players||[]).filter((item)=>item&&item.p&&item.p.hp>0&&!item.downUntil);
  const livingMobs=(auth.mobs||[]).filter((m)=>m&&m.hp>0);
  if(!livingPlayers.length)return;
  const occ=authorityOccupancy(auth);
  const walkToward=(ent,gx,gy,td,isPlayer)=>{
    const dt=Math.max(1,Number(auth._stepDt)||AUTH_STEP_MS);
    ent.walkAcc=Number(ent.walkAcc)||(Math.abs(Number(ent.id)||0)%180);
    ent.walkAcc+=dt;
    ent.walkStepsWindow=ent.walkStepsWindow&&typeof ent.walkStepsWindow==="object"?ent.walkStepsWindow:{at:0,n:0};
    if(now-ent.walkStepsWindow.at>=1000){ent.walkStepsWindow={at:now,n:0};}
    // Guerra: o bot anda no mesmo ritmo do char pilotado (até 5 sqm/s);
    // fora de PvP a janela de 1 sqm/s continua (stagger da hunt).
    const stepCap=auth.pvpBattle?5:1;
    let steps=0;
    while(ent.walkAcc>=80&&steps<stepCap&&ent.walkStepsWindow.n<stepCap){
      const here=entityGridCell(ent,auth),d=chebyshevCells(here,{cx:gx,cy:gy});
      let dir=null;
      if(d>td)dir=auth.pvpBattle&&isPlayer?pvpStepToward(auth,occ,ent,gx,gy):authorityStepToward(auth,occ,ent,gx,gy);
      else if(d<td)dir=auth.pvpBattle&&isPlayer?pvpStepToRange(auth,occ,ent,gx,gy,td):authorityStepAway(auth,occ,ent,{cx:gx,cy:gy});
      const nearby=d<=1,dur=authorityStepDuration(authoritySpeedPts(ent,isPlayer,now),!!(dir&&dir.diag),nearby);
      if(!dir){ent.walkAcc=Math.min(ent.walkAcc,dur);break;}
      if(ent.walkAcc<dur)break;
      authorityApplyStep(auth,ent,dir,occ);ent.walkAcc-=dur;steps++;ent.walkStepsWindow.n++;
    }
  };
  for(const item of livingPlayers){
    /* freezePlayers: fora de PvP congela todos os players (a pose do
     * cliente é a fonte do movimento). Na guerra só congela quem veio
     * marcado `self` — os demais são IA autoritativa e seguem andando. */
    if(opts&&opts.freezePlayers&&
       (!auth.pvpBattle||(opts.pvpFrozenIds&&opts.pvpFrozenIds.has(String(item.id)))))continue;
    // Manual SQM/WASD exige VIP; sem VIP a autoridade força AUTO. Em batalha
    // PvP de guild o controle manual é livre — jogadores movem o personagem.
    if(!auth.pvpBattle&&item.p&&!accountIsVip(item.p)){
      item.p.config=item.p.config||{};item.p.config.autoWalk=true;delete item.walkIntent;
    }
    // Batalha PvP: char sem cliente pilotando há 5s (offline) ou sob
    // AI_HARD (Control Manager) é IA — anda sozinho mesmo que o preset
    // salvo seja manual (autoWalk:false).
    const pvpAi=!!auth.pvpBattle&&PVP_AI.pvpAiDriven(item,Number(auth.clock)||now);
    // FASE 5: a IA mudou o modo server-side — aplica o preset de arma/munição
    // uma única vez (_aiDirty), igual ao disparo do visual.
    if(pvpAi&&item._pvpCtrl&&item._pvpCtrl._aiDirty){
      item._pvpCtrl._aiDirty=false;
      pvpEquipPreset(auth,item,item.p,Number(auth.clock)||now);
    }
    const auto=pvpAi||!(item.p&&item.p.config)||item.p.config.autoWalk!==false;
    if(!auto){
      const intent=item.walkIntent,dir=intent&&AUTH_STEP_DIRS.find((d)=>d.dx===intent.dx&&d.dy===intent.dy);
      if(dir){
        const dt=Math.max(1,Number(auth._stepDt)||AUTH_STEP_MS);
        item.walkAcc=Number(item.walkAcc)||0;item.walkAcc+=dt;
        const here=entityGridCell(item,auth);
        const dur=authorityStepDuration(authoritySpeedPts(item,true,now),!!dir.diag,false);
        if(authorityStepFree(auth,occ,here.cx,here.cy,dir,item)&&item.walkAcc>=dur){
          authorityApplyStep(auth,item,dir,occ);item.walkAcc-=dur;
        }else item.walkAcc=Math.min(item.walkAcc,dur);
      }
      continue;
    }
    const mode=huntModeOf(auth,item);
    // Formações de hunt (box/safe) não existem na guerra: o goal PvP decide.
    if(!auth.pvpBattle&&(mode==="box"||mode==="safe")){
      const alvo=pickFormationCell(auth,item,now,mode==="box"?boxTargetCell:safeTargetCell);
      if(alvo){
        const here=entityGridCell(item,auth);
        if(here.cx!==alvo.cx||here.cy!==alvo.cy)walkToward(item,alvo.cx,alvo.cy,0,true);
        else{
          // Parado no BOX: facing para o foco da formação (knight/pack),
          // para waves/flurry saírem da frente do caster — não do monstro.
          const knight=boxKnightEnt(auth);
          const focus=knight&&item!==knight?entityGridCell(knight,auth)
            :(authorityPlayerTarget(auth,item,livingMobs)||densestPackTarget(auth,item,livingMobs)||livingMobs[0]);
          if(focus){
            const fc=focus.cx!=null?focus:entityGridCell(focus,auth);
            const dx=fc.cx-here.cx,dy=fc.cy-here.cy;
            if(Math.abs(dx)>Math.abs(dy))item.dir=dx>=0?"e":"w";
            else if(dy!==0)item.dir=dy>0?"s":"n";
          }
        }
      }
      continue;
    }
    const goal=auth.pvpBattle?pvpBattleGoal(auth,item)
      :(authorityPlayerTarget(auth,item,livingMobs)||densestPackTarget(auth,item,livingMobs)
        ||livingMobs.slice().sort((a,b)=>authorityVisualDistance(item,a,auth)-authorityVisualDistance(item,b,auth))[0]);
    if(!goal)continue;
    const alcance=playerAttackRangeSQM(item.p);
    const here=entityGridCell(item,auth),to=entityGridCell(goal,auth),dist=chebyshevCells(here,to);
    // Zona de controle: anda até o centro (alcance de ataque não importa).
    if(goal.zone){if(dist>0)walkToward(item,to.cx,to.cy,0,true);continue;}
    if(auth.pvpBattle){
      // Guerra: goal.td explícito vence (anel td=0 = pisar NA célula livre;
      // `0||alcance` colapsava p/ 1 e o bot congelava 1 sqm antes do anel).
      const td=Number.isFinite(Number(goal.td))?Number(goal.td):alcance;
      if(goal.follow?dist>td:dist!==td)walkToward(item,to.cx,to.cy,td,true);
      continue;
    }
    if(mode==="kiting"&&alcance>1){
      const querido=Math.max(1,Math.min(alcance,Number(item.p.config&&item.p.config.kiteDistance)||3));
      if(dist!==querido)walkToward(item,to.cx,to.cy,querido,true);
    }else if(dist>alcance)walkToward(item,to.cx,to.cy,alcance,true);
    else{
      // Já no alcance do singleton: se há pack denso a poucos SQMs, anda
      // até a box em vez de queimar CD de SD/exori no isolado.
      const opp=packOpportunity(auth,item,livingMobs);
      if(opp.density>=2&&opp.mob&&opp.dist<=PACK_SEARCH_R){
        const packCell=entityGridCell(opp.mob,auth);
        const packDist=chebyshevCells(here,packCell);
        const hereDens=boxCountMobs(auth,here.cx,here.cy,PACK_CLUSTER_R);
        if(packDist>0&&opp.density>=hereDens+2)walkToward(item,packCell.cx,packCell.cy,Math.min(alcance,1),true);
      }
    }
  }
  for(const mob of livingMobs){
    // noMove: mobs travados no SQM (Annihilator demons) — atacam sem andar.
    if(mob.noMove)continue;
    const victim=authorityMobTarget(auth,mob);if(!victim)continue;
    // Sem rota (hasFollowPath=false) o Canary não insiste no follow — vagueia
    // / espera retarget. Evita softlock no greedy contra parede.
    if(mob._hasFollowPath===false&&!authorityMobCanAttack(auth,mob,victim))continue;
    const to=entityGridCell(victim,auth),td=authorityTargetDistance(mob,now);
    const here=entityGridCell(mob,auth),d=chebyshevCells(here,to);
    if(d>td){
      // Preferir 1º passo do A* (como stepToward do cliente) antes do greedy.
      const via=authorityFindPathStep(auth,mob,to.cx,to.cy,occ,mob);
      if(via){
        const dt=Math.max(1,Number(auth._stepDt)||AUTH_STEP_MS);
        mob.walkAcc=Number(mob.walkAcc)||(Math.abs(Number(mob.id)||0)%180);
        mob.walkAcc+=dt;
        mob.walkStepsWindow=mob.walkStepsWindow&&typeof mob.walkStepsWindow==="object"?mob.walkStepsWindow:{at:0,n:0};
        if(now-mob.walkStepsWindow.at>=1000){mob.walkStepsWindow={at:now,n:0};}
        const nearby=d<=1,dur=authorityStepDuration(authoritySpeedPts(mob,false,now),!!via.diag,nearby);
        if(mob.walkStepsWindow.n<1&&mob.walkAcc>=dur&&authorityStepFree(auth,occ,here.cx,here.cy,via)){
          authorityApplyStep(auth,mob,via,occ);mob.walkAcc-=dur;mob.walkStepsWindow.n++;
        }else mob.walkAcc=Math.min(mob.walkAcc,dur);
        continue;
      }
    }
    walkToward(mob,to.cx,to.cy,td,false);
  }
}
function challengeWallUntil(until,clock){
  const left=Number(until)||0,now=Number(clock)||0;
  if(left<=now)return 0;
  return Date.now()+(left-now);
}
function doChallengeCast(auth,item,p,now,id,s,living){
  const amp=id==="exeta-amp-res",range=Number(s.range)||7,origin=entityGridCell(item,auth),pos=playerPosition(auth,p);
  const casterId=String(item.id);
  let marcou=0;
  for(const m of living){
    if(chebyshevCells(origin,entityGridCell(m,auth))>range)continue;
    m.challengedUntil=now+10000;
    m.challengeTargetId=casterId;
    m.targetId=casterId;
    // Chivalrous Challenge força melee em todo marcado, inclusive quem já
    // luta corpo-a-corpo (no-op de distância) e quem só é ranged no MOVDATA.
    if(amp)m.forceMeleeUntil=now+10000;
    const mp=entityPosition(m,.5,.5);
    auth.events.push({t:"challenge-target",x:mp.x,y:mp.y,screen:true,amp:amp,targetId:String(m.id),whoId:casterId,ts:now});
    marcou++;
  }
  if(!marcou)return false;
  p.mp=Math.max(0,p.mp-Number(s.mana||0));
  p._spellCd=p._spellCd||{};p._spellCd[id]=now+Number(s.cd||2000);
  if(s.grupos){p._groupCd=p._groupCd||{};
    for(const g of Object.keys(s.grupos))p._groupCd[g]=now+Number(s.grupos[g]||s.cd||2000);}
  auth.events.push({t:"challenge",x:pos.x,y:pos.y,screen:true,count:marcou,spell:s.name,id:id,whoId:String(item.id),ts:now});
  auth.events.push({t:"say",text:s.words||(amp?"exeta amp res":"exeta res"),whoId:String(item.id),x:pos.x,y:pos.y,screen:true,ts:now});
  return true;
}
function tryChallenge(auth,item,p,now){
  if(!p||(p.voc!=="knight"&&p.voc!=="elite knight"))return false;
  const cfg=p.config||{},boxForca=cfg.attackMode==="box";
  const useAmp=!!cfg.exetaAmpRes||boxForca,useRes=!!cfg.exetaRes||boxForca;
  if(!useAmp&&!useRes)return false;
  const living=(auth.mobs||[]).filter((m)=>m&&m.hp>0);
  if(!living.length)return false;
  const ids=useAmp?[ "exeta-amp-res", useRes?"exeta-res":null ]:[ "exeta-res" ];
  for(const id of ids){
    if(!id)continue;
    const s=ALL_SPELLS[id];if(!s)continue;
    if(Number(s.lvl||0)>Number(p.level||1))continue;
    if(Number(s.mana||0)>Number(p.mp||0))continue;
    if((p._spellCd&&p._spellCd[id])>now)continue;
    if(s.grupos){p._groupCd=p._groupCd||{};
      let busy=false;for(const g of Object.keys(s.grupos))if((p._groupCd[g]||0)>now)busy=true;
      if(busy)continue;}
    if(doChallengeCast(auth,item,p,now,id,s,living))return true;
  }
  return false;
}
function tryCastSupport(auth,item,p,now,id){
  const s=ALL_SPELLS[id];if(!s)return null;
  if(!spellAllowedForVoc(s,p.voc))return null;
  if(Number(s.lvl||0)>Number(p.level||1))return null;
  if(Number(s.mana||0)>Number(p.mp||0))return null;
  if((p._spellCd&&p._spellCd[id])>now)return null;
  if(spellGroupBusy(p,s,now))return null;
  p.mp=Math.max(0,p.mp-Number(s.mana||0));
  addManaSpent(p,s.mana,auth);
  startSpellCooldown(p,s,now);
  const pos=playerPosition(auth,p);
  auth.events.push({t:"say",text:s.words||s.name,whoId:String(item.id),x:pos.x,y:pos.y,screen:true,ts:now});
  return s;
}
function tryHaste(auth,item,p,now){
  const cfg=p.config||{};
  if(cfg.autoHaste===false)return false;
  const id=cfg.hasteSpell;if(!id||!HASTEDATA[id]||!ALL_SPELLS[id])return false;
  if(hasteActive(p,now))return false;
  const s=tryCastSupport(auth,item,p,now,id);if(!s)return false;
  p.buffs=p.buffs||{};p.buffs[id]=now+(HASTEDATA[id].dur||30000);
  const pos=playerPosition(auth,p);
  auth.events.push({t:"buff",nome:HASTEDATA[id].nome||s.name,whoId:String(item.id),x:pos.x,y:pos.y,screen:true,ts:now});
  return true;
}
function tryBuff(auth,item,p,now){
  const id=p.config&&p.config.buff;if(!id||!BUFFS[id])return false;
  if(p.buffs&&Number(p.buffs[id])>now)return false;
  const s=tryCastSupport(auth,item,p,now,id);if(!s)return false;
  const b=BUFFS[id];p.buffs=p.buffs||{};
  if(b.grupo==="virtue"){
    for(const k of Object.keys(BUFFS))if(BUFFS[k].grupo==="virtue"&&k!==id)delete p.buffs[k];
  }
  p.buffs[id]=now+(b.dur||30000);
  const pos=playerPosition(auth,p);
  auth.events.push({t:"buff",nome:b.nome,whoId:String(item.id),x:pos.x,y:pos.y,screen:true,ts:now});
  return true;
}
function tryCureCondition(auth,item,p,now){
  if(!p.config||!p.config.autoCure)return false;
  if(!p.conditions)return false;
  for(const tipo of CURE_ORDEM){
    if(!p.conditions[tipo])continue;
    const cure=CONDITIONS[tipo]&&CONDITIONS[tipo].cure;if(!cure)continue;
    const s=tryCastSupport(auth,item,p,now,cure);if(!s)continue;
    delete p.conditions[tipo];
    const pos=playerPosition(auth,p);
    auth.events.push({t:"cured",tipo,nome:s.name,whoId:String(item.id),x:pos.x,y:pos.y,screen:true,ts:now});
    return true;
  }
  return false;
}
function tickDelayedHits(auth,now){
  const pending=auth.delayedHits||[];auth.delayedHits=[];
  for(const h of pending){
    if(h.at>now){auth.delayedHits.push(h);continue;}
    const mob=(auth.mobs||[]).find((m)=>String(m.id)===String(h.mobId));
    if(!mob||!(mob.hp>0)||mob.greedImmune||mob.qteImmune||mob.eldritchImmune)continue;
    const who=(auth.players||[]).find((x)=>String(x.id)===String(h.whoId));
    let dmg=Math.max(1,Number(h.dmg)||0);
    dmg=applyOutgoingDamage(mob,h.el||"death",dmg,now,profPiercePctFor(who&&who.p,h.el||"death"));
    if(dmg>0){
      mob.hp-=dmg;if(who&&who.p)applyOutgoingLeech(auth,who.p,dmg,mob.slug,now);
      const pos=entityPosition(mob,.5,.5);
      auth.events.push({t:"hit",dmg,el:h.el||"death",fx:h.fx||"death-echo-effect",
        x:pos.x,y:pos.y,race:mob.def&&mob.def.race||"blood",mobId:String(mob.id),targetId:String(mob.id),
        mobSlug:mob.slug,whoId:String(h.whoId||""),echo:1,screen:true,ts:now});
    }
  }
}
function monsterThinkYell(auth,mob,now){
  const v=mob&&mob.def&&mob.def.voices;
  if(!v||!Array.isArray(v.list)||!v.list.length)return;
  const intervalo=Number(v.int)||5000;
  mob.yellTicks=(Number(mob.yellTicks)||0)+Math.max(1,Number(auth._stepDt)||AUTH_STEP_MS);
  if(mob.yellTicks<intervalo)return;
  mob.yellTicks=0;
  if((Number(v.ch)||0)<Math.floor(random(auth)*100)+1)return;
  const fala=v.list[Math.floor(random(auth)*v.list.length)];
  if(!fala||!fala.t)return;
  const pos=entityPosition(mob,.5,.5);
  auth.events.push({t:"say",text:String(fala.t),whoId:String(mob.id),yell:!!fala.y,
    x:pos.x,y:pos.y,screen:true,monster:true,ts:now});
}
function tryUseRune(auth,item,p,now,id,primary,living,visualTs){
  if(!runeUsable(p,id,now)||!primary||primary.hp<=0)return false;
  // Guerra de guild: a runa respeita alcance — sem o gate ela acertava o
  // alvo do outro lado do mapa.
  if(auth&&auth.pvpBattle){
    const _from=entityGridCell(item,auth),_to=entityGridCell(primary,auth);
    if(chebyshevCells(_from,_to)>PVP_BATTLE_RUNE_RANGE||
      !pvpLosClear(auth,_from.cx,_from.cy,_to.cx,_to.cy))return false;
  }
  const rd=RUNEDATA[id];if(!rd||!consumeSupply(auth,p,id))return false;
  const cd=Number(rd.cd||rd.gcd||2000);
  p._runeCd=now+cd;p._offensiveCd=now+2000;p._lastRuneId=id;p._groupCd=p._groupCd||{};
  const group=String(rd.grupo||rd.group||"1");p._groupCd[group]=now+Number(rd.gcd||2000);p._groupCd["1"]=Math.max(p._groupCd["1"]||0,now+2000);
  const el=rd.element||"physical",fx=rd.fx||ELEMENT_FX[el]||ELEMENT_FX.physical,missile=rd.missile||ELEMENT_MISSILE[el]||"energy";
  const fake={id,area:rd.areaNome,needTarget:!!rd.needTarget};
  const areaCells=rd.areaNome?spellAreaCells(auth,fake,item,primary):[];
  let targets=areaCells.length?spellAreaTargets(auth,fake,item,primary,living):[primary];
  if(!targets.length)targets=[primary];
  const f=rd.f,level=Number(p.level)||1,ml=(Number(p.ml)||0)+gearSkillBonus(p,"mag");
  let lo=4,hi=8;
  if(f&&f.modo==="magic"){
    lo=(f.lvlMin||0)*level+(f.mlMin||0)*ml+(f.flatMin||0);
    hi=(f.lvlMax||0)*level+(f.mlMax||0)*ml+(f.flatMax||0);
  }else if(f){
    const skill=playerSkill(p);
    lo=(f.saMin||0)*skill*40+(f.lvlMin||0)*level+(f.flatMin||0);
    hi=(f.saMax||0)*skill*40+(f.lvlMax||0)*level+(f.flatMax||0);
  }
  lo=Math.max(0,lo);hi=Math.max(lo,hi);
  const source=playerPosition(auth,p);
  /* Crit/Fatal da runa: um roll por uso — em área (GFB/avalanche…) vale
   * para todos os alvos desta explosão. */
  const rolled=rollPlayerCrit(auth,p);
  const transPct=forgeTranscendenceDamagePct(p,now);
  const isCrit=!!(rolled.crit||transPct);
  const isFatal=forgeRollOnslaught(auth,p);
  if(isFatal)auth.events.push({t:"forge",nome:"onslaught",whoId:String(item&&item.id||p.id||""),ts:now});
  let runeExtra=0;
  if(rolled.crit)runeExtra+=rolled.extraPct;
  if(transPct>0)runeExtra+=transPct;
  if(isFatal)runeExtra+=FORGE_ONSLAUGHT_BONUS_PCT;
  let hitN=0;
  for(const tgt of targets){
    if(!tgt||tgt.hp<=0||tgt.greedImmune||tgt.qteImmune)continue;
    let raw=Math.max(1,roll(auth,Math.floor(lo),Math.floor(hi)));
    if(runeExtra)raw=Math.max(1,Math.floor(raw*(1+runeExtra/100)));
    const dmg=applyOutgoingDamage(tgt,el,scalePlayerDamage(p,tgt,el,raw,now),now,profPiercePctFor(p,el));
    if(dmg>0){tgt.hp-=dmg;afterPlayerHit(auth,p,tgt,dmg,now);
      const pos=entityPosition(tgt,.5,.5);
      auth.events.push({t:"hit",dmg,el,fx,projectile:tgt===primary,missile:tgt===primary?missile:null,rune:rd.nome||id,
        crit:isCrit,fatal:isFatal,
        x:pos.x,y:pos.y,race:tgt.def&&tgt.def.race||"blood",mobId:String(tgt.id),targetId:String(tgt.id),
        mobSlug:tgt.slug,whoId:String(item.id),sx:source.x,sy:source.y,ts:visualTs+hitN*20});}
    if(rd.cond)applyCondition(tgt,rd.cond.tipo||rd.cond,rd.cond.dano||Math.max(1,Math.floor(lo*.1)),rd.cond.golpes||4);
    stanceApplyDebuffs(p,tgt,now);hitN++;
  }
  if(areaCells.length>1)auth.events.push({t:"areafx",cells:areaCells,fx,spell:rd.nome||id,screen:true,ts:visualTs+20,
    whoId:String(item.id),base:entityGridCell(item,auth)});
  auth.events.push({t:"say",text:String(rd.nome||id).toLowerCase(),icon:id,whoId:String(item.id),x:source.x,y:source.y,screen:true,ts:visualTs+40});
  return true;
}
function step(auth,now,opts){if(auth.ended)return;
  const dt=Math.max(1,Number(opts&&opts.dt)||AUTH_STEP_MS);
  auth._stepDt=dt;
  auth.stats=auth.stats||{};auth.stats.time=(Number(auth.stats.time)||0)+dt;
  auth.events=auth.events||[];
  // Timestamp base do step: o cliente espaça floaters deste intervalo, não
  // de um segundo inteiro acumulado.
  const stepTs=Number(now)||Date.now();
  if(auth.greed){if(!auth.greed.immune&&now>=auth.greed.vulnerableUntil){auth.greed.immune=true;auth.greed.vulnerableUntil=0;}
    if(auth.greed.immune)fillGreed(auth);}
  // Spawn adiado antes das mecânicas — Hatred/Spite/Malice precisam do boss em mobs.
  arenaBossSpawnTick(auth,now);
  ensureBossArenaMob(auth,now);
  tickHatred(auth,now);tickScarlett(auth,now);tickSpite(auth,now);tickMalice(auth,now);tickMega(auth,now);fillPrimalAdds(auth);tickAdventurerGroup(auth,now);tickEldritch(auth,now);tickIceHorror(auth,now);tickGravedigger(auth,now);tickBoneOverlord(auth,now);tickCourtWarlock(auth,now);tickRootkraken(auth,now);
  tickEchoRaid(auth,now);
  syncBossImmunityFlags(auth);
  soulwarTaintTick(auth,dt,now);
  tickDelayedHits(auth,now);
  // Stamina é da CONTA: pool único por accountId em auth.accountStamina.
  // Party multi-char da mesma conta drena UMA vez por tick; os demais
  // membros só espelham o pool. Carimbo avança junto — o tempo de caça não
  // é creditado depois como "ocioso" no load/save seguinte.
  const staminaPools=auth.accountStamina&&typeof auth.accountStamina==="object"
    ?auth.accountStamina:(auth.accountStamina={});
  for(const item of auth.players){
    const p=item.p;
    const key=String(item.accountId||(p&&p.accountId)||("char:"+item.id));
    let pool=staminaPools[key];
    if(!pool){
      pool=staminaPools[key]={v:Number.isFinite(Number(p&&p.stamina))
        ?Math.max(0,Math.min(FULL_STAMINA,Number(p.stamina))):FULL_STAMINA,at:now};
    }
    if(now>pool.at){pool.v=Math.max(0,pool.v-(now-pool.at)/1000);pool.at=now;}
    p.stamina=pool.v;p.staminaAt=now;
    /* Bônus de EXP da recompensa semanal (terça/sexta): o relógio só corre
     * em HUNT — boss, quest, pvp, treino e templo não consomem o bônus. */
    if(auth.kind==="hunt"&&p&&p.expBoost&&Number(p.expBoost.leftMs)>0)
      p.expBoost.leftMs=Math.max(0,Number(p.expBoost.leftMs)-dt);
    if(item.downUntil&&now>=item.downUntil){
      if(item.permadead||authIsBossFight(auth)){
        item.permadead=true;p.hp=0;
        item.downUntil=now+365*86400000;
      }else{
        const max=maxStats(p);p.hp=max.hp;p.mp=max.mp;item.downUntil=0;p.conditions={};
        // Batalha PvP: revive dentro da própria safezone, não no local da morte.
        if(auth.pvpBattle)pvpBattleRespawn(auth,item,now);
      }
    }
    if(p.hp>0&&!item.downUntil)usePotion(auth,p);
    tickPlayerConditions(auth,p,item);
  }
  // Stamina zerada em QUALQUER membro: a PT é enviada para a ala de treino
  // (terminal "stamina" — o cliente transfere a sala de treino).
  if((auth.players||[]).some((item)=>item&&item.p&&Math.max(0,Number(item.p.stamina)||0)<=0)){
    auth.ended=true;auth.terminalReason="stamina";return;}
  for(const mob of auth.mobs||[])tickEntityConditions(auth,mob,"mob");
  healPlayers(auth,now);
  for(const item of auth.players){
    if(item.p.hp<=0||item.downUntil)continue;
    tryCureCondition(auth,item,item.p,now);
    tryHaste(auth,item,item.p,now);
    tryBuff(auth,item,item.p,now);
    tryChallenge(auth,item,item.p,now);
    tickAccessoryCharges(auth,item.p,dt,now);
    tryAccessoryHelper(auth,item.p,now);
    tryAuthAutoSell(auth,item,now);
  }
  /* ---------- ATAQUE DOS PLAYERS ---------- */
  for(const item of auth.players){
    if(item.p.hp<=0||item.downUntil)continue;
    const living=combatLivingFor(auth,item);
    if(!living.length)continue;
    // RP dual-weapon: a regra do Helper (crossbow N / bow M alvos) decide a
    // arma "na mão" para todo o step — o jogador nunca alterna manualmente.
    paladinAutoWeaponAuth(item.p,living);
    item.attackAcc+=dt;
    const p=item.p,interval=playerAttackInterval(p,now);
    let hitIdx=0; // index do hit dentro do step (para espaçar floaters)
    const comboOn=Array.isArray(p.config&&p.config.combo)&&p.config.combo.some((slot)=>slot&&slot.id);
    // Combo da barra na ordem, respeitando CD/mana reais — não a spell de maior DPS.
    while(item.attackAcc>=interval){
      const primaryTarget=authorityPlayerTarget(auth,item,living);
      if(!primaryTarget||primaryTarget.hp<=0)break;
      const visualTs=swingVisualTs(stepTs,dt,item.attackAcc,interval,hitIdx);
      item.attackAcc-=interval;
      forgeNoteCombatAction(auth,item,p,now,{offensive:true});
      let acted=false;
      // Guerra de guild: mago sempre prioriza Sudden Death no alvo — burst
      // antes das magias do combo/fallback. tryUseRune já valida carga,
      // vocação indireta (nível/ml), CDs e o alcance PvP (<=10 sqm).
      // Painel PvP por char muda a prioridade: sorcerer UE → runas de área
      // primeiro; druida PARALYZE → trava o alvo chamado antes da SD; druida
      // HEAL → SD normal (a cura em aliados corre no tick de friend-heal).
      let _pvpForced=null;
      if(auth.pvpBattle&&!pvpAttackOffEff(auth,item)){
        const bv=CanaryVocation.baseVocName(p.voc);
        const ctrlMode=String((item._pvpCtrl&&item._pvpCtrl.mode)||"");
        if(bv==="sorcerer"){
          acted=(ctrlMode==="ue"&&pvpTryUeRunes(auth,item,p,now,primaryTarget,living,visualTs))||
            tryUseRune(auth,item,p,now,"sudden-death-rune",primaryTarget,living,visualTs);
        }else if(bv==="druid"){
          if(ctrlMode==="paralyze"&&pvpTryParalyze(auth,item,p,now,living,visualTs))acted=true;
          else acted=tryUseRune(auth,item,p,now,"sudden-death-rune",primaryTarget,living,visualTs);
        }else if(bv==="paladin"){
          if(ctrlMode==="xbow")_pvpForced=pvpPrioritySpell(p,PVP_PRIO_XBOW,now);
          else if(ctrlMode==="bow"&&(living||[]).length>1)
            _pvpForced=pvpPrioritySpell(p,PVP_PRIO_BOW,now);
          // Gate de alcance do RP: spells forçados respeitam o cap de 10sqm
          // (antes o _pvpForced ignorava o spellInRange e cruzava o mapa).
          // E muro/parede bloqueia o projétil do exori con/gran con.
          if(_pvpForced&&primaryTarget){
            const _f=entityGridCell(item,auth),_t=entityGridCell(primaryTarget,auth);
            if(chebyshevCells(_f,_t)>PVP_BATTLE_RP_RANGE||
              !pvpLosClear(auth,_f.cx,_f.cy,_t.cx,_t.cy))_pvpForced=null;
          }
        }
      }
      const s=_pvpForced||((acted||pvpAttackOffEff(auth,item))?null:nextComboSpell(auth,item,p,now,primaryTarget,living));
      if(s&&s.rune){
        acted=tryUseRune(auth,item,p,now,s.id,primaryTarget,living,visualTs);
      }else if(s){
            const areaName=spellAreaName(s);
            // Waves/beams/flurry: virar para o alvo antes da matriz (sprite).
            if(areaName&&spellAreaFromCaster(areaName,s))faceTowardCell(item,primaryTarget,auth);
            const areaCells=areaName?spellAreaCells(auth,s,item,primaryTarget):[];
            const md=MONKSPELLDATA[s.id];
            const echoFrac=Number(s.echo)||Number(md&&md.echo)||0;
            const targets=(areaName||Number(s.chain)>1||(md&&md.chain)||(md&&md.area))?spellAreaTargets(auth,s,item,primaryTarget,living):[primaryTarget];
            // Self/caster AoE (mas san, UE, waves…): zero vivo na matriz = não gasta mana/CD.
            const metaCast=SPELL_TARGET[String(s.id||"")]||{};
            const fromCasterAoE=!!(areaName&&(metaCast.self||spellAreaFromCaster(areaName,s)));
            if(fromCasterAoE&&(!targets||!targets.length)){
              // deixa cair em runa Helper / basic attack
            }else{
            const originalEl=s.element||"physical";
            let el=monkSpellElement(p,s,originalEl);el=stanceConvert(p,el);
            const kind=monkSpellKind(s.id);let monkMult=1;
            if(kind==="spender")monkMult=harmonyBonus(p);
            const stOut=stanceTotals(p);
            const elPct=stOut.elemPct[el]||0;
            /* Crit/Fatal: UM roll por cast/swing. Em AoE (wave, caldera,
             * exori gran, chain…), se proc, o bônus e o FX valem para
             * TODOS os alvos desta conjuração — não re-rola por monstro. */
            const stanceExtra=stanceCritExtra(auth,p,el);
            const rolled=rollPlayerCrit(auth,p,s.id);
            const transPct=forgeTranscendenceDamagePct(p,now);
            let extraPct=stanceExtra,isCrit=!!(transPct||stanceExtra||rolled.crit);
            if(rolled.crit)extraPct+=rolled.extraPct;
            if(transPct>0)extraPct+=transPct;
            const isFatal=forgeRollOnslaught(auth,p);
            if(isFatal){extraPct+=FORGE_ONSLAUGHT_BONUS_PCT;
              auth.events.push({t:"forge",nome:"onslaught",whoId:String(item&&item.id||p.id||""),ts:now});}
            const source=playerPosition(auth,p),visual=spellVisual(s);
            let fx=visual.fx||ELEMENT_FX[el]||ELEMENT_FX.physical;
            fx=stanceDamageFx(p,s,originalEl,el,fx);fx=monkFx(p,fx);fx=knightSpellFx(s,fx);
            const converted=el!==originalEl;
            const magical=!s.f||s.f.modo==="magic",
              missile=converted? (magical?(ELEMENT_MISSILE[el]||"energy"):null)
                :(visual.missile||(magical?(ELEMENT_MISSILE[el]||"energy"):null)),
              projectile=!!missile&&spellReach(s)>1,castVisualTs=visualTs;
            // Magia com MATRIZ DE AREA nunca encadeia: a area manda nos
            // alvos e no visual (exori/exori gran batem na box sem corrente).
            const ehChain=!areaName&&(Number(s.chain)>1||!!(md&&md.chain));
            const chainFx=(md&&md.chainFx)||s.chainFx||null;
            const knightAreaShare=!!(areaName&&KNIGHT_EXORI.has(s.id));
            let sharedKnightDmg=null;
            for(let ti=0;ti<targets.length;ti++){
              const tgt=targets[ti];
              if(tgt.greedImmune||tgt.qteImmune){
                if(!auth._immuneFx||now-auth._immuneFx>500){
                  auth._immuneFx=now;const blocked=entityPosition(tgt,.5,.5);
                  auth.events.push({t:"block",x:blocked.x,y:blocked.y,screen:true,
                    greedImmune:!!tgt.greedImmune,qteImmune:!!tgt.qteImmune,ts:visualTs});
                }
                continue;
              }
              let dmg;
              if(knightAreaShare&&sharedKnightDmg!=null)dmg=sharedKnightDmg;
              else{
                dmg=boostSpellDamage(p,s,Math.max(1,Math.floor(rollSpell(auth,p,s)*monkMult)));
                if(stOut.dmgDealt!==1)dmg=Math.max(1,Math.floor(dmg*stOut.dmgDealt));
                if(elPct)dmg=Math.max(1,Math.floor(dmg*(1+elPct/100)));
                if(extraPct)dmg=Math.floor(dmg*(1+extraPct/100));
                if(knightAreaShare)sharedKnightDmg=dmg;
              }
              let finalDmg=dmg;
              const armaEl=spellWeaponElement(p,s);
              const target=entityPosition(tgt,.5,.5);
              const hop=ehChain&&ti>0,prev=hop?targets[ti-1]:item,prevPos=entityPosition(prev,source.x,source.y);
              const fireProj=!!missile&&(hop||projectile);
              const hitBase={x:target.x,y:target.y,race:tgt.def&&tgt.def.race||"blood",crit:isCrit,fatal:isFatal,
                mobId:String(tgt.id),targetId:String(tgt.id),mobSlug:tgt.slug,whoId:String(item.id),
                sx:hop?prevPos.x:source.x,sy:hop?prevPos.y:source.y,spell:s.name,spellId:s.id,ts:visualTs,
                exori:KNIGHT_EXORI.has(s.id)?1:0,chain:hop?1:0,fromId:hop?String(prev.id):undefined,screen:true};
              if(armaEl&&!elementalBond(p)){
                const parts=splitDualParts(finalDmg,armaEl.propFisica);
                const fisFinal=knightAreaShare?parts.fis:applyOutgoingDamage(tgt,el,scalePlayerDamage(p,tgt,el,parts.fis,now),now,profPiercePctFor(p,el));
                const eleFinal=knightAreaShare?parts.ele:applyOutgoingDamage(tgt,armaEl.el,scalePlayerDamage(p,tgt,armaEl.el,parts.ele,now),now,profPiercePctFor(p,armaEl.el));
                const dealt=fisFinal+eleFinal;tgt.hp-=dealt;afterPlayerHit(auth,p,tgt,dealt,now);
                auth.events.push(Object.assign({t:"hit",dmg:fisFinal,el,fx,projectile:fireProj,missile:fireProj?missile:null},hitBase));
                if(eleFinal>0)auth.events.push(Object.assign({t:"hit",dmg:eleFinal,el:armaEl.el,fx:ELEMENT_FX[armaEl.el]||fx,dual:1,projectile:false,missile:null},hitBase,{crit:false,fatal:false}));
                if(echoFrac&&dealt>0){auth.delayedHits=auth.delayedHits||[];auth.delayedHits.push({at:now+1000,mobId:tgt.id,dmg:Math.max(1,Math.floor(dealt*echoFrac)),el,fx,whoId:item.id});}
              }else{
                if(!knightAreaShare)finalDmg=applyOutgoingDamage(tgt,el,scalePlayerDamage(p,tgt,el,finalDmg,now),now,profPiercePctFor(p,el));
                if(finalDmg>0){tgt.hp-=finalDmg;afterPlayerHit(auth,p,tgt,finalDmg,now);
                  if(echoFrac){auth.delayedHits=auth.delayedHits||[];auth.delayedHits.push({at:now+1000,mobId:tgt.id,dmg:Math.max(1,Math.floor(finalDmg*echoFrac)),el,fx,whoId:item.id});}}
                auth.events.push(Object.assign({t:"hit",dmg:finalDmg,el,fx,projectile:fireProj,missile:fireProj?missile:null},hitBase));
              }
              if(s.cond)applyCondition(tgt,s.cond.tipo||s.cond,s.cond.dano||Math.max(1,Math.floor(finalDmg*.1)),s.cond.golpes||4);
              stanceApplyDebuffs(p,tgt,now);
              if(s.weakNext)tgt.weakNextUntil=now+10000;
              hitIdx++;
            }
            if(kind==="spender")gastaHarmony(p);else if(kind==="builder")ganhaHarmony(p);
            if(areaName){
              const areaVis=spellAreaAnchor(auth,s,item,primaryTarget,areaCells);
              if(areaVis.cells.length)auth.events.push({t:"areafx",cells:areaVis.cells,fx,spell:s.name,spellId:s.id,
                screen:true,ts:castVisualTs+20,whoId:String(item.id),anchor:areaVis.fromCaster?"caster":"target",
                base:areaVis.base,targetId:String(primaryTarget.id)});
              else{const target=entityPosition(primaryTarget,.5,.5);
                auth.events.push({t:"burst",x:target.x,y:target.y,targetId:String(primaryTarget.id),
                  fx,spell:s.name,spellId:s.id,screen:true,ts:visualTs+20,whoId:String(item.id)});}
            }
            if(ehChain&&targets.length){
              const links=targets.map((t)=>{const pos=entityPosition(t,.5,.5);
                const cell=entityGridCell(t,auth);
                return {x:pos.x,y:pos.y,id:String(t.id),cx:cell.cx,cy:cell.cy};});
              const primaryPos=entityPosition(primaryTarget,.5,.5);
              const pathFx=chainFx||"white-energy-spark";
              const path=spellChainVisualPath(auth,item,targets);
              auth.events.push({t:"chain",n:targets.length,x:primaryPos.x,y:primaryPos.y,links,
                path,fx:fx,impactFx:fx,chainFx:pathFx,
                spell:s.name,spellId:s.id,screen:true,
                ts:castVisualTs+15,whoId:String(item.id)});
              // FX nos SQMs vazios do caminho (Canary CONST_ME), stagger por hop.
              const byHop=new Map();
              for(const cell of path){
                const hop=Number(cell.hop)||0;
                if(!byHop.has(hop))byHop.set(hop,[]);
                byHop.get(hop).push({cx:cell.cx,cy:cell.cy});
              }
              for(const [hop,cells] of byHop){
                if(!cells.length)continue;
                auth.events.push({t:"areafx",cells,fx:pathFx,screen:true,chainPath:1,
                  spell:s.name,spellId:s.id,whoId:String(item.id),
                  ts:castVisualTs+25+hop*45});
              }
            }
            auth.events.push({t:"say",text:s.words||String(s.name||"").toLowerCase(),whoId:String(item.id),
              x:source.x,y:source.y,screen:true,ts:visualTs+40});
            if(s.mana){
              let _mc=Number(s.mana||0);const _wh=p.wheel?wheelApplySpellBoost(p,s.id):null;
              if(_wh&&_wh.manaPct)_mc=Math.max(0,Math.round(_mc*(1-_wh.manaPct/100)));
              if(_wh&&_wh.manaFlat)_mc=Math.max(0,_mc-_wh.manaFlat);
              p.mp=Math.max(0,p.mp-_mc);addManaSpent(p,_mc,auth);
            }
            if(!p._spellCd)p._spellCd={};
            const _whCd=p.wheel?wheelApplySpellBoost(p,s.id):null;
            p._spellCd[s.id]=(now||Date.now())+Math.max(1000,(s.cd||2000)-((_whCd&&_whCd.cooldownMs)||0));
            p._lastSpellAt=now||Date.now();
            p._offensiveCd=(now||Date.now())+2000;
            if(s.grupos){p._groupCd=p._groupCd||{};
              for(const g of Object.keys(s.grupos))p._groupCd[g]=(now||Date.now())+Number(s.grupos[g]||s.cd||2000);}
            acted=true;
            }
      }
      // Runas só se o Helper apontar (shooterRune ou slot de combo — o combo
      // já saiu acima). Sem “melhor runa da bag” automática.
      if(!acted&&!comboOn&&(p.config||{}).useRunes){
        const autoRune=(p.config&&p.config.shooterType==="rune"&&p.config.shooterRune)||null;
        if(autoRune)acted=tryUseRune(auth,item,p,now,autoRune,primaryTarget,living,visualTs);
      }

      // ATAQUE BÁSICO: independente do group CD de magia/runa (Tibia auto-attack).
      // Na guerra a arma NÃO para quando sai spell/runa — melee (knight/monk)
      // e distance (RP) ficam ativos no alvo, como no Tibia real.
      if(!acted||auth.pvpBattle){
        // ALCANCE DO MELEE: ataque básico corpo-a-corpo (range 1) NÃO pode
        // acertar de longe — o personagem anda até o alvo antes de bater.
        // Sem este gate o knight derrubava mobs do outro lado da sala.
        const fromGate=entityGridCell(item,auth),toGate=entityGridCell(primaryTarget,auth);
        const sqmGate=Math.max(Math.abs(fromGate.cx-toGate.cx),Math.abs(fromGate.cy-toGate.cy));
        if(sqmGate>pvpAttackRangeSQM(auth,item)){hitIdx++;continue;}
        // Missiles (bolt/arrow/wand): magic wall e parede bloqueiam a linha de tiro.
        if(auth.pvpBattle&&sqmGate>1&&
          !pvpLosClear(auth,fromGate.cx,fromGate.cy,toGate.cx,toGate.cy)){hitIdx++;continue;}
        if(primaryTarget.greedImmune||primaryTarget.qteImmune){
          if(!auth._immuneFx||now-auth._immuneFx>500){
            auth._immuneFx=now;const blocked=entityPosition(primaryTarget,.5,.5);
            auth.events.push({t:"block",x:blocked.x,y:blocked.y,screen:true,
              greedImmune:!!primaryTarget.greedImmune,qteImmune:!!primaryTarget.qteImmune,ts:visualTs});
          }
          hitIdx++;continue;
        }
        const ammoShot=consumeDistanceAmmo(auth,p);
        if(!ammoShot.ok){
          const missPos=entityPosition(primaryTarget,.5,.5);
          auth.events.push({t:"miss",x:missPos.x,y:missPos.y,reason:"ammo",whoId:String(item.id),screen:true,fx:"poff",ts:visualTs});
          hitIdx++;continue;
        }
        const stOut=stanceTotals(p);
        let dmg=playerDamage(auth,p,primaryTarget);
        if(stOut.dmgDealt!==1)dmg=Math.max(1,Math.floor(dmg*stOut.dmgDealt));
        if(p.voc==="monk"&&attackSkillName(p)==="fist")dmg+=mantraAtaqueBonus(p);
        const profile=playerWeaponProfile(p);
        const from=entityGridCell(item,auth),to=entityGridCell(primaryTarget,auth);
        const sqm=Math.max(Math.abs(from.cx-to.cx),Math.abs(from.cy-to.cy));
        const ammoIt=ammoShot.ammo;
        const perfect=weaponPerfectShot(p,sqm,profile);
        let landed=true;
        if(ammoShot.ranged&&!perfect&&!distanceHitChance(auth,p,ammoIt,sqm,ITEMS[p.equip&&p.equip.weapon&&p.equip.weapon.item]))landed=false;
        const rolled=rollPlayerCrit(auth,p);
        const transPct=forgeTranscendenceDamagePct(p,now);
        const isCrit=!!(rolled.crit||transPct);
        const isFatal=forgeRollOnslaught(auth,p);
        if(isFatal)auth.events.push({t:"forge",nome:"onslaught",whoId:String(item&&item.id||p.id||""),ts:now});
        let finalDmg=dmg;
        let hitExtraPct=0;
        if(rolled.crit)hitExtraPct+=rolled.extraPct;
        if(transPct>0)hitExtraPct+=transPct;
        if(isFatal)hitExtraPct+=FORGE_ONSLAUGHT_BONUS_PCT;
        if(hitExtraPct)finalDmg=Math.floor(finalDmg*(1+hitExtraPct/100));
        /* Weapon Proficiency (perk tipo 25): skill% como dano flat no
         * auto-attack — somado depois de rolagem e multiplicadores, como o
         * combat.cpp. sk "magic" usa p.ml + bonus de equipamento. */
        if(PROF_FN&&typeof PROF_FN.proficiencyTotals==="function"){
          const prt=PROF_FN.proficiencyTotals(p);
          for(const sk in prt.skillPctAuto){
            const lvl=(sk==="magic")
              ?((Number(p.ml)||0)+gearSkillBonus(p,"mag"))
              :stanceSkill(p,sk);
            if(lvl>0)finalDmg+=Math.ceil(lvl*prt.skillPctAuto[sk]);
          }
        }
        const imbConv=(!profile.elemento2&&profile.element==="physical")?imbElementalConvert(p):null;
        const convEl=profile.elemento2||(imbConv&&imbConv.el)||null;
        const convProp=profile.elemento2?profile.propFisica:(imbConv?imbConv.propFisica:1);
        const source=playerPosition(auth,p),target=entityPosition(primaryTarget,.5,.5);
        const el=profile.element||"physical";
        const hitBase={x:target.x,y:target.y,race:primaryTarget.def&&primaryTarget.def.race||"blood",
          crit:isCrit,fatal:isFatal,mobId:String(primaryTarget.id),targetId:String(primaryTarget.id),
          mobSlug:primaryTarget.slug,whoId:String(item.id),sx:source.x,sy:source.y,ts:visualTs};
        const areaMobs=ammoIt&&ammoIt.areaMatrix?ammoMatrixTargets(auth,ammoIt.areaMatrix,primaryTarget,living):[];
        if(!landed&&!areaMobs.length){
          auth.events.push({t:"miss",x:target.x,y:target.y,whoId:String(item.id),screen:true,fx:"poff",ts:visualTs});
        }else{
          const strike=(tgt,splash)=>{
            if(!tgt||tgt.hp<=0||tgt.greedImmune||tgt.qteImmune)return;
            let raw=splash?Math.max(1,Math.floor(finalDmg)):finalDmg;
            /* Armor do monstro no auto-attack: roll 45-95% capado em 62% do
             * dano (mesma formula do cliente — estat era morta no engine).
             * Armor Penetration (perk t:30) ignora X% da armor alvo. */
            const mobArmor=Number(tgt.armor)||Number(tgt.def&&tgt.def.armor)||0;
            if(mobArmor>0&&profile.type!=="magic"&&el!=="agony"){
              const effArmor=mobArmor*(1-profArmorPenFrac(p));
              const red=Math.min(raw*0.62,effArmor*(0.45+random(auth)*0.5));
              raw=Math.max(1,Math.floor(raw-red));
            }
            const tpos=entityPosition(tgt,.5,.5);
            const base=Object.assign({},hitBase,{x:tpos.x,y:tpos.y,mobId:String(tgt.id),targetId:String(tgt.id),mobSlug:tgt.slug});
            if(convEl&&!profile.bond){
              const parts=splitDualParts(raw,convProp);
              const fisFinal=applyOutgoingDamage(tgt,"physical",scalePlayerDamage(p,tgt,"physical",parts.fis,now),now,profPiercePctFor(p,"physical"));
              const eleFinal=applyOutgoingDamage(tgt,convEl,scalePlayerDamage(p,tgt,convEl,parts.ele,now),now,profPiercePctFor(p,convEl));
              const dealt=fisFinal+eleFinal;tgt.hp-=dealt;afterPlayerHit(auth,p,tgt,dealt,now);
              if(fisFinal>0)auth.events.push(Object.assign({t:"hit",dmg:fisFinal,el:"physical",fx:physicalHitFx(tgt.def&&tgt.def.race),
                projectile:!!profile.projectile&&!splash,missile:splash?null:(profile.missile||null)},base));
              if(eleFinal>0)auth.events.push(Object.assign({t:"hit",dmg:eleFinal,el:convEl,fx:ELEMENT_FX[convEl]||ELEMENT_FX.physical,
                dual:1,projectile:false,missile:null},base,{crit:false,fatal:false}));
            }else{
              raw=applyOutgoingDamage(tgt,el,scalePlayerDamage(p,tgt,el,raw,now),now,profPiercePctFor(p,el));
              if(raw>0){tgt.hp-=raw;afterPlayerHit(auth,p,tgt,raw,now);
                auth.events.push(Object.assign({t:"hit",dmg:raw,el,fx:basicHitFx(p,profile,tgt,el,ammoIt),
                  projectile:!!profile.projectile&&!splash,missile:splash?null:(profile.missile||null)},base));}
            }
            stanceApplyDebuffs(p,tgt,now);
            if(!splash&&ammoIt&&ammoIt.poison)applyCondition(tgt,"poison",ammoIt.poison.dmg||ammoIt.poison,ammoIt.poison.turns||5);
          };
          if(landed){
            strike(primaryTarget,false);
            if(perfect>0&&primaryTarget.hp>0){
              primaryTarget.hp-=perfect;afterPlayerHit(auth,p,primaryTarget,perfect,now);
              const tpos=entityPosition(primaryTarget,.5,.5);
              auth.events.push(Object.assign({t:"hit",dmg:perfect,el:"physical",fx:physicalHitFx(primaryTarget.def&&primaryTarget.def.race),
                perfect:1,projectile:false},hitBase,{x:tpos.x,y:tpos.y}));
            }
          }
          else auth.events.push({t:"miss",x:target.x,y:target.y,whoId:String(item.id),screen:true,fx:"poff",ts:visualTs});
          for(const extra of areaMobs)if(extra!==primaryTarget||!landed)strike(extra,extra!==primaryTarget);
          if(ammoIt&&ammoIt.areaMatrix){
            const cells=ammoMatrixCells(auth,ammoIt.areaMatrix,primaryTarget);
            if(cells.length)auth.events.push({t:"areafx",cells,fx:ammoIt.areaFx||"explosion-area",el,screen:true,ts:visualTs+20});
          }
        }
        progressAttack(p,auth);
      }
      hitIdx++;
    }
  }

  /* ---------- MORTE DE MONSTROS ---------- */
  const survivors=[],dead=[];
  for(const mob of auth.mobs||[]){
    if(mob.hp>0){survivors.push(mob);continue;}
    // Grand Master Oberon: 4 mortes. Cada morte invoca 4 falcons (10% mini
    // boss); com mais de 1 vida revive com HP cheio; a última morre de vez.
    if(mob.boss&&(mob.slug==="grand-master-oberon"||String(mob.id)==="grand-master-oberon")&&
       auth.oberon){
      oberonSpawnHelpersAuth(auth,now);
      if(Number(auth.oberon.lives)>1){
        auth.oberon.lives--;
        mob.hp=Number(mob.maxHp)||60000;
        survivors.push(mob);
        continue;
      }
    }
    const leader=auth.players[0];
    if(leader&&leader.p&&soulwarTaintPreventMonsterDeath(auth,mob,leader.p))survivors.push(mob);
    else dead.push(mob);
  }
  auth.mobs=survivors;
  for(const mob of dead){
    if(auth.greed&&auth.greed.immune&&mob.slug==="greedbeast"){
      auth.greed.greedbeastKills++;if(auth.greed.greedbeastKills>=5){auth.greed.immune=false;auth.greed.greedbeastKills=0;auth.greed.vulnerableUntil=now+40000;}}
    if(auth.hatred&&mob.hatredSummon){
      const counters=auth.hatred.counters||(auth.hatred.counters={});
      if(mob.slug==="hateful-soul"){for(const key of Object.keys(counters))counters[key]=0;}
      else{for(const key of Object.keys(counters))counters[key]=Math.max(0,(Number(counters[key])||0)-1);}
    }
    if(auth.spite&&mob.spiteTrash){
      auth.spite.pendingRespawns=auth.spite.pendingRespawns||[];
      auth.spite.pendingRespawns.push({at:now+SPITE_TRASH_RESPAWN_MS});
      if(mob.slug==="weeping-soul"){
        const boss=(auth.mobs||[]).find((m)=>m.boss&&m.hp>0);
        if(boss&&Math.floor(random(auth)*100)+1<=SPITE_HEAL_CHANCE){
          const heal=Math.floor(boss.maxHp*(SPITE_HEAL_PCT/100));
          boss.hp=Math.min(boss.maxHp,boss.hp+heal);
          auth.events.push({t:"effect",x:Number(boss.x)||.5,y:Number(boss.y)||.5,screen:true,fx:"magic-blue",ts:stepTs+700});
        }
      }
    }
    if(auth.malice&&mob.maliceTrash){
      auth.malice.pendingRespawns=auth.malice.pendingRespawns||[];
      auth.malice.pendingRespawns.push({at:now+MALICE_TRASH_RESPAWN_MS});
    }
    /* The Unwelcome: a Brother Worm divide a vida do boss — a morte dela
     * derruba o boss imune (o próximo split de survivors/dead encerra com
     * loot/crédito do boss). Wormlings explodem ao morrer (earth, raio 2). */
    if(mob.unwelcomeLinked){
      const uBoss=(auth.mobs||[]).find((m)=>m&&m.boss&&m.hp>0);
      if(uBoss)uBoss.hp=0;
      if(auth.unwelcome)auth.unwelcome.brotherDone=true;
    }
    if(mob.unwelcomeWormling)unwelcomeWormlingExplode(auth,mob,stepTs,now);
    /* The Inquisition (instância global compartilhada): exp/loot só para a
     * "party" da conta engajada no mob — sem escopo o abate de um jogador
     * dividiria exp e mandaria o loot para quem nunca encostou nele. */
    const rewardPlayers=auth.inquisition?inqRewardScope(auth,mob):auth.players;
    const leader=rewardPlayers[0]||auth.players[0];
    const lootDrops=reward(auth,mob,rewardPlayers,stepTs),deadPos=entityPosition(mob,.5,.5);
    auth.events.push({t:"kill",mob:mob.slug,mobId:String(mob.id),targetId:String(mob.id),name:mob.def?mob.def.name:mob.slug,
      exp:Number(auth._lastKillExp)||0,gained:Number(auth._lastKillExp)||0,shares:auth._lastKillShares||[],
      loot:lootDrops,x:deadPos.x,y:deadPos.y,
      screen:true,boss:!!mob.boss,influenced:!!mob.influenced,fiendish:!!mob.fiendish,
      ts:stepTs+800});
    // Echo Raid: roll do portal (1–4★) + recompensa do warden.
    echoOnKillAuth(auth,mob,stepTs);
    if(mob.boss){
      const isHuntMiniBoss=auth.kind==="hunt";
      // Inquisition é instância persistente compartilhada: o Ushuriel caindo
      // NÃO encerra a sala — corpo vira teleporte por 120s e ele resurge.
      if(auth.inquisition){
        inqOnBossDeath(auth,mob,stepTs,now);
      } else if(!isHuntMiniBoss){
        // Boss de arena (kind=boss) encerra a luta; mini boss de HUNT não —
        // a caçada continua, só o loot vai para o Reward Chest.
        auth.ended=true;auth.terminalReason="boss-defeated";auth.bossDefeated=true;authMarkBossEngaged(auth,true);
      }
      if(leader){
        const bossKey=auth.bossId||mob.slug;
        leader.p.bosses[bossKey]=leader.p.bosses[bossKey]||{};
        leader.p.bosses[bossKey].kills=(Number(leader.p.bosses[bossKey].kills)||0)+1;
      }
      if(!isHuntMiniBoss&&!authIsWorldBoss(auth))for(const item of rewardPlayers){
        soulwarGrantBossTaint(item.p,auth.bossId||mob.slug,now);
        bossKillGrant(item.p,auth.bossId||mob.slug);
      }
    }
  }

  bloodrottenTick(auth,now);
  unwelcomeTick(auth,now);
  brainheadTick(auth,now);
  inquisitionTick(auth,now);
  /* ---------- ATAQUE DOS MONSTROS (melee + skills) ---------- */
  for(const mob of auth.mobs){
    if(mob.def?.noAttack)continue;
    mob.attackAcc+=dt;
    // Skills rolam no intervalo próprio do .lua (acumulador por skill em
    // runMobSkills), desacopladas do tick do melee — ver comentário lá.
    const skillVictim=authorityMobTarget(auth,mob);
    if(skillVictim)runMobSkills(auth,mob,skillVictim,now,stepTs,0,dt);
    let mobHitIdx=0;
    const mobInterval=Math.max(500,Number(mob.attackSpeed)||2000);
    while(mob.attackAcc>=mobInterval){
      const mobVisualTs=swingVisualTs(stepTs,dt,mob.attackAcc,mobInterval,mobHitIdx);
      mob.attackAcc-=mobInterval;
      const victim=authorityMobTarget(auth,mob);
      if(!victim)break;

      // 2) Melee extraído do name="melee" do .lua. Sem melee real o import
      // copia max(skills) em damage — naga/makara NÃO devem bater isso extra.
      if(mobHasExtractedMelee(mob.def)&&Number(mob.damage||0)>0&&victim.p.hp>0){
        const dist=authorityVisualDistance(mob,victim,auth);
        if(dist<=mobMeleeRangeSQM(mob)){
        const dodge=stanceTotals(victim.p).dodgeRanged;
        const from=entityGridCell(mob,auth),to=entityGridCell(victim,auth);
        const rangedSqm=Math.max(Math.abs(from.cx-to.cx),Math.abs(from.cy-to.cy));
        if(dodge&&rangedSqm>1&&random(auth)<dodge){
          const missPos=entityPosition(victim,.13,.6);
          auth.events.push({t:"miss",x:missPos.x,y:missPos.y,targetId:String(victim.id),dodge:true,screen:true,fx:"poff",ts:mobVisualTs});
        }else{
        let damage=mobDamage(auth,mob,victim.p);
        if(mob.critAll)damage=Math.round(damage*1.3);
        const target=entityPosition(victim,.13,.6),source=entityPosition(mob,.5,.5);
        const el=mob.def&&mob.def.element||"physical";
        const ranged=(Number(mob.def&&mob.def.targetDistance)||1)>1;
        const evBefore=auth.events.length;
        damage=absorbIncomingDamage(auth,victim,victim.p,damage,now,target,el,mob);
        if(damage<=0){
          // dodge/dazzle ja emitiu miss; mitigacao total → block (nao taken 0).
          const alreadyMiss=auth.events.slice(evBefore).some((ev)=>ev&&ev.t==="miss");
          if(!alreadyMiss){
            auth.events.push({t:"block",x:target.x,y:target.y,targetId:String(victim.id),
              sx:source.x,sy:source.y,sourceId:String(mob.id),fx:"block-hit",
              projectile:ranged,missile:ranged?(ELEMENT_MISSILE[el]||"small-stone"):null,
              screen:true,ts:mobVisualTs});
          }
        }else{
        victim.p._lastHitBy=(mob.def&&mob.def.name)||mob.slug||null;
        victim.p.hp-=damage;
        auth.events.push({t:"taken",dmg:damage,x:target.x,y:target.y,targetId:String(victim.id),
          sx:source.x,sy:source.y,sourceId:String(mob.id),el,fx:ELEMENT_FX[el]||ELEMENT_FX.physical,
          projectile:ranged,missile:ranged?(ELEMENT_MISSILE[el]||"small-stone"):null,
          screen:true,ts:mobVisualTs});
        applyMonsterMeleeCondition(auth,victim,victim.p,mob);
        if(victim.p.hp<=0){authMarkPlayerDeath(auth,victim,now);
          auth.events.push({t:"death",x:target.x,y:target.y,targetId:String(victim.id),
            permadead:!!victim.permadead,screen:true,ts:mobVisualTs});
        }
        }
        }
        }
      }
      mobHitIdx++;
    }
  }

  // Cooldown do boss: "engajou" quando o boss levou dano (funis player→mob
  // que não passam por afterPlayerHit — DoT, reflect, áreas — entram aqui).
  // Boss batendo na PT entra via absorbIncomingDamage(mob.boss).
  if(auth.kind==="boss"&&!auth._bossFightEngaged){
    const bm=(auth.mobs||[]).find((m)=>m&&m.boss);
    if(bm&&Number(bm.maxHp)>0&&Number(bm.hp)<Number(bm.maxHp))authMarkBossEngaged(auth);
  }
  // Batalha PvP não usa fullWipe — respawn contínuo até o fim do timer.
  // Inquisition também não: char morto é EXPULSO pelo inquisitionTick e a
  // sala global nunca encerra por wipe.
  if(!auth.pvpBattle&&!auth.inquisition&&auth.players.every((x)=>x.p.hp<=0||x.downUntil))fullWipe(auth);
  if(auth.pvpBattle)pvpBattleTick(auth,now,opts&&opts.dt);
  if(auth.ended&&auth.bloodrotten)bloodrottenTick(auth,now);
  if(!auth.ended)for(const mob of auth.mobs||[])if(mob.hp>0)monsterThinkYell(auth,mob,now);
  if(!auth.ended)advanceAuthorityMovement(auth,now,{freezePlayers:!!(opts&&opts.freezeVisual),pvpFrozenIds:opts&&opts.pvpFrozenIds});
  // Wave clear: agenda AUTH_WAVE_CLEAR_RESPAWN_MS (4s) até o monstro nascer.
  // Em T-2s (AUTH_WAVE_TELEPORT_LEAD_MS) enfileira pendingSpawns / blink.
  // Também separa kill e makeMob×pack em respostas distintas e evita o custo
  // no step do último kill (catchup incluso).
  // Inquisition: os mobs nascem por slot/área no inquisitionTick — o
  // sistema de waves de hunt não se aplica.
  if(!auth.ended&&auth.kind==="hunt"&&!auth.inquisition){
    const empty=!auth.mobs.length&&!(auth.pendingSpawns&&auth.pendingSpawns.length);
    if(empty){
      if(dead.length){
        // Norcferatus Fortress respawna em 8s (hunt.respawnMs); as demais
        // hunts seguem o 4s padrão.
        const hdef=authHuntDef(auth);
        auth._nextWaveAt=stepTs+(Math.max(0,Number(hdef&&hdef.respawnMs)||0)||AUTH_WAVE_CLEAR_RESPAWN_MS);
      }
      else if(auth._nextWaveAt){
        if(stepTs>=auth._nextWaveAt-AUTH_WAVE_TELEPORT_LEAD_MS){
          auth._nextWaveAt=0;spawnHuntWave(auth,stepTs);
        }
      }else spawnHuntWave(auth,stepTs);
    }else auth._nextWaveAt=0;
  }
  // Annihilator: mecânica dedicada substitui o sistema genérico de waves.
  if(!auth.ended&&auth.questId==="annihilator")annihilatorTick(auth,stepTs);
  // Quest wave logic: ondas controladas pelo questWaves descriptor
  else if(!auth.ended&&auth.kind==="quest"&&auth.questWaves){
    const qw=auth.questWaves;
    const empty=!auth.mobs.length&&!(auth.pendingSpawns&&auth.pendingSpawns.length);
    // Countdown antes da primeira wave
    if(qw.countdownUntil&&stepTs<qw.countdownUntil){/* esperando countdown */}
    else if(empty&&qw.current<qw.total&&!qw.bossSpawned){
      if(dead.length&&!qw._nextQWaveAt)qw._nextQWaveAt=stepTs+AUTH_WAVE_CLEAR_RESPAWN_MS;
      else if(qw._nextQWaveAt){
        if(stepTs>=qw._nextQWaveAt-AUTH_WAVE_TELEPORT_LEAD_MS){
          qw._nextQWaveAt=0;qw.current++;
          spawnQuestWave(auth,stepTs,qw);
        }
      }else{
        qw.current++;
        spawnQuestWave(auth,stepTs,qw);
      }
    }else if(empty&&qw.current>=qw.total&&!qw.bossSpawned){
      // Quest sem boss (waves fixas, ex.: Hat of The Mad): a última wave
      // limpa já completa a quest — não há estágio de boss.
      if(!qw.bossSlug){auth.ended=true;auth.terminalReason="quest-completed";}
      // Spawn do boss após última wave
      else if(!qw._bossSpawnAt)qw._bossSpawnAt=stepTs+AUTH_WAVE_CLEAR_RESPAWN_MS;
      else if(stepTs>=qw._bossSpawnAt-AUTH_WAVE_TELEPORT_LEAD_MS){
        qw.bossSpawned=true;qw._bossSpawnAt=0;
        spawnQuestBoss(auth,stepTs,qw);
      }
    }else if(empty&&qw.bossSpawned){
      // Boss derrotado — quest completa
      auth.ended=true;auth.terminalReason="quest-completed";
    }else{
      qw._nextQWaveAt=0;qw._bossSpawnAt=0;
    }
    // Kick em morte: jogadores mortos numa quest são removidos
    if(auth.questWaves&&auth.questWaves.kickOnDeath){
      for(const pl of auth.players){
        if(pl.p.hp<=0&&!pl._questKicked){
          pl._questKicked=true;
          auth.events=auth.events||[];
          auth.events.push({t:"quest-kick",charId:pl.id,reason:"death",ts:stepTs});
        }
      }
    }
  }
  if(!auth.ended)tickAuthSpawnQueue(auth,stepTs);
}
/* Containers DA CONTA (bag/lootPouch) chegam como CÓPIAS por personagem na
 * hidratação. Em instância toda mutação precisa valer para a conta: o loot
 * cai na pouch do líder, mas o personagem visto pode ser outro membro da
 * mesma conta — cópias separadas deixavam a pouch dos demais congelada e o
 * merge terminal podia ressuscitar itens vendidos. Unifica a REFERÊNCIA do
 * objeto entre os membros da mesma conta: qualquer mutação (loot, supplies,
 * autosell, destroy) aparece em todas as cópias na hora. */
function shareInstanceContainers(auth){
  const canon={};
  for(const entry of (auth&&auth.players)||[]){
    if(!entry||!entry.p)continue;
    const acc=Number(entry.accountId||(entry.p&&entry.p.accountId)||0);
    if(!acc)continue;
    const first=canon[acc]||(canon[acc]=entry);
    if(entry===first)continue;
    for(const key of ["bag","lootPouch","supplyStash","depot","rewardChest","rewardChestBundles"]){
      const a=first.p[key],b=entry.p[key];
      if(Array.isArray(a)||Array.isArray(b)){
        if(a===undefined&&Array.isArray(b)){first.p[key]=b;continue;}
        if(a!==undefined){
          /* Arrays (depot/bundles): une pelo id/valor antes de unificar —
           * mesmo critério do merge terminal para snapshots divergentes. */
          if(Array.isArray(b)&&b!==a){
            const seen=new Set(a.map((x)=>String(x&&(x.id||x.bundleId)||x)));
            for(const x of b){const k=String(x&&(x.id||x.bundleId)||x);if(!seen.has(k)){a.push(x);seen.add(k);}}
          }
          entry.p[key]=a;
        }
        continue;
      }
      if(a!==undefined){
        /* Snapshots legados podem ter slugs só numa cópia: une pelo máximo
         * (mesmo resultado do merge terminal) ANTES de unificar a ref. */
        if(b&&b!==a)for(const slug of Object.keys(b)){
          const n=Math.max(0,Math.floor(Number(b[slug])||0));
          if(n>(Number(a[slug])||0))a[slug]=n;
        }
        entry.p[key]=a;
      }
      else if(b!==undefined)first.p[key]=b;
    }
  }
}
function initializeAuthority(descriptor,instanceId,now){
  const combat=descriptor.state||{},incoming=Array.isArray(combat.mobs)?combat.mobs:[];
  const bloodBoss=descriptor.kind==="boss"&&BLOODROTTEN_DATA.bosses.includes(descriptor.bossId);
  const active=bloodBoss?[Object.assign({},incoming.find((m)=>m?.slug===descriptor.bossId)||combat.arenaBossSpawn?.pending,
    {slug:descriptor.bossId,boss:true})]:incoming;
  // HARD hunts come in with teleport-blink entries in pendingSpawns. Keep
  // them pending so the Canary 3×/1s preview runs before combat starts.
  const pendingIn=!bloodBoss&&Array.isArray(combat.pendingSpawns)?combat.pendingSpawns.filter((sp)=>sp&&sp.mob):[];
  const seen=new Set(),visual=active.filter((mob)=>{
    const key=String(mob&&mob.id||mob&&mob.slug||"");if(!key||seen.has(key))return false;seen.add(key);return true;});
  const oldPlayers=Array.isArray(combat.players)?combat.players:[];
  const players=(descriptor.members||[]).map((m)=>{const id=String(m.id),old=oldPlayers.find((ent)=>String(ent&&ent.id)===id)||{};
    const item={id,p:canonicalPlayer(m),attackAcc:0,downUntil:0,accountId:m.accountId||(m.p&&m.p.accountId)};
    item.p.accountId=item.accountId;item.p.vipUntil=Math.max(0,Number(item.p.vipUntil)||0);
    // Batalha PvP: time/friendly-fire key sobrevivem à reidratação.
    if(m.pvpTeam!==undefined||m.team!==undefined)item.pvpTeam=Number(m.pvpTeam!==undefined?m.pvpTeam:m.team);
    if(m.partyKey!==undefined&&m.partyKey!==null)item.partyKey=String(m.partyKey);
    if(old.pvpTeam!==undefined)item.pvpTeam=Number(old.pvpTeam);
    if(old.partyKey!==undefined&&old.partyKey!==null)item.partyKey=String(old.partyKey);
    for(const key of ["cx","cy","x","y","sx","sy"])if(old[key]!==undefined)item[key]=old[key];return item;});
  const auth={v:2,rngState:seedFor(instanceId),nextMobId:1,clock:Number(now)||Date.now(),carryMs:0,kind:descriptor.kind,
    huntId:descriptor.huntId||null,bossId:descriptor.bossId||null,instanceMode:descriptor.instanceMode||"non-pvp",
    worldBoss:!!(descriptor.worldBoss||combat.worldBoss||/^world-boss-wz[123]$/.test(String(descriptor.bossId||""))),
    pvpBattle:combat.pvpBattle?clone(combat.pvpBattle):null,
    /* Bakragore's Burden (Rotten Blood world boss): soma das taints
     * contribuídas no lobby — o tick escala summons e HP do boss. */
    bakragoreBurden:Math.max(0,Math.floor(Number(combat.bakragoreBurden)||0)),
    rewardBundleId:combat.rewardBundleId?String(combat.rewardBundleId):null,
    pvp:!!(descriptor.instanceMode==="pvp"),
    wallets:{},
    expMul:descriptor.instanceMode==="pvp"?1.25:1,
    lootMul:descriptor.instanceMode==="pvp"?1.25:1,
    skillMul:descriptor.instanceMode==="pvp"?1.25:1,
    huntMode:(players[0]&&players[0].p&&players[0].p.config&&players[0].p.config.attackMode)||"",players,mobs:[],spawnPool:[],spawnPoints:[],
    pendingSpawns:[],
    influencedChance:Math.max(0,Number(combat.influencedChance)||
      (INFLUENCED_BASE_CHANCE+(descriptor.instanceMode==="pvp"?INFLUENCED_PVP_BONUS:0))),
    fiendishChance:Math.max(0,Number(combat.fiendishChance)||
      (FIENDISH_BASE_CHANCE+(descriptor.instanceMode==="pvp"?FIENDISH_PVP_BONUS:0))),
    gridW:Number(combat.gridW)||30,gridH:Number(combat.gridH)||30,
    blockedCells:combat.blockedCells||null,
    /* The Inquisition: instância global persistente — salas isoladas por
     * teleporte, respawn por área em slots de 45s, bosses sem encerrar. */
    inquisition:!!combat.inquisition,
    inqAreas:sanitizeInqAreas(combat.spawnAreas,
      Number(combat.gridW)||30,Number(combat.gridH)||30),
    inqTeleports:sanitizeInqTeleports(combat.teleports,
      Number(combat.gridW)||30,Number(combat.gridH)||30),
    inqThrones:sanitizeInqThrones(combat.throneEntries,
      Number(combat.gridW)||30,Number(combat.gridH)||30),
    inqUshuriel:sanitizeInqUshuriel(combat.ushuriel,
      Number(combat.gridW)||30,Number(combat.gridH)||30),
    inqExpelled:(Array.isArray(combat.expelled)?combat.expelled:[]).slice(-64).map((e)=>({
      id:String(e&&e.id||""),at:Number(e&&e.at)||0,accountId:Number(e&&e.accountId)||0,
      saved:!!(e&&e.saved),p:e&&e.p?clonePlayerState(e.p):null})),
    fixedSpawnCells:sanitizeFixedSpawnCells(combat.fixedSpawnCells,
      Number(combat.gridW)||30,Number(combat.gridH)||30),
    // Conta só ids não-"fixed-": os pontos fixos são EXTRAS ao pack —
    // hidratar a 1ª onda com fixed-0..4 inflaria o pack (8+5 viraria 13
    // regulares + 5 fixos no keepPack).
    pack:Math.max(1,
      visual.filter((m)=>!String(m&&m.id||"").startsWith("fixed-")).length||
      pendingIn.filter((sp)=>!String(sp&&sp.mob&&sp.mob.id||"").startsWith("fixed-")).length||
      Number((HUNTS[descriptor.huntId]||{}).pack)||3),
    wave:visual.length||pendingIn.length?1:0,
    stats:{startedAt:Number(now)||Date.now(),time:0,kills:0,exp:0,rawExp:0,rawHp:0,gold:0,loot:{},monsters:{},
      supplyUsed:{},supplyCost:0,supplyBought:{},deaths:0,blessCost:0,
      deathTrack:{startedAt:Number(now)||Date.now(),byPlayer:{}}},wipes:0,ended:false,terminalReason:null,lastDamageSource:"monster",wallets:{}};
  shareAccountGoldWallets(auth);
  sharePartyCapacity(auth);
  shareInstanceContainers(auth);
  captureAuthHuntDef(auth,combat.hunt);
  for(const item of auth.players||[])if(item.p)delete item.p._autoHuntSupplyFailure;
  for(const old of visual){const slug=String(old.slug||""),m=makeMob(auth,slug,!!old.boss,String(old.id||""),old);if(m){
      for(const key of ["cx","cy","x","y","sx","sy"])if(old[key]!==undefined)m[key]=old[key];
      if(old.cx!==undefined&&old.cy!==undefined&&!auth.spawnPoints.some((p)=>p.cx===old.cx&&p.cy===old.cy))
        auth.spawnPoints.push({cx:Number(old.cx),cy:Number(old.cy),x:Number(old.x),y:Number(old.y),sx:Number(old.sx),sy:Number(old.sy)});
      const cell=claimSpawnCell(auth,m.cx,m.cy),gw=Number(auth.gridW)||30,gh=Number(auth.gridH)||30;
      m.cx=cell.cx;m.cy=cell.cy;m.x=(m.cx+.5)/gw;m.y=(m.cy+.5)/gh;m.sx=m.x;m.sy=m.y;
      auth.mobs.push(m);if(!m.boss&&!auth.spawnPool.includes(slug))auth.spawnPool.push(slug);}}
  const gw=Number(auth.gridW)||30,gh=Number(auth.gridH)||30;
  for(const sp of pendingIn){
    const old=sp.mob,slug=String(old&&old.slug||"");
    if(!monsterDef(slug))continue;
    if(!auth.spawnPool.includes(slug))auth.spawnPool.push(slug);
    const mob=makeMob(auth,slug,!!old.boss,String(old.id||""),old);
    if(!mob)continue;
    if(Number.isFinite(Number(sp.cx)))mob.cx=Number(sp.cx);
    if(Number.isFinite(Number(sp.cy)))mob.cy=Number(sp.cy);
    mob.x=(mob.cx+.5)/gw;mob.y=(mob.cy+.5)/gh;mob.sx=mob.x;mob.sy=mob.y;
    if(!auth.spawnPoints.some((p)=>p.cx===mob.cx&&p.cy===mob.cy))
      auth.spawnPoints.push({cx:mob.cx,cy:mob.cy,x:mob.x,y:mob.y,sx:mob.x,sy:mob.y});
    auth.pendingSpawns.push({
      mob,cx:mob.cx,cy:mob.cy,
      startedAt:Number(sp.startedAt)||Number(now)||auth.clock,
      blink:Number(sp.blink)||0,done:false
    });
  }
  if(!auth.spawnPool.length){const hunt=authHuntDef(auth);for(const slug of (hunt&&hunt.monsters)||[])if(monsterDef(slug))auth.spawnPool.push(slug);}
  if(descriptor.kind==="boss"){
    let boss=auth.mobs.find((m)=>m.boss);
    // Cliente pode ter adiado o boss (arenaBossSpawn.pending) antes do PUT.
    const pend=combat.arenaBossSpawn&&combat.arenaBossSpawn.pending;
    if(!boss&&pend){
      boss=makeMob(auth,String(pend.slug||descriptor.bossId||""),true,String(pend.id||"boss"),pend);
      if(boss){
        for(const key of ["cx","cy","x","y","sx","sy"])if(pend[key]!==undefined)boss[key]=pend[key];
        auth.mobs.unshift(boss);
      }
    }
    if(!boss){
      // NUNCA marque um add como boss (o antigo mobs[0] pegava um wormling:
      // o kill dele encerrava a arena como "boss-defeated"). Casa por slug.
      const want=String((combat.boss&&(combat.boss.sprite||combat.boss.baseMonster))||auth.bossId||"");
      boss=auth.mobs.find((m)=>m&&String(m.slug||"")===want)||null;
    }
    if(boss)boss.boss=true;
    if(!auth.bossSlug)
      auth.bossSlug=String((combat.boss&&(combat.boss.sprite||combat.boss.baseMonster))||
        (boss&&boss.slug)||auth.bossId||"");
    // The Unwelcome (Feast of Souls): imune a TODO dano (resist 100 em
    // todos os elementos) — oficialmente só cai pela vida compartilhada
    // com a Brother Worm (auth.unwelcome / unwelcomeTick).
    if(boss&&String(auth.bossId||"")==="the-unwelcome"){
      boss.def=Object.assign({},boss.def,{
        resist:{physical:100,energy:100,earth:100,fire:100,ice:100,holy:100,death:100,
          lifedrain:100,manadrain:100,drown:100},
      });
    }
    // lastFight NÃO é carimbado aqui: o cooldown do boss só conta quando a
    // luta engaja (authMarkBossEngaged). Carimbar no create queimava a
    // tentativa em instância quebrada/orphan que nunca chegou ao combate.
    if(auth.bossId==="goshnar-s-megalomania"){
      auth.mega={bossSpawnAt:auth.clock+MEGA_BOSS_SPAWN_MS,bossSpawned:false,pendingBoss:null,
        phase:"waiting",immune:true,personal:{},pendingIntents:[]};
      // Cliente (megaBossInit) tira o boss de mobs e guarda em mega.pendingBoss
      // antes do PUT. Sem recuperar daqui a autoridade ficava sem mob e, aos
      // 15s, marcava bossSpawned sem nascer ninguém.
      if(!boss){
        const pend=(combat.mega&&combat.mega.pendingBoss)||
          (combat.arenaBossSpawn&&combat.arenaBossSpawn.pending)||null;
        if(pend){
          boss=makeMob(auth,String(pend.slug||MEGA_FORM.green||descriptor.bossId||""),true,
            String(pend.id||"boss"),pend);
          if(boss){
            for(const key of ["cx","cy","x","y","sx","sy"])if(pend[key]!==undefined)boss[key]=pend[key];
            auth.mobs.unshift(boss);
          }
        }
      }
      if(!boss){
        boss=makeMob(auth,MEGA_FORM.green,true,"mega-boss");
        if(boss){
          const point=(auth.spawnPoints&&auth.spawnPoints[0])||null;
          if(point){
            boss.cx=Number(point.cx);boss.cy=Number(point.cy);
            boss.x=(boss.cx+.5)/gw;boss.y=(boss.cy+.5)/gh;boss.sx=boss.x;boss.sy=boss.y;
          }
          auth.mobs.unshift(boss);
        }
      }
      if(boss){
        boss.boss=true;
        boss.allowBlockedSpawn=true;boss.fixedSpawnCx=boss.cx;boss.fixedSpawnCy=boss.cy;
        boss.maxHp=boss.maxHp||boss.hp||620000;
        boss.megaPendingSpawn=true;boss.qteImmune=true;boss.megaImmune=true;
        auth.mega.pendingBoss=boss;
        auth.mega._pendingSeed={
          id:String(boss.id||"mega-boss"),slug:String(boss.slug||MEGA_FORM.green),
          cx:boss.cx,cy:boss.cy,x:boss.x,y:boss.y,sx:boss.sx,sy:boss.sy,
          hp:boss.hp,maxHp:boss.maxHp
        };
        auth.mobs=(auth.mobs||[]).filter((m)=>m!==boss);
      }
      megaEnsurePersonalSchedulers(auth,auth.clock+MEGA_BOSS_SPAWN_MS);
    }else if(boss&&!(combat.arenaBossSpawn&&combat.arenaBossSpawn.spawned)){
      // Só atraso relativo ao auth.clock. Nunca copie `at` absoluto do cliente
      // (Date.now): relógio desalinhado deixava o boss pending para sempre.
      const delay=bossArenaSpawnDelayMs(auth.bossId);
      let remain=delay;
      if(combat.arenaBossSpawn&&Number(combat.arenaBossSpawn.startedAt)>0&&
         Number(combat.arenaBossSpawn.at)>Number(combat.arenaBossSpawn.startedAt)){
        const waited=Math.max(0,auth.clock-Number(combat.arenaBossSpawn.startedAt));
        const total=Math.max(0,Number(combat.arenaBossSpawn.at)-Number(combat.arenaBossSpawn.startedAt));
        remain=Math.max(0,Math.min(delay,total-waited));
      }
      arenaBossDeferSpawn(auth,boss,remain);
      // Mecânicas (Hatred/Spite/Malice/Greed/Scarlett) ligam em arenaBossSpawnTick.
    }else if(boss){
      // Já spawnado (resume / spawned=true): liga mecânicas agora.
      arenaBossBindMechanics(auth,auth.clock);
    }else{
      // Checkpoint sem boss e sem pendência (visual vazio/corrompido):
      // fabrica e agenda — a sala nunca fica sem o alvo da luta.
      const slug=String(auth.bossSlug||auth.bossId||"");
      const created=slug&&makeMob(auth,slug,true,"boss-"+String(auth.bossId||"boss"));
      if(created){
        const sp=auth.spawnPoints&&auth.spawnPoints[0];
        created.cx=sp?Number(sp.cx):Math.floor(gw/2);
        created.cy=sp?Number(sp.cy):Math.floor(gh/2);
        created.x=(created.cx+.5)/gw;created.y=(created.cy+.5)/gh;
        created.sx=created.x;created.sy=created.y;
        created.allowBlockedSpawn=true;
        created.fixedSpawnCx=created.cx;created.fixedSpawnCy=created.cy;
        applyFabricatedBossFixes(auth,created);
        arenaBossDeferSpawn(auth,created,bossArenaSpawnDelayMs(auth.bossId));
      }
    }
    syncBossImmunityFlags(auth);}
  // Quest initialization: preserve questWaves from descriptor
  if(descriptor.kind==="quest"){
    auth.questId=String(descriptor.questId||combat.questId||"");
    if(auth.questId==="annihilator"&&!auth.annihilator)annihilatorInit(auth);
  }
  if(descriptor.kind==="quest"&&combat.questWaves){
    auth.questWaves=Object.assign({},combat.questWaves);
    // Populate spawn pool from quest wave monsters
    for(const slug of auth.questWaves.monsterPool||[]){
      if(monsterDef(slug)&&!auth.spawnPool.includes(slug))auth.spawnPool.push(slug);
    }
    // Waves de composição fixa: os slugs explícitos também entram no pool
    // (bestiário/charm/procs usam spawnPool como catálogo da instância).
    if(Array.isArray(auth.questWaves.waves))
      for(const list of auth.questWaves.waves)for(const slug of list||[]){
        if(monsterDef(slug)&&!auth.spawnPool.includes(slug))auth.spawnPool.push(slug);
      }
    if(auth.questWaves.bossSlug&&monsterDef(auth.questWaves.bossSlug)&&!auth.spawnPool.includes(auth.questWaves.bossSlug))
      auth.spawnPool.push(auth.questWaves.bossSlug);
  }
  ensureSpawnIds(auth);
  tickAuthSpawnQueue(auth,Number(now)||auth.clock);
  // World Boss: a cópia de combate não pode espelhar o reward chest do shared.
  // O merge terminal SOMA o chest inteiro da cópia. Se ela entrasse com o
  // espelho, loot antigo (e os 3 tokens) dobraria a cada kill. Drops desta
  // luta, inclusive os tokens, são o único delta.
  if(auth.worldBoss){
    for(const item of auth.players||[]){
      if(!item||!item.p)continue;
      item.p.rewardChest={};
      item.p.rewardChestBundles=[];
    }
  }
  // Gnomprona: menor hazard efetivo dos membros define o nível da instância.
  auth.hazardLevel=authHazardLevel(auth);
  descriptor.authority=auth;return materializeAuthority(descriptor);
}
function materializeAuthority(descriptor){const auth=descriptor.authority;if(!auth)return descriptor;
  // Checkpoints trazem state.hunt fresco do cliente: reidrata a def de
  // hunts OTBM em instâncias criadas antes do auth.hunt* existir.
  captureAuthHuntDef(auth,descriptor.state&&descriptor.state.hunt);
  // Backfill: instâncias criadas antes do deploy do fixedSpawnCells ganham
  // os pontos fixos no primeiro checkpoint que trouxer state.fixedSpawnCells.
  if(!Array.isArray(auth.fixedSpawnCells)&&descriptor.state&&descriptor.state.fixedSpawnCells)
    auth.fixedSpawnCells=sanitizeFixedSpawnCells(descriptor.state.fixedSpawnCells,
      auth.gridW,auth.gridH);
  /* Guerra (~40 chars × ~47KB de p): clonar p a cada 200ms custava ~100ms
   * por tick. members[].p só precisa estar razoavelmente fresco para o
   * resume/roster — refresh a cada 5s de auth.clock; hp/mp seguem por tick
   * no topo. Em hunts normais o clone continua a cada materialização. */
  const pvp=!!auth.pvpBattle;
  const oldMembers=pvp&&Array.isArray(descriptor.members)?descriptor.members:null;
  const refreshMembersP=!pvp||(auth.clock-(Number(descriptor._pvpMembersAt)||0)>=5000);
  if(pvp&&refreshMembersP)descriptor._pvpMembersAt=auth.clock;
  descriptor.members=auth.players.map((item)=>{
    const prev=oldMembers?oldMembers.find((x)=>String(x.id)===String(item.id)):null;
    const m=(prev&&prev.p&&!refreshMembersP)?prev.p:clonePlayerState(item.p);
    return {id:item.id,p:m,hp:item.p.hp,mp:item.p.mp};});
  descriptor.activeCharacterId=descriptor.activeCharacterId||auth.players[0]&&auth.players[0].id;
  descriptor.state=descriptor.state||{};
  if(auth.questWaves)descriptor.state.questWaves=Object.assign({},auth.questWaves,{spawnCells:(auth.questWaves.spawnCells||[]).map((cell)=>({x:cell.x,y:cell.y}))});
  const oldPlayers=Array.isArray(descriptor.state.players)?descriptor.state.players:[];
  /* Idem para state.players[].p (render): refresh a cada 1s — hp/mp e a
   * posição já saem por tick; outfit/conditions atrasam no máximo 1s. */
  const refreshPlayersP=!pvp||(auth.clock-(Number(descriptor.state._pvpPAt)||0)>=1000);
  if(pvp&&refreshPlayersP)descriptor.state._pvpPAt=auth.clock;
  descriptor.state.players=auth.players.map((item)=>{const prev=oldPlayers.find((x)=>String(x.id)===item.id)||{id:item.id};
    return stripStaleVisualStep(Object.assign({},
    prev,entityVisual(item),
    {id:item.id,p:(pvp&&!refreshPlayersP&&prev.p)?Object.assign({},prev.p,{hp:item.p.hp,mp:item.p.mp}):clonePlayerState(item.p),hp:item.p.hp,mp:item.p.mp,
      pvpTeam:item.pvpTeam!==undefined?item.pvpTeam:item.team,
      partyKey:item.partyKey!==undefined?item.partyKey:null,
      reviveAt:item.permadead?0:(item.downUntil||0),
      permadead:!!item.permadead,
      downedAt:item.downedAt||0,
      deathPos:item.deathPos||((item.p.hp<=0||item.downUntil||item.permadead)
        ?{x:item.x,y:item.y,dir:item.dir||"e"}:null)}));});
  const oldMobs=Array.isArray(descriptor.state.mobs)?descriptor.state.mobs:[];
  descriptor.state.mobs=auth.mobs.map((m)=>{
    const prev=oldMobs.find((x)=>String(x.id)===String(m.id));
    // Slot reciclado com outra espécie não herda sprite/passo da anterior.
    const inherit=prev&&String(prev.slug||"")===String(m.slug||"")?prev:{};
    return stripStaleVisualStep(Object.assign({},inherit,entityVisual(m),
    {id:m.id,slug:m.slug,boss:m.boss,targetId:m.targetId||null,
      challengeTargetId:m.challengeTargetId||null,
      challengedUntil:challengeWallUntil(m.challengedUntil,auth.clock),
      forceMeleeUntil:challengeWallUntil(m.forceMeleeUntil,auth.clock),
      sapStrUntil:challengeWallUntil(m.sapStrUntil,auth.clock),
      exposeUntil:challengeWallUntil(m.exposeUntil,auth.clock),
      influenced:!!m.influenced,fiendish:!!m.fiendish,
      sinisterStacks:Number(m.sinisterStacks)||0,greedImmune:!!(auth.greed&&auth.greed.immune&&m.boss),
      qteImmune:!!((auth.scarlett&&auth.scarlett.immune&&m.boss)||(auth.mega&&auth.mega.immune&&m.boss)||
        (auth.oberon&&auth.oberon.lives>1&&m.boss)),hatredSummon:!!m.hatredSummon,
      spiteTrash:!!m.spiteTrash,spiteDamageTakenMul:Number(m.spiteDamageTakenMul)||1,
      spiteDefenseStacks:Number(m.spiteDefenseStacks)||0,
      maliceTrash:!!m.maliceTrash,megaAspect:!!m.megaAspect,
      megaImmune:!!(auth.mega&&auth.mega.immune&&m.boss),
      echoWarden:!!m.echoWarden,echoMinion:!!m.echoMinion,
      hp:m.hp,maxHp:m.maxHp,atkCd:Math.max(0,m.attackSpeed-m.attackAcc),
      // def compacto: só campos necessários para o cliente renderizar.
      // O def completo (loot, skills, voices) é pesado e já existe no
      // cliente via GAMEDATA.monsters. Enviar tudo a cada tick trava o
      // browser (50KB+ por snapshot com 6 mobs).
      def:{name:m.def?m.def.name:m.slug,race:m.def&&m.def.race||"blood",
           element:m.def&&m.def.element||"physical",looktype:m.def&&m.def.looktype||null}}));
  });
  // TARGET CALL global: id do monstro designado por clique (box vermelha).
  descriptor.state.mobTarget=auth.manualTarget?String(auth.manualTarget):null;
  if(auth.greed)descriptor.state.greed={immune:auth.greed.immune,greedbeastKills:auth.greed.greedbeastKills,
    vulnerableUntil:auth.greed.vulnerableUntil,nextSpawnAt:auth.clock+1500,lastBlockFx:0};
  else descriptor.state.greed=null;
  // Placar/informações da batalha de guild para o scoreboard do cliente.
  descriptor.state.pvpBattle=auth.pvpBattle?{
    battleId:auth.pvpBattle.battleId,mapId:auth.pvpBattle.mapId,
    mode:auth.pvpBattle.mode,pz:!!auth.pvpBattle.pz,
    fragTarget:Number(auth.pvpBattle.fragTarget)||0,
    scores:Object.assign({},auth.pvpBattle.scores||{}),
    endsAt:Number(auth.pvpBattle.endsAt)||0,
    overtime:Number(auth.pvpBattle.overtime)||0,
    safezones:auth.pvpBattle.safezones?JSON.parse(JSON.stringify(auth.pvpBattle.safezones)):null,
    controlZone:auth.pvpBattle.controlZone?Object.assign({},auth.pvpBattle.controlZone):null,
    holder:Number(auth.pvpBattle.holder)||0,
    teams:auth.pvpBattle.teams?JSON.parse(JSON.stringify(auth.pvpBattle.teams)):null,
    walls:auth.pvpBattle.walls?JSON.parse(JSON.stringify(auth.pvpBattle.walls)):[],
    aiControl:auth.pvpBattle.aiControl?Object.assign({},auth.pvpBattle.aiControl):{},
    finished:auth.pvpBattle.finished||null}:null;
  descriptor.state.hatred=auth.hatred?{active:!!auth.hatred.active,counters:Object.assign({},auth.hatred.counters||{}),
    nextActivationAt:Number(auth.hatred.nextActivationAt)||0,
    nextCounterAt:Number(auth.hatred.nextCounterAt)||0}:null;
  descriptor.state.rootkraken=auth.rootkraken?{counters:Object.assign({},auth.rootkraken.counters||{}),
    nextCounterAt:Number(auth.rootkraken.nextCounterAt)||0,
    nextPlantAt:Number(auth.rootkraken.nextPlantAt)||0}:null;
  descriptor.state.scarlett=auth.scarlett?{immune:!!auth.scarlett.immune,phase:auth.scarlett.phase||"waiting",
    nextAt:Number(auth.scarlett.nextAt)||0,qteUntil:Number(auth.scarlett.qteUntil)||0,
    qteStartedAt:Number(auth.scarlett.qteStartedAt)||0,
    thresholdIndex:Number(auth.scarlett.thresholdIndex)||0,thresholds:auth.scarlett.thresholds||[0.75,0.50,0.25],
    sequence:Array.isArray(auth.scarlett.sequence)?auth.scarlett.sequence.slice():[],
    noteDues:Array.isArray(auth.scarlett.noteDues)?auth.scarlett.noteDues.map(Number):[],
    index:Number(auth.scarlett.index)||0}:null;
  descriptor.state.spite=auth.spite?{
    defenseStacks:Number(auth.spite.defenseStacks)||0,qtePenalty:!!auth.spite.qtePenalty,
    qtePhase:auth.spite.qtePhase||"idle",nextFireAt:Number(auth.spite.nextFireAt)||0,
    nextQteAt:Number(auth.spite.nextQteAt)||0,qteUntil:Number(auth.spite.qteUntil)||0,
    stompReadyAt:Number(auth.spite.stompReadyAt)||0,bubblesLeft:Number(auth.spite.bubblesLeft)||0,
    fire:auth.spite.fire?{id:String(auth.spite.fire.id||""),expiresAt:Number(auth.spite.fire.expiresAt)||0}:null,
    bubbles:Array.isArray(auth.spite.bubbles)?auth.spite.bubbles.map((b)=>({
      x:Number(b.x)||0,y:Number(b.y)||0,popped:!!b.popped})):[]}:null;
  descriptor.state.malice=auth.malice?{
    qtePhase:auth.malice.qtePhase||"idle",nextQteAt:Number(auth.malice.nextQteAt)||0,
    qteUntil:Number(auth.malice.qteUntil)||0,nextSlideAt:Number(auth.malice.nextSlideAt)||0,
    px:Number(auth.malice.px)||0,py:Number(auth.malice.py)||0,
    start:auth.malice.start?{x:Number(auth.malice.start.x)||0,y:Number(auth.malice.start.y)||0}:null,
    goal:auth.malice.goal?{x:Number(auth.malice.goal.x)||0,y:Number(auth.malice.goal.y)||0}:null,
    blocks:Array.isArray(auth.malice.blocks)?auth.malice.blocks.map((b)=>({
      x:Number(b.x)||0,y:Number(b.y)||0,len:Number(b.len)||1})):[]}:null;
  descriptor.state.oberon=auth.oberon?{lives:Number(auth.oberon.lives)||0}:null;
  descriptor.state.annihilator=auth.annihilator?{phase:String(auth.annihilator.phase||"prep"),leverReady:!!auth.annihilator.leverReady}:null;
  // Echo Raid: portais visíveis + raids armadas (countdown de 60s no tile).
  descriptor.state.echo=auth.echo?{
    portals:(auth.echo.portals||[]).map((po)=>({id:String(po.id||""),slug:String(po.slug||""),
      cx:Number(po.cx)||0,cy:Number(po.cy)||0,x:Number(po.x)||0,y:Number(po.y)||0,
      bornAt:Number(po.bornAt)||0,expiresAt:Number(po.expiresAt)||0})),
    armed:(auth.echo.armed||[]).map((ar)=>({slug:String(ar.slug||""),
      cx:Number(ar.cx)||0,cy:Number(ar.cy)||0,x:Number(ar.x)||0,y:Number(ar.y)||0,
      armedAt:Number(ar.armedAt)||0,spawnAt:Number(ar.spawnAt)||0})),
  }:null;
  descriptor.state.mega=auth.mega?{
    bossSpawnAt:Number(auth.mega.bossSpawnAt)||0,bossSpawned:!!auth.mega.bossSpawned,
    phase:auth.mega.phase||"waiting",immune:!!auth.mega.immune,
    pendingBoss:(!auth.mega.bossSpawned&&(auth.mega.pendingBoss||auth.mega._pendingSeed))?{
      id:String((auth.mega.pendingBoss&&auth.mega.pendingBoss.id)||(auth.mega._pendingSeed&&auth.mega._pendingSeed.id)||"mega-boss"),
      slug:String((auth.mega.pendingBoss&&auth.mega.pendingBoss.slug)||(auth.mega._pendingSeed&&auth.mega._pendingSeed.slug)||MEGA_FORM.green),
      boss:true,
      hp:Number((auth.mega.pendingBoss&&auth.mega.pendingBoss.hp)||(auth.mega._pendingSeed&&auth.mega._pendingSeed.hp)||620000),
      maxHp:Number((auth.mega.pendingBoss&&auth.mega.pendingBoss.maxHp)||(auth.mega._pendingSeed&&auth.mega._pendingSeed.maxHp)||620000),
      cx:Number((auth.mega.pendingBoss&&auth.mega.pendingBoss.cx)||(auth.mega._pendingSeed&&auth.mega._pendingSeed.cx)),
      cy:Number((auth.mega.pendingBoss&&auth.mega.pendingBoss.cy)||(auth.mega._pendingSeed&&auth.mega._pendingSeed.cy)),
      x:Number((auth.mega.pendingBoss&&auth.mega.pendingBoss.x)||(auth.mega._pendingSeed&&auth.mega._pendingSeed.x)),
      y:Number((auth.mega.pendingBoss&&auth.mega.pendingBoss.y)||(auth.mega._pendingSeed&&auth.mega._pendingSeed.y))
    }:null,
    personal:(()=>{
      const out={};
      for(const [pid,slot] of Object.entries(auth.mega.personal||{})){
        if(!slot)continue;
        const act=slot.active;
        out[pid]={
          nextAt:Number(slot.nextAt)||0,
          active:act?{
            type:act.type,until:Number(act.until)||0,index:Number(act.index)||0,
            sequence:Array.isArray(act.sequence)?act.sequence.slice():[],
            notes:Array.isArray(act.notes)?act.notes.map((n)=>({dir:n.dir,due:Number(n.due)||0,hit:!!n.hit})):[],
            bubbles:Array.isArray(act.bubbles)?act.bubbles.map((b)=>({
              x:Number(b.x)||0,y:Number(b.y)||0,popped:!!b.popped})): [],
            bubblesLeft:Number(act.bubblesLeft)||0,
            needMs:Number(act.needMs)||0,progress:Number(act.progress)||0,
            needle:Number(act.needle)||.5,zone:Number(act.zone)||.5,zoneW:Number(act.zoneW)||.16,
            hold:!!act.hold,steer:Number(act.steer)||0
          }:null
        };
      }
      return out;
    })()}:null;
  descriptor.state.stats=Object.assign({},descriptor.state.stats||{},auth.stats);descriptor.state.bossDefeated=!!auth.bossDefeated;
  // Trackers de analyzer são acumulados NO CLIENTE a partir dos eventos —
  // a cópia congelada que entrou no descriptor na criação da instância não
  // pode ecoar de volta: o merge do cliente preserva os seus, mas uma
  // sessão nova adotaria o snapshot velho. deathTrack fica (autoridade).
  delete descriptor.state.stats.damageTrack;delete descriptor.state.stats.takenTrack;
  delete descriptor.state.stats.forgeTrack;delete descriptor.state.stats.charmTrack;
  // Hunt wipe mostra corpse+contador; boss wipe só corpses permadead (sem timer).
  descriptor.state.dead=auth.ended&&auth.terminalReason==="party-wipe"&&!authIsBossFight(auth);
  // Grid dimensions: o renderer usa combat.gridW/gridH para calcular o
  // viewport e converter posições normalizadas (0-1) em pixels. Sem isso,
  // o renderer cai no fallback GRID_W=21 e os floaters saem na posição
  // errada (o grid real pode ser 30x30).
  descriptor.state.gridW=Number(auth.gridW)||30;descriptor.state.gridH=Number(auth.gridH)||30;
  /* The Inquisition: round-trip dos campos da quest persistente. */
  if(auth.inquisition){
    descriptor.state.inquisition=true;
    descriptor.state.spawnAreas=(auth.inqAreas||[]).map((a)=>({
      id:a.id,rect:a.rect,count:a.count,respawnMs:a.respawnMs,
      pool:a.pool.map((e)=>({slug:e.slug,w:e.w})),
      slots:a.slots.map((s)=>({mobId:s.mobId?String(s.mobId):null,
        respawnAt:Number(s.respawnAt)||0})),
    }));
    descriptor.state.teleports=(auth.inqTeleports||[]).map((t)=>({
      x:t.x,y:t.y,to:{x:t.to.x,y:t.to.y}}));
    descriptor.state.throneEntries=Object.assign({},auth.inqThrones||{});
    descriptor.state.ushuriel=auth.inqUshuriel?{
      room:auth.inqUshuriel.room,bossCell:auth.inqUshuriel.bossCell,
      slug:auth.inqUshuriel.slug,access:auth.inqUshuriel.access,
      toThrone:auth.inqUshuriel.toThrone,
      outfitAddon:Number(auth.inqUshuriel.outfitAddon)||0,
      completeAccess:String(auth.inqUshuriel.completeAccess||""),
      corpseMs:auth.inqUshuriel.corpseMs,
      alive:!!auth.inqUshuriel.alive,respawnAt:Number(auth.inqUshuriel.respawnAt)||0,
      corpse:auth.inqUshuriel.corpse||null,
    }:null;
    descriptor.state.expelled=(auth.inqExpelled||[]).slice(-64).map((e)=>({
      id:String(e&&e.id||""),at:Number(e&&e.at)||0,accountId:Number(e&&e.accountId)||0,
      saved:!!(e&&e.saved),p:e&&e.saved?null:(e&&e.p||null)}));
    /* O cliente desenha os portais de teleporte das saídas. */
    descriptor.state.inqRender={
      teleports:(auth.inqTeleports||[]).map((t)=>({x:t.x,y:t.y})),
      corpse:auth.inqUshuriel&&auth.inqUshuriel.corpse?{
        x:auth.inqUshuriel.corpse.x,y:auth.inqUshuriel.corpse.y,
        expiresAt:Number(auth.inqUshuriel.corpse.expiresAt)||0}:null,
    };
  }
  /* Bakragore's Burden: o tick Bloodrotten no cliente usa o mesmo total
   * autoritativo para escalar summons (estado online compartilhado). */
  descriptor.state.bakragoreBurden=Math.max(0,Math.floor(Number(auth.bakragoreBurden)||0));
  descriptor.state.wave=Number(auth.wave)||0;
  descriptor.state.huntMode=auth.huntMode||"";
  descriptor.state.instanceMode=auth.instanceMode||"non-pvp";
  descriptor.state.pvp=!!auth.pvp;
  descriptor.state.expMul=Number(auth.expMul)||1;
  descriptor.state.lootMul=Number(auth.lootMul)||1;
  descriptor.state.skillMul=Number(auth.skillMul)||1;
  descriptor.state.authClock=Number(auth.clock)||0;
  descriptor.state.pendingSpawns=(auth.pendingSpawns||[]).map((sp)=>({
    cx:sp.cx,cy:sp.cy,startedAt:sp.startedAt,blink:sp.blink,
    mob:sp.mob?{id:sp.mob.id,slug:sp.mob.slug,hp:sp.mob.hp,maxHp:sp.mob.maxHp}:null
  }));
  descriptor.state.arenaBossSpawn=auth.arenaBossSpawn?{
    at:Number(auth.arenaBossSpawn.at)||0,spawned:!!auth.arenaBossSpawn.spawned,
    startedAt:Number(auth.arenaBossSpawn.startedAt)||0,
    pending:auth.arenaBossSpawn.pending?{
      id:auth.arenaBossSpawn.pending.id,slug:auth.arenaBossSpawn.pending.slug,
      boss:true,hp:auth.arenaBossSpawn.pending.hp,maxHp:auth.arenaBossSpawn.pending.maxHp,
      cx:auth.arenaBossSpawn.pending.cx,cy:auth.arenaBossSpawn.pending.cy,
      x:auth.arenaBossSpawn.pending.x,y:auth.arenaBossSpawn.pending.y
    }:null}:null;
  // Eventos de combate (dano/cura) gerados pelo step() desde o último tick.
  // O cliente drena esses eventos via drainEvents() para mostrar floaters e
  // logs de dano no modo online. Corta o lote: área × vocações ainda pode
  // gerar dezenas de hits/areafx por segundo e travar a aba.
  const MAX_AUTH_EVENTS=120;
  let events=Array.isArray(auth.events)?auth.events:[];
  if(events.length>MAX_AUTH_EVENTS){
    const keep=new Set(["taken","hit","kill","death","heal","heal-friend","say","dust","areafx","chain","mobheal","spawn","spawn-blink","boss-spawn-wait","buff","cured","break","miss","block","effect","spite-qte","malice-qte","mega-qte","forge","charm"]);
    events=events.filter((e)=>keep.has(e&&e.t)).concat(events.filter((e)=>!keep.has(e&&e.t))).slice(0,MAX_AUTH_EVENTS);
  }
  descriptor.state.events=events;
  auth.events=[];
  descriptor.savedAt=auth.clock;return descriptor;
}
function advanceAuthorityState(serialized,elapsed,checkpointAt,visualState,opts){let descriptor=typeof serialized==="string"?JSON.parse(serialized):
  (opts&&opts.inPlace?serialized:clone(serialized));
  const auth=descriptor.authority;if(!auth)return null;
  // Reata wallets de gold por conta após JSON.parse (defineProperty não serializa).
  for(const item of auth.players||[]){
    if(item&&item.p&&item.p.accountId&&!item.accountId)item.accountId=item.p.accountId;
  }
  shareAccountGoldWallets(auth);
  sharePartyCapacity(auth);
  // O descriptor vem de JSON a cada tick (refs se perdem). Re-unifica os
  // containers da conta antes do step: o 1º membro da conta é a fonte
  // canônica (líder = destino do loot e das mutações de pouch).
  shareInstanceContainers(auth);
  // v2 corrige instâncias criadas com HP/MP antigos do banco no checkpoint de
  // entrada. A migração roda uma única vez também para snapshots já ativos.
  if(Number(auth.v||1)<2){for(const item of auth.players||[]){const max=maxStats(item.p);
      item.p.hp=max.hp;item.p.mp=max.mp;item.p.stamina=FULL_STAMINA;item.downUntil=0;}
    auth.v=2;}
  for(const item of auth.players||[])syncPlayerProgress(item.p);
  if(!Number.isFinite(Number(auth.influencedChance)))auth.influencedChance=Math.max(0,
    Number(descriptor.state&&descriptor.state.influencedChance)||
    (INFLUENCED_BASE_CHANCE+(auth.instanceMode==="pvp"?INFLUENCED_PVP_BONUS:0)));
  if(!Number.isFinite(Number(auth.fiendishChance)))auth.fiendishChance=Math.max(0,
    Number(descriptor.state&&descriptor.state.fiendishChance)||
    (FIENDISH_BASE_CHANCE+(auth.instanceMode==="pvp"?FIENDISH_PVP_BONUS:0)));
  // Snapshots antigos sem mul: reconstroi a partir do instanceMode idle.
  if(!Number.isFinite(Number(auth.expMul))||!Number.isFinite(Number(auth.lootMul))||!Number.isFinite(Number(auth.skillMul))){
    const mul=auth.instanceMode==="pvp"?1.25:1;auth.expMul=mul;auth.lootMul=mul;auth.skillMul=mul;auth.pvp=auth.instanceMode==="pvp";
  }
  // Migra instâncias HARD criadas pela versão que ignorava pendingSpawns.
  if(!auth.spawnPool.length&&descriptor.state&&Array.isArray(descriptor.state.pendingSpawns)){
    const recoverMobs=auth.mobs.length===0;auth.spawnPoints=auth.spawnPoints||[];
    auth.pendingSpawns=auth.pendingSpawns||[];
    auth.gridW=Number(auth.gridW)||Number(descriptor.state.gridW)||30;auth.gridH=Number(auth.gridH)||Number(descriptor.state.gridH)||30;
    for(const sp of descriptor.state.pendingSpawns){const old=sp&&sp.mob,slug=String(old&&old.slug||"");if(!monsterDef(slug))continue;
      if(!auth.spawnPool.includes(slug))auth.spawnPool.push(slug);
      const point={cx:Number(sp.cx),cy:Number(sp.cy),x:(Number(sp.cx)+.5)/auth.gridW,y:(Number(sp.cy)+.5)/auth.gridH};
      if(!auth.spawnPoints.some((p)=>p.cx===point.cx&&p.cy===point.cy))auth.spawnPoints.push(point);
      if(recoverMobs){const mob=makeMob(auth,slug,!!old.boss,String(old.id||""),old);if(mob){
        Object.assign(mob,point);const cell=claimSpawnCell(auth,mob.cx,mob.cy);
        mob.cx=cell.cx;mob.cy=cell.cy;mob.x=(mob.cx+.5)/auth.gridW;mob.y=(mob.cy+.5)/auth.gridH;mob.sx=mob.x;mob.sy=mob.y;
        auth.pendingSpawns.push({mob,cx:mob.cx,cy:mob.cy,startedAt:Number(sp.startedAt)||auth.clock,blink:Number(sp.blink)||0,done:false});}}
    }
    descriptor.state.pendingSpawns=[];
    // Migração HARD: pack conta só mobs não-"fixed-" — os fixos são extras.
    const regularAlive=(auth.mobs||[]).filter((m)=>!String(m&&m.id||"").startsWith("fixed-")).length,
      regularPend=(auth.pendingSpawns||[]).filter((sp)=>!String(sp&&sp.mob&&sp.mob.id||"").startsWith("fixed-")).length;
    auth.pack=Math.max(auth.pack||0,regularAlive||regularPend||auth.spawnPool.length||1);
    ensureSpawnIds(auth);
  }
  // Sincroniza a predição visual antes do step. Ela alinha efeitos e a vítima
  // perseguida, sem alterar fórmulas de dano, HP, loot ou recompensas.
  const visual=syncAuthorityVisualState(auth,visualState);
  const freezeVisual=!!((visual.players&&visual.players.length)||(visual.mobs&&visual.mobs.length));
  /* Guerra: o freeze só vale p/ chars que vieram com `self` no visual (o
   * char que o cliente pilota — a pose local vence). Os demais são IA do
   * servidor e precisam se mover; congelar todos a cada tick deixava os
   * bots eternamente parados na safezone. */
  const pvpFrozenIds=auth.pvpBattle
    ?new Set((visual.players||[]).filter((v)=>v&&v.self).map((v)=>String(v.id))):null;
  // Char sob AI_HARD continua enviando `self` (aba aberta + AFK) — a pose
  // é ignorada e o goal autoritativo dirige: sai do conjunto congelado.
  if(pvpFrozenIds)for(const it of auth.players||[])
    if(it&&it.p&&PVP_AI.pvpAiBlocksPose(it))pvpFrozenIds.delete(String(it.id));
  const total=Math.max(0,Number(elapsed)||0)+(Number(auth.carryMs)||0);
  const requested=Math.floor(total/AUTH_STEP_MS),steps=Math.min(250000,requested);
  /* Orçamento de tempo real por chamada: um elapsed grande (aba em segundo
   * plano, catchup de worker) rodava dezenas de milhares de steps síncronos
   * dentro do handler — o event loop congelava e o servidor "travava"
   * justo quando o boss recebia o last hit. O restante vira dívida em
   * carryMs e é drenado nas chamadas seguintes (o relógio simulado só
   * avança o que de fato rodou — auth.clock = checkpoint - dívida). */
  const stepBudgetMs=Math.max(0,Number(opts&&opts.stepBudgetMs)||0),
    budgetStart=stepBudgetMs>0?Date.now():0;
  let runSteps=0;
  for(let i=0;i<steps;i++){
    auth.clock+=AUTH_STEP_MS;
    step(auth,auth.clock,{freezeVisual,dt:AUTH_STEP_MS,pvpFrozenIds});
    runSteps=i+1;
    if(auth.ended)break;
    if(stepBudgetMs>0&&(runSteps&15)===0&&Date.now()-budgetStart>=stepBudgetMs)break;
  }
  auth.carryMs=auth.ended?0:total-runSteps*AUTH_STEP_MS;
  auth.clock=Math.max(auth.clock,(Number(checkpointAt)||auth.clock)-auth.carryMs);
  // Batalha PvP: 40 chars gravados a CADA tick de cada cliente travavam o
  // combate. Persiste a cada 60s e no fim (sem XP/loot na guerra; o estado
  // completo segue na autoridade, inclusive após restart).
  let saveChars=true;
  if(auth.pvpBattle&&!auth.ended){
    const last=Number(auth._pvpCharSaveAt)||0;
    if(last&&auth.clock-last<60000)saveChars=false;else auth._pvpCharSaveAt=auth.clock;
  }
  descriptor=materializeAuthority(descriptor);
  const charsOut=!saveChars?[]:auth.players.map((item)=>{
    // Guild tasks: delta de kills desde a última projeção persistida. A
    // marca (_guildKillsMark) vive dentro de p — serializa no mesmo
    // checkpoint que os próprios kills, então nunca conta duas vezes.
    const kills=item.p.kills||{},marks=item.p._guildKillsMark||{},taskKills={};
    for(const slug in kills){const d=(Number(kills[slug])||0)-(Number(marks[slug])||0);if(d>0)taskKills[slug]=d;}
    item.p._guildKillsMark=Object.assign({},kills);
    return {id:Number(item.id),data:JSON.stringify(item.p),level:item.p.level,voc:item.p.voc,
      hp:item.p.hp,mp:item.p.mp,max_hp:maxStats(item.p).hp,max_mp:maxStats(item.p).mp,
      taskKills:Object.keys(taskKills).length?taskKills:null};});
  /* The Inquisition: chars expulsos (morte) já saíram do roster — o `p`
   * deles projeta UMA vez aqui para o tick persistir pouch/exp/acesso no
   * save do personagem. `saved` round-tripa no descriptor; o p é solto
   * após projetar para não inflar o blob. */
  if(auth.inquisition&&Array.isArray(auth.inqExpelled))for(const e of auth.inqExpelled){
    if(!e||e.saved||!e.p)continue;
    e.saved=true;
    charsOut.push({id:Number(e.id),data:JSON.stringify(e.p),
      level:Number(e.p.level)||1,voc:e.p.voc,hp:Number(e.p.hp)||0,mp:Number(e.p.mp)||0,
      max_hp:maxStats(e.p).hp,max_mp:maxStats(e.p).mp,taskKills:null});
    e.p=null;
  }
  return {state:opts&&opts.rawState?descriptor:JSON.stringify(descriptor),characters:charsOut,terminalReason:auth.ended?auth.terminalReason:null};
}
function protectedPlayer(descriptor,id){const auth=descriptor&&descriptor.authority;const item=auth&&auth.players.find((x)=>String(x.id)===String(id));return item?clone(item.p):null;}
module.exports={initializeAuthority,materializeAuthority,advanceAuthorityState,protectedPlayer,applyPvpLoss,expForLevel,maxStats,
  annihilatorTick,claimAnnihilatorReward,annihilatorRewardOffer,claimAnnihilatorCart,bloodrottenTick,
  normalizeVisualState,sanitizeHelperPresets,sanitizeWheelState,sanitizeImbuementState,blessingPrice,recordAuthSessionDeath,recordAuthSessionBless,partyCanShareExp,partyExpBonusPct,partyExpShare,MONSTERS,ITEMS,ALL_SPELLS,
  spawnHuntWave,pickHuntSpawnSlug,sanitizeFixedSpawnCells,openAuthBagYouDesire,openAuthPrimalBag,
  MONKSPELLDATA,AREA_DATA,SPELL_TARGET,spellAreaCells,spellAreaTargets,spellChainTargets,
  skillWaveCells,
  bresenhamCells,spellChainPathCells,spellChainVisualPath,
  authorityStepDuration,advanceAuthorityMovement,
  applyCondition,applyResist,applyMonsterMitigation,applyOutgoingDamage,playerWeaponProfile,CONDITIONS,
  mobSkillRangeSQM,
  stanceTotals,stanceConvert,stanceSkill,monkSpellElement,mantraAbsorve,mantraTotal,elementalBond,sanitizeStances,
  imbAllowedCats,imbCombatTotals,tryChallenge,playerAttackInterval,addExp,syncPlayerProgress,
  consumeDistanceAmmo,tryUseRune,RUNEDATA,
  meleeDamage,distanceDamage,addSkillTries,addManaSpent,advanceTrainingPlayer,staminaRegenPlayer,FULL_STAMINA,playerDamage,playerSkill,attackSkillName,
  skillTriesNeeded,mlTriesNeeded,SKILL_MUL,VOC,gearSkillBonus,progressAttack,progressWeaponSkill,
  weaponAmmoKind,ammoCompatibleWithWeapon,ammoMatrixTargets,ammoMatrixCells,quiverPerfectShot,wandPerfectShot,weaponPerfectShot,distanceHitChance,
  paladinDualWeaponOkAuth,paladinWeaponPickAuth,paladinWeaponSwapAuth,paladinAutoWeaponAuth,equipFromContainerAuth,
  rewardChestEnsure,rewardChestAdd,rewardChestClaimOne,rewardChestClaimBundle,rewardChestClaimAll,rewardChestDiscardBundle,
  mobHasExtractedMelee,skillUsesMeleeBlock,creditHuntLoot,carriedWeight,freeCapacity,itemUnitWeight,accountIsVip,
  ensurePlayerCapacity,DEFAULT_PLAYER_CAP,
  pvpBattleTick,pvpBattleTarget,pvpBattleGoal,pvpBattleRespawn,pvpBattleCredit,pvpBattleControlCounts,
  pvpBattleLeaderChar,pvpWallAt,pvpLosClear,pvpCastMagicWall,pvpProcessWallCalls,pvpProcessRegroupCalls,pvpWallRuneReady,authorityCellBlocked,
  sanitizePvpCtrl,pvpTryParalyze,pvpTryUeRunes,pvpEquipPreset,pvpSpellReady,pvpPrioritySpell,pvpAttackOffEff,
  PVP_BATTLE_PARALYZE_MS,PVP_PRIO_XBOW,PVP_PRIO_BOW,healPlayers,usePotion,pvpBattleGoal,
  pvpBattleInSafezone,pvpBattleInAnySafezone,pvpBattleStepBlocked,pvpBattleStat,pvpPushTick,
  canPlayerDamagePlayer,livingHostilePlayers,playersAreAllies,applyPlayerPvpDamage,
  CURRENCY_GOLD,
  shareAccountGoldWallets,sharePartyCapacity,sellAuthAllPouch,sellAuthPouchItem,sellAuthAllBag,sellAuthBagItem,destroyAuthPouchItem,destroyAuthBagItem,setAuthAutoSupplyStash,setAuthLootConfig,
  authItemNeedsBagInstance,authSyncBagCountsFromInstances,authReconcileOrphanBagCounts,
  ensureLootConfig,isAuthNoCollect,isAuthNoSell,tryAuthAutoSell,
  moveLootPouchToBag,moveBagToPouchAuth,authAddItemToBag,
  tryHaste,tryBuff,tryCureCondition,hasteActive,HASTEDATA,BUFFS,CHARMS,
  playerCritChancePct,playerCritExtraPct,rollPlayerCrit,imbCombatTotals,charmTotals,applyCharmDamage,
  tryCharmOffensive,buyCharm,upgradeCharm,assignCharm,clearCharm,charmTierOf,afterPlayerHit,
  forgeProcChanceForEquipped,forgeOnslaughtChancePct,forgeRollOnslaught,forgeEquippedTier,
  forgeBootAmplificationPct,forgeTryRuse,forgeTryMomentum,forgeTryTranscendence,
  forgeTranscendenceDamagePct,forgeIncomingDamageMul,forgeAvatarActive,forgeNoteCombatAction,
  FORGE_PROC_CHANCES,FORGE_AMPLIFICATION,FORGE_ONSLAUGHT_BONUS_PCT,
  PVP_AI,
  bestiaryKill,bosstiaryKill,bosstiaryDamageBonus,boostSpellDamage,boostHealAmount,scalePlayerDamage,
  authBossSlotAssign,authBossSlotRemove,bossSlotBonusPct,bossSlotLevel,bossLootBonusPct,BOSS_SLOT3_COINS,
  tickDelayedHits,wheelApplySpellBoost,playerResistPct,augmentTotals,authoritySpeedPts,
  huntModeOf,boxTargetCell,safeTargetCell,playerAttackRangeSQM,pvpAttackRangeSQM,
  wandMissileOf,physicalHitFx,basicHitFx,WAND_SHOOT,
  tickAccessoryCharges,tryAccessoryHelper,consumeAccessoryHitCharge,energyRingOn,
  isAutoSupplyStash,addSupplyStash,ensureSupplyStash,isSupplyStashableItem,moveItemToSupplyStash,
  moveItemFromSupplyStash,equipFromSupplyStash,removeSupplyStashCount,creditHuntLoot,
  equipFromContainerAuth,unequipFromContainerAuth,depotActionAuth,stashEquippedAuth,authCanAddToBag,autoAmmoForWeaponAuth,
  nextComboSpell,playerSpellList,spellValues,playerMeleeDefense,spellVisual,absorbIncomingDamage,authorityPlayerTarget,
  authorityMobTarget,authorityMobHasFollowPath,authorityFindPathStep,authorityCellBlocked,
  densestPackTarget,mobClusterDensity,packOpportunity,spellIsMultiHit,runeIsMultiHit,
  spellAreaFromCaster,spellAreaName,knightSpellFx,KNIGHT_EXORI,isMagicWeapon,
  CanaryVocation,spellAllowedForVoc,vocationRegenSpec,applyVocationRegen,applyVocationRegenTo,
  friendHealSpellIds,selfHealSpellIds,sanitizePlayerSpells,sanitizeCombo,
  isPvpInstance,instanceRewardMul,canPlayerDamagePlayer,playersAreAllies,livingHostilePlayers,
  applyPlayerPvpDamage,combatLivingFor,finalExp,
  soulwarTaintState,soulwarTaintLevel,soulwarInTaintZone,soulwarTaintDamageMultiplier,
  soulwarTaintExpMultiplier,soulwarGrantBossTaint,soulwarHasAllBossTaints,soulwarTaintPreventMonsterDeath,
  soulwarTaintSpawnNearPlayer,soulwarTaintTick,SOULWAR_TAINTS,SOULWAR_TAINT_BOSSES,
  BOSS_KILL_REWARDS,bossKillGrant,inquisitionTick,inqOnBossDeath,inqWarpPlayer,
  sanitizeInqAreas,sanitizeInqTeleports,sanitizeInqThrones,sanitizeInqUshuriel,HUNTS};
