/*
 * forge-ui.js — UI da Exaltation Forge e Depot
 *
 * Refactor completo do subsistema visual para:
 *   - corrigir o arquivo quebrado/sintaticamente inválido;
 *   - separar Forge e Depot;
 *   - refletir as regras oficiais (Fusion / Transfer / Convergence);
 *   - manter compatibilidade com a Exaltation Box legada sem acoplar a Forge.
 */
"use strict";

function forgeModalRoot() { return $("#modal"); }
function forgeModalBody() { return $("#modal-body"); }

function forgeOpenModal(html, wide2) {
  var modal = forgeModalRoot();
  var body = forgeModalBody();
  if (!modal || !body) return;
  if (typeof hideContextMenu === 'function') hideContextMenu();
  if (typeof hideTip === 'function') hideTip();
  if (typeof clearCityModalShells === 'function') clearCityModalShells(body);
  body.innerHTML = html;
  if (modal) modal.classList.toggle("forge-modal-shell", String(html || "").indexOf("forge-client") !== -1);
  if (wide2) {
    document.body.classList.add("modal-wide2", "wide");
    document.body.dataset.modalWide2 = "1";
  } else {
    document.body.classList.remove("modal-wide2", "wide");
    document.body.dataset.modalWide2 = "";
  }
  modal.classList.add("show");
  modal.classList.toggle("wide", !!wide2);
}

function forgeCloseModal() {
  var modal = forgeModalRoot();
  if (!modal) return;
  modal.classList.remove("show", "wide", "forge-modal-shell");
  if (typeof hideContextMenu === 'function') hideContextMenu();
  if (typeof hideTip === 'function') hideTip();
  if (typeof clearCityModalShells === 'function') clearCityModalShells(forgeModalBody());
  document.body.classList.remove("modal-wide2", "wide");
  document.body.dataset.modalWide2 = "";
}

function forgeResourceSummaryHtml(p) {
  ensureForge(p);
  var cap = p.dustLimit || 100;
  return '<div class="forge-client-res-inline">'
    + '<span>' + forgeResourceImg('dust', 14) + '<b>Dust</b> ' + fmtFull(p.dust || 0) + '/' + fmtFull(cap) + '</span>'
    + '<span>' + forgeResourceImg('sliver', 14) + '<b>Slivers</b> ' + fmtFull(p.slivers || 0) + '</span>'
    + '<span>' + forgeResourceImg('exalted-core', 14) + '<b>Exalted Cores</b> ' + fmtFull(p.exaltedCores || 0) + '</span>'
    + '</div>';
}

function forgeClientTabHtml() {
  var tabs = [
    { id: 'fusion', label: 'Fusion', cls: 'fusion' },
    { id: 'convergence', label: 'Convergence', cls: 'convergence' },
    { id: 'transfer', label: 'Transfer', cls: 'transfer' },
    { id: 'conversion', label: 'Conversion', cls: 'conversion' },
    { id: 'history', label: 'History', cls: 'history' },
  ];
  var html = '<div class="forge-client-tabs">';
  for (var i = 0; i < tabs.length; i++) {
    var t = tabs[i];
    html += '<button class="forge-client-tab' + (FORGE_UI.mode === t.id ? ' active' : '')
      + '" data-forge-mode="' + t.id + '">'
      + '<span class="forge-client-tab-icon ' + t.cls + '"></span>'
      + '<span>' + t.label + '</span></button>';
  }
  return html + '</div>';
}

function forgeClientItemTile(slug, count, cls, attrs, size, tier) {
  if (!slug) return '<div class="forge-client-slot empty ' + (cls || '') + '" ' + (attrs || '') + '></div>';
  var badge = count ? '<span class="forge-client-count">' + count + '</span>' : '';
  var tierBadge = tier > 0 ? '<span class="forge-client-tier-badge">' + tier + '</span>' : '';
  return '<div class="forge-client-slot ' + (cls || '') + '" ' + (attrs || '') + '>'
    + itemImg(slug, size || 34) + badge + tierBadge + '</div>';
}

/* Tile de RECURSO da forja com o sprite OFICIAL animado da TibiaWiki
 * (Dust.gif / Sliver.gif / Exalted_Core.gif) — a versão estática PNG do
 * mystic-dust foi removida com a chegada do Canary. */
function forgeClientResourceTile(slug, count, cls, size) {
  var sz = size || 34;
  var badge = count ? '<span class="forge-client-count">' + count + '</span>' : '';
  return '<div class="forge-client-slot ' + (cls || '') + '" title="' +
    ((GAMEDATA.items[slug] && GAMEDATA.items[slug].n) || slug) + '">'
    + '<img class="item-sprite" src="assets/item/' + slug + '.gif" alt="" '
    + 'style="width:' + sz + 'px;height:' + sz + 'px">' + badge + '</div>';
}

/* <img> pequeno do recurso para as linhas de conversão/carteira. */
function forgeResourceImg(slug, size) {
  var sz = size || 14;
  return '<img class="item-sprite" src="assets/item/' + slug + '.gif" alt="" '
    + 'style="width:' + sz + 'px;height:' + sz + 'px;vertical-align:-3px;margin-right:4px">';
}

function forgeClientItemListHtml(p) {
  var items = forgeBagItems(p);
  if (!items.length) {
    FORGE_UI.slug = null;
    return '<div class="forge-client-empty">No eligible items in backpack.</div>';
  }
  if (!FORGE_UI.slug || !items.some(function(e) { return e.ref === FORGE_UI.slug; })) {
    FORGE_UI.slug = items[0].ref;
  }
  var html = '<div class="forge-client-item-grid">';
  for (var i = 0; i < items.length; i++) {
    var e = items[i];
    var same = forgeBagInstanceRefs(p, e.slug, e.currentTier).length;
    html += forgeClientItemTile(e.slug, same > 1 ? same : '', e.ref === FORGE_UI.slug ? 'sel' : '',
      'data-forge-ref="' + e.ref + '" title="' + e.it.n + ' - ' + (e.currentTier ? ('T' + e.currentTier) : 'T0') + '"', 34, e.currentTier);
  }
  return html + '</div>';
}

function forgeClientTierPreview(info) {
  var next = info ? Math.min((info.tier || 0) + 1, info.maxTier || 0) : 0;
  var itemSlug = info ? info.slug : null;
  var tierClass = next ? forgeTierClassForValue(next) : '';
  return '<div class="forge-client-tier-preview">'
    + '<div class="forge-client-equip-slot ' + tierClass + '">'
    + (itemSlug ? itemImg(itemSlug, 38) : '')
    + (next ? '<span class="forge-client-tier-badge">' + next + '</span>' : '')
    + '</div>'
    + '</div>';
}

function forgeClientCostValue(value, cls) {
  return '<span class="forge-client-cost ' + (cls || '') + '">' + value + '</span>';
}

