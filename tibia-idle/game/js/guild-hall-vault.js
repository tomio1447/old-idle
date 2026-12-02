function guildVaultCurrent(view) {
  return !!view && guildHallWorldCurrent(view.world) && view.world.vault === view;
}
function guildVaultUncertain(response) {
  const code = Number(response && response.code);
  return !Number.isFinite(code) || code === 0 || code === 408 || code === 429 || code >= 500 ||
    response && response.data && response.data.error === "GUILD_HALL_RELEASE_PENDING";
}
function guildVaultJournalKey(data) {
  return "tibia-idle-guild-vault-v1:" + data.accountId + ":" + data.guildId;
}
function guildVaultPendingRead(data) {
  const value = sessionStorage.getItem(guildVaultJournalKey(data));
  if (!value) return null;
  const saved = JSON.parse(value), c = saved.command;
  if (saved.accountId !== data.accountId || saved.guildId !== data.guildId || !c || !["deposit", "withdraw"].includes(c.action) ||
      typeof c.request_id !== "string" || !/^[a-zA-Z0-9_-]{16,80}$/.test(c.request_id) || !Number.isSafeInteger(c.quantity) || c.quantity <= 0) throw new Error("INVALID_VAULT_JOURNAL");
  return c;
}
/* O cofre da guild só aceita mobília: a lista de depósito é a aba Store
 * Purchases do depot da conta (shared.storePurchases). */
