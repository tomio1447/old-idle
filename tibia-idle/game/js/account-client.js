/*
 * account-client.js — cliente da API de contas do Global-Idle (online).
 *
 * Quando ACCOUNT_API_URL está configurado (no topo ou via
 * localStorage["tibia-idle-api"]), o login/criação de personagem passam
 * pelo servidor (MySQL). Sem URL, o jogo continua 100% local (localStorage)
 * como antes — o modo offline não quebra nada.
 *
 * Funções:
 *   accountApiConfigured()        -> bool
 *   accountRegister(login, pass)  -> {ok, msg}
 *   accountLogin(login, pass)     -> {ok, token, account, characters}
 *   accountCreateCharacter(token, name, voc, data)
 *   accountSaveCharacter(token, charId, p)
 *   accountAdminSaveCharacter(token, charId, p)  // grant admin completo
 *   accountAddCoins(token, amount)
 */
"use strict";

/* URL da API de contas. Deixe '' para modo local/offline.
 * Ex.: http://127.0.0.1:3333 */
let ACCOUNT_API_URL = "";
const ACCOUNT_SERVER_CONFIG = (typeof window !== "undefined" &&
  window.GLOBAL_IDLE_SERVER_CONFIG) || { online:false, testServer:false, apiUrl:"" };
try {
  ACCOUNT_API_URL = localStorage.getItem("tibia-idle-api") || "";
} catch (e) { ACCOUNT_API_URL = ""; }
// Test/prod server injeta a origem correta. Nunca deixe um tibia-idle-api
// antigo (outra porta/processo) autenticar numa API e tickar noutra — isso
// produz lease/acquire 401 com a UI ainda "logada".
if (ACCOUNT_SERVER_CONFIG.online) {
  ACCOUNT_API_URL = ACCOUNT_SERVER_CONFIG.apiUrl ||
    (typeof window !== "undefined" && window.location && window.location.origin) ||
    ACCOUNT_API_URL;
}

function accountApiConfigured() {
  return !!ACCOUNT_API_URL;
}

const ONLINE_CHARACTER_CACHE_KEY="tibia-idle-online-character-cache-v1";
function accountCharacterCacheWrite(characters){
  const previous=accountCharacterCacheRead();
  const next=(characters||[]).map((character)=>{
    const old=previous.find((row)=>String(row.id)===String(character.id));
    return old&&(Number(old.saveVersion)||0)>(Number(character.saveVersion)||0)?old:character;
  });
  try{sessionStorage.setItem(ONLINE_CHARACTER_CACHE_KEY,JSON.stringify(next));}catch(e){}
}
function accountCharacterCacheRead(){
  try{const raw=sessionStorage.getItem(ONLINE_CHARACTER_CACHE_KEY);return raw?JSON.parse(raw):[];}catch(e){return [];}
}
function accountCharacterCacheClear(){
  try{sessionStorage.removeItem(ONLINE_CHARACTER_CACHE_KEY);}catch(e){}
  try{ACCOUNT_SAVE_CONFLICTS.clear();}catch(e){}
}

/* Uma sessão inválida é terminal para TODOS os transportes desta aba.
 * Antes cada 401 era tratado isoladamente: SSE abria fallback, party seguia
 * no poll, lease tentava reacquire e o game pedia recovery, produzindo dezenas
 * de requests por minuto com o mesmo token morto. Centralize e execute uma
 * única vez, mas ignore respostas atrasadas de um token anterior após login. */
let ACCOUNT_UNAUTHORIZED_TOKEN="",ACCOUNT_UNAUTHORIZED_RELOAD=null;
function accountInvalidateSession(token,data){
  const presented=String(token||"");if(!presented)return false;
  if(ACCOUNT_UNAUTHORIZED_TOKEN===presented)return true;
  let current="";try{current=sessionStorage.getItem("tibia-idle-token")||"";}catch(e){}
  if(!current||current!==presented)return false;
  ACCOUNT_UNAUTHORIZED_TOKEN=presented;
  if(typeof accountStopSync==="function")accountStopSync();
  if(typeof accountLeaseMarkLost==="function")accountLeaseMarkLost(false);
  ACCOUNT_LEASE.sessionToken="";
  if(typeof partyStopPolling==="function")partyStopPolling();
  accountCharacterCacheClear();
  try{
    sessionStorage.removeItem("tibia-idle-token");
    sessionStorage.removeItem("tibia-idle-account");
    sessionStorage.removeItem("tibia-idle-char");
    sessionStorage.removeItem("tibia-idle-online-autoload");
    sessionStorage.setItem("tibia-idle-session-expired","1");
  }catch(e){}
  const detail={reason:data&&data.error||"UNAUTHORIZED",msg:data&&data.msg||"Sessão expirada"};
  try{window.dispatchEvent(new CustomEvent("tibia-idle-session-invalid",{detail}));}catch(e){}
  if(typeof toast==="function")toast("Sessão online expirada. Entre novamente para retomar a instância.","bad");
  // Reload encerra também callbacks antigos já enfileirados. O checkpoint e a
  // instância autoritativa ficam persistidos; após o login, o runtime retoma.
  if(!ACCOUNT_UNAUTHORIZED_RELOAD&&typeof setTimeout==="function")
    ACCOUNT_UNAUTHORIZED_RELOAD=setTimeout(()=>{
      try{if(typeof location!=="undefined"&&location&&typeof location.reload==="function")location.reload();}catch(e){}
    },250);
  return true;
}

/* Saves online são serializados nesta aba e usam optimistic concurrency.
 * Ao detectar outra sessão, o personagem fica bloqueado até recarregar; sem
 * isso, o autosave seguinte poderia sobrescrever silenciosamente o vencedor. */
let ACCOUNT_SAVE_QUEUE=Promise.resolve(true);
let ACCOUNT_INVENTORY_EPOCH=0,ACCOUNT_SAVE_PENDING=0;
let ACCOUNT_LAST_SAVE_PROMISE=ACCOUNT_SAVE_QUEUE;
const ACCOUNT_SAVE_CONFLICTS=new Set();
function accountMergeCharacterCache(characters){
  const cache=accountCharacterCacheRead();
  let sharedGold=null;
  for(const character of characters||[]){
    const index=cache.findIndex((c)=>String(c.id)===String(character.id));
    if(index>=0)cache[index]=Object.assign({},cache[index],character);
    else cache.push(character);
    const snap=character.snapshot||(()=>{try{return typeof character.data==="string"?JSON.parse(character.data):character.data;}catch(e){return null;}})();
    // O gold pertence à conta (compartilhado). Usa o MÁXIMO entre os
    // snapshots para não regredir com saves antigos de outro personagem.
    if(snap&&snap.gold!==undefined){
      const g=Math.max(0,Math.floor(Number(snap.gold)||0));
      sharedGold=sharedGold!==null?Math.max(sharedGold,g):g;
    }
  }
  if(sharedGold!==null&&typeof accountSetGold==="function")accountSetGold(sharedGold);
  accountCharacterCacheWrite(cache);return cache;
}
function accountQueueSave(task){
  ACCOUNT_INVENTORY_EPOCH++;ACCOUNT_SAVE_PENDING++;
  const run=ACCOUNT_SAVE_QUEUE.catch(()=>false).then(task).finally(()=>{
    ACCOUNT_INVENTORY_EPOCH++;ACCOUNT_SAVE_PENDING--;
  });
  ACCOUNT_SAVE_QUEUE=run.catch(()=>false);ACCOUNT_LAST_SAVE_PROMISE=run;return run;
}
function accountLastSavePromise(){return ACCOUNT_LAST_SAVE_PROMISE.catch(()=>false);}
function accountSaveConflict(ids,characters,message){
  (ids||[]).forEach((id)=>ACCOUNT_SAVE_CONFLICTS.add(String(id)));
  if(characters&&characters.length)accountMergeCharacterCache(characters);
  try{window.dispatchEvent(new CustomEvent("tibia-idle-save-conflict",{detail:{ids:ids||[]}}));}catch(e){}
  if(typeof toast==="function")toast(message||"Save alterado em outra sessão. Recarregue antes de continuar.","bad");
}
async function accountEnsureVersions(token,ids){
  let cache=accountCharacterCacheRead();
  const missing=(ids||[]).some((id)=>{
    const c=cache.find((row)=>String(row.id)===String(id));
    return !c||!Number.isSafeInteger(Number(c.saveVersion))||Number(c.saveVersion)<1;
  });
  if(missing){const fresh=await accountMe(token);if(fresh.ok){cache=fresh.characters||[];accountCharacterCacheWrite(cache);}}
  return cache;
}
function accountSavePayload(p){
  let maxHp=0,maxMp=0;
  try{if(typeof maxStats==="function"&&p){const m=maxStats(p);maxHp=m.hp||0;maxMp=m.mp||0;}}catch(e){}
  return {voc:p&&p.voc||"none",level:p&&p.level||1,data:JSON.stringify(p||{}),
    hp:p&&p.hp||0,mp:p&&p.mp||0,maxHp,maxMp};
}

const ACCOUNT_LEASE_HOLDER_KEY="tibia-idle-lease-holder-v1";
const ACCOUNT_LEASE_TOKEN_KEY="tibia-idle-lease-token-v1";
const ACCOUNT_LEASE_EXPIRY_KEY="tibia-idle-lease-expiry-v1";
let ACCOUNT_LEASE={active:false,token:"",holder:"",expiresAt:0,heldUntil:0,sessionToken:"",
  timer:null,lost:false,authFailUntil:0};
let ACCOUNT_LEASE_INFLIGHT=null;
function accountSessionToken(preferred){
  const presented=String(preferred||"");
  if(presented)return presented;
  try{const stored=sessionStorage.getItem("tibia-idle-token")||"";if(stored)return stored;}catch(e){}
  return String(ACCOUNT_LEASE.sessionToken||"");
}
function accountLeaseMarkUnauthorized(message){
  ACCOUNT_LEASE.authFailUntil=Date.now()+60000;
  ACCOUNT_LEASE.active=false;ACCOUNT_LEASE.lost=true;ACCOUNT_LEASE.expiresAt=0;ACCOUNT_LEASE.heldUntil=0;
  if(ACCOUNT_LEASE.timer){clearTimeout(ACCOUNT_LEASE.timer);ACCOUNT_LEASE.timer=null;}
  accountLeaseClearSecret();
  try{window.dispatchEvent(new CustomEvent("tibia-idle-lease-lost"));}catch(e){}
  return {ok:false,unauthorized:true,lost:true,
    msg:message||"Sessão online expirada. Entre novamente."};
}
function accountLeaseRandom(){
  try{if(crypto&&typeof crypto.randomUUID==="function")return crypto.randomUUID().replace(/-/g,"");}catch(e){}
  return Date.now().toString(36)+Math.random().toString(36).slice(2)+Math.random().toString(36).slice(2);
}
// Novo por documento: reload/aba clonada rotaciona holder no servidor. Mesmo
// que sessionStorage seja copiado, duas páginas nunca renovam o mesmo holder.
const ACCOUNT_LEASE_PAGE_HOLDER=accountLeaseRandom();
let ACCOUNT_LEASE_CHANNEL=null;
function accountLeaseAccountId(){
  try{const raw=sessionStorage.getItem("tibia-idle-account");return raw?String(JSON.parse(raw).id||""):"";}catch(e){return "";}
}
try{
  if(typeof BroadcastChannel!=="undefined"){
    ACCOUNT_LEASE_CHANNEL=new BroadcastChannel("tibia-idle-account-lease-v1");
    ACCOUNT_LEASE_CHANNEL.onmessage=(event)=>{
      const data=event&&event.data||{};
      if(data.type==="acquired"&&data.accountId&&data.accountId===accountLeaseAccountId()&&
         data.holderId!==ACCOUNT_LEASE_PAGE_HOLDER&&ACCOUNT_LEASE.active)
        accountLeaseMarkLost("Outra aba assumiu o controle. A simulação foi pausada.");
    };
  }
}catch(e){ACCOUNT_LEASE_CHANNEL=null;}
function accountLeaseStored(){
  let previousHolder="",token="",expiresAt=0;
  try{
    previousHolder=sessionStorage.getItem(ACCOUNT_LEASE_HOLDER_KEY)||ACCOUNT_LEASE_PAGE_HOLDER;
    token=sessionStorage.getItem(ACCOUNT_LEASE_TOKEN_KEY)||"";
    expiresAt=Number(sessionStorage.getItem(ACCOUNT_LEASE_EXPIRY_KEY)||0);
  }catch(e){previousHolder=ACCOUNT_LEASE_PAGE_HOLDER;}
  return {holder:ACCOUNT_LEASE_PAGE_HOLDER,previousHolder,token,expiresAt};
}
function accountLeaseFields(){
  const stored=accountLeaseStored();
  return {holder_id:ACCOUNT_LEASE.holder||stored.holder,lease_token:ACCOUNT_LEASE.token||stored.token};
}
function accountLeaseApply(token,data){
  const stored=accountLeaseStored();
  ACCOUNT_LEASE.active=true;ACCOUNT_LEASE.lost=false;ACCOUNT_LEASE.heldUntil=0;ACCOUNT_LEASE.authFailUntil=0;
  ACCOUNT_LEASE.sessionToken=token;
  ACCOUNT_LEASE.holder=data.holderId||stored.holder;ACCOUNT_LEASE.token=data.leaseToken;
  ACCOUNT_LEASE.expiresAt=new Date(data.expiresAt).getTime();
  try{
    sessionStorage.setItem(ACCOUNT_LEASE_HOLDER_KEY,ACCOUNT_LEASE.holder);
    sessionStorage.setItem(ACCOUNT_LEASE_TOKEN_KEY,ACCOUNT_LEASE.token);
    sessionStorage.setItem(ACCOUNT_LEASE_EXPIRY_KEY,String(ACCOUNT_LEASE.expiresAt));
  }catch(e){}
  try{if(ACCOUNT_LEASE_CHANNEL)ACCOUNT_LEASE_CHANNEL.postMessage({type:"acquired",
    accountId:accountLeaseAccountId(),holderId:ACCOUNT_LEASE.holder});}catch(e){}
  if(ACCOUNT_LEASE.timer)clearTimeout(ACCOUNT_LEASE.timer);
  ACCOUNT_LEASE.timer=setTimeout(()=>accountRenewLease(token),Math.max(1000,Number(data.renewAfterMs)||30000));
  // Lease (re)adquirido: esconde o banner "sessão perdida" exibido pelo
  // pause (o servidor respondeu — a conexão está viva por definição).
  if(typeof setServerReconnectBanner==="function")setServerReconnectBanner(true);
}
function accountLeaseClearSecret(){
  ACCOUNT_LEASE.token="";
  try{sessionStorage.removeItem(ACCOUNT_LEASE_TOKEN_KEY);sessionStorage.removeItem(ACCOUNT_LEASE_EXPIRY_KEY);}catch(e){}
}
function accountLeaseMarkLost(message,options){
  ACCOUNT_LEASE.active=false;ACCOUNT_LEASE.lost=true;ACCOUNT_LEASE.expiresAt=0;ACCOUNT_LEASE.heldUntil=0;
  if(ACCOUNT_LEASE.timer){clearTimeout(ACCOUNT_LEASE.timer);ACCOUNT_LEASE.timer=null;}
  if(!(options&&options.keepSecret))accountLeaseClearSecret();
  try{window.dispatchEvent(new CustomEvent("tibia-idle-lease-lost"));}catch(e){}
  if(message!==false&&typeof toast==="function")
    toast(message||"Outra aba assumiu o controle. A simulação foi pausada.","bad");
}
function accountLeasePauseHeld(expiresAt,message,silent){
  const until=Math.max(Date.now()+2000,new Date(expiresAt||0).getTime()||Date.now()+10000);
  ACCOUNT_LEASE.active=false;ACCOUNT_LEASE.lost=true;ACCOUNT_LEASE.heldUntil=until;
  if(ACCOUNT_LEASE.timer){clearTimeout(ACCOUNT_LEASE.timer);ACCOUNT_LEASE.timer=null;}
  try{window.dispatchEvent(new CustomEvent("tibia-idle-lease-lost"));}catch(e){}
  if(!silent&&message!==false&&typeof toast==="function")
    toast(message||"Esta conta já está ativa em outra aba ou dispositivo.","bad");
}
function accountLeaseAllowsSimulation(){
  if(!accountApiConfigured())return true;
  return !!(ACCOUNT_LEASE.active&&ACCOUNT_LEASE.token&&Date.now()<ACCOUNT_LEASE.expiresAt);
}
async function accountAcquireLeaseRequest(token,takeover){
  token=accountSessionToken(token);
  if(!token)return accountLeaseMarkUnauthorized("Sessão online ausente. Entre novamente.");
  const stored=accountLeaseStored(),path=takeover?"/api/lease/takeover":"/api/lease/acquire";
  const r=await _api("POST",path,{token,holder_id:stored.holder,
    previous_holder_id:stored.previousHolder,lease_token:stored.token});
  if(r.data.ok){accountLeaseApply(token,r.data);return {ok:true,resumed:!!r.data.resumed};}
  // `_api` encerra globalmente sync/poll/lease em 401. Marque o backoff local
  // para o loop de recovery não martelar /acquire enquanto o reload sobe.
  if(r.code===401)return accountLeaseMarkUnauthorized(r.data.msg);
  return {ok:false,held:r.code===409&&r.data.error==="LEASE_HELD",expiresAt:r.data.expiresAt,
    msg:r.data.msg||"Não foi possível obter o controle da conta.",unauthorized:false};
}
async function accountAcquireLease(token,takeover,options){
  token=accountSessionToken(token);
  if(takeover){
    ACCOUNT_LEASE.heldUntil=0;ACCOUNT_LEASE.authFailUntil=0;
    return accountAcquireLeaseRequest(token,true);
  }
  if(accountLeaseAllowsSimulation())return {ok:true,resumed:true};
  if(ACCOUNT_LEASE.authFailUntil&&Date.now()<ACCOUNT_LEASE.authFailUntil)
    return {ok:false,unauthorized:true,lost:true,msg:"Sessão online expirada. Entre novamente."};
  if(ACCOUNT_LEASE.heldUntil&&Date.now()<ACCOUNT_LEASE.heldUntil)
    return {ok:false,held:true,expiresAt:new Date(ACCOUNT_LEASE.heldUntil).toISOString(),
      msg:"Esta conta já está ativa em outra aba ou dispositivo."};
  if(!token)return accountLeaseMarkUnauthorized("Sessão online ausente. Entre novamente.");
  if(ACCOUNT_LEASE_INFLIGHT)return ACCOUNT_LEASE_INFLIGHT;
  ACCOUNT_LEASE_INFLIGHT=(async()=>{
    try{
      const result=await accountAcquireLeaseRequest(token,false);
      if(result.ok||accountLeaseAllowsSimulation()){ACCOUNT_LEASE.heldUntil=0;return result.ok?result:{ok:true};}
      if(result.held){
        const until=new Date(result.expiresAt||0).getTime();
        ACCOUNT_LEASE.heldUntil=Math.max(Date.now()+2000,until||Date.now()+10000);
        // Lease órfão do MESMO navegador (restart dentro de instância/quest):
        // o takeover retoma o controle em vez de travar no splash com 409.
        // Retry passivo (noTakeover — aba pausada observando o TTL) não pode
        // roubar o lease de um dono legítimo: /takeover é incondicional.
        if(!(options&&options.noTakeover)){
          const taken=await accountAcquireLeaseRequest(token,true);
          if(taken&&taken.ok){ACCOUNT_LEASE.heldUntil=0;return taken;}
        }
      }
      return result;
    }finally{ACCOUNT_LEASE_INFLIGHT=null;}
  })();
  return ACCOUNT_LEASE_INFLIGHT;
}
async function accountRenewLease(token){
  // Soft-pause / SERVIDOR OFF: nunca rearmar o heartbeat. Um fetch em voo
  // que falhava com rede (code 0) antes reprogramava o timer e gerava storm
  // de /lease/renew (401) depois do restart com sessão/lease mortos.
  if(typeof accountServerForcedOffline==="function"&&accountServerForcedOffline())
    return {ok:false,offline:true};
  if(ACCOUNT_LEASE.lost&&!ACCOUNT_LEASE.active)return {ok:false,lost:true};
  token=accountSessionToken(token||ACCOUNT_LEASE.sessionToken);const fields=accountLeaseFields();
  if(!token||!fields.lease_token)return {ok:false};
  // skipInvalidate: 401 de renew após restart não deve apagar a sessão e
  // disparar reload automático — alinha com o banner Reconnect. Acquire no
  // reconnect (ou outro endpoint autenticado) ainda invalida se a sessão
  // estiver de fato morta.
  const r=await _api("POST","/api/lease/renew",Object.assign({token},fields),null,{skipInvalidate:true});
  if(r.data.ok){
    if(typeof accountServerForcedOffline==="function"&&accountServerForcedOffline())
      return {ok:false,offline:true};
    accountLeaseApply(token,r.data);return {ok:true};
  }
  if(r.code===0){
    if((typeof accountServerForcedOffline==="function"&&accountServerForcedOffline())||
       ACCOUNT_LEASE.lost||!ACCOUNT_LEASE.active)return {ok:false,offline:true};
    if(Date.now()<ACCOUNT_LEASE.expiresAt){
      if(ACCOUNT_LEASE.timer)clearTimeout(ACCOUNT_LEASE.timer);
      ACCOUNT_LEASE.timer=setTimeout(()=>accountRenewLease(token),5000);return {ok:false,retry:true};
    }
  }
  if(r.code===401){
    // Não use authFailUntil aqui: o banner Reconnect precisa reassumir o
    // lease imediatamente. Sessão realmente morta cai no acquire→invalidate.
    ACCOUNT_LEASE.active=false;ACCOUNT_LEASE.lost=true;ACCOUNT_LEASE.expiresAt=0;ACCOUNT_LEASE.heldUntil=0;
    if(ACCOUNT_LEASE.timer){clearTimeout(ACCOUNT_LEASE.timer);ACCOUNT_LEASE.timer=null;}
    accountLeaseClearSecret();
    try{window.dispatchEvent(new CustomEvent("tibia-idle-lease-lost"));}catch(e){}
    if(typeof accountForceServerDisconnect==="function")
      accountForceServerDisconnect("session");
    if(typeof toast==="function")
      toast(r.data.msg||"Controle online expirado. Use Reconectar.","bad");
    return {ok:false,unauthorized:true,lost:true,msg:r.data.msg||"Sessão online expirada. Entre novamente."};
  }
  accountLeaseMarkLost(r.data.msg);return {ok:false,lost:true};
}
async function accountEnsureLease(token,options){
  if(accountLeaseAllowsSimulation())return {ok:true};
  const acquired=await accountAcquireLease(token,false,options);
  if(acquired.ok||accountLeaseAllowsSimulation())return {ok:true,resumed:!!(acquired&&acquired.resumed)};
  // A recuperação automática roda periodicamente. Se outra aba é a dona
  // legítima, mantenha esta pausada sem apagar o segredo nem repetir o toast.
  if(acquired.held&&!ACCOUNT_LEASE.lost)
    accountLeasePauseHeld(acquired.expiresAt,acquired.msg,options&&options.silent);
  return acquired;
}
async function accountReleaseLease(token){
  const fields=accountLeaseFields();
  if(token&&fields.lease_token)await _api("POST","/api/lease/release",Object.assign({token},fields));
  accountLeaseMarkLost(false);ACCOUNT_LEASE.lost=false;ACCOUNT_LEASE.heldUntil=0;
}

let ACCOUNT_INSTANCE={id:"",version:0,status:null};
let ACCOUNT_INSTANCE_EPOCH=0,ACCOUNT_INSTANCE_CAN_CREATE=false;
/* Última rejeição definitiva de um PUT de create (403/pending irrecuperável).
 * O loop de confirmação da entrada de boss/hunt aborta e devolve o erro real
 * ao jogador em vez de esperar o watchdog genérico de 45s. */
let ACCOUNT_INSTANCE_CREATE_REJECT="";
function accountInstanceCreateRejection(){return ACCOUNT_INSTANCE_CREATE_REJECT;}
let ACCOUNT_INSTANCE_QUEUE=Promise.resolve(true);
let ACCOUNT_INSTANCE_LAST_PROMISE=ACCOUNT_INSTANCE_QUEUE;
function accountQueueInstance(task){
  ACCOUNT_INVENTORY_EPOCH++;ACCOUNT_SAVE_PENDING++;
  const run=ACCOUNT_INSTANCE_QUEUE.catch(()=>false).then(task).finally(()=>{
    ACCOUNT_INVENTORY_EPOCH++;ACCOUNT_SAVE_PENDING--;
  });
  ACCOUNT_INSTANCE_QUEUE=run.catch(()=>false);ACCOUNT_INSTANCE_LAST_PROMISE=run;return run;
}
function accountLastInstancePromise(){return ACCOUNT_INSTANCE_LAST_PROMISE.catch(()=>false);}
function accountInstanceActive(){return !!(ACCOUNT_INSTANCE.id&&ACCOUNT_INSTANCE.status==="active");}
/* True enquanto a aba acabou de pedir uma instância nova e o PUT ainda não
 * confirmou id/status=active. Recovery/SSE "ended" não podem derrubar a arena. */
function accountInstanceCreating(){
  return !!(ACCOUNT_INSTANCE_CAN_CREATE&&!accountInstanceActive());
}
function accountInstanceApply(instance){
  if(!instance){ACCOUNT_INSTANCE={id:"",version:0,status:null};ACCOUNT_INSTANCE_CAN_CREATE=false;return;}
  ACCOUNT_INSTANCE={id:String(instance.id||""),version:Number(instance.version)||0,status:instance.status||"active",
    kind:String(instance.kind||"")||null,
    huntId:String(instance.huntId||"")||null,
    bossId:String(instance.bossId||"")||null};
  ACCOUNT_INSTANCE_CAN_CREATE=false;
}
/* A linha remota precisa descrever o combate que a aba está rodando. Durante
 * a transição hunt→boss (end enfileirado, create em voo) um GET concorrente
 * ainda enxerga a linha anterior: vinculá-la fazia o save seguinte sair como
 * checkpoint DELA — o estado do boss era escrito dentro da hunt (monstros
 * "teleportando" e o boss nunca nascia). */
