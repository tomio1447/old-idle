"use strict";
/*
 * server/inquisition.js — The Inquisition (world quest 100+).
 *
 * Instância GLOBAL persistente: uma única row em account_instances
 * hospedada numa conta de sistema ("system:inquisition"). Qualquer conta
 * entra/sai dinamicamente — os chars viram authority.players da mesma
 * autoridade (paths isolados por teleporte, respawn por área em slots de
 * 45s, Ushuriel com corpo-teleporte de 120s). Morte = expulso da quest
 * (o tick projeta o `p` expulso uma vez — ver authoritative_engine).
 *
 * As mutações no roster (join/leave) rodam DENTRO do mutex da instância
 * (pvpAuthSerialize + instanceAuthorityTick): a função de avanço injeta/
 * remove players no descritor vivo e projeta o save dos que saíram — sem
 * corrida com pump/tick e sem depender do version da row.
 */
const fs=require("fs"),path=require("path"),vm=require("vm");

const MIN_LEVEL=100,MAX_CHARS=4;
const SYSTEM_LOGIN="system:inquisition";
const SYSTEM_CHAR_NAME="Inquisition Warden";
const MAP_OTBM="inquisition_quest",MAP_FLOOR=7;

/* Tronos/paths — coords LOCAIS do inquisition_quest.otbm (origem abs
 * {1012,988}). Validadas por BFS: cada path é um componente isolado
 * acessível somente por teleporte. */
const THRONE_ORDER=[
  "demon-forge","crystals-cave","blood-halls","the-vats",
  "the-arcanum","the-hive","shadow-nexus",
];
const THRONES={
  "demon-forge":{name:"Demon Forge",entry:{x:13,y:34},
    access:"inquisition-demon-forge",unlock:"Derrote Ungrezz para liberar",
    icons:["juggernaut","hellfire-fighter"]},
  "crystals-cave":{name:"Crystals Cave",entry:{x:29,y:118},
    access:"inquisition-crystals-cave",unlock:"Derrote Ushuriel para liberar",
    icons:["crystal-spider","spectre"]},
  /* Em breve — tronos futuros (rooms já existem isoladas no OTBM). */
  "blood-halls":{name:"Blood Halls",locked:true,icons:["dark-torturer","betrayed-wraith"]},
  "the-vats":{name:"The Vats",locked:true,icons:["defiler","blightwalker"]},
  "the-arcanum":{name:"The Arcanum",locked:true,icons:["nightmare","hellspawn"]},
  "the-hive":{name:"The Hive",locked:true,icons:["fury","nightmare-scion"]},
  "shadow-nexus":{name:"Shadow Nexus",locked:true,icons:["lost-soul","phantasm"]},
};

/* Áreas de respawn por slot (45s cada). Demon Forge: 20 na área grande;
 * path2/path3: 8 por área. Pools com pesos (juggernaut = incidência menor). */
const SPAWN_AREAS=[
  {id:"df",rect:{x1:11,y1:37,x2:16,y2:54},count:20,respawnMs:45000,
    pool:[{slug:"hellfire-fighter",w:4},{slug:"fire-devil",w:3},{slug:"fire-elemental",w:3}]},
  {id:"p2-1",rect:{x1:47,y1:48,x2:58,y2:54},count:8,respawnMs:45000,
    pool:[{slug:"hellfire-fighter",w:4},{slug:"fire-devil",w:3},{slug:"fire-elemental",w:3},{slug:"massive-fire-elemental",w:2}]},
  {id:"p2-2",rect:{x1:64,y1:51,x2:73,y2:58},count:8,respawnMs:45000,
    pool:[{slug:"hellfire-fighter",w:4},{slug:"fire-devil",w:3},{slug:"fire-elemental",w:3},{slug:"massive-fire-elemental",w:2}]},
  {id:"p2-3",rect:{x1:75,y1:51,x2:90,y2:54},count:8,respawnMs:45000,
    pool:[{slug:"hellfire-fighter",w:4},{slug:"fire-devil",w:3},{slug:"fire-elemental",w:3},{slug:"massive-fire-elemental",w:2}]},
  {id:"p2-4",rect:{x1:97,y1:47,x2:109,y2:50},count:8,respawnMs:45000,
    pool:[{slug:"hellfire-fighter",w:4},{slug:"fire-devil",w:3},{slug:"fire-elemental",w:3},{slug:"massive-fire-elemental",w:2}]},
  {id:"p2-5",rect:{x1:107,y1:36,x2:113,y2:41},count:8,respawnMs:45000,
    pool:[{slug:"hellfire-fighter",w:4},{slug:"fire-devil",w:3},{slug:"fire-elemental",w:3},{slug:"massive-fire-elemental",w:2}]},
  {id:"p3-1",rect:{x1:134,y1:79,x2:141,y2:85},count:8,respawnMs:45000,
    pool:[{slug:"behemoth",w:4},{slug:"gargoyle",w:3},{slug:"juggernaut",w:1}]},
  {id:"p3-2",rect:{x1:134,y1:65,x2:140,y2:72},count:8,respawnMs:45000,
    pool:[{slug:"behemoth",w:4},{slug:"gargoyle",w:3},{slug:"juggernaut",w:1}]},
  {id:"p3-3",rect:{x1:132,y1:51,x2:142,y2:56},count:8,respawnMs:45000,
    pool:[{slug:"behemoth",w:4},{slug:"gargoyle",w:3},{slug:"juggernaut",w:1}]},
  {id:"p3-4",rect:{x1:133,y1:44,x2:142,y2:48},count:8,respawnMs:45000,
    pool:[{slug:"behemoth",w:4},{slug:"gargoyle",w:3},{slug:"juggernaut",w:1}]},
  {id:"p3-5",rect:{x1:133,y1:28,x2:140,y2:34},count:8,respawnMs:45000,
    pool:[{slug:"behemoth",w:4},{slug:"gargoyle",w:3},{slug:"juggernaut",w:1}]},
];
/* Áreas geradas do spawn.xml do RME (`game/beta-maps/quests/inquisition_quest
 * -monster.xml`). Repintou as áreas no editor → rode
 * `node tools/import_inquisition_spawns.js` para regenerar o bloco.
 * A instância viva reconcilia sozinha no ensure (slots de ids iguais
 * preservam mobId/respawnAt; ids novos entram vazios). */
