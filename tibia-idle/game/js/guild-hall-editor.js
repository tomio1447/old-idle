"use strict";

function guildHallPendingKey(w) {
  return `guild-hall-pending:${w.data.hall.guildId}:${accountLeaseAccountId()}`;
}
function guildHallPending(w, value) {
  if (value !== undefined) {
    try {
      if (value) sessionStorage.setItem(guildHallPendingKey(w), JSON.stringify(value));
      else sessionStorage.removeItem(guildHallPendingKey(w));
    } catch (error) { return false; }
    w.pendingOperation = value;
    return true;
  }
  if (w.pendingOperation) return w.pendingOperation;
  try {
    const data = JSON.parse(sessionStorage.getItem(guildHallPendingKey(w)) || "null");
    if (data && typeof data.request_id === "string" && data.request_id.length <= 80 &&
      ["buy", "place", "move", "rotate", "store", "upgrade"].includes(data.action)) w.pendingOperation = data;
  } catch (error) {}
  return w.pendingOperation || null;
}
async function guildHallEditorCommand(w, action, fields = {}) {
  if (!guildHallWorldCurrent(w) || w.preview || !w.canManage || w.editorBusy) return;
  const pending = guildHallPending(w);
  if (pending && action !== "retry") { guildHallWorldStatus(w, "Resolva a operação pendente antes de iniciar outra."); return; }
  const command = action === "retry" ? pending : Object.assign({ action, char_id: w.characterId,
    expected_revision: w.data.hall.revision, request_id: crypto.randomUUID() }, fields);
  if (!command) return;
  if (!guildHallPending(w, command)) { guildHallWorldStatus(w, "Não foi possível preservar o pedido. Verifique o armazenamento do navegador antes de continuar."); return; }
  w.editorBusy = true;
  if (w.drawer) renderGuildHallEditor(w);
  try {
    const r = await guildApi("POST", "/api/guild/hall", Object.assign({}, command, accountLeaseFields()));
    if (!guildHallWorldCurrent(w)) return;
    const code = Number(r && (r.code == null ? r.status : r.code));
    if (!r || !r.data || typeof r.data.ok !== "boolean" || !Number.isInteger(code) || code < 200 || code === 408 || code === 429 || code >= 500) throw new Error("UNCONFIRMED_OPERATION");
    guildHallPending(w, null);
    if (r.data.ok) {
      w.selectedFurniture = null;
      guildHallWorldStatus(w, action === "buy" || command.action === "buy" ? "Compra confirmada. Os móveis estão no armazém da guild." :
        command.action === "upgrade" ? "Ampliação confirmada. Entrando no novo modelo." : "Decoração atualizada.");
    } else guildHallWorldStatus(w, r.data.msg || "Operação rejeitada. Atualizando o layout.");
    if (command.action === "upgrade") {
      await closeGuildHallWorld();
      openGuildHallWorld();
      return;
    }
    await guildHallWorldCall(w, "heartbeat");
  } catch (error) {
    guildHallWorldStatus(w, "Operação sem confirmação. Use Reconsultar operação: a mesma chave impede nova cobrança.");
  } finally {
    w.editorBusy = false;
    if (guildHallWorldCurrent(w) && w.drawer) renderGuildHallEditor(w);
  }
}
function closeGuildHallEditor(w) {
  if (w.drawer) w.drawer.remove();
  w.drawer = null; w.selectedFurniture = null;
}
function openGuildHallEditor(w) {
  if (!guildHallWorldCurrent(w)) return;
  if (w.drawer) { closeGuildHallEditor(w); return; }
  w.drawer = document.createElement("aside"); w.drawer.className = "gh-drawer";
  w.root.appendChild(w.drawer); w.editorTab = w.editorTab || "store";
  renderGuildHallEditor(w);
}
function renderGuildHallEditor(w) {
  if (!guildHallWorldCurrent(w) || !w.drawer) return;
  const search = w.editorSearch || "", category = w.editorCategory || "all";
  const definitions = w.definitions.filter((d) => (!search || d.name.toLowerCase().includes(search.toLowerCase())) &&
    (category === "all" || d.category === category));
  const pending = guildHallPending(w), locked = w.preview || !w.canManage || w.editorBusy || !!pending;
  const selected = w.data.hall.furniture.find((f) => f.id === w.selectedFurniture);
  const selectedDef = selected && w.definitions.find((d) => d.id === selected.catalogId);
  const nextTemplate = !w.preview && w.data.hall ? (w.templates || []).find((t) => t.stage === w.data.hall.stage + 1 && t.published && Number.isInteger(t.price)) : null;
  w.drawer.innerHTML = `<div class="gh-drawer-title"><strong>Guild Store & Decoração</strong><button type="button" data-gh-drawer-close aria-label="Fechar loja">Fechar</button></div>
    <div class="gh-drawer-tabs"><button type="button" data-gh-tab="store" aria-pressed="${w.editorTab === "store"}">Store</button><button type="button" data-gh-tab="storage" aria-pressed="${w.editorTab === "storage"}">Armazém (${w.data.hall.furniture.length})</button></div>
    ${w.preview ? '<p class="gh-notice">Somente prévia. Compras e edição persistente desativadas.</p>' : !w.canManage ? '<p class="gh-notice">Somente líderes e vices podem comprar e decorar.</p>' : ""}
    ${pending ? `<div class="gh-notice">Existe uma operação sem confirmação.<button type="button" data-gh-retry ${w.editorBusy ? "disabled" : ""}>Reconsultar operação</button></div>` : ""}
    ${nextTemplate ? `<div class="gh-selected"><strong>${guildEsc(nextTemplate.name)}</strong><p>Ampliação disponível. Móveis incompatíveis serão guardados no armazém.</p>
      <button type="button" data-gh-upgrade ${locked ? "disabled" : ""}>Ampliar por ${fmtFull(nextTemplate.price)} TC</button></div>` : ""}
    ${selectedDef ? `<div class="gh-selected"><strong>${guildEsc(selectedDef.name)}</strong><p>Clique no mapa para posicionar. O servidor valida ocupação e caminhos.</p>
      <button type="button" data-gh-rotate ${locked || selected.status !== "placed" || selectedDef.rotations.length < 2 ? "disabled" : ""}>Girar</button>
      <button type="button" data-gh-store ${locked || selected.status !== "placed" ? "disabled" : ""}>Guardar</button><button type="button" data-gh-cancel>Cancelar seleção</button></div>` : ""}
    <label class="gh-search">Buscar<input type="search" data-gh-search value="${guildEsc(search)}" maxlength="80" placeholder="Nome do móvel"></label>
    <label class="gh-search">Categoria<select data-gh-category><option value="all">Todas</option>${[...new Set(w.definitions.map((d) => d.category).filter(Boolean))].map((c) => `<option value="${guildEsc(c)}" ${c === category ? "selected" : ""}>${guildEsc(c)}</option>`).join("")}</select></label>
    <div class="gh-catalog">${w.editorTab === "store" ? definitions.map((d) => `<article><img loading="lazy" src="${guildEsc(d.sprite)}" alt=""><div><strong>${guildEsc(d.name)}</strong><small>${fmtFull(d.price)} TC · +1 Guild Point</small><span>${d.kind === "dummy" ? `+${Math.round((Number(w.dummyBonus) || 0) * 100)} pp por dummy adquirido · ilimitado` : d.placement === "wall" ? "Decoração de parede" : "Decoração"}</span></div><button type="button" data-gh-buy="${guildEsc(d.id)}" ${locked ? "disabled" : ""}>Comprar</button></article>`).join("") :
      w.data.hall.furniture.filter((f) => definitions.some((d) => d.id === f.catalogId)).map((f) => { const d = w.definitions.find((v) => v.id === f.catalogId); return `<article><img loading="lazy" src="${guildEsc(d.sprite)}" alt=""><div><strong>${guildEsc(d.name)}</strong><small>${f.status === "placed" ? `No mapa (${f.x}, ${f.y})` : "Guardado"}</small></div><button type="button" data-gh-select="${guildEsc(f.id)}" ${locked ? "disabled" : ""}>Selecionar</button></article>`; }).join("") || '<p class="gh-notice">Nenhum móvel neste filtro.</p>'}</div>`;
  w.drawer.querySelector("[data-gh-drawer-close]").onclick = () => closeGuildHallEditor(w);
  for (const button of w.drawer.querySelectorAll("[data-gh-tab]")) button.onclick = () => { w.editorTab = button.dataset.ghTab; renderGuildHallEditor(w); };
  w.drawer.querySelector("[data-gh-search]").onchange = (event) => { w.editorSearch = event.target.value; renderGuildHallEditor(w); };
  w.drawer.querySelector("[data-gh-category]").onchange = (event) => { w.editorCategory = event.target.value; renderGuildHallEditor(w); };
  const retry = w.drawer.querySelector("[data-gh-retry]"); if (retry) retry.onclick = () => guildHallEditorCommand(w, "retry");
  const upgrade = w.drawer.querySelector("[data-gh-upgrade]");
  if (upgrade && nextTemplate) upgrade.onclick = () => {
    if (window.confirm(`Ampliar para ${nextTemplate.name} por ${fmtFull(nextTemplate.price)} TC do Guild Bank? Móveis incompatíveis serão guardados.`))
      guildHallEditorCommand(w, "upgrade", { template_id: nextTemplate.id, expected_price: nextTemplate.price, catalog_version: w.catalogVersion });
  };
  for (const button of w.drawer.querySelectorAll("[data-gh-buy]")) button.onclick = () => {
    const d = w.definitions.find((v) => v.id === button.dataset.ghBuy);
    if (d && window.confirm(`Comprar ${d.name} por ${d.price} TC do Guild Bank? A guild recebe 1 Guild Point.`))
      guildHallEditorCommand(w, "buy", { catalog_id: d.id, quantity: 1, expected_price: d.price, catalog_version: w.catalogVersion });
  };
  for (const button of w.drawer.querySelectorAll("[data-gh-select]")) button.onclick = () => {
    w.selectedFurniture = button.dataset.ghSelect; renderGuildHallEditor(w);
    guildHallWorldStatus(w, "Móvel selecionado. Clique em uma posição no mapa para colocá-lo.");
  };
  const cancel = w.drawer.querySelector("[data-gh-cancel]"); if (cancel) cancel.onclick = () => { w.selectedFurniture = null; renderGuildHallEditor(w); };
  const store = w.drawer.querySelector("[data-gh-store]"); if (store) store.onclick = () => guildHallEditorCommand(w, "store", { furniture_id: selected.id });
  const rotate = w.drawer.querySelector("[data-gh-rotate]"); if (rotate) rotate.onclick = () => {
    const rotation = selectedDef.rotations[(selectedDef.rotations.indexOf(selected.rotation) + 1) % selectedDef.rotations.length];
    guildHallEditorCommand(w, "rotate", { furniture_id: selected.id, x: selected.x, y: selected.y, z: selected.z, rotation });
  };
}
function guildHallEditorPlace(w, x, y) {
  if (!w.selectedFurniture || w.preview || !w.canManage) return false;
  const item = w.data.hall.furniture.find((f) => f.id === w.selectedFurniture);
  if (!item) { w.selectedFurniture = null; return false; }
  const def = w.definitions.find((d) => d.id === item.catalogId);
  guildHallEditorCommand(w, item.status === "placed" ? "move" : "place", { furniture_id: item.id,
    x, y, z: w.data.template.floor, rotation: item.rotation == null ? def.rotations[0] : item.rotation });
  return true;
}
