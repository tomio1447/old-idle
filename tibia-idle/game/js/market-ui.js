/* market-ui.js — Market player-to-player, fiel ao manual do Tibia (4.3.3).
 *
 * Regras implementadas (guia oficial):
 *  - vendedor usa itens da MOCHILA (o servidor verifica e retira na criação);
 *    comprado vai pro DEPOT/inbox; Tibia Coin é pseudo-item — escrow/entrega
 *    acontecem no SALDO DE COINS da conta, nunca na mochila;
 *  - fee de 2% ao criar oferta (mín 20 gp, máx 1.000.000) pago da CONTA;
 *  - buy offers (oferta de compra) e sell offers (oferta de venda);
 *  - MATCH AUTOMATICO: criar oferta casa com contra-oferta na hora;
 *  - ofertas duram 30 dias (fixo); item/dinheiro voltam ao dono;
 *  - opção ANÔNIMO (não mostra seu nome na oferta);
 *  - aviso em vermelho quando o preço fica 25% acima/abaixo da média;
 *  - banco do market (depósito/saque de gold).
 */
"use strict";

let _mTab = "browse";     // browse | sell | mine | history
let _mQ = "";
let _mCat = "";
let _mTier = "";
let _mSel = null;         // item selecionado p/ vender: {slug, instId?, qty, tier, from}
let _mSellSrc = "bag";    // ofertas de venda saem da mochila
let _mPrice = "";
let _mPriceTc = false;
let _mAnon = false;
let _mBuyPrice = "";
let _mBuyQty = 1;
let _mBuyAnon = false;
let _mMarketT = null;
let _mOffersCache = null;
let _mPendingRefund = {}; // ofertaId -> {slug, inst?, qty} p/ devolver ao cancelar
let _mBank = 0;           // cache do accountGold() no market (compartilhado)
let _mBrowseCat = "all";  // categoria selecionada no browser
let _mBrowseItem = null;  // slug do item selecionado
let _mBrowseView = "sell"; // sell | buy ofertas do item selecionado
let _mBrowseOffers = [];  // ofertas do item selecionado
let _mOfferTierIdx = null;   // slug -> Set<tier> das ofertas ativas (p/ filtro)
let _mTierIdxLoading = false;
let _mBrowseLoading = false;
let _mBrowseLvl = "";     // nível máximo do filtro (vazio = todos)
let _mBrowseVoc = "";     // vocação do filtro (vazio = todas)
let _mBusy = false;

function marketSetBusy(btn, busy) {
  _mBusy = busy;
  if (btn) {
    if (busy && !btn.dataset.origText) btn.dataset.origText = btn.textContent;
    btn.disabled = busy;
    btn.textContent = busy ? "Processando..." : (btn.dataset.origText || btn.textContent);
  }
}

function marketWithLock(btn, fn) {
  if (_mBusy) return;
  marketSetBusy(btn, true);
  Promise.resolve().then(fn).finally(() => marketSetBusy(btn, false));
}

function marketRefreshHeader() {
  _mBank = accountGold();
  const v = typeof ASSET_VERSION !== "undefined" ? ASSET_VERSION : "1";
  const goldEl = $("#m-header-gold");
  const coinsEl = $("#m-header-coins");
  if (goldEl) goldEl.innerHTML = `<img src="assets/item/gold-coin.png?v=${v}" style="width:16px;height:16px;image-rendering:pixelated;vertical-align:middle;margin-right:3px" alt="">${fmtFull(accountGold())}`;
  if (coinsEl) coinsEl.innerHTML = `<img src="assets/ui/coins/tibia-coins.gif?v=${v}" style="width:16px;height:16px;image-rendering:pixelated;vertical-align:middle;margin-right:3px" alt="">${fmtFull(accountCoins())}`;
}

/* Categorias OTC/Canary MarketSystem (MarketCategory.as) */
const MARKET_CAT_LABEL = {
  all: "Todos",
  armors: "Armors",
  amulets: "Amulets",
  boots: "Boots",
  containers: "Containers",
  decoration: "Decoration",
  helmets: "Helmets / Hats",
  legs: "Legs",
  others: "Others",
  rings: "Rings",
  shields: "Shields",
  axes: "Axes",
  clubs: "Clubs",
  distance: "Distance Weapons",
  swords: "Swords",
  wands: "Wands / Rods",
  premium: "Premium Scrolls",
  "tibia-coins": "Tibia Coins",
  imbuements: "Imbuements"
};
const MARKET_CAT_ORDER = Object.keys(MARKET_CAT_LABEL);
const MARKET_BANNED_CATS = new Set(["potions", "runes", "ammunition", "weapons", "valuables", "tools", "food", "decoration"]);

/* Tibia Coin circula no market como item normal (slug pseudo-item), mas o
 * escrow/entrega acontece no SALDO DE COINS da conta — nunca na mochila. */
const MARKET_COIN_SLUG = "tibia-coin";
function marketIsCoinSlug(slug) { return String(slug || "") === MARKET_COIN_SLUG; }

/* Ícone do item no market — TC usa o gif de coins (não existe sprite de item). */
function marketIconHTML(slug, size) {
  const v = typeof ASSET_VERSION !== "undefined" ? ASSET_VERSION : "1";
  if (marketIsCoinSlug(slug))
    return `<img src="assets/ui/coins/tibia-coins.gif?v=${v}" style="width:${size}px;height:${size}px;image-rendering:pixelated" alt="">`;
  return itemImg(slug, size, null, 1);
}

function marketCatLabelHTML(c) {
  if (c === "tibia-coins") {
    const v = typeof ASSET_VERSION !== "undefined" ? ASSET_VERSION : "1";
    return `<img src="assets/ui/coins/tibia-coins.gif?v=${v}" style="width:16px;height:16px;image-rendering:pixelated;vertical-align:middle;margin-right:4px" alt="">Tibia Coins`;
  }
  return MARKET_CAT_LABEL[c] || c;
}

/* Fee oficial: 2% (mín 20, máx 1.000.000) */
function marketFee(price) {
  return Math.max(20, Math.min(1000000, Math.round(price * 0.02)));
}

/* Determina categoria Canary/OTC a partir de GAMEDATA / MARKETDATA */
function marketItemCat(slug) {
  /* Catalisadores de proficiência são vendáveis (oficial: "Others") — sem
   * o override, t:"loot" cairia em "valuables", categoria banida. */
  if (typeof PROF_CATALYSTS !== "undefined" && PROF_CATALYSTS[slug]) return "others";
  const gd = (typeof GAMEDATA !== "undefined" && GAMEDATA.items[slug]) || {};
  const md = (typeof MARKETDATA !== "undefined" && MARKETDATA.items[slug]) || {};
  const t = gd.t || md.t || "";
  const s = gd.s || md.s || "";

  if (t === "armor" || t === "body") {
    if (s === "helmet") return "helmets";
    if (s === "legs") return "legs";
    if (s === "boots") return "boots";
    return "armors";
  }
  if (t === "shield" || s === "shield") return "shields";
  if (t === "accessory") {
    if (s === "ring") return "rings";
    return "amulets";
  }
  if (t === "sword") return "swords";
  if (t === "club") return "clubs";
  if (t === "axe") return "axes";
  if (t === "distance") return "distance";
  if (t === "wand" || t === "magic") return "wands";
  if (t === "ammo" || s === "ammo") return "ammunition";
  if (t === "container" || s === "backpack") return "containers";
  if (t === "imbuement" || s === "imbuement") return "imbuements";
  if (t === "potion" || s === "potion") return "potions";
  if (t === "rune") return "runes";
  if (t === "food") return "food";
  if (t === "tool") return "tools";
  if (t === "decoration") return "decoration";
  if (t === "premium") return "premium";
  if (t === "weapon" && s === "weapon") return "weapons";
  if (t === "ammo" || s === "ammo") return "ammunition";
  if (t === "loot" || t === "valuable") return "valuables";
  return "others";
}