/* RME-SPAWN:BEGIN */
SPAWN_AREAS.push(
  {id:"cc-1",rect:{x1:88,y1:88,x2:90,y2:90},count:2,respawnMs:45000, /* abs 1101,1077,7 */
    pool:[{slug:"crystal-spider",w:4},{slug:"spectre",w:4},{slug:"ice-golem",w:3},{slug:"hand-of-cursed-fate",w:1}]},
  {id:"cc-2",rect:{x1:65,y1:93,x2:67,y2:95},count:2,respawnMs:45000, /* abs 1078,1082,7 */
    pool:[{slug:"crystal-spider",w:4},{slug:"spectre",w:4},{slug:"ice-golem",w:3},{slug:"hand-of-cursed-fate",w:1}]},
  {id:"cc-3",rect:{x1:96,y1:94,x2:98,y2:96},count:2,respawnMs:45000, /* abs 1109,1083,7 */
    pool:[{slug:"crystal-spider",w:4},{slug:"spectre",w:4},{slug:"ice-golem",w:3},{slug:"hand-of-cursed-fate",w:1}]},
  {id:"cc-4",rect:{x1:79,y1:97,x2:81,y2:99},count:2,respawnMs:45000, /* abs 1092,1086,7 */
    pool:[{slug:"crystal-spider",w:4},{slug:"spectre",w:4},{slug:"ice-golem",w:3},{slug:"hand-of-cursed-fate",w:1}]},
  {id:"cc-5",rect:{x1:49,y1:100,x2:51,y2:102},count:2,respawnMs:45000, /* abs 1062,1089,7 */
    pool:[{slug:"crystal-spider",w:4},{slug:"spectre",w:4},{slug:"ice-golem",w:3},{slug:"hand-of-cursed-fate",w:1}]},
  {id:"cc-6",rect:{x1:36,y1:104,x2:38,y2:106},count:2,respawnMs:45000, /* abs 1049,1093,7 */
    pool:[{slug:"crystal-spider",w:4},{slug:"spectre",w:4},{slug:"ice-golem",w:3},{slug:"hand-of-cursed-fate",w:1}]},
  {id:"cc-7",rect:{x1:66,y1:104,x2:68,y2:106},count:2,respawnMs:45000, /* abs 1079,1093,7 */
    pool:[{slug:"crystal-spider",w:4},{slug:"spectre",w:4},{slug:"ice-golem",w:3},{slug:"hand-of-cursed-fate",w:1}]},
  {id:"cc-8",rect:{x1:91,y1:104,x2:93,y2:106},count:2,respawnMs:45000, /* abs 1104,1093,7 */
    pool:[{slug:"crystal-spider",w:4},{slug:"spectre",w:4},{slug:"ice-golem",w:3},{slug:"hand-of-cursed-fate",w:1}]},
  {id:"cc-9",rect:{x1:49,y1:114,x2:51,y2:116},count:2,respawnMs:45000, /* abs 1062,1103,7 */
    pool:[{slug:"crystal-spider",w:4},{slug:"spectre",w:4},{slug:"ice-golem",w:3},{slug:"hand-of-cursed-fate",w:1}]},
  {id:"cc-10",rect:{x1:91,y1:114,x2:93,y2:116},count:2,respawnMs:45000, /* abs 1104,1103,7 */
    pool:[{slug:"crystal-spider",w:4},{slug:"spectre",w:4},{slug:"ice-golem",w:3},{slug:"hand-of-cursed-fate",w:1}]},
  {id:"cc-11",rect:{x1:73,y1:119,x2:75,y2:121},count:2,respawnMs:45000, /* abs 1086,1108,7 */
    pool:[{slug:"crystal-spider",w:4},{slug:"spectre",w:4},{slug:"ice-golem",w:3},{slug:"hand-of-cursed-fate",w:1}]},
  {id:"cc-12",rect:{x1:41,y1:123,x2:43,y2:125},count:2,respawnMs:45000, /* abs 1054,1112,7 */
    pool:[{slug:"crystal-spider",w:4},{slug:"spectre",w:4},{slug:"ice-golem",w:3},{slug:"hand-of-cursed-fate",w:1}]},
  {id:"cc-13",rect:{x1:96,y1:123,x2:98,y2:125},count:2,respawnMs:45000, /* abs 1109,1112,7 */
    pool:[{slug:"crystal-spider",w:4},{slug:"spectre",w:4},{slug:"ice-golem",w:3},{slug:"hand-of-cursed-fate",w:1}]},
  {id:"cc-14",rect:{x1:59,y1:126,x2:61,y2:128},count:2,respawnMs:45000, /* abs 1072,1115,7 */
    pool:[{slug:"crystal-spider",w:4},{slug:"spectre",w:4},{slug:"ice-golem",w:3},{slug:"hand-of-cursed-fate",w:1}]},
  {id:"cc-15",rect:{x1:82,y1:127,x2:84,y2:129},count:2,respawnMs:45000, /* abs 1095,1116,7 */
    pool:[{slug:"crystal-spider",w:4},{slug:"spectre",w:4},{slug:"ice-golem",w:3},{slug:"hand-of-cursed-fate",w:1}]}
);
/* RME-SPAWN:END */
/* Teleportes de célula: DF saída→path2, path2 saída→path3, path3→Ushuriel. */
const TELEPORTS=[
  {x:13,y:60,to:{x:46,y:52}},
  {x:14,y:60,to:{x:46,y:52}},
  {x:107,y:35,to:{x:137,y:88}},
  {x:108,y:35,to:{x:137,y:88}},
  {x:109,y:35,to:{x:137,y:88}},
  {x:110,y:35,to:{x:137,y:88}},
  {x:111,y:35,to:{x:137,y:88}},
  {x:112,y:35,to:{x:137,y:88}},
  {x:113,y:35,to:{x:137,y:88}},
  {x:114,y:35,to:{x:137,y:88}},
  {x:137,y:23,to:{x:97,y:14}},
];
/* Entradas por trono (onde o join posiciona o char). */
const THRONE_ENTRIES={"demon-forge":{x:13,y:34},"crystals-cave":{x:29,y:118}};
/* Sala do Ushuriel (componente isolado de 195 sqm, bounds locais). */
const USHURIEL={
  room:{x1:95,y1:8,x2:113,y2:20},bossCell:{x:107,y:14},
  slug:"ushuriel",access:"inquisition-crystals-cave",
  toThrone:"crystals-cave",corpseMs:120000,alive:false,respawnAt:0,
  /* Progressão da outfit Demonhunter: base no Ungrezz (killReward),
   * addon 1 no Ushuriel, addon 2 ao finalizar (completeAccess). */
  outfitAddon:1,completeAccess:"",
};

