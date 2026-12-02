"use strict";

function guildHallOwnedDummyBonus(w) {
  const definitions = Array.isArray(w.definitions) ? w.definitions : [];
  const furniture = w.data && w.data.hall && Array.isArray(w.data.hall.furniture) ? w.data.hall.furniture : [];
  const ids = new Set(definitions.filter((d) => d.kind === "dummy").map((d) => d.id));
  return furniture.filter((item) => ids.has(item.catalogId)).length * Math.max(0, Number(w.dummyBonus) || 0);
}
function guildHallDummyAt(w, x, y) {
  return w.data.hall.furniture.find((item) => {
    const def = w.definitions.find((d) => d.id === item.catalogId);
    if (item.status !== "placed" || !def || def.kind !== "dummy") return false;
    const rotated = item.rotation === 90 || item.rotation === 270;
    return x >= item.x && y >= item.y && x < item.x + (rotated ? def.height : def.width) && y < item.y + (rotated ? def.width : def.height);
  });
}
async function stopGuildHallDummyTraining(w, notify = true) {
  const tr = w.propertyTraining;
  w.propertyTraining = null;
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
      members: ids.map((id) => ({ id, p: players.get(id) })), confirmedAt: Date.now(), starting: true, startScope };
    w.propertyTraining = tr;
    const button = w.root.querySelector("[data-gh-stop-training]"); if (button) button.hidden = false;
    await guildHallDummyCheckpoint(w, tr);
    if (!startScope()) { if (w.propertyTraining === tr) await stopGuildHallDummyTraining(w); return false; }
    tr.starting = false;
    return guildHallWorldCurrent(w) && w.propertyTraining === tr;
  } finally { w.startingTraining = false; }
}
function guildHallDummyInteract(w, item) {
  if (!guildHallWorldCurrent(w) || w.preview) return;
  if (w.dummyMenu) w.dummyMenu.remove();
  if (w.trainingModalClose) w.trainingModalClose();
  const def = w.definitions.find((d) => d.id === item.catalogId), menu = document.createElement("div"), intent = {};
  const roster = w.data.roster || [{ characterId: w.characterId, name: G.p.name }];
  w.dummyIntent = intent;
  menu.className = "gh-dummy-menu"; menu.setAttribute("role", "group");
  menu.innerHTML = `<strong>${guildEsc(def.name)}</strong><small>+${Math.round((Number(w.dummyBonus) || 0) * 100)} pp por dummy adquirido · atual ${Math.round(guildHallOwnedDummyBonus(w) * 100)} pp · usuários ilimitados</small>
    <label class="gh-search">Configurar personagem<select data-gh-train-config>${roster.map((p) => `<option value="${p.characterId}">${guildEsc(p.name)}</option>`).join("")}</select></label>
    <div class="gh-train-roster">${roster.map((p) => `<label><input type="checkbox" data-gh-train-id value="${p.characterId}" checked>${guildEsc(p.name)}</label>`).join("")}</div>
    <small>Os marcados treinam juntos, cada um com sua modalidade e suas cargas. O modal altera o personagem selecionado.</small>
    <button type="button" data-gh-attack>Atacar / Treinar</button><button type="button" data-gh-cancel-attack>Cancelar</button>`;
  w.root.appendChild(menu); w.dummyMenu = menu;
  menu.querySelector("[data-gh-cancel-attack]").onclick = () => { menu.remove(); if (w.dummyIntent === intent) w.dummyIntent = null; if (w.dummyMenu === menu) w.dummyMenu = null; };
  menu.querySelector("[data-gh-attack]").onclick = async () => {
    if (!guildHallWorldCurrent(w) || w.dummyIntent !== intent) return;
    const ids = [...menu.querySelectorAll("[data-gh-train-id]:checked")].map((input) => Number(input.value));
    const configureId = Number(menu.querySelector("[data-gh-train-config]").value);
    if (!ids.includes(configureId)) { toast("Marque o personagem que deseja configurar e treinar."); return; }
    menu.remove(); w.dummyMenu = null; await stopGuildHallDummyTraining(w);
    if (!guildHallWorldCurrent(w) || w.dummyIntent !== intent) return;
    const modal = $("#modal"), previousZ = modal.style.zIndex, ticket = {};
    let modalApply = null;
    const cleanup = () => {
      if (w.trainingModalTicket !== ticket) return;
      modal.style.zIndex = previousZ; w.trainingModalTicket = null; w.trainingModalClose = null;
      if (w.dummyIntent === intent) w.dummyIntent = null;
    };
    const current = () => guildHallWorldCurrent(w) && w.dummyIntent === intent && w.trainingModalTicket === ticket && $("#training-apply") === modalApply && modal.classList.contains("show");
    w.trainingModalTicket = ticket;
    w.trainingModalClose = () => { if ($("#training-apply") === modalApply) modal.classList.remove("show"); cleanup(); };
    openTrainingModal(configureId, { propertyDummy: true, characterCount: ids.length,
      dummyBonus: guildHallOwnedDummyBonus(w), dummyBonusEach: Math.max(0, Number(w.dummyBonus) || 0),
      isCurrent: current, onApply: () => startGuildHallDummyTraining(w, item, current, ids), onClose: cleanup });
    modalApply = $("#training-apply");
    modal.style.zIndex = "10002";
  };
}