function renderForgeFusionPanel(p, ref) {
  var info = ref ? forgeItemSummary(p, ref) : null;
  var useCore = !!FORGE_UI.useCore;
  var chk = info ? forgeCanFuse(p, ref, useCore) : { ok: false, msg: 'Select an item for fusion.' };
  var gold = info ? forgeFusionGoldCost(info.slug, info.tier) : 0;
  var haveGold = typeof accountGold === "function" ? accountGold() : (p.gold || 0);
  var sameTier = info ? forgeBagInstanceRefs(p, info.slug, info.tier).length : 0;
  var dustOk = (p.dust || 0) >= FORGE_FUSION.dustCost;
  var coreOk = (p.exaltedCores || 0) >= 1;
  var canUpgrade = info && (info.tier || 0) < (info.maxTier || 0);
  var effect = info && canUpgrade ? forgeEffectForSlot(info.slot, info.tier + 1, p) : null;
  var success = useCore ? FORGE_FUSION.successPctCore : FORGE_FUSION.successPct;
  var tierLoss = useCore ? FORGE_FUSION.failPenaltyProtectPct : 100;

  return ''
    + '<div class="forge-client-section-title">Select Item For Fusion</div>'
    + '<div class="forge-client-select-row">'
    +   '<div class="forge-client-item-list">' + forgeClientItemListHtml(p) + '</div>'
    +   '<div class="forge-client-arrows"><span></span><span></span><span></span></div>'
    +   forgeClientTierPreview(info)
    + '</div>'
    + '<div class="forge-client-section-title">Further Items Needed For Fusion</div>'
    + '<div class="forge-client-further">'
    +   '<div class="forge-client-need-icons">'
    +     forgeClientItemTile(info ? info.slug : null, info ? (sameTier + '/2') : '', sameTier >= 2 ? 'ok' : 'bad', '', 38)
    +     forgeClientResourceTile('dust', info ? ((p.dust || 0) + '/' + FORGE_FUSION.dustCost) : '', dustOk ? 'ok' : 'bad', 34)
    +   '</div>'
    +   '<div class="forge-client-rates">'
    +     '<div class="forge-client-rate-row"><span>Success Rate:</span><b class="red">' + success + '%</b></div>'
    +     '<button class="forge-client-mini-btn' + (useCore ? ' active' : '') + '" data-forge-core="1">Improve to 65% ' + forgeResourceImg('exalted-core', 12) + '<span>1</span></button>'
    +     '<div class="forge-client-rate-row"><span>Tier Loss:</span><b class="red">' + tierLoss + '%</b></div>'
    +     '<button class="forge-client-mini-btn' + (useCore ? ' active' : '') + '" data-forge-core="1">Reduce to 50% ' + forgeResourceImg('exalted-core', 12) + '<span>1</span></button>'
    +   '</div>'
    +   '<div class="forge-client-arrows one"><span></span></div>'
    +   '<div class="forge-client-result-box">'
    +     '<div class="forge-client-ghost-icons">'
    +       forgeClientItemTile(info ? info.slug : null, '', '', '', 30)
    +       forgeClientItemTile(info ? info.slug : null, '', '', '', 30)
    +     '</div>'
    +     forgeClientCostValue(fmtFull(gold), gold ? (haveGold >= gold ? 'green' : 'red') : '')
    +     '<button class="forge-client-action" id="forge-fuse-apply"' + (chk.ok ? '' : ' disabled') + '>Fuse</button>'
    +   '</div>'
    + '</div>'
    + '<div class="forge-client-desc">'
    +   '<p>The aim of a fusion is to increase the tier of an item. <span class="info-dot">i</span></p>'
    +   '<p>The classification of an item defines its maximum tier. <span class="info-dot">i</span></p>'
    +   '<p>If two items are fused, you can spend exaltation cores. <span class="info-dot">i</span></p>'
    +   '<p>Items with a tier grant unique bonuses. <span class="info-dot">i</span></p>'
    +   (effect ? '<p class="forge-client-effect">Next: ' + effect.text + '</p>' : '')
    +   (!chk.ok ? '<p class="forge-client-warning">' + chk.msg + '</p>' : '')
    + '</div>';
}

function renderForgeTransferPanel(p, donorRef) {
  var donor = donorRef ? forgeItemSummary(p, donorRef) : null;
  var targets = donor ? forgeTransferTargets(p, donorRef) : [];
  if (!FORGE_UI.targetSlug || !targets.some(function(t) { return t.ref === FORGE_UI.targetSlug; })) {
    FORGE_UI.targetSlug = targets.length ? targets[0].ref : null;
  }
  var targetInfo = FORGE_UI.targetSlug ? forgeItemSummary(p, FORGE_UI.targetSlug) : null;
  var chk = targetInfo ? forgeCanTransfer(p, donorRef, FORGE_UI.targetSlug) : { ok: false, msg: 'No valid target available.' };
  var gold = donor ? forgeTransferGoldCost(donor.slug, donor.tier) : 0;
  var haveGold = typeof accountGold === "function" ? accountGold() : (p.gold || 0);
  var htmlTargets = '<div class="forge-client-target-grid">';
  for (var i = 0; i < targets.length; i++) {
    var t = targets[i];
    htmlTargets += forgeClientItemTile(t.slug, '', FORGE_UI.targetSlug === t.ref ? 'sel' : '',
      'data-transfer-target="' + t.ref + '" title="' + t.it.n + '"', 34);
  }
  // FIX: quando não há alvo, o target-grid precisa fechar — antes o </div>
  // faltava e o painel "Further Items" caía DENTRO do select-row (grade
  // 60px), estourando a janela da transfer.
  htmlTargets += targets.length ? '</div>' : '<div class="forge-client-empty">No target item without tier.</div></div>';
  return ''
    + '<div class="forge-client-section-title">Select Item For Transfer</div>'
    + '<div class="forge-client-select-row transfer">'
    +   '<div class="forge-client-item-list">' + forgeClientItemListHtml(p) + '</div>'
    +   '<div class="forge-client-arrows"><span></span><span></span><span></span></div>'
    +   '<div class="forge-client-item-list targets">' + htmlTargets + '</div>'
    + '</div>'
    + '<div class="forge-client-section-title">Further Items Needed For Transfer</div>'
    + '<div class="forge-client-further transfer">'
    +   '<div class="forge-client-need-icons">'
    +     forgeClientResourceTile('dust', (p.dust || 0) + '/' + FORGE_TRANSFER.dustCost, (p.dust || 0) >= FORGE_TRANSFER.dustCost ? 'ok' : 'bad', 34)
    +     forgeClientResourceTile('exalted-core', '1', (p.exaltedCores || 0) >= 1 ? 'ok' : 'bad', 34)
    +   '</div>'
    +   '<div class="forge-client-rates wide">'
    +     '<div class="forge-client-rate-row"><span>Donor:</span><b>' + (donor ? donor.name + ' T' + donor.tier : '-') + '</b></div>'
    +     '<div class="forge-client-rate-row"><span>Target:</span><b>' + (targetInfo ? targetInfo.name : '-') + '</b></div>'
    +     '<div class="forge-client-rate-row"><span>Result Tier:</span><b class="red">T' + (donor ? Math.max(0, donor.tier - 1) : 0) + '</b></div>'
    +   '</div>'
    +   '<div class="forge-client-result-box">'
    +     forgeClientCostValue(fmtFull(gold), gold ? (haveGold >= gold ? 'green' : 'red') : '')
    +     '<button class="forge-client-action" id="forge-transfer-apply"' + (chk.ok ? '' : ' disabled') + '>Transfer</button>'
    +   '</div>'
    + '</div>'
    + '<div class="forge-client-desc">'
    +   '<p>Transfer moves a tier from the donor to a clean item of the same classification.</p>'
    +   '<p>The target receives donor tier minus one.</p>'
    +   (!chk.ok ? '<p class="forge-client-warning">' + chk.msg + '</p>' : '')
    + '</div>';
}

/* Grid genérico de itens da forja (lista de seleção ou de alvos). */
function forgeClientItemGridHtml(entries, selRef, dataAttr, emptyMsg) {
  if (!entries || !entries.length) {
    return '<div class="forge-client-target-grid"><div class="forge-client-empty">' + emptyMsg + '</div></div>';
  }
  var html = '<div class="forge-client-target-grid">';
  for (var i = 0; i < entries.length; i++) {
    var e = entries[i];
    html += forgeClientItemTile(e.slug, '', e.ref === selRef ? 'sel' : '',
      dataAttr + '="' + e.ref + '" title="' + e.it.n + ' - ' + (e.currentTier ? 'T' + e.currentTier : 'T0') + '"', 34, e.currentTier);
  }
  return html + '</div>';
}