/* Recompensas finais (lista oficial — TibiaWiki): o jogador escolhe até
 * INQ_REWARD_PICKS itens quando detém INQ_COMPLETE_ACCESS no save. O
 * acesso de conclusão é concedido pelo boss do último trono (ainda em
 * breve) via inqOnBossDeath → bossAccess[completeAccess]=true. */
const INQ_QUEST_ID="the-inquisition";
const INQ_COMPLETE_ACCESS="inquisition-complete";
const INQ_REWARD_PICKS=4;
const INQ_REWARDS=[
  "emerald-sword","hellforged-axe","obsidian-truncheon","warsinger-bow",
  "royal-crossbow","spellbook-of-dark-mysteries","master-archers-armor",
  "fireborn-giant-armor","robe-of-the-underworld","merudri-nanbando",
];

/* Trono dono de cada área de spawn (prefixo do id) — usado para contar
 * jogadores por trono e listar os monstros de cada região. */
function areaThroneId(area){
  const id=String(area&&area.id||"");
  return /^cc-/.test(id)?"crystals-cave":"demon-forge";
}
const _throneRects={};
function throneRects(throneId){
  let rects=_throneRects[throneId];
  if(!rects){
    rects=SPAWN_AREAS.filter((a)=>areaThroneId(a)===throneId).map((a)=>a.rect);
    if(throneId==="demon-forge"&&USHURIEL.room)rects.push(USHURIEL.room);
    const e=THRONES[throneId]&&THRONES[throneId].entry;
    if(e)rects.push({x1:e.x,y1:e.y,x2:e.x,y2:e.y});
    _throneRects[throneId]=rects;
  }
  return rects;
}
/* Cada jogador conta para o trono cuja zona está mais perto — partição
 * voronoi por rects (entrada no meio do caminho conta para o trono da
 * região, não zera por estar fora do retângulo exato do spawn). */
function throneInside(players,throneId){
  let n=0;
  for(const pl of players||[]){
    const cx=Math.floor(Number(pl&&pl.cx)||-1),cy=Math.floor(Number(pl&&pl.cy)||-1);
    if(cx<0||cy<0)continue;
    if(nearestThrone(cx,cy)===throneId)n++;
  }
  return n;
}
function nearestThrone(cx,cy){
  let best=null,bd=Infinity;
  for(const id of THRONE_ORDER){
    if(THRONES[id].locked)continue;
    for(const r of throneRects(id)){
      const dx=cx<r.x1?r.x1-cx:cx>r.x2?cx-r.x2:0;
      const dy=cy<r.y1?r.y1-cy:cy>r.y2?cy-r.y2:0;
      const d=dx*dx+dy*dy;
      if(d<bd){bd=d;best=id;}
    }
  }
  return best;
}
function throneMonsters(throneId){
  const slugs=[];
  for(const a of SPAWN_AREAS){
    if(areaThroneId(a)!==throneId)continue;
    for(const e of a.pool||[])if(!slugs.includes(e.slug))slugs.push(e.slug);
  }
  if(throneId==="demon-forge"&&!slugs.includes(USHURIEL.slug))slugs.push(USHURIEL.slug);
  return slugs;
}

/* auth.inqAreas (sanitizadas na instância) vs SPAWN_AREAS do código —
 * compara id+rect+count+respawnMs+pool. Se divergir (spawn.xml regenerado)
 * o ensure reconcilia sem derrubar a instância global. */