function accountRemoteInstanceMatchesCombat(inst){
  const c=typeof G!=="undefined"&&G&&G.combat;
  if(!c||!inst)return true;
  const instBoss=String(inst.bossId||""),instHunt=String(inst.huntId||"");
  const localBoss=String(c.boss&&c.boss.id||""),localHunt=String(c.huntId||"");
  if(instBoss)return instBoss===localBoss;
  if(instHunt)return instHunt===localHunt;
  return true;
}
function accountBeginInstance(){ACCOUNT_INSTANCE_EPOCH+=1;ACCOUNT_INSTANCE_CAN_CREATE=true;ACCOUNT_INSTANCE_CREATE_REJECT="";}
async function accountLoadInstance(token){
  // Consulte antes de tickar: uma conta sem instância ativa deve receber 200
  // com null, não provocar o 410 esperado de /tick no console do navegador.
  const activeChar=typeof sessionCharId==="function"?sessionCharId():"";
  let r=await _api("GET","/api/instance?char_id="+encodeURIComponent(activeChar||""),null,token);
  if(!r.data.ok)return {ok:false,msg:r.data.msg||"Falha ao carregar instância"};
  if(!r.data.instance){
    // Create em voo (transição hunt→boss): o "null" é só a janela entre o end
    // e o create enfileirados — limpar CAN_CREATE cancelaria esse PUT.
    if(ACCOUNT_INSTANCE_CAN_CREATE)ACCOUNT_INSTANCE={id:"",version:0,status:null};
    else accountInstanceApply(null);
    return {ok:true,instance:null,lastStatus:r.data.lastStatus||null};
  }
  if(!accountRemoteInstanceMatchesCombat(r.data.instance)){
    // Linha da geração anterior ainda ativa no servidor: vinculá-la faria o
    // create seguinte ser aceito como checkpoint dela, corrompendo o boss.
    return {ok:true,instance:null,stale:true,meta:r.data.instance,
      lastStatus:r.data.instance.status||"active"};
  }
  accountInstanceApply(r.data.instance);
  const viewerMember=!!(r.data.instance.state&&Array.isArray(r.data.instance.state.members)&&
    r.data.instance.state.members.some((member)=>String(member.id)===String(activeChar)));
  if(accountLeaseAllowsSimulation()&&viewerMember){
    const tick=await _api("POST","/api/instance/tick",Object.assign({token,char_id:activeChar||null,
      expected_version:ACCOUNT_INSTANCE.version,visual_state:accountAuthorityVisualState()},accountLeaseFields()));
    if(tick.data&&tick.data.ok){if(tick.data.characters)accountMergeCharacterCache(tick.data.characters);
      accountInstanceApply(tick.data.instance||null);
      // A resposta do debate NÃO é limpa aqui: este tick pode não ter
      // carregado a resposta (corrida — o visual_state foi montado antes do
      // clique) e o servidor só a julga quando o debate processa. A limpeza
      // acontece no applyOnlineAuthorityState ao ver o debate sem pending.
      return {ok:true,instance:tick.data.instance&&tick.data.instance.state||null,
        meta:tick.data.instance||null,lastStatus:tick.data.instance?null:"ended"};}
    // Em caso de corrida com worker/SSE, use o snapshot GET já validado; a
    // próxima sincronização reconciliará a versão sem erro destrutivo.
  }
  return {ok:true,instance:r.data.instance.state||null,meta:r.data.instance};
}
function accountNormalizeInstanceMembers(state){
  if(!state||!Array.isArray(state.members)||!state.members.length)return state;
  state.state=state.state&&typeof state.state==="object"?state.state:{};
  const visual=new Map();
  for(const ent of Array.isArray(state.state.players)?state.state.players:[]){
    if(!ent)continue;const id=String(ent.id!==undefined?ent.id:(ent.p&&ent.p.id));
    if(id&&!visual.has(id))visual.set(id,ent);
  }
  state.state.players=state.members.map((member)=>{
    const id=String(member.id),ent=Object.assign({},visual.get(id)||{id});
    ent.id=id;ent.p=member.p;return ent;
  });
  return state;
}
function accountSaveInstance(token,state){
  const epoch=ACCOUNT_INSTANCE_EPOCH;state=accountNormalizeInstanceMembers(state);
  return (async()=>{
    // Grants admin (e outros PUTs) podem estar na fila de save: espere ANTES
    // de entrar na fila de instância para prepareInstanceState ler o snapshot
    // MySQL atualizado. Task enfileirado aguardando o rabo da fila oposta
    // fecha espera circular (save espera instância, instância espera save) e
    // congela as duas — o PUT create do boss nunca saía do navegador.
    if(typeof accountLastSavePromise==="function")await accountLastSavePromise();
    return accountQueueInstance(async()=>{
    if(epoch!==ACCOUNT_INSTANCE_EPOCH||!state)return false;
    const isCreate=ACCOUNT_INSTANCE.status!=="active"&&ACCOUNT_INSTANCE_CAN_CREATE;
    // O lease pode piscar durante a troca de geração (end→create): um create
    // que ainda é a geração atual espera o lease voltar em vez de morrer na
    // fila — a arena órfã derrubava o jogador no watchdog de 45s. Ticks e
    // checkpoints atrás deste task também seriam no-ops sem lease.
    if(!accountLeaseAllowsSimulation()){
      if(!isCreate)return false;
      const leaseDeadline=Date.now()+8000;
      while(!accountLeaseAllowsSimulation()&&Date.now()<leaseDeadline&&
            epoch===ACCOUNT_INSTANCE_EPOCH&&ACCOUNT_INSTANCE_CAN_CREATE)
        await new Promise((resolve)=>setTimeout(resolve,250));
      if(!accountLeaseAllowsSimulation()||epoch!==ACCOUNT_INSTANCE_EPOCH||
         !ACCOUNT_INSTANCE_CAN_CREATE){
        console.warn("[instance] create adiado: lease indisponível");return false;}
    }
    if(ACCOUNT_INSTANCE.status!=="active"&&!ACCOUNT_INSTANCE_CAN_CREATE){
      // Um apply(null) concorrente zerou o CAN_CREATE — a geração morreu; o
      // loop de confirmação da entrada enfileira uma nova se a luta seguir.
      console.warn("[instance] create drop: CAN_CREATE zerado por apply concorrente");
      return false;
    }
    // A linha vinculada precisa descrever o combate sendo salvo. Se um GET
    // concorrente a reatou a outra instância (a hunt que está sendo
    // encerrada, por ex.), o PUT sai como CREATE — nunca como checkpoint
    // dela, que gravaria o estado do boss dentro da linha errada.
    const boundOk=ACCOUNT_INSTANCE.status==="active"&&ACCOUNT_INSTANCE.id&&
      String(ACCOUNT_INSTANCE.bossId||"")===String(state.bossId||"")&&
      String(ACCOUNT_INSTANCE.huntId||"")===String(state.huntId||"");
    const r=await _api("PUT","/api/instance",Object.assign({token,char_id:state.activeCharacterId||
      (typeof sessionCharId==="function"?sessionCharId():null),instance_id:boundOk?ACCOUNT_INSTANCE.id:null,
      expected_version:boundOk?ACCOUNT_INSTANCE.version:0,state},accountLeaseFields()));
    if(isCreate&&r.data.pending){
      // "Aguardando a instância do líder": convidado de party sem sala
      // compartilhada — a vinculação vem do GET/tick, não deste PUT. Não
      // aplique null (mataria o CAN_CREATE e desarmaria a entrada).
      console.warn("[instance] create pendente — aguardando instância do líder");
      return false;
    }
    if(r.data.ok){ACCOUNT_INSTANCE_CREATE_REJECT="";accountInstanceApply(r.data.instance);return true;}
    if(r.code===423)accountLeaseMarkLost(r.data.msg);
    if(r.code===409){
      const prevInstanceId=String(ACCOUNT_INSTANCE.id||"");
      accountInstanceApply(r.data.instance||null);
      try{window.dispatchEvent(new CustomEvent("tibia-idle-instance-conflict"));}catch(e){}
      /* Create recusado porque a row ANTIGA segue 'active' (o end anterior
       * apanhou 409 e foi abandonado): sem encerrá-la, todo create seguinte
       * apanha 409 para sempre — ping-pong de ~45s até o watchdog. O apply
       * acima vinculou a row velha com a version fresca; encerra-a com o
       * end (que agora retenta em conflito) e a próxima geração cria limpo. */
      if(isCreate&&r.data.instance&&String(r.data.instance.status||"")==="active"&&
         typeof accountEndInstance==="function")
        accountEndInstance(token,"replaced-stale").catch(()=>{});
      else if(typeof toast==="function"){
        /* Conflito de VERSION na MESMA row ainda ativa é corrida rotineira:
         * o tick autoritativo bumpou a version entre o último apply e este
         * checkpoint (ex.: o boss materializou no spawn) — o apply acima já
         * trouxe a version fresca e o próximo PUT passa. "Outra sessão" só
         * se a row trocou de id ou morreu — aí sim é conflito real. */
        const routineRace=r.data.instance&&prevInstanceId&&
          String(r.data.instance.id||"")===prevInstanceId&&
          String(r.data.instance.status||"")==="active";
        if(!routineRace)toast(r.data.msg||"A instância foi alterada em outra sessão.","bad");
      }
    }else if(isCreate&&r.code&&r.code!==0){
      // Erro definitivo no create (party estrangeira, requisito, estado
      // inválido): retry não resolve — o loop de confirmação aborta com a
      // mensagem real em vez do timeout genérico de 45s.
      ACCOUNT_INSTANCE_CREATE_REJECT=r.data.msg||"O servidor recusou a instância.";
      console.warn("[instance] create rejeitado",r.code,r.data.error||"",r.data.msg||"");
    }else if(typeof console!=="undefined"){
      console.warn("[instance] save recusado",r.code,r.data.error||"",r.data.msg||"");
    }
    return false;
    });
  })();
}
/* Posições são apenas apresentação/predição: HP, alcance e dano continuam
 * autoritativos. Enviá-las no tick mantém projéteis, efeitos e floaters junto
 * das entidades que o grid local está animando, sem persistir o combate todo. */
function accountAuthorityVisualState(){
  const combat=typeof G!=="undefined"&&G&&G.combat;if(!combat)return null;
  const gw=Number(combat.gridW)||(typeof GRID_W!=="undefined"?GRID_W:30);
  const gh=Number(combat.gridH)||(typeof GRID_H!=="undefined"?GRID_H:30);
  const collect=(list,limit,kind)=>{
    const out=[];
    for(const ent of Array.isArray(list)?list:[]){
      if(!ent||out.length>=limit)break;
      const liveP=ent.p||(typeof G!=="undefined"&&G&&G.combat&&G.combat.player===ent&&G.p)||null;
      const id=String(ent.id!==undefined&&ent.id!==null&&ent.id!==""?ent.id:
        (liveP&&liveP.id)||(typeof G!=="undefined"&&G&&G.p&&G.p.id)||"");
      if(ent.x===null||ent.x===undefined||ent.y===null||ent.y===undefined)continue;
      const x=Number(ent.x),y=Number(ent.y);if(!id||!Number.isFinite(x)||!Number.isFinite(y))continue;
      const visual={id,x,y},cx=ent.cx===null||ent.cx===undefined?NaN:Number(ent.cx),
        cy=ent.cy===null||ent.cy===undefined?NaN:Number(ent.cy);
      if(Number.isFinite(cx))visual.cx=Math.round(cx);if(Number.isFinite(cy))visual.cy=Math.round(cy);
      // Servidor só aceita SQM. Nunca mandar x/y interpolados (micro-passo).
      if(Number.isFinite(visual.cx)&&gw>0)visual.x=(visual.cx+.5)/gw;
      if(Number.isFinite(visual.cy)&&gh>0)visual.y=(visual.cy+.5)/gh;
      const activeId=typeof sessionCharId==="function"?String(sessionCharId()||""):"";
      const isSelf=kind==="player"&&(!activeId||id===activeId||
        (typeof G!=="undefined"&&G&&G.p&&String(G.p.id)===id));
      // PvP: marca o char realmente pilotado — os demais da conta são IA.
      if(isSelf)visual.self=1;
      const cfgSrc=isSelf&&liveP&&liveP.config?liveP:(isSelf&&typeof G!=="undefined"&&G&&G.p&&G.p.config?G.p:null);
      if(isSelf&&cfgSrc&&cfgSrc.config&&Array.isArray(cfgSrc.config.combo))visual.combo=cfgSrc.config.combo;
      if(isSelf&&cfgSrc&&cfgSrc.stances&&typeof cfgSrc.stances==="object")visual.stances=cfgSrc.stances;
      /* Envia as demais configurações do Helper a cada tick para que mudanças
       * durante o combate online passem a valer na autoridade sem precisar
       * sair para o templo. Campos já transmitidos por combo/stances/challenge
       * são omitidos para evitar conflito/sanitização duplicada. */
      if(isSelf&&cfgSrc&&cfgSrc.config&&typeof HELPER_PRESET_CONFIG_FIELDS!=="undefined"&&
         typeof helperPresetClone==="function"){
        const cfg={},skip={combo:1,stances:1,autoWalk:1,attackMode:1,kiteDistance:1,
          exetaRes:1,exetaAmpRes:1};
        for(const k of HELPER_PRESET_CONFIG_FIELDS){
          if(skip[k])continue;
          if(cfgSrc.config[k]!==undefined)cfg[k]=helperPresetClone(cfgSrc.config[k]);
        }
        /* pouchAutoSell e cia.: configs fora do Helper que a autoridade
         * precisa ver ao vivo (o autoseller do servidor vende mesmo com o
         * cliente desligado se o flag não chegar no tick). */
        if(typeof AUTHORITY_CONFIG_EXTRA_FIELDS!=="undefined"&&
           Array.isArray(AUTHORITY_CONFIG_EXTRA_FIELDS)){
          for(const k of AUTHORITY_CONFIG_EXTRA_FIELDS){
            if(cfgSrc.config[k]!==undefined)cfg[k]=helperPresetClone(cfgSrc.config[k]);
          }
        }
        if(Object.keys(cfg).length)visual.cfg=cfg;
      }
      /* Presets do Helper são salvos no personagem, mas a autoridade só os
       * conhece pelo snapshot do início da instância. Sem espelhá-los aqui,
       * um preset criado em combate some quando o tick regrava item.p. */
      if(isSelf&&cfgSrc&&typeof helperPresetClone==="function"){
        if(Array.isArray(cfgSrc.helperPresets))visual.helperPresets=helperPresetClone(cfgSrc.helperPresets);
        visual.helperActivePreset=cfgSrc.helperActivePreset?String(cfgSrc.helperActivePreset):null;
        /* Wheel of Destiny é preferência do cliente (como presets): sem o
         * espelho, a instância regrava a roda antiga no save e os pontos
         * alocados em combate "somem" no fim da hunt. */
        if(cfgSrc.wheel&&typeof cfgSrc.wheel==="object")visual.wheel=helperPresetClone(cfgSrc.wheel);
        /* Imbuements idem: o apply é client-side — sem o espelho a
         * instância não vê o imbue novo (bônus não proca na autoridade)
         * e a extração regrava a lista antiga. */
        if(cfgSrc.imbuements&&typeof cfgSrc.imbuements==="object")
          visual.imbuements=helperPresetClone(cfgSrc.imbuements);
      }
      if(cfgSrc&&cfgSrc.config){
        /* Modo de hunt é por personagem: nunca herda combat.huntMode (é o
         * modo do último char pilotado — gravava o modo de um no config
         * do outro via challenge.huntMode). */
        const mode=cfgSrc.config.attackMode||"kiting";
        visual.autoWalk=typeof playerAutoWalkOn==="function"?playerAutoWalkOn(cfgSrc):cfgSrc.config.autoWalk!==false;
        if(typeof vipManualControlAllowed==="function"&&!vipManualControlAllowed()){
          visual.autoWalk=true;
        }
        let dir=typeof combatKeyDir==="function"?combatKeyDir((typeof G!=="undefined"&&G.walkKeys)||{}):null;
        // Clique no chão: transforma walkGoal em 1 passo para a autoridade.
        if(!visual.autoWalk&&isSelf&&!dir&&ent.walkGoal&&Number.isFinite(ent.walkGoal.cx)&&Number.isFinite(ent.walkGoal.cy)
          &&Number.isFinite(Number(ent.cx))&&Number.isFinite(Number(ent.cy))){
          if(ent.cx===ent.walkGoal.cx&&ent.cy===ent.walkGoal.cy)ent.walkGoal=null;
          else{
            const dx=Math.max(-1,Math.min(1,Math.sign(ent.walkGoal.cx-ent.cx)));
            const dy=Math.max(-1,Math.min(1,Math.sign(ent.walkGoal.cy-ent.cy)));
            if(dx||dy)dir={dx,dy};
          }
        }
        if(!visual.autoWalk&&isSelf&&dir)visual.walkIntent={dx:dir.dx,dy:dir.dy};
        visual.challenge={
          res:!!cfgSrc.config.exetaRes,amp:!!cfgSrc.config.exetaAmpRes,
          box:mode==="box",
          huntMode:mode==="box"||mode==="safe"||mode==="kiting"?mode:"kiting",
          kiteDistance:Math.max(1,Math.min(5,Number(cfgSrc.config.kiteDistance)||3))};
      }
      out.push(visual);
    }
    return out;
  };
  let players=Array.isArray(combat.players)&&combat.players.length?combat.players:(combat.player?[combat.player]:[]);
  // Batalha PvP: a instância tem os chars das duas guilds — a aba só envia
  // os da própria conta (o servidor descarta os demais e limita a 8).
  const pvpAccId=combat.pvpBattle&&typeof sessionAccount==="function"&&sessionAccount()?Number(sessionAccount().id):0;
  if(pvpAccId)players=players.filter((ent)=>Number(ent&&(ent.accountId||(ent.p&&ent.p.accountId)))===pvpAccId);
  const out={players:collect(players,8,"player"),mobs:collect(combat.mobs,64,"mob")};
  // Clique num inimigo: alvo do time inteiro (vai no char pilotado — self).
  if(pvpAccId&&out.players.length&&combat._pvpTeamTarget!==undefined){
    const selfV=out.players.find((v)=>v.self)||out.players[0];
    selfV.teamTarget=combat._pvpTeamTarget?String(combat._pvpTeamTarget):"";
  }
  // TARGET CALL global (hunts/bosses/quests): monstro clicado vai no self
  // — a autoridade marca auth.manualTarget para a instância inteira.
  if(!pvpAccId&&out.players.length&&combat._mobTarget!==undefined){
    const selfV=out.players.find((v)=>v.self)||out.players[0];
    selfV.mobTarget=combat._mobTarget?String(combat._mobTarget):"";
  }
  if(pvpAccId){
    // TARGET OFF: desliga magias/runes de ataque de TODOS os chars da
    // conta — a sequência de cooldowns fica livre pra Magic Wall.
    for(const v of out.players)v.pvpAtk=combat._pvpAttackOff?0:1;
    // Controle por personagem (painel PvP): chase/prioridade/equip de cada
    // auxiliar viaja na própria entrada visual — a autoridade aplica por id.
    const ctrls=combat._pvpCharCtrl||{};
    for(const v of out.players){const cc=ctrls[String(v.id)];
      if(cc)v.pvpCtrl={chase:cc.chase===false?0:1,mode:String(cc.mode||"sd")};}
    // Controles de chars FORA da conta (AFKs do time no painel): viajam
    // num mapa — o servidor só aplica em AI_HARD do mesmo time.
    if(out.players.length){
      const foreign=Object.keys(ctrls).filter((id)=>
        !out.players.some((v)=>String(v.id)===id));
      if(foreign.length){
        const selfV=out.players.find((v)=>v.self)||out.players[0];
        selfV.pvpCtrlMap={};
        for(const id of foreign){const cc=ctrls[id];
          selfV.pvpCtrlMap[id]={chase:cc.chase===false?0:1,mode:String(cc.mode||"sd")};}
      }
    }
    // WALL: mira resolvida em célula — a autoridade escolhe o caster.
    if(combat._pvpWallTarget&&out.players.length){
      const w=combat._pvpWallTarget;
      const selfV=out.players.find((v)=>v.self)||out.players[0];
      selfV.wallTarget={cx:w.cx,cy:w.cy};
      const done=((combat.pvpBattle&&combat.pvpBattle.walls)||[])
        .some((x)=>x&&x.cx===w.cx&&x.cy===w.cy);
      if(done||Date.now()-(Number(w.at)||0)>6000)combat._pvpWallTarget=null;
    }
    // REGROUP: chamada one-shot — sai no próximo tick e limpa (o
    // cooldown fica no servidor; aqui só disparamos a ordem).
    if(combat._pvpRegroup&&out.players.length){
      const selfV=out.players.find((v)=>v.self)||out.players[0];
      selfV.pvpRegroup=1;
      combat._pvpRegroup=0;
    }
    // PUSH (drag): intent persistente — vai no char pilotado até a
    // autoridade executar/cancelar (pvp-push / pvp-push-fail limpam
    // combat._pvpPush no cliente). O servidor substitui o pendente se
    // chegar um novo drag (setNextActionPushTask).
    if(combat._pvpPush&&out.players.length){
      const pp=combat._pvpPush;
      const selfV=out.players.find((v)=>v.self)||out.players[0];
      selfV.push={id:String(pp.id),cx:pp.cx,cy:pp.cy};
    }
  }
  // Dança da Scarlett: fila de intents (vários press entre ticks não se
  // sobrescrevem mais — o servidor julga um a um na ordem).
  if(Array.isArray(combat._scarlettPendingDirs)&&combat._scarlettPendingDirs.length){
    out.scarlettIntents=combat._scarlettPendingDirs.splice(0,8).map((it)=>{
      const o={dir:String(it&&it.dir||"")};
      const pa=Number(it&&it.pressAuth);
      if(Number.isFinite(pa))o.pressAuth=pa;
      return o;
    }).filter((o)=>o.dir);
    if(!out.scarlettIntents.length)delete out.scarlettIntents;
    combat._scarlettPendingDir=null;
    combat._scarlettPendingAt=0;
    combat._scarlettPendingPressAuth=null;
  }else if(combat._scarlettPendingDir){
    const intent={dir:String(combat._scarlettPendingDir)};
    const pressAuth=Number(combat._scarlettPendingPressAuth);
    if(Number.isFinite(pressAuth))intent.pressAuth=pressAuth;
    out.scarlettIntent=intent;
    combat._scarlettPendingDir=null;
    combat._scarlettPendingAt=0;
    combat._scarlettPendingPressAuth=null;
  }
  if(combat._spitePendingBubble!==undefined&&combat._spitePendingBubble!==null||combat._spitePendingStomp){
    out.spiteIntent={};
    if(combat._spitePendingStomp)out.spiteIntent.stomp=true;
    if(combat._spitePendingBubble!==undefined&&combat._spitePendingBubble!==null)
      out.spiteIntent.bubble=Number(combat._spitePendingBubble);
    combat._spitePendingBubble=null;combat._spitePendingBubbleAt=0;
    combat._spitePendingStomp=false;combat._spitePendingStompAt=0;
  }
  if(combat._malicePendingMoves&&Array.isArray(combat._malicePendingMoves)&&combat._malicePendingMoves.length){
    const moves=combat._malicePendingMoves.splice(0,Math.min(16,combat._malicePendingMoves.length))
      .map((m)=>({x:Math.floor(Number(m&&m.x)),y:Math.floor(Number(m&&m.y))}))
      .filter((m)=>Number.isFinite(m.x)&&Number.isFinite(m.y));
    if(moves.length)out.maliceIntent={moves:moves};
    if(!combat._malicePendingMoves.length)combat._malicePendingMoveAt=0;
  }else if(combat._malicePendingMove&&typeof combat._malicePendingMove==="object"){
    out.maliceIntent={x:Number(combat._malicePendingMove.x),y:Number(combat._malicePendingMove.y)};
    combat._malicePendingMove=null;combat._malicePendingMoveAt=0;
  }
  if(combat._megaPendingIntents&&Array.isArray(combat._megaPendingIntents)&&combat._megaPendingIntents.length){
    const queued=combat._megaPendingIntents.splice(0,Math.min(16,combat._megaPendingIntents.length))
      .map((intent)=>Object.assign({},intent))
      .filter((intent)=>intent&&intent.kind);
    for(const intent of queued){
      if(!intent.playerId&&typeof sessionCharId==="function")
        intent.playerId=String(sessionCharId()||"");
    }
    if(queued.length===1)out.megaIntent=queued[0];
    else if(queued.length>1){out.megaIntent=queued[0];out.megaIntents=queued.slice(1);}
    combat._megaPendingIntent=null;
  }else if(combat._megaPendingIntent&&typeof combat._megaPendingIntent==="object"){
    out.megaIntent=Object.assign({},combat._megaPendingIntent);
    if(!out.megaIntent.playerId&&typeof sessionCharId==="function")
      out.megaIntent.playerId=String(sessionCharId()||"");
    combat._megaPendingIntent=null;
  }else if(combat._megaPendingMove&&typeof combat._megaPendingMove==="object"){
    out.megaIntent={x:Number(combat._megaPendingMove.x),y:Number(combat._megaPendingMove.y)};
    combat._megaPendingMove=null;combat._megaPendingMoveAt=0;
  }

  return out;
}
function accountTickInstance(token){
  return accountQueueInstance(async()=>{
    if(!accountLeaseAllowsSimulation()||!ACCOUNT_INSTANCE.id||ACCOUNT_INSTANCE.status!=="active")return {ok:false};
    const r=await _api("POST","/api/instance/tick",Object.assign({token,
      char_id:typeof sessionCharId==="function"?sessionCharId():null,
      expected_version:ACCOUNT_INSTANCE.version,visual_state:accountAuthorityVisualState()},accountLeaseFields()));
    if(r.data.ok){accountInstanceApply(r.data.instance);if(r.data.characters)accountMergeCharacterCache(r.data.characters);
      // A resposta do debate NÃO é limpa aqui: este tick pode não ter
      // carregado a resposta (corrida — o visual_state foi montado antes do
      // clique) e o servidor só a julga quando o debate processa. A limpeza
      // acontece no applyOnlineAuthorityState ao ver o debate sem pending.
      return {ok:true,state:r.data.instance&&r.data.instance.state,terminalReason:r.data.terminalReason||null,
        elapsed:r.data.elapsed||0,version:ACCOUNT_INSTANCE.version,instanceId:ACCOUNT_INSTANCE.id};}
    if(r.code===423)accountLeaseMarkLost(r.data.msg);
    if(r.data.instance)accountInstanceApply(r.data.instance);
    return {ok:false,error:r.data.error};
  });
}
/* Canal leve de intents do combate online (~300ms): leva só visual_state —
 * poses, alvos, QTEs, controles PvP. O pump do servidor consome a fila no
 * próximo avanço; o tick HTTP ficou só para reconciliação (~2s). Corrente
 * própria de promises (fora de accountQueueInstance): preserva a ordem de
 * chegada dos intents sem disputar fila com o tick pesado. */
let ACCOUNT_INTENT_CHAIN=Promise.resolve();
function accountInstanceIntent(token){
  ACCOUNT_INTENT_CHAIN=ACCOUNT_INTENT_CHAIN.catch(()=>{}).then(async()=>{
    if(!accountLeaseAllowsSimulation()||!ACCOUNT_INSTANCE.id||ACCOUNT_INSTANCE.status!=="active")return {ok:false};
    const r=await _api("POST","/api/instance/intent",Object.assign({token,
      char_id:typeof sessionCharId==="function"?sessionCharId():null,
      visual_state:accountAuthorityVisualState()},accountLeaseFields()));
    if(r.code===423)accountLeaseMarkLost(r.data.msg);
    return {ok:!!r.data.ok};
  });
  return ACCOUNT_INTENT_CHAIN;
}
function accountClaimRewardChest(token,charId,opts){
  opts=opts||{};
  return accountQueueSave(async()=>{
    const id=String(charId||"");
    const cache=await accountEnsureVersions(token,[id]);
    const summary=cache.find((c)=>String(c.id)===id);
    const body=Object.assign({
      token,char_id:Number(charId),
      expected_version:Number(summary&&summary.saveVersion)||0,
      bundleId:opts.bundleId||null,slug:opts.slug||null,all:!!opts.all,discard:!!opts.discard,
    },accountLeaseFields());
    const r=await _api("POST","/api/reward/claim",body);
    if(r.data.ok){
      if(r.data.character)accountMergeCharacterCache([r.data.character]);
      accountMaybeApplyShared(r.data);
      return {ok:true,rewardChest:r.data.rewardChest||{},rewardChestBundles:r.data.rewardChestBundles||[],
        lootPouch:r.data.lootPouch||{},supplyStash:r.data.supplyStash||{},saveVersion:r.data.saveVersion,
        claimedCount:r.data.claimedCount||0};
    }
    if(r.code===423)accountLeaseMarkLost(r.data.msg);
    if(r.code===409)accountSaveConflict([id],r.data.characters||[],r.data.msg);
    return {ok:false,msg:r.data.msg||"Não foi possível recolher",code:r.code,error:r.data.error};
  });
}
/* Promoção do King Tibianus — autoritativa no servidor: debita o wallet da
 * conta e persiste data.promoted mesmo com o personagem fora do ativo (o
 * caminho antigo só mutava o clone local e a promoção sumia no refresh). */
