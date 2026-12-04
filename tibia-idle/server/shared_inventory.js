/* shared_inventory.js — inventário DA CONTA (não por personagem).
 *
 * Os containers compartilhados entre todos os personagens da conta:
 *   bag (backpack), lootPouch, supplyStash, depot e rewardChest/rewardChestBundles.
 * Junto deles, as instâncias de item (itemInstances) com loc bag/depot —
 * instâncias EQUIPADAS (loc "equip:*") continuam por personagem, porque o
 * equipamento é individual.
 *
 * Formato do shared (gravado em accounts.shared_inventory):
 *   { v:1, seq:0, bag:{}, lootPouch:{}, supplyStash:{}, depot:[],
 *     itemInstances:[], rewardChest:{}, rewardChestBundles:[] }
 *
 * Pure module (sem I/O): o db.js persiste, o server.js aplica/extrai e os
 * testes exercitam as funções diretamente.
 */
"use strict";

const SHARED_CONTAINERS = ["bag", "lootPouch", "supplyStash", "depot", "rewardChest", "rewardChestBundles",
  "dust", "dustLimit", "slivers", "exaltedCores"];

/* Stamina é DA CONTA: pool único em shared.stamina {v:segundos, at:ms}.
 * Cada personagem carrega só um ESPELHO (p.stamina/p.staminaAt). A
 * materialização é por relógio — a taxa depende do estado no momento da
 * contagem (1s/s treinando, 0,5s/s ocioso/offline, dreno no tick da hunt). */
const SHARED_STAMINA_FULL = 54000;

/* Skills treináveis — o pool de cargas de Exercise Weapon é por skill
 * (shared.exercisePool[skill]) + um bucket _legacy com as cargas do pool
 * flat anterior (usáveis por qualquer skill, drenadas depois do bucket). */
const EXERCISE_POOL_SKILLS = ["sword", "axe", "club", "dist", "magic", "shield", "fist"];

function regenSharedStamina(shared, now, perSec, seed) {
  shared = shared || {};
  const st = shared.stamina && typeof shared.stamina === "object" ? shared.stamina : null;
  now = Number(now) || Date.now();
  if (!st) {
    const v = Number.isFinite(Number(seed))
      ? Math.max(0, Math.min(SHARED_STAMINA_FULL, Number(seed))) : SHARED_STAMINA_FULL;
    shared.stamina = { v: v, at: now };
    return shared.stamina;
  }
  let v = Number.isFinite(Number(st.v)) ? Number(st.v) : SHARED_STAMINA_FULL;
  const at = Number(st.at) || 0;
  if (at > 0 && now > at && perSec > 0)
    v = Math.min(SHARED_STAMINA_FULL, v + (now - at) / 1000 * perSec);
  shared.stamina = { v: Math.max(0, v), at: now };
  return shared.stamina;
}

/* Migração: o pool nasce do MAIOR espelho entre os personagens da conta,
 * com o carimbo mais recente (nunca soma — os espelhos herdados já eram do
 * mesmo pool lógico). Uma vez por conta via flag staminaSharedDone. */
function seedSharedStamina(shared, characters) {
  shared = shared || {};
  if (shared.stamina && typeof shared.stamina === "object") return shared.stamina;
  let v = null, at = 0;
  for (const c of Array.isArray(characters) ? characters : []) {
    const p = charDataOf(c);
    if (!p || !Number.isFinite(Number(p.stamina))) continue;
    const sv = Math.max(0, Math.min(SHARED_STAMINA_FULL, Number(p.stamina)));
    if (v === null || sv > v) v = sv;
    at = Math.max(at, Number(p.staminaAt) || 0);
  }
  if (v !== null) shared.stamina = { v: v, at: at || Date.now() };
  return shared.stamina;
}

/* CAP DA CONTA: 1000oz base + 25 por nível. O level já é compartilhado
 * (accounts.level injetado em todos os chars por _applyAccountLevel), então
 * todos os personagens da conta veem a MESMA capacidade máxima — acaba a
 * divergência por vocação/p.cap que bloqueava o inventário compartilhado
 * num char e não no outro. O valor é carimbado em shared.cap a cada leitura
 * do shared_inventory (db.accountSharedInventory) — sempre fresco, sem
 * migração de blob. */
const ACCOUNT_CAP_BASE = 1000;
const ACCOUNT_CAP_PER_LEVEL = 25;
function accountCapForLevel(level) {
  const lv = Math.max(1, Math.floor(Number(level) || 1));
  return ACCOUNT_CAP_BASE + ACCOUNT_CAP_PER_LEVEL * lv;
}

/* Espelha o pool da conta no player (só quando o pool existe — personagem
 * legado sem shared fica com o próprio espelho até a primeira extração). */
function applySharedStamina(p, shared) {
  const st = shared && shared.stamina;
  if (p && st && Number.isFinite(Number(st.v))) {
    p.stamina = Math.max(0, Math.min(SHARED_STAMINA_FULL, Number(st.v)));
    p.staminaAt = Number(st.at) || Date.now();
  }
}

/* Grava o espelho do player no pool — com GUARDA de carimbo: um save
 * atrasado de outro personagem não pode rolar o relógio da conta pra trás. */
function extractSharedStamina(p, shared) {
  shared = shared || {};
  if (!p || !Number.isFinite(Number(p.stamina))) return;
  const at = Number(p.staminaAt) || 0;
  const cur = shared.stamina && typeof shared.stamina === "object" ? shared.stamina : null;
  if (!cur || !Number.isFinite(Number(cur.at)) || at >= Number(cur.at)) {
    shared.stamina = { v: Math.max(0, Math.min(SHARED_STAMINA_FULL, Number(p.stamina))),
      at: at || Date.now() };
  }
}

function emptySharedInventory() {
  return { v: 1, seq: 0, bag: {}, lootPouch: {}, supplyStash: {}, depot: [],
    itemInstances: [], rewardChest: {}, rewardChestBundles: [], storePurchases: [],
    dust: 0, dustLimit: 100, slivers: 0, exaltedCores: 0,
    exercisePool: {} };
}

function isSharedInventory(s) {
  return !!(s && typeof s === "object" && !Array.isArray(s) && s.v === 1);
}

