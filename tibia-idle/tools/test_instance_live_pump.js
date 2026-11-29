/* Pump de instâncias vivas + canal de intents + stream "instance-live":
 * o servidor avança a autoridade em cadência própria (~100ms no teste) e
 * empurra lotes de eventos/estado slim por SSE; POST /api/instance/intent
 * enfileira visual_state sem esperar o tick HTTP. */
"use strict";
const fs=require("fs"),os=require("os"),path=require("path");
const {spawn}=require("child_process");
const root=path.join(__dirname,".."),serverDir=path.join(root,"server");
const serverSource=fs.readFileSync(path.join(serverDir,"server.js"),"utf8");
const gameSource=fs.readFileSync(path.join(root,"game","js","game.js"),"utf8");
const accountSource=fs.readFileSync(path.join(root,"game","js","account-client.js"),"utf8");
const dataDir=fs.mkdtempSync(path.join(os.tmpdir(),"global-idle-pump-"));
const port=39700+(process.pid%200),base=`http://127.0.0.1:${port}`;
let child=null,logs="";
function must(ok,msg){if(!ok)throw Error(msg);}
async function request(route,options){const response=await fetch(base+route,options),text=await response.text();let data;
  try{data=JSON.parse(text);}catch(e){data=text;}return {status:response.status,data};}
async function post(route,body){return request(route,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(body)});}
async function put(route,body){return request(route,{method:"PUT",headers:{"content-type":"application/json"},body:JSON.stringify(body)});}
async function start(){child=spawn(process.execPath,["server.js"],{cwd:serverDir,env:Object.assign({},process.env,{
  PORT:String(port),HOST:"127.0.0.1",MYSQL_HOST:"",TEST_SERVER:"0",LEASE_TTL_MS:"15000",
  INSTANCE_PUMP_INTERVAL_MS:"100",INSTANCE_PUMP_VIEWER_TTL_MS:"4000",
  INSTANCE_WORKER_INTERVAL_MS:"100",INSTANCE_WORKER_MAX_STEP_MS:"1000",INSTANCE_WORKER_STARTUP_GRACE_MS:"0",GLOBAL_IDLE_DATA_DIR:dataDir,
}),stdio:["ignore","pipe","pipe"]});child.stdout.on("data",(c)=>{logs+=c;});child.stderr.on("data",(c)=>{logs+=c;});
  for(let i=0;i<100;i++){try{const r=await request("/api/health");if(r.data.ok)return;}catch(e){}
    await new Promise((resolve)=>setTimeout(resolve,35));}throw Error("servidor não iniciou: "+logs);}
async function stop(){if(!child)return;const proc=child;child=null;await new Promise((resolve)=>{
  proc.once("exit",resolve);proc.kill("SIGTERM");setTimeout(resolve,1000).unref();});}
function descriptor(c){const p={id:String(c.id),name:c.name,voc:"knight",level:999,exp:999999999,
  hp:999999,mp:999999,gold:999999,skills:{sword:200,axe:200,club:200,dist:200,fist:200,shield:200},
  equip:{weapon:{item:"magic-sword"}},supplies:{},lootPouch:{},kills:{},bosses:{}};
  const mobs=[];for(let i=0;i<8;i++)mobs.push({id:"rat-"+i,slug:"rat",hp:5+i*5,maxHp:5+i*5});
  return {v:1,savedAt:Date.now(),kind:"hunt",huntId:"rats",instanceMode:"non-pvp",activeCharacterId:String(c.id),
    members:[{id:String(c.id),p}],state:{players:[{id:String(c.id),p}],
      mobs,events:[]}};}
/* SSE sem EventSource: lê o stream via fetch e recorta blocos "event:/data:". */
function openSyncStream(url,onEvent){
  const ac=new AbortController();
  fetch(url,{signal:ac.signal}).then(async(res)=>{
    if(!res.ok||!res.body)return;
    const reader=res.body.getReader(),dec=new TextDecoder();
    let buf="";
    for(;;){
      const r=await reader.read();if(r.done)break;
      buf+=dec.decode(r.value,{stream:true});
      let idx;
      while((idx=buf.indexOf("\n\n"))>=0){
        const block=buf.slice(0,idx);buf=buf.slice(idx+2);
        let type="message",data="";
        for(const line of block.split("\n")){
          if(line.startsWith("event:"))type=line.slice(6).trim();
          else if(line.startsWith("data:"))data+=line.slice(5).trim();
        }
        if(data){try{onEvent(type,JSON.parse(data));}catch(e){}}
      }
    }
  }).catch(()=>{});
  return ()=>{try{ac.abort();}catch(e){}};
}
const sleep=(ms)=>new Promise((resolve)=>setTimeout(resolve,ms));

