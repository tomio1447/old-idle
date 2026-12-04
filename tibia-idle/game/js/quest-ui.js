/*
 * quest-ui.js — modal de quests, lobby e escolha de reward.
 *
 * Segue o padrão da forja / world boss. Modais usam #modal + #modal-body
 * com shell classes para estilo.
 */
"use strict";

let QUEST_MODAL_BUSY = false;
let QUEST_LOBBY_POLL = null;
let QUEST_ACTIVE_LOBBY = null; // { lobbyId, questId }

/* ---- helpers ---- */

function questApiUrl() {
  if (typeof accountApiUrl === "function") return accountApiUrl();
  if (window.GLOBAL_IDLE_SERVER_CONFIG && window.GLOBAL_IDLE_SERVER_CONFIG.apiUrl)
    return window.GLOBAL_IDLE_SERVER_CONFIG.apiUrl;
  return window.location.origin;
}

async function questFetch(method, path, body) {
  const headers = { "Content-Type": "application/json" };
  const token = typeof sessionToken === "function" ? sessionToken() : "";
  if (token) headers.Authorization = "Bearer " + token;
  const opts = { method, headers, cache: "no-store" };
  if (body) opts.body = JSON.stringify(Object.assign({ token }, body));
  const r = await fetch(questApiUrl() + path, opts);
  let data = null;
  try { data = await r.json(); } catch (e) { data = {}; }
  return { status: r.status, data: data || {} };
}

function questToast(msg, type) {
  if (typeof toast === "function") toast(msg, type || "bad");
  else console.warn("[quest-ui]", msg);
}

function questSetBusy(busy) {
  QUEST_MODAL_BUSY = !!busy;
  $$("#modal-body .quest-action").forEach((btn) => { btn.disabled = !!busy; });
}

function questStopPoll() {
  if (QUEST_LOBBY_POLL) clearInterval(QUEST_LOBBY_POLL);
  QUEST_LOBBY_POLL = null;
}

function questActiveChar() {
  const active = window.G && window.G.p;
  return active && active.id ? Number(active.id) : null;
}

function questPrepareModal(shell) {
  const modal = $("#modal"), body = $("#modal-body");
  if (!modal || !body) return null;
  // Remove QUALQUER shell residual (*-shell / gi-picker) — listas manuais já
  // deixaram ammo-modal-shell vazar e inflar este modal com padding/width dela.
  for (const cls of [...body.classList]) {
    if (/(?:-shell|gi-picker)$/.test(cls)) body.classList.remove(cls);
  }
  body.classList.add(shell);
  modal.classList.add("show");
  return { modal, body };
}

function questVocShort(voc) {
  const v = String(voc || "").toLowerCase();
  if (v.includes("knight")) return "EK";
  if (v.includes("paladin")) return "RP";
  if (v.includes("sorcerer")) return "MS";
  if (v.includes("druid")) return "ED";
  if (v.includes("monk")) return "EM";
  return "?";
}

/* ---- reward images ---- */

function questRewardImg(slug, size) {
  if (typeof itemImg === "function") return itemImg(slug, size || 36);
  return "";
}

function questBossImg(slug, size) {
  const portrait = typeof bossMobImg === "function" ? bossMobImg : (typeof mobImg === "function" ? mobImg : null);
  return portrait ? portrait(slug, size || 48) : "";
}

function questOutfitImgSrc(base, sexo) {
  const s = sexo || ((window.G && window.G.p && window.G.p.sex === "female") ? "f" : "m");
  return "assets/appearance/outfit/" + base + "-" + s + ".base.png";
}

/* Outfit spritesheets: N cols x 4 rows. Row 2 = south. Col 1 = idle pose.
 * Renderiza via background-image + background-position para clipar 1 frame.
 * addons (bitflags 0-3) empilha as camadas -a1/-a2 POR CIMA da base — mesma
 * regra do AppearanceRenderer (addon 3 = base + a1 + a2). CSS lista o fundo
 * do topo primeiro, entao a2 vem antes de a1 e da base. */
function questOutfitFrameHtml(base, sexo, size, addons) {
  const sz = size || 48;
  // Appearance data: cw/ch = frame size. Sheet = N cols x 4 rows
  // (col 1 = idle, row 2 = south). N varia por outfit (3 legado, 9 novas).
  const meta = (typeof APP_OUTFIT !== "undefined" && APP_OUTFIT[base + "-" + sexo]) || {};
  const cols = Number(meta.cols) || 3;
  const bgW = sz * cols;
  const bgH = sz * 4;
  const pos = `${-1 * sz}px ${-2 * sz}px`;
  const dir = "assets/appearance/outfit/";
  const bits = Math.max(0, Math.min(3, Number(addons) || 0));
  const layers = [];
  if (bits & 2) layers.push(`url('${dir}${base}-${sexo}-a2.base.png')`);
  if (bits & 1) layers.push(`url('${dir}${base}-${sexo}-a1.base.png')`);
  layers.push(`url('${questOutfitImgSrc(base, sexo)}')`);
  const n = layers.length;
  return `<div class="quest-outfit-frame" style="width:${sz}px;height:${sz}px;` +
    `background-image:${layers.join(",")};` +
    `background-position:${Array(n).fill(pos).join(",")};` +
    `background-size:${Array(n).fill(bgW + "px " + bgH + "px").join(",")};` +
    `background-repeat:${Array(n).fill("no-repeat").join(",")};` +
    `image-rendering:pixelated" title="${base}-${sexo}"></div>`;
}

function questOutfitPreviewHtml(outfitReward, size) {
  if (!outfitReward || !outfitReward.base) return "";
  const sz = size || 48;
  const addons = Math.max(0, Math.min(3, Number(outfitReward.addons) || 0));
  const name = (outfitReward.base || "").replace(/-/g, " ");
  const capName = name.charAt(0).toUpperCase() + name.slice(1);
  const addonsLabel = addons === 3 ? "addon 1 + 2" : addons === 2 ? "addon 2" : addons === 1 ? "addon 1" : "";
  return `<div class="quest-outfit-preview">
    ${questOutfitFrameHtml(outfitReward.base, "m", sz, addons)}
    ${questOutfitFrameHtml(outfitReward.base, "f", sz, addons)}
    <div class="quest-outfit-info"><b>${capName} Outfit</b>${addonsLabel ? `<span class="tiny dim">${addonsLabel}</span>` : ""}</div>
  </div>`;
}

/* ---- Quest card (lista principal) ---- */

/* true quando a quest tem uma recompensa pronta a coletar (missão
 * concluída + reward ainda não resgatado). Cada quest registra
 * q.rewardReady(p) no seu QUEST_DEFS; quests sem predicado não
 * acendem o "!". */
function questHasPendingReward(p, q) {
  if (!p || !q) return false;
  if (typeof q.rewardReady === "function") {
    try { return !!q.rewardReady(p); } catch (e) { return false; }
  }
  /* Primal Ordeal: montaria Noxious Ripptor resgatável no Hazard 6. */
  if (q.id === "primal-ordeal") {
    const h = typeof gnompronaHazardUnlock === "function" ? gnompronaHazardUnlock(p) : 0;
    const mid = (q.mountRewards || [])[0];
    return h >= 6 && !!mid && !(typeof ownsMount === "function" && ownsMount(p, mid));
  }
  return false;
}

