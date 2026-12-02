"use strict";

/* Bônus total do treino na instância: flat do dummy da store +
 * perDummy por dummy adquirido — espelha PropertyTraining.begin. */
function guildHallOwnedDummyBonus(w) {
  const definitions = Array.isArray(w.definitions) ? w.definitions : [];
  const furniture = w.data && w.data.hall && Array.isArray(w.data.hall.furniture) ? w.data.hall.furniture : [];
  const ids = new Set(definitions.filter((d) => d.kind === "dummy").map((d) => d.id));
  const count = furniture.filter((item) => ids.has(item.catalogId)).length;
  return count ? Math.max(0, Number(w.dummyStoreBonus) || 0) + count * Math.max(0, Number(w.dummyBonus) || 0) : 0;
}
/* Eficácia total exibida para o piloto: plano da arma + bônus do hall. */
function guildHallDummyEfficacy(w) {
  const state = (typeof G !== "undefined" && G.p && G.p.trainingExercise) || {};
  const plan = (typeof TRAINING_PLANS !== "undefined" && TRAINING_PLANS[state.activePlan]) || (typeof TRAINING_PLANS !== "undefined" && TRAINING_PLANS.free) || { bonus: 1 };
  return Math.round(plan.bonus * 100 + guildHallOwnedDummyBonus(w) * 100);
}
function guildHallDummyAt(w, x, y) {
  const item = guildHallFurnitureAt(w, x, y);
  const def = item && w.definitions.find((d) => d.id === item.catalogId);
  return def && def.kind === "dummy" ? item : null;
}
/* Move o painel TREINO (#training-box) para dentro do palco da hall enquanto
 * o treino da instância está ativo e o devolve ao container original ao
 * parar — espelha o painel exibido na training room. */