function accountPromoteCharacter(token,charId){
  return accountQueueSave(async()=>{
    if(!accountLeaseAllowsSimulation())return {ok:false,msg:"Controle da conta indisponível."};
    const id=String(charId||""),cache=await accountEnsureVersions(token,[id]),summary=cache.find((c)=>String(c.id)===id);
    const body=Object.assign({token,char_id:Number(charId),expected_version:Number(summary&&summary.saveVersion)||0},accountLeaseFields());
    const r=await _api("POST","/api/character/promote",body);
    if(r.data.ok){
      if(r.data.character)accountMergeCharacterCache([r.data.character]);
      if(typeof accountMaybeApplyShared==="function")accountMaybeApplyShared(r.data);
      return {ok:true,promoted:true,character:r.data.character,saveVersion:r.data.saveVersion,
        gold:r.data.character&&r.data.character.snapshot&&r.data.character.snapshot.gold};
    }
    if(r.code===423)accountLeaseMarkLost(r.data.msg);if(r.code===409)accountSaveConflict([id],r.data.characters||[],r.data.msg);
    return {ok:false,msg:r.data.msg||"Não foi possível promover",code:r.code,error:r.data.error};
  });
}
function accountSelectInstanceAmmo(token,charId,slug,automatic){
  return accountQueueInstance(async()=>{
    if(!accountLeaseAllowsSimulation()||!ACCOUNT_INSTANCE.id||ACCOUNT_INSTANCE.status!=="active")return {ok:false};
    const r=await _api("POST","/api/instance/ammo",Object.assign({token,char_id:Number(charId),ammo:String(slug||""),
      ammo_auto:!!automatic,instance_id:ACCOUNT_INSTANCE.id,expected_version:ACCOUNT_INSTANCE.version},accountLeaseFields()));
    if(r.data.ok){accountInstanceApply(r.data.instance);return {ok:true,state:r.data.instance&&r.data.instance.state};}
    if(r.code===423)accountLeaseMarkLost(r.data.msg);if(r.data.instance)accountInstanceApply(r.data.instance);
    return {ok:false,msg:r.data.msg||"Não foi possível trocar a munição"};
  });
}
/* Assign/clear de charm dentro da instância autoritativa: o charmRace é por
 * personagem mas vive no p da engine — sem o patch, a extração terminal
 * regravaria o mapa antigo e a associação feita durante a caçada sumia. */
function accountSelectInstanceCharm(token,charId,charmId,race,op){
  return accountQueueInstance(async()=>{
    if(!accountLeaseAllowsSimulation()||!ACCOUNT_INSTANCE.id||ACCOUNT_INSTANCE.status!=="active")return {ok:false};
    /* Mesmo retry do equip: um tick bumpa a version entre o último apply e
     * este request — o 409 traz a instância fresca e a retentativa vai com a
     * versão certa. Sem isso todo clique no modal revertia em rede lenta. */
    for(let attempt=0;attempt<2;attempt++){
      const r=await _api("POST","/api/instance/charm",Object.assign({token,char_id:Number(charId),
        charm:String(charmId||""),race:String(race||""),op:String(op||"assign"),
        instance_id:ACCOUNT_INSTANCE.id,expected_version:ACCOUNT_INSTANCE.version},accountLeaseFields()));
      if(r.data.ok){accountInstanceApply(r.data.instance);return {ok:true,state:r.data.instance&&r.data.instance.state,id:r.data.charm};}
      if(r.code===423){accountLeaseMarkLost(r.data.msg);break;}
      if(r.data.instance)accountInstanceApply(r.data.instance);
      if(r.data.error!=="INSTANCE_VERSION_CONFLICT")
        return {ok:false,msg:r.data.msg||"Não foi possível aplicar o charm",error:r.data.error};
    }
    return {ok:false,msg:"A instância foi alterada — tente de novo.",error:"INSTANCE_VERSION_CONFLICT"};
  });
}
/* Boss Slots — autoritativo no servidor (mesma cadeia da promoção): UMA
 * rota decide o caminho — em instância aplica o patch no snapshot (senão a
 * extração regrava p.bossSlots/p.gold antigos), na cidade muta o save
 * versionado e debita o wallet da conta (o remove cobra gold e gold é
 * chave protegida do save comum). */
function accountBossSlotOp(token,charId,opts){
  opts=opts||{};
  return accountQueueSave(async()=>{
    if(!accountLeaseAllowsSimulation())return {ok:false,msg:"Controle da conta indisponível."};
    const id=String(charId||""),cache=await accountEnsureVersions(token,[id]),summary=cache.find((c)=>String(c.id)===id);
    const body=Object.assign({token,char_id:Number(charId),
      op:String(opts.op||"assign"),slot:Number(opts.slot)||0,slug:String(opts.slug||""),
      expected_version:Number(summary&&summary.saveVersion)||0},accountLeaseFields());
    const r=await _api("POST","/api/character/boss-slot",body);
    if(r.data.ok){
      if(r.data.character)accountMergeCharacterCache([r.data.character]);
      if(typeof accountMaybeApplyShared==="function")accountMaybeApplyShared(r.data);
      return {ok:true,bossSlots:r.data.bossSlots,bossSlotRemoves:r.data.bossSlotRemoves,
        bossSlot3:r.data.bossSlot3,cosmetics:r.data.cosmetics,
        gold:r.data.gold,character:r.data.character,saveVersion:r.data.saveVersion};
    }
    if(r.code===423)accountLeaseMarkLost(r.data.msg);if(r.code===409)accountSaveConflict([id],r.data.characters||[],r.data.msg);
    return {ok:false,msg:r.data.msg||"Não foi possível aplicar o boss slot",code:r.code,error:r.data.error};
  });
}
/* Equipa/desequipa um item da bag ou Loot Pouch na instância ativa. Sem isso
 * o tick autoritativo (200ms) restaura o equipamento anterior — o falcon bow
 * "voltava" depois de equipar o crossbow. */
/* Equipa/desequipa com persistência autoritativa. Em combate usa a instância
 * (/api/instance/equip com instance_id); na CIDADE usa a MESMA rota no
 * caminho de save (expected_version = saveVersion). Sem a API de cidade o
 * equip que consumia a pouch "atrasava"/se perdia: o PUT comum não persiste
 * pouch/bag protegidos e uma troca rápida de personagem revertia o item. */
function accountEquipmentResult(data,charId){
  if(data.instance)accountInstanceApply(data.instance);
  if(data.character)accountMergeCharacterCache([data.character]);
  accountMaybeApplyShared(data);
  let state=data.instance&&data.instance.state;
  if(typeof state==="string"){try{state=JSON.parse(state);}catch(e){state=null;}}
  const entries=state&&(state.authority&&state.authority.players||state.state&&state.state.players||state.players)||[];
  const entry=entries.find((e)=>String(e.id)===String(charId));
  const source=data.equip?data:entry&&entry.p;
  const inventory={};
  for(const key of ["equip","bag","lootPouch","supplyStash","depot","itemInstances"])
    if(source&&source[key]!==undefined)inventory[key]=source[key];
  if(typeof G!=="undefined"&&G.p&&String(G.p.id)===String(charId))Object.assign(G.p,inventory);
  return {ok:true,msg:data.msg||"",state,version:data.instance&&data.instance.version,
    saveVersion:data.saveVersion,inventory};
}
function accountDepotAction(token,charId,opts){
  return accountEquipItem(token,charId,Object.assign({},opts,{depotAction:opts.action}));
}
function accountEquipItem(token,charId,opts){
  opts=opts||{};
  if(ACCOUNT_INSTANCE.id&&ACCOUNT_INSTANCE.status==="active"){
    return accountQueueInstance(async()=>{
      if(!accountLeaseAllowsSimulation())return {ok:false};
      /* Retry único em conflito de versão: um tick (ou outro clique) bumpa a
       * version entre o último apply e este request — o 409 traz a row
       * fresca, o apply atualiza ACCOUNT_INSTANCE.version e a retentativa
       * já vai com a versão certa. Sem isso o preview otimista revertia e
       * o item "sumia" da UI até o próximo tick. */
      for(let attempt=0;attempt<2;attempt++){
        const r=await _api("POST","/api/instance/equip",Object.assign({
          token,char_id:Number(charId),
          unequip:!!opts.unequip,depot_action:opts.depotAction||null,ref:opts.ref||null,
          slug:String(opts.slug||""),
          slot:String(opts.slot||""),
          source:String(opts.source||"bag"),
          dest:String(opts.dest||"bag"),
          inst_id:opts.instId?String(opts.instId):null,
          qty:Number(opts.qty)||0,
          instance_id:ACCOUNT_INSTANCE.id,expected_version:ACCOUNT_INSTANCE.version},accountLeaseFields()));
        if(r.data.ok){
          // A bag é da conta: o servidor sincronizou o shared com o delta do
          // equip/desequip — aplica para a troca de personagem (e o /api/me
          // de outras abas) ver o item desequipado na backpack.
          return accountEquipmentResult(r.data,charId);
        }
        if(r.code===423){accountLeaseMarkLost(r.data.msg);break;}
        if(r.data.instance)await accountInstanceApply(r.data.instance);
        if(r.data.error!=="INSTANCE_VERSION_CONFLICT")
          return {ok:false,msg:r.data.msg||"Não foi possível equipar"};
      }
      return {ok:false,msg:"A instância foi alterada — tente de novo."};
    });
  }
  return accountQueueSave(async()=>{
    if(!accountLeaseAllowsSimulation())return {ok:false};
    const id=String(charId||"");
    const cache=await accountEnsureVersions(token,[id]);
    const summary=cache.find((c)=>String(c.id)===id);
    const r=await _api("POST","/api/instance/equip",Object.assign({
      token,char_id:Number(charId),
      unequip:!!opts.unequip,depot_action:opts.depotAction||null,ref:opts.ref||null,
      slug:String(opts.slug||""),
      slot:String(opts.slot||""),
      source:String(opts.source||"bag"),
      dest:String(opts.dest||"bag"),
      inst_id:opts.instId?String(opts.instId):null,
      qty:Number(opts.qty)||0,
      expected_version:Number(summary&&summary.saveVersion)||0,
    },accountLeaseFields()));
    if(r.data.ok)return accountEquipmentResult(r.data,charId);
    if(r.code===423)accountLeaseMarkLost(r.data.msg);
    if(r.code===409)accountSaveConflict([id],r.data.characters||[],r.data.msg);
    return {ok:false,msg:r.data.msg||"Não foi possível equipar",code:r.code};
  });
}
function accountEquipInstanceItem(token,charId,opts){
  return accountEquipItem(token,charId,opts);
}
/* Equipa 1 item da conta (backpack/Loot Pouch COMPARTILHADOS) em OUTRO
 * personagem da conta. Online a operação precisa passar pela autoridade —
 * sem isso o "Equipar em <char>" mostrava sucesso mas nada persistia no
 * servidor (o equip do alvo nunca era salvo e o item sumia da mochila). */
function accountEquipOnOtherCharacter(token,sourceId,targetId,slug,source,instId){
  source=String(source||"bag")==="pouch"?"pouch":"bag";
  return accountQueueSave(async()=>{
    if(!accountLeaseAllowsSimulation())return {ok:false};
    const id=String(targetId||"");
    const cache=await accountEnsureVersions(token,[id]);
    const summary=cache.find((c)=>String(c.id)===id);
    const body=Object.assign({
      token,char_id:Number(sourceId),target_id:Number(targetId),
      slug:String(slug||""),source,
      inst_id:instId?String(instId):null,
      expected_version:Number(summary&&summary.saveVersion)||0,
    },accountLeaseFields());
    const r=await _api("POST","/api/characters/equip-other",body);
    if(r.data.ok){
      if(r.data.character)accountMergeCharacterCache([r.data.character]);
      accountMaybeApplyShared(r.data);
      if(r.data.instance&&typeof accountInstanceApply==="function")
        accountInstanceApply(r.data.instance);
      // Reflete o resultado no roster local (equip/bag do alvo) para a UI da
      // party e os menus "Equipar em" mostrarem o estado novo já.
      try{
        if(typeof getCharacters==="function"){
          const roster=getCharacters();
          const tgt=roster.find((c)=>String(c.id)===id);
          if(tgt){
            if(r.data.equip)tgt.equip=r.data.equip;
            if(r.data.bag)tgt.bag=r.data.bag;
            if(r.data.lootPouch)tgt.lootPouch=r.data.lootPouch;
            if(r.data.itemInstances)tgt.itemInstances=r.data.itemInstances;
            if(typeof saveCharacterToRoster==="function")saveCharacterToRoster(tgt);
            // saveCharacterToRoster marca o alvo como ativo no storage; o
            // personagem ativo continua sendo o da sessão.
            try{
              if(typeof G!=="undefined"&&G&&G.p&&G.p.id)
                localStorage.setItem("tibia-idle-active-character-v1",String(G.p.id));
            }catch(e){/* storage opcional */}
          }
        }
      }catch(e){/* roster é best-effort */}
      return {ok:true,sharedInventory:r.data.sharedInventory||null};
    }
    if(r.code===423)accountLeaseMarkLost(r.data.msg);
    if(r.code===409)accountSaveConflict([id],r.data.characters||[],r.data.msg);
    return {ok:false,msg:r.data.msg||"Não foi possível equipar",code:r.code};
  });
}
/* "Usar em <char>" dos catalisadores de proficiência: consome 1 unidade da
 * mochila compartilhada e credita XP na proficiência da arma que o alvo
 * empunha — tudo no servidor (instância ativa ou cidade). */
function accountUseProfCatalyst(token,sourceId,targetId,slug){
  return accountQueueSave(async()=>{
    if(!accountLeaseAllowsSimulation())return {ok:false};
    const id=String(targetId||"");
    const cache=await accountEnsureVersions(token,[id]);
    const summary=cache.find((c)=>String(c.id)===id);
    const body=Object.assign({
      token,char_id:Number(sourceId),target_id:Number(targetId),
      slug:String(slug||""),
      expected_version:Number(summary&&summary.saveVersion)||0,
    },accountLeaseFields());
    const r=await _api("POST","/api/characters/use-catalyst",body);
    if(r.data.ok){
      if(r.data.character)accountMergeCharacterCache([r.data.character]);
      accountMaybeApplyShared(r.data);
      if(r.data.instance&&typeof accountInstanceApply==="function")
        accountInstanceApply(r.data.instance);
      try{
        if(typeof getCharacters==="function"){
          const roster=getCharacters();
          const tgt=roster.find((c)=>String(c.id)===id);
          if(tgt){
            if(r.data.prof)tgt.prof=r.data.prof;
            if(r.data.bag)tgt.bag=r.data.bag;
            if(typeof saveCharacterToRoster==="function")saveCharacterToRoster(tgt);
            try{
              if(typeof G!=="undefined"&&G&&G.p&&G.p.id)
                localStorage.setItem("tibia-idle-active-character-v1",String(G.p.id));
            }catch(e){/* storage opcional */}
          }
        }
      }catch(e){/* roster é best-effort */}
      return r.data;
    }
    if(r.code===423)accountLeaseMarkLost(r.data.msg);
    if(r.code===409)accountSaveConflict([id],r.data.characters||[],r.data.msg);
    return r.data;
  });
}
function accountClearInstanceLootPouch(token,charId){
  return accountQueueInstance(async()=>{
    if(!accountLeaseAllowsSimulation()||!ACCOUNT_INSTANCE.id||ACCOUNT_INSTANCE.status!=="active")return {ok:false};
    const r=await _api("POST","/api/instance/pouch-clear",Object.assign({token,char_id:Number(charId),
      instance_id:ACCOUNT_INSTANCE.id,expected_version:ACCOUNT_INSTANCE.version},accountLeaseFields()));
    if(r.data.ok){
      accountInstanceApply(r.data.instance);
      return {ok:true,state:r.data.instance&&r.data.instance.state,version:r.data.instance&&r.data.instance.version};
    }
    if(r.code===423)accountLeaseMarkLost(r.data.msg);if(r.data.instance)accountInstanceApply(r.data.instance);
    return {ok:false,msg:r.data.msg||"Não foi possível limpar a Loot Pouch"};
  });
}
/** Destrói um stack da loot pouch (online: instância ou personagem na cidade). */
function accountDestroyLootPouchItem(token,charId,slug){
  slug=String(slug||"");
  const onlineCombat=typeof onlineAuthorityCombat==="function"&&onlineAuthorityCombat();
  if(onlineCombat&&ACCOUNT_INSTANCE.id&&ACCOUNT_INSTANCE.status==="active"){
    return accountQueueInstance(async()=>{
      if(!accountLeaseAllowsSimulation())return {ok:false};
      const body=Object.assign({token,char_id:Number(charId),slug,
        instance_id:ACCOUNT_INSTANCE.id,expected_version:ACCOUNT_INSTANCE.version},accountLeaseFields());
      const r=await _api("POST","/api/instance/pouch-destroy",body);
      if(r.data.ok){
        accountInstanceApply(r.data.instance);
        return {ok:true,destroyed:Number(r.data.destroyed)||0,state:r.data.instance&&r.data.instance.state,
          version:r.data.instance&&r.data.instance.version};
      }
      if(r.code===423)accountLeaseMarkLost(r.data.msg);if(r.data.instance)accountInstanceApply(r.data.instance);
      return {ok:false,msg:r.data.msg||"Não foi possível destruir o item"};
    });
  }
  return accountQueueSave(async()=>{
    if(!accountLeaseAllowsSimulation())return {ok:false};
    const id=String(charId||"");
    const cache=await accountEnsureVersions(token,[id]);
    const summary=cache.find((c)=>String(c.id)===id);
    const body=Object.assign({
      token,char_id:Number(charId),slug,
      expected_version:Number(summary&&summary.saveVersion)||0,
    },accountLeaseFields());
    const r=await _api("POST","/api/pouch/destroy",body);
    if(r.data.ok){
      if(r.data.character)accountMergeCharacterCache([r.data.character]);
      accountMaybeApplyShared(r.data);
      if(r.data.lootPouch&&typeof G!=="undefined"&&G.p&&String(G.p.id)===id){
        G.p.lootPouch=r.data.lootPouch||{};
        if(r.data.supplyStash)G.p.supplyStash=r.data.supplyStash||{};
      }
      return {ok:true,destroyed:Number(r.data.destroyed)||0,lootPouch:r.data.lootPouch,
        saveVersion:r.data.saveVersion};
    }
    if(r.code===423)accountLeaseMarkLost(r.data.msg);
    if(r.code===409)accountSaveConflict([id],r.data.characters||[],r.data.msg);
    return {ok:false,msg:r.data.msg||"Não foi possível destruir o item",code:r.code};
  });
}
/** Abre a Primal Bag (online): mesma rota da Bag You Desire, pool Gnomprona. */
function accountOpenPrimalBag(token, charId) {
  const onlineCombat = typeof onlineAuthorityCombat === "function" && onlineAuthorityCombat();
  if (onlineCombat && ACCOUNT_INSTANCE.id && ACCOUNT_INSTANCE.status === "active") {
    return accountQueueInstance(async () => {
      if (!accountLeaseAllowsSimulation()) return { ok: false };
      const body = Object.assign({ token, char_id: Number(charId),
        instance_id: ACCOUNT_INSTANCE.id, expected_version: ACCOUNT_INSTANCE.version }, accountLeaseFields());
      const r = await _api("POST", "/api/instance/open-primal-bag", body);
      if (r.data.ok) {
        accountInstanceApply(r.data.instance);
        return { ok: true, item: r.data.item, state: r.data.instance && r.data.instance.state,
          version: r.data.instance && r.data.instance.version };
      }
      if (r.code === 423) accountLeaseMarkLost(r.data.msg); if (r.data.instance) accountInstanceApply(r.data.instance);
      return { ok: false, msg: r.data.msg || "Não foi possível abrir a Primal Bag" };
    });
  }
  return accountQueueSave(async () => {
    if (!accountLeaseAllowsSimulation()) return { ok: false };
    const id = String(charId || "");
    const cache = await accountEnsureVersions(token, [id]);
    const summary = cache.find((c) => String(c.id) === id);
    const body = Object.assign({
      token, char_id: Number(charId),
      expected_version: Number(summary && summary.saveVersion) || 0,
    }, accountLeaseFields());
    const r = await _api("POST", "/api/pouch/open-primal-bag", body);
    if (r.data.ok) {
      if (r.data.character) accountMergeCharacterCache([r.data.character]);
      accountMaybeApplyShared(r.data);
      if (typeof G !== "undefined" && G.p && String(G.p.id) === id) {
        if (r.data.lootPouch) G.p.lootPouch = r.data.lootPouch || {};
        /* A bag também sai da mochila (recompensa de missão/marco) — sem
         * aplicar o bag do servidor, o save local ressuscita a bag. */
        if (r.data.bag) G.p.bag = r.data.bag || {};
        if (r.data.depot) G.p.depot = r.data.depot || [];
      }
      return { ok: true, item: r.data.item, lootPouch: r.data.lootPouch, bag: r.data.bag, depot: r.data.depot,
        saveVersion: r.data.saveVersion };
    }
    if (r.code === 423) accountLeaseMarkLost(r.data.msg);
    if (r.code === 409) accountSaveConflict([id], r.data.characters || [], r.data.msg);
    return { ok: false, msg: r.data.msg || "Não foi possível abrir a Primal Bag", code: r.code };
  });
}
/** Abre a Bag You Desire (online): remove 1 da pouch e sorteia 1 item Soul War
 * para o Depot — a pouch é protected no PUT comum, sem API a bag "voltava". */
function accountOpenBagYouDesire(token, charId) {
  const onlineCombat = typeof onlineAuthorityCombat === "function" && onlineAuthorityCombat();
  if (onlineCombat && ACCOUNT_INSTANCE.id && ACCOUNT_INSTANCE.status === "active") {
    return accountQueueInstance(async () => {
      if (!accountLeaseAllowsSimulation()) return { ok: false };
      const body = Object.assign({ token, char_id: Number(charId),
        instance_id: ACCOUNT_INSTANCE.id, expected_version: ACCOUNT_INSTANCE.version }, accountLeaseFields());
      const r = await _api("POST", "/api/instance/open-bag-you-desire", body);
      if (r.data.ok) {
        accountInstanceApply(r.data.instance);
        return { ok: true, item: r.data.item, state: r.data.instance && r.data.instance.state,
          version: r.data.instance && r.data.instance.version };
      }
      if (r.code === 423) accountLeaseMarkLost(r.data.msg); if (r.data.instance) accountInstanceApply(r.data.instance);
      return { ok: false, msg: r.data.msg || "Não foi possível abrir a Bag You Desire" };
    });
  }
  return accountQueueSave(async () => {
    if (!accountLeaseAllowsSimulation()) return { ok: false };
    const id = String(charId || "");
    const cache = await accountEnsureVersions(token, [id]);
    const summary = cache.find((c) => String(c.id) === id);
    const body = Object.assign({
      token, char_id: Number(charId),
      expected_version: Number(summary && summary.saveVersion) || 0,
    }, accountLeaseFields());
    const r = await _api("POST", "/api/pouch/open-bag-you-desire", body);
    if (r.data.ok) {
      if (r.data.character) accountMergeCharacterCache([r.data.character]);
      accountMaybeApplyShared(r.data);
      if (typeof G !== "undefined" && G.p && String(G.p.id) === id) {
        if (r.data.lootPouch) G.p.lootPouch = r.data.lootPouch || {};
        if (r.data.depot) G.p.depot = r.data.depot || [];
      }
      return { ok: true, item: r.data.item, lootPouch: r.data.lootPouch, depot: r.data.depot,
        saveVersion: r.data.saveVersion };
    }
    if (r.code === 423) accountLeaseMarkLost(r.data.msg);
    if (r.code === 409) accountSaveConflict([id], r.data.characters || [], r.data.msg);
    return { ok: false, msg: r.data.msg || "Não foi possível abrir a Bag You Desire", code: r.code };
  });
}
function accountBuyTrainingPlan(token,charId,plan){
  return accountQueueSave(async()=>{
    if(!accountLeaseAllowsSimulation())return {ok:false,msg:"Controle da conta indisponível."};
    const id=String(charId||""),cache=await accountEnsureVersions(token,[id]),summary=cache.find((c)=>String(c.id)===id);
    const body=Object.assign({token,char_id:Number(charId),plan:String(plan),expected_version:Number(summary&&summary.saveVersion)||0},accountLeaseFields());
    const r=await _api("POST","/api/training/buy",body);
    if(r.data.ok){if(r.data.character)accountMergeCharacterCache([r.data.character]);if(r.data.account){if(typeof accountSetGold==="function")accountSetGold(r.data.account.gold);if(typeof accountSetCoins==="function")accountSetCoins(r.data.account.coins);}return {ok:true,msg:r.data.msg,trainingExercise:r.data.trainingExercise};}
    if(r.code===423)accountLeaseMarkLost(r.data.msg);if(r.code===409)accountSaveConflict([id],r.data.characters||[],r.data.msg);
    return {ok:false,msg:r.data.msg||"Não foi possível comprar a exercise weapon",code:r.code};
  });
}

/* Configura skill + modalidade de treino de qualquer char da conta, sem
 * trocar o personagem ativo — o servidor aplica no save (ou no snapshot
 * da instância, se o alvo estiver dentro dela). */
function accountGuildVault(token,charId,hallSession,command,isCurrent){
  const current=()=>token===sessionToken()&&(typeof isCurrent!=="function"||isCurrent());
  return accountQueueSave(async()=>{
    if(!current()||!accountLeaseAllowsSimulation())return {code:0,data:{ok:false,stale:true,msg:"Contexto da Guild Hall indisponível."}};
    const body=Object.assign({},command,{token,char_id:Number(charId),session_id:hallSession},accountLeaseFields());
    const r=await _api("POST","/api/guild/hall/vault",body);
    if(!current())return {code:r.code,data:{ok:false,stale:true}};
    if(r.data.ok){
      const cache=accountCharacterCacheRead();
      const fresh=(r.data.characters||[]).filter((c)=>{
        const previous=cache.find((p)=>String(p.id)===String(c.id));
        return !previous||(Number(c.saveVersion)||0)>=(Number(previous.saveVersion)||0);
      });
      accountMergeCharacterCache(fresh);
      if(r.data.sharedInventory)accountApplySharedInventory(r.data.sharedInventory);
      if(typeof renderInventory==="function")renderInventory(G.p);
    }else if(r.code===423)accountLeaseMarkLost(r.data.msg);
    return r;
  });
}