function questCard(q) {
  const rewardsHtml = (q.rewards || []).map((slug) =>
    `<div class="quest-reward-thumb" title="${slug.replace(/-/g, ' ')}">${questRewardImg(slug, 28)}</div>`
  ).join("");
  const pending = questHasPendingReward(window.G && window.G.p, q);
  return `<div class="hunt-card hunt-modal-card hunt-canary-card quest-modal-card${pending ? " quest-pending" : ""}" data-quest="${q.id}">
    <button type="button" class="mobs quest-open" data-quest="${q.id}" title="Ver ${q.name}" aria-label="Ver ${q.name}">
      ${(q.bossSprite || q.boss) ? questBossImg(q.bossSprite || q.boss, 48) : questRewardImg(q.icon, 48)}
      ${pending ? `<span class="quest-pending-badge" title="Recompensa a coletar">!</span>` : ""}
    </button>
    <span class="info"><span class="nm">${q.name}</span><span class="meta">Level ${q.level}+</span>
      <span class="tiny dim">${q.questType === "boss" ? "Progresso dos bosses e recompensas" : q.playable === false ? "Em breve" : q.questType === "world" ? "Mundo compartilhado · até " + q.maxPlayers + " chars" : "Lobby: até " + q.maxPlayers + " jogadores"}</span></span>
    <span class="quest-card-rewards">${rewardsHtml}</span>
  </div>`;
}

/* Badge "!" no botão QUESTS da topbar enquanto houver recompensa
 * pendente em qualquer quest. Chamado pelo renderAll. */
function renderQuestsButton(p) {
  const btn = typeof document !== "undefined" && document.getElementById("btn-quests");
  if (!btn) return;
  const quests = typeof QUEST_DEFS !== "undefined" ? QUEST_DEFS : {};
  const names = Object.values(quests)
    .filter((q) => questHasPendingReward(p, q))
    .sort((a, b) => (a.level || 0) - (b.level || 0))
    .map((q) => q.name);
  const any = names.length > 0;
  let badge = btn.querySelector(".quests-btn-badge");
  if (!badge) {
    badge = document.createElement("span");
    badge.className = "quests-btn-badge";
    badge.setAttribute("aria-hidden", "true");
    btn.appendChild(badge);
  }
  badge.textContent = "!";
  badge.style.visibility = any ? "visible" : "hidden";
  btn.title = any
    ? "Abrir catálogo de Quests — recompensa a coletar: " + names.join(", ")
    : "Abrir catálogo de Quests";
}

/* ---- Quest list modal ---- */

function openQuestsModal() {
  if (!G.p) return;
  questStopPoll();
  const ui = questPrepareModal("quests-modal-shell");
  if (!ui) return;
  const quests = typeof QUEST_DEFS !== "undefined" ? QUEST_DEFS : {};
  /* Boss quests (incl. as worldQuest — Book World, Bloody Tusks e
   * Make Believe são quests de boss) vão para BOSSES QUESTS. */
  /* Ordem sempre crescente por nível dentro de cada aba — a posição da
   * entry no questdata.js deixa de ditar a ordem do catálogo. */
  const pend = (pred) => Object.values(quests).filter(pred)
    .sort((a, b) => (a.level || 0) - (b.level || 0) ||
      String(a.name || "").localeCompare(String(b.name || "")));
  const pendingNames = (qs) => qs
    .filter((q) => questHasPendingReward(G.p, q)).map((q) => q.name);
  const worldQs = pend((q) => q.questType !== "party" && q.questType !== "boss");
  const partyQs = pend((q) => q.questType === "party");
  const bossQs = pend((q) => q.questType === "boss");
  const worldCards = worldQs.map(questCard).join("");
  const partyCards = partyQs.map(questCard).join("");
  const bossCards = bossQs.map(questCard).join("");
  /* Abas de categoria — mesmo accordion do modal HUNTS/BOSSES: todas
   * minimizadas, clicar abre uma e fecha as demais. Quando a aba tem
   * quest com recompensa a coletar, o "!" + nome vão no título —
   * senão a pendência fica invisível dentro da aba fechada. */
  const section = (title, cards, qs) => cards
    ? `<section class="hunt-modal-section accordion-section">
         <div class="hunt-cat-title accordion-head" role="button" tabindex="0" aria-expanded="false">${title}${(() => {
           const names = pendingNames(qs);
           return names.length
             ? ` <span class="quest-pending-badge quest-cat-badge" title="${names.join(", ")} — recompensa a coletar">!</span><span class="tiny quest-pending-names">${names.join(", ")}</span>`
             : "";
         })()}</div>
         <div class="hunts-group collapsed">${cards}</div>
       </section>`
    : "";
  ui.body.innerHTML = `<div class="panel-title quest-modal-title">
    <img src="assets/item/small-treasure-chest.png" width="20" height="20" style="vertical-align:middle;margin-right:6px" alt="">
    <span>QUESTS</span><button class="sm" id="quests-modal-close">Fechar</button></div>
    <div class="panel-body" id="quests-modal-list">
      ${section("WORLD QUESTS", worldCards, worldQs)}
      ${section("PARTY QUESTS", partyCards, partyQs)}
      ${section("BOSSES QUESTS", bossCards, bossQs)}
      ${(!worldCards && !partyCards && !bossCards) ? '<span class="dim">Nenhuma quest disponível.</span>' : ""}</div>`;
  if (typeof bindCatalogAccordion === "function")
    bindCatalogAccordion($("#quests-modal-list"), "accordion");
  $("#quests-modal-close").onclick = () => {
    ui.modal.classList.remove("show");
    ui.body.classList.remove("quests-modal-shell");
  };
  $$("#quests-modal-list .quest-open").forEach((btn) => {
    btn.onclick = (e) => {
      e.preventDefault(); e.stopPropagation();
      openQuestDetail(btn.dataset.quest);
    };
  });
  /* The Inquisition — jogadores ativos ao vivo no card. */
  const inqCard = ui.body.querySelector('[data-quest="the-inquisition"] .tiny.dim');
  if (inqCard) questFetch("GET", "/api/inquisition/state").then((r) => {
    const n = r && r.data && Number(r.data.online);
    if (Number.isFinite(n))
      inqCard.textContent = inqCard.textContent + " · Jogadores Ativos: " + n;
  }).catch(() => {});
}

/* ---- Quest detail modal ---- */

/* Sheets de montaria: N cols x 4 linhas (direcoes), celula cw x ch.
 * Linha 2 = sul, col 0 = pose parada — mesmo recorte do renderer. */
function questMountFrameHtml(id, size) {
  const m = (typeof APP_MOUNT !== "undefined" && APP_MOUNT[id]) || {};
  const cw = m.cw || 64, ch = m.ch || 64;
  const cols = m.cols || 9, rows = m.rows || 4;
  const sz = size || 48;
  const scale = sz / Math.max(cw, ch);
  const bgW = cw * cols * scale, bgH = ch * rows * scale;
  const bgY = -2 * ch * scale;
  return `<div class="quest-outfit-frame" style="width:${sz}px;height:${sz}px;background:url('assets/appearance/mount/${id}.base.png') 0px ${bgY}px / ${bgW}px ${bgH}px no-repeat;image-rendering:pixelated" title="${id}"></div>`;
}

function questMountCardHtml(id) {
  const m = (typeof APP_MOUNT !== "undefined" && APP_MOUNT[id]) || {};
  const name = m.nome || id.replace(/-/g, " ");
  return `<div class="quest-reward-detail-card quest-mount-card" data-mount="${id}">
    ${questMountFrameHtml(id, 36)}
    <span class="quest-reward-name">${name}</span>
    <span class="quest-reward-stats tiny dim">Montaria · Hazard 6</span>
  </div>`;
}