function normalizeSharedInventory(s) {
  if (!isSharedInventory(s)) s = emptySharedInventory();
  s.seq = Math.max(0, Math.floor(Number(s.seq) || 0));
  s.bag = s.bag && typeof s.bag === "object" && !Array.isArray(s.bag) ? s.bag : {};
  s.lootPouch = s.lootPouch && typeof s.lootPouch === "object" && !Array.isArray(s.lootPouch) ? s.lootPouch : {};
  s.supplyStash = s.supplyStash && typeof s.supplyStash === "object" && !Array.isArray(s.supplyStash) ? s.supplyStash : {};
  s.depot = Array.isArray(s.depot) ? s.depot : [];
  s.itemInstances = Array.isArray(s.itemInstances) ? s.itemInstances : [];
  s.rewardChest = s.rewardChest && typeof s.rewardChest === "object" && !Array.isArray(s.rewardChest) ? s.rewardChest : {};
  s.rewardChestBundles = Array.isArray(s.rewardChestBundles) ? s.rewardChestBundles : [];
  /* Mobílias compradas na STORE (depot da conta, aba Store Purchases):
   * só saem depósito no cofre da guild — nunca para bag/lootpouch. */
  s.storePurchases = (Array.isArray(s.storePurchases) ? s.storePurchases : [])
    .filter((e) => e && typeof e === "object" && typeof e.id === "string" && e.id.length <= 80 &&
      typeof e.catalogId === "string" && e.catalogId.length <= 80)
    .map((e) => ({ id: e.id, catalogId: e.catalogId,
      acquiredAt: Math.max(0, Math.floor(Number(e.acquiredAt) || 0)) }))
    .slice(0, 500);
  s.dust = Math.max(0, Math.floor(Number(s.dust) || 0));
  s.dustLimit = Math.max(100, Math.min(325, Math.floor(Number(s.dustLimit) || 100)));
  s.dust = Math.min(s.dust, s.dustLimit);
  s.slivers = Math.max(0, Math.floor(Number(s.slivers) || 0));
  s.exaltedCores = Math.max(0, Math.floor(Number(s.exaltedCores) || 0));
  /* Prey é DA CONTA (slots/seleções/wildcards compartilhados entre todos
   * os personagens). null = ainda não migrado — o primeiro personagem
   * com p.prey preenchido semeia o estado compartilhado no apply. */
  s.prey = (s.prey && typeof s.prey === "object" && !Array.isArray(s.prey)) ? s.prey : null;
  /* Charms DA CONTA: charm points e runas desbloqueadas (major+minor)
   * são do pool da conta. Só o assign (p.charmRace) e os marcos já
   * pagos (p.charmsPagos) continuam por personagem — assim dois chars
   * podem associar runas diferentes à MESMA criatura. */
  s.charms = (s.charms && typeof s.charms === "object" && !Array.isArray(s.charms)) ? s.charms : {};
  s.charmPoints = Math.max(0, Math.floor(Number(s.charmPoints) || 0));
  /* Boost de skills de voucher (ex.: FLOWERS0800 = +50% por 12h) — timestamp
   * DA CONTA, lido por addSkillTries/addManaSpent na engine e no cliente. */
  s.skillBoostUntil = Math.max(0, Math.floor(Number(s.skillBoostUntil) || 0));
  /* Pool de cargas de Exercise Weapon DA CONTA, separado POR SKILL — só drena
   * quando um char treina aquela skill. O char carrega só um ESPELHO em
   * p.trainingExercise.balances ({skill:{exercise,lasting}}) + a baseline
   * p._exercisePoolBase pro merge por delta (mesmo modelo dos charmPoints).
   * _legacy recebe o pool flat da versão anterior ({exercise,lasting}) —
   * usável por qualquer skill, drenado depois do bucket da própria skill. */
  const pool = s.exercisePool && typeof s.exercisePool === "object" && !Array.isArray(s.exercisePool)
    ? s.exercisePool : {};
  const out = {};
  for (const sk of EXERCISE_POOL_SKILLS) {
    const b = pool[sk] && typeof pool[sk] === "object" && !Array.isArray(pool[sk]) ? pool[sk] : {};
    out[sk] = { exercise: Math.max(0, Math.floor(Number(b.exercise) || 0)),
      lasting: Math.max(0, Math.floor(Number(b.lasting) || 0)) };
  }
  let legE = Math.max(0, Math.floor(Number(pool.exercise) || 0));
  let legL = Math.max(0, Math.floor(Number(pool.lasting) || 0));
  const lg = pool._legacy && typeof pool._legacy === "object" ? pool._legacy : {};
  legE += Math.max(0, Math.floor(Number(lg.exercise) || 0));
  legL += Math.max(0, Math.floor(Number(lg.lasting) || 0));
  out._legacy = { exercise: legE, lasting: legL };
  s.exercisePool = out;
  return s;
}

/* --- Exercise Weapon pool (cargas DA CONTA) --- */

/* Espelho/baseline sanitizado do player: garante trainingExercise.balances
 * como mapa POR SKILL {skill:{exercise,lasting}} inteiro ≥0 e migra os
 * formatos legados — plan/charges antigo e flat {exercise,lasting} da v1
 * vão para o bucket do skill selecionado no char. */
function exerciseMirrorOf(p) {
  const t = p.trainingExercise && typeof p.trainingExercise === "object"
    ? p.trainingExercise : (p.trainingExercise = {});
  const b = t.balances && typeof t.balances === "object" && !Array.isArray(t.balances)
    ? t.balances : (t.balances = {});
  const sk = EXERCISE_POOL_SKILLS.indexOf(t.skill) >= 0 ? t.skill : "sword";
  if (t.plan && t.plan !== "free" && t.charges != null) {
    const bk = b[sk] && typeof b[sk] === "object" ? b[sk] : (b[sk] = {});
    if (bk[t.plan] == null) bk[t.plan] = Math.max(0, Math.floor(Number(t.charges) || 0));
  }
  if (typeof b.exercise === "number" || typeof b.lasting === "number") {
    const bk = b[sk] && typeof b[sk] === "object" ? b[sk] : (b[sk] = {});
    if (bk.exercise == null) bk.exercise = Math.max(0, Math.floor(Number(b.exercise) || 0));
    if (bk.lasting == null) bk.lasting = Math.max(0, Math.floor(Number(b.lasting) || 0));
    delete b.exercise;
    delete b.lasting;
  }
  delete t.plan;
  delete t.charges;
  for (const s2 of EXERCISE_POOL_SKILLS) {
    const bk = b[s2] && typeof b[s2] === "object" && !Array.isArray(b[s2]) ? b[s2] : (b[s2] = {});
    bk.exercise = Math.max(0, Math.floor(Number(bk.exercise) || 0));
    bk.lasting = Math.max(0, Math.floor(Number(bk.lasting) || 0));
  }
  return b;
}