function marketOnline() {
  // v36: o Market SEMPRE abre — com a API configurada usa o servidor P2P;
  // sem API usa o modo LOCAL (market-local.js, ofertas no localStorage).
  return true;
}

function openMarket() {
  const p = G && G.p;
  if (!p) return;
  renderMarket();
}

/* Abre o Market na aba Navegar com o item já selecionado — usado pelo
 * menu de contexto ("Mostrar no market") de bag/pouch/supply stash. */
function openMarketForItem(slug) {
  slug = String(slug || "");
  const p = G && G.p;
  if (!slug || !p) return;
  _mTab = "browse";
  _mBrowseCat = "all";
  _mTier = "";
  _mBrowseLvl = "";
  _mBrowseVoc = "";
  _mQ = marketItemName(slug);
  _mBrowseItem = slug;
  _mBrowseOffers = [];
  renderMarket();
  marketLoadItemOffers(p, slug);
}

/* ---------- itens vendáveis (mochila) ---------- */
function marketBagItems(p) {
  ensureItemInstances(p);
  const out = [];
  for (const inst of p.itemInstances || []) {
    if (!inst || inst.loc !== "bag") continue;
    out.push({ slug: inst.slug, instId: inst.id, qty: 1,
               tier: itemInstanceTier(inst), n: itemName(inst.slug), from: "bag" });
  }
  for (const slug in (p.bag || {})) {
    const n = p.bag[slug];
    if (!n || n <= 0 || itemUsesInstances(slug)) continue;
    out.push({ slug, instId: null, qty: n, tier: 0, n: itemName(slug), from: "bag" });
  }
  return out;
}

/* Aplica o estado de mochila/instância devolvido pelas rotas do market
 * (o servidor retira o item da backpack na criação da oferta). */
function marketApplyEscrowState(d) {
  if (!d) return;
  if (d.instance && typeof accountInstanceApply === "function") {
    accountInstanceApply(d.instance);
    return;
  }
  const p = (typeof G !== "undefined" && G) ? G.p : null;
  if (p) {
    if (d.bag) p.bag = d.bag;
    if (d.itemInstances) p.itemInstances = d.itemInstances;
  }
  if (d.character && typeof accountMergeCharacterCache === "function")
    accountMergeCharacterCache([d.character]);
}

/* Devolve o item ao depot/bag (cancelamento/expiração) — fallback local
 * para quando o servidor não devolveu o estado da mochila. */
function marketRefundItem(p, offerId) {
  const pend = _mPendingRefund[offerId];
  if (!pend || marketIsCoinSlug(pend.slug)) return false;
  if (pend.inst) {
    if (pend.to === "depot") {
      pend.inst.loc = "depot";
      p.depot = p.depot || [];
      p.depot.push(pend.inst.id);
      syncBagCountsFromInstances(p);
    } else {
      putBagItemInstance(p, pend.inst);
    }
  } else if (pend.qty) {
    if (pend.to === "depot") {
      // devolve para o DEPOT (stackável sem instância)
      p.depot = p.depot || [];
      for (let i = 0; i < pend.qty; i++) p.depot.push(pend.slug);
    } else {
      addItem(p, pend.slug, pend.qty);
    }
  }
  delete _mPendingRefund[offerId];
  return true;
}

/* Recebe item comprado no depot/inbox. */
function marketReceiveItem(p, slug, tier, qty) {
  ensureForge(p);
  if (itemUsesInstances(slug)) {
    ensureItemInstances(p);
    for (let i = 0; i < (qty || 1); i++) {
      const inst = { id: nextItemInstanceId(p), slug, loc: "depot", tier: tier || 0 };
      p.itemInstances.push(inst);
      p.depot = p.depot || [];
      p.depot.push(inst.id);
    }
    syncBagCountsFromInstances(p);
  } else {
    p.depot = p.depot || [];
    for (let i = 0; i < (qty || 1); i++) p.depot.push(slug);
  }
}

function marketTimeLeft(offer) {
  if (!offer.expires_at) return "∞";
  const ms = new Date(offer.expires_at).getTime() - Date.now();
  if (ms <= 0) return "expirada";
  const h = Math.floor(ms / 3600000);
  if (h < 48) return h + "h";
  return Math.floor(h / 24) + "d";
}

/* Aviso de oferta injusta: 25% acima/abaixo da média */
function marketUnfair(o) {
  const st = o.stats;
  if (!st || !st.avg || st.count < 3) return null;
  const pct = (o.price - st.avg) / st.avg;
  if (o.kind === "buy" && pct <= -0.25) return "baixo";
  if (o.kind !== "buy" && pct >= 0.25) return "alto";
  return null;
}

/* ---------------------------------------------------------------- render */
function renderMarket() {
  const p = G.p;
  const modal = $("#modal");
  if (!modal) return;

  if (!marketOnline()) {
    $("#modal-body").innerHTML = `
      <div class="panel-title"><b>Market (P2P)</b><span style="flex:1"></span>
        <button class="sm" id="market-close">✕</button></div>
      <div class="panel-body">
        <div class="tiny" style="color:#ff9a6a">O Market player-to-player precisa do
        servidor de contas online (API). Configure <b>tibia-idle-api</b> no
        localStorage e recarregue a página.</div>
      </div>`;
    $("#market-close").addEventListener("click", () => modal.classList.remove("show", "wide"));
    modal.classList.add("show", "wide");
    return;
  }

  const tok = sessionToken();
  // v36: no modo LOCAL (sem API) o token não é exigido — o market usa o
  // personagem atual como conta. Com API, o login continua obrigatório.
  const modoLocal = typeof accountApiConfigured === "function" && !accountApiConfigured();
  if (!tok && !modoLocal) {
    $("#modal-body").innerHTML = `
      <div class="panel-title"><b>Market (P2P)</b><span style="flex:1"></span>
        <button class="sm" id="market-close">✕</button></div>
      <div class="panel-body"><div class="tiny" style="color:#ff9a6a">Faça login na
      sua conta para usar o Market.</div></div>`;
    $("#market-close").addEventListener("click", () => modal.classList.remove("show", "wide"));
    modal.classList.add("show", "wide");
    return;
  }

  // O gold do market passa a ser o account.gold compartilhado (sem banco separado)
  _mBank = accountGold();
  const v = typeof ASSET_VERSION !== "undefined" ? ASSET_VERSION : "1";

  const modalBody = $("#modal-body");
  modalBody.className = "modal panel cidade-modal-shell market-shell";
  modalBody.innerHTML = `
    <div class="panel-title">
      <img src="assets/ui/market/market.png" style="width:20px;height:20px;image-rendering:pixelated">
      <b>Market</b> <span class="tiny dim">player-to-player</span>
      <span style="flex:1"></span>
      <span id="m-header-gold" class="tiny" style="color:#9ce84a;display:inline-flex;align-items:center;gap:3px"><img src="assets/item/gold-coin.png?v=${v}" style="width:16px;height:16px;image-rendering:pixelated" alt="">${fmtFull(accountGold())}</span>
      <span id="m-header-coins" class="tiny" style="color:#ffe680;margin-left:6px;display:inline-flex;align-items:center;gap:3px"><img src="assets/ui/coins/tibia-coins.gif?v=${v}" style="width:16px;height:16px;image-rendering:pixelated" alt="">${fmtFull(accountCoins())}</span>
      <button class="sm" id="market-close">✕</button>
    </div>
    <div class="panel-body">
      <div class="market-tabs">
        <button class="sm ${_mTab === "browse" ? "primary" : ""}" data-mtab="browse">🔍 Navegar</button>
        <button class="sm ${_mTab === "sell" ? "primary" : ""}" data-mtab="sell">💰 Vender</button>
        <button class="sm ${_mTab === "mine" ? "primary" : ""}" data-mtab="mine">📋 Minhas ofertas</button>
        <button class="sm ${_mTab === "history" ? "primary" : ""}" data-mtab="history">🧾 Histórico</button>
        ${typeof renderRmt === "function" ? `<button class="sm ${_mTab === "rmt" ? "primary" : ""}" data-mtab="rmt"><svg width="13" height="13" viewBox="0 0 24 24" style="vertical-align:-2px;margin-right:3px" aria-hidden="true"><path fill="#32BCAD" d="M17.3 9.1c.8 0 1.6.3 2.1.9L22 12l-2.6 2a2.9 2.9 0 0 1-2.1.9h-1.4c-.5 0-1 .2-1.4.6L12 17.6l-2.5-2.5a1.9 1.9 0 0 0-1.4-.6H6.7a2.9 2.9 0 0 1-2.1-.9L2 12l2.6-2a2.9 2.9 0 0 1 2.1-.9h1.4c.5 0 1-.2 1.4-.6L12 4l2.5 2.5c.4.4.9.6 1.4.6h1.4z"/></svg>RMT</button>` : ""}
      </div>
      <div id="market-body" style="height:520px;overflow:auto"></div>
    </div>`;

  $("#market-close").addEventListener("click", () => modal.classList.remove("show", "wide"));
  $$("#modal-body [data-mtab]").forEach((b) =>
    b.addEventListener("click", () => { _mTab = b.dataset.mtab; renderMarket(); }));

  const body = $("#market-body");
  if (_mTab === "rmt" && typeof renderRmt === "function") renderRmt(body);
  else if (_mTab === "sell") renderMarketSell(body, p);
  else if (_mTab === "mine") renderMarketMine(body, p);
  else if (_mTab === "history") renderMarketHistory(body, p);
  else { _mTab = "browse"; renderMarketBrowse(body, p); }

  modal.classList.add("show", "wide");
}