function questRewardDetailHtml(q) {
  const mounts = (q.mountRewards || []).map(questMountCardHtml).join("");
  const fixedCount = {};
  for (const slug of q.fixedRewards || []) fixedCount[slug] = (fixedCount[slug] || 0) + 1;
  return (q.rewards || []).map((slug) => {
    const it = typeof GAMEDATA !== "undefined" && GAMEDATA.items ? GAMEDATA.items[slug] : null;
    const name = it ? it.n : slug.replace(/-/g, " ");
    let stats = "";
    if (it) {
      const parts = [];
      if (it.arm) parts.push("Arm: " + it.arm);
      if (it.def) parts.push("Def: " + it.def);
      if (it.attack) parts.push("Atk: " + it.attack);
      if (it.level) parts.push("Lvl " + it.level + "+");
      stats = parts.join(" · ");
    }
    const qty = fixedCount[slug] > 1 ? ` ×${fixedCount[slug]}` : "";
    return `<div class="quest-reward-detail-card" data-slug="${slug}">
      ${questRewardImg(slug, 28)}
      <span class="quest-reward-name">${name}${qty}</span>
      ${stats ? `<span class="quest-reward-stats tiny dim">${stats}</span>` : ""}
    </div>`;
  }).join("") + mounts;
}

function questMonsterListHtml(q) {
  const monsters = q.waveMonsters || [];
  return monsters.map((slug) => {
    const m = typeof GAMEDATA !== "undefined" && GAMEDATA.monsters ? GAMEDATA.monsters[slug] : null;
    const name = m ? m.name : slug.replace(/-/g, " ");
    return `<div class="quest-monster-thumb" title="${name}">
      ${typeof mobImg === "function" ? mobImg(slug, 28) : ""}
      <span class="tiny">${name}</span></div>`;
  }).join("");
}

function renderBossQuestDetail(q, ui) {
  const p = G.p;
  const rows = (q.objectives || []).map((slug, index) => {
    const done = typeof accountBossKilled === "function"
      ? accountBossKilled(p, slug)
      : Number(p.bosses && p.bosses[slug] && p.bosses[slug].kills) > 0;
    const monster = typeof MONSTERDATA !== "undefined" && MONSTERDATA[slug];
    const name = monster && monster.name || slug.replace(/-/g, " ");
    return `<div class="shop-row">${questBossImg(slug, 28)}<span class="info">${name}${index === q.objectives.length - 1 ? " — Final" : ""}</span><b>${done ? "1/1" : "0/1"}</b></div>`;
  }).join("");
  const hazard = q.id === "primal-ordeal" && typeof gnompronaHazardUnlock === "function"
    ? gnompronaHazardUnlock(p) : 0;
  const mountId = (q.mountRewards || [])[0];
  const mountOwned = mountId && typeof ownsMount === "function" && ownsMount(p, mountId);
  const mountClaim = mountId
    ? (mountOwned
      ? `<span class="tiny" style="color:#9ce84a">✓ Montaria resgatada — disponível em toda a conta.</span>`
      : hazard >= 6
        ? `<button class="sm primary quest-action" id="boss-quest-mount-claim">RESGATAR MONTARIA</button>`
        : `<span class="tiny dim">A montaria desbloqueia no Hazard 6 (${Math.min(6, hazard)}/6).</span>`)
    : "";
  const progress = q.id === "primal-ordeal"
    ? `<div class="shop-row">Hazard ativo: <b>${typeof gnompronaHazardActive === "function" ? gnompronaHazardActive(p) : 0}</b></div>
       <div class="shop-row">Maior hazard desbloqueado: <b>${hazard}</b></div>
       <div class="shop-row">Noxious Ripptor <b>${Math.min(6, hazard)}/6</b></div>
       <div class="shop-row">Primal Bags <b>${Math.min(12, hazard)}/12</b></div>` : rows;
  ui.body.innerHTML = `<div class="panel-title">${q.name} — Level ${q.level}+<span class="spacer"></span><button class="sm" id="boss-quest-close">Fechar</button></div>
    <div class="panel-body quest-detail-body"><div class="quest-detail-desc">${q.description}</div>
    <section class="quest-detail-panel"><div class="hunt-best-title">PROGRESSO REGISTRADO</div>${progress}</section>
    <section class="quest-detail-panel"><div class="hunt-best-title">RECOMPENSAS</div><p>${q.rewardDescription}</p>
    <div class="quest-rewards-grid">${questRewardDetailHtml(q)}</div>
    ${mountClaim ? `<div class="quest-mount-claim" style="margin-top:8px">${mountClaim}</div>` : ""}
    <div class="tiny dim">${q.id === "primal-ordeal" ? "Primal Bags são concedidas automaticamente no Hazard 12; a montaria é resgatada aqui." : q.id === "bloodrotten-quest" ? "Entregue no Reward Chest ao derrotar Bakragore — uma vez por personagem." : "O resgate dedicado desta quest ainda não está disponível."}</div></section>
    <button class="sm" id="boss-quest-back">Voltar</button></div>`;
  $("#boss-quest-close").onclick = () => { ui.modal.classList.remove("show"); ui.body.classList.remove("quest-detail-shell"); };
  $("#boss-quest-back").onclick = openQuestsModal;
  const mountBtn = $("#boss-quest-mount-claim");
  if (mountBtn && mountId) mountBtn.onclick = () => {
    if (typeof grantMissionReward !== "function") return;
    grantMissionReward(p, { accountMount: mountId });
    if (typeof addLog === "function") addLog("level", "Montaria <b>Noxious Ripptor</b> resgatada!");
    if (typeof toast === "function") toast("Montaria resgatada: Noxious Ripptor!", "level");
    openQuestDetail(q.id);
  };
}

/* Estado da quest por personagem da conta — lê os snapshots do cache
 * (accountCharacterCacheRead) e sobrepõe G.p, que é o dado mais fresco
 * do char ativo. Retorna [{id,name,voc,completed,inProgress,live}]. */
function questCharStates(q) {
  const rows = typeof accountCharacterCacheRead === "function" ? accountCharacterCacheRead() : [];
  const out = [], byId = new Map();
  for (const c of rows) {
    let snap = c.snapshot || c.data || {};
    if (typeof snap === "string") { try { snap = JSON.parse(snap); } catch (e) { snap = {}; } }
    const st = snap.quests && snap.quests[q.id] || null;
    const row = { id: String(c.id), name: c.name || snap.name || "Char " + c.id,
      voc: c.voc || snap.voc || "", completed: !!(st && st.completed),
      inProgress: !!(st && st.inProgress && !st.completed), live: false };
    out.push(row); byId.set(row.id, row);
  }
  const p = typeof G !== "undefined" && G && G.p;
  if (p && p.id != null) {
    const st = p.quests && p.quests[q.id] || null;
    const live = { id: String(p.id), name: p.name || "Char " + p.id, voc: p.voc || "",
      completed: !!(st && st.completed), inProgress: !!(st && st.inProgress && !st.completed), live: true };
    if (byId.has(live.id)) Object.assign(byId.get(live.id), live);
    else out.unshift(live);
  }
  return out;
}
function questProgressHtml(q) {
  const rows = questCharStates(q);
  if (!rows.length) return "";
  const done = rows.filter((r) => r.completed).length;
  const items = rows.map((r) => {
    const status = r.completed
      ? `<b style="color:#9ce84a">✓ Recompensa coletada</b>`
      : r.inProgress
        ? `<b style="color:#ffd24a">◐ Recompensa pendente — falta escolher</b>`
        : `<span class="dim">— Recompensa a coletar</span>`;
    return `<div class="shop-row quest-progress-row${r.completed ? " done" : ""}">
      <span class="info">${guildEsc ? guildEsc(r.name) : r.name}${r.live ? " <span class='tiny dim'>(ativo)</span>" : ""}</span>${status}</div>`;
  }).join("");
  return `<section class="quest-detail-panel quest-progress-section">
    <div class="hunt-best-title">RECOMPENSA POR PERSONAGEM — ${done}/${rows.length} coletada${done === 1 ? "" : "s"}</div>
    ${items}</section>`;
}