/* Carga disponível de um skill no pool = bucket próprio + _legacy (cargas
 * do pool flat v1 são usáveis por qualquer skill, drenadas por último). */
function exercisePoolAvailable(pool, skill, plan) {
  const bk = pool && pool[skill] && typeof pool[skill] === "object" ? pool[skill] : {};
  const lg = pool && pool._legacy && typeof pool._legacy === "object" ? pool._legacy : {};
  return Math.max(0, Math.floor(Number(bk[plan]) || 0)) +
    Math.max(0, Math.floor(Number(lg[plan]) || 0));
}

/* Migração: cada personagem tinha pool PRÓPRIO de cargas por skill — o pool
 * da conta nasce da SOMA por skill dos espelhos originais. Conta já
 * migrada na v1 (flag=1): o pool flat virou _legacy e TODOS os balances já
 * foram somados nele — semear por char duplicaria. Idempotente; a flag
 * exercisePoolSharedDone=2 é marcada pelo caller. */
function seedSharedExercisePool(shared, characters) {
  const v1Done = shared && Number(shared.exercisePoolSharedDone) >= 1;
  shared = normalizeSharedInventory(shared);
  if (v1Done) return shared;
  const pool = shared.exercisePool;
  for (const character of Array.isArray(characters) ? characters : []) {
    const p = charDataOf(character);
    if (!p) continue;
    const t = p.trainingExercise && typeof p.trainingExercise === "object" ? p.trainingExercise : {};
    const sk = EXERCISE_POOL_SKILLS.indexOf(t.skill) >= 0 ? t.skill : "sword";
    const b = t.balances && typeof t.balances === "object" ? t.balances : {};
    const bk = pool[sk];
    if (t.plan && t.plan !== "free" && Number.isFinite(Number(t.charges)))
      bk[t.plan] += Math.max(0, Math.floor(Number(t.charges)));
    if (typeof b.exercise === "number" || typeof b.lasting === "number") {
      bk.exercise += Math.max(0, Math.floor(Number(b.exercise) || 0));
      bk.lasting += Math.max(0, Math.floor(Number(b.lasting) || 0));
    } else {
      for (const s2 of EXERCISE_POOL_SKILLS) {
        const bb = b[s2] && typeof b[s2] === "object" ? b[s2] : null;
        if (!bb) continue;
        pool[s2].exercise += Math.max(0, Math.floor(Number(bb.exercise) || 0));
        pool[s2].lasting += Math.max(0, Math.floor(Number(bb.lasting) || 0));
      }
    }
  }
  return shared;
}

/* Espelha o pool da conta no player (balances[skill] ← pool[skill]+legacy)
 * e carimba a baseline _exercisePoolBase — o merge da extração aplica só o
 * DELTA do espelho. */
function applySharedExercisePool(p, shared) {
  if (!p || typeof p !== "object") return p;
  const b = exerciseMirrorOf(p);
  const pool = shared && shared.exercisePool && typeof shared.exercisePool === "object"
    ? shared.exercisePool : null;
  if (pool && Number(shared.exercisePoolSharedDone) !== 2) {
    /* Pré-migração (defensivo — o bootstrap do db semeia antes): o maior
     * espelho de cada skill vira a semente provisória, sem somar a cada
     * hydrate. */
    for (const sk of EXERCISE_POOL_SKILLS) {
      const bk = pool[sk] && typeof pool[sk] === "object" ? pool[sk] : (pool[sk] = {});
      bk.exercise = Math.max(Math.floor(Number(bk.exercise) || 0), b[sk].exercise);
      bk.lasting = Math.max(Math.floor(Number(bk.lasting) || 0), b[sk].lasting);
    }
  }
  if (pool) {
    for (const sk of EXERCISE_POOL_SKILLS) {
      b[sk].exercise = exercisePoolAvailable(pool, sk, "exercise");
      b[sk].lasting = exercisePoolAvailable(pool, sk, "lasting");
    }
    const lg = pool._legacy && typeof pool._legacy === "object" ? pool._legacy : {};
    b._legacy = { exercise: Math.max(0, Math.floor(Number(lg.exercise) || 0)),
      lasting: Math.max(0, Math.floor(Number(lg.lasting) || 0)) };
  }
  p._exercisePoolBase = {};
  for (const sk of Object.keys(b))
    p._exercisePoolBase[sk] = { exercise: b[sk].exercise, lasting: b[sk].lasting };
  return p;
}

/* Merge do espelho do char no pool da conta por DELTA contra a baseline —
 * consumo desconta primeiro do bucket do skill e o excedente do _legacy;
 * deltas positivos (grant via espelho, defensivo) caem no bucket do skill.
 * Sem baseline, delta = 0. Re-espelha/rebasa no fim para extratos repetidos
 * serem idempotentes. */
function mergeSharedExercisePool(p, shared) {
  shared = normalizeSharedInventory(shared);
  if (!p || typeof p !== "object") return shared;
  const pool = shared.exercisePool;
  const b = exerciseMirrorOf(p);
  const base = p._exercisePoolBase && typeof p._exercisePoolBase === "object"
    ? p._exercisePoolBase : null;
  for (const sk of EXERCISE_POOL_SKILLS) {
    const baseBk = base && base[sk] && typeof base[sk] === "object" ? base[sk] : null;
    for (const plan of ["exercise", "lasting"]) {
      const mirror = b[sk][plan];
      const prev = baseBk && Number.isFinite(Number(baseBk[plan]))
        ? Math.max(0, Math.floor(Number(baseBk[plan]))) : mirror;
      const delta = mirror - prev;
      if (delta >= 0) {
        pool[sk][plan] += delta;
      } else {
        let owe = -delta;
        const take = Math.min(pool[sk][plan], owe);
        pool[sk][plan] -= take; owe -= take;
        if (owe > 0) pool._legacy[plan] = Math.max(0, pool._legacy[plan] - owe);
      }
    }
  }
  for (const sk of EXERCISE_POOL_SKILLS) {
    b[sk].exercise = exercisePoolAvailable(pool, sk, "exercise");
    b[sk].lasting = exercisePoolAvailable(pool, sk, "lasting");
  }
  b._legacy = { exercise: pool._legacy.exercise, lasting: pool._legacy.lasting };
  p._exercisePoolBase = {};
  for (const sk of Object.keys(b))
    p._exercisePoolBase[sk] = { exercise: b[sk].exercise, lasting: b[sk].lasting };
  return shared;
}