/* ---------- Convergence (WU23 — itens classificação 4) ---------- */
function renderForgeConvergencePanel(p) {
  var convMode = FORGE_UI.convMode === 'transfer' ? 'transfer' : 'fusion';
  return '<div class="forge-client-conv-toggle">'
    + '<button class="forge-client-mini-btn' + (convMode === 'fusion' ? ' active' : '') + '" data-conv-mode="fusion">Convergence Fusion</button>'
    + '<button class="forge-client-mini-btn' + (convMode === 'transfer' ? ' active' : '') + '" data-conv-mode="transfer">Convergence Transfer</button>'
    + '</div>'
    + (convMode === 'transfer' ? renderForgeConvTransferPanel(p) : renderForgeConvFusionPanel(p));
}

function renderForgeConvFusionPanel(p) {
  var bag4 = forgeBagItems(p).filter(function(e) { return e.cls === 4; });
  var info = FORGE_UI.slug ? forgeItemSummary(p, FORGE_UI.slug) : null;
  if (!info || info.cls !== 4 || !info.inBag) {
    FORGE_UI.slug = bag4.length ? bag4[0].ref : null;
    info = FORGE_UI.slug ? forgeItemSummary(p, FORGE_UI.slug) : null;
  }
  var partners = info ? forgeConvergenceFusionPartners(p, FORGE_UI.slug) : [];
  /* O item a queimar é escolha MANUAL — nunca auto-seleciona; só mantém
   * uma escolha anterior enquanto ela continuar válida pro item base. */
  if (FORGE_UI.convPartner && !partners.some(function(t) { return t.ref === FORGE_UI.convPartner; })) {
    FORGE_UI.convPartner = null;
  }
  var partnerInfo = FORGE_UI.convPartner ? forgeItemSummary(p, FORGE_UI.convPartner) : null;
  var chk = info ? forgeCanConvergeFuse(p, FORGE_UI.slug, FORGE_UI.convPartner)
                 : { ok: false, msg: 'Select a classification 4 item.' };
  if (info && !FORGE_UI.convPartner) {
    chk = { ok: false, msg: partners.length
      ? 'Selecione abaixo o item a ser consumido.'
      : 'A Convergence Fusion precisa de outro item classificação 4 do mesmo slot e mesmo tier na mochila.' };
  }
  var gold = info ? forgeConvergenceFusionGoldCost(info.slug, info.tier) : 0;
  var haveGold = typeof accountGold === "function" ? accountGold() : (p.gold || 0);
  var dustOk = (p.dust || 0) >= FORGE_CONVERGENCE_FUSION.dustCost;
  var canUpgrade = info && (info.tier || 0) < (info.maxTier || 0);
  var effect = info && canUpgrade ? forgeEffectForSlot(info.slot, info.tier + 1, p) : null;

  return ''
    + '<div class="forge-client-section-title">Select Item For Convergence Fusion</div>'
    + '<div class="forge-client-select-row">'
    +   '<div class="forge-client-item-list">'
    +     forgeClientItemGridHtml(bag4, FORGE_UI.slug, 'data-forge-ref', 'No classification 4 items in backpack.')
    +   '</div>'
    +   '<div class="forge-client-arrows"><span></span><span></span><span></span></div>'
    +   forgeClientTierPreview(info)
    + '</div>'
    + '<div class="forge-client-section-title">Select Item To Consume For Convergence Fusion</div>'
    + '<div class="forge-client-further convfusion">'
    +   '<div class="forge-client-item-list conv-partners">'
    +     forgeClientItemGridHtml(partners, FORGE_UI.convPartner, 'data-conv-partner',
    +       info ? 'No item available: needs another class 4 item, same slot + same tier.' : 'Select an item above first.')
    +   '</div>'
    +   '<div class="forge-client-need-icons">'
    +     forgeClientResourceTile('dust', (p.dust || 0) + '/' + FORGE_CONVERGENCE_FUSION.dustCost, dustOk ? 'ok' : 'bad', 34)
    +   '</div>'
    +   '<div class="forge-client-rates">'
    +     '<div class="forge-client-rate-row"><span>Success Rate:</span><b class="green">100%</b></div>'
    +     '<div class="forge-client-rate-row"><span>Tier Loss:</span><b class="green">0%</b></div>'
    +     '<div class="forge-client-rate-row"><span>Consumed:</span><b>' + (partnerInfo ? partnerInfo.name + ' T' + partnerInfo.tier : '-') + '</b></div>'
    +   '</div>'
    +   '<div class="forge-client-arrows one"><span></span></div>'
    +   '<div class="forge-client-result-box">'
    +     '<div class="forge-client-ghost-icons">'
    +       forgeClientItemTile(info ? info.slug : null, '', '', '', 30)
    +       forgeClientItemTile(partnerInfo ? partnerInfo.slug : null, '', '', '', 30)
    +     '</div>'
    +     forgeClientCostValue(fmtFull(gold), gold ? (haveGold >= gold ? 'green' : 'red') : '')
    +     '<button class="forge-client-action" id="forge-convfuse-apply"' + (chk.ok ? '' : ' disabled') + '>Fuse</button>'
    +   '</div>'
    + '</div>'
    + '<div class="forge-client-desc">'
    +   '<p>Convergence Fusion lets you fuse two DIFFERENT items of the same body slot and same tier. <span class="info-dot">i</span></p>'
    +   '<p>The result is guaranteed, but no bonus effects can be triggered. Only classification 4 items. <span class="info-dot">i</span></p>'
    +   (effect ? '<p class="forge-client-effect">Next: ' + effect.text + '</p>' : '')
    +   (!chk.ok ? '<p class="forge-client-warning">' + chk.msg + '</p>' : '')
    + '</div>';
}