function openQuestDetail(questId) {
  questStopPoll();
  const q = typeof QUEST_DEFS !== "undefined" ? QUEST_DEFS[questId] : null;
  if (!q) return;
  const ui = questPrepareModal("quest-detail-shell");
  if (!ui) return;
  if (typeof q.renderDetail === "function") return q.renderDetail(q, ui);
  if (q.questType === "boss") return renderBossQuestDetail(q, ui);
  /* Fundo do modal: verde = char ativo concluiu, vermelho = não concluiu. */
  const st = G.p && G.p.quests && G.p.quests[q.id] || null;
  const done = !!(st && st.completed);
  ui.body.classList.toggle("quest-completed", done);
  ui.body.classList.toggle("quest-not-completed", !done);
  ui.body.innerHTML = `<div class="panel-title">${questBossImg(q.bossSprite || q.boss, 24)} ${q.name} — <span class="dim" style="font-weight:normal">Level ${q.level}+</span>
    <span style="flex:1"></span><button class="sm" id="quest-detail-close">✕</button></div>
    <div class="panel-body quest-detail-body">
      <div class="quest-detail-desc">${q.description || ""}</div>
      <div class="quest-detail-summary">
        <span>Status: <b style="color:${done ? "#9ce84a" : "#ff8a80"}">${done ? "✓ Concluída" : "✗ Não concluída"}</b></span>
        ${q.id === "annihilator"
          ? `<span>Party: <b style="color:#9ce84a">4 personagens da conta</b></span>
             <span>Conclusão: <b>1x por personagem · máx. 4 recompensas por conta</b></span>
             <span>Encontro: <b>6 Demons + alavanca</b></span>`
          : `<span>Lobby: <b style="color:#9ce84a">1–${q.maxPlayers} jogadores</b></span>
             <span>Conclusão: <b>1x por personagem</b></span>
             <span>Waves: <b>${Array.isArray(q.waves) ? q.waves.length + " fixas" : q.baseWaves + "+ (dinâmico)"}</b></span>`}
      </div>
      ${questProgressHtml(q)}
      <div class="quest-detail-row">
        <section class="quest-detail-panel quest-boss-col">
          <div class="hunt-best-title">${q.boss ? "BOSS" : "RECOMPENSA"}</div>
          <div class="quest-boss-preview">
            ${q.boss ? questBossImg(q.bossSprite || q.boss, 36) : questRewardImg(q.icon, 36)}
            <span>${q.boss ? String(q.boss).replace(/-/g, " ") : (q.rewardDescription || "")}</span>
          </div>
        </section>
        <section class="quest-detail-panel quest-monsters-col">
          <div class="hunt-best-title">WAVES</div>
          <div class="quest-monsters-list">${questMonsterListHtml(q)}</div>
        </section>
      </div>
      <section class="quest-detail-panel quest-rewards-section">
        <div class="hunt-best-title">${q.fixedRewards ? "REWARDS (todos os itens → Reward Chest)" : "REWARDS (escolha 1 item)"}</div>
        <div class="quest-rewards-grid">${questRewardDetailHtml(q)}</div>
      </section>
      ${q.outfitReward ? `<section class="quest-detail-panel quest-outfit-section">
        <div class="hunt-best-title">OUTFIT (desbloqueada automaticamente)</div>
        ${questOutfitPreviewHtml(q.outfitReward, 28)}
      </section>` : ""}
      <div class="quest-detail-actions">
        <button type="button" class="sm" id="quest-detail-back">← Voltar</button>
        ${q.playable === false
          ? `<span class="tiny dim" style="margin-left:auto">EM BREVE — mecânica dedicada em implementação</span>`
          : q.questType === "party"
            ? `<button type="button" class="danger sm quest-action" id="quest-detail-start">INICIAR — ${q.maxPlayers} personagens</button>`
            : `<button type="button" class="sm primary quest-action" id="quest-detail-auto">AUTO JOIN</button>
               <button type="button" class="danger sm quest-action" id="quest-detail-create">CREATE LOBBY</button>`}
      </div>
    </div>`;
  // Bind item tooltips
  if (typeof bindFullItemTooltip === "function") {
    $$("#modal-body .quest-reward-detail-card").forEach((card) => {
      bindFullItemTooltip(card, card.dataset.slug);
    });
  }
  $("#quest-detail-close").onclick = () => {
    ui.modal.classList.remove("show");
    ui.body.classList.remove("quest-detail-shell");
  };
  $("#quest-detail-back").onclick = openQuestsModal;
  const autoBtn = $("#quest-detail-auto"), createBtn = $("#quest-detail-create"),
    startBtn = $("#quest-detail-start");
  if (autoBtn) autoBtn.onclick = () => questAutoJoin(questId);
  if (createBtn) createBtn.onclick = () => questCreateLobby(questId);
  if (startBtn) startBtn.onclick = () => questStartParty(questId);
}

/* ---- Character picker (reuse megaLobbyConfirmCharModal) ---- */

async function questPickCharacter(questId, action) {
  const q = typeof QUEST_DEFS !== "undefined" ? QUEST_DEFS[questId] : null;
  if (!q) return null;
  if (typeof megaLobbyConfirmCharModal !== "function") {
    questToast("Seletor de personagens indisponível. Recarregue a página.");
    return null;
  }
  const selected = await megaLobbyConfirmCharModal(
    questActiveChar(),
    action + " — " + q.name,
    "Escolha um personagem (lvl " + q.level + "+). Cada personagem só pode completar a quest 1 vez."
  );
  if (!selected) openQuestDetail(questId);
  return selected;
}

/* ---- Create lobby ---- */

async function questCreateLobby(questId) {
  if (QUEST_MODAL_BUSY) return;
  const selected = await questPickCharacter(questId, "Criar lobby");
  if (!selected) return;
  questSetBusy(true);
  try {
    const r = await questFetch("POST", "/api/quest/create", {
      questId, characterIds: [selected.charId],
    });
    if (r.status !== 200 || !r.data || !r.data.ok) {
      openQuestDetail(questId);
      return questToast((r.data && r.data.msg) || "Não foi possível criar o lobby.");
    }
    QUEST_ACTIVE_LOBBY = { lobbyId: r.data.lobbyId, questId };
    openQuestLobby(r.data);
  } catch (e) {
    questToast("Falha de conexão ao criar o lobby.");
  } finally {
    questSetBusy(false);
  }
}

/* ---- Auto join ---- */

