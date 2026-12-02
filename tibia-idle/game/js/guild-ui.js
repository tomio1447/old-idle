/*
 * guild-ui.js — modal de GUILDS (mesmo padrão visual do modal CIDADE).
 *
 * Views:
 *   list    → todas as guilds (nome, nível, vagas livres) + CRIAR GUILD
 *             (só para contas sem guild) + convites pendentes;
 *   detail  → painel da guild: nível, exp, líder/vice/membros, ranking de
 *             contribuição e aba TASK GUILD (só membros).
 *
 * A guild é da CONTA: entra 1 personagem e a conta inteira participa.
 */
"use strict";

const GUILD_UI = { view: "list", guildId: null, tab: "members", loading: false,
  logFilter: "", logData: null, selectedGuildId: null, myGuildId: null };
const GUILD_RANK_LABEL = { leader: "Líder", vice: "Vice-líder", member: "Membro" };
const GUILD_BONUS_LEVEL_GOLD_UI = 50000000; /* 50kk por nível (server: guild.js) */
/* Mesmas regras do servidor (guild.js) — exibidas no painel de criação. */
const GUILD_RULES = { CREATE_MIN_LEVEL: 30, CREATE_COST_GOLD: 100000, CREATE_VIP: true };
const GUILD_LEVEL_EXP_CLIENT = [0, 10, 25, 40, 60, 85, 120, 160, 250, 400];