function inqAreasInSync(auth){
  const have=(auth&&auth.inqAreas)||[];
  if(have.length!==SPAWN_AREAS.length)return false;
  const byId={};for(const a of have)byId[String(a&&a.id)]=a;
  for(const w of SPAWN_AREAS){
    const h=byId[w.id];if(!h||!h.rect)return false;
    const r=w.rect;
    if(h.rect.x1!==r.x1||h.rect.y1!==r.y1||h.rect.x2!==r.x2||h.rect.y2!==r.y2)
      return false;
    if(Number(h.count)!==w.count||Number(h.respawnMs)!==w.respawnMs)return false;
    const hp=Array.isArray(h.pool)?h.pool:[];
    if(hp.length!==w.pool.length)return false;
    for(let i=0;i<w.pool.length;i++)
      if(String(hp[i]&&hp[i].slug)!==w.pool[i].slug||
          Number(hp[i]&&hp[i].w)!==w.pool[i].w)return false;
  }
  return true;
}
/* Reconcilia auth.inqAreas com SPAWN_AREAS: ids novos entram com slots
 * vazios; ids removidos saem (mobs órfãos não respawnam); ids mantidos
 * preservam mobId/respawnAt por índice de slot. */
function syncInqAreasMutator(){
  return (desc)=>{
    const auth=desc&&desc.authority;if(!auth)return {state:desc};
    const old={};for(const a of auth.inqAreas||[])old[String(a&&a.id)]=a;
    auth.inqAreas=SPAWN_AREAS.map((w)=>{
      const prev=old[w.id]||{},slots=[];
      for(let i=0;i<w.count;i++){
        const os=(prev.slots&&prev.slots[i])||{};
        slots.push({mobId:os.mobId?String(os.mobId):null,
          respawnAt:Math.max(0,Number(os.respawnAt)||0)});
      }
      return {id:w.id,rect:JSON.parse(JSON.stringify(w.rect)),
        pool:JSON.parse(JSON.stringify(w.pool)),count:w.count,
        respawnMs:w.respawnMs,slots};
    });
    return {state:desc};
  };
}