async function questAutoJoin(questId) {
  if (QUEST_MODAL_BUSY) return;
  const selected = await questPickCharacter(questId, "Entrar no lobby");
  if (!selected) return;
  questSetBusy(true);
  try {
    const r = await questFetch("POST", "/api/quest/auto-join", {
      questId, characterIds: [selected.charId],
    });
    if (r.status !== 200 || !r.data || !r.data.ok) {
      if (r.data && r.data.error === "NO_OPEN_LOBBY") {
        questToast("Nenhum lobby aberto. Crie um novo lobby.", "info");
        openQuestDetail(questId);
        return;
      }
      openQuestDetail(questId);
      return questToast((r.data && r.data.msg) || "Não foi possível entrar.");
    }
    QUEST_ACTIVE_LOBBY = { lobbyId: r.data.lobbyId, questId };
    openQuestLobby(r.data);
  } catch (e) {
    questToast("Falha de conexão.");
  } finally {
    questSetBusy(false);
  }
}

/* ---- Party quest: seletor de N personagens da própria conta ---- */

function questPickPartyChars(questId) {
  const q = typeof QUEST_DEFS !== "undefined" ? QUEST_DEFS[questId] : null;
  if (!q) return Promise.resolve(null);
  const need = Math.max(1, Number(q.maxPlayers) || 1);
  return new Promise((resolve) => {
    const modal = $("#modal"), body = $("#modal-body");
    if (!modal || !body) { resolve(null); return; }
    const chars = typeof megaLobbyAccountChars === "function" ? megaLobbyAccountChars() : [];
    const rows = chars.map((c) => {
      const id = Number(c.id || (c.p && c.p.id));
      const name = c.name || (c.p && c.p.name) || "?";
      const voc = c.voc || (c.p && c.p.voc) || "none";
      const level = Number(c.level || (c.p && c.p.level) || 1);
      const ok = level >= q.level;
      return `<label class="mega-lobby-char-row" style="${ok ? "" : "opacity:.45"}">
        <input type="checkbox" value="${id}" ${ok ? "" : "disabled"}>
        <span><b>${name}</b> · ${voc} · lvl ${level}</span></label>`;
    }).join("") || `<div class="dim">Nenhum personagem.</div>`;
    body.innerHTML = `<div class="panel-title">${q.name} — <span class="dim" style="font-weight:normal">Party Quest</span>
      <button class="sm" id="quest-party-cancel">✕</button></div>
      <div class="panel-body">
        <p class="tiny dim">Selecione <b>${need}</b> personagens lvl ${q.level}+ da conta.</p>
        <div class="mega-lobby-char-list">${rows}</div>
        <button class="danger full mt8" id="quest-party-confirm" disabled>INICIAR (0/${need})</button>
      </div>`;
    modal.classList.add("show");
    const close = () => { modal.classList.remove("show"); };
    const update = () => {
      const n = body.querySelectorAll('input[type="checkbox"]:checked').length;
      const btn = $("#quest-party-confirm");
      if (btn) { btn.disabled = n !== need; btn.textContent = `INICIAR (${n}/${need})`; }
    };
    body.querySelectorAll('input[type="checkbox"]').forEach((i) => i.addEventListener("change", update));
    const cancel = $("#quest-party-cancel");
    if (cancel) cancel.onclick = () => { close(); resolve(null); };
    const confirm = $("#quest-party-confirm");
    if (confirm) confirm.onclick = () => {
      const ids = Array.from(body.querySelectorAll('input[type="checkbox"]:checked')).map((i) => Number(i.value));
      if (ids.length !== need) return;
      close();
      resolve(ids);
    };
  });
}

/* ---- Party quest: inicia direto com todos os chars elegíveis da conta ---- */

async function questStartParty(questId) {
  if (QUEST_MODAL_BUSY) return;
  const q = typeof QUEST_DEFS !== "undefined" ? QUEST_DEFS[questId] : null;
  if (!q) return;
  const need = Math.max(1, Number(q.maxPlayers) || 1);
  const chars = typeof megaLobbyAccountChars === "function" ? megaLobbyAccountChars() : [];
  const picked = chars
    .map((c) => ({ id: Number(c.id || (c.p && c.p.id)), level: Number(c.level || (c.p && c.p.level) || 1) }))
    .filter((c) => c.id > 0 && c.level >= q.level)
    .slice(0, need)
    .map((c) => c.id);
  if (!picked.length) {
    openQuestDetail(questId);
    return questToast(`Nenhum personagem lvl ${q.level}+ na conta para a quest.`, "bad");
  }
  questSetBusy(true);
  try {
    const r = await questFetch("POST", "/api/quest/create", { questId, characterIds: picked });
    if (r.status !== 200 || !r.data || !r.data.ok) {
      openQuestDetail(questId);
      return questToast((r.data && r.data.msg) || "Não foi possível iniciar a quest.");
    }
    const lobbyId = r.data.lobbyId;
    QUEST_ACTIVE_LOBBY = { lobbyId, questId };
    const s = await questFetch("POST", "/api/quest/start", { lobbyId });
    if (s.status !== 200 || !s.data || !s.data.ok) {
      openQuestLobby(r.data);
      return questToast((s.data && s.data.msg) || "Falha ao iniciar a luta.");
    }
    openQuestLobby((s.data && s.data.lobbyId) ? s.data : r.data);
  } catch (e) {
    questToast("Falha de conexão ao iniciar a quest.");
  } finally {
    questSetBusy(false);
  }
}

/* ---- Lobby side panel ---- */

let QUEST_LOBBY_COLLAPSED = false;

function questLobbySlot(participant, index) {
  if (!participant) return `<div class="mega-lobby-slot empty"><span class="mega-lobby-slot-n">#${index + 1}</span><span class="dim">Vaga livre</span></div>`;
  return `<div class="mega-lobby-slot ${participant.host ? "leader" : ""}"><span class="mega-lobby-slot-n">${participant.host ? "LÍDER" : "#" + (index + 1)}</span>
    <div class="mega-lobby-slot-body"><b>${participant.name}</b><span class="dim">${questVocShort(participant.voc)} · lvl ${participant.level || 1}</span></div></div>`;
}

function questCloseLobbyPanel() {
  questStopPoll();
  QUEST_ACTIVE_LOBBY = null;
  const box = document.getElementById("quest-lobby-box");
  if (box) { box.style.display = "none"; box.innerHTML = ""; }
  document.body.classList.remove("quest-lobby-open");
}