/* Índice slug→tiers das ofertas ativas — o filtro de tier do browse filtra
 * itens que têm OFERTA com tier (catálogo em si não tem tier). */
function marketEnsureTierIdx(body, p) {
  if (_mOfferTierIdx || _mTierIdxLoading || typeof marketOfferTiersIndex !== "function") return;
  _mTierIdxLoading = true;
  marketOfferTiersIndex().then((r) => {
    _mTierIdxLoading = false;
    if (!r || !r.ok) return;
    const idx = {};
    for (const slug in (r.tiers || {})) {
      idx[slug] = new Set((r.tiers[slug] || []).map((t) => Math.max(0, Number(t) || 0)));
    }
    _mOfferTierIdx = idx;
    marketUpdateBrowseList(body, p);
    if (_mBrowseItem) marketUpdateBrowseDetail(body, p);
  });
}

/* Tiers >0 das ofertas ativas do item (via índice), ordenados asc. */
function marketOfferTiersOf(slug) {
  const set = _mOfferTierIdx && _mOfferTierIdx[slug];
  if (!set) return [];
  return [...set].filter((t) => t > 0).sort((a, b) => a - b);
}
/* Badge T# para o canto do ícone — mostra o maior tier anunciado e, no
 * tooltip, todos os tiers com oferta ativa do item. */
function marketTierBadgeHTML(slug) {
  const tiers = marketOfferTiersOf(slug);
  if (!tiers.length) return "";
  return `<span class="tier-badge" title="${tiers.map((t) => "T" + t).join(", ")}" ` +
    `style="position:absolute;top:-4px;right:-4px;font-size:8px;height:14px;min-width:14px;line-height:12px">T${tiers[tiers.length - 1]}</span>`;
}

/* ---------------------------------------------------------- Filtros do browse */
function marketFilteredItems(catalog) {
  const q = _mQ.trim().toLowerCase();
  return catalog.filter((it) => {
    if (_mBrowseCat !== "all" && it.category !== _mBrowseCat) return false;
    if (q && it.name.toLowerCase().indexOf(q) === -1 && it.slug.indexOf(q) === -1) return false;
    if (_mTier) {
      const t = Number(_mTier);
      // filtra pelo tier das OFERTAS ativas do item (catálogo não tem tier);
      // enquanto o índice não carrega, não esconde nada (re-render ao chegar).
      if (_mOfferTierIdx) {
        const set = _mOfferTierIdx[it.slug];
        if (!set) return false;
        if (t === 0 ? !set.has(0) : ![...set].some((x) => x >= t)) return false;
      }
    }
    if (_mBrowseVoc) {
      const voc = _mBrowseVoc.toLowerCase();
      if (voc === "none") {
        if (it.vocs && it.vocs.length) return false;
      } else {
        if (!it.vocs || !it.vocs.some((v) => v.toLowerCase().indexOf(voc) !== -1)) return false;
      }
    }
    if (_mBrowseLvl) {
      const max = Number(_mBrowseLvl);
      if (!Number.isFinite(max) || (it.lvl || 0) > max) return false;
    }
    return true;
  }).sort((a, b) => a.name.localeCompare(b.name));
}

function marketAttachItemRowEvents(body, p) {
  $$("#m-item-rows .m-item-row").forEach((el) => el.addEventListener("click", () => {
    _mBrowseItem = el.dataset.slug;
    marketUpdateBrowseDetail(body, p);
    marketLoadItemOffers(p, _mBrowseItem);
  }));
}

function marketAttachDetailEvents(body, p) {
  const detail = $("#m-detail");
  if (!detail || detail._mDelegated) return;
  detail._mDelegated = true;
  detail.addEventListener("click", (e) => {
    const sellBtn = e.target.closest && e.target.closest("#m-create-sell");
    if (sellBtn) {
      const slug = sellBtn.dataset.slug;
      if (marketIsCoinSlug(slug)) {
        if (accountCoins() <= 0) { toast("Você não tem Tibia Coins na conta"); return; }
        _mSel = { slug, instId: null, qty: accountCoins(), tier: 0, from: "account" };
        _mTab = "sell";
        renderMarket();
        return;
      }
      const bag = (marketBagItems(p) || []).filter((i) => i.slug === slug);
      if (!bag.length) { toast("Você não tem esse item na mochila para vender"); return; }
      const i = bag[0];
      _mSel = { slug, instId: i.instId || null, qty: i.qty || 1, tier: i.tier || 0, from: "bag" };
      _mTab = "sell";
      renderMarket();
      return;
    }
    const buyBtn = e.target.closest && e.target.closest("#m-create-buy");
    if (buyBtn) {
      _mQ = "";
      renderMarketBuyOffer(body, p, buyBtn.dataset.slug);
    }
  });
}

function marketUpdateBrowseList(body, p) {
  if (_mTier) marketEnsureTierIdx(body, p);
  const catalog = marketBuildCatalog();
  const allItems = marketFilteredItems(catalog);
  const MAX_RENDER_ITEMS = 250;
  const totalItems = allItems.length;
  const shownItems = allItems.slice(0, MAX_RENDER_ITEMS);

  const rows = $("#m-item-rows");
  if (rows) rows.innerHTML = shownItems.length ? shownItems.map((it) => marketItemRowHTML(it)).join("") : '<div class="m-empty">Nenhum item</div>';

  const count = $("#m-item-count");
  if (count) count.textContent = `${totalItems} itens · mostrando ${shownItems.length}`;

  const more = rows && rows.nextElementSibling;
  if (more && more.classList.contains("tiny") && more.textContent.indexOf("primeiros") !== -1) {
    more.style.display = totalItems > MAX_RENDER_ITEMS ? "block" : "none";
    more.textContent = totalItems > MAX_RENDER_ITEMS ? `Apenas os ${MAX_RENDER_ITEMS} primeiros são exibidos. Refine a busca/filtro.` : "";
  }

  marketAttachItemRowEvents(body, p);
}