function renderForgeConvTransferPanel(p) {
  var donors = forgeBagItems(p).filter(function(e) { return e.cls === 4 && e.currentTier >= 1; });
  var donor = FORGE_UI.slug ? forgeItemSummary(p, FORGE_UI.slug) : null;
  if (!donor || donor.cls !== 4 || donor.tier < 1 || !donor.inBag) {
    FORGE_UI.slug = donors.length ? donors[0].ref : null;
    donor = FORGE_UI.slug ? forgeItemSummary(p, FORGE_UI.slug) : null;
  }
  var targets = donor ? forgeConvergenceTransferTargets(p, FORGE_UI.slug) : [];
  if (!FORGE_UI.convTarget || !targets.some(function(t) { return t.ref === FORGE_UI.convTarget; })) {
    FORGE_UI.convTarget = targets.length ? targets[0].ref : null;
  }
  var targetInfo = FORGE_UI.convTarget ? forgeItemSummary(p, FORGE_UI.convTarget) : null;
  var chk = (donor && targetInfo) ? forgeCanConvergeTransfer(p, FORGE_UI.slug, FORGE_UI.convTarget)
                                  : { ok: false, msg: donor ? 'No class 4 target item without tier.' : 'Select a class 4 donor item with tier.' };
  var gold = donor ? forgeConvergenceTransferGoldCost(donor.slug, donor.tier) : 0;
  var haveGold = typeof accountGold === "function" ? accountGold() : (p.gold || 0);
  var dustOk = (p.dust || 0) >= FORGE_CONVERGENCE_TRANSFER.dustCost;
  var coreOk = (p.exaltedCores || 0) >= FORGE_CONVERGENCE_TRANSFER.coreCost;

  return ''
    + '<div class="forge-client-section-title">Select Items For Convergence Transfer</div>'
    + '<div class="forge-client-select-row transfer">'
    +   '<div class="forge-client-item-list">'
    +     forgeClientItemGridHtml(donors, FORGE_UI.slug, 'data-forge-ref', 'No class 4 items with tier in backpack.')
    +   '</div>'
    +   '<div class="forge-client-arrows"><span></span><span></span><span></span></div>'
    +   '<div class="forge-client-item-list targets">'
    +     forgeClientItemGridHtml(targets, FORGE_UI.convTarget, 'data-conv-target', 'No class 4 item without tier.')
    +   '</div>'
    + '</div>'
    + '<div class="forge-client-section-title">Further Items Needed For Convergence Transfer</div>'
    + '<div class="forge-client-further transfer">'
    +   '<div class="forge-client-need-icons">'
    +     forgeClientResourceTile('dust', (p.dust || 0) + '/' + FORGE_CONVERGENCE_TRANSFER.dustCost, dustOk ? 'ok' : 'bad', 34)
    +     forgeClientResourceTile('exalted-core', String(FORGE_CONVERGENCE_TRANSFER.coreCost), coreOk ? 'ok' : 'bad', 34)
    +   '</div>'
    +   '<div class="forge-client-rates wide">'
    +     '<div class="forge-client-rate-row"><span>Donor:</span><b>' + (donor ? donor.name + ' T' + donor.tier : '-') + '</b></div>'
    +     '<div class="forge-client-rate-row"><span>Target:</span><b>' + (targetInfo ? targetInfo.name : '-') + '</b></div>'
    +     '<div class="forge-client-rate-row"><span>Result Tier:</span><b class="green">T' + (donor ? donor.tier : 0) + ' (no tier loss)</b></div>'
    +   '</div>'
    +   '<div class="forge-client-result-box">'
    +     forgeClientCostValue(fmtFull(gold), gold ? (haveGold >= gold ? 'green' : 'red') : '')
    +     '<button class="forge-client-action" id="forge-convtransfer-apply"' + (chk.ok ? '' : ' disabled') + '>Transfer</button>'
    +   '</div>'
    + '</div>'
    + '<div class="forge-client-desc">'
    +   '<p>Convergence Transfer moves the tier to a clean class 4 item WITHOUT losing one tier.</p>'
    +   '<p>It costs substantially more gold than a regular transfer.</p>'
    +   (!chk.ok ? '<p class="forge-client-warning">' + chk.msg + '</p>' : '')
    + '</div>';
}

function renderForgeConversionPanel(p) {
  var capCost = typeof forgeDustLimitCost === 'function' ? forgeDustLimitCost(p) : 0;
  var canCap = capCost > 0 && (p.dust || 0) >= capCost;
  var canDust = (p.dust || 0) >= FORGE_CONVERGENCE.dustToSlivers.dust;
  var canCore = (p.slivers || 0) >= FORGE_CONVERGENCE.sliversToCore.slivers;
  return ''
    + '<div class="forge-client-section-title">Conversion of Dust and Slivers</div>'
    + '<div class="forge-client-conversion">'
    +   '<div class="forge-client-conv-row"><div><b>Increase Dust Limit</b><span>Spend Dust to raise the cap by 1.</span></div>'
    +     '<button class="forge-client-action" id="forge-inc-cap"' + (canCap ? '' : ' disabled') + '>' + (capCost ? capCost + ' Dust' : 'Maximum') + '</button></div>'
    +   '<div class="forge-client-conv-row"><div><b>Dust to Slivers</b><span>Convert forge Dust into Slivers.</span></div>'
    +     '<button class="forge-client-action" id="forge-conv-dust"' + (canDust ? '' : ' disabled') + '>' + forgeResourceImg('dust', 14) + FORGE_CONVERGENCE.dustToSlivers.dust + ' → ' + forgeResourceImg('sliver', 14) + FORGE_CONVERGENCE.dustToSlivers.slivers + '</button></div>'
    +   '<div class="forge-client-conv-row"><div><b>Slivers to Exalted Core</b><span>Create one Exalted Core.</span></div>'
    +     '<button class="forge-client-action" id="forge-conv-core"' + (canCore ? '' : ' disabled') + '>' + forgeResourceImg('sliver', 14) + FORGE_CONVERGENCE.sliversToCore.slivers + ' → ' + forgeResourceImg('exalted-core', 14) + '1</button></div>'
    + '</div>'
    + '<div class="forge-client-desc"><p>Influenced and Fiendish creatures generate Dust automatically. Fiendish creatures can also grant Slivers.</p></div>';
}

function forgeRememberHistory(p, msg) {
  if (!p || !msg) return;
  p.forgeHistory = Array.isArray(p.forgeHistory) ? p.forgeHistory : [];
  p.forgeHistory.unshift({ at: Date.now(), msg: msg });
  if (p.forgeHistory.length > 30) p.forgeHistory.length = 30;
}

function forgeFusionCostHtml(chk, result) {
  var parts = [fmtFull(chk.gold) + ' gp', chk.dust + ' Dust'];
  if (chk.useCore) parts.push('1 Exalted Core');
  /* Convergence: o consumido é o PARCEIRO (pode ser item diferente do
   * fundido); na fusão regular é uma cópia do mesmo item. */
  var consumedName = (chk.partner && chk.partner.name) || chk.info.name;
  if (result.success) parts.push('1× ' + consumedName);
  else if (/segundo item foi perdido/i.test(result.msg || '')) parts.push('1× ' + consumedName);
  return parts.join(' · ');
}

function forgeShowFusionSuspense(p, chk, result) {
  var host = forgeModalBody();
  if (!host) return;
  /* O overlay vai DENTRO do .forge-client (position:relative, largura fixa):
   * esvaziar o #modal-body colapsava o .modal (width:auto no forge-modal-
   * shell) e o reveal caía para ~100px com o texto quebrando letra a letra. */
  var client = host.querySelector('.forge-client');
  if (!client) {
    host.innerHTML = renderForgeModal();
    client = host.querySelector('.forge-client');
  }
  if (!client) return;
  var bars = '';
  for (var i = 0; i < 12; i++) bars += '<span style="--forge-delay:' + (i * .38).toFixed(2) + 's"></span>';
  client.insertAdjacentHTML('beforeend', '<div class="forge-fusion-overlay pending"><div class="forge-fusion-reveal">'
    + '<div class="forge-fusion-reveal-title">FUSION</div>'
    + '<div class="forge-fusion-reveal-items">' + forgeClientItemTile(chk.info.slug, '', '', '', 46, chk.current)
    + '<span class="forge-fusion-reveal-arrow">▶</span>' + forgeClientItemTile(chk.info.slug, '', '', '', 46, chk.next) + '</div>'
    + '<div class="forge-fusion-bars">' + bars + '</div>'
    + '<div class="forge-fusion-wait">Processando fusão...</div>'
    + '</div></div>');
  setTimeout(function() {
    var overlay = host.querySelector('.forge-fusion-overlay');
    if (!overlay) return;
    overlay.classList.remove('pending');
    overlay.classList.add(result.success ? 'success' : 'failure');
    var reveal = overlay.querySelector('.forge-fusion-reveal');
    reveal.innerHTML = '<div class="forge-fusion-reveal-title">' + (result.success ? 'FUSION SUCCESSFUL' : 'FUSION FAILED') + '</div>'
      + '<div class="forge-fusion-final-item">' + forgeClientItemTile(chk.info.slug, '', '', '', 54, result.tier) + '</div>'
      + '<div class="forge-fusion-result-msg">' + result.msg + '</div>'
      + '<div class="forge-fusion-consumed"><b>Consumido:</b> ' + forgeFusionCostHtml(chk, result) + '</div>'
      + '<button class="forge-client-action" id="forge-fusion-continue">Continuar</button>';
    var btn = host.querySelector('#forge-fusion-continue');
    if (btn) btn.onclick = openForgeModal;
  }, 5000);
}