function renderQuestLobby(state) {
  if (!state || !state.lobbyId) {
    questCloseLobbyPanel();
    questToast("O lobby foi encerrado.");
    return;
  }
  const box = document.getElementById("quest-lobby-box");
  if (!box) return;

  // Close the quests modal if open
  const modal = $("#modal"), body = $("#modal-body");
  if (modal && modal.classList.contains("show") && body &&
    (body.classList.contains("quests-modal-shell") || body.classList.contains("quest-detail-shell") || body.classList.contains("quest-lobby-shell"))) {
    modal.classList.remove("show");
    body.classList.remove("quests-modal-shell", "quest-detail-shell", "quest-lobby-shell");
  }

  // Block hunts/quests/bosses
  document.body.classList.add("quest-lobby-open");

  const participants = state.participants || [];
  const maxPlayers = state.maxPlayers || 30;
  const showCount = Math.min(maxPlayers, Math.max(participants.length + 2, 6));
  let slots = "";
  for (let i = 0; i < showCount; i++) slots += questLobbySlot(participants[i], i);
  const phase = state.phase || "lobby";
  const endAt = phase === "countdown" ? state.countdownEndsAt : 0;
  const seconds = endAt ? Math.max(0, Math.ceil((Number(endAt) - Date.now()) / 1000)) : 0;
  const isHost = state.you && state.you.isHost;

  box.style.display = "";
  box.innerHTML = `<div class="ql-card">
    <div class="ql-header" id="ql-header">
      <span class="ql-title">${state.questName || "Quest"} — LOBBY</span>
      <span style="flex:1"></span>
      <button type="button" class="sm" id="ql-min-btn" title="Minimizar">${QUEST_LOBBY_COLLAPSED ? "▸" : "▾"}</button>
      <button type="button" class="sm" id="ql-close-btn" title="Sair do lobby">✕</button>
    </div>
    <div class="ql-body" id="ql-body" style="${QUEST_LOBBY_COLLAPSED ? "display:none" : ""}">
      <div class="ql-sub">${participants.length}/${maxPlayers} jogadores · ${phase === "countdown" ? "Iniciando em " + seconds + "s..." : "Aguardando líder..."}</div>
      <div class="ql-slots">${slots}</div>
      <div class="ql-actions">
        ${state.you && state.you.joined && phase === "lobby" ? `<button type="button" class="sm quest-action" id="ql-leave">SAIR</button>` : ""}
        ${isHost && phase === "lobby" ? `<button type="button" class="danger sm quest-action" id="ql-start">INICIAR</button>` : ""}
      </div>
    </div>
  </div>`;

  const minBtn = document.getElementById("ql-min-btn");
  if (minBtn) minBtn.onclick = (e) => { e.stopPropagation(); QUEST_LOBBY_COLLAPSED = !QUEST_LOBBY_COLLAPSED; renderQuestLobby(state); };
  const headerEl = document.getElementById("ql-header");
  if (headerEl) headerEl.onclick = () => { QUEST_LOBBY_COLLAPSED = !QUEST_LOBBY_COLLAPSED; renderQuestLobby(state); };

  const closeBtn = document.getElementById("ql-close-btn");
  if (closeBtn) closeBtn.onclick = async (e) => {
    e.stopPropagation();
    if (QUEST_MODAL_BUSY) return;
    if (state.you && state.you.joined && phase === "lobby") {
      questSetBusy(true);
      try {
        await questFetch("POST", "/api/quest/leave", { lobbyId: state.lobbyId });
      } finally { questSetBusy(false); }
    }
    questCloseLobbyPanel();
  };

  const leaveBtn = document.getElementById("ql-leave");
  if (leaveBtn) leaveBtn.onclick = async () => {
    if (QUEST_MODAL_BUSY) return;
    questSetBusy(true);
    try {
      const r = await questFetch("POST", "/api/quest/leave", { lobbyId: state.lobbyId });
      if (r.status !== 200 || !r.data || !r.data.ok) return questToast((r.data && r.data.msg) || "Erro.");
      questCloseLobbyPanel();
    } finally { questSetBusy(false); }
  };

  const startBtn = document.getElementById("ql-start");
  if (startBtn) startBtn.onclick = async () => {
    if (QUEST_MODAL_BUSY) return;
    questSetBusy(true);
    try {
      const r = await questFetch("POST", "/api/quest/start", { lobbyId: state.lobbyId });
      if (r.status !== 200 || !r.data || !r.data.ok) return questToast((r.data && r.data.msg) || "Erro.");
      renderQuestLobby(r.data);
    } finally { questSetBusy(false); }
  };
}

function questReturnToTemple() {
  try {
    if (typeof G !== "undefined" && G.combat && typeof stopHunt === "function") {
      stopHunt(true);
    } else if (typeof goToCity === "function") {
      goToCity();
    }
  } catch (e) { /* ignore */ }
}

let QUEST_ENTERING = false;
async function questEnterSharedCombat(ev) {
  if (QUEST_ENTERING) return;
  QUEST_ENTERING = true;
  try {
    // Parar hunt/training atual
    questReturnToTemple();

    // Selecionar o charId correto
    const chars = (ev && Array.isArray(ev.chars)) ? ev.chars : [];
    const cur = typeof sessionCharId === "function" ? Number(sessionCharId()) : 0;
    const match = chars.find((c) => Number(c.id) === cur);
    const charId = Number((match || chars[0] || {}).id) || cur || 0;

    if (charId) {
      try {
        sessionStorage.setItem("tibia-idle-char", String(charId));
        if (typeof ACTIVE_CHARACTER_KEY !== "undefined")
          localStorage.setItem(ACTIVE_CHARACTER_KEY, String(charId));
        sessionStorage.setItem("tibia-idle-online-autoload", String(charId));
      } catch (e) { /* ignore */ }
    }

    // Polling para a instância ficar disponível
    const token = typeof sessionToken === "function" ? sessionToken() : "";
    let remote = null;
    for (let i = 0; i < 80; i++) {
      if (!token || typeof accountLoadInstance !== "function") break;
      remote = await accountLoadInstance(token);
      const inst = remote && remote.instance;
      const belongs = !!(inst && typeof instanceIncludesCharacter === "function" &&
        instanceIncludesCharacter(inst, charId || (typeof G !== "undefined" && G.p && G.p.id)));
      if (belongs) break;
      remote = null;
      await new Promise((r) => setTimeout(r, 250));
    }
    if (!remote || !remote.instance) {
      if (typeof toast === "function") toast("Timeout aguardando a instância da quest.", "bad");
      return;
    }
    const session = Object.assign({}, remote.instance, {
      activeCharacterId: String(charId || remote.instance.activeCharacterId || ""),
    });
    try {
      localStorage.setItem("tibia-idle-active-instance-v1", JSON.stringify(session));
    } catch (e) { /* ignore */ }
    if (typeof resumeIdleInstance === "function") await resumeIdleInstance(session);
    questFetch("POST", "/api/quest/loaded", { lobbyId: ev && ev.lobbyId }).catch(() => {});
    if (typeof toast === "function") toast("Você entrou na instância da quest!", "death");
    if (typeof renderAll === "function") renderAll();
  } finally {
    QUEST_ENTERING = false;
  }
}

function openQuestLobby(initialState) {
  questStopPoll();
  QUEST_LOBBY_COLLAPSED = false;
  if (initialState && initialState.lobbyId) {
    QUEST_ACTIVE_LOBBY = { lobbyId: initialState.lobbyId, questId: initialState.questId };
  }
  // Voltar ao templo ao entrar no lobby
  questReturnToTemple();
  renderQuestLobby(initialState);
  // Poll para atualizar lobby
  QUEST_LOBBY_POLL = setInterval(async () => {
    if (!QUEST_ACTIVE_LOBBY) return questStopPoll();
    try {
      const r = await questFetch("GET", "/api/quest/state?questId=" + encodeURIComponent(QUEST_ACTIVE_LOBBY.questId));
      if (r.status !== 200 || !r.data) return;
      const lobbys = r.data.lobbys || [];
      const mine = lobbys.find((l) => l.lobbyId === QUEST_ACTIVE_LOBBY.lobbyId);
      if (!mine) {
        questCloseLobbyPanel();
        return;
      }
      if (mine.phase === "combat") {
        questStopPoll();
        questCloseLobbyPanel();
        return;
      }
      renderQuestLobby(mine);
    } catch (e) { /* silently retry */ }
  }, 2000);
}

/* ---- Reward choice modal ---- */