function marketUpdateBrowseDetail(body, p) {
  const catalog = marketBuildCatalog();
  const it = catalog.find((x) => x.slug === _mBrowseItem) || null;
  const detail = $("#m-detail");
  if (detail) detail.innerHTML = marketDetailHTML(it);
  marketAttachDetailEvents(body, p);
}

/* ------------------------------------------------------------- COMPRAR */
/* ------------------------------------------------------------- NAVEGAR / BROWSE (OTC MarketSystem) */
function renderMarketBrowse(body, p) {
  const tok = sessionToken();

  // Catalogo unificado: MARKETDATA (preços) + GAMEDATA (todos os itens)
  const catalog = marketBuildCatalog();
  const cats = MARKET_CAT_ORDER;

  const allItems = marketFilteredItems(catalog);

  const MAX_RENDER_ITEMS = 250;
  const totalItems = allItems.length;
  const shownItems = allItems.slice(0, MAX_RENDER_ITEMS);

  body.innerHTML = `
    <style>
      #market-browse { display:flex; gap:8px; height:100%; overflow:hidden; }
      #m-side {
        width:300px; flex:none; display:flex; flex-direction:column;
        background:#24221e; border:1px solid #16140f; overflow:hidden;
      }
      .m-side-block { padding:6px; border-bottom:1px solid #2a2822; }
      .m-side-block:last-child { border-bottom:none; }
      .m-side-label { font-size:9px; letter-spacing:.5px; text-transform:uppercase; color:#8a8270; margin-bottom:4px; }
      #m-browse-q { width:100%; box-sizing:border-box; padding:5px 7px; background:#1c1a16; color:#c8c0a8; border:1px solid #3a372f; }
      .m-side-cats { max-height:128px; overflow-y:auto; }
      .m-cat { padding:4px 7px; cursor:pointer; color:#c8c0a8; border-radius:2px; font-size:11px; }
      .m-cat:hover { background:rgba(255,255,255,.05); }
      .m-cat.active { background:#2a2618; color:#ffe680; }
      .m-side-filters { display:flex; gap:4px; }
      .m-side-filters select, .m-side-filters input { flex:1; min-width:0; padding:3px; background:#1c1a16; color:#c8c0a8; border:1px solid #3a372f; }
      .m-side-items { flex:1; min-height:0; overflow-y:auto; }
      .m-item-row { display:flex; align-items:center; gap:6px; padding:4px; cursor:pointer; border-bottom:1px solid #2a2822; }
      .m-item-row:hover, .m-item-row.active { background:#2a2618; outline:1px solid #8a7a40; }
      .m-item-row img, .m-item-row .item-sprite { width:24px; height:24px; object-fit:contain; flex:none; }
      .m-item-name { flex:1; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; font-size:12px; }
      .m-item-lv {
        flex:none; font-size:9px; color:#8fd0ff;
        background:rgba(60,90,120,.22); border:1px solid rgba(120,160,200,.3);
        border-radius:3px; padding:0 4px; line-height:14px;
      }
      #m-detail { flex:1; min-width:0; display:flex; flex-direction:column; gap:6px; }
      #m-detail-info { background:#24221e; border:1px solid #16140f; padding:8px; }
      #m-offer-list { flex:1; min-height:0; overflow:hidden; }
      .m-offer-cols { display:flex; gap:8px; height:100%; }
      .m-offer-col { flex:1; min-width:0; min-height:0; display:flex; flex-direction:column; background:#24221e; border:1px solid #16140f; }
      .m-offer-head { display:flex; align-items:center; gap:8px; padding:6px 8px; border-bottom:1px solid #3a372f; }
      .m-offer-title { flex:1; font-size:11px; font-weight:bold; letter-spacing:.4px; text-transform:uppercase; }
      .m-offer-head.buy .m-offer-title { color:#9ce84a; }
      .m-offer-head.sell .m-offer-title { color:#ffe680; }
      .m-offer-scroll { flex:1; min-height:0; overflow-y:auto; padding:2px 4px 4px; }
      .m-offer-col .m-offers-table { table-layout:fixed; font-size:10px; }
      .m-offer-col .m-offers-table th, .m-offer-col .m-offers-table td { padding:4px 3px; }
      .m-offer-col .m-th-seller, .m-offer-col .m-td-seller { width:auto; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
      .m-offer-col .m-th-qty, .m-offer-col .m-td-qty { width:32px; }
      .m-offer-col .m-th-price, .m-offer-col .m-td-price { width:70px; }
      .m-offer-col .m-th-total, .m-offer-col .m-td-total { width:82px; }
      .m-offer-col .m-th-time, .m-offer-col .m-td-time { width:44px; }
      .m-offer-col .m-th-action, .m-offer-col .m-td-action { width:64px; }
      .m-empty { color:#8a8270; font-size:11px; padding:6px; }
      @media (max-width: 940px) {
        #market-browse { flex-direction:column; }
        #m-side { width:100%; max-height:42%; }
        .m-offer-cols { flex-direction:column; }
      }
    </style>
    <div id="market-browse">
      <div id="m-side">
        <div class="m-side-block">
          <input id="m-browse-q" placeholder="Buscar itens..." value="${_mQ}">
        </div>
        <div class="m-side-block m-side-cats">
          <div class="m-side-label">Categorias</div>
          <div id="m-cat-list">${cats.map((c) => `<div class="m-cat ${_mBrowseCat === c ? "active" : ""}" data-mcat="${c}">${marketCatLabelHTML(c)}</div>`).join("")}</div>
        </div>
        <div class="m-side-block">
          <div class="m-side-label">Filtros</div>
          <div class="m-side-filters">
            <select id="m-browse-tier">
              <option value="">Tier</option>
              <option value="0" ${_mTier === "0" ? "selected" : ""}>T0</option>
              <option value="1" ${_mTier === "1" ? "selected" : ""}>T1+</option>
              <option value="5" ${_mTier === "5" ? "selected" : ""}>T5+</option>
            </select>
            <input id="m-browse-lvl" type="number" min="0" placeholder="Lv máx" value="${_mBrowseLvl}">
            <select id="m-browse-voc">
              <option value="">Vocação</option>
              <option value="none" ${_mBrowseVoc === "none" ? "selected" : ""}>Sem vocação</option>
              <option value="knight" ${_mBrowseVoc === "knight" ? "selected" : ""}>Knight</option>
              <option value="paladin" ${_mBrowseVoc === "paladin" ? "selected" : ""}>Paladin</option>
              <option value="druid" ${_mBrowseVoc === "druid" ? "selected" : ""}>Druid</option>
              <option value="sorcerer" ${_mBrowseVoc === "sorcerer" ? "selected" : ""}>Sorcerer</option>
              <option value="monk" ${_mBrowseVoc === "monk" ? "selected" : ""}>Monk</option>
            </select>
          </div>
        </div>
        <div class="m-side-block m-side-items">
          <div id="m-item-count" class="tiny dim" style="padding:3px 0">${totalItems} itens · mostrando ${shownItems.length}</div>
          <div id="m-item-rows">${shownItems.length ? shownItems.map((it) => marketItemRowHTML(it)).join("") : '<div class="m-empty">Nenhum item</div>'}</div>
          ${totalItems > MAX_RENDER_ITEMS ? `<div class="tiny dim" style="padding:4px">Apenas os ${MAX_RENDER_ITEMS} primeiros são exibidos. Refine a busca/categoria.</div>` : ""}
        </div>
      </div>
      <div id="m-detail">${marketDetailHTML(catalog.find((it) => it.slug === _mBrowseItem) || null)}</div>
    </div>`;

  // Eventos categoria
  $$("#m-cat-list .m-cat").forEach((el) => el.addEventListener("click", () => {
    _mBrowseCat = el.dataset.mcat;
    _mBrowseItem = null;
    _mBrowseOffers = [];
    renderMarketBrowse(body, p);
  }));

  // Busca, tier, nível e vocação (não re-renderizam o input, apenas a lista)
  const qInput = $("#m-browse-q");
  if (qInput) qInput.addEventListener("input", (e) => {
    clearTimeout(_mMarketT);
    _mMarketT = setTimeout(() => { _mQ = e.target.value; marketUpdateBrowseList(body, p); }, 150);
  });

  const tierSel = $("#m-browse-tier");
  if (tierSel) tierSel.addEventListener("change", (e) => { _mTier = e.target.value; marketUpdateBrowseList(body, p); });

  const lvlEl = $("#m-browse-lvl");
  if (lvlEl) lvlEl.addEventListener("input", () => {
    _mBrowseLvl = lvlEl.value;
    marketUpdateBrowseList(body, p);
  });

  const vocEl = $("#m-browse-voc");
  if (vocEl) vocEl.addEventListener("change", () => {
    _mBrowseVoc = vocEl.value;
    marketUpdateBrowseList(body, p);
  });

  // Selecionar item (atualiza detalhe sem recriar a barra de busca)
  marketAttachItemRowEvents(body, p);
  // pré-carrega o índice slug→tiers p/ o filtro de tier
  marketEnsureTierIdx(body, p);

  // Criar ofertas / ações no item selecionado
  marketAttachDetailEvents(body, p);

  // Se já houver item selecionado, renderiza ofertas (cached)
  if (_mBrowseItem) marketRenderItemOffers(p, _mBrowseItem);
}