function accountSetTrainingConfig(token,charId,skill,plan){
  return accountQueueSave(async()=>{
    if(!accountLeaseAllowsSimulation())return {ok:false,msg:"Controle da conta indisponível."};
    const id=String(charId||""),cache=await accountEnsureVersions(token,[id]),summary=cache.find((c)=>String(c.id)===id);
    const body=Object.assign({token,char_id:Number(charId),skill:String(skill),plan:String(plan||"free"),
      expected_version:Number(summary&&summary.saveVersion)||0},accountLeaseFields());
    const r=await _api("POST","/api/training/config",body);
    if(r.data.ok){
      if(r.data.character)accountMergeCharacterCache([r.data.character]);
      if(typeof G!=="undefined"&&G&&G.p&&String(G.p.id)===id&&r.data.trainingExercise)
        G.p.trainingExercise=r.data.trainingExercise;
      return {ok:true,msg:r.data.msg,trainingExercise:r.data.trainingExercise};
    }
    if(r.code===423)accountLeaseMarkLost(r.data.msg);if(r.code===409)accountSaveConflict([id],r.data.characters||[],r.data.msg);
    return {ok:false,msg:r.data.msg||"Não foi possível configurar o treino",code:r.code};
  });
}

function accountTrainingCheckpoint(training, stop, isCurrent) {
  const checkpointToken = sessionToken();
  const currentCheckpoint = () => checkpointToken === sessionToken() && (typeof isCurrent !== "function" || isCurrent());
  return (async () => {
    // A espera da fila de instância fica FORA da fila de save: enfileirado,
    // o await do rabo oposto fecha espera circular e congela as duas filas.
    if (typeof accountLastInstancePromise === "function") await accountLastInstancePromise();
    /* Tick periódico na janela de fechamento da instância: a row segue
     * "active" por alguns ms após o fim da hunt e o servidor rejeitaria o
     * checkpoint com 409 TRAINING_IN_COMBAT — ruído no console a cada tick.
     * O próximo tick tenta de novo quando a row virar. O checkpoint final
     * (stop) continua tentando: é o servidor quem decide. */
    if (!stop && typeof accountInstanceActive === "function" && accountInstanceActive())
      return false;
    if (!currentCheckpoint()) return false;
    return accountQueueSave(async () => {
    if (!currentCheckpoint() || !accountLeaseAllowsSimulation()) return false;
    const owned = new Set(accountCharacterCacheRead().map((c) => String(c.id)));
    const ids = ((training && training.members) || []).filter((m) => m.p && !m.p.remoteTraining && owned.has(String(m.id))).map((m) => Number(m.id));
    if (!ids.length) return false;
    const r = await _api("POST", "/api/training/checkpoint", Object.assign({ token: sessionToken(),
      char_ids: ids, session_id: training.checkpointSession, property_context_id: training.propertyContextId, stop: !!stop }, accountLeaseFields()));
    if (!currentCheckpoint()) return false;
    if (!r.data || !r.data.ok) {
      if (r.code === 423) accountLeaseMarkLost(r.data && r.data.msg);
      return false;
    }
    const current = accountCharacterCacheRead();
    const confirmed = (r.data.characters || []).filter((row) => {
      const cached = current.find((c) => String(c.id) === String(row.id));
      return !cached || Number(cached.saveVersion) <= Number(row.saveVersion);
    });
    accountMergeCharacterCache(confirmed);
    for (const row of confirmed) {
      const snapshot = row.snapshot || (typeof row.data === "string" ? JSON.parse(row.data) : row.data);
      if (!snapshot) continue;
      const member = training.members.find((m) => String(m.id) === String(row.id));
      const targets = [member && member.p, typeof G !== "undefined" && G.p && String(G.p.id) === String(row.id) ? G.p : null];
      for (const p of targets) {
        if (!p) continue;
        for (const key of ["skills", "skillTries", "ml", "manaSpent", "trainingExercise", "trainingClock"])
          if (snapshot[key] !== undefined) p[key] = helperPresetClone(snapshot[key]);
        if (typeof saveCharacterToRoster === "function") saveCharacterToRoster(p);
      }
      // Alinha a fase do golpe visual ao relógio do servidor: o próximo hit
      // acontece em (intervalo − carry) ms após clock.at. Sem isso o cliente
      // ficava ~1 golpe à frente e a barra de % oscilava a cada checkpoint.
      const clock = snapshot.trainingClock;
      if (member && clock && typeof exerciseInterval === "function") {
        const interval = exerciseInterval(member.p);
        const carry = Math.max(0, Number(clock.carry) || 0);
        member.hitCd = Math.max(0, Math.floor(interval - carry));
      }
    }
    for (const advance of r.data.advances || []) {
      if (typeof addLog === "function") addLog("level", `Avanço de ${advance.type}: ${advance.from} → ${advance.to} — salvo no servidor.`);
    }
    if (typeof renderSkills === "function" && typeof G !== "undefined" && G.p) renderSkills(G.p);
    return true;
    });
  })();
}
function accountDailyRewardStatus(token,charId){
  if(typeof accountApiConfigured!=="function"||!accountApiConfigured())
    return Promise.resolve({ok:false});
  return _api("GET","/api/training/daily-reward?char_id="+encodeURIComponent(charId),null,token)
    .then((r)=>(r&&r.data&&r.data.ok)?r.data:{ok:false})
    .catch(()=>({ok:false}));
}
/* Coleta a recompensa SEMANAL do server save — POR CONTA (ver
 * WEEKLY_REWARDS no server): cargas de exercise vão para o char que coleta
 * (arma = skill), wildcards entram no pool de Prey Cards da conta e boosts
 * de EXP/Skill são concedidos a todos os personagens. A marca de claim é
 * cosmetics.weeklyRewardDay — server-owned, não acumula entre ciclos. */
function accountClaimDailyReward(token,charId,weapon){
  return accountQueueSave(async()=>{
    if(!accountLeaseAllowsSimulation())return {ok:false,msg:"Controle da conta indisponível."};
    const id=String(charId||""),cache=await accountEnsureVersions(token,[id]),summary=cache.find((c)=>String(c.id)===id);
    const body=Object.assign({token,char_id:Number(charId),weapon:String(weapon),expected_version:Number(summary&&summary.saveVersion)||0},accountLeaseFields());
    const r=await _api("POST","/api/training/daily-claim",body);
    if(r.data.ok){
      if(r.data.character)accountMergeCharacterCache([r.data.character]);
      const acc=typeof sessionAccount==="function"?sessionAccount():null;
      if(acc){
        const cos=acc.cosmetics=Object.assign({},acc.cosmetics||{});
        if(r.data.preyCards!=null)cos.preyCards=Math.max(0,Math.floor(Number(r.data.preyCards)||0));
        if(r.data.dailyReward&&r.data.dailyReward.claimedDay)cos.weeklyRewardDay=r.data.dailyReward.claimedDay;
        sessionStorage.setItem("tibia-idle-account",JSON.stringify(acc));
      }
      if(typeof G!=="undefined"&&G&&G.p&&String(G.p.id)===id){
        if(r.data.trainingExercise)G.p.trainingExercise=r.data.trainingExercise;
        if(r.data.expBoost)G.p.expBoost=r.data.expBoost;
        if(r.data.skillBoost)G.p.skillBoost=r.data.skillBoost;
        if(r.data.dailyReward)G.p.dailyRewardDay=r.data.dailyReward.claimedDay;
      }
      return {ok:true,msg:r.data.msg,trainingExercise:r.data.trainingExercise,
        expBoost:r.data.expBoost,skillBoost:r.data.skillBoost,preyCards:r.data.preyCards};
    }
    if(r.code===423)accountLeaseMarkLost(r.data.msg);if(r.code===409)accountSaveConflict([id],r.data.characters||[],r.data.msg);
    return {ok:false,msg:r.data.msg||"Não foi possível coletar a recompensa",code:r.code};
  });
}

function accountBuyYanaPackage(token,charId,offerId){
  return accountQueueSave(async()=>{
    if(!accountLeaseAllowsSimulation())return {ok:false,msg:"Controle da conta indisponível."};
    const id=String(charId||""),cache=await accountEnsureVersions(token,[id]),summary=cache.find((c)=>String(c.id)===id);
    const body=Object.assign({token,char_id:Number(charId),offer_id:String(offerId),expected_version:Number(summary&&summary.saveVersion)||0},accountLeaseFields());
    const r=await _api("POST","/api/npcs/yana/buy",body);
    if(r.data.ok){
      if(r.data.character)accountMergeCharacterCache([r.data.character]);
      if(typeof accountMaybeApplyShared==="function")accountMaybeApplyShared(r.data);
      if(typeof G!=="undefined"&&G.p){G.p.lootPouch=r.data.lootPouch||G.p.lootPouch;G.p.bag=r.data.bag||G.p.bag;}
      return {ok:true,goldTokens:r.data.goldTokens};
    }
    if(r.code===423)accountLeaseMarkLost(r.data.msg);if(r.code===409)accountSaveConflict([id],r.data.characters||[],r.data.msg);
    return {ok:false,msg:r.data.msg||"Não foi possível comprar o pacote",code:r.code};
  });
}

/* Vende a Loot Pouch (tudo ou 1 slug) com persistência autoritativa.
 * Em combate online usa a instância (/api/instance/pouch-sell); na cidade usa
 * /api/pouch/sell (a pouch é server-owned no PUT comum — sem a API a venda
 * local "voltava" ao trocar de personagem/reload). */
function accountSellLootPouch(token,charId,slug){
  const onlineCombat=typeof onlineAuthorityCombat==="function"&&onlineAuthorityCombat();
  if(onlineCombat&&ACCOUNT_INSTANCE.id&&ACCOUNT_INSTANCE.status==="active"){
    return accountQueueInstance(async()=>{
      if(!accountLeaseAllowsSimulation())return {ok:false};
      const body=Object.assign({token,char_id:Number(charId),instance_id:ACCOUNT_INSTANCE.id,
        expected_version:ACCOUNT_INSTANCE.version},accountLeaseFields());
      if(slug)body.slug=String(slug);
      const r=await _api("POST","/api/instance/pouch-sell",body);
      if(r.data.ok){
        accountInstanceApply(r.data.instance);
        accountMaybeApplyShared(r.data);
        return {ok:true,gold:Number(r.data.gold)||0,state:r.data.instance&&r.data.instance.state,
          version:r.data.instance&&r.data.instance.version};
      }
      if(r.code===423)accountLeaseMarkLost(r.data.msg);if(r.data.instance)accountInstanceApply(r.data.instance);
      return {ok:false,msg:r.data.msg||"Não foi possível vender a Loot Pouch"};
    });
  }
  return accountQueueSave(async()=>{
    if(!accountLeaseAllowsSimulation())return {ok:false};
    const id=String(charId||"");
    const cache=await accountEnsureVersions(token,[id]);
    const summary=cache.find((c)=>String(c.id)===id);
    const body=Object.assign({
      token,char_id:Number(charId),
      slug:slug?String(slug):null,
      expected_version:Number(summary&&summary.saveVersion)||0,
    },accountLeaseFields());
    const r=await _api("POST","/api/pouch/sell",body);
    if(r.data.ok){
      if(r.data.character)accountMergeCharacterCache([r.data.character]);
      accountMaybeApplyShared(r.data);
      if(typeof G!=="undefined"&&G&&G.p&&String(G.p.id)===id){
        if(r.data.lootPouch)G.p.lootPouch=r.data.lootPouch||{};
        if(r.data.bag)G.p.bag=r.data.bag||{};
        if(r.data.itemInstances)G.p.itemInstances=r.data.itemInstances||[];
      }
      return {ok:true,gold:Number(r.data.gold)||0,lootPouch:r.data.lootPouch||{},
        saveVersion:r.data.saveVersion};
    }
    if(r.code===423)accountLeaseMarkLost(r.data.msg);
    if(r.code===409)accountSaveConflict([id],r.data.characters||[],r.data.msg);
    return {ok:false,msg:r.data.msg||"Não foi possível vender a Loot Pouch",code:r.code};
  });
}
function accountSellInstanceLootPouch(token,charId,slug){
  return accountSellLootPouch(token,charId,slug);
}
/* Destrói um item da mochila com persistência (instância ou cidade). Sem a
 * API o item "voltava": a bag é compartilhada e o PUT comum não persiste a
 * destruição. Espelho do accountDestroyLootPouchItem. */
function accountDestroyBagItem(token,charId,slug,instId){
  const onlineCombat=typeof onlineAuthorityCombat==="function"&&onlineAuthorityCombat();
  if(onlineCombat&&ACCOUNT_INSTANCE.id&&ACCOUNT_INSTANCE.status==="active"){
    return accountQueueInstance(async()=>{
      if(!accountLeaseAllowsSimulation())return {ok:false};
      const body=Object.assign({token,char_id:Number(charId),slug,
        instance_id:ACCOUNT_INSTANCE.id,expected_version:ACCOUNT_INSTANCE.version},accountLeaseFields());
      if(instId)body.inst_id=String(instId);
      const r=await _api("POST","/api/instance/bag-destroy",body);
      if(r.data.ok){
        accountInstanceApply(r.data.instance);
        accountMaybeApplyShared(r.data);
        return {ok:true,destroyed:Number(r.data.destroyed)||0,
          state:r.data.instance&&r.data.instance.state,version:r.data.instance&&r.data.instance.version};
      }
      if(r.code===423)accountLeaseMarkLost(r.data.msg);if(r.data.instance)accountInstanceApply(r.data.instance);
      return {ok:false,msg:r.data.msg||"Não foi possível destruir o item"};
    });
  }
  return accountQueueSave(async()=>{
    if(!accountLeaseAllowsSimulation())return {ok:false};
    const id=String(charId||"");
    const cache=await accountEnsureVersions(token,[id]);
    const summary=cache.find((c)=>String(c.id)===id);
    const body=Object.assign({
      token,char_id:Number(charId),slug,
      expected_version:Number(summary&&summary.saveVersion)||0,
    },accountLeaseFields());
    if(instId)body.inst_id=String(instId);
    const r=await _api("POST","/api/bag/destroy",body);
    if(r.data.ok){
      if(r.data.character)accountMergeCharacterCache([r.data.character]);
      accountMaybeApplyShared(r.data);
      if(typeof G!=="undefined"&&G&&G.p&&String(G.p.id)===id){
        if(r.data.bag)G.p.bag=r.data.bag||{};
        if(r.data.itemInstances)G.p.itemInstances=r.data.itemInstances||[];
      }
      return {ok:true,destroyed:Number(r.data.destroyed)||0,bag:r.data.bag||{},
        itemInstances:r.data.itemInstances,saveVersion:r.data.saveVersion};
    }
    if(r.code===423)accountLeaseMarkLost(r.data.msg);
    if(r.code===409)accountSaveConflict([id],r.data.characters||[],r.data.msg);
    return {ok:false,msg:r.data.msg||"Não foi possível destruir o item",code:r.code};
  });
}
/** Vende mochila (sell all ou slug/inst). gold/bag autoritativos — PUT comum não credita gold. */
function accountSellBag(token,charId,opts){
  opts=opts||{};
  const slug=opts.slug!=null&&opts.slug!==""?String(opts.slug):"";
  const instId=opts.instId!=null&&opts.instId!==""?String(opts.instId):"";
  const onlineCombat=typeof onlineAuthorityCombat==="function"&&onlineAuthorityCombat();
  if(onlineCombat&&ACCOUNT_INSTANCE.id&&ACCOUNT_INSTANCE.status==="active"){
    return accountQueueInstance(async()=>{
      if(!accountLeaseAllowsSimulation())return {ok:false};
      const body=Object.assign({token,char_id:Number(charId),
        instance_id:ACCOUNT_INSTANCE.id,expected_version:ACCOUNT_INSTANCE.version},accountLeaseFields());
      if(slug)body.slug=slug;
      if(instId)body.inst_id=instId;
      const r=await _api("POST","/api/instance/bag-sell",body);
      if(r.data.ok){
        accountInstanceApply(r.data.instance);
        return {ok:true,gold:Number(r.data.gold)||0,state:r.data.instance&&r.data.instance.state,
          version:r.data.instance&&r.data.instance.version};
      }
      if(r.code===423)accountLeaseMarkLost(r.data.msg);if(r.data.instance)accountInstanceApply(r.data.instance);
      return {ok:false,msg:r.data.msg||"Não foi possível vender a mochila"};
    });
  }
  return accountQueueSave(async()=>{
    if(!accountLeaseAllowsSimulation())return {ok:false};
    const id=String(charId||"");
    const cache=await accountEnsureVersions(token,[id]);
    const summary=cache.find((c)=>String(c.id)===id);
    const body=Object.assign({
      token,char_id:Number(charId),
      expected_version:Number(summary&&summary.saveVersion)||0,
    },accountLeaseFields());
    if(slug)body.slug=slug;
    if(instId)body.inst_id=instId;
    const r=await _api("POST","/api/bag/sell",body);
    if(r.data.ok){
      if(r.data.character)accountMergeCharacterCache([r.data.character]);
      accountMaybeApplyShared(r.data);
      if(typeof G!=="undefined"&&G.p&&String(G.p.id)===id){
        if(r.data.bag)G.p.bag=r.data.bag||{};
        if(r.data.itemInstances)G.p.itemInstances=r.data.itemInstances||[];
        if(r.data.goldBalance!=null)G.p.gold=Math.max(0,Math.floor(Number(r.data.goldBalance)||0));
        else if(r.data.character&&r.data.character.data&&r.data.character.data.gold!=null)
          G.p.gold=Math.max(0,Math.floor(Number(r.data.character.data.gold)||0));
      }
      return {ok:true,gold:Number(r.data.gold)||0,bag:r.data.bag,itemInstances:r.data.itemInstances,
        saveVersion:r.data.saveVersion};
    }
    if(r.code===423)accountLeaseMarkLost(r.data.msg);
    if(r.code===409)accountSaveConflict([id],r.data.characters||[],r.data.msg);
    return {ok:false,msg:r.data.msg||"Não foi possível vender a mochila",code:r.code};
  });
}
/** Move pouch/bag → Supply Stash com persistência (instância ou personagem na cidade). */
function accountMoveToSupplyStash(token,charId,opts){
  opts=opts||{};
  const slug=String(opts.slug||"");
  const source=String(opts.source||"pouch");
  const onlineCombat=typeof onlineAuthorityCombat==="function"&&onlineAuthorityCombat();
  if(onlineCombat&&ACCOUNT_INSTANCE.id&&ACCOUNT_INSTANCE.status==="active"){
    return accountQueueInstance(async()=>{
      if(!accountLeaseAllowsSimulation())return {ok:false};
      const body=Object.assign({token,char_id:Number(charId),slug,source,
        instance_id:ACCOUNT_INSTANCE.id,expected_version:ACCOUNT_INSTANCE.version},accountLeaseFields());
      const r=await _api("POST","/api/instance/stash-move",body);
      if(r.data.ok){
        accountMaybeApplyShared(r.data);
        accountInstanceApply(r.data.instance);
        return {ok:true,state:r.data.instance&&r.data.instance.state,
          version:r.data.instance&&r.data.instance.version};
      }
      if(r.code===423)accountLeaseMarkLost(r.data.msg);if(r.data.instance)accountInstanceApply(r.data.instance);
      return {ok:false,msg:r.data.msg||"Não foi possível mover para a Supply Stash"};
    });
  }
  return accountQueueSave(async()=>{
    if(!accountLeaseAllowsSimulation())return {ok:false};
    const id=String(charId||"");
    const cache=await accountEnsureVersions(token,[id]);
    const summary=cache.find((c)=>String(c.id)===id);
    const body=Object.assign({
      token,char_id:Number(charId),slug,source,
      expected_version:Number(summary&&summary.saveVersion)||0,
    },accountLeaseFields());
    const r=await _api("POST","/api/stash/move",body);
    if(r.data.ok){
      if(r.data.character)accountMergeCharacterCache([r.data.character]);
      accountMaybeApplyShared(r.data);
      if(typeof G!=="undefined"&&G.p&&String(G.p.id)===id){
        if(r.data.lootPouch)G.p.lootPouch=r.data.lootPouch||{};
        if(r.data.supplyStash)G.p.supplyStash=r.data.supplyStash||{};
        if(r.data.bag)G.p.bag=r.data.bag||{};
        if(r.data.itemInstances)G.p.itemInstances=r.data.itemInstances||[];
      }
      return {ok:true,lootPouch:r.data.lootPouch,supplyStash:r.data.supplyStash,
        bag:r.data.bag,itemInstances:r.data.itemInstances,saveVersion:r.data.saveVersion};
    }
    if(r.code===423)accountLeaseMarkLost(r.data.msg);
    if(r.code===409)accountSaveConflict([id],r.data.characters||[],r.data.msg);
    return {ok:false,msg:r.data.msg||"Não foi possível mover para a Supply Stash",code:r.code};
  });
}
/** Fusion da Exaltation Forge — autoritativa no servidor. O caminho antigo
 * fundia no espelho local: um sync do shared_inventory chegando antes do
 * save sobrescrevia p.itemInstances com a cópia velha (o tier sumia do item
 * e o parceiro/consumo ressuscitavam). Só na cidade. */
function accountForgeFuse(token,charId,opts){
  opts=opts||{};
  return accountQueueSave(async()=>{
    if(!accountLeaseAllowsSimulation())return {ok:false};
    const id=String(charId||"");
    const cache=await accountEnsureVersions(token,[id]);
    const summary=cache.find((c)=>String(c.id)===id);
    const body=Object.assign({token,char_id:Number(charId),
      inst_id:String(opts.instId||""),use_core:!!opts.useCore,
      convergence:!!opts.convergence,
      partner_inst_id:String(opts.partnerInstId||""),
      expected_version:Number(summary&&summary.saveVersion)||0},accountLeaseFields());
    const r=await _api("POST","/api/forge/fuse",body);
    if(r.data.ok){
      if(r.data.character)accountMergeCharacterCache([r.data.character]);
      accountMaybeApplyShared(r.data);
      if(typeof G!=="undefined"&&G.p&&String(G.p.id)===id){
        if(r.data.bag)G.p.bag=r.data.bag||{};
        if(r.data.itemInstances)G.p.itemInstances=r.data.itemInstances||[];
        if(r.data.dust!==undefined)G.p.dust=Math.max(0,Number(r.data.dust)||0);
        if(r.data.slivers!==undefined)G.p.slivers=Math.max(0,Number(r.data.slivers)||0);
        if(r.data.exaltedCores!==undefined)G.p.exaltedCores=Math.max(0,Number(r.data.exaltedCores)||0);
        if(r.data.gold!==undefined){
          G.p.gold=Math.max(0,Math.floor(Number(r.data.gold)||0));
          if(typeof accountSetGold==="function")accountSetGold(G.p.gold);
        }
      }
      return {ok:true,success:!!r.data.success,tier:Number(r.data.tier)||0,msg:r.data.msg,
        saveVersion:r.data.saveVersion};
    }
    if(r.code===423)accountLeaseMarkLost(r.data.msg);
    if(r.code===409)accountSaveConflict([id],r.data.characters||[],r.data.msg);
    return {ok:false,msg:r.data.msg||"A fusão falhou",code:r.code};
  });
}

/** Transfer (regular e Convergence) — autoritativo no servidor pelo mesmo
 * motivo da fusion. convergence:true = classificação 4, sem perda de tier. */
function accountForgeTransfer(token,charId,opts){
  opts=opts||{};
  return accountQueueSave(async()=>{
    if(!accountLeaseAllowsSimulation())return {ok:false};
    const id=String(charId||"");
    const cache=await accountEnsureVersions(token,[id]);
    const summary=cache.find((c)=>String(c.id)===id);
    const body=Object.assign({token,char_id:Number(charId),
      donor_inst_id:String(opts.donorInstId||""),
      target_inst_id:String(opts.targetInstId||""),
      convergence:!!opts.convergence,
      expected_version:Number(summary&&summary.saveVersion)||0},accountLeaseFields());
    const r=await _api("POST","/api/forge/transfer",body);
    if(r.data.ok){
      if(r.data.character)accountMergeCharacterCache([r.data.character]);
      accountMaybeApplyShared(r.data);
      if(typeof G!=="undefined"&&G.p&&String(G.p.id)===id){
        if(r.data.bag)G.p.bag=r.data.bag||{};
        if(r.data.itemInstances)G.p.itemInstances=r.data.itemInstances||[];
        if(r.data.dust!==undefined)G.p.dust=Math.max(0,Number(r.data.dust)||0);
        if(r.data.slivers!==undefined)G.p.slivers=Math.max(0,Number(r.data.slivers)||0);
        if(r.data.exaltedCores!==undefined)G.p.exaltedCores=Math.max(0,Number(r.data.exaltedCores)||0);
        if(r.data.gold!==undefined){
          G.p.gold=Math.max(0,Math.floor(Number(r.data.gold)||0));
          if(typeof accountSetGold==="function")accountSetGold(G.p.gold);
        }
      }
      return {ok:true,success:!!r.data.success,tier:Number(r.data.tier)||0,msg:r.data.msg,
        saveVersion:r.data.saveVersion};
    }
    if(r.code===423)accountLeaseMarkLost(r.data.msg);
    if(r.code===409)accountSaveConflict([id],r.data.characters||[],r.data.msg);
    return {ok:false,msg:r.data.msg||"A transferência falhou",code:r.code};
  });
}
/** Conversion of Dust and Slivers — autoritativa no servidor (mesmo motivo
 * da fusion/transfer: mutar o espelho local revertia no próximo sync do
 * shared — o Dust gasto voltava e o limite resetava p/ 100). Só na cidade. */