function openQuestRewardChoice(data) {
  const q = typeof QUEST_DEFS !== "undefined" ? QUEST_DEFS[data.questId] : null;
  if (!q) return;
  const rewards = data.rewards || q.rewards || [];
  const ui = questPrepareModal("quest-reward-shell");
  if (!ui) return;
  const cardsHtml = rewards.map((slug) => {
    const it = typeof GAMEDATA !== "undefined" && GAMEDATA.items ? GAMEDATA.items[slug] : null;
    const name = it ? it.n : slug.replace(/-/g, " ");
    let stats = "";
    if (it) {
      const parts = [];
      if (it.arm) parts.push("Arm: " + it.arm);
      if (it.def) parts.push("Def: " + it.def);
      if (it.attack) parts.push("Atk: " + it.attack);
      if (it.level) parts.push("Lvl " + it.level + "+");
      if (it.voc) parts.push(String(it.voc));
      stats = parts.join(" · ");
    }
    return `<div class="quest-reward-choice-card" data-slug="${slug}">
      ${questRewardImg(slug, 48)}
      <div class="quest-reward-choice-info">
        <b>${name}</b>
        ${stats ? `<span class="tiny dim">${stats}</span>` : ""}
      </div>
    </div>`;
  }).join("");
  ui.body.innerHTML = `<div class="panel-title">${questBossImg(q.bossSprite || q.boss, 24)} ${q.name} — ESCOLHA SUA REWARD
    <span style="flex:1"></span></div>
    <div class="panel-body quest-reward-body">
      ${(data.outfitReward || q.outfitReward) ? `<div class="quest-outfit-granted">${questOutfitPreviewHtml(data.outfitReward || q.outfitReward, 42)}<span class="tiny" style="color:#9ce84a">Desbloqueada automaticamente ao confirmar!</span></div>` : ""}
      <div class="quest-reward-info">Escolha <b>1</b> dos itens abaixo como sua recompensa:</div>
      <div class="quest-reward-grid">${cardsHtml}</div>
      <div id="quest-reward-confirm-area" style="display:none;">
        <div class="quest-reward-selected-preview" id="quest-reward-preview"></div>
        <div class="row mt8" style="gap:8px;justify-content:center;">
          <button type="button" class="sm" id="quest-reward-back">← Voltar</button>
          <button type="button" class="danger sm quest-action" id="quest-reward-confirm">CONFIRMAR</button>
        </div>
      </div>
    </div>`;
  // Bind item tooltips on reward choice cards
  if (typeof bindFullItemTooltip === "function") {
    $$("#modal-body .quest-reward-choice-card").forEach((card) => {
      bindFullItemTooltip(card, card.dataset.slug);
    });
  }
  let selectedSlug = null;
  $$("#modal-body .quest-reward-choice-card").forEach((card) => {
    card.onclick = () => {
      selectedSlug = card.dataset.slug;
      const it = typeof GAMEDATA !== "undefined" && GAMEDATA.items ? GAMEDATA.items[selectedSlug] : null;
      const name = it ? it.n : selectedSlug.replace(/-/g, " ");
      const preview = $("#quest-reward-preview");
      if (preview) {
        let detailHtml = questRewardImg(selectedSlug, 48) + `<b>${name}</b>`;
        if (it) {
          const lines = [];
          if (it.arm) lines.push("Armor: " + it.arm);
          if (it.def) lines.push("Defense: " + it.def);
          if (it.attack) lines.push("Attack: " + it.attack);
          if (it.level) lines.push("Level: " + it.level + "+");
          if (it.voc) lines.push("Vocação: " + it.voc);
          if (it.w) lines.push("Peso: " + it.w + " oz");
          detailHtml += `<div class="quest-reward-item-details">${lines.map((l) => `<span>${l}</span>`).join("")}</div>`;
        }
        preview.innerHTML = detailHtml;
      }
      const area = $("#quest-reward-confirm-area");
      if (area) area.style.display = "";
      // Highlight selected card
      $$("#modal-body .quest-reward-choice-card").forEach((c) => c.classList.toggle("selected", c === card));
    };
  });
  const backBtn = $("#quest-reward-back");
  if (backBtn) backBtn.onclick = () => {
    selectedSlug = null;
    const area = $("#quest-reward-confirm-area");
    if (area) area.style.display = "none";
    $$("#modal-body .quest-reward-choice-card").forEach((c) => c.classList.remove("selected"));
  };
  const confirmBtn = $("#quest-reward-confirm");
  if (confirmBtn) confirmBtn.onclick = async () => {
    if (!selectedSlug || QUEST_MODAL_BUSY) return;
    questSetBusy(true);
    try {
      const r = await questFetch("POST", "/api/quest/choose-reward", {
        questId: data.questId, reward: selectedSlug, charId: data.charId,
      });
      if (r.status !== 200 || !r.data || !r.data.ok) {
        return questToast((r.data && r.data.msg) || "Erro ao escolher a reward.");
      }
      questToast("Reward escolhida! Verifique seu Reward Chest.", "ok");
      const modal = $("#modal");
      if (modal) modal.classList.remove("show");
    } catch (e) {
      questToast("Falha de conexão.");
    } finally {
      questSetBusy(false);
    }
  };
}

/* ---- Event handler (called from game.js sync) ---- */

