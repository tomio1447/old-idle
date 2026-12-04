"use strict";
/* guild-hall-shrine.js — Daily/Shiny Reward Shrine posicionada na GH.
 *
 * Clique abre o menu "Coletar Recompensa" com o status (Disponível /
 * Tempo restante até o próximo server save). Cada tipo de shrine dá
 * +1 claim EXTRA da recompensa diária por server save (por conta):
 * guild com os dois itens = bônus do dia até 3× (1× normal + 1× cada
 * shrine). O servidor valida sessão + alcance (≤2 SQM do footprint) e
 * executa o grant — cliente só exibe status/toast. */
function guildHallShrineAt(w, x, y) {
  const item = guildHallFurnitureAt(w, x, y);
  const def = item && w.definitions.find((d) => d.id === item.catalogId);
  return def && def.kind === "shrine" ? item : null;
}
function guildHallShrineRetryLabel(ms) {
  const total = Math.max(0, Math.ceil((Number(ms) || 0) / 60000));
  const hh = String(Math.floor(total / 60)).padStart(2, "0");
  const mm = String(total % 60).padStart(2, "0");
  return hh + ":" + mm;
}
async function guildHallShrineInteract(w, item, clientX, clientY) {
  if (!guildHallWorldCurrent(w) || w.preview) return;
  const def = w.definitions.find((d) => d.id === item.catalogId);
  if (!def) return;
  const data = await guildHallWorldCall(w, "shrine", { furniture_id: item.id });
  if (!guildHallWorldCurrent(w) || !data || !data.shrine) return;
  openGuildHallShrineMenu(w, item, def, data.shrine, clientX, clientY);
}
function openGuildHallShrineMenu(w, item, def, shrine, clientX, clientY) {
  if (typeof closeGuildHallItemMenu === "function") closeGuildHallItemMenu(w);
  const stage = w.canvas.parentElement, s = stage.getBoundingClientRect();
  const menu = document.createElement("div"), intent = {};
  const reward = shrine && shrine.reward || {};
  const needsWeapon = reward.type === "exercise";
  /* Coleta livre: qualquer arma de treino, qualquer vocação (mesma régua
   * do modal de recompensa). A da vocação do char pilotado vem marcada. */
  const allWeapons = typeof DAILY_REWARD_WEAPONS !== "undefined" ? DAILY_REWARD_WEAPONS : [];
  const vocWeapons = typeof dailyRewardVocWeapons === "function"
    ? dailyRewardVocWeapons({ voc: w.data && w.data.self && w.data.self.voc }) : [];
  const label = typeof dailyRewardLabel === "function" ? dailyRewardLabel(reward, "Recompensa do dia") : "Recompensa do dia";
  const statusOf = (sh) => sh && sh.available ? "Disponível"
    : "Tempo restante: " + guildHallShrineRetryLabel(sh && sh.retryInMs);
  w.shrineIntent = intent;
  menu.className = "gh-item-menu";
  menu.innerHTML = `<strong>${guildEsc(def.name)}</strong>
    <small>${guildEsc((shrine && shrine.dayName) || "")}: ${guildEsc(label)}</small>
    <small class="gh-shrine-status">${guildEsc(statusOf(shrine))}</small>
    ${needsWeapon && allWeapons.length ? `<select data-act="weapon">${allWeapons.map((id) => {
      const meta = (typeof EXERCISE_WEAPONS !== "undefined" && EXERCISE_WEAPONS[id]) || {};
      return `<option value="${id}" ${vocWeapons.includes(id) ? "selected" : ""}>${guildEsc(meta.name || id)}</option>`;
    }).join("")}</select>` : ""}
    <button type="button" data-act="claim" ${shrine && shrine.available ? "" : "disabled"}>Coletar Recompensa</button>
    <button type="button" data-act="close">Cancelar</button>`;
  menu.style.left = `${Math.max(4, Math.min(clientX - s.left, s.width - 190))}px`;
  menu.style.top = `${Math.max(4, Math.min(clientY - s.top, s.height - 170))}px`;
  stage.appendChild(menu); w.itemMenu = menu;
  menu.querySelector('[data-act="close"]').onclick = () => {
    if (typeof closeGuildHallItemMenu === "function") closeGuildHallItemMenu(w);
  };
  const claim = menu.querySelector('[data-act="claim"]'), statusEl = menu.querySelector(".gh-shrine-status");
  if (claim) claim.onclick = async () => {
    if (!guildHallWorldCurrent(w) || w.shrineIntent !== intent) return;
    const sel = menu.querySelector('[data-act="weapon"]');
    const weapon = needsWeapon ? String((sel && sel.value) || vocWeapons[0] || "") : "";
    claim.disabled = true;
    if (statusEl) statusEl.textContent = "Coletando...";
    const data = await guildHallWorldCall(w, "shrine-claim", { furniture_id: item.id, weapon });
    if (!guildHallWorldCurrent(w) || w.shrineIntent !== intent) return;
    const res = data && data.shrine;
    if (!data || !res) { claim.disabled = false; if (statusEl) statusEl.textContent = statusOf(shrine); return; }
    if (res.ok === false || res.error) {
      claim.disabled = false;
      if (statusEl) statusEl.textContent = statusOf(res.shrine) || (res.msg || "");
      if (typeof toast === "function") toast(res.msg || "Não foi possível coletar a recompensa.", "bad");
      return;
    }
    if (statusEl) statusEl.textContent = statusOf(res.shrine);
    if (typeof toast === "function") toast(res.msg || "Recompensa coletada.", "good");
    if (typeof save === "function") save();
    if (typeof closeGuildHallItemMenu === "function") closeGuildHallItemMenu(w);
  };
}