function guildHallTrainingPanel(w, show) {
  const box = typeof document !== "undefined" && document.getElementById
    && document.getElementById("training-box");
  if (!box || !w || !w.root) return;
  if (show) {
    const stage = w.root.querySelector(".gh-world-stage");
    if (!box.__ghParent) box.__ghParent = box.parentNode;
    if (stage && box.parentNode !== stage) stage.appendChild(box);
    if (typeof renderTrainingPanel === "function") renderTrainingPanel();
  } else {
    box.style.display = "none";
    if (box.__ghParent) { box.__ghParent.appendChild(box); box.__ghParent = null; }
  }
}
async function stopGuildHallDummyTraining(w, notify = true) {
  const tr = w.propertyTraining;
  w.propertyTraining = null;
  guildHallTrainingPanel(w, false);
  if (tr) { clearTimeout(tr.timer); guildHallWorldStatus(w, "Treino interrompido. Clique no dummy para treinar novamente."); }
  const button = w.root.querySelector("[data-gh-stop-training]"); if (button) button.hidden = true;
  if (notify && tr && guildHallWorldCurrent(w)) {
    try { await guildHallWorldCall(w, "stop-training", { context_id: tr.propertyContextId }); }
    catch (error) { guildHallWorldStatus(w, "Treino interrompido neste cliente. A confirmação será reconciliada pelo servidor."); }
  }
}
function guildHallDummySnapshot(w, data) {
  if (w.propertyTraining && (!data.trainingContext || data.trainingContext.id !== w.propertyTraining.propertyContextId)) {
    stopGuildHallDummyTraining(w, false);
    guildHallWorldStatus(w, "Treino encerrado: o contexto do dummy mudou.");
  }
}
function guildHallDummyEvent(w, delta) {
  if (delta.action === "training-stop") {
    for (const id of delta.characterIds || [delta.characterId]) { const actor = w.actors.get(id); if (actor) actor.training = false; }
    if (delta.characterId === w.characterId) {
      stopGuildHallDummyTraining(w, false);
      guildHallWorldStatus(w, "Treino encerrado pelo servidor.");
    }
  }
  if (delta.action === "leave" && delta.characterId === w.characterId) closeGuildHallWorld();
}
async function guildHallDummyCheckpoint(w, tr) {
  const current = () => guildHallWorldCurrent(w) && w.propertyTraining === tr && (!tr.starting || tr.startScope());
  if (!current() || tr.pending) return false;
  tr.pending = true;
  let confirmed = false;
  try { confirmed = await accountTrainingCheckpoint(tr, false, current); }
  catch (error) {}
  finally { tr.pending = false; }
  if (!current()) return false;
  if (confirmed) {
    tr.confirmedAt = Date.now();
    if (typeof renderTrainingPanel === "function") renderTrainingPanel();
    const state = G.p.trainingExercise || {}, plan = TRAINING_PLANS[state.activePlan] || TRAINING_PLANS.free;
    guildHallWorldStatus(w, `Treinando no dummy · ${Math.round(plan.bonus * 100 + guildHallOwnedDummyBonus(w) * 100)}% eficácia · progresso e cargas confirmados no servidor.`);
  } else {
    guildHallWorldStatus(w, "Aguardando confirmação do treino. Nenhum progresso é concedido localmente.");
    if (Date.now() - tr.confirmedAt > 12000) { await stopGuildHallDummyTraining(w); return false; }
  }
  if (current()) tr.timer = setTimeout(() => guildHallDummyCheckpoint(w, tr), confirmed ? 5000 : 2000);
  return confirmed;
}
async function startGuildHallDummyTraining(w, item, startScope = () => true, characterIds = [w.characterId]) {
  if (!guildHallWorldCurrent(w) || !startScope() || w.preview || w.startingTraining) return false;
  w.startingTraining = true;
  try {
    const data = await guildHallWorldCall(w, "train", { furniture_id: item.id, char_ids: characterIds });
    if (!guildHallWorldCurrent(w) || !data || !data.trainingContext) return false;
    if (!startScope()) { await guildHallWorldCall(w, "stop-training", { context_id: data.trainingContext.id }); return false; }
    await stopGuildHallDummyTraining(w, false);
    const players = new Map([[Number(G.p.id), G.p]]);
    for (const p of typeof trainingAccountCharacters === "function" ? trainingAccountCharacters() : []) if (!players.has(Number(p.id))) players.set(Number(p.id), p);
    const ids = data.trainingContext.characterIds || characterIds;
    if (ids.some((id) => !players.has(id))) {
      await guildHallWorldCall(w, "stop-training", { context_id: data.trainingContext.id });
      guildHallWorldStatus(w, "Atualize a sessão para carregar os personagens da conta."); return false;
    }
    w.ownedPlayers = players;
    const tr = { checkpointSession: crypto.randomUUID(), propertyContextId: data.trainingContext.id,
      furnitureId: item.id,
      members: ids.map((id) => ({ id, p: players.get(id) })), confirmedAt: Date.now(), starting: true, startScope };
    w.propertyTraining = tr;
    const button = w.root.querySelector("[data-gh-stop-training]"); if (button) button.hidden = false;
    guildHallTrainingPanel(w, true);
    await guildHallDummyCheckpoint(w, tr);
    if (!startScope()) { if (w.propertyTraining === tr) await stopGuildHallDummyTraining(w); return false; }
    tr.starting = false;
    return guildHallWorldCurrent(w) && w.propertyTraining === tr;
  } finally { w.startingTraining = false; }
}
/* Espelha sightline do servidor (property_training): Bresenham até a
 * célula do dummy; qualquer célula não-caminhável no trajeto bloqueia —
 * inclusive a diagonal espremida entre duas paredes. */
function guildHallSightline(walk, free, from, to) {
  let x = from.x, y = from.y;
  const dx = Math.abs(to.x - x), dy = Math.abs(to.y - y), sx = x < to.x ? 1 : -1, sy = y < to.y ? 1 : -1;
  let err = dx - dy;
  const blocked = (px, py) => { const k = `${px},${py}`; return !free.has(k) && !walk.has(k); };
  while (x !== to.x || y !== to.y) {
    const e2 = 2 * err, ox = x, oy = y;
    if (e2 > -dy) { err -= dy; x += sx; }
    if (e2 < dx) { err += dx; y += sy; }
    if (x !== ox && y !== oy && blocked(ox + sx, oy) && blocked(ox, oy + sy)) return false;
    if (blocked(x, y)) return false;
  }
  return true;
}
/* Treino vale a até 7 SQM (Chebyshev) com linha de visão — mesma regra
 * do servidor. Cache do set de walkable por objeto de template. */
