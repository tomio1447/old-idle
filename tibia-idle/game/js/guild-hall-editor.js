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
      ["buy", "place", "move", "rotate", "store", "unfold", "fold", "upgrade"].includes(data.action)) w.pendingOperation = data;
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
    /* Posicionamento em sequência: depois de um "place" confirmado, a
     * próxima unidade guardada do MESMO item já vem selecionada — quem
     * cobre o chão com 24 carpets não volta ao armazém entre cada um.
     * "move" não encadeia: reposicionar é sempre um item por vez. */
    if (r.data.ok && command.action === "place" && guildHallWorldCurrent(w)) {
      const placedItem = w.data.hall.furniture.find((f) => f.id === command.furniture_id);
      const rest = placedItem ? w.data.hall.furniture.filter((f) =>
        f.catalogId === placedItem.catalogId && f.status !== "placed") : [];
      if (rest.length) {
        w.selectedFurniture = rest[0].id;
        guildHallWorldStatus(w, `Posicionado! Restam ${rest.length} — clique no mapa para a próxima unidade.`);
      }
    }
  } catch (error) {
    guildHallWorldStatus(w, "Operação sem confirmação. Use Reconsultar operação: a mesma chave impede nova cobrança.");
  } finally {
    w.editorBusy = false;
    if (guildHallWorldCurrent(w) && w.drawer) renderGuildHallEditor(w);
  }
}
function closeGuildHallItemMenu(w) {
  if (w.itemMenu) { w.itemMenu.remove(); w.itemMenu = null; }
}
/* Menu de contexto ao clicar em um móvel posicionado no modo decoração:
 * Reposicionar (vira seleção para o próximo clique no mapa), Guardar no
 * armazém e Rotacionar quando o item tem mais de uma rotação. */