function guildOnlineMode() {
  try {
    return typeof accountApiConfigured === "function" && accountApiConfigured() &&
      !!sessionToken() && !!sessionCharId();
  } catch (e) { return false; }
}
function guildApi(method, path, body) {
  const token = sessionToken();
  /* Rotas POST de guild leem body.token (padrão das rotas de party). */
  if (method !== "GET" && body && typeof body === "object" && !body.token)
    body = Object.assign({ token }, body);
  return _api(method, path, body || null, token);
}
function guildEsc(s) {
  return String(s == null ? "" : s)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
const GUILD_ICON_COUNT_UI = 10;
function guildIconSrc(n) {
  const i = Math.max(1, Math.min(GUILD_ICON_COUNT_UI, Math.floor(Number(n) || 1)));
  return `/imagens/guildicons/${i}.png`;
}
function guildIconImg(n, cls) {
  return `<img class="guild-icon-img${cls ? " " + cls : ""}" src="${guildIconSrc(n)}" alt="" draggable="false" />`;
}
function guildIconPickHtml(sel, idAttr) {
  return `<div class="guild-icon-pick"${idAttr ? ` id="${idAttr}"` : ""}>${
    Array.from({ length: GUILD_ICON_COUNT_UI }, (_, i) => i + 1).map((n) =>
      `<button type="button" class="guild-icon-opt${n === sel ? " on" : ""}" data-guild-icon="${n}"
        title="Ícone ${n}">${guildIconImg(n)}</button>`).join("")}</div>`;
}
function guildVocLabel(voc) {
  return (typeof VOCATIONS !== "undefined" && VOCATIONS[voc] && VOCATIONS[voc].name) || voc || "—";
}
function guildMonsterMeta(slug) {
  const m = (typeof GAMEDATA !== "undefined" && GAMEDATA.monsters && GAMEDATA.monsters[slug]) ||
    (typeof MONSTERDATA !== "undefined" && MONSTERDATA[slug]) || null;
  return { name: (m && m.name) || String(slug || "").replace(/-/g, " "), def: m };
}
function guildTaskCard(t) {
  const meta = guildMonsterMeta(t.monster_slug);
  const progress = Math.min(Number(t.target) || 0, Number(t.progress) || 0);
  const pct = t.target ? Math.min(100, Math.floor(progress / t.target * 100)) : 0;
  const img = typeof mobImg === "function" ? mobImg(t.monster_slug, 44) : "";
  return `<div class="guild-task-card${t.done ? " done" : ""}">
    <span class="guild-task-img" aria-hidden="true">${img}</span>
    <span class="guild-task-info">
      <span class="nm">${guildEsc(meta.name)}</span>
      <span class="meta">${progress} / ${t.target} kills</span>
      <span class="guild-task-bar"><i style="width:${pct}%"></i></span>
    </span>
    <span class="guild-task-status">${t.done ? "✔ completa" : pct + "%"}</span>
  </div>`;
}

function openGuildModal(view) {
  if (!G.p) return;
  const modal = $("#modal"), body = $("#modal-body");
  if (typeof clearCityModalShells === "function") clearCityModalShells(body);
  body.classList.remove("hunts-modal-shell", "boss-modal-shell", "world-bosses-modal-shell");
  body.classList.add("guild-modal-shell");
  body.innerHTML = `<div class="panel-title guild-modal-title">
      <span class="guild-btn-icon" aria-hidden="true"></span>
      <span>GUILDS</span>
      <button class="sm" id="guild-modal-back" hidden>◀ Voltar ao Diretório</button>
      <button class="sm" id="guild-modal-close">Fechar</button>
    </div>
    <div class="panel-body" id="guild-modal-list"></div>`;
  modal.classList.add("show");
  $("#guild-modal-close").addEventListener("click", () => {
    modal.classList.remove("show");
    body.classList.remove("guild-modal-shell");
  });
  $("#guild-modal-back").addEventListener("click", () => {
    GUILD_UI.view = "list"; GUILD_UI.guildId = null; loadGuildModal();
  });
  GUILD_UI.view = view || GUILD_UI.view || "list";
  if (GUILD_UI.view === "list") GUILD_UI.guildId = null;
  loadGuildModal();
}

function guildSetBack(visible) {
  const btn = $("#guild-modal-back");
  if (btn) btn.hidden = !visible;
}

async function loadGuildModal() {
  const root = $("#guild-modal-list");
  if (!root) return;
  if (!guildOnlineMode()) {
    root.innerHTML = `<div class="hunt-section-empty">Guilds estão disponíveis apenas no modo online (servidor).</div>`;
    return;
  }
  root.innerHTML = `<div class="tiny dim" style="padding:8px">Carregando…</div>`;
  if (GUILD_UI.view === "detail" && GUILD_UI.guildId) return loadGuildDetail();
  return loadGuildList();
}

/* ------------------------------ LISTA DE GUILDS ------------------------------ */
/* Layout lado a lado: coluna esquerda = todas as guilds (a do jogador
 * sempre no topo); metade direita = preview da guild selecionada. */
async function loadGuildList() {
  const root = $("#guild-modal-list");
  if (!root) return;
  guildSetBack(false);
  const [state, list] = await Promise.all([
    guildApi("GET", `/api/guild/state?char_id=${encodeURIComponent(sessionCharId())}`),
    guildApi("GET", "/api/guilds"),
  ]);
  const myGuild = state && state.data && state.data.ok ? state.data.guild : null;
  const invites = (state && state.data && state.data.invites) || [];
  const guilds = (list && list.data && list.data.guilds) || [];

  const inviteHtml = invites.length ? `<section class="guild-section">
    <div class="hunt-cat-title">Convites pendentes</div>
    <div class="guild-invite-list">${invites.map((inv) => `
      <div class="guild-invite-row">
        <span><b>${guildEsc(inv.guild_name)}</b> convidou você${inv.inviter_name ? ` (por ${guildEsc(inv.inviter_name)})` : ""}</span>
        <span class="guild-invite-actions">
          <button class="sm primary" data-guild-accept="${inv.id}">Aceitar</button>
          <button class="sm" data-guild-decline="${inv.id}">Recusar</button>
        </span>
      </div>`).join("")}</div>
  </section>` : "";

  /* Minha guild sempre no topo da lista. */
  const ordered = myGuild
    ? guilds.slice().sort((a, b) =>
        (Number(a.id) === Number(myGuild.id) ? -1 : 0) -
        (Number(b.id) === Number(myGuild.id) ? -1 : 0))
    : guilds;

  /* Seleção: mantém a anterior se ainda existir; senão a minha guild,
   * senão a primeira da lista. */
  const selId = GUILD_UI.selectedGuildId &&
      ordered.some((g) => Number(g.id) === Number(GUILD_UI.selectedGuildId))
    ? Number(GUILD_UI.selectedGuildId)
    : (myGuild ? Number(myGuild.id) : (ordered[0] ? Number(ordered[0].id) : null));
  GUILD_UI.selectedGuildId = selId;
  GUILD_UI.myGuildId = myGuild ? Number(myGuild.id) : null;

  const listCards = ordered.length ? ordered.map((g) => {
    const isMine = myGuild && Number(g.id) === Number(myGuild.id);
    const cls = ["gi-guild-card"];
    if (isMine) cls.push("is-mine");
    if (Number(g.id) === selId) cls.push("is-selected");
    return `<button type="button" class="${cls.join(" ")}" data-guild-select="${g.id}">
      <div class="gi-guild-icon-frame">${guildIconImg(g.icon)}</div>
      <div class="gi-guild-card-info">
        <div class="gi-guild-card-top">
          <strong>${guildEsc(g.name)}</strong>
          <span class="gi-lvl-pill">Nv ${g.level}</span>
          ${isMine ? `<span class="gi-mine-badge">SUA GUILD</span>` : ""}
        </div>
        <span class="gi-guild-slots">${g.members}/${g.slots} vagas · ${g.freeSlots} livres</span>
      </div>
      ${g.freeSlots > 0
        ? `<span class="gi-recruit-badge">RECRUTANDO</span>`
        : `<span class="gi-recruit-badge is-full">CHEIA</span>`}
    </button>`;
  }).join("") : `<div class="hunt-section-empty">Nenhuma guild criada ainda.</div>`;

  const _acc = typeof sessionAccount === "function" ? sessionAccount() : null;
  const isVip = !!(_acc && (_acc.vip === true || Number(_acc.vipUntil) > Date.now()));
  const createHtml = !myGuild ? `<div class="guild-create-box">
      <div class="hunt-cat-title">Fundar guild</div>
      <input id="guild-create-name" maxlength="30" placeholder="Nome da guild" />
      <div class="tiny dim">Escolha o ícone da guild:</div>
      ${guildIconPickHtml(GUILD_UI.createIcon || 1, "guild-create-icons")}
      <button class="sm primary" id="guild-create-btn"${isVip ? "" : " disabled"}>CRIAR GUILD</button>
      <div class="tiny dim">Requisitos: <b>conta VIP</b>, nível
        ${typeof GUILD_RULES !== "undefined" ? GUILD_RULES.CREATE_MIN_LEVEL : 30}+ e
        ${(typeof GUILD_RULES !== "undefined" ? GUILD_RULES.CREATE_COST_GOLD : 100000).toLocaleString("pt-BR")} gold da conta.</div>
      ${isVip ? "" : `<div class="tiny" style="color:#ff9a6a">Sua conta não é VIP — VIP é obrigatório para fundar guild.</div>`}
      <div class="tiny" id="guild-create-msg"></div>
    </div>` : "";

  root.innerHTML = inviteHtml + `<section class="guild-section gi-guild-directory">
      <div class="gi-dir-list-col">
        <div class="gi-section-bar"><span>GUILDS ATIVAS (${ordered.length})</span></div>
        <div class="gi-guild-cards">${listCards}</div>
        ${myGuild ? `<button type="button" class="gi-guild-primary-cta" id="guild-open-mine">⚔️ Acessar minha guild</button>` : ""}
        ${createHtml}
      </div>
      <aside class="gi-dir-detail-col" id="guild-preview">
        <div class="tiny dim" style="padding:12px;text-align:center">Selecione uma guild.</div>
      </aside>
    </section>`;

  $$("#guild-modal-list [data-guild-select]").forEach((btn) => {
    btn.addEventListener("click", () => {
      GUILD_UI.selectedGuildId = Number(btn.dataset.guildSelect);
      $$("#guild-modal-list .gi-guild-card").forEach((b) =>
        b.classList.toggle("is-selected", Number(b.dataset.guildSelect) === GUILD_UI.selectedGuildId));
      loadGuildPreview(GUILD_UI.selectedGuildId);
    });
  });
  const openMine = $("#guild-open-mine");
  if (openMine) openMine.addEventListener("click", () => {
    GUILD_UI.view = "detail"; GUILD_UI.guildId = Number(myGuild.id);
    GUILD_UI.tab = "members"; loadGuildModal();
  });
  $$("#guild-modal-list [data-guild-accept]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const r = await guildApi("POST", "/api/guild/accept",
        { char_id: Number(sessionCharId()), invite_id: Number(btn.dataset.guildAccept) });
      if (typeof guildToast === "function") guildToast(r && r.data && r.data.msg);
      loadGuildModal();
    });
  });
  $$("#guild-modal-list [data-guild-decline]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      await guildApi("POST", "/api/guild/decline",
        { char_id: Number(sessionCharId()), invite_id: Number(btn.dataset.guildDecline) });
      loadGuildModal();
    });
  });
  $$("#guild-create-icons [data-guild-icon]").forEach((btn) => {
    btn.addEventListener("click", () => {
      GUILD_UI.createIcon = Number(btn.dataset.guildIcon);
      $$("#guild-create-icons .guild-icon-opt").forEach((b) =>
        b.classList.toggle("on", Number(b.dataset.guildIcon) === GUILD_UI.createIcon));
    });
  });
  const createBtn = $("#guild-create-btn");
  if (createBtn) createBtn.addEventListener("click", async () => {
    const name = ($("#guild-create-name") || {}).value || "";
    createBtn.disabled = true;
    const r = await guildApi("POST", "/api/guild/create",
      { char_id: Number(sessionCharId()), name, icon: GUILD_UI.createIcon || 1 });
    createBtn.disabled = false;
    const msg = $("#guild-create-msg");
    const text = (r && r.data && (r.data.msg || r.data.error)) || "Erro ao criar guild.";
    if (r && r.data && r.data.ok) { loadGuildModal(); return; }
    if (msg) msg.textContent = text;
  });
  if (selId) loadGuildPreview(selId);
}

