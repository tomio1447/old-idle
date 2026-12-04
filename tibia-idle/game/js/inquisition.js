"use strict";
/*
 * game/js/inquisition.js — The Inquisition (world quest 100+).
 *
 * Instância GLOBAL persistente: todos os jogadores dividem o mesmo mundo
 * (paths isolados ligados por teleportes de célula, respawn por área em
 * slots de 45s, morte expulsa da quest, corpo do Ushuriel vira portal de
 * 120s para a Crystals Cave). O detalhe da quest vira um hub de 7 tronos.
 */

const INQ_QUEST_ID = "the-inquisition";
const INQ_SESSION_KEY = "tibia-idle-active-instance-v1";

/* Chars da conta com level + bossAccess lidos do cache de snapshots
 * (mesma técnica do questCharStates — cobre chars fora do ativo). */
function inqChars() {
  const rows = typeof accountCharacterCacheRead === "function" ? accountCharacterCacheRead() : [];
  const out = [], byId = new Map();
  for (const c of rows) {
    let snap = c.snapshot || c.data || {};
    if (typeof snap === "string") { try { snap = JSON.parse(snap); } catch (e) { snap = {}; } }
    const row = { id: String(c.id), name: c.name || snap.name || "Char " + c.id,
      voc: c.voc || snap.voc || "", level: Number(c.level || snap.level) || 1,
      bossAccess: (snap.bossAccess && typeof snap.bossAccess === "object") ? snap.bossAccess : {},
      live: false };
    out.push(row); byId.set(row.id, row);
  }
  const p = typeof G !== "undefined" && G && G.p;
  if (p && p.id != null) {
    const live = { id: String(p.id), name: p.name || "Char " + p.id, voc: p.voc || "",
      level: Number(p.level) || 1,
      bossAccess: (p.bossAccess && typeof p.bossAccess === "object") ? p.bossAccess : {},
      live: true };
    if (byId.has(live.id)) Object.assign(byId.get(live.id), live);
    else out.unshift(live);
  }
  return out;
}

function inqThroneIcons(t, size) {
  return (t.icons || []).map((slug) =>
    `<span class="inq-throne-icon" title="${String(slug).replace(/-/g, " ")}">${questBossImg(slug, size || 40)}</span>`
  ).join("");
}