/* Migração: charms eram por personagem — o pool da conta nasce da UNIÃO
 * dos desbloqueios + SOMA dos pontos não gastos (cada char tinha pool
 * próprio). Idempotente; a flag charmsSharedDone é marcada pelo caller. */
function seedSharedCharms(shared, characters) {
  shared = normalizeSharedInventory(shared);
  for (const character of Array.isArray(characters) ? characters : []) {
    const p = charDataOf(character);
    if (!p) continue;
    if (p.charms && typeof p.charms === "object" && !Array.isArray(p.charms)) {
      for (const id of Object.keys(p.charms)) if (p.charms[id])
      shared.charms[id] = Math.max(
        Math.min(3, Math.max(1, Math.floor(Number(shared.charms[id])) || 1)),
        Math.min(3, Math.max(1, Math.floor(Number(p.charms[id])) || 1)));
    }
    shared.charmPoints += Math.max(0, Math.floor(Number(p.charmPoints) || 0));
  }
  return shared;
}

/* Aplica o pool de charms da conta no player (espelho). charmRace e
 * charmsPagos NÃO são tocados — são por personagem. _charmPointsBase
 * guarda a baseline pro merge por delta. */
function applySharedCharms(p, shared) {
  if (!p || typeof p !== "object") return p;
  if (shared.charmsSharedDone) {
    p.charms = Object.assign({}, shared.charms);
    p.charmPoints = Math.max(0, Math.floor(Number(shared.charmPoints) || 0));
  } else if ((p.charms && typeof p.charms === "object") || Number(p.charmPoints) > 0) {
    // pré-migração: o próprio char semeia o pool (primeiro hidratado)
    for (const id of Object.keys(p.charms || {})) if (p.charms[id])
      shared.charms[id] = Math.max(
        Math.min(3, Math.max(1, Math.floor(Number(shared.charms[id])) || 1)),
        Math.min(3, Math.max(1, Math.floor(Number(p.charms[id])) || 1)));
    shared.charmPoints = Math.max(shared.charmPoints, Math.max(0, Math.floor(Number(p.charmPoints) || 0)));
    p.charmPoints = shared.charmPoints;
  }
  p._charmPointsBase = Math.max(0, Math.floor(Number(p.charmPoints) || 0));
  return p;
}

/* Merge do espelho do char no pool da conta: desbloqueios = união
 * (nunca perde unlock); pontos = DELTA contra _charmPointsBase (ganhos
 * de marcos do bestiário e gastos de desbloqueio somam sobre o pool sem
 * reverter operações de outro caminho/cópia). */
function mergeSharedCharms(p, shared) {
  if (p.charms && typeof p.charms === "object" && !Array.isArray(p.charms)) {
    for (const id of Object.keys(p.charms)) if (p.charms[id])
      shared.charms[id] = Math.max(
        Math.min(3, Math.max(1, Math.floor(Number(shared.charms[id])) || 1)),
        Math.min(3, Math.max(1, Math.floor(Number(p.charms[id])) || 1)));
  }
  const cur = Math.floor(Number(p.charmPoints) || 0);
  const base = Number(p._charmPointsBase);
  if (Number.isFinite(base)) shared.charmPoints = Math.max(0, shared.charmPoints + (cur - Math.floor(base)));
  else if (Number.isFinite(Number(p.charmPoints))) shared.charmPoints = Math.max(0, cur);
  return shared;
}

function charDataOf(character) {
  if (!character) return null;
  let data = character.data;
  if (typeof data === "string") { try { data = JSON.parse(data); } catch (e) { data = null; } }
  return data && typeof data === "object" && !Array.isArray(data) ? data : null;
}

/* Migração: junta os containers de todos os personagens da conta no shared.
 * bag/lootPouch somam contagens; depot concatena (cap 30 slots); instâncias
 * bag/depot são re-numeradas para o escopo da conta (ai-<seq>) e as refs do
 * depot são reescritas; bundles do reward chest são concatenados. Instâncias
 * equipadas permanecem por personagem (não entram no shared). */
function mergeCharContainers(shared, characters) {
  shared = normalizeSharedInventory(shared);
  characters = Array.isArray(characters) ? characters : [];
  const used = new Set(shared.itemInstances.map((i) => i && i.id).filter(Boolean));
  const nextSeq = () => { shared.seq += 1; return "ai-" + shared.seq.toString(36); };
  const remap = new Map();
  for (const character of characters) {
    const p = charDataOf(character);
    if (!p) continue;
    shared.dust += Math.max(0, Math.floor(Number(p.dust) || 0));
    shared.dustLimit = Math.max(shared.dustLimit, Math.floor(Number(p.dustLimit) || 100));
    shared.slivers += Math.max(0, Math.floor(Number(p.slivers) || 0));
    shared.exaltedCores += Math.max(0, Math.floor(Number(p.exaltedCores) || 0));
    if (p.bag && typeof p.bag === "object") {
      for (const slug of Object.keys(p.bag)) {
        const n = Math.max(0, Math.floor(Number(p.bag[slug]) || 0));
        if (n > 0) shared.bag[slug] = (Number(shared.bag[slug]) || 0) + n;
      }
    }
    if (p.lootPouch && typeof p.lootPouch === "object") {
      for (const slug of Object.keys(p.lootPouch)) {
        const n = Math.max(0, Math.floor(Number(p.lootPouch[slug]) || 0));
        if (n > 0) shared.lootPouch[slug] = (Number(shared.lootPouch[slug]) || 0) + n;
      }
    }
    if (p.supplyStash && typeof p.supplyStash === "object") {
      for (const slug of Object.keys(p.supplyStash)) {
        const n = Math.max(0, Math.floor(Number(p.supplyStash[slug]) || 0));
        if (n > 0) shared.supplyStash[slug] = (Number(shared.supplyStash[slug]) || 0) + n;
      }
    }
    if (Array.isArray(p.itemInstances)) {
      for (const inst of p.itemInstances) {
        if (!inst || typeof inst !== "object" || !inst.slug) continue;
        const loc = String(inst.loc || "");
        if (loc.startsWith("equip:")) continue; // equipamento é por personagem
        const copy = Object.assign({}, inst);
        const oldId = String(copy.id || "");
        copy.id = nextSeq();
        if (oldId && !used.has(copy.id)) used.add(copy.id);
        remap.set(oldId, copy.id);
        if (loc !== "bag" && loc !== "depot") copy.loc = "depot";
        shared.itemInstances.push(copy);
      }
    }
    for (const entry of (Array.isArray(p.depot) ? p.depot : [])) {
      if (shared.depot.length >= 30) break;
      if (remap.has(String(entry))) shared.depot.push(remap.get(String(entry)));
      else if (entry && typeof entry === "object") shared.depot.push(String(entry.slug || entry.item || ""));
      else if (entry) shared.depot.push(entry);
    }
    for (const bundle of (Array.isArray(p.rewardChestBundles) ? p.rewardChestBundles : []))
      if (bundle && typeof bundle === "object") shared.rewardChestBundles.push(Object.assign({}, bundle));
  }
  shared.forgeResourcesDone = 1;
  return normalizeSharedInventory(shared);
}