function createInquisitionController(opts){
  const getDb=opts.getDb,staticDir=String(opts.staticDir||"");
  const engine=opts.engine||{};
  const StateCodec=opts.StateCodec;
  const hotAuthApi=opts.hotAuthApi;
  const serialize=opts.serialize||((k,fn)=>fn());
  const cacheSet=opts.cacheSet||(()=>{});
  const cacheGet=opts.cacheGet||(()=>null);
  const newToken=opts.newToken;
  const cloneJson=opts.cloneJson||((o)=>JSON.parse(JSON.stringify(o)));
  const publishRow=opts.publishInstanceForRow||(()=>Promise.resolve());
  const markViewer=opts.markViewer||(()=>{});

  const shareByAccount=new Map();
  let hostAccountId=0,hostCharId=0,instanceId=null;
  let _flags=null,_OTBM=null,_blocked=null;

  function mapBlockedCells(){
    if(_blocked)return _blocked;
    try{
      if(!_flags){
        const sandbox={window:{}};sandbox.window=sandbox;vm.createContext(sandbox);
        vm.runInContext(fs.readFileSync(path.join(staticDir,"js","tileflags.js"),"utf8"),sandbox);
        _flags=sandbox.TILEFLAGS||{};
      }
      if(!_OTBM)_OTBM=require(path.join(staticDir,"js","otbm.js"));
      const bytes=fs.readFileSync(path.join(staticDir,"maps",MAP_OTBM+".otbm"));
      const parsed=_OTBM.read(bytes,{z:MAP_FLOOR});
      const map=_OTBM.huntMapFromOtbm(parsed,_flags),blocked={};
      for(let y=0;y<map.rows.length;y++)for(let x=0;x<map.rows[y].length;x++){
        const legend=map.leg[map.rows[y][x]];
        if(!legend||legend.bloc||(map.footprintBlocked&&map.footprintBlocked[x+":"+y]))
          blocked[x+":"+y]=true;
      }
      _blocked={blocked,gridW:map.rows[0].length,gridH:map.rows.length};
      return _blocked;
    }catch(e){console.error("[inquisition] map collision:",e&&e.message);return null;}
  }

  async function ensureHostAccount(db){
    let acc=null;
    try{acc=await db.findAccountByLogin(SYSTEM_LOGIN);}catch(e){}
    if(!acc){
      try{acc=await db.createAccount(SYSTEM_LOGIN,"!locked!","system",0,"","Inquisition");}
      catch(e){acc=await db.findAccountByLogin(SYSTEM_LOGIN);}
    }
    if(!acc||!acc.id)return acc;
    /* `active_character_id` é NOT NULL no banco — a conta de sistema ganha
     * um char placeholder só para a coluna (nunca entra em combate). */
    let chars=[];
    try{chars=await db.charactersOf(acc.id)||[];}catch(e){}
    let sysChar=chars.find((c)=>String(c&&c.name||"")===SYSTEM_CHAR_NAME)||chars[0]||null;
    if(!sysChar){
      try{
        sysChar=await db.createCharacter(acc.id,SYSTEM_CHAR_NAME,"none",1,
          JSON.stringify({name:SYSTEM_CHAR_NAME,voc:"none",level:1,
            accountId:Number(acc.id),system:true}));
      }catch(e){
        try{chars=await db.charactersOf(acc.id)||[];}catch(_){}
        sysChar=chars[0]||null;
      }
    }
    if(sysChar)acc.systemCharId=Number(sysChar.id);
    return acc;
  }

  function questIdOf(row){
    const d=decodeRowState(row);
    return String((d&&(d.questId||(d.state&&d.state.questId)))||"");
  }

  function decodeRowState(row){
    try{
      let d=StateCodec.decodeInstanceRow(row);
      if(d&&StateCodec.descriptorIsThin&&StateCodec.descriptorIsThin(d)
        &&engine.materializeAuthority)d=engine.materializeAuthority(d);
      return d;
    }catch(e){return null;}
  }

  /* Reidrata os binds a partir do roster vivo (restart do processo — a
   * instância global sobrevive no banco). */
  function rebuildShares(descriptor){
    shareByAccount.clear();
    const players=(descriptor&&descriptor.authority&&descriptor.authority.players)||[];
    for(const pl of players){
      const aid=Number(pl&&(pl.accountId||(pl.p&&pl.p.accountId))||0);
      if(aid)shareByAccount.set(aid,{ownerAccountId:hostAccountId,instanceId});
    }
  }

  async function ensure(db){
    if(hostAccountId&&instanceId){
      const row=await db.instanceGet(hostAccountId);
      if(row&&row.status==="active"&&String(row.instance_id)===String(instanceId))
        return {ok:true,row,hostAccountId,instanceId};
    }
    const acc=await ensureHostAccount(db);
    if(!acc||!acc.id)return {ok:false,error:"NO_HOST_ACCOUNT"};
    hostAccountId=Number(acc.id);
    hostCharId=Number(acc.systemCharId)||0;
    const row=await db.instanceGet(hostAccountId);
    if(row&&row.status==="active"&&(String(row.kind||"")==="inquisition"||
        (String(row.kind||"")==="quest"&&questIdOf(row)==="the-inquisition"))){
      const decoded=decodeRowState(row);
      const map=mapBlockedCells();
      const gw=Number(decoded&&decoded.state&&decoded.state.gridW)||0;
      const gh=Number(decoded&&decoded.state&&decoded.state.gridH)||0;
      if(map&&gw===map.gridW&&gh===map.gridH){
        instanceId=String(row.instance_id);
        rebuildShares(decoded);
        /* spawn.xml regenerado (ou código novo) → reconcilia as áreas na
         * instância viva; slots de ids iguais preservam mobId/respawnAt. */
        if(!inqAreasInSync(decoded&&decoded.authority)){
          const sync=await tickMutate(db,syncInqAreasMutator());
          console.log("[inquisition] spawnAreas reconciliadas na instância:",
            sync&&sync.ok?"ok":"FALHOU");
        }
        return {ok:true,row,hostAccountId,instanceId,reused:true};
      }
      /* OTBM republicado com dimensões novas → drena os chars dentro
       * (projeta o `p` de todos — guests inclusos — no save da conta) e
       * encerra a row velha; abaixo recria com a grade fresca. */
      console.log("[inquisition] mapa mudou "+gw+"x"+gh+" → "+
        (map?map.gridW+"x"+map.gridH:"?")+" — recriando instância global");
      instanceId=String(row.instance_id);shareByAccount.clear();
      try{await tickMutate(db,leaveMutator(null));}catch(e){
        console.error("[inquisition] drain:",e&&e.message);}
      try{await db.instanceEnd(hostAccountId,String(row.instance_id),
        Number(row.version)||null,"inquisition-map-changed",null);}catch(e){}
      instanceId=null;
    }
    const map=mapBlockedCells();
    if(!map)return {ok:false,error:"INQ_MAP"};
    const descriptor={
      v:1,kind:"quest",huntId:null,bossId:null,instanceMode:"quest",
      questId:"the-inquisition",
      inquisition:true,activeCharacterId:null,members:[],
      state:{
        questId:"the-inquisition",
        inquisition:true,instanceMode:"quest",gridW:map.gridW,gridH:map.gridH,
        blockedCells:map.blocked,
        raidEnabled:false,influencedChance:0,fiendishChance:0,
        players:[],mobs:[],pendingSpawns:[],
        spawnAreas:cloneJson(SPAWN_AREAS),teleports:cloneJson(TELEPORTS),
        throneEntries:cloneJson(THRONE_ENTRIES),ushuriel:cloneJson(USHURIEL),
        expelled:[],
      },
    };
    instanceId=newToken();
    const initialized=engine.initializeAuthority(descriptor,instanceId,Date.now());
    const stamp=new Date();
    const saved=await db.instanceReplaceForced(hostAccountId,instanceId,{
      kind:"quest",hunt_id:null,boss_id:null,instance_mode:"quest",
      party_id:null,party_version:null,active_character_id:hostCharId||0,
      saved_at:stamp,started_at:stamp,
    },JSON.stringify(initialized));
    if(!saved||!saved.ok)return {ok:false,error:(saved&&saved.error)||"SAVE_FAILED"};
    cacheSet(instanceId,{descriptor:initialized,
      rowVersion:Number(saved.instance&&saved.instance.version)||1,savedAt:Date.now()});
    shareByAccount.clear();
    try{
      await publishRow(db,saved.instance,{id:saved.instance.instance_id,
        version:Number(saved.instance.version)||1,status:"active",
        source:"inquisition-create",holderId:""});
    }catch(e){/* best-effort */}
    console.log("[inquisition] global instance",String(instanceId).slice(0,12),
      "host="+hostAccountId,"grid="+map.gridW+"x"+map.gridH);
    return {ok:true,row:saved.instance,hostAccountId,instanceId};
  }

  /* Mutação atômica do descritor vivo (join/leave): roda dentro do mutex
   * da instância. `fn(descriptor, now)` devolve {characters?} — os que
   * saem projetam o save na mesma transação. */
  async function tickMutate(db,fn){   /* sem ensure() — uso interno do ensure */
    let applied=false,result=null;
    const run=async()=>{
      const r=await db.instanceAuthorityTick(hostAccountId,null,Date.now(),3600000,
        (state,elapsed,now,hot)=>{
          const desc=hot&&hot.descriptor?hot.descriptor:state;
          const out=fn(desc,now)||{};
          applied=true;
          return {state:out.state||desc,characters:out.characters||[]};
        },null,{hotAuth:hotAuthApi()});
      return r;
    };
    result=await serialize(hostAccountId,run);
    /* elapsed<50ms devolve cedo sem rodar o avanço — reenvia uma vez após
     * o próximo cursor (o pump ticka ~300ms; a janela é ínfima). */
    if(!applied&&result&&result.ok){
      await new Promise((r)=>setTimeout(r,80));
      result=await serialize(hostAccountId,run);
    }
    return {ok:applied&&result&&result.ok!==false,tick:result};
  }
  async function mutate(db,fn){
    const ensured=await ensure(db);
    if(!ensured.ok)return {ok:false,error:ensured.error||"INQ_INSTANCE"};
    return tickMutate(db,fn);
  }

  function authBlocked(desc,cx,cy){
    const b=desc&&desc.state&&desc.state.blockedCells;
    return !!(b&&b[Math.floor(cx)+":"+Math.floor(cy)]);
  }
  function freeCellNear(desc,taken,cx,cy){
    const gw=Number(desc&&desc.state&&desc.state.gridW)||159,
      gh=Number(desc&&desc.state&&desc.state.gridH)||149;
    for(let r=0;r<=6;r++){
      for(let oy=-r;oy<=r;oy++)for(let ox=-r;ox<=r;ox++){
        if(Math.max(Math.abs(ox),Math.abs(oy))!==r)continue;
        const x=cx+ox,y=cy+oy;
        if(x<0||y<0||x>=gw||y>=gh)continue;
        if(taken.has(x+":"+y)||authBlocked(desc,x,y))continue;
        return {cx:x,cy:y};
      }
    }
    return null;
  }

  function joinMutator(entries){
    return (desc,now)=>{
      const auth=desc&&desc.authority;if(!auth)return {state:desc};
      auth.players=auth.players||[];
      const gw=Number(auth.gridW)||159,gh=Number(auth.gridH)||149;
      const have=new Set(auth.players.map((pl)=>String(pl&&pl.id)));
      const taken=new Set();
      for(const pl of auth.players)
        taken.add(Math.floor(Number(pl&&pl.cx)||0)+":"+Math.floor(Number(pl&&pl.cy)||0));
      for(const ent of entries){
        if(have.has(String(ent.id)))continue;
        let cell={cx:ent.cx,cy:ent.cy};
        if(taken.has(cell.cx+":"+cell.cy)||authBlocked(desc,cell.cx,cell.cy))
          cell=freeCellNear(desc,taken,cell.cx,cell.cy)||cell;
        taken.add(cell.cx+":"+cell.cy);
        auth.players.push({
          id:String(ent.id),p:ent.p,hp:ent.p.hp,mp:ent.p.mp,
          accountId:Number(ent.accountId),
          partyKey:"inq:"+Number(ent.accountId),
          cx:cell.cx,cy:cell.cy,x:(cell.cx+.5)/gw,y:(cell.cy+.5)/gh,dir:"s",
          _inqTeleAt:Number(now)||0,
        });
        have.add(String(ent.id));
      }
      if(engine.materializeAuthority)desc=engine.materializeAuthority(desc);
      return {state:desc,characters:[]};
    };
  }

  function leaveMutator(accountId){   /* accountId==null → drena TODOS */
    return (desc,now)=>{
      const auth=desc&&desc.authority;if(!auth)return {state:desc};
      const keep=[],out=[];
      for(const pl of auth.players||[]){
        if(accountId==null||
          Number(pl&&(pl.accountId||(pl.p&&pl.p.accountId))||0)===Number(accountId))out.push(pl);
        else keep.push(pl);
      }
      auth.players=keep;
      const characters=out.map((pl)=>{
        const p=pl.p||{};
        return {id:Number(pl.id),data:JSON.stringify(p),
          level:Number(p.level)||1,voc:p.voc,
          hp:Number(p.hp)||0,mp:Number(p.mp)||0,
          max_hp:engine.maxStats?engine.maxStats(p).hp:0,
          max_mp:engine.maxStats?engine.maxStats(p).mp:0,taskKills:null};
      });
      if(engine.materializeAuthority)desc=engine.materializeAuthority(desc);
      return {state:desc,characters};
    };
  }

  function charsOfAccount(accountId){
    const hot=instanceId?cacheGet(instanceId):null;
    const players=(hot&&hot.descriptor&&hot.descriptor.authority
      &&hot.descriptor.authority.players)||[];
    return players
      .filter((pl)=>Number(pl&&(pl.accountId||(pl.p&&pl.p.accountId))||0)===Number(accountId))
      .map((pl)=>Number(pl.id));
  }

  async function enter(db,acc,body){
    const throneId=String(body&&body.throne||"");
    const throne=THRONES[throneId];
    if(!throne||throne.locked)
      return {code:400,body:{ok:false,error:"INQ_THRONE",msg:"Trono indisponível"}};
    if(shareByAccount.has(Number(acc.id)))
      return {code:409,body:{ok:false,error:"INQ_ALREADY_IN",msg:"Sua conta já está na Inquisition"}};
    /* Acesso no nível da CONTA: qualquer char que destravou o trono
     * libera a quest para todos os personagens da conta. Sem char_ids →
     * a party inteira entra (vivos, nível MIN_LEVEL+, até MAX_CHARS);
     * char_ids explícito segue validado char a char (dead/level). */
    const all=(await db.charactersOf(acc.id)).map((c)=>{
      let data=c.data;
      if(typeof data==="string"){try{data=JSON.parse(data);}catch(e){data={};}}
      return {character:c,data:data&&typeof data==="object"?data:{}};
    });
    if(!all.length)
      return {code:400,body:{ok:false,error:"INQ_CHARS",msg:"A conta não tem personagens"}};
    if(!all.some((e)=>(e.data.bossAccess||{})[throne.access]))
      return {code:403,body:{ok:false,error:"INQ_ACCESS",
        msg:`Nenhum personagem da conta tem acesso a ${throne.name}`}};
    const wanted=(Array.isArray(body&&body.char_ids)?body.char_ids:[])
      .map(Number).filter(Number.isSafeInteger);
    const entries=[];
    for(const e of all){
      const character=e.character,cid=Number(character.id);
      if(wanted.length&&!wanted.includes(cid))continue;
      const level=Math.max(1,Number(character.level)||Number(e.data.level)||1);
      const alive=Number(character.hp)>0;
      if(wanted.length){
        if(!alive)
          return {code:403,body:{ok:false,error:"INQ_DEAD",
            msg:`${character.name||"Personagem"} está morto — reviva no templo`}};
        if(level<MIN_LEVEL)
          return {code:403,body:{ok:false,error:"INQ_LEVEL",
            msg:`${character.name||"Personagem"} precisa ser nível ${MIN_LEVEL}+`}};
      }else if(!alive||level<MIN_LEVEL)continue;
      const data=cloneJson(e.data);
      data.id=String(character.id);
      data.name=character.name||data.name;
      data.voc=character.voc||data.voc;
      data.level=level;
      data.gold=Math.max(0,Math.floor(Number(acc.gold)||0));
      data.vipUntil=Math.max(0,Math.floor(Number(acc.vip_until)||0));
      data.accountId=Number(acc.id);
      const max=engine.maxStats?engine.maxStats(data):{hp:data.hp,mp:data.mp};
      if(!(data.hp>0))data.hp=max.hp;
      if(!(data.mp>=0))data.mp=max.mp;
      entries.push({id:character.id,accountId:Number(acc.id),p:data,
        cx:throne.entry.x,cy:throne.entry.y});
      if(entries.length>=MAX_CHARS)break;
    }
    if(!entries.length)
      return {code:400,body:{ok:false,error:"INQ_CHARS",
        msg:`Nenhum personagem apto — precisa ser nível ${MIN_LEVEL}+ e vivo`}};
    const ensured=await ensure(db);
    if(!ensured.ok)return {code:500,body:{ok:false,error:"INQ_INSTANCE",
      msg:"A instância da Inquisition não está disponível"}};
    /* A instância própria da conta morre antes de entrar (extração terminal
     * pelo caminho normal — pouch/loot vão para o save). */
    if(typeof opts.endOwnActiveInstance==="function")
      await opts.endOwnActiveInstance(acc.id,"inquisition-enter");
    const r=await mutate(db,joinMutator(entries));
    if(!r.ok)return {code:409,body:{ok:false,error:"INQ_JOIN",
      msg:"Falha ao entrar na Inquisition — tente de novo"}};
    shareByAccount.set(Number(acc.id),{ownerAccountId:hostAccountId,instanceId});
    markViewer(hostAccountId,instanceId);
    return {code:200,body:{ok:true,instanceId,throne:throneId}};
  }

  async function leave(db,acc){
    if(!shareByAccount.has(Number(acc.id)))
      return {code:200,body:{ok:true,alreadyOut:true}};
    shareByAccount.delete(Number(acc.id));
    try{await mutate(db,leaveMutator(acc.id));}catch(e){
      console.error("[inquisition] leave:",e&&e.message);}
    return {code:200,body:{ok:true}};
  }

  function stateFor(acc){
    const aid=Number(acc&&acc.id||0);
    const share=shareByAccount.get(aid)||null;
    const hot=instanceId?cacheGet(instanceId):null;
    const players=(hot&&hot.descriptor&&hot.descriptor.authority
      &&hot.descriptor.authority.players)||[];
    return {ok:true,
      instanceId:share?share.instanceId:null,bound:!!share,
      online:players.length,
      charsInside:charsOfAccount(aid),
      minLevel:MIN_LEVEL,maxChars:MAX_CHARS,
      rewards:INQ_REWARDS,rewardPicks:INQ_REWARD_PICKS,
      completeAccess:INQ_COMPLETE_ACCESS,questId:INQ_QUEST_ID,
      thrones:THRONE_ORDER.map((id)=>{
        const t=THRONES[id];
        return {id,name:t.name,icons:t.icons,locked:!!t.locked,
          access:t.access||null,unlock:t.unlock||null,
          monsters:t.locked?[]:throneMonsters(id),
          inside:t.locked?0:throneInside(players,id)};
      })};
  }

  function onlineCount(){
    const hot=instanceId?cacheGet(instanceId):null;
    return ((hot&&hot.descriptor&&hot.descriptor.authority
      &&hot.descriptor.authority.players)||[]).length;
  }

  /* Resgate das recompensas finais: personagem com INQ_COMPLETE_ACCESS
   * escolhe 1..INQ_REWARD_PICKS slugs de INQ_REWARDS — acumulado em
   * p.quests[INQ_QUEST_ID].rewards. Os itens vão para o Reward Chest
   * (mesmo bundle da quest — retirável em qualquer chest). */
  async function chooseRewards(db,body){
    const acc=await db.findAccountByToken(body&&body.token);
    if(!acc)return {code:401,body:{ok:false,msg:"Sessão inválida"}};
    const charId=Number(body&&body.char_id);
    if(!Number.isSafeInteger(charId)||charId<=0)
      return {code:400,body:{ok:false,error:"INQ_NO_CHAR",msg:"Personagem inválido"}};
    const character=await db.findCharacter(charId);
    if(!character||Number(character.account_id)!==Number(acc.id))
      return {code:403,body:{ok:false,error:"INQ_CHAR",msg:"Personagem não pertence à conta"}};
    let p=character.data;
    if(typeof p==="string"){try{p=JSON.parse(p);}catch(e){p={};}}
    p=p&&typeof p==="object"?p:{};
    /* Coleta de estágio da outfit Demonhunter (0=base, 1/2=addons): cada
     * estágio pede o acesso do degrau correspondente — Ungrezz libera a
     * base, Ushuriel o addon 1, finalizar a quest o addon 2. Cobre chars
     * que não estavam na sala no kill automático. */
    if(body&&body.outfit!=null){
      const stage=Math.max(0,Math.min(2,Math.floor(Number(body.outfit)||0)));
      const need=stage===0?THRONES["demon-forge"].access
        :stage===1?USHURIEL.access:INQ_COMPLETE_ACCESS;
      if(!(p.bossAccess&&p.bossAccess[need]))
        return {code:403,body:{ok:false,error:"INQ_OUTFIT_LOCKED",
          msg:`${character.name||"Personagem"} ainda não desbloqueou esse estágio.`}};
      const oid="demon-hunter-"+(p.sexo==="f"?"f":"m");
      p.wardrobe=p.wardrobe||{outfits:{},mounts:{}};
      p.wardrobe.outfits=p.wardrobe.outfits||{};
      const cur=Math.max(0,Number(p.wardrobe.outfits[oid])||0);
      if(cur<stage)p.wardrobe.outfits[oid]=stage;
      const olevel=Math.max(1,Math.floor(Number(p.level)||Number(character.level)||1));
      const ovoc=String(p.voc||character.voc||"none");
      await db.updateCharacter(character.id,ovoc,olevel,p,{});
      return {code:200,body:{ok:true,outfit:Math.max(cur,stage)}};
    }
    if(!(p.bossAccess&&p.bossAccess[INQ_COMPLETE_ACCESS]))
      return {code:403,body:{ok:false,error:"INQ_NOT_FINISHED",
        msg:`${character.name||"Personagem"} ainda não finalizou a Inquisition`}};
    const qs=(p.quests&&p.quests[INQ_QUEST_ID])||{};
    const claimed=Array.isArray(qs.rewards)
      ?qs.rewards.map(String).filter((s)=>INQ_REWARDS.includes(s)).slice(0,INQ_REWARD_PICKS):[];
    const left=INQ_REWARD_PICKS-claimed.length;
    const picks=[...new Set((Array.isArray(body&&body.rewards)?body.rewards:[])
      .map((s)=>String(s)).filter((s)=>INQ_REWARDS.includes(s)))];
    if(!picks.length||picks.length>left)
      return {code:400,body:{ok:false,error:"INQ_REWARDS",
        msg:`Escolha de 1 a ${left} recompensa${left===1?"":"s"}.`}};
    for(const slug of picks){
      if(engine.rewardChestAdd)engine.rewardChestAdd(p,slug,1,{
        bundleId:"quest-"+INQ_QUEST_ID+"-"+character.id,
        bossId:"inquisition",name:"The Inquisition",sprite:"ushuriel"});
      claimed.push(slug);
    }
    p.quests=p.quests||{};
    p.quests[INQ_QUEST_ID]=Object.assign({},qs,{rewards:claimed,
      completed:true,completedAt:Number(qs.completedAt)||Date.now()});
    const level=Math.max(1,Math.floor(Number(p.level)||Number(character.level)||1));
    const voc=String(p.voc||character.voc||"none");
    await db.updateCharacter(character.id,voc,level,p,{});
    return {code:200,body:{ok:true,rewards:claimed,picks:INQ_REWARD_PICKS}};
  }

  return {ensure,enter,leave,stateFor,chooseRewards,onlineCount,
    sharedForAccount:(accountId)=>shareByAccount.get(Number(accountId))||null,
    getInstanceId:()=>instanceId,getHostAccountId:()=>hostAccountId,
    THRONES};
}

module.exports={createInquisitionController,INQ_SPAWN_AREAS:SPAWN_AREAS,
  INQ_TELEPORTS:TELEPORTS,INQ_THRONES:THRONES,INQ_USHURIEL:USHURIEL,
  INQ_MIN_LEVEL:MIN_LEVEL,INQ_MAX_CHARS:MAX_CHARS,INQ_SYSTEM_LOGIN:SYSTEM_LOGIN,
  INQ_QUEST_ID:INQ_QUEST_ID,INQ_COMPLETE_ACCESS:INQ_COMPLETE_ACCESS,
  INQ_REWARD_PICKS:INQ_REWARD_PICKS,INQ_REWARDS:INQ_REWARDS,
  inqAreasInSync,syncInqAreasMutator};