function accountForgeConversion(token,charId,action){
  return accountQueueSave(async()=>{
    if(!accountLeaseAllowsSimulation())return {ok:false};
    const id=String(charId||"");
    const cache=await accountEnsureVersions(token,[id]);
    const summary=cache.find((c)=>String(c.id)===id);
    const body=Object.assign({token,char_id:Number(charId),action:String(action||""),
      expected_version:Number(summary&&summary.saveVersion)||0},accountLeaseFields());
    const r=await _api("POST","/api/forge/conversion",body);
    if(r.data.ok){
      if(r.data.character)accountMergeCharacterCache([r.data.character]);
      accountMaybeApplyShared(r.data);
      if(typeof G!=="undefined"&&G.p&&String(G.p.id)===id){
        if(r.data.dust!==undefined)G.p.dust=Math.max(0,Number(r.data.dust)||0);
        if(r.data.dustLimit!==undefined)G.p.dustLimit=Math.max(100,Math.min(325,Math.floor(Number(r.data.dustLimit)||100)));
        if(r.data.slivers!==undefined)G.p.slivers=Math.max(0,Number(r.data.slivers)||0);
        if(r.data.exaltedCores!==undefined)G.p.exaltedCores=Math.max(0,Number(r.data.exaltedCores)||0);
      }
      return {ok:true,msg:r.data.msg,saveVersion:r.data.saveVersion};
    }
    if(r.code===423)accountLeaseMarkLost(r.data.msg);
    if(r.code===409)accountSaveConflict([id],r.data.characters||[],r.data.msg);
    return {ok:false,msg:r.data.msg||"A conversão falhou",code:r.code};
  });
}
/** Retira da Supply Stash (bag/pouch/destroy). supplyStash é protected no PUT. */
function accountWithdrawFromSupplyStash(token,charId,opts){
  opts=opts||{};
  const slug=String(opts.slug||"");
  const dest=String(opts.dest||"bag");
  const qty=opts.qty!=null?Number(opts.qty):null;
  const onlineCombat=typeof onlineAuthorityCombat==="function"&&onlineAuthorityCombat();
  if(onlineCombat&&ACCOUNT_INSTANCE.id&&ACCOUNT_INSTANCE.status==="active"){
    return accountQueueInstance(async()=>{
      if(!accountLeaseAllowsSimulation())return {ok:false};
      const body=Object.assign({token,char_id:Number(charId),slug,dest,
        instance_id:ACCOUNT_INSTANCE.id,expected_version:ACCOUNT_INSTANCE.version},accountLeaseFields());
      if(qty!=null&&Number.isFinite(qty))body.qty=qty;
      const r=await _api("POST","/api/instance/stash-withdraw",body);
      if(r.data.ok){
        accountMaybeApplyShared(r.data);
        accountInstanceApply(r.data.instance);
        return {ok:true,state:r.data.instance&&r.data.instance.state,
          version:r.data.instance&&r.data.instance.version};
      }
      if(r.code===423)accountLeaseMarkLost(r.data.msg);if(r.data.instance)accountInstanceApply(r.data.instance);
      return {ok:false,msg:r.data.msg||"Não foi possível retirar da Supply Stash"};
    });
  }
  return accountQueueSave(async()=>{
    if(!accountLeaseAllowsSimulation())return {ok:false};
    const id=String(charId||"");
    const cache=await accountEnsureVersions(token,[id]);
    const summary=cache.find((c)=>String(c.id)===id);
    const body=Object.assign({
      token,char_id:Number(charId),slug,dest,
      expected_version:Number(summary&&summary.saveVersion)||0,
    },accountLeaseFields());
    if(qty!=null&&Number.isFinite(qty))body.qty=qty;
    const r=await _api("POST","/api/stash/withdraw",body);
    if(r.data.ok){
      if(r.data.character)accountMergeCharacterCache([r.data.character]);
      accountMaybeApplyShared(r.data);
      if(typeof G!=="undefined"&&G.p&&String(G.p.id)===id){
        if(r.data.supplyStash)G.p.supplyStash=r.data.supplyStash||{};
        if(r.data.lootPouch)G.p.lootPouch=r.data.lootPouch||{};
        if(r.data.bag)G.p.bag=r.data.bag||{};
        if(r.data.itemInstances)G.p.itemInstances=r.data.itemInstances||[];
      }
      return {ok:true,supplyStash:r.data.supplyStash,lootPouch:r.data.lootPouch,
        bag:r.data.bag,itemInstances:r.data.itemInstances,saveVersion:r.data.saveVersion};
    }
    if(r.code===423)accountLeaseMarkLost(r.data.msg);
    if(r.code===409)accountSaveConflict([id],r.data.characters||[],r.data.msg);
    return {ok:false,msg:r.data.msg||"Não foi possível retirar da Supply Stash",code:r.code};
  });
}
/** Equipa 1 item da Supply Stash (supplyStash protected no PUT). */
function accountEquipFromSupplyStash(token,charId,opts){
  opts=opts||{};
  const slug=String(opts.slug||"");
  const slot=opts.slot!=null?String(opts.slot):"";
  const onlineCombat=typeof onlineAuthorityCombat==="function"&&onlineAuthorityCombat();
  if(onlineCombat&&ACCOUNT_INSTANCE.id&&ACCOUNT_INSTANCE.status==="active"){
    return accountQueueInstance(async()=>{
      if(!accountLeaseAllowsSimulation())return {ok:false};
      const body=Object.assign({token,char_id:Number(charId),slug,
        instance_id:ACCOUNT_INSTANCE.id,expected_version:ACCOUNT_INSTANCE.version},accountLeaseFields());
      if(slot)body.slot=slot;
      const r=await _api("POST","/api/instance/stash-equip",body);
      if(r.data.ok){
        accountMaybeApplyShared(r.data);
        accountInstanceApply(r.data.instance);
        return {ok:true,state:r.data.instance&&r.data.instance.state,
          version:r.data.instance&&r.data.instance.version};
      }
      if(r.code===423)accountLeaseMarkLost(r.data.msg);if(r.data.instance)accountInstanceApply(r.data.instance);
      return {ok:false,msg:r.data.msg||"Não foi possível equipar da Supply Stash"};
    });
  }
  return accountQueueSave(async()=>{
    if(!accountLeaseAllowsSimulation())return {ok:false};
    const id=String(charId||"");
    const cache=await accountEnsureVersions(token,[id]);
    const summary=cache.find((c)=>String(c.id)===id);
    const body=Object.assign({
      token,char_id:Number(charId),slug,
      expected_version:Number(summary&&summary.saveVersion)||0,
    },accountLeaseFields());
    if(slot)body.slot=slot;
    const r=await _api("POST","/api/stash/equip",body);
    if(r.data.ok){
      if(r.data.character)accountMergeCharacterCache([r.data.character]);
      accountMaybeApplyShared(r.data);
      if(typeof G!=="undefined"&&G.p&&String(G.p.id)===id){
        if(r.data.supplyStash)G.p.supplyStash=r.data.supplyStash||{};
        if(r.data.equip)G.p.equip=r.data.equip||{};
        if(r.data.bag)G.p.bag=r.data.bag||{};
        if(r.data.itemInstances)G.p.itemInstances=r.data.itemInstances||[];
      }
      return {ok:true,supplyStash:r.data.supplyStash,equip:r.data.equip,
        bag:r.data.bag,itemInstances:r.data.itemInstances,saveVersion:r.data.saveVersion};
    }
    if(r.code===423)accountLeaseMarkLost(r.data.msg);
    if(r.code===409)accountSaveConflict([id],r.data.characters||[],r.data.msg);
    return {ok:false,msg:r.data.msg||"Não foi possível equipar da Supply Stash",code:r.code};
  });
}
/** Move Loot Pouch → backpack com persistência (lootPouch é protected no PUT). */
function accountMovePouchToBag(token,charId,opts){
  opts=opts||{};
  const slug=String(opts.slug||"");
  const qty=opts.qty!=null?Number(opts.qty):null;
  const onlineCombat=typeof onlineAuthorityCombat==="function"&&onlineAuthorityCombat();
  if(onlineCombat&&ACCOUNT_INSTANCE.id&&ACCOUNT_INSTANCE.status==="active"){
    return accountQueueInstance(async()=>{
      if(!accountLeaseAllowsSimulation())return {ok:false};
      const body=Object.assign({token,char_id:Number(charId),slug,
        instance_id:ACCOUNT_INSTANCE.id,expected_version:ACCOUNT_INSTANCE.version},accountLeaseFields());
      if(qty!=null&&Number.isFinite(qty))body.qty=qty;
      const r=await _api("POST","/api/instance/pouch-to-bag",body);
      if(r.data.ok){
        accountInstanceApply(r.data.instance);
        return {ok:true,state:r.data.instance&&r.data.instance.state,
          version:r.data.instance&&r.data.instance.version};
      }
      if(r.code===423)accountLeaseMarkLost(r.data.msg);if(r.data.instance)accountInstanceApply(r.data.instance);
      return {ok:false,msg:r.data.msg||"Não foi possível mover para a backpack"};
    });
  }
  return accountQueueSave(async()=>{
    if(!accountLeaseAllowsSimulation())return {ok:false};
    const id=String(charId||"");
    const cache=await accountEnsureVersions(token,[id]);
    const summary=cache.find((c)=>String(c.id)===id);
    const body=Object.assign({
      token,char_id:Number(charId),slug,
      expected_version:Number(summary&&summary.saveVersion)||0,
    },accountLeaseFields());
    if(qty!=null&&Number.isFinite(qty))body.qty=qty;
    const r=await _api("POST","/api/pouch/to-bag",body);
    if(r.data.ok){
      if(r.data.character)accountMergeCharacterCache([r.data.character]);
      accountMaybeApplyShared(r.data);
      if(typeof G!=="undefined"&&G.p&&String(G.p.id)===id){
        if(r.data.lootPouch)G.p.lootPouch=r.data.lootPouch||{};
        if(r.data.bag)G.p.bag=r.data.bag||{};
        if(r.data.itemInstances)G.p.itemInstances=r.data.itemInstances||[];
      }
      return {ok:true,lootPouch:r.data.lootPouch,bag:r.data.bag,
        itemInstances:r.data.itemInstances,saveVersion:r.data.saveVersion};
    }
    if(r.code===423)accountLeaseMarkLost(r.data.msg);
    if(r.code===409)accountSaveConflict([id],r.data.characters||[],r.data.msg);
    return {ok:false,msg:r.data.msg||"Não foi possível mover para a backpack",code:r.code};
  });
}
/* Move backpack → Loot Pouch com persistência (espelho do accountMovePouchToBag).
 * Sem a API o movimento local "voltava": a bag é compartilhada e o PUT comum
 * não persiste a mudança durante combate online / restaura o shared. */
function accountMoveBagToPouch(token,charId,opts){
  opts=opts||{};
  const slug=String(opts.slug||"");
  const qty=opts.qty!=null?Number(opts.qty):null;
  const instId=opts.instId!=null&&opts.instId!==""?String(opts.instId):"";
  const onlineCombat=typeof onlineAuthorityCombat==="function"&&onlineAuthorityCombat();
  if(onlineCombat&&ACCOUNT_INSTANCE.id&&ACCOUNT_INSTANCE.status==="active"){
    return accountQueueInstance(async()=>{
      if(!accountLeaseAllowsSimulation())return {ok:false};
      const body=Object.assign({token,char_id:Number(charId),slug,
        instance_id:ACCOUNT_INSTANCE.id,expected_version:ACCOUNT_INSTANCE.version},accountLeaseFields());
      if(qty!=null&&Number.isFinite(qty))body.qty=qty;
      if(instId)body.inst_id=instId;
      const r=await _api("POST","/api/instance/bag-to-pouch",body);
      if(r.data.ok){
        accountInstanceApply(r.data.instance);
        accountMaybeApplyShared(r.data);
        return {ok:true,state:r.data.instance&&r.data.instance.state,
          version:r.data.instance&&r.data.instance.version};
      }
      if(r.code===423)accountLeaseMarkLost(r.data.msg);if(r.data.instance)accountInstanceApply(r.data.instance);
      return {ok:false,msg:r.data.msg||"Não foi possível mover para a Loot Pouch"};
    });
  }
  return accountQueueSave(async()=>{
    if(!accountLeaseAllowsSimulation())return {ok:false};
    const id=String(charId||"");
    const cache=await accountEnsureVersions(token,[id]);
    const summary=cache.find((c)=>String(c.id)===id);
    const body=Object.assign({
      token,char_id:Number(charId),slug,
      expected_version:Number(summary&&summary.saveVersion)||0,
    },accountLeaseFields());
    if(qty!=null&&Number.isFinite(qty))body.qty=qty;
    if(instId)body.inst_id=instId;
    const r=await _api("POST","/api/pouch/from-bag",body);
    if(r.data.ok){
      if(r.data.character)accountMergeCharacterCache([r.data.character]);
      accountMaybeApplyShared(r.data);
      if(typeof G!=="undefined"&&G.p&&String(G.p.id)===id){
        if(r.data.lootPouch)G.p.lootPouch=r.data.lootPouch||{};
        if(r.data.bag)G.p.bag=r.data.bag||{};
        if(r.data.itemInstances)G.p.itemInstances=r.data.itemInstances||[];
      }
      return {ok:true,lootPouch:r.data.lootPouch,bag:r.data.bag,
        itemInstances:r.data.itemInstances,saveVersion:r.data.saveVersion};
    }
    if(r.code===423)accountLeaseMarkLost(r.data.msg);
    if(r.code===409)accountSaveConflict([id],r.data.characters||[],r.data.msg);
    return {ok:false,msg:r.data.msg||"Não foi possível mover para a Loot Pouch",code:r.code};
  });
}
/** Persiste Auto Supply Stash (online: instância em combate ou personagem na cidade). */
function accountSetAutoSupplyStash(token,charId,slug,on){
  slug=String(slug||"");
  const onlineCombat=typeof onlineAuthorityCombat==="function"&&onlineAuthorityCombat();
  if(onlineCombat&&ACCOUNT_INSTANCE.id&&ACCOUNT_INSTANCE.status==="active"){
    return accountQueueInstance(async()=>{
      if(!accountLeaseAllowsSimulation())return {ok:false};
      const body=Object.assign({token,char_id:Number(charId),slug,on:!!on,
        instance_id:ACCOUNT_INSTANCE.id,expected_version:ACCOUNT_INSTANCE.version},accountLeaseFields());
      const r=await _api("POST","/api/instance/stash-auto",body);
      if(r.data.ok){
        accountInstanceApply(r.data.instance);
        return {ok:true,slug,on:!!on,state:r.data.instance&&r.data.instance.state,
          version:r.data.instance&&r.data.instance.version};
      }
      if(r.code===423)accountLeaseMarkLost(r.data.msg);if(r.data.instance)accountInstanceApply(r.data.instance);
      return {ok:false,msg:r.data.msg||"Não foi possível salvar Auto Supply Stash"};
    });
  }
  return accountQueueSave(async()=>{
    if(!accountLeaseAllowsSimulation())return {ok:false};
    const id=String(charId||"");
    const cache=await accountEnsureVersions(token,[id]);
    const summary=cache.find((c)=>String(c.id)===id);
    const body=Object.assign({
      token,char_id:Number(charId),slug,on:!!on,
      expected_version:Number(summary&&summary.saveVersion)||0,
    },accountLeaseFields());
    const r=await _api("POST","/api/stash/auto",body);
    if(r.data.ok){
      if(r.data.character)accountMergeCharacterCache([r.data.character]);
      if(r.data.autoSupplyStash&&typeof G!=="undefined"&&G.p&&String(G.p.id)===id){
        G.p.config=G.p.config||{};
        G.p.config.autoSupplyStash=r.data.autoSupplyStash||{};
      }
      return {ok:true,slug,on:!!on,autoSupplyStash:r.data.autoSupplyStash,saveVersion:r.data.saveVersion};
    }
    if(r.code===423)accountLeaseMarkLost(r.data.msg);
    if(r.code===409)accountSaveConflict([id],r.data.characters||[],r.data.msg);
    return {ok:false,msg:r.data.msg||"Não foi possível salvar Auto Supply Stash",code:r.code};
  });
}
/** Persiste lootConfig (NÃO COLETAR / NÃO VENDER) online. */
function accountSetLootConfig(token,charId,lootConfig){
  lootConfig=lootConfig&&typeof lootConfig==="object"&&!Array.isArray(lootConfig)
    ?lootConfig:{noCollect:[],noSell:[]};
  const onlineCombat=typeof onlineAuthorityCombat==="function"&&onlineAuthorityCombat();
  if(onlineCombat&&ACCOUNT_INSTANCE.id&&ACCOUNT_INSTANCE.status==="active"){
    return accountQueueInstance(async()=>{
      if(!accountLeaseAllowsSimulation())return {ok:false};
      const body=Object.assign({token,char_id:Number(charId),lootConfig,
        instance_id:ACCOUNT_INSTANCE.id,expected_version:ACCOUNT_INSTANCE.version},accountLeaseFields());
      const r=await _api("POST","/api/instance/loot-config",body);
      if(r.data.ok){
        accountInstanceApply(r.data.instance);
        return {ok:true,lootConfig:r.data.lootConfig||lootConfig,state:r.data.instance&&r.data.instance.state,
          version:r.data.instance&&r.data.instance.version};
      }
      if(r.code===423)accountLeaseMarkLost(r.data.msg);if(r.data.instance)accountInstanceApply(r.data.instance);
      return {ok:false,msg:r.data.msg||"Não foi possível salvar loot config"};
    });
  }
  return accountQueueSave(async()=>{
    if(!accountLeaseAllowsSimulation())return {ok:false};
    const id=String(charId||"");
    const cache=await accountEnsureVersions(token,[id]);
    const summary=cache.find((c)=>String(c.id)===id);
    const body=Object.assign({
      token,char_id:Number(charId),lootConfig,
      expected_version:Number(summary&&summary.saveVersion)||0,
    },accountLeaseFields());
    const r=await _api("POST","/api/loot/config",body);
    if(r.data.ok){
      if(r.data.character)accountMergeCharacterCache([r.data.character]);
      if(r.data.lootConfig&&typeof G!=="undefined"&&G.p&&String(G.p.id)===id){
        G.p.lootConfig=r.data.lootConfig||{noCollect:[],noSell:[]};
      }
      return {ok:true,lootConfig:r.data.lootConfig,saveVersion:r.data.saveVersion};
    }
    if(r.code===423)accountLeaseMarkLost(r.data.msg);
    if(r.code===409)accountSaveConflict([id],r.data.characters||[],r.data.msg);
    return {ok:false,msg:r.data.msg||"Não foi possível salvar loot config",code:r.code};
  });
}
function accountRefreshInstance(token){
  return accountQueueInstance(async()=>{
    const charId=typeof sessionCharId==="function"?sessionCharId():"";
    const r=await _api("GET","/api/instance?char_id="+encodeURIComponent(charId||""),null,token);
    if(!r.data.ok)return {ok:false};
    if(!r.data.instance){
      if(ACCOUNT_INSTANCE_CAN_CREATE)ACCOUNT_INSTANCE={id:"",version:0,status:null};
      else accountInstanceApply(null);
      return {ok:true,state:null,lastStatus:r.data.lastStatus||null};
    }
    if(!accountRemoteInstanceMatchesCombat(r.data.instance))
      return {ok:true,state:null,stale:true,lastStatus:r.data.instance.status||"active"};
    accountInstanceApply(r.data.instance);return {ok:true,state:r.data.instance.state,meta:r.data.instance};
  });
}
function accountEndInstance(token,reason){
  ACCOUNT_INSTANCE_EPOCH+=1;const endEpoch=ACCOUNT_INSTANCE_EPOCH;ACCOUNT_INSTANCE_CAN_CREATE=false;
  return accountQueueInstance(async()=>{
    /* Retry em 409: um tick pode bumpar a version entre o último apply e
     * este end — abandonar no 1º conflito deixava a row ANTIGA 'active' no
     * servidor, e ela recusava TODOS os creates seguintes com 409 (arena
     * órfã → watchdog 45s). O apply traz a version fresca; tenta de novo. */
    for(let attempt=0;attempt<4;attempt++){
      if(!ACCOUNT_INSTANCE.id||ACCOUNT_INSTANCE.status!=="active")return true;
      if(!accountLeaseAllowsSimulation())return false;
      const r=await _api("POST","/api/instance/end",Object.assign({token,
        char_id:typeof sessionCharId==="function"?sessionCharId():null,
        instance_id:ACCOUNT_INSTANCE.id,expected_version:ACCOUNT_INSTANCE.version,reason:reason||"finished"},accountLeaseFields()));
      if(r.data.ok){
        // O tick final do end avança save_version; sem este merge o PUT seguinte
        // sai com expected_version obsoleto e gera 409 rotineiro no templo.
        if(r.data.characters&&r.data.characters.length)accountMergeCharacterCache(r.data.characters);
        const newerGeneration=ACCOUNT_INSTANCE_EPOCH!==endEpoch;accountInstanceApply(null);
        if(newerGeneration)ACCOUNT_INSTANCE_CAN_CREATE=true;return true;}
      if(r.code===423){accountLeaseMarkLost(r.data.msg);return false;}
      if(r.code===409){
        accountInstanceApply(r.data.instance||null);
        // Mesma regra do ok acima: se uma geração nova já começou (boss entry),
        // o create enfileirado não pode morrer com CAN_CREATE zerado por este
        // apply — só restaura quando nada ativo foi reatado.
        if(ACCOUNT_INSTANCE_EPOCH!==endEpoch&&ACCOUNT_INSTANCE.status!=="active")
          ACCOUNT_INSTANCE_CAN_CREATE=true;
        continue;
      }
      return false;
    }
    return false;
  });
}

const ACCOUNT_SYNC_CURSOR_KEY="tibia-idle-sync-cursor-v1";
let ACCOUNT_SYNC={source:null,token:"",errors:0,totalFailures:0,reconnect:null,poll:null,
  stopped:true,charRefresh:null,starting:null,generation:0,disabled:false};
function accountSyncProtocolSupported(){return ACCOUNT_SERVER_CONFIG.syncProtocol==="sse-v2";}
function accountSyncCursor(value){
  if(value!==undefined){try{sessionStorage.setItem(ACCOUNT_SYNC_CURSOR_KEY,String(value));}catch(e){}return Number(value)||0;}
  try{return Number(sessionStorage.getItem(ACCOUNT_SYNC_CURSOR_KEY)||0);}catch(e){return 0;}
}
function accountSyncDispatch(type,detail){try{window.dispatchEvent(new CustomEvent("tibia-idle-sync-"+type,{detail:detail||{}}));}catch(e){}}
async function accountSyncRefreshCharacters(token){
  if(ACCOUNT_SYNC.charRefresh)return ACCOUNT_SYNC.charRefresh;
  const inventoryEpoch=ACCOUNT_INVENTORY_EPOCH;
  ACCOUNT_SYNC.charRefresh=accountMe(token).then((fresh)=>{
    if(fresh.ok){
      accountCharacterCacheWrite(fresh.characters||[]);
      // TEMPO REAL da pouch da conta: /api/me traz o sharedInventory (pouch
      // única). Fora de combate aplica no personagem ativo e re-renderiza a
      // Loot Pouch — assim uma venda/movimentação feita em outra aba ou por
      // outro personagem aparece na hora, sem recarregar.
      try{
        if(fresh.sharedInventory&&inventoryEpoch===ACCOUNT_INVENTORY_EPOCH&&!ACCOUNT_SAVE_PENDING&&
           typeof G!=="undefined"&&G&&G.p&&!(typeof onlineAuthorityCombat==="function"&&onlineAuthorityCombat())){
          accountApplySharedInventory(fresh.sharedInventory);
          if(typeof renderLootPouch==="function")renderLootPouch(G.p);
          if(typeof renderInventory==="function")renderInventory(G.p);
          if(typeof updatePartyPanelLiveBars==="function")updatePartyPanelLiveBars();
        }
      }catch(e){/* aplicação em tempo real é best-effort */}
      accountSyncDispatch("character",fresh);
    }
    return fresh;
  }).finally(()=>{ACCOUNT_SYNC.charRefresh=null;});return ACCOUNT_SYNC.charRefresh;
}
function accountSyncFallback(token){
  if(ACCOUNT_SYNC.poll)return;ACCOUNT_SYNC.poll=setInterval(async()=>{
    const state=await _api("GET","/api/sync/state",null,token);
    if(!state.data.ok)return;accountSyncCursor(state.data.cursor);
    await accountSyncRefreshCharacters(token);
    const instance=await accountRefreshInstance(token);if(instance.ok)accountSyncDispatch("instance",instance);
    accountSyncDispatch("party",state.data.party||{});
  },5000);
}
function accountSyncStopFallback(){if(ACCOUNT_SYNC.poll){clearInterval(ACCOUNT_SYNC.poll);ACCOUNT_SYNC.poll=null;}}
function accountStartSync(token){
  if(!token)return Promise.resolve(false);
  // Servidor anterior ao protocolo sse-v2 devolve 401 para tickets expirados.
  // Não abra EventSource nesse caso: party polling e ticks HTTP continuam.
  if(!accountSyncProtocolSupported()){ACCOUNT_SYNC.disabled=true;return Promise.resolve(false);}
  if(ACCOUNT_SYNC.disabled)return Promise.resolve(false);
  if(ACCOUNT_SYNC.source&&ACCOUNT_SYNC.token===token)return Promise.resolve(true);
  if(ACCOUNT_SYNC.starting&&ACCOUNT_SYNC.token===token)return ACCOUNT_SYNC.starting;
  ACCOUNT_SYNC.generation++;const generation=ACCOUNT_SYNC.generation;
  if(ACCOUNT_SYNC.source){try{ACCOUNT_SYNC.source.close();}catch(e){}}
  ACCOUNT_SYNC.source=null;clearTimeout(ACCOUNT_SYNC.reconnect);ACCOUNT_SYNC.reconnect=null;accountSyncStopFallback();
  ACCOUNT_SYNC.stopped=false;ACCOUNT_SYNC.token=token;
  const run=accountStartSyncNow(token,generation).finally(()=>{
    if(ACCOUNT_SYNC.generation===generation)ACCOUNT_SYNC.starting=null;
  });
  ACCOUNT_SYNC.starting=run;return run;
}
async function accountStartSyncNow(token,generation){
  if(typeof EventSource==="undefined"){accountSyncFallback(token);return false;}
  const ticket=await _api("POST","/api/sync/ticket",{token});
  if(ACCOUNT_SYNC.stopped||ACCOUNT_SYNC.generation!==generation)return false;
  if(!ticket.data.ok){ACCOUNT_SYNC.totalFailures++;accountSyncFallback(token);
    if(ACCOUNT_SYNC.totalFailures<5)ACCOUNT_SYNC.reconnect=setTimeout(()=>accountStartSync(token),5000);
    else ACCOUNT_SYNC.disabled=true;return false;}
  const url=ACCOUNT_API_URL+"/api/sync/events?ticket="+encodeURIComponent(ticket.data.ticket)+
    "&lastEventId="+encodeURIComponent(accountSyncCursor());
  const source=new EventSource(url);ACCOUNT_SYNC.source=source;
  const renewTicket=()=>{if(ACCOUNT_SYNC.stopped||source!==ACCOUNT_SYNC.source)return;
    try{source.close();}catch(e){}ACCOUNT_SYNC.source=null;accountSyncFallback(token);
    clearTimeout(ACCOUNT_SYNC.reconnect);ACCOUNT_SYNC.reconnect=setTimeout(()=>accountStartSync(token),250);};
  const receive=(type,event)=>{
    if(event.lastEventId)accountSyncCursor(event.lastEventId);let data={};try{data=JSON.parse(event.data||"{}");}catch(e){}
    if(type==="sync-expired"){accountSyncDispatch("disconnected",{reason:data.reason||"ticket-expired"});renewTicket();return;}
    if(type==="lease"){
      if(data.holderId&&data.holderId!==ACCOUNT_LEASE_PAGE_HOLDER&&ACCOUNT_LEASE.active&&data.action!=="release")
        accountLeaseMarkLost("Outra aba ou dispositivo assumiu o controle.");
      accountSyncDispatch("lease",data);return;
    }
    if(type==="instance"){
      if(data.holderId&&data.holderId===ACCOUNT_LEASE_PAGE_HOLDER)return;
      if(Number(data.version)<=Number(ACCOUNT_INSTANCE.version)&&data.status===ACCOUNT_INSTANCE.status)return;
      // Batalha PvP: cada tick do roster publica um "instance" para TODAS as
      // contas da guerra — um GET do estado inteiro por evento ×15 contas
      // derrubava servidor e aba ("combate travado"). O tick próprio do
      // cliente já devolve o estado; eventos sem source:"tick" (start/resume,
      // checkpoint, término) seguem normais.
      if(data.source==="tick"&&typeof G!=="undefined"&&G&&G.combat&&G.combat.pvpBattle)return;
      const matchesCurrent=!!(data.id&&String(data.id)===String(ACCOUNT_INSTANCE.id));
      accountRefreshInstance(token).then((fresh)=>{if(fresh.ok)accountSyncDispatch("instance",Object.assign({},fresh,
        {event:Object.assign({},data,{matchesCurrent})}));});return;
    }
    /* Lote vivo do pump: eventos/entidades da instância em ~300ms — chegam
     * prontos no payload (sem GET extra como o tipo "instance"). */
    if(type==="instance-live"){accountSyncDispatch("instance-live",data);return;}
    if(type==="guild-hall-live"){accountSyncDispatch("guild-hall-live",data);return;}
    if(type==="guild-hall-vault"){accountSyncDispatch("guild-hall-vault",data);return;}
    if(type==="character"){accountSyncRefreshCharacters(token);return;}
    if(type==="party"||type==="party-inbox"){accountSyncDispatch("party",data);return;}
    if(type==="mega-lobby"){accountSyncDispatch("mega-lobby",data);return;}
    if(type==="pale-lobby"){accountSyncDispatch("pale-lobby",data);return;}
    if(type==="snapshot-required"){
      accountSyncRefreshCharacters(token);accountRefreshInstance(token).then((fresh)=>accountSyncDispatch("instance",fresh));
      accountSyncDispatch("party",data);
    }
    if(type==="maintenance"){
      accountNotifyMaintenance({
        active:!!data.active,
        endsAt:Number(data.endsAt)||0,
        remainingMs:Math.max(0,Number(data.remainingMs)||0),
        remainingSec:Math.max(0,Number(data.remainingSec)||0),
      });
    }
    if(type==="world-boss"){accountSyncDispatch("world-boss",data);return;}
    if(type==="quest"){accountSyncDispatch("quest",data);return;}
    if(type==="pvp"){accountSyncDispatch("pvp",data);return;}
    if(type==="rmt"){accountSyncDispatch("rmt",data);return;}
    if(type==="announce"){
      try{window.dispatchEvent(new CustomEvent("tibia-idle-announce",{detail:data}));}catch(e){}
      return;
    }
  };
  for(const type of ["lease","instance","instance-live","guild-hall-live","guild-hall-vault","character","party","party-inbox","mega-lobby","pale-lobby","snapshot-required","sync-expired","maintenance","world-boss","quest","announce","pvp","rmt"])
    source.addEventListener(type,(event)=>receive(type,event));
  const connected=(event)=>{if(event&&event.lastEventId)accountSyncCursor(event.lastEventId);
    ACCOUNT_SYNC.errors=0;ACCOUNT_SYNC.totalFailures=0;accountSyncStopFallback();accountSyncDispatch("connected",{});};
  source.addEventListener("ready",connected);source.onopen=()=>connected(null);
  source.onerror=()=>{if(ACCOUNT_SYNC.stopped||source!==ACCOUNT_SYNC.source)return;
    ACCOUNT_SYNC.errors++;ACCOUNT_SYNC.totalFailures++;accountSyncDispatch("disconnected",{attempt:ACCOUNT_SYNC.totalFailures});
    if(ACCOUNT_SYNC.totalFailures>=5){try{source.close();}catch(e){}ACCOUNT_SYNC.source=null;
      ACCOUNT_SYNC.disabled=true;accountSyncFallback(token);return;}
    if(ACCOUNT_SYNC.errors>=3){try{source.close();}catch(e){}ACCOUNT_SYNC.source=null;accountSyncFallback(token);
      clearTimeout(ACCOUNT_SYNC.reconnect);ACCOUNT_SYNC.reconnect=setTimeout(()=>accountStartSync(token),Math.min(15000,1000*ACCOUNT_SYNC.totalFailures));}};
  return true;
}
function accountStopSync(){ACCOUNT_SYNC.stopped=true;ACCOUNT_SYNC.generation++;
  if(ACCOUNT_SYNC.source){try{ACCOUNT_SYNC.source.close();}catch(e){}}
  ACCOUNT_SYNC.source=null;ACCOUNT_SYNC.starting=null;clearTimeout(ACCOUNT_SYNC.reconnect);ACCOUNT_SYNC.reconnect=null;
  accountSyncStopFallback();ACCOUNT_SYNC.token="";ACCOUNT_SYNC.errors=0;ACCOUNT_SYNC.totalFailures=0;ACCOUNT_SYNC.disabled=false;}