/* ---------- catálogo unificado do MarketSystem ---------- */
function marketBuildCatalog() {
  const md = (typeof MARKETDATA !== "undefined" && MARKETDATA.items) || {};
  const gd = (typeof GAMEDATA !== "undefined" && GAMEDATA.items) || {};
  const out = [];
  const seen = new Set();

  function add(slug, src) {
    if (!slug || seen.has(slug)) return;
    seen.add(slug);
    const g = gd[slug] || {};
    const m = md[slug] || {};
    const name = g.n || m.n || slug.replace(/-/g, " ");
    const tier = Number(m.tier || g.tier || 0);
    const cid = Number(m.cid || g.cid || 0);
    const item = Object.assign({}, g, m, { slug, name, tier, cid });
    item.category = marketItemCat(slug);
    if (MARKET_BANNED_CATS.has(item.category)) return;
    item.price = Number(m.price || g.price || g.sell || 0);
    out.push(item);
  }

  Object.keys(gd).forEach((slug) => add(slug, "g"));
  Object.keys(md).forEach((slug) => add(slug, "m"));
  // pseudo-item: Tibia Coin (escrow/entrega no saldo de coins da conta)
  if (!seen.has(MARKET_COIN_SLUG))
    out.push({ slug: MARKET_COIN_SLUG, name: "Tibia Coin",
      category: "tibia-coins", tier: 0, cid: 0, price: 25000 });
  return out;
}

function marketItemName(slug) {
  if (marketIsCoinSlug(slug)) return "Tibia Coin";
  const gd = (typeof GAMEDATA !== "undefined" && GAMEDATA.items[slug]) || {};
  const md = (typeof MARKETDATA !== "undefined" && MARKETDATA.items[slug]) || {};
  return gd.n || md.n || itemName(slug);
}

function marketItemRowHTML(it) {
  const active = it.slug === _mBrowseItem ? "active" : "";
  const tier = it.tier ? `T${it.tier}` : "";
  const lvl = Number(it.lvl || 0);
  return `<div class="m-item-row ${active}" data-slug="${it.slug}" title="${it.name}">
    <div style="position:relative;flex:none">${marketIconHTML(it.slug, 24)}${marketTierBadgeHTML(it.slug)}</div>
    <span class="m-item-name">${it.name}</span>
    ${tier ? `<span class="tiny dim" style="color:#dab0ff">${tier}</span>` : ""}
    ${lvl > 0 ? `<span class="m-item-lv">Lv ${lvl}</span>` : ""}
  </div>`;
}

function marketDetailHTML(it) {
  if (!it) {
    return `<div style="display:flex;align-items:center;justify-content:center;height:100%;color:#7d7666;font-size:12px">
      Selecione um item à esquerda para ver ofertas
    </div>`;
  }
  const md = (typeof MARKETDATA !== "undefined" && MARKETDATA.items[it.slug]) || {};
  const gd = (typeof GAMEDATA !== "undefined" && GAMEDATA.items[it.slug]) || {};
  const attrs = [];
  if (it.atk) attrs.push(`Atk ${it.atk}`);
  if (it.def) attrs.push(`Def ${it.def}`);
  if (it.lvl) attrs.push(`Lv ${it.lvl}`);
  if (it.vocs && it.vocs.length) attrs.push(it.vocs.slice(0, 2).join("/"));
  if (Number(it.imbSlots) > 0) attrs.push(`${it.imbSlots} imb slot${it.imbSlots > 1 ? "s" : ""}`);
  const price = Number(md.price || gd.sell || 0);
  const offerTiers = marketOfferTiersOf(it.slug);
  const tier = offerTiers.length ? `<span style="color:#dab0ff">${offerTiers.map((t) => "T" + t).join(", ")}</span>` : "";
  const isCoin = marketIsCoinSlug(it.slug);
  return `
    <div id="m-detail-info">
      <div class="row" style="gap:8px;align-items:flex-start;margin-bottom:8px">
        <div style="position:relative">${marketIconHTML(it.slug, 40)}${marketTierBadgeHTML(it.slug)}</div>
        <div style="flex:1;min-width:0">
          <div class="small" style="font-weight:bold;color:#ffe680">${it.name} ${tier}</div>
          <div class="tiny dim">${MARKET_CAT_LABEL[it.category] || it.category}${it.cid ? " · CID " + it.cid : ""}</div>
          ${isCoin ? `<div class="tiny" style="color:#ffe680">Saldo na conta: <b>${fmtFull(accountCoins())} TC</b> · compra/venda altera o saldo da conta direto</div>` : ""}
          ${attrs.length ? `<div class="tiny" style="color:#9ce84a">${attrs.join(" · ")}</div>` : ""}
          <div class="tiny">Preço base: <b>${fmtFull(price)}</b> gp</div>
        </div>
      </div>
    </div>
    <div id="m-offer-list">${_mBrowseLoading ? '<div class="m-empty">Carregando ofertas...</div>' : marketOfferListHTML()}</div>`;
}

function marketOfferRowHTML(o, kind) {
  const tier = o.tier || 0;
  const unfair = marketUnfair(o);
  const price = o.price_tc ? `${fmtFull(o.price)} <span style="color:#ffe680">TC</span>` : `${fmtFull(o.price)} gp`;
  const total = o.price_tc ? `${fmtFull(o.price * o.qty)} <span style="color:#ffe680">TC</span>` : `${fmtFull(o.price * o.qty)} gp`;
  const action = kind === "sell"
    ? `<button class="sm primary" data-mbuy="${o.id}" data-price="${o.price}" data-tc="${o.price_tc ? 1 : 0}">Comprar</button>`
    : `<button class="sm" data-maccept="${o.id}">Vender</button>`;
  const seller = o.seller_name || "Anônimo";
  const rowStyle = unfair ? ' style="color:#ff6a6a"' : '';
  return `<tr${rowStyle}>
    <td class="m-td-seller">${seller}</td>
    <td class="m-td-qty">${o.qty}${tier ? ` <span style="color:#dab0ff">T${tier}</span>` : ""}</td>
    <td class="m-td-price">${price}</td>
    <td class="m-td-total">${total}</td>
    <td class="m-td-time">${marketTimeLeft(o)}</td>
    <td class="m-td-action">${action}</td>
  </tr>`;
}