function guildVaultRows(shared, w) {
  const defs = (w && w.definitions) || [];
  return ((shared && shared.storePurchases) || []).map((p) => {
    const def = defs.find((d) => d.id === p.catalogId);
    return { slug: "furniture:" + p.catalogId, furnitureName: def ? def.name : p.catalogId,
      sprite: def && def.sprite, quantity: 1, instance: null, purchase: p };
  });
}
function guildVaultRowName(row) {
  return row.furnitureName || guildVaultItemName(row.slug);
}
function guildVaultRowImg(row) {
  if (row.sprite) return `<img src="${guildEsc(row.sprite)}" alt="" style="width:32px;height:32px;object-fit:contain">`;
  return typeof itemImg === "function" ? itemImg(row.slug, 32) : "";
}
function guildVaultItemName(slug) {
  const item = typeof GAMEDATA !== "undefined" && GAMEDATA.items[slug];
  return item && (item.n || item.name) || slug;
}
function guildVaultAttributes(instance) {
  if (!instance) return "";
  const summary = [Number(instance.tier) > 0 ? "Tier " + instance.tier : "", instance.charges != null ? instance.charges + " cargas" : ""].filter(Boolean).join(" · ");
  return `<small>${guildEsc(summary || "Instância individual")}</small><details><summary>Atributos e identidade</summary><pre>${guildEsc(JSON.stringify(instance, null, 2))}</pre></details>`;
}
function closeGuildHallVault(w) {
  const view = w && w.vault;
  if (!view) return;
  view.sequence++; clearTimeout(view.timer);
  window.removeEventListener("tibia-idle-sync-guild-hall-vault", view.onSync);
  view.panel.remove(); w.vault = null;
}
function guildVaultNotice(view, text) {
  if (!guildVaultCurrent(view)) return;
  view.notice = text; view.panel.querySelector("[data-gv-notice]").textContent = text;
}
function guildVaultRender(view) {
  if (!guildVaultCurrent(view)) return;
  const panel = view.panel, data = view.data;
  panel.setAttribute("aria-busy", String(!!view.busy));
  panel.querySelector("[data-gv-retry]").hidden = !view.pending;
  panel.querySelector("[data-gv-refresh]").disabled = !!view.busy;
  panel.querySelector("[data-gv-retry]").disabled = !!view.busy;
  if (!data) return;
  const locked = view.busy || view.pending || view.storageError || !data.available;
  panel.querySelector("[data-gv-rule]").textContent = !data.available ? "Em preparação: transferências reais bloqueadas." :
    data.canWithdraw ? "Somente mobílias da aba Store Purchases podem ser depositadas. Você pode sacar itens como líder/vice." : "Somente mobílias da aba Store Purchases podem ser depositadas. Somente líderes e vices podem sacar.";
  panel.querySelector("[data-gv-revision]").textContent = "Revisão " + data.vault.revision;
  const query = view.query.toLocaleLowerCase("pt-BR"), matches = (row) =>
    (guildVaultRowName(row) + " " + row.slug + " " + JSON.stringify(row.instance || {})).toLocaleLowerCase("pt-BR").includes(query);
  const list = (rows, action) => {
    const filtered = rows.filter(matches).sort((a, b) => guildVaultRowName(a).localeCompare(guildVaultRowName(b)));
    return filtered.map((row, index) => `<article class="gv-item" data-gv-row="${action}-${index}">
      <div class="gv-item-art">${guildVaultRowImg(row)}</div><div class="gv-item-info"><strong>${guildEsc(guildVaultRowName(row))}</strong>
      <span class="gv-quantity">×${row.quantity.toLocaleString("pt-BR")}</span>${guildVaultAttributes(row.instance)}</div>
      <div class="gv-item-action"><input type="number" aria-label="Quantidade de ${guildEsc(guildVaultRowName(row))}" min="1" max="${row.quantity}" step="1" value="1" ${row.quantity === 1 ? "readonly" : ""}>
      ${row.quantity > 1 ? '<button type="button" data-gv-all>Tudo</button>' : ""}<button type="button" data-gv-transfer ${locked || action === "withdraw" && !data.canWithdraw ? "disabled" : ""}>${action === "deposit" ? "Depositar" : "Sacar"}</button></div></article>`).join("") ||
      (action === "deposit" ? '<p class="gv-empty">Nenhuma mobília na aba Store Purchases do seu depot — compre na STORE.</p>' : '<p class="gv-empty">Nenhum item encontrado.</p>');
  };
  const own = guildVaultRows(data.sharedInventory, view.world), vault = data.vault.entries;
  panel.querySelector("[data-gv-bag]").innerHTML = list(own, "deposit");
  /* Mobílias já depositadas ficam no armazém da hall (visível também pela
   * aba Armazém do modo decoração) — listadas aqui sem ação de saque. */
  const stored = ((view.world.data && view.world.data.hall && view.world.data.hall.furniture) || [])
    .filter((f) => f.status === "stored").map((f) => {
      const def = (view.world.definitions || []).find((d) => d.id === f.catalogId);
      return { slug: "furniture:" + f.catalogId, furnitureName: def ? def.name : f.catalogId, sprite: def && def.sprite, quantity: 1, instance: null };
    });
  panel.querySelector("[data-gv-vault]").innerHTML = list(vault, "withdraw") +
    (stored.length ? `<h3 class="gv-subtitle">Mobílias no armazém (${stored.length})</h3>` + stored.map((row) => `<article class="gv-item">
      <div class="gv-item-art">${guildVaultRowImg(row)}</div><div class="gv-item-info"><strong>${guildEsc(guildVaultRowName(row))}</strong>
      <span class="gv-quantity">Guardada</span></div></article>`).join("") : "");
  for (const [action, rows] of [["deposit", own], ["withdraw", vault]]) {
    const filtered = rows.filter(matches).sort((a, b) => guildVaultRowName(a).localeCompare(guildVaultRowName(b)));
    filtered.forEach((row, index) => {
      const card = panel.querySelector(`[data-gv-row="${action}-${index}"]`), input = card.querySelector("input");
      const all = card.querySelector("[data-gv-all]"); if (all) all.onclick = () => { input.value = String(row.quantity); };
      card.querySelector("[data-gv-transfer]").onclick = () => {
        if (!card.isConnected || !guildVaultCurrent(view) || view.busy || view.pending || view.storageError) return;
        const quantity = Number(input.value);
        if (!Number.isSafeInteger(quantity) || quantity <= 0 || quantity > row.quantity) return guildVaultNotice(view, "Informe uma quantidade inteira válida.");
        if (data !== view.data) return guildVaultNotice(view, "Os itens mudaram. Confira a lista atualizada.");
        view.confirm = { row, action, quantity, revision: data.vault.revision, signature: data.inventorySignature };
        guildVaultRenderConfirmation(view);
      };
    });
  }
  const history = panel.querySelector("[data-gv-history-list]");
  history.innerHTML = (view.history || []).filter(matches).map((h) => `<article class="gv-audit"><div><time>${guildEsc(new Date(h.at).toLocaleString("pt-BR"))}</time><b>#${h.revision}</b></div>
    <p><strong>${guildEsc(h.characterName || "Membro")}</strong> ${h.action === "deposit" ? "depositou" : "sacou"} ${h.quantity.toLocaleString("pt-BR")} × ${guildEsc(h.furnitureName || guildVaultItemName(h.slug))}.</p>${guildVaultAttributes(h.instance)}</article>`).join("") || '<p class="gv-empty">Nenhuma transferência encontrada.</p>';
  panel.querySelector("[data-gv-more]").hidden = !view.historyNext;
  panel.querySelector("[data-gv-more]").disabled = !!view.busy;
  panel.querySelector("[data-gv-notice]").textContent = view.notice || "";
}
function guildVaultRenderConfirmation(view) {
  if (!guildVaultCurrent(view)) return;
  const root = view.panel.querySelector("[data-gv-confirm]"), c = view.confirm;
  root.hidden = !c;
  if (!c) { root.innerHTML = ""; return; }
  root.innerHTML = `<div role="alertdialog" aria-label="Confirmar transferência"><h3>${c.action === "deposit" ? "Confirmar depósito" : "Confirmar saque"}</h3>
    <p>${c.quantity.toLocaleString("pt-BR")} × <strong>${guildEsc(guildVaultRowName(c.row))}</strong></p>
    ${guildVaultAttributes(c.row.instance)}<p>${c.action === "deposit" ? "A mobília vai para o armazém da Guild Hall — posicione pelo modo decoração. Ela não poderá voltar ao inventário." : "O item será transferido para a mochila compartilhada da sua conta."}</p>
    <div><button type="button" data-gv-cancel>Cancelar</button><button type="button" data-gv-confirm-transfer>Confirmar ${c.action === "deposit" ? "depósito" : "saque"}</button></div></div>`;
  root.querySelector("[data-gv-cancel]").onclick = () => { view.confirm = null; guildVaultRenderConfirmation(view); };
  root.querySelector("[data-gv-confirm-transfer]").onclick = () => {
    if (view.busy || view.pending || !guildVaultCurrent(view)) return;
    if (view.data.vault.revision !== c.revision || view.data.inventorySignature !== c.signature) {
      view.confirm = null; guildVaultRenderConfirmation(view); return guildVaultNotice(view, "Os itens mudaram. Confira e confirme novamente.");
    }
    const command = { action: c.action, request_id: typeof crypto.randomUUID === "function" ? crypto.randomUUID() : accountLeaseRandom(), quantity: c.quantity,
      expected_revision: c.revision, expected_inventory: c.signature };
    if (c.action === "deposit") { if (c.row.purchase) command.purchase_id = c.row.purchase.id; }
    else command.entry_id = c.row.id;
    try {
      sessionStorage.setItem(guildVaultJournalKey(view.data), JSON.stringify({ accountId: view.data.accountId, guildId: view.data.guildId, command }));
      view.pending = command;
    } catch (error) { view.storageError = true; guildVaultNotice(view, "Não foi possível preservar o pedido. Verifique o armazenamento do navegador antes de transferir."); }
    view.confirm = null; guildVaultRenderConfirmation(view); guildVaultRender(view);
    if (view.pending) guildVaultRequest(view, view.pending);
  };
}
function guildVaultApply(view, data, append) {
  data = JSON.parse(JSON.stringify(Object.assign({}, data, { characters: undefined })));
  if (view.confirm && (view.confirm.revision !== data.vault.revision || view.confirm.signature !== data.inventorySignature)) {
    view.confirm = null; guildVaultRenderConfirmation(view); view.notice = "Os itens mudaram. Confira a lista antes de confirmar.";
  }
  view.data = data;
  const history = append ? (view.history || []).concat(data.history) : data.history;
  view.history = [...new Map(history.map((h) => [h.revision, h])).values()].sort((a, b) => b.revision - a.revision);
  view.historyNext = data.historyNext;
  if (!view.journalLoaded) {
    view.journalLoaded = true;
    try { view.pending = guildVaultPendingRead(data); }
    catch (error) { view.storageError = true; view.notice = "Não foi possível ler a pendência local. Consulte o histórico; transferências estão bloqueadas neste navegador."; }
    if (view.pending) view.notice = "Existe uma transferência sem confirmação. Use Reconciliar pedido; o mesmo identificador será reutilizado.";
  }
}
async function guildVaultRequest(view, command, append) {
  if (!guildVaultCurrent(view) || view.busy) return;
  view.busy = true; const sequence = ++view.sequence;
  clearTimeout(view.timer); guildVaultRender(view);
  try {
    const response = await accountGuildVault(sessionToken(), view.world.characterId, view.world.data.sessionId, command,
      () => guildVaultCurrent(view) && view.sequence === sequence);
    if (!guildVaultCurrent(view) || view.sequence !== sequence) return;
    const mutation = command.action === "deposit" || command.action === "withdraw";
    if (mutation && !guildVaultUncertain(response)) {
      try { sessionStorage.removeItem(guildVaultJournalKey(view.data)); view.pending = null; }
      catch (error) { view.storageError = true; }
    }
    if (response.data.ok) {
      guildVaultApply(view, response.data, append);
      view.notice = mutation ? response.data.replayed ? "Transferência já confirmada. Estado atual reconciliado, sem nova transferência." : "Transferência confirmada e registrada no histórico." : view.notice;
    } else {
      view.notice = view.pending ? "Não foi possível confirmar o resultado. Reconciliar reutiliza o mesmo pedido, sem duplicar itens." : response.data.msg || response.data.error || "Não foi possível atualizar o Guild Depot.";
      if (!view.pending && mutation) view.refreshWanted = true;
    }
  } catch (error) {
    if (guildVaultCurrent(view)) view.notice = "Conexão interrompida. A pendência foi preservada; reconcilie antes de tentar outra transferência.";
  } finally {
    if (guildVaultCurrent(view) && view.sequence === sequence) {
      view.busy = false; guildVaultRender(view);
      if (view.refreshWanted && !view.pending) { view.refreshWanted = false; guildVaultRequest(view, { action: "state" }); }
      else view.timer = setTimeout(() => { if (guildVaultCurrent(view) && !view.pending) guildVaultRequest(view, { action: "state" }); }, 15000);
    }
  }
}
function openGuildHallVault(w) {
  if (!guildHallWorldCurrent(w) || w.preview || w.vault) return;
  closeGuildHallEditor(w); clearTimeout(w.walkTimer); w.path = [];
  if (w.trainingModalClose) w.trainingModalClose();
  const panel = document.createElement("section"); panel.className = "gh-vault"; panel.setAttribute("role", "dialog"); panel.setAttribute("aria-label", "Guild Depot");
  panel.innerHTML = `<header><div><small>COFRE COMPARTILHADO</small><h2>Guild Depot</h2></div><span data-gv-revision></span><button type="button" data-gv-close>Fechar</button></header>
    <p data-gv-rule>Carregando permissões e inventário...</p><nav><input type="search" aria-label="Buscar nos itens e histórico" placeholder="Buscar item, atributo ou identidade..."><button type="button" data-gv-refresh>Atualizar</button><button type="button" data-gv-toggle-history>Histórico</button><button type="button" data-gv-retry hidden>Reconciliar pedido</button></nav>
    <p role="status" aria-live="polite" data-gv-notice></p><div class="gv-columns" data-gv-columns><section><h3>Seu depot — Store Purchases</h3><div data-gv-bag></div></section><section><h3>Cofre da guild</h3><div data-gv-vault></div></section></div>
    <section class="gv-history" data-gv-history hidden><h3>Histórico de transferências</h3><div data-gv-history-list></div><button type="button" data-gv-more hidden>Carregar anteriores</button></section><div class="gv-confirm" data-gv-confirm hidden></div>`;
  const view = { world: w, panel, sequence: 0, query: "", history: [], pending: null, notice: "" }; w.vault = view;
  w.root.appendChild(panel);
  panel.querySelector("[data-gv-close]").onclick = () => closeGuildHallVault(w);
  panel.querySelector("input[type=search]").oninput = (event) => { view.query = event.target.value; guildVaultRender(view); };
  panel.querySelector("[data-gv-refresh]").onclick = () => guildVaultRequest(view, { action: "state" });
  panel.querySelector("[data-gv-retry]").onclick = () => { if (view.pending) guildVaultRequest(view, view.pending); };
  panel.querySelector("[data-gv-more]").onclick = () => guildVaultRequest(view, { action: "history", before_revision: view.historyNext }, true);
  panel.querySelector("[data-gv-toggle-history]").onclick = () => {
    const history = panel.querySelector("[data-gv-history]"); history.hidden = !history.hidden;
    panel.querySelector("[data-gv-columns]").hidden = !history.hidden;
  };
  view.onSync = (event) => {
    if (!guildVaultCurrent(view) || !view.data || Number(event.detail && event.detail.guildId) !== view.data.guildId ||
      Number(event.detail.revision) <= view.data.vault.revision) return;
    if (view.busy || view.pending) view.refreshWanted = true; else guildVaultRequest(view, { action: "state" });
  };
  window.addEventListener("tibia-idle-sync-guild-hall-vault", view.onSync);
  guildVaultRequest(view, { action: "state" });
}
