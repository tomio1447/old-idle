"use strict";

const GUILD_HALL_UI = { bound: false, pending: false, guildId: null, sequence: 0 };
const GUILD_HALL_MODEL_THUMB = {
  "guild-hall-small": "/imagens/gh-small.png",
  "guild-hall-medium": "/imagens/house-medium.png",
  "guild-hall-large": "/imagens/gh-big.png"
};

function guildHallIdentity() {
  return typeof guildOnlineMode === "function" && guildOnlineMode() && typeof G !== "undefined" && G.p
    ? `${sessionToken()}:${sessionCharId()}` : "";
}
async function refreshGuildHallButton() {
  const btn = document.getElementById("btn-guild-hall");
  if (!btn) return;
  const identity = guildHallIdentity();
  if (!identity) { btn.hidden = true; GUILD_HALL_UI.guildId = null; return; }
  if (GUILD_HALL_UI.pending) return;
  GUILD_HALL_UI.pending = true;
  try {
    const r = await guildApi("GET", `/api/guild/hall?char_id=${encodeURIComponent(sessionCharId())}`);
    if (identity !== guildHallIdentity()) return;
    const data = r && r.data;
    btn.hidden = !(data && data.ok && data.hall);
    GUILD_HALL_UI.guildId = !btn.hidden ? data.guildId : null;
  } catch (error) {
    btn.hidden = true; GUILD_HALL_UI.guildId = null;
  } finally { GUILD_HALL_UI.pending = false; }
}
function bindGuildHallButton() {
  const btn = document.getElementById("btn-guild-hall");
  if (!btn || GUILD_HALL_UI.bound) return;
  GUILD_HALL_UI.bound = true;
  btn.addEventListener("click", () => {
    if (!GUILD_HALL_UI.guildId) return;
    GUILD_UI.guildId = GUILD_HALL_UI.guildId;
    GUILD_UI.tab = "hall";
    openGuildModal("detail");
  });
  for (const event of ["tibia-idle-session-invalid", "tibia-idle-server-offline"]) window.addEventListener(event, () => {
    btn.hidden = true; GUILD_HALL_UI.guildId = null;
  });
  window.addEventListener("tibia-idle-server-online", refreshGuildHallButton);
  setInterval(() => { if (!document.hidden) refreshGuildHallButton(); }, 60000);
  refreshGuildHallButton();
}
async function renderGuildHallPanel(host, guildId) {
  const sequence = ++GUILD_HALL_UI.sequence, identity = guildHallIdentity();
  host.innerHTML = '<div class="gh-status" role="status">Carregando Guild Hall...</div>';
  try {
    const r = await guildApi("GET", `/api/guild/hall?char_id=${encodeURIComponent(sessionCharId())}`);
    if (sequence !== GUILD_HALL_UI.sequence || identity !== guildHallIdentity() || !host.isConnected) return;
    const data = r && r.data;
    if (!data || !data.ok || Number(data.guildId) !== Number(guildId)) {
      host.innerHTML = `<div class="gh-status" role="alert">${guildEsc(data && data.msg || "Não foi possível carregar a Guild Hall.")}</div>`;
      return;
    }
    const cost = data.acquisitionCoins;
    const ready = data.available && data.canManage && !data.hall && data.coins >= cost;
    const hallTemplate = data.hall && (data.templates || []).find((t) => t.id === data.hall.templateId);
    host.innerHTML = `<section class="gh-panel">
      <header class="gh-heading"><div><span class="gh-eyebrow">PROPRIEDADE DA GUILD</span>
        <h3>${guildEsc(data.guildName)}</h3></div><span class="gh-badge">${data.hall ? "Adquirida" : "Em preparação"}</span></header>
      <div class="gh-overview"><div class="gh-property-preview"><span>GUILD HALL</span>
        ${data.hall && GUILD_HALL_MODEL_THUMB[data.hall.templateId] ? `<img class="gh-property-thumb" src="${GUILD_HALL_MODEL_THUMB[data.hall.templateId]}" alt="${guildEsc(hallTemplate && hallTemplate.name || data.hall.templateId)}">` : ""}
        <strong>${data.hall ? guildEsc(hallTemplate && hallTemplate.name || data.hall.templateId) : "Sua sede, sua história"}</strong>
        <small>Três modelos publicados. Confira a prévia sem comprar ou alterar a propriedade.</small></div>
        <div class="gh-summary"><div><span>Guild Bank</span><b>${fmtFull(data.coins)} TC</b></div>
          <div><span>Aquisição única</span><b>${fmtFull(cost)} TC</b></div>
          <div><span>Guild Points</span><b>${fmtFull(data.points)}</b></div>
          <p>Uma instância privada para a guild. Líderes e vices administram compras e decoração.</p>
          ${!data.hall ? `<button type="button" class="primary full" data-gh-acquire ${ready ? "" : "disabled"}>Adquirir por ${fmtFull(cost)} TC</button>` : `<button type="button" class="primary full" data-gh-enter ${data.available ? "" : "disabled"}>Entrar na Guild Hall</button>`}
        </div></div>
      ${!data.available ? `<div class="gh-notice" role="status">${guildEsc(data.unavailableReason)} Nenhum TC será debitado nesta etapa.</div>` : ""}
      <div class="gh-features"><article><h4><img class="gh-feature-icon" src="assets/ui/coins/tibia-coins.gif" alt="">Guild Store</h4><p>Compras em TC do Guild Bank. Cada unidade de móvel concede 1 Guild Point.</p><small>${data.furniture.length ? `${data.furniture.length} móveis no catálogo` : "Aguardando catálogo e preços aprovados."}</small></article>
        <article><h4><img class="gh-feature-icon" src="assets/furniture/ferumbras-exercise-dummy-0.png" alt="">Training Dummies</h4><p>Usuários ilimitados por dummy. Cada dummy adquirido soma +${Math.round((Number(data.dummyBonus) || 0) * 100)} pontos percentuais de eficácia.</p><small>Free 100% · Exercise 125% · Lasting 150%, mais o bônus acumulado.</small></article>
        <article><h4><img class="gh-feature-icon" src="/imagens/depot-global-idle.gif" alt="">Guild Depot</h4><p>Cofre compartilhado: todos depositam; líderes e vices sacam.</p><small>Depósito e saque protegidos por transação e confirmação.</small></article></div>
      <h4 class="gh-section-title">Modelos de expansão</h4><div class="gh-models">${data.templates.map((t) => `<article class="gh-model">${GUILD_HALL_MODEL_THUMB[t.id] ? `<img class="gh-model-thumb" src="${GUILD_HALL_MODEL_THUMB[t.id]}" alt="${guildEsc(t.name)}">` : ""}<strong>${guildEsc(t.name)}</strong>
        <span>${t.published ? "Mapa publicado" : "Aguardando mapa aprovado"}</span><small>${t.stage === 1 ? `${fmtFull(cost)} TC na aquisição` : t.price == null ? "Preço ainda não definido" : `${fmtFull(t.price)} TC`}</small>
        ${t.published ? `<button type="button" data-gh-preview="${guildEsc(t.id)}">Explorar prévia</button>` : ""}</article>`).join("")}</div>
      <div class="gh-notice">Na ampliação, móveis incompatíveis serão guardados, nunca apagados. Móveis e cofre são patrimônios separados.</div>
    </section>`;
    if (typeof host.querySelectorAll === "function") for (const button of host.querySelectorAll("[data-gh-preview]"))
      button.onclick = () => { if (typeof openGuildHallWorld === "function") openGuildHallWorld(button.dataset.ghPreview); };
    const enter = host.querySelector("[data-gh-enter]");
    if (enter && data.available) enter.onclick = () => openGuildHallWorld();
    const button = host.querySelector("[data-gh-acquire]");
    if (button && ready) button.onclick = async () => {
      if (!window.confirm(`Adquirir a Guild Hall por ${cost} TC do Guild Bank?`)) return;
      button.disabled = true;
      try {
        const requestId = crypto.randomUUID();
        const r = await guildApi("POST", "/api/guild/hall", Object.assign({ char_id: sessionCharId(), action: "acquire", request_id: requestId }, accountLeaseFields()));
        if (identity !== guildHallIdentity()) return;
        toast(r && r.data && r.data.ok ? "Guild Hall adquirida." : r && r.data && r.data.msg || "Não foi possível adquirir a Guild Hall.");
        await renderGuildHallPanel(host, guildId);
        refreshGuildHallButton();
      } catch (error) {
        if (host.isConnected) host.innerHTML = '<div class="gh-status" role="alert">Não foi possível confirmar a operação. Reabra o painel para consultar o estado antes de tentar novamente.</div>';
      }
    };
  } catch (error) {
    if (sequence === GUILD_HALL_UI.sequence && host.isConnected)
      host.innerHTML = '<div class="gh-status" role="alert">Não foi possível carregar a Guild Hall. Reabra esta aba para tentar novamente.</div>';
  }
}