function openGuildHallItemMenu(w, item, clientX, clientY) {
  closeGuildHallItemMenu(w);
  const def = w.definitions.find((d) => d.id === item.catalogId);
  if (!def || item.status !== "placed") return;
  const stage = w.canvas.parentElement, s = stage.getBoundingClientRect();
  const menu = document.createElement("div"); menu.className = "gh-item-menu";
  /* Carpet aberto é cobertura de piso (NotMoveable como no Tibia real):
   * só Recolher/Guardar. Fechado e abrável ganha "Abrir aqui". */
  menu.innerHTML = `<strong>${guildEsc(def.name)}</strong>
    ${item.unfolded ? '<button type="button" data-act="fold">Recolher</button>' : ""}
    ${!item.unfolded ? '<button type="button" data-act="move">Reposicionar</button>' : ""}
    ${!item.unfolded && def.rotations.length >= 2 ? '<button type="button" data-act="rotate">Rotacionar</button>' : ""}
    ${!item.unfolded && def.unfoldsTo ? '<button type="button" data-act="unfold">Abrir aqui</button>' : ""}
    <button type="button" data-act="store">Guardar no armazém</button>
    <button type="button" data-act="close">Cancelar</button>`;
  menu.style.left = `${Math.max(4, Math.min(clientX - s.left, s.width - 190))}px`;
  menu.style.top = `${Math.max(4, Math.min(clientY - s.top, s.height - 150))}px`;
  stage.appendChild(menu); w.itemMenu = menu;
  const move = menu.querySelector('[data-act="move"]');
  if (move) move.onclick = () => {
    w.selectedFurniture = item.id; closeGuildHallItemMenu(w);
    if (w.drawer) renderGuildHallEditor(w); else if (w.canvas) w.canvas.style.cursor = "crosshair";
    guildHallWorldStatus(w, "Reposicionar: clique no mapa na nova posição.");
  };
  menu.querySelector('[data-act="store"]').onclick = () => {
    closeGuildHallItemMenu(w); guildHallEditorCommand(w, "store", { furniture_id: item.id });
  };
  const rot = menu.querySelector('[data-act="rotate"]');
  if (rot) rot.onclick = () => {
    closeGuildHallItemMenu(w);
    const rotation = def.rotations[(def.rotations.indexOf(item.rotation) + 1) % def.rotations.length];
    guildHallEditorCommand(w, "rotate", { furniture_id: item.id, x: item.x, y: item.y, z: item.z, rotation });
  };
  const unfold = menu.querySelector('[data-act="unfold"]');
  if (unfold) unfold.onclick = () => {
    closeGuildHallItemMenu(w); guildHallEditorCommand(w, "unfold", { furniture_id: item.id });
  };
  const fold = menu.querySelector('[data-act="fold"]');
  if (fold) fold.onclick = () => {
    closeGuildHallItemMenu(w); guildHallEditorCommand(w, "fold", { furniture_id: item.id });
  };
  menu.querySelector('[data-act="close"]').onclick = () => closeGuildHallItemMenu(w);
}
function closeGuildHallEditor(w) {
  closeGuildHallItemMenu(w);
  if (w.drawer) w.drawer.remove();
  w.drawer = null; w.selectedFurniture = null;
  if (w.canvas) w.canvas.style.cursor = "";
  if (!w.preview && typeof guildHallWorldSetDeco === "function") guildHallWorldSetDeco(w, false);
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
  if (w.canvas) w.canvas.style.cursor = selectedDef ? "crosshair" : "";
  const nextTemplate = !w.preview && w.data.hall ? (w.templates || []).find((t) => t.stage === w.data.hall.stage + 1 && t.published && Number.isInteger(t.price)) : null;
  w.drawer.innerHTML = `<div class="gh-drawer-title"><strong>Guild Store & Decoração</strong><button type="button" data-gh-drawer-close aria-label="Fechar loja">Fechar</button></div>
    <div class="gh-drawer-tabs"><button type="button" data-gh-tab="store" aria-pressed="${w.editorTab === "store"}">Store</button><button type="button" data-gh-tab="storage" aria-pressed="${w.editorTab === "storage"}">Armazém (${w.data.hall.furniture.length})</button></div>
    ${w.preview ? '<p class="gh-notice">Somente prévia. Compras e edição persistente desativadas.</p>' : !w.canManage ? '<p class="gh-notice">Somente líderes e vices podem comprar e decorar.</p>' : ""}
    ${pending ? `<div class="gh-notice">Existe uma operação sem confirmação.<button type="button" data-gh-retry ${w.editorBusy ? "disabled" : ""}>Reconsultar operação</button></div>` : ""}
    ${nextTemplate ? `<div class="gh-selected"><strong>${guildEsc(nextTemplate.name)}</strong><p>Ampliação disponível. Móveis incompatíveis serão guardados no armazém.</p>
      <button type="button" data-gh-upgrade ${locked ? "disabled" : ""}>Ampliar por ${fmtFull(nextTemplate.price)} TC</button></div>` : ""}
    ${selectedDef ? `<div class="gh-selected"><strong>${guildEsc(selectedDef.name)}</strong><p>Clique no mapa para posicionar. O servidor valida ocupação e caminhos.${selected.status !== "placed" ? (() => { const n = w.data.hall.furniture.filter((f) => f.catalogId === selected.catalogId && f.status !== "placed").length; return n > 1 ? ` Restam ${n} unidades — posicionamento em sequência ativo.` : ""; })() : ""}</p>
      <button type="button" data-gh-rotate ${locked || selected.status !== "placed" || selectedDef.rotations.length < 2 ? "disabled" : ""}>Girar</button>
      <button type="button" data-gh-store ${locked || selected.status !== "placed" ? "disabled" : ""}>Guardar</button><button type="button" data-gh-cancel>Cancelar seleção</button></div>` : ""}
    <label class="gh-search">Buscar<input type="search" data-gh-search value="${guildEsc(search)}" maxlength="80" placeholder="Nome do móvel"></label>
    <label class="gh-search">Categoria<select data-gh-category><option value="all">Todas</option>${[...new Set(w.definitions.map((d) => d.category).filter(Boolean))].map((c) => `<option value="${guildEsc(c)}" ${c === category ? "selected" : ""}>${guildEsc(c)}</option>`).join("")}</select></label>
    <div class="gh-catalog">${w.editorTab === "store" ? definitions.map((d) => { const pack = Math.max(1, Math.floor(Number(d.count) || 1)); const packMax = Math.max(1, Math.floor(100 / pack)); const qty = Math.max(1, Math.min(packMax, Number(w.buyQty && w.buyQty[d.id]) || 1)); return `<article><img loading="lazy" src="${guildEsc(d.sprite)}" alt=""><div><strong>${guildEsc(d.name)}</strong><small>${fmtFull(d.price)} TC · +${pack} Guild Point${pack > 1 ? "s" : ""}${pack > 1 ? ` · pack de ${pack}` : ""}</small><span>${d.kind === "dummy" ? `+${Math.round((Number(w.dummyStoreBonus) || 0) * 100)}% ao treinar · +${Math.round((Number(w.dummyBonus) || 0) * 100)} pp por dummy adquirido` : d.kind === "shrine" ? "+1 coleta extra da recompensa diária por server save" : d.kind === "imbue" ? "Imbui com +12h de duração em qualquer imbuement" : d.placement === "wall" ? "Decoração de parede" : "Decoração"}</span></div><div class="gh-buy"><div class="gh-qty"><button type="button" data-gh-dec="${guildEsc(d.id)}" ${locked || qty <= 1 ? "disabled" : ""}>−</button><span>×${qty}</span><button type="button" data-gh-inc="${guildEsc(d.id)}" ${locked || qty >= packMax ? "disabled" : ""}>+1</button></div><button type="button" data-gh-buy="${guildEsc(d.id)}" ${locked ? "disabled" : ""}>Comprar${pack > 1 ? ` ×${qty * pack}` : qty > 1 ? ` ×${qty}` : ""}</button></div></article>`; }).join("") :
      (() => {
        const list = w.data.hall.furniture.filter((f) => definitions.some((d) => d.id === f.catalogId));
        const defOf = (f) => w.definitions.find((v) => v.id === f.catalogId);
        /* Itens iguais empilham: guardados por catalogId (Selecionar pega
         * a primeira unidade — após posicionar, o editor auto-seleciona a
         * próxima do mesmo item), posicionados também por catalogId. */
        const groups = new Map();
        for (const f of list) {
          const g = groups.get(f.catalogId) || { def: defOf(f), stored: [], placed: 0, unfolded: 0 };
          if (f.status === "placed") { g.placed++; if (f.unfolded) g.unfolded++; }
          else g.stored.push(f.id);
          groups.set(f.catalogId, g);
        }
        const rows = [];
        for (const g of groups.values()) {
          const d = g.def;
          if (g.stored.length) rows.push(`<article><img loading="lazy" src="${guildEsc(d.sprite)}" alt=""><div><strong>${guildEsc(d.name)} <b class="gh-stack">×${g.stored.length}</b></strong><small>Guardado no armazém</small></div><button type="button" data-gh-select="${guildEsc(g.stored[0])}" ${locked ? "disabled" : ""}>Selecionar</button></article>`);
          if (g.placed) rows.push(`<article><img loading="lazy" src="${guildEsc(d.sprite)}" alt=""><div><strong>${guildEsc(d.name)} <b class="gh-stack">×${g.placed}</b></strong><small>No mapa${g.unfolded ? ` · ${g.unfolded} aberto${g.unfolded > 1 ? "s" : ""}` : ""}</small></div><span class="gh-placed-tag">Já posicionado</span></article>`);
        }
        return rows.join("") || '<p class="gh-notice">Nenhum móvel neste filtro.</p>';
      })()}</div>`;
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
  for (const button of w.drawer.querySelectorAll("[data-gh-inc]")) button.onclick = () => {
    const def = w.definitions.find((v) => v.id === button.dataset.ghInc);
    const packMax = Math.max(1, Math.floor(100 / Math.max(1, Math.floor(Number(def && def.count) || 1))));
    w.buyQty = w.buyQty || {};
    w.buyQty[button.dataset.ghInc] = Math.min(packMax, (Number(w.buyQty[button.dataset.ghInc]) || 1) + 1);
    renderGuildHallEditor(w);
  };
  for (const button of w.drawer.querySelectorAll("[data-gh-dec]")) button.onclick = () => {
    w.buyQty = w.buyQty || {};
    w.buyQty[button.dataset.ghDec] = Math.max(1, (Number(w.buyQty[button.dataset.ghDec]) || 1) - 1);
    renderGuildHallEditor(w);
  };
  for (const button of w.drawer.querySelectorAll("[data-gh-buy]")) button.onclick = () => {
    const d = w.definitions.find((v) => v.id === button.dataset.ghBuy);
    const pack = Math.max(1, Math.floor(Number(d && d.count) || 1));
    const qty = d ? Math.max(1, Math.min(Math.floor(100 / pack), Number(w.buyQty && w.buyQty[d.id]) || 1)) : 1;
    const units = qty * pack;
    if (d && window.confirm(`Comprar ${units} × ${d.name} por ${fmtFull(d.price * qty)} TC do Guild Bank? A guild recebe ${units} Guild Point${units > 1 ? "s" : ""}.`))
      guildHallEditorCommand(w, "buy", { catalog_id: d.id, quantity: qty, expected_price: d.price, catalog_version: w.catalogVersion });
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
  /* Valida no cliente antes do POST — o fantasma já marca vermelho, mas o
   * clique precisa explicar o motivo ("SQM ocupado por X", "protegido")
   * em vez de cair na rejeição genérica do servidor. */
  const reason = guildHallPlacementCheck(w, item, def, x, y, w.data.template.width, w.data.template.height);
  if (reason) { guildHallWorldStatus(w, guildHallPlacementReasonText(w, reason)); return true; }
  guildHallEditorCommand(w, item.status === "placed" ? "move" : "place", { furniture_id: item.id,
    x, y, z: w.data.template.floor, rotation: item.rotation == null ? def.rotations[0] : item.rotation });
  return true;
}
/* Motivo legível da recusa de posicionamento — mesmas causas do
 * validateLayout do servidor. */
function guildHallPlacementReasonText(w, reason) {
  if (!reason) return "";
  if (reason === "slot") return "SQM fora da área decorável — móveis de piso só aceitam células marcadas como decoráveis.";
  if (reason === "access") return "Esse posicionamento bloquearia o acesso essencial — saída, serviço ou dummy ficariam inalcançáveis.";
  if (reason.startsWith("occupied:")) {
    const owner = w.definitions.find((d) => d.id === reason.slice(9));
    return `SQM ocupado por ${owner ? owner.name : "outro móvel"} — a pegada já cobre essa célula.`;
  }
  return "Posição inválida.";
}
/* Validação cliente da pegada — espelha validateLayout do servidor
 * (camada wall/floor, slots, células protegidas e sobreposição) e o
 * teste de acessibilidade. Retorna null (válido) ou o motivo da recusa. */
function guildHallPlacementCheck(w, item, def, gx, gy, cols, rows) {
  const key = (p) => `${p.x},${p.y}`, wall = def.placement === "wall";
  const template = w.data.template;
  let slotList = wall ? template.wallSlots || [] : template.decorable || template.walkable;
  if (wall && !slotList.length && Array.isArray(template.walkable)) {
    const walk = new Set(template.walkable.map(key));
    slotList = []; for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) if (!walk.has(`${x},${y}`)) slotList.push({ x, y });
  }
  const slots = new Set(slotList.map(key));
  /* Spawn/saída/serviços não são mais protegidos — a casa pode ser
   * mobiliada inteira; o espelho do validateLayout usa pickEntry. */
  const occupied = new Map();
  for (const other of w.data.hall.furniture) {
    if (other.status !== "placed" || other.id === item.id) continue;
    const od = w.definitions.find((d) => d.id === other.catalogId);
    /* Carpet aberto não ocupa a célula — espelha o validateLayout do servidor. */
    if (!od || (other.unfolded && od.unfoldsTo)) continue;
    const orot = other.rotation === 90 || other.rotation === 270;
    const ow = orot ? od.height : od.width, oh = orot ? od.width : od.height;
    const layer = od.placement === "wall" ? "wall:" : "floor:";
    for (let yy = other.y; yy < other.y + oh; yy++) for (let xx = other.x; xx < other.x + ow; xx++) occupied.set(layer + xx + "," + yy, od.id);
  }
  const rotation = item.rotation == null ? def.rotations[0] : item.rotation;
  const rotated = rotation === 90 || rotation === 270;
  const fw = rotated ? def.height : def.width, fh = rotated ? def.width : def.height;
  for (let yy = gy; yy < gy + fh; yy++) for (let xx = gx; xx < gx + fw; xx++) {
    const k = `${xx},${yy}`;
    if (xx < 0 || yy < 0 || xx >= cols || yy >= rows || !slots.has(k)) return "slot";
    const owner = occupied.get((wall ? "wall:" : "floor:") + k);
    if (owner) return "occupied:" + owner;
  }
  /* Espelha o acesso essencial do validateLayout do servidor (BFS
   * spawn→saída/serviços + célula adjacente livre em cada dummy) — só
   * itens bloqueantes podem selar um caminho. Sem isso a célula ficava
   * verde e o servidor rejeitava o place com "acesso essencial
   * bloqueado". */
  if (def.blocking && !wall) {
    const blocked = new Set(), dummies = [];
    const pushCells = (f, od) => {
      const orot = f.rotation === 90 || f.rotation === 270;
      const ow = orot ? od.height : od.width, oh = orot ? od.width : od.height;
      const cells = [];
      for (let yy = f.y; yy < f.y + oh; yy++) for (let xx = f.x; xx < f.x + ow; xx++) cells.push({ x: xx, y: yy });
      if (od.blocking && od.placement !== "wall") for (const c of cells) blocked.add(c.x + "," + c.y);
      if (od.kind === "dummy") dummies.push(cells);
    };
    for (const other of w.data.hall.furniture) {
      if (other.status !== "placed" || other.id === item.id) continue;
      const od = w.definitions.find((d) => d.id === other.catalogId);
      if (!od || (other.unfolded && od.unfoldsTo)) continue;
      pushCells(other, od);
    }
    pushCells({ x: gx, y: gy, rotation }, def);
    if (!guildHallAccessCheck(w, blocked, dummies)) return "access";
  }
  return null;
}
/* Espelho de accessible()/pickEntry em properties.js: a entrada nasce no
 * spawn ou na primeira adjacente livre; saída/serviços contam como
 * alcançados estando livres ou com vizinho alcançável; e todo dummy tem
 * vizinho alcançável. */