async function annihilatorCartRequest(combat, payload) {
  const token = sessionToken();
  if (typeof accountTickInstance === "function") await accountTickInstance(token);
  return accountQueueInstance(async () => {
    const body = Object.assign({ token, char_id: Number(combat.player?.id || G.p.id),
      instance_id: ACCOUNT_INSTANCE.id, expected_version: Number(ACCOUNT_INSTANCE.version) }, accountLeaseFields(), payload);
    const r = await fetch((typeof ACCOUNT_API_URL !== "undefined" ? ACCOUNT_API_URL : "") + "/api/instance/annihilator-rewards", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const data = await r.json();
    if (data.instance && typeof accountInstanceApply === "function") accountInstanceApply(data.instance);
    if (!r.ok || !data.ok) throw new Error(data.msg || "Não foi possível resgatar as recompensas.");
    return data;
  });
}
function annihilatorPollRewardCart() {
  const c = G.combat;
  if (c?.questId !== "annihilator" || typeof ANNIHILATOR === "undefined") return;
  // Com o cart aberto nunca re-dispara — reabrir recriaria os contadores.
  if ($("#modal")?.classList.contains("show") && $("#anni-cart-confirm")) return;
  const point = ANNIHILATOR.rewardTrigger, b = ANNIHILATOR.bounds, p = c.player;
  const inside = p && p.p?.hp > 0 && !p.moving
    && Math.round(p.cx) === point.x - b.x && Math.round(p.cy) === point.y - b.y;
  if (!inside || (c.mobs || []).some((m) => m.hp > 0)) { c.annihilatorRewardTileSeen = false; return; }
  if (c.annihilatorRewardTileSeen || c.annihilatorCartLoading) return;
  c.annihilatorRewardTileSeen = true;
  openAnnihilatorRewardCart(c).catch((e) => questToast(e.message, "bad"));
}
async function openAnnihilatorRewardCart(combat) {
  combat.annihilatorCartLoading = true;
  try {
    const offer = await annihilatorCartRequest(combat, { preview: true });
    if (G.combat !== combat) return;
    if (!offer.count) return questToast("A conta já resgatou todas as recompensas da Annihilator.", "ok");
    const ui = questPrepareModal("anni-cart-shell");
    if (!ui) return;
    ui.body.classList.add("quest-reward-shell");
    const quantities = Object.fromEntries(ANNIHILATOR.rewards.map((slug) => [slug, 0]));
    let busy = false;
    const render = () => {
      const total = Object.values(quantities).reduce((sum, n) => sum + n, 0);
      ui.body.innerHTML = `<div class="panel-title">Annihilator — ESCOLHA ${offer.count} RECOMPENSAS
        <button class="sm" id="anni-cart-close" style="margin-left:auto" ${busy ? "disabled" : ""}>Fechar</button></div>
        <div class="panel-body quest-reward-body">
          <div class="quest-reward-info">Você pode repetir o mesmo item. ${offer.claimed ? offer.claimed + " recompensa(s) já resgatada(s)." : ""}</div>
          <div class="quest-reward-grid">${ANNIHILATOR.rewards.map((slug) => {
            const item = GAMEDATA.items[slug];
            return `<div class="quest-reward-choice-card" data-slug="${slug}">${questRewardImg(slug, 48)}
              <div class="quest-reward-choice-info"><b>${item?.n || slug}</b>
                <div class="row" style="gap:10px;margin-top:8px">
                  <button class="sm" data-anni-item="${slug}" data-anni-change="-1" ${busy || !quantities[slug] ? "disabled" : ""}>−1</button>
                  <b>${quantities[slug]}</b>
                  <button class="sm" data-anni-item="${slug}" data-anni-change="1" ${busy || total >= offer.count ? "disabled" : ""}>+1</button>
                </div></div></div>`;
          }).join("")}</div>
          <div class="row mt8" style="justify-content:space-between"><b>Selecionadas: ${total}/${offer.count}</b>
            <button class="danger sm" id="anni-cart-confirm" ${busy || total !== offer.count ? "disabled" : ""}>${busy ? "RECEBENDO…" : "RECEBER RECOMPENSAS"}</button>
          </div></div>`;
      $("#anni-cart-close").onclick = () => ui.modal.classList.remove("show");
      $$("#modal-body [data-anni-change]").forEach((button) => {
        button.onclick = () => {
          const slug = button.dataset.anniItem, change = Number(button.dataset.anniChange);
          if (busy || quantities[slug] + change < 0 || total + change > offer.count) return;
          quantities[slug] += change; render();
        };
      });
      $("#anni-cart-confirm").onclick = async () => {
        if (busy || total !== offer.count) return;
        busy = true; render();
        try {
          await annihilatorCartRequest(combat, { quantities: { ...quantities } });
          if (ui.body.querySelector("#anni-cart-confirm")) ui.modal.classList.remove("show");
          questToast(offer.count + " recompensas recebidas no Reward Chest!", "ok");
        } catch (e) { questToast(e.message, "bad"); busy = false; if (G.combat === combat) render(); }
      };
      if (typeof bindFullItemTooltip === "function") $$("#modal-body .quest-reward-choice-card").forEach((card) => bindFullItemTooltip(card, card.dataset.slug));
    };
    render();
  } finally { combat.annihilatorCartLoading = false; }
}

function annihilatorReturnToLobby(combat, reason) {
  if (combat?.questId !== "annihilator" || reason !== "quest-completed") return false;
  if (combat.annihilatorReturning) return true;
  combat.annihilatorReturning = true;
  const accountId = Number(G.p?.accountId || (typeof sessionAccount === "function" && sessionAccount()?.id));
  const ids = (combat.players || []).filter((p) => !p.p?.accountId || Number(p.p.accountId) === accountId)
    .map((p) => Number(p.id)).filter((id) => Number.isSafeInteger(id) && id > 0);
  const releaseAutoHunt = typeof AutoHunt !== "undefined" ? AutoHunt.hold() : () => {};
  questReturnToTemple();
  (async () => {
    if (typeof accountLastInstancePromise === "function") await accountLastInstancePromise();
    let lobby = null;
    for (let i = 0; i < 10; i++) {
      const r = await questFetch("GET", "/api/quest/state?questId=annihilator");
      if (r.status !== 200) throw new Error("Não foi possível recuperar o lobby.");
      const mine = (r.data?.lobbys || []).find((l) => (l.participants || []).some((p) => ids.includes(Number(p.id))));
      if (!mine || mine.phase === "lobby") { lobby = mine; break; }
      await new Promise((resolve) => setTimeout(resolve, 150));
    }
    if (!lobby) {
      const r = await questFetch("POST", "/api/quest/create", { questId: "annihilator", characterIds: ids });
      if (r.status !== 200 || !r.data?.ok) throw new Error(r.data?.msg || "Não foi possível retornar ao lobby.");
      lobby = r.data;
    }
    if (!G.combat || G.combat === combat) openQuestLobby(lobby);
  })().catch((e) => questToast(e.message, "bad")).finally(releaseAutoHunt);
  return true;
}

function handleQuestEvent(data) {
  if (!data || !data.action) return;
  switch (data.action) {
    case "countdown":
      questToast(data.message || "A quest vai começar!", "ok");
      break;
    case "teleport":
      questCloseLobbyPanel();
      questEnterSharedCombat(data);
      break;
    case "kicked":
      questCloseLobbyPanel();
      questToast("Você morreu e foi removido da quest.", "bad");
      break;
    case "return-lobby":
      questCloseLobbyPanel();
      if (data.lobby) openQuestLobby(data.lobby);
      questToast("Você saiu da Annihilator e voltou ao lobby.", "ok");
      break;
    case "success":
      questCloseLobbyPanel();
      if (typeof toast === "function") toast("Quest concluída com sucesso!", "ok");
      break;
    case "fail":
      questCloseLobbyPanel();
      questToast("A quest falhou. Todos foram derrotados.", "bad");
      break;
    case "reward-choice":
      openQuestRewardChoice(data);
      break;
    case "reward-collected":
      if (typeof toast === "function") toast("Reward da quest coletada!", "ok");
      break;
    case "reward-granted": {
      // Recompensa fixa (sem escolha): itens no Reward Chest + gold na conta.
      const names = (data.rewards || []).map((slug) => {
        const it = typeof GAMEDATA !== "undefined" && GAMEDATA.items ? GAMEDATA.items[slug] : null;
        return it && it.n ? it.n : String(slug).replace(/-/g, " ");
      }).join(" + ");
      const gold = Number(data.gold) || 0;
      const msg = "Recompensa entregue no Reward Chest: " + (names || "itens") + (gold ? " + " + gold.toLocaleString("pt-BR") + " gold" : "") + "!";
      if (typeof toast === "function") toast(msg, "ok"); else questToast(msg, "ok");
      /* O bundle já veio no sync — re-renderiza o "!" da topbar na hora
       * para o jogador achar o destino sem esperar o próximo frame. */
      if (typeof renderRewardButton === "function" && typeof G !== "undefined" && G.p) {
        try { renderRewardButton(G.p); } catch (e) {}
      }
      break;
    }
    case "cancelled":
      questCloseLobbyPanel();
      questToast("O lobby foi cancelado.", "bad");
      break;
  }
}

/* ---- Attach button ---- */

function questsAttach() {
  const btn = $("#btn-quests");
  if (btn && !btn.dataset.questAttached) {
    btn.dataset.questAttached = "1";
    btn.addEventListener("click", openQuestsModal);
  }
}

function questStart() {
  questsAttach();
  window.addEventListener("tibia-idle-sync-quest", (ev) => {
    if (typeof handleQuestEvent === "function") handleQuestEvent(ev.detail);
  });
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", questStart);
else questStart();