async function _api(method, path, body, token, options) {
  const headers = { "Content-Type": "application/json" },requestToken=String(token||(body&&body.token)||"");
  if(requestToken&&ACCOUNT_UNAUTHORIZED_TOKEN===requestToken)
    return {code:401,data:{ok:false,error:"SESSION_INVALID",msg:"Sessão expirada"}};
  // Lease/renew/tick mandam token no body; Bearer espelha o mesmo segredo para
  // endpoints que só leem Authorization e para proxies que exigem o header.
  if (requestToken) headers["Authorization"] = "Bearer " + requestToken;
  // Timeout: fetch não tem limite nativo — um request travado (rede/restart
  // do processo) congelava ACCOUNT_SAVE_QUEUE e, por cascata, a fila de
  // instância: o PUT de create nunca saía e a arena ficava órfã pra sempre.
  const apiTimeoutMs=Math.max(1000,Number(options&&options.timeoutMs)||25000);
  const apiSignal=(typeof AbortSignal!=="undefined"&&typeof AbortSignal.timeout==="function")
    ?AbortSignal.timeout(apiTimeoutMs):undefined;
  try {
    const r = await fetch(ACCOUNT_API_URL + path, {
      method: method,
      headers: headers,
      body: body ? JSON.stringify(body) : undefined,
      signal: apiSignal,
    });
    let data = {};
    try { data = await r.json(); } catch (e) { data = {}; }
    // APIs antigas misturam Bearer e `token` no body. Considere ambos para
    // desligar todos os loops ao primeiro 401 autenticado; login inválido não
    // traz token e portanto nunca passa por esta invalidação.
    // skipInvalidate: renew pós-restart usa o caminho SERVIDOR/Reconnect sem
    // apagar a sessão local (acquire/tick ainda invalidam se o token morreu).
    if(r.status===401&&requestToken&&!(options&&options.skipInvalidate))
      accountInvalidateSession(requestToken,data);
    if(r.status>0)accountNotifyServerReachable(true);
    return { code: r.status, data: data };
  } catch (error) {
    accountNotifyServerReachable(false);
    return { code: 0, data: { ok:false, error:"NETWORK_ERROR",
      msg:"Servidor indisponível. Verifique se a API está ligada." } };
  }
}
/* Monitor de /api/health: detecta queda (rede) e restart (bootId novo) sem
 * auto-reconnect agressivo. O botão Reconnect é obrigatório para retomar. */
const ACCOUNT_SERVER_FAIL_NEED=2;
const ACCOUNT_SERVER_HEALTH_ONLINE_MS=10000;
const ACCOUNT_SERVER_HEALTH_OFFLINE_MS=5000;
let ACCOUNT_SERVER_REACHABLE=true;
let ACCOUNT_SERVER_FORCED_OFFLINE=false;
let ACCOUNT_SERVER_FAIL_STREAK=0;
let ACCOUNT_SERVER_BOOT_ID="";
let ACCOUNT_SERVER_STARTED_AT=0;
let ACCOUNT_SERVER_LAST_REASON="";
let ACCOUNT_SERVER_HEALTH_TIMER=null;
let ACCOUNT_SERVER_HEALTH_INFLIGHT=null;

function accountServerForcedOffline(){return !!ACCOUNT_SERVER_FORCED_OFFLINE;}
function accountServerReachable(){return !!ACCOUNT_SERVER_REACHABLE;}
function accountServerBootId(){return ACCOUNT_SERVER_BOOT_ID;}
function accountServerDisconnectReason(){return ACCOUNT_SERVER_LAST_REASON||"";}

function accountNotifyServerPower(on){
  try{window.dispatchEvent(new CustomEvent("tibia-idle-server-power",{detail:{on:!!on}}));}catch(e){}
}

function applyPlayersOnlineCount(payload){
  const box=document.getElementById("players-online");
  const countEl=document.getElementById("players-online-count");
  if(!box||!countEl)return;
  /* Contas admin clicam no contador para ver quem está online. */
  if(!box.dataset.bound){
    box.dataset.bound="1";
    box.addEventListener("click",()=>{
      const acc=typeof sessionAccount==="function"?sessionAccount():null;
      if(!(acc&&acc.role==="admin"))return;
      if(typeof openAdminOnlineModal==="function")openAdminOnlineModal();
    });
  }
  const _acc=typeof sessionAccount==="function"?sessionAccount():null;
  box.classList.toggle("admin-clickable",!!(_acc&&_acc.role==="admin"));
  const online=payload&&typeof payload==="object"?payload:null;
  const total=online&&online.total!=null?Number(online.total)
    :(online&&online.onlineChars!=null?Number(online.onlineChars)+Number(online.offlineHunting||0):NaN);
  if(!Number.isFinite(total)){
    box.hidden=true;
    return;
  }
  countEl.textContent=String(Math.max(0,Math.floor(total)));
  box.hidden=false;
  const title=typeof t==="function"?t("players.onTitle"):"Personagens online ou em caçada offline";
  box.title=title;
  try{window.dispatchEvent(new CustomEvent("tibia-idle-players-online",{detail:online}));}catch(e){}
}

/* SERVER TIME (Brasília) + SERVER SAVE IN (contagem p/ 00h) na topbar. */
const SERVER_TZ="America/Sao_Paulo";
let _serverClockTimer=null,_serverClockFmt=null;
function _serverSaoPauloParts(){
  _serverClockFmt=_serverClockFmt||new Intl.DateTimeFormat("pt-BR",{timeZone:SERVER_TZ,
    hour12:false,hour:"2-digit",minute:"2-digit",second:"2-digit"});
  const parts={};
  for(const p of _serverClockFmt.formatToParts(new Date()))parts[p.type]=p.value;
  return parts;
}
function updateServerClock(){
  const timeEl=document.getElementById("server-time-text");
  const saveEl=document.getElementById("server-save-text");
  if(!timeEl&&!saveEl)return;
  const p=_serverSaoPauloParts();
  const h=Number(p.hour)%24,m=Number(p.minute)||0,s=Number(p.second)||0;
  if(timeEl)timeEl.textContent=`${String(h).padStart(2,"0")}:${String(m).padStart(2,"0")}:${String(s).padStart(2,"0")}`;
  if(saveEl){
    const rest=24*3600-(h*3600+m*60+s);
    const rh=Math.floor(rest/3600),rm=Math.floor((rest%3600)/60),rs=rest%60;
    saveEl.textContent=`${String(rh).padStart(2,"0")}:${String(rm).padStart(2,"0")}:${String(rs).padStart(2,"0")}`;
  }
}
if(!_serverClockTimer){_serverClockTimer=setInterval(updateServerClock,1000);updateServerClock();}

async function accountFetchOnlineCount(){
  if(!accountApiConfigured())return null;
  try{
    const response=await fetch(ACCOUNT_API_URL+"/api/online-count",{method:"GET",cache:"no-store"});
    let data={};
    try{data=await response.json();}catch(e){data={};}
    if(!response.ok||!data||!data.ok)return null;
    applyPlayersOnlineCount(data);
    return data;
  }catch(e){return null;}
}
function accountNotifyMaintenance(state){
  try{window.dispatchEvent(new CustomEvent("tibia-idle-maintenance",{detail:state||{}}));}catch(e){}
}
function accountApplyMaintenanceFromHealth(data){
  const m=data&&data.maintenance;
  if(!m||typeof m!=="object")return;
  const active=!!m.active&&Number(m.endsAt)>Date.now();
  accountNotifyMaintenance({
    active,
    endsAt:Number(m.endsAt)||0,
    remainingMs:Math.max(0,Number(m.remainingMs)||0),
    remainingSec:Math.max(0,Number(m.remainingSec)||0),
  });
}
function accountNotifyServerReachable(online){
  if(online){
    ACCOUNT_SERVER_FAIL_STREAK=0;
    // Disconnect forçado só sai pelo botão Reconnect (accountClearServerForcedOffline).
    if(ACCOUNT_SERVER_FORCED_OFFLINE){
      ACCOUNT_SERVER_REACHABLE=true;
      accountNotifyServerPower(true);
      return;
    }
    if(!ACCOUNT_SERVER_REACHABLE){
      ACCOUNT_SERVER_REACHABLE=true;
      accountNotifyServerPower(true);
      try{window.dispatchEvent(new CustomEvent("tibia-idle-server-online"));}catch(e){}
    }else{
      ACCOUNT_SERVER_REACHABLE=true;
      accountNotifyServerPower(true);
    }
    return;
  }
  ACCOUNT_SERVER_FAIL_STREAK++;
  if(ACCOUNT_SERVER_FAIL_STREAK<ACCOUNT_SERVER_FAIL_NEED)return;
  accountNotifyServerPower(false);
  accountForceServerDisconnect("network");
}

function accountLeaseSoftPause(){
  // Pausa simulação sem limpar o segredo — após o restart o renew/acquire
  // pode retomar o mesmo holder se o lease ainda existir no storage.
  ACCOUNT_LEASE.active=false;ACCOUNT_LEASE.lost=true;ACCOUNT_LEASE.heldUntil=0;
  if(ACCOUNT_LEASE.timer){clearTimeout(ACCOUNT_LEASE.timer);ACCOUNT_LEASE.timer=null;}
  try{window.dispatchEvent(new CustomEvent("tibia-idle-lease-lost"));}catch(e){}
}

function accountForceServerDisconnect(reason){
  const next=String(reason||"network");
  const already=ACCOUNT_SERVER_FORCED_OFFLINE;
  ACCOUNT_SERVER_FORCED_OFFLINE=true;
  ACCOUNT_SERVER_REACHABLE=false;
  ACCOUNT_SERVER_LAST_REASON=next;
  if(next!=="restart")accountNotifyServerPower(false);
  if(ACCOUNT_LEASE.active||ACCOUNT_LEASE.token)accountLeaseSoftPause();
  if(typeof accountStopSync==="function")accountStopSync();
  if(!already||next==="restart"||next==="maintenance"){
    try{window.dispatchEvent(new CustomEvent("tibia-idle-server-offline",{detail:{reason:next}}));}catch(e){}
  }
}

function accountClearServerForcedOffline(){
  ACCOUNT_SERVER_FORCED_OFFLINE=false;
  ACCOUNT_SERVER_REACHABLE=true;
  ACCOUNT_SERVER_FAIL_STREAK=0;
  ACCOUNT_SERVER_LAST_REASON="";
  ACCOUNT_LEASE.authFailUntil=0;
  try{window.dispatchEvent(new CustomEvent("tibia-idle-server-online"));}catch(e){}
}

/* PING na topbar: RTT do fetch de /api/health (mesmo poll do monitor).
 * Verde <120ms, amarelo <300ms, vermelho acima. */
function applyServerPing(ms){
  const el=document.getElementById("server-ping");
  if(!el)return;
  if(!Number.isFinite(ms)||ms<0){el.hidden=true;return;}
  const v=Math.round(ms);
  el.textContent=v+"ms";
  el.classList.toggle("ping-good",v<120);
  el.classList.toggle("ping-mid",v>=120&&v<300);
  el.classList.toggle("ping-bad",v>=300);
  el.hidden=false;
}

async function accountCheckServerHealth(){
  if(!accountApiConfigured())return {ok:false,skipped:true};
  if(ACCOUNT_SERVER_HEALTH_INFLIGHT)return ACCOUNT_SERVER_HEALTH_INFLIGHT;
  ACCOUNT_SERVER_HEALTH_INFLIGHT=(async()=>{
    /* Ping separado: /api/ping é leve (sem DB) — o RTT de /api/health
     * incluía o trabalho de contagem e inflava o "ping" exibido. */
    const _pingT0=(typeof performance!=="undefined"&&performance.now)?performance.now():Date.now();
    const _pingJob=fetch(ACCOUNT_API_URL+"/api/ping",{method:"GET",cache:"no-store"})
      .then(()=>applyServerPing(((typeof performance!=="undefined"&&performance.now)?performance.now():Date.now())-_pingT0))
      .catch(()=>{});
    try{
      const response=await fetch(ACCOUNT_API_URL+"/api/health",{method:"GET",cache:"no-store"});
      let data={};
      try{data=await response.json();}catch(e){data={};}
      if(!response.ok||!data||!data.ok){
        applyServerPing(NaN);
        accountNotifyServerReachable(false);
        return {ok:false};
      }
      _pingJob.finally(()=>{});
      accountApplyMaintenanceFromHealth(data);
      if(data.playersOnline)applyPlayersOnlineCount(data.playersOnline);
      else accountFetchOnlineCount();
      const bootId=String(data.bootId||"");
      const startedAt=Number(data.startedAt)||0;
      if(ACCOUNT_SERVER_BOOT_ID&&bootId&&bootId!==ACCOUNT_SERVER_BOOT_ID){
        ACCOUNT_SERVER_BOOT_ID=bootId;
        ACCOUNT_SERVER_STARTED_AT=startedAt;
        accountForceServerDisconnect("restart");
        accountNotifyServerPower(true);
        return {ok:true,restarted:true,bootId,startedAt,maintenance:data.maintenance||null};
      }
      if(bootId&&!ACCOUNT_SERVER_BOOT_ID){
        ACCOUNT_SERVER_BOOT_ID=bootId;
        ACCOUNT_SERVER_STARTED_AT=startedAt;
      }else if(bootId){
        ACCOUNT_SERVER_BOOT_ID=bootId;
        if(startedAt)ACCOUNT_SERVER_STARTED_AT=startedAt;
      }
      ACCOUNT_SERVER_FAIL_STREAK=0;
      if(!ACCOUNT_SERVER_FORCED_OFFLINE)accountNotifyServerReachable(true);
      else{
        ACCOUNT_SERVER_REACHABLE=true;
        accountNotifyServerPower(true);
        try{window.dispatchEvent(new CustomEvent("tibia-idle-server-ready",{
          detail:{bootId:ACCOUNT_SERVER_BOOT_ID,startedAt:ACCOUNT_SERVER_STARTED_AT}}));}catch(e){}
      }
      return {ok:true,bootId:ACCOUNT_SERVER_BOOT_ID,startedAt:ACCOUNT_SERVER_STARTED_AT,
        forcedOffline:ACCOUNT_SERVER_FORCED_OFFLINE,maintenance:data.maintenance||null,
        serverPower:data.serverPower||"on"};
    }catch(error){
      applyServerPing(NaN);
      accountNotifyServerReachable(false);
      return {ok:false,error:"NETWORK_ERROR"};
    }finally{ACCOUNT_SERVER_HEALTH_INFLIGHT=null;}
  })();
  return ACCOUNT_SERVER_HEALTH_INFLIGHT;
}

function accountStartServerHealthMonitor(){
  if(!accountApiConfigured()||ACCOUNT_SERVER_HEALTH_TIMER)return;
  const tick=()=>{
    accountCheckServerHealth().finally(()=>{
      let ms=ACCOUNT_SERVER_FORCED_OFFLINE?ACCOUNT_SERVER_HEALTH_OFFLINE_MS:ACCOUNT_SERVER_HEALTH_ONLINE_MS;
      // Durante countdown de manutenção, poll mais rápido.
      try{
        const el=document.getElementById("maintenance-countdown");
        if(el&&!el.hidden)ms=Math.min(ms,2000);
      }catch(e){}
      ACCOUNT_SERVER_HEALTH_TIMER=setTimeout(tick,ms);
    });
  };
  ACCOUNT_SERVER_HEALTH_TIMER=setTimeout(tick,1500);
}

function accountStopServerHealthMonitor(){
  if(ACCOUNT_SERVER_HEALTH_TIMER){clearTimeout(ACCOUNT_SERVER_HEALTH_TIMER);ACCOUNT_SERVER_HEALTH_TIMER=null;}
}

/* Config pública do anti-bot: sitekey do Turnstile (vazia = desabilitado). */
async function accountCaptchaConfig() {
  const r = await _api("GET", "/api/captcha/config");
  const d = r.data || {};
  return { sitekey: String(d.sitekey || ""), required: !!d.required };
}

async function accountRegister(login, password, email, displayName, captchaToken) {
  const r = await _api("POST", "/api/register", { login, password, email: email || "", displayName: displayName || "", captchaToken: captchaToken || "" });
  if (r.data.ok) return { ok:true, msg:"Conta criada!" };
  if (r.code === 409 || r.data.error === "ACCOUNT_EXISTS")
    return { ok:false, exists:true, msg:"Conta já existe. Use a aba Entrar." };
  return { ok:false, msg:r.data.msg || "Falha ao criar conta" };
}

/* Solicita o envio do código de verificação de e-mail (6 dígitos). */
async function accountEmailSendCode(token, email) {
  const r = await _api("POST", "/api/account/email/send", { token, email: email || "" });
  return r.data || { ok: false, msg: "Falha ao enviar o código" };
}

/* Confirma o código de verificação e marca o e-mail como confirmado. */
async function accountRecoverRequest(ident) {
  return _api("POST", "/api/account/recover", { login: ident, email: ident });
}
async function accountRecoverConfirm(login, code, password) {
  return _api("POST", "/api/account/recover/confirm", { login, code, password });
}
async function accountEmailVerify(token, code) {
  const r = await _api("POST", "/api/account/email/verify", { token, code: code || "" });
  return r.data || { ok: false, msg: "Falha ao confirmar o código" };
}

/* Login social (OAuth): o servidor diz quais provedores estão configurados
 * — o cliente só mostra botões para os que retornam true. */
async function accountAuthProviders() {
  const r = await _api("GET", "/api/auth/providers");
  return r.data && r.data.ok ? r.data : { ok: false, google: false, twitch: false };
}

/* Efeitos pós-login bem-sucedido: restaura sessão e injeta gold/coins/vip. */
function _accountLoginSuccess(data) {
  ACCOUNT_UNAUTHORIZED_TOKEN="";
  ACCOUNT_LEASE.authFailUntil=0;
  if(ACCOUNT_UNAUTHORIZED_RELOAD){clearTimeout(ACCOUNT_UNAUTHORIZED_RELOAD);ACCOUNT_UNAUTHORIZED_RELOAD=null;}
  try{sessionStorage.removeItem("tibia-idle-session-expired");}catch(e){}
  try{window.dispatchEvent(new CustomEvent("tibia-idle-session-restored"));}catch(e){}
  if(data.account){
    if(typeof syncVipFromAccount==="function")syncVipFromAccount(data.account);
    if(typeof accountSetGold==="function"&&data.account.gold!==undefined)
      accountSetGold(Math.max(0,Number(data.account.gold)||0));
    if(typeof accountSetCoins==="function"&&data.account.coins!==undefined)
      accountSetCoins(Math.max(0,Number(data.account.coins)||0));
    if(typeof accountSetCoinsNt==="function"&&data.account.coinsNt!==undefined)
      accountSetCoinsNt(Math.max(0,Number(data.account.coinsNt)||0));
  }
  return {
    ok: true,
    token: data.token,
    account: data.account,
    characters: data.characters || [],
  };
}

async function accountLogin(login, password) {
  const r = await _api("POST", "/api/login", { login, password });
  if (!r.data.ok) return { ok: false, msg: r.data.msg || "Falha no login" };
  // 2FA ativo na conta: servidor devolve challenge em vez da sessão.
  if (r.data.need2fa) return { ok: true, need2fa: true,
    tfa: r.data.tfa, hasEmail: !!r.data.hasEmail };
  return _accountLoginSuccess(r.data);
}

/* 2º passo do login com 2FA: código TOTP do app ou código enviado por e-mail. */
async function accountLogin2fa(tfa, code, method) {
  const r = await _api("POST", "/api/login/2fa",
    { tfa: tfa || "", code: code || "",
      method: (method === "email" || method === "whatsapp") ? method : "totp" });
  if (!r.data.ok) return { ok: false, msg: r.data.msg || "Código inválido",
    expired: r.data.error === "TFA_EXPIRED" };
  return _accountLoginSuccess(r.data);
}

/* Pede o envio do código de login por e-mail (fallback do TOTP). */
async function accountLogin2faEmail(tfa) {
  const r = await _api("POST", "/api/login/2fa/email", { tfa: tfa || "" });
  return r.data || { ok: false, msg: "Falha ao enviar o código" };
}
/* Fallback por WhatsApp — só conta com telefone já verificado. */
async function accountLogin2faWhatsapp(tfa) {
  const r = await _api("POST", "/api/login/2fa/whatsapp", { tfa: tfa || "" });
  return r.data || { ok: false, msg: "Falha ao enviar o código" };
}

/* Setup do 2FA no painel da conta (logado): segredo + QR + confirmação. */
async function account2faSetup(token) {
  const r = await _api("POST", "/api/account/2fa/setup", { token: token || "" });
  return r.data || { ok: false, msg: "Falha ao gerar o código" };
}
async function account2faConfirm(token, code) {
  const r = await _api("POST", "/api/account/2fa/confirm", { token: token || "", code: code || "" });
  return r.data || { ok: false, msg: "Falha ao ativar" };
}
async function account2faDisable(token, code) {
  const r = await _api("POST", "/api/account/2fa/disable", { token: token || "", code: code || "" });
  return r.data || { ok: false, msg: "Falha ao desativar" };
}
async function accountPhoneSend(token, phone) {
  const r = await _api("POST", "/api/account/phone/send", { token: token || "", phone: phone || "" });
  return r.data || { ok: false, msg: "Falha ao enviar o código" };
}
async function accountPhoneVerify(token, code) {
  const r = await _api("POST", "/api/account/phone/verify", { token: token || "", code: code || "" });
  return r.data || { ok: false, msg: "Falha ao confirmar" };
}
async function accountSocialLink(token, provider, handle, unlinkOauth) {
  const r = await _api("POST", "/api/account/social", {
    token: token || "", provider: provider || "", handle: handle || "",
    ...(unlinkOauth ? { unlinkOauth: true } : {}),
  });
  return r.data || { ok: false, msg: "Falha ao salvar" };
}

async function accountMe(token) {
  const r = await _api("GET", "/api/me", null, token);
  return r.data.ok ? r.data : { ok: false };
}
async function accountLogout(token){
  const r=await _api("POST","/api/logout",{token});return !!r.data.ok;
}
/* Stamina é DA CONTA: pool único espelhado do shared.stamina do servidor.
 * O loop materializa o pool pelo relógio (0,5s/s ocioso, 1s/s treinando —
 * dreno em caça é autoritativo no servidor) e TODOS os personagens da
 * conta leem o mesmo valor. Antes cada p.stamina era um espelho que só
 * andava quando o char era o ativo — personagens da mesma conta exibiam
 * staminas diferentes na troca de controle/detalhes. */
let ACCOUNT_STAMINA_POOL=null;
function accountStaminaPoolWrite(v,at,create){
  if(!ACCOUNT_STAMINA_POOL&&!create)return;
  const full=Number.isFinite(Number(FULL_STAMINA_SECONDS))?Number(FULL_STAMINA_SECONDS):54000;
  ACCOUNT_STAMINA_POOL={v:Math.max(0,Math.min(full,Number(v)||0)),at:Number(at)||Date.now()};
}
function accountStaminaSync(p,perSec){
  const pool=ACCOUNT_STAMINA_POOL;if(!pool||!p)return false;
  const now=Date.now();
  const full=Number.isFinite(Number(FULL_STAMINA_SECONDS))?Number(FULL_STAMINA_SECONDS):54000;
  if(now>pool.at){
    if(perSec>0)pool.v=Math.min(full,pool.v+(now-pool.at)/1000*perSec);
    pool.at=now;
  }
  p.stamina=Math.max(0,Math.min(full,pool.v));p.staminaAt=now;
  return true;
}