function guildHallAccessCheck(w, blocked, dummies) {
  const t = w.data.template || {}, key2 = (x, y) => x + "," + y;
  const walk = new Set((t.walkable || []).map((p) => key2(p.x, p.y)));
  const free = new Set([...walk].filter((k) => !blocked.has(k)));
  const dirs = [[0, 1], [0, -1], [-1, 0], [1, 0]];
  const around = (p) => dirs.map(([dx, dy]) => ({ x: p.x + dx, y: p.y + dy }));
  const spawn = t.spawn;
  if (!spawn) return false;
  let start = free.has(key2(spawn.x, spawn.y)) ? spawn : around(spawn).find((n) => free.has(key2(n.x, n.y)));
  if (!start) return false;
  const reached = new Set([key2(start.x, start.y)]), queue = [start];
  for (let i = 0; i < queue.length; i++) {
    const p = queue[i];
    for (const [dx, dy] of dirs) {
      const k = key2(p.x + dx, p.y + dy);
      if (!free.has(k) || reached.has(k)) continue;
      reached.add(k); queue.push({ x: p.x + dx, y: p.y + dy });
    }
  }
  const usable = (p) => reached.has(key2(p.x, p.y)) || around(p).some((n) => reached.has(key2(n.x, n.y)));
  if (![t.exit, ...(t.services || [])].filter(Boolean).every(usable)) return false;
  return dummies.every((cells) => cells.some((p) =>
    dirs.some(([dx, dy]) => reached.has(key2(p.x + dx, p.y + dy)))));
}
function guildHallWorldDrawGhost(w, ctx, tile, cols, rows) {
  const item = w.data.hall.furniture.find((f) => f.id === w.selectedFurniture);
  const def = item && w.definitions.find((d) => d.id === item.catalogId);
  if (!def || !w.hover) return;
  const rotation = item.rotation == null ? def.rotations[0] : item.rotation;
  const rotated = rotation === 90 || rotation === 270;
  const fw = rotated ? def.height : def.width, fh = rotated ? def.width : def.height;
  const ok = !guildHallPlacementCheck(w, item, def, w.hover.x, w.hover.y, cols, rows);
  const img = Sprites.get(`assets/furniture/${def.id}-${rotation}.png`);
  if (img && img.complete && img.naturalWidth) {
    ctx.save(); ctx.globalAlpha = 0.45;
    ctx.drawImage(img, (w.hover.x + 1) * tile - img.naturalWidth * tile / 32, (w.hover.y + 1) * tile - img.naturalHeight * tile / 32,
      img.naturalWidth * tile / 32, img.naturalHeight * tile / 32);
    ctx.restore();
  }
  ctx.save();
  ctx.fillStyle = ok ? "rgba(110,232,74,.14)" : "rgba(255,90,74,.14)";
  ctx.strokeStyle = ok ? "#6ee84a" : "#ff5a4a"; ctx.lineWidth = 2;
  ctx.fillRect(w.hover.x * tile, w.hover.y * tile, fw * tile, fh * tile);
  ctx.strokeRect(w.hover.x * tile + 1, w.hover.y * tile + 1, fw * tile - 2, fh * tile - 2);
  ctx.restore();
}