/* Preview da guild selecionada (metade direita): nível, exp, vagas e a
 * lista de membros — os nomes abrem o perfil do personagem. */
async function loadGuildPreview(guildId) {
  const host = $("#guild-preview");
  if (!host || !guildId) return;
  host.innerHTML = `<div class="tiny dim" style="padding:12px">Carregando…</div>`;
  const r = await guildApi("GET",
    `/api/guild/detail?id=${encodeURIComponent(guildId)}&char_id=${encodeURIComponent(sessionCharId())}`);
  const data = r && r.data;
  if (!data || !data.ok || !data.guild) {
    host.innerHTML = `<div class="tiny dim" style="padding:12px;text-align:center">Guild indisponível.</div>`;
    return;
  }
  const g = data.guild, members = data.members || [];
  const isMine = Number(GUILD_UI.myGuildId) === Number(g.id);
  const memberRows = members.map((m) => guildMemberRowHtml(m)).join("") ||
    `<li class="gi-member-row"><span class="tiny dim">Sem membros.</span></li>`;
  /* CTA "Acessar minha guild" fica só na coluna esquerda — aqui, para guilds
   * de terceiros, o botão é "Ver guild completa". */
  host.innerHTML = `<div class="gi-detail-hero">
      <div class="gi-detail-avatar">${guildIconImg(g.icon)}</div>
      <div class="gi-detail-meta">
        <h3>${guildEsc(g.name)}</h3>
        <p>Nível ${g.level} · <strong>${g.members}/${g.slots}</strong> vagas · ${g.freeSlots} livres</p>
        ${guildExpBarHtml(g)}
      </div>
    </div>
    <div class="gi-section-bar"><span>MEMBROS (${members.length})</span></div>
    <ul class="gi-member-list">${memberRows}</ul>
    ${isMine ? "" : `<button class="sm full gi-dir-open-btn" id="guild-preview-open">Ver guild completa</button>`}`;
  const openBtn = $("#guild-preview-open");
  if (openBtn) openBtn.addEventListener("click", () => {
    GUILD_UI.view = "detail"; GUILD_UI.guildId = Number(g.id);
    GUILD_UI.tab = "members"; loadGuildModal();
  });
  $$("#guild-preview [data-char-profile]").forEach((el) => {
    el.addEventListener("click", () => {
      if (typeof openPlayerProfile === "function")
        openPlayerProfile(el.dataset.charProfile);
    });
  });
}

/* ------------------------------ PAINEL DA GUILD ------------------------------ */
function guildExpBarHtml(guild) {
  if (!guild.nextLevelExp) return `<div class="tiny dim">Nível máximo</div>`;
  const base = guild.level > 1 ? (typeof GUILD_LEVEL_EXP_CLIENT !== "undefined" ?
    GUILD_LEVEL_EXP_CLIENT[guild.level - 1] : 0) : 0;
  const span = Math.max(1, guild.nextLevelExp - base);
  const pct = Math.max(0, Math.min(100, Math.floor((guild.exp - base) / span * 100)));
  return `<div class="gi-exp-track" title="${guild.exp}/${guild.nextLevelExp} pontos">
    <div class="gi-exp-fill" style="width:${pct}%"></div>
    <span class="gi-exp-label">${guild.exp} / ${guild.nextLevelExp} EXP</span>
  </div>`;
}

/* Badge de cargo com cor distinta (mockup gi-guild): líder ouro, vice
 * azul-prata, membro neutro. */
function guildRoleTag(rank) {
  if (rank === "leader") return `<span class="gi-role-tag role-leader">Líder</span>`;
  if (rank === "vice") return `<span class="gi-role-tag role-vice">Vice-líder</span>`;
  return `<span class="gi-role-tag">Membro</span>`;
}
function guildRankIcon(rank) {
  return rank === "leader" ? `<span class="gi-crown" title="Líder">👑</span>`
    : rank === "vice" ? `<span class="gi-crown" title="Vice-líder">⭐</span>` : "";
}
/* Linha de membro padronizada (preview e painel interno). opts:
 * {tasks:bool, actions:html} */
function guildMemberRowHtml(m, opts) {
  opts = opts || {};
  const rank = m.rank || "member";
  const cls = ["gi-member-row"];
  if (rank === "leader") cls.push("is-leader");
  else if (rank === "vice") cls.push("is-vice");
  return `<li class="${cls.join(" ")}">
    <div class="gi-member-name">
      ${guildRankIcon(rank)}
      <strong class="guild-profile-link" data-char-profile="${m.character_id}">${guildEsc(m.name)}</strong>
    </div>
    <div class="gi-member-specs">
      <span>${guildEsc(guildVocLabel(m.voc))} · Nv ${m.level}</span>
      ${guildRoleTag(rank)}
      ${opts.tasks ? `<span class="gi-task-pill">${Number(m.contribution) || 0} tasks</span>` : ""}
      ${opts.actions ? `<div class="gi-member-actions">${opts.actions}</div>` : ""}
    </div>
  </li>`;
}

/* Gold sempre no valor real com separador de milhar (35.000.000 gp),
 * sem abreviar em "kk" — pedido do usuário. */