(async()=>{
  must(serverSource.includes('url==="/api/instance/intent"')&&serverSource.includes("startInstancePump")&&
    serverSource.includes('"instance-live"')&&serverSource.includes("instanceIntentDrain")&&
    serverSource.includes("stampInstanceEventSeq"),
    "pump/intent/instance-live ausentes do server.js");
  must(accountSource.includes('"/api/instance/intent"')&&accountSource.includes('"instance-live"'),
    "cliente sem canal de intent ou listener instance-live");
  must(gameSource.includes("requestOnlineAuthorityIntent")&&gameSource.includes("ingestOnlineAuthorityLive")&&
    gameSource.includes("ONLINE_INTENT_MS")&&gameSource.includes("ONLINE_AUTH_LIVE_SEEN"),
    "game.js sem intent cadence / ingest instance-live / dedup por eventSeq");

  await start();
  const reg=await post("/api/register",{login:"pumpaccount",password:"x",displayName:"Pump Hero"});
  must(reg.status===201&&reg.data.ok,"register falhou: "+JSON.stringify(reg.data));
  const login=await post("/api/login",{login:"pumpaccount",password:"x"}),token=login.data.token;
  must(token,"login falhou: "+JSON.stringify(login.data));
  const created=await post("/api/characters",{token,name:"Pump Hero",voc:"knight",
    data:JSON.stringify({name:"Pump Hero",voc:"knight",level:999,exp:999999999,hp:999999,mp:999999,gold:99999999,
      skills:{sword:200,axe:200,club:200,dist:200,fist:200,shield:200},equip:{weapon:{item:"magic-sword"}},
      supplies:{},lootPouch:{},kills:{},bosses:{}})});
  const c=created.data.character;
  const acquired=await post("/api/lease/acquire",{token,holder_id:"pumpholder"});
  const lease={holder_id:acquired.data.holderId,lease_token:acquired.data.leaseToken};
  let r=await put("/api/instance",Object.assign({token,expected_version:0,instance_id:null,state:descriptor(c)},lease));
  must(r.status===200,"instância não criada");
  const instId=r.data.instance.id;

  // SSE: ticket + stream.
  const ticket=await post("/api/sync/ticket",{token});
  must(ticket.data.ok&&ticket.data.ticket,"sync ticket não emitido");
  const seen=[];let liveResolve;
  const liveArrived=new Promise((resolve)=>{liveResolve=resolve;});
  const closeStream=openSyncStream(
    `${base}/api/sync/events?ticket=${encodeURIComponent(ticket.data.ticket)}&lastEventId=0`,
    (type,data)=>{seen.push({type,data});
      if(type==="instance-live"&&data&&data.id===instId&&Array.isArray(data.state&&data.state.events)&&
        data.state.events.length>0)liveResolve(data);});

  // Canal leve de intent: enfileira visual_state, pump consome sem tick HTTP.
  r=await post("/api/instance/intent",Object.assign({token,char_id:Number(c.id),
    visual_state:{players:[{id:String(c.id),x:.5,y:.5,cx:15,cy:15}]}},lease));
  must(r.status===200&&r.data.ok,"POST /api/instance/intent não foi aceito: "+JSON.stringify(r.data));

  // O pump deve avançar a autoridade sozinho e publicar um lote com eventos.
  const batch=await Promise.race([liveArrived,sleep(6000).then(()=>null)]);
  if(!batch){
    const inst=await request("/api/instance",{headers:{authorization:"Bearer "+token}});
    console.error("DEBUG seen:",JSON.stringify(seen.map((e)=>e.type)));
    console.error("DEBUG state keys:",JSON.stringify(Object.keys((inst.data.instance&&inst.data.instance.state)||{})));
    console.error("DEBUG evSeq:",inst.data.instance&&inst.data.instance.state&&
      inst.data.instance.state.state&&inst.data.instance.state.state.eventSeq);
  }
  must(batch,"nenhum lote instance-live com eventos chegou por SSE em 6s — pump não avançou/publicou");
  must(Number(batch.seq)>0,"lote instance-live sem seq: "+JSON.stringify({seq:batch.seq}));
  must(batch.state&&batch.state.huntId==="rats"&&Array.isArray(batch.state.players)&&
    Array.isArray(batch.state.mobs)&&Number(batch.state.eventSeq)>0,
    "lote slim sem identidade/entidades/eventSeq: "+Object.keys(batch.state||{}).join(","));
  const seqFirst=Number(batch.seq),seqState=Number(batch.state.eventSeq);
  must(seqFirst===seqState,"seq do envelope diverge do state.eventSeq: "+seqFirst+"!="+seqState);

  // Intents seguem sendo aceitos enquanto o viewer mantém o pump vivo.
  r=await post("/api/instance/intent",Object.assign({token,char_id:Number(c.id),
    visual_state:{players:[{id:String(c.id),x:.55,y:.55,cx:16,cy:16}]}},lease));
  must(r.status===200&&r.data.ok,"segundo intent recusado");

  // Tick de reconciliação: continua válido e o state carrega o eventSeq do pump.
  const loaded=await request("/api/instance",{headers:{authorization:"Bearer "+token}});
  const tick=await post("/api/instance/tick",Object.assign({token,
    expected_version:loaded.data.instance.version},lease));
  must(tick.status===200&&tick.data.ok,"tick de reconciliação falhou: "+JSON.stringify(tick.data).slice(0,200));
  const tickSeq=Number(tick.data.instance&&tick.data.instance.state&&tick.data.instance.state.state&&
    tick.data.instance.state.state.eventSeq)||0;
  must(tickSeq>=seqFirst,"tick response sem eventSeq avançado pelo pump: "+tickSeq+" < "+seqFirst);

  // Lotes posteriores continuam chegando com seq crescente (pump segue vivo).
  let lastSeq=seqFirst;
  const later=new Promise((resolve)=>{
    const poll=setInterval(()=>{
      const b=seen.filter((e)=>e.type==="instance-live"&&e.data&&e.data.id===instId).pop();
      if(b&&Number(b.data.seq)>lastSeq){clearInterval(poll);resolve(b.data);}
    },40);
  });
  await post("/api/instance/intent",Object.assign({token,char_id:Number(c.id),visual_state:{}},lease));
  const batch2=await Promise.race([later,sleep(6000).then(()=>null)]);
  if(!batch2)console.error("DEBUG lives:",JSON.stringify(seen.filter((e)=>e.type==="instance-live")
    .map((e)=>({seq:e.data&&e.data.seq,id:String(e.data&&e.data.id||"").slice(0,8),evs:e.data&&e.data.state&&e.data.state.events&&e.data.state.events.length}))),
    "instId=",instId.slice(0,8),"seqFirst=",seqFirst);
  must(batch2&&Number(batch2.seq)>seqFirst,"pump parou de publicar após o 1º lote");
  closeStream();

  // Sem viewer (TTL expira): o pump para de avançar — cursor congela.
  await sleep(4500);
  const before=(await request("/api/instance",{headers:{authorization:"Bearer "+token}})).data.instance.state;
  const evBefore=Number(before.state&&before.state.eventSeq)||0;
  await sleep(500);
  const after=(await request("/api/instance",{headers:{authorization:"Bearer "+token}})).data.instance.state;
  const evAfter=Number(after.state&&after.state.eventSeq)||0;
  must(evAfter<=evBefore,"eventSeq avançou sem viewer vivo (pump não parou): "+evBefore+"→"+evAfter);

  await post("/api/lease/release",Object.assign({token},lease));
  await stop();
  console.log("OK test_instance_live_pump — pump avança e publica instance-live por SSE, intents entram na fila, seq dedup consistente, pump dorme sem viewer");
})().catch(async(e)=>{console.error("FALHOU:",e&&e.message||e);console.error(logs.split("\n").slice(-40).join("\n"));
  try{await stop();}catch(_e){}process.exit(1);});