/* Aplica o shared num player (virtual): containers viram os da conta e o
 * itemInstances vira shared.itemInstances + instâncias equipadas do player.
 * O contador local de instâncias pula para o seq da conta (evita colisão de
 * ids criados no cliente enquanto online). */
function mergeCharForgeResources(shared, characters) {
  shared = normalizeSharedInventory(shared);
  if (shared.forgeResourcesDone) return shared;
  for (const character of Array.isArray(characters) ? characters : []) {
    const p = charDataOf(character);
    if (!p) continue;
    shared.dust += Math.max(0, Math.floor(Number(p.dust) || 0));
    shared.dustLimit = Math.max(shared.dustLimit, Math.floor(Number(p.dustLimit) || 100));
    shared.slivers += Math.max(0, Math.floor(Number(p.slivers) || 0));
    shared.exaltedCores += Math.max(0, Math.floor(Number(p.exaltedCores) || 0));
  }
  shared.forgeResourcesDone = 1;
  return normalizeSharedInventory(shared);
}

function staleGuildVaultInventory(p, shared) {
  return (Number(shared && shared.guildVaultEpoch) || 0) > (Number(p && p._guildVaultEpoch) || 0);
}
function discardExportedEquipment(p, shared) {
  const ids = new Set((shared.guildVaultExports || []).map((e) => String(e.id))), slots = new Map();
  p.itemInstances = (Array.isArray(p.itemInstances) ? p.itemInstances : []).filter((i) => {
    if (!i || !String(i.loc || "").startsWith("equip:") || !ids.has(String(i.id))) return true;
    slots.set(String(i.loc).slice(6), i.slug); return false;
  });
  for (const [slot, entry] of Object.entries(p.equip || {})) if (entry &&
    (ids.has(String(entry.instId)) || !entry.instId && slots.get(slot) === entry.item)) delete p.equip[slot];
}
function applySharedToPlayer(p, shared) {
  shared = normalizeSharedInventory(shared);
  if (!p || typeof p !== "object") p = {};
  if (staleGuildVaultInventory(p, shared)) discardExportedEquipment(p, shared);
  p._guildVaultEpoch = Number(shared.guildVaultEpoch) || 0;
  p.bag = Object.assign({}, shared.bag);
  p.lootPouch = Object.assign({}, shared.lootPouch);
  p.supplyStash = Object.assign({}, shared.supplyStash);
  p.depot = shared.depot.slice();
  p.rewardChest = Object.assign({}, shared.rewardChest);
  p.rewardChestBundles = shared.rewardChestBundles.slice();
  p.storePurchases = shared.storePurchases.slice();
  p.dust = shared.dust;
  p.dustLimit = shared.dustLimit;
  p.slivers = shared.slivers;
  p.exaltedCores = shared.exaltedCores;
  p.skillBoostUntil = Number(shared.skillBoostUntil) || 0;
  /* Cap DA CONTA (carimbada pelo db.accountSharedInventory): p.cap é o PISO
   * de maxStats — o mesmo valor em todos os chars unifica a capacidade. */
  if (Number.isFinite(Number(shared.cap)) && Number(shared.cap) > 0)
    p.cap = Math.floor(Number(shared.cap));
  // Baseline dos recursos da forja (mesma ideia do _pouchBase): o delta
  // (espelho − base) é o que ESTE player mudou — a extração soma o delta ao
  // shared atual em vez de sobrescrever, então um espelho atrasado não
  // reverte ganhos feitos por outra cópia/caminho.
  p._forgeBase = {
    dust: shared.dust, dustLimit: shared.dustLimit,
    slivers: shared.slivers, exaltedCores: shared.exaltedCores,
  };
  const equipped = (Array.isArray(p.itemInstances) ? p.itemInstances : [])
    .filter((i) => i && typeof i === "object" && String(i.loc || "").startsWith("equip:"));
  /* Dedup por id nos dois lados: uma cópia bag stale do shared com o mesmo
   * id da instância equipada entrava junto no concat (2 entradas, mesmo id)
   * — a duplicata virava item fantasma ("desequipa aparecem 2, equipa 1
   * somem 2"). A instância equipada do personagem é a mais fresca. */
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
  /* Contagem fantasma já gravada no shared.bag (bug antigo): sem o clamp,
   * o count sem instância chegava ao cliente e a materialização de órfãos
   * mintava um item que já estava equipado — o dupe relatado. */
  const equippedSlugs = new Set();
  for (const inst of equippedDedup) if (inst && inst.slug) equippedSlugs.add(String(inst.slug));
  for (const slot of Object.keys(p.equip || {})) {
    const e = p.equip[slot];
    if (e && e.item) equippedSlugs.add(String(e.item));
  }
  reconcileInstancedBagCounts(p.bag, p.itemInstances, equippedSlugs);
  if (shared.seq > (Number(p._itemInstSeq) || 0)) p._itemInstSeq = shared.seq;
  // Baseline da pouch: o conteúdo compartilhado no momento da hidratação.
  // A extração usa (cópia − base) como DELTA sobre o shared atual — assim
  // mudanças externas (venda em outra aba/personagem) não são revertidas e
  // o loot da instância não ressuscita itens já vendidos.
  p._pouchBase = Object.assign({}, shared.lootPouch);
  /* Prey DA CONTA: referência ao mesmo objeto — mutações (reroll, select,
   * tick) num personagem valem para todos. Se a conta ainda não tem prey
   * compartilhada, o prey do próprio personagem vira a semente (migração
   * lazy — o primeiro char hidratado leva o estado para a conta). */
  if (shared.prey) {
    /* O tempo da prey SÓ decai caçando (mesma regra do bônus de EXP): o
     * `until` é wall-clock, então na hidratação empurramos o vencimento
     * pelo intervalo desde a ÚLTIMA escrita no shared (extract carimba
     * `prey.at`). Cidade/treino/offline não consomem prey; durante a hunt
     * a engine expira pelo relógio real. */
    const last = Number(shared.prey.at) || 0;
    const nowMs = Date.now();
    if (last > 0 && nowMs > last) {
      for (const slot of shared.prey.slots || []) {
        const s = slot && slot.selected;
        if (!s || !Number.isFinite(Number(s.until))) continue;
        /* restante = until − última escrita; slot já vencido no extract
         * anterior NÃO ressuscita — `until=now` e a engine limpa no kill. */
        s.until = nowMs + Math.max(0, Number(s.until) - last);
      }
    }
    shared.prey.at = nowMs;
    p.prey = shared.prey;
  }
  else if (p.prey && (Array.isArray(p.prey.slots) || Number(p.prey.wildcards) > 0)) shared.prey = p.prey;
  applySharedCharms(p, shared);
  applySharedStamina(p, shared);
  applySharedExercisePool(p, shared);
  p._sharedInv = 1;
  return p;
}