/* Aplica o inventário da conta (bag/lootPouch/depot/reward chest) no player
 * atual. Espelha o applySharedToPlayer do servidor: instâncias equipadas
 * (loc "equip:*") continuam por personagem. */
function accountApplySharedInventory(shared) {
  if (shared && typeof G !== "undefined" && G.p && (Number(shared.guildVaultEpoch) || 0) < (Number(G.p._guildVaultEpoch) || 0)) return;
  if (shared && (shared.v === 1 || Object.prototype.hasOwnProperty.call(shared, "autoHunt")) &&
      typeof AutoHunt !== "undefined") AutoHunt.apply(shared.autoHunt);
  if (!shared || typeof shared !== "object" || typeof G === "undefined" || !G.p) return;
  const p = G.p;
  p._guildVaultEpoch = Number(shared.guildVaultEpoch) || 0;
  if (shared.bag && typeof shared.bag === "object" && !Array.isArray(shared.bag)) p.bag = Object.assign({}, shared.bag);
  if (shared.lootPouch && typeof shared.lootPouch === "object" && !Array.isArray(shared.lootPouch)) p.lootPouch = Object.assign({}, shared.lootPouch);
  if (shared.supplyStash && typeof shared.supplyStash === "object" && !Array.isArray(shared.supplyStash)) p.supplyStash = Object.assign({}, shared.supplyStash);
  if (Array.isArray(shared.depot)) p.depot = shared.depot.slice();
  if (shared.rewardChest && typeof shared.rewardChest === "object" && !Array.isArray(shared.rewardChest)) p.rewardChest = Object.assign({}, shared.rewardChest);
  if (Array.isArray(shared.rewardChestBundles)) p.rewardChestBundles = shared.rewardChestBundles.slice();
  if (Array.isArray(shared.storePurchases)) p.storePurchases = shared.storePurchases.slice();
  if (shared.dust !== undefined) p.dust = Math.max(0, Math.floor(Number(shared.dust) || 0));
  if (shared.dustLimit !== undefined) p.dustLimit = Math.max(100, Math.min(325, Math.floor(Number(shared.dustLimit) || 100)));
  if (shared.slivers !== undefined) p.slivers = Math.max(0, Math.floor(Number(shared.slivers) || 0));
  if (shared.exaltedCores !== undefined) p.exaltedCores = Math.max(0, Math.floor(Number(shared.exaltedCores) || 0));
  if (shared.skillBoostUntil !== undefined)
    p.skillBoostUntil = Math.max(0, Math.floor(Number(shared.skillBoostUntil) || 0));
  /* Pool de cargas de Exercise Weapon DA CONTA, separado por skill: o
   * espelho p.trainingExercise.balances é um mapa {skill:{exercise,lasting}}
   * com o saldo da conta em qualquer char (o skill/arma escolhido continua
   * por personagem). _exercisePoolBase é a baseline do merge por delta do
   * servidor — rebasa junto do espelho. O bucket _legacy do pool soma em
   * todas as skills (cargas flat antigas usáveis por qualquer skill). */
  if (shared.exercisePool && typeof shared.exercisePool === "object") {
    const t = p.trainingExercise = p.trainingExercise && typeof p.trainingExercise === "object"
      ? p.trainingExercise : {};
    const b = t.balances = t.balances && typeof t.balances === "object" && !Array.isArray(t.balances)
      ? t.balances : {};
    const pool = shared.exercisePool;
    const lg = pool._legacy && typeof pool._legacy === "object" ? pool._legacy : {};
    const legE = Math.max(0, Math.floor(Number(lg.exercise) || 0)) +
      Math.max(0, Math.floor(Number(pool.exercise) || 0));
    const legL = Math.max(0, Math.floor(Number(lg.lasting) || 0)) +
      Math.max(0, Math.floor(Number(pool.lasting) || 0));
    for (const sk of Object.keys(pool)) {
      const bk = pool[sk];
      if (sk === "_legacy" || !bk || typeof bk !== "object" || Array.isArray(bk)) continue;
      b[sk] = { exercise: Math.max(0, Math.floor(Number(bk.exercise) || 0)) + legE,
        lasting: Math.max(0, Math.floor(Number(bk.lasting) || 0)) + legL };
    }
    b._legacy = { exercise: legE, lasting: legL };
    p._exercisePoolBase = {};
    for (const sk of Object.keys(b))
      if (b[sk] && typeof b[sk] === "object")
        p._exercisePoolBase[sk] = { exercise: b[sk].exercise, lasting: b[sk].lasting };
  }
  /* Cap DA CONTA (1000 + 25*level da conta): p.cap é o piso de maxStats —
   * o mesmo valor em todos os chars unifica a capacidade. */
  if (Number.isFinite(Number(shared.cap)) && Number(shared.cap) > 0)
    p.cap = Math.floor(Number(shared.cap));
  /* Baseline dos recursos da forja: o servidor faz merge por DELTA
   * (espelho − _forgeBase). Sem rebasar aqui, um shared que mudou por
   * outro caminho faria o próximo save reenviar o delta antigo (duplicar
   * ganho) ou descontar de novo (duplicar gasto). */
  p._forgeBase = {
    dust: Number(p.dust) || 0, dustLimit: Number(p.dustLimit) || 100,
    slivers: Number(p.slivers) || 0, exaltedCores: Number(p.exaltedCores) || 0,
  };
  if (Array.isArray(shared.itemInstances)) {
    const equipped = (Array.isArray(p.itemInstances) ? p.itemInstances : [])
      .filter((i) => i && typeof i === "object" && String(i.loc || "").indexOf("equip:") === 0);
    /* Dedup por id (espelho do applySharedToPlayer): uma cópia bag stale do
     * shared com o id da instância equipada entrava junto no concat — a
     * duplicata virava item fantasma ("desequipa aparecem 2"). */
    const equippedIds = new Set();
    const equippedDedup = [];
    for (const inst of equipped) {
      const id = inst && inst.id !== undefined && inst.id !== null ? String(inst.id) : "";
      if (id && equippedIds.has(id)) continue;
      if (id) equippedIds.add(id);
      equippedDedup.push(inst);
    }
    const sharedSeen = new Set();
    const sharedDedup = [];
    for (const inst of shared.itemInstances) {
      const id = inst && inst.id !== undefined && inst.id !== null ? String(inst.id) : "";
      if (id && (sharedSeen.has(id) || equippedIds.has(id))) continue;
      if (id) sharedSeen.add(id);
      sharedDedup.push(Object.assign({}, inst));
    }
    p.itemInstances = sharedDedup.concat(equippedDedup);
  }
  if (shared.seq > (Number(p._itemInstSeq) || 0)) p._itemInstSeq = shared.seq;
  // Stamina DA CONTA: espelha o pool — a guarda de carimbo impede que um
  // valor atrasado role por cima de dreno/regen mais recente, e o relógio
  // local avança para não recreditar a janela já materializada.
  if (shared.stamina && typeof shared.stamina === "object" &&
      Number.isFinite(Number(shared.stamina.v))) {
    const at = Number(shared.stamina.at) || 0;
    // O servidor é a autoridade do pool: substitui o espelho local mesmo
    // quando o carimbo é mais velho (o relógio local materializa o delta
    // entre syncs — ver accountStaminaSync).
    accountStaminaPoolWrite(shared.stamina.v, at, true);
    if (at >= (Number(p._accStaminaAt) || 0)) {
      p.stamina = ACCOUNT_STAMINA_POOL.v;
      p._accStaminaAt = at;
      if (at > (Number(p.staminaAt) || 0)) p.staminaAt = at;
      if (typeof updateStaminaDisplay === "function") { try { updateStaminaDisplay(); } catch (e) {} }
    }
  }
  /* Prey é DA CONTA: todos os personagens recebem os mesmos slots/seleções/
   * wildcards. Cópia (não referência): o objeto shared pode ser substituído
   * por um /api/me novo — o espelho no char precisa ser independente. Se um
   * save está pendente (reroll/seleção local ainda não persistido), não
   * sobrescreve com o espelho do servidor. */
  if (!ACCOUNT_SAVE_PENDING && shared.prey && typeof shared.prey === "object" && !Array.isArray(shared.prey)) {
    try { p.prey = JSON.parse(JSON.stringify(shared.prey)); } catch (e) {}
  }
  /* Charms DA CONTA: unlocks + charm points são o pool compartilhado.
   * Só o assign (p.charmRace) fica por personagem — não tocar. */
  if (!ACCOUNT_SAVE_PENDING && shared.charms && typeof shared.charms === "object" && !Array.isArray(shared.charms)) {
    p.charms = Object.assign({}, shared.charms);
  }
  if (!ACCOUNT_SAVE_PENDING && shared.charmPoints !== undefined) {
    p.charmPoints = Math.max(0, Math.floor(Number(shared.charmPoints) || 0));
  }
  /* Baseline do merge por DELTA do save: sem ela o merge grava o pool
   * absoluto (debitos locais de charm passariam a ser "a verdade"), e o
   * commit de pool em instância (buy/upgrade) não consegue zerar o delta
   * — o débito sairia duplicado (save + extração). */
  p._charmPointsBase = Math.max(0, Math.floor(Number(p.charmPoints) || 0));
  p._sharedInv = 1;
  // Reward Chest é DA CONTA: ao aplicar o shared (troca de personagem,
  // SSE de outra aba, /api/me), atualiza o badge "!" — todos os personagens
  // da conta veem a notificação de boss derrotado com loot pendente.
  if (typeof renderRewardButton === "function") {
    try { renderRewardButton(p); } catch (e) { /* badge opcional */ }
  }
}
/* Se a resposta de uma API de containers trouxer sharedInventory, aplica. */
function accountMaybeApplyShared(data) {
  if (data && data.sharedInventory) accountApplySharedInventory(data.sharedInventory);
  return data;
}

async function accountLoadCharacter(token, charId) {
  const r = await _api("GET", "/api/characters/" + encodeURIComponent(charId), null, token);
  if(r.data.ok){
    const character=r.data.character;let snapshot={};
    try{snapshot=typeof character.data==="string"?JSON.parse(character.data):(character.data||{});}catch(e){}
    accountMergeCharacterCache([{id:character.id,name:character.name,voc:character.voc,
      level:character.level,saveVersion:character.saveVersion,sex:snapshot.sex||"male",
      outfit:snapshot.outfit||null,snapshot,sharedInventory:r.data.sharedInventory||null}]);
    if (r.data.sharedInventory && typeof G !== "undefined" && G.p && String(G.p.id) === String(character.id))
      accountApplySharedInventory(r.data.sharedInventory);
    return {ok:true,character,sharedInventory:r.data.sharedInventory||null};
  }
  return {ok:false,msg:r.data.msg||"Falha ao carregar personagem"};
}

async function accountCreateCharacter(token, name, voc, data) {
  const r = await _api("POST", "/api/characters", {
    token, name, voc,
    data: typeof data === "string" ? data : JSON.stringify(data || {}),
  });
  return r.data.ok
    ? { ok: true, character: r.data.character }
    : { ok: false, msg: r.data.msg || "Falha ao criar personagem" };
}

async function accountSaveCharacter(token, charId, p) {
  const id=String(charId);
  // Mesma regra do party-save: tick/end autoritativo materializa o char e
  // avança save_version. Esperar a fila da instância evita PUT com versão
  // stale logo após stopHunt — mas a espera fica FORA da fila de save: um
  // task enfileirado aguardando o rabo oposto fecha ciclo e congela as duas.
  if(typeof accountLastInstancePromise==="function")await accountLastInstancePromise();
  return accountQueueSave(async()=>{
    if(ACCOUNT_SAVE_CONFLICTS.has(id)||!accountLeaseAllowsSimulation())return false;
    if(ACCOUNT_INSTANCE&&ACCOUNT_INSTANCE.status==="active")return true;
    let cache=await accountEnsureVersions(token,[id]);
    let summary=cache.find((c)=>String(c.id)===id);
    if(!summary||!Number.isSafeInteger(Number(summary.saveVersion)))return false;
    const putOnce=(expected)=>_api("PUT","/api/characters/"+encodeURIComponent(id),
      Object.assign({token,expected_version:Number(expected)},accountLeaseFields(),accountSavePayload(p)));
    let r=await putOnce(summary.saveVersion);
    if(r.data.ok){accountMergeCharacterCache([r.data.character]);accountMaybeApplyShared(r.data);return true;}
    // Corrida benigna (tick final, market, claim): atualize a revisão e tente
    // uma vez. Só bloqueie a aba se o retry também perder — aí há sessão
    // concorrente de verdade. Gold/inventário protegidos no servidor.
    if(r.code===409&&r.data.error==="SAVE_VERSION_CONFLICT"){
      if(r.data.characters&&r.data.characters.length)accountMergeCharacterCache(r.data.characters);
      else{await accountSyncRefreshCharacters(token);}
      cache=accountCharacterCacheRead();
      summary=cache.find((c)=>String(c.id)===id);
      if(summary&&Number.isSafeInteger(Number(summary.saveVersion))){
        r=await putOnce(summary.saveVersion);
        if(r.data.ok){accountMergeCharacterCache([r.data.character]);accountMaybeApplyShared(r.data);return true;}
      }
    }
    if(r.code===409){
      accountSaveConflict([id],r.data.characters||[],r.data.msg);return false;
    }
    if(r.code===428)accountSaveConflict([id],[],r.data.msg);
    if(r.code===423)accountLeaseMarkLost(r.data.msg);
    return false;
  });
}

/* Painel Admin: grava snapshot completo (level/exp/skills/gold/bag/…) e, se
 * houver instância ativa, atualiza o authority antes do MySQL do personagem.
 * Diferente do autosave comum — que ignora progressão protegida e no-op em
 * combate online. */
let ACCOUNT_ADMIN_GRANT_LAST_ERROR="";
function accountAdminGrantLastError(){return ACCOUNT_ADMIN_GRANT_LAST_ERROR||"";}
async function accountAdminSaveCharacter(token, charId, p) {
  const id=String(charId);
  ACCOUNT_ADMIN_GRANT_LAST_ERROR="";
  /* O payload precisa nascer ANTES dos awaits: a espera da fila de
   * instância/save + ensureVersions leva centenas de ms e o merge da
   * autoridade regrava G.p (skills/exp/etc.) com os valores remotos —
   * serializar depois enviava o estado ANTIGO e o grant parecia não pegar. */
  const frozenPayload=accountSavePayload(p);
  // Espera da fila de instância FORA da fila de save — enfileirado, o await
  // do rabo oposto fecha ciclo e congela as duas filas.
  if(typeof accountLastInstancePromise==="function")await accountLastInstancePromise();
  return accountQueueSave(async()=>{
    if(ACCOUNT_SAVE_CONFLICTS.has(id)){
      ACCOUNT_ADMIN_GRANT_LAST_ERROR="Conflito de salvamento desta sessão (outra aba gravou o mesmo personagem). Recarregue o jogo.";
      return false;
    }
    if(!accountLeaseAllowsSimulation()){
      ACCOUNT_ADMIN_GRANT_LAST_ERROR="Sessão sem controle (lease) — outra aba/dispositivo segura o personagem. Feche a outra aba ou use Takeover.";
      return false;
    }
    let cache=await accountEnsureVersions(token,[id]);
    let summary=cache.find((c)=>String(c.id)===id);
    if(!summary||!Number.isSafeInteger(Number(summary.saveVersion))){
      ACCOUNT_ADMIN_GRANT_LAST_ERROR="Versão do personagem desconhecida. Recarregue.";
      return false;
    }
    const putOnce=(expected)=>_api("PUT","/api/characters/"+encodeURIComponent(id),
      Object.assign({token,expected_version:Number(expected),admin_grant:true},
        accountLeaseFields(),frozenPayload));
    let r=await putOnce(summary.saveVersion);
    const applyOk=(data)=>{
      if(data.character)accountMergeCharacterCache([data.character]);
      if(data.instance)accountInstanceApply(data.instance);
      // Mesmo rebase do autosave comum (accountMaybeApplyShared): sem aplicar
      // o shared retornado, o _forgeBase fica no valor antigo e o próximo
      // save re-soma o delta de dust/slivers/cores — o grant parecia "não
      // aplicar" ou gravava o recurso duplicado.
      if(data.sharedInventory)accountApplySharedInventory(data.sharedInventory);
      if(data.account){
        try{
          const raw=sessionStorage.getItem("tibia-idle-account"),acc=raw?JSON.parse(raw):null;
          if(acc){
            if(data.account.coins!==undefined)acc.coins=Math.max(0,Number(data.account.coins)||0);
            if(data.account.coinsNt!==undefined)acc.coinsNt=Math.max(0,Number(data.account.coinsNt)||0);
            if(data.account.gold!==undefined)acc.gold=Math.max(0,Number(data.account.gold)||0);
            if(data.account.vipUntil!==undefined)acc.vipUntil=data.account.vipUntil;
            sessionStorage.setItem("tibia-idle-account",JSON.stringify(acc));
          }
        }catch(e){}
        if(typeof syncVipFromAccount==="function")syncVipFromAccount(data.account);
        if(typeof accountSetCoins==="function"&&data.account.coins!==undefined)
          accountSetCoins(Math.max(0,Number(data.account.coins)||0));
        if(typeof accountSetCoinsNt==="function"&&data.account.coinsNt!==undefined)
          accountSetCoinsNt(Math.max(0,Number(data.account.coinsNt)||0));
        if(typeof accountSetGold==="function"&&data.account.gold!==undefined)
          accountSetGold(Math.max(0,Number(data.account.gold)||0));
      }
      return true;
    };
    if(r.data.ok)return applyOk(r.data);
    if(r.code===409&&r.data.error==="SAVE_VERSION_CONFLICT"){
      if(r.data.characters&&r.data.characters.length)accountMergeCharacterCache(r.data.characters);
      else{await accountSyncRefreshCharacters(token);}
      cache=accountCharacterCacheRead();
      summary=cache.find((c)=>String(c.id)===id);
      if(summary&&Number.isSafeInteger(Number(summary.saveVersion))){
        r=await putOnce(summary.saveVersion);
        if(r.data.ok)return applyOk(r.data);
      }
    }
    ACCOUNT_ADMIN_GRANT_LAST_ERROR=String((r.data&&(r.data.msg||r.data.error))||
      ("HTTP "+r.code+" ao gravar grant admin"));
    if(r.code===409){
      if(r.data.instance)accountInstanceApply(r.data.instance);
      accountSaveConflict([id],r.data.characters||[],r.data.msg);return false;
    }
    if(r.code===428)accountSaveConflict([id],[],r.data.msg);
    if(r.code===423)accountLeaseMarkLost(r.data.msg);
    return false;
  });
}

async function accountSaveParty(token,state,players){
  const ids=(players||[]).filter((ent)=>ent&&ent.p).map((ent)=>String(ent.id));
  // O tick da instância já materializa todos os membros atomicamente e
  // incrementa seus save_versions. Espera qualquer tick/end já enfileirado:
  // durante combate o party-save seria redundante (e disputaria a versão);
  // após stopHunt, o end conclui primeiro e o checkpoint curado é salvo.
  // A espera fica FORA da fila de save — enfileirado, o await do rabo oposto
  // fecha ciclo e congela as duas filas.
  if(typeof accountLastInstancePromise==="function")await accountLastInstancePromise();
  return accountQueueSave(async()=>{
    if(!accountLeaseAllowsSimulation()||!state||!state.id||!Number.isSafeInteger(Number(state.version))||
       ids.some((id)=>ACCOUNT_SAVE_CONFLICTS.has(id)))return false;
    if(ACCOUNT_INSTANCE&&ACCOUNT_INSTANCE.status==="active")return true;
    let account=null;try{account=typeof sessionAccount==="function"?sessionAccount():null;}catch(e){}
    if(state.ownedByAccount&&account&&Number(state.ownedByAccount)!==Number(account.id))return true;
    const cache=await accountEnsureVersions(token,ids);
    const entries=[];
    for(const ent of players||[]){
      if(!ent||!ent.p)continue;
      const summary=cache.find((c)=>String(c.id)===String(ent.id));
      if(!summary||!Number.isSafeInteger(Number(summary.saveVersion)))continue;
      entries.push(Object.assign({id:Number(ent.id),expected_version:Number(summary.saveVersion)},accountSavePayload(ent.p)));
    }
    const r=await _api("POST","/api/party/save",Object.assign({
      token,party_id:Number(state.id),party_version:Number(state.version),
      party_order:(state.order||[]).map(Number),characters:entries,
    },accountLeaseFields()));
    if(r.data.ok){accountMergeCharacterCache(r.data.characters||[]);return true;}
    if(r.code===409){
      // Alteração do roster não significa conflito de save dos personagens.
      // Atualize a party, mas não deixe todos os chars bloqueados até reload.
      if(r.data.error==="PARTY_VERSION_CONFLICT"||r.data.error==="PARTY_SAVE_SET_MISMATCH"){
        accountSyncDispatch("party",r.data.party||{});return false;
      }
      const conflicts=(r.data.characters||[]).map((c)=>String(c.id));
      accountSaveConflict(conflicts.length?conflicts:ids,r.data.characters||[],r.data.msg);return false;
    }
    if(r.code===428)accountSaveConflict(ids,[],r.data.msg);
    if(r.code===423)accountLeaseMarkLost(r.data.msg);
    return false;
  });
}

async function accountRepairCharacter(token,charId,voc,data){
  const max=typeof maxStats==="function"?maxStats(data):{hp:0,mp:0};
  const r=await _api("PUT","/api/characters/"+encodeURIComponent(charId)+"/repair",{
    token,voc,data:JSON.stringify(data||{}),maxHp:max.hp||0,maxMp:max.mp||0,
  });
  if(r.data.ok){accountMergeCharacterCache([r.data.character]);return {ok:true,character:r.data.character};}
  return {ok:false,msg:r.data.msg||"Falha ao reparar personagem"};
}

/* ------------------------- painel GM (cross-account) --------------------
 * Endpoints /api/admin/* — só respondem para contas role=admin. O grant em
 * terceiros grava o `data` inteiro do char alvo (com wallet da conta dona)
 * e injeta na instância ativa antes do save. */
async function adminApiSearchCharacters(token, query) {
  const r = await _api("GET", "/api/admin/characters?search=" + encodeURIComponent(query || ""), null, token);
  if (!r.data || !r.data.ok) return { ok: false, msg: (r.data && r.data.msg) || "Busca falhou", characters: [] };
  return { ok: true, characters: r.data.characters || [] };
}
async function adminApiGetCharacter(token, charId) {
  const r = await _api("GET", "/api/admin/character/" + encodeURIComponent(charId), null, token);
  if (!r.data || !r.data.ok) return { ok: false, msg: (r.data && r.data.msg) || "Personagem não encontrado" };
  return { ok: true, character: r.data.character };
}
async function adminApiSaveCharacter(token, charId, p) {
  const max = typeof maxStats === "function" ? maxStats(p) : { hp: 0, mp: 0 };
  const body = Object.assign({ token, data: JSON.stringify(p || {}),
    maxHp: max.hp || 0, maxMp: max.mp || 0 }, accountLeaseFields());
  const r = await _api("PUT", "/api/admin/character/" + encodeURIComponent(charId), body);
  if (!r.data || !r.data.ok) return { ok: false, msg: (r.data && (r.data.msg || r.data.error)) || "Grant recusado" };
  return { ok: true, saveVersion: r.data.saveVersion };
}
async function adminApiBan(token, fields) {
  const r = await _api("POST", "/api/admin/ban", Object.assign({ token }, fields || {}));
  if (!r.data || !r.data.ok) return { ok: false, msg: (r.data && r.data.msg) || "Falha ao banir" };
  return { ok: true, ban: r.data.ban };
}
async function adminApiUnban(token, banId) {
  const r = await _api("POST", "/api/admin/unban", { token, ban_id: banId });
  if (!r.data || !r.data.ok) return { ok: false, msg: (r.data && r.data.msg) || "Falha ao desbanir" };
  return { ok: true };
}
async function adminApiBans(token) {
  const r = await _api("GET", "/api/admin/bans", null, token);
  if (!r.data || !r.data.ok) return { ok: false, bans: [] };
  return { ok: true, bans: r.data.bans || [] };
}
/* Vouchers (aba VOUCHERS do painel GM) */
async function adminApiVouchers(token) {
  const r = await _api("GET", "/api/admin/vouchers", null, token);
  if (!r.data || !r.data.ok) return { ok: false, msg: (r.data && r.data.msg) || "Falha ao listar vouchers", vouchers: [] };
  return { ok: true, vouchers: r.data.vouchers || [] };
}
async function adminApiVoucherDetail(token, code) {
  const r = await _api("GET", "/api/admin/vouchers/" + encodeURIComponent(String(code || "")), null, token);
  if (!r.data || !r.data.ok) return { ok: false, msg: (r.data && r.data.msg) || "Falha ao carregar voucher" };
  return { ok: true, voucher: r.data.voucher };
}
async function adminApiVoucherState(token, code, action) {
  const r = await _api("POST", "/api/admin/vouchers/state", { token, code: String(code || ""), action: String(action || "") });
  if (!r.data || !r.data.ok) return { ok: false, msg: (r.data && r.data.msg) || "Ação recusada" };
  return { ok: true, state: r.data.state };
}
async function adminApiServerSave(token) {
  const r = await _api("POST", "/api/admin/server-save", { token });
  if (!r.data || !r.data.ok) return { ok: false, msg: (r.data && r.data.msg) || "Server save falhou" };
  return { ok: true };
}
async function adminApiTeleportTemple(token, charName) {
  const r = await _api("POST", "/api/admin/teleport-temple", { token, char_name: charName });
  if (!r.data || !r.data.ok) return { ok: false, msg: (r.data && r.data.msg) || "Teleporte falhou" };
  return { ok: true, teleported: r.data.teleported };
}
async function adminApiInstances(token) {
  const r = await _api("GET", "/api/admin/instances", null, token);
  if (!r.data || !r.data.ok) return { ok: false, instances: [] };
  return { ok: true, instances: r.data.instances || [] };
}
async function adminApiOnline(token) {
  const r = await _api("GET", "/api/admin/online", null, token);
  if (!r.data || !r.data.ok) return { ok: false, players: [] };
  return { ok: true, players: r.data.players || [], total: r.data.total || 0 };
}
async function adminApiSpectate(token, opts) {
  let url = "/api/admin/spectate?";
  if (opts && opts.char) url += "char=" + encodeURIComponent(opts.char);
  else url += "instance=" + encodeURIComponent(opts && opts.instance || "");
  const r = await _api("GET", url, null, token);
  if (!r.data || !r.data.ok) return { ok: false, msg: (r.data && r.data.msg) || "Nada para assistir" };
  return { ok: true, instance: r.data.instance, target: r.data.target };
}
async function adminApiAnnounce(token, fields) {
  const r = await _api("POST", "/api/admin/announce", Object.assign({ token }, fields || {}));
  if (!r.data || !r.data.ok) return { ok: false, msg: (r.data && r.data.msg) || "Anúncio falhou" };
  return { ok: true };
}
async function adminApiChatDelete(token, messageId) {
  const r = await _api("POST", "/api/admin/chat-delete", { token, id: messageId });
  if (!r.data || !r.data.ok) return { ok: false, msg: (r.data && r.data.msg) || "Falha ao apagar" };
  return { ok: true };
}
async function adminApiChatMute(token, fields) {
  const r = await _api("POST", "/api/admin/chat-mute", Object.assign({ token }, fields || {}));
  if (!r.data || !r.data.ok) return { ok: false, msg: (r.data && r.data.msg) || "Falha ao silenciar" };
  return { ok: true, mute: r.data.mute };
}
async function adminApiChatUnmute(token, charName) {
  const r = await _api("POST", "/api/admin/chat-unmute", { token, char_name: charName });
  if (!r.data || !r.data.ok) return { ok: false, msg: (r.data && r.data.msg) || "Falha ao dessilenciar" };
  return { ok: true };
}
async function adminApiChatMutes(token) {
  const r = await _api("GET", "/api/admin/chat-mutes", null, token);
  if (!r.data || !r.data.ok) return { ok: false, mutes: [] };
  return { ok: true, mutes: r.data.mutes || [] };
}