function marketOffersTableHTML(offers, kind) {
  const empty = kind === "sell" ? "Nenhuma oferta de venda" : "Nenhuma ordem de compra";
  if (!offers.length) return `<div class="m-empty">${empty}</div>`;
  const who = kind === "sell" ? "Vendedor" : "Comprador";
  const rows = offers.map((o) => marketOfferRowHTML(o, kind)).join("");
  return `
    <table class="m-offers-table">
      <thead>
        <tr>
          <th class="m-th-seller">${who}</th>
          <th class="m-th-qty">Qtd</th>
          <th class="m-th-price">Preço</th>
          <th class="m-th-total">Total</th>
          <th class="m-th-time">Resta</th>
          <th class="m-th-action"></th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>`;
}

function marketOfferListHTML() {
  if (!_mBrowseItem || !_mBrowseOffers) return '<div class="m-empty">Selecione um item</div>';
  // o filtro de tier do browse também recorta as ofertas exibidas
  const t = _mTier === "" ? null : Number(_mTier);
  const tierOk = (o) => t === null ? true
    : (t === 0 ? (o.tier || 0) === 0 : (o.tier || 0) >= t);
  const sells = _mBrowseOffers.filter((o) => o.kind === "item" && tierOk(o));
  const buys = _mBrowseOffers.filter((o) => o.kind === "buy" && tierOk(o));
  return `
    <div class="m-offer-cols">
      <div class="m-offer-col">
        <div class="m-offer-head buy">
          <span class="m-offer-title">Ordens de compra</span>
          <button class="sm" id="m-create-buy" data-slug="${_mBrowseItem}">+ Criar ordem de compra</button>
        </div>
        <div class="m-offer-scroll">${marketOffersTableHTML(buys, "buy")}</div>
      </div>
      <div class="m-offer-col">
        <div class="m-offer-head sell">
          <span class="m-offer-title">Ofertas de venda</span>
          <button class="sm primary" id="m-create-sell" data-slug="${_mBrowseItem}">+ Vender algo</button>
        </div>
        <div class="m-offer-scroll">${marketOffersTableHTML(sells, "sell")}</div>
      </div>
    </div>`;
}

async function marketLoadItemOffers(p, slug) {
  _mBrowseLoading = true;
  marketRenderItemOffers(p, slug, true);
  const r = await marketListOffers({ kind: "", slug });
  _mBrowseLoading = false;
  if (!r.ok) { toast(r.msg || "Falha ao carregar ofertas"); _mBrowseOffers = []; }
  else {
    _mBrowseOffers = (r.offers || []).slice().sort((a, b) => {
      if (a.kind === b.kind) return a.price - b.price;
      return (a.kind === "buy" ? -1 : 1);
    });
    // separa e ordena: sell (item) asc, buy desc
    const sells = _mBrowseOffers.filter((o) => o.kind === "item").sort((a, b) => a.price - b.price);
    const buys = _mBrowseOffers.filter((o) => o.kind === "buy").sort((a, b) => b.price - a.price);
    _mBrowseOffers = sells.concat(buys);
  }
  marketRenderItemOffers(p, slug, false);
}

function marketRenderItemOffers(p, slug, loading) {
  if (_mBrowseItem !== slug) return;
  const list = $("#m-offer-list");
  if (!list) return;
  if (loading) list.innerHTML = '<div class="m-empty">Carregando ofertas...</div>';
  else list.innerHTML = marketOfferListHTML();

  // re-atacha eventos dos botões de compra/aceite
  const tok = sessionToken();
  $$("#m-offer-list [data-mbuy]").forEach((b) =>
    b.addEventListener("click", () => marketWithLock(b, async () => {
      const id = b.dataset.mbuy;
      const price = Number(b.dataset.price);
      const priceTc = b.dataset.tc === "1";
      if (priceTc && accountCoins() < price) { toast("Tibia Coins insuficientes"); return; }
      if (!priceTc && _mBank < price) { toast("Ouro insuficiente na conta"); return; }
      const r = await marketBuyOffer({ token: tok, offer_id: id, buyer_name: p.name });
      if (!r.ok) { toast(r.msg || "Falha na compra"); return; }
      const d = r.data;
      const dest = Number(d.coins) > 0 ? "saldo de TC da conta" : "Depot";
      if (d.item) marketReceiveItem(p, d.item.slug, d.item.tier, d.item.qty);
      if (Number.isFinite(Number(d.bank)) || Number.isFinite(Number(d.coinBalance))) { _mBank = Number(d.bank); marketRefreshHeader(); }
      toast(`Comprou <b>${marketItemName(d.item ? d.item.slug : _mBrowseItem)}</b> — foi para o ${dest}`, "level");
      addLog("sell", `Market: comprou de <b>${d.seller_name}</b> por ${fmtFull(d.total || d.price)}${d.price_tc ? " TC" : " gp"} → ${dest}`);
      _mOfferTierIdx = null;
      marketLoadItemOffers(p, slug);
      renderAll && renderAll();
    })));

  $$("#m-offer-list [data-maccept]").forEach((b) =>
    b.addEventListener("click", () => marketWithLock(b, async () => {
      const id = b.dataset.maccept;
      const oferta = (_mBrowseOffers.find((o) => o.id === Number(id))) || {};
      const isCoin = marketIsCoinSlug(oferta.slug);
      const naBag = isCoin
        ? (accountCoins() > 0 ? { slug: oferta.slug, instId: null } : null)
        : (marketBagItems(p) || []).find((i) => i.slug === oferta.slug);
      if (!naBag) { toast(isCoin ? "Você não tem Tibia Coins na conta" : "Você não tem esse item na mochila para vender"); return; }
      const r = await marketBuyOffer({ token: tok, offer_id: id, buyer_name: p.name,
        qty: isCoin ? oferta.qty : 1, inst_id: naBag.instId || undefined });
      if (!r.ok) { toast(r.msg || "Falha"); marketApplyEscrowState(r.data); return; }
      marketApplyEscrowState(r.data);
      if (Number.isFinite(Number(r.data.bank))) { _mBank = Number(r.data.bank); marketRefreshHeader(); }
      toast(`Vendeu <b>${r.data.item ? r.data.item.qty + "x " : ""}${marketItemName(oferta.slug)}</b> por ${fmtFull(r.data.total || r.data.price)} gp`, "level");
      marketLoadItemOffers(p, slug);
      renderAll && renderAll();
    })));
}