function renderForgeHistoryPanel(p) {
  var rows = Array.isArray(p.forgeHistory) ? p.forgeHistory : [];
  var html = '<div class="forge-client-section-title">Your Exaltation Forge History</div>'
    + '<div class="forge-client-history">';
  if (!rows.length) {
    html += '<div class="forge-client-empty">No forge history yet.</div>';
  } else {
    for (var i = 0; i < rows.length; i++) {
      var d = new Date(rows[i].at || Date.now());
      html += '<div class="forge-client-history-row"><span>' + d.toLocaleTimeString() + '</span><b>' + rows[i].msg + '</b></div>';
    }
  }
  return html + '</div>';
}

function renderForgeModal() {
  var p = G.p;
  if (!p) return '';
  ensureForge(p);
  var bag = forgeBagItems(p);
  if (!FORGE_UI.slug && bag.length) FORGE_UI.slug = bag[0].ref;
  if (!FORGE_UI.mode) FORGE_UI.mode = 'fusion';
  var content = '';
  if (FORGE_UI.mode === 'transfer') content = renderForgeTransferPanel(p, FORGE_UI.slug);
  else if (FORGE_UI.mode === 'convergence') content = renderForgeConvergencePanel(p);
  else if (FORGE_UI.mode === 'conversion') content = renderForgeConversionPanel(p);
  else if (FORGE_UI.mode === 'history') content = renderForgeHistoryPanel(p);
  else content = renderForgeFusionPanel(p, FORGE_UI.slug);

  return '<div class="forge-client">'
    + '<div class="forge-client-title">Exaltation Forge</div>'
    + forgeClientTabHtml()
    + '<div class="forge-client-main">' + content + '</div>'
    + '<div class="forge-client-footer">'
    +   '<div class="forge-client-wallet gold"><img class="forge-wallet-icon" src="assets/item/gold-coin.png" alt=""><span>' + fmtFull((typeof accountGold === "function" ? accountGold() : (p.gold || 0))) + '</span></div>'
    +   '<div class="forge-client-wallet dust"><img class="forge-wallet-icon" src="assets/item/dust.gif" alt=""><span>' + fmtFull(p.dust || 0) + '/' + fmtFull(p.dustLimit || 100) + '</span></div>'
    +   '<div class="forge-client-wallet slivers"><img class="forge-wallet-icon" src="assets/item/sliver.gif" alt=""><span>' + fmtFull(p.slivers || 0) + '</span></div>'
    +   '<div class="forge-client-wallet cores"><img class="forge-wallet-icon" src="assets/item/exalted-core.gif" alt=""><span>' + fmtFull(p.exaltedCores || 0) + '</span></div>'
    +   '<button class="forge-client-close" id="forge-close">Close</button>'
    + '</div>'
    + '</div>';
}

function openForgeModal() {
  var p = G.p;
  if (!p) return;
  ensureForge(p);
  forgeOpenModal(renderForgeModal(), false);
  bindForgeModal();
}