async function accountAddCoins(token, amount) {
  const r = await _api("POST", "/api/coins", { token, amount });
  if(!r.data.ok)return { ok: false, msg:r.data.msg||r.data.error||"Falha ao alterar Tibia Coins" };
  const coins=Math.max(0,Number(r.data.coins)||0);
  try{
    const raw=sessionStorage.getItem("tibia-idle-account"),acc=raw?JSON.parse(raw):null;
    if(acc){acc.coins=coins;sessionStorage.setItem("tibia-idle-account",JSON.stringify(acc));}
  }catch(e){}
  if(typeof accountSetCoins==="function")accountSetCoins(coins);
  if(typeof renderCoinBalance==="function")renderCoinBalance();
  return { ok: true, coins };
}

/* Admin/test: adiciona dias de VIP na conta (ou clear=true remove). */
async function accountAddVipDays(token, days, clear) {
  const r = await _api("POST", "/api/vip", {
    token, days: clear ? 0 : Math.max(0, Math.floor(Number(days) || 0)), clear: !!clear,
  });
  if (!r.data.ok) return { ok: false, msg: r.data.msg || r.data.error || "Falha ao alterar VIP" };
  const vipUntil = Math.max(0, Math.floor(Number(r.data.vipUntil) || 0));
  if (typeof syncVipFromAccount === "function") syncVipFromAccount({ vipUntil, vip: vipUntil > Date.now() });
  try {
    if (typeof G !== "undefined" && G && G.p) G.p.vipUntil = vipUntil;
  } catch (e) {}
  return { ok: true, vipUntil, vip: !!r.data.vip };
}
async function accountUpdateMissions(token, missions, missionsDone) {
  const r = await _api("POST", "/api/account/missions", { token, missions, missionsDone });
  return r.data.ok ? { ok: true, missions: r.data.missions, missionsDone: r.data.missionsDone, cosmetics: r.data.cosmetics } : { ok: false };
}

/* Hazard level (Gnomprona, por conta): espelha {kills, level, sel} em
 * accounts.cosmetics.hazard — merge no servidor (level/kills = max). */
async function accountUpdateHazard(token, hazard) {
  const r = await _api("POST", "/api/account/hazard", { token, hazard });
  return r.data.ok ? { ok: true, hazard: r.data.hazard } : { ok: false };
}

/* Tutorial de onboarding (por conta): estado completo enviado a cada
 * mudança de fase — mesmo padrão do accountUpdateMissions. */
async function accountUpdateTutorial(token, tutorial) {
  const r = await _api("POST", "/api/account/tutorial", { token, tutorial });
  return r.data.ok ? { ok: true, tutorial: r.data.tutorial } : { ok: false };
}
/* Reivindica a recompensa única de conclusão do tutorial (3 dias de VIP +
 * exercise weapons). O servidor confere charIds/vocações antes de conceder. */
async function accountClaimTutorialReward(token, tutorial) {
  const r = await _api("POST", "/api/account/tutorial/claim", { token, tutorial });
  if (!r.data.ok) return { ok: false, msg: r.data.msg || "Falha ao reivindicar recompensa" };
  const vipUntil = Math.max(0, Math.floor(Number(r.data.vipUntil) || 0));
  if (typeof syncVipFromAccount === "function") syncVipFromAccount({ vipUntil, vip: vipUntil > Date.now() });
  try { if (typeof G !== "undefined" && G && G.p) G.p.vipUntil = vipUntil; } catch (e) {}
  return { ok: true, vipUntil, charIds: r.data.charIds || [],
    exerciseCharges: r.data.exerciseCharges || 0, tutorial: r.data.tutorial || null, already: !!r.data.already };
}

function accountApplyServerBalances(data){
  data=data||{};
  // O gold pertence à CONTA, não ao personagem. Quando account.gold está
  // presente na resposta, usa ele como fonte canônica e ignora o snapshot
  // individual (que pode estar desatualizado em saves antigos).
  const accountGold=data.account&&data.account.gold!==undefined?Math.max(0,Number(data.account.gold)||0):
    (data.gold!==undefined?Math.max(0,Number(data.gold)||0):null);
  if(data.character){accountMergeCharacterCache([data.character]);
    try{if(typeof G!=="undefined"&&G&&G.p&&String(G.p.id)===String(data.character.id)){
      const g=accountGold!==null?accountGold:
        (data.character.snapshot?Math.max(0,Number(data.character.snapshot.gold)||0):null);
      if(g!==null){if(typeof accountSetGold==="function")accountSetGold(g);
      else G.p.gold=g;}
    }}catch(e){}}
  if(data.account&&typeof syncVipFromAccount==="function")syncVipFromAccount(data.account);
  if(accountGold!==null&&typeof accountSetGold==="function")accountSetGold(accountGold);
  const coins=Number(data.coinBalance);
  if(Number.isFinite(coins)){
    try{const raw=sessionStorage.getItem("tibia-idle-account"),account=raw?JSON.parse(raw):null;
      if(account){account.coins=Math.max(0,coins);sessionStorage.setItem("tibia-idle-account",JSON.stringify(account));}}catch(e){}
    if(typeof accountSetCoins==="function")accountSetCoins(Math.max(0,coins));
    if(typeof renderCoinBalance==="function")renderCoinBalance();
  }
  const bank=Number(data.bank);
  if(Number.isFinite(bank)){try{_mBank=Math.max(0,bank);}catch(e){}if(typeof marketRefreshHeader==="function")marketRefreshHeader();}
  return data;
}

/* ------------------------------ MARKET P2P ------------------------------ */

/* Injeta char_id + lease + instância nos bodies do market — as rotas de
 * venda/aceite/cancelamento mutam a mochila do personagem no servidor. */
function marketAugmentAuthBody(body){
  const b=Object.assign({},body||{});
  const cid=(typeof sessionCharId==="function")?Number(sessionCharId()||0):0;
  if(cid>0&&!b.char_id)b.char_id=cid;
  if(typeof onlineAuthorityCombat==="function"&&onlineAuthorityCombat()&&
     typeof ACCOUNT_INSTANCE!=="undefined"&&ACCOUNT_INSTANCE.id&&ACCOUNT_INSTANCE.status==="active"){
    if(!b.instance_id)b.instance_id=ACCOUNT_INSTANCE.id;
    if(b.expected_version==null)b.expected_version=ACCOUNT_INSTANCE.version;
  }
  return Object.assign(b,accountLeaseFields());
}

/* Cria oferta de venda (item ou Tibia Coins).
 * body: { token, kind, slug?, tier?, data?, qty?, price, price_tc?, days?,
 *        seller_name?, char_id?, inst_id? } */
async function marketCreateOffer(body) {
  const r = await _api("POST", "/api/market/offers", marketAugmentAuthBody(body));
  if(r.data.ok){accountApplyServerBalances(r.data);return {ok:true,offer:r.data.offer,matched:r.data.matched,
    bank:r.data.bank,coinBalance:r.data.coinBalance,data:r.data};}
  return {ok:false,msg:r.data.msg||"Falha ao criar oferta",data:r.data};
}

/* Lista ofertas ativas. filtro: { kind?, tier?, slug? } */
async function marketListOffers(filtro) {
  filtro = filtro || {};
  const qs = new URLSearchParams();
  if (filtro.kind) qs.set("kind", filtro.kind);
  if (filtro.tier) qs.set("tier", filtro.tier);
  if (filtro.slug) qs.set("slug", filtro.slug);
  const r = await _api("GET", "/api/market/offers?" + qs.toString());
  return r.data.ok ? { ok: true, offers: r.data.offers } : { ok: false, msg: r.data.msg };
}

/* Índice slug → tiers das ofertas ativas (para o filtro de tier do browse,
 * que precisa saber quais itens têm oferta com tier sem carregar todas). */
async function marketOfferTiersIndex() {
  const r = await _api("GET", "/api/market/offers?tiers=1");
  return r.data.ok ? { ok: true, tiers: r.data.tiers || {} } : { ok: false, msg: r.data.msg };
}

/* Minhas ofertas. */
async function marketMineOffers(token) {
  const r = await _api("GET", "/api/market/mine", null, token);
  return r.data.ok ? { ok: true, offers: r.data.offers } : { ok: false, msg: r.data.msg };
}

/* Compra uma oferta. body: { token, offer_id, buyer_name?, inst_id? }
 * (aceitar ordem de compra = vender item da própria mochila, no servidor) */
async function marketBuyOffer(body) {
  const r = await _api("POST", "/api/market/buy", marketAugmentAuthBody(body));
  if(r.data.ok){accountApplyServerBalances(r.data);return {ok:true,data:r.data};}
  return {ok:false,msg:r.data.msg||"Falha na compra",data:r.data};
}

/* Cancela oferta. body: { token } — o item volta à mochila (char_id+lease). */
async function marketCancelOffer(token, offerId) {
  const r = await _api("DELETE", "/api/market/offers/" + offerId, marketAugmentAuthBody({ token }));
  if(r.data.ok){accountApplyServerBalances(r.data);return {ok:true,refunded:!!r.data.refunded,
    refundCoins:r.data.refundCoins||0,refundGold:r.data.refundGold||0,
    bank:r.data.bank,coinBalance:r.data.coinBalance,data:r.data};}
  return {ok:false,msg:r.data.msg,data:r.data};
}

/* Coleta o gold pendente de vendas do market. */
async function marketClaimGold(token) {
  const r = await _api("POST", "/api/market/claim", { token });
  return r.data.ok ? { ok: true, gold: r.data.gold || 0 } : { ok: false, msg: r.data.msg };
}

function marketGoldTransferBody(token,amount,p){
  p=p||(typeof G!=="undefined"&&G&&G.p);const id=p&&p.id,cache=accountCharacterCacheRead();
  const summary=cache.find((c)=>String(c.id)===String(id));
  return Object.assign({token,amount,char_id:Number(id),expected_version:summary?Number(summary.saveVersion):0},accountLeaseFields());
}
/* Deposita gold do personagem no banco do market. */
async function marketDeposit(token, amount, p) {
  const r = await _api("POST", "/api/market/deposit", marketGoldTransferBody(token,amount,p));
  if(r.data.ok){accountApplyServerBalances(r.data);return {ok:true,bank:r.data.bank,coinBalance:r.data.coinBalance};}
  return {ok:false,msg:r.data.msg};
}

/* Saca gold do banco do market para o personagem. */
async function marketWithdraw(token, amount, p) {
  const r = await _api("POST", "/api/market/withdraw", marketGoldTransferBody(token,amount,p));
  if(r.data.ok){accountApplyServerBalances(r.data);return {ok:true,bank:r.data.bank,amount:r.data.amount,
    coinBalance:r.data.coinBalance};}
  return {ok:false,msg:r.data.msg};
}

/* Saldo do banco do market. */
async function marketBank(token) {
  const r = await _api("GET", "/api/market/bank", null, token);
  if(r.data.ok){accountApplyServerBalances(r.data);return {ok:true,bank:r.data.bank,coinBalance:r.data.coinBalance};}
  return {ok:false,msg:r.data.msg};
}

function storeApplyCoins(coins, coinsNt) {
  const n = Math.max(0, Math.floor(Number(coins) || 0));
  const hasNt = coinsNt !== undefined && coinsNt !== null;
  const nNt = hasNt ? Math.max(0, Math.floor(Number(coinsNt) || 0)) : null;
  try {
    const raw = sessionStorage.getItem("tibia-idle-account");
    const acc = raw ? JSON.parse(raw) : null;
    if (acc) {
      acc.coins = n;
      if (nNt !== null) acc.coinsNt = nNt;
      sessionStorage.setItem("tibia-idle-account", JSON.stringify(acc));
    }
  } catch (e) {}
  if (typeof accountSetCoins === "function") accountSetCoins(n);
  if (nNt !== null && typeof accountSetCoinsNt === "function") accountSetCoinsNt(nNt);
  if (typeof renderCoinBalance === "function") renderCoinBalance();
  return n;
}

async function storeCatalog() {
  const r = await _api("GET", "/api/store/catalog");
  return r.data && r.data.ok ? r.data : { ok: false, msg: (r.data && r.data.msg) || "Falha ao carregar a loja" };
}
async function storeCheckout(token, packId, method, email) {
  const r = await _api("POST", "/api/store/checkout", { token, packId, method, email });
  return r.data || { ok: false, msg: "Falha no checkout" };
}
async function storeOrderStatus(token, orderId) {
  const r = await _api("GET", "/api/store/orders/" + encodeURIComponent(orderId), null, token);
  if (r.data && r.data.ok && r.data.coins != null) storeApplyCoins(r.data.coins, r.data.coinsNt);
  return r.data || { ok: false, msg: "Pedido não encontrado" };
}
async function storeSimulatePay(token, orderId) {
  const r = await _api("POST", "/api/store/simulate", { token, orderId });
  if (r.data && r.data.ok && r.data.coins != null) storeApplyCoins(r.data.coins, r.data.coinsNt);
  return r.data || { ok: false, msg: "Falha ao simular" };
}
async function storeBuyVip(token, packId) {
  const r = await _api("POST", "/api/store/vip", { token, packId });
  if (r.data && r.data.ok) {
    if (r.data.coins != null) storeApplyCoins(r.data.coins, r.data.coinsNt);
    if (typeof syncVipFromAccount === "function")
      syncVipFromAccount({ vipUntil: r.data.vipUntil, vip: r.data.vip });
    try { if (typeof G !== "undefined" && G && G.p) G.p.vipUntil = r.data.vipUntil; } catch (e) {}
  }
  return r.data || { ok: false, msg: "Falha ao comprar VIP" };
}
async function storeHistory(token) {
  const r = await _api("GET", "/api/store/history", null, token);
  if (r.data && r.data.ok && r.data.coins != null) storeApplyCoins(r.data.coins, r.data.coinsNt);
  return r.data || { ok: false, msg: "Falha ao carregar histórico" };
}
async function storeAdminSummary(token) {
  const r = await _api("GET", "/api/store/admin", null, token);
  return r.data || { ok: false, msg: "Falha ao carregar o faturamento" };
}
/* Gate social do voucher de streamer: poll do status da verificação Twitch
 * enquanto o pop-up OAuth está aberto (server/twitch.js). */
async function storeTwitchStatus(token, channel) {
  const r = await _api("GET", "/api/twitch/status?token=" + encodeURIComponent(token)
    + (channel ? "&channel=" + encodeURIComponent(channel) : ""), null, token);
  return r.data || { ok: false };
}

async function storeRedeemVoucher(token, code) {
  const r = await _api("POST", "/api/store/voucher", { token, code });
  if (r.data && r.data.ok) {
    if (r.data.coins != null) storeApplyCoins(r.data.coins, r.data.coinsNt);
    /* Voucher com VIP/montaria: sincroniza o estado da conta. */
    if (r.data.vipUntil != null && typeof syncVipFromAccount === "function")
      syncVipFromAccount({ vipUntil: r.data.vipUntil, vip: r.data.vip });
    if (r.data.vipUntil != null) {
      try { if (typeof G !== "undefined" && G && G.p) G.p.vipUntil = r.data.vipUntil; } catch (e) {}
    }
    if (r.data.cosmetics) {
      /* Montaria/outfit do voucher vai para a CONTA (acc.cosmetics no
       * sessionStorage — a mesma que ownsMount lê). */
      try {
        const raw = sessionStorage.getItem("tibia-idle-account");
        const acc = raw ? JSON.parse(raw) : null;
        if (acc) {
          acc.cosmetics = acc.cosmetics && typeof acc.cosmetics === "object" ? acc.cosmetics : {};
          acc.cosmetics.mounts = Object.assign({}, acc.cosmetics.mounts, r.data.cosmetics.mounts || {});
          acc.cosmetics.outfits = Object.assign({}, acc.cosmetics.outfits, r.data.cosmetics.outfits || {});
          sessionStorage.setItem("tibia-idle-account", JSON.stringify(acc));
        }
      } catch (e) {}
    }
  }
  return r.data || { ok: false, msg: "Falha ao resgatar voucher" };
}
async function storeBuyFurniture(token, catalogId) {
  const r = await _api("POST", "/api/store/furniture", { token, catalog_id: catalogId });
  if (r.data && r.data.ok) {
    if (r.data.coins != null) storeApplyCoins(r.data.coins, r.data.coinsNt);
    if (r.data.purchase && typeof G !== "undefined" && G.p)
      G.p.storePurchases = (G.p.storePurchases || []).concat(r.data.purchase);
  }
  return r.data || { ok: false, msg: "Falha na compra" };
}
async function storeBuyCosmetic(token, kind, id) {
  const r = await _api("POST", "/api/store/cosmetic", { token, kind, id });
  if (r.data && r.data.ok) {
    if (r.data.coins != null) storeApplyCoins(r.data.coins, r.data.coinsNt);
    if (r.data.cosmetics) {
      try {
        const raw = sessionStorage.getItem("tibia-idle-account");
        const acc = raw ? JSON.parse(raw) : null;
        if (acc) {
          acc.cosmetics = r.data.cosmetics;
          sessionStorage.setItem("tibia-idle-account", JSON.stringify(acc));
        }
      } catch (e) {}
    }
  }
  return r.data || { ok: false, msg: "Falha na compra" };
}
async function accountAutoHuntSave(config) {
  const token = sessionToken(), character = sessionCharId();
  const r = await _api("POST", "/api/account/auto-hunt", Object.assign({ token, autoHunt: config }, accountLeaseFields()));
  if (token !== sessionToken() || character !== sessionCharId()) return { ok: false, stale: true, msg: "Sessão alterada durante a operação." };
  if (r.data && r.data.ok && typeof AutoHunt !== "undefined") AutoHunt.apply(r.data.autoHunt);
  return r.data || { ok: false, msg: "Falha ao salvar Auto hunt." };
}

async function accountPreyCardsRequest(token, packId) {
  const consume = !packId;
  const r = await _api("POST", consume ? "/api/prey/card" : "/api/store/preys", { token, packId });
  if (r.data && r.data.ok) {
    if (!consume && r.data.coins != null) storeApplyCoins(r.data.coins, r.data.coinsNt);
    const acc = typeof sessionAccount === "function" ? sessionAccount() : null;
    if (acc && r.data.cosmetics) {
      acc.cosmetics = Object.assign({}, acc.cosmetics || {}, { preyCards: r.data.cosmetics.preyCards || 0 });
      sessionStorage.setItem("tibia-idle-account", JSON.stringify(acc));
    }
  }
  return r.data || { ok: false, msg: "Falha ao processar Prey Cards." };
}

/* 3º slot de prey permanente (conta inteira) — compra com Prey Cards. */
async function accountPreySlotRequest(token) {
  const r = await _api("POST", "/api/store/prey-slot", { token });
  if (r.data && r.data.ok) {
    const acc = typeof sessionAccount === "function" ? sessionAccount() : null;
    if (acc && r.data.cosmetics) {
      acc.cosmetics = Object.assign({}, acc.cosmetics || {}, {
        preyCards: r.data.cosmetics.preyCards || 0,
        preySlot: r.data.cosmetics.preySlot || 0 });
      sessionStorage.setItem("tibia-idle-account", JSON.stringify(acc));
    }
  }
  return r.data || { ok: false, msg: "Falha ao desbloquear o slot." };
}
/* Charm Expansion permanente (conta inteira) — 450 TC na Store. */
async function accountCharmExpansionRequest(token) {
  const r = await _api("POST", "/api/store/charm-expansion", { token });
  if (r.data && r.data.ok) {
    if (r.data.coins != null && typeof storeApplyCoins === "function")
      storeApplyCoins(r.data.coins, r.data.coinsNt);
    const acc = typeof sessionAccount === "function" ? sessionAccount() : null;
    if (acc && r.data.cosmetics) {
      acc.cosmetics = Object.assign({}, acc.cosmetics || {}, {
        charmExpansion: r.data.cosmetics.charmExpansion || 0 });
      sessionStorage.setItem("tibia-idle-account", JSON.stringify(acc));
    }
  }
  return r.data || { ok: false, msg: "Falha ao desbloquear o Charm Expansion." };
}
async function storeBuyBless(token) {
  const r = await _api("POST", "/api/store/bless", { token });
  if (r.data && r.data.ok) {
    if (r.data.coins != null) storeApplyCoins(r.data.coins, r.data.coinsNt);
    if (r.data.cosmetics) {
      try {
        const raw = sessionStorage.getItem("tibia-idle-account");
        const acc = raw ? JSON.parse(raw) : null;
        if (acc) {
          acc.cosmetics = r.data.cosmetics;
          sessionStorage.setItem("tibia-idle-account", JSON.stringify(acc));
        }
      } catch (e) {}
    }
  }
  return r.data || { ok: false, msg: "Falha na compra" };
}
/* Imbuement via Tibia Coins: o servidor debita 30/60/90 TC por tier; com o
 * débito confirmado o cliente aplica o imbue (sem materiais/gold, 100%). */
async function storeBuyImbuement(token, tier) {
  const r = await _api("POST", "/api/store/imbuement", { token, tier });
  if (r.data && r.data.ok && r.data.coins != null) storeApplyCoins(r.data.coins, r.data.coinsNt);
  return r.data || { ok: false, msg: "Falha ao comprar imbuement" };
}

/* ------------------------------ PARTY (multiplayer) ------------------------------
 * Convites assíncronos + follow. API crua (accountParty*) — os wrappers de
 * alto nível vivem em js/party.js (partyOnlineCreate/Invite/Leave etc.).
 * Todas usam o token da sessão (sessionStorage["tibia-idle-token"]) e o
 * char_id do personagem ativo (sessionStorage["tibia-idle-char"]).
 * OBS: os nomes NÃO podem colidir com as funções locais de party.js
 * (partyLeave, partyAddMember...), por isso o prefixo accountParty. */

async function accountPartyCreate(charId) {
  const r = await _api("POST", "/api/party/create", { token: sessionToken(), char_id: charId });
  return r.data.ok ? { ok: true, state: r.data.state } : { ok: false, msg: r.data.msg };
}

async function accountPartyInvite(charId, inviteeName) {
  const r = await _api("POST", "/api/party/invite", { token: sessionToken(), char_id: charId, invitee_name: inviteeName });
  if (r.data.ok) {
    return {
      ok: true,
      added: !!r.data.added,
      member: r.data.member || null,
      msg: r.data.msg || "Membro adicionado.",
      invite: r.data.invite || null,
    };
  }
  return { ok: false, msg: r.data.msg };
}

async function accountPartyInbox() {
  const r = await _api("GET", "/api/party/inbox", null, sessionToken());
  return r.data.ok ? { ok: true, invites: r.data.invites || [] } : { ok: false, msg: r.data.msg };
}

async function accountPartyAccept(inviteId) {
  const r = await _api("POST", "/api/party/accept", {
    token:sessionToken(),char_id:Number(sessionCharId()),invite_id:inviteId,
  });
  if (r.data.ok) return { ok: true, msg: r.data.msg };
  return { ok: false, msg: partyInviteClientMsg(r.data.msg) };
}

async function accountPartyDecline(inviteId) {
  const r = await _api("POST", "/api/party/decline", {
    token:sessionToken(),char_id:Number(sessionCharId()),invite_id:inviteId,
  });
  if (r.data.ok) return { ok: true, msg: r.data.msg };
  return { ok: false, msg: partyInviteClientMsg(r.data.msg) };
}

function partyInviteClientMsg(raw) {
  const msg = String(raw || "");
  if (/Duplicate entry/i.test(msg) &&
      (/uq_invite_pending/i.test(msg) || /'\d+-(accepted|declined|expired|cancelled|pending)'/i.test(msg))) {
    return "Este convite já foi processado. Atualize a party.";
  }
  if (/Erro interno:/i.test(msg) && /Duplicate entry/i.test(msg)) {
    return "Este convite já foi processado. Atualize a party.";
  }
  return msg || "Falha";
}

async function accountPartyLeave(charId) {
  const r = await _api("POST", "/api/party/leave", { token: sessionToken(), char_id: charId });
  return r.data.ok ? { ok: true, msg: r.data.msg } : { ok: false, msg: r.data.msg };
}

async function accountPartyKick(charId, memberId) {
  const r = await _api("POST", "/api/party/kick", { token: sessionToken(), char_id: charId, member_id: memberId });
  return r.data.ok ? { ok: true, msg: r.data.msg } : { ok: false, msg: r.data.msg };
}

async function accountPartyReorder(charId, expectedVersion, characterIds) {
  const r=await _api("POST","/api/party/reorder",{
    token:sessionToken(),char_id:charId,expected_version:expectedVersion,character_ids:characterIds,
  });
  return r.data.ok?{ok:true,state:r.data.state}:{ok:false,msg:r.data.msg,error:r.data.error};
}

/* PARTY AUTOMÁTICA — grava a ordem dos chars da conta (arraste na
 * seleção de personagem). O 1º vira líder da party. */
async function accountPartySetOrder(charIds) {
  const r = await _api("POST", "/api/party/order", {
    token: sessionToken(), order: charIds,
  });
  return r.data.ok ? { ok: true, order: r.data.order, party: r.data.party }
    : { ok: false, msg: r.data.msg };
}

async function accountPartyState(charId) {
  const r = await _api("GET", "/api/party/state?char_id=" + encodeURIComponent(charId), null, sessionToken());
  return r.data.ok ? { ok: true, state: r.data.state } : { ok: false, msg: r.data.msg };
}

let ACCOUNT_PARTY_ZONE_QUEUE=Promise.resolve(true);
async function accountPartyReportZone(charId, zoneInfo) {
  // Retorno à cidade e entrada seguinte podem acontecer no mesmo tick
  // (boss -> hunt, hunt -> boss). Preserve a ordem HTTP para a máquina de
  // estados do servidor nunca receber o destino antes do checkpoint city.
  const body=Object.assign({token:sessionToken(),char_id:charId},zoneInfo||{});
  const run=ACCOUNT_PARTY_ZONE_QUEUE.catch(()=>false).then(async()=>{
    const r=await _api("POST","/api/party/zone",body);
    return r.data.ok?{ok:true,zone:r.data.zone,ignored:!!r.data.ignored}:
      {ok:false,code:r.code,msg:r.data.msg,error:r.data.error};
  });
  ACCOUNT_PARTY_ZONE_QUEUE=run.catch(()=>false);return run;
}

async function accountPartyFollow(charId, nonce) {
  const r = await _api("POST", "/api/party/follow", { token: sessionToken(), char_id: charId, nonce });
  return r.data.ok ? { ok: true, msg: r.data.msg } : { ok: false, msg: r.data.msg };
}