/* Modal de "Oferecer compra" (buy offer). */
function renderMarketBuyOffer(body, p, preSlug) {
  const tok = sessionToken();
  const slugVal = preSlug || _mQ || "";
  body.innerHTML = `
    <div class="small dim mb4">Oferecer um preço para comprar (buy offer)</div>
    <div class="row mb4" style="gap:6px">
      <input id="m-bo-slug" placeholder="nome do item (ex: fire sword)" value="${slugVal}"
        style="flex:1;padding:3px 6px;background:#1c1a16;color:#c8c0a8;border:1px solid #3a372f">
    </div>
    <div class="row mb4" style="gap:6px">
      <label class="small dim">Preço unitário</label>
      <input id="m-bo-price" type="number" min="1" value="${_mBuyPrice}" style="width:110px;padding:3px 6px;background:#1c1a16;color:#c8c0a8;border:1px solid #3a372f">
      <label class="small dim">Qtd</label>
      <input id="m-bo-qty" type="number" min="1" value="${_mBuyQty}" style="width:60px;padding:3px 6px;background:#1c1a16;color:#c8c0a8;border:1px solid #3a372f">
    </div>
    <div class="row mb4" style="gap:6px;align-items:center">
      <label class="toggle"><input type="checkbox" id="m-bo-anon" ${_mBuyAnon ? "checked" : ""}> Anônimo</label>
      <span style="flex:1"></span>
      <span class="tiny dim">Taxa 2% (mín 20, máx 1M)</span>
    </div>
    <div class="tiny dim mb4" id="m-bo-fee"></div>
    <button class="primary full" id="m-bo-go">Criar oferta de compra</button>
    <button class="full mt4" id="m-bo-back">Voltar</button>`;
  const slugEl = $("#m-bo-slug");
  const priceEl = $("#m-bo-price");
  const qtyEl = $("#m-bo-qty");
  const anonEl = $("#m-bo-anon");
  const feeEl = $("#m-bo-fee");
  function atualizaFee() {
    const price = Math.floor(Number(priceEl.value) || 0);
    const qty = Math.max(1, Math.floor(Number(qtyEl.value) || 1));
    if (feeEl) feeEl.innerHTML = price > 0
      ? `Total: <b>${fmtFull(price * qty)}</b> gp · Taxa: <b>${fmtFull(marketFee(price))}</b> gp`
      : "";
  }
  priceEl.addEventListener("input", atualizaFee);
  qtyEl.addEventListener("input", atualizaFee);
  atualizaFee();
  const boGo = $("#m-bo-go");
  boGo.addEventListener("click", () => marketWithLock(boGo, async () => {
    const slugTxt = (slugEl.value || "").trim().toLowerCase().replace(/ /g, "-");
    const price = Math.floor(Number(priceEl.value) || 0);
    const qty = Math.max(1, Math.floor(Number(qtyEl.value) || 1));
    if (!slugTxt || price <= 0) { toast("Informe item e preço"); return; }
    const total = price * qty;
    if (_mBank < total) { toast("Ouro insuficiente na conta"); return; }
    const r = await marketCreateOffer({
      token: tok, kind: "buy", slug: slugTxt, tier: 0, qty, price,
      price_tc: 0, seller_name: _mBuyAnon ? "Anônimo" : p.name,
    });
    if (!r.ok) { toast(r.msg || "Falha"); return; }
    if(Number.isFinite(Number(r.bank))){_mBank=Number(r.bank);marketRefreshHeader();}
    if (r.matched) {
      toast(`Oferta casada automaticamente! Comprou por ${fmtFull(r.matched.price)} gp`, "level");
      if (!marketIsCoinSlug(slugTxt))
        marketReceiveItem(p, slugTxt, Number(r.matched.tier) || 0, r.matched.qty || qty);
    } else {
      toast(`Oferta de compra criada (${fmtFull(total)} gp travados)`, "level");
    }
    _mBuyPrice = ""; _mBuyQty = 1;
    renderMarket();
  }));
  $("#m-bo-back").addEventListener("click", () => renderMarket());
}

/* -------------------------------------------------------------- VENDER */
function renderMarketSell(body, p) {
  const tok = sessionToken();
  // itens da MOCHILA de quem cria a oferta (o servidor verifica e retira);
  // Tibia Coin aparece junto, mas o escrow é o saldo de coins da conta
  const itens = marketBagItems(p);
  if (accountCoins() > 0)
    itens.unshift({ slug: MARKET_COIN_SLUG, instId: null, qty: accountCoins(),
                    tier: 0, n: "Tibia Coin", from: "account" });
  const sel = _mSel;
  const selItem = sel ? itens.find((i) => sel.instId ? i.instId === sel.instId : (i.from === sel.from && i.slug === sel.slug)) : null;
  const selIsCoin = selItem && marketIsCoinSlug(selItem.slug);

  body.innerHTML = `
    <div class="small dim mb4">Venda itens da sua <b>mochila</b> — o item sai da backpack de quem cria a oferta. <b>Tibia Coin</b> sai do saldo da conta.</div>
    <div class="list mb4" style="max-height:260px" id="m-sell-items">
      ${itens.length ? itens.map((i) => {
        const isSel = selItem && ((sel.instId && i.instId === sel.instId) || (!sel.instId && !i.instId && i.slug === sel.slug));
        return `<div class="shop-row ${isSel ? "selected" : ""}" data-sell-item="${i.slug}" ${i.instId ? `data-sell-inst="${i.instId}"` : ""} data-sell-qty="${i.qty}" data-sell-tier="${i.tier}">
          <div style="position:relative">${marketIconHTML(i.slug, 24)}
            ${i.tier ? `<span class="tier-badge" style="position:absolute;top:-2px;right:-2px;font-size:7px;height:11px;min-width:11px;line-height:10px">T${i.tier}</span>` : ""}</div>
          <div style="flex:1;min-width:0"><div class="small">${i.n}</div>
            <div class="tiny dim">${i.from === "account" ? "Saldo da conta" : "Mochila"} · ${i.instId ? "único" : i.qty + "x"}${i.tier ? " · T" + i.tier : ""}</div></div>
        </div>`;
      }).join("") : '<div class="tiny dim">Mochila vazia — coloque itens na backpack para vender.</div>'}
    </div>
    ${selItem ? `
      <div class="row mb4" style="gap:6px;align-items:center">
        <span class="small">${selItem.n}${selItem.tier ? " · T" + selItem.tier : ""}</span>
        ${selIsCoin ? `<label class="small dim">Qtd</label>
          <input id="m-sell-qty" type="number" min="1" max="${selItem.qty}" value="${selItem.qty}" style="width:80px;padding:3px 6px;background:#1c1a16;color:#c8c0a8;border:1px solid #3a372f">` : ""}
      </div>
      <div class="row mb4" style="gap:6px">
        <label class="small dim">Preço unitário</label>
        <input id="m-sell-price" type="number" min="1" value="${_mPrice}" style="width:110px;padding:3px 6px;background:#1c1a16;color:#c8c0a8;border:1px solid #3a372f">
        ${selIsCoin ? "" : `<label class="toggle" title="Cobrar em Tibia Coins"><input type="checkbox" id="m-sell-tc" ${_mPriceTc ? "checked" : ""}> TC</label>`}
        <label class="toggle" title="Não mostrar seu nome"><input type="checkbox" id="m-sell-anon" ${_mAnon ? "checked" : ""}> Anônimo</label>
      </div>
      <div class="tiny dim mb4" id="m-sell-fee"></div>
      <button class="primary full" id="m-sell-go">Vender no Market (30 dias)</button>
    ` : '<div class="tiny dim">Escolha um item da mochila acima.</div>'}
    <div class="tiny dim mt8">Oferta dura 30 dias · taxa de 2% (mín 20, máx 1M) paga da conta · ao expirar/cancelar o item volta à mochila.</div>`;

  $$("#m-sell-items [data-sell-item]").forEach((row) =>
    row.addEventListener("click", () => {
      _mSel = {
        slug: row.dataset.sellItem,
        instId: row.dataset.sellInst || null,
        qty: Number(row.dataset.sellQty || 1),
        tier: Number(row.dataset.sellTier || 0),
        from: "bag",
      };
      _mPrice = "";
      renderMarketSell(body, p);
    }));
  const priceEl = $("#m-sell-price");
  const feeEl = $("#m-sell-fee");
  if (priceEl) priceEl.addEventListener("input", (e) => {
    _mPrice = e.target.value;
    const price = Math.floor(Number(e.target.value) || 0);
    if (feeEl) feeEl.innerHTML = price > 0 ? `Taxa (2%): <b>${fmtFull(marketFee(price))}</b> gp` : "";
  });
  const tcEl = $("#m-sell-tc");
  if (tcEl) tcEl.addEventListener("change", (e) => { _mPriceTc = e.target.checked; });
  const anonEl = $("#m-sell-anon");
  if (anonEl) anonEl.addEventListener("change", (e) => { _mAnon = e.target.checked; });
  const go = $("#m-sell-go");
  if (go) go.addEventListener("click", () => marketWithLock(go, async () => {
    const price = Math.floor(Number(_mPrice) || 0);
    if (price <= 0) { toast("Informe um preço"); return; }
    const fee = marketFee(price);
    if (_mBank < fee) { toast("Ouro insuficiente na conta para a taxa (2%)"); return; }
    const isCoin = marketIsCoinSlug(selItem.slug);
    const qtyEl = $("#m-sell-qty");
    const qty = selItem.instId ? 1
      : isCoin ? Math.min(Math.max(0, Math.floor(Number(qtyEl && qtyEl.value) || 0)), accountCoins())
      : selItem.qty;
    if (qty <= 0) { toast(isCoin ? "Informe a quantidade de TC" : "Quantidade inválida"); return; }
    // inst local p/ refund legado (quando o servidor não devolve estado)
    const instLocal = selItem.instId && typeof findItemInstance === "function"
      ? findItemInstance(p, selItem.instId) : null;
    const r = await marketCreateOffer({
      token: tok, kind: "item", slug: selItem.slug, tier: selItem.tier || 0,
      inst_id: selItem.instId || undefined,
      qty, price, price_tc: (!isCoin && _mPriceTc) ? 1 : 0,
      seller_name: _mAnon ? "Anônimo" : p.name,
    });
    if (!r.ok) { toast(r.msg || "Falha ao vender"); marketApplyEscrowState(r.data); return; }
    marketApplyEscrowState(r.data);
    // o servidor já fez o escrow (mochila ou saldo de coins); guarda refund só de itens
    if (!isCoin)
      _mPendingRefund[r.offer.id] = { slug: selItem.slug, inst: instLocal,
        qty: (r.offer && r.offer.qty) || qty, to: "bag" };
    if(Number.isFinite(Number(r.bank))){_mBank=Number(r.bank);marketRefreshHeader();}
    if (r.matched) {
      toast(`Vendido na hora por ${fmtFull(r.matched.price)} gp! (match automático)`, "level");
    } else {
      toast(`Oferta criada: <b>${isCoin ? qty + "x " : ""}${selItem.n}</b> por ${fmtFull(price)}${!isCoin && _mPriceTc ? " TC" : " gp"} (30d)`, "level");
    }
    addLog("sell", `Market: ofertou <b>${selItem.n}</b> por ${fmtFull(price)}${!isCoin && _mPriceTc ? " TC" : " gp"}`);
    _mSel = null; _mPrice = "";
    _mOfferTierIdx = null; // nova oferta pode mudar o índice de tiers
    renderMarket();
    renderAll && renderAll();
  }));
}