function bindForgeModal() {
  var body = forgeModalBody();
  if (!body) return;

  body.querySelectorAll('[data-forge-mode]').forEach(function(el) {
    el.addEventListener('click', function() {
      FORGE_UI.mode = el.dataset.forgeMode;
      if (FORGE_UI.mode !== 'transfer') FORGE_UI.targetSlug = null;
      openForgeModal();
    });
  });

  body.querySelectorAll('[data-forge-ref]').forEach(function(el) {
    el.addEventListener('click', function() {
      FORGE_UI.slug = el.dataset.forgeRef;
      if (FORGE_UI.mode !== 'transfer') FORGE_UI.targetSlug = null;
      openForgeModal();
    });
  });

  body.querySelectorAll('[data-transfer-target]').forEach(function(el) {
    el.addEventListener('click', function() {
      FORGE_UI.targetSlug = el.dataset.transferTarget;
      openForgeModal();
    });
  });

  body.querySelectorAll('[data-conv-mode]').forEach(function(el) {
    el.addEventListener('click', function() {
      FORGE_UI.convMode = el.dataset.convMode;
      openForgeModal();
    });
  });

  body.querySelectorAll('[data-conv-partner]').forEach(function(el) {
    el.addEventListener('click', function() {
      FORGE_UI.convPartner = el.dataset.convPartner;
      openForgeModal();
    });
  });

  body.querySelectorAll('[data-conv-target]').forEach(function(el) {
    el.addEventListener('click', function() {
      FORGE_UI.convTarget = el.dataset.convTarget;
      openForgeModal();
    });
  });

  body.querySelectorAll('[data-forge-core]').forEach(function(el) {
    el.addEventListener('click', function() {
      FORGE_UI.useCore = !FORGE_UI.useCore;
      openForgeModal();
    });
  });

  var fuseBtn = body.querySelector('#forge-fuse-apply');
  if (fuseBtn) fuseBtn.addEventListener('click', function() {
    var chk = forgeCanFuse(G.p, FORGE_UI.slug, !!FORGE_UI.useCore);
    if (!chk.ok) {
      if (typeof toast === 'function') toast(chk.msg, 'err');
      return;
    }
    fuseBtn.disabled = true;
    /* Conta online: a fusão é AUTORITATIVA no servidor — mutar o espelho
     * local e salvar assíncrono deixava um sync do shared_inventory reverter
     * tier/parceiro/consumo no intervalo ("o tier não ficou na arma"). */
    var token = typeof accountSessionToken === 'function' ? accountSessionToken() : '';
    if (token && typeof accountForgeFuse === 'function' && G.p && G.p.id) {
      accountForgeFuse(token, G.p.id, { instId: chk.info.instanceId, useCore: chk.useCore }).then(function(r) {
        if (!r.ok) {
          if (typeof toast === 'function') toast(r.msg || 'A fusão falhou', 'err');
          openForgeModal();
          return;
        }
        forgeRememberHistory(G.p, r.msg);
        if (typeof renderAll === 'function') renderAll();
        forgeShowFusionSuspense(G.p, chk, r);
      }).catch(function() {
        if (typeof toast === 'function') toast('Falha de conexão na fusão.', 'err');
        openForgeModal();
      });
      return;
    }
    var r = forgeFuse(G.p, FORGE_UI.slug, !!FORGE_UI.useCore);
    if (!r.ok) {
      if (typeof toast === 'function') toast(r.msg, 'err');
      openForgeModal();
      return;
    }
    forgeRememberHistory(G.p, r.msg);
    if (typeof save === 'function') save();
    if (typeof renderAll === 'function') renderAll();
    forgeShowFusionSuspense(G.p, chk, r);
  });

  var transferBtn = body.querySelector('#forge-transfer-apply');
  if (transferBtn) transferBtn.addEventListener('click', function() {
    /* Online: transfer também é autoritativa — mutar o espelho local tinha
     * o mesmo revert de sync documentado na fusion. */
    var chkT = forgeCanTransfer(G.p, FORGE_UI.slug, FORGE_UI.targetSlug);
    var token = typeof accountSessionToken === 'function' ? accountSessionToken() : '';
    if (token && chkT.ok && typeof accountForgeTransfer === 'function' && G.p && G.p.id) {
      transferBtn.disabled = true;
      accountForgeTransfer(token, G.p.id, {
        donorInstId: chkT.donor.instanceId, targetInstId: chkT.target.instanceId,
      }).then(function(r) {
        if (r.ok) forgeRememberHistory(G.p, r.msg);
        if (typeof toast === 'function') toast(r.msg, r.ok ? 'ok' : 'err');
        if (typeof renderAll === 'function') renderAll();
        openForgeModal();
      }).catch(function() {
        if (typeof toast === 'function') toast('Falha de conexão na transferência.', 'err');
        openForgeModal();
      });
      return;
    }
    var r = forgeTransfer(G.p, FORGE_UI.slug, FORGE_UI.targetSlug);
    if (r.ok) forgeRememberHistory(G.p, r.msg);
    if (typeof toast === 'function') toast(r.msg, r.ok ? 'ok' : 'err');
    if (typeof renderAll === 'function') renderAll();
    openForgeModal();
  });

  var convFuseBtn = body.querySelector('#forge-convfuse-apply');
  if (convFuseBtn) convFuseBtn.addEventListener('click', function() {
    if (!FORGE_UI.convPartner) {
      if (typeof toast === 'function') toast('Selecione o item a ser consumido.', 'err');
      return;
    }
    var chk = forgeCanConvergeFuse(G.p, FORGE_UI.slug, FORGE_UI.convPartner);
    if (!chk.ok) {
      if (typeof toast === 'function') toast(chk.msg, 'err');
      return;
    }
    convFuseBtn.disabled = true;
    var token = typeof accountSessionToken === 'function' ? accountSessionToken() : '';
    if (token && typeof accountForgeFuse === 'function' && G.p && G.p.id) {
      accountForgeFuse(token, G.p.id, {
        instId: chk.info.instanceId, partnerInstId: chk.partnerId, convergence: true,
      }).then(function(r) {
        if (!r.ok) {
          if (typeof toast === 'function') toast(r.msg || 'A fusão falhou', 'err');
          openForgeModal();
          return;
        }
        forgeRememberHistory(G.p, r.msg);
        if (typeof renderAll === 'function') renderAll();
        forgeShowFusionSuspense(G.p, chk, r);
      }).catch(function() {
        if (typeof toast === 'function') toast('Falha de conexão na fusão.', 'err');
        openForgeModal();
      });
      return;
    }
    var r = forgeConvergeFuse(G.p, FORGE_UI.slug, FORGE_UI.convPartner);
    if (!r.ok) {
      if (typeof toast === 'function') toast(r.msg, 'err');
      openForgeModal();
      return;
    }
    forgeRememberHistory(G.p, r.msg);
    if (typeof save === 'function') save();
    if (typeof renderAll === 'function') renderAll();
    forgeShowFusionSuspense(G.p, chk, r);
  });

  var convTransferBtn = body.querySelector('#forge-convtransfer-apply');
  if (convTransferBtn) convTransferBtn.addEventListener('click', function() {
    var chk = forgeCanConvergeTransfer(G.p, FORGE_UI.slug, FORGE_UI.convTarget);
    if (!chk.ok) {
      if (typeof toast === 'function') toast(chk.msg, 'err');
      return;
    }
    convTransferBtn.disabled = true;
    var token = typeof accountSessionToken === 'function' ? accountSessionToken() : '';
    if (token && typeof accountForgeTransfer === 'function' && G.p && G.p.id) {
      accountForgeTransfer(token, G.p.id, {
        donorInstId: chk.donor.instanceId, targetInstId: chk.target.instanceId, convergence: true,
      }).then(function(r) {
        if (r.ok) forgeRememberHistory(G.p, r.msg);
        if (typeof toast === 'function') toast(r.msg, r.ok ? 'ok' : 'err');
        if (typeof renderAll === 'function') renderAll();
        openForgeModal();
      }).catch(function() {
        if (typeof toast === 'function') toast('Falha de conexão na transferência.', 'err');
        openForgeModal();
      });
      return;
    }
    var r = forgeConvergeTransfer(G.p, FORGE_UI.slug, FORGE_UI.convTarget);
    if (r.ok) forgeRememberHistory(G.p, r.msg);
    if (typeof toast === 'function') toast(r.msg, r.ok ? 'ok' : 'err');
    if (typeof save === 'function') save();
    if (typeof renderAll === 'function') renderAll();
    openForgeModal();
  });

  /* Conversion: online é AUTORITATIVO no servidor — mutar só o espelho
   * local revertia no próximo sync do shared_inventory (dust/limit/slivers
   * voltavam: "subiu 1 vez, depois resetou"). Offline mantém a via local. */
  function forgeRunConversion(btn, action, localFn) {
    var token = typeof accountSessionToken === 'function' ? accountSessionToken() : '';
    if (token && typeof accountForgeConversion === 'function' && G.p && G.p.id) {
      btn.disabled = true;
      accountForgeConversion(token, G.p.id, action).then(function(r) {
        if (r.ok) forgeRememberHistory(G.p, r.msg);
        if (typeof toast === 'function') toast(r.msg || 'A conversão falhou', r.ok ? 'ok' : 'err');
        if (typeof renderAll === 'function') renderAll();
        openForgeModal();
      }).catch(function() {
        if (typeof toast === 'function') toast('Falha de conexão na conversão.', 'err');
        openForgeModal();
      });
      return;
    }
    var r = localFn(G.p);
    if (r.ok) forgeRememberHistory(G.p, r.msg);
    if (typeof toast === 'function') toast(r.msg, r.ok ? 'ok' : 'err');
    if (r.ok && typeof save === 'function') save();
    if (typeof renderAll === 'function') renderAll();
    openForgeModal();
  }
  var incCap = body.querySelector('#forge-inc-cap');
  if (incCap) incCap.addEventListener('click', function() {
    forgeRunConversion(incCap, 'cap', forgeIncreaseDustLimit);
  });
  var convDust = body.querySelector('#forge-conv-dust');
  if (convDust) convDust.addEventListener('click', function() {
    forgeRunConversion(convDust, 'dust-to-slivers', forgeConvergenceDustToSlivers);
  });
  var convCore = body.querySelector('#forge-conv-core');
  if (convCore) convCore.addEventListener('click', function() {
    forgeRunConversion(convCore, 'slivers-to-core', forgeConvergenceSliversToCore);
  });

  var close = body.querySelector('#forge-close');
  if (close) close.addEventListener('click', forgeCloseModal);
}

/* ========== Resources / Convergence ========== */
function renderDustModal() { return renderForgeModal(); }
function openDustModal() { FORGE_UI.mode = 'conversion'; openForgeModal(); }

/* ========== DEPOT ========== */
function renderDepotStoreList(p) {
  var rows = '';
  var equipables = [];
  if (typeof ensureItemInstances === 'function') ensureItemInstances(p);
  var insts = p && p.itemInstances ? p.itemInstances : [];
  for (var i = 0; i < insts.length; i++) {
    var inst = insts[i];
    if (!inst || inst.loc !== 'bag') continue;
    var itInst = GAMEDATA.items[inst.slug];
    if (!itInst || !itInst.s) continue;
    equipables.push({ ref: inst.id, slug: inst.slug, count: 1, tier: inst.tier || 0, it: itInst });
  }
  var bag = p && p.bag ? p.bag : {};
  for (var slug in bag) {
    if (!bag[slug] || (typeof itemUsesInstances === 'function' && itemUsesInstances(slug))) continue;
    var it = GAMEDATA.items[slug];
    if (!it || !it.s) continue;
    equipables.push({ ref: slug, slug: slug, count: bag[slug], tier: 0, it: it });
  }
  equipables.sort(function(a, b) { return a.it.n < b.it.n ? -1 : 1; });
  if (!equipables.length) return '<div class="tiny dim mt8">Nenhum equipamento na mochila para guardar.</div>';
  for (var j = 0; j < equipables.length; j++) {
    var e = equipables[j];
    rows += '<div class="shop-row">'
      + '<span class="depot-store-icon">' + itemImg(e.slug, 28) + '</span>'
      + '<span class="small">' + e.it.n + ' <span class="dim">' + (e.tier ? ('T' + e.tier) : ('x' + e.count)) + '</span></span>'
      + '<button class="sm" data-depot-store="' + e.ref + '">Guardar 1x</button>'
      + '</div>';
  }
  return '<div class="imb-cat">Guardar no Depot</div>' + rows;
}