/* ── Imbuing / Gilded Imbuing Shrine ───────────────────────────────────
 * kind "imbue": clique → menu "Imbuir". O servidor confirma sessão +
 * móvel + alcance (ação "imbue"); o modal de imbuements abre com o flag
 * viaShrine — toda aplicação ganha +12h de duração (IMB_SHRINE_BONUS_MS). */
function guildHallImbueShrineAt(w, x, y) {
  const item = guildHallFurnitureAt(w, x, y);
  const def = item && w.definitions.find((d) => d.id === item.catalogId);
  return def && def.kind === "imbue" ? item : null;
}
async function guildHallImbueShrineInteract(w, item, clientX, clientY) {
  if (!guildHallWorldCurrent(w) || w.preview) return;
  const def = w.definitions.find((d) => d.id === item.catalogId);
  if (!def) return;
  const data = await guildHallWorldCall(w, "imbue", { furniture_id: item.id });
  if (!guildHallWorldCurrent(w) || !data || !data.imbue) return;
  if (typeof closeGuildHallItemMenu === "function") closeGuildHallItemMenu(w);
  const stage = w.canvas.parentElement, s = stage.getBoundingClientRect();
  const menu = document.createElement("div");
  menu.className = "gh-item-menu";
  menu.innerHTML = `<strong>${guildEsc(def.name)}</strong>
    <small>+12h de bônus em qualquer imbuement aplicado aqui</small>
    <button type="button" data-act="imbue">Imbuir</button>
    <button type="button" data-act="close">Cancelar</button>`;
  menu.style.left = `${Math.max(4, Math.min(clientX - s.left, s.width - 190))}px`;
  menu.style.top = `${Math.max(4, Math.min(clientY - s.top, s.height - 150))}px`;
  stage.appendChild(menu); w.itemMenu = menu;
  menu.querySelector('[data-act="imbue"]').onclick = () => {
    if (!guildHallWorldCurrent(w)) return;
    if (typeof closeGuildHallItemMenu === "function") closeGuildHallItemMenu(w);
    if (typeof openImbueModal !== "function") return;
    /* Enquanto o modal está aberto, teclas de movimento não andam e Esc
     * fecha — mesmo guard do modal de treino do dummy. */
    w.trainingModalClose = () => { w.trainingModalClose = null; closeImbueModal(); };
    openImbueModal(true);
  };
  menu.querySelector('[data-act="close"]').onclick = () => {
    if (typeof closeGuildHallItemMenu === "function") closeGuildHallItemMenu(w);
  };
}