/* Merge de missão por CONTA (missions são account-level, não por char).
 * progress = maior valor por task; claimed/completeClaimed/partyExpGranted
 * = união; missionsDone = união de flags. surviveReset é o epoch marcado
 * quando a party morre na Claustrophobic Inferno — entradas anteriores ao
 * último reset são stale para os campos "survive" (um espelho velho não
 * pode reviver o timer nem o claim zerados pela morte). */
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

/* Semeia as missões da conta no espelho do personagem (hidratação): qualquer
 * char passa a ver o progresso/claims que outro char da conta já fez — e o
 * engine (missionPartyExpReward, progress por kill) parte do estado real. */
function applyAccountMissionsToPlayer(p, acc) {
  if (!p || typeof p !== "object" || !acc || typeof acc !== "object") return p;
  p.missions = mergeMissionMaps(p.missions, acc.missions);
  p.missionsDone = mergeFlagMap(p.missionsDone, acc.missionsDone);
  /* Hazard level (Gnomprona) é por CONTA: cosmetics.hazard = {kills,
   * level, sel}. O membro hidratado carrega o desbloqueio (level = max
   * entre o próprio e o da conta) e a escolha (sel travada ao level). */
  try {
    const cos = acc.cosmetics && typeof acc.cosmetics === "object" &&
      !Array.isArray(acc.cosmetics) ? acc.cosmetics : {};
    const h = cos.hazard && typeof cos.hazard === "object" ? cos.hazard : null;
    // Todas as contas começam com hazard 1 desbloqueado (floor global).
    const accLevel = h ? Math.max(0, Math.min(12,
      Number(h.level) || 0)) : 0;
    const level = Math.max(1, Math.min(12,
      Math.max(accLevel, Number(p.hazardLevel) || 0)));
    p.hazardLevel = level;
    const selSrc = h && h.sel !== undefined ? Number(h.sel)
      : (p.hazardSel !== undefined ? Number(p.hazardSel) : level);
    p.hazardSel = Math.max(1, Math.min(level, Number(selSrc) || 0));
  } catch (e) { /* hazard opcional */ }
  return p;
}

/* Merge da Loot Pouch por DELTA contra a baseline hidratada:
 *   shared[s] = max(0, shared[s] + cópia[s] − base[s])
 * - loot adicionado na instância entra (+delta);
 * - venda/destruição dentro da instância sai (−delta), mesmo sem sync;
 * - mudança externa no shared entre hidratação e extração é preservada.
 * Retorna null quando o player não tem baseline (chamador decide fallback). */
function pouchDelta(sharedPouch, player) {
  const base = player && player._pouchBase && typeof player._pouchBase === "object" &&
    !Array.isArray(player._pouchBase) ? player._pouchBase : null;
  if (!base) return null;
  const copy = player && player.lootPouch && typeof player.lootPouch === "object" &&
    !Array.isArray(player.lootPouch) ? player.lootPouch : {};
  const out = Object.assign({}, sharedPouch);
  const slugs = new Set(Object.keys(out).concat(Object.keys(copy), Object.keys(base)));
  for (const slug of slugs) {
    const n = Math.max(0, Math.floor((Number(out[slug]) || 0) +
      (Number(copy[slug]) || 0) - (Number(base[slug]) || 0)));
    if (n > 0) out[slug] = n; else delete out[slug];
  }
  return out;
}

/* Merge dos recursos da forja (dust/slivers/exaltedCores são da conta):
 * com baseline _forgeBase, aplica o DELTA (shared += espelho − base) —
 * espelho atrasado vira delta 0 (não reverte a conta), ganhos entram e
 * gastos saem. dustLimit só cresce (convergência) — sempre pelo maior.
 * Sem baseline (saves legados), fallbackMax usa o maior valor (merge
 * terminal) ou sobrescreve (save comum — comportamento antigo). */
function forgeResourcesDelta(shared, p, fallbackMax) {
  if (!p || typeof p !== "object") return;
  shared.dustLimit = Math.max(shared.dustLimit,
    Math.max(100, Math.min(325, Math.floor(Number(p.dustLimit) || 100))));
  const base = p._forgeBase && typeof p._forgeBase === "object" && !Array.isArray(p._forgeBase)
    ? p._forgeBase : null;
  for (const key of ["dust", "slivers", "exaltedCores"]) {
    const cur = Math.max(0, Math.floor(Number(p[key]) || 0));
    if (!base) {
      if (fallbackMax) shared[key] = Math.max(Number(shared[key]) || 0, cur);
      else shared[key] = cur;
      continue;
    }
    const b = Math.max(0, Math.floor(Number(base[key]) || 0));
    shared[key] = Math.max(0, (Number(shared[key]) || 0) + cur - b);
  }
}

/* IDs/slugs de itens EQUIPADOS de um player — um instId vive num único
 * lugar: se está equipado, qualquer instância bag/depot com o mesmo id é
 * espelho stale de uma cópia atrasada e não pode entrar no shared
 * (equipado + mochila = dupe de equipamento). */