function guildGoldFmt(n) {
  const v = Math.max(0, Number(n) || 0);
  return fmtFull(v) + " gp";
}
function guildTimeLeft(until) {
  const ms = Math.max(0, Number(until) - Date.now());
  const h = Math.floor(ms / 3600000), m = Math.floor((ms % 3600000) / 60000);
  return h > 0 ? `${h}h${String(m).padStart(2, "0")}m` : `${Math.max(1, m)}m`;
}
/* GUILD SHOP — bônus por nível (nível N custa N GP + 50kk do caixa)
 * + BÔNUS TEMPORÁRIO (24h; 125kk do caixa + 1 insígnia PvP da conta). */
function guildShopHtml(g, shop, isLeader, tempShop, insignias) {
  const levels = g.bonuses || {};
  const head = `<div class="guild-balance-head">
    <span><b>${Number(g.points) || 0}</b> guild points</span>
    <span>Caixa: <b>${guildGoldFmt(g.balance)}</b></span>
    <span><b>${Number(insignias) || 0}</b> insígnias PvP</span>
  </div>
  ${!isLeader ? `<div class="tiny dim" style="margin:4px 0">Apenas líderes podem comprar com o caixa da guild.</div>` : ""}`;
  return head + `<div class="guild-shop-list">${shop.map((def) => {
    const lv = Math.max(0, Math.min(def.maxLevel || 10, Number(levels[def.id]) || 0));
    const maxed = lv >= (def.maxLevel || 10);
    const next = lv + 1;
    const costPts = next;
    const val = (def.perLevel * lv).toLocaleString("pt-BR", { maximumFractionDigits: 1 });
    const nextVal = (def.perLevel * next).toLocaleString("pt-BR", { maximumFractionDigits: 1 });
    const pips = Array.from({ length: def.maxLevel || 10 }, (_, i) =>
      `<i class="guild-pip${i < lv ? " on" : ""}"></i>`).join("");
    const afford = (Number(g.points) || 0) >= costPts && (Number(g.balance) || 0) >= GUILD_BONUS_LEVEL_GOLD_UI;
    return `<div class="guild-shop-row${maxed ? " maxed" : ""}">
      <span class="guild-shop-info">
        <span class="nm">${guildEsc(def.label)} <b>${val}${def.unit}</b></span>
        <span class="guild-pips">${pips}</span>
        <span class="meta">${maxed ? "nível máximo"
          : `Nv ${next} → ${nextVal}${def.unit} · custo: ${costPts} GP + ${guildGoldFmt(GUILD_BONUS_LEVEL_GOLD_UI)}`}</span>
      </span>
      ${isLeader && !maxed ? `<button class="sm primary" data-guild-buy="${def.id}"${afford ? "" : " disabled"}>Comprar</button>` : ""}
    </div>`;
  }).join("")}</div>
  <div class="hunt-cat-title" style="margin-top:10px">Bônus temporário (24h) — insígnias PvP</div>
  ${guildTempShopHtml(g, isLeader, tempShop, insignias)}`;
}
/* Loja de BOOST por insígnias PvP (24h para a guild toda): custo em caixa
 * da guild + insígnias da conta do líder. Usada no GUILD SHOP, na aba PVP
 * da guild e na aba Boosts do modal PVP (atributo data-buy configurável). */
function guildTempShopHtml(g, isLeader, tempShop, insignias, buyAttr) {
  const temp = (g && g.tempBonuses) || {};
  const attr = buyAttr || "data-guild-buy-temp";
  return `<div class="guild-shop-list">${(tempShop || []).map((def) => {
    const until = Number(temp[def.id]) || 0, active = until > Date.now();
    const afford = (Number(g.balance) || 0) >= def.gold &&
      (Number(insignias) || 0) >= def.insignias;
    return `<div class="guild-shop-row${active ? " maxed" : ""}">
      <span class="guild-shop-info">
        <span class="nm">${guildEsc(def.label)} <b>+${def.pct}%</b></span>
        <span class="meta">${active ? `ativo — restam ${guildTimeLeft(until)}`
          : `dura ${def.hours}h · custo: ${guildGoldFmt(def.gold)} + ${def.insignias} insígnia PvP`}</span>
      </span>
      ${isLeader ? (active
        ? `<span class="guild-temp-active">ATIVO</span>`
        : `<button class="sm primary" ${attr}="${def.id}"${afford ? "" : " disabled"}>Ativar</button>`) : ""}
    </div>`;
  }).join("") || `<div class="hunt-section-empty">Nenhum boost disponível.</div>`}</div>
  ${isLeader ? "" : `<div class="tiny dim" style="margin:4px 0">Apenas líderes ativam boosts (caixa da guild + insígnias da própria conta).</div>`}`;
}
/* GUILD BALANCE — caixa + doações de gold e Tibia Coins (qualquer
 * membro). Coins ficam reservados a futuras batalhas PvP. */
