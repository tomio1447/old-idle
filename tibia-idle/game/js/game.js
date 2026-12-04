/*
 * game.js — loop principal, save/load, ganhos offline e bootstrap
 */
"use strict";

// DEBUG temporário: contadores de procs da Exaltation Forge na tela
window.FORGE_DEBUG_COUNT = { fatal: 0, momentum: 0, ruse: 0, transcendence: 0 };

const SAVE_KEY = "tibia-idle-save-v1";
const CHARACTERS_KEY = "tibia-idle-characters-v1";
const ACTIVE_CHARACTER_KEY = "tibia-idle-active-character-v1";
const AUTOLOGIN_KEY = "tibia-idle-autologin-v1";
const INSTANCE_SESSION_KEY = "tibia-idle-active-instance-v1";
const FULL_STAMINA_SECONDS = 15 * 3600;

const G = {
  p: null,
  combat: null,
  training: null,
  renderer: null,
  last: 0,
  autoScroll: true,
  paused: false,
  sellTimer: 0,
  saveTimer: 0,
  tickAcc: 0,
  cityRegenHp: 0,
  cityRegenMp: 0,
  manaTrainAcc: 0,
};

/* ------------------------------------------------------------ save */
function characterId(p) {
  if (!p.id) p.id = "char-" + Date.now() + "-" + Math.random().toString(36).slice(2, 7);
  return p.id;
}

function readRoster() {
  try {
    const raw = localStorage.getItem(CHARACTERS_KEY);
    const d = raw ? JSON.parse(raw) : {};
    return d && typeof d === "object" ? d : {};
  } catch (e) { return {}; }
}

function writeRoster(roster) {
  localStorage.setItem(CHARACTERS_KEY, JSON.stringify(roster));
}

function saveCharacterToRoster(p) {
  if (!p) return false;
  const id = characterId(p);
  const roster = readRoster();
  p.lastSeen = Date.now();
  roster[id] = { v: 1, p: p };
  writeRoster(roster);
  localStorage.setItem(ACTIVE_CHARACTER_KEY, id);
  return true;
}

function getCharacters() {
  const roster = readRoster();
  return Object.keys(roster).map((id) => {
    const p = roster[id] && roster[id].p ? normalizePlayer(roster[id].p) : null;
    if (p) p.id = id;
    return p;
  }).filter(Boolean).sort((a, b) => (b.lastSeen || 0) - (a.lastSeen || 0));
}

function clearInstanceSession(reason,localOnly) {
  if (typeof AutoHunt !== "undefined") AutoHunt.terminal(reason);
  try { localStorage.removeItem(INSTANCE_SESSION_KEY); } catch (e) { /* sem storage */ }
  ONLINE_AUTH_LIVE_INST="";ONLINE_AUTH_LIVE_SEEN=new Set();
  if(!localOnly&&typeof accountApiConfigured==="function"&&accountApiConfigured()&&
     typeof accountEndInstance==="function"&&typeof sessionToken==="function")
    accountEndInstance(sessionToken(),reason||"cleared").catch(()=>{});
}

/* ---------------- instância QUEBRADA → reload de volta pro mapa ----------------
 * Quando a instância quebra (create nunca confirmado → watchdog 45s, ou
 * rejeição definitiva do create), o cooldown já fica protegido pelos gates
 * de engage — mas o jogador ainda caía no templo com a arena órfã. Aqui o
 * cliente marca o mapa quebrado, dá location.reload() e, no boot, re-entra
 * automaticamente no mesmo mapa com estado de cliente limpo.
 * Marker: {charId,kind,huntId,bossId,instanceMode,reason,at,attempts,
 * consumed}. `attempts` conta quebras do MESMO mapa (cap 5 re-entradas
 * automáticas — a 6ª quebra manda pro templo em vez de loopar reload). */
const BROKEN_INSTANCE_KEY = "tibia-idle-broken-instance-v1";
const BROKEN_INSTANCE_MAX_REENTRY = 5;
const BROKEN_INSTANCE_TTL_MS = 15 * 60 * 1000;
function markBrokenInstance(reason) {
  try {
    const c = G && G.combat;
    if (!c) return null;
    // Fluxos próprios ficam de fora: world boss (lobby), batalha PvP
    // (instância compartilhada) e quests (annihilator tem retorno próprio).
    if (c.pvpBattle || c.worldBoss || (c.boss && c.boss.worldBoss) || c.questId) return null;
    const huntId = c.huntId || null,
      bossId = c.boss && (c.boss.id || c.boss.slug) ? String(c.boss.id || c.boss.slug) : null;
    if (!huntId && !bossId) return null;
    const charId = G.p && G.p.id != null ? String(G.p.id) : null;
    let attempts = 1;
    try {
      const prev = JSON.parse(localStorage.getItem(BROKEN_INSTANCE_KEY) || "null");
      if (prev && prev.charId === charId && prev.huntId === huntId && prev.bossId === bossId &&
          Date.now() - (Number(prev.at) || 0) < BROKEN_INSTANCE_TTL_MS)
        attempts = (Number(prev.attempts) || 1) + 1;
    } catch (e) { /* marker anterior corrompido */ }
    if (attempts > BROKEN_INSTANCE_MAX_REENTRY) {
      try { localStorage.removeItem(BROKEN_INSTANCE_KEY); } catch (e) {}
      return null;
    }
    const marker = { v: 1, charId, kind: bossId ? "boss" : "hunt", huntId, bossId,
      instanceMode: c.instanceMode || (G.p && G.p.instanceMode) || "non-pvp",
      reason: String(reason || "broken"), at: Date.now(), attempts, consumed: false };
    localStorage.setItem(BROKEN_INSTANCE_KEY, JSON.stringify(marker));
    return marker;
  } catch (e) { return null; }
}
/* Marca + reload. Retorna true se o reload foi disparado — false cai no
 * fluxo antigo (templo) como antes. */
function reloadIntoBrokenInstance(reason) {
  const marker = markBrokenInstance(reason);
  if (!marker) return false;
  clearInstanceSession(reason || "instance-broken", true);
  try { localStorage.removeItem(INSTANCE_SESSION_KEY); } catch (e) {}
  /* O boot online só entra direto no personagem com o autoload armado — sem
   * ele o reload da instância quebrada caía na seleção de personagem e
   * parecia que o jogo tinha caído. Arma o char do marker + overlay de
   * loading até o reenterBrokenInstance voltar pro mapa. */
  if (marker.charId) {
    try { sessionStorage.setItem("tibia-idle-online-autoload", String(marker.charId)); } catch (e) {}
    try { sessionStorage.setItem(AUTOLOGIN_KEY, String(marker.charId)); } catch (e) {}
  }
  if (typeof armBootLoading === "function") armBootLoading("Recuperando instância...");
  try { location.reload(); } catch (e) {}
  return true;
}
/* No boot: se há marker fresco deste char, consome (consumed=true preserva
 * o contador de tentativas) e re-entra no mapa quebrado. */
function consumeBrokenInstanceReentry() {
  try {
    const marker = JSON.parse(localStorage.getItem(BROKEN_INSTANCE_KEY) || "null");
    if (!marker || marker.consumed) return null;
    if (Date.now() - (Number(marker.at) || 0) > BROKEN_INSTANCE_TTL_MS) {
      localStorage.removeItem(BROKEN_INSTANCE_KEY); return null;
    }
    const charId = G.p && G.p.id != null ? String(G.p.id) : null;
    if (!marker.charId || marker.charId !== charId) return null;
    marker.consumed = true;
    localStorage.setItem(BROKEN_INSTANCE_KEY, JSON.stringify(marker));
    return marker;
  } catch (e) { return null; }
}
function reenterBrokenInstance() {
  const marker = consumeBrokenInstanceReentry();
  if (!marker) return;
  const label = marker.kind === "boss" && typeof BOSS_DEFS !== "undefined" && BOSS_DEFS[marker.bossId]
    ? BOSS_DEFS[marker.bossId].name
    : (marker.huntId && typeof GAMEDATA !== "undefined" && GAMEDATA.hunts[marker.huntId]
        ? (GAMEDATA.hunts[marker.huntId].name || marker.huntId) : marker.huntId || marker.bossId);
  if (typeof toast === "function")
    toast(`A instância quebrou — voltando para <b>${label}</b>.`, "bad");
  addLog("info", `Instância quebrada detectada (<b>${marker.reason}</b>). Reentrando em <b>${label}</b>.`);
  if (marker.kind === "boss" && typeof startBoss === "function") {
    // Arbaziloth pede o modo de novo — o resto (incl. lobbies Mega/Pale)
    // resolve pelo próprio startBoss.
    if (marker.bossId === "arbaziloth" && typeof arbazilothPickMode === "function") {
      arbazilothPickMode(marker.bossId); return;
    }
    startBoss(marker.bossId); return;
  }
  if (marker.huntId && typeof startHunt === "function")
    startHunt(marker.huntId, marker.instanceMode || "non-pvp");
}

function combatSessionParticipants(c) {
  if (c && c.players && c.players.length) return c.players.filter((e) => e && e.p);
  return G.p ? [{ id:G.p.id, name:G.p.name, p:G.p }] : [];
}

/* Persiste a instância, não apenas o personagem. O mapa/efeitos são
 * reconstruídos no reload; entidades, HP, cooldowns, waves e mecânicas do
 * boss permanecem no snapshot. Assim fechar o navegador equivale a deixar
 * a aba oculta, em vez de teleportar a party para a cidade. */
function persistActiveInstance() {
  const c=G.combat;
  // Batalha PvP: a autoridade compartilhada é a fonte de verdade. Espelhar 40
  // personagens das duas guilds no localStorage estourava a quota (e
  // gravava chars rivais no roster local da conta).
  if(c&&c.pvpBattle)return null;
  if(!c||c.instanceFinished||c.bossDefeated){clearInstanceSession(c&&c.bossDefeated?"boss-defeated":"finished");return null;}
  const savedAt=Date.now(),participants=combatSessionParticipants(c);
  if(c.huntMap&&typeof mapBlockKeys==="function"){
    c.blockedCells={};
    for(const key of mapBlockKeys(c))c.blockedCells[key]=true;
  }
  const descriptor={
    v:1,savedAt,startedAt:c.instanceStartedAt||(c.instanceStartedAt=savedAt),
    kind:c.questId?"quest":(c.boss?"boss":"hunt"),huntId:c.huntId||null,
    bossId:c.boss&&c.boss.id?c.boss.id:(c.questId&&typeof QUEST_DEFS!=="undefined"&&QUEST_DEFS[c.questId]?QUEST_DEFS[c.questId].boss:null),
    questId:c.questId||null,
    instanceMode:c.instanceMode||(G.p&&G.p.instanceMode)||"non-pvp",
    activeCharacterId:G.p&&G.p.id?String(G.p.id):null,
    members:participants.map((ent)=>({
      id:String(ent.id||ent.p.id||""),p:ent.p,
      hp:ent.p.hp,mp:ent.p.mp,
    })),
    // Baseline do modal "Enquanto você esteve fora": snapshot do stats do
    // analyzer + nível/XP de cada membro neste checkpoint. Na retomada, o
    // diff contra o estado avançado (worker/ticks locais) vira o resumo do
    // que a sessão rendeu com a aba fechada. Serializado junto com o
    // descriptor — cada save sobrescreve a baseline do último checkpoint.
    awayBaseline:{
      stats:c.stats?{
        kills:c.stats.kills,exp:c.stats.exp,gold:c.stats.gold,
        deaths:c.stats.deaths,blessCost:c.stats.blessCost,
        supplyCost:c.stats.supplyCost,
        loot:c.stats.loot,supplyUsed:c.stats.supplyUsed,monsters:c.stats.monsters,
      }:null,
      members:participants.map((ent)=>({
        id:String(ent.id||ent.p.id||""),level:ent.p.level,exp:ent.p.exp,
      })),
    },
  };
  try {
    const state=JSON.parse(JSON.stringify(c,(key,value)=>{
      // Shared references (c.player também está em c.players) são válidas e
      // devem ser duplicadas pelo JSON.stringify. Remova apenas ciclos reais.
      // damageTrack/takenTrack: só cliente (rederivados dos eventos); se
      // persistirem no checkpoint, o tick online reenvia o snapshot e zera
      // o acumulado da sessão no analyser.
      if(key==="huntMap"||key==="events"||key==="randomFn"||key==="raf"||
         key==="_authorityDescriptor"||key==="_formationReservations"||
         key==="_mapBlockKeys"||key==="_mapBlockMap"||
         key==="_scarlettPendingDirs"||key==="_scarlettPendingDir"||
         key==="_scarlettPendingAt"||key==="_scarlettPendingPressAuth"||
         key==="damageTrack"||key==="takenTrack")return undefined;
      if(key==="target")return value&&value.id?{__targetId:String(value.id)}:null;
      return typeof value==="function"?undefined:value;
    }));
    descriptor.state=state;
  } catch(error) {
    console.warn("[idle] snapshot compacto da instância",error);
  }
  try {
    localStorage.setItem(INSTANCE_SESSION_KEY,JSON.stringify(descriptor));
  } catch(error) {
    // Quota reduzida: ainda guarda membros + identidade para recriar a arena.
    delete descriptor.state;
    try { localStorage.setItem(INSTANCE_SESSION_KEY,JSON.stringify(descriptor)); }
    catch(e){console.warn("[idle] não foi possível persistir a instância",e);return null;}
  }
  // Online: o servidor é a fonte de verdade; localStorage fica somente como
  // espelho de emergência/migração de versões anteriores.
  if(typeof accountApiConfigured==="function"&&accountApiConfigured()&&
     typeof accountSaveInstance==="function"&&typeof sessionToken==="function")
    accountSaveInstance(sessionToken(),descriptor).catch(()=>{});
  // Saves dos aliados acompanham o snapshot sem trocar o personagem ativo.
  if(participants.length>1){
    try{
      const roster=readRoster(),active=descriptor.activeCharacterId;
      for(const ent of participants){
        const id=String(ent.id||ent.p.id||"");if(!id)continue;
        ent.p.lastSeen=savedAt;roster[id]={v:1,p:ent.p};
      }
      writeRoster(roster);if(active)localStorage.setItem(ACTIVE_CHARACTER_KEY,active);
    }catch(error){console.warn("[idle] falha ao salvar party da instância",error);}
  }
  return descriptor;
}

function instanceIncludesCharacter(instance,id){
  return !!(instance&&Array.isArray(instance.members)&&
    instance.members.some((member)=>String(member&&member.id)===String(id)));
}

/* Atualiza somente quem está sendo controlado no espelho local da instância.
 * Não serializa nem recria o combate: a troca em party precisa preservar o
 * runtime compartilhado que já está em execução. */
function setActiveInstanceCharacter(id){
  const activeId=String(id||"");
  if(!activeId)return false;
  try{
    const raw=localStorage.getItem(INSTANCE_SESSION_KEY);
    if(!raw)return false;
    const session=JSON.parse(raw);
    if(!instanceIncludesCharacter(session,activeId))return false;
    session.activeCharacterId=activeId;
    localStorage.setItem(INSTANCE_SESSION_KEY,JSON.stringify(session));
    return true;
  }catch(error){
    console.warn("[idle] falha ao atualizar personagem ativo da instância",error);
    return false;
  }
}

function readInstanceSession() {
  try{
    const raw=localStorage.getItem(INSTANCE_SESSION_KEY);if(!raw)return null;
    const session=JSON.parse(raw);
    if(!session||session.v!==1||!session.savedAt||
       (session.kind!=="hunt"&&session.kind!=="boss"))return null;
    if(session.kind==="hunt"&&(!session.huntId||!GAMEDATA.hunts[session.huntId]))return null;
    return session;
  }catch(error){console.warn("[idle] sessão de instância inválida",error);return null;}
}

function restoreCombatSessionState(fresh,session){
  const raw=session.state;if(!raw)return fresh;
  const c=raw;
  c.hunt=fresh.hunt;c.huntMap=fresh.huntMap;c.boss=fresh.boss;
  c.worldBoss=!!(fresh.worldBoss||(fresh.boss&&fresh.boss.worldBoss)||c.worldBoss);
  // Preserva eventos do servidor (modo online). O step() do authoritative
  // engine gera eventos de dano/cura que drainEvents() processa em floaters.
  c.events=Array.isArray(c.events)?c.events:[];c.delayedHits=c.delayedHits||[];c.pendingSpawns=c.pendingSpawns||[];
  // Reserva de formação é estado transitório com chaves de objeto (Map).
  // JSON antigo a transformava em `{}`; recriá-la também limpa referências
  // para entidades anteriores ao reload.
  c._formationReservations=new Map();
  if(c.players&&c.players.length){
    c.players=c.players.map((ent)=>{
      if(ent.p)ent.p=normalizePlayer(ent.p);
      ent.id=ent.id||(ent.p&&ent.p.id);ent.name=ent.name||(ent.p&&ent.p.name);return ent;
    });
    const activeId=String(session.activeCharacterId||"");
    c.player=c.players.find((ent)=>String(ent.id)===activeId)||c.players.find((ent)=>ent.p&&ent.p.hp>0)||c.players[0];
    if(c.player&&c.player.p)G.p=c.player.p;
  }
  const findTarget=(id)=>c.players&&c.players.find((ent)=>String(ent.id)===String(id));
  const hydrateMob=(mob)=>{
    if(!mob)return mob;
    // Sempre usa o def completo do GAMEDATA local. O servidor envia um
    // def compacto (só name/race/element) para reduzir o tamanho do
    // snapshot; o cliente precisa do def completo para renderização.
    mob.def=(GAMEDATA.monsters&&GAMEDATA.monsters[mob.slug])||mob.def||{};
    if(mob.target&&mob.target.__targetId)mob.target=findTarget(mob.target.__targetId)||null;
    return mob;
  };
  c.mobs=(c.mobs||[]).map(hydrateMob);
  for(const pending of c.pendingSpawns)pending.mob=hydrateMob(pending.mob);
  if(c.greed)c.greed.randomFn=Math.random;
  if(c.hatred){c.hatred.randomFn=Math.random;delete c.hatred.renderKey;if(!c.players)c._hatredPlayer=G.p;}
  if(c.scarlett)c.scarlett.raf=0;
  if(c.spite){c.spite.randomFn=Math.random;delete c.spite.renderKey;}
  if(c.malice){c.malice.randomFn=Math.random;delete c.malice.renderKey;}
  if(c.mega){c.mega.randomFn=Math.random;delete c.mega.renderKey;}
  return c;
}

function resumeIdleInstance(session){
  return new Promise((resolve)=>{
    const activeId=String(session.activeCharacterId||"");
    const member=(session.members||[]).find((m)=>String(m.id)===activeId)||(session.members||[])[0];
    if(member&&member.p){G.p=normalizePlayer(member.p);G.p.id=member.id||G.p.id;}
    const boss=session.kind==="boss"&&typeof BOSS_DEFS!=="undefined"?BOSS_DEFS[session.bossId]:null;
    let hunt=boss?bossArenaDefinition(boss):GAMEDATA.hunts[session.huntId];
    // Batalha PvP de guild: arena virtual a partir do mapa de guerra da instância.
    const pvpArena=session.kind==="pvp"&&typeof pvpArenaHunt==="function"?pvpArenaHunt(session):null;
    if(session.kind==="pvp")hunt=pvpArena;
    // Quest: criar um hunt definition virtual a partir do QUEST_DEFS
    let questDef=null;
    if(session.kind==="quest"&&typeof QUEST_DEFS!=="undefined"){
      const sessionQuestId=session.questId||(session.state&&session.state.questId)||null;
      questDef=QUEST_DEFS[sessionQuestId]||Object.values(QUEST_DEFS).find(q=>q.boss===session.bossId);
      if(questDef){
        hunt={
          id:"quest-"+questDef.id,name:questDef.name,
          otbm:questDef.otbm,otbmFloor:questDef.otbmFloor,
          otbmFovBounds:questDef.otbmFovBounds,
          otbmFovWidth:questDef.otbmFovWidth,otbmFovHeight:questDef.otbmFovHeight,
          otbmRuntimeWidth:questDef.otbmRuntimeWidth,otbmRuntimeHeight:questDef.otbmRuntimeHeight,
          otbmSpawn:questDef.otbmSpawn,walkFloors:questDef.walkFloors,
          noFovBound:questDef.noFovBound,
          monsters:questDef.waveMonsters||[],level:questDef.level||1,
        };
      }
    }
    if((session.kind==="boss"&&!boss)||(session.kind==="hunt"&&!hunt)||(session.kind==="quest"&&!hunt)||
       (session.kind==="pvp"&&!hunt)){
      clearInstanceSession();resolve({resumed:false,ended:true});return;
    }
    G.p.hunt=session.kind==="hunt"?session.huntId:null;
    G.p.instanceMode=session.kind==="quest"?"quest":(session.kind==="boss"?"boss":session.instanceMode);
    G.inCity=false;
    G.huntMapReady=false;
    if(typeof beginMapLoading==="function")beginMapLoading(`Retomando ${boss?boss.name:hunt.name}...`);
    let done=false,watchdog=null;
    const build=()=>{
      if(done)return;done=true;if(watchdog)clearTimeout(watchdog);
      try{
        const fresh=boss?newBossCombat(G.p,boss):pvpArena?newCombat(G.p,null,"pvp",{hunt:pvpArena,skipParty:true}):
          newCombat(G.p,session.huntId,session.instanceMode,questDef?{hunt:hunt}:undefined);
        if(typeof markHuntMapReady==="function")markHuntMapReady();
        else G.huntMapReady=true;
        if(!boss&&!session.state&&!questDef&&!pvpArena){
          spawnWave(fresh,G.p);
          for(const pending of fresh.pendingSpawns||[])pending.startedAt=session.savedAt;
        }
        G.combat=restoreCombatSessionState(fresh,session);
        if(questDef)G.combat.questId=questDef.id;
        // A intro da annihilator dispara por evento no start — em instância
        // retomada o init não re-emite; reabre uma vez por sessão.
        if(questDef&&questDef.id==="annihilator"&&!window.__annIntroShown){
          window.__annIntroShown=true;
          if(typeof openAnnihilatorIntro==="function")openAnnihilatorIntro();
        }
        G.p.hunt=session.kind==="hunt"?session.huntId:null;
        G.p.instanceMode=session.kind==="quest"?"quest":(session.kind==="boss"?"boss":session.instanceMode);
        // O worker já reivindicou intervalos completos sem lease. Soma o
        // pequeno residual após o último checkpoint e aplica cada período uma
        // única vez no mesmo motor de combate usado pela aba ativa.
        const workerElapsed=Math.max(0,Number(session.workerElapsedMs)||0);
        const residual=Math.max(0,Date.now()-session.savedAt);
        const elapsed=workerElapsed+residual,startAt=session.savedAt-workerElapsed;
        delete session.workerElapsedMs;delete session.workerCheckpointAt;
        // Snapshot autoritativo já foi avançado pelo mesmo núcleo no servidor.
        const result=(session.authority||G.instanceReconnectPending)?{processed:0,
          ended:!!(session.authority&&session.authority.ended),
          reason:session.authority&&session.authority.terminalReason||null}:
          advanceIdleInstance(elapsed,startAt,{silent:true});
        if(G.combat){
          if(!(boss&&boss.worldBoss)&&!pvpArena)persistActiveInstance();
          G.inCity=false;
        }
        // Diff do período fora: baseline do último checkpoint × stats
        // avançados (worker ou replay local). O startRuntime exibe o modal
        // "Enquanto você esteve fora" quando houve rendimento.
        const away=(G.combat&&typeof computeAwayDiff==="function")
          ?computeAwayDiff(session.awayBaseline,G.combat):null;
        resolve({resumed:!!G.combat,ended:result.ended,elapsed,away});
      }catch(error){
        console.error("[idle] falha ao retomar instância",error);clearInstanceSession();G.combat=null;G.inCity=true;
        /* Instância remota que quebra o resume toda vez prendia a conta num
         * ciclo: login → fetch → throw → cidade → próximo login repete.
         * Encerra no servidor de uma vez — progresso já foi checkpointado. */
        if(session.authority&&typeof accountEndInstance==="function"&&
           typeof sessionToken==="function")
          accountEndInstance(sessionToken(),"resume-failed").catch(()=>{});
        resolve({resumed:false,ended:true,error});
      }
      /* Cortina de fumaça: o overlay só sai quando a arena e as sprites de
       * TODA criatura viva do combate restaurado estiverem carregadas — adds
       * de mecânica e o pendingBoss segurado fora de mobs não constam em
       * hunt.monsters. Sem isso a tela revelava a instância com sprites
       * pipocando — o "carregamento quebrado" reportado. */
      let _assets=Promise.resolve();
      if(G.combat&&hunt&&typeof preloadHuntMapAssets==="function"){
        const _slugs=new Set(hunt.monsters||[]);
        for(const _m of (G.combat.mobs||[]))if(_m&&_m.slug)_slugs.add(_m.slug);
        for(const _sp of (G.combat.pendingSpawns||[]))
          if(_sp&&_sp.mob&&_sp.mob.slug)_slugs.add(_sp.mob.slug);
        for(const _st of [G.combat.bo,G.combat.ag,G.combat.mega].filter(Boolean))
          if(_st.pendingBoss&&_st.pendingBoss.slug)_slugs.add(_st.pendingBoss.slug);
        _assets=preloadHuntMapAssets(Object.assign({},hunt,{monsters:[..._slugs]}),
          "Preparando "+(boss?boss.name:hunt.name));
      }
      Promise.resolve(_assets).finally(()=>{
        if(typeof finishMapLoading==="function")finishMapLoading();
      });
    };
    watchdog=setTimeout(build,7000);
    try{
      if(hunt&&hunt.otbm&&typeof huntMapFromOtbmAsync==="function")huntMapFromOtbmAsync(hunt,build);
      else setTimeout(build,0);
    }catch(error){console.warn("[idle] mapa da instância salva falhou",error);build();}
  });
}

/* Auto-save no ON-ADVANCE: toda vez que uma skill, magic level ou level
 * sobe, agenda um save() em debounce (~2s) — lote de avanços simultâneos
 * (skill+shield+ml+level na mesma kill) vira um único save. Cobre o save
 * local (roster/localStorage), o checkpoint da instância online
 * (persistActiveInstance) e o save do personagem fora de combate. */
let _advanceSaveTimer=null;
function markAdvanceSave(){
  if(_advanceSaveTimer)return;
  _advanceSaveTimer=setTimeout(()=>{
    _advanceSaveTimer=null;
    try{save();}catch(e){}
  },2000);
}
window.markAdvanceSave=markAdvanceSave;

function save() {
  if (!G.p) return false;
  try {
    if (typeof accountSetLootPouch === "function" && G.p.lootPouch) accountSetLootPouch(G.p.lootPouch);
    saveCharacterToRoster(G.p);
    const activeSession=G.combat?persistActiveInstance():null;
    if(!G.combat)clearInstanceSession(G.foreignInstance?"foreign-instance":"no-combat",!!G.foreignInstance);
    // mantém compatibilidade com saves antigos de 1 personagem
    localStorage.setItem(SAVE_KEY, JSON.stringify({
      v: 1, p: G.p,
      session: activeSession||null,
    }));
    // MODO ONLINE: envia o save para a API (MySQL) do personagem da conta
    if (typeof accountApiConfigured === "function" && accountApiConfigured() &&
        typeof accountSaveCharacter === "function") {
      const tok = sessionToken();
      // Nunca use apenas o seletor da sessão: durante uma troca ele pode já
      // apontar para o próximo card enquanto G.p ainda é o personagem atual.
      // O id do próprio save impede sobrescrever outro personagem da conta.
      const cid = G.p && G.p.id ? String(G.p.id) : sessionCharId();
      if(typeof accountCharacterCacheRead==="function"&&typeof accountCharacterCacheWrite==="function"){
        const cache=accountCharacterCacheRead();const summary=cache.find(c=>String(c.id)===String(cid));
        if(summary){summary.voc=G.p.voc;summary.level=G.p.level;summary.sex=G.p.sex;
          summary.outfit=G.p.outfit;summary.snapshot=G.p;accountCharacterCacheWrite(cache);}
      }
      // Durante combate online, /api/instance/tick já grava todos os membros
      // na mesma transação. Um autosave paralelo criaria conflito de versão.
      if(G.combat&&typeof onlineAuthorityCombat==="function"&&onlineAuthorityCombat()){
        // persistActiveInstance acima já enfileirou o checkpoint visual.
      }else if(G.combat&&G.combat.players&&G.combat.players.length>1&&
         typeof partyCombatSaveAll==="function")partyCombatSaveAll();
      else if (tok && cid) accountSaveCharacter(tok, cid, G.p).catch(() => {});
    }
    return true;
  } catch (e) {
    console.warn("falha ao salvar", e);
    return false;
  }
}

/* ---------- sessão online (token + personagem da conta) ---------- */
function sessionToken() {
  try { return sessionStorage.getItem("tibia-idle-token") || ""; } catch (e) { return ""; }
}
function sessionCharId() {
  try { return sessionStorage.getItem("tibia-idle-char") || ""; } catch (e) { return ""; }
}
function sessionAccount() {
  try {
    const raw = sessionStorage.getItem("tibia-idle-account");
    return raw ? JSON.parse(raw) : null;
  } catch (e) { return null; }
}

function load() {
  try {
    const roster = readRoster();
    // Migração única: soma o gold de todos os personagens locais e passa a
    // carteira para a conta. Depois p.gold vira um accessor compartilhado.
    if (typeof accountLoad === "function") {
      const acc = accountLoad();
      if (!acc.goldMigrated) {
        let total = acc.gold || 0;
        for (const id of Object.keys(roster)) { const raw = roster[id] && roster[id].p; if (raw) { total += Math.max(0, Math.floor(raw.gold || 0)); raw.gold = 0; } }
        acc.gold = total; acc.goldMigrated = true; accountSave(acc); writeRoster(roster);
      }
    }
    const active = localStorage.getItem(ACTIVE_CHARACTER_KEY);
    if (active && roster[active] && roster[active].p) {
      const p = normalizePlayer(roster[active].p);
      p.id = active;
      return p;
    }
    const ids = Object.keys(roster);
    if (ids.length) {
      const id = ids[0];
      localStorage.setItem(ACTIVE_CHARACTER_KEY, id);
      const p = normalizePlayer(roster[id].p);
      p.id = id;
      return p;
    }
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const d = JSON.parse(raw);
    if (!d || !d.p) return null;
    const p = normalizePlayer(d.p);
    saveCharacterToRoster(p);
    return p;
  } catch (e) { return null; }
}

/* Migracao: personagens criados antes do ajuste do set inicial (wiki
 * Dawnport/Rookgaard) ficaram sem backpack de 20 slots, torch e as armas
 * da vocacao. Concede o que faltar na mochila — sem tocar nos equipamentos.
 * Knights recebem o trio de armas do set graduate (sword/club/axe).
 * Idempotente: se a bag estiver cheia, o que nao couber tenta de novo no
 * proximo load; a flag so marca quando o personagem ja tem tudo. */
function grantMissingStarterItems(p) {
  if (!p || p._starterKitV2) return;
  if (typeof addItem !== "function") return;
  const has = (slug) => {
    if (p.equip) for (const s in p.equip) if (p.equip[s] && p.equip[s].item === slug) return true;
    return !!(p.bag && p.bag[slug]);
  };
  const kit = {
    knight: ["jagged-sword", "daramian-mace", "steel-axe"],
    druid: ["chiller", "spellbook-of-the-novice"],
    sorcerer: ["scorcher", "spellbook-of-the-novice"],
    paladin: ["bow"],
    monk: ["simple-jo-staff"],
  };
  const faltam = ["torch"].concat(kit[p.voc] || []).filter((slug) => !has(slug));
  let completo = true;
  for (const slug of faltam) {
    // item ainda nao registrado no GAMEDATA (ex.: scorcher/chiller do
    // supplies.js) — tenta de novo no proximo load em vez de marcar feito
    if (!GAMEDATA.items[slug] || !addItem(p, slug, 1)) completo = false;
  }
  // backpack de 20 slots so substitui a bag antiga — nunca rebaixa container
  if (!p.equip) p.equip = {};
  if (!p.equip.backpack || p.equip.backpack.item === "bag") {
    p.equip.backpack = { item: "backpack", count: 1 };
  }
  if (completo) p._starterKitV2 = true;
}

function normalizePlayer(p) {
  // Migracao: o quiver tinha um slot proprio inventado. No Tibia ele ocupa a
  // mao secundaria, entao saves antigos precisam mover o item para `shield`
  // e apagar o campo obsoleto, senao o personagem fica com dois quivers.
  if (p.equip && p.equip.quiver) {
    if (!p.equip.shield ||
        (GAMEDATA.items[p.equip.shield.item] || {}).t === "quiver") {
      p.equip.shield = p.equip.quiver;
    } else {
      // ja tinha escudo de verdade: o quiver volta para a mochila
      p.bag = p.bag || {};
      p.bag[p.equip.quiver.item] = (p.bag[p.equip.quiver.item] || 0) + 1;
    }
    delete p.equip.quiver;
  }
  p.config = Object.assign({
    healAt: 90,
    healSpellAt: 90,
    healItemAt: 60,
    manaAt: 50,
    healSpell: "",
    healSupply: "",
    manaSupply: "",
    useRunes: true,
    autoRestock: false,
    manaTrain: null,
    autoConjure: null,
    attackMode: "chase",
    kiteDistance: 3,
    shooterType: "auto",
    shooterSpell: "",
    shooterRune: "",
    hasteSpell: "",           // magia de velocidade escolhida no helper (vazia = nao usa)
    missionCollapsed: false,
    noPotions: false,          // Helper: "NÃO USAR POTIONS"
    pouchAutoSell: false,     // Loot Pouch: autoseller ligado/desligado (5 min VIP, 15 min FREE)
    spellAttack: true,
    autoRetreat: true,
    autoWalk: true,
    barMode: "bars",
    lootFilter: "all",
    refillArrow: "",
    refillBolt: "",
  }, p.config || {});
  // Migracao: o "mystic-dust" verde (poeira mistica criada antes do Canary)
  // foi removido. Saves antigos convertem o que tinham na lootPouch/mochila
  // para o Dust da Exaltation Forge (p.dust), respeitando o dustLimit.
  if (p.lootPouch && p.lootPouch["mystic-dust"]) {
    p.dust = Math.min(p.dustLimit || 100, (p.dust || 0) + p.lootPouch["mystic-dust"]);
    delete p.lootPouch["mystic-dust"];
  }
  if (p.bag && p.bag["mystic-dust"]) {
    p.dust = Math.min(p.dustLimit || 100, (p.dust || 0) + p.bag["mystic-dust"]);
    delete p.bag["mystic-dust"];
  }
  p.config.autoRestock = false;
  p.config.healSpellAt = Math.max(1, Math.min(99, parseInt(p.config.healSpellAt === undefined ? p.config.healAt : p.config.healSpellAt, 10) || 90));
  p.config.healItemAt = Math.max(1, Math.min(99, parseInt(p.config.healItemAt === undefined ? p.config.healAt : p.config.healItemAt, 10) || 60));
  p.config.healAt = Math.max(p.config.healSpellAt, p.config.healItemAt);
  // Migracao v2026.?? — cura unica vira HEAL CONDITION: lista de spells
  // com thresholds. Mantem compat com saves antigos (healSpell + healSpellAt).
  if (!Array.isArray(p.config.healSpells)) {
    const spells = [];
    if (p.config.healSpell && SPELLS && SPELLS[p.config.healSpell]) {
      spells.push({ id: p.config.healSpell, at: p.config.healSpellAt || p.config.healAt || 90 });
    }
    p.config.healSpells = spells;
  }
  // Garante objetos validos e at entre 1 e 99.
  p.config.healSpells = p.config.healSpells
    .filter((x) => x && x.id && SPELLS && SPELLS[x.id])
    .map((x) => ({ id: x.id, at: Math.max(1, Math.min(99, parseInt(x.at, 10) || 90)) }));
  p.config.kiteDistance = Math.max(1, Math.min(5, parseInt(p.config.kiteDistance, 10) || 3));
  // paladino sempre tem uma munição padrão selecionada
  if (p.voc === "paladin" && !p.config.refillArrow && !p.config.refillBolt)
    p.config.refillArrow = "arrow";
  p.bag = p.bag || {};
  /* CARGAS morreu: o contador p.supplies não existe mais — supplies são
   * itens reais (compra → bag, loot → pouch). Migra save antigo: cada
   * carga vira 1 unidade do item na mochila. A conversão antiga de
   * mana-fluid→mana-potion (update 15.25.3a4a52) roda antes de migrar. */
  if (p.supplies && typeof p.supplies === "object" && !Array.isArray(p.supplies)) {
    if ((p.supplies["mana-fluid"] || 0) > 0) {
      p.supplies["mana-potion"] = (p.supplies["mana-potion"] || 0) + p.supplies["mana-fluid"];
      delete p.supplies["mana-fluid"];
    }
    for (const slug in p.supplies) {
      const n = Math.max(0, Math.floor(Number(p.supplies[slug]) || 0));
      if (n && typeof GAMEDATA !== "undefined" && GAMEDATA.items && GAMEDATA.items[slug])
        p.bag[slug] = (p.bag[slug] || 0) + n;
    }
  }
  delete p.supplies;
  if (p.config.manaSupply === "mana-fluid") p.config.manaSupply = "mana-potion";
  // Sem seleção explícita = nenhuma potion de mana (jogador escolhe 1 no Helper).
  // Saves antigos sem o campo nascem desativados — não forçar mana-potion.
  if (p.config.manaSupply === undefined || p.config.manaSupply === null)
    p.config.manaSupply = "";
  // Saves antigos que selecionaram algo que deixou de existir nao podem
  // quebrar o motor de cura/mana.
  if (p.config.manaSupply && typeof SUPPLIES !== "undefined" && !SUPPLIES[p.config.manaSupply])
    p.config.manaSupply = "";
  if (p.config.healSupply && typeof SUPPLIES !== "undefined" && !SUPPLIES[p.config.healSupply])
    p.config.healSupply = "";
  if (p.config.manaSupply && typeof supplyAllowed === "function" && !supplyAllowed(p, p.config.manaSupply)) {
    // Potion selecionada ficou ilegal (nível/voc) — desativa; não auto-troca.
    p.config.manaSupply = "";
  }
  if (p.config.autoWalk === undefined) p.config.autoWalk = true;
  p.bagSlots = p.bagSlots || 20;
  p.itemInstances = Array.isArray(p.itemInstances) ? p.itemInstances : [];
  p.lootPouch = p.lootPouch || {};
  p.supplyStash = p.supplyStash || {};
  if (!p.config.autoSupplyStash || typeof p.config.autoSupplyStash !== "object") {
    p.config.autoSupplyStash = {};
  }
  p.lootConfig = p.lootConfig || { noCollect: [], noSell: [] };
  p.lootConfig.noCollect = p.lootConfig.noCollect || [];
  p.lootConfig.noSell = p.lootConfig.noSell || [];
  p.equip = p.equip || {};
  if (!p.equip.backpack) p.equip.backpack = { item: "bag", count: 1 };
  p.gold = Math.max(0, Math.floor(p.gold || 0));
  if (typeof bindAccountGold === "function") bindAccountGold(p);
  // Migracao da loot pouch: itens antigos dos personagens vao para a conta
  // uma unica vez. Se a conta ja tem conteudo (limpo ou preenchido), o
  // oldPouch do personagem e descartado para nao restaurar dados antigos.
  const oldPouch = p.lootPouch || {};
  p.lootPouch = p.lootPouch || {};
  if (typeof bindAccountLootPouch === "function") bindAccountLootPouch(p);
  // Charms: unlocks e pontos são DA CONTA (accessor igual gold/pouch);
  // só o assign p.charmRace continua por personagem.
  if (typeof bindAccountCharms === "function") bindAccountCharms(p);
  if (typeof accountSetLootPouch === "function") {
    const currentPouch = accountLootPouch() || {};
    if (Object.keys(oldPouch).length && !Object.keys(currentPouch).length) {
      accountSetLootPouch(oldPouch);
      p.lootPouch = oldPouch;
    } else {
      p.lootPouch = currentPouch;
    }
  }
  p.bank = p.bank || 0;
  p.promoted = !!p.promoted;
  p.promotedAt = p.promotedAt || null;
  p.missions = p.missions || {};
  p.bosses = p.bosses || {};
  // Contas criadas via login social e snapshots antigos podem vir sem o
  // bloco de skills — sem isso effSkill/gearStats quebram no render.
  p.skills = Object.assign({ fist: 10, sword: 10, axe: 10, club: 10, dist: 10, shield: 10 }, p.skills || {});
  p.skillTries = p.skillTries || {};
  p.ml = Math.max(0, Math.floor(Number(p.ml) || 0));
  p.manaSpent = Math.max(0, Math.floor(Number(p.manaSpent) || 0));
  p.instanceMode = p.instanceMode || null;
  if (!Number.isFinite(Number(p.stamina))) p.stamina = FULL_STAMINA_SECONDS;
  else p.stamina = Math.max(0, Math.min(FULL_STAMINA_SECONDS, Number(p.stamina)));
  // ultima instancia escolhida no modal da hunt (pre-selecao de UI)
  p.lastInstanceChoice = p.lastInstanceChoice || null;
  p.ammo = p.ammo || {};
  p.upgrades = p.upgrades || {};
  p.imbuements = p.imbuements || {};
  p.dummies = p.dummies || {};
  p.conditions = p.conditions || {};
  p.buffs = p.buffs || {};
  if (typeof ensureItemInstances === "function") ensureItemInstances(p);
  if (typeof ensurePrey === "function") ensurePrey(p);
  if (typeof ensureParty === "function") ensureParty(p);
  // Stances do update 15.25.3a4a52: posturas permanentes salvas junto ao
  // personagem (persistem apos logout, como no oficial).
  p.stances = p.stances || {};
  // Migracao: antes do 15.25 o Protector (utamo-tempo) era um BUFF
  // relancado pelo Helper. Vira stance ativa no save antigo.
  if (p.config.buff === "utamo-tempo") {
    p.stances["utamo-tempo"] = true;
    p.config.buff = null;
  }
  // Migracao: a Sharpshooter antiga (utito tempo san) foi SUBSTITUIDA
  // pela stance utori con. Se o jogador a usava como magia de suporte
  // recorrente, a stance equivalente ja nasce ligada.
  const mencionavaSharpshooter =
    p.config.buff === "utito-tempo-san" ||
    p.config.shooterSpell === "utito-tempo-san" ||
    (Array.isArray(p.config.attackSpells) &&
     p.config.attackSpells.indexOf("utito-tempo-san") !== -1) ||
    (Array.isArray(p.config.combo) && p.config.combo.some(
      (x) => x && x.kind === "spell" && x.id === "utito-tempo-san"));
  if (p.config.buff === "utito-tempo-san") p.config.buff = null;
  if (p.config.shooterSpell === "utito-tempo-san") p.config.shooterSpell = "";
  if (mencionavaSharpshooter && p.voc === "paladin" && p.level >= 20) {
    p.stances["utori-con"] = true;
  }
  // Magias removidas/substituidas pelo update saem das listas ofensivas
  // (combo e selecao antiga do Helper), senao o motor tenta lancar
  // fantasma. Stances nunca devem figurar como magia de rotacao.
  const REMOVIDAS_1525 = {
    "utito-tempo-san": 1,   // virou stance utori con
    "uteta-tio": 1,         // Mentor Other removida pelo update
  };
  if (Array.isArray(p.config.attackSpells)) {
    p.config.attackSpells = p.config.attackSpells.filter(
      (id) => !REMOVIDAS_1525[id] &&
              !(typeof SPELLS !== "undefined" && SPELLS[id] && SPELLS[id].stance));
  }
  if (Array.isArray(p.config.combo)) {
    for (let i = 0; i < p.config.combo.length; i++) {
      const slot = p.config.combo[i];
      if (slot && slot.kind === "spell" &&
          (REMOVIDAS_1525[slot.id] ||
           (typeof SPELLS !== "undefined" && SPELLS[slot.id] && SPELLS[slot.id].stance))) {
        p.config.combo[i] = null;
      }
    }
  }
  // Monk: harmonia acumulada e santuarios da quest "The Way of the Monk".
  // Saves feitos antes do sistema de Mantra nao tem esses campos.
  // barra de combo: cria a estrutura e migra a config antiga do shooter
  if (typeof ensureCombo === "function") ensureCombo(p);
  if (typeof migrateComboFromShooter === "function") migrateComboFromShooter(p);
  if (typeof CanaryVocation !== "undefined" && CanaryVocation.sanitizePlayerSpells
      && typeof SPELLS !== "undefined") {
    CanaryVocation.sanitizePlayerSpells(p, SPELLS);
  }
  // helper de rings/amulets e Magic Shield (saves antigos nascem desligados)
  if (typeof ensureAccessoryConfig === "function") ensureAccessoryConfig(p);
  if (typeof ensureCyclopedia === "function") ensureCyclopedia(p);
  p.harmony = Math.max(0, Math.min(5, p.harmony || 0));
  p.monkShrines = Math.max(0, Math.min(3, p.monkShrines || 0));
  if (!p.config.dummy) p.config.dummy = "exercise";
  migrateAmmoToCounter(p);   // saves antigos guardavam munição na bag
  if (typeof ensurePlayerCapacity === "function") ensurePlayerCapacity(p);
  ensureOutfit(p);
  grantMissingStarterItems(p);  // set inicial retroativo (chars pré-ajuste)
  if (typeof tutorialApplyHelperDefaults === "function") tutorialApplyHelperDefaults(p);
  return p;
}

function wipeSave() {
  // remove o personagem atual do roster, não só o save legado
  const id = G.p ? characterId(G.p) : localStorage.getItem(ACTIVE_CHARACTER_KEY);
  if (id) {
    const roster = readRoster();
    delete roster[id];
    writeRoster(roster);
    const rest = Object.keys(roster);
    if (rest.length) localStorage.setItem(ACTIVE_CHARACTER_KEY, rest[0]);
    else localStorage.removeItem(ACTIVE_CHARACTER_KEY);
  }
  localStorage.removeItem(SAVE_KEY);
  clearInstanceSession("character-reset",!!G.foreignInstance);
  try { sessionStorage.removeItem(AUTOLOGIN_KEY); } catch (e) {}
  location.reload();
}

/* ------------------------------------------------------------ offline */
/* Simula o tempo que o jogador ficou fora, de forma resumida e conservadora */
function computeOffline(p) {
  const now = Date.now();
  const elapsed = Math.max(0, now - (p.lastSeen || now));
  const MAX_OFFLINE = 12 * 3600 * 1000;         // teto de 12h
  const eff = Math.min(elapsed, MAX_OFFLINE);
  if (!p.hunt || eff < 60000) return null;      // menos de 1 min: ignora

  const hunt = GAMEDATA.hunts[p.hunt];
  if (!hunt) return null;

  const est = huntEstimate(p, hunt);
  const risk = huntRisk(p, hunt);
  // eficiencia offline: 60% do rendimento online, pior se a hunt for perigosa
  let effRate = 0.6;
  if (risk.cls === "mid") effRate = 0.45;
  if (risk.cls === "high") effRate = 0.25;

  const staminaStart = Math.max(0, Math.min(FULL_STAMINA_SECONDS, Number(p.stamina) || 0));
  const staminaSec = Math.min(eff / 1000, staminaStart);
  const hours = staminaSec / 3600;
  if (hours <= 0) return null;
  const vipStamina = Number(p.vipUntil) > Date.now() || (typeof isVip === "function" && isVip());
  const staminaMul = staminaStart < 3 * 3600 ? 0.5 : (staminaStart > 13 * 3600 && vipStamina ? 1.5 : 1);

  const modeMul = p.instanceMode === "pvp" ? 1.25 : 1;
  const kills = Math.floor(est.kills * hours * effRate);
  let exp = Math.floor(est.exp * hours * effRate * modeMul * staminaMul);
  if (typeof loyaltyExpMultiplier === "function") {
    const loyaltyMul = loyaltyExpMultiplier(p);
    if (loyaltyMul > 1) exp = Math.floor(exp * loyaltyMul);
  }
  let gold = Math.floor(est.gold * hours * effRate * modeMul);

  // supplies offline usam o mesmo modelo do combate online: unidades na
  // bag/pouch são consumidas; se a supply selecionada zerou, a próxima é
  // comprada no uso, direto do gold balance.
  let supplyCost = 0;
  const usedSupplies = {};

  // loot em itens
  const loot = {};
  const mobs = hunt.monsters;
  for (let i = 0; i < kills; i++) {
    const m = GAMEDATA.monsters[mobs[i % mobs.length]];
    if (!m) continue;
    for (const l of m.loot) {
      if (Math.random() * 100 > l.chance) continue;
      if (l.item === "gold-coin") continue;   // ja contabilizado
      if (isNoCollect(p, l.item)) continue;
      const cnt = typeof lootStackCount === "function" ? lootStackCount(l) :
        (l.max > 1 ? 1 + Math.floor(Math.random() * l.max) : 1);
      loot[l.item] = (loot[l.item] || 0) + cnt;
    }
    if (i > 4000) break;   // limite de simulacao
  }

  // aplica
  const beforeLevel = p.level;
  addExp(p, exp);
  p.gold += gold;
  p.stamina = Math.max(0, staminaStart - staminaSec);
  if (typeof accountStaminaPoolWrite === "function") accountStaminaPoolWrite(p.stamina);
  p.totalKills += kills;
  p.playtime += staminaSec * 1000;

  const offlineStats = { supplyUsed: usedSupplies, supplyCost: 0, supplyBought: {} };
  const offlineCombat = { stats: offlineStats, events: [] };
  let runeUse = Math.min(4000, Math.floor(kills * 0.35));
  const supplySlugs = (typeof supplyStockSlugs === "function" ? supplyStockSlugs(p) : []).filter((slug) => {
    const s = SUPPLIES[slug];
    return s && (s.type === "heal" || s.type === "attack" || s.type === "mana");
  });
  for (let i = 0; i < runeUse && supplySlugs.length; i++) {
    const slug = supplySlugs[i % supplySlugs.length];
    if (!consumeSupplyCharge(offlineCombat, p, slug)) break;
  }

  // skills: ganha tries proporcional aos golpes
  const swings = Math.floor(kills * Math.max(1, est.ttk / 2));
  const sk = weaponSkill(p);
  if (sk === "dist") {
    const ammoUse = Math.min(4000, Math.floor(swings * 0.6));
    for (let i = 0; i < ammoUse; i++) {
      if (!consumeAmmoCharge(offlineCombat, p)) break;
    }
  }
  const skillMul = p.instanceMode === "pvp" ? 1.25 : 1;
  if (sk !== "magic") addSkillTries(p, sk, Math.floor(swings * 0.6 * skillMul));
  addSkillTries(p, "shield", Math.floor(swings * 0.5 * skillMul));
  if (VOCATIONS[p.voc].weapon === "magic")
    addManaSpent(p, Math.floor(kills * 40 * skillMul));

  // loot vai para a loot pouch ou municao — TODO item (equipamento e
  // supplies inclusos) cai na pouch, regra da casa. Moedas
  // (platinum/crystal) são convertidas direto em gold.
  for (const slug in loot) {
    if (currencyValue(slug)) gold += creditCurrency(p, slug, loot[slug]);
    else if (GAMEDATA.items[slug] && GAMEDATA.items[slug].s === "ammo") addAmmo(p, slug, loot[slug]);
    else if (typeof routeLootItem === "function") routeLootItem(p, slug, loot[slug]);
    else if (shouldGoLootPouch(slug)) addLootPouch(p, slug, loot[slug]);
    else if (!addItem(p, slug, loot[slug])) delete loot[slug];
  }
  supplyCost = offlineStats.supplyCost;

  return {
    time: staminaSec * 1000, kills: kills, exp: exp, gold: gold,
    levels: p.level - beforeLevel, loot: loot, supplies: usedSupplies,
    supplyCost: supplyCost, hunt: hunt.name, rate: effRate,
    capped: elapsed > MAX_OFFLINE,
  };
}

function showOfflineModal(r) {
  const lootRows = Object.keys(r.loot)
    .sort((a, b) => (GAMEDATA.items[b] ? GAMEDATA.items[b].sell || 0 : 0) -
                    (GAMEDATA.items[a] ? GAMEDATA.items[a].sell || 0 : 0))
    .slice(0, 24)
    .map((s) => `<div class="inv-item ${itemClsBorder(s)}" title="${itemName(s)}">
        ${itemImg(s, 0, null, r.loot[s])}<span class="cnt">${r.loot[s]}</span></div>`).join("");
  const supRows = Object.keys(r.supplies).map((s) =>
    `<div class="stat-row"><span class="k">${SUPPLIES[s] ? SUPPLIES[s].name : itemName(s)}</span>
     <span class="v">-${r.supplies[s]}</span></div>`).join("");

  $("#modal-body").innerHTML = `
    <div class="panel-title">Bem-vindo de volta!</div>
    <div class="panel-body">
      <p class="small mb8">Você caçou em <b style="color:#d4af37">${r.hunt}</b>
      por <b>${fmtTime(r.time / 1000)}</b>${r.capped ? ' <span class="dim">(limite de 12h)</span>' : ""}.</p>
      <div class="panel-inset" style="padding:8px" class="mb8">
        <div class="stat-row"><span class="k">Monstros mortos</span><span class="v">${fmtFull(r.kills)}</span></div>
        <div class="stat-row"><span class="k">Experiência</span><span class="v" style="color:#9ce84a">+${fmtFull(r.exp)}</span></div>
        ${r.levels > 0 ? `<div class="stat-row"><span class="k">Níveis ganhos</span><span class="v" style="color:#ffe680">+${r.levels}</span></div>` : ""}
        <div class="stat-row"><span class="k">Ouro coletado</span><span class="v gold-txt">+${fmtFull(r.gold)}</span></div>
        ${r.supplyCost ? `<div class="stat-row"><span class="k">Gasto em supplies</span><span class="v" style="color:#e08080">-${fmtFull(r.supplyCost)}</span></div>` : ""}
        <div class="stat-row"><span class="k">Rendimento offline</span><span class="v">${Math.round(r.rate * 100)}%</span></div>
      </div>
      ${supRows ? `<div class="small dim mt8 mb4">Supplies consumidos</div>${supRows}` : ""}
      ${lootRows ? `<div class="small dim mt8 mb4">Loot recolhido</div>
        <div class="inv-grid">${lootRows}</div>` : ""}
      <button class="primary full mt12" id="modal-ok">Continuar caçando</button>
    </div>`;
  $("#modal").classList.add("show");
  $("#modal-ok").addEventListener("click", () => {
    $("#modal").classList.remove("show");
  });
}

/* -------------------- "Enquanto você esteve fora" --------------------
 * Diff entre a baseline do último checkpoint (persistActiveInstance) e o
 * stats da sessão retomada — já avançada pelo worker online ou pelo replay
 * local de ticks. Mostra o que a instância rendeu com a aba fechada. */
function computeAwayDiff(baseline, combat) {
  if (!baseline || !baseline.stats || !combat || !combat.stats) return null;
  const s = combat.stats, b = baseline.stats;
  const num = (v) => Number(v) || 0;
  const diffMap = (cur, old) => {
    const out = {}; cur = cur || {}; old = old || {};
    for (const k of Object.keys(cur)) {
      const d = num(cur[k]) - num(old[k]);
      if (d > 0) out[k] = d;
    }
    return out;
  };
  const monsters = {};
  for (const slug of Object.keys(s.monsters || {})) {
    const cur = s.monsters[slug] || {};
    const old = (b.monsters || {})[slug] || {};
    const d = num(cur.kills) - num(old.kills);
    if (d > 0) monsters[slug] = { name: cur.name || slug, kills: d };
  }
  const members = [];
  for (const ent of (combat.players || [])) {
    if (!ent || !ent.p) continue;
    const bm = (baseline.members || []).find((m) =>
      String(m.id) === String(ent.id || (ent.p && ent.p.id)));
    if (!bm) continue;
    const levelUp = num(ent.p.level) - num(bm.level);
    const expGain = num(ent.p.exp) - num(bm.exp);
    if (levelUp > 0 || expGain > 0)
      members.push({ name: ent.p.name || "?", levelUp: Math.max(0, levelUp), exp: Math.max(0, expGain) });
  }
  return {
    kills: Math.max(0, num(s.kills) - num(b.kills)),
    exp: Math.max(0, num(s.exp) - num(b.exp)),
    gold: Math.max(0, num(s.gold) - num(b.gold)),
    deaths: Math.max(0, num(s.deaths) - num(b.deaths)),
    blessCost: Math.max(0, num(s.blessCost) - num(b.blessCost)),
    supplyCost: Math.max(0, num(s.supplyCost) - num(b.supplyCost)),
    loot: diffMap(s.loot, b.loot),
    supplies: diffMap(s.supplyUsed, b.supplyUsed),
    monsters, members,
  };
}

function showAwayModal(diff, awayMs) {
  if (!diff || !Number.isFinite(awayMs) || awayMs < 60000) return;
  const hasLoot = Object.keys(diff.loot || {}).length > 0;
  const hasContent = diff.kills > 0 || diff.exp > 0 || diff.gold > 0 || hasLoot ||
    diff.deaths > 0 || (diff.members || []).length > 0;
  if (!hasContent) return;
  const awayH = Math.max(1, awayMs / 3600000);
  const xpH = diff.exp > 0 ? Math.floor(diff.exp / awayH) : 0;
  const lootValue = Object.keys(diff.loot || {}).reduce((acc, slug) => {
    const unit = typeof lootNpcUnitValue === "function" ? lootNpcUnitValue(slug)
      : (GAMEDATA.items[slug] ? Number(GAMEDATA.items[slug].sell) || 0 : 0);
    return acc + unit * diff.loot[slug];
  }, 0);
  const monsterRows = Object.entries(diff.monsters || {})
    .sort((a, b) => b[1].kills - a[1].kills).slice(0, 8)
    .map(([slug, m]) => `<div class="away-row"><span class="away-ico">${
      typeof mobImg === "function" ? mobImg(slug, 26) : ""}</span><span class="away-name">${
      m.name || slug}</span><span class="away-val">×${fmtFull(m.kills)}</span></div>`).join("");
  const memberRows = (diff.members || [])
    .map((m) => `<div class="stat-row"><span class="k">${m.name}</span><span class="v" style="color:#9ce84a">${m.levelUp > 0 ? `+${m.levelUp} níve${m.levelUp > 1 ? "is" : "l"}` : `+${fmtFull(m.exp)} XP`}</span></div>`).join("");
  const supRows = Object.keys(diff.supplies || {})
    .map((s) => `<div class="away-row"><span class="away-ico">${
      typeof itemImg === "function" ? itemImg(s, 24) : ""}</span><span class="away-name">${
      typeof SUPPLIES !== "undefined" && SUPPLIES[s] ? SUPPLIES[s].name : itemName(s)
      }</span><span class="away-val">−${fmtFull(diff.supplies[s])}</span></div>`).join("");
  const lootRows = Object.keys(diff.loot || {})
    .sort((a, b) => (GAMEDATA.items[b] ? GAMEDATA.items[b].sell || 0 : 0) -
                    (GAMEDATA.items[a] ? GAMEDATA.items[a].sell || 0 : 0))
    .slice(0, 24)
    .map((s) => `<div class="inv-item ${itemClsBorder(s)}" title="${itemName(s)}">
        ${itemImg(s, 0, null, diff.loot[s])}<span class="cnt">${diff.loot[s]}</span></div>`).join("");
  $("#modal-body").innerHTML = `
    <div class="panel-title">Enquanto você esteve fora</div>
    <div class="panel-body">
      <p class="small mb8">Seus personagens caçaram sozinhos por
      <b>${fmtTime(Math.floor(awayMs / 1000))}</b>.</p>
      <div class="panel-inset" style="padding:8px">
        ${diff.kills > 0 ? `<div class="stat-row"><span class="k">Monstros mortos</span><span class="v">${fmtFull(diff.kills)}</span></div>` : ""}
        ${diff.exp > 0 ? `<div class="stat-row"><span class="k">Experiência</span><span class="v" style="color:#9ce84a">+${fmtFull(diff.exp)}</span></div>` : ""}
        ${xpH > 0 ? `<div class="stat-row"><span class="k">XP/hora</span><span class="v">${fmtFull(xpH)}</span></div>` : ""}
        ${memberRows}
        ${diff.gold > 0 ? `<div class="stat-row"><span class="k">Ouro coletado</span><span class="v gold-txt">+${fmtFull(diff.gold)}</span></div>` : ""}
        ${lootValue > 0 ? `<div class="stat-row"><span class="k">Valor do loot (NPC)</span><span class="v gold-txt">${fmtFull(lootValue)}</span></div>` : ""}
        ${diff.supplyCost > 0 ? `<div class="stat-row"><span class="k">Gasto em supplies</span><span class="v" style="color:#e08080">-${fmtFull(diff.supplyCost)}</span></div>` : ""}
        ${diff.deaths > 0 ? `<div class="stat-row"><span class="k">Mortes</span><span class="v" style="color:#e08080">${diff.deaths}${diff.blessCost > 0 ? ` (−${fmtFull(diff.blessCost)} bless)` : ""}</span></div>` : ""}
      </div>
      ${monsterRows ? `<div class="away-sec">Monstros</div><div class="panel-inset" style="padding:2px 4px">${monsterRows}</div>` : ""}
      ${supRows ? `<div class="away-sec">Supplies consumidos</div><div class="panel-inset" style="padding:2px 4px">${supRows}</div>` : ""}
      ${lootRows ? `<div class="away-sec">Loot recolhido</div>
        <div class="inv-grid">${lootRows}</div>` : ""}
      <button class="primary full mt12" id="modal-ok">Continuar caçando</button>
    </div>`;
  $("#modal-body").classList.add("away-modal-shell");
  $("#modal").classList.add("show");
  $("#modal-ok").addEventListener("click", () => {
    $("#modal").classList.remove("show");
    $("#modal-body").classList.remove("away-modal-shell");
  });
}

/* ------------------------------------------------------------ missions */
const MISSION_DEFS = {
  rats: {
    title: "Missão: Esgoto de Rookgaard",
    tasks: [
      { monster: "rat", target: 25, reward: { items: [{ slug: "rapier", count: 1 }] } },
      { monster: "cave-rat", target: 25, reward: { items: [{ slug: "leather-boots", count: 1 }] } },
      { monster: "bug", target: 25, reward: { items: [{ slug: "leather-armor", count: 1 }] } },
    ],
    completeReward: { supplies: [{ slug: "health-potion", count: 10 }], gold: 500 },
  },
  // Missão da Timira the Many-Headed: matar 25 Naga Archer, 25 Naga Warrior
  // e 25 Makara no mapa das Nagas. Completar a missão LIBERA o cooldown do
  // boss (bossState("timira-the-many-headed").lastFight = 0) — para matá-la
  // de novo é preciso refazer a missão (o kill do boss zera o progresso).
  "marapur-nagas": {
    title: "Missão: Timira the Many-Headed",
    tasks: [
      { monster: "naga-archer", target: 25, reward: { supplies: [{ slug: "strong-health-potion", count: 5 }] } },
      { monster: "naga-warrior", target: 25, reward: { supplies: [{ slug: "strong-mana-potion", count: 5 }] } },
      { monster: "makara", target: 25, reward: { supplies: [{ slug: "ultimate-health-potion", count: 2 }] } },
    ],
    completeReward: { gold: 5000, items: [{ slug: "small-diamond", count: 2 }] },
  },
  // Missão da Lizards Town: 50 de cada lizard de Zao. A recompensa final é
  // o set Zaoan + 25k de EXP para TODOS os personagens da party — a EXP é
  // concedida com autoridade pelo engine (cada membro recebe a sua); os
  // itens caem na Loot Pouch da conta no claim.
  // Missão da Azzilon Castle: 500× cada Inferniarch — libera o acesso ao
  // boss Arbaziloth (gate checado via requirement.mission quando enforced).
  "azzilon-castle": {
    title: "Missão: Azzilon Castle",
    tasks: [
      { monster: "broodrider-inferniarch", target: 500 },
      { monster: "gorger-inferniarch", target: 500 },
      { monster: "sineater-inferniarch", target: 500 },
    ],
  },
  "lizardstown": {
    title: "Missão: Lizards Town",
    tasks: [
      { monster: "lizard-high-guard", target: 50 },
      { monster: "lizard-zaogun", target: 50 },
      { monster: "lizard-legionnaire", target: 50 },
      { monster: "lizard-dragon-priest", target: 50 },
    ],
    completeReward: {
      items: [
        { slug: "zaoan-shoes", count: 1 },
        { slug: "zaoan-legs", count: 1 },
        { slug: "zaoan-armor", count: 1 },
      ],
      partyExp: 25000,
    },
  },
  // Missão das Carniphilas (PH): completar o bestiário oficial (1000 kills)
  // concede 1 Mandrake — item do addon de Shaman.
  "carniphilas-ph": {
    title: "Missão: Carniphilas",
    tasks: [
      { monster: "carniphila", target: 1000, label: "Completar o bestiário de Carniphila" },
    ],
    completeReward: { items: [{ slug: "mandrake", count: 1 }] },
  },
  /* Gnomprona Weagon 1: 5.000 kills de cada monstro da hunt —
   * recompensa 1× Primal Bag. Plunder Patriarch (miniboss) não conta. */
  "gnomprona-weagon1": {
    title: "Missão: Monster Graveyard",
    tasks: [
      { monster: "nighthunter", target: 5000 },
      { monster: "stalking-stalk", target: 5000 },
      { monster: "sulphider", target: 5000 },
      { monster: "sulphur-spouter", target: 5000 },
      { monster: "undertaker", target: 5000 },
    ],
    completeReward: { items: [{ slug: "primal-bag", count: 1 }] },
  },
  "dark-thais": {
    title: "Missão: Mirrored Nightmare",
    tasks: [
      { monster:"many-faces", target:25, reward:{ supplies:[{slug:"ultimate-health-potion",count:3}] } },
      { monster:"knight-s-apparition", target:25, reward:{ supplies:[{slug:"ultimate-health-potion",count:3}] } },
      { monster:"paladin-s-apparition", target:25, reward:{ supplies:[{slug:"ultimate-spirit-potion",count:3}] } },
      { monster:"sorcerer-s-apparition", target:25, reward:{ supplies:[{slug:"ultimate-mana-potion",count:3}] } },
      { monster:"druid-s-apparition", target:25, reward:{ supplies:[{slug:"ultimate-mana-potion",count:3}] } },
      { monster:"monk-s-apparition", target:25, reward:{ supplies:[{slug:"ultimate-spirit-potion",count:3}] } },
      { monster:"distorted-phantom", target:25, reward:{ supplies:[{slug:"ultimate-spirit-potion",count:3}] } },
    ],
    // A recompensa é permanente: concluir Mirrored Nightmare libera a porta
    // da bossroom de Goshnar's Malice (Greed passa a Ebb and Flow / Fear).
    completeReward: { bossAccess:"goshnar-s-malice", bossName:"Goshnar's Malice" },
  },
  "rotten-wasteland": {
    title: "Missão: Goshnar's Hatred",
    tasks: [
      { monster:"rotten-golem", target:50,
        reward:{ supplies:[{slug:"ultimate-health-potion",count:5}] } },
    ],
    completeReward:{bossAccess:"goshnar-s-hatred",bossName:"Goshnar's Hatred"},
  },
  // Missão Ebb and Flow: sobreviver a 15× Fear (CONDITION_FEARED / Canary).
  // Compacto no HUD. Completar libera Goshnar's Greed.
  "ebb-and-flow": {
    title: "Missão: Ebb and Flow",
    compact: true,
    tasks: [
      { counter:"fear", target:15, label:"Ser afetado por Fear",
        reward:{ supplies:[{slug:"ultimate-mana-potion",count:5}] } },
    ],
    completeReward:{bossAccess:"goshnar-s-greed",bossName:"Goshnar's Greed"},
  },
  // Sobreviver 5 minutos sem morte na party. Qualquer morte zera o timer.
  // Compacto no HUD (sem lista grande de tasks).
  "claustrophobic-inferno": {
    title: "Missão: Claustrophobic Inferno",
    compact: true,
    tasks: [
      { counter:"survive", target:300, surviveSec:300,
        label:"Sobreviver 5 min sem mortes na party",
        reward:{ supplies:[{slug:"ultimate-health-potion",count:5}] } },
    ],
    completeReward:{bossAccess:"goshnar-s-megalomania",bossName:"Goshnar's Megalomania"},
  },
  // Furious Crate: eliminar 10 monstros fiendish ou influenced. Ao completar,
  // libera o acesso ao boss Goshnar's Cruelty.
  "furious-crate": {
    title: "Missão: Furious Crate",
    compact: true,
    tasks: [
      { counter:"fiendish-influenced", target:10,
        label:"Eliminar 10 monstros fiendish ou influenced",
        reward:{ supplies:[{slug:"ultimate-health-potion",count:5}] } },
    ],
    completeReward:{bossAccess:"goshnar-s-cruelty",bossName:"Goshnar's Cruelty"},
  },
  // Missão de acesso ao Heart of Destruction: CAÇAR por 20 minutos dentro
  // de The Void (tempo cumulativo — morte não zera, diferente do survive).
  // Concluir libera os bosses do grupo via access "heart-of-destruction".
  "the-void": {
    title: "Missão: The Void",
    compact: true,
    tasks: [
      { counter:"hunt-time", target:1200, huntTimeSec:1200,
        label:"Caçar por 20 minutos em The Void",
        reward:{ items:[{slug:"gold-token",count:6}] } },
    ],
    completeReward:{bossAccess:"heart-of-destruction",bossName:"Heart of Destruction"},
  },
};

function missionForHunt(id) {
  if (MISSION_DEFS[id]) return MISSION_DEFS[id];
  const hu = GAMEDATA.hunts[id];
  if (!hu) return null;
  const seen = new Set();
  const tasks = hu.monsters.filter((m) => !seen.has(m) && seen.add(m))
    .map((m) => ({ monster: m, target: 25, reward: { supplies: [{ slug: "health-potion", count: 2 }] } }));
  return {
    title: "Missão: " + hu.name,
    tasks: tasks,
    completeReward: { supplies: [{ slug: "health-potion", count: 10 }], gold: 500 },
  };
}

function mergeMissionMaps(remote, local) {
  const out = Object.assign({}, remote && typeof remote === "object" ? remote : {});
  const src = local && typeof local === "object" ? local : {};
  for (const huntId of Object.keys(src)) {
    const a = out[huntId] && typeof out[huntId] === "object" ? out[huntId] : { progress: {}, claimed: {}, completeClaimed: false };
    const b = src[huntId] && typeof src[huntId] === "object" ? src[huntId] : {};
    const progress = Object.assign({}, a.progress || {});
    for (const k of Object.keys(b.progress || {}))
      progress[k] = Math.max(Number(progress[k]) || 0, Number(b.progress[k]) || 0);
    out[huntId] = {
      progress,
      claimed: Object.assign({}, a.claimed || {}, b.claimed || {}),
      completeClaimed: !!(a.completeClaimed || b.completeClaimed),
    };
  }
  return out;
}

/* Merge de missão por CONTA. progress = maior valor por task; claimed,
 * completeClaimed e partyExpGranted = união. surviveReset é um epoch marcado
 * quando a party morre na Claustrophobic Inferno — entradas mais antigas que
 * o último reset são stale para os campos "survive" (senão um espelho velho
 * reviveria o timer e o claim zerados pela morte). */
function mergeMissionEntry(a, b) {
  a = a && typeof a === "object" ? a : {};
  b = b && typeof b === "object" ? b : {};
  const reset = Math.max(Number(a.surviveReset) || 0, Number(b.surviveReset) || 0);
  const fresh = (st) => reset <= 0 || (Number(st.surviveReset) || 0) >= reset;
  const out = { progress: {}, claimed: {} };
  for (const st of [a, b]) {
    const ok = fresh(st);
    for (const [k, v] of Object.entries(st.progress || {})) {
      if (!ok && k === "survive") continue;
      const n = Number(v) || 0;
      if (n > (Number(out.progress[k]) || 0)) out.progress[k] = n;
    }
    for (const k of Object.keys(st.claimed || {})) {
      if (!ok && k === "survive") continue;
      if (st.claimed[k]) out.claimed[k] = true;
    }
    if (st.completeClaimed) out.completeClaimed = true;
    if (st.partyExpGranted) out.partyExpGranted = true;
  }
  if (reset) out.surviveReset = reset;
  return out;
}

function mergeMissionMaps(a, b) {
  a = a && typeof a === "object" ? a : {};
  b = b && typeof b === "object" ? b : {};
  const out = {};
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)]))
    out[k] = mergeMissionEntry(a[k], b[k]);
  return out;
}

function mergeFlagMap(a, b) {
  const out = Object.assign({}, a && typeof a === "object" ? a : {});
  for (const [k, v] of Object.entries(b && typeof b === "object" ? b : {}))
    if (v) out[k] = v;
  return out;
}

/* Modo online: missões são por conta. Puxa o estado da conta para o espelho
 * do personagem (merge — a conta sempre ganha em ties), para que qualquer
 * char veja o mesmo progresso/claims e nenhum espelho velho reaproveite
 * recompensa já resgatada por outro char. */
function pullAccountMissions(p) {
  if (!p) return;
  if (!(typeof accountApiConfigured === "function" && accountApiConfigured())) return;
  const acc = sessionAccount();
  if (!acc) return;
  p.missions = mergeMissionMaps(p.missions, acc.missions);
  p.missionsDone = mergeFlagMap(p.missionsDone, acc.missionsDone);
}

function missionState(p, huntId) {
  pullAccountMissions(p);
  p.missions = p.missions || {};
  if (!p.missions[huntId])
    p.missions[huntId] = { progress: {}, claimed: {}, completeClaimed: false };
  return p.missions[huntId];
}

/* Sincroniza o progresso de missões do personagem para a conta (online).
 * Chamada após handleMissionKill e tryCompleteMissionRewards. */
function syncMissionsToAccount(p) {
  if (typeof accountApiConfigured === "function" && accountApiConfigured()) {
    const acc = sessionAccount();
    if (!acc) return;
    acc.missions = mergeMissionMaps(acc.missions, p.missions);
    acc.missionsDone = mergeFlagMap(acc.missionsDone, p.missionsDone);
    try { sessionStorage.setItem("tibia-idle-account", JSON.stringify(acc)); } catch (e) {}
    const token = sessionToken();
    if (token && typeof accountUpdateMissions === "function") {
      accountUpdateMissions(token, acc.missions, acc.missionsDone)
        .then((r) => {
          if (!r || !r.ok || !r.missions) return;
          // O servidor devolve o estado mergeado de verdade — espelha no
          // cache da sessão e no char ativo para convergir com outros chars.
          acc.missions = r.missions;
          acc.missionsDone = r.missionsDone || acc.missionsDone;
          // Cosméticos derivados de claims (ex.: outfit/montaria da Make
          // Believe) vêm autoritativos do servidor — espelha na sessão.
          if (r.cosmetics && typeof r.cosmetics === "object") acc.cosmetics = r.cosmetics;
          try { sessionStorage.setItem("tibia-idle-account", JSON.stringify(acc)); } catch (e) {}
          if (p) {
            p.missions = mergeMissionMaps(p.missions, acc.missions);
            p.missionsDone = mergeFlagMap(p.missionsDone, acc.missionsDone);
          }
        })
        .catch(() => {});
    }
  }
}

function rewardText(reward) {
  if (!reward) return "—";
  const out = [];
  if (reward.gold) out.push(fmtFull(reward.gold) + " gp");
  (reward.items || []).forEach((r) => out.push((r.count || 1) + "x " + itemName(r.slug)));
  (reward.supplies || []).forEach((r) => out.push((r.count || 1) + "x " + (SUPPLIES[r.slug] ? SUPPLIES[r.slug].name : itemName(r.slug))));
  if (reward.partyExp) out.push(fmtFull(reward.partyExp) + " EXP para a party");
  if (reward.bossAccess)
    out.push("Acesso ao boss " + (reward.bossName || reward.bossAccess));
  if (reward.mount || reward.accountMount) {
    const m = (typeof APP_MOUNT !== "undefined" && APP_MOUNT[reward.mount || reward.accountMount]) || {};
    out.push("Montaria " + (m.nome || reward.mount || reward.accountMount));
  }
  return out.join(" · ") || "—";
}

function grantMissionReward(p, reward) {
  if (!reward) return true;
  // recompensas (equipamento incluso) caem na loot pouch, regra da casa:
  // ela nao tem limite, entao nao existe mais "mochila cheia" em missao.
  for (const r of reward.items || []) {
    addLootPouch(p, r.slug, r.count || 1);
  }
  for (const r of reward.supplies || [])
    addLootPouch(p, r.slug, r.count || 1);
  if (reward.partyExp) {
    // Online o engine concede a EXP a cada membro da party no kill
    // (autoridade). Offline aplica local em todos os membros em combate.
    const online = typeof accountApiConfigured === "function" && accountApiConfigured();
    if (!online && typeof addExp === "function") {
      const members = (G.combat && G.combat.players && G.combat.players.length)
        ? G.combat.players : [{ p }];
      for (const m of members) {
        const mp = m && (m.p || m);
        if (mp) addExp(mp, reward.partyExp);
      }
    }
  }
  if (reward.gold) p.gold += reward.gold;
  if (reward.bossAccess) {
    p.bossAccess = p.bossAccess || {};
    p.bossAccess[reward.bossAccess] = true;
  }
  if (reward.mount) {
    ensureWardrobe(p);
    p.wardrobe.mounts[reward.mount] = true;
  }
  if (reward.accountMount) {
    ensureWardrobe(p);
    p.wardrobe.mounts[reward.accountMount] = true;
    try {
      const acc = (typeof sessionAccount === "function") ? sessionAccount() : null;
      if (acc) {
        acc.mounts = acc.mounts || {};
        acc.mounts[reward.accountMount] = true;
        sessionStorage.setItem("tibia-idle-account", JSON.stringify(acc));
        const token = sessionToken();
        if (token && typeof accountUpdateMissions === "function")
          accountUpdateMissions(token, p.missions, p.missionsDone);
      }
    } catch (e) { /* offline */ }
  }
  return true;
}

/* Recompensa concedida no ABATE do boss (não no saque): BOSS_DEFS[id].
 * killReward — hoje o Ungrezz entrega outfit Demonhunter + acesso ao
 * primeiro trono da Inquisition. Aplica em `p`; quem chama itera os
 * membros da party. O servidor espelha em BOSS_KILL_REWARDS
 * (authoritative_engine.js). */
function bossKillGrant(p, bossId) {
  if (!p || typeof BOSS_DEFS === "undefined") return null;
  const def = BOSS_DEFS[bossId];
  const reward = def && def.killReward;
  if (!reward) return null;
  if (reward.bossAccess) {
    p.bossAccess = p.bossAccess || {};
    p.bossAccess[reward.bossAccess] = true;
  }
  if (reward.outfit && reward.outfit.base) {
    p.wardrobe = p.wardrobe || { outfits: {}, mounts: {} };
    p.wardrobe.outfits = p.wardrobe.outfits || {};
    const outfitId = reward.outfit.base + "-" + (p.sexo === "f" ? "f" : "m");
    const cur = p.wardrobe.outfits[outfitId] || 0;
    p.wardrobe.outfits[outfitId] = Math.max(cur, reward.outfit.addons || 0);
  }
  if (typeof addLog === "function") {
    const parts = [];
    if (reward.outfit && reward.outfit.base)
      parts.push("outfit " + reward.outfit.base + (reward.outfit.addons ? " (addon " + reward.outfit.addons + ")" : ""));
    if (reward.bossAccess) parts.push("acesso: " + (reward.bossName || reward.bossAccess));
    addLog("level", `<b>${def.name || bossId}</b> derrotado — ${parts.join(" · ")}.`);
  }
  return reward;
}

function tryCompleteMissionRewards(p, huntId) {
  const def = missionForHunt(huntId);
  if (!def) return;
  const st = missionState(p, huntId);
  const taskKey = (task) => task.monster || task.counter;
  const taskLabel = (task) => {
    if (task.label) return task.label;
    if (task.monster && GAMEDATA.monsters[task.monster]) return GAMEDATA.monsters[task.monster].name;
    return task.monster || task.counter || "objetivo";
  };
  for (const task of def.tasks) {
    const key = taskKey(task);
    if (!key) continue;
    if ((st.progress[key] || 0) >= task.target && !st.claimed[key]) {
      grantMissionReward(p, task.reward);
      st.claimed[key] = true;
      // Task sem recompensa própria (ex.: Lizards Town — tudo no reward
      // final) não mostra log/toast de "Recompensa: —".
      if (task.reward) {
        addLog("level", `Missão: ${task.target}× <b>${taskLabel(task)}</b>. Recompensa: ${rewardText(task.reward)}.`);
        toast(`Missão concluída: <b>${rewardText(task.reward)}</b>`, "level");
      }
    }
  }
  const all = def.tasks.every((t) => st.claimed[taskKey(t)]);
  if (all && !st.completeClaimed) {
    grantMissionReward(p, def.completeReward);
    st.completeClaimed = true;
    const huntName = (GAMEDATA.hunts[huntId] && GAMEDATA.hunts[huntId].name) ||
      (def.title || huntId);
    addLog("level", `Missão de <b>${huntName}</b> completa. Recompensa final: ${rewardText(def.completeReward)}.`);
    toast(`Missão completa! <b>${rewardText(def.completeReward)}</b>`, "level");
  }
  // Timira: completar a missão das Nagas LIBERA o cooldown do boss — pode
  // matá-la de novo sem esperar as 16h (a missão precisa ser refeita, pois
  // o kill do boss zera o progresso — ver startBoss).
  if (BOSS_REQUIREMENTS_ENABLED && huntId === "marapur-nagas" && all) {
    const tim = bossState(p, "timira-the-many-headed");
    if (tim.lastFight) {
      tim.lastFight = 0;
      addLog("level", "Timira the Many-Headed liberada! O cooldown foi zerado pela missão completa.");
      toast("Timira liberada! Missão completa zerou o cooldown.", "level");
    }
  }
}

function handleMissionKill(p, huntId, monster, meta) {
  const def = missionForHunt(huntId);
  if (!def) return;
  const matches = def.tasks.filter((t) =>
    (t.monster && t.monster === monster) ||
    (t.counter && t.counter === "kills" && !t.monster) ||
    (t.counter && t.counter === "fiendish-influenced" &&
      meta && (meta.fiendish || meta.influenced)));
  if (!matches.length) return;
  pullAccountMissions(p);
  p.missionsDone = p.missionsDone || {};
  if (p.missionsDone[huntId]) return;
  const st = missionState(p, huntId);
  if (st.completeClaimed) return;
  for (const task of matches) {
    const key = task.monster || task.counter;
    if (st.claimed && st.claimed[key] && (st.progress[key] || 0) >= task.target) continue;
    st.progress[key] = Math.min(task.target, (st.progress[key] || 0) + 1);
  }
  tryCompleteMissionRewards(p, huntId);
  syncMissionsToAccount(p);
  if (typeof requestAnimationFrame === "function") {
    if (!G._missionRenderQueued) {
      G._missionRenderQueued = true;
      requestAnimationFrame(() => {
        G._missionRenderQueued = false;
        renderMission();
      });
    }
  } else renderMission();
}

function handleMissionCounter(p, huntId, counter, amount) {
  const def = missionForHunt(huntId);
  if (!def || !def.tasks) return;
  const matches = def.tasks.filter((t) => t.counter === counter);
  if (!matches.length) return;
  pullAccountMissions(p);
  p.missionsDone = p.missionsDone || {};
  if (p.missionsDone[huntId]) return;
  const st = missionState(p, huntId);
  if (st.completeClaimed) return;
  for (const task of matches) {
    const key = task.counter;
    if (st.claimed && st.claimed[key] && (st.progress[key] || 0) >= task.target) continue;
    st.progress[key] = Math.min(task.target, (st.progress[key] || 0) + Math.max(0, Number(amount) || 1));
  }
  tryCompleteMissionRewards(p, huntId);
  syncMissionsToAccount(p);
  if (typeof requestAnimationFrame === "function") {
    if (!G._missionRenderQueued) {
      G._missionRenderQueued = true;
      requestAnimationFrame(() => {
        G._missionRenderQueued = false;
        renderMission();
      });
    }
  } else renderMission();
}

function renderMission() {
  const box = $("#mission-box");
  if (!box || !G.p || !G.combat || G.training || G.combat.boss) {
    if (box) box.style.display = "none";
    return;
  }
  const huntId = G.combat.huntId;
  const def = missionForHunt(huntId);
  if (!def) { box.style.display = "none"; return; }
  // missão já finalizada: some de vez da tela
  pullAccountMissions(G.p);
  G.p.missionsDone = G.p.missionsDone || {};
  if (G.p.missionsDone[huntId]) { box.style.display = "none"; return; }
  const st = missionState(G.p, huntId);
  const surviveTask = def.tasks && def.tasks.find((t) => t.surviveSec || t.counter === "survive");
  const fearTask = def.tasks && def.tasks.find((t) => t.counter === "fear");
  if (def.compact && surviveTask) {
    const target = surviveTask.surviveSec || surviveTask.target || 300;
    const cur = Math.min(target, Number(st.progress.survive) || 0);
    const done = cur >= target || !!st.completeClaimed;
    const collapsed = !!G.p.config.missionCollapsed;
    box.style.display = "block";
    box.classList.add("survive-compact");
    box.classList.remove("fear-compact");
    box.classList.toggle("collapsed", collapsed);
    const arrow = collapsed ? "▸" : "▾";
    const counterHtml = collapsed
      ? ""
      : `<span class="survive-clock ${done ? "done" : ""}">${formatSurviveClock(cur)} / ${formatSurviveClock(target)}</span>`;
    box.innerHTML = `
      <div class="mission-head survive-head" id="mission-toggle" title="Sobreviva 5 minutos sem mortes na party">
        <span>${arrow}</span>
        <span>Inferno</span>
        <span class="spacer"></span>
        ${counterHtml}
        ${done ? `<button class="sm primary" id="mission-finish" title="Encerrar a missão">OK</button>` : ""}
      </div>`;
    if (!box._missionBound) {
      box._missionBound = true;
      box.addEventListener("click", (e) => {
        const id = G.combat && G.combat.huntId;
        if (e.target.closest && e.target.closest("#mission-finish")) {
          e.stopPropagation();
          if (!id || !G.p) return;
          G.p.missionsDone = G.p.missionsDone || {};
          G.p.missionsDone[id] = true;
          if (typeof syncMissionsToAccount === "function") syncMissionsToAccount(G.p);
          const title = (MISSION_DEFS[id] && MISSION_DEFS[id].title) || id;
          addLog("info", `Missão <b>${title}</b> finalizada.`);
          renderMission();
          return;
        }
        if (e.target.closest && e.target.closest("#mission-toggle")) {
          G.p.config.missionCollapsed = !G.p.config.missionCollapsed;
          renderMission();
        }
      });
    }
    return;
  }
  if (def.compact && fearTask) {
    const target = fearTask.target || 15;
    const cur = Math.min(target, Number(st.progress.fear) || 0);
    const done = cur >= target || !!st.completeClaimed;
    const collapsed = !!G.p.config.missionCollapsed;
    box.style.display = "block";
    box.classList.add("fear-compact");
    box.classList.remove("survive-compact");
    box.classList.toggle("collapsed", collapsed);
    const arrow = collapsed ? "▸" : "▾";
    const counterHtml = collapsed
      ? ""
      : `<span class="survive-clock ${done ? "done" : ""}">${cur} / ${target}</span>`;
    box.innerHTML = `
      <div class="mission-head survive-head" id="mission-toggle" title="Seja afetado por Fear 15 vezes">
        <span>${arrow}</span>
        <span>Ebb Fear</span>
        <span class="spacer"></span>
        ${counterHtml}
        ${done ? `<button class="sm primary" id="mission-finish" title="Encerrar a missão">OK</button>` : ""}
      </div>`;
    if (!box._missionBound) {
      box._missionBound = true;
      box.addEventListener("click", (e) => {
        const id = G.combat && G.combat.huntId;
        if (e.target.closest && e.target.closest("#mission-finish")) {
          e.stopPropagation();
          if (!id || !G.p) return;
          G.p.missionsDone = G.p.missionsDone || {};
          G.p.missionsDone[id] = true;
          if (typeof syncMissionsToAccount === "function") syncMissionsToAccount(G.p);
          const title = (MISSION_DEFS[id] && MISSION_DEFS[id].title) || id;
          addLog("info", `Missão <b>${title}</b> finalizada.`);
          renderMission();
          return;
        }
        if (e.target.closest && e.target.closest("#mission-toggle")) {
          G.p.config.missionCollapsed = !G.p.config.missionCollapsed;
          renderMission();
        }
      });
    }
    return;
  }
  // Counter compacto genérico (ex: fiendish/influenced, tempo de caça).
  const counterTask = def.compact && def.tasks && def.tasks.find((t) => t.counter && t.counter !== "survive" && t.counter !== "fear");
  if (counterTask) {
    const key = counterTask.counter;
    const target = counterTask.target || 10;
    const cur = Math.min(target, Number(st.progress[key]) || 0);
    const done = cur >= target || !!st.completeClaimed;
    const title = counterTask.label || key;
    const shortLabel = title.length > 22 ? title.slice(0, 22) + "…" : title;
    const collapsed = !!G.p.config.missionCollapsed;
    const isTime = !!(counterTask.huntTimeSec || counterTask.counter === "hunt-time" || counterTask.surviveSec);
    const curText = isTime ? formatSurviveClock(cur) : Math.floor(cur);
    const targetText = isTime ? formatSurviveClock(target) : target;
    box.style.display = "block";
    box.classList.add("fear-compact");
    box.classList.remove("survive-compact");
    box.classList.toggle("collapsed", collapsed);
    const arrow = collapsed ? "▸" : "▾";
    const counterHtml = collapsed
      ? ""
      : `<span class="survive-clock ${done ? "done" : ""}">${curText} / ${targetText}</span>`;
    box.innerHTML = `
      <div class="mission-head survive-head" id="mission-toggle" title="${title}">
        <span>${arrow}</span>
        <span>${shortLabel}</span>
        <span class="spacer"></span>
        ${counterHtml}
        ${done ? `<button class="sm primary" id="mission-finish" title="Encerrar a missão">OK</button>` : ""}
      </div>`;
    if (!box._missionBound) {
      box._missionBound = true;
      box.addEventListener("click", (e) => {
        const id = G.combat && G.combat.huntId;
        if (e.target.closest && e.target.closest("#mission-finish")) {
          e.stopPropagation();
          if (!id || !G.p) return;
          G.p.missionsDone = G.p.missionsDone || {};
          G.p.missionsDone[id] = true;
          if (typeof syncMissionsToAccount === "function") syncMissionsToAccount(G.p);
          const title = (MISSION_DEFS[id] && MISSION_DEFS[id].title) || id;
          addLog("info", `Missão <b>${title}</b> finalizada.`);
          renderMission();
          return;
        }
        if (e.target.closest && e.target.closest("#mission-toggle")) {
          G.p.config.missionCollapsed = !G.p.config.missionCollapsed;
          renderMission();
        }
      });
    }
    return;
  }
  box.classList.remove("survive-compact", "fear-compact");
  const collapsed = !!G.p.config.missionCollapsed;
  const taskKey = (t) => t.monster || t.counter;
  const taskLabel = (t) => {
    if (t.label) return t.label;
    if (t.monster && GAMEDATA.monsters[t.monster]) return GAMEDATA.monsters[t.monster].name;
    if (t.counter === "fear") return "Fear (afetado)";
    return t.monster || t.counter || "objetivo";
  };
  const totalDone = def.tasks.filter((t) => {
    const key = taskKey(t);
    return key ? (st.progress[key] || 0) >= t.target : false;
  }).length;
  const completa = totalDone >= def.tasks.length;
  box.style.display = "block";
  // colapsada: só o cabeçalho fica visível — a classe remove o fundo preto
  // que ficava cobrindo o jogo atrás do painel
  box.classList.toggle("collapsed", collapsed);
  box.innerHTML = `
    <div class="mission-head" id="mission-toggle">
      <span>${collapsed ? "▸" : "▾"}</span><span>${def.title}</span>
      <span class="spacer"></span><span>${totalDone}/${def.tasks.length}</span>
      ${completa ? `<button class="sm primary" id="mission-finish" title="Encerrar a missão e remover do painel">FINALIZAR</button>` : ""}
    </div>
    ${collapsed ? "" : `<div class="mission-body">
      ${def.tasks.map((t) => {
        const key = taskKey(t);
        const cur = Math.min(t.target, key ? (st.progress[key] || 0) : 0);
        const done = cur >= t.target;
        const pct = (cur / t.target) * 100;
        const name = taskLabel(t);
        return `<div class="mission-row ${done ? "done" : ""}">
          <div style="flex:1"><b>${name}</b><div class="mission-progressbar"><div style="width:${pct}%"></div></div></div>
          <span>${cur}/${t.target}</span>
        </div>`;
      }).join("")}
      <div class="mission-reward">Final: ${rewardText(def.completeReward)}</div>
      ${completa ? `<div class="mission-reward" style="color:#9ce84a;margin-top:6px">✅ Missão completa! Clique em FINALIZAR para removê-la do painel.</div>` : ""}
    </div>`}`;
  // Delegação de eventos no CONTAINER (uma vez só): o clique continua
  // funcionando mesmo quando renderAll() re-renderiza o conteúdo durante
  // a caçada (cada kill recria o HTML interno — antes o listener morria
  // junto e o minimizar parava de responder).
  if (!box._missionBound) {
    box._missionBound = true;
    box.addEventListener("click", (e) => {
      const id = G.combat && G.combat.huntId;
      // FINALIZAR vem ANTES do toggle: o botão fica dentro do cabeçalho
      // (que é o #mission-toggle), então a checagem precisa ser primeiro
      if (e.target.closest && e.target.closest("#mission-finish")) {
        if (!id || !G.p) return;
        G.p.missionsDone = G.p.missionsDone || {};
        G.p.missionsDone[id] = true;
        syncMissionsToAccount(G.p);
        const title = (MISSION_DEFS[id] && MISSION_DEFS[id].title) || id;
        addLog("info", `Missão <b>${title}</b> finalizada.`);
        renderMission();
      } else if (e.target.closest && e.target.closest("#mission-toggle")) {
        if (box.classList.contains("survive-compact") ||
            box.classList.contains("fear-compact")) return;
        G.p.config.missionCollapsed = !G.p.config.missionCollapsed;
        renderMission();
      }
    });
  }
}

function isMissionComplete(p, huntId) {
  const def = missionForHunt(huntId);
  if (!def) return false;
  const st = missionState(p, huntId);
  return def.tasks.every((t) => {
    const key = t.monster || t.counter;
    return key ? (st.progress[key] || 0) >= t.target : false;
  });
}

/* Contador de Fear (Ebb and Flow). Cada nova aplicação de Fear no jogador
 * (não renovação) chama recordFearHit — 15× libera Goshnar's Greed. */
function recordFearHit(p, count) {
  if (!p) return false;
  const n = Math.max(1, Math.floor(Number(count) || 1));
  const huntId = "ebb-and-flow";
  const def = MISSION_DEFS[huntId];
  if (!def) return false;
  pullAccountMissions(p);
  p.missionsDone = p.missionsDone || {};
  if (p.missionsDone[huntId]) return false;
  const st = missionState(p, huntId);
  if (st.completeClaimed) return false;
  const task = def.tasks.find((t) => t.counter === "fear");
  if (!task) return false;
  if (st.claimed && st.claimed.fear && (st.progress.fear || 0) >= task.target) {
    tryCompleteMissionRewards(p, huntId);
    return false;
  }
  st.progress.fear = Math.min(task.target, (st.progress.fear || 0) + n);
  tryCompleteMissionRewards(p, huntId);
  if (typeof syncMissionsToAccount === "function") syncMissionsToAccount(p);
  return true;
}

function surviveMissionDef(huntId) {
  const def = MISSION_DEFS[huntId];
  if (!def || !def.tasks) return null;
  return def.tasks.find((t) => t.surviveSec || t.counter === "survive") || null;
}

function formatSurviveClock(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return (m < 10 ? "0" : "") + m + ":" + (r < 10 ? "0" : "") + r;
}

/* Missão Claustrophobic Inferno: acumula segundos vivos. Qualquer morte
 * na party zera o progresso (ver surviveMissionOnDeath). */
function surviveMissionTick(c, p, dt) {
  if (!c || !p || c.boss || c.dead) return;
  const huntId = c.huntId;
  const task = surviveMissionDef(huntId);
  if (!task) return;
  pullAccountMissions(p);
  p.missionsDone = p.missionsDone || {};
  if (p.missionsDone[huntId]) return;
  const st = missionState(p, huntId);
  if (st.completeClaimed) return;
  const ents = (c.players && c.players.length) ? c.players : (c.player ? [c.player] : []);
  for (const ent of ents) {
    if (ent && ent.p && ent.p.hp <= 0) return;
  }
  const target = task.surviveSec || task.target || 300;
  const before = Number(st.progress.survive) || 0;
  if (before >= target) {
    tryCompleteMissionRewards(p, huntId);
    return;
  }
  const next = Math.min(target, before + Math.max(0, Number(dt) || 0) / 1000);
  st.progress.survive = next;
  if (next >= target) {
    tryCompleteMissionRewards(p, huntId);
    if (typeof syncMissionsToAccount === "function") syncMissionsToAccount(p);
    if (typeof toast === "function")
      toast("Missão Inferno completa! Acesso a Goshnar's Megalomania liberado.", "level");
  }
  const shown = Math.floor(next);
  if (shown !== Math.floor(before) && typeof renderMission === "function") {
    if (typeof requestAnimationFrame === "function") {
      if (!G._missionRenderQueued) {
        G._missionRenderQueued = true;
        requestAnimationFrame(() => {
          G._missionRenderQueued = false;
          renderMission();
        });
      }
    } else renderMission();
  }
}

function surviveMissionOnDeath(p, huntId) {
  if (!p) return;
  const id = huntId || (typeof G !== "undefined" && G.combat && G.combat.huntId);
  const task = surviveMissionDef(id);
  if (!task) return;
  pullAccountMissions(p);
  p.missionsDone = p.missionsDone || {};
  if (p.missionsDone[id]) return;
  const st = missionState(p, id);
  if (st.completeClaimed) return;
  const had = Number(st.progress.survive) || 0;
  st.progress.survive = 0;
  if (st.claimed) delete st.claimed.survive;
  // Epoch do reset: impede que um espelho de conta/personagem mais velho
  // reviva o timer (ver mergeMissionEntry).
  st.surviveReset = Date.now();
  if (had > 0 && typeof toast === "function")
    toast("Missão Inferno: alguém morreu — timer zerado.", "bad");
  if (typeof renderMission === "function") renderMission();
  if (typeof syncMissionsToAccount === "function") syncMissionsToAccount(p);
}

function huntTimeMissionDef(huntId) {
  const def = MISSION_DEFS[huntId];
  if (!def || !def.tasks) return null;
  return def.tasks.find((t) => t.huntTimeSec || t.counter === "hunt-time") || null;
}

/* Missão The Void: acumula segundos CAÇANDO dentro da hunt (counter
 * "hunt-time"). Diferente do survive, morte NÃO zera — é tempo cumulativo
 * de caçada. O progresso vai no save do personagem e sobe pra conta no
 * syncMissionsToAccount do fim (o autosave também o persiste). */
function huntTimeMissionTick(c, p, dt) {
  if (!c || !p || c.boss || c.dead) return;
  const huntId = c.huntId;
  const task = huntTimeMissionDef(huntId);
  if (!task) return;
  pullAccountMissions(p);
  p.missionsDone = p.missionsDone || {};
  if (p.missionsDone[huntId]) return;
  const st = missionState(p, huntId);
  if (st.completeClaimed) return;
  const target = task.huntTimeSec || task.target || 1200;
  const before = Number(st.progress["hunt-time"]) || 0;
  if (before >= target) {
    tryCompleteMissionRewards(p, huntId);
    return;
  }
  const next = Math.min(target, before + Math.max(0, Number(dt) || 0) / 1000);
  st.progress["hunt-time"] = next;
  // Sync com throttle: online o progresso vive em account.missions (o save
  // do personagem tem "missions" protegido) — 30s basta para não perder
  // a janela se a sessão cair no meio dos 20 min.
  const nowMs = Date.now();
  if (next >= target || !G._huntTimeSyncAt || nowMs - G._huntTimeSyncAt >= 30000) {
    G._huntTimeSyncAt = nowMs;
    if (typeof syncMissionsToAccount === "function") syncMissionsToAccount(p);
  }
  if (next >= target) {
    tryCompleteMissionRewards(p, huntId);
    if (typeof toast === "function")
      toast("Missão The Void completa! Acesso aos bosses de Heart of Destruction liberado.", "level");
  }
  const shown = Math.floor(next);
  if (shown !== Math.floor(before) && typeof renderMission === "function") {
    if (typeof requestAnimationFrame === "function") {
      if (!G._missionRenderQueued) {
        G._missionRenderQueued = true;
        requestAnimationFrame(() => {
          G._missionRenderQueued = false;
          renderMission();
        });
      }
    } else renderMission();
  }
}

/* ------------------------------------------------------------ bosses */
// Temporariamente todos os bosses ficam livres: sem requisitos e sem cooldown.
// Os dados originais continuam nas definições para serem reativados depois.
const BOSS_REQUIREMENTS_ENABLED = false;
const BOSS_COOLDOWNS_ENABLED = true;
// TEMP TEST: remove before release — libera taints/requisitos do Megalomania.
const MEGA_TEST_BYPASS = true;
const BOSS_COOLDOWN = 16 * 60 * 60 * 1000;
GAMEDATA.hunts["deathstrike-room"] = {
  name: "The Deathstrike Room", level: 100, minLevel: 100, cat: "boss",
  pack: 1, monsters: ["deathstrike"], color: "#574d3d", scene: "cave",
  otbm: "deathstrikeroom", otbmFloor: 8,
  otbmBounds: { x: 1011, y: 1029, w: 34, h: 33, z: 8 },
  otbmSpawn: { x: 1027, y: 1061, z: 8 },
  otbmMobBounds: { x: 1029, y: 1044, w: 1, h: 1, z: 8 },
  otbmFovWidth: 25, otbmFovHeight: 17,
  otbmRuntimeWidth: 34, otbmRuntimeHeight: 33,
};
GAMEDATA.hunts["gnomevil-room"] = {
  name: "Gnomevil Room", level: 100, minLevel: 100, cat: "boss",
  pack: 1, monsters: ["gnomevil"], color: "#4d5540", scene: "cave",
  otbm: "gnomevilroom", otbmFloor: 8,
  otbmBounds: { x: 1016, y: 1029, w: 21, h: 23, z: 8 },
  otbmSpawn: { x: 1024, y: 1031, z: 8 },
  otbmMobBounds: { x: 1026, y: 1040, w: 1, h: 1, z: 8 },
  otbmFovWidth: 21, otbmFovHeight: 17,
  otbmRuntimeWidth: 21, otbmRuntimeHeight: 23,
};
GAMEDATA.hunts["abyssador-room"] = {
  name: "The Abyssador Room", level: 100, minLevel: 100, cat: "boss",
  pack: 1, monsters: ["abyssador"], color: "#3f4c58", scene: "cave",
  otbm: "abyssadorroom", otbmFloor: 8,
  otbmBounds: { x: 1016, y: 1026, w: 26, h: 26, z: 8 },
  otbmSpawn: { x: 1029, y: 1029, z: 8 },
  otbmMobBounds: { x: 1029, y: 1040, w: 1, h: 1, z: 8 },
  otbmFovWidth: 23, otbmFovHeight: 17,
  otbmRuntimeWidth: 26, otbmRuntimeHeight: 26,
};
/* Warzones 4–6 — salas próprias em z=7, origem local 0,0 (o .otbm já é o
 * recorte: sem otbmBounds). Entrada estreita ao sul; boss ao norte. */
GAMEDATA.hunts["the-baron-from-below-room"] = {
  name: "Warzone 4 — The Baron from Below", level: 100, minLevel: 100, cat: "boss",
  pack: 1, monsters: ["the-baron-from-below"], color: "#4a3d33", scene: "cave",
  otbm: "warzone4", otbmFloor: 7,
  otbmSpawn: { x: 14, y: 10, z: 7 },
  otbmMobBounds: { x: 14, y: 6, w: 1, h: 1, z: 7 },
  otbmFovWidth: 21, otbmFovHeight: 15,
  otbmRuntimeWidth: 28, otbmRuntimeHeight: 16,
};
GAMEDATA.hunts["the-count-of-the-core-room"] = {
  name: "Warzone 5 — The Count of the Core", level: 100, minLevel: 100, cat: "boss",
  pack: 1, monsters: ["the-count-of-the-core"], color: "#503a2e", scene: "cave",
  otbm: "warzone5", otbmFloor: 7,
  otbmSpawn: { x: 14, y: 18, z: 7 },
  otbmMobBounds: { x: 13, y: 8, w: 1, h: 1, z: 7 },
  otbmFovWidth: 21, otbmFovHeight: 17,
  otbmRuntimeWidth: 24, otbmRuntimeHeight: 24,
};
GAMEDATA.hunts["the-duke-of-the-depths-room"] = {
  name: "Warzone 6 — The Duke of the Depths", level: 100, minLevel: 100, cat: "boss",
  pack: 1, monsters: ["the-duke-of-the-depths"], color: "#333f4a", scene: "cave",
  otbm: "warzone6", otbmFloor: 7,
  otbmSpawn: { x: 14, y: 19, z: 7 },
  otbmMobBounds: { x: 14, y: 6, w: 1, h: 1, z: 7 },
  otbmFovWidth: 21, otbmFovHeight: 17,
  otbmRuntimeWidth: 26, otbmRuntimeHeight: 25,
};
/* A sala "bakragore-room" (world boss Rotten Blood) é registrada por
 * bloodrotten.js junto das demais rooms — spawns/bounds vêm de B.rooms. */
const BOSS_DEFS = {
  "the-monster": {
    id: "the-monster",
    name: "The Monster",
    title: "Boss dos Rats",
    hunt: "rats",
    baseMonster: "cave-rat",
    sprite: "cave-rat",
    mult: 10,
    requirement: { mission: "rats", text: "Completar tasks do Bueiro de Rookgaard" },
    cooldown: BOSS_COOLDOWN,
    loot: [
      { item: "platinum-coin", chance: 10, max: 5 },
      { item: "chain-armor", chance: 10, max: 1 },
      { item: "legion-helmet", chance: 10, max: 1 },
      { item: "studded-legs", chance: 10, max: 1 },
      { item: "copper-shield", chance: 10, max: 1 },
      { item: "mace", chance: 10, max: 1 },
      { item: "katana", chance: 10, max: 1 },
      { item: "leather-boots", chance: 10, max: 1 },
      // quiver de boss: nao existe na loja, so cai aqui
      { item: "jungle-quiver", chance: 4, max: 1 },
    ],
  },
  "goshnar-s-greed": {
    id:"goshnar-s-greed", name:"Goshnar's Greed",
    title:"Boss de Ebb and Flow", hunt:"goshnars-greed-room",
    baseMonster:"goshnar-s-greed", sprite:"goshnar-s-greed",
    hp:300000, exp:150000, damage:5000, armor:160, defense:160,
    cooldown:BOSS_COOLDOWN,
    requirement:{
      level:400, mission:"ebb-and-flow", access:"goshnar-s-greed", enforced:false,
      text:"Seja afetado por Fear 15× em Ebb and Flow para liberar Goshnar's Greed",
    },
    mechanic:"greedbeast-vulnerability",
  },
  "goshnar-s-hatred": {
    id:"goshnar-s-hatred",name:"Goshnar's Hatred",
    title:"Boss de Rotten Wasteland",hunt:"goshnars-hatred-room",
    baseMonster:"goshnar-s-hatred",sprite:"goshnar-s-hatred",
    hp:300000,exp:75000,damage:5000,armor:160,defense:160,
    cooldown:BOSS_COOLDOWN,
    requirement:{
      level:400, mission:"rotten-wasteland",access:"goshnar-s-hatred",enforced:false,
      text:"Elimine 50 Rotten Golems em Rotten Wasteland para liberar Goshnar's Hatred",
    },
    mechanic:"dreads-torment",
  },
  "goshnar-s-spite": {
    id:"goshnar-s-spite",name:"Goshnar's Spite",
    title:"Boss Soul War — Spite",hunt:"goshnars-spite-room",
    baseMonster:"goshnar-s-spite",sprite:"goshnar-s-spite",
    hp:300000,exp:75000,damage:5000,armor:160,defense:160,
    cooldown:BOSS_COOLDOWN,
    requirement:{
      level:400, enforced:false,
      text:"Requer nível 400+ (Soul War)",
    },
    mechanic:"searing-fire-bubble-qte",
  },
  "goshnar-s-malice": {
    id:"goshnar-s-malice",name:"Goshnar's Malice",
    title:"Boss de Mirrored Nightmare",hunt:"goshnars-malice-room",
    baseMonster:"goshnar-s-malice",sprite:"goshnar-s-malice",
    hp:300000,exp:75000,damage:5000,armor:160,defense:160,
    cooldown:BOSS_COOLDOWN,
    requirement:{
      level:400, mission:"dark-thais", access:"goshnar-s-malice", enforced:false,
      text:"Complete a missão Mirrored Nightmare para acessar Goshnar's Malice",
    },
    mechanic:"maze-qte-curse",
  },
  "goshnar-s-cruelty": {
    id:"goshnar-s-cruelty", name:"Goshnar's Cruelty",
    title:"Boss de Furious Crate", hunt:"goshnars-cruelty-room",
    baseMonster:"goshnar-s-cruelty", sprite:"goshnar-s-cruelty",
    hp:300000, exp:75000, damage:5000, armor:160, defense:160,
    cooldown:BOSS_COOLDOWN,
    requirement:{
      level:400, mission:"furious-crate", access:"goshnar-s-cruelty", enforced:false,
      text:"Elimine 10 monstros fiendish/influenced em Furious Crate para acessar Goshnar's Cruelty",
    },
    mechanic:"cruelty-elemental-shift",
  },
  "goshnar-s-megalomania": {
    id:"goshnar-s-megalomania",name:"Goshnar's Megalomania",
    title:"Boss final Soul War",hunt:"goshnars-megalomania-room",
    baseMonster:"goshnar-s-megalomania-green",
    sprite:"goshnar-s-megalomania-purple",
    hp:620000,exp:3000000,damage:2500,armor:55,defense:55,
    cooldown:BOSS_COOLDOWN,
    requirement:{
      level:400,
      mission:"claustrophobic-inferno",
      access:"goshnar-s-megalomania",
      // TEMP TEST: remove before release — enforced fica off com MEGA_TEST_BYPASS.
      allSoulWarTaints:true,enforced:!MEGA_TEST_BYPASS,
      text:"Sobreviva 5 min em Claustrophobic Inferno e tenha as 5 máculas Soul War",
    },
    mechanic:"aspect-phase-white-tiles",
  },
  // Ferumbras Mortal Shell — boss da Ferumbras Ascendant (Canary 15.x):
  // 300.000 HP, 2.000.000 exp, invoca 3 Demons, resist 65% em quase tudo
  // (menos físico/drown), loot oficial do boss (ids traduzidos do items.xml).
  // Timira the Many-Headed — boss das Nagas (Canary 15.x): 75.000 HP,
  // 45.500 exp, mitigação 2.07, resist 10% em energy/fire/ice/death.
  // Requisito: missão do mapa das Nagas (25 naga archer + 25 naga warrior +
  // 25 makara). Ao completar a missão o cooldown de 16h é ZERADO; ao matá-la
  // a missão volta a zero (precisa refazer para liberar de novo).
  "timira-the-many-headed": {
    id: "timira-the-many-headed",
    name: "Timira the Many-Headed",
    title: "Boss das Nagas (Marapur)",
    hunt: "timira-room",
    baseMonster: "timira-the-many-headed",
    sprite: "timira-the-many-headed",
    hp: 75000,
    exp: 45500,
    damage: 600,
    armor: 82,
    defense: 60,
    speed: 0.00007,
    requirement: {
      level: 250,
      mission: "marapur-nagas",
      text: "Matar 25 Naga Archer, 25 Naga Warrior e 25 Makara no mapa das Nagas",
    },
    cooldown: BOSS_COOLDOWN,
    // loot: usa o do canary (merge do monsterdata na baseMonster)
  },
  "ferumbras-mortal-shell": {
    id: "ferumbras-mortal-shell",
    name: "Ferumbras Mortal Shell",
    title: "Boss da Ferumbras Ascendant",
    hunt: "dt-seal",
    baseMonster: "ferumbras-mortal-shell",
    // looktype 229 do Canary = a forma do Ferumbras (não é um demon):
    // sprite própria extraída do DAT 15.x (assets/mob/ferumbras-mortal-shell.png)
    sprite: "ferumbras-mortal-shell",
    // stats DIRETOS do canary (newBossCombat usa hp/exp quando presentes)
    hp: 300000,
    exp: 2000000,
    damage: 500,
    armor: 100,
    defense: 120,
    speed: 0.00009,
    requirement: { level: 250, text: "Requer nível 250+ (Ferumbras Ascendant)" },
    cooldown: BOSS_COOLDOWN,
    // loot integral: usa as 57 entradas importadas do MONSTERDATA do servidor.
  },
  "world-boss-wz1": {
    id: "world-boss-wz1", name: "The Deathstrike", title: "World Boss — Warzone 1",
    hunt: "deathstrike-room", worldBoss: true, baseMonster: "deathstrike", sprite: "deathstrike",
    hp: 2500, exp: 0, damage: 312, armor: 80, defense: 80, cooldown: 0, loot: [],
    requirement: { text: "Entra pelo lobby da Warzone" },
  },
  "world-boss-wz2": {
    id: "world-boss-wz2", name: "Gnomevil", title: "World Boss — Warzone 2",
    hunt: "gnomevil-room", worldBoss: true, baseMonster: "gnomevil", sprite: "gnomevil",
    hp: 2500, exp: 0, damage: 500, armor: 80, defense: 80, cooldown: 0, loot: [],
    requirement: { text: "Entra pelo lobby da Warzone" },
  },
  "world-boss-wz3": {
    id: "world-boss-wz3", name: "The Abyssador", title: "World Boss — Warzone 3",
    hunt: "abyssador-room", worldBoss: true, baseMonster: "abyssador", sprite: "abyssador",
    hp: 2500, exp: 0, damage: 750, armor: 80, defense: 80, cooldown: 0, loot: [],
    requirement: { text: "Entra pelo lobby da Warzone" },
  },
  /* Warzones 4–6: hp/dano reais do Canary (a instância compartilhada sobrescreve
   * o hp pelo bossHp do servidor — 350k oficial). */
  "world-boss-wz4": {
    id: "world-boss-wz4", name: "The Baron from Below", title: "World Boss — Warzone 4",
    hunt: "the-baron-from-below-room", worldBoss: true, baseMonster: "the-baron-from-below", sprite: "the-baron-from-below",
    hp: 350000, exp: 0, damage: 550, armor: 160, defense: 160, cooldown: 0, loot: [],
    requirement: { text: "Entra pelo lobby da Warzone" },
  },
  "world-boss-wz5": {
    id: "world-boss-wz5", name: "The Count of the Core", title: "World Boss — Warzone 5",
    hunt: "the-count-of-the-core-room", worldBoss: true, baseMonster: "the-count-of-the-core", sprite: "the-count-of-the-core",
    hp: 350000, exp: 0, damage: 900, armor: 160, defense: 160, cooldown: 0, loot: [],
    requirement: { text: "Entra pelo lobby da Warzone" },
  },
  "world-boss-wz6": {
    id: "world-boss-wz6", name: "The Duke of the Depths", title: "World Boss — Warzone 6",
    hunt: "the-duke-of-the-depths-room", worldBoss: true, baseMonster: "the-duke-of-the-depths", sprite: "the-duke-of-the-depths",
    hp: 350000, exp: 0, damage: 800, armor: 160, defense: 160, cooldown: 0, loot: [],
    requirement: { text: "Entra pelo lobby da Warzone" },
  },

  // ---- EM BREVE (preview, não jogáveis) ----
  /* The Primal Menace — boss da Primal Ordeal (Gnomprona 400+).
   * Libera +1 hazard level POR CONTA quando derrotado no hazard atual
   * máximo desbloqueado (regra em bosstiary.js). Sala primal_room.otbm;
   * invoca até 5 monstros das hunts de Gnomprona (motor). */
  "the-primal-menace": {
    id: "the-primal-menace", name: "The Primal Menace",
    title: "Boss de Gnomprona", hunt: "the-primal-menace-room",
    baseMonster: "the-primal-menace", sprite: "the-primal-menace",
    hp: 400000, exp: 0, damage: 763, armor: 100, defense: 100,
    cooldown: 0,
    hazardFight: true,
    requirement: {
      level: 400, enforced: false,
      text: "Requer nível 400+ (Gnomprona)",
    },
    /* Sem loot direto: a recompensa é o hazard level (+1 por conta,
     * só vencendo no nível desbloqueado). Montaria Noxious Ripptor no
     * hazard 6 e 4× Primal Bag no hazard 12 via bosstiary.js. */
    loot: [],
  },
  "magma-bubble":      { id: "magma-bubble", name: "Magma Bubble", title: "EM BREVE", unavailable: true, sprite: "magma-bubble" },
  /* "the-mega-magmaoid": def completa em mega-magmaoid-boss.js (boss real
   * da Dwelling of the Forgotten, 250+ — esta entrada é só o catálogo). */
  "the-mega-magmaoid": { id: "the-mega-magmaoid", name: "The Mega Magmaoid", title: "Boss da Dwelling of the Forgotten", sprite: "the-mega-magmaoid" },
  /* "dragon-pack": def completa em dragon-pack-boss.js (boss real da
   * 20 Years a Cook Quest, 400+ — esta entrada é só o catálogo). */
  "dragon-pack": { id: "dragon-pack", name: "Dragon Pack", title: "Boss da 20 Years a Cook Quest", sprite: "dragon-pack" },
  /* "court-warlock": definido em court-warlock.js (boss real da Order of
   * the Stag Quest — antes era placeholder "EM BREVE"). */
  "maior-domus":       { id: "maior-domus", name: "Maior Domus", title: "EM BREVE", unavailable: true, sprite: "maior-domus", portraitImage: "assets/mob/maior-domus-preview.gif" },
  "phosphorus":        { id: "phosphorus", name: "Phosphorus", title: "EM BREVE", unavailable: true, sprite: "phosphorus", portraitImage: "assets/mob/phosphorus-preview.gif" },
  "mitmah-vanguard":   { id: "mitmah-vanguard", name: "Mitmah Vanguard", title: "EM BREVE", unavailable: true, sprite: "mitmah-vanguard" },
  /* Bakragore — Rotten Blood world boss. Entrada exclusiva pelo lobby de
   * World Boss (warzoneId "bakragore", até 5 jogadores, nível 600+). O HP
   * real vem do MONSTERDATA no servidor (660k + burden das taints). */
  "bakragore": {
    id: "bakragore", name: "Bakragore", title: "World Boss — Rotten Blood",
    hunt: "bakragore-room", worldBoss: true, baseMonster: "bakragore", sprite: "bakragore",
    hp: 660000, exp: 15000000, damage: 3000, armor: 135, defense: 135, cooldown: 0, loot: [],
    requirement: { level: 600, text: "Entra pelo lobby do World Boss (nível 600+)" },
  },
  /* "vladrukh": definido em norcferatus-fortress.js (boss real da Bloody
   * Tusks Quest — antes era placeholder "EM BREVE"). */
};
window.BOSS_DEFS = BOSS_DEFS;

/* Boss rooms Soul War são rotas imutáveis. Não reutilize `p.hunt`, mapa da
 * missão anterior ou aliases de cache: cada boss sempre resolve seu próprio
 * hunt id + OTBM dedicado. */
const SOULWAR_BOSS_ROOMS={
  "goshnar-s-greed":{hunt:"goshnars-greed-room",otbm:"goshnars_greed_room"},
  "goshnar-s-hatred":{hunt:"goshnars-hatred-room",otbm:"goshnars_hatred_room"},
  "goshnar-s-spite":{hunt:"goshnars-spite-room",otbm:"goshnars_spite_room"},
  "goshnar-s-malice":{hunt:"goshnars-malice-room",otbm:"goshars_malice_room"},
  "goshnar-s-cruelty":{hunt:"goshnars-cruelty-room",otbm:"goshnars_cruelty_room"},
  "goshnar-s-megalomania":{hunt:"goshnars-megalomania-room",otbm:"goshnars_megalomania"},
};
function bossArenaDefinition(boss){
  if(!boss)return null;const route=SOULWAR_BOSS_ROOMS[boss.id];
  if(route){
    boss.hunt=route.hunt;
    const arena=GAMEDATA.hunts[route.hunt];
    if(arena){arena.otbm=route.otbm;const key="otbm:"+route.otbm;
      if(typeof HUNTMAPS!=="undefined"&&HUNTMAPS[key])arena.mapa=key;return arena;}
  }
  return boss.hunt&&GAMEDATA.hunts[boss.hunt];
}

/* Quivers que so vem de boss (QUIVER_DEFS[x].drop). Cada um fica ligado ao
 * boss que o entrega, para o painel dizer onde consegui-lo em vez de so
 * mostrar "indisponivel". Enquanto o jogo tiver poucos bosses, os de nivel
 * mais alto ficam anotados como conteudo futuro. */
const QUIVER_DROPS = {
  "jungle-quiver": { boss: "the-monster", nome: "The Monster" },
  "candy-coated-quiver": { boss: "sugar-daddy", nome: "Sugar Daddy" },
  "eldritch-quiver": { boss: null, nome: "boss de nível 250" },
  "naga-quiver": { boss: null, nome: "boss de nível 250" },
  "alicorn-quiver": { boss: null, nome: "boss de nível 400" },
};

/* Onde conseguir um quiver de drop (texto curto para a UI) */
function quiverDropSource(slug) {
  const d = QUIVER_DROPS[slug];
  if (!d) return "";
  return d.boss ? "cai de " + d.nome : "drop de " + d.nome;
}

function bossState(p, id) {
  p.bosses = p.bosses || {};
  if (!p.bosses[id]) p.bosses[id] = { lastFight: 0, kills: 0 };
  return p.bosses[id];
}

/* O cooldown do boss só vale quando a luta realmente aconteceu: o boss deu
 * ou levou dano, ou a luta encerrou (vitória/wipe). Uma instância quebrada
 * — create nunca confirmado, watchdog matando antes do combate — não pode
 * queimar a tentativa. _bossFightEngaged vem do dreno de eventos (hit/
 * kill/taken) para o caso de o HP já ter voltado ao máximo na saída. */
function bossFightEngaged(c) {
  if (!c || !c.boss) return false;
  if (c.bossDefeated) return true;
  const mobs = Array.isArray(c.mobs) ? c.mobs : [],
    bid = String((c.boss && (c.boss.id || c.boss.slug)) || ""),
    bm = mobs.find((m) => m && (m.boss || String(m.slug || "") === bid)),
    bmax = bm ? (Number(bm.maxHp) || Number(bm.def && bm.def.hp) || 0) : 0;
  // O boss nunca nasceu = a tentativa nunca aconteceu: dano de adds da sala
  // (wormlings, lobby) e instâncias quebradas não queimam o cooldown. O bm
  // vivo cobre resume local onde o flag _bossAppeared não foi serializado.
  if (!c._bossAppeared && !(bm && Number(bm.hp) > 0)) return false;
  if (c._bossFightEngaged) return true;
  if (bm && bmax > 0 && Number(bm.hp) < bmax) return true;
  const ps = (Array.isArray(c.players) && c.players.length ? c.players
    : (c.player ? [c.player] : [])).concat(G.p ? [{ p: G.p }] : []);
  const entryVitals = c._entryVitals || {};
  for (const pl of ps) {
    const p = (pl && pl.p) || pl;
    if (p && typeof maxStats === "function") {
      const mx = Number(maxStats(p).hp) || 0;
      // Só conta HP perdido DENTRO da luta: entrar machucado (lobby, hunt
      // anterior, instância quebrada) não carimba o cooldown. Sem snapshot
      // (char que entrou depois) a régua continua sendo o HP máximo.
      const e0 = Number(entryVitals[String(p.id)]);
      const base = Number.isFinite(e0) && e0 > 0 ? Math.min(mx, e0) : mx;
      if (mx > 0 && Number(p.hp) < base) return true;
    }
  }
  return false;
}
function bossStampFight(p, bossId) {
  if (!BOSS_COOLDOWNS_ENABLED || !p || !bossId) return;
  bossState(p, bossId).lastFight = Date.now();
}

function bossReadyInfo(p, boss) {
  if (boss.unavailable) return { ok: false, reason: "Em breve", left: 0 };
  const enforceRequirement = boss.requirement &&
    (BOSS_REQUIREMENTS_ENABLED || boss.requirement.enforced) &&
    // TEMP TEST: remove before release
    !(MEGA_TEST_BYPASS && boss.id === "goshnar-s-megalomania");
  if (enforceRequirement) {
    if (boss.requirement.level && p.level < boss.requirement.level)
      return { ok: false, reason: boss.requirement.text || ("Requer nível " + boss.requirement.level), left: 0 };
    if (boss.requirement.mission && !isMissionComplete(p, boss.requirement.mission))
      return { ok: false, reason: boss.requirement.text, left: 0 };
    if (Array.isArray(boss.requirement.missions)) {
      for (const mId of boss.requirement.missions) {
        if (!isMissionComplete(p, mId))
          return { ok: false, reason: boss.requirement.text, left: 0 };
      }
    }
    if (boss.requirement.allSoulWarTaints) {
      const ok = typeof soulwarHasAllBossTaints === "function" && soulwarHasAllBossTaints(p);
      if (!ok) return { ok: false, reason: boss.requirement.text, left: 0 };
    }
    if (boss.requirement.killsRequired &&
        !feastBossesKilled(p, boss.requirement.killsRequired)) {
      return { ok: false, reason: boss.requirement.text, left: 0 };
    }
    /* Arbaziloth: 500 kills de cada Inferniarch do Azzilon Castle. */
    if (boss.requirement.azKills) {
      const need = { "broodrider-inferniarch": 500, "gorger-inferniarch": 500,
        "sineater-inferniarch": 500 };
      const ok = Object.keys(need).every((s) => Number(p.kills && p.kills[s]) >= need[s]);
      if (!ok) return { ok: false, reason: boss.requirement.text, left: 0 };
    }
    if (boss.requirement.access) {
      p.bossAccess = p.bossAccess || {};
      // Migração para personagens que já concluíram Mirrored Nightmare antes
      // de a recompensa de acesso existir.
      if (!p.bossAccess[boss.requirement.access] && boss.requirement.mission &&
          isMissionComplete(p, boss.requirement.mission))
        p.bossAccess[boss.requirement.access] = true;
      if (!p.bossAccess[boss.requirement.access])
        return { ok:false, reason:boss.requirement.text, left:0 };
    }
  }
  const st = bossState(p, boss.id);
  const left = BOSS_COOLDOWNS_ENABLED
    ? Math.max(0, (st.lastFight || 0) + (boss.cooldown || 0) - Date.now())
    : 0;
  if (left > 0) {
    const rem = typeof fmtTime === "function" ? fmtTime(Math.ceil(left / 1000)) : "";
    return { ok: false, reason: "Cooldown" + (rem ? " · " + rem : ""), left: left };
  }
  return { ok: true, reason: "Disponível", left: 0 };
}

/* Loot real do boss: o BOSS_DEFS pode não ter `loot` (ex.: a Timira usa o
 * loot do monstro base). Antes isso quebrava o modal (boss.loot.map de
 * undefined) — por isso a Timira não abria. */
function bossLootReal(boss) {
  if (boss.loot && boss.loot.length) return boss.loot;
  const base = GAMEDATA.monsters[boss.baseMonster || boss.sprite || "cave-rat"];
  return (base && base.loot) || [];
}

function bossLootText(boss) {
  return bossLootReal(boss).map((l) =>
    `${l.chance}% ${l.max > 1 ? "até " + l.max + "x " : ""}${itemName(l.item)}`);
}

/* Kill de boss vale para a CONTA inteira: qualquer personagem que
 * derrotou o boss libera o requisito para os demais (as quests são
 * 1x/conta — ex.: a Kina mata Mimar Haffar/Maior Domus e o Pally já
 * entra na Radiant Skyhold). Agrega o char atual + os demais do cache
 * da conta (snapshot/data em accountCharacterCacheRead). */
function accountBossKilled(p, slug) {
  const killedIn = (bosses) =>
    !!(bosses && bosses[slug] && Number(bosses[slug].kills) > 0);
  if (killedIn(p && p.bosses)) return true;
  if (typeof accountCharacterCacheRead !== "function") return false;
  for (const row of (accountCharacterCacheRead() || [])) {
    if (!row || (p && p.id != null && String(row.id) === String(p.id))) continue;
    const d = row.snapshot || (() => {
      try { return typeof row.data === "string" ? JSON.parse(row.data) : row.data; }
      catch (e) { return null; }
    })();
    if (killedIn(d && d.bosses)) return true;
  }
  return false;
}

/* The Pale Worm: matou os outros bosses listados no requirement? */
function feastBossesKilled(p, ids) {
  if (!p || !Array.isArray(ids)) return false;
  for (const id of ids) if (!accountBossKilled(p, id)) return false;
  return true;
}

function bossAccessChecklist(p, boss) {
  const req = boss && boss.requirement;
  if (!req) return [];
  const items = [];
  if (req.level)
    items.push({ ok: (p.level || 0) >= req.level, label: "Nível " + req.level + "+" });
  if (req.killsRequired && Array.isArray(req.killsRequired)) {
    for (const id of req.killsRequired) {
      const name = (BOSS_DEFS[id] && BOSS_DEFS[id].name) || id;
      items.push({ ok: accountBossKilled(p, id), label: name });
    }
  }
  if (req.mission) {
    const def = MISSION_DEFS[req.mission];
    const title = def && def.title ? def.title.replace(/^Missão:\s*/i, "") : req.mission;
    const done = !!(p.missionsDone && p.missionsDone[req.mission]) ||
      isMissionComplete(p, req.mission);
    let progress = "";
    if (def && def.tasks && def.tasks.length && !done) {
      const st = missionState(p, req.mission);
      if (def.tasks.length === 1) {
        const task = def.tasks[0];
        const key = task.monster || task.counter;
        const cur = key ? (st.progress[key] || 0) : 0;
        if (task.surviveSec || task.huntTimeSec || task.counter === "survive" || task.counter === "hunt-time") {
          const target = task.surviveSec || task.huntTimeSec || task.target || 300;
          progress = ` (${formatSurviveClock(cur)}/${formatSurviveClock(target)})`;
        } else {
          progress = ` (${Math.min(cur, task.target)}/${task.target})`;
        }
      } else {
        const doneTasks = def.tasks.filter((t) => {
          const key = t.monster || t.counter;
          return key && (st.progress[key] || 0) >= t.target;
        }).length;
        progress = ` (${doneTasks}/${def.tasks.length})`;
      }
    }
    items.push({ ok: done, label: title + progress });
  }
  if (Array.isArray(req.missions)) {
    for (const mId of req.missions) {
      const def = MISSION_DEFS[mId];
      const title = def && def.title ? def.title.replace(/^Missão:\s*/i, "") : mId;
      const done = !!(p.missionsDone && p.missionsDone[mId]) || isMissionComplete(p, mId);
      let progress = "";
      if (def && def.tasks && def.tasks.length && !done) {
        const st = missionState(p, mId);
        const doneTasks = def.tasks.filter((t) => {
          const key = t.monster || t.counter;
          return key && (st.progress[key] || 0) >= t.target;
        }).length;
        progress = ` (${doneTasks}/${def.tasks.length})`;
      }
      items.push({ ok: done, label: title + progress });
    }
  }
  if (req.access) {
    p.bossAccess = p.bossAccess || {};
    if (!p.bossAccess[req.access] && req.mission &&
        (!!(p.missionsDone && p.missionsDone[req.mission]) || isMissionComplete(p, req.mission)))
      p.bossAccess[req.access] = true;
    items.push({ ok: !!p.bossAccess[req.access], label: "Acesso ao boss liberado" });
  }
  if (req.allSoulWarTaints) {
    const ok = typeof soulwarHasAllBossTaints === "function" && soulwarHasAllBossTaints(p);
    items.push({ ok: !!ok, label: "5 máculas Soul War ativas" });
  }
  return items;
}

/* Gate genérico de hunt (hu.requirement) — mesmos campos do requirement
 * de boss: level, killsRequired (p.bosses[slug].kills), mission/missions
 * (isMissionComplete ou missionsDone). Usado por startHunt e pelo badge
 * de cadeado no modal de hunts. */
function huntRequirementCheck(p, hu) {
  const req = hu && hu.requirement;
  if (!req || !p) return { ok: true };
  if (req.level && (Number(p.level) || 0) < req.level)
    return { ok: false, reason: req.text || ("Requer nível " + req.level) };
  if (Array.isArray(req.killsRequired)) {
    for (const id of req.killsRequired) {
      if (!accountBossKilled(p, id))
        return { ok: false, reason: req.text || ("Derrotar " + id) };
    }
  }
  const missionOk = (mId) =>
    !!(p.missionsDone && p.missionsDone[mId]) || isMissionComplete(p, mId);
  if (req.mission && !missionOk(req.mission))
    return { ok: false, reason: req.text || "Complete a missão requerida." };
  if (Array.isArray(req.missions))
    for (const mId of req.missions)
      if (!missionOk(mId))
        return { ok: false, reason: req.text || "Complete a missão requerida." };
  return { ok: true };
}

/* Catálogo público de bosses — mesmo padrão do modal de hunts. */
const BOSS_MODAL_SECTIONS = [
  {
    title: "BOSSES 1–250",
    minLevel: 150,
    ids: ["leiden", "tentugly-s-head", "black-vixen", "bloodback", "darkfang", "shadowpelt", "sharpclaw", "katex-blood-tongue", "srezz-yellow-eyes", "utua-stone-sting", "yirkas-blue-scales", "sugar-daddy", "sugar-mommy", "urmahlullu-the-weakened", "sir-leonard", "ungrezz"],
  },
  {
    title: "HEART OF DESTRUCTION 150+",
    minLevel: 150,
    ids: ["aftershock", "anomaly", "eradicator", "outburst", "realityquake", "rupture"],
  },
  {
    title: "DEEPLING WORLD",
    minLevel: 150,
    ids: ["jaul", "obujos", "tanjis", "brokul"],
  },
  {
    title: "DREAM COURTS 200+",
    minLevel: 200,
    ids: ["plagueroot", "alptramun", "izcandar-champion-of-summer", "izcandar-champion-of-winter", "malofur-mangrinder", "maxxenius"],
  },
  {
    title: "BOSSES 250+",
    minLevel: 250,
    ids: ["timira-the-many-headed", "scarlett-etzel", "faceless-bane", "doctor-marrow", "grand-master-oberon", "ratmiral-blackwhiskers", "the-brainstealer", "drume", "mitmah-vanguard", "the-mega-magmaoid"],
  },
  {
    title: "FEAST OF SOULS 250+",
    minLevel: 250,
    ids: ["the-dread-maiden", "the-fear-feaster", "the-unwelcome", "brain-head"],
  },
  {
    title: "BOSSES 400+",
    minLevel: 400,
    ids: ["arbaziloth", "magma-bubble", "the-primal-menace", "vladrukh", "dragon-pack"],
  },
  {
    title: "SOULWAR 400+",
    minLevel: 400,
    ids: [
      "goshnar-s-malice",
      "goshnar-s-spite",
      "goshnar-s-greed",
      "goshnar-s-hatred",
      "goshnar-s-cruelty",
    ],
  },
  {
    title: "BLOODROTTEN 600+",
    minLevel: 600,
    ids: ["murcion", "vemiath", "chagorz", "ichgahal"],
  },
  {
    title: "BOSSES 800+",
    minLevel: 800,
    ids: ["mimar-haffar", "maior-domus"],
  },
];

// SQMs de preparo da Annihilator (coords locais do .otbm — igual
// ANNIHILATOR_CELLS.prep/.entrance do servidor).
const ANNIHILATOR_PREP_CELLS = [[16, 23], [17, 23], [18, 23], [19, 23]];
const ANNIHILATOR_ENTRANCE_CELLS = [[13, 11], [14, 11], [15, 11], [16, 11]];
/* Alavanca em coordenadas de célula local (mapa 39×34, bounds x1007 y1015).
 * Botão "PRONTO" pulsando em vermelho sobre a alavanca — clique puxa ela. */
const ANNIHILATOR_LEVER_CELL = [20, 23];
const ANNIHILATOR_GRID = { w: 39, h: 34 };
function annihilatorChestClick(cell) {
  const c = G.combat;
  if (!cell || c?.questId !== "annihilator" || typeof ANNIHILATOR === "undefined") return false;
  const b = ANNIHILATOR.bounds;
  const chest = ANNIHILATOR.chests.find((ch) => ch.x - b.x === cell.cx && ch.y - b.y === cell.cy);
  if (!chest || !c.player) return false;
  c.annihilatorPendingChest = { reward: chest.reward, id: String(c.player.id || G.p.id), chest };
  c.player.walkGoal = { cx: chest.x - b.x, cy: chest.y - b.y + 1 };
  return true;
}
async function annihilatorPollChest() {
  const c = G.combat, pending = c?.annihilatorPendingChest;
  if (!pending || pending.busy || typeof ANNIHILATOR === "undefined") return;
  const pl = (c.players || []).find((p) => String(p.id) === pending.id) || c.player;
  if (!pl || !(pl.p?.hp > 0)) { c.annihilatorPendingChest = null; return; }
  const b = ANNIHILATOR.bounds;
  if (pl.moving || Math.max(Math.abs(pl.cx - (pending.chest.x - b.x)), Math.abs(pl.cy - (pending.chest.y - b.y))) > 1) return;
  pending.busy = true;
  try {
    const token = sessionToken();
    if (typeof accountTickInstance === "function") await accountTickInstance(token);
    await accountQueueInstance(async () => {
      const body = Object.assign({ token, char_id: Number(pending.id), reward: pending.reward,
        instance_id: ACCOUNT_INSTANCE.id, expected_version: Number(ACCOUNT_INSTANCE.version) }, accountLeaseFields());
      const r = await fetch((typeof ACCOUNT_API_URL !== "undefined" ? ACCOUNT_API_URL : "") + "/api/instance/annihilator-chest", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const data = await r.json();
      if (data.instance && typeof accountInstanceApply === "function") accountInstanceApply(data.instance);
      if (!r.ok || !data.ok) throw new Error(data.msg || "Não foi possível abrir o baú.");
      const name = GAMEDATA.items[pending.reward]?.n || pending.reward;
      toast(name + " recebido no Reward Chest!", "level");
    });
  } catch (e) { toast(e.message || "Não foi possível abrir o baú.", "bad"); }
  finally { if (c.annihilatorPendingChest === pending) c.annihilatorPendingChest = null; }
}
let _anniLeverBtnStyleInjected = false;
function annihilatorShowLeverButton() {
  const canvas = document.getElementById("scene");
  if (!canvas) return;
  if (!_anniLeverBtnStyleInjected) {
    _anniLeverBtnStyleInjected = true;
    const st = document.createElement("style");
    st.textContent = `
#anni-lever-btn{position:absolute;z-index:60;width:38px;height:38px;border-radius:50%;
 border:2px solid #ff5a4a;background:radial-gradient(circle,#5a1208,#2a0804);cursor:pointer;
 animation:anni-lever-pulse .7s ease-in-out infinite alternate;transform:translate(-50%,-50%)}
#anni-lever-btn .pronto{position:absolute;left:50%;top:-18px;transform:translateX(-50%);
 color:#ff8a7a;font:bold 11px/1 monospace;text-shadow:0 0 6px #ff2a1a;white-space:nowrap;
 animation:anni-pronto-rise 1.2s ease-in-out infinite}
@keyframes anni-lever-pulse{from{box-shadow:0 0 4px 1px rgba(255,60,40,.35)}to{box-shadow:0 0 18px 6px rgba(255,60,40,.85)}}
@keyframes anni-pronto-rise{0%,100%{transform:translateX(-50%) translateY(0);opacity:.75}50%{transform:translateX(-50%) translateY(-7px);opacity:1}}`;
    document.head.appendChild(st);
  }
  let btn = document.getElementById("anni-lever-btn");
  if (!btn) {
    btn = document.createElement("button");
    btn.id = "anni-lever-btn";
    btn.type = "button";
    btn.title = "Puxar a alavanca — PRONTO";
    btn.innerHTML = `<span class="pronto">PRONTO</span>`;
    btn.addEventListener("click", () => {
      annihilatorHideLeverButton();
      /* Flag não cabe no visual_state do checkpoint — endpoint dedicado. */
      if (typeof accountApiConfigured === "function" && accountApiConfigured() &&
          typeof sessionToken === "function" && G.p && G.p.id &&
          typeof ACCOUNT_INSTANCE !== "undefined" && ACCOUNT_INSTANCE && ACCOUNT_INSTANCE.id) {
        const body = Object.assign({
          token: sessionToken(), char_id: Number(G.p.id),
          instance_id: ACCOUNT_INSTANCE.id,
          expected_version: Number(ACCOUNT_INSTANCE.version) || 0,
        }, typeof accountLeaseFields === "function" ? accountLeaseFields() : {});
        fetch((typeof ACCOUNT_API_URL !== "undefined" ? ACCOUNT_API_URL : "") + "/api/instance/annihilator-lever", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }).then(() => { if (typeof toast === "function") toast("Alavanca puxada!", "level"); })
          .catch(() => { if (typeof toast === "function") toast("Não foi possível puxar a alavanca.", "bad"); });
      } else if (G.p) {
        /* Offline/teste local: flag direto no blob (checkpoint carrega). */
        G.p.annihilatorLever = true;
        if (typeof toast === "function") toast("Alavanca puxada!", "level");
      }
    });
    const parent = canvas.parentElement;
    if (parent && getComputedStyle(parent).position === "static") parent.style.position = "relative";
    (parent || document.body).appendChild(btn);
  }
  /* Posição pela projeção do FOV (21×13 centrado no mapa 39×34), igual ao
   * renderer — posicionar por % da grade cai no SQM errado. */
  const c = G.combat || {};
  const gridW = Number(c.gridW) || ANNIHILATOR_GRID.w, gridH = Number(c.gridH) || ANNIHILATOR_GRID.h;
  const fovW = Number(c.huntMap && c.huntMap.fovWidth) || 21;
  const fovH = Number(c.huntMap && c.huntMap.fovHeight) || 13;
  const ox = Math.max(0, (gridW - fovW) / 2), oy = Math.max(0, (gridH - fovH) / 2);
  const rect = canvas.getBoundingClientRect();
  const px = (ANNIHILATOR_LEVER_CELL[0] + 0.5 - ox) * (rect.width / fovW);
  const py = (ANNIHILATOR_LEVER_CELL[1] + 0.5 - oy) * (rect.height / fovH);
  btn.style.left = px.toFixed(1) + "px";
  btn.style.top = py.toFixed(1) + "px";
  btn.style.display = "block";
}
function annihilatorHideLeverButton() {
  const btn = document.getElementById("anni-lever-btn");
  if (btn) btn.style.display = "none";
}

function openAnnihilatorPrep() {
  const modal = $("#modal"), body = $("#modal-body");
  if (!modal || !body || !G.combat) return;
  const players = (G.combat.players || [])
    .filter((e) => e && e.p && e.p.hp > 0)
    .map((e, i) => ({ ent: e, id: String(e.id || i), name: e.p.name || ("Player " + (i + 1)) }));
  if (!players.length) return;
  const order = window.__annPrepOrder =
    (window.__annPrepOrder || []).filter((id) => players.some((p) => p.id === id))
      .concat(players.map((p) => p.id).filter((id) => !window.__annPrepOrder || !window.__annPrepOrder.includes(id)));
  const roles = ["Blocker", "Shooter 1", "Shooter 2", "Shooter 3"];
  const render = () => {
    body.innerHTML = `<div class="panel-title">Annihilator — Posicionamento
      <button class="sm" id="ann-prep-close" style="margin-left:auto">Fechar</button></div>
      <div class="panel-body" style="max-width:480px">
        <div class="tiny dim mb8">Organize a ordem dos 4 nos SQMs de preparo
          (esquerda → direita = esquerda → direita na entrada). Depois clique em
          <b>Posicionar</b>: cada personagem caminha até seu SQM. Quando todos
          estiverem parados nos SQMs por 3s, a alavanca dispara.</div>
        <div class="row" style="gap:8px;justify-content:center;margin:10px 0">
          ${order.map((id, i) => {
            const pl = players.find((p) => p.id === id); if (!pl) return "";
            const pv = (typeof OutfitRenderer !== "undefined" && OutfitRenderer.preview)
              ? OutfitRenderer.preview(pl.ent.p || pl.ent, "s") : null;
            return `<div class="ann-prep-slot" style="text-align:center">
              <div class="tiny dim">${roles[i] || ""}</div>
              <div style="border:1px solid #3a3324;border-radius:4px;padding:4px;width:56px;height:56px;display:flex;align-items:center;justify-content:center">
                ${pv ? `<img src="${pv}" style="max-width:48px;max-height:48px">` : `<span class="tiny">${pl.name}</span>`}
              </div>
              <div class="tiny" style="max-width:64px;overflow:hidden;text-overflow:ellipsis">${pl.name}</div>
              <div class="row" style="gap:2px;justify-content:center;margin-top:2px">
                ${i > 0 ? `<button class="sm" data-ann-move="${i}:-1">◀</button>` : ""}
                ${i < order.length - 1 ? `<button class="sm" data-ann-move="${i}:1">▶</button>` : ""}
              </div>
            </div>`;
          }).join("")}
        </div>
        <div class="row" style="gap:6px;justify-content:center">
          <button class="primary sm" id="ann-prep-go">Posicionar</button>
        </div>
      </div>`;
    body.querySelectorAll("[data-ann-move]").forEach((b) =>
      b.addEventListener("click", () => {
        const [i, d] = b.dataset.annMove.split(":").map(Number);
        const j = i + d;
        [order[i], order[j]] = [order[j], order[i]];
        render();
      }));
    const go = $("#ann-prep-go");
    if (go) go.addEventListener("click", () => {
      order.forEach((id, i) => {
        const pl = players.find((p) => p.id === id);
        const cell = ANNIHILATOR_PREP_CELLS[i];
        if (pl && cell && pl.ent) pl.ent.walkGoal = { cx: cell[0], cy: cell[1] };
      });
      modal.classList.remove("show");
      toast("Personagens indo aos SQMs de preparo…");
    });
    const close = $("#ann-prep-close");
    if (close) close.onclick = () => modal.classList.remove("show");
  };
  render();
  modal.classList.add("show");
}

function openAnnihilatorIntro() {
  const modal = $("#modal"), body = $("#modal-body");
  if (!modal || !body) return;
  body.innerHTML = `<div class="panel-title">Annihilator Quest
    <button class="sm" id="ann-intro-close" style="margin-left:auto">Fechar</button></div>
    <div class="panel-body" style="max-width:460px">
      <p class="small"><b style="color:#ffe680">1 · Preparo:</b> posicione os 4 personagens nos
        <b>SQMs de preparo</b> marcados na sala.</p>
      <p class="small"><b style="color:#ffe680">2 · Alavanca:</b> mantendo todos nos SQMs por
        <b>3 segundos</b>, a alavanca ativa — o grupo é teleportado para a entrada.</p>
      <p class="small"><b style="color:#ffe680">3 · Luta:</b> elimine os <b>6 Demons</b>.</p>
      <p class="small"><b style="color:#ffe680">4 · Saída:</b> os sobreviventes caminham até os
        SQMs de saída ao norte.</p>
      <p class="small"><b style="color:#ffe680">5 · Recompensa:</b> cada sobrevivente escolhe
        <b>1 item</b> — demon armor, magic sword, stonecutter axe ou demonbone (máx. 4 por conta).</p>
    </div>`;
  modal.classList.add("show");
  const close = $("#ann-intro-close");
  if (close) close.onclick = () => modal.classList.remove("show");
}

function renderBosses(p) {
  const el = $("#bosses-modal-list");
  if (!el || !p) return;
  const card = (id) => {
    const b = BOSS_DEFS[id];
    if (!b || b.worldBoss) return "";
    const r = bossReadyInfo(p, b);
    const checks = bossAccessChecklist(p, b);
    const portrait = typeof bossMobImg === "function"
      ? bossMobImg(b.sprite, 40) : mobImg(b.sprite, 40);
    const checksHtml = checks.length
      ? `<span class="boss-access-list">${checks.map((c) =>
          `<span class="boss-access-item ${c.ok ? "ok" : "no"}">${c.ok ? "☑" : "☐"} ${c.label}</span>`
        ).join("")}</span>`
      : "";
    return `<button type="button" class="hunt-card hunt-modal-card hunt-canary-card boss-modal-card ${r.ok ? "" : "locked"}" data-boss-info="${id}">
      <span class="mobs" aria-hidden="true">${portrait}</span>
      <span class="info">
        <span class="nm">${b.name}</span>
        <span class="meta">${b.title || ""}</span>
        ${checksHtml}
      </span>
      <span class="risk ${r.ok ? "low" : "high"}">${r.left ? "Cooldown" : (r.ok ? "Disponível" : "Pendente")}</span>
    </button>`;
  };
  const soonIds = Object.keys(BOSS_DEFS).filter((id) => BOSS_DEFS[id].unavailable);
  let soonHtml = "";
  if (soonIds.length) {
    const soonCard = (id) => {
      const b = BOSS_DEFS[id];
      const portrait = b.portraitImage
        ? `<img class="boss-soon-portrait" src="${b.portraitImage}" width="40" height="40" alt="">`
        : (typeof bossMobImg === "function" ? bossMobImg(b.sprite, 40) : mobImg(b.sprite, 40));
      return `<button type="button" class="hunt-card hunt-modal-card hunt-canary-card boss-modal-card locked" data-boss-info="${id}">
        <span class="mobs" aria-hidden="true">${portrait}</span>
        <span class="info"><span class="nm">${b.name}</span><span class="meta">${b.title || ""}</span></span>
        <span class="risk high">Em breve</span></button>`;
    };
    soonHtml = `<section class="hunt-modal-section boss-modal-section accordion-section">
      <div class="hunt-cat-title accordion-head" role="button" tabindex="0" aria-expanded="false">EM BREVE</div>
      <div class="hunts-group collapsed">${soonIds.map(soonCard).join("")}</div></section>`;
  }
  el.innerHTML = soonHtml + BOSS_MODAL_SECTIONS.map((section) => {
    const levelOk = !section.minLevel || (p.level || 0) >= section.minLevel;
    const cards = section.ids.map(card).filter(Boolean).join("");
    const gate = section.minLevel
      ? `<span class="boss-section-gate ${levelOk ? "ok" : "no"}">${levelOk ? "☑" : "☐"} Nível ${section.minLevel}+</span>`
      : "";
    return `<section class="hunt-modal-section boss-modal-section accordion-section ${levelOk ? "" : "boss-section-locked"}">
      <div class="hunt-cat-title accordion-head" role="button" tabindex="0"
        aria-expanded="false">${section.title} ${gate}</div>
      <div class="hunts-group collapsed">${cards || `<div class="hunt-section-empty">Em breve</div>`}</div>
    </section>`;
  }).join("");
  if (typeof bindCatalogAccordion === "function") bindCatalogAccordion(el, "accordion");
  $$("#bosses-modal-list [data-boss-info]").forEach((btn) =>
    btn.addEventListener("click", () => {
      const body = $("#modal-body");
      if (body) body.classList.remove("bosses-modal-shell");
      openBossModal(btn.dataset.bossInfo);
    }));
}

function openBossesCatalogModal() {
  if (!G.p) return;
  const modal = $("#modal"), body = $("#modal-body");
  body.classList.remove(
    "hunts-modal-shell", "boss-modal-shell", "reward-modal-shell",
    "npcs-modal-shell", "cidade-modal-shell", "ranking-modal-shell",
    "lootcfg-modal-shell", "imb-modal-shell"
  );
  body.classList.add("bosses-modal-shell");
  body.innerHTML = `<div class="panel-title bosses-modal-title">
      <span class="bosses-megalomania-icon" aria-hidden="true"></span>
      <span>BOSSES</span><button class="sm" id="bosses-modal-close">Fechar</button>
    </div><div class="panel-body" id="bosses-modal-list"></div>`;
  modal.classList.add("show");
  $("#bosses-modal-close").addEventListener("click", () => {
    modal.classList.remove("show");
    body.classList.remove("bosses-modal-shell");
  });
  renderBosses(G.p);
}

/* Stats do boss: diretos (hp/exp/damage/armor no BOSS_DEFS, como o
 * Ferumbras Mortal Shell) ou escalados do monstro base pelo mult. */
function bossStats(boss) {
  const base = GAMEDATA.monsters[boss.baseMonster || boss.sprite] ||
    GAMEDATA.monsters["cave-rat"];
  const mult = applyBossMultiplier(base, boss.mult || 10);
  return {
    hp: boss.hp || mult.hp,
    exp: boss.exp || mult.exp,
    damage: boss.damage || mult.damage,
    armor: boss.armor || mult.armor,
    defense: boss.defense || base.defense || 0,
  };
}

function openBossModal(id, backTo) {
  const boss = BOSS_DEFS[id];
  if (!boss) return;
  // Voltar retorna à aba que abriu o detalhe (catálogo BOSSES hoje; o
  // parâmetro cobre futuras origens — world bosses/hunts usam o mesmo
  // padrão huntinfo-back / wb-detail-back).
  const back = typeof backTo === "function" ? backTo : openBossesCatalogModal;
  if (boss.unavailable) {
    toast(boss.name + " chega em breve.", "bad");
    return;
  }
  const ready = bossReadyInfo(G.p, boss);
  const st = bossState(G.p, id);
  const drops = bossLootReal(boss);
  const stats = bossStats(boss);
  const base = GAMEDATA.monsters[boss.baseMonster || boss.sprite] || {};
  // Overrides do BOSS_DEFS (ex.: The Unwelcome neutro) vencem o monstro base.
  const bossResist = Object.assign({}, base.resist || {}, boss.resist || {});
  const elements = ["physical", "earth", "energy", "fire", "ice", "holy", "death"];
  const resistHtml = elements.map((el) =>
    resistRowHtml(el, bossResist[el] || 0)).join("");
  const lootHtml = drops.map((l) => {
    const name = itemName(l.item);
    const title = `${name} · ${l.chance}% de chance${l.max > 1 ? ` · até ${l.max}x` : ""}`;
    const border = typeof itemClsBorder === "function" ? itemClsBorder(l.item) : "";
    // % de drop SEMPRE visível (TibiaWiki): label fixo embaixo do ícone,
    // além do tooltip completo no hover.
    const pct = Number(l.chance) || 0;
    return `<div class="hunt-loot-slot loot-with-chance ${border}" data-boss-drop="${l.item}"
      title="${title}" aria-label="${title}">${itemImg(l.item, 28)}
      <span class="loot-chance">${pct}%</span></div>`;
  }).join("") || `<span class="tiny dim">Sem loot.</span>`;

  const checks = bossAccessChecklist(G.p, boss);
  const checksHtml = checks.length
    ? `<div class="boss-detail-access">${checks.map((c) =>
        `<div class="boss-access-item ${c.ok ? "ok" : "no"}">${c.ok ? "☑" : "☐"} ${c.label}</div>`
      ).join("")}</div>`
    : "";
  /* Gnomprona (hazardFight): box 1–12 para escolher o hazard da luta.
   * Só libera o próximo nível se lutar no hazard máximo desbloqueado. */
  const bossHzBox = !boss.hazardFight ? "" : (() => {
    const unlock = typeof gnompronaHazardUnlock === "function" ? gnompronaHazardUnlock(G.p) : 0;
    const active = typeof gnompronaHazardActive === "function" ? gnompronaHazardActive(G.p) : 0;
    const nums = [];
    for (let i = 1; i <= 12; i++) {
      const cls = i === active ? "on" : (i <= unlock ? "ok" : "lock");
      nums.push(`<button class="hazard-num ${cls}" data-hazard="${i}" ${i <= unlock ? "" : "disabled"}>${i}</button>`);
    }
    return `<div class="hazard-box">
      <div class="hazard-box-head">
        <span class="hazard-box-title">HAZARD LEVEL</span>
        <span class="tiny dim">${unlock
          ? `luta em <b>${active}</b> · vença em <b>${unlock}</b> para liberar o próximo`
          : "sem hazard desbloqueado — derrote-o para liberar o nível 1"}</span>
      </div>
      <div class="hazard-nums">${nums.join("")}</div>
    </div>`;
  })();
  const modalBox = $("#modal-body");
  modalBox.classList.remove("reward-modal-shell", "bosses-modal-shell", "hunts-modal-shell");
  modalBox.classList.add("boss-modal-shell");
  const portrait = (typeof bossMobImg === "function" ? bossMobImg : mobImg);
  modalBox.innerHTML = `
    <div class="panel-title">
      <button class="sm" id="boss-back">← Voltar</button>
      <span style="margin-left:6px;display:inline-flex;align-items:center;gap:6px">
      ${portrait(boss.sprite, 24)}
      ${boss.name} — <span class="dim" style="font-weight:normal">${boss.title}</span></span>
      <span style="flex:1"></span><button class="sm" id="boss-close">✕</button>
    </div>
    <div class="panel-body boss-detail-body">
      <div class="boss-detail-summary">
        <span>Disponibilidade: <b style="color:${ready.ok ? "#9ce84a" : "#ff9a6a"}">${ready.reason}</b></span>
        <span>Vitórias: <b>${fmtFull(st.kills || 0)}</b></span>
      </div>
      ${checksHtml}
      ${bossHzBox}
      <div class="hunt-best-card boss-best-card">
        <div class="hunt-best-sprite boss-best-sprite">${portrait(boss.sprite, 76)}</div>
        <div class="hunt-best-name">${boss.name}</div>
        <div class="hunt-best-stat"><span>HP</span><b>${fmtFull(stats.hp)}</b></div>
        <div class="hunt-best-stat"><span>Exp</span><b>${fmtFull(stats.exp)}</b></div>
        <div class="hunt-best-title">RESISTÊNCIAS</div>
        <div class="hunt-best-resists boss-best-resists">${resistHtml}</div>
        <div class="hunt-best-title">LOOT</div>
        <div class="hunt-best-loot boss-best-loot">${lootHtml}</div>
      </div>
      <button class="danger full mt8" id="boss-fight" ${ready.ok ? "" : "disabled"}>FIGHT</button>
      <div class="tiny dim mt8 center">O loot vai para o
        <img src="assets/item/reward-chest.png" class="boss-reward-inline" alt="Reward Chest"> Reward Chest.</div>
    </div>`;
  $$("#modal-body [data-boss-drop]").forEach((el, index) => {
    const drop = drops[index];
    if (!drop) return;
    // Tooltip garantido com NOME + % de chance (cabeçalho) + corpo completo
    // do item (itemTip). Não depende de bindFullItemTooltip.
    el.addEventListener("mouseenter", () => {
      if (typeof dropTooltipHtml === "function" && typeof showTip === "function")
        showTip(dropTooltipHtml(drop.item, boss.name, drop));
    });
    el.addEventListener("mouseleave", () => {
      if (typeof hideTip === "function") hideTip();
    });
  });
  const closeBossModal = () => {
    if (typeof hideTip === "function") hideTip();
    $("#modal").classList.remove("show");
    modalBox.classList.remove("boss-modal-shell");
  };
  $("#modal").classList.add("show");
  $("#boss-close").addEventListener("click", closeBossModal);
  $("#boss-back").addEventListener("click", () => {
    if (typeof hideTip === "function") hideTip();
    back();
  });
  // Hazard level do The Primal Menace: escolha vale para a luta (e para
  // as hunts gnomprona — mesma sel da conta).
  $$("#modal-body [data-hazard]").forEach((el) => {
    el.addEventListener("click", () => {
      if (typeof gnompronaSetHazard !== "function") return;
      gnompronaSetHazard(G.p, Number(el.dataset.hazard));
      openBossModal(id, backTo);
    });
  });
  $("#boss-fight").addEventListener("click", () => {
    closeBossModal();
    // Megalomania: Fight sempre abre o lobby (nunca combate direto).
    if (id === "goshnar-s-megalomania") {
      const openLobby = (typeof megaLobbyOpenFromBoss === "function" && megaLobbyOpenFromBoss) ||
        (typeof window !== "undefined" && window.megaLobbyOpenFromBoss);
      if (typeof openLobby === "function") {
        openLobby();
        return;
      }
      toast("Lobby Megalomania indisponível. Recarregue a página.", "bad");
      return;
    }
    // The Pale Worm: Fight sempre abre o lobby 1–9 (nunca combate direto).
    if (id === "the-pale-worm") {
      const openLobby = (typeof paleLobbyOpenFromBoss === "function" && paleLobbyOpenFromBoss) ||
        (typeof window !== "undefined" && window.paleLobbyOpenFromBoss);
      if (typeof openLobby === "function") {
        openLobby();
        return;
      }
      toast("Lobby do Pale Worm indisponível. Recarregue a página.", "bad");
      return;
    }
    /* Arbaziloth: escolha de modo (fácil/hard) antes do combate. */
    if (id === "arbaziloth") { arbazilothPickMode(id); return; }
    startBoss(id);
  });
}
/* Seletor de modo do Arbaziloth — box com FÁCIL/DIFÍCIL + confirmar. */
let _arbaModeBox = null;
function arbazilothPickMode(id) {
  const boss = (typeof BOSS_DEFS !== "undefined" && BOSS_DEFS[id]) || {};
  if (_arbaModeBox) _arbaModeBox.remove();
  _arbaModeBox = document.createElement("div");
  _arbaModeBox.id = "arba-mode-box";
  _arbaModeBox.style.cssText = "position:fixed;inset:0;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;z-index:9999";
  _arbaModeBox.innerHTML = `<div style="background:#1c1408;border:2px solid #8a5a1a;padding:18px 22px;text-align:center;min-width:260px">
    <div style="color:#e8c27a;font:bold 14px monospace;margin-bottom:12px">ARBAZILOTH — escolha o modo</div>
    <button id="arba-facil" style="display:block;width:100%;margin:6px 0;padding:10px;background:#2a3a1a;color:#a8d878;border:1px solid #5a8a3a;cursor:pointer">FÁCIL — stats ×0.6</button>
    <button id="arba-hard" style="display:block;width:100%;margin:6px 0;padding:10px;background:#3a1a14;color:#f0a890;border:1px solid #a04030;cursor:pointer">DIFÍCIL — stats ×1.0</button>
    <button id="arba-cancel" style="margin-top:8px;padding:6px 14px;background:none;color:#9a8a6a;border:1px solid #555;cursor:pointer">Cancelar</button>
  </div>`;
  document.body.appendChild(_arbaModeBox);
  const pick = (mode) => {
    const m = boss.modes && boss.modes[mode];
    if (m) boss.mult = m.mult;
    _arbaModeBox.remove(); _arbaModeBox = null;
    startBoss(id);
  };
  _arbaModeBox.querySelector("#arba-facil").addEventListener("click", () => pick("facil"));
  _arbaModeBox.querySelector("#arba-hard").addEventListener("click", () => pick("hard"));
  _arbaModeBox.querySelector("#arba-cancel").addEventListener("click", () => { _arbaModeBox.remove(); _arbaModeBox = null; });
}

function startBoss(id, force, arenaReady) {
  window.FORGE_DEBUG_COUNT = { fatal: 0, momentum: 0, ruse: 0, transcendence: 0 };
  const boss = BOSS_DEFS[id];
  if (!boss) return;
  if (boss.unavailable) {
    toast(boss.name + " ainda não está disponível (em breve).", "bad");
    return;
  }
  if (boss.worldBoss) {
    toast("World Boss entra pelo lobby da Warzone.", "bad");
    return;
  }
  // Megalomania: abre lobby antes do combate (bypass só libera taints/gates, não o lobby).
  // `__MEGA_LOBBY_STARTING` / `__MEGA_LOBBY_FOLLOW` = start interno pós-lobby.
  if (id === "goshnar-s-megalomania" && !force && !window.__MEGA_LOBBY_STARTING &&
      !window.__MEGA_LOBBY_FOLLOW) {
    const openLobby = (typeof megaLobbyOpenFromBoss === "function" && megaLobbyOpenFromBoss) ||
      (typeof window !== "undefined" && window.megaLobbyOpenFromBoss);
    if (typeof openLobby === "function") {
      openLobby();
      return;
    }
    toast("Lobby Megalomania indisponível. Recarregue a página.", "bad");
    return;
  }
  // The Pale Worm: igual ao Megalomania — sempre passa pelo lobby 1–9.
  if (id === "the-pale-worm" && !force && !window.__PALE_LOBBY_STARTING &&
      !window.__PALE_LOBBY_FOLLOW) {
    const openLobby = (typeof paleLobbyOpenFromBoss === "function" && paleLobbyOpenFromBoss) ||
      (typeof window !== "undefined" && window.paleLobbyOpenFromBoss);
    if (typeof openLobby === "function") {
      openLobby();
      return;
    }
    toast("Lobby do Pale Worm indisponível. Recarregue a página.", "bad");
    return;
  }
  if(!force&&G.foreignInstance){
    toast("Outro personagem da conta já possui uma instância ativa. Troque para ele antes de iniciar outro boss.","bad");return;
  }
  // PARTY: membro de party de OUTRA conta não pode abrir sala de boss — a
  // instância pertence à conta dona da PT. `force = true` é o FOLLOW
  // (membro teleportado para a sala aberta pela conta da party).
  if (!force && typeof partyBlocksHunt === "function" && partyBlocksHunt()) {
    toast("Só personagens da conta dona da PT podem escolher o boss.", "bad");
    return;
  }
  const ready = bossReadyInfo(G.p, boss);
  if (!ready.ok) { toast(ready.reason); return; }
  if (typeof partyCombatRestoreAll === "function") partyCombatRestoreAll("entrada do boss");

  // Boss com sala própria espera OTBM + sprites antes de criar entidades.
  const arena = bossArenaDefinition(boss);
  if (!arenaReady && arena && arena.otbm && typeof huntMapFromOtbmAsync === "function") {
    if (typeof beginMapLoading === "function") beginMapLoading(`Carregando ${boss.name}...`);
    // Sempre rebaixa o OTBM da bossroom: cache em memória era a causa de
    // "só funciona depois do Ctrl+F5" após troca de mapa/spawn.
    if (typeof invalidateHuntOtbmCache === "function") invalidateHuntOtbmCache(arena.otbm);
    huntMapFromOtbmAsync(arena, () => {
      const assets = typeof preloadHuntMapAssets === "function"
        ? preloadHuntMapAssets(arena, `Preparando ${boss.name}`) : Promise.resolve();
      assets.then(() => startBoss(id, force, true));
    });
    return;
  }
  if (!arenaReady && typeof beginMapLoading === "function")
    beginMapLoading(`Carregando ${boss.name}...`);
  if (G.training) stopAcademy(false);
  // skipPartyZone: evita returnHome da party no intervalo city→boss.
  if (G.combat) stopHunt(true, { skipPartyZone: true });
  // Sem G.combat local, mas com instância órfã no servidor: o PUT seguinte
  // virava UPDATE da sala morta (sem arenaBossSpawn) → boss nunca nascia.
  // Ctrl+F5 limpava ACCOUNT_INSTANCE e mascarava o bug.
  else if (typeof accountInstanceActive === "function" && accountInstanceActive() &&
           typeof accountEndInstance === "function" && typeof sessionToken === "function") {
    accountEndInstance(sessionToken(), "boss-reentry").catch(() => {});
  }
  // lastFight NÃO é carimbado na entrada: instância quebrada (create não
  // confirmado/orphan) não pode queimar a tentativa. O cooldown sai no
  // stopHunt quando a luta realmente engajou (bossFightEngaged).
  // Esta reinicialização só faz parte da regra de requisito da Timira.
  if (BOSS_REQUIREMENTS_ENABLED && id === "timira-the-many-headed") {
    const mst = missionState(G.p, "marapur-nagas");
    mst.progress = {};
    mst.claimed = {};
    mst.completeClaimed = false;
  }
  G.p.hunt = null;
  G.p.instanceMode = "boss";
  if(typeof accountBeginInstance==="function")accountBeginInstance();
  G.combat = newBossCombat(G.p, boss);
  G.combat.instanceStartedAt = Date.now();
  G.inCity = false;
  if(typeof persistActiveInstance==="function")persistActiveInstance();
  // Se o PUT de create falhar (409/epoch/lease transitório), o online não
  // ticka e o boss fica forever em arenaBossSpawn.pending — confirme em loop
  // até a instância vincular ou o servidor rejeitar de vez.
  if (typeof confirmOnlineInstanceCreate === "function") {
    const bossId = id;
    confirmOnlineInstanceCreate(
      () => typeof accountInstanceActive === "function" && accountInstanceActive() &&
            typeof ACCOUNT_INSTANCE !== "undefined" && ACCOUNT_INSTANCE &&
            String(ACCOUNT_INSTANCE.bossId || "") === bossId,
      () => !!(G.combat && G.combat.boss && G.combat.boss.id === bossId));
  }
  const spawnWait=typeof bossArenaSpawnDelayMs==="function"?bossArenaSpawnDelayMs(id):5000;
  if(id!=="goshnar-s-megalomania"&&spawnWait>0)
    addLog("death", `Você entrou no boss <b>${boss.name}</b>. O boss surge em ${Math.round(spawnWait/1000)}s.`);
  else
    addLog("death", `Você entrou no boss <b>${boss.name}</b>. Entrada liberada.`);
  toast(`Boss: <b>${boss.name}</b>`, "death");
  // PARTY: enquanto a liberação temporária estiver ativa, o servidor recebe
  // cooldown zero e nenhum requisito de missão para todos os integrantes.
  if (typeof partyReportZone === "function") {
    const info = {
      zone: "boss", boss: id,
      cooldownMs: BOSS_COOLDOWNS_ENABLED ? (boss.cooldown || 0) : 0,
    };
    if ((BOSS_REQUIREMENTS_ENABLED || (boss.requirement && boss.requirement.enforced)) &&
        boss.requirement && boss.requirement.mission) {
      info.mission = boss.requirement.mission;
      const mdef = missionForHunt(boss.requirement.mission);
      if (mdef && mdef.tasks) {
        info.missionTargets = {};
        for (const t of mdef.tasks) if (t.monster) info.missionTargets[t.monster] = t.target;
      }
    }
    partyReportZone(info);
  }
  renderAll();
  if (typeof markHuntMapReady === "function") markHuntMapReady();
  else G.huntMapReady = true;
  if (typeof finishMapLoading === "function") finishMapLoading();
}

/* ------------------------------------------------------------ hunt */
function openInstanceModal(id) {
  const hu = GAMEDATA.hunts[id];
  if (!hu) return;
  // lembra a ultima instancia escolhida e destaca no modal — facilita
  // repetir a mesma hunt sem ler os dois blocos de novo
  const ultima = G.p && G.p.lastInstanceChoice;
  const modo = (G.p && G.p.config && G.p.config.attackMode) || "chase";
  // v33: sem Chase/Stand — sempre STAND
  const modos = [["kiting", "Kiting"], ["box", "BOX"], ["safe", "SAFE"]];
  $("#modal-body").innerHTML = `
    <div class="panel-title">Escolha a instância — ${hu.name}</div>
    <div class="panel-body">
      <div class="small mb4" style="color:#d4af37;font-weight:bold">🎯 Modo de Hunt</div>
      <div class="row wrap mb8" style="gap:6px">
        ${modos.map(([mid, label]) =>
          `<button class="sm ${modo === mid ? "primary" : ""}" data-hunt-mode="${mid}" title="${
            mid === "box" ? "Formação tática por vocação (knight no melhor spot, RP nas retas, magos na área)"
            : mid === "safe" ? "Fica nos cantos da tela, longe da box, mas no range das spells"
            : ""}">${label}</button>`).join("")}
      </div>
      <div class="shop-row" style="align-items:flex-start">
        <div style="flex:1">
          <div class="small" style="color:#9ce84a">Instância non-pvp
            ${ultima === "non-pvp" ? `<span class="tiny dim">· última escolha</span>` : ""}</div>
          <div class="tiny dim">Ninguém pode te raidar. EXP, loot e skills normais.</div>
        </div>
        <button class="primary sm" data-instance="non-pvp">Entrar</button>
      </div>
      <div class="shop-row" style="align-items:flex-start">
        <div style="flex:1">
          <div class="small" style="color:#ff9a6a">Instância pvp
            ${ultima === "pvp" ? `<span class="tiny dim">· última escolha</span>` : ""}</div>
          <div class="tiny dim">Outros jogadores reais poderão te raidar e matar no online. EXP, loot e skills +25%. +0,5% de chance de monstro Influenced.</div>
        </div>
        <button class="danger sm" data-instance="pvp">Entrar</button>
      </div>
      <button class="full mt8" id="instance-cancel">Cancelar</button>
    </div>`;
  $("#modal").classList.add("show");
  // MODO DE HUNT: escolhido aqui vale para a hunt inteira (party inclusa)
  $$("#modal-body [data-hunt-mode]").forEach((b) =>
    b.addEventListener("click", () => {
      if (G.p && G.p.config) G.p.config.attackMode = b.dataset.huntMode;
      openInstanceModal(id);   // re-renderiza destacando o escolhido
    }));
  $$("#modal-body [data-instance]").forEach((b) =>
    b.addEventListener("click", () => {
      $("#modal").classList.remove("show");
      startHunt(id, b.dataset.instance);
    }));
  $("#instance-cancel").addEventListener("click", () => $("#modal").classList.remove("show"));
}

function startHunt(id, instanceMode, force, transitionGuard) {
  if (transitionGuard && !transitionGuard()) return;
  if (G.guildHall) return;
  window.FORGE_DEBUG_COUNT = { fatal: 0, momentum: 0, ruse: 0, transcendence: 0 };
  const hu = GAMEDATA.hunts[id];
  if (!hu) return;
  if (hu.comingSoon) {
    toast((hu.name || "Esta hunt") + " chega em breve.", "bad");
    return;
  }
  if(!force&&G.foreignInstance){
    toast("Outro personagem da conta já possui uma instância ativa. Troque para ele antes de iniciar outra hunt.","bad");return;
  }
  // Hunts sem requisito de nível (modo de testes/progressão livre).
  // PARTY: qualquer char da conta dona escolhe/inicia a hunt e leva a PT
  // junto. Membro de party de OUTRA conta segue bloqueado — a instância
  // compartilhada pertence à conta do líder. `force = true` é o FOLLOW
  // (o membro é teleportado pelo servidor para a MESMA instância).
  if (!force && typeof partyBlocksHunt === "function" && partyBlocksHunt()) {
    toast("Só personagens da conta dona da PT podem escolher a hunt.", "bad");
    return;
  }
  if (!force && hu.requirement) {
    const chk = huntRequirementCheck(G.p, hu);
    if (!chk.ok) { toast(chk.reason, "bad"); return; }
  }
  if (!instanceMode) { openInstanceModal(id); return; }
  // Online: sem lease a caçada congela (sem ticks de autoridade) e parece
  // 9999 ping. Garanta o controle antes de mutar o estado da hunt.
  if(typeof accountApiConfigured==="function"&&accountApiConfigured()&&
     typeof accountEnsureLease==="function"){
    const token=sessionToken();
    if(!token){toast("Sessão online ausente. Entre novamente.","bad");return;}
    accountEnsureLease(token,{silent:true}).then((lease)=>{
      if (transitionGuard && !transitionGuard()) return;
      if(!lease||!lease.ok){
        toast((lease&&lease.msg)||"Não foi possível obter o controle da conta.","bad");
        return;
      }
      startHuntAfterLease(id,instanceMode,force);
    });
    return;
  }
  startHuntAfterLease(id,instanceMode,force);
}
function startHuntAfterLease(id, instanceMode, force) {
  const hu = GAMEDATA.hunts[id];
  if (!hu) return;
  if (typeof partyCombatRestoreAll === "function") partyCombatRestoreAll("entrada da hunt");
  // Toda troca de arena passa pelo checkpoint city. Além de limpar a
  // instância anterior, isso ordena a transição da party no servidor.
  if(G.combat)stopHunt(true,{skipPartyZone:true});
  if (G.training) stopAcademy(false);
  if (typeof clearCombatVisualOverlays === "function") clearCombatVisualOverlays(null);
  G.inCity = false;
  G.p.hunt = id;
  G.p.instanceMode = instanceMode;
  G.p.lastInstanceChoice = instanceMode;   // pre-seleciona no proximo modal
  const entryToken = (G.huntEntryToken || 0) + 1;
  G.huntEntryToken = entryToken;G.huntEntryPendingToken=entryToken;
  G.huntMapReady = false;
  if (typeof beginMapLoading === "function") beginMapLoading(`Carregando ${hu.name}...`);

  // Última barreira contra overlay infinito: mesmo que um callback externo
  // deixe de responder, a transição sempre conclui. Em rede saudável, mapa e
  // assets terminam muito antes; em pane, o acesso tem prioridade.
  let entryCompleted = false;
  let entryWatchdog = null;
  const entryStillValid = () =>
    G.huntEntryToken === entryToken && !G.inCity && G.p.hunt === id;
  const restoreHuntEntryState = (source) => {
    // Token trocado significa uma ação real posterior (templo, treino ou
    // outra hunt). Apenas inconsistências do MESMO clique podem ser reparadas.
    if (G.huntEntryToken !== entryToken) return false;
    if (!entryStillValid()) {
      console.warn(`[hunt] ${source} restaurou estado de entrada em ${id}`);
      G.inCity = false;
      G.p.hunt = id;
      G.p.instanceMode = instanceMode;
    }
    return true;
  };
  const closeHuntEntryLoading = (immediate) => {
    // Token explícito: o guard do otbmhunt não depende apenas da variável
    // lexical de preload.js para saber que o watchdog já encerrou a entrada.
    G.huntEntryCompletedToken = entryToken;
    if (typeof finishMapLoading === "function") finishMapLoading();
    // O watchdog deve liberar no mesmo tick, inclusive se timers/rAF estiverem
    // throttled. O finish acima ainda invalida todos os reports atrasados.
    if (immediate && typeof showGameLoading === "function") showGameLoading(false);
  };
  const finishHuntEntry = () => {
    if (entryCompleted) return;
    if (!restoreHuntEntryState("finalização")) {
      entryCompleted = true;if(G.huntEntryPendingToken===entryToken)G.huntEntryPendingToken=null;
      if (entryWatchdog) clearTimeout(entryWatchdog);
      return;
    }
    entryCompleted = true;if(G.huntEntryPendingToken===entryToken)G.huntEntryPendingToken=null;
    if (entryWatchdog) clearTimeout(entryWatchdog);
    try {
      if(typeof accountBeginInstance==="function")accountBeginInstance();
      G.combat = newCombat(G.p, id, instanceMode);
      G.combat.instanceStartedAt = Date.now();
      if (typeof markHuntMapReady === "function") markHuntMapReady();
      else G.huntMapReady = true;
      spawnWave(G.combat, G.p);
      if(typeof persistActiveInstance==="function")persistActiveInstance();
      // Mesma proteção da entrada de boss: create que morre na fila deixava
      // a hunt órfã até o watchdog de 45s — confirme em loop.
      if (typeof confirmOnlineInstanceCreate === "function") {
        const huntId = id;
        confirmOnlineInstanceCreate(
          () => typeof accountInstanceActive === "function" && accountInstanceActive() &&
                typeof ACCOUNT_INSTANCE !== "undefined" && ACCOUNT_INSTANCE &&
                String(ACCOUNT_INSTANCE.huntId || "") === huntId,
          () => !!(G.combat && !G.combat.boss && G.combat.huntId === huntId));
      }
      addLog("info", `Viajando para <b style="color:#d4af37">${hu.name}</b> · instância <b>${instanceMode}</b>`);
      toast(`Caçando em <b>${hu.name}</b> (${instanceMode})`);
      // PARTY: líder entrou num local de caça -> membros seguem p/ MESMA instância
      if (typeof partyReportZone === "function") {
        partyReportZone({ zone: "hunt", hunt: id, instance: instanceMode, otbm: hu.otbm || null });
      }
      renderAll();
    } catch (error) {
      // O watchdog é a última barreira de acesso: um erro secundário de UI
      // não pode manter a tela inteira bloqueada. O callback OTBM ainda pode
      // tentar novamente quando o mapa integral terminar de carregar.
      entryCompleted = false;G.huntEntryPendingToken=entryToken;
      console.error(`[hunt] falha ao concluir entrada em ${id}:`, error);
    } finally {
      closeHuntEntryLoading(false);
    }
  };
  const watchdogMs = Math.max(1, Number(
    typeof window !== "undefined" && window.HUNT_ENTRY_TIMEOUT_MS
  ) || 7000);
  entryWatchdog = setTimeout(() => {
    // Uma transição mais nova (templo, treino ou outra hunt) sempre vence.
    if (!restoreHuntEntryState("watchdog")) return;
    console.warn(`[hunt] watchdog liberou entrada em ${id} após ${watchdogMs}ms`);
    // Libera a tela antes de qualquer criação/renderização de combate.
    closeHuntEntryLoading(true);
    finishHuntEntry();
  }, watchdogMs);

  // Hunt com arena .otbm: carrega (fetch) e converte o mapa antes de montar
  // o combate. Exceções e promises rejeitadas também convergem para a entrada.
  try {
    huntMapFromOtbmAsync(hu, () => {
      // Não espere o watchdog: se uma sincronização de party apenas marcou
      // cidade durante o fetch (sem trocar o token), continue a entrada agora.
      if (!restoreHuntEntryState("OTBM")) return;

      // Se o watchdog já criou o combate com o fallback, uma leitura OTBM
      // tardia ainda pode instalar o mapa integral — mas somente na mesma
      // entrada/hunt. Voltar ao templo invalida entryStillValid().
      if (entryCompleted) {
        const key = hu.otbm ? "otbm:" + hu.otbm : null;
        const integralMap = key && typeof HUNTMAPS !== "undefined" ? HUNTMAPS[key] : null;
        const curMap = G.combat && G.combat.huntMap;
        if (!integralMap || !integralMap.rows || !G.combat ||
            G.combat.huntId !== id || curMap === integralMap) return;

        console.warn("[hunt] OTBM tardio substituiu fallback", id);
        let lateReady;
        try {
          lateReady = typeof preloadHuntMapAssets === "function"
            ? preloadHuntMapAssets(hu, `Preparando ${hu.name}`) : Promise.resolve();
        } catch (error) {
          console.warn("[hunt] falha síncrona no preloader tardio:", error);
          lateReady = Promise.resolve();
        }
        Promise.resolve(lateReady)
          .catch((error) => console.warn("[hunt] preloader tardio rejeitado:", error))
          .then(() => {
            if (!restoreHuntEntryState("preloader tardio") || !G.combat ||
                G.combat.huntId !== id || G.combat.huntMap === integralMap) return;
            try {
              G.combat = newCombat(G.p, id, instanceMode);
              G.combat.instanceStartedAt = Date.now();
              if (typeof markHuntMapReady === "function") markHuntMapReady();
              else G.huntMapReady = true;
              spawnWave(G.combat, G.p);
              if(typeof persistActiveInstance==="function")persistActiveInstance();
              renderAll();
            } catch (error) {
              console.error(`[hunt] falha ao instalar OTBM tardio em ${id}:`, error);
            } finally {
              closeHuntEntryLoading(false);
            }
          });
        return;
      }

      let ready;
      try {
        ready = typeof preloadHuntMapAssets === "function"
          ? preloadHuntMapAssets(hu, `Preparando ${hu.name}`) : Promise.resolve();
      } catch (error) {
        console.warn("[hunt] falha síncrona no preloader:", error);
        ready = Promise.resolve();
      }
      Promise.resolve(ready)
        .catch((error) => console.warn("[hunt] preloader rejeitado:", error))
        .then(finishHuntEntry);
    });
  } catch (error) {
    console.warn("[hunt] carregador OTBM falhou antes do callback:", error);
    finishHuntEntry();
  }
}

function resetTemplePlayerPosition() {
  if (!G.walker && typeof CityWalker === "function") G.walker = new CityWalker();
  if (G.walker && typeof G.walker.resetToSpawn === "function")
    G.walker.resetToSpawn();
  G.hoverNpc = null;
  G.activeNpc = null;
  if (G.renderer) G.renderer.npcHit = [];
}

function stopHunt(skipMapLoading, opts) {
  opts = opts || {};
  if (typeof AutoHunt !== "undefined") AutoHunt.stopped(G.combat);
  // Cooldown do boss só quando a luta engajou (boss deu/levou dano, venceu
  // ou a PT wipeou) — instância quebrada não queima a tentativa.
  if (G.combat && G.combat.boss && bossFightEngaged(G.combat)) {
    const _bid = G.combat.boss.id || G.combat.boss.slug,
      _pls = (Array.isArray(G.combat.players) && G.combat.players.length
        ? G.combat.players : [{ p: G.p }]);
    for (const _pl of _pls) bossStampFight((_pl && _pl.p) || _pl, _bid);
  }
  // Megalomania: ao voltar ao templo (morte/wipe), ejetar do lobby.
  // Fire-and-forget: leave-fight no servidor já encerra a sala se vazia;
  // epoch bump dentro de megaLobbyLeaveFight cancela PUTs em voo.
  if (!opts.skipMegaLeave && typeof megaLobbyIsActiveFight === "function" && megaLobbyIsActiveFight(G.combat)) {
    if (typeof megaLobbyLeaveFight === "function") {
      megaLobbyLeaveFight().catch(() => {});
    }
  }
  // Pale Worm: mesma ejeção de lobby ao voltar ao templo (morte/wipe).
  if (!opts.skipMegaLeave && typeof paleLobbyIsActiveFight === "function" && paleLobbyIsActiveFight(G.combat)) {
    if (typeof paleLobbyLeaveFight === "function") {
      paleLobbyLeaveFight().catch(() => {});
    }
  }
  G.huntMapReady = true;
  if (!skipMapLoading && typeof beginMapLoading === "function")
    beginMapLoading("Retornando ao Templo Oficial...");
  // Invalida qualquer callback OTBM iniciado antes do retorno.
  G.huntEntryToken = (G.huntEntryToken || 0) + 1;G.huntEntryPendingToken=null;
  if (typeof clearCombatVisualOverlays === "function") clearCombatVisualOverlays(G.combat);
  // Checkpoint do templo: cura ANTES de persistir. save() com G.combat
  // online não grava o personagem (o tick já o fez com HP de combate),
  // então HP 150/0 acabava no banco se a cura viesse depois.
  // opts.keepVitals (transição hunt→treino): a área de treino não é
  // templo — HP/MP do combate são mantidos em vez de encher na hora.
  if (!opts.keepVitals && typeof partyCombatRestoreAll === "function") partyCombatRestoreAll("templo");
  if (G.p) {
    if (!opts.keepVitals) {
      const m = maxStats(G.p);
      G.p.hp = m.hp; G.p.mp = m.mp;
    }
    G.p.hunt = null;
    G.p.instanceMode = null;
  }
  if (typeof partyCombatSaveAll === "function") partyCombatSaveAll();
  if (typeof scarlettBossCleanup === "function" && G.combat) scarlettBossCleanup(G.combat);
  if (typeof greedBossCleanup === "function" && G.combat) greedBossCleanup(G.combat);
  if (typeof hatredBossCleanup === "function" && G.combat) hatredBossCleanup(G.combat);
  if (typeof spiteBossCleanup === "function" && G.combat) spiteBossCleanup(G.combat);
  if (typeof maliceBossCleanup === "function" && G.combat) maliceBossCleanup(G.combat);
  if (typeof crueltyBossCleanup === "function" && G.combat) crueltyBossCleanup(G.combat);
  if (typeof megaBossCleanup === "function" && G.combat) megaBossCleanup(G.combat);
  if (typeof rootkrakenBossCleanup === "function" && G.combat) rootkrakenBossCleanup(G.combat);
  G.combat = null;
  // Limpa cap compartilhada da party ao voltar para a cidade.
  if (G.p && G.p._sharedCap) { try { delete G.p._sharedCap; } catch(e) { G.p._sharedCap = undefined; } }
  ONLINE_AUTH_APPLIED_VERSION=0;ONLINE_AUTH_APPLIED_INSTANCE="";
  if(typeof clearInstanceSession==="function")clearInstanceSession("returned-city");
  if (typeof save === "function") save();
  if (typeof resetGridSize === "function") resetGridSize();
  G.inCity = true;
  resetTemplePlayerPosition();
  addLog("info", "Voltou para o <b style='color:#ffe680'>Templo Oficial de Thais</b>.");
  // Transição interna hunt/boss→boss: não reporte city (gera returnHome e
  // expulsa a party antes do zone=boss seguinte).
  if (!opts.skipPartyZone && typeof partyReportZone === "function")
    partyReportZone({ zone: "city" });
  renderAll();
  if (!skipMapLoading) {
    const templeReady = typeof preloadGameAssets === "function"
      ? preloadGameAssets(G.p, "Preparando templo") : Promise.resolve();
    templeReady.then(() => {
      if (typeof finishMapLoading === "function") finishMapLoading();
    });
  }
}

/* Alterna entre cidade, caçada e academia */
function goToCity() {
  if (typeof AutoHunt !== "undefined") AutoHunt.cancel();
  if (typeof partyCombatRestoreAll === "function") partyCombatRestoreAll("templo");
  if (G.training) stopAcademy();
  // Bosses usam G.combat, mas deixam G.p.hunt=null. Verificar só `hunt`
  // mantinha o combate ativo e o botão parecia travado após trocar o templo.
  else if (G.combat || G.p.hunt) stopHunt();
  else { G.inCity = true; resetTemplePlayerPosition(); renderAll(); }
}

function startAcademy() {
  if (typeof startTrainingArea === "function") { startTrainingArea(); return; }
  if (!G.p) return;
  if (typeof partyCombatRestoreAll === "function") partyCombatRestoreAll("training room");
  if (G.combat) stopHunt(true);
  if (typeof beginMapLoading === "function") beginMapLoading("Carregando academia...");
  G.training = newAcademyTraining(G.p);
  G.p.trainingActive = true;
  if (typeof saveCharacterToRoster === "function") saveCharacterToRoster(G.p);
  G.inCity = false;
  G.p.hunt = null;
  G.combat = null;
  addLog("info", "Teleportado para a <b style='color:#9ce84a'>Academia Safezone</b>.");
  toast("Academia Safezone: Treiner ativo", "level");
  // PARTY: Área de Treino é zona permitida para convidar
  if (typeof partyReportZone === "function") partyReportZone({ zone: "training", training: "academy" });
  renderAll();
  openAcademyConjureModal(false);
  if (typeof finishMapLoading === "function") finishMapLoading();
}

function stopAcademy(log) {
  if (!G.training) return;
  if (G.training.checkpointSession && typeof accountTrainingCheckpoint === "function")
    accountTrainingCheckpoint(G.training, true).catch(() => {});
  const returningToTemple = log !== false;
  if (returningToTemple && typeof partyCombatRestoreAll === "function")
    partyCombatRestoreAll("retorno do treino");
  if (returningToTemple && typeof beginMapLoading === "function")
    beginMapLoading("Retornando ao Templo Oficial...");
  if (G.training.members && typeof saveCharacterToRoster === "function")
    for (const member of G.training.members) if (member.p && !member.p.remoteTraining) {
      member.p.trainingActive = false;
      saveCharacterToRoster(member.p);
    }
  G.training = null;
  if (typeof resetGridSize === "function") resetGridSize();
  G.inCity = true;
  resetTemplePlayerPosition();
  G.combat = null;
  G.p.hunt = null;
  const m = maxStats(G.p);
  G.p.hp = m.hp;
  if (log !== false) {
    addLog("info", "Saiu da academia e voltou para o <b style='color:#ffe680'>Templo Oficial de Thais</b>.");
    toast("Voltou para o templo");
  }
  G.activeNpc = null;
  // PARTY: líder voltou para a safe zone
  if (typeof partyReportZone === "function") partyReportZone({ zone: "city" });
  renderAll();
  if (returningToTemple) {
    const templeReady = typeof preloadGameAssets === "function"
      ? preloadGameAssets(G.p, "Preparando templo") : Promise.resolve();
    templeReady.then(() => {
      if (typeof finishMapLoading === "function") finishMapLoading();
    });
  }
}

/* ------------------------------------------------------------ eventos */
function normalizedCombatElement(value) {
  const raw=String(value||"physical").trim().toLowerCase().replace(/[ _]+/g,"-");
  const aliases={phys:"physical",melee:"physical",physicaldamage:"physical",
    frost:"ice",electric:"energy",poison:"earth",holydamage:"holy",deathdamage:"death"};
  return aliases[raw]||raw;
}

function combatVisualDescriptor(e) {
  if (!e) return null;
  let kind=null,amount=0,channel="";
  if (e.t === "hit") { kind="damage"; amount=e.dmg||0; channel=normalizedCombatElement(e.el); }
  else if (e.t === "taken") { kind="taken"; amount=e.dmg||0; channel=normalizedCombatElement(e.el); }
  else if (e.t === "mobheal") { kind="heal"; amount=e.heal||0; channel="hp"; }
  else if (e.t === "heal" || e.t === "heal-friend") { kind="heal"; amount=e.amount||0; channel="hp"; }
  if (!kind || amount <= 0) return null;
  const target=e.targetId?"id:"+e.targetId:
    "xy:"+Math.round((Number(e.x)||0)*1000)+":"+Math.round((Number(e.y)||0)*1000);
  return {key:kind+"|"+channel+"|"+target,kind,channel,amount};
}

/* Soma números equivalentes no mesmo tick (mesmo alvo + mesmo elemento).
 * O lead do grupo mostra o total; hits extras não geram floater/log/FX —
 * assim vários físicos (party/dual/delayed) viram um combo como o gelo. */
function aggregateCombatVisualEvents(events) {
  const groups=new Map(),byEvent=new Map();
  for (const event of events||[]) {
    const d=combatVisualDescriptor(event);if(!d)continue;
    let group=groups.get(d.key);
    if(!group){group={first:event,total:0,count:0,kind:d.kind,channel:d.channel};groups.set(d.key,group);}
    group.total+=d.amount;group.count++;byEvent.set(event,group);
  }
  return {groups,byEvent};
}

/* Log de hit: no mesmo alvo/elemento e janela curta, soma no último
 * "sofreu N" em vez de N linhas (online com ts espaçado). */
let _hitLogCombo = null;
function addCombatHitLog(comboKey, alvo, col, amount, elName) {
  if (typeof addLog !== "function") return;
  const now = Date.now();
  const box = typeof $ === "function" ? $("#log") : null;
  const last = box && box.lastElementChild;
  if (comboKey && _hitLogCombo && _hitLogCombo.key === comboKey &&
      last && last === _hitLogCombo.el && last.classList.contains("hit") &&
      (now - _hitLogCombo.at) < 400) {
    _hitLogCombo.total += amount;
    _hitLogCombo.at = now;
    const span = last.querySelector("span:not(.time)");
    if (span) {
      span.innerHTML = `<b>${alvo}</b> sofreu <b style="color:${col}">${fmtDmg(_hitLogCombo.total)}</b> (${elName}).`;
    }
    return;
  }
  addLog("hit log-xl", `<b>${alvo}</b> sofreu <b style="color:${col}">${fmtDmg(amount)}</b> (${elName}).`);
  _hitLogCombo = {
    key: comboKey || "",
    total: amount,
    at: now,
    el: box ? box.lastElementChild : null
  };
}

function drainEvents() {
  if (typeof annihilatorPollRewardCart === "function") annihilatorPollRewardCart();
  const c = G.combat;
  if (!c) return;
  const r = G.renderer;

  // Modo online: eventos do servidor têm `ts` (timestamp). O servidor
  // processa 1s de combate de uma vez; sem espaçar, todos os floaters
  // aparecem no mesmo frame. Filtramos apenas os eventos cujo `ts` já
  // passou. MAS se o clock do servidor estiver à frente do cliente,
  // os eventos ficariam presos indefinidamente. Limite de 5s de pending:
  // se o ts está mais de 5s no futuro, processa imediatamente (provável
  // diferença de clock).
  const now = Date.now();
  const ready = [];
  const pending = [];
  for (const e of c.events) {
    if (e.ts && e.ts > now && (e.ts - now) < 5000) pending.push(e);
    else ready.push(e);
  }
  c.events = pending;

  if (!ready.length) return;

  /* Batalha PvP: anti-poluição — número e log de dano só quando a PT da
   * CONTA participa do golpe (causado OU recebido). Projéteis/impactos do
   * mundo continuam — são a leitura da guerra. */
  const pvpAcc = c.pvpBattle && typeof pvpMyAccountId === "function" ? pvpMyAccountId() : 0;
  if (pvpAcc) {
    const ownHit = (id) => id !== undefined && id !== null && (c.players || []).some(
      (e) => e && String(e.id) === String(id) &&
        (typeof pvpIsOwnEnt === "function" ? pvpIsOwnEnt(e, pvpAcc)
          : Number(e.accountId !== undefined ? e.accountId : (e.p && e.p.accountId)) === Number(pvpAcc)));
    for (const e of ready) {
      if (e.t !== "hit" && e.t !== "taken") continue;
      if (ownHit(e.whoId) || ownHit(e.sourceId) ||
          ownHit(e.targetId !== undefined ? e.targetId : e.mobId)) continue;
      e._pvpMuted = true;
    }
  }

  // Damage / Damage Taken: agrega hit+taken por personagem/elemento a partir
  // dos eventos já emitidos (offline e online), sem campos extras no servidor.
  if (typeof otcAnalyserIngestEvents === "function") {
    try { otcAnalyserIngestEvents(ready, c); } catch (err) { /* analyser opcional */ }
  }

  // O alvo pode ter avançado vários frames desde que o lote foi recebido.
  // Atualize origem/destino imediatamente antes de criar texto, efeito e
  // projétil; se a entidade já morreu/sumiu, a coordenada congelada do evento
  // continua sendo o fallback correto para o último hit/corpse.
  for (const event of ready) resolveLiveCombatEventPosition(c, event);

  const visualTotals=aggregateCombatVisualEvents(ready);
  const visualAmount=(event,fallback)=>{
    const group=visualTotals.byEvent.get(event);
    return !group||group.first===event?(group?group.total:fallback):0;
  };
  // Crit/Fatal: no máximo UM sprite por monstro neste lote. Hits dual
  // (físico+elemento) e agregação de tick não devem empilhar 2× no mesmo
  // alvo — mas CADA alvo atingido pelo proc precisa do efeito.
  const critFxShown = new Set();
  const fatalFxShown = new Set();
  const critFxKey = (ev) => {
    if (ev.targetId !== undefined && ev.targetId !== null && ev.targetId !== "")
      return "id:" + String(ev.targetId);
    if (ev.mobId !== undefined && ev.mobId !== null && ev.mobId !== "")
      return "mob:" + String(ev.mobId);
    return "xy:" + Math.round((Number(ev.x) || 0) * 1000) + ":" +
      Math.round((Number(ev.y) || 0) * 1000);
  };
  // Posição normalizada (0-1) de um evento: os eventos carregam a posição
  // REAL da entidade no canvas (player ou mob, que andam pelo grid do
  // mapa). A fórmula antiga (0.42 + x*0.5) era do campo fixo e deslocava
  // os floaters para a direita — dodge/ruse saíam longe do personagem e o
  // dano em mobs próximos também ficava torto.
  const ex = (e) => (e.x !== undefined && e.x !== null)
    ? e.x : (c.player ? c.player.x : 0.5);
  const ey = (e) => (e.y !== undefined && e.y !== null)
    ? e.y : (c.player ? c.player.y : 0.5);
  for (const e of ready) {
    // Qualquer troca de dano dentro de uma arena de boss marca a tentativa
    // como consumida — serve de prova para o cooldown no stopHunt mesmo se
    // o HP já voltou ao máximo quando o combate encerrar.
    if (c.boss && !c._bossFightEngaged &&
        (e.t === "hit" || e.t === "kill" || e.t === "taken"))
      c._bossFightEngaged = true;
    switch (e.t) {
      case "hit": {
        // Cor do NUMERO de dano: fisico em VERMELHO contra criaturas de
        // SANGUE e contra PLAYERS (como o Tibia clássico) — a raca define a
        // cor (blood = vermelho) e o efeito. As demais racas seguem o esquema
        // antigo (veneno verde, morto-vivo cinza etc.).
        const visualElement=normalizedCombatElement(e.el);
        const ehFisico = visualElement === "physical";
        const raca = ehFisico
          ? (typeof fisicoPorRaca === "function" ? fisicoPorRaca(e.race) : null)
          : null;
        // blood (e sem raca conhecida) -> VERMELHO; players -> VERMELHO
        const vermelho = (ehFisico && raca && raca.color === "#ff6b6b") ||
                         (ehFisico && e.race === "player");
        const col = ehFisico
          ? (vermelho ? "#ff6b6b" : (raca ? raca.color : ELEMENTS.physical.color))
          : (ELEMENTS[visualElement] || ELEMENTS.physical).color;
        // `dual` marca a parte elemental de uma arma que bate nos dois
        // tipos: desloca o NUMERO para o lado para nao ficar por cima do
        // numero fisico. Impacto/crit/projetil ficam no centro do SQM.
        const x = ex(e), y = ey(e);
        const shownDamage=visualAmount(e,e.dmg||0);
        // Combo lead: só o primeiro hit do grupo (mesmo alvo+elemento)
        // mostra número, log, projétil e impacto. Hits extras do tick
        // (e janela curta online) entram no total sem poluir FX/log.
        const isComboLead = shownDamage > 0;
        if (isComboLead && e.projectile && r.addProjectile)
          r.addProjectile(e.sx || (c.player ? c.player.x : 0.18), e.sy || 0.62,
                          x, y, col, e.missile);
        // Todo dano nasce exatamente no alvo. Só a segunda parcela elemental
        // de arma híbrida (`dual`) recebe deslocamento para não cobrir o
        // número físico; magia elemental comum não deve flutuar à direita.
        const floaterX=ex(e)+(e.dual?0.022:0);
        const comboKey=e.targetId?("damage|"+visualElement+"|"+String(e.targetId)):null;
        if (isComboLead && !e._pvpMuted) {
          r.addFloater(floaterX, y, "-" + fmtDmg(shownDamage), col, shownDamage > 200, true, "damage", comboKey);
          const elName=(ELEMENTS[visualElement]||ELEMENTS.physical).name;
          const alvo=typeof displayMonsterName==="function"
            ? displayMonsterName(e.mobSlug||e.spell||"alvo") : (e.mobSlug||e.spell||"alvo");
          addCombatHitLog(comboKey, alvo, col, shownDamage, elName);
        }
        // e.fx vem do COMBAT_PARAM_EFFECT da runa (mort area, ice area,
        // stones...). Sem isso toda runa mostrava so o efeito generico do
        // elemento e a sudden death parecia igual a um golpe de death comum.
        // Exori usa o estouro CINZA "hit-area" (nao o draw-blood vermelho).
        // Golpe fisico basico: prioriza e.fx do motor; fallback pela raca
        // (sangue / hit-area / veneno) — nunca omitir o impacto.
        const hitFx = e.fx || ((e.exori && ehFisico) ? "hit-area"
                    : (raca ? raca.fx
                       : (ELEMENTS[visualElement] || ELEMENTS.physical).fx));
        // Impacto só no lead do combo; addEffect ainda dedupe por
        // fx+alvo na janela curta (party online com ts espaçado).
        if (isComboLead) {
          const fxComboKey = e.targetId
            ? ("fx|" + (hitFx || "draw-blood") + "|" + String(e.targetId))
            : null;
          r.addEffect(x, y, hitFx || "draw-blood", undefined, undefined, fxComboKey);
        }
        // Crítico e Fatal permanecem pelo mesmo tempo. O conteúdo visível do
        // Critical Hit ocupa ~37px dentro do frame 64px, contra ~53px do
        // Onslaught; 1.45x iguala o tamanho percebido sem trocar a sprite.
        // AoE compartilhado: cada monstro hitado pelo proc ganha o FX (não
        // só o alvo primário). Dedupe por targetId evita dobro em arma dual.
        const fxKey = critFxKey(e);
        if (e.crit && !critFxShown.has(fxKey)) {
          critFxShown.add(fxKey);
          r.addEffect(x, y, "critical-hit-effect", 1200, 1.45);
        }
        // FATAL (Onslaught): sprite "FATAL!" importado do efeito oficial
        if (e.fatal && !fatalFxShown.has(fxKey)) {
          fatalFxShown.add(fxKey);
          r.addEffect(x, y - 0.10, "fatal-text", 1200, 1);
          const fdc = window.FORGE_DEBUG_COUNT || { fatal: 0, momentum: 0, ruse: 0, transcendence: 0 };
          fdc.fatal = (fdc.fatal || 0) + 1;
          window.FORGE_DEBUG_COUNT = fdc;
        }
        break;
      }
      case "stance":
        // ativacao de stance: o sprite da postura explode no jogador
        r.addEffect(e.screen ? e.x : 0.13, e.screen ? e.y : 0.6, e.fx || "magic-blue");
        addLog("skill", `Stance ativada: <b>${e.nome}</b>`);
        break;
      case "stance-off":
        addLog("skill", `Stance desativada: <b>${e.nome}</b>`);
        break;
      case "manabuffer": {
        // Mana Buffer do 15.25: o golpe letal sai da mana em vez da vida
        const px = e.screen ? e.x : 0.13, py = e.screen ? e.y : 0.6;
        r.addFloater(px, py, "-" + fmtFull(e.mana) + " mana", "#6a8aff");
        r.addFloater(px, py, "mana buffer!", "#9ac0e8");
        r.addEffect(px, py, "magic-blue");
        r.playerFlash = 90;
        addLog("skill", `Mana Buffer absorveu <b>${fmtFull(e.vida)}</b> de dano por <b>${fmtFull(e.mana)}</b> mana.`);
        renderStats(G.p);
        break;
      }
      case "magic-shield-on": {
        const px = e.screen ? e.x : 0.13, py = e.screen ? e.y : 0.6;
        // 12.55+: mostra a capacidade do escudo (o "bônus" que o mage ganha
        // na mana) no cast
        r.addFloater(px, py, e.cap ? "Magic Shield · ⚡" + fmt(e.cap) : "Magic Shield", "#7ec8ff");
        // O cast mantém o brilho azul oficial e adiciona o pulso roxo
        // persistente usado pelo OTC para diferenciar o Mana Shield.
        r.addEffect(px, py, "magic-blue");
        r.addEffect(px, py, "purple-energy", 800);
        break;
      }
      case "magic-shield": {
        const px = e.screen ? (e.x || 0.13) : 0.13, py = e.screen ? (e.y || 0.6) : 0.6;
        // Energy Ring (clássico): drena mana do personagem. utamo vita
        // (12.55+): drena a POOL do escudo — mostra o restante.
        if (e.source === "Magic Shield" && e.pool !== undefined) {
          // Absorção do Utamo Vita: número puro roxo, sem texto extra.
          r.addFloater(px, py, "-" + fmtFull(e.mana), "#a64dff");
        } else {
          r.addFloater(px, py, "-" + fmtFull(e.mana) + " mana", "#6a8aff");
        }
        r.addEffect(px, py, "magic-blue");
        // escudo quebrou (pool zerou): aviso
        if (e.source === "Magic Shield" && e.pool === 0) {
          addLog("death", "<b style='color:#7ec8ff'>Magic Shield</b> quebrou — a capacidade esgotou.");
        }
        break;
      }
      case "mana-wisp": {
        // as wands/rods do 15.25 devolvem mana a cada ataque
        const px = e.screen ? e.x : 0.13, py = e.screen ? e.y : 0.6;
        if (e.amount > 0)
          r.addFloater(px, py, "+" + fmtFull(e.amount), "#168cff", false, true, "restore");
        r.addEffect(px, py, "mana-wisp");
        break;
      }
      case "miss": {
        // Ruse (armor): evitou completamente um ataque.
        // Os floaters sobem NO SQM da entidade (player ou mob alvo) — a
        // posição vem do evento; o pequeno offset em y coloca o texto
        // sobre a cabeça, como os demais números.
        const mx = ex(e), my = ey(e);
        if (e.ruse) {
          r.addEffect(mx, ey(e), "ruse-effect", 1000);
          const fdc = window.FORGE_DEBUG_COUNT || { fatal: 0, momentum: 0, ruse: 0, transcendence: 0 };
          fdc.ruse = (fdc.ruse || 0) + 1;
          window.FORGE_DEBUG_COUNT = fdc;
        } else {
          // CONST_ME_POFF: sem o sprite, só o texto "errou" aparecia.
          if (e.projectile && r.addProjectile)
            r.addProjectile(e.sx || (c.player ? c.player.x : mx), e.sy || (c.player ? c.player.y : my),
                            mx, ey(e), "#a0a0a0", e.missile);
          r.addEffect(mx, ey(e), e.fx || "poff");
          r.addFloater(mx, my, "errou", "#a0a0a0");
        }
        break;
      }
      case "dust": {
        const px = e.screen ? (e.x || 0.13) : (c.player ? c.player.x : 0.13);
        const py = e.screen ? (e.y || 0.5) : (c.player ? c.player.y : 0.5);
        const dustN = Number(e.dust) || 0;
        if (dustN > 0) r.addFloater(px, py, "+" + fmtDmg(dustN) + " dust", e.fiendish ? "#c78cff" : "#66c7ff");
        if (e.slivers) r.addFloater(px + 0.03, py + 0.04, "+" + fmtDmg(e.slivers) + " slivers", "#ffe680");
        if (e.overflow) addLog("info", `Dust no limite: <b>${fmtFull(e.overflow)}</b> perdido.`);
        break;
      }
      case "range":
        // "fora de alcance" saía solto no meio da tela (a fórmula antiga
        // de posição deslocava tudo para a direita). Removido: a falha de
        // alcance fica só no log, sem poluir a cena.
        break;
      case "taken": {
        // Mitigação total online às vezes chega como taken dmg=0 (em vez de
        // block). Sem dano e sem condition → trata como bloqueio (block-hit).
        const takenDmg = Number(e.dmg) || 0;
        if (takenDmg <= 0 && !e.condition) {
          const bx = ex(e), by = ey(e);
          if (e.projectile && r.addProjectile)
            r.addProjectile(e.sx, e.sy, bx, by, "#9ac0e8", e.missile);
          r.addEffect(bx, by, e.fx || "block-hit");
          r.addFloater(bx, by, "bloqueou", "#9ac0e8");
          break;
        }
        // O dano físico RECEBIDO por player usa sangue vermelho no client.
        // A cor cinza é exclusiva de físico sem sangue (pedra/constructos).
        const col = e.el === "physical" || !e.el
          ? "#ff6b6b" : (ELEMENTS[e.el] || ELEMENTS.physical).color;
        if (e.projectile && r.addProjectile)
          r.addProjectile(e.sx, e.sy, e.x, e.y, col, e.missile);
        const shownTaken=visualAmount(e,takenDmg);
        if(shownTaken>0&&!e._pvpMuted)r.addFloater(ex(e), ey(e), "-" + fmtDmg(shownTaken), col, false, true, "damage");
        // e.fx = COMBAT_PARAM_EFFECT da habilidade do monstro (fire-area do
        // demon, mort area do lich...) — sem, cai o generico do elemento
        r.addEffect(e.screen ? e.x : 0.13, e.screen ? e.y : 0.6,
                    e.fx || (ELEMENTS[e.el] || ELEMENTS.physical).fx);
        r.playerFlash = 90;
        break;
      }
      case "mobheal": {
        // cura defensiva do proprio monstro (bloco defenses do .lua)
        const shownHeal=visualAmount(e,e.heal||0);
        if(shownHeal>0)r.addFloater(ex(e), ey(e), "+" + fmtFull(shownHeal), "#00e65a", false, true, "restore");
        r.addEffect(ex(e), ey(e), e.fx || "magic-green");
        break;
      }
      case "effect":
        // animacao pura (debuff de stat de monstro nao implementado como
        // mecanica — entra so o efeito oficial da habilidade)
        if (e.projectile && r.addProjectile)
          r.addProjectile(e.sx, e.sy, ex(e), ey(e), "#ffffff", e.missile);
        r.addEffect(ex(e), ey(e), e.fx || "magic-blue");
        break;
      case "block": {
        const bx = ex(e), by = ey(e);
        if (e.projectile && r.addProjectile)
          r.addProjectile(e.sx, e.sy, bx, by, "#9ac0e8", e.missile);
        // CONST_ME_BLOCKHIT: o floater sozinho não basta — precisa do sprite.
        if (!e.magicShield) {
          r.addEffect(bx, by, e.fx || "block-hit");
          r.addFloater(bx, by, "bloqueou", "#9ac0e8");
        }
        break;
      }
      case "heal-friend": {
        // HEAL FRIEND: cura aplicada em um aliado da party (exura sio /
        // gran sio / gran mas res). Mostra o +HP sobre o personagem.
        const px = e.screen ? e.x : (c.player ? c.player.x : 0.13);
        const py = e.screen ? e.y : (c.player ? c.player.y : 0.5);
        const shownHeal=visualAmount(e,e.amount||0);
        if(shownHeal>0)r.addFloater(px, py, "+" + fmtFull(shownHeal), "#00e65a", false, true, "restore");
        r.addEffect(px, e.screen ? e.y : (c.player ? c.player.y : 0.6), e.mass ? "magic-green" : "green-rings");
        // Critical Heal do Druid (10% base): efeito azul oficial em cima
        // do personagem que casta + texto CRITICAL!
        if (e.crit) {
          r.addFloater(px, py, "CRITICAL!", "#7ec8ff");
          r.addEffect(px, e.screen ? e.y : (c.player ? c.player.y : 0.6), "critical-heal-effect", 800);
        }
        // A fala (exura sio "Nome") vem no evento `say` do caster, como no
        // Canary. Não repetir as palavras sobre o aliado curado.
        if (e.mass) addLog("party log-xl", `<b style="color:#9ce84a">Mass Healing</b> curou <b>${e.target}</b> (+${fmtFull(e.amount)} hp)`);
        else addLog("party log-xl", `Curou <b>${e.target}</b> com ${e.spell} (+${fmtFull(e.amount)} hp)`);
        break;
      }
      case "heal": {
        const px = e.x !== undefined ? e.x : (c.player ? c.player.x : 0.13);
        const py = e.y !== undefined ? e.y : (c.player ? c.player.y : 0.5);
        const shownHeal=visualAmount(e,e.amount||0);
        if(shownHeal>0)r.addFloater(px, py, "+" + fmtFull(shownHeal), "#00e65a", false, true, "restore");
        // Critical Heal (Vocation Adjustments 2026): SOMENTE a animação AZUL
        // oficial (critical-heal-effect) em cima do personagem que casta.
        // O vermelho é exclusivo do dano crítico em monstros.
        if (e.crit) {
          r.addEffect(px, py, "critical-heal-effect", 800);
        }
        // potion de spirit tambem restaura mana no mesmo gole
        if (e.mana) r.addFloater(px + 0.03, py + 0.04, "+" + fmtFull(e.mana), "#168cff", false, true, "restore");
        r.addEffect(px, c.player ? c.player.y : 0.6, "green-rings");
        // a potion correspondente brilha no Helper
        if (e.supply && typeof helperSupplyFlash === "function")
          helperSupplyFlash(e.supply, "heal");
        break;
      }
      case "mana": {
        const px = e.x !== undefined ? e.x : (c.player ? c.player.x : 0.13);
        const py = e.y !== undefined ? e.y : (c.player ? c.player.y : 0.5);
        r.addFloater(px, py, "+" + fmtFull(e.amount), "#168cff", false, true, "restore");
        // spirit potion bebida como mana tambem mostra a cura
        if (e.heal) r.addFloater(px + 0.03, py + 0.04, "+" + fmtFull(e.heal), "#00e65a", false, true, "restore");
        // faisca azul do gole de mana (como o CONST_ME_MAGIC_BLUE do client)
        r.addEffect(px, c.player ? c.player.y : 0.6, "magic-blue");
        if (e.supply && typeof helperSupplyFlash === "function")
          helperSupplyFlash(e.supply, "mana");
        break;
      }
      case "supply-buy":
        addLog("sell", `Carga de <b>${e.name}</b> comprada no uso por <span class="gold-txt">${fmtFull(e.cost)} gp</span>`);
        renderSupplies(G.p);
        break;
      case "ammo-buy":
        addLog("sell", `Comprou 1x <b>${e.name}</b> no uso por <span class="gold-txt">${fmtFull(e.cost)} gp</span>`);
        renderEquip(G.p);
        renderRefill(G.p);
        break;
      case "no-ammo":
        addLog("death", `Sem quiver/munição válida/gold para usar <b>${e.name}</b>: o ataque à distância falhou.`);
        renderEquip(G.p);
        renderRefill(G.p);
        break;
      case "bag-full":
        addLog("death", "Mochila cheia: loot no chão foi ignorado.");
        toast("Mochila cheia", "death");
        break;
      case "raid-real-player":
        addLog("death", "Raid PvP reservado para jogador real online — nenhum NPC fake foi criado.");
        break;
      case "cast":
        r.addEffect(e.screen ? e.x : 0.3, e.screen ? e.y : 0.5, e.area ? "explosion-area" : "magic-blue");
        break;
      case "break": {
        const nome = e.name || e.item || "item";
        addLog("info", `<b style="color:#ff9090">${nome}</b> quebrou (cargas esgotadas).`);
        if (typeof renderEquip === "function") renderEquip(G.p);
        if (typeof refreshEquipChargeOverlays === "function") refreshEquipChargeOverlays(G.p);
        // Helper pode ter puxado outra cópia da Supply Stash — atualiza o badge.
        if (typeof renderSupplyStash === "function") renderSupplyStash(G.p);
        if (typeof renderInventory === "function") renderInventory(G.p);
        break;
      }
      case "player-condition": {
        const d = CONDITIONS[e.tipo];
        if (d) addLog("death", `Você está <b style="color:${d.cor}">${d.nome}</b>!`);
        renderStats(G.p);
        if (typeof renderStatusBar === "function") renderStatusBar(G.p);
        if (typeof renderPlayerStates === "function") renderPlayerStates(G.p);
        break;
      }
      case "condition": {
        // Condition ticking (poison/fire/bleed/energy/cursed) do servidor
        const px = e.screen ? e.x : 0.13, py = e.screen ? e.y : 0.6;
        const tipo = e.condition || e.tipo || e.el || "physical";
        const d = typeof CONDITIONS !== "undefined" && (CONDITIONS[tipo] || CONDITIONS[e.el]);
        const el = (d && d.el) || e.el || "physical";
        const col = (typeof ELEMENTS !== "undefined" && ELEMENTS[el]) ? ELEMENTS[el].color : "#ff6b6b";
        if (e.dmg > 0) r.addFloater(px, py, "-" + fmtDmg(e.dmg), col, false, true, "damage");
        r.addEffect(px, py, (d && d.fx) || (typeof ELEMENTS !== "undefined" && ELEMENTS[el] && ELEMENTS[el].fx) || "draw-blood");
        if (d) addLog("death log-xl", `<b style="color:${d.cor}">${d.nome}</b> causou <b>${e.dmg}</b> de dano.`);
        renderStats(G.p);
        break;
      }
      case "cured":
        addLog("skill log-xl", `Curou <b>${e.nome}</b>.`);
        renderStats(G.p);
        break;
      case "challenge-target": {
        r.addEffect(e.x, e.y, e.amp ? "chivalrous-challenge" : "challenge-effect");
        // Online: a animação vinha no evento, mas o alvo/melee ficavam só no
        // motor do servidor. Aplica na hora para a IA visual colar no knight.
        const mob = e.targetId && c.mobs
          ? c.mobs.find((m) => m && String(m.id) === String(e.targetId))
          : null;
        if (mob) {
          const until = Date.now() + 10000;
          mob.challengedUntil = until;
          if (e.whoId) {
            mob.challengeTargetId = String(e.whoId);
            mob.targetId = String(e.whoId);
            const knight = (c.players || []).find((ent) =>
              String(ent && (ent.id || (ent.p && ent.p.id))) === String(e.whoId) &&
              ent.p && ent.p.hp > 0);
            if (knight) mob.target = knight;
          }
          if (e.amp) mob.forceMeleeUntil = until;
        }
        break;
      }
      case "challenge": {
        // Exeta (Challenge / Chivalrous Challenge) do Knight: monstros
        // marcados focam o knight e causam 20% menos dano por 10s.
        const px = e.x !== undefined ? e.x : (c.player ? c.player.x : 0.13);
        const py = e.y !== undefined ? e.y : (c.player ? c.player.y : 0.6);
        const ehAmp = e.id === "exeta-amp-res" || /chivalrous/i.test(e.spell || "");
        // Exeta Amp Res: animação oficial (CONST_ME_CHIVALRIOUS_CHALLENGE,
        // anel de energia roxo/azul do DAT 15.x). Exeta Res: magic blue do
        // challenge.lua do Canary.
        if (!ehAmp) r.addEffect(px, py, "challenge-effect");
        addLog("party", `<b style="color:#ffd65a">${e.spell || "Challenge"}</b> marcou <b>${e.count}</b> inimigo(s) — dano deles reduzido 20%`);
        break;
      }
      case "buff": {
        addLog("skill", `Buff ativo: <b>${e.nome}</b>`);
        const px = e.x !== undefined ? e.x : (c.player ? c.player.x : 0.13);
        const py = e.y !== undefined ? e.y : (c.player ? c.player.y : 0.6);
        // Momentum (helmet): ampulheta do Canary, sem texto flutuante
        if (e.nome === "Momentum") {
          r.addEffect(px, py, "momentum-effect", 1000);
          const fdc = window.FORGE_DEBUG_COUNT || { fatal: 0, momentum: 0, ruse: 0, transcendence: 0 };
          fdc.momentum = (fdc.momentum || 0) + 1;
          window.FORGE_DEBUG_COUNT = fdc;
        } else if (e.nome === "Transcendence") {
          r.addFloater(px, py - 0.18, "AVATAR!", "#d79cff");
          const avatarFx = (typeof CLIENT_EFFECTS !== "undefined" && CLIENT_EFFECTS["avatar-effect"])
            ? "avatar-effect" : "magic-blue";
          r.addEffect(px, py, avatarFx, 1100);
          const fdc = window.FORGE_DEBUG_COUNT || { fatal: 0, momentum: 0, ruse: 0, transcendence: 0 };
          fdc.transcendence = (fdc.transcendence || 0) + 1;
          window.FORGE_DEBUG_COUNT = fdc;
          if (typeof avatarActivate === "function") {
            const wanted = e.whoId !== undefined && e.whoId !== null ? String(e.whoId) : "";
            const who = wanted && Array.isArray(c.players)
              ? c.players.find((pl) => String(pl.id || (pl.p && pl.p.id) || "") === wanted)
              : null;
            avatarActivate((who && who.p) || G.p, Date.now());
          }
        } else {
          // Outros buffs (haste, utamo, etc): texto + efeito genérico
          const sx = e.screen ? e.x : 0.13, sy = e.screen ? e.y : 0.6;
          r.addFloater(sx, sy - 0.10, e.nome + "!", "#ffe680", true);
          r.addEffect(sx, sy, "magic-blue");
        }
        break;
      }
      case "poisoned":
        r.addEffect(ex(e), ey(e), "hit-by-poison");
        addLog("info", `<b>${e.name}</b> foi envenenado.`);
        break;
      case "burst":
        // a runa de area usa o proprio efeito (ice area na avalanche, fire
        // area na great fireball); a burst arrow continua na explosao
        r.addEffect(ex(e), ey(e), e.fx || "explosion-area");
        break;
      case "areafx": {
        // pinta o efeito em TODAS as casas cobertas pela matriz, nao so onde
        // havia monstro. Sem isso a magia de area parecia acertar um alvo so.
        // Células absolutas (cx/cy) → centro exato do SQM via cellToScreen.
        // NÃO reancorar no caster quando o alvo sumiu: isso pintava exevo dir
        // san / barrage inteiro no SQM do jogador. AoE do Tibia fica no tile
        // do cast, não segue interpolação do alvo.
        //
        // Dano e renderização da área são SIMULTÂNEOS: todos os SQMs nascem
        // no mesmo instante. O antigo stagger por distância do caster
        // (dist*50ms) fazia a animação "carregar em ondas" a partir do
        // centro — parecia uma corrente saindo do jogador. Chain de verdade
        // continua com o stagger próprio: os eventos chainPath já chegam
        // com ts por hop e são liberados no tempo de cada salto.
        const gw=Number(c&&c.gridW)||(typeof GRID_W!=="undefined"?GRID_W:21);
        const gh=Number(c&&c.gridH)||(typeof GRID_H!=="undefined"?GRID_H:13);
        const cells = e.cells || [];
        for (const cel of cells) {
          let pos=null;
          if (cel&&Number.isFinite(Number(cel.cx))&&Number.isFinite(Number(cel.cy))
              && typeof cellToScreen==="function") {
            pos=cellToScreen(Number(cel.cx), Number(cel.cy), gw, gh);
          } else if (cel&&cel.x!=null&&cel.y!=null) {
            pos={x:Number(cel.x),y:Number(cel.y)};
          }
          if (!pos) continue;
          r.addEffect(pos.x, pos.y, e.fx || "explosion-area", e.duration);
        }
        break;
      }
      case "chain": {
        // Elos da corrente: impacto/faisca em CADA salto (nao so no primario).
        // SQMs vazios entre hops: areafx com chainPath (Bresenham + stagger);
        // o contrato autoritativo tambem manda e.path no evento chain.
        const hops = Array.isArray(e.links) && e.links.length ? e.links : null;
        if (hops) {
          const idOf = (ent) => String(ent && (ent.id !== undefined ? ent.id : (ent.p && ent.p.id)) || "");
          for (const link of hops) {
            const live = link && link.id != null && c && Array.isArray(c.mobs)
              ? c.mobs.find((m) => idOf(m) === String(link.id)) : null;
            const x = live && live.x != null ? live.x : (link && link.x != null ? link.x : ex(e));
            const y = live && live.y != null ? live.y : (link && link.y != null ? link.y : ey(e));
            r.addEffect(x, y, e.impactFx || e.fx || "white-energy-spark");
            if (e.chainFx && e.chainFx !== (e.impactFx || e.fx)) {
              r.addEffect(x, y, e.chainFx);
            }
          }
        } else {
          r.addEffect(ex(e), ey(e), e.fx || "white-energy-spark");
        }
        if (e.n > 1) addLog("info", `Corrente atingiu <b>${e.n}</b> alvos.`);
        break;
      }
      case "say": {
        // TALKTYPE_SPELL: palavras no caster, visíveis para toda a party.
        // Potion/comida ("Aaaah...", Munch.) não são magia — não desenhar.
        // Cada evento = um bubble separado (nunca concatenar "exori gran" +
        // "exevo mas san" no mesmo texto). Runas e potions carregam `icon`:
        // o ícone do item sobe no lugar do nome/golo.
        const text = String(e.text || "").replace(/\s+/g, " ").trim();
        const sayIcon = String(e.icon || "").trim() || null;
        const supplyLike = !!e.supply || /^(Aaaah|Aahhh|Munch)\b/i.test(text);
        if ((!text && !sayIcon) || (supplyLike && !sayIcon)) break;
        // Dedup só com authTs (replay online). Local não tem authTs e não
        // deve perder re-casts legítimos da mesma magia.
        const authTs = Number(e.authTs);
        if (Number.isFinite(authTs)) {
          const sayFinger = "say|" + String(e.whoId || "") + "|" + text + "|" +
            String(sayIcon || "") + "|" + String(Math.floor(authTs / 50));
          const seenSay = (typeof G !== "undefined" && G)
            ? (G._saySeen || (G._saySeen = new Map())) : null;
          if (seenSay) {
            const prev = seenSay.get(sayFinger) || 0;
            if (prev && (now - prev) < 2500) break;
            seenSay.set(sayFinger, now);
            if (seenSay.size > 80) {
              for (const [k, t0] of seenSay) if (now - t0 > 4000) seenSay.delete(k);
            }
          }
        }
        const idOf = (ent) => String(ent && (ent.id !== undefined ? ent.id : (ent.p && ent.p.id)) || "");
        const wanted = e.whoId !== undefined && e.whoId !== null ? String(e.whoId) : "";
        const saidor = wanted && c && Array.isArray(c.players)
          ? (c.players.find((x) => idOf(x) === wanted) || null) : null;
        const alvo = saidor || (!wanted && c && c.player) || null;
        const nome = (alvo && (alvo.name || (alvo.p && alvo.p.name))) || (G.p && G.p.name) || "";
        if (alvo && typeof creatureSay === "function") {
          creatureSay(alvo, sayIcon ? "" : text, TALK.SPELL, sayIcon);
          if (text && !supplyLike) addLog("say", `<b>${nome}</b>: ${text}`);
        } else {
          r.addSpeech(sayIcon ? "" : text, "#ffe680", TALK.SPELL, sayIcon);
          if (text && !supplyLike) addLog("say", `<b>${nome}</b>: ${text}`);
        }
        break;
      }
      case "cap-drop": {
        // CAP cheia no servidor autoritativo — avisa sem spam a cada drop.
        const now = Date.now();
        if (!G._capDropToastAt || now - G._capDropToastAt > 2500) {
          G._capDropToastAt = now;
          const msg = (typeof capacityMessage === "function")
            ? capacityMessage()
            : ((typeof t === "function" && t("cap.full")) || e.msg || "You cannot carry more.");
          addLog("death", msg);
          if (typeof toast === "function") toast(msg, "bad");
          if (G.p && typeof renderEquip === "function") renderEquip(G.p);
        }
        break;
      }
      case "kill": {
        const x = ex(e), y = ey(e);
        r.addCorpse(x, y, e.mob);
        let shownExp=Number(e.exp)||0;
        if(Array.isArray(e.shares)&&G.p){
          const mine=e.shares.find((row)=>String(row&&row.id)===String(G.p.id));
          if(mine&&mine.exp!==undefined)shownExp=Number(mine.exp)||0;
        }else if(e.gained!==undefined&&e.gained!==null)shownExp=Number(e.gained)||0;
        r.addFloater(x, y - 0.06, "+" + fmtDmg(shownExp) + " xp", "#ffffff");
        r.addEffect(x, y, "poff");
        addLog("exp", `Matou <b>${e.name}</b> · <span style="color:#9ce84a">+${fmtFull(shownExp)} xp</span>`);
        // Weapon Proficiency: XP da arma empunhada + aviso de level up.
        // No online o valor chega dentro do share do próprio jogador.
        const profMe = (Array.isArray(e.shares) && G.p)
          ? e.shares.find((row) => row && String(row.id) === String(G.p.id))
          : null;
        const profXpEv = profMe && profMe.profXp !== undefined
          ? profMe.profXp : (Number(e.profXp) || 0);
        const profSlugEv = (profMe && profMe.profSlug) || e.profSlug || null;
        const profUpsEv = (profMe && profMe.profUps) || e.profUps || 0;
        if (profXpEv > 0) {
          r.addFloater(x, y - 0.13, "+" + fmtDmg(profXpEv) + " prof",
            "#6fc3ff");
        }
        if (profUpsEv > 0 && profSlugEv && G.p) {
          const itP = GAMEDATA.items[profSlugEv];
          const nmP = (itP && itP.n) || profSlugEv;
          const lvP = (typeof profLevel === "function")
            ? profLevel(G.p, profSlugEv) : 0;
          addLog("level", `Proficiência: <b>${nmP}</b> subiu para o nível ${lvP}.`);
          if (typeof toast === "function") {
            toast(`Proficiência: <b>${nmP}</b> nível ${lvP} — escolha um perk na aba Proficiência.`, "level");
          }
        }
        // v27 — pedido do dono: sem toast de "loot raro" (flutuante à
        // esquerda) e sem a mensagem verde que sobe na tela para loot comum.
        // Para BOSS o dono pediu a mensagem NA TELA informando o loot, no
        // formato "Loot from <boss>: <itens>" (ex.: Loot from The Grandmaster
        // Oberon: a piece of fine cloth, a falcon plate), e notificação
        // mesmo quando o boss não dropa NADA (sem o feio "Loot: nothing").
        const isWorldBossKill = !!(c.worldBoss || (c.boss && c.boss.worldBoss));
        const bossName = e.boss ? (e.name || (c.boss && c.boss.name) || "Boss") : null;
        const valid = (e.loot || []).filter((l) => l && l.item && (Number(l.count) || 0) > 0);
        if (valid.length) {
          const txt = valid.map((l) => {
            const it = GAMEDATA.items[l.item];
            const rare = it && (it.sell || 0) >= 500;
            const nm = `${l.count > 1 ? l.count + "x " : ""}${itemName(l.item)}${l.eachParticipant ? " (cada participante)" : ""}`;
            return rare ? `<b style="color:#dab0ff">${nm}</b>` : nm;
          }).join(", ");
          if (bossName) {
            // Boss: mensagem na tela (toast) + log, no formato pedido.
            addLog("loot", `Loot from <b>${bossName}</b>: ${txt}`);
            if (typeof toast === "function" && !isWorldBossKill) {
              toast(`Loot de <b>${bossName}</b>: ${txt}`, "loot");
            }
          } else {
            addLog("loot", `Loot: ${txt}`);
          }
        } else if (bossName) {
          // Boss sem drop: notificação mesmo ao não dropar nada.
          addLog("loot", `O boss <b>${bossName}</b> não dropou nada.`);
          if (typeof toast === "function" && !isWorldBossKill) {
            toast(`O boss <b>${bossName}</b> não dropou nada.`, "loot");
          }
        }
        // Bestiário/bosstiário: no modo local isto roda dentro de combatTick
        // (combat.js). No online, o evento kill é a única oportunidade de
        // contar o abate para a Cyclopedia.
        if (typeof bestiaryKill === "function") bestiaryKill(G.p, e.mob, 1);
        if (e.boss && typeof bosstiaryKill === "function") bosstiaryKill(G.p, e.mob, 1);
        // No online o snapshot já traz kills/totalKills/bossState. Somar de
        // novo no drain duplicava o bosstiário e as tasks.
        const onlineAuth=typeof onlineAuthorityCombat==="function"&&onlineAuthorityCombat();
        if (!onlineAuth) {
          G.p.totalKills = (G.p.totalKills || 0) + 1;
          G.p.kills = G.p.kills || {};
          G.p.kills[e.mob] = (G.p.kills[e.mob] || 0) + 1;
        }
        // Só anuncia derrota quando o monstro morto É o boss (e.boss).
        // Em salas Goshnar/Soul War, adds (harvesters, souls, etc.) também
        // geram "kill" com c.boss setado — não devem disparar o toast.
        if (e.boss && c.boss) {
          c.bossDefeated = true;
          c.bossDefeatedAt = Date.now();
          const isWorldBoss = !!(c.worldBoss || c.boss.worldBoss);
          if (!onlineAuth && !isWorldBoss) {
            const st = bossState(G.p, c.boss.id);
            st.kills = (st.kills || 0) + 1;
          }
          if (c.boss.accountMount && !c._accountMountGranted) {
            c._accountMountGranted = true;
            grantMissionReward(G.p, { accountMount: c.boss.accountMount });
            const mount = (typeof APP_MOUNT !== "undefined" && APP_MOUNT[c.boss.accountMount]) || {};
            addLog("level", `Montaria <b>${mount.nome || c.boss.accountMount}</b> desbloqueada para a conta!`);
            toast(`Montaria desbloqueada: <b>${mount.nome || c.boss.accountMount}</b>`, "level");
          }
          // World Boss: toast único vem de world-boss-ui (wbExitCombat).
          if (!isWorldBoss && !c._bossDefeatAnnounced) {
            c._bossDefeatAnnounced = true;
            addLog("level", `Boss <b>${c.boss.name}</b> derrotado!`);
            toast(`Boss derrotado: <b>${c.boss.name}</b>`, "level");
            renderBosses(G.p);
            setTimeout(() => {
              if (G.combat === c && c.bossDefeated) stopHunt();
            }, 2500);
          }
        } else if (!c.boss) {
          handleMissionKill(G.p, c.huntId, e.mob, { fiendish: e.fiendish, influenced: e.influenced });
        }
        break;
      }
      case "death": {
        const xp=e.exp?` Perdeu <b>${fmtFull(e.exp)} XP</b> (${Math.round((e.rate||0)*100)}% PVP).`:" Nenhuma experiência foi perdida.";
        addLog("death",`Você morreu e perdeu a bless.${xp}`);
        toast("Você morreu — bless perdida!", "death");
        break;
      }
      case "store-bless": {
        addLog("level","A party toda caiu — <b>1 Bless da store foi consumida</b>. Todos revivem sem perda de XP nem gold!");
        toast("Bless consumida — party protegida!","level");
        try{
          const acc=(typeof sessionAccount==="function")?sessionAccount():null;
          if(acc&&acc.cosmetics&&Number(acc.cosmetics.bless)>0){
            acc.cosmetics.bless=Math.max(0,Math.floor(Number(acc.cosmetics.bless)||0)-1);
            sessionStorage.setItem("tibia-idle-account",JSON.stringify(acc));
          }
        }catch(err){}
        break;
      }

      case "spawn-blink": {
        // Piscada do teleporte no ponto de respawn (o monstro ainda nao
        // nasceu): o efeito oficial de teleporte toca na celula.
        const px = (e.x !== undefined && e.x !== null) ? e.x : 0.5;
        const py = (e.y !== undefined && e.y !== null) ? e.y : 0.5;
        r.addEffect(px, py, "teleport", 240);
        break;
      }
      case "spawn": {
        // Monstro terminou de nascer: um estouro leve marca o momento.
        const px = (e.x !== undefined && e.x !== null) ? e.x : 0.5;
        const py = (e.y !== undefined && e.y !== null) ? e.y : 0.5;
        r.addEffect(px, py, "poff", 300);
        break;
      }
      case "echo-portal": {
        const px = (e.x !== undefined && e.x !== null) ? e.x : 0.5;
        const py = (e.y !== undefined && e.y !== null) ? e.y : 0.5;
        r.addEffect(px, py, "teleport", 500);
        addLog("info", `Uma <b>Echo Raid</b> apareceu — pise no portal para ativar.`);
        if (typeof toast === "function") toast(`Uma <b>Echo Raid</b> apareceu!`, "level");
        break;
      }
      case "echo-armed": {
        const px = (e.x !== undefined && e.x !== null) ? e.x : 0.5;
        const py = (e.y !== undefined && e.y !== null) ? e.y : 0.5;
        r.addEffect(px, py, "magic-red", 500);
        addLog("info", `Echo Raid ativada — o Echo Warden nasce em <b>60s</b>.`);
        if (typeof toast === "function") toast(`Echo Raid ativada — warden em <b>60s</b>.`, "level");
        break;
      }
      case "echo-spawn": {
        const px = (e.x !== undefined && e.x !== null) ? e.x : 0.5;
        const py = (e.y !== undefined && e.y !== null) ? e.y : 0.5;
        r.addEffect(px, py, "groundshaker", 600);
        addLog("info", `A <b>Echo Raid</b> começou — Echo Warden e seus minions!`);
        break;
      }
      case "echo-reward": {
        const pts = Number(e.points) || 0;
        if (pts > 0) {
          addLog("level", `Echo Warden abatido: <b>+${pts} charm points</b>.`);
          if (typeof toast === "function") toast(`Echo Warden: <b>+${pts} charm points</b>`, "level");
        }
        break;
      }
      case "annihilator-start": {
        if (typeof openAnnihilatorPrep === "function") openAnnihilatorPrep();
        break;
      }
      case "annihilator-ready": {
        /* Grupo nos SQMs há 3s: botão PRONTO pulsando em cima da alavanca;
         * o clique marca p.annihilatorLever que o servidor usa para
         * teleportar + spawnar os demons. */
        annihilatorShowLeverButton();
        break;
      }
      case "annihilator-lever": {
        annihilatorHideLeverButton();
        addLog("info", `A alavanca foi acionada — <b>6 Demons</b> nasceram!`);
        if (typeof toast === "function") toast(`Annihilator: <b>6 Demons</b>!`, "level");
        /* O servidor teleporta para a entrada, mas o merge de checkpoint
         * preserva a posição visual local — sem este snap o grupo ficava
         * preso nos SQMs de preparo (o teleporte era descartado).
         * Mesma ordem do servidor: índice do SQM de preparo esq→dir. */
        if (G.combat && G.combat.players) {
          const prepIdx = {};
          ANNIHILATOR_PREP_CELLS.forEach((c, i) => { prepIdx[c[0] + ":" + c[1]] = i; });
          const alive = G.combat.players.filter((e) => e && e.p && e.p.hp > 0);
          alive.sort((a, b) => {
            const ka = prepIdx[Math.round(a.cx) + ":" + Math.round(a.cy)];
            const kb = prepIdx[Math.round(b.cx) + ":" + Math.round(b.cy)];
            return (ka != null ? ka : 9) - (kb != null ? kb : 9);
          });
          alive.forEach((ent, i) => {
            const cell = ANNIHILATOR_ENTRANCE_CELLS[i % ANNIHILATOR_ENTRANCE_CELLS.length];
            ent.cx = cell[0]; ent.cy = cell[1];
            ent.moving = false; ent.walkGoal = null;
            if (typeof snapIdleToCell === "function") snapIdleToCell(ent);
          });
        }
        break;
      }
      case "annihilator-exit": {
        addLog("info", `Todos os Demons caíram — pise em <b>(1027, 1026, 7)</b> para escolher as recompensas da conta. O teleport de saída retorna ao lobby.`);
        if (typeof toast === "function") toast(`Vá ao SQM <b>(1027, 1026, 7)</b> para abrir o carrinho de recompensas.`, "level");
        break;
      }
      case "annihilator-rewards": {
        addLog("level", `Annihilator completa — escolha sua recompensa!`);
        break;
      }
      case "pvp-push": {
        // Drag-to-push executado pela autoridade: o alvo já foi teletransportado
        // no descriptor — aqui só o efeito oficial CONST_ME_POFF no tile novo.
        r.addEffect(ex(e), ey(e), "poff");
        if (c && c._pvpPush && String(c._pvpPush.id) === String(e.targetId)) {
          c._pvpPush = null;
          if (c.player && c.player.walkGoal) c.player.walkGoal = null;
        }
        if (e.source && e.target)
          addLog("party", `<b>${e.source}</b> empurrou <b>${e.target}</b>.`);
        break;
      }
      case "pvp-push-fail": {
        // O push pendente foi cancelado pela autoridade (target morreu, saiu
        // de alcance, sala ocupada, PZ, rooted...). O Canary só manda uma
        // mensagem pequena de retorno — floater no pusher + log curto.
        const reasonTxt = {
          noway: "sem caminho até o alvo", gone: "alvo indisponível",
          range: "destino fora de alcance", room: "não há espaço",
          pz: "zona protegida", rooted: "alvo enraizado",
        }[String(e.reason)] || "empurrão cancelado";
        r.addFloater(ex(e), ey(e), reasonTxt, "#e8b04a");
        if (c && c._pvpPush && String(c._pvpPush.id) === String(e.targetId)) {
          c._pvpPush = null;
          if (c.player && c.player.walkGoal) c.player.walkGoal = null;
        }
        break;
      }

    }
  }
  // Modo online: c.events agora contém apenas os eventos pendentes (ts no
  // futuro). Eles serão processados nos próximos frames quando ts passar.
  // Modo local: c.events foi esvaziado pela filtragem (todos sem ts = ready).
}

function regenInCity(p, dt) {
  const max = maxStats(p);
  if (typeof CanaryVocation !== "undefined" && CanaryVocation.applyVocationRegenTo) {
    G.cityRegen = G.cityRegen || {};
    const key = String((p && (p.id || p.name)) || "local");
    const holder = G.cityRegen[key] || (G.cityRegen[key] = { vocRegenAcc: { hp: 0, mp: 0 } });
    CanaryVocation.applyVocationRegenTo(holder, p, dt, max);
    return;
  }
  const g = gearStats(p);
  const rr = regenRate(p.voc, g.hpreg > 0);
  G.cityRegenHp += dt;
  G.cityRegenMp += dt;
  const hpEvery = Math.max(1000, (rr.hp * 1000) / (1 + g.hpreg * 0.4));
  const mpEvery = Math.max(800, (rr.mp * 1000) / (1 + g.mpreg * 0.4));
  while (G.cityRegenHp >= hpEvery) {
    G.cityRegenHp -= hpEvery;
    p.hp = Math.min(max.hp, p.hp + 1);
  }
  while (G.cityRegenMp >= mpEvery) {
    G.cityRegenMp -= mpEvery;
    p.mp = Math.min(max.mp, p.mp + 2);
  }
}

function tickManaTrain(p, dt) {
  G.manaTrainAcc += dt;
  if (G.manaTrainAcc < 1000) return;
  G.manaTrainAcc = 0;
  const r = runManaTrainTick(p);
  if (!r) return;
  if (r.stopped) {
    toast(r.msg);
    addLog("skill", `Mana train pausado: ${r.msg}`);
    return;
  }
  addLog("skill", `Mana train criou <b>${r.product}</b> usando ${fmtFull(r.recipe.mana)} mana.`);
  if (r.mlUp > 0) toast(`Magic Level +${r.mlUp}!`, "level");
  renderSkills(p);
  renderInventory(p);
  renderSupplies(p);
  renderEquip(p);
  if (G.activeNpc === "trainer" && $("#modal").classList.contains("show"))
    refreshNpc("trainer");
}

function drainAcademyEvents() {
  const t = G.training;
  if (!t) return;
  const r = G.renderer;
  for (const e of t.events) {
    const kind = e.type || e.t;
    switch (kind) {
      case "hit":
        if (e.mode === "dummy") {
          // Exercise Dummy: NÃO leva dano, apenas registra o tick de skill.
          // Sem floater de dano, sem efeito de impacto no dummy.
          // Com mapa .otbm, as posições vêm do training; sem mapa usa a baia fixa.
          const dp = t.dummyPos || { x: 0.70, y: 0.60 };
          r.addFloater(dp.x - 0.02, dp.y - 0.16, "+tick " + (SKILL_NAMES[e.skill] || e.skill), "#9ce84a", e.skillUp);
          renderSkills(G.p);
          renderStats(G.p);
          renderTopbar(G.p);
          if (e.skillUp) addLog("skill", `<b>${SKILL_NAMES[e.skill] || e.skill}</b> subiu no Exercise Dummy.`);
          if (e.shieldUp) addLog("skill", "<b>Shielding</b> subiu no Exercise Dummy.");
        } else {
          if (e.dmg > 0) r.addFloater(0.70, 0.45, "-" + fmtDmg(e.dmg), "#d8d8d8", e.dmg > 80);
          r.addFloater(0.68, 0.38, "+tick " + (SKILL_NAMES[e.skill] || e.skill), "#9ce84a", e.skillUp);
          r.addEffect(0.68, 0.58, e.skill === "magic" ? "magic-blue" : "block-hit");
          // O Treiner revida para gerar shielding: explosão de fogo visual no player.
          r.addEffect(0.28, 0.60, "fire-area");
          r.addFloater(0.28, 0.48, "treiner hit", "#ff8a3c");
          renderSkills(G.p);
          renderStats(G.p);
          renderTopbar(G.p);
          if (e.skillUp) addLog("skill", `<b>${SKILL_NAMES[e.skill] || e.skill}</b> subiu batendo no Treiner.`);
          if (e.shieldUp) addLog("skill", "<b>Shielding</b> subiu treinando no Treiner.");
        }
        break;
      case "msg":
        addLog("info", e.msg);
        break;
      case "conjure":
        addLog("info", `Auto-conjure: <b>${e.msg}</b>`);
        if (e.mlUp) addLog("skill", "<b>Magic Level</b> subiu conjurando.");
        renderEquip(G.p);
        renderSupplies(G.p);
        renderRefill(G.p);
        break;
      case "ammo-buy":
        addLog("sell", `Comprou 1x <b>${e.name}</b> no uso por <span class="gold-txt">${fmtFull(e.cost)} gp</span>`);
        renderEquip(G.p);
        renderRefill(G.p);
        break;
      case "no-ammo":
        addLog("death", `Sem quiver/munição válida/gold para treinar com <b>${e.name}</b>.`);
        renderEquip(G.p);
        renderRefill(G.p);
        break;
    }
  }
  t.events.length = 0;
}

/* ------------------------------------------------------------ continuidade idle */
function reviveDownedParty(c,now,silent){
  if(!c||c.dead||!c.players||c.players.length<2)return 0;
  // Se todos caíram, a instância termina; ninguém pode ressuscitar antes da
  // verificação de wipe.
  if(c.players.every((ent)=>!ent.p||ent.p.hp<=0))return 0;
  let revived=0;
  for(const ent of c.players){
    if(ent.p && ent.p.hp<=0 && !ent.permadead && ent.reviveAt && now>=ent.reviveAt){
      const mx=maxStats(ent.p);ent.p.hp=mx.hp;ent.p.mp=mx.mp;
      if(ent.deathPos){
        ent.x=ent.deathPos.x;ent.y=ent.deathPos.y;ent.dir=ent.deathPos.dir||"e";
        ent.cx=undefined;ent.cy=undefined;if(typeof ensureCell==="function")ensureCell(ent);
      }
      ent.reviveAt=0;ent.downedAt=0;ent.deathPos=null;ent.moving=false;revived++;
      if(!silent&&typeof addLog==="function")addLog("party",`<b style="color:#9ce84a">${ent.name}</b> renasceu no local da morte.`);
      if(!silent&&typeof saveCharacterToRoster==="function")saveCharacterToRoster(ent.p);
    }
  }
  return revived;
}

function idleInstanceEndReason(c,now){
  if(!c)return null;now=now||Date.now();
  const members=combatSessionParticipants(c);
  if(members.some((ent)=>ent.p&&Number(ent.p.stamina)<=0))return "stamina";
  // O corpse/countdown permanece visível até deadUntil. Só então a party
  // compra as bênçãos e retorna à hunt ou é enviada ao templo.
  if(c.dead)return now>=(c.deadUntil||0)?"party-wipe":null;
  if(members.length&&members.every((ent)=>!ent.p||ent.p.hp<=0))return "party-wipe";
  return null;
}

function partyWipeBlessCost(c){
  return combatSessionParticipants(c).reduce((sum,ent)=>sum+(
    typeof blessingPriceForLevel==="function"?blessingPriceForLevel(ent.p&&ent.p.level):
      Math.max(1,(ent.p&&ent.p.level)||1)*1000),0);
}

function partyWipeBlessByPlayer(c){
  const out={};
  for(const ent of combatSessionParticipants(c)){
    if(!ent||!ent.p)continue;
    const id=String(ent.id!=null?ent.id:(ent.p.id!=null?ent.p.id:"player"));
    const price=typeof blessingPriceForLevel==="function"?blessingPriceForLevel(ent.p.level):
      Math.max(1,(ent.p.level)||1)*1000;
    out[id]=(Number(out[id])||0)+price;
  }
  return out;
}

function cleanupEncounterState(c){
  if(typeof scarlettBossCleanup==="function")scarlettBossCleanup(c);
  if(typeof greedBossCleanup==="function")greedBossCleanup(c);
  if(typeof hatredBossCleanup==="function")hatredBossCleanup(c);
  if(typeof spiteBossCleanup==="function")spiteBossCleanup(c);
  if(typeof maliceBossCleanup==="function")maliceBossCleanup(c);
  if(typeof crueltyBossCleanup==="function")crueltyBossCleanup(c);
  if(typeof megaBossCleanup==="function")megaBossCleanup(c);
  if(typeof adventurerGroupBossCleanup==="function")adventurerGroupBossCleanup(c);
  if(typeof eldritchBossCleanup==="function")eldritchBossCleanup(c);
  if(typeof iceHorrorBossCleanup==="function")iceHorrorBossCleanup(c);
  if(typeof gravediggerBossCleanup==="function")gravediggerBossCleanup(c);
  if(typeof boneOverlordBossCleanup==="function")boneOverlordBossCleanup(c);
  if(typeof courtWarlockBossCleanup==="function")courtWarlockBossCleanup(c);
  if(typeof rootkrakenBossCleanup==="function")rootkrakenBossCleanup(c);
}

/* Compra automaticamente a bless de todos e recria a mesma instância.
 * Retorna false sem descontar nada quando o saldo não cobre a party toda. */
function returnPartyToInstanceAfterWipe(c,cost,silent){
  const members=combatSessionParticipants(c),activeId=G.p&&G.p.id;
  if(!members.length||!G.p||G.p.gold<cost||!spendGold(G.p,cost))return false;
  const blessByPlayer=partyWipeBlessByPlayer(c);
  const prevDeathTrack=c.stats&&c.stats.deathTrack?c.stats.deathTrack:null;
  const prevDeaths=c.stats?Number(c.stats.deaths)||0:0;
  const prevBless=c.stats?Number(c.stats.blessCost)||0:0;
  const fullBless=typeof vipFullBless==="function"&&vipFullBless();
  for(const ent of members){
    if(!ent.p)continue;const mx=maxStats(ent.p);ent.p.hp=mx.hp;ent.p.mp=mx.mp;
    ent.p.blessed=fullBless?7:true;ent.reviveAt=0;ent.downedAt=0;ent.deathPos=null;
    ent.permadead=false;ent.moving=false;
    if(typeof saveCharacterToRoster==="function")saveCharacterToRoster(ent.p);
  }
  const leader=(members[0]&&members[0].p)||G.p;
  const huntId=c.huntId,mode=c.instanceMode||"non-pvp",boss=c.boss||null;
  cleanupEncounterState(c);leader.hunt=boss?null:huntId;leader.instanceMode=boss?"boss":mode;G.p=leader;
  const next=boss?newBossCombat(leader,boss):newCombat(leader,huntId,mode);
  if(!boss)spawnWave(next,leader);
  /* Mantém mortes/bless da sessão ao recriar a instância após o wipe. */
  if(next&&next.stats){
    next.stats.deaths=prevDeaths;
    next.stats.blessCost=prevBless;
    if(prevDeathTrack&&typeof prevDeathTrack==="object"){
      next.stats.deathTrack={
        startedAt:Number(prevDeathTrack.startedAt)||Date.now(),
        byPlayer:Object.assign({},prevDeathTrack.byPlayer||{}),
      };
      for(const id of Object.keys(next.stats.deathTrack.byPlayer)){
        const src=prevDeathTrack.byPlayer[id];
        if(src&&typeof src==="object")next.stats.deathTrack.byPlayer[id]=Object.assign({},src);
      }
    }
    if(typeof recordCombatSessionBless==="function")recordCombatSessionBless(next,blessByPlayer);
  }
  G.combat=next;G.inCity=false;
  if(next.players&&activeId){
    const active=next.players.find(ent=>String(ent.id)===String(activeId));
    if(active&&active.p){next.player=active;G.p=active.p;}
  }
  try{if(G.p&&G.p.id)localStorage.setItem(ACTIVE_CHARACTER_KEY,String(G.p.id));}catch(e){}
  if(typeof persistActiveInstance==="function")persistActiveInstance();
  if(typeof save==="function")save();
  if(!silent&&typeof addLog==="function")addLog("info",`Party reviveu com bless por <b>${fmtFull(cost)} gp</b> e retornou à instância.`);
  if(!silent&&typeof toast==="function")toast("Party abençoada — retornando à hunt!","level");
  if(!silent&&typeof renderAll==="function")renderAll();
  return true;
}

function finishIdleInstance(reason,silent){
  const c=G.combat;if(!c||c.instanceFinished)return false;
  if(reason==="party-wipe"){
    // Boss wipe nunca compra bless/retorna à sala — falha e templo.
    if(!c.boss){
      const cost=partyWipeBlessCost(c);
      if(returnPartyToInstanceAfterWipe(c,cost,silent))return true;
      if(!silent&&typeof addLog==="function")addLog("death",`Party sem ${fmtFull(cost)} gp para as bênçãos — retorno ao templo.`);
    }else if(!silent&&typeof addLog==="function"){
      addLog("death","Party wipe no boss — retorno ao templo.");
    }
  }
  c.instanceFinished=true;clearInstanceSession(reason||"finished");
  if(reason==="stamina"&&!silent&&typeof addLog==="function")
    addLog("death","A stamina de um membro acabou. A instância foi encerrada.");
  // O templo é checkpoint seguro e regenera toda a party, sem devolver bless.
  stopHunt(!!silent);save();
  // Stamina zerada: a PT toda é transferida para a ala de treino.
  if(reason==="stamina"&&typeof startTrainingArea==="function"){
    if(!silent&&typeof addLog==="function")
      addLog("info","A party foi transferida para a <b>Área de Treino</b> para recuperar stamina.");
    startTrainingArea();
  }
  return true;
}

/* Avança combate por relógio real. É usado pelo timer de aba oculta e pelo
 * catch-up de um navegador reaberto. Movimento também é simulado — apenas
 * chamar combatTick deixava melee parado fora do alcance. */
function advanceIdleInstance(elapsed,startAt,options){
  options=options||{};elapsed=Math.max(0,Number(elapsed)||0);
  if(!G.combat||!G.p||!elapsed)return {processed:0,ended:false,reason:null};
  // Online: o servidor já avançou (tick/bg). Catch-up local re-simulava kills
  // e empilhava loot na pouch (analyser/log certos, qty inflada).
  if(typeof onlineAuthorityCombat==="function"&&onlineAuthorityCombat())
    return {processed:0,ended:false,reason:null};
  const maxSteps=250000;
  const step=options.step||Math.max(TICK,Math.ceil(elapsed/maxSteps/TICK)*TICK);
  let remaining=elapsed,cursor=Number(startAt)||Date.now()-elapsed,processed=0,reason=null;
  G._idleCatchup=true;G._silentCombat=!!options.silent;
  try{
    while(G.combat&&remaining>=step){
      cursor+=step;
      combatTick(G.combat,G.p,step,cursor);
      if(typeof updateGridMovement==="function")updateGridMovement(G.combat,G.p,step,cursor);
      else if(typeof updateCombatMovement==="function")updateCombatMovement(G.combat,G.p,step);
      remaining-=step;processed+=step;
      reason=idleInstanceEndReason(G.combat,cursor);
      if(reason)break;
      reviveDownedParty(G.combat,cursor,true);
      // Catch-up não renderiza floaters, mas o analyser precisa do total da sessão.
      if(typeof otcAnalyserIngestEvents==="function"&&G.combat.events&&G.combat.events.length){
        try{otcAnalyserIngestEvents(G.combat.events,G.combat);}catch(err){/* analyser opcional */}
      }
      G.combat.events.length=0;
    }
    if(G.combat){
      const members=combatSessionParticipants(G.combat);
      for(const ent of members){
        if(!ent.p)continue;
        if(typeof tickAccessoryCharges==="function")tickAccessoryCharges(ent.p,processed);
        if(typeof imbTickAll==="function")imbTickAll(ent.p,processed);
      }
      if(typeof preyTick==="function")preyTick(G.p,processed);
      if(typeof otcAnalyserIngestEvents==="function"&&G.combat.events&&G.combat.events.length){
        try{otcAnalyserIngestEvents(G.combat.events,G.combat);}catch(err){/* analyser opcional */}
      }
      G.combat.events.length=0;
    }
  }finally{G._idleCatchup=false;G._silentCombat=false;}
  if(reason)finishIdleInstance(reason,!!options.silent);
  return {processed,ended:!!reason,reason};
}

/* ------------------------------------------------------------ loop */
/* Quando a aba fica inativa, o browser pausa requestAnimationFrame.
 * Ao voltar, o delta (ts - G.last) seria enorme e o tickAcc engoliria
 * dezenas de ticks de uma vez, causando o "travamento" que o jogador
 * percebe. A solução: resetar o acumulador ao retomar a aba e ignorar
 * o frame gigante que o browser entrega na volta. */
let _wasHidden = false;
document.addEventListener("visibilitychange", async () => {
  if (document.hidden) {
    _wasHidden = true;G.bgLast = Date.now();G.bgAcc=0;
    if(G.combat)persistActiveInstance();
  } else {
    // Se o SO congelou os timers além do TTL, readquire antes do catch-up.
    // Só processa o intervalo oculto quando nenhuma outra aba assumiu o lease.
    if(typeof accountApiConfigured==="function"&&accountApiConfigured()&&
       typeof accountLeaseAllowsSimulation==="function"&&!accountLeaseAllowsSimulation()){
      const lease=typeof accountEnsureLease==="function"?await accountEnsureLease(sessionToken()):{ok:false};
      if(!lease.ok){const deniedAt=Date.now();G.bgLast=deniedAt;G.bgAcc=0;G.last=performance.now();G.tickAcc=0;_wasHidden=false;return;}
      // Durante um congelamento maior que o TTL, o worker pode ter avançado o
      // relógio remoto. Recarrega o snapshot antes de qualquer catch-up local.
      if(typeof accountLoadInstance==="function"){
        const remote=await accountLoadInstance(sessionToken());
        if(remote.ok&&remote.instance&&typeof resumeIdleInstance==="function"){
          await resumeIdleInstance(remote.instance);
          const resumedAt=Date.now();G.bgLast=resumedAt;G.bgAcc=0;G.last=performance.now();G.tickAcc=0;_wasHidden=false;return;
        }
        if(remote.ok&&remote.lastStatus==="ended"){
          clearInstanceSession("worker-ended",true);G.combat=null;G.inCity=true;
          if(G.p){G.p.hunt=null;G.p.instanceMode=null;}
        }
      }
    }
    // Timers podem ser totalmente congelados pelo navegador/SO. Reconcilia
    // aqui todo o intervalo ainda não processado antes de reativar o rAF.
    const agora=Date.now();
    if(G.combat&&G.bgLast){
      if(typeof onlineAuthorityCombat==="function"&&onlineAuthorityCombat()){
        // Não rode combatTick/rollLoot local — o tick autoritativo já creditou.
        if(typeof requestOnlineAuthorityTick==="function")requestOnlineAuthorityTick();
        G.bgAcc=0;
      }else{
        const elapsed=Math.max(0,agora-G.bgLast)+(G.bgAcc||0);
        const result=advanceIdleInstance(elapsed,G.bgLast-(G.bgAcc||0),{silent:true});
        G.bgAcc=Math.max(0,elapsed-result.processed);
        if(G.combat)persistActiveInstance();
      }
    }
    G.bgLast=agora;G.last=performance.now();G.tickAcc=0;_wasHidden=false;
  }
});

/* ------------------------------------------------------------ idle em bg
 * O jogo é IDLE: minimizar a aba ou trocar de janela NÃO pode pausar a
 * caçada. O browser congela requestAnimationFrame em abas ocultas, então
 * um setInterval (que continua rodando, mesmo throttled a ~1s) mantém a
 * simulação viva:
 *
 *   - combatTick roda com `now` AVANÇANDO tick a tick (se todos os ticks
 *     usassem o mesmo Date.now(), os cooldowns de skill nunca passariam e
 *     o bicho castaria a magia em todos os ticks de uma vez);
 *   - c.events é limpo a cada tick (sem render não há floaters/logs — o
 *     resultado aparece nos painéis ao voltar);
 *   - imbuement/prey/supplies/save continuam rodando para o personagem
 *     não morrer nem perder progresso.
 */
let _bgTimer = null;
// O pump do servidor avança a autoridade a cada ~300ms e empurra os lotes
// de eventos por SSE ("instance-live"). O tick HTTP virou reconciliação
// (~2s — estado/membros/stats) e um canal leve de intents leva o
// visual_state (poses, alvos, QTEs) na cadência rápida.
const ONLINE_AUTH_TICK_MS=2000;
const ONLINE_INTENT_MS=300;
/* Em batalha PvP o intent sai a ~100ms: a autoridade recebe walkIntent/poses
 * ~3× mais cedo e os demais viewers veem a marcha com menos latência. O
 * "peso" fica na máquina do jogador (POSTs leves); o pump segue ~300ms. */
const ONLINE_INTENT_PVP_MS=100;
let ONLINE_AUTH_TICKING=false,ONLINE_AUTH_ACC=0,ONLINE_SESSION_INVALID=false;
let ONLINE_AUTH_APPLIED_VERSION=0,ONLINE_AUTH_APPLIED_INSTANCE="";
let ONLINE_INTENT_ACC=0,ONLINE_INTENT_SENDING=false;
// Dedup dos lotes vivos por instância: cada avanço da autoridade estampa
// eventSeq no lote — SSE e resposta de tick podem entregar o mesmo lote, e
// replay do SSE pode trazer lotes antigos fora de ordem.
let ONLINE_AUTH_LIVE_INST="",ONLINE_AUTH_LIVE_SEEN=new Set();
let SERVER_CONNECTION_ONLINE=true,SERVER_STATUS_BOUND=false;
function onlineAuthorityCombat(){
  return !!(!ONLINE_SESSION_INVALID&&G&&G.combat&&typeof accountApiConfigured==="function"&&accountApiConfigured()&&
    typeof accountTickInstance==="function");
}
/* Entrada de hunt/boss ainda sem id ativo no servidor: o tombstone "ended"
 * da instância anterior NÃO pode chamar stopHunt (kick instantâneo). */
function combatInstanceEntryPending(){
  if(typeof accountInstanceCreating==="function"&&accountInstanceCreating())return true;
  const c=G&&G.combat;
  if(!c)return false;
  const started=Number(c.instanceStartedAt)||0;
  if(!started||(Date.now()-started)>12000)return false;
  return typeof accountInstanceActive!=="function"||!accountInstanceActive();
}
/* Fluxo de boss morto: a saída ao templo deve acontecer ~3s DEPOIS da
 * morte visível (evento kill → toast de loot → retorno), nunca antes do
 * dreno — o setTimeout(0) antigo destruía o combate antes do evento de
 * kill agendado aparecer e a arena "morria" sem mensagem. */
function bossVictoryExitDelayMs(reason){
  if(reason!=="boss-defeated")return 0;
  const c=G&&G.combat,at=Number(c&&c.bossDefeatedAt)||0;
  return at?Math.max(0,3000-(Date.now()-at)):3500;
}
/* O PUT de create pode morrer em condições transitórias — epoch de um end
 * concorrente, CAN_CREATE zerado por um apply(null) corrido, lease piscando
 * na troca de geração, 409/NETWORK. Sem confirmação a arena fica órfã e o
 * watchdog de 45s derruba o jogador ("O servidor não confirmou..."). Re-
 * enfileira uma geração nova a cada falha até ~40s (antes do watchdog).
 * Rejeição definitiva (403/pending) aborta com a mensagem real do servidor. */
function confirmOnlineInstanceCreate(isBound,isCurrent){
  if(typeof accountLastInstancePromise!=="function")return;
  const deadline=Date.now()+40000;
  (async()=>{
    while(isCurrent()&&!isBound()&&Date.now()<deadline){
      const settled=await accountLastInstancePromise();
      if(!isCurrent()||isBound())return;
      if(settled&&typeof accountInstanceActive==="function"&&accountInstanceActive())return;
      const rejected=typeof accountInstanceCreateRejection==="function"?accountInstanceCreateRejection():"";
      if(rejected){
        // Instância quebrada: marca o mapa e recarrega de volta pra ele
        // (fallback pro templo quando o mapa não é re-entrável).
        if(typeof reloadIntoBrokenInstance==="function"&&
           reloadIntoBrokenInstance("create-rejected:"+rejected))return;
        if(typeof toast==="function")toast(rejected+" Retornando ao templo.","bad");
        setTimeout(()=>{if(isCurrent()&&typeof stopHunt==="function")stopHunt(true);},0);
        return;
      }
      if(typeof accountBeginInstance==="function")accountBeginInstance();
      if(typeof persistActiveInstance==="function")persistActiveInstance();
      await new Promise((res)=>setTimeout(res,1200));
    }
  })().catch(()=>{});
}
/* FX/fala/projéteis do canvas + speech nas entidades. Sem isso, reconnect
 * ou troca de hunt deixava areafx/palavras mágicas congelados na tela. */
function clearCombatVisualOverlays(combat){
  if(typeof G!=="undefined"&&G&&G.renderer&&typeof G.renderer.clearCombatVisuals==="function")
    G.renderer.clearCombatVisuals();
  if(typeof G!=="undefined"&&G)G._saySeen=new Map();
  const c=combat||(typeof G!=="undefined"&&G&&G.combat)||null;
  if(!c)return;
  c.events=[];
  const seen=new Set();
  const wipe=(ent)=>{
    if(!ent||seen.has(ent))return;
    seen.add(ent);
    ent.speech=[];
  };
  wipe(c.player);
  for(const ent of c.players||[])wipe(ent);
  for(const ent of c.mobs||[])wipe(ent);
  for(const sp of c.pendingSpawns||[])if(sp&&sp.mob)wipe(sp.mob);
}
function serverDisconnectCopy(reason){
  const why=reason||(typeof accountServerDisconnectReason==="function"?accountServerDisconnectReason():"");
  if(why==="maintenance"){
    return {
      title:typeof t==="function"?t("maint.title"):"Manutenção em breve",
      msg:typeof t==="function"?t("maint.msg"):
        "O servidor será desligado para atualização. Conecte-se novamente após o restart.",
      toast:typeof t==="function"?t("server.lostToast"):"SERVIDOR OFF. Use Reconectar quando a API voltar.",
    };
  }
  const restarted=why==="restart";
  if(restarted){
    return {
      title:typeof t==="function"?t("server.restartTitle"):"Servidor reiniciou",
      msg:typeof t==="function"?t("server.restartMsg"):
        "O servidor reiniciou. A caçada ficou pausada nesta aba — use Reconectar quando a API voltar.",
      toast:typeof t==="function"?t("server.restartToast"):
        "Servidor reiniciou. Use Reconectar para retomar.",
    };
  }
  if(why==="session"){
    return {
      title:typeof t==="function"?t("server.sessionTitle"):"Sessão online perdida",
      msg:typeof t==="function"?t("server.sessionMsg"):
        "O controle online expirou (restart ou sessão inválida). Use Reconectar; se falhar, entre novamente.",
      toast:typeof t==="function"?t("server.sessionToast"):
        "Sessão/lease inválidos. Use Reconectar.",
    };
  }
  return {
    title:typeof t==="function"?t("server.lostTitle"):"Conexão perdida",
    msg:typeof t==="function"?t("server.lostMsg"):
      "Servidor indisponível. A caçada permanece pausada nesta aba — use Reconectar quando a API voltar.",
    toast:typeof t==="function"?t("server.lostToast"):
      "SERVIDOR OFF. Use Reconectar quando a API voltar.",
  };
}
function setServerPowerBadge(powerOn){
  const badge=$("#server-power-badge");
  if(!badge)return;
  const on=!!powerOn;
  badge.classList.toggle("on",on);
  badge.classList.toggle("off",!on);
  const key=on?"server.on":"server.off";
  // O texto vai no label interno — textContent no badge apagaria o dot.
  const label=badge.querySelector(".server-power-label")||badge;
  label.setAttribute("data-i18n",key);
  label.textContent=typeof t==="function"?t(key):(on?"SERVIDOR ON":"SERVIDOR OFF");
}
function setServerPowerStatus(powerOn){
  const box=$("#server-status"),text=$("#server-status-text");
  const on=!!powerOn;
  if(box){
    box.classList.toggle("power-on",on);
    box.classList.toggle("power-off",!on);
    // offline class = sessão/reconnect pendente; power-* = saúde da API
    box.classList.toggle("online",on&&SERVER_CONNECTION_ONLINE);
    box.classList.toggle("offline",!SERVER_CONNECTION_ONLINE||!on);
  }
  if(text){
    const key=on?"server.on":"server.off";
    text.setAttribute("data-i18n",key);
    text.textContent=typeof t==="function"?t(key):(on?"SERVIDOR ON":"SERVIDOR OFF");
  }
  setServerPowerBadge(on);
}
function setServerReconnectBanner(online,options){
  const banner=$("#server-reconnect-banner");
  if(!banner)return;
  const show=typeof accountApiConfigured==="function"&&accountApiConfigured()&&!online;
  banner.hidden=!show;
  if(!show){
    const err=$("#server-reconnect-error");
    if(err){err.hidden=true;err.textContent="";}
    return;
  }
  const copy=serverDisconnectCopy(options&&options.reason);
  const title=$("#server-reconnect-title"),msg=$("#server-reconnect-msg");
  if(title)title.textContent=copy.title;
  if(msg)msg.textContent=copy.msg;
  const healthOk=options&&options.healthOk;
  if(healthOk!==undefined)setServerPowerBadge(!!healthOk);
  else if(typeof accountServerReachable==="function")setServerPowerBadge(!!accountServerReachable());
  else setServerPowerBadge(false);
}
function setServerConnectionStatus(online,options){
  const was=SERVER_CONNECTION_ONLINE;
  SERVER_CONNECTION_ONLINE=!!online;
  const box=$("#server-status"),btn=$("#btn-reconnect");
  const playersBox=$("#players-online");
  const show=typeof accountApiConfigured==="function"&&accountApiConfigured();
  if(box)box.hidden=!show;
  if(playersBox&&!show)playersBox.hidden=true;
  if(btn)btn.hidden=!!online;
  const healthOk=options&&options.healthOk!==undefined
    ?!!options.healthOk
    :(online?true:(typeof accountServerReachable==="function"?!!accountServerReachable():false));
  setServerPowerStatus(healthOk);
  setServerReconnectBanner(online,Object.assign({},options||{},{healthOk}));
  if(!online&&was&&!(options&&options.silent)&&typeof toast==="function"&&show)
    toast(serverDisconnectCopy(options&&options.reason).toast,"bad");
}
let MAINTENANCE_COUNTDOWN_TIMER=null;
let MAINTENANCE_COUNTDOWN_ENDS_AT=0;
function hideMaintenanceCountdown(){
  if(MAINTENANCE_COUNTDOWN_TIMER){clearInterval(MAINTENANCE_COUNTDOWN_TIMER);MAINTENANCE_COUNTDOWN_TIMER=null;}
  MAINTENANCE_COUNTDOWN_ENDS_AT=0;
  const el=$("#maintenance-countdown");
  if(el)el.hidden=true;
}
function showMaintenanceCountdown(endsAt){
  const until=Number(endsAt)||0;
  if(!until||until<=Date.now()){
    hideMaintenanceCountdown();
    return;
  }
  MAINTENANCE_COUNTDOWN_ENDS_AT=until;
  const el=$("#maintenance-countdown"),num=$("#maintenance-countdown-num");
  if(!el)return;
  el.hidden=false;
  const tick=()=>{
    const left=Math.max(0,Math.ceil((MAINTENANCE_COUNTDOWN_ENDS_AT-Date.now())/1000));
    if(num)num.textContent=String(left);
    if(left<=0){
      hideMaintenanceCountdown();
      if(typeof accountForceServerDisconnect==="function")
        accountForceServerDisconnect("maintenance");
      setServerConnectionStatus(false,{reason:"maintenance",healthOk:false,silent:true});
      setServerPowerStatus(false);
    }
  };
  tick();
  if(MAINTENANCE_COUNTDOWN_TIMER)clearInterval(MAINTENANCE_COUNTDOWN_TIMER);
  MAINTENANCE_COUNTDOWN_TIMER=setInterval(tick,250);
}
function bindServerStatusControls(){
  if(SERVER_STATUS_BOUND)return;SERVER_STATUS_BOUND=true;
  const clickReconnect=()=>{reconnectOnlineRuntime();};
  const btn=$("#btn-reconnect"),bannerBtn=$("#btn-reconnect-banner");
  if(btn)btn.addEventListener("click",clickReconnect);
  if(bannerBtn)bannerBtn.addEventListener("click",clickReconnect);
  window.addEventListener("tibia-idle-lease-lost",()=>{
    // Conta pausada (outra aba/dispositivo assumiu ou sessão expirou): sem o
    // banner a cena congelava preta e o motivo ficava invisível. Só a UI —
    // não marque SERVER_CONNECTION_OFFLINE senão o auto-reconnect entra em
    // guerra de reload/takeover contra o dono legítimo do lease.
    setServerReconnectBanner(false,{reason:"session"});
  });
  window.addEventListener("tibia-idle-server-online",()=>{
    // Só limpa a UI OFFLINE após reconnect bem-sucedido (ou boot sem pending).
    if(G&&G.instanceReconnectPending)return;
    if(typeof accountServerForcedOffline==="function"&&accountServerForcedOffline())return;
    setServerConnectionStatus(true,{silent:true,healthOk:true});
  });
  window.addEventListener("tibia-idle-server-offline",(event)=>{
    if(G)G.instanceReconnectPending=true;
    if(typeof clearCombatVisualOverlays==="function")clearCombatVisualOverlays(G&&G.combat);
    const reason=event&&event.detail&&event.detail.reason;
    setServerConnectionStatus(false,{reason,healthOk:false});
  });
  window.addEventListener("tibia-idle-server-ready",()=>{
    // Health OK de novo: mostra SERVIDOR ON, mas Reconnect ainda é obrigatório.
    setServerPowerStatus(true);
    setServerPowerBadge(true);
    const hint=$("#server-reconnect-error");
    if(hint&&!SERVER_CONNECTION_ONLINE){
      hint.hidden=false;
      hint.textContent=typeof t==="function"?t("server.readyHint"):"SERVIDOR ON — clique em Reconectar.";
      hint.classList.remove("bad");hint.classList.add("good");
    }
    // AUTO-RECONNECT (opt-in no CONFIG): com o servidor saudável de novo,
    // dispara o mesmo fluxo do botão — health check + reload. O boot normal
    // reassume lease/login e retoma a instância (caçada/treino) de onde parou.
    maybeAutoReconnect();
  });
  window.addEventListener("tibia-idle-server-power",(event)=>{
    const on=!(event&&event.detail&&event.detail.on===false);
    setServerPowerStatus(on);
    if(!SERVER_CONNECTION_ONLINE)setServerPowerBadge(on);
  });
  window.addEventListener("tibia-idle-maintenance",(event)=>{
    const detail=event&&event.detail||{};
    if(detail.active&&detail.endsAt)showMaintenanceCountdown(detail.endsAt);
    else hideMaintenanceCountdown();
  });
  if(typeof accountStartServerHealthMonitor==="function")accountStartServerHealthMonitor();
  if(typeof accountApiConfigured==="function"&&accountApiConfigured())
    setServerConnectionStatus(true,{silent:true,healthOk:true});
}
/* Hard reload ≈ Ctrl+F5: nova URL com ?_=timestamp força re-fetch do HTML
 * (e dos assets versionados nele). Limpa Cache Storage quando existir. */
function hardReloadBypassCache(){
  try{
    const url=new URL(String(location.href));
    url.searchParams.delete("_");
    url.searchParams.delete("_ts");
    url.searchParams.delete("cb");
    url.searchParams.set("_",String(Date.now()));
    const go=()=>{
      try{location.replace(url.href);}catch(e){location.href=url.href;}
    };
    if(typeof caches!=="undefined"&&caches&&typeof caches.keys==="function"){
      Promise.resolve(caches.keys()).then((keys)=>Promise.all((keys||[]).map((k)=>{
        try{return caches.delete(k);}catch(e){return null;}
      }))).catch(()=>null).then(go,go);
      return;
    }
    go();
  }catch(e){
    try{location.reload();}catch(e2){}
  }
}
/* AUTO-RECONNECT: quando ativado no CONFIG, o evento tibia-idle-server-ready
 * (health OK com a sessão ainda desconectada) dispara o mesmo Reconnect do
 * botão. Limita tentativas para não entrar em loop de reload se a sessão
 * estiver morta. */
let _autoReconnectAt=0;
function maybeAutoReconnect(){
  if(typeof ClientSettings==="undefined"||!ClientSettings.autoReconnect)return;
  if(SERVER_CONNECTION_ONLINE)return;
  if(typeof ONLINE_SESSION_INVALID!=="undefined"&&ONLINE_SESSION_INVALID)return;
  // anti-loop: no máx. 1 tentativa a cada 15s (o reload reseta o relógio)
  if(Date.now()-_autoReconnectAt<15000)return;
  _autoReconnectAt=Date.now();
  if(typeof toast==="function")
    toast(typeof t==="function"?t("server.autoReconnect"):"Auto-reconnect: voltando ao jogo...","level");
  setTimeout(()=>{reconnectOnlineRuntime();},1200);
}
window.maybeAutoReconnect=maybeAutoReconnect;

async function reconnectOnlineRuntime(){
  const btn=$("#btn-reconnect"),bannerBtn=$("#btn-reconnect-banner");
  const err=$("#server-reconnect-error");
  const label=typeof t==="function"?t("server.reconnecting"):"Reconectando...";
  const setBusy=(busy)=>{
    if(btn){btn.disabled=busy;btn.textContent=busy?label:(typeof t==="function"?t("server.reconnect"):"Reconnect");}
    if(bannerBtn){bannerBtn.disabled=busy;bannerBtn.textContent=busy?label:(typeof t==="function"?t("server.reconnect"):"Reconnect");}
  };
  const showError=(message)=>{
    if(err){err.hidden=false;err.textContent=message;err.classList.add("bad");err.classList.remove("good");}
    if(typeof toast==="function")toast(message,"bad");
  };
  setBusy(true);
  ONLINE_RUNTIME_RETRY_AT=0;ONLINE_SESSION_INVALID=false;
  if(G)G.instanceReconnectPending=true;
  if(typeof clearCombatVisualOverlays==="function")clearCombatVisualOverlays(G&&G.combat);
  try{
    if(typeof accountApiConfigured==="function"&&accountApiConfigured()){
      const health=typeof accountCheckServerHealth==="function"?await accountCheckServerHealth():{ok:true};
      if(!health||!health.ok){
        showError(typeof t==="function"?t("server.stillDown"):"Servidor ainda indisponível.");
        setBusy(false);
        return false;
      }
    }
    // Sempre hard-reload no Reconnect (mesmo bootId): garante JS/CSS novos
    // após deploy/restart. Sessão em localStorage sobrevive; o boot normal
    // reassume lease/login.
    hardReloadBypassCache();
    return true;
  }catch(e){
    showError(typeof t==="function"?t("server.reconnectFail"):"Falha ao reconectar.");
    setBusy(false);
    return false;
  }
}
let ONLINE_RUNTIME_RECOVERING=false,ONLINE_RUNTIME_RETRY_AT=0;
function resetOnlineRuntimeClocks(){
  G.last=performance.now();G.tickAcc=0;G.bgLast=Date.now();G.bgAcc=0;ONLINE_AUTH_ACC=0;
}
async function requestOnlineRuntimeRecovery(options){
  const force=!!(options&&options.force);
  if(ONLINE_RUNTIME_RECOVERING||!onlineAuthorityCombat()||Date.now()<ONLINE_RUNTIME_RETRY_AT)return false;
  // Sem force: não martelar lease/API enquanto o banner Reconnect está ativo.
  if(!force){
    if(typeof accountServerForcedOffline==="function"&&accountServerForcedOffline())return false;
    if(G&&G.instanceReconnectPending&&!SERVER_CONNECTION_ONLINE)return false;
  }
  ONLINE_RUNTIME_RECOVERING=true;ONLINE_RUNTIME_RETRY_AT=Date.now()+2000;
  try{
    const token=typeof sessionToken==="function"?sessionToken():"";if(!token){
      ONLINE_SESSION_INVALID=true;ONLINE_RUNTIME_RETRY_AT=Number.POSITIVE_INFINITY;return false;
    }
    const lease=typeof accountEnsureLease==="function"
      ?await accountEnsureLease(token,{silent:true}):{ok:true};
    if(!lease||!lease.ok){
      if(lease&&lease.unauthorized){
        // Sessão morta: pare o storm de /lease/acquire. O invalidate+reload
        // do account-client assume o retorno ao login.
        ONLINE_SESSION_INVALID=true;ONLINE_RUNTIME_RETRY_AT=Number.POSITIVE_INFINITY;return false;
      }
      // Outra aba realmente ativa continua vencendo; só volte a pedir o lease
      // depois que o TTL atual expirar. Takeover continua só no botão.
      const heldMs=Number(lease&&lease.expiresAt?new Date(lease.expiresAt).getTime()-Date.now():0);
      ONLINE_RUNTIME_RETRY_AT=Date.now()+Math.max(2000,heldMs||3000);
      return false;
    }
    if(typeof accountLoadInstance!=="function")return false;
    let remote=await accountLoadInstance(token);
    if(remote&&remote.ok&&remote.instance){
      if(!G.combat||!instanceIncludesCharacter(remote.instance,G.p&&G.p.id))return false;
      const applied=applyOnlineAuthorityState(remote.instance,
        remote.lastStatus==="ended"?"ended":null);
      if(applied){
        resetOnlineRuntimeClocks();
        if(G)delete G.instanceReconnectPending;
        setServerConnectionStatus(true,{silent:true});
      }
      return !!applied;
    }
    if(remote&&remote.ok&&remote.lastStatus==="ended"){
      // Instância nova ainda em PUT: ignore o "ended" da anterior e recria.
      if(combatInstanceEntryPending()){
        // Sem accountBeginInstance() quando o create já está pendente: o
        // epoch bump deste ciclo invalidava o PUT ainda enfileirado do
        // anterior (epoch mismatch → drop silencioso) e a arena ficava sem
        // instância para sempre — o boss nunca nascia.
        if(typeof accountInstanceCreating==="function"&&!accountInstanceCreating()&&
           typeof accountBeginInstance==="function")accountBeginInstance();
        if(typeof persistActiveInstance==="function")persistActiveInstance();
        return false;
      }
      if(G.combat&&!(G.combat.worldBoss||(G.combat.boss&&G.combat.boss.worldBoss))){
        clearInstanceSession(remote.terminalReason||"remote-ended",true);
        setTimeout(()=>{
          if (typeof annihilatorReturnToLobby === "function" && annihilatorReturnToLobby(G.combat, remote.terminalReason)) return;
          if(G.combat)stopHunt(true);
        },bossVictoryExitDelayMs(remote.terminalReason));
      }else if(G.combat){
        if(typeof wbExitCombat==="function")wbExitCombat("fail");
        else clearInstanceSession(remote.terminalReason||"remote-ended",true);
      }
      return false;
    }
    // Storage reiniciado sem tombstone: restaure o checkpoint que permaneceu
    // aberto na aba, usando o lease recém-readquirido e a mesma party/runtime.
    if(remote&&remote.ok&&!remote.instance&&G.combat&&!(G.combat.worldBoss||(G.combat.boss&&G.combat.boss.worldBoss))&&
       typeof persistActiveInstance==="function"){
      // Mesma regra do branch acima: não re-bump o epoch de um create já
      // pendente — só inicia nova geração se o CAN_CREATE não estiver ativo.
      if(typeof accountInstanceCreating==="function"&&!accountInstanceCreating()&&
         typeof accountBeginInstance==="function")accountBeginInstance();
      persistActiveInstance();
      const saved=typeof accountLastInstancePromise==="function"?await accountLastInstancePromise():false;
      if(saved){
        remote=await accountLoadInstance(token);
        const applied=!!(remote&&remote.ok&&remote.instance&&
          instanceIncludesCharacter(remote.instance,G.p&&G.p.id)&&
          applyOnlineAuthorityState(remote.instance,null));
        if(applied){
          resetOnlineRuntimeClocks();
          if(G)delete G.instanceReconnectPending;
          setServerConnectionStatus(true,{silent:true});
        }
        return applied;
      }
    }
    return false;
  }catch(error){return false;}
  finally{ONLINE_RUNTIME_RECOVERING=false;}
}
/* Reancora um evento quando ele REALMENTE vira efeito/floater, não apenas
 * quando o lote chega. Os eventos são distribuídos por até 850 ms e nesse
 * intervalo a interpolação continua; congelar x/y no recebimento deixava o
 * número no tile anterior enquanto a criatura já estava no próximo. */
function resolveLiveCombatEventPosition(combat,event){
  if(!combat||!event)return event;
  const idOf=(ent)=>String(ent&&(ent.id!==undefined?ent.id:(ent.p&&ent.p.id))||""),
    players=Array.isArray(combat.players)&&combat.players.length?combat.players:(combat.player?[combat.player]:[]),
    mobs=Array.isArray(combat.mobs)?combat.mobs:[],find=(list,id)=>{
      const wanted=String(id===undefined||id===null?"":id);return wanted?list.find((ent)=>idOf(ent)===wanted):null;
    },targetId=event.targetId!==undefined?event.targetId:event.mobId,
    playerEvent=event.t==="taken"||event.t==="death"||event.t==="condition"||event.t==="block"||
      event.t==="heal"||event.t==="heal-friend"||event.t==="mana"||event.t==="magic-shield",
    target=playerEvent?find(players,targetId):(find(mobs,targetId)||find(players,targetId));
  if(target&&Number.isFinite(Number(target.x))&&Number.isFinite(Number(target.y))){
    event.x=Number(target.x);event.y=Number(target.y);event.screen=true;
  }
  const hopFrom=event.chain&&event.fromId!==undefined&&event.fromId!==null
    ? (find(mobs,event.fromId)||find(players,event.fromId)) : null;
  const source=hopFrom||(event.whoId!==undefined?find(players,event.whoId):null)||
    (event.sourceId!==undefined?find(mobs,event.sourceId):null);
  if(source&&Number.isFinite(Number(source.x))&&Number.isFinite(Number(source.y))){
    event.sx=Number(source.x);event.sy=Number(source.y);
    if((event.t==="say"||event.t==="buff")&&!target){event.x=event.sx;event.y=event.sy;event.screen=true;}
  }
  return event;
}

/* Distribui o lote autoritativo em poucos frames, sem o ping de ~1s que o
 * espalhamento antigo (850ms) introduzia. Preserva a ordem relativa. */
function releaseHeldAuthoritySpawns(c, now) {
  if (!c || !Array.isArray(c._heldAuthorityMobs) || !c._heldAuthorityMobs.length) return;
  const held = c._heldAuthorityMobs;
  c._heldAuthorityMobs = [];
  now = now || Date.now();
  const seen = new Set();
  for (const mob of c.mobs || []) {
    const id = String(mob && mob.id || "");
    if (id) seen.add(id);
  }
  for (const pending of c.pendingSpawns || []) {
    const id = String(pending && pending.mob && pending.mob.id || "");
    if (id) seen.add(id);
  }
  c.pendingSpawns = c.pendingSpawns || [];
  const w = Number(c.gridW) || 30, h = Number(c.gridH) || 30;
  for (const remote of held) {
    if (!remote) continue;
    const id = String(remote.id || "");
    if (id && seen.has(id)) continue;
    if (id) seen.add(id);
    const slug = remote.slug;
    const catalog = typeof GAMEDATA !== "undefined" && GAMEDATA.monsters && slug
      ? GAMEDATA.monsters[slug] : null;
    if (catalog) remote.def = catalog;
    const cx = Number.isFinite(Number(remote.cx)) ? Number(remote.cx) : Math.floor(w / 2);
    const cy = Number.isFinite(Number(remote.cy)) ? Number(remote.cy) : Math.floor(h / 2);
    c.pendingSpawns.push({ mob: remote, cx, cy, startedAt: now, blink: 0, done: false });
  }
}
/* Aplica pendingSpawns compactos do snapshot (sem spawnWave / sem OTBM). */
function syncAuthorityPendingSpawns(c, remotePending, now) {
  if (!c || !Array.isArray(remotePending)) return;
  now = now || Date.now();
  const local = Array.isArray(c.pendingSpawns) ? c.pendingSpawns : [];
  const byId = new Map();
  for (const sp of local) {
    const id = String(sp && sp.mob && sp.mob.id || "");
    if (id) byId.set(id, sp);
  }
  const next = [];
  const w = Number(c.gridW) || 30, h = Number(c.gridH) || 30;
  for (const remote of remotePending) {
    if (!remote || !remote.mob) continue;
    const id = String(remote.mob.id || "");
    const prev = id ? byId.get(id) : null;
    const slug = remote.mob.slug;
    const catalog = typeof GAMEDATA !== "undefined" && GAMEDATA.monsters && slug
      ? GAMEDATA.monsters[slug] : null;
    const mob = prev && prev.mob ? prev.mob : Object.assign({}, remote.mob);
    if (catalog) mob.def = catalog;
    if (remote.mob.hp !== undefined) mob.hp = Number(remote.mob.hp) || mob.hp;
    if (remote.mob.maxHp !== undefined) mob.maxHp = Number(remote.mob.maxHp) || mob.maxHp;
    const cx = Number.isFinite(Number(remote.cx)) ? Number(remote.cx)
      : (prev ? prev.cx : Math.floor(w / 2));
    const cy = Number.isFinite(Number(remote.cy)) ? Number(remote.cy)
      : (prev ? prev.cy : Math.floor(h / 2));
    // blink fica só no cliente: o snapshot remoto já pode vir com blink>=1
    // (servidor emitiu spawn-blink no mesmo step). Se importarmos esse
    // contador e ainda suprimirmos spawn-blink (abaixo), o FX some.
    next.push({
      mob, cx, cy,
      startedAt: Number(remote.startedAt) || (prev && prev.startedAt) || now,
      blink: Number(prev && prev.blink) || 0,
      done: false,
    });
  }
  c.pendingSpawns = next;
}
function scheduleOnlineAuthorityEvents(events,receivedAt){
  const input=Array.isArray(events)?events:[],now=Number(receivedAt)||Date.now();
  if(!input.length)return [];
  const valid=input.map((event)=>Number(event&&event.ts)).filter(Number.isFinite),
    first=valid.length?Math.min(...valid):0,last=valid.length?Math.max(...valid):first,
    /* O span real de combate coberto pelo batch era esmagado em 140ms —
     * com o tick efetivo a ~300-600ms (RTT+processamento), cada resposta
     * aterrissava como uma "explosão" de danos/casts. Espalha pelo span
     * real (cap 600ms) — batches consecutivos viram um fluxo contínuo. */
    span=Math.max(0,last-first),spread=Math.min(600,Math.max(140,span)),
    scale=span>spread?spread/span:1,ties=new Map();
  return input.map((remote,index)=>{
    const event=Object.assign({},remote),raw=Number(event.ts),base=Number.isFinite(raw)?Math.max(0,raw-first):0,
      tieKey=Number.isFinite(raw)?String(raw):"missing",tie=ties.get(tieKey)||0;
    ties.set(tieKey,tie+1);
    // Preserva o ts autoritativo para dedup de say (o ts de exibição é remapeado).
    if(Number.isFinite(raw))event.authTs=raw;
    event.ts=now+Math.min(spread,Math.round(base*scale)+Math.min(16,tie*4));
    return{event,index};
  }).sort((a,b)=>a.event.ts-b.event.ts||a.index-b.index).map((item)=>item.event);
}
function applyOnlineAuthorityState(descriptor,terminalReason,version,instanceIdHint){
  if(!descriptor||!G.combat)return false;
  const previous=G.combat;
  // questId chega no descriptor de quests (state.questId / authority.questId)
  // — sem isso followPlayer e os ajustes por-quest (alcance etc.) não ativam
  // fora do caminho de resume.
  const _questId = descriptor.questId ||
    (descriptor.state && descriptor.state.questId) ||
    (descriptor.authority && descriptor.authority.questId);
  if (_questId) G.combat.questId = String(_questId);
  const incomingProbe=(descriptor.state&&(descriptor.state.players||descriptor.state.mobs||
    descriptor.state.events))?descriptor.state:descriptor;
  const incomingWb=!!(descriptor.worldBoss||incomingProbe&&incomingProbe.worldBoss||
    /^world-boss-wz[1-6]$/.test(String(descriptor.bossId||incomingProbe&&incomingProbe.bossId||"")));
  const localWb=!!(previous.worldBoss||(previous.boss&&previous.boss.worldBoss));
  if(incomingWb&&!localWb)return false;
  if(localWb&&!incomingWb&&!terminalReason)return false;
  const incomingVersion=Number(version!==undefined&&version!==null?version:descriptor.version);
  const explicitId=String(instanceIdHint||descriptor.id||descriptor.instanceId||"");
  const boundId=(typeof ACCOUNT_INSTANCE!=="undefined"&&ACCOUNT_INSTANCE)?String(ACCOUNT_INSTANCE.id||""):"";
  const instanceId=explicitId||boundId||ONLINE_AUTH_APPLIED_INSTANCE||"";
  // Snapshot de OUTRA instância nunca entra neste combate: uma resposta de
  // tick ou um refresh GET da hunt anterior chegando após startBoss fundia
  // os monstros velhos na arena e apagava arenaBossSpawn.pending (os
  // "monstros teleportaram e o boss não nasceu" da transição hunt→boss).
  if(explicitId&&boundId&&explicitId!==boundId)return false;
  const incomingBossId=String(incomingProbe&&incomingProbe.boss&&incomingProbe.boss.id||
    descriptor.bossId||""),incomingHuntId=String(incomingProbe&&incomingProbe.huntId||
    descriptor.huntId||""),localBossId=String(previous.boss&&previous.boss.id||""),
    localHuntId=String(previous.huntId||"");
  if(localBossId){
    if(incomingBossId&&incomingBossId!==localBossId)return false;
    if(!incomingBossId&&incomingHuntId&&incomingHuntId!==localHuntId)return false;
  }else if(localHuntId&&!previous.questId){
    if(incomingBossId)return false;
    if(incomingHuntId&&incomingHuntId!==localHuntId)return false;
  }
  /* Guerra de guild: o row `version` só bumpa no persist quente (~4s) — se o
   * dedupe por versão valesse aqui, só 1 merge a cada 4s entraria e os chars
   * remotos congelariam entre "teleportes". Requests de tick são serializadas
   * pela fila da conta (ordem garantida), então a batalha pode sempre mesclar. */
  const dedupeByVersion=!previous.pvpBattle;
  if(!terminalReason&&dedupeByVersion&&Number.isFinite(incomingVersion)&&incomingVersion>0&&
     incomingVersion<=ONLINE_AUTH_APPLIED_VERSION&&
     (!ONLINE_AUTH_APPLIED_INSTANCE||!instanceId||instanceId===ONLINE_AUTH_APPLIED_INSTANCE))
    return false;
  // Movimento é predição visual local; dano/HP/recompensas vêm do servidor.
  // Um tick não pode substituir G.combat nem as entidades que o renderer e a
  // troca de personagem já estão usando. A substituição integral fazia um
  // membro recém-selecionado e ondas inteiras piscarem/sumirem.
  // O snapshot materializado ainda contém campos transitórios do checkpoint
  // inicial. Preserve o passo local INTEIRO: manter x/y mas sobrescrever
  // tx/ty/stepT a cada resposta de 1s fazia a interpolação voltar para um
  // trajeto antigo e os monstros saltarem como se perdessem frames.
  const visualKeys=["cx","cy","x","y","sx","sy","tx","ty","dir","moving","frame","walkT",
    "stepT","stepDur","speedPts","walkFrames","_walkFramesSlug","nextStepAt","attackAnim","target",
    "path","pathIndex","moveFrom","moveTo","moveProgress","speech"];
  const entityId=(ent)=>String(ent&&(ent.id!==undefined?ent.id:(ent.p&&ent.p.id))||"");
  const localActiveId=entityId(previous.player),
    previousPlayers=Array.isArray(previous.players)&&previous.players.length?previous.players:
      (previous.player&&previous.player.p?[previous.player]:[]),
    previousMobs=Array.isArray(previous.mobs)?previous.mobs:[];
  // Não passe por restoreCombatSessionState/normalizePlayer a cada segundo:
  // isso clona saves enormes (lootPouch/missões) e congela a aba. O nested
  // `state` já é o combate; o descriptor externo só traz versão/membros.
  const incoming=(descriptor.state&&(descriptor.state.players||descriptor.state.mobs||
    descriptor.state.events))?descriptor.state:descriptor;
  if(!incoming||incoming===previous)return false;
  delete G.instanceReconnectPending;
  const beforeLevel=G.p&&Number(G.p.level)||0;

  const hydrateMobDef=(ent)=>{
    if(!ent)return ent;
    const slug=ent.slug,catalog=(typeof GAMEDATA!=="undefined"&&GAMEDATA.monsters&&slug&&GAMEDATA.monsters[slug])||
      (typeof MONSTERDATA!=="undefined"&&slug&&MONSTERDATA[slug])||null;
    // Sempre amarra o def ao slug atual. ID reciclado (Demon → Floating
    // Savant) não pode conservar looktype/nome da espécie anterior.
    if(catalog)ent.def=catalog;
    return ent;
  };
  /* Batalha PvP: só o char pilotado (self) mantém predição local. Todos os
   * demais são simulados pela autoridade do servidor compartilhada —
   * preservar a posição local congelava cada um na primeira pose vista e
   * os dois times viam mapas diferentes (a "dessincronia"). Aqui a célula
   * autoritativa vence e o passo é interpolado suavemente. */
  const pvpApplyRemoteCell=(local,visual)=>{
    const ncx=Number(local.cx),ncy=Number(local.cy);
    // walkGoal é client-only: restos de um merge antigo arrastariam o char
    // remoto por um trajeto que a autoridade não conhece.
    local.walkGoal=null;
    if(!Number.isFinite(ncx)||!Number.isFinite(ncy))return;
    /* Dead-reckoning: guarda a última célula AUTORITATIVA e a direção/cadência
     * do avanço dela. Entre lotes (~300ms+RTT) o updateGridMovement segue
     * marchando nessa direção (pvpRemoteDrift) — o char remoto anda
     * continuamente em vez de congelar e saltar a cada merge. Só extrapola
     * marcha (≤2 SQM/lote): teleporte e rajada não continuam.
     * ATENÇÃO: este corpo é extraído por teste num contexto só com
     * cellToScreen — usar apenas intrínsecos (Date/Math/Number). */
    const pcx=local._authCx,pcy=local._authCy,nowMs=Date.now();
    const prevDrift=local._pvpDrift;
    local._authCx=ncx;local._authCy=ncy;
    if(Number.isFinite(pcx)&&Number.isFinite(pcy)&&(pcx!==ncx||pcy!==ncy)){
      const cells=Math.max(Math.abs(ncx-pcx),Math.abs(ncy-pcy));
      if(cells<=2){
        const stepMs=prevDrift&&Number.isFinite(prevDrift.at)
          ?Math.max(120,Math.min(600,Math.round((nowMs-prevDrift.at)/cells))):0;
        local._pvpDrift={dx:Math.sign(ncx-pcx),dy:Math.sign(ncy-pcy),
          steps:0,at:nowMs,stepMs:stepMs};
      }else local._pvpDrift=null;
    }else if(Number.isFinite(pcx))local._pvpDrift=null; // autoridade parou
    const s=typeof cellToScreen==="function"?cellToScreen(ncx,ncy):{x:local.x,y:local.y};
    const ocx=Number(visual.cx),ocy=Number(visual.cy);
    const moved=Number.isFinite(ocx)&&Number.isFinite(ocy)&&(ncx!==ocx||ncy!==ocy);
    const jump=moved?Math.max(Math.abs(ncx-ocx),Math.abs(ncy-ocy)):0;
    if(!moved){
      // Mesma célula (resposta stale/sem avanço): se já desliza para ESTA
      // célula, mantém a interpolação — o snap aqui era o micro-teleporte.
      if(visual.moving&&visual.tx===s.x&&visual.ty===s.y){
        for(const key of ["x","y","sx","sy","tx","ty","stepT","stepDur","moving","frame","walkT"])
          if(visual[key]!==undefined)local[key]=visual[key];
        return;
      }
      local.x=s.x;local.y=s.y;local.sx=s.x;local.sy=s.y;local.tx=s.x;local.ty=s.y;
      local.moving=false;local.stepT=0;return;
    }
    if(jump>4){
      // Teleporte real (respawn na safezone): encaixa na célula.
      local.x=s.x;local.y=s.y;local.sx=s.x;local.sy=s.y;local.tx=s.x;local.ty=s.y;
      local.moving=false;local.stepT=0;return;
    }
    /* Até 4 células: desliza. Sob carga a autoridade avança vários passos
     * entre merges — o corte a >2 transformava marcha rápida em teleporte.
     * A duração escala com a distância para não "voar" pela tela. */
    local.sx=Number.isFinite(Number(visual.x))?Number(visual.x):s.x;
    local.sy=Number.isFinite(Number(visual.y))?Number(visual.y):s.y;
    local.tx=s.x;local.ty=s.y;
    const base=Math.max(120,Math.min(450,Number(local.stepDur)||280));
    local.stepDur=Math.min(1000,base*jump);
    local.stepT=0;local.moving=true;
  };
  const mergeEntity=(local,remote,isPlayer)=>{
    if(!local)return hydrateMobDef(remote);
    // ID reciclado: cadáver (hp 0) virando spawn novo, OU a mesma slot
    // visual recebendo outra espécie. Nos dois casos o outfit/nome/posição
    // do bicho antigo não podem vazar para o novo.
    if(!isPlayer&&((Number(local.hp)<=0&&Number(remote&&remote.hp)>0)||
       String(local.slug||"")!==String(remote&&remote.slug||"")))
      return hydrateMobDef(Object.assign({},remote));
    const visual={};for(const key of visualKeys)if(local[key]!==undefined)visual[key]=local[key];
    // PvP: só o char pilotado preserva a posição local (predição) — exceto
    // quando a IA do servidor dirige esse mesmo char (AI_HARD/RETURNING,
    // aba fechada ou AFK): a célula autoritativa vence senão o self fica
    // congelado e "teleporta" ao devolver o controle.
    const _pvpSelfAi=!!(previous&&previous.pvpBattle&&previous.pvpBattle.aiControl&&
      (previous.pvpBattle.aiControl[entityId(local)]==="AI_HARD"||
       previous.pvpBattle.aiControl[entityId(local)]==="HUMAN_RETURNING"));
    const pvpRemoteEnt=isPlayer&&!!(previous&&previous.pvpBattle)&&
      (_pvpSelfAi||(entityId(local)!==localActiveId&&
      entityId(local)!==String(typeof sessionCharId==="function"?sessionCharId()||"":"")));
    const playerRef=isPlayer&&local.p&&typeof local.p==="object"?local.p:null;
    const localDef=local.def;
    // HP anterior do player para a garantia de dano visível (sync de dano):
    // se o snapshot reduzir o HP e o evento taken correspondente for perdido
    // (dedupe de versão/409/rede), o drainEvents exibe o dano mesmo assim.
    if(playerRef)local._hpBeforeMerge=Number(playerRef.hp)||0;
    // O snapshot do servidor também carrega posição DENTRO de `p` (o save do
    // personagem). Sem preservar aqui, `Object.assign(playerRef,remote.p)`
    // devolvia o char ao tile de spawn a cada tick: a party inteira piscava
    // empilhada no mesmo quadrado e o movimento local era descartado.
    const playerVisual={};
    if(playerRef)for(const key of visualKeys)if(playerRef[key]!==undefined)playerVisual[key]=playerRef[key];
    Object.assign(local,remote||{});
    // speech é client-only; snapshot remoto nunca deve implantar fala eterna.
    if(visual.speech===undefined)delete local.speech;
    if(localDef)local.def=localDef;
    hydrateMobDef(local);
    if(playerRef&&remote&&remote.p){
      const localConfig=playerRef.config,localCombo=localConfig&&localConfig.combo,localStances=playerRef.stances,
        localPrey=playerRef.prey,localMissions=playerRef.missions,localMissionsDone=playerRef.missionsDone,
        localHelperPresets=playerRef.helperPresets,localHelperActivePreset=playerRef.helperActivePreset,
        localWheel=playerRef.wheel,localImbuements=playerRef.imbuements,
        localCharms=playerRef.charms,localCharmRace=playerRef.charmRace,
        localCharmPoints=playerRef.charmPoints,localCharmsPagos=playerRef.charmsPagos,
        localCharmPointsBase=playerRef._charmPointsBase,
        localBestiary=playerRef.bestiary,localProf=playerRef.prof,
        localLootConfig=(playerRef.lootConfig&&typeof playerRef.lootConfig==="object"&&
          !Array.isArray(playerRef.lootConfig))?{
            noCollect:Array.isArray(playerRef.lootConfig.noCollect)?playerRef.lootConfig.noCollect.slice():[],
            noSell:Array.isArray(playerRef.lootConfig.noSell)?playerRef.lootConfig.noSell.slice():[],
          }:null;
      Object.assign(playerRef,remote.p);local.p=playerRef;
      /* Charms/bestiary: não deixar snapshot remoto vazio apagar unlock local. */
      playerRef.charms=Object.assign({}, remote.p.charms||{}, localCharms||{});
      playerRef.charmRace=Object.assign({}, remote.p.charmRace||{}, localCharmRace||{});
      playerRef.charmsPagos=Object.assign({}, remote.p.charmsPagos||{}, localCharmsPagos||{});
      playerRef.bestiary=Object.assign({}, remote.p.bestiary||{}, localBestiary||{});
      const rp=Number(remote.p.charmPoints), lp=Number(localCharmPoints);
      /* charmPoints/_charmPointsBase são client-owned (como helperPresets):
       * débitos locais (buy/upgrade) precisam sobreviver até o eco do pool
       * via shared — se o remoto sobrescrever, um save no intervalo credita
       * o gasto de volta (débito duplicado em sentido inverso). */
      if(Number.isFinite(lp))playerRef.charmPoints=lp;
      else if(Number.isFinite(rp))playerRef.charmPoints=rp;
      if(localCharmPointsBase!==undefined)playerRef._charmPointsBase=localCharmPointsBase;
      if(typeof ensureCyclopedia==="function")ensureCyclopedia(playerRef);
      if(remote.p.exp!==undefined)playerRef.exp=Number(remote.p.exp)||0;
      if(remote.p.level!==undefined)playerRef.level=Math.max(1,Number(remote.p.level)||1);
      if(localConfig){
        playerRef.config=Object.assign({},remote.p.config||{},localConfig);
        if(Array.isArray(localCombo))playerRef.config.combo=localCombo;
        // Nested: shallow assign apagava autoSupplyStash remoto com {} local.
        const remoteAuto=(remote.p.config&&remote.p.config.autoSupplyStash&&
          typeof remote.p.config.autoSupplyStash==="object"&&!Array.isArray(remote.p.config.autoSupplyStash))
          ?remote.p.config.autoSupplyStash:{};
        const localAuto=(localConfig.autoSupplyStash&&typeof localConfig.autoSupplyStash==="object"&&
          !Array.isArray(localConfig.autoSupplyStash))?localConfig.autoSupplyStash:{};
        playerRef.config.autoSupplyStash=Object.assign({},remoteAuto,localAuto);
      }
      // lootConfig: união remote ∪ local (antes do assign) — NÃO COLETAR
      // não some com snapshot atrasado após toggle no cliente.
      const mergeLootRules=(a,b)=>{
        const out=[];const seen=new Set();
        for(const list of [Array.isArray(a)?a:[],Array.isArray(b)?b:[]]){
          for(const raw of list){
            const rule=String(raw||"").trim().toLowerCase();
            if(!rule||seen.has(rule))continue;seen.add(rule);out.push(rule);
          }
        }
        return out;
      };
      const remoteLoot=(remote.p.lootConfig&&typeof remote.p.lootConfig==="object"&&
        !Array.isArray(remote.p.lootConfig))?remote.p.lootConfig:{};
      playerRef.lootConfig={
        noCollect:mergeLootRules(remoteLoot.noCollect,localLootConfig&&localLootConfig.noCollect),
        noSell:mergeLootRules(remoteLoot.noSell,localLootConfig&&localLootConfig.noSell),
      };
      if(localStances&&typeof localStances==="object")playerRef.stances=localStances;
      /* Presets do Helper são client-owned: o snapshot do servidor só os
       * espelha (via visual_state). Sem preservar o local, um tick gerado
       * antes do "New preset" regravava a lista antiga por cima. */
      if(localHelperPresets!==undefined)playerRef.helperPresets=localHelperPresets;
      if(localHelperActivePreset!==undefined)playerRef.helperActivePreset=localHelperActivePreset;
      /* Wheel/imbuements são client-owned (como helperPresets): o tick já
       * envia visual.wheel/visual.imbuements e a extração sanitiza as
       * versões do save — preservar o local impede o snapshot de apagar
       * pontos recém-alocados (MAX) ou imbuements recém-aplicados. Só no
       * char pilotado: nos demais membros o remoto é a verdade. */
      const isSelfChar=entityId(local)===localActiveId||
        entityId(local)===String(typeof sessionCharId==="function"?sessionCharId()||"":"");
      if(isSelfChar){
        if(localWheel&&typeof localWheel==="object")playerRef.wheel=localWheel;
        if(localImbuements&&typeof localImbuements==="object")
          playerRef.imbuements=localImbuements;
      }
      if(localPrey&&typeof localPrey==="object")playerRef.prey=localPrey;
      if(localMissions&&typeof localMissions==="object")
        playerRef.missions=mergeMissionMaps(remote.p.missions,localMissions);
      if(localMissionsDone&&typeof localMissionsDone==="object")
        playerRef.missionsDone=Object.assign({},remote.p.missionsDone||{},localMissionsDone);
      /* Weapon Proficiency: remote.prof vem do descriptor da instância
       * (hidratado no início do combate). XP é autoritativo do servidor
       * (ele credita por kill) -> fica o MAIOR valor por arma. As escolhas
       * de perk são client-owned -> a cópia local sempre vence, senão um
       * tick gerado antes do save apagaria o perk recém-escolhido. */
      if(localProf||remote.p.prof){
        const rProf=(remote.p.prof&&typeof remote.p.prof==="object")?remote.p.prof:{},
          lProf=(localProf&&typeof localProf==="object")?localProf:{};
        const xp=Object.assign({},rProf.xp||{});
        if(lProf.xp)for(const s of Object.keys(lProf.xp))
          xp[s]=Math.max(Number(xp[s])||0,Number(lProf.xp[s])||0);
        const perks=Object.assign({},rProf.perks||{});
        if(lProf.perks)for(const s of Object.keys(lProf.perks))
          perks[s]=lProf.perks[s];
        playerRef.prof={xp:xp,perks:perks};
      }
      for(const key of Object.keys(playerVisual))playerRef[key]=playerVisual[key];
      if(typeof rewardChestEnsureShape==="function")rewardChestEnsureShape(playerRef);
      if(typeof renderRewardButton==="function")renderRewardButton(playerRef);}
    if(pvpRemoteEnt){pvpApplyRemoteCell(local,visual);return local;}
    for(const key of Object.keys(visual))local[key]=visual[key];
    return local;
  };
  const ensurePosition=(ent,fallback,index)=>{
    if(!ent)return ent;
    if(Number.isFinite(Number(ent.x))&&Number.isFinite(Number(ent.y)))return ent;
    const w=Number(incoming.gridW)||Number(previous.gridW)||30,
      h=Number(incoming.gridH)||Number(previous.gridH)||30;
    let cx=Number(ent.cx),cy=Number(ent.cy);
    if(!Number.isFinite(cx))cx=Number(fallback&&fallback.cx);
    if(!Number.isFinite(cy))cy=Number(fallback&&fallback.cy);
    if(!Number.isFinite(cx))cx=Math.floor(w/2)+(index%3)-1;
    if(!Number.isFinite(cy))cy=Math.floor(h/2)+Math.floor(index/3);
    cx=Math.max(0,Math.min(w-1,Math.round(cx)));cy=Math.max(0,Math.min(h-1,Math.round(cy)));
    ent.cx=cx;ent.cy=cy;
    if(!Number.isFinite(Number(ent.x)))ent.x=(cx+.5)/w;
    if(!Number.isFinite(Number(ent.y)))ent.y=(cy+.5)/h;
    if(!Number.isFinite(Number(ent.sx)))ent.sx=ent.x;
    if(!Number.isFinite(Number(ent.sy)))ent.sy=ent.y;
    return ent;
  };

  // Atualiza escalares/mecânicas no próprio objeto, mas reconcilia criaturas
  // separadamente para manter referências, posição e identidade visual.
  const keepMalicePx=previous.malice&&previous.malice.qtePhase==="active"&&
    Array.isArray(previous._malicePendingMoves)&&previous._malicePendingMoves.length>0
    ?{px:previous.malice.px,py:previous.malice.py}:null;
  // Esteira Scarlett: raf/notes/DOM vivem só no cliente. O snapshot a cada
  // ~200ms substituía c.scarlett e reiniciava a animação (efeito lagado).
  const keepScarlettVisual=previous.scarlett?{
    raf:previous.scarlett.raf||0,
    _trackBuilt:!!previous.scarlett._trackBuilt,
    _localSig:previous.scarlett._localSig||null,
    _wallOffset:previous.scarlett._wallOffset,
    notes:previous.scarlett.notes,
    _noteNodes:previous.scarlett._noteNodes||null,
    _trackEl:previous.scarlett._trackEl||null,
    _titleEl:previous.scarlett._titleEl||null,
    _titleIndex:previous.scarlett._titleIndex,
    _successBannerUntil:previous.scarlett._successBannerUntil,
    lastBlockFx:Number(previous.scarlett.lastBlockFx)||0,
    qteStartedAt:Number(previous.scarlett.qteStartedAt)||0
  }:null;
  // Chaves "_" são runtime/intents só do cliente (fila da dança Scarlett,
  // passos da Malice, push PvP...). O state do servidor carrega a cópia do
  // último checkpoint: copiá-la apagava toques feitos com o tick em voo e
  // reenviava intents velhos (morte "no timing certo").
  for(const key of Object.keys(incoming))
    if(key!=="players"&&key!=="player"&&key!=="mobs"&&key!=="events"&&
       key!=="hunt"&&key!=="huntMap"&&key!=="boss"&&key!=="stats"&&
       key!=="pendingSpawns"&&key.charAt(0)!=="_")previous[key]=incoming[key];
  // Maze QTE: não sobrescreva a posição otimista enquanto há passos enfileirados.
  if(keepMalicePx&&previous.malice&&previous.malice.qtePhase==="active"){
    previous.malice.px=keepMalicePx.px;previous.malice.py=keepMalicePx.py;
  }
  if(keepScarlettVisual&&previous.scarlett){
    previous.scarlett.raf=keepScarlettVisual.raf;
    previous.scarlett._trackBuilt=keepScarlettVisual._trackBuilt;
    previous.scarlett._localSig=keepScarlettVisual._localSig;
    previous.scarlett._wallOffset=keepScarlettVisual._wallOffset;
    previous.scarlett._noteNodes=keepScarlettVisual._noteNodes;
    previous.scarlett._trackEl=keepScarlettVisual._trackEl;
    previous.scarlett._titleEl=keepScarlettVisual._titleEl;
    previous.scarlett._titleIndex=keepScarlettVisual._titleIndex;
    previous.scarlett._successBannerUntil=keepScarlettVisual._successBannerUntil;
    previous.scarlett.lastBlockFx=keepScarlettVisual.lastBlockFx;
    const sameQte=previous.scarlett.phase==="qte"&&
      Number(previous.scarlett.qteStartedAt||0)===keepScarlettVisual.qteStartedAt&&
      Array.isArray(keepScarlettVisual.notes)&&keepScarlettVisual.notes.length;
    if(sameQte)previous.scarlett.notes=keepScarlettVisual.notes;
  }
  if(typeof setGridSize==="function"){
    const gw=Number(previous.gridW)||Number(incoming.gridW);
    const gh=Number(previous.gridH)||Number(incoming.gridH);
    if(gw>0&&gh>0)setGridSize(gw,gh);
  }
  if(incoming.stats){
    // damageTrack/takenTrack vivem só no cliente (eventos hit/taken). O
    // checkpoint do servidor carrega um snapshot velho desses campos e
    // Object.assign apagava o acumulado a cada tick — Damage Taken (e
    // Damage) pareciam “valores do último segundo” em vez do total da sessão.
    const keepDamageTrack=previous.stats&&previous.stats.damageTrack;
    const keepTakenTrack=previous.stats&&previous.stats.takenTrack;
    const keepForgeTrack=previous.stats&&previous.stats.forgeTrack;
    const keepCharmTrack=previous.stats&&previous.stats.charmTrack;
    previous.stats=Object.assign({},previous.stats||{},incoming.stats);
    // Âncora local do relógio da sessão: stats.time só chega por sync; o
    // analyser interpola a partir deste carimbo para não saltar em blocos.
    previous.stats._timeAt=Date.now();
    if(keepDamageTrack&&typeof keepDamageTrack==="object")previous.stats.damageTrack=keepDamageTrack;
    if(keepTakenTrack&&typeof keepTakenTrack==="object")previous.stats.takenTrack=keepTakenTrack;
    if(keepForgeTrack&&typeof keepForgeTrack==="object")previous.stats.forgeTrack=keepForgeTrack;
    if(keepCharmTrack&&typeof keepCharmTrack==="object")previous.stats.charmTrack=keepCharmTrack;
    previous.stats.supplyUsed=Object.assign({},incoming.stats.supplyUsed||{});
    previous.stats.supplyCost=Number(incoming.stats.supplyCost)||0;
    previous.stats.loot=Object.assign({},incoming.stats.loot||previous.stats.loot||{});
  }

  const remotePlayers=Array.isArray(incoming.players)?incoming.players:[],remotePlayersById=new Map();
  for(const ent of remotePlayers){const id=entityId(ent);if(id)remotePlayersById.set(id,ent);}
  const reconciledPlayers=[];
  for(const local of previousPlayers){
    const id=entityId(local),remote=remotePlayersById.get(id);
    if(remote){reconciledPlayers.push(mergeEntity(local,remote,true));remotePlayersById.delete(id);}
    // O snapshot remoto pode estar um tick atrás da hidratação da party. Um
    // membro válido do runtime não deve desaparecer só por essa defasagem.
    else if(local&&local.p)reconciledPlayers.push(local);
  }
  let playerIndex=reconciledPlayers.length;
  for(const remote of remotePlayersById.values()){
    const fallback=previous.player||reconciledPlayers[0]||null;
    reconciledPlayers.push(ensurePosition(hydrateMobDef(remote),fallback,playerIndex++));
  }
  if(Array.isArray(previous.players)){previous.players.splice(0,previous.players.length,...reconciledPlayers);}
  else previous.players=reconciledPlayers;
  // Guerra: carimba o time no `p` — a outfit colore pela equipe (azul/vermelho).
  if(previous.pvpBattle){
    for(const ent of reconciledPlayers)
      if(ent&&ent.p)ent.p._pvpTeam=Number(ent.pvpTeam!==undefined?ent.pvpTeam:ent.team)||0;
    if(previous.player&&previous.player.p)
      previous.player.p._pvpTeam=Number(previous.player.pvpTeam!==undefined?previous.player.pvpTeam:previous.player.team)||0;
  }
  // Garantia de dano visível (bug "animação de área aparece mas o personagem
  // não sofre dano"): se o snapshot reduziu o HP de um player e NÃO há evento
  // taken para ele neste lote (perdido por dedupe de versão / 409 / rede),
  // empilha um taken sintético — o drainEvents exibe floater, log e efeito.
  // Sem isto o HP baixava silenciosamente e a luta parecia "sem dano".
  if(Array.isArray(incoming.events)&&incoming.events.length){
    const takenTargets=new Set();
    for(const ev of incoming.events){
      if(ev&&ev.t==="taken"&&ev.targetId!==undefined&&ev.targetId!==null)
        takenTargets.add(String(ev.targetId));
      // Chamada de Magic Wall expirou sem caster livre (runa/cooldown/alcance).
      if(ev&&ev.t==="wall-fail"&&typeof pvpMyAccountId==="function"&&
         Number(ev.accId)===Number(pvpMyAccountId())&&typeof toast==="function")
        toast("<b>Magic Wall</b> falhou — nenhum char da PT tinha runa/cooldown/alcance.","bad");
      // BCP BOW/XBOW: o char (próprio ou AFK aliado) não tem arma do tipo
      // na mochila/pouch/stash — o servidor nunca cria item.
      if(ev&&ev.t==="pvp-equip-fail"&&typeof toast==="function"){
        const me=typeof pvpMyAccountId==="function"?Number(pvpMyAccountId()):0;
        const mine=(incoming.players||[]).find((e)=>e&&me&&Number(e.accountId||(e.p&&e.p.accountId))===me);
        const who=(incoming.players||[]).find((e)=>e&&String(e.id)===String(ev.whoId));
        const myTeam=mine?Number(mine.pvpTeam||mine.team)||0:0;
        if(who&&myTeam&&Number(who.pvpTeam||who.team)===myTeam)
          toast(`<b>${String(ev.name||"Paladin").replace(/[<>]/g,"")}</b> não tem ${ev.mode==="xbow"?"crossbow":"bow"} na mochila — mantém a arma atual.`,"bad");
      }
    }
    for(const ent of reconciledPlayers){
      if(!ent||!ent.p)continue;
      const id=entityId(ent);
      if(!id||takenTargets.has(id))continue;
      const before=Number(ent._hpBeforeMerge);
      if(!Number.isFinite(before)||before<=0)continue;
      const after=Number(ent.p.hp)||0;
      const missing=Math.floor(before-after);
      if(missing>0&&after>=0){
        previous.events=previous.events||[];
        previous.events.push({t:"taken",dmg:missing,el:"physical",targetId:id,
          x:Number(ent.x),y:Number(ent.y),screen:true,fx:null,ts:Date.now()+10,synthetic:true});
        if(typeof addCombatHitLog==="function"){
          try{addCombatHitLog("sync|"+id,(ent.p.name||"Alvo"),"#ff6b6b",missing,"physical");}
          catch(_e){/* log opcional */}
        }
      }
    }
  }
  for(const ent of reconciledPlayers){if(ent)delete ent._hpBeforeMerge;}
  const authClock=Number(incoming.authClock);
  if(Number.isFinite(authClock)){
    previous.authClock=authClock;
    previous._authWallAt=Date.now();
  }
  if(Number.isFinite(authClock)&&typeof cdHydrateFromAuthority==="function"){
    previous.authClock=authClock;
    for(const ent of previous.players||[])if(ent&&ent.p)cdHydrateFromAuthority(ent.p,authClock);
  }

  const remoteMobs=Array.isArray(incoming.mobs)?incoming.mobs:[],localMobsById=new Map();
  for(const mob of previousMobs){const id=entityId(mob);if(id)localMobsById.set(id,mob);}
  const reconciledMobs=[];
  const spawnBlocked=typeof G!=="undefined"&&G&&G.huntMapReady===false;
  // pendingSpawns vêm compactos do servidor — aplicar sem spawnWave/OTBM.
  if(Array.isArray(incoming.pendingSpawns))
    syncAuthorityPendingSpawns(previous,incoming.pendingSpawns,Date.now());
  const previewIds=new Set();
  for(const pending of previous.pendingSpawns||[]){
    const id=String(pending&&pending.mob&&pending.mob.id||"");
    if(id)previewIds.add(id);
  }
  const incomingHasKill=Array.isArray(incoming.events)&&
    incoming.events.some((ev)=>ev&&ev.t==="kill");
  const hasPendingPreview=!!(previous.pendingSpawns&&previous.pendingSpawns.length);
  // Entre a morte do último monstro e o respawn autoritativo existe um tick
  // vazio. Preserve a onda visual nesse intervalo curto para não piscar toda
  // a arena — MAS se já há kill ou pendingSpawns, limpe os fantasmas da onda
  // morta (senão o último mob "vivo" fica na tela durante o hitch do clear).
  if(!terminalReason&&remoteMobs.length===0&&previousMobs.some((mob)=>mob&&mob.hp>0)&&
     !incomingHasKill&&!hasPendingPreview){
    reconciledMobs.push(...previousMobs);
  }else if(spawnBlocked){
    previous._heldAuthorityMobs=remoteMobs.slice();
    for(const local of previousMobs)if(local)reconciledMobs.push(local);
  }else{
    for(let index=0;index<remoteMobs.length;index++){
      const remote=remoteMobs[index],id=entityId(remote),local=localMobsById.get(id);
      // pendingSpawns (blink) não pode engolir o boss autoritativo.
      if(!local&&!remote.boss&&(previewIds.has(id)||((previous.pendingSpawns||[]).length&&!previousMobs.length)))
        continue;
      const merged=mergeEntity(local,remote,false),fallback=local||previousMobs[index%Math.max(1,previousMobs.length)]||previous.player;
      reconciledMobs.push(ensurePosition(merged,fallback,index));
    }
  }
  if(Array.isArray(previous.mobs)){previous.mobs.splice(0,previous.mobs.length,...reconciledMobs);}
  else previous.mobs=reconciledMobs;
  // Boss autoritativo presente = a tentativa existe de verdade (gate do CD).
  if(reconciledMobs.some((m)=>m&&m.boss&&Number(m.hp)>0)||
     (incoming.arenaBossSpawn&&incoming.arenaBossSpawn.spawned))
    previous._bossAppeared=true;

  // Eventos de combate (dano/cura/kill/dust/death/condition/buff) gerados
  // pelo servidor entram na fila local sem substituir os eventos com `ts`
  // ainda pendentes. `events` é excluído do Object.assign de escalares acima:
  // se os dois arrays forem o mesmo, fazer push durante `for..of` cresce o
  // próprio iterador para sempre e congela completamente a aba no 1º hit.
  /* Dedup por eventSeq: cada avanço da autoridade produz um lote DISJUNTO
   * de eventos estampado — o pump publica o lote por SSE e a resposta do
   * tick também o traz dentro de state. Sem isto, o mesmo lote entrava duas
   * vezes (floaters/log duplicados) ou um resync 409 reentregava um lote
   * já visto. Entidades continuam mesclando — só a fila de eventos deduplica. */
  const liveEvSeq=Number(incoming.eventSeq)||0;
  let liveEvSeen=false;
  if(liveEvSeq>0){
    const liveInst=String(instanceId||"");
    if(liveInst!==ONLINE_AUTH_LIVE_INST){ONLINE_AUTH_LIVE_INST=liveInst;ONLINE_AUTH_LIVE_SEEN=new Set();}
    if(ONLINE_AUTH_LIVE_SEEN.has(liveEvSeq))liveEvSeen=true;
    else{ONLINE_AUTH_LIVE_SEEN.add(liveEvSeq);
      if(ONLINE_AUTH_LIVE_SEEN.size>256)ONLINE_AUTH_LIVE_SEEN.delete(ONLINE_AUTH_LIVE_SEEN.values().next().value);}
  }
  previous.events=Array.isArray(previous.events)?previous.events:[];
  if(Array.isArray(incoming.events)&&incoming.events.length&&!liveEvSeen){
    const receivedAt=Date.now(),visualPlayersById=new Map(),visualMobsById=new Map(localMobsById);
    for(const ent of previous.players||[]){const id=entityId(ent);if(id)visualPlayersById.set(id,ent);}
    for(const ent of previous.mobs||[]){const id=entityId(ent);if(id)visualMobsById.set(id,ent);}
    const placeEvent=(event)=>{
      // IDs são a fonte estável. Coordenadas do snapshot podem ter sido
      // produzidas até um tick antes; rebasing mantém dano/spells no alvo que
      // o grid local está mostrando e também cobre o mob removido no kill.
      const targetId=String(event.targetId!==undefined?event.targetId:(event.mobId!==undefined?event.mobId:""));
      let target=null;
      if(targetId){target=(event.t==="taken"||event.t==="death"||event.t==="condition"||event.t==="block")
        ?visualPlayersById.get(targetId):visualMobsById.get(targetId)||visualPlayersById.get(targetId);}
      if(target&&Number.isFinite(Number(target.x))&&Number.isFinite(Number(target.y))){event.x=Number(target.x);event.y=Number(target.y);event.screen=true;}
      const playerSource=event.whoId!==undefined?visualPlayersById.get(String(event.whoId)):null,
        mobSource=event.sourceId!==undefined?visualMobsById.get(String(event.sourceId)):null,
        source=playerSource||mobSource;
      if(source&&Number.isFinite(Number(source.x))&&Number.isFinite(Number(source.y))){event.sx=Number(source.x);event.sy=Number(source.y);
        if((event.t==="say"||event.t==="buff")&&!target){event.x=event.sx;event.y=event.sy;event.screen=true;}}
      return event;
    };
    const scheduled=scheduleOnlineAuthorityEvents(incoming.events,receivedAt);
    const suppressSpawnFx=!!((previous.pendingSpawns&&previous.pendingSpawns.length)||spawnBlocked);
    for(const remote of scheduled){
      if(suppressSpawnFx&&(remote.t==="spawn-blink"||remote.t==="spawn"))continue;
      const event=placeEvent(remote);
      previous.events.push(event);
    }
    // Defesa adicional contra snapshots repetidos/falhas prolongadas: uma
    // fila visual nunca pode crescer sem limite e bloquear o renderer.
    if(previous.events.length>500)previous.events.splice(0,previous.events.length-500);
  }

  // O activeCharacterId remoto pode estar um tick atrás logo após o clique.
  // Preserve primeiro o selecionado local; só use o remoto como fallback.
  const active=(previous.players||[]).find((ent)=>entityId(ent)===localActiveId)||
    (previous.players||[]).find((ent)=>entityId(ent)===String(descriptor.activeCharacterId||""))||previous.players[0];
  if(active&&active.p){
    previous.player=active;G.p=active.p;
    if(beforeLevel&&G.p.level>beforeLevel){
      if(typeof addLog==="function")addLog("level",`Subiu para o nível <b>${G.p.level}</b>!`);
      if(typeof toast==="function")toast(`Nível <b>${G.p.level}</b>!`,"level");
      if(G.renderer&&typeof G.renderer.addFloater==="function")G.renderer.addFloater(0.13,0.42,"LEVEL UP!","#ffe680",true);
    }
  }
  G.combat=previous;
  // Echo Raid (online): portais e raids armadas vêm no state.echo da
  // autoridade — o cliente só renderiza e pisa; a ativação é do servidor.
  try{
    const ec=incoming&&incoming.echo;
    previous.echo=ec?{
      pending:[],
      portals:Array.isArray(ec.portals)?ec.portals.map((po)=>({
        id:String(po.id||""),slug:String(po.slug||""),
        cx:Number(po.cx),cy:Number(po.cy),
        x:Number(po.x)||0,y:Number(po.y)||0,
        bornAt:Number(po.bornAt)||0,expiresAt:Number(po.expiresAt)||0,
      })):[],
      armed:Array.isArray(ec.armed)?ec.armed.map((ar)=>({
        slug:String(ar.slug||""),cx:Number(ar.cx),cy:Number(ar.cy),
        x:Number(ar.x)||0,y:Number(ar.y)||0,
        armedAt:Number(ar.armedAt)||0,spawnAt:Number(ar.spawnAt)||0,
      })):[],
    }:null;
  }catch(e){}
  if(Number.isFinite(incomingVersion)&&incomingVersion>0){
    ONLINE_AUTH_APPLIED_VERSION=incomingVersion;
    if(instanceId)ONLINE_AUTH_APPLIED_INSTANCE=instanceId;
  }
  // Megalomania: morreu — sai do lobby e volta ao templo (também no wipe).
  if(typeof megaLobbyEjectDeadToTemple==="function"&&previous){
    if(terminalReason){
      // Wipe/terminal: leave-fight encerra a sala; stopHunt abaixo já volta ao templo.
      megaLobbyLeaveFight().catch(()=>{});
    }else megaLobbyEjectDeadToTemple(previous);
  }
  // Pale Worm: idem (ejeção do lobby em morte/wipe).
  if(typeof paleLobbyEjectDeadToTemple==="function"&&previous){
    if(terminalReason){
      paleLobbyLeaveFight().catch(()=>{});
    }else paleLobbyEjectDeadToTemple(previous);
  }
  if(terminalReason){
    if(combatInstanceEntryPending())return true;
    clearInstanceSession(terminalReason,true);
    // Vitória de boss: se o evento kill foi truncado do snapshot (cap de
    // 120 eventos), anuncia mesmo assim — sem isto a arena saía muda.
    if(terminalReason==="boss-defeated"&&previous&&!previous._bossDefeatAnnounced&&
       !(previous.worldBoss||(previous.boss&&previous.boss.worldBoss))){
      const killQueued=(previous.events||[]).some((ev)=>
        ev&&ev.t==="kill"&&ev.boss&&Number(ev.ts)>Date.now()-50);
      if(!killQueued){
        previous._bossDefeatAnnounced=true;previous.bossDefeated=true;
        previous.bossDefeatedAt=previous.bossDefeatedAt||Date.now();
        if(previous.boss){
          addLog("level",`Boss <b>${previous.boss.name}</b> derrotado!`);
          if(typeof toast==="function")toast(`Boss derrotado: <b>${previous.boss.name}</b>`,"level");
          if(typeof renderBosses==="function")renderBosses(G.p);
        }
      }
    }
    setTimeout(()=>{
      if(!G.combat)return;
      if(G.combat.worldBoss||(G.combat.boss&&G.combat.boss.worldBoss))return;
      if (typeof annihilatorReturnToLobby === "function" && annihilatorReturnToLobby(G.combat, terminalReason)) return;
      stopHunt(true,{skipMegaLeave:true});
      // Stamina zerada: a PT toda vai para a ala de treino (não para o templo).
      if(terminalReason==="stamina"&&typeof startTrainingArea==="function"){
        if(typeof addLog==="function")
          addLog("info","A stamina de um membro acabou — a party foi transferida para a <b>Área de Treino</b>.");
        startTrainingArea();
      }
    },bossVictoryExitDelayMs(terminalReason));
  }
  // The Inquisition: teleports de path + corpo-teleporte do Ushuriel vêm
  // no state.inqRender (células) — o cliente só desenha os marcadores.
  try{
    const inq=incoming&&incoming.inqRender;
    previous.inqRender=inq?{
      teleports:Array.isArray(inq.teleports)?inq.teleports.map((t)=>({
        x:Number(t.x)+.5,y:Number(t.y)+.5})):[]
      ,
      corpse:inq.corpse?{
        x:Number(inq.corpse.x)+.5,y:Number(inq.corpse.y)+.5,
        expiresAt:Number(inq.corpse.expiresAt)||0}:null,
    }:null;
  }catch(e){}
  // Quando a autoridade expulsa TODOS os chars da conta (morte), o combate
  // local encerra junto — volta ao templo como a morte normal.
  if(typeof inquisitionCheckExpelled==="function")inquisitionCheckExpelled();
  // O loop redesenha canvas/HUD; não reconstrua party/modal a cada snapshot.
  return true;
}
function requestOnlineAuthorityTick(){
  if(ONLINE_AUTH_TICKING||!onlineAuthorityCombat())return;
  const leaseReady=typeof accountLeaseAllowsSimulation!=="function"||accountLeaseAllowsSimulation(),
    instanceReady=typeof accountInstanceActive!=="function"||accountInstanceActive();
  if(instanceReady&&G._instanceLostSince)G._instanceLostSince=0;
  if(!leaseReady||!instanceReady||G.instanceReconnectPending){
    // Watchdog: combate online SEM instância ativa no servidor não tem
    // autoridade para spawnar o boss — a arena fica órfã ("Boss nasce em
    // 0s" para sempre). 45s+ sem o create confirmar = encerra e volta ao
    // templo em vez de congelar sem feedback.
    if(G.combat&&!instanceReady&&!(G.combat.worldBoss||(G.combat.boss&&G.combat.boss.worldBoss))){
      if(!G._instanceLostSince)G._instanceLostSince=Date.now();
      else if(Date.now()-G._instanceLostSince>45000){
        G._instanceLostSince=0;
        const orphan=G.combat;
        // Instância quebrada: marca o mapa e recarrega de volta pra ele
        // (fallback pro templo quando o mapa não é re-entrável).
        if(typeof reloadIntoBrokenInstance==="function"&&
           reloadIntoBrokenInstance("instance-create-timeout"))return;
        if(typeof clearInstanceSession==="function")clearInstanceSession("instance-create-timeout",true);
        if(typeof toast==="function")toast("O servidor não confirmou a instância. Retornando ao templo.","bad");
        setTimeout(()=>{if(G.combat===orphan)stopHunt(true);},0);
        return;
      }
    }else if(G._instanceLostSince)G._instanceLostSince=0;
    requestOnlineRuntimeRecovery();return;
  }
  ONLINE_AUTH_TICKING=true;
  accountTickInstance(sessionToken()).then((result)=>{
    if(result&&result.ok&&result.state)applyOnlineAuthorityState(result.state,result.terminalReason,
      result.version,result.instanceId);
    else if(result&&result.ok&&!result.state&&result.terminalReason&&G.combat){
      if(combatInstanceEntryPending())return;
      clearInstanceSession(result.terminalReason,true);setTimeout(()=>{
        if (typeof annihilatorReturnToLobby === "function" && annihilatorReturnToLobby(G.combat, result.terminalReason)) return;
        if(G.combat)stopHunt(true);
        if(result.terminalReason==="stamina"&&typeof startTrainingArea==="function")startTrainingArea();
      },bossVictoryExitDelayMs(result.terminalReason));
    }else if(!result||!result.ok)requestOnlineRuntimeRecovery();
  }).catch(()=>{requestOnlineRuntimeRecovery();}).finally(()=>{ONLINE_AUTH_TICKING=false;});
}
/* Canal leve de intents (~300ms): leva visual_state (poses/alvos/QTE) para
 * a fila que o pump do servidor consome no próximo avanço — o input do
 * jogador não espera mais o tick de reconciliação de ~2s. */
function requestOnlineAuthorityIntent(){
  if(ONLINE_INTENT_SENDING||!onlineAuthorityCombat())return;
  if(typeof accountLeaseAllowsSimulation==="function"&&!accountLeaseAllowsSimulation())return;
  if(typeof accountInstanceActive==="function"&&!accountInstanceActive())return;
  if(typeof accountInstanceIntent!=="function"||typeof sessionToken!=="function")return;
  ONLINE_INTENT_SENDING=true;
  accountInstanceIntent(sessionToken()).catch(()=>{}).finally(()=>{ONLINE_INTENT_SENDING=false;});
}
/* Lote vivo por SSE: entidades+eventos do último avanço do pump (~300ms).
 * Vai pelo mesmo merge da resposta de tick — o dedup por eventSeq impede
 * aplicar duas vezes o lote que o próximo tick também carrega. */
function ingestOnlineAuthorityLive(detail){
  if(!detail||!G||!G.combat||!onlineAuthorityCombat())return;
  const instId=String(detail.id||""),
    bound=typeof ACCOUNT_INSTANCE!=="undefined"&&ACCOUNT_INSTANCE?String(ACCOUNT_INSTANCE.id||""):"";
  if(instId&&bound&&instId!==bound)return;
  const seq=Number(detail.seq)||0;
  if(seq>0){
    if(instId!==ONLINE_AUTH_LIVE_INST){ONLINE_AUTH_LIVE_INST=instId;ONLINE_AUTH_LIVE_SEEN=new Set();}
    if(ONLINE_AUTH_LIVE_SEEN.has(seq))return;
  }
  applyOnlineAuthorityState({id:instId||undefined,state:detail.state},detail.terminalReason||null,
    null,instId||null);
}
if(typeof window!=="undefined"){
  window.addEventListener("tibia-idle-session-invalid",()=>{
    // O primeiro 401 autenticado é terminal para esta página. A conta-cliente
    // já encerrou transportes/lease; impeça também rAF/background de iniciar
    // ticks ou recovery com o token morto enquanto o login é recarregado.
    ONLINE_SESSION_INVALID=true;ONLINE_RUNTIME_RETRY_AT=Number.POSITIVE_INFINITY;ONLINE_AUTH_ACC=0;
    if(G){G.tickAcc=0;G.bgAcc=0;G.bgLast=Date.now();}
  });
  window.addEventListener("tibia-idle-session-restored",()=>{
    ONLINE_SESSION_INVALID=false;ONLINE_RUNTIME_RETRY_AT=0;
  });
  window.addEventListener("tibia-idle-sync-instance",(event)=>{
    const detail=event&&event.detail||{},state=detail.state,remote=detail.event||{};
    if(!state){
      if(G.foreignInstance)G.foreignInstance=null;
      const confirmedEnded=detail.lastStatus==="ended"||
        (remote.status==="ended"&&remote.matchesCurrent);
      if(G.combat&&confirmedEnded){
        // Não derrube arena recém-criada pelo tombstone da instância anterior.
        if(combatInstanceEntryPending())return;
        clearInstanceSession(remote.terminalReason||detail.terminalReason||"shared-ended",true);
        // Não derrubar arena World Boss ao encerrar a hunt anterior.
        if(G.combat.worldBoss||(G.combat.boss&&G.combat.boss.worldBoss))return;
        setTimeout(()=>{
          if (typeof annihilatorReturnToLobby === "function" && annihilatorReturnToLobby(G.combat, remote.terminalReason || detail.terminalReason)) return;
          if(G.combat)stopHunt(true);
        },bossVictoryExitDelayMs(remote.terminalReason||detail.terminalReason));
      }
      return;
    }
    const belongs=G.p&&instanceIncludesCharacter(state,G.p.id);
    if(G.combat&&belongs)applyOnlineAuthorityState(state,detail.event&&detail.event.terminalReason,
      detail.meta&&detail.meta.version,detail.meta&&detail.meta.id||detail.event&&detail.event.id);
    else if(G.foreignInstance&&!belongs)G.foreignInstance.memberNames=(state.members||[]).map((m)=>m.p&&m.p.name||m.id);
  });
  window.addEventListener("tibia-idle-sync-instance-live",(event)=>{
    ingestOnlineAuthorityLive(event&&event.detail||{});
  });
  window.addEventListener("tibia-idle-sync-party",()=>{
    if(typeof partySync==="function")partySync();
  });
}
function startBackgroundTick() {
  if (_bgTimer) return;
  _bgTimer = setInterval(() => {
    if (!G || !G.p || G.paused || !G.combat || !document.hidden) return;
    if(typeof accountLeaseAllowsSimulation==="function"&&!accountLeaseAllowsSimulation()){
      if(onlineAuthorityCombat())requestOnlineRuntimeRecovery();return;
    }
    if(onlineAuthorityCombat()){
      const _bgNow=Date.now();
      if(_bgNow-(G._bgAuthAt||0)>=ONLINE_AUTH_TICK_MS){G._bgAuthAt=_bgNow;requestOnlineAuthorityTick();}
      const _bgIntentMs=(G.combat&&G.combat.pvpBattle)?ONLINE_INTENT_PVP_MS:ONLINE_INTENT_MS;
      if(_bgNow-(G._bgIntentAt||0)>=_bgIntentMs){G._bgIntentAt=_bgNow;requestOnlineAuthorityIntent();}
      G.bgLast=_bgNow;G.bgAcc=0;return;
    }
    const agora=Date.now(),last=G.bgLast||agora,carry=G.bgAcc||0;
    const elapsed=Math.max(0,agora-last)+carry;
    const result=advanceIdleInstance(elapsed,last-carry,{silent:true});
    G.bgLast=agora;G.bgAcc=Math.max(0,elapsed-result.processed);
    if(!G.combat)return;
    // reposição e autosave continuam usando relógio real em background.
    G.sellTimer=(G.sellTimer||0)+result.processed;
    if(G.sellTimer>15000){G.sellTimer=0;if(typeof autoRestock==="function")autoRestock(G.p);}
    G.saveTimer=(G.saveTimer||0)+result.processed;
    if(G.saveTimer>20000){G.saveTimer=0;if(typeof save==="function")save();}
  }, 200);
}

/* Loot Pouch: infinita (sem limite de slots nem de itens) — o único
 * limite é a capacidade (peso) do personagem. O autoseller dispara por
 * TEMPO: 5 min VIP, 15 min FREE. */
function pouchFillPct(p) {
  return typeof pouchItemCount === "function"
    ? pouchItemCount(p)
    : Object.keys((p && p.lootPouch) || {}).reduce(
        (acc, s) => acc + Math.max(0, Math.floor(Number(p.lootPouch[s]) || 0)), 0);
}

function loop(ts) {
  requestAnimationFrame(loop);
  if (!G.p) return;
  if(typeof accountLeaseAllowsSimulation==="function"&&!accountLeaseAllowsSimulation()){
    // FPS continua vivo enquanto a autoridade está pausada; tente readquirir
    // o lease/runtime para o jogo não ficar visualmente fluido porém congelado.
    if(G.combat&&onlineAuthorityCombat())requestOnlineRuntimeRecovery();
    else if(typeof accountEnsureLease==="function"&&Date.now()>=(G._leaseRetryAt||0)){
      /* Retry PASSIVO (noTakeover): espera o TTL do holder expirar — se
       * outra aba segura de verdade, não roubamos o lease dela; quando ela
       * morre, esta aba volta sozinha em vez de ficar congelada para sempre. */
      const heldMs=Math.max(0,(typeof ACCOUNT_LEASE!=="undefined"&&ACCOUNT_LEASE.heldUntil||0)-Date.now());
      G._leaseRetryAt=Date.now()+Math.max(4000,heldMs+1500);
      accountEnsureLease(sessionToken(),{silent:true,noTakeover:true}).then((r)=>{
        if(r&&r.ok&&typeof accountLoadInstance==="function")
          accountLoadInstance(sessionToken()).then((rem)=>{
            if(rem&&rem.ok&&rem.instance&&typeof resumeIdleInstance==="function")
              resumeIdleInstance(rem.instance);
          });
      });
    }
    /* O pause é de SIMULAÇÃO, não de imagem: desenha a cena congelada em
     * vez de deixar o canvas preto (o preto escondia o motivo — conta
     * ativa em outra aba — e parecia jogo quebrado). */
    if(G.renderer){
      G.renderer.resize();
      if(G.training)G.renderer.drawAcademy(G.training,G.p,0);
      else if(!G.combat)G.renderer.drawCityMap(G.p,0,G.walker,G.hoverNpc);
      else G.renderer.draw(G.combat,G.p,0);
    }
    G.last=ts;G.tickAcc=0;G.bgLast=Date.now();G.bgAcc=0;return;
  }
  // Alguns browsers ainda entregam rAF a 1fps em background. A simulação
  // oculta pertence exclusivamente ao relógio idle, evitando tick duplo.
  if(typeof document!=="undefined"&&document.hidden){G.last=ts;return;}
  /* Se estávamos com a aba escondida, descarta o frame de retorno
   * (ts pode ser segundos depois do G.last) e reinicia o relógio. */
  if (_wasHidden) {
    G.last = ts;
    G.tickAcc = 0;
    _wasHidden = false;
  }
  const dt = Math.min(250, ts - G.last || 16);
  G.last = ts;

  // a barra de cooldown anda sozinha, dentro ou fora da hunt — no Tibia o
  // cooldown nao pausa ao voltar para a cidade
  if (typeof renderCooldownBar === "function") renderCooldownBar(G.p);
  if (typeof avatarTick === "function") avatarTick(G.p, Date.now());
  // Badge "por que nao sai" nos slots do combo: throttle leve, so quando a
  // barra de rotacao esta na tela.
  if (typeof updateComboDiags === "function") {
    const _cdt = Date.now();
    if (!G._comboDiagAt || _cdt - G._comboDiagAt >= 500) {
      G._comboDiagAt = _cdt;
      updateComboDiags();
    }
  }

  if (!G.paused && G.combat) {
    // Level/skill up detection funciona nos dois modos (online e local).
    // No online, applyOnlineAuthorityState atualiza G.p.level/exp/skills
    // via Object.assign; sem este检测 o level-up não mostra toast/floater.
    const before = G.p.level;
    const beforeSkills = JSON.stringify(G.p.skills) + G.p.ml;
    if(onlineAuthorityCombat()){
      ONLINE_AUTH_ACC+=dt;
      if(!ONLINE_AUTH_TICKING&&ONLINE_AUTH_ACC>=ONLINE_AUTH_TICK_MS){
        ONLINE_AUTH_ACC=Math.min(ONLINE_AUTH_ACC-ONLINE_AUTH_TICK_MS,ONLINE_AUTH_TICK_MS);
        requestOnlineAuthorityTick();
      }
      // Intents na cadência rápida: poses/alvos/QTE chegam ao pump sem
      // esperar o tick de reconciliação. Em PvP a cadência é ainda menor
      // para a autoridade enxergar o input quase em tempo real.
      ONLINE_INTENT_ACC+=dt;
      const _intentMs=(G.combat&&G.combat.pvpBattle)?ONLINE_INTENT_PVP_MS:ONLINE_INTENT_MS;
      if(ONLINE_INTENT_ACC>=_intentMs){
        ONLINE_INTENT_ACC=0;requestOnlineAuthorityIntent();
      }
      // Countdown do boss zerado: dispara o tick na hora — o spawn sai no
      // próximo step do engine em vez de esperar o ciclo de 1s.
      if(typeof arenaBossSpawnPending==="function"&&arenaBossSpawnPending(G.combat)&&
         Date.now()>=(Number(G.combat.arenaBossSpawn.at)||0))
        requestOnlineAuthorityTick();
      // Somente interpolação/pathfinding visual roda no cliente online.
      if(typeof updateGridMovement==="function")updateGridMovement(G.combat,G.p,dt,Date.now());
      else if(typeof updateCombatMovement==="function")updateCombatMovement(G.combat,G.p,dt);
      // Preview Canary: teleporte 3× no cliente mesmo com combate no servidor.
      if(typeof tickSpawnQueue==="function"&&G.combat.pendingSpawns&&G.combat.pendingSpawns.length)
        tickSpawnQueue(G.combat,Date.now());
      // Eventos de combate (dano/cura/kill/dust/death) chegam via
      // applyOnlineAuthorityState e ficam na fila c.events.
      drainEvents();
      if (G.combat.greed && typeof greedRenderMinigame === "function") greedRenderMinigame(G.combat);
      else if (typeof greedHideMinigame === "function") greedHideMinigame();
      if (G.combat.hatred && typeof hatredRenderMinigame === "function") hatredRenderMinigame(G.combat, Date.now());
      else if (typeof hatredHideMinigame === "function") hatredHideMinigame();
      if (typeof scarlettRenderOnline === "function") scarlettRenderOnline(G.combat);
      if (typeof spiteRenderOnline === "function") spiteRenderOnline(G.combat);
      if (typeof maliceRenderOnline === "function") maliceRenderOnline(G.combat);
      if (typeof megaRenderOnline === "function") megaRenderOnline(G.combat);
      if (G.combat.greed) G.combat.greed.randomFn = Math.random;
      // Imbuements tickam por TEMPO DE COMBATE no cliente (o servidor
      // autoritativo não gerencia imbuements — eles são do save do char).
      if (typeof imbTickAll === "function") {
        const ents = G.combat.players && G.combat.players.length > 1 ? G.combat.players : [{ p: G.p }];
        for (const ent of ents) if (ent.p) imbTickAll(ent.p, dt);
      }
      // Online: cargas por tempo são autoritativas no servidor. Tick local
      // competia com o snapshot e podia “prender” o item em 1 carga.
      // Revive de party members caídos (visual)
      reviveDownedParty(G.combat,Date.now(),false);
      // Missão sobrevivência (Claustrophobic Inferno): no online o combate
      // autoritativo não chama combatTick local — avança o timer aqui.
      if (typeof surviveMissionTick === "function") surviveMissionTick(G.combat, G.p, dt);
      if (typeof huntTimeMissionTick === "function") huntTimeMissionTick(G.combat, G.p, dt);
      G._partyHudAt=(G._partyHudAt||0)+dt;
      if(G._partyHudAt>=250){G._partyHudAt=0;if(typeof updatePartyPanelLiveBars==="function")updatePartyPanelLiveBars();}
    }else{
    G.tickAcc += dt;
    while (G.tickAcc >= TICK) {
      combatTick(G.combat, G.p, TICK, Date.now());
      G.tickAcc -= TICK;
      const endedBecause=idleInstanceEndReason(G.combat,Date.now());
      if(endedBecause){finishIdleInstance(endedBecause,false);return;}
    }
    reviveDownedParty(G.combat,Date.now(),false);
    // Relogio dos imbuements: 20h de TEMPO DE COMBATE (ver imbuement.js).
    if (typeof imbTickAll === "function") {
      // Cada membro da party consome apenas os imbuements dos itens que ELE
      // tem equipados; não há relógio compartilhado entre personagens.
      const ents = G.combat.players && G.combat.players.length > 1 ? G.combat.players : [{ p: G.p }];
      for (const ent of ents) if (ent.p) imbTickAll(ent.p, dt);
    }

    // Movimento a cada FRAME, nao a cada tick de 100ms (como o combatTick
    // fazia). No Canary o servidor so marca o INICIO do passo no beat de
    // 50ms; a animacao do trajeto e o client que interpola na taxa da
    // tela. A decisao (playerThinkStep/monsterThinkStep) continua trancada
    // pelo stepDur/nextStepAt — o que muda e que a posicao desenhada agora
    // segue o dt real do frame, dando fluidez de 60fps. O motor antigo
    // fica de fallback caso grid.js/gridai.js nao carreguem.
    if (typeof updateGridMovement === "function") {
      updateGridMovement(G.combat, G.p, dt, Date.now());
    } else if (typeof updateCombatMovement === "function") {
      updateCombatMovement(G.combat, G.p, dt);
    }
    // CARGAS de anéis/amuletos/boots por TEMPO (1 carga/3s) — todos da party
    if (typeof tickAccessoryCharges === "function") {
      const ents = G.combat.players && G.combat.players.length > 1 ? G.combat.players : [{ p: G.p }];
      for (const ent of ents) if (ent.p) tickAccessoryCharges(ent.p, dt);
    }
    drainEvents();
    // HP/MP da party são entidades vivas; atualiza o painel em tempo real
    // mesmo quando outro membro está selecionado. Usamos a versão leve
    // (updatePartyPanelLiveBars) que só atualiza as barras via estilo,
    // evitando reconstruir innerHTML a cada 120ms (causava lag em combate).
    if (G.combat.players && G.combat.players.length > 1) {
      G._partyHudAt = (G._partyHudAt || 0) + dt;
      if (G._partyHudAt >= 120) {
        G._partyHudAt = 0;
        if (typeof updatePartyPanelLiveBars === "function") updatePartyPanelLiveBars();
        else if (typeof renderPartyPanel === "function") renderPartyPanel(G.p);
      }
    }
    }
    // Autoseller da Loot Pouch: automático por TEMPO — 5 min VIP, 15 min
    // FREE. Online a venda passa pela API (instância ou cidade — sem isso a
    // pouch "voltava" cheia e o ouro não persistia). Offline vende local +
    // save. Durante combate online a autoridade vende no tick.
    if (G.p && G.p.config && G.p.config.pouchAutoSell &&
        !(typeof onlineAuthorityCombat === "function" && onlineAuthorityCombat())) {
      const onlineAccount = typeof accountApiConfigured === "function" && accountApiConfigured() &&
        typeof sessionToken === "function" && sessionToken() && G.p.id;
      if (typeof sellAllPouchAndPersist === "function" || typeof sellAllPouch === "function") {
        G._pouchTick = (G._pouchTick || 0) + dt;
        if (G._pouchTick >= 2000) {
          G._pouchTick = 0;
          const itens = pouchFillPct(G.p);
          const hasSellable = itens > 0 && Object.keys(G.p.lootPouch || {}).some((s) =>
            typeof canSellLootPouchItem !== "function" || canSellLootPouchItem(G.p, s));
          if (hasSellable &&
              (typeof pouchAutoSellReady !== "function" || pouchAutoSellReady(G.p, Date.now()))) {
            G.p._pouchAutoSellAt = Date.now();
            if (onlineAccount && typeof sellAllPouchAndPersist === "function") {
              sellAllPouchAndPersist(G.p).then((r) => {
                if (r && r.ok && (Number(r.gold) || 0) > 0 && typeof addLog === "function")
                  addLog("sell", `Autoseller: Loot Pouch com <b>${itens} itens</b> — vendeu tudo por <b>${fmtFull(r.gold)} gp</b>.`);
              });
            } else if (typeof sellAllPouch === "function") {
              const r = sellAllPouch(G.p);
              if (r.kinds) {
                if (typeof save === "function") save();
                addLog("sell", `Autoseller: Loot Pouch com <b>${itens} itens</b> — vendeu tudo por <b>${fmtFull(r.gold)} gp</b>.`);
                if (typeof renderLootPouch === "function") renderLootPouch(G.p);
              }
            }
          }
        }
      }
    }
    // Level up detection (online + local)
    if (G.p.level > before) {
      addLog("level", `Subiu para o nível <b>${G.p.level}</b>!`);
      toast(`Nível <b>${G.p.level}</b>!`, "level");
      G.renderer.addFloater(0.13, 0.42, "LEVEL UP!", "#ffe680", true);
    }
    if (JSON.stringify(G.p.skills) + G.p.ml !== beforeSkills) {
      renderSkills(G.p);
    }

    // auto equip a cada 15s (online + local) — reposição de supplies
    G.sellTimer += dt;
    if (G.sellTimer > 15000) {
      G.sellTimer = 0;
      const spent = autoRestock(G.p);
      if (spent > 0) {
        addLog("sell", `Repôs supplies por <span class="gold-txt">${fmtFull(spent)} gp</span>`);
        renderSupplies(G.p);
      }
      renderInventory(G.p);
      renderLootPouch(G.p);
    }
  }

  if (!G.paused && G.training) {
    const beforeSkills = JSON.stringify(G.p.skills) + G.p.ml;
    regenInCity(G.p, dt);
    const tr = G.training;
    // Treino: 1s de stamina por segundo treinando (1:1) — o checkpoint do
    // servidor é a autoridade; isto só adianta a barra visualmente.
    // Stamina é DA CONTA: materializa o pool compartilhado e espelha em
    // TODOS os membros do treino — não pode haver stamina diferente entre
    // personagens da mesma conta.
    if (!(typeof accountStaminaSync === "function" && accountStaminaSync(G.p, 1))) {
      G.p.stamina = Math.min(FULL_STAMINA_SECONDS, Math.max(0, Number(G.p.stamina) || 0) + dt / 1000);
      G.p.staminaAt = Date.now();
    }
    if (Array.isArray(G.training.members) && typeof accountStaminaSync === "function")
      for (const ent of G.training.members)
        if (ent && ent.p && ent.p !== G.p) accountStaminaSync(ent.p, 0);
    if (tr.members) trainingPartyTick(tr, dt, Date.now());
    else {
      academyTrainingTick(tr, G.p, dt, Date.now());
      if (tr.uiDirty) { tr.uiDirty = false; if (typeof renderTrainingPanel === "function") renderTrainingPanel(); }
    }
    drainAcademyEvents();
    if (JSON.stringify(G.p.skills) + G.p.ml !== beforeSkills) {
      renderSkills(G.p);
      renderStats(G.p);
    }
  }

  G.renderer.resize();
  if (G.training) {
    G.renderer.drawAcademy(G.training, G.p, dt);
  } else if (G.guildHall) {
    G.inCity = false;
  } else if (!G.combat) {
    // Durante o fetch OTBM ainda não há G.combat, mas a entrada já é válida.
    // Não reverta G.inCity nesse intervalo ou a finalização parecerá corrompida.
    if(!G.huntEntryPendingToken)G.inCity = true;
    // Ocioso no templo/cidade: 0,5s de stamina por segundo (2min → +1min).
    if (!(typeof accountStaminaSync === "function" && accountStaminaSync(G.p, 0.5))) {
      G.p.stamina = Math.min(FULL_STAMINA_SECONDS, Math.max(0, Number(G.p.stamina) || 0) + dt / 2000);
      G.p.staminaAt = Date.now();
    }
    regenInCity(G.p, dt);
    // Templo é zona protegida: itens NÃO perdem cargas (soft boots/time
    // rings congelam) e imbuements/prey não decaem fora de combate.
    tickManaTrain(G.p, dt);
    // caminhada: ao chegar num NPC, abre o dialogo dele
    const reached = G.walker.update(dt);
    if (reached) openNpc(reached);
    G.renderer.drawCityMap(G.p, dt, G.walker, G.hoverNpc);
  } else {
    G.renderer.draw(G.combat, G.p, dt);
  }

  // atualiza HUD a cada ~150ms
  G.hudAcc = (G.hudAcc || 0) + dt;
  if (G.hudAcc > 150) {
    G.hudAcc = 0;
    renderStats(G.p);
    renderTopbar(G.p);
    if (typeof renderStatusBar === "function") renderStatusBar(G.p);
    if (typeof refreshEquipChargeOverlays === "function") refreshEquipChargeOverlays(G.p);
    if (typeof renderPlayerStates === "function") renderPlayerStates(G.p);
    // selo da postura ativa no canto superior esquerdo da cena
    if (typeof renderStanceBadge === "function") renderStanceBadge(G.p);
  }
  // Analytics laterais acompanham a sessão sem redesenhar o DOM a cada frame.
  G.analyserAcc = (G.analyserAcc || 0) + dt;
  if (G.analyserAcc >= 500) {
    G.analyserAcc = 0;
    if (typeof renderOtcAnalyser === "function") renderOtcAnalyser();
  }

  // autosave a cada 20s
  G.saveTimer += dt;
  if (G.saveTimer > 20000) {
    G.saveTimer = 0;
    if (G.training && G.training.members && typeof saveCharacterToRoster === "function")
      for (const member of G.training.members) if (member.p && !member.p.remoteTraining) saveCharacterToRoster(member.p);
    save();
  }
  // Prey: o timer de 2h decrementa enquanto o personagem está caçando;
  // no templo/treiners (sem combate) o relógio congela.
  if (G.combat && typeof preyTick === "function") {
    preyTick(G.p, dt);
  } else if (G.p && typeof preyTick === "function") {
    preyTick(G.p, dt, { paused: true });
  }
}

/* ------------------------------------------------------------ render */
function renderAll() {
  const p = G.p;
  if (!p) return;
  renderStats(p);
  renderSkills(p);
  renderEquip(p);
  if (typeof renderStatusBar === "function") renderStatusBar(p);
  renderHunts(p);
  renderInventory(p);
  renderLootPouch(p);
  if (typeof renderSupplyStash === "function") renderSupplyStash(p);
  renderSupplies(p);
  renderHelper(p);
  renderMission();
  if (typeof renderTrainingPanel === "function") renderTrainingPanel();
  renderNpcQuick();
  renderBosses(p);
  renderTopbar(p);
  if (typeof renderCoinBalance === "function") renderCoinBalance();
  if (typeof renderOtcAnalyser === "function") renderOtcAnalyser();
  if (typeof renderStanceBadge === "function") renderStanceBadge(p);
  if (typeof renderPreyButton === "function") renderPreyButton(p);
  if (typeof renderRewardButton === "function") renderRewardButton(p);
  if (typeof renderQuestsButton === "function") renderQuestsButton(p);
  // painel de party estilo OTC (canto superior direito da tela do jogo)
  if (typeof renderPartyPanel === "function") renderPartyPanel(p);
  // OTClient HUD: combat modes, player states (o hud-panel com HP/MP/Lv foi
  // removido — level e mana já têm as barras fixas do painel do personagem)
  if (typeof renderPlayerStates === "function") renderPlayerStates(p);
}

/* ------------------------------------------------------------ boot */
/* Ao abrir o jogo, a sessão de combate nunca é retomada: todos os personagens
 * locais retornam ao templo de Thais com HP/MP completos. */
function resetRosterToTemple() {
  if (typeof partyOnlineMode === "function" && partyOnlineMode()) return;
  const roster = readRoster();
  for (const id of Object.keys(roster)) {
    const raw = roster[id] && roster[id].p;
    if (!raw) continue;
    const char = normalizePlayer(raw);
    const mx = maxStats(char);
    char.hp = mx.hp; char.mp = mx.mp;
    char.hunt = null; char.instanceMode = null;
    roster[id] = { v: 1, p: char };
  }
  writeRoster(roster);
}
async function loadOnlineInstanceAtBoot(token){
  let result={ok:false};
  // Reiniciar o processo HTTP derruba GET/SSE por alguns instantes. Não
  // conclua "sem instância" na primeira falha de transporte: isso limpava o
  // checkpoint local e mandava toda a party ao templo durante manutenção.
  for(let attempt=0;attempt<12;attempt++){
    result=await accountLoadInstance(token);
    if(result&&result.ok)return result;
    await new Promise((resolve)=>setTimeout(resolve,500));
  }
  return result;
}
function startGame(p) {
  // O templo OTBM precisa estar convertido antes de criar o CityWalker para
  // que o player nasça exatamente em (1020,1021,7).
  const templeReady = typeof loadOfficialTempleMap === "function"
    ? loadOfficialTempleMap() : Promise.resolve();
  // Todos os módulos JS já foram carregados pelo index; aqui aguardamos o
  // mapa e os assets essenciais para entrar sem sprites piscando vazios.
  if (typeof showGameLoading === "function" && typeof preloadGameAssets === "function") {
    if (typeof beginMapLoading === "function") beginMapLoading("Carregando o Templo Oficial de Thais...");
    else showGameLoading(true, "Carregando o Templo Oficial de Thais...", 0);
    return templeReady
      .then(() => preloadGameAssets(p, "Preparando templo"))
      .then(() => startGameReady(p))
      .then(() => {
        if (typeof finishMapLoading === "function") finishMapLoading();
        else showGameLoading(false);
      })
      .catch((error) => {
        G.runtimeStarting=false;showGameLoading(false);
        console.error(error);
        toast("Não foi possível carregar o templo oficial.", "bad");
      });
  }
  return templeReady.then(() => startGameReady(p));
}

async function startGameReady(p) {
  if(G.runtimeStarting||G.runtimeStarted)return;G.runtimeStarting=true;
  p = normalizePlayer(p);
  G.p = p;
  G.renderer = new Renderer($("#scene"));
  G.renderer.resize();
  G.walker = new CityWalker();

  if (typeof ensureTraining === "function") ensureTraining(p);

  $("#login").style.display = "none";
  $("#app").classList.add("ready");
  // modulelib lifecycle + background hide
  window.dispatchEvent(new Event("bg-game-start"));
  if (typeof moduleLifecycleStart === "function") moduleLifecycleStart();
  if (typeof accountApiConfigured === "function" && accountApiConfigured() &&
      typeof showGlobalChat === "function") showGlobalChat();

  let localInstance=readInstanceSession();
  if(localInstance&&p.id&&(localInstance.members||[]).length&&
     !instanceIncludesCharacter(localInstance,p.id)){
    clearInstanceSession("wrong-character",true);localInstance=null;
  }
  let instanceSession=localInstance;
  if(typeof accountApiConfigured==="function"&&accountApiConfigured()&&
     typeof accountLoadInstance==="function"){
    const remote=await loadOnlineInstanceAtBoot(sessionToken());
    if(remote.ok&&remote.instance){
      const belongs=instanceIncludesCharacter(remote.instance,p.id);
      if(belongs){
        instanceSession=remote.instance;G.foreignInstance=null;
        try{localStorage.setItem(INSTANCE_SESSION_KEY,JSON.stringify(instanceSession));}catch(e){}
      }else{
        // A conta pode ter outro char solo caçando. Não renderize/controle a
        // instância dele; somente membros persistidos da mesma party entram.
        instanceSession=null;clearInstanceSession("different-character",true);
        G.foreignInstance={id:remote.meta&&remote.meta.id,kind:remote.instance.kind,
          activeCharacterId:remote.instance.activeCharacterId,
          memberNames:(remote.instance.members||[]).map((m)=>m.p&&m.p.name||m.id)};
      }
    }else if(remote.ok&&remote.lastStatus==="ended"){
      clearInstanceSession("remote-ended",true);instanceSession=null;
    }else if(remote.ok&&localInstance&&typeof accountSaveInstance==="function"){
      // Migração única do snapshot local legado para a fonte autoritativa.
      if(typeof accountBeginInstance==="function")accountBeginInstance();
      const migrated=await accountSaveInstance(sessionToken(),localInstance);
      instanceSession=migrated?localInstance:null;
    }else if(remote.ok){
      clearInstanceSession("remote-empty",true);instanceSession=null;
    }else{
      // Depois das tentativas, mantenha apenas o espelho já existente em vez
      // de teleportar para o templo. Ele não simula dano online sem resposta;
      // SSE/fallback reconciliará o snapshot assim que a API voltar.
      instanceSession=localInstance||null;
      if(instanceSession)G.instanceReconnectPending=true;
    }
  }
  // Migra saves antigos que guardavam apenas p.hunt/lastSeen (somente offline).
  if(!(typeof accountApiConfigured==="function"&&accountApiConfigured())&&
     !instanceSession&&p.hunt&&GAMEDATA.hunts[p.hunt])instanceSession={
    v:1,savedAt:p.lastSeen||Date.now(),startedAt:p.lastSeen||Date.now(),kind:"hunt",huntId:p.hunt,
    instanceMode:p.instanceMode||"non-pvp",activeCharacterId:p.id,
    members:[{id:p.id,p}],
  };
  if(typeof accountApiConfigured==="function"&&accountApiConfigured()&&!instanceSession){
    p.hunt=null;p.instanceMode=null;
  }
  // FIX: ao trocar de personagem na PT (online), o reload carrega o novo
  // personagem mas a sessão ainda tem activeCharacterId do personagem
  // anterior. Isso fazia resumeIdleInstance sobrescrever G.p de volta para
  // o personagem antigo. Atualiza para o personagem atual antes de retomar.
  if(instanceSession && p.id && instanceIncludesCharacter(instanceSession, p.id)){
    instanceSession = Object.assign({}, instanceSession, { activeCharacterId: String(p.id) });
    try { localStorage.setItem(INSTANCE_SESSION_KEY, JSON.stringify(instanceSession)); } catch(e){}
  }
  const off=instanceSession?null:computeOffline(p);
  p.lastSeen=Date.now();

  const startRuntime=(resumeResult)=>{
    // Duplo clique/reconnect concorrente não pode criar dois rAF loops,
    // timers e listeners sobre a mesma instância.
    if(G.runtimeStarted)return;G.runtimeStarting=false;G.runtimeStarted=true;
    if(!instanceSession)G.inCity=true;
    renderAll();bindControls();bindServerStatusControls();
    if(G.instanceReconnectPending)setServerConnectionStatus(false,{silent:true});
    addLog("info",`Bem-vindo, <b>${G.p.name}</b>!`);
    if(G.foreignInstance){
      const names=(G.foreignInstance.memberNames||[]).join(", ")||"outro personagem";
      addLog("info",`A instância ativa pertence a <b>${names}</b>; ${G.p.name} permaneceu no templo.`);
      toast(`Instância ativa de <b>${names}</b> não foi aberta neste personagem.`,"bad");
    }
    if(resumeResult&&resumeResult.resumed){
      addLog("info",`Instância retomada após <b>${fmtTime(Math.floor(resumeResult.elapsed/1000))}</b> em segundo plano.`);
      if(resumeResult.away&&typeof showAwayModal==="function")
        showAwayModal(resumeResult.away,resumeResult.elapsed);
    }
    if(off)showOfflineModal(off);
    // Party toda nível 20+: popup único da promotion (King Tibianus).
    // Delayado para não disputar com o offline gains/daily reward — o
    // próprio check re-tenta se houver modal aberto.
    setTimeout(()=>{if(typeof promotionHintCheck==="function")promotionHintCheck();},4000);
    // Server save diário: se houver bônus de exercise weapon pendente,
    // abre o modal de coleta (depois de eventuais modais de boot).
    if(typeof dailyRewardCheck==="function")dailyRewardCheck(p);
    if(typeof dailyRewardEnsureTimer==="function")dailyRewardEnsureTimer(p);
    G.last=performance.now();G.bgLast=Date.now();G.bgAcc=0;
    requestAnimationFrame(loop);
    window.addEventListener("beforeunload",save);
    window.addEventListener("pagehide",save);
    // O loop visível e startBackgroundTick já salvam a cada 20s. Um segundo
    // setInterval duplicava JSON/localStorage e causava long-task warnings.
    startBackgroundTick();
    if(typeof partyStartPolling==="function")partyStartPolling();
    if(typeof partyReportZone==="function"&&typeof partyCurrentZone==="function")
      setTimeout(()=>partyReportZone(partyCurrentZone()),1500);
  };

  if(!instanceSession){
    const mx=typeof maxStats==="function"?maxStats(p):null;
    if(mx){p.hp=mx.hp;p.mp=mx.mp;}
  }
  if(instanceSession)resumeIdleInstance(instanceSession).then(startRuntime);
  else if (p.trainingActive && typeof startTrainingArea === "function") {
    // personagem estava treinando: reentra direto na area de treino
    startTrainingArea();
    startRuntime(null);
  } else {
    startRuntime(null);
    // Instância quebrada no ciclo anterior → volta direto pro mapa.
    setTimeout(()=>{if(typeof reenterBrokenInstance==="function")reenterBrokenInstance();},0);
  }
}

function bindControls() {
  const p = G.p;
  const btnHunts = $("#btn-hunts");
  if (btnHunts) btnHunts.addEventListener("click", () => {
    if (typeof openHuntsModal === "function") openHuntsModal();
  });
  const btnBosses = $("#btn-bosses");
  if (btnBosses) btnBosses.addEventListener("click", () => openBossesCatalogModal());
  const btnCidade = $("#btn-cidade");
  if (btnCidade) btnCidade.addEventListener("click", () => {
    if (typeof openCidadeModal === "function") openCidadeModal();
  });
  const btnRanking = $("#btn-ranking");
  if (btnRanking) btnRanking.addEventListener("click", () => {
    if (typeof openRankingModal === "function") openRankingModal();
  });
  const btnNpcs = $("#btn-npcs");
  if (btnNpcs) btnNpcs.addEventListener("click", () => {
    if (typeof openNpcsModal === "function") openNpcsModal();
  });
  $("#btn-cyclo").addEventListener("click", () => openCyclopedia());
  const btnGuild = $("#btn-guild");
  if (btnGuild) btnGuild.addEventListener("click", () => {
    if (typeof openGuildModal === "function") openGuildModal("list");
  });
  const btnStore = $("#btn-store");
  if (btnStore) btnStore.addEventListener("click", () => {
    if (typeof openStoreModal === "function") openStoreModal();
  });
  const btnPartners = $("#btn-partners");
  if (btnPartners) btnPartners.addEventListener("click", () => {
    if (typeof openPartnersModal === "function") openPartnersModal();
  });
  const tcBar = $("#tibia-coins");
  if (tcBar && typeof openStoreModal === "function") {
    tcBar.style.cursor = "pointer";
    tcBar.addEventListener("click", () => openStoreModal("coins"));
  }
  if (typeof bootStoreFromQuery === "function") bootStoreFromQuery();
  /* Market / Reward / Forge / Depot / Imbuements: só via modal CIDADE (e Cyclopedia). */
  /* Wheel attach é responsabilidade de wheel-modal.js (evita listener duplicado) */
  const btnCharms = $("#btn-charms");
  if (btnCharms) btnCharms.addEventListener("click", () => {
    if (typeof openCyclopedia === "function") openCyclopedia("charms");
  });
  // painel de testes: so liga o botao se admin.js estiver carregado, para o
  // jogo continuar de pe se o arquivo for removido numa build de producao
  if (typeof bindPreyButton === "function") bindPreyButton();
  if (typeof bindLoyaltyButton === "function") bindLoyaltyButton();
  if (typeof bindTrainingButton === "function") bindTrainingButton();
  if (typeof bindGuildHallButton === "function") bindGuildHallButton();
  // Reward Chest: botão da topbar (badge = bosses com drops pendentes).
  if (typeof bindRewardButton === "function") bindRewardButton();
  const btnAdmin = $("#btn-admin");
  if (btnAdmin) {
    const account = sessionAccount();
    const onlineMode = typeof accountApiConfigured === "function" && accountApiConfigured();
    // Painel Admin só para contas com role=admin (em TEST_SERVER, só a conta
    // "1" tem esse role — as demais contas de teste ficam sem o painel).
    // Offline (sem API) não existe conta: painel continua livre para debug.
    const adminAllowed = !onlineMode || !!(account && account.role === "admin");
    if (typeof openAdmin === "function" && adminAllowed) {
      btnAdmin.addEventListener("click", () => openAdmin());
    } else {
      btnAdmin.style.display = "none";
    }
  }
  $("#btn-city").addEventListener("click", () => {
    if (G.inCity && !G.combat && !G.training) { toast("Você já está no templo"); return; }
    goToCity();
  });

  // interacao com NPCs no canvas da cidade
  const cv = $("#scene");
  const canvasPos = (e) => {
    const r = cv.getBoundingClientRect();
    return { mx: (e.clientX - r.left) * (cv.width / r.width),
             my: (e.clientY - r.top) * (cv.height / r.height) };
  };
  cv.addEventListener("mousemove", (e) => {
    if (!G.inCity || G.combat) {
      if (G.hoverNpc) { G.hoverNpc = null; cv.style.cursor = "default"; }
      return;
    }
    const { mx, my } = canvasPos(e);
    const id = G.renderer.npcAt(mx, my);
    G.hoverNpc = id;
    cv.style.cursor = id ? "pointer" : "default";
  });
  cv.addEventListener("mouseleave", () => { G.hoverNpc = null; });
  // Botão direito na área do jogo: NUNCA abre o menu nativo do navegador
  // (atrapalha a luta). Os menus internos (item/pouch/stash) previnem e
  // param a propagação nos próprios elementos; aqui só bloqueia o default.
  cv.addEventListener("contextmenu", (e) => e.preventDefault());
  /* Drag-to-push (batalha PvP): pointerdown registra o char sob a célula;
   * pointerup num SQM adjacente empurra. O click do mouseup é suprimido
   * quando o gesto virou drag (não designa alvo nem anda). */
  let _pvpSuppressClick = false;
  cv.addEventListener("pointerdown", (e) => {
    if (!G.combat || !G.combat.pvpBattle || typeof pvpDragStart !== "function") return;
    const { mx, my } = canvasPos(e);
    const cell = typeof canvasToCombatCell === "function" ? canvasToCombatCell(mx, my, cv.width, cv.height, G.combat) : null;
    if (cell) pvpDragStart(cell);
  });
  cv.addEventListener("pointerup", (e) => {
    if (!G.combat || !G.combat.pvpBattle || typeof pvpDragEnd !== "function") return;
    const { mx, my } = canvasPos(e);
    const cell = typeof canvasToCombatCell === "function" ? canvasToCombatCell(mx, my, cv.width, cv.height, G.combat) : null;
    if (pvpDragEnd(cell)) _pvpSuppressClick = true;
  });
  cv.addEventListener("click", (e) => {
    if (_pvpSuppressClick) { _pvpSuppressClick = false; return; }
    if (G.combat) {
      const { mx, my } = canvasPos(e);
      const cell = typeof canvasToCombatCell === "function" ? canvasToCombatCell(mx, my, cv.width, cv.height, G.combat) : null;
      // Batalha PvP: clique num inimigo define o alvo do time inteiro.
      if (G.combat.pvpBattle && cell && typeof pvpHandleCombatClick === "function" && pvpHandleCombatClick(cell)) return;
      // TARGET CALL global: clique num monstro (hunt/boss/quest) designa
      // o alvo da instância — box vermelha + foco de toda a party.
      if (cell && !G.combat.pvpBattle && typeof huntTargetClick === "function" && huntTargetClick(G.combat, cell)) return;
      if (typeof playerAutoWalkOn === "function" && playerAutoWalkOn(G.p) && G.combat.questId !== "annihilator") return;
      if (cell && G.combat.player) {
        // Clique-walk manual cancela um push pendente (novo destino escolhido).
        if (G.combat._pvpPush) G.combat._pvpPush = null;
        G.combat.player.walkGoal = cell;
      }
      return;
    }
    if (!G.inCity) return;
    const { mx, my } = canvasPos(e);
    const id = G.renderer.npcAt(mx, my);
    if (id) {
      // caminha ate o NPC; se ja estiver do lado, abre na hora
      if (G.walker.goToNpc(id)) openNpc(id);
    } else {
      const w = G.renderer.screenToWorld(mx, my);
      G.walker.goToPixel(w.x, w.y, null);
    }
  });

  // ---- movimento por teclado (WASD e setas)
  const KEYMAP = {
    ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right",
    w: "up", s: "down", a: "left", d: "right",
    W: "up", S: "down", A: "left", D: "right",
  };
  G.walkKeys = G.walkKeys || {};
  document.addEventListener("keydown", (e) => {
    if (e.target.tagName === "INPUT" || e.target.tagName === "SELECT" ||
        e.target.tagName === "TEXTAREA" || e.target.isContentEditable) return;
    const k = KEYMAP[e.key];
    if (!k) return;
    // Labirinto Malice QTE: WASD/setas são do minigame (handler em capture).
    if (G.combat && G.combat.malice && G.combat.malice.qtePhase === "active") return;
    // Dança da Scarlett: durante o QTE as direções respondem à sequência —
    // o char fica parado (o handler em capture cuida do input da dança).
    if (G.combat && G.combat.scarlett && G.combat.scarlett.phase === "qte") return;
    if (G.combat) {
      if (typeof playerAutoWalkOn === "function" && playerAutoWalkOn(G.p)) return;
      G.walkKeys[k] = true;
      e.preventDefault();
      return;
    }
    if (!G.inCity) return;
    G.walker.keys[k] = true;
    e.preventDefault();
  });
  document.addEventListener("keyup", (e) => {
    const k = KEYMAP[e.key];
    if (k) {
      G.walker.keys[k] = false;
      if (G.walkKeys) G.walkKeys[k] = false;
    }
  });
  window.addEventListener("blur", () => { G.walker.keys = {}; G.walkKeys = {}; });

  // Botão direito em QUALQUER lugar da tela do jogo não pode abrir o menu
  // nativo do navegador. Os menus internos (item/pouch/stash) já chamam
  // preventDefault + stopPropagation; este listener cobre o resto (canvas,
  // HUD, painéis). Campos de texto continuam com o menu nativo (copiar/colar).
  document.addEventListener("contextmenu", (e) => {
    if (e.defaultPrevented) return;
    const t = e.target;
    if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
    e.preventDefault();
  });

  // ESC fecha o modal aberto (e o context menu), como no client do Tibia.
  // O handler roda mesmo com foco em input, para o jogador nunca ficar
  // preso numa janela sem botao de fechar.
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    const modal = $("#modal");
    if (modal && modal.classList.contains("show")) {
      modal.classList.remove("show", "wide");
      const modalBody = $("#modal-body");
      if (modalBody) {
        modalBody.classList.remove(
          "hunts-modal-shell", "bosses-modal-shell",
          "npcs-modal-shell", "cidade-modal-shell", "ranking-modal-shell",
          "lootcfg-modal-shell"
        );
      }
      if (typeof closeModal === "function") closeModal();
    }
    if (typeof hideContextMenu === "function") hideContextMenu();
    if (typeof hideTip === "function") hideTip();
  });

  initPanelCollapse();
  const btnAutoWalk = $("#btn-auto-walk");
  if (btnAutoWalk) btnAutoWalk.addEventListener("click", (e) => {
    e.stopPropagation();
    if (!G.p) return;
    const on = typeof togglePlayerAutoWalk === "function"
      ? togglePlayerAutoWalk(G.p)
      : (G.p.config.autoWalk = !(G.p.config && G.p.config.autoWalk !== false));
    if (typeof save === "function") save();
    if (typeof renderPartyPanel === "function") renderPartyPanel(G.p);
    toast(on ? "AUTO ligado" : "AUTO desligado — clique no chão ou WASD (1 SQM)");
  });
  $("#btn-lootpouch-config").addEventListener("click", openLootPouchConfigModal);
  $("#btn-pouch-sell-all").addEventListener("click", () => {
    // SELL ALL só na Área de Treino ou no Templo/cidade — em hunt é bloqueado.
    if (!(G.training || G.inCity)) {
      toast("Sell All só funciona na Área de Treino ou no Templo.", "bad");
      return;
    }
    const run = typeof sellAllPouchAndPersist === "function"
      ? sellAllPouchAndPersist(p)
      : Promise.resolve((() => {
          const r = sellAllPouch(p);
          if (r.kinds && typeof save === "function") save();
          return Object.assign({ ok: true }, r);
        })());
    Promise.resolve(run).then((r) => {
      if (!r || !r.ok) return;
      if (!r.kinds && !(r.gold > 0)) { toast("Nada para vender na Loot Pouch."); return; }
      toast(`Loot Pouch vendida por <b>${fmtFull(r.gold)} gp</b>`);
      if (typeof renderAll === "function") renderAll();
    });
  });
  $("#btn-switch").addEventListener("click", openCharacterModal);
  const btnProf = $("#btn-prof");
  if (btnProf) btnProf.addEventListener("click", () => {
    if (typeof openCharDetails === "function") openCharDetails("proficiencia");
  });
  $("#btn-reset").addEventListener("click", () => {
    if (confirm("Apagar o personagem e recomeçar? Isso não pode ser desfeito."))
      wipeSave();
  });
  $("#heal-at").addEventListener("input", (e) => {
    p.config.healAt = parseInt(e.target.value, 10);
    p.config.healSpellAt = p.config.healAt;
    p.config.healItemAt = p.config.healAt;
    $("#heal-at-val").textContent = p.config.healAt + "%";
    renderHelper(p);
  });
  $("#cfg-runes").addEventListener("change", (e) => {
    p.config.useRunes = e.target.checked;
  });
  $("#cfg-spell").addEventListener("change", (e) => {
    p.config.spellAttack = e.target.checked;
  });
  $("#bar-mode").addEventListener("change", (e) => {
    p.config.barMode = e.target.value;
  });
  $("#loot-filter").addEventListener("change", (e) => {
    p.config.lootFilter = e.target.value;
  });

  // tabs da coluna direita
  $$(".tab").forEach((t) => {
    t.addEventListener("click", () => {
      const group = t.dataset.group;
      $$(`.tab[data-group="${group}"]`).forEach((x) => x.classList.remove("active"));
      t.classList.add("active");
      $$(`[data-panel-group="${group}"]`).forEach((x) => {
        x.style.display = x.dataset.panel === t.dataset.panel ? "" : "none";
      });
    });
  });

  // sincroniza controles com o estado
  $("#heal-at").value = p.config.healAt;
  $("#heal-at-val").textContent = p.config.healAt + "%";
  $("#cfg-runes").checked = p.config.useRunes;
  $("#cfg-spell").checked = p.config.spellAttack;
  $("#bar-mode").value = p.config.barMode || "bars";
  $("#loot-filter").value = p.config.lootFilter;
}

/* ------------------------------------------------------------ personagens */
/* Kit inicial: o mesmo que o Canary entrega em Dawnport ao escolher a
 * vocacao (dawnport_vocation_trial.lua). Antes todo mundo comecava com
 * club + wooden shield, o que nao existe no servidor e ignorava que cada
 * vocacao ganha uma arma propria:
 *
 *   sorcerer  The Scorcher + spellbook of the novice
 *   druid     The Chiller  + spellbook of the novice
 *   paladin   bow + quiver + 100 simple arrows
 *   knight    dagger + wooden shield
 *   monk      simple jo staff
 *
 * Todos recebem leather helmet, coat, leather legs e leather boots, mais as
 * potions e runas da vocacao. giveStartingItems (js/supplies.js) le esses
 * dados; aqui ficam so os ajustes que o motor do jogo precisa. */
function giveStarterKit(p, options) {
  options = options || {};
  if (typeof giveStartingItems === "function") {
    giveStartingItems(p);
  } else {
    // fallback se supplydata.js nao carregou
    addItem(p, "club", 1);
    addItem(p, "wooden-shield", 1);
  }
  p.gold = Math.max(0, p.gold || 0);
  // Kit inicial: giveStartingItems já veste os slots Dawnport. Sem auto-equip
  // de "melhor item da bag" — o jogador troca o resto na aba Equipamento.
  if (p.voc === "paladin") {
    // o quiver de Dawnport ocupa o slot proprio; sem ele o paladino nao
    // consegue atirar, entao garantimos que esteja equipado
    if (!equippedQuiver(p) && GAMEDATA.items["quiver"]) {
      if (p.bag && p.bag["quiver"]) removeItem(p, "quiver", 1);
      // o quiver vai para a mao secundaria, devolvendo o escudo se houver
      if (p.equip.shield) addItem(p, p.equip.shield.item, 1);
      p.equip.shield = { item: "quiver", count: 1 };
    }
    if (!p.equip.weapon && GAMEDATA.items["bow"]) {
      p.equip.weapon = { item: "bow", count: 1 };
    }
    // simple arrow ativa por padrao: e a municao que vem no kit
    if (!p.equip.ammo) setActiveAmmo(p, "simple-arrow");
  }
  if (typeof ensureTraining === "function") ensureTraining(p);
  return p;
}

function createCharacter(name, voc, sex) {
  const p = newPlayer(name, voc, sex);
  giveStarterKit(p);
  normalizePlayer(p);
  saveCharacterToRoster(p);
  return p;
}

/* Desenha o retrato de cada personagem na lista, com o outfit atual dele.
   Os sprites podem ainda estar carregando, então tenta de novo por alguns frames.
   Após 16 tentativas aceita o corpo sem montaria para não deixar o slot vazio. */
function paintCharPortraits(chars, tries) {
  tries = tries === undefined ? 24 : tries;
  const allowUnmounted = tries <= 8;
  let missing = false;
  for (const c of chars) {
    const box = document.querySelector(`[data-portrait="${c.id}"]`);
    if (!box || box.dataset.done) continue;
    const url = OutfitRenderer.preview(c, "s", allowUnmounted);
    if (url) {
      box.innerHTML = `<img src="${url}" alt="">`;
      box.dataset.done = "1";
    } else {
      missing = true;
    }
  }
  if (missing && tries > 0)
    setTimeout(() => paintCharPortraits(chars, tries - 1), 90);
}

/* -------------------------------------------------- change outfit */
/* O editor de outfit e a troca de personagem vivem na janela "Detalhes do
 * personagem" (char-details.js): mesma moldura, abas e o mesmo catálogo da
 * Cyclopedia. Estas funções só delegam — callers antigos continuam valendo. */
function openOutfitModal() {
  if (typeof openCharDetails === "function") { openCharDetails("outfit"); return; }
}

function openCharacterModal() {
  if (typeof openCharDetails === "function") { openCharDetails("personagem"); return; }
  // fallback sem o módulo carregado: comportamento antigo (picker online)
  if (typeof accountApiConfigured === "function" && accountApiConfigured() &&
      typeof sessionToken === "function" && sessionToken() &&
      typeof window.openAccountCharacterPicker === "function") {
    window.openAccountCharacterPicker();
  }
}

/* ------------------------------------------------------------ login */
/* Login ONLINE (conta + MySQL): abas Entrar/Criar conta, picker de
 * personagem e criação de personagem na conta. */
function initAccountLogin() {
  let selSex = "male", selVoc = "knight";
  let selAppearance = "knight-m";
  let selColors = (typeof DEFAULT_OUTFIT_COLORS !== "undefined" && DEFAULT_OUTFIT_COLORS.knight
    ? DEFAULT_OUTFIT_COLORS.knight : [95, 116, 116, 95]).slice();
  let selLookPart = 0;
  let accountBootGeneration = 0;
  const acc = sessionAccount();

  function msg(t) {
    const el = $("#acc-msg");
    if (el) el.innerHTML = t || "";
  }
  try{
    if(sessionStorage.getItem("tibia-idle-session-expired")){
      sessionStorage.removeItem("tibia-idle-session-expired");
      msg("Sessão expirada — faça login novamente para retomar sua instância.");
    }
  }catch(e){}
  function closeAccountModal() {
    const modal = $("#modal"), body = $("#modal-body");
    if (modal) modal.classList.remove("show", "wide", "login-modal");
    if (body) body.classList.remove("chard-modal-shell", "gi-picker");
  }
  function openAccountModal(html, wide) {
    const body = $("#modal-body"), modal = $("#modal");
    if (!body || !modal) return false;
    body.classList.remove("chard-modal-shell", "gi-picker");
    body.innerHTML = html;
    modal.classList.add("show");
    modal.classList.toggle("wide", !!wide);
    // Na tela de login (jogo não started), deixa o background aparecer
    // atrás do modal de seleção de personagens.
    const loginVisible = $("#login") && $("#login").style.display !== "none";
    const gameActive = typeof G !== "undefined" && G && G.p &&
      (G.combat || G.inCity || G.training || ($("#app") && $("#app").classList.contains("ready")));
    modal.classList.toggle("login-modal", !!loginVisible && !gameActive);
    return true;
  }
  function vocOutfit(v, s) {
    const map = { knight:"knight", paladin:"hunter", druid:"summoner",
      sorcerer:"mage", monk:"monk" };
    return (map[v] || "citizen") + "-" + (s === "female" ? "f" : "m");
  }
  function resetCreatorLook() {
    selAppearance = vocOutfit(selVoc, selSex);
    selColors = (typeof DEFAULT_OUTFIT_COLORS !== "undefined" &&
      (DEFAULT_OUTFIT_COLORS[selVoc] || DEFAULT_OUTFIT_COLORS.none)
      ? (DEFAULT_OUTFIT_COLORS[selVoc] || DEFAULT_OUTFIT_COLORS.none) : [78, 68, 58, 76]).slice();
    selLookPart = 0;
  }
  function creatorLookPlayer() {
    const p = { voc: selVoc, sex: selSex,
      outfit: { appearance: selAppearance, colors: selColors.slice(), addons: 0, mount: null } };
    if (typeof ensureOutfit === "function") ensureOutfit(p);
    if (typeof ensureWardrobe === "function") ensureWardrobe(p);
    if (typeof setAppearance === "function") setAppearance(p, selAppearance);
    else if (p.outfit) p.outfit.appearance = selAppearance;
    if (p.outfit) p.outfit.colors = selColors.slice();
    if (typeof syncOutfitLook === "function") syncOutfitLook(p);
    return p;
  }
  function starterOutfitIds() {
    const sexo = selSex === "female" ? "f" : "m";
    const bases = (typeof APP_INICIAIS !== "undefined" && APP_INICIAIS.length)
      ? APP_INICIAIS : ["citizen", "hunter", "mage", "knight", "summoner", "monk"];
    const ids = [];
    for (const base of bases) {
      const id = base + "-" + sexo;
      if (typeof APP_OUTFIT === "undefined" || APP_OUTFIT[id]) ids.push(id);
    }
    const vocId = vocOutfit(selVoc, selSex);
    if (ids.indexOf(vocId) === -1) ids.unshift(vocId);
    return ids;
  }
  function paintCreatorLook() {
    const p = creatorLookPlayer();
    const preview = $("#acc-create-preview");
    if (preview && typeof AppearanceRenderer !== "undefined") {
      const cv = AppearanceRenderer.preview(p, "s");
      if (cv) {
        cv.style.width = "72px"; cv.style.height = "72px";
        cv.style.imageRendering = "pixelated";
        preview.innerHTML = ""; preview.appendChild(cv);
      } else {
        preview.innerHTML = `<div class="tiny dim">…</div>`;
        setTimeout(paintCreatorLook, 90);
      }
    }
    $$("#acc-look-parts [data-opart]").forEach((b) =>
      b.classList.toggle("primary", +b.dataset.opart === selLookPart));
    $$("#acc-look-palette [data-ocolor]").forEach((s) =>
      s.classList.toggle("sel", +s.dataset.ocolor === selColors[selLookPart]));
    const grid = $("#acc-starter-outfits");
    if (grid) {
      grid.innerHTML = starterOutfitIds().map((id) => {
        const o = typeof APP_OUTFIT !== "undefined" ? APP_OUTFIT[id] : null;
        const nome = o ? o.nome : id;
        return `<button class="sm ${id === selAppearance ? "primary" : ""}" data-starter-outfit="${id}">${nome}</button>`;
      }).join("");
      $$("#acc-starter-outfits [data-starter-outfit]").forEach((b) =>
        b.addEventListener("click", () => {
          selAppearance = b.dataset.starterOutfit;
          paintCreatorLook();
        }));
    }
  }
  function accountCharacterPreview(c) {
    const preview = {
      id:String(c.id), name:c.name, voc:c.voc || "knight", promoted:!!c.promoted,
      level:Number(c.level) || 1, sex:c.sex || "male",
      outfit:c.outfit ? JSON.parse(JSON.stringify(c.outfit)) : null,
    };
    if (typeof ensureOutfit === "function") ensureOutfit(preview);
    if (typeof syncOutfitLook === "function") syncOutfitLook(preview);
    return preview;
  }
  function paintAccountPortraits(characters, tries) {
    tries = tries === undefined ? 25 : tries;
    const allowUnmounted = tries <= 8;
    let pending = false;
    for (const c of characters) {
      const host = document.querySelector(`[data-account-portrait="${c.id}"]`);
      if (!host || host.dataset.done === "1") continue;
      const preview = accountCharacterPreview(c);
      const cv = typeof AppearanceRenderer !== "undefined"
        ? AppearanceRenderer.preview(preview, "s", allowUnmounted) : null;
      if (cv) {
        cv.style.width = "48px"; cv.style.height = "48px";
        cv.style.imageRendering = "pixelated";
        host.innerHTML = ""; host.appendChild(cv); host.dataset.done = "1";
      } else {
        pending = true;
      }
    }
    if (pending && tries > 0) setTimeout(() => paintAccountPortraits(characters, tries - 1), 90);
  }
  function showLeaseConflict(token,summary,lease){
    const until=lease&&lease.expiresAt?new Date(lease.expiresAt).toLocaleTimeString():"em instantes";
    if(!openAccountModal(`<div class="panel-title">Conta já está ativa</div>
      <div class="panel-body account-flow-body">
        <div class="account-identity-warning">Outra aba ou dispositivo controla esta conta até <b>${until}</b>.
          Para impedir recompensas duplicadas, somente uma instância pode simular por vez.</div>
        <button class="danger full mt8" id="acc-lease-takeover">Assumir controle nesta aba</button>
        <button class="full mt8" id="acc-lease-cancel">Cancelar</button>
        <div class="tiny dim center mt8" id="acc-lease-msg"></div>
      </div>`,true))return;
    $("#acc-lease-cancel").onclick=closeAccountModal;
    $("#acc-lease-takeover").onclick=async()=>{
      const button=$("#acc-lease-takeover"),status=$("#acc-lease-msg");button.disabled=true;
      status.textContent="Transferindo controle...";
      try{
        const result=await accountAcquireLease(token,true);
        if(!result.ok){status.textContent=result.msg||"Falha ao transferir controle.";return;}
        closeAccountModal();await enterCharacter(token,summary,true);
      }finally{button.disabled=false;}
    };
  }
  /* Troca de personagem SEM reload — usada quando o picker é aberto com o
   * jogo rodando (templo, academia, área de treino ou instância que o alvo
   * não integra). Faz o que o boot faria, mantendo a sessão viva:
   *   1. salva o char atual (save() já sobe pro servidor online);
   *   2. desmonta combate/treino locais SEM encerrar a instância no
   *      servidor — a autoridade segue simulando (igual ao reload);
   *   3. carrega o destino e resolve a instância remota como o boot;
   *   4. retoma instância/treino ou fica no templo; refresca a UI. */
  async function switchCharacterInPlace(token, summary) {
    const tok = sessionToken() || token;
    if (typeof save === "function") save();
    const loaded = typeof accountLoadCharacter === "function"
      ? await accountLoadCharacter(tok, summary.id) : { ok: false };
    if (!loaded.ok || !loaded.character) {
      if (typeof toast === "function")
        toast(loaded.msg || "Não foi possível carregar o personagem.", "bad");
      return false;
    }
    const character = loaded.character;
    let raw = character.data || {};
    if (typeof raw === "string") { try { raw = JSON.parse(raw); } catch (e) { raw = {}; } }
    const p = normalizePlayer(Object.assign({}, raw, {
      id: String(character.id), name: character.name || summary.name,
      voc: character.voc || raw.voc || "knight",
      level: Number(character.level) || raw.level || 1,
    }));
    // Desmonta o contexto do char anterior — LOCAL apenas: a instância
    // dele continua simulando no servidor (mesmo efeito do reload antigo).
    // O trainingActive do save do char anterior NÃO é zerado — ele retoma
    // o treino ao ser assumido de novo (igual ao que o reload preservava).
    if (G.training) {
      try {
        if (G.training.checkpointSession && typeof accountTrainingCheckpoint === "function")
          accountTrainingCheckpoint(G.training, true).catch(() => {});
      } catch (e) {}
      G.training = null;
      resetTemplePlayerPosition();
    }
    if (G.combat) {
      if (typeof clearCombatVisualOverlays === "function") clearCombatVisualOverlays(G.combat);
      for (const fn of ["scarlettBossCleanup", "greedBossCleanup", "hatredBossCleanup",
        "spiteBossCleanup", "maliceBossCleanup", "crueltyBossCleanup",
        "megaBossCleanup", "rootkrakenBossCleanup"]) {
        try { const f = window[fn]; if (typeof f === "function") f(G.combat); } catch (e) {}
      }
      G.combat = null;
      resetTemplePlayerPosition();
    }
    ONLINE_AUTH_APPLIED_VERSION = 0; ONLINE_AUTH_APPLIED_INSTANCE = "";
    clearInstanceSession("character-switch", true);
    G.instanceReconnectPending = false;
    G.walkKeys = {};
    G.hoverNpc = null; G.activeNpc = null;
    G.p = p;
    if (loaded.sharedInventory && typeof accountApplySharedInventory === "function")
      accountApplySharedInventory(loaded.sharedInventory);
    if (typeof accountStaminaSync === "function") accountStaminaSync(p, 0);
    try {
      localStorage.setItem(ACTIVE_CHARACTER_KEY, String(p.id));
      sessionStorage.setItem(AUTOLOGIN_KEY, String(p.id));
      sessionStorage.setItem("tibia-idle-char", String(p.id));
      sessionStorage.removeItem("tibia-idle-online-autoload");
    } catch (e) {}
    if (typeof saveCharacterToRoster === "function") saveCharacterToRoster(p);
    // Resolve a instância remota do destino como o boot faz.
    let instanceSession = null;
    const remote = typeof loadOnlineInstanceAtBoot === "function"
      ? await loadOnlineInstanceAtBoot(tok) : { ok: false };
    G.foreignInstance = null;
    if (remote.ok && remote.instance) {
      if (instanceIncludesCharacter(remote.instance, p.id)) {
        instanceSession = remote.instance;
        try { localStorage.setItem(INSTANCE_SESSION_KEY, JSON.stringify(instanceSession)); } catch (e) {}
      } else {
        G.foreignInstance = { id: remote.meta && remote.meta.id, kind: remote.instance.kind,
          activeCharacterId: remote.instance.activeCharacterId,
          memberNames: (remote.instance.members || []).map((m) => m.p && m.p.name || m.id) };
      }
    }
    if (instanceSession)
      instanceSession = Object.assign(instanceSession, { activeCharacterId: String(p.id) });
    if (!instanceSession) { p.hunt = null; p.instanceMode = null; }
    p.lastSeen = Date.now();
    if (instanceSession) {
      const resumeResult = await resumeIdleInstance(instanceSession);
      if (resumeResult && resumeResult.resumed && resumeResult.away &&
          typeof showAwayModal === "function")
        showAwayModal(resumeResult.away, resumeResult.elapsed);
    } else if (p.trainingActive && typeof startTrainingArea === "function") {
      startTrainingArea();
    } else {
      G.inCity = true;
      const mx = typeof maxStats === "function" ? maxStats(p) : null;
      if (mx) { p.hp = mx.hp; p.mp = mx.mp; }
    }
    closeAccountModal();
    if (typeof renderAll === "function") renderAll();
    addLog("info", `Controlando <b>${p.name}</b>.`);
    if (G.foreignInstance) {
      const names = (G.foreignInstance.memberNames || []).join(", ") || "outro personagem";
      addLog("info", `A instância ativa pertence a <b>${names}</b>; ${p.name} permaneceu no templo.`);
    }
    if (typeof toast === "function") toast("Controlando: " + (p.name || ""));
    if (typeof dailyRewardCheck === "function") dailyRewardCheck(G.p);
    if (typeof dailyRewardEnsureTimer === "function") dailyRewardEnsureTimer(G.p);
    if (typeof partyReportZone === "function" && typeof partyCurrentZone === "function")
      setTimeout(() => partyReportZone(partyCurrentZone()), 1500);
    return true;
  }
  async function enterCharacter(token, summary, leaseReady) {
    if (typeof AutoHunt !== "undefined") AutoHunt.cancel();
    const alreadyPlaying = typeof G !== "undefined" && G && G.p;
    if (alreadyPlaying) {
      if (String(G.p.id) === String(summary.id)) { closeAccountModal(); return true; }
      // O picker online também é usado dentro de hunts/bosses. Se o alvo já
      // participa do combate compartilhado, trocar significa apenas transferir
      // o controle para a entidade existente — nunca salvar/recarregar a página.
      const partyEntity=G.combat&&Array.isArray(G.combat.players)&&
        G.combat.players.find((ent)=>String(ent&&(ent.id||(ent.p&&ent.p.id)))===String(summary.id));
      const partyState=G.p._partyOnline||null;
      const partyMember=partyState&&[partyState.leader].concat(partyState.members||[])
        .some((member)=>String(member&&member.id)===String(summary.id));
      if(G.combat&&(partyEntity||partyMember)){
        const switched=typeof partyCombatSwitchOnlineTo==="function"
          ? await partyCombatSwitchOnlineTo(summary.id)
          : typeof partyCombatSwitchTo==="function"&&partyCombatSwitchTo(summary.id);
        if(switched)closeAccountModal();
        return !!switched;
      }
      // Área de treino: troca quente entre membros (mesmo padrão do combate).
      if(G.training&&typeof trainingSwitchTo==="function"&&trainingSwitchTo(summary.id)){
        closeAccountModal();return true;
      }
      // Troca simples sem reload/loadscreen — salva o char atual, desmonta
      // o contexto local e reidrata o destino (instância, treino ou templo).
      if(await switchCharacterInPlace(token,summary)){
        closeAccountModal();return true;
      }
      if (typeof save === "function") save();
      try { sessionStorage.setItem("tibia-idle-online-autoload", String(summary.id)); } catch (e) {}
      if (typeof armBootLoading === "function")
        armBootLoading("Carregando " + (summary.name || "personagem") + "...");
      location.reload(); return true;
    }
    if(!leaseReady&&typeof accountAcquireLease==="function"){
      msg("Reservando controle da conta...");
      const lease=await accountAcquireLease(sessionToken()||token,false);
      if(!lease.ok){
        msg("");
        if(lease.unauthorized){
          msg(lease.msg||"Sessão expirada — faça login novamente.");
          return;
        }
        showLeaseConflict(token,summary,lease);return;
      }
    }
    msg("Carregando <b>" + summary.name + "</b>...");
    if (typeof showGameLoading === "function")
      showGameLoading(true, "Carregando " + (summary.name || "personagem") + "...", 0);
    closeAccountModal();
    const loaded = typeof accountLoadCharacter === "function"
      ? await accountLoadCharacter(token, summary.id) : { ok:false };
    if (!loaded.ok || !loaded.character) {
      if(typeof accountReleaseLease==="function")await accountReleaseLease(token);
      if (typeof showGameLoading === "function") showGameLoading(false);
      const login = $("#login"); if (login) login.style.display = "";
      msg(loaded.msg || "Não foi possível carregar o personagem.");
      return;
    }
    const character = loaded.character;
    let raw = character.data || {};
    if (typeof raw === "string") {
      try { raw = JSON.parse(raw); } catch (e) { raw = {}; }
    }
    const p = normalizePlayer(Object.assign({}, raw, {
      id:String(character.id), name:character.name || summary.name,
      voc:character.voc || raw.voc || "knight",
      level:Number(character.level) || raw.level || 1,
    }));
    try { sessionStorage.setItem("tibia-idle-char", String(character.id)); } catch (e) {}
    startGame(p);
  }
  function paintCreatorVocations() {
    const grid = $("#acc-voc-grid");
    if (!grid) return;
    const vocs = ["knight", "paladin", "druid", "sorcerer", "monk"];
    grid.innerHTML = vocs.map((v) => `
      <div class="voc-card ${v === selVoc ? "sel" : ""}" data-voc="${v}">
        <img src="assets/outfit/${vocOutfit(v, selSex)}_s.png" alt="">
        <div class="vn">${VOCATIONS[v].name}</div>
        <div class="vd">${VOCATIONS[v].desc}</div>
      </div>`).join("");
    $$("#acc-voc-grid .voc-card").forEach((card) =>
      card.addEventListener("click", () => {
        selVoc = card.dataset.voc;
        resetCreatorLook();
        paintCreatorVocations();
        paintCreatorLook();
      }));
  }
  const ACCOUNT_MAX_CHARS = 4; // igual ao ACCOUNT_MAX_CHARS do servidor
  function showCharacterCreator(token, account, characters) {
    characters = Array.isArray(characters) ? characters : [];
    if (characters.length >= ACCOUNT_MAX_CHARS) {
      msg(`Limite de ${ACCOUNT_MAX_CHARS} personagens por conta.`);
      return;
    }
    const PARTS = [["Cabeça", 0], ["Corpo", 1], ["Pernas", 2], ["Pés", 3]];
    if (!openAccountModal(`
      <div class="panel-title">Criar personagem
        <span style="flex:1"></span><button class="sm" id="acc-create-back">← Voltar</button>
      </div>
      <div class="panel-body account-flow-body">
        <div class="field"><label>Nome do personagem</label>
          <input id="acc-char-name" maxlength="20" placeholder="Nome do personagem" autocomplete="off"></div>
        <div class="small dim mb4">Sexo — define permanentemente quais outfits e addons estarão disponíveis</div>
        <div class="row mb8 account-sex-choice" style="gap:5px">
          <button data-sex="male" class="primary sm acc-sex"><b>MALE</b><span>Masculino</span></button>
          <button data-sex="female" class="sm acc-sex"><b>FEMALE</b><span>Feminino</span></button>
        </div>
        <div class="small dim mb4">Vocação</div>
        <div class="voc-grid mb8" id="acc-voc-grid"></div>
        <div class="small dim mb4">Visual inicial — cores e outfit da vocação</div>
        <div class="creator-look-editor mb8">
          <div id="acc-create-preview" class="outfit-preview" style="width:84px;height:84px;flex:none"></div>
          <div style="min-width:0;flex:1">
            <div class="row wrap mb4" id="acc-look-parts" style="gap:4px">
              ${PARTS.map(([n, i]) => `<button class="sm" data-opart="${i}">${n}</button>`).join("")}
            </div>
            <div id="acc-look-palette" class="outfit-palette outfit-palette-compact">
              ${(typeof OUTFIT_PALETTE !== "undefined" ? OUTFIT_PALETTE : []).map((c, i) =>
                `<span class="swatch" data-ocolor="${i}" style="background:${c}" title="cor ${i}"></span>`).join("")}
            </div>
            <div class="tiny dim mt4 mb4">Outfits iniciais desta conta (addons e montarias compram-se com gold depois)</div>
            <div class="row wrap" id="acc-starter-outfits" style="gap:4px"></div>
          </div>
        </div>
        <button class="primary full" id="acc-btn-create-char">Criar personagem</button>
        <div class="tiny dim center mt8" id="acc-flow-msg"></div>
      </div>`, true)) return;
    selSex = "male"; selVoc = "knight"; resetCreatorLook();
    paintCreatorVocations(); paintCreatorLook();
    $$("#modal-body .acc-sex").forEach((button) => button.addEventListener("click", () => {
      selSex = button.dataset.sex;
      $$("#modal-body .acc-sex").forEach((x) => x.classList.remove("primary"));
      button.classList.add("primary");
      resetCreatorLook(); paintCreatorVocations(); paintCreatorLook();
    }));
    $$("#acc-look-parts [data-opart]").forEach((b) => b.addEventListener("click", () => {
      selLookPart = +b.dataset.opart; paintCreatorLook();
    }));
    $$("#acc-look-palette [data-ocolor]").forEach((s) => s.addEventListener("click", () => {
      selColors[selLookPart] = +s.dataset.ocolor; paintCreatorLook();
    }));
    $("#acc-create-back").onclick = () => showPicker(token, account, characters);
    const create = $("#acc-btn-create-char");
    create.onclick = async () => {
      if (create.disabled) return;
      const name = ($("#acc-char-name").value || "").trim();
      const status = $("#acc-flow-msg");
      if (name.length < 2) { status.textContent = "Digite um nome válido."; return; }
      create.disabled = true; status.textContent = "Criando personagem...";
      try {
        const draft = newPlayer(name, selVoc, selSex);
        giveStarterKit(draft,{skipCoins:true}); normalizePlayer(draft);
        // A wardrobe inicial é materializada já com o sexo escolhido; o
        // catálogo nunca mistura outfits/addons MALE e FEMALE.
        if(typeof ensureWardrobe==="function")ensureWardrobe(draft);
        if(typeof setAppearance==="function")setAppearance(draft, selAppearance);
        draft.outfit.colors = selColors.slice();
        if(typeof syncOutfitLook==="function")syncOutfitLook(draft);
        const result = await accountCreateCharacter(token, name, selVoc, draft);
        if (!result.ok) { status.textContent = result.msg || "Falha ao criar personagem."; return; }
        // O bônus inicial de TC é transação exclusiva do servidor.
        const refreshed = await accountMe(token);
        if (refreshed.ok) showPicker(token, refreshed.account, refreshed.characters || []);
        else showPicker(token, account, characters.concat([Object.assign({}, result.character, {
          sex:selSex, outfit:draft.outfit, wardrobe:draft.wardrobe,
        })]));
      } finally {
        create.disabled = false;
      }
    };
    $("#acc-char-name").onkeydown = (e) => { if (e.key === "Enter") create.click(); };
  }
  async function logoutAccount() {
    const wasPlaying = typeof G !== "undefined" && G && G.p;
    if (wasPlaying && typeof save === "function") save();
    if(wasPlaying&&typeof accountLastSavePromise==="function"){
      try{await accountLastSavePromise();}catch(e){}
    }
    if(wasPlaying&&typeof accountLastInstancePromise==="function"){
      try{await accountLastInstancePromise();}catch(e){}
    }
    if(typeof accountStopSync==="function")accountStopSync();
    if(typeof hideGlobalChat==="function")hideGlobalChat();
    if(typeof accountReleaseLease==="function"){
      try{await accountReleaseLease(sessionToken());}catch(e){}
    }
    if(typeof accountLogout==="function"){
      try{await accountLogout(sessionToken());}catch(e){}
    }
    if(typeof accountCharacterCacheClear==="function")accountCharacterCacheClear();
    try {
      sessionStorage.removeItem("tibia-idle-token");
      sessionStorage.removeItem("tibia-idle-account");
      sessionStorage.removeItem("tibia-idle-char");
      sessionStorage.removeItem("tibia-idle-online-autoload");
      sessionStorage.removeItem(AUTOLOGIN_KEY);
    } catch (e) {}
    closeAccountModal();
    if (wasPlaying) { location.reload(); return; }
    /* Reset dos passos do login: se a sessão foi aberta via 2FA, o card de
     * login ficou escondido — restaura o estado inicial (login visível). */
    const lc = $("#acc-login-card"), tf = $("#account-tfa-form");
    if (lc) lc.style.display = "";
    if (tf) tf.style.display = "none";
    _tfaTicket = null;
    $("#login").style.display = "";
    $("#app").classList.remove("ready");
    msg("Logout realizado.");
  }
  function showIdentityRepair(token,account,characters,summary){
    selSex=summary.sex||"male";selVoc=["knight","paladin","druid","sorcerer","monk"].includes(summary.voc)?summary.voc:"knight";
    if(!openAccountModal(`
      <div class="panel-title">Reparar ${summary.name}
        <span style="flex:1"></span><button class="sm" id="acc-repair-back">← Voltar</button>
      </div>
      <div class="panel-body account-flow-body">
        <div class="account-identity-warning">Este personagem recebeu dados de <b>${summary.dataOwnerName||"outro personagem"}</b>
          em uma versão antiga. Escolha a identidade correta. O level ${summary.level} será mantido e o kit inicial será recriado.</div>
        <div class="row mb8" style="gap:5px"><button data-sex="male" class="sm acc-sex ${selSex==="male"?"primary":""}">Masculino</button>
          <button data-sex="female" class="sm acc-sex ${selSex==="female"?"primary":""}">Feminino</button></div>
        <div class="small dim mb4">Vocação correta</div><div class="voc-grid mb8" id="acc-voc-grid"></div>
        <button class="primary full" id="acc-confirm-repair">Reparar identidade</button>
        <div class="tiny dim center mt8" id="acc-repair-msg"></div>
      </div>`,true))return;
    paintCreatorVocations();
    $$("#modal-body .acc-sex").forEach(button=>button.onclick=()=>{
      selSex=button.dataset.sex;$$("#modal-body .acc-sex").forEach(x=>x.classList.remove("primary"));
      button.classList.add("primary");paintCreatorVocations();
    });
    $("#acc-repair-back").onclick=()=>showPicker(token,account,characters);
    const confirm=$("#acc-confirm-repair");confirm.onclick=async()=>{
      if(confirm.disabled)return;confirm.disabled=true;const status=$("#acc-repair-msg");status.textContent="Reparando...";
      try{
        const draft=newPlayer(summary.name,selVoc,selSex);giveStarterKit(draft,{skipCoins:true});
        draft.id=String(summary.id);draft.level=Number(summary.level)||1;draft.exp=expForLevel(draft.level);
        const mx=maxStats(draft);draft.hp=mx.hp;draft.mp=mx.mp;
        const result=await accountRepairCharacter(token,summary.id,selVoc,draft);
        if(!result.ok){status.textContent=result.msg||"Falha ao reparar.";return;}
        const refreshed=await accountMe(token);
        if(refreshed.ok)showPicker(token,refreshed.account,refreshed.characters||[]);
      }finally{confirm.disabled=false;}
    };
  }
  function showPicker(token, account, characters) {
    characters = Array.isArray(characters) ? characters : [];
    /* Party automática: exibe os personagens na ordem da conta
     * (accounts.party_order) — o 1º é o líder da party. */
    const _partyOrder=Array.isArray(account&&account.partyOrder)?account.partyOrder.map(Number):[];
    if(_partyOrder.length)characters=characters.slice().sort((a,b)=>{
      const ia=_partyOrder.indexOf(Number(a.id)),ib=_partyOrder.indexOf(Number(b.id));
      if(ia<0&&ib<0)return 0;
      return (ia<0?_partyOrder.length+characters.indexOf(a):ia)
           -(ib<0?_partyOrder.length+characters.indexOf(b):ib);
    });
    if(typeof accountCharacterCacheWrite==="function")accountCharacterCacheWrite(characters);
    /* Party obrigatória: sem os 4 personagens ninguém entra — os cards
     * ficam bloqueados até a party estar completa (montagem automática). */
    const partyIncomplete=characters.length<ACCOUNT_MAX_CHARS;
    try {
      sessionStorage.setItem("tibia-idle-token", token);
      sessionStorage.setItem("tibia-idle-account", JSON.stringify(account));
    } catch (e) {}
    if(typeof syncVipFromAccount==="function")syncVipFromAccount(account);
    if(typeof accountSetGold==="function"&&account&&account.gold!==undefined)
      accountSetGold(Math.max(0,Number(account.gold)||0));
    if(typeof accountSetCoins==="function"&&account&&account.coins!==undefined)
      accountSetCoins(Math.max(0,Number(account.coins)||0));
    if(typeof accountStartSync==="function")accountStartSync(token).catch(()=>{});
    const cards = characters.length ? characters.map((c) => `
      <button class="account-character-card ${c.identityMismatch?"identity-mismatch":""} ${partyIncomplete&&!c.identityMismatch?"is-locked":""}"
        ${c.identityMismatch?`data-repair-char="${c.id}"`:`data-acc-char="${c.id}"`}>
        <span class="account-character-handle" title="Arrastar para reordenar">⋮⋮</span>
        <span class="account-character-outfit" data-account-portrait="${c.id}"></span>
        <span class="account-character-name">
          <b>${c.name}</b>
          ${c.identityMismatch?`<span class="identity-error">Dados cruzados com ${c.dataOwnerName||"outro personagem"}</span>`:""}
        </span>
        <span class="account-character-voc">${vocationName({voc:c.voc || "knight",promoted:!!c.promoted})}</span>
        <span class="account-character-action">
          <span class="account-character-level">${Number(c.level) || 1}</span>
          <span class="account-character-enter">${c.identityMismatch?"REPARAR":(partyIncomplete?"🔒":"ENTRAR ›")}</span>
        </span>
      </button>`).join("") :
      `<div class="account-character-empty">Nenhum personagem nesta conta.</div>`;
    if (!openAccountModal(`
      <span class="gi-corner gi-corner--tl"></span><span class="gi-corner gi-corner--tr"></span>
      <span class="gi-corner gi-corner--bl"></span><span class="gi-corner gi-corner--br"></span>
      <header class="gi-modal__header">
        <h1 class="gi-modal__title">Selecione sua Party <span class="gi-dot">•</span> Global Idle</h1>
        <div class="gi-coins">
          <span>${Number(account.coins)||0} Tibia Coins</span>
          <img class="gi-coin-icon" src="assets/ui/coins/tibia-coins.gif" alt="Tibia Coins">
        </div>
      </header>
      <div class="panel-body account-flow-body">
        ${partyIncomplete
          ? `<div class="gi-divider-hint gi-picker-warn" id="acc-party-warn"><span>⚔️ Crie os ${ACCOUNT_MAX_CHARS - characters.length} personagens restantes — sua party se forma sozinha com os ${ACCOUNT_MAX_CHARS}</span></div>`
          : `<div class="gi-divider-hint"><span>Arraste os personagens para ordenar a party — o 1º da lista é o líder</span></div>`}
        <div class="account-character-list">${cards}</div>
        <footer class="gi-modal__footer">
          ${characters.length < ACCOUNT_MAX_CHARS
            ? `<button class="gi-btn gi-btn--primary" id="acc-open-create-char">Criar personagem</button>`
            : `<button class="gi-btn gi-btn--danger" id="acc-logout">Logout</button>`}
          ${account.emailVerified ? "" : `<button class="gi-btn gi-btn--secondary" id="acc-verify-email">✉️ Confirmar e-mail</button>`}
          <button class="gi-btn gi-btn--secondary" id="acc-2fa">🔐 ${account.totpEnabled ? "2FA ativo" : "Ativar 2FA"}</button>
          <button class="gi-btn gi-btn--secondary" id="acc-customize-char" ${typeof G!=="undefined"&&G&&G.p?"":"disabled"}>👕 Personalizar personagem</button>
          ${characters.length < ACCOUNT_MAX_CHARS
            ? `<button class="gi-btn gi-btn--danger" id="acc-logout">Logout</button>`
            : ""}
        </footer>
      </div>`, true)) return;
    $("#modal-body").classList.add("gi-picker");
    paintAccountPortraits(characters);
    $$("#modal-body [data-acc-char]").forEach((row) => row.addEventListener("click", () => {
      if (partyIncomplete) {
        const warn=$("#acc-party-warn");
        if (warn) { warn.classList.remove("is-alert"); void warn.offsetWidth; warn.classList.add("is-alert"); }
        return;
      }
      const summary = characters.find((c) => String(c.id) === String(row.dataset.accChar));
      if (summary) enterCharacter(token, summary);
    }));
    $$("#modal-body [data-repair-char]").forEach(row=>row.addEventListener("click",()=>{
      const summary=characters.find(c=>String(c.id)===String(row.dataset.repairChar));
      if(summary)showIdentityRepair(token,account,characters,summary);
    }));
    /* ---- Party automática: arraste para ordenar — o 1º vira líder ---- */
    const _partyList=$("#modal-body .account-character-list");
    if(_partyList&&characters.length){
      let _dragCard=null,_dragMoved=false;
      const _paintOrder=()=>{
        $$("#modal-body .account-character-card").forEach((el,i)=>{
          el.classList.toggle("is-leader",i===0);
          let badge=el.querySelector(".account-character-pos");
          if(!badge){badge=document.createElement("span");badge.className="account-character-pos";el.prepend(badge);}
          badge.textContent=i===0?"👑 LÍDER":(i+1)+"º";
        });
      };
      const _submitOrder=async()=>{
        const ids=$$("#modal-body .account-character-card")
          .map((el)=>Number(el.dataset.accChar||el.dataset.repairChar)).filter((n)=>n>0);
        _paintOrder();
        try{
          const r=await accountPartySetOrder(ids);
          if(!r.ok)msg(r.msg||"Falha ao salvar a ordem da party.");
          else if(account){
            account.partyOrder=r.order||ids;
            try{sessionStorage.setItem("tibia-idle-account",JSON.stringify(account));}catch(e){}
          }
        }catch(e){}
      };
      if(characters.length>1&&!partyIncomplete)$$("#modal-body .account-character-card").forEach((el)=>{
        el.setAttribute("draggable","true");
        el.addEventListener("dragstart",(e)=>{
          _dragCard=el;_dragMoved=true;e.dataTransfer.effectAllowed="move";
          try{e.dataTransfer.setData("text/plain",String(el.dataset.accChar||""));}catch(_){}
          el.classList.add("dragging");
        });
        el.addEventListener("dragend",()=>{
          el.classList.remove("dragging");_dragCard=null;
          setTimeout(()=>{_dragMoved=false;},0);
        });
        /* Suprime o click "ENTRAR" disparado logo após um arraste. */
        el.addEventListener("click",(e)=>{
          if(_dragMoved){e.preventDefault();e.stopPropagation();}
        },true);
        el.addEventListener("dragover",(e)=>{
          if(!_dragCard||_dragCard===el)return;
          e.preventDefault();e.dataTransfer.dropEffect="move";
          const r=el.getBoundingClientRect();
          _partyList.insertBefore(_dragCard,e.clientX<r.left+r.width/2?el:el.nextSibling);
        });
        el.addEventListener("drop",(e)=>{e.preventDefault();});
      });
      _partyList.addEventListener("drop",(e)=>{e.preventDefault();if(_dragCard)_submitOrder();});
      _partyList.addEventListener("dragover",(e)=>{if(_dragCard)e.preventDefault();});
      _paintOrder();
    }
    const createCharBtn = $("#acc-open-create-char");
    if (createCharBtn) createCharBtn.onclick = () => showCharacterCreator(token, account, characters);
    const verifyEmail = $("#acc-verify-email");
    if (verifyEmail) verifyEmail.onclick = () => showEmailVerify(token, account, characters);
    const tfaBtn = $("#acc-2fa");
    if (tfaBtn) tfaBtn.onclick = () => showTfaManage(token, account, characters);
    const customize=$("#acc-customize-char");
    if(customize)customize.onclick=()=>{
      if(typeof G==="undefined"||!G||!G.p){msg("Entre em um personagem antes de personalizá-lo.");return;}
      closeAccountModal();openOutfitModal();
    };
    $("#acc-logout").onclick = logoutAccount;
  }
  function openRecoverModal() {
    if (!openAccountModal(`
      <div class="panel-title">🔐 Recuperar senha
        <span style="flex:1"></span><button class="sm" id="acc-recover-cancel">✕</button>
      </div>
      <div class="panel-body account-flow-body ev-body">
        <div class="ev-strip"><span>Informe o login ou e-mail da conta — enviamos um código de 6 dígitos para o e-mail cadastrado.</span></div>
        <div class="field">
          <label for="acc-recover-ident">Login ou e-mail</label>
          <div class="ev-email-row">
            <input id="acc-recover-ident" maxlength="120" placeholder="login ou seu@email.com" autocomplete="username">
            <button class="ev-btn-sec" type="button" id="acc-recover-send">Enviar código</button>
          </div>
        </div>
        <div class="field">
          <div class="ev-label-row"><label>Código recebido</label>
            <button class="ev-link" type="button" id="acc-rec-otp-clear">Limpar dígitos</button></div>
          <div class="ev-otp" id="acc-rec-otp">${_otpHtml("acc-rec-otp")}</div>
        </div>
        <div class="field"><label for="acc-recover-pass">Nova senha</label>
          <input id="acc-recover-pass" type="password" maxlength="64" placeholder="••••••" autocomplete="new-password"></div>
        <button class="primary full" id="acc-recover-confirm">Trocar senha</button>
        <div class="ev-status" id="acc-recover-msg" style="display:none" role="alert"></div>
        <details class="ev-help">
          <summary>Não recebeu o código?</summary>
          <ul>
            <li>Verifique <b>Spam / Lixo Eletrônico</b> — principalmente em Hotmail e Outlook.</li>
            <li>Cada envio invalida o código anterior e há limite de envios por dia.</li>
          </ul>
        </details>
      </div>`)) return;
    $("#acc-recover-cancel").onclick = closeAccountModal;
    const status = $("#acc-recover-msg");
    const send = $("#acc-recover-send");
    const otpGrid = $("#acc-rec-otp");
    const confirm = $("#acc-recover-confirm");
    const otpBoxes = _otpWire(otpGrid, () => confirm.click());
    let resendSec = 0;
    const setStatus = (type, text) => {
      status.style.display = text ? "" : "none";
      status.className = "ev-status" + (type ? " is-" + type : "");
      status.textContent = text || "";
    };
    const shake = () => {
      otpGrid.classList.remove("is-shake");
      void otpGrid.offsetWidth;
      otpGrid.classList.add("is-shake");
    };
    const tick = setInterval(() => {
      if (!document.getElementById("acc-rec-otp")) { clearInterval(tick); return; }
      if (resendSec > 0) {
        resendSec--;
        send.textContent = "Aguarde (" + resendSec + "s)";
        if (resendSec === 0) { send.disabled = false; send.textContent = "Reenviar código"; }
      }
    }, 1000);
    $("#acc-rec-otp-clear").onclick = () => { otpBoxes.forEach((b) => { b.value = ""; }); otpBoxes[0].focus(); };

    send.onclick = async () => {
      if (send.disabled) return;
      const ident = ($("#acc-recover-ident").value || "").trim();
      if (!ident) { setStatus("error", "Informe o login ou o e-mail."); return; }
      send.disabled = true; setStatus("info", "Enviando...");
      try {
        const r = await accountRecoverRequest(ident);
        const rData = (r && r.data) || r || {};
        setStatus(rData.ok === false ? "error" : "info",
          (rData.msg || "Se a conta existir, enviamos o código.") +
          (rData.devCode ? " (teste: " + rData.devCode + ")" : ""));
        if (rData.ok === false) { send.disabled = false; return; }
        resendSec = 60;
        otpBoxes[0].focus();
      } catch (e) { send.disabled = false; setStatus("error", "Falha ao enviar o código."); }
    };
    confirm.onclick = async () => {
      if (confirm.disabled) return;
      const ident = ($("#acc-recover-ident").value || "").trim();
      const code = otpBoxes.map((b) => b.value).join("");
      const pass = $("#acc-recover-pass").value || "";
      if (!ident || code.length !== 6 || !pass) {
        if (code.length !== 6) shake();
        setStatus("error", "Preencha login, os 6 dígitos do código e a nova senha.");
        return;
      }
      confirm.disabled = true; setStatus("info", "Alterando senha...");
      try {
        const r = await accountRecoverConfirm(ident, code, pass);
        const rData = (r && r.data) || r || {};
        if (!rData.ok) { shake(); setStatus("error", rData.msg || "Código incorreto ou expirado."); return; }
        clearInterval(tick);
        closeAccountModal();
        msg("Senha alterada! Entre com a nova senha.");
        const loginInput = $("#acc-login");
        if (loginInput) { loginInput.value = ident; }
        const passInput = $("#acc-password");
        if (passInput) passInput.focus();
      } finally { confirm.disabled = false; }
    };
  }

  /* Turnstile (anti-bot): carrega o script da Cloudflare sob demanda e
   * renderiza o widget só quando o servidor tem sitekey configurada. */
  let _tsScriptPromise = null;
  function ensureTurnstileScript() {
    if (window.turnstile) return Promise.resolve();
    if (_tsScriptPromise) return _tsScriptPromise;
    _tsScriptPromise = new Promise((res, rej) => {
      const s = document.createElement("script");
      s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
      s.async = true; s.defer = true;
      s.onload = res; s.onerror = () => rej(new Error("turnstile-load"));
      document.head.appendChild(s);
    });
    return _tsScriptPromise;
  }

  function openRegisterModal() {
    if (!openAccountModal(`
      <div class="panel-title">Criar conta
        <span style="flex:1"></span><button class="sm" id="acc-register-cancel">✕</button>
      </div>
      <form class="panel-body account-flow-body" id="acc-register-form" method="post" action="#" onsubmit="return false;">
        <div class="field"><label for="acc-new-name">Nome da conta (exibido no jogo)</label>
          <input id="acc-new-name" maxlength="24" placeholder="ex: Zamba Knight" autocomplete="nickname"></div>
        <div class="field"><label for="acc-new-login">Login</label>
          <input id="acc-new-login" name="username" maxlength="32" placeholder="escolha um login" autocomplete="username"></div>
        <div class="field"><label for="acc-new-password">Senha</label>
          <input id="acc-new-password" name="password" type="password" maxlength="64" placeholder="••••••" autocomplete="new-password"></div>
        <div class="field"><label for="acc-new-email">E-mail (confirmação da conta)</label>
          <input id="acc-new-email" type="email" maxlength="120" placeholder="seu@email.com" autocomplete="email"></div>
        <div id="acc-turnstile" class="turnstile-wrap" style="display:none"></div>
        <button class="primary full" id="acc-btn-register" type="submit">Criar conta</button>
        <div class="tiny dim center mt8" id="acc-register-msg"></div>
      </form>`)) return;
    $("#acc-register-cancel").onclick = closeAccountModal;
    const register = $("#acc-btn-register");
    let tsWidget = null;
    (async () => {
      let sitekey = "";
      try { sitekey = (await accountCaptchaConfig()).sitekey; } catch (e) {}
      const box = document.getElementById("acc-turnstile");
      if (!sitekey || !box) return;
      try {
        await ensureTurnstileScript();
        if (!document.getElementById("acc-turnstile")) return;
        box.style.display = "flex";
        tsWidget = window.turnstile.render(box, { sitekey: sitekey, theme: "dark" });
      } catch (e) { /* script bloqueado — o servidor decide se aceita */ }
    })();
    $("#acc-register-form").addEventListener("submit", async (event) => {
      event.preventDefault();
      if (register.disabled) return;
      const displayName = ($("#acc-new-name").value || "").trim();
      const login = ($("#acc-new-login").value || "").trim();
      const pass = $("#acc-new-password").value || "";
      const email = ($("#acc-new-email").value || "").trim();
      const status = $("#acc-register-msg");
      if (!displayName) { status.textContent = "Informe o nome da conta."; return; }
      if (!login || !pass) { status.textContent = "Informe login e senha."; return; }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { status.textContent = "Informe um e-mail válido."; return; }
      let captchaToken = "";
      if (tsWidget != null) {
        captchaToken = window.turnstile.getResponse(tsWidget) || "";
        if (!captchaToken) { status.textContent = "Confirme a verificação anti-bot."; return; }
      }
      register.disabled = true; status.textContent = "Criando conta...";
      try {
        const result = await accountRegister(login, pass, email, displayName, captchaToken);
        if (!result.ok) {
          status.textContent = result.msg || "Falha ao criar conta.";
          if (tsWidget != null) window.turnstile.reset(tsWidget);
          return;
        }
        closeAccountModal();
        $("#acc-login").value = login; $("#acc-password").value = "";
        msg("Conta criada! Informe sua senha para entrar.");
        $("#acc-password").focus();
      } finally {
        register.disabled = false;
      }
    });
    $("#acc-new-login").focus();
  }
  /* OTP de 6 caixas compartilhado (e-mail / recuperação): HTML + wiring de
   * digitação, colar inteiro, backspace e setas. */
  const _otpHtml = (prefix) => [0, 1, 2, 3, 4, 5].map((i) =>
    `<input class="ev-otp-box" id="${prefix}-${i}" type="text" inputmode="numeric" maxlength="1"
      autocomplete="${i === 0 ? "one-time-code" : "off"}" aria-label="Dígito ${i + 1}">`).join("");
  function _otpWire(gridEl, onEnter) {
    const boxes = Array.from(gridEl.querySelectorAll(".ev-otp-box"));
    boxes.forEach((box, idx) => {
      box.addEventListener("input", () => {
        const clean = box.value.replace(/\D/g, "");
        box.value = clean.slice(-1);
        if (clean && idx < boxes.length - 1) boxes[idx + 1].focus();
      });
      box.addEventListener("keydown", (e) => {
        if (e.key === "Backspace" && !box.value && idx > 0) boxes[idx - 1].focus();
        if (e.key === "ArrowLeft" && idx > 0) boxes[idx - 1].focus();
        if (e.key === "ArrowRight" && idx < boxes.length - 1) boxes[idx + 1].focus();
        if (e.key === "Enter" && onEnter) onEnter();
      });
      box.addEventListener("paste", (e) => {
        e.preventDefault();
        const pasted = ((e.clipboardData || window.clipboardData).getData("text") || "")
          .replace(/\D/g, "").slice(0, boxes.length);
        if (!pasted) return;
        pasted.split("").forEach((ch, i) => { if (boxes[i]) boxes[i].value = ch; });
        boxes[Math.min(pasted.length, boxes.length - 1)].focus();
      });
    });
    return boxes;
  }

  function showEmailVerify(token, account, characters) {
    let email = (account && account.email) || "";
    const hasEmail = !!email;
    if (!openAccountModal(`
      <div class="panel-title">🛡️ Confirmar e-mail
        <span style="flex:1"></span><button class="sm" id="acc-email-back">← Voltar</button>
      </div>
      <div class="panel-body account-flow-body ev-body">
        <div class="ev-strip">
          <span>Digite o código de 6 dígitos enviado para a sua caixa de entrada.</span>
          <span class="ev-timer" id="acc-ev-timer">Aguardando envio</span>
        </div>
        <div class="field">
          <div class="ev-label-row"><label for="acc-email-input">E-mail cadastrado</label>
            <button class="ev-link" type="button" id="acc-email-edit" ${hasEmail ? "" : 'style="display:none"'}>Alterar e-mail</button></div>
          <div class="ev-email-row">
            <input id="acc-email-input" type="email" maxlength="120" placeholder="seu@email.com"
              value="${email}" ${hasEmail ? "disabled" : ""} autocomplete="email">
            <button class="ev-btn-sec" type="button" id="acc-email-send">Enviar código</button>
          </div>
        </div>
        <div class="field">
          <div class="ev-label-row"><label>Código de verificação</label>
            <button class="ev-link" type="button" id="acc-otp-clear">Limpar dígitos</button></div>
          <div class="ev-otp" id="acc-otp">${_otpHtml("acc-otp")}</div>
        </div>
        <button class="primary full" id="acc-email-verify">Confirmar e-mail</button>
        <div class="ev-status" id="acc-email-msg" style="display:none"></div>
        <details class="ev-help">
          <summary>Não recebeu o código?</summary>
          <ul>
            <li>Verifique <b>Spam / Lixo Eletrônico</b> — principalmente em Hotmail e Outlook.</li>
            <li>Aguarde ~1 min antes de reenviar: cada envio invalida o código anterior.</li>
            <li>E-mail errado? Clique em <b>Alterar e-mail</b> e envie novamente.</li>
          </ul>
        </details>
      </div>`, true)) return;
    $("#acc-email-back").onclick = () => showPicker(token, account, characters);
    const status = $("#acc-email-msg");
    const input = $("#acc-email-input");
    const send = $("#acc-email-send");
    const editBtn = $("#acc-email-edit");
    const timerEl = $("#acc-ev-timer");
    const otpGrid = $("#acc-otp");
    const otpBoxes = _otpWire(otpGrid, () => verify.click());
    const verify = $("#acc-email-verify");
    let expireSec = -1;   // -1 = ainda não enviou
    let resendSec = 0;

    const setStatus = (type, text) => {
      status.style.display = text ? "" : "none";
      status.className = "ev-status" + (type ? " is-" + type : "");
      status.textContent = text || "";
    };
    const shake = () => {
      otpGrid.classList.remove("is-shake");
      void otpGrid.offsetWidth;
      otpGrid.classList.add("is-shake");
    };
    const fmt = (s) => String(Math.floor(s / 60)).padStart(2, "0") + ":" + String(s % 60).padStart(2, "0");
    const tick = setInterval(() => {
      if (!document.getElementById("acc-otp")) { clearInterval(tick); return; }
      if (expireSec > 0) {
        expireSec--;
        timerEl.textContent = "⏳ Expira em " + fmt(expireSec);
        if (expireSec === 0) {
          timerEl.classList.add("is-expired");
          timerEl.textContent = "Código expirado";
          setStatus("error", 'O código expirou. Clique em "Reenviar código" para gerar outro.');
        }
      }
      if (resendSec > 0) {
        resendSec--;
        send.textContent = "Aguarde (" + resendSec + "s)";
        if (resendSec === 0) { send.disabled = false; send.textContent = "Reenviar código"; }
      }
    }, 1000);

    editBtn.onclick = () => {
      const locked = input.disabled;
      input.disabled = !locked;
      if (locked) { input.focus(); input.select(); editBtn.textContent = "Bloquear edição"; }
      else editBtn.textContent = "Alterar e-mail";
    };
    $("#acc-otp-clear").onclick = () => { otpBoxes.forEach((b) => { b.value = ""; }); otpBoxes[0].focus(); };

    send.onclick = async () => {
      if (send.disabled) return;
      email = (input.value || "").trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
        setStatus("error", "Informe um e-mail válido.");
        input.disabled = false; editBtn.style.display = ""; input.focus();
        return;
      }
      input.disabled = true; editBtn.textContent = "Alterar e-mail";
      send.disabled = true; setStatus("info", "Enviando código...");
      try {
        const r = await accountEmailSendCode(token, email);
        if (!r.ok) { setStatus("error", r.msg || "Falha ao enviar o código."); send.disabled = false; return; }
        if (r.alreadyVerified) { setStatus("success", "E-mail já confirmado."); return; }
        expireSec = 600; resendSec = 60;
        timerEl.classList.remove("is-expired");
        timerEl.textContent = "⏳ Expira em 10:00";
        setStatus("info", "Código enviado para " + email + "." +
          (r.devCode ? " (teste: " + r.devCode + ")" : ""));
        otpBoxes[0].focus();
      } catch (e) { send.disabled = false; setStatus("error", "Falha ao enviar o código."); }
    };

    verify.onclick = async () => {
      if (verify.disabled) return;
      const code = otpBoxes.map((b) => b.value).join("");
      if (code.length !== 6) {
        shake();
        setStatus("error", "Preencha todos os 6 dígitos do código de verificação.");
        return;
      }
      if (expireSec === 0) {
        setStatus("error", 'Este código já expirou. Clique em "Reenviar código".');
        return;
      }
      verify.disabled = true; setStatus("info", "Confirmando...");
      try {
        const r = await accountEmailVerify(token, code);
        if (!r.ok) {
          shake();
          setStatus("error", r.msg || "Código incorreto. Verifique os dígitos ou peça um novo envio.");
          return;
        }
        clearInterval(tick);
        setStatus("success", "E-mail confirmado com sucesso! Entrando no Global-Idle...");
        const fresh = await accountMe(token);
        if (fresh.ok) showPicker(token, fresh.account, fresh.characters || []);
        else showPicker(token, Object.assign({}, account, { emailVerified: true }), characters);
      } finally { verify.disabled = false; }
    };
  }

  /* Painel de gestão do 2FA (TOTP). Fluxo de ativação: gera segredo no
   * servidor → mostra QR + código manual → jogador confirma o 1º código
   * do app → ativa. Desativar exige o código atual (autenticador presente). */
  function showTfaManage(token, account, characters) {
    const reopen = () => showPicker(token, account, characters);
    const refresh = async () => {
      const fresh = await accountMe(token);
      if (fresh.ok) showPicker(token, fresh.account, fresh.characters || []);
      else reopen();
    };
    if (account.totpEnabled) {
      if (!openAccountModal(`
        <div class="panel-title">Autenticação em 2 fatores
          <span style="flex:1"></span><button class="sm" id="acc-tfa-m-close">✕</button>
        </div>
        <div class="panel-body account-flow-body">
          <div class="tiny dim mb4">O 2FA está <b>ativo</b> nesta conta — todo login pede o código do app autenticador.</div>
          <div class="field mt8"><label for="acc-tfa-m-code">Código atual do app (para desativar)</label>
            <input id="acc-tfa-m-code" inputmode="numeric" maxlength="6" placeholder="000000" autocomplete="one-time-code"></div>
          <button class="danger full mt8" id="acc-tfa-m-disable">Desativar 2FA</button>
          <div class="tiny dim center mt8" id="acc-tfa-m-msg"></div>
        </div>`)) return;
      $("#acc-tfa-m-close").onclick = reopen;
      const btn = $("#acc-tfa-m-disable");
      btn.onclick = async () => {
        if (btn.disabled) return;
        const code = ($("#acc-tfa-m-code").value || "").trim();
        if (!/^\d{6}$/.test(code)) { $("#acc-tfa-m-msg").textContent = "Informe o código de 6 dígitos."; return; }
        btn.disabled = true; $("#acc-tfa-m-msg").textContent = "Desativando...";
        try {
          const r = await account2faDisable(token, code);
          if (!r.ok) { $("#acc-tfa-m-msg").textContent = r.msg || "Código inválido."; return; }
          msg("2FA desativado."); refresh();
        } finally { btn.disabled = false; }
      };
      return;
    }
    if (!openAccountModal(`
      <div class="panel-title">Ativar autenticação em 2 fatores
        <span style="flex:1"></span><button class="sm" id="acc-tfa-m-close">✕</button>
      </div>
      <div class="panel-body account-flow-body">
        <div class="tiny dim mb4">Escaneie o QR com o autenticador (Google Authenticator, Aegis, 2FAS) ou digite o código manual. Depois confirme com o código de 6 dígitos gerado pelo app.</div>
        <div class="tfa-qr" id="acc-tfa-m-qr"></div>
        <div class="tfa-secret" id="acc-tfa-m-secret"></div>
        <div class="field mt8"><label for="acc-tfa-m-code">Código do app</label>
          <input id="acc-tfa-m-code" inputmode="numeric" maxlength="6" placeholder="000000" autocomplete="one-time-code"></div>
        <button class="primary full mt8" id="acc-tfa-m-confirm">Ativar 2FA</button>
        <div class="tiny dim center mt8" id="acc-tfa-m-msg"></div>
      </div>`)) return;
    $("#acc-tfa-m-close").onclick = reopen;
    const status = $("#acc-tfa-m-msg");
    status.textContent = "Gerando código...";
    (async () => {
      const r = await account2faSetup(token);
      const qrBox = $("#acc-tfa-m-qr"), secBox = $("#acc-tfa-m-secret");
      if (!qrBox || !secBox) return;
      if (!r.ok) { status.textContent = r.msg || "Falha ao gerar o código."; return; }
      status.textContent = "";
      if (r.qr) qrBox.innerHTML = `<img src="${r.qr}" alt="QR do autenticador" width="180" height="180">`;
      else qrBox.innerHTML = `<div class="tiny dim">QR indisponível — use o código manual abaixo.</div>`;
      secBox.textContent = r.secret || "";
      const btn = $("#acc-tfa-m-confirm");
      btn.onclick = async () => {
        if (btn.disabled) return;
        const code = ($("#acc-tfa-m-code").value || "").trim();
        if (!/^\d{6}$/.test(code)) { status.textContent = "Informe o código de 6 dígitos do app."; return; }
        btn.disabled = true; status.textContent = "Verificando...";
        try {
          const c = await account2faConfirm(token, code);
          if (!c.ok) { status.textContent = c.msg || "Código inválido."; return; }
          msg("2FA ativado! Guarde seu autenticador com cuidado."); refresh();
        } finally { btn.disabled = false; }
      };
    })();
  }

  $("#acc-open-register").addEventListener("click", openRegisterModal);
  const recoverBtn = $("#acc-open-recover");
  if (recoverBtn) recoverBtn.addEventListener("click", openRecoverModal);

  /* Retorno do login social (OAuth): o callback do servidor redireciona
   * para /?sso=<token>&provider=... — consome o token antes do fluxo de
   * reconexão abaixo e limpa a URL. */
  try {
    const qs = new URLSearchParams(location.search);
    const sso = qs.get("sso");
    if (sso) {
      sessionStorage.setItem("tibia-idle-token", sso);
      if (qs.get("provider"))
        sessionStorage.setItem("tibia-idle-sso-provider", qs.get("provider"));
      history.replaceState(null, "", location.pathname);
    }
    /* Login social em conta com 2FA: o callback manda /?tfa=<ticket> em vez
     * de sso — cai direto na tela de código (mesma do login por senha). */
    const tfa = qs.get("tfa");
    if (tfa) {
      history.replaceState(null, "", location.pathname);
      showTfaStep(tfa, qs.get("hasEmail") === "1", qs.get("hasPhone") === "1");
    }
  } catch (e) {}

  /* Botões "Continuar com Google/Twitch": só aparecem se o provedor estiver
   * configurado no servidor (/api/auth/providers). Renderiza no login e no
   * card do 2FA (#acc-tfa-social) — lá dentro também passa pelo TOTP. */
  function renderOauthButtons(pr, host) {
    if (!host) return;
    const wrap = document.createElement("div");
    wrap.className = "oauth-login";
    let h = '<div class="oauth-divider"><span>ou continue com</span></div>';
      if (pr.google) h += `<button type="button" class="oauth-btn oauth-google" data-provider="google">
        <svg viewBox="0 0 24 24" width="16" height="16"><path fill="#4285F4" d="M23.5 12.3c0-.9-.1-1.5-.3-2.2H12v4.1h6.5c-.1 1.1-.8 2.7-2.4 3.8l-.02.15 3.5 2.7.24.02c2.2-2 3.5-5 3.5-8.5z"/><path fill="#34A853" d="M12 24c3.2 0 5.9-1.1 7.9-2.9l-3.8-2.9c-1 .7-2.4 1.2-4.1 1.2-3.1 0-5.8-2.1-6.8-5l-.14.01-3.7 2.9-.05.13C3.2 21.3 7.3 24 12 24z"/><path fill="#FBBC05" d="M5.2 14.4c-.2-.7-.4-1.5-.4-2.4s.1-1.7.4-2.4l-.01-.16-3.8-2.9-.12.06C.4 8.2 0 10 0 12s.4 3.8 1.2 5.4l4-3z"/><path fill="#EA4335" d="M12 4.6c2.2 0 3.7 1 4.6 1.8l3.3-3.2C17.9 1.2 15.2 0 12 0 7.3 0 3.2 2.7 1.2 6.6l4 3c1-2.8 3.7-5 6.8-5z"/></svg>
        <span>Google</span></button>`;
      if (pr.twitch) h += `<button type="button" class="oauth-btn oauth-twitch" data-provider="twitch">
        <svg viewBox="0 0 24 24" width="16" height="16"><path fill="#9146FF" d="M4.3 1L1.5 5.4v15.8h5.1V23h2.8l2.1-2.1h3.2l6-5.9V1H4.3zm14.6 13l-3.1 3.1h-5l-2.1 2.1v-2.1H5.3V3h13.6v11z"/><path fill="#9146FF" d="M15.9 7.6v4.7h-2V7.6h2zm-5.6 0v4.7h-2V7.6h2z"/></svg>
        <span>Twitch</span></button>`;
      if (pr.discord) h += `<button type="button" class="oauth-btn oauth-discord" data-provider="discord">
        <svg viewBox="0 0 24 24" width="16" height="16"><path fill="#5865F2" d="M20.32 4.37a19.8 19.8 0 0 0-4.89-1.52.07.07 0 0 0-.08.04c-.21.38-.44.87-.6 1.25a18.27 18.27 0 0 0-5.5 0 12.6 12.6 0 0 0-.61-1.25.08.08 0 0 0-.08-.04 19.74 19.74 0 0 0-4.88 1.52.07.07 0 0 0-.03.03C.53 9.05-.32 13.58.1 18.06a.08.08 0 0 0 .03.05 19.9 19.9 0 0 0 6 3.03.08.08 0 0 0 .08-.03c.46-.63.87-1.3 1.22-2a.08.08 0 0 0-.04-.11 13.1 13.1 0 0 1-1.87-.9.08.08 0 0 1-.01-.13c.13-.09.25-.19.37-.29a.07.07 0 0 1 .07-.01c3.93 1.8 8.18 1.8 12.06 0a.07.07 0 0 1 .07.01c.12.1.25.2.37.3a.08.08 0 0 1-.01.12c-.6.35-1.22.64-1.87.89a.08.08 0 0 0-.04.11c.36.7.77 1.37 1.22 2a.08.08 0 0 0 .08.02 19.84 19.84 0 0 0 6.02-3.03.08.08 0 0 0 .03-.05c.5-5.18-.84-9.68-3.55-13.66a.06.06 0 0 0-.03-.03zM8.02 15.33c-1.18 0-2.16-1.08-2.16-2.42 0-1.33.95-2.42 2.16-2.42 1.21 0 2.18 1.1 2.16 2.42 0 1.34-.95 2.42-2.16 2.42zm7.97 0c-1.18 0-2.15-1.08-2.15-2.42 0-1.33.95-2.42 2.15-2.42 1.21 0 2.18 1.1 2.16 2.42 0 1.34-.95 2.42-2.16 2.42z"/></svg>
        <span>Discord</span></button>`;
    wrap.innerHTML = h;
    host.appendChild(wrap);
    wrap.querySelectorAll(".oauth-btn").forEach((b) => {
      b.addEventListener("click", () => { location.href = "/api/auth/" + b.dataset.provider; });
    });
  }
  (async () => {
    try {
      if (typeof accountAuthProviders !== "function") return;
      const pr = await accountAuthProviders();
      if (!pr || (!pr.google && !pr.twitch && !pr.discord)) return;
      renderOauthButtons(pr, $("#acc-login-social"));
      renderOauthButtons(pr, $("#acc-tfa-social"));
    } catch (e) {}
  })();
  $("#account-login-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const button = $("#acc-btn-login");
    if (button.disabled) return;
    const login = ($("#acc-login").value || "").trim();
    const pass = $("#acc-password").value || "";
    if (!login || !pass) { msg("Informe login e senha"); return; }
    button.disabled = true; msg("Entrando...");
    const bootGen=++accountBootGeneration;
    try {
      const result = await accountLogin(login, pass);
      if (bootGen!==accountBootGeneration) return;
      if (!result.ok) { msg(result.msg || "Falha no login"); return; }
      if (result.need2fa) { showTfaStep(result.tfa, result.hasEmail, result.hasPhone); return; }
      msg(""); showPicker(result.token, result.account, result.characters);
    } finally {
      button.disabled = false;
    }
  });

  /* 2º passo do login com 2FA: troca o formulário pela tela de código.
   * Método padrão = TOTP do autenticador; o link por e-mail aparece só
   * quando a conta tem e-mail cadastrado (fallback de celular perdido). */
  let _tfaTicket = null;
  let _tfaSetMethod = null;
  function showTfaStep(tfa, hasEmail, hasPhone) {
    const loginCard = $("#acc-login-card") ||
      ($("#account-login-form") ? $("#account-login-form").closest(".auth-card") || $("#account-login-form") : null);
    const tfaForm = $("#account-tfa-form");
    if (!loginCard || !tfaForm) return;
    _tfaTicket = { tfa, method: "totp" };
    loginCard.style.display = "none";
    tfaForm.style.display = "";
    const emailBtn = $("#acc-tfa-email");
    if (emailBtn) emailBtn.style.display = hasEmail ? "" : "none";
    const waBtn = $("#acc-tfa-whatsapp");
    if (waBtn) waBtn.style.display = hasPhone ? "" : "none";
    const mEmail = $("#acc-tfa-m-email"), mWa = $("#acc-tfa-m-wa");
    if (mEmail) mEmail.style.display = hasEmail ? "" : "none";
    if (mWa) mWa.style.display = hasPhone ? "" : "none";
    if (_tfaSetMethod) _tfaSetMethod("totp");
    const stEl = $("#acc-tfa-msg");
    if (stEl) { stEl.style.display = "none"; stEl.className = "ev-status"; stEl.textContent = ""; }
    $("#acc-tfa-code").value = "";
    $("#acc-tfa-code").focus();
  }
  (function wireTfaForm() {
    const tfaForm = $("#account-tfa-form");
    if (!tfaForm) return;
    const setStatus = (type, text) => {
      const el = $("#acc-tfa-msg");
      if (!el) return;
      el.style.display = text ? "" : "none";
      el.className = "ev-status" + (type ? " is-" + type : "");
      el.textContent = text || "";
    };
    $("#acc-tfa-back").onclick = () => {
      _tfaTicket = null;
      tfaForm.style.display = "none";
      $("#acc-login-card").style.display = "";
      msg("");
    };
    /* Seletor de método: o jogador escolhe ONDE recebe o código —
     * app autenticador (TOTP), e-mail ou WhatsApp (telefone verificado). */
    const promptEl = tfaForm.querySelector(".tfa-prompt");
    const TFA_PROMPTS = {
      totp: "Sua conta pede o código do app autenticador.",
      email: "Sua conta pede o código enviado por e-mail.",
      whatsapp: "Sua conta pede o código enviado no WhatsApp.",
    };
    const methodBtns = Array.from(tfaForm.querySelectorAll("#acc-tfa-methods [data-m]"));
    const setMethod = (m) => {
      if (_tfaTicket) _tfaTicket.method = m;
      methodBtns.forEach((b) => b.classList.toggle("is-active", b.dataset.m === m));
      if (promptEl) promptEl.textContent = TFA_PROMPTS[m] || TFA_PROMPTS.totp;
    };
    _tfaSetMethod = setMethod;
    /* Cooldown 60s entre envios (o servidor também rejeita com a msg). */
    const cooldown = (btn, base) => {
      let s = 60;
      btn.dataset.cd = "1"; btn.disabled = true;
      btn.textContent = "Aguarde (" + s + "s)";
      const t = setInterval(() => {
        if (!document.getElementById(btn.id)) { clearInterval(t); return; }
        if (--s <= 0) { clearInterval(t); delete btn.dataset.cd; btn.disabled = false; btn.textContent = base; }
        else btn.textContent = "Aguarde (" + s + "s)";
      }, 1000);
    };
    const emailBtn = $("#acc-tfa-email");
    if (emailBtn) emailBtn.onclick = async () => {
      if (!_tfaTicket || emailBtn.disabled) return;
      emailBtn.disabled = true;
      setStatus("info", "Enviando...");
      try {
        const r = await accountLogin2faEmail(_tfaTicket.tfa);
        if (!r.ok) { setStatus("error", r.msg || "Falha ao enviar."); return; }
        setMethod("email");
        setStatus("success", r.msg + (r.devCode ? " (teste: " + r.devCode + ")" : ""));
        cooldown(emailBtn, "✉ Enviar código por e-mail");
      } finally { if (!emailBtn.dataset.cd) emailBtn.disabled = false; }
    };
    const waBtn = $("#acc-tfa-whatsapp");
    if (waBtn) waBtn.onclick = async () => {
      if (!_tfaTicket || waBtn.disabled) return;
      waBtn.disabled = true;
      setStatus("info", "Enviando no WhatsApp...");
      try {
        const r = await accountLogin2faWhatsapp(_tfaTicket.tfa);
        if (!r.ok) { setStatus("error", r.msg || "Falha ao enviar."); return; }
        setMethod("whatsapp");
        setStatus("success", r.msg + (r.devCode ? " (teste: " + r.devCode + ")" : ""));
        cooldown(waBtn, "💬 Enviar código por WhatsApp");
      } finally { if (!waBtn.dataset.cd) waBtn.disabled = false; }
    };
    /* Aba do método dispara o envio automaticamente (cooldown protege). */
    methodBtns.forEach((b) => b.addEventListener("click", () => {
      if (!_tfaTicket) return;
      setMethod(b.dataset.m);
      if (b.dataset.m === "email" && emailBtn && !emailBtn.disabled) emailBtn.click();
      if (b.dataset.m === "whatsapp" && waBtn && !waBtn.disabled) waBtn.click();
    }));
    tfaForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      const btn = $("#acc-btn-tfa");
      if (!_tfaTicket || btn.disabled) return;
      const code = ($("#acc-tfa-code").value || "").trim();
      if (!/^\d{6}$/.test(code)) { setStatus("error", "Informe o código de 6 dígitos."); return; }
      btn.disabled = true; setStatus("info", "Verificando...");
      const bootGen = ++accountBootGeneration;
      try {
        const result = await accountLogin2fa(_tfaTicket.tfa, code, _tfaTicket.method);
        if (bootGen !== accountBootGeneration) return;
        if (!result.ok) {
          setStatus("error", result.msg || "Código inválido.");
          if (result.expired) { _tfaTicket = null; tfaForm.style.display = "none"; $("#acc-login-card").style.display = ""; }
          return;
        }
        _tfaTicket = null;
        msg(""); showPicker(result.token, result.account, result.characters);
      } finally { btn.disabled = false; }
    });
  })();

  // Sessão existente em refresh: cobre a tela e entra direto no personagem
  // autoload (troca) — nunca mostra o formulário de login no meio.
  const token = sessionToken();
  if (token && acc) {
    let autoId="";try{autoId=sessionStorage.getItem("tibia-idle-online-autoload")||"";}catch(e){}
    if (!autoId) {
      // Instância quebrada com o autoload perdido no caminho: recupera o
      // char do marker — mas só se ainda é o char DESTA sessão (nunca
      // sequestra a entrada de outro personagem da conta).
      try {
        const broken = JSON.parse(localStorage.getItem(BROKEN_INSTANCE_KEY) || "null");
        if (broken && !broken.consumed && broken.charId && sessionCharId() &&
            String(broken.charId) === String(sessionCharId()) &&
            Date.now() - (Number(broken.at) || 0) < BROKEN_INSTANCE_TTL_MS)
          autoId = String(broken.charId);
      } catch (e) { /* marker corrompido */ }
    }
    const bootLoad = typeof isBootLoadingArmed === "function" && isBootLoadingArmed();
    if (autoId || bootLoad) {
      if (typeof showGameLoading === "function")
        showGameLoading(true, (typeof bootLoadingText === "function" && bootLoadingText()) || "Carregando personagem...", 0);
    } else {
      msg("Reconectando...");
    }
    const bootGen=++accountBootGeneration;
    accountMe(token).then((result) => {
      if (bootGen!==accountBootGeneration) return;
      if (result.ok) {
        msg("");if(typeof accountStartSync==="function")accountStartSync(token).catch(()=>{});
        try{sessionStorage.removeItem("tibia-idle-online-autoload");}catch(e){}
        const target=(result.characters||[]).find(c=>String(c.id)===String(autoId));
        /* Troca/retomada de instância: com autoload armado o destino já é
         * conhecido — entra direto. O picker só aparece quando não há
         * alvo (login ou refresh sem instância pendente), nunca no meio
         * da troca (antes exigia a roster cheia: contas com slot livre
         * viam a seleção a cada troca). */
        if(target)enterCharacter(sessionToken()||token,target);
        else {
          if (typeof showGameLoading === "function") showGameLoading(false);
          showPicker(sessionToken()||token, result.account, result.characters || []);
        }
      } else { logoutAccount(); msg("Sessão expirada — faça login novamente."); }
    });
  }
  // Reutilizado pelo botão Trocar personagem no modo online.
  window.openAccountCharacterPicker = async function () {
    const currentToken = sessionToken();
    if (!currentToken) return false;
    const result = await accountMe(currentToken);
    if (!result.ok) { logoutAccount(); return false; }
    showPicker(currentToken, result.account, result.characters || []);
    return true;
  };
  // A janela "Detalhes do personagem" (char-details.js) reutiliza o fluxo
  // completo de entrar/criar personagem da conta — lease, autoload e reload
  // continuam sendo tratados aqui.
  window.accountCharOps = {
    enter: enterCharacter,
    create: showCharacterCreator,
    picker: showPicker,
    logout: logoutAccount,
  };
}
function initLogin() {
  // Boot online-first: o HTML já mostra #account-login. O create local
  // legado (#local-login / "Criar personagem e caçar") nunca entra no
  // primeiro paint — só reaparece se a API de contas não estiver configurada.
  const online = typeof accountApiConfigured === "function" && accountApiConfigured();
  const accLogin = $("#account-login");
  const localLogin = $("#local-login");
  const continueBox = $("#continue-box");
  if (online) {
    if (accLogin) accLogin.style.display = "";
    if (localLogin) { localLogin.style.display = "none"; localLogin.hidden = true; }
    if (continueBox) continueBox.style.display = "none";
    initAccountLogin();
    return;
  }

  // Offline legado: libera o create local; criação pós-login da conta
  // continua em showCharacterCreator (modal), não nesta tela.
  if (accLogin) accLogin.style.display = "none";
  if (localLogin) { localLogin.hidden = false; localLogin.style.display = ""; }

  const saved = load();

  // veio de "Trocar personagem"/"Criar e entrar": entra direto, sem passar
  // pela tela de criação.
  let autoId = null;
  try { autoId = sessionStorage.getItem(AUTOLOGIN_KEY); } catch (e) { autoId = null; }
  if (autoId) {
    try { sessionStorage.removeItem(AUTOLOGIN_KEY); } catch (e) {}
    const roster = readRoster();
    if (roster[autoId] && roster[autoId].p) {
      const target = normalizePlayer(roster[autoId].p);
      target.id = autoId;
      localStorage.setItem(ACTIVE_CHARACTER_KEY, autoId);
      startGame(target);
      return;
    }
  }

  if (saved) {
    $("#continue-box").style.display = "";
    $("#saved-name").textContent = saved.name;
    $("#saved-info").textContent =
      `${vocationName(saved)} · ${typeof t === "function" ? t("login.levelOf") : "nível"} ${saved.level}`;
    $("#btn-continue").addEventListener("click", () => startGame(saved));
  }

  let selVoc = "knight", selSex = "male";
  const vocs = ["knight", "paladin", "druid", "sorcerer", "monk"];
  const outfitOf = (v, s) => {
    const map = { knight: "knight", paladin: "hunter", druid: "summoner",
                  sorcerer: "mage", monk: "monk" };
    return map[v] + "-" + (s === "female" ? "f" : "m");
  };
  function paintVocs() {
    const grid = $("#voc-grid");
    if (!grid) return;
    grid.innerHTML = vocs.map((v) => `
      <div class="voc-card ${v === selVoc ? "sel" : ""}" data-voc="${v}">
        <img src="assets/outfit/${outfitOf(v, selSex)}_s.png" alt="">
        <div class="vn">${VOCATIONS[v].name}</div>
        <div class="vd">${VOCATIONS[v].desc}</div>
      </div>`).join("");
    $$("#voc-grid .voc-card").forEach((c) =>
      c.addEventListener("click", () => { selVoc = c.dataset.voc; paintVocs(); }));
  }
  window.refreshVocGrid = paintVocs;
  paintVocs();

  $$("#local-login [data-sex]").forEach((b) => {
    b.addEventListener("click", () => {
      selSex = b.dataset.sex;
      $$("#local-login [data-sex]").forEach((x) => x.classList.remove("primary"));
      b.classList.add("primary");
      paintVocs();
    });
  });

  const btnCreate = $("#btn-create");
  if (btnCreate) btnCreate.addEventListener("click", () => {
    const name = ($("#char-name").value || "").trim();
    if (name.length < 2) { toast("Digite um nome válido"); return; }
    const p = createCharacter(name, selVoc, selSex);
    startGame(p);
  });

  const charName = $("#char-name");
  if (charName) charName.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && btnCreate) btnCreate.click();
  });
}

document.addEventListener("DOMContentLoaded", () => {
  initTooltip();
  initLogin();
});