function equippedIdsAndSlugs(p) {
  const ids = new Set(), slugs = new Set();
  for (const slot of Object.keys((p && p.equip) || {})) {
    const e = p.equip[slot];
    if (!e || !e.item) continue;
    slugs.add(String(e.item));
    if (e.instId !== undefined && e.instId !== null) ids.add(String(e.instId));
  }
  for (const inst of (p && p.itemInstances) || []) {
    if (!inst || typeof inst !== "object") continue;
    if (!String(inst.loc || "").startsWith("equip:")) continue;
    if (inst.slug) slugs.add(String(inst.slug));
    if (inst.id !== undefined && inst.id !== null) ids.add(String(inst.id));
  }
  return { ids, slugs };
}

/* Lookup de definição de item injetado pelo processo (server.js liga o
 * ITEMS do engine no boot). Mantém o módulo puro — sem I/O. */
let _itemLookup = null;
function setSharedItemLookup(fn) { _itemLookup = (typeof fn === "function") ? fn : null; }

/* Espelho do authItemNeedsBagInstance/AUTH_INSTANCE_SLOTS do engine —
 * manter sincronizado: é ele que decide quais slugs vivem como instância
 * (a contagem bag[slug] deles é derivada, nunca authored). */
const _INSTANCE_SLOTS = new Set(["weapon", "armor", "legs", "helmet", "boots",
  "shield", "ring", "amulet", "backpack", "quiver"]);
function _slugNeedsBagInstance(slug) {
  const it = _itemLookup ? _itemLookup(String(slug)) : null;
  if (!it || !it.s || it.s === "ammo") return false;
  if (it.t === "distance" && !it.imbSlots) return false;
  if (it.charges && (it.s === "ring" || it.s === "amulet" || it.s === "boots") && !it.imbSlots) return false;
  return _INSTANCE_SLOTS.has(it.s);
}

/* Mesma regra do authSyncBagCountsFromInstances: acessório chargeable
 * (ring/amulet/boots com charges, sem imbSlots) com carga PARCIAL fica só
 * como instância — não conta no stack bag[slug]. */
function _instCountsTowardBag(inst) {
  const it = _itemLookup && inst && inst.slug ? _itemLookup(String(inst.slug)) : null;
  const chargeable = !!(it && it.charges && (it.s === "ring" || it.s === "amulet" || it.s === "boots") && !it.imbSlots);
  if (chargeable) {
    const full = Math.floor(Number(it.charges) || 0);
    const ch = inst.charges == null ? full : Math.floor(Number(inst.charges) || 0);
    if (full > 0 && ch > 0 && ch < full) return false;
  }
  return true;
}

/* A contagem bag[slug] de item INSTANCIADO é DERIVADA das instâncias com
 * loc "bag". Um count maior que o nº de instâncias é contagem fantasma —
 * merge atrasado, preview de lag, save corrido — e materializaria um item
 * que não existe na próxima hidratação (o "equipado E na mochila" do dupe).
 * O clamp só toca em slug instanciado com instância conhecida ou equipado
 * na conta: grants de admin/SQL que gravam só bag[slug] sem instância, e
 * contagens de stackable/chargeable (que são authored de verdade), seguem
 * intactos para a materialização de órfãos/uso normal. */
function reconcileInstancedBagCounts(bag, insts, extraSlugs) {
  if (!bag || typeof bag !== "object" || Array.isArray(bag)) return bag;
  const perSlug = {}, instanced = new Set();
  for (const s of extraSlugs || []) {
    if (_slugNeedsBagInstance(s)) instanced.add(String(s));
  }
  for (const inst of Array.isArray(insts) ? insts : []) {
    if (!inst || typeof inst !== "object" || !inst.slug) continue;
    if (!_slugNeedsBagInstance(inst.slug)) continue;
    instanced.add(String(inst.slug));
    if (String(inst.loc || "") === "bag" && _instCountsTowardBag(inst))
      perSlug[inst.slug] = (Number(perSlug[inst.slug]) || 0) + 1;
  }
  for (const slug of instanced) {
    const have = Math.max(0, Math.floor(Number(bag[slug]) || 0));
    const real = Number(perSlug[slug]) || 0;
    if (have <= real) continue;
    if (real > 0) bag[slug] = real; else delete bag[slug];
  }
  return bag;
}

/* Extrai os containers de um player para o shared (oposto do apply). O
 * player fica com os containers zerados e só as instâncias equipadas. */
function extractSharedFromPlayer(p, shared) {
  shared = normalizeSharedInventory(shared);
  if (!p || typeof p !== "object") return shared;
  if (staleGuildVaultInventory(p, shared)) applySharedToPlayer(p, shared);
  shared.bag = (p.bag && typeof p.bag === "object" && !Array.isArray(p.bag)) ? p.bag : {};
  shared.lootPouch = (p.lootPouch && typeof p.lootPouch === "object" && !Array.isArray(p.lootPouch)) ? p.lootPouch : {};
  shared.supplyStash = (p.supplyStash && typeof p.supplyStash === "object" && !Array.isArray(p.supplyStash)) ? p.supplyStash : {};
  shared.depot = Array.isArray(p.depot) ? p.depot.slice() : [];
  shared.rewardChest = (p.rewardChest && typeof p.rewardChest === "object" && !Array.isArray(p.rewardChest)) ? p.rewardChest : {};
  shared.rewardChestBundles = Array.isArray(p.rewardChestBundles) ? p.rewardChestBundles.slice() : [];
  forgeResourcesDelta(shared, p, false);
  const insts = Array.isArray(p.itemInstances) ? p.itemInstances : [];
  const eq = equippedIdsAndSlugs(p);
  shared.itemInstances = insts
    .filter((i) => i && typeof i === "object" && !String(i.loc || "").startsWith("equip:"))
    .filter((i) => !(i.id !== undefined && i.id !== null && eq.ids.has(String(i.id))))
    .map((i) => Object.assign({}, i));
  reconcileInstancedBagCounts(shared.bag, shared.itemInstances, eq.slugs);
  shared.seq = Math.max(shared.seq, Math.floor(Number(p._itemInstSeq) || 0));
  if (p.prey && (Array.isArray(p.prey.slots) || Number(p.prey.wildcards) > 0)) {
    shared.prey = p.prey;
    /* Carimbo do relógio-pausa da prey: o apply desliza `until` pelo
     * intervalo desde a ÚLTIMA escrita — assim o tempo só decai caçando. */
    shared.prey.at = Date.now();
  }
  mergeSharedCharms(p, shared);
  extractSharedStamina(p, shared);
  mergeSharedExercisePool(p, shared);
  p.bag = {};
  p.lootPouch = {};
  p.supplyStash = {};
  p.depot = [];
  p.rewardChest = {};
  p.rewardChestBundles = [];
  p.itemInstances = insts.filter((i) => i && typeof i === "object" && String(i.loc || "").startsWith("equip:"));
  return normalizeSharedInventory(shared);
}