function guildBalanceHtml(g, totals, accountCoins) {
  const t = totals || { donated: 0, spentGold: 0, spentPoints: 0, coinsDonated: 0, spentCoins: 0 };
  return `<div class="guild-balance-head">
      <span>Caixa: <b>${guildGoldFmt(g.balance)}</b></span>
      <span><b>${fmtFull(Number(g.points) || 0)}</b> guild points</span>
      <span><b>${fmtFull(Number(g.coins) || 0)}</b> Tibia Coins</span>
    </div>
    <div class="tiny dim" style="margin:4px 0 8px">
      O caixa é restrito a líderes (até 3) — usado nas compras do GUILD SHOP.
      Os Tibia Coins da guild ficam reservados para futuras batalhas PvP.
      Doações são irreversíveis.</div>
    <div class="guild-donate-box">
      <input id="guild-donate-amount" type="number" min="1" step="1" placeholder="Quantidade de gold" />
      <button class="sm primary" id="guild-donate-btn">Doar</button>
      <span class="tiny" id="guild-donate-msg"></span>
    </div>
    <div class="guild-donate-box">
      <input id="guild-donate-coins-amount" type="number" min="1" step="1" placeholder="Tibia Coins (você tem ${fmtFull(Number(accountCoins) || 0)})" />
      <button class="sm primary" id="guild-donate-coins-btn">Doar TC</button>
      <span class="tiny" id="guild-donate-coins-msg"></span>
    </div>
    <div class="guild-balance-stats">
      <span>Total doado: <b>${guildGoldFmt(t.donated)}</b> · <b>${fmtFull(Number(t.coinsDonated) || 0)} TC</b></span>
      <span>Total gasto: <b>${guildGoldFmt(t.spentGold)}</b> · <b>${fmtFull(Number(t.spentPoints) || 0)} GP</b> · <b>${fmtFull(Number(t.spentCoins) || 0)} TC</b></span>
    </div>`;
}
/* HISTÓRICO — contabilidade (só membros). */
function guildLogHtml(entries, totals) {
  const t = totals || {};
  const sum = `<div class="guild-balance-stats" style="margin-bottom:6px">
    <span>Doações: <b>${guildGoldFmt(t.donated)}</b> · <b>${fmtFull(Number(t.coinsDonated) || 0)} TC</b> (${Number(t.donations) || 0})</span>
    <span>Gastos: <b>${guildGoldFmt(t.spentGold)}</b> · <b>${fmtFull(Number(t.spentPoints) || 0)} GP</b> · <b>${fmtFull(Number(t.spentCoins) || 0)} TC</b> (${Number(t.purchases) || 0})</span>
  </div>`;
  const filter = `<select id="guild-log-filter" class="guild-log-filter">
    <option value=""${GUILD_UI.logFilter === "" ? " selected" : ""}>Todas</option>
    <option value="donation"${GUILD_UI.logFilter === "donation" ? " selected" : ""}>Doações</option>
    <option value="purchase"${GUILD_UI.logFilter === "purchase" ? " selected" : ""}>Compras</option>
  </select>`;
  const rows = (entries || []).map((e) => {
    const when = e.created_at ? new Date(e.created_at).toLocaleString("pt-BR",
      { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "";
    const gold = Number(e.gold_delta) || 0, pts = Number(e.points_delta) || 0;
    const cns = Number(e.coins_delta) || 0;
    return `<div class="guild-log-row ${e.category}">
      <span class="guild-log-when">${when}</span>
      <span class="guild-log-cat">${e.category === "donation" ? "Doação" : "Compra"}</span>
      <span class="guild-log-info"><b>${guildEsc(e.char_name)}</b> ${guildEsc(e.detail)}</span>
      <span class="guild-log-val">${gold ? (gold > 0 ? "+" : "−") + guildGoldFmt(Math.abs(gold)) : ""}${pts ? ` ${pts > 0 ? "+" : "−"}${fmtFull(Math.abs(pts))} GP` : ""}${cns ? ` ${cns > 0 ? "+" : "−"}${fmtFull(Math.abs(cns))} TC` : ""}</span>
    </div>`;
  }).join("");
  return sum + filter + `<div class="guild-log-list">${rows ||
    `<div class="hunt-section-empty">Sem movimentações.</div>`}</div>`;
}
async function loadGuildLog() {
  if (GUILD_UI.tab !== "history") return;
  const cat = GUILD_UI.logFilter ? `&category=${GUILD_UI.logFilter}` : "";
  const r = await guildApi("GET",
    `/api/guild/log?char_id=${encodeURIComponent(sessionCharId())}${cat}`);
  const data = r && r.data;
  const host = document.querySelector("#guild-modal-list .guild-log-host");
  if (!host) return;
  host.innerHTML = data && data.ok
    ? guildLogHtml(data.entries, data.totals)
    : `<div class="hunt-section-empty">${guildEsc(data && data.msg || "Erro ao carregar.")}</div>`;
  const sel = $("#guild-log-filter");
  if (sel) sel.addEventListener("change", () => { GUILD_UI.logFilter = sel.value; loadGuildLog(); });
}

async function loadGuildDetail() {
  const root = $("#guild-modal-list");
  if (!root) return;
  guildSetBack(true);
  const r = await guildApi("GET",
    `/api/guild/detail?id=${GUILD_UI.guildId}&char_id=${encodeURIComponent(sessionCharId())}`);
  const data = r && r.data;
  if (!data || !data.ok || !data.guild) {
    root.innerHTML = `<div class="hunt-section-empty">${guildEsc(data && data.msg || "Guild não encontrada.")}</div>`;
    return;
  }
  const g = data.guild, members = data.members || [], tasks = data.tasks || [];
  const shop = data.shop || [], tempShop = data.tempShop || [];
  const logTotals = data.logTotals || null;
  const insignias = Number(data.insignias) || 0;
  const myRank = data.myRank;
  const canManage = myRank === "leader" || myRank === "vice";
  const isLeader = myRank === "leader";
  const isMember = !!myRank;
  const reqs = data.requests || [];

  const tabs = [
    { id: "members", label: "MEMBROS" },
    { id: "ranking", label: "RANKING TASK" },
  ];
  /* SOLICITAÇÕES: aba própria, só para líder e vice-líderes. */
  if (canManage) tabs.push({
    id: "requests",
    label: `SOLICITAÇÕES${reqs.length ? ` (${reqs.length})` : ""}`,
  });
  if (isMember) tabs.push(
    { id: "tasks", label: "TASK GUILD" },
    { id: "shop", label: "GUILD SHOP" },
    { id: "hall", label: "GUILD HALL" },
    { id: "balance", label: "GUILD BALANCE" },
    { id: "history", label: "HISTÓRICO" },
    { id: "pvp", label: "PVP" });
  /* GERENCIAR: aba exclusiva da administração (convites, ícone e
   * renomear) — nunca aparece dentro das outras abas. */
  if (canManage) tabs.push({ id: "manage", label: "GERENCIAR" });

  /* GERENCIAMENTO (só líder): troca de ícone 1x/24h + renomear por
   * Tibia Coins do caixa de coins da guild. */
  const iconCooldown = Number(data.iconCooldownMs) || 24 * 3600 * 1000;
  const renameCost = Number(data.renameCostCoins) || 250;
  const iconWait = (Number(g.iconAt) || 0) + iconCooldown - Date.now();
  const guildCoins = Number(g.coins) || 0;
  const manageBox = isLeader ? `<section class="gi-manage-box">
    <div class="gi-section-bar"><span>⚙️ GERENCIAMENTO DA GUILD</span></div>
    <div class="gi-icon-picker-row">
      <span class="gi-field-label">Ícone:</span>
      ${iconWait > 0
        ? `${guildIconImg(g.icon)}<span class="tiny dim">troca liberada em ${guildTimeLeft(Number(g.iconAt) + iconCooldown)}</span>`
        : `<div class="gi-icon-grid">${guildIconPickHtml(Math.max(1, Number(g.icon) || 1), "guild-manage-icons")}</div>`}
    </div>
    <div class="gi-rename-row">
      <input id="guild-rename-input" class="gi-dark-input" maxlength="30" placeholder="Novo nome da guild" />
      <button class="gi-tc-btn" id="guild-rename-btn"${guildCoins >= renameCost ? "" : " disabled"}>Renomear (${fmtFull(renameCost)} TC)</button>
      <span class="tiny" id="guild-rename-msg"></span>
    </div>
    <p class="gi-manage-hint">Renomear usa ${fmtFull(renameCost)} Tibia Coins do caixa da guild
      (atual: <b>${fmtFull(guildCoins)}</b>) — membros doam na aba GUILD BALANCE.</p>
  </section>` : "";
  const inviteBox = `<div class="guild-invite-box">
      <input id="guild-invite-name" placeholder="Nome do personagem" />
      <button class="sm" id="guild-invite-btn">Convidar</button>
      <span class="tiny" id="guild-invite-msg"></span>
    </div>`;

  let contentHtml = "";
  if (GUILD_UI.tab === "requests" && canManage) {
    contentHtml = `<div class="tiny dim" style="margin-bottom:6px">
      Clique no nome do personagem para ver o perfil antes de aceitar —
      líder e vice-líderes podem aceitar ou recusar.</div>
      <ul class="gi-member-list">${reqs.map((r) => `<li class="gi-member-row">
        <div class="gi-member-name">
          <strong class="guild-profile-link" data-char-profile="${r.character_id}">${guildEsc(r.name)}</strong>
        </div>
        <div class="gi-member-specs">
          <span>${guildEsc(guildVocLabel(r.voc))} · Nv ${r.level}</span>
          <div class="gi-member-actions">
            <button class="gi-act-btn is-promote" data-guild-req-accept="${r.id}" title="Aceitar">✔</button>
            <button class="gi-act-btn is-kick" data-guild-req-decline="${r.id}" title="Recusar">✕</button>
          </div>
        </div>
      </li>`).join("") || `<li class="gi-member-row"><span class="tiny dim">Sem solicitações pendentes.</span></li>`}</ul>`;
  } else if (GUILD_UI.tab === "ranking") {
    const ranked = members.slice().sort((a, b) =>
      (Number(b.contribution) || 0) - (Number(a.contribution) || 0));
    contentHtml = `<ul class="gi-member-list">${ranked.map((m, i) => {
      const row = guildMemberRowHtml(m, { tasks: true });
      return row.replace(`<div class="gi-member-name">`,
        `<span class="gi-member-pos">#${i + 1}</span><div class="gi-member-name">`);
    }).join("") || `<li class="gi-member-row"><span class="tiny dim">Sem membros.</span></li>`}</ul>`;
  } else if (GUILD_UI.tab === "tasks" && isMember) {
    contentHtml = `<div class="tiny dim" style="margin-bottom:6px">
      3 tasks por server save · cada task completada dá <b>+1 EXP</b> e <b>+1 GUILD POINT</b> à guild.</div>
      <div class="guild-task-list">${tasks.map(guildTaskCard).join("") ||
        `<div class="hunt-section-empty">Sem tasks hoje.</div>`}</div>`;
  } else if (GUILD_UI.tab === "hall" && isMember) {
    contentHtml = '<div id="guild-hall-panel"></div>';
  } else if (GUILD_UI.tab === "shop" && isMember) {
    contentHtml = guildShopHtml(g, shop, isLeader, tempShop, insignias);
  } else if (GUILD_UI.tab === "pvp" && isMember) {
    contentHtml = `<div class="guild-balance-head">
        <span>Caixa: <b>${guildGoldFmt(g.balance)}</b></span>
        <span><b>${fmtFull(Number(g.coins) || 0)}</b> Tibia Coins</span>
        <span><b>${insignias}</b> insígnias PvP (sua conta)</span>
      </div>
      <div class="guild-pvp-open">
        <span class="tiny dim">Guerras entre guilds: desafios, calendário, histórico e placar ao vivo.
          Cada batalha rende insígnias PvP (vitória 3 · derrota/empate 1).</span>
        <button class="sm primary" id="guild-open-pvp">Abrir PVP — Guild Wars</button>
      </div>
      <div class="hunt-cat-title" style="margin-top:10px">Loja de boost — insígnias PvP (24h para a guild)</div>
      ${guildTempShopHtml(g, isLeader, tempShop, insignias)}`;
  } else if (GUILD_UI.tab === "balance" && isMember) {
    contentHtml = guildBalanceHtml(g, logTotals, data.accountCoins);
  } else if (GUILD_UI.tab === "history" && isMember) {
    contentHtml = `<div class="guild-log-host">
      <div class="tiny dim" style="padding:8px">Carregando histórico…</div></div>`;
  } else if (GUILD_UI.tab === "manage" && canManage) {
    contentHtml = `${manageBox}${inviteBox}`;
  } else {
    contentHtml = `<ul class="gi-member-list">${members.map((m) => {
      const rank = m.rank, isLeaderRow = rank === "leader", isVice = rank === "vice";
      const acc = typeof sessionAccount === "function" ? sessionAccount() : null;
      const isSelf = acc && Number(m.account_id) === Number(acc.id);
      /* Servidor: líder promove/rebaixa/expulsa não-líderes (e rebaixa
       * outros líderes); vice só expulsa membros comuns. */
      const actions = isLeader
        ? `${!isLeaderRow ? `<button class="gi-act-btn is-promote" data-guild-promote="${m.account_id}"
            title="${isVice ? "Promover a líder" : "Promover a vice-líder"}">★</button>` : ""}
          ${!isSelf && rank !== "member" ? `<button class="gi-act-btn" data-guild-demote="${m.account_id}"
            title="${isLeaderRow ? "Rebaixar a vice-líder" : "Rebaixar a membro"}">▼</button>` : ""}
          ${!isSelf && !isLeaderRow ? `<button class="gi-act-btn is-kick" data-guild-kick="${m.account_id}" title="Expulsar">✕</button>` : ""}`
        : (myRank === "vice" && rank === "member"
          ? `<button class="gi-act-btn is-kick" data-guild-kick="${m.account_id}" title="Expulsar">✕</button>`
          : "");
      return guildMemberRowHtml(m, { tasks: true, actions });
    }).join("") || `<li class="gi-member-row"><span class="tiny dim">Sem membros.</span></li>`}</ul>`;
  }

  const leaveBtn = isMember ? `<button class="sm" id="guild-leave-btn">
      ${myRank === "leader" ? "Sair / passar liderança" : "Sair da guild"}</button>` : "";

  /* Solicitações de entrada agora têm aba própria (só líder/vice). */

  /* Não-membro: botão para pedir entrada (ou cancelar o pedido). */
  const joinBox = !isMember ? `<div class="guild-join-box">
      ${data.myRequest
        ? `<button class="sm" id="guild-req-cancel">Cancelar solicitação</button>
           <span class="tiny dim">Aguardando um líder decidir.</span>`
        : (Number(g.freeSlots) || 0) > 0
          ? `<button class="sm primary" id="guild-req-join">Solicitar entrada na guild</button>`
          : `<span class="tiny dim">Guild sem vagas no momento.</span>`}
      <span class="tiny" id="guild-req-msg"></span>
    </div>` : "";

  root.innerHTML = `<nav class="gi-guild-tabs">${tabs.map((tab) =>
      `<button type="button" class="gi-gtab${GUILD_UI.tab === tab.id ? " is-active" : ""}${tab.id === "requests" && reqs.length ? " has-pending" : ""}${tab.id === "pvp" ? " is-pvp" : ""}"
        data-guild-tab="${tab.id}">${tab.label}</button>`).join("")}</nav>
    <div class="gi-interior-banner">
      <div class="gi-interior-identity">
        <div class="gi-detail-avatar">${guildIconImg(g.icon)}</div>
        <div>
          <h3>${guildEsc(g.name)} — NÍVEL ${g.level}</h3>
          <div class="gi-interior-stats">
            <span>${g.members}/${g.slots} vagas · ${g.freeSlots} livres</span>
            <span class="gi-stat-chip">✨ ${fmtFull(Number(g.exp) || 0)} EXP</span>
            ${isMember ? `<span class="gi-stat-chip is-gold"><img src="assets/item/gold-coin.png" class="coin-gif" alt="" style="width:16px;height:16px;vertical-align:-3px"> ${fmtFull(Number(g.points) || 0)} GP</span>
              <span class="gi-stat-chip is-tc"><img src="assets/ui/coins/tibia-coins.gif" class="coin-gif" alt="" style="width:16px;height:16px;vertical-align:-3px"> ${fmtFull(guildCoins)} TC</span>` : ""}
          </div>
        </div>
      </div>
      ${guildExpBarHtml(g)}
    </div>
    ${contentHtml}
    ${joinBox}
    ${leaveBtn}`;

  const hallPanel = $("#guild-hall-panel");
  if (hallPanel && typeof renderGuildHallPanel === "function") renderGuildHallPanel(hallPanel, g.id);
  if (typeof refreshGuildHallButton === "function") refreshGuildHallButton();

  $$("#guild-manage-icons [data-guild-icon]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const icon = Number(btn.dataset.guildIcon);
      if (icon === Number(g.icon)) return;
      btn.disabled = true;
      const r = await guildApi("POST", "/api/guild/icon",
        { char_id: Number(sessionCharId()), icon });
      btn.disabled = false;
      if (r && r.data) guildToast(r.data.msg);
      loadGuildDetail();
    });
  });
  const renameBtn = $("#guild-rename-btn");
  if (renameBtn) renameBtn.addEventListener("click", async () => {
    const name = (($("#guild-rename-input") || {}).value || "").trim();
    if (!name) return;
    if (typeof confirm === "function" &&
      !confirm(`Renomear a guild para "${name}" por ${renameCost} Tibia Coins do caixa?`)) return;
    renameBtn.disabled = true;
    const r = await guildApi("POST", "/api/guild/rename",
      { char_id: Number(sessionCharId()), name });
    renameBtn.disabled = false;
    const msg = $("#guild-rename-msg");
    if (msg) msg.textContent = (r && r.data && (r.data.msg || r.data.error)) || "Erro ao renomear.";
    if (r && r.data && r.data.ok) loadGuildDetail();
  });
  $$("#guild-modal-list [data-guild-req-accept]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      btn.disabled = true;
      const r = await guildApi("POST", "/api/guild/request-respond",
        { char_id: Number(sessionCharId()), request_id: Number(btn.dataset.guildReqAccept), accept: true });
      if (r && r.data) guildToast(r.data.msg);
      loadGuildDetail();
    });
  });
  $$("#guild-modal-list [data-guild-req-decline]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      btn.disabled = true;
      await guildApi("POST", "/api/guild/request-respond",
        { char_id: Number(sessionCharId()), request_id: Number(btn.dataset.guildReqDecline), accept: false });
      loadGuildDetail();
    });
  });
  const reqJoin = $("#guild-req-join");
  if (reqJoin) reqJoin.addEventListener("click", async () => {
    reqJoin.disabled = true;
    const r = await guildApi("POST", "/api/guild/request-join",
      { char_id: Number(sessionCharId()), guild_id: Number(GUILD_UI.guildId) });
    reqJoin.disabled = false;
    const msg = $("#guild-req-msg");
    if (msg) msg.textContent = (r && r.data && (r.data.msg || r.data.error)) || "Erro.";
    if (r && r.data && r.data.ok) loadGuildDetail();
  });
  const reqCancel = $("#guild-req-cancel");
  if (reqCancel) reqCancel.addEventListener("click", async () => {
    reqCancel.disabled = true;
    const r = await guildApi("POST", "/api/guild/request-cancel",
      { char_id: Number(sessionCharId()), guild_id: Number(GUILD_UI.guildId) });
    if (r && r.data) guildToast(r.data.msg);
    loadGuildDetail();
  });
  $$("#guild-modal-list [data-guild-tab]").forEach((btn) => {
    btn.addEventListener("click", () => { GUILD_UI.tab = btn.dataset.guildTab; loadGuildDetail(); });
  });
  $$("#guild-modal-list [data-guild-kick]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      if (typeof confirm === "function" && !confirm("Expulsar este membro da guild?")) return;
      await guildApi("POST", "/api/guild/kick",
        { char_id: Number(sessionCharId()), member_account_id: Number(btn.dataset.guildKick) });
      loadGuildDetail();
    });
  });
  $$("#guild-modal-list [data-guild-promote]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const r = await guildApi("POST", "/api/guild/promote",
        { char_id: Number(sessionCharId()), member_account_id: Number(btn.dataset.guildPromote) });
      if (r && r.data && !r.data.ok) guildToast(r.data.msg);
      loadGuildDetail();
    });
  });
  $$("#guild-modal-list [data-guild-demote]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const r = await guildApi("POST", "/api/guild/demote",
        { char_id: Number(sessionCharId()), member_account_id: Number(btn.dataset.guildDemote) });
      if (r && r.data && !r.data.ok) guildToast(r.data.msg);
      loadGuildDetail();
    });
  });
  $$("#guild-modal-list [data-guild-buy]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      btn.disabled = true;
      const r = await guildApi("POST", "/api/guild/buy",
        { char_id: Number(sessionCharId()), bonus_id: btn.dataset.guildBuy });
      btn.disabled = false;
      if (r && r.data) guildToast(r.data.msg);
      loadGuildDetail();
    });
  });
  /* Perfil do personagem — clique no nome (membros, ranking, solicitações). */
  $$("#guild-modal-list [data-char-profile]").forEach((el) => {
    el.addEventListener("click", () => {
      if (typeof openPlayerProfile === "function")
        openPlayerProfile(el.dataset.charProfile);
    });
  });
  const openPvpBtn = $("#guild-open-pvp");
  if (openPvpBtn) openPvpBtn.addEventListener("click", () => {
    if (typeof openPvpModal === "function") openPvpModal();
  });
  $$("#guild-modal-list [data-guild-buy-temp]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      btn.disabled = true;
      const r = await guildApi("POST", "/api/guild/buy-temp",
        { char_id: Number(sessionCharId()), bonus_id: btn.dataset.guildBuyTemp });
      btn.disabled = false;
      if (r && r.data) guildToast(r.data.msg);
      guildTopbarSync();
      loadGuildDetail();
    });
  });
  const donateBtn = $("#guild-donate-btn");
  if (donateBtn) donateBtn.addEventListener("click", async () => {
    const amount = Math.max(0, Math.floor(Number((($("#guild-donate-amount") || {}).value) || 0)));
    donateBtn.disabled = true;
    const r = await guildApi("POST", "/api/guild/donate",
      { char_id: Number(sessionCharId()), amount });
    donateBtn.disabled = false;
    const msg = $("#guild-donate-msg");
    if (msg) msg.textContent = (r && r.data && (r.data.msg || r.data.error)) || "Erro ao doar.";
    if (r && r.data && r.data.ok) loadGuildDetail();
  });
  const donateCoinsBtn = $("#guild-donate-coins-btn");
  if (donateCoinsBtn) donateCoinsBtn.addEventListener("click", async () => {
    const amount = Math.max(0, Math.floor(Number((($("#guild-donate-coins-amount") || {}).value) || 0)));
    donateCoinsBtn.disabled = true;
    const r = await guildApi("POST", "/api/guild/donate-coins",
      { char_id: Number(sessionCharId()), amount });
    donateCoinsBtn.disabled = false;
    const msg = $("#guild-donate-coins-msg");
    if (msg) msg.textContent = (r && r.data && (r.data.msg || r.data.error)) || "Erro ao doar.";
    if (r && r.data && r.data.ok) loadGuildDetail();
  });
  if (GUILD_UI.tab === "history") loadGuildLog();
  const invBtn = $("#guild-invite-btn");
  if (invBtn) invBtn.addEventListener("click", async () => {
    const name = ($("#guild-invite-name") || {}).value || "";
    invBtn.disabled = true;
    const r = await guildApi("POST", "/api/guild/invite",
      { char_id: Number(sessionCharId()), invitee_name: name });
    invBtn.disabled = false;
    const msg = $("#guild-invite-msg");
    if (msg) msg.textContent = (r && r.data && (r.data.msg || r.data.error)) || "Erro ao convidar.";
  });
  const leaveBtnEl = $("#guild-leave-btn");
  if (leaveBtnEl) leaveBtnEl.addEventListener("click", async () => {
    const warn = myRank === "leader"
      ? "Sair da guild? A liderança passa ao vice/membro mais antigo (ou a guild é dissolvida se você for o último)."
      : "Sair da guild?";
    if (typeof confirm === "function" && !confirm(warn)) return;
    const r = await guildApi("POST", "/api/guild/leave", { char_id: Number(sessionCharId()) });
    if (typeof guildToast === "function") guildToast(r && r.data && r.data.msg);
    GUILD_UI.view = "list"; GUILD_UI.guildId = null; loadGuildModal();
  });
}

function guildToast(msg) {
  if (!msg) return;
  if (typeof toast === "function") { toast(msg); return; }
  try { console.log("[guild]", msg); } catch (e) {}
}

/* ------------------------- TOPBAR: bônus temporário -------------------------
 * Enquanto houver bônus temporário ativo, o botão GUILD pulsa em amarelo;
 * o tooltip lista os bônus e o tempo restante (sync a cada 30s). */
const GUILD_TEMP_LABELS = { bossLoot: "Boss Loot", exp: "EXP", skill: "Skill/ML", loot: "Loot" };
let _guildTopbarTimer = null;
async function guildTopbarSync() {
  const btn = document.getElementById("btn-guild");
  if (!btn) return;
  if (!guildOnlineMode()) { btn.classList.remove("guild-temp-on"); return; }
  try {
    const r = await guildApi("GET",
      `/api/guild/state?char_id=${encodeURIComponent(sessionCharId())}`);
    const d = r && r.data;
    const temp = (d && d.ok && d.guild && d.guild.tempBonuses) || {};
    const active = Object.keys(temp)
      .map((id) => ({ id, until: Number(temp[id]) || 0 }))
      .filter((t) => t.until > Date.now())
      .sort((a, b) => a.until - b.until);
    if (active.length) {
      btn.classList.add("guild-temp-on");
      btn.title = "Bônus temporário ativo:\n" +
        active.map((t) => `• ${GUILD_TEMP_LABELS[t.id] || t.id} +25% — restam ${guildTimeLeft(t.until)}`).join("\n");
      btn.removeAttribute("data-i18n-title");
    } else {
      btn.classList.remove("guild-temp-on");
      btn.setAttribute("data-i18n-title", "title.guild");
      btn.title = "Guilds — clãs por conta com tasks diárias";
    }
  } catch (e) { /* silencioso — o botão só reflete o último estado conhecido */ }
}
(function guildTopbarWatch() {
  if (_guildTopbarTimer || typeof window === "undefined") return;
  _guildTopbarTimer = setInterval(guildTopbarSync, 30000);
  try { guildTopbarSync(); } catch (e) {}
})();