/* -------------------------------------------------------- MINHAS OFERTAS */
function renderMarketMine(body, p) {
  const tok = sessionToken();
  body.innerHTML = '<div class="tiny dim">Carregando...</div>';
  marketMineOffers(tok).then((r) => {
    if (!r.ok) { body.innerHTML = `<div class="tiny" style="color:#ff9a6a">${r.msg || "Falha"}</div>`; return; }
    const ofertas = r.offers || [];
    if (!ofertas.length) { body.innerHTML = '<div class="tiny dim">Você não tem ofertas.</div>'; return; }
    body.innerHTML = `<div class="list" style="max-height:420px">` + ofertas.map((o) => {
      const status = o.status === "active" ? `<span style="color:#9ce84a">ativa · ${marketTimeLeft(o)}</span>`
        : o.status === "sold" ? `<span style="color:#ffe680">vendida</span>`
        : o.status === "cancelled" ? `<span style="color:#ff9a6a">cancelada</span>`
        : `<span style="color:#ff9a6a">expirada</span>`;
      const nome = o.kind === "coins" ? (o.qty + " Tibia Coins")
        : o.kind === "buy" ? "Comprar " + marketItemName(o.slug) + (o.tier ? " T" + o.tier : "")
        : marketItemName(o.slug) + (o.tier ? " T" + o.tier : "");
      return `<div class="shop-row">
        <div style="flex:1;min-width:0">
          <div class="small">${nome}</div>
          <div class="tiny dim">${status} · ${o.price_tc ? '<img src="assets/ui/coins/tibia-coins.gif" class="coin-gif" alt="TC" style="width:12px;height:12px;vertical-align:-1px"> ' + fmtFull(o.price) : fmtFull(o.price) + " gp"} × ${o.qty}</div>
        </div>
        ${o.status === "active" ? `<button class="sm danger" data-mcancel="${o.id}">Cancelar</button>` : ""}
      </div>`;
    }).join("") + `</div>`;
    $$("#market-body [data-mcancel]").forEach((b) =>
      b.addEventListener("click", () => marketWithLock(b, async () => {
        const id = b.dataset.mcancel;
        const r = await marketCancelOffer(tok, id);
        if (!r.ok) { toast(r.msg || "Falha"); marketApplyEscrowState(r.data || r); return; }
        // servidor devolveu o item à mochila? aplica o estado; senão, refund local
        if (r.refunded || (r.data && (r.data.instance || r.data.bag))) {
          marketApplyEscrowState(r.data || r);
          delete _mPendingRefund[id];
        } else {
          marketRefundItem(p, id);
        }
        if(Number.isFinite(Number(r.bank))){_mBank=Number(r.bank);marketRefreshHeader();}
        _mOfferTierIdx = null;
        toast(`Oferta cancelada — ${Number(r.refundCoins) > 0 ? "TC devolvidos à conta" : "devolvido à mochila"}`, "level");
        renderMarket();
        renderAll && renderAll();
      })));
  });
}

/* ---------------------------------------------------------- HISTÓRICO */
/* Busca o histórico de trades (últimos 600): com API usa o servidor
 * (GET /api/market/history); no modo local lê do localStorage. */
async function marketHistoryFetcher(limit) {
  if (typeof accountApiConfigured === "function" && accountApiConfigured()) {
    try {
      const r = await _api("GET", "/api/market/history?limit=" + (limit || 100), null, sessionToken());
      return r.data.ok ? { ok: true, history: r.data.history || [] } : { ok: false, msg: r.data.msg };
    } catch (e) { return { ok: false, msg: "Falha ao buscar histórico" }; }
  }
  // modo local: lê do localStorage (market-local.js)
  try {
    const raw = localStorage.getItem("tibia-idle-market-local-v1");
    const d = raw ? JSON.parse(raw) : null;
    return { ok: true, history: (d && d.history) || [] };
  } catch (e) { return { ok: true, history: [] }; }
}

function renderMarketHistory(body, p) {
  body.innerHTML = '<div class="tiny dim">Carregando histórico...</div>';
  marketHistoryFetcher(200).then((r) => {
    if (!r.ok) { body.innerHTML = `<div class="tiny" style="color:#ff9a6a">${r.msg || "Falha"}</div>`; return; }
    const hist = r.history || [];
    if (!hist.length) {
      body.innerHTML = '<div class="tiny dim">Nenhuma transação ainda — compre ou venda no Market.</div>';
      return;
    }
    body.innerHTML = `<div class="small dim mb4">Últimas ${hist.length} transações (guia 4.3.3)</div>
      <div class="list" style="max-height:420px">` + hist.map((h) => {
      const nome = h.kind === "coins"
        ? (h.qty + " Tibia Coins")
        : marketItemName(h.slug || "?") + (h.tier ? " T" + h.tier : "");
      const preco = h.price_tc ? '<img src="assets/ui/coins/tibia-coins.gif" class="coin-gif" alt="TC" style="width:12px;height:12px;vertical-align:-1px"> ' + fmtFull(h.price) : fmtFull(h.price) + " gp";
      const quando = h.created_at ? new Date(h.created_at).toLocaleString() : "";
      return `<div class="shop-row">
        <div style="flex:1;min-width:0">
          <div class="small">${nome} <span class="dim">× ${h.qty}</span></div>
          <div class="tiny dim">${h.seller_name || "?"} → ${h.buyer_name || "?"} · ${quando}</div>
        </div>
        <span class="tiny" style="color:#ffe680">${preco}</span>
      </div>`;
    }).join("") + `</div>`;
  });
}