function renderDepotGrid(p) {
  var total = 30;
  var html = '<div class="inv-grid" id="depot-grid">';
  for (var i = 0; i < total; i++) {
    var ref = p.depot[i];
    var slug = forgeStoredSlug(p, ref);
    var tierTxt = typeof forgeTierTextForInstance === 'function' ? forgeTierTextForInstance(ref) : '';
    if (slug) html += '<div class="inv-item" data-depot-ref="' + ref + '">' + itemImg(slug) + (tierTxt ? '<span class="tier-badge ' + (typeof forgeTierClassForValue === 'function' ? forgeTierClassForValue(typeof forgeItemTier === 'function' ? forgeItemTier(G.p, ref) : 0) : '') + '">' + tierTxt + '</span>' : '') + '</div>';
    else html += '<div class="inv-item empty" title="Slot vazio"></div>';
  }
  html += '</div>';
  return html;
}

function renderLegacyExaGrid(p) {
  var eb = p.exaltationBox || [];
  if (!eb.length) return '<div class="tiny dim">Nenhum item legado na Exaltation Box.</div>';
  var html = '<div class="inv-grid">';
  for (var i = 0; i < eb.length; i++) {
    var ref = eb[i];
    var slug = forgeStoredSlug(p, ref);
    var tierTxt = typeof forgeTierTextForInstance === 'function' ? forgeTierTextForInstance(ref) : '';
    html += '<div class="inv-item" data-exa-ref="' + ref + '">' + itemImg(slug) + (tierTxt ? '<span class="tier-badge ' + (typeof forgeTierClassForValue === 'function' ? forgeTierClassForValue(typeof forgeItemTier === 'function' ? forgeItemTier(G.p, ref) : 0) : '') + '">' + tierTxt + '</span>' : '') + '</div>';
  }
  html += '</div><div class="tiny dim mt4">Caixa legada de saves antigos. A Forge nova não envia itens para cá.</div>';
  return html;
}

/* Mobílias compradas na STORE (shared.storePurchases): ficam na aba
 * Store Purchases do depot da conta e só podem ser depositadas no cofre
 * da guild — nunca vão para mochila ou lootpouch. */
var _depotFurnDefs = null, _depotFurnLoading = false;
function ensureDepotFurnitureDefs() {
  if (_depotFurnDefs || _depotFurnLoading || typeof _api !== 'function') return;
  _depotFurnLoading = true;
  _api('GET', '/api/store/catalog').then(function(r) {
    var list = r && r.data && r.data.furniture || [];
    _depotFurnDefs = {};
    for (var i = 0; i < list.length; i++) _depotFurnDefs[list[i].id] = list[i];
  }).catch(function() {}).then(function() {
    _depotFurnLoading = false;
    if (DEPOT_UI.tab === 'purchases' && forgeModalBody() && forgeModalBody().classList.contains('depot-modal-shell')) openDepotModal();
  });
}
function renderDepotPurchases(p) {
  var list = (p && p.storePurchases) || [];
  if (!_depotFurnDefs) ensureDepotFurnitureDefs();
  var rows = '';
  for (var i = 0; i < list.length; i++) {
    var e = list[i], def = _depotFurnDefs && _depotFurnDefs[e.catalogId];
    rows += '<div class="shop-row">'
      + '<span class="depot-store-icon">' + (def && def.sprite ? '<img src="' + def.sprite + '" style="width:28px;height:28px;object-fit:contain" alt="">' : '') + '</span>'
      + '<span class="small">' + (def ? def.name : e.catalogId) + '</span>'
      + '<button class="sm" data-depot-guild="' + e.id + '"' + (DEPOT_UI.depositBusy ? ' disabled' : '') + '>Depositar na guild</button>'
      + '</div>';
  }
  return '<div class="imb-cat">Store Purchases</div>'
    + '<div class="tiny dim mb4">Mobílias compradas na STORE. Elas não podem ir para a mochila ou lootpouch — deposite no cofre da guild para posicionar na Guild Hall.</div>'
    + (rows || '<div class="tiny dim mt8">Nenhuma mobília comprada. Veja a seção Mobílias na STORE.</div>');
}
async function depotPurchaseDeposit(purchaseId) {
  if (DEPOT_UI.depositBusy) return;
  DEPOT_UI.depositBusy = true;
  try {
    var charId = G.p && G.p.id;
    var st = await accountGuildVault(sessionToken(), charId, null, { action: 'state' });
    if (!st || !st.data || st.data.ok === false) {
      toast((st && st.data && st.data.msg) || 'Entre na Guild Hall ou verifique sua guild antes de depositar.', 'err');
      return;
    }
    var r = await accountGuildVault(sessionToken(), charId, null, {
      action: 'deposit', purchase_id: purchaseId, quantity: 1,
      request_id: (typeof crypto !== 'undefined' && crypto.randomUUID) ? crypto.randomUUID() : (typeof accountLeaseRandom === 'function' ? accountLeaseRandom() : String(Date.now())),
      expected_revision: st.data.vault.revision, expected_inventory: st.data.inventorySignature });
    if (r && r.data && r.data.ok) toast('Mobília depositada no cofre da guild.', 'ok');
    else toast((r && r.data && (r.data.msg || r.data.error)) || 'Não foi possível depositar a mobília.', 'err');
  } catch (e) { toast('Não foi possível depositar a mobília.', 'err'); }
  finally { DEPOT_UI.depositBusy = false; }
  if (DEPOT_UI.tab === 'purchases') openDepotModal();
}
function renderDepotModal() {
  var p = typeof equipmentPreviewPlayer === 'function' ? equipmentPreviewPlayer(G.p) : G.p;
  if (!p) return '';
  ensureForge(p);
  var hasLegacy = (p.exaltationBox || []).length > 0;
  var purchases = (p.storePurchases || []).length;
  var tabs = '<div class="tabs">'
    + '<div class="tab' + (DEPOT_UI.tab === 'depot' ? ' active' : '') + '" id="depot-tab-depot">Depot (' + p.depot.length + '/30)</div>'
    + '<div class="tab' + (DEPOT_UI.tab === 'purchases' ? ' active' : '') + '" id="depot-tab-purchases">Store Purchases (' + purchases + ')</div>'
    + (hasLegacy ? '<div class="tab' + (DEPOT_UI.tab === 'legacy' ? ' active' : '') + '" id="depot-tab-legacy">Exaltation Box Legada (' + p.exaltationBox.length + ')</div>' : '')
    + '</div>';
  var body = DEPOT_UI.tab === 'purchases' ? renderDepotPurchases(p)
    : DEPOT_UI.tab === 'legacy' ? renderLegacyExaGrid(p) : (renderDepotGrid(p) + renderDepotStoreList(p));
  return ''
    + '<div class="panel-title cidade-modal-title">Depot <span class="spacer"></span><button class="sm" id="depot-close">Fechar</button></div>'
    + '<div class="panel-body depot-modal-content">'
    + '<div class="tiny dim depot-help">Clique em um item para equipar ou retirar. Arraste da mochila para guardar.</div>'
    + tabs
    + body
    + '</div>';
}