/* Merge (não sobrescreve) os containers de um player no shared — usado no
 * tick TERMINAL de instância com múltiplos personagens da mesma conta.
 *
 * Cada personagem carrega uma CÓPIA do shared desde o início da instância;
 * durante a luta as cópias podem divergir (desequipar adiciona na bag da
 * cópia, equipar remove, etc.). O extractSharedFromPlayer SOBRESCREVIA o
 * shared com a bag do ÚLTIMO personagem processado — itens adicionados em
 * outras cópias (ex.: item desequipado) SUMIAM ao final da boss fight.
 *
 * Regras do merge:
 *   - bag/lootPouch/supplyStash: por slug, fica o MAIOR valor (nunca perde o
 *     que foi adicionado em qualquer cópia; com a sincronização em tempo real
 *     das cópias, removidos/equipados também não ressuscitam);
 *   - itemInstances compartilhadas (loc != equip:*): união por id;
 *   - depot/rewardChest são server-owned e preservados do shared.
 */
function mergeSharedFromPlayer(p, shared, opts) {
  shared = normalizeSharedInventory(shared);
  if (!p || typeof p !== "object") return shared;
  if (staleGuildVaultInventory(p, shared)) applySharedToPlayer(p, shared);
  // Loot Pouch: merge por DELTA contra a baseline (preserva mudanças
  // externas no shared). Uma vez por conta — as cópias são idênticas após
  // shareInstanceContainers unificar as referências.
  const pouchMerged = opts && opts.pouchDelta !== false ? pouchDelta(shared.lootPouch, p) : null;
  if (pouchMerged) shared.lootPouch = pouchMerged;
  for (const key of pouchMerged ? ["bag", "supplyStash"] : ["bag", "lootPouch", "supplyStash"]) {
    const src = (p[key] && typeof p[key] === "object" && !Array.isArray(p[key])) ? p[key] : {};
    const dst = (shared[key] && typeof shared[key] === "object" && !Array.isArray(shared[key])) ? shared[key] : {};
    for (const slug of Object.keys(src)) {
      const n = Math.max(0, Math.floor(Number(src[slug]) || 0));
      if (n > 0) dst[slug] = Math.max(Number(dst[slug]) || 0, n);
    }
    shared[key] = dst;
  }
  /* InstId é identidade única: se o id está equipado em QUALQUER cópia do
   * personagem/conta nesta extração (opts.equipped* vem do scan de todas as
   * projeções), uma entrada não-equipada com o mesmo id é espelho stale de
   * uma cópia atrasada — entrar no shared duplicava o item físico. */
  const eq = equippedIdsAndSlugs(p);
  const equippedIds = new Set(eq.ids), equippedSlugs = new Set(eq.slugs);
  for (const id of (opts && opts.equippedIds) || []) equippedIds.add(String(id));
  for (const s of (opts && opts.equippedSlugs) || []) equippedSlugs.add(String(s));
  const byId = new Map((shared.itemInstances || []).map((i) => [String(i && i.id), i]));
  for (const inst of Array.isArray(p.itemInstances) ? p.itemInstances : []) {
    if (!inst || typeof inst !== "object" || !inst.slug) continue;
    if (String(inst.loc || "").startsWith("equip:")) continue;
    const id = String(inst.id || "");
    if (id && equippedIds.has(id)) continue;
    const prev = id ? byId.get(id) : null;
    if (prev) {
      /* União por id mantém a identidade/posição do shared (depot/market
       * movem `loc` no servidor), mas campos authored pelo player precisam
       * mergear: `tier` sai da Exaltation Forge (fusão/transfer e grant do
       * painel admin) e `charges` é o consumo de acessórios chargeables.
       * Sem isso o save regra o campo para o valor velho do espelho. */
      for (const k of ["tier", "charges"]) {
        if (inst[k] !== undefined && inst[k] !== prev[k]) prev[k] = inst[k];
      }
      continue;
    }
    const copy = Object.assign({}, inst);
    byId.set(id, copy);
    shared.itemInstances.push(copy);
  }
  shared.seq = Math.max(shared.seq, Math.floor(Number(p._itemInstSeq) || 0));
  /* Após a união: a contagem de bag de slug instanciado/equipado nunca
   * passa do nº real de instâncias em bag — contagem fantasma de cópia
   * atrasada morre aqui em vez de virar item na hidratação. */
  reconcileInstancedBagCounts(shared.bag, shared.itemInstances, equippedSlugs);
  forgeResourcesDelta(shared, p, true);
  if (p.prey && (Array.isArray(p.prey.slots) || Number(p.prey.wildcards) > 0)) {
    shared.prey = p.prey;
    shared.prey.at = Date.now();
  }
  mergeSharedCharms(p, shared);
  extractSharedStamina(p, shared);
  mergeSharedExercisePool(p, shared);
  return normalizeSharedInventory(shared);
}

module.exports = {
  SHARED_CONTAINERS,
  SHARED_STAMINA_FULL,
  regenSharedStamina,
  seedSharedStamina,
  applySharedStamina,
  extractSharedStamina,
  accountCapForLevel,
  ACCOUNT_CAP_BASE,
  ACCOUNT_CAP_PER_LEVEL,
  emptySharedInventory,
  isSharedInventory,
  normalizeSharedInventory,
  mergeCharContainers,
  mergeCharForgeResources,
  applySharedToPlayer,
  extractSharedFromPlayer,
  seedSharedCharms,
  seedSharedExercisePool,
  applySharedExercisePool,
  mergeSharedExercisePool,
  exerciseMirrorOf,
  exercisePoolAvailable,
  EXERCISE_POOL_SKILLS,
  applySharedCharms,
  mergeSharedCharms,
  forgeResourcesDelta,
  pouchDelta,
  mergeSharedFromPlayer,
  equippedIdsAndSlugs,
  reconcileInstancedBagCounts,
  setSharedItemLookup,
  mergeMissionEntry,
  mergeMissionMaps,
  mergeFlagMap,
  applyAccountMissionsToPlayer,
  charDataOf,
};