function inqEsc(s) {
  return String(s == null ? "" : s).replace(/[&<>"']/g, (ch) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
}

/* ---- Hub de tronos (renderDetail do QUEST_DEFS) ---- */

let INQ_STATE_CACHE = null;

function inqTitleBar(q) {
  return `<div class="panel-title inq-titlebar">
    <button type="button" class="sm inq-back" id="quest-detail-back">← Voltar</button>
    <span class="inq-title">${inqEsc(q.name)}</span>
    <span class="inq-level-tag">Level ${q.level}+</span>
    <span style="flex:1"></span>
    <button type="button" class="sm" id="quest-detail-close">✕</button>
  </div>`;
}

function inqBindTitleBar(ui) {
  const closeBtn = ui.body.querySelector("#quest-detail-close");
  if (closeBtn) closeBtn.onclick = () => {
    ui.modal.classList.remove("show");
    ui.body.classList.remove("quest-detail-shell");
  };
  const backBtn = ui.body.querySelector("#quest-detail-back");
  if (backBtn) backBtn.onclick = openQuestsModal;
}

async function renderInquisitionDetail(q, ui) {
  ui.body.innerHTML = `${inqTitleBar(q)}
    <div class="panel-body quest-detail-body"><div class="dim">Carregando a instância global...</div></div>`;
  inqBindTitleBar(ui);
  const r = await questFetch("GET", "/api/inquisition/state");
  if (!ui.body.isConnected) return;
  if (r.status !== 200 || !r.data || !r.data.ok) {
    const body = ui.body.querySelector(".quest-detail-body");
    if (body) body.innerHTML = `<div class="dim">A Inquisition não está disponível agora.</div>`;
    return;
  }
  INQ_STATE_CACHE = r.data;
  renderInquisitionHub(q, ui, r.data);
}

/* ---- Abas do modal ---- */

const INQ_TABS = [
  { id: "info",    nome: "Informações" },
  { id: "thrones", nome: "Tronos" },
  { id: "rewards", nome: "Recompensas" },
  { id: "bosses",  nome: "Bosses" },
];
let INQ_TAB = "info";

function inqAccessOf(chars, key) {
  return !!key && chars.some((c) => c.bossAccess && c.bossAccess[key]);
}

/* Missões do log: derivadas do progresso real da conta — o "OK" acende
 * sozinho quando a etapa foi concluída. */
function inqMissions(chars, st) {
  const key = String(st && st.completeAccess || "inquisition-complete");
  return [
    { ok: inqAccessOf(chars, "inquisition-demon-forge"),
      nome: "Derrote Ungrezz",
      desc: "Abre a Demon Forge e concede a outfit Demonhunter." },
    { ok: inqAccessOf(chars, "inquisition-crystals-cave"),
      nome: "Derrote Ushuriel",
      desc: "Concede o Addon 1 da Demonhunter e abre a Crystals Cave." },
    { ok: inqAccessOf(chars, key),
      nome: "Finalize a quest",
      desc: "Derrote todos os tronos — concede o Addon 2 e libera a escolha dos itens." },
  ];
}

function inqInfoTab(q, st, chars) {
  const online = Number(st && st.online) || 0;
  const hasAccess = inqAccessOf(chars, "inquisition-demon-forge");
  const bound = !!(st && st.bound);
  const missions = inqMissions(chars, st).map((m) =>
    `<div class="inq-mission${m.ok ? " done" : ""}">
      <span class="inq-mission-check">${m.ok ? "✓" : ""}</span>
      <div class="inq-mission-info"><b>${inqEsc(m.nome)}</b><span class="tiny dim">${inqEsc(m.desc)}</span></div>
      ${m.ok ? '<span class="inq-mission-ok">OK</span>' : '<span class="tiny dim">pendente</span>'}
    </div>`).join("");
  return `<div class="inq-intro">
      <div class="quest-detail-desc">${q.description || ""}</div>
      <div class="inq-pills">
        <span class="inq-pill">Mundo compartilhado: <b>${online} jogador${online === 1 ? "" : "es"} dentro</b></span>
        <span class="inq-pill">Respawn: <b>45s por slot</b></span>
        <span class="inq-pill is-danger">Morte: <b>expulso da quest</b></span>
        ${!hasAccess && !bound ? `<span class="inq-pill is-gold">Acesso: derrote <b>Ungrezz</b> (BOSSES 1–250) para abrir a Demon Forge</span>` : ""}
      </div>
    </div>
    <div class="hunt-best-title">MISSÕES</div>
    <div class="inq-missions">${missions}</div>`;
}

function inqThronesTab(st, chars, bound) {
  const thrones = (st && Array.isArray(st.thrones)) ? st.thrones : [];
  const cards = thrones.map((t) => {
    const soon = !!t.locked;
    const accessKey = t.access || "";
    /* Acesso por CONTA: qualquer char que destravou o trono libera a
     * party inteira (servidor valida do mesmo jeito). */
    const unlocked = !soon && inqAccessOf(chars, accessKey);
    const inside = Number(t.inside) || 0;
    const status = soon
      ? `<span class="tiny inq-st-soon">Em breve</span>`
      : `${unlocked
          ? `<span class="tiny inq-st-open">Acesso liberado</span>`
          : `<span class="tiny inq-st-lock">${inqEsc(t.unlock || "Sem acesso")}</span>`}
        <span class="tiny dim">${inside} jogador${inside === 1 ? "" : "es"} dentro</span>`;
    return `<button type="button" class="inq-throne-card${soon ? " is-soon" : unlocked ? " is-open" : " is-locked"}"
        data-throne="${t.id}" ${soon || !unlocked || bound ? "disabled" : ""}>
      <span class="inq-throne-icons">${inqThroneIcons(t, 40)}</span>
      <span class="inq-throne-name">${inqEsc(t.name)}</span>
      ${status}
    </button>`;
  }).join("");
  return `<div class="hunt-best-title">TRONOS</div>
    <div class="inq-throne-grid">${cards}</div>
    <div id="inq-picker"></div>`;
}

/* Bosses: teleporte direto para a sala de cada boss — só depois de
 * finalizar a quest (inquisition-complete). */
const INQ_BOSS_CARDS = [
  { id: "ushuriel", nome: "Ushuriel",
    desc: "Trono da Demon Forge — a party inteira entra pela Inquisition.",
    throne: "demon-forge" },
  { id: "ungrezz", nome: "Ungrezz", sprite: "ungreez",
    desc: "Sala própria — a luta que abre a Inquisition.", bossId: "ungrezz" },
];

function inqBossesTab(st, chars) {
  const key = String(st && st.completeAccess || "inquisition-complete");
  const done = inqAccessOf(chars, key);
  const cards = INQ_BOSS_CARDS.map((b) =>
    `<div class="inq-boss-card${done ? "" : " is-locked"}">
      <span class="inq-boss-icon" title="${inqEsc(b.nome)}">${questBossImg(b.sprite || b.id, 44)}</span>
      <div class="inq-boss-info"><b>${inqEsc(b.nome)}</b><span class="tiny dim">${inqEsc(b.desc)}</span></div>
      <button type="button" class="sm quest-action inq-boss-tp" data-boss="${b.id}" ${done ? "" : "disabled"}>TELEPORTAR</button>
    </div>`).join("");
  return `<div class="hunt-best-title">BOSSES DA INQUISITION</div>
    ${done ? "" : `<div class="tiny dim" style="margin-bottom:6px">Finalize a quest para desbloquear os teleportes de boss.</div>`}
    <div class="inq-boss-list">${cards}</div>`;
}

function renderInquisitionHub(q, ui, st) {
  const chars = inqChars();
  const bound = !!(st && st.bound);
  const mine = (st && Array.isArray(st.charsInside)) ? st.charsInside : [];
  /* "!" na aba de recompensas quando há pick disponível para resgatar. */
  const r = inqQuestStateOf((typeof G !== "undefined" && G ? G.p : null), st);
  const canClaim = r.complete && (r.picks - r.claimed.length) > 0;
  const tabs = INQ_TABS.map((t) =>
    `<button type="button" class="sm inq-tab${INQ_TAB === t.id ? " primary" : ""}" data-inq-tab="${t.id}">
      ${t.nome}${t.id === "rewards" ? `<span class="chard-tab-alert" ${canClaim ? "" : "hidden"}>!</span>` : ""}
    </button>`).join("");
  const content = INQ_TAB === "thrones" ? inqThronesTab(st, chars, bound)
    : INQ_TAB === "rewards" ? inqRewardsSection(st)
    : INQ_TAB === "bosses" ? inqBossesTab(st, chars)
    : inqInfoTab(q, st, chars);
  ui.body.innerHTML = `${inqTitleBar(q)}
    <div class="panel-body quest-detail-body inq-body">
      <div class="inq-tabs market-tabs">${tabs}</div>
      ${bound ? `<div class="inq-bound-banner">
        Sua conta está dentro da Inquisition${mine.length ? " — " + mine.length + " personagem" + (mine.length === 1 ? "" : "s") : ""}.
        <span style="flex:1"></span>
        <button type="button" class="sm quest-action" id="inq-resume">RETORNAR</button>
        <button type="button" class="danger sm quest-action" id="inq-leave">SAIR DA QUEST</button>
      </div>` : ""}
      <div class="inq-tab-body">${content}</div>
    </div>`;
  inqBindTitleBar(ui);
  ui.body.querySelectorAll("[data-inq-tab]").forEach((b) => {
    b.onclick = () => {
      if (INQ_TAB === b.dataset.inqTab) return;
      INQ_TAB = b.dataset.inqTab;
      renderInquisitionHub(q, ui, st);
    };
  });
  ui.body.querySelectorAll(".inq-boss-tp").forEach((btn) => {
    btn.onclick = () => inqTeleportBoss(q, ui, String(btn.dataset.boss || ""), st, chars);
  });
  inqWireRewards(q, ui, st);
  if (typeof bindFullItemTooltip === "function")
    ui.body.querySelectorAll(".inq-reward-card").forEach((card) =>
      bindFullItemTooltip(card, card.dataset.slug));
  ui.body.querySelectorAll(".inq-throne-card").forEach((btn) => {
    btn.onclick = () => inqPickForThrone(q, ui, String(btn.dataset.throne || ""), st, chars);
  });
  const leaveBtn = ui.body.querySelector("#inq-leave");
  if (leaveBtn) leaveBtn.onclick = async () => {
    questSetBusy(true);
    try {
      const r = await questFetch("POST", "/api/inquisition/leave", inqLeaseBody());
      if (r.status !== 200 || !r.data || !r.data.ok)
        return questToast((r.data && r.data.msg) || "Não foi possível sair.");
      questReturnToTemple();
      INQ_STATE_CACHE = null;
      questToast("Você saiu da Inquisition.", "info");
      renderInquisitionDetail(q, ui);
    } finally { questSetBusy(false); }
  };
  const resumeBtn = ui.body.querySelector("#inq-resume");
  if (resumeBtn) resumeBtn.onclick = async () => {
    questSetBusy(true);
    try { await inquisitionResumeCombat(mine); }
    finally { questSetBusy(false); }
  };
}

function inqLeaseBody() {
  return (typeof accountLeaseFields === "function") ? accountLeaseFields() : {};
}

/* ---- Recompensas: progressão da outfit Demonhunter + escolha de itens ---- */

function inqQuestStateOf(p, st) {
  const qid = String(st && st.questId || "the-inquisition");
  const qs = (p && p.quests && p.quests[qid]) || {};
  const rewards = (st && Array.isArray(st.rewards)) ? st.rewards : [];
  const picks = Math.max(1, Number(st && st.rewardPicks) || 4);
  const key = String(st && st.completeAccess || "inquisition-complete");
  const claimed = Array.isArray(qs.rewards)
    ? qs.rewards.map(String).filter((s) => rewards.includes(s)).slice(0, picks) : [];
  const outfit = (p && p.wardrobe && p.wardrobe.outfits) || {};
  const stage = outfit["demon-hunter-" + (p && p.sexo === "f" ? "f" : "m")];
  return {
    rewards, picks, claimed,
    complete: !!(p && p.bossAccess && p.bossAccess[key]),
    outfitStage: stage === undefined ? -1 : Math.max(0, Number(stage) || 0),
  };
}

function inqRewardsSection(st) {
  const p = typeof G !== "undefined" && G ? G.p : null;
  const r = inqQuestStateOf(p, st);
  const stages = [
    { addons: 0, label: "Outfit", cond: "Derrote Ungrezz", access: "inquisition-demon-forge" },
    { addons: 1, label: "+ Addon 1", cond: "Derrote Ushuriel", access: "inquisition-crystals-cave" },
    { addons: 2, label: "+ Addon 2", cond: "Finalize a quest", access: "inquisition-complete" },
  ].map((s) => {
    const owned = r.outfitStage >= s.addons;
    const canCollect = !owned && !!(p && p.bossAccess && p.bossAccess[s.access]);
    return `<div class="inq-outfit-stage${owned ? " on" : ""}">
      <div class="inq-outfit-top">
        ${typeof questOutfitPreviewHtml === "function"
          ? questOutfitPreviewHtml({ base: "demon-hunter", addons: s.addons }, 34) : ""}
        <div class="inq-outfit-meta"><b>${s.label}</b><span class="tiny dim">${s.cond}</span></div>
      </div>
      <button type="button" class="inq-btn-primary inq-stage-collect"
        data-stage="${s.addons}" ${canCollect ? "" : "disabled"}>
        ${owned ? "✓ COLETADO" : "COLETAR"}</button>
    </div>`;
  }).join("");
  const left = r.picks - r.claimed.length;
  const pickable = r.complete && left > 0;
  const grid = r.rewards.map((slug) => {
    const it = (typeof GAMEDATA !== "undefined" && GAMEDATA.items && GAMEDATA.items[slug]) || null;
    const name = it ? (it.n || slug) : slug.replace(/-/g, " ");
    const got = r.claimed.includes(slug);
    return `<div class="quest-reward-choice-card inq-reward-card${got ? " is-claimed" : ""}${pickable && !got ? " is-pickable" : ""}" data-slug="${inqEsc(slug)}">
      ${typeof questRewardImg === "function" ? questRewardImg(slug, 40) : ""}
      <div class="quest-reward-choice-info"><b>${inqEsc(name)}</b>
        ${got ? '<span class="tiny inq-st-open">resgatado</span>' : ""}</div>
    </div>`;
  }).join("");
  const hint = r.complete
    ? `${r.claimed.length}/${r.picks} itens resgatados${left ? " — clique nos itens para escolher" : ""}`
    : "Finalize a quest para desbloquear a escolha de itens";
  return `<div class="hunt-best-title">RECOMPENSAS</div>
    <div class="inq-rewards">
      <div class="inq-outfit-track">${stages}</div>
      <div class="inq-rewards-head">
        <span class="tiny dim">Até ${r.picks} itens por personagem · ${hint}</span>
        <span class="tiny inq-sel-count">Selecionados: <b id="inq-sel-n">0</b> / ${left}</span>
      </div>
      <div class="quest-reward-grid inq-reward-grid">${grid}
        <div class="inq-reward-cta">
          <button type="button" class="inq-btn-primary" id="inq-rewards-btn"
            disabled>ESCOLHER RECOMPENSAS${left > 0 ? " (" + left + ")" : ""}</button>
        </div>
      </div>
    </div>`;
}

function inqWireRewards(q, ui, st) {
  const p = typeof G !== "undefined" && G ? G.p : null;
  if (!p) return;
  const r = inqQuestStateOf(p, st);
  const left = r.picks - r.claimed.length;
  const btn = ui.body.querySelector("#inq-rewards-btn");
  const counter = ui.body.querySelector("#inq-sel-n");
  ui.body.querySelectorAll(".inq-stage-collect[data-stage]").forEach((b) => {
    b.onclick = async () => {
      const stage = Math.max(0, Math.min(2, Math.floor(Number(b.dataset.stage) || 0)));
      questSetBusy(true);
      try {
        const resp = await questFetch("POST", "/api/inquisition/rewards",
          Object.assign({ char_id: Number(p.id), outfit: stage }, inqLeaseBody()));
        if (resp.status !== 200 || !resp.data || !resp.data.ok)
          return questToast((resp.data && resp.data.msg) || "Não foi possível coletar.");
        const oid = "demon-hunter-" + (p.sexo === "f" ? "f" : "m");
        p.wardrobe = p.wardrobe || { outfits: {}, mounts: {} };
        p.wardrobe.outfits = p.wardrobe.outfits || {};
        p.wardrobe.outfits[oid] = Math.max(
          Number(p.wardrobe.outfits[oid]) || 0, Number(resp.data.outfit) || stage);
        questToast("Outfit coletada no seu guarda-roupa!", "ok");
        renderInquisitionDetail(q, ui);
      } finally { questSetBusy(false); }
    };
  });
  if (!r.complete || left <= 0 || !btn) return;
  const chosen = new Set();
  const upd = () => {
    if (counter) counter.textContent = String(chosen.size);
    btn.disabled = !chosen.size;
    btn.textContent = chosen.size
      ? `RESGATAR (${chosen.size})`
      : `ESCOLHER RECOMPENSAS (${left})`;
  };
  ui.body.querySelectorAll(".inq-reward-card.is-pickable").forEach((card) => {
    card.onclick = () => {
      const slug = String(card.dataset.slug || "");
      if (chosen.has(slug)) chosen.delete(slug);
      else {
        if (chosen.size >= left)
          return questToast("Máximo de " + left + " recompensa" + (left === 1 ? "" : "s") + ".", "bad");
        chosen.add(slug);
      }
      card.classList.toggle("is-selected", chosen.has(slug));
      upd();
    };
  });
  btn.onclick = async () => {
    if (!chosen.size) return;
    questSetBusy(true);
    try {
      const resp = await questFetch("POST", "/api/inquisition/rewards",
        Object.assign({ char_id: Number(p.id), rewards: [...chosen] }, inqLeaseBody()));
      if (resp.status !== 200 || !resp.data || !resp.data.ok)
        return questToast((resp.data && resp.data.msg) || "Não foi possível resgatar.");
      questToast("Recompensas enviadas ao Reward Chest!", "ok");
      const qid = String(st && st.questId || "the-inquisition");
      const qs = (p.quests && p.quests[qid]) || {};
      p.quests = p.quests || {};
      p.quests[qid] = Object.assign({}, qs, {
        rewards: (resp.data.rewards || []), completed: true, completedAt: Date.now() });
      renderInquisitionDetail(q, ui);
    } finally { questSetBusy(false); }
  };
}

/* Teleporte da aba Bosses (só desbloqueia com a quest finalizada — a UI
 * já esconde/desabilita antes). */
async function inqTeleportBoss(q, ui, bossId, st, chars) {
  const card = INQ_BOSS_CARDS.find((b) => b.id === bossId);
  if (!card) return;
  const key = String(st && st.completeAccess || "inquisition-complete");
  if (!inqAccessOf(chars, key))
    return questToast("Finalize a quest para desbloquear os teleportes de boss.", "bad");
  if (card.bossId) {
    /* Sala própria (Ungrezz): mesma máquina do modal de BOSSES — fecha o
     * modal da quest e dispara o combate normal. */
    ui.modal.classList.remove("show");
    ui.body.classList.remove("quest-detail-shell");
    if (typeof startBoss === "function") startBoss(card.bossId);
    return;
  }
  const party = chars.filter((c) => c.level >= q.level).slice(0, INQ_MAX_CHARS());
  if (!party.length)
    return questToast("Nenhum personagem nível " + q.level + "+ na conta.", "bad");
  questSetBusy(true);
  try { await inquisitionEnterCombat(party.map((c) => Number(c.id)), card.throne); }
  finally { questSetBusy(false); }
}

/* ---- Detalhe do trono: monstros do local + party inteira entra ---- */

function inqPickForThrone(q, ui, throneId, st, chars) {
  const throne = (st.thrones || []).find((t) => String(t.id) === throneId);
  if (!throne || throne.locked) return;
  const accessKey = throne.access || "";
  const unlocked = chars.some((c) => c.bossAccess && c.bossAccess[accessKey]);
  if (!unlocked)
    return questToast(throne.unlock || "Sem acesso a este trono.", "bad");
  const box = ui.body.querySelector("#inq-picker");
  if (!box) return;
  const inside = Number(throne.inside) || 0;
  const mobs = (throne.monsters || []).map((slug) =>
    `<span class="inq-mob" title="${inqEsc(slug.replace(/-/g, " "))}">
      ${questBossImg(slug, 40)}
      <span class="tiny">${inqEsc(slug.replace(/-/g, " "))}</span>
    </span>`).join("") || `<span class="tiny dim">—</span>`;
  const party = chars.filter((c) => c.level >= q.level).slice(0, INQ_MAX_CHARS());
  const partyRows = party.map((c) =>
    `<div class="tiny"><b>${inqEsc(c.name)}</b> · ${questVocShort(c.voc)} · lvl ${c.level}${c.live ? " (ativo)" : ""}</div>`)
    .join("") || `<div class="tiny dim">Nenhum personagem nível ${q.level}+</div>`;
  box.innerHTML = `<section class="quest-detail-panel inq-picker-panel">
    <div class="hunt-best-title">${inqEsc(throne.name)}</div>
    <div class="tiny dim" style="margin-bottom:6px">${inside} ${inside === 1 ? "personagem" : "personagens"} neste local · a party inteira entra (até ${INQ_MAX_CHARS()} chars nível ${q.level}+)</div>
    <div class="inq-mob-grid">${mobs}</div>
    <div class="hunt-best-title" style="margin-top:8px">SUA PARTY</div>
    ${partyRows}
    <button type="button" class="danger full mt8 quest-action" id="inq-enter" ${party.length ? "" : "disabled"}>ENTRAR NA ${inqEsc(String(throne.name).toUpperCase())}</button>
  </section>`;
  const confirm = box.querySelector("#inq-enter");
  if (confirm) confirm.onclick = async () => {
    questSetBusy(true);
    try { await inquisitionEnterCombat(party.map((c) => Number(c.id)), throneId); }
    finally { questSetBusy(false); }
  };
}

function INQ_MAX_CHARS() {
  const st = INQ_STATE_CACHE;
  return Math.max(1, Number(st && st.maxChars) || 4);
}

/* ---- Enter/Resume: mesma máquina do questEnterSharedCombat (poll da
 * instância → sessão → resumeIdleInstance como quest). ---- */

let INQ_ENTERING = false;
async function inquisitionEnterCombat(charIds, throneId) {
  if (INQ_ENTERING) return;
  INQ_ENTERING = true;
  try {
    questReturnToTemple();
    const r = await questFetch("POST", "/api/inquisition/enter",
      Object.assign({ throne: throneId }, inqLeaseBody()));
    if (r.status !== 200 || !r.data || !r.data.ok) {
      questToast((r.data && r.data.msg) || "Não foi possível entrar na Inquisition.");
      return;
    }
    await inquisitionResumeCombat(charIds);
  } finally {
    INQ_ENTERING = false;
  }
}

async function inquisitionResumeCombat(charIds) {
  const ids = (Array.isArray(charIds) ? charIds : []).map(Number);
  const cur = typeof sessionCharId === "function" ? Number(sessionCharId()) : 0;
  const charId = ids.includes(cur) ? cur : (ids[0] || cur || 0);
  if (charId) {
    try {
      sessionStorage.setItem("tibia-idle-char", String(charId));
      if (typeof ACTIVE_CHARACTER_KEY !== "undefined")
        localStorage.setItem(ACTIVE_CHARACTER_KEY, String(charId));
      sessionStorage.setItem("tibia-idle-online-autoload", String(charId));
    } catch (e) { /* ignore */ }
  }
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
    questToast("Timeout aguardando a instância da Inquisition.");
    return;
  }
  const session = Object.assign({}, remote.instance, {
    activeCharacterId: String(charId || remote.instance.activeCharacterId || ""),
    questId: INQ_QUEST_ID,
  });
  try { localStorage.setItem(INQ_SESSION_KEY, JSON.stringify(session)); } catch (e) { /* ignore */ }
  if (typeof resumeIdleInstance === "function") await resumeIdleInstance(session);
  questToast("Você entrou na Inquisition!", "death");
  if (typeof renderAll === "function") renderAll();
}

/* ---- Saída forçada: a autoridade expulsou todos os chars da conta
 * (morte) — limpa o combate local e volta ao templo. Rodado a cada
 * applyOnlineAuthorityState enquanto o combate é the-inquisition. ---- */
let INQ_FORCE_LEAVING = false;
function inquisitionCheckExpelled() {
  const c = typeof G !== "undefined" && G && G.combat;
  if (!c || c.questId !== INQ_QUEST_ID || INQ_FORCE_LEAVING) return;
  const acc = typeof sessionAccount === "function" ? sessionAccount() : null;
  const me = acc ? Number(acc.id) : 0;
  if (!me) return;
  const mine = (c.players || []).filter((ent) =>
    ent && Number(ent.accountId || (ent.p && ent.p.accountId) || 0) === me);
  if (mine.length) return;
  INQ_FORCE_LEAVING = true;
  try {
    questToast("Seus personagens foram expulsos da Inquisition.", "bad");
    if (typeof accountEndInstance === "function" && typeof sessionToken === "function")
      accountEndInstance(sessionToken(), "inquisition-expelled").catch(() => {});
    questReturnToTemple();
  } finally {
    setTimeout(() => { INQ_FORCE_LEAVING = false; }, 2000);
  }
}