const GUILD_HALL_TRAIN_RANGE = 7;
function guildHallDummyWalk(w) {
  const t = w.data && w.data.template;
  if (!t || !Array.isArray(t.walkable)) return null;
  if (w.__walkTpl !== t) { w.__walk = new Set(t.walkable.map((p) => `${p.x},${p.y}`)); w.__walkTpl = t; }
  return w.__walk;
}
function guildHallDummyRange(w, pos, item, def) {
  const rot = item.rotation === 90 || item.rotation === 270;
  const fw = rot ? def.height : def.width, fh = rot ? def.width : def.height;
  const cells = [], free = new Set();
  for (let y = item.y; y < item.y + fh; y++) for (let x = item.x; x < item.x + fw; x++) { cells.push({ x, y }); free.add(`${x},${y}`); }
  const walk = guildHallDummyWalk(w);
  return cells.some((c) => Math.max(Math.abs(c.x - pos.x), Math.abs(c.y - pos.y)) <= GUILD_HALL_TRAIN_RANGE &&
    (!walk || guildHallSightline(walk, free, pos, c)));
}
/* Devolve: true se já dá para treinar daqui; o alvo com w.path preenchida
 * se há caminho até a célula mais próxima com alcance+visão; null se
 * inalcançável (sem caminho livre até qualquer ponto de treino). */
function guildHallDummyReach(w, item, def) {
  const self = w.data.self;
  if (guildHallDummyRange(w, self, item, def)) return true;
  const path = guildHallPath(w.data.template, w.data.hall, w.definitions, self,
    (p) => guildHallDummyRange(w, p, item, def));
  if (!path.length) return null;
  w.path = path;
  return path[path.length - 1];
}
function guildHallDummyInteract(w, item) {
  if (!guildHallWorldCurrent(w) || w.preview) return;
  if (w.dummyMenu) w.dummyMenu.remove();
  if (w.trainingModalClose) w.trainingModalClose();
  const def = w.definitions.find((d) => d.id === item.catalogId), menu = document.createElement("div"), intent = {};
  const roster = w.data.roster || [{ characterId: w.characterId, name: G.p.name }];
  w.dummyIntent = intent;
  menu.className = "gh-dummy-menu"; menu.setAttribute("role", "group");
  menu.innerHTML = `<strong>${guildEsc(def.name)}</strong>
    <div class="gh-train-roster">${roster.map((p) => `<label><input type="checkbox" data-gh-train-id value="${p.characterId}" checked>${guildEsc(p.name)}</label>`).join("")}</div>
    <small>Os marcados treinam juntos, cada um com a modalidade e as cargas já configuradas na training room.</small>
    <button type="button" data-gh-attack>Iniciar Treino (${guildHallDummyEfficacy(w)}% eficácia)</button><button type="button" data-gh-cancel-attack>Cancelar</button>`;
  w.root.appendChild(menu); w.dummyMenu = menu;
  menu.querySelector("[data-gh-cancel-attack]").onclick = () => { menu.remove(); if (w.dummyIntent === intent) w.dummyIntent = null; if (w.dummyMenu === menu) w.dummyMenu = null; };
  /* Inicia direto: cada marcado treina com a skill/modalidade que já tem
   * configurada — o modal de configuração fica só na training room. */
  menu.querySelector("[data-gh-attack]").onclick = async () => {
    if (!guildHallWorldCurrent(w) || w.dummyIntent !== intent) return;
    const ids = [...menu.querySelectorAll("[data-gh-train-id]:checked")].map((input) => Number(input.value));
    if (!ids.length) { toast("Marque ao menos um personagem para treinar."); return; }
    menu.remove(); w.dummyMenu = null; w.dummyIntent = null;
    /* Fora de alcance/visão o servidor rejeita (DUMMY_UNAVAILABLE):
     * caminha até a célula mais próxima com visão livre do dummy. */
    const reach = guildHallDummyReach(w, item, def);
    if (reach === true) { await startGuildHallDummyTraining(w, item, () => guildHallWorldCurrent(w), ids); return; }
    if (!reach) { guildHallWorldStatus(w, "Sem linha de visão do dummy (máx. 7 SQM, sem paredes)."); return; }
    w.pendingTrain = { furnitureId: item.id, ids };
    guildHallWorldWalk(w);
    guildHallWorldStatus(w, "Caminhando até uma posição com visão do dummy...");
  };
}