function openDepotModal() {
  var p = G.p;
  if (!p) return;
  ensureForge(p);
  if (DEPOT_UI.tab !== 'legacy' && DEPOT_UI.tab !== 'purchases') DEPOT_UI.tab = 'depot';
  var body = forgeModalBody();
  var scroll = body && body.querySelector('.depot-modal-content');
  var scrollTop = scroll ? scroll.scrollTop : 0;
  forgeOpenModal(renderDepotModal(), false);
  if (body) {
    body.classList.add('cidade-modal-shell', 'depot-modal-shell');
    var content = body.querySelector('.depot-modal-content');
    if (content) content.scrollTop = scrollTop;
  }
  bindDepotModal();
}

function bindDepotModal() {
  var body = forgeModalBody();
  if (!body) return;

  var dt = body.querySelector('#depot-tab-depot');
  if (dt) dt.addEventListener('click', function() { DEPOT_UI.tab = 'depot'; openDepotModal(); });
  var dl = body.querySelector('#depot-tab-legacy');
  if (dl) dl.addEventListener('click', function() { DEPOT_UI.tab = 'legacy'; openDepotModal(); });
  var dp = body.querySelector('#depot-tab-purchases');
  if (dp) dp.addEventListener('click', function() { DEPOT_UI.tab = 'purchases'; openDepotModal(); });

  body.querySelectorAll('[data-depot-guild]').forEach(function(el) {
    el.addEventListener('click', function() { depotPurchaseDeposit(el.dataset.depotGuild); });
  });

  body.querySelectorAll('[data-depot-store]').forEach(function(el) {
    el.addEventListener('click', function() {
      if (typeof persistDepotAction === 'function') { persistDepotAction(G.p, 'store', el.dataset.depotStore, { source: 'bag' }); return; }
      var r = depotStore(G.p, el.dataset.depotStore);
      if (typeof toast === 'function') toast(r.msg, r.ok ? 'ok' : 'err');
      if (typeof renderAll === 'function') renderAll();
      openDepotModal();
    });
  });

  body.querySelectorAll('[data-depot-ref]').forEach(function(el) {
    var ref = el.dataset.depotRef;
    var slug = forgeStoredSlug(G.p, ref);
    el.addEventListener('click', function() {
      openDepotItemMenu(G.p, ref, el);
    });
    el.addEventListener('contextmenu', function(ev) {
      ev.preventDefault();
      openDepotItemMenu(G.p, ref, el);
    });
    el.addEventListener('mouseenter', function() {
      if (typeof showTip === 'function') showTip(itemTip(slug, 'Arraste para mochila/equip · Clique para opções'));
    });
    el.addEventListener('mouseleave', function() {
      if (typeof hideTip === 'function') hideTip();
    });
    // Mover por drag & drop como nos outros containers (mochila/pouch/stash).
    if (typeof bindItemDrag === 'function' && slug) {
      bindItemDrag(el, { source: 'depot', slug: slug, ref: ref });
      el.addEventListener('dragend', function() {
        // re-renderiza o depot se o modal continuar aberto (drop fora do grid)
        var body = forgeModalBody();
        if (body && body.querySelector('[data-depot-ref]')) openDepotModal();
      });
    }
  });

  // Soltar item da mochila/equip no grid = guardar no Depot.
  var depotGrid = body.querySelector('#depot-grid');
  if (depotGrid && typeof bindDrop === 'function') {
    bindDrop(depotGrid, function(payload) {
      if (!payload || (payload.source !== 'bag' && payload.source !== 'equip') || !payload.slug) return false;
      if (typeof persistDepotAction === 'function') {
        persistDepotAction(G.p, 'store', payload.instId || payload.slug, { source: payload.source, slot: payload.slot });
        return false;
      }
      var r = depotStore(G.p, payload.instId || payload.slug);
      if (typeof toast === 'function') toast(r.msg, r.ok ? 'ok' : 'err');
      if (r.ok) openDepotModal();
      return r.ok;
    });
  }

  body.querySelectorAll('[data-exa-ref]').forEach(function(el) {
    el.addEventListener('click', function() {
      openLegacyExaItemMenu(G.p, el.dataset.exaRef, el);
    });
    el.addEventListener('contextmenu', function(ev) {
      ev.preventDefault();
      openLegacyExaItemMenu(G.p, el.dataset.exaRef, el);
    });
    el.addEventListener('mouseenter', function() {
      if (typeof showTip === 'function') showTip(itemTip(forgeStoredSlug(G.p, el.dataset.exaRef), 'Item legado da antiga Exaltation Box'));
    });
    el.addEventListener('mouseleave', function() {
      if (typeof hideTip === 'function') hideTip();
    });
  });

  var close = body.querySelector('#depot-close');
  if (close) close.addEventListener('click', forgeCloseModal);
}

function openDepotItemMenu(p, ref, el) {
  var slug = forgeStoredSlug(p, ref);
  var it = GAMEDATA.items[slug];
  if (!it) return;
  var opts = [
    { label: 'Equipar', action: function() {
      if (typeof persistDepotAction === 'function') { persistDepotAction(p, 'equip', ref); return; }
      var r = depotEquip(p, ref);
      if (typeof toast === 'function') toast(r.msg, r.ok ? 'ok' : 'err');
      if (typeof renderAll === 'function') renderAll();
      openDepotModal();
    }},
    { label: 'Retirar para mochila', action: function() {
      if (typeof persistDepotAction === 'function') { persistDepotAction(p, 'retrieve', ref); return; }
      var r = depotRetrieve(p, ref);
      if (typeof toast === 'function') toast(r.msg, r.ok ? 'ok' : 'err');
      if (typeof renderAll === 'function') renderAll();
      openDepotModal();
    }},
    { label: 'Mostrar no market', hint: 'ofertas', action: function() {
      if (typeof openMarketForItem === 'function') openMarketForItem(slug);
    }},
  ];
  if (typeof showContextMenu === 'function') {
    var rect = el.getBoundingClientRect();
    showContextMenu(rect.left, rect.top, it.n, opts);
  }
}

function openLegacyExaItemMenu(p, ref, el) {
  var slug = forgeStoredSlug(p, ref);
  var it = GAMEDATA.items[slug];
  if (!it) return;
  var opts = [
    { label: 'Equipar', action: function() {
      var r = exaltationEquip(p, ref);
      if (typeof toast === 'function') toast(r.msg, r.ok ? 'ok' : 'err');
      if (typeof renderAll === 'function') renderAll();
      openDepotModal();
    }},
    { label: 'Retirar para mochila', action: function() {
      var r = exaltationRetrieve(p, ref);
      if (typeof toast === 'function') toast(r.msg, r.ok ? 'ok' : 'err');
      if (typeof renderAll === 'function') renderAll();
      openDepotModal();
    }},
    { label: 'Mostrar no market', hint: 'ofertas', action: function() {
      if (typeof openMarketForItem === 'function') openMarketForItem(slug);
    }},
  ];
  if (typeof showContextMenu === 'function') {
    var rect = el.getBoundingClientRect();
    showContextMenu(rect.left, rect.top, it.n, opts);
  }
}

function renderForgeTopbar() {
  return '<button class="sm" id="btn-forge" title="Exaltation Forge">'
    + '<img src="assets/item/exalted-core.gif" class="forge-btn-icon" alt="Exalted Core">'
    + '<span>FORGE</span></button>'
    + '<button class="sm" id="btn-depot" title="Depot">'
    + '<img src="assets/item/depot-item-3497.png" class="depot-btn-icon" alt="Depot">'
    + '<span>DEPOT</span></button>';
}
