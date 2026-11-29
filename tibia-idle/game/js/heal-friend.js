/* heal-friend.js — Aba "Curar aliado" do Helper (Druid/Monk)
 *
 * Restaurada do antigo party-ui.js: quando a UI multiplayer da party foi
 * removida, o painel OTC e o modal foram junto — mas a aba Curar aliado
 * continuava referenciada no index.html e no ui.js (renderHealFriend), o
 * que deixou a aba vazia. Aqui vivem só os helpers de party necessários
 * ao painel: nomes de vocação, miniatura de outfit e o render da aba.
 */

function partyVocName(voc) {
  return (typeof VOCATIONS !== "undefined" && VOCATIONS[voc] && VOCATIONS[voc].name)
    ? VOCATIONS[voc].name : voc;
}

/* Ícone pequeno da outfit do membro: canvas colorido preenchido após o
 * painel montar (evita mostrar o sheet base branco/preto inteiro). */
function partyOutfitHtml(member) {
  return `<div class="party-outfit-preview" data-party-preview="${member.id}"></div>`;
}

function partyLookKey(p) {
  const o = (p && p.outfit) || {};
  return [o.appearance || o.type || "", o.addons || 0,
    Array.isArray(o.colors) ? o.colors.join(",") : "",
    o.mount || "", o.lookMount || 0, (p && p.sex) || ""].join("|");
}

/* Compõe a miniatura com o look AO VIVO: entidade de combate, personagem
 * ativo, roster local e por último o snapshot da conta. Sem isso a linha
 * ficava com a outfit gravada na criação da party. */
function partyApplyOutfitPreview(host, member, size, tries) {
  if (!host || !member) return false;
  size = size || 32;
  tries = tries === undefined ? 20 : tries;
  const id = String(member.id);
  let source = member._p || member;
  const live = (typeof G !== "undefined" && G && G.combat && Array.isArray(G.combat.players))
    ? G.combat.players.find((e) => String(e && (e.id || (e.p && e.p.id))) === id) : null;
  if (live && live.p) source = live.p;
  else if (typeof G !== "undefined" && G && G.p && String(G.p.id) === id) source = G.p;
  else if (typeof resolvePlayerById === "function") {
    const resolved = resolvePlayerById(id);
    if (resolved && resolved.outfit) source = resolved;
  }
  const cached = typeof accountCharacterCacheRead === "function" ? accountCharacterCacheRead() : [];
  const summary = (cached || []).find((c) => String(c.id) === id) || null;
  const cand = [source.outfit,
    summary && summary.snapshot && summary.snapshot.outfit,
    member.outfit, summary && summary.outfit]
    .filter((o) => o && typeof o === "object");
  const outfit = cand.find((o) => o.appearance) || cand[0] || null;
  const preview = {
    id: source.id || member.id,
    name: source.name || member.name,
    voc: source.voc || member.voc || "knight",
    sex: source.sex || member.sex || (summary && summary.sex) || "male",
    outfit: outfit && typeof outfit === "object" ? Object.assign({}, outfit, {
      colors: Array.isArray(outfit.colors) ? outfit.colors.slice() : outfit.colors,
    }) : null,
  };
  if (typeof ensureOutfit === "function") ensureOutfit(preview);
  member.sex = preview.sex;
  member.outfit = preview.outfit;
  const key = partyLookKey(preview);
  if (host.dataset.look === key && host.querySelector("canvas")) return true;
  const temMontaria = !!(preview.outfit &&
    (preview.outfit.mount || preview.outfit.lookMount));
  let cv = null, parcial = false;
  if (typeof AppearanceRenderer !== "undefined") {
    cv = AppearanceRenderer.preview(member, "s");
    if (!cv && temMontaria) {
      cv = AppearanceRenderer.preview(member, "s", true);
      parcial = !!cv;
      if (parcial && host.dataset.partial === key &&
          host.querySelector("canvas")) return true;
    }
  }
  if (cv) {
    cv.style.width = size + "px";
    cv.style.height = size + "px";
    cv.style.imageRendering = "pixelated";
    host.innerHTML = "";
    host.appendChild(cv);
    host.dataset.look = parcial ? "" : key;
    host.dataset.partial = parcial ? key : "";
    return true;
  }
  if (tries > 0) {
    setTimeout(() => {
      if (host.isConnected) partyApplyOutfitPreview(host, member, size, tries - 1);
    }, 90);
    return false;
  }
  if (!host.querySelector("img,canvas")) {
    const sex = preview.sex === "female" ? "f" : "m";
    host.innerHTML = `<img src="assets/outfit/citizen-${sex}_s.png" alt="">`;
  }
  return false;
}

/* ------------------------------------------------------------------ */
/* HEAL FRIEND (Druid/Monk) — aba dentro do Helper                     */
/* ------------------------------------------------------------------ */

/* Magias de cura de ALIADO disponíveis (Druid/Monk). */
function healFriendSpells(p) {
  const ids = [];
  if (!p) return ids;
  const list = (typeof CanaryVocation !== "undefined" && CanaryVocation.friendHealSpellIds)
    ? CanaryVocation.friendHealSpellIds(p.voc)
    : ((p.voc === "druid" || p.voc === "elder druid")
      ? ["exura-sio", "exura-gran-sio", "exura-gran-mas-res"]
      : ((p.voc === "monk" || p.voc === "exalted monk") ? ["exura-tio-sio"] : []));
  for (const id of list) {
    if (SPELLS[id] && p.level >= (SPELLS[id].lvl || 1)) ids.push(id);
  }
  return ids;
}

/* Renderiza a aba HEAL FRIEND dentro do Helper (só Druid/Monk). */
function renderHealFriend(p) {
  const box = $("#helper-heal-friend-panel");
  if (!box || !p) return;
  const éDruid = p.voc === "druid" || p.voc === "elder druid";
  const éMonk = p.voc === "monk" || p.voc === "exalted monk";
  if (!éDruid && !éMonk) { box.style.display = "none"; return; }
  box.style.display = "";

  const cfg = p.config;
  if (cfg.healFriendAt === undefined) cfg.healFriendAt = 70;
  const selecionada = cfg.healFriendSpell || "";
  let healCfgDirty = false;
  if (!cfg.healFriendSpells) { cfg.healFriendSpells = {}; healCfgDirty = true; }
  const alvos = (typeof partyHealTargets === "function") ? partyHealTargets(p) : [];
  // Cada aliado pode ser ligado/desligado e recebe uma prioridade. Mantemos
  // os alvos existentes habilitados por padrão para não quebrar configs antigas.
  if (!cfg.healFriendTargets) cfg.healFriendTargets = {};
  alvos.forEach((m, i) => {
    const key = String(m.id);
    if (!cfg.healFriendTargets[key]) { cfg.healFriendTargets[key] = { enabled: true, priority: i + 1 }; healCfgDirty = true; }
  });

  if (!cfg.healFriendPriority) cfg.healFriendPriority = "friend";
  let h = `<div class="small dim mb4" style="color:#9ce84a;font-weight:bold">❤️ HEAL FRIEND — curar aliados da party</div>
    <div class="mt6 mb8"><label class="small dim">Prioridade do grupo Healing</label>
      <select id="helper-heal-priority" style="width:100%"><option value="friend" ${cfg.healFriendPriority === "friend" ? "selected" : ""}>Priorizar Exura Sio / aliados</option><option value="self" ${cfg.healFriendPriority === "self" ? "selected" : ""}>Priorizar auto cura</option></select></div>`;

  // seleção de magia de aliado
  const spells = healFriendSpells(p);
  spells.forEach((id) => { if (!cfg.healFriendSpells[id]) { cfg.healFriendSpells[id] = { enabled: selecionada === id, at: cfg.healFriendAt || 70, minTargets: 2 }; healCfgDirty = true; } });
  if (healCfgDirty && typeof saveCharacterToRoster === "function") saveCharacterToRoster(p);
  if (!spells.length) {
    h += `<div class="tiny dim">As magias de cura de aliado desbloqueiam com o nível.</div>`;
    box.innerHTML = h;
    return;
  }
  h += `<div class="small dim mb4">Magia de aliado:</div>
    <div class="list" style="max-height:110px">` + spells.map((id) => {
      const s = SPELLS[id];
      const rule = cfg.healFriendSpells[id];
      const sel = !!rule.enabled;
      const mass = /gran mas res/i.test(id);
      const faixa = typeof spellRangeText === "function" ? spellRangeText(p, s) : "";
      return `<div class="shop-row ${sel ? "selected" : ""}" style="cursor:pointer" data-heal-friend-spell="${id}">
        ${spellIcon(s)}
        <div style="flex:1;min-width:0">
          <div class="small">${s.name}
            ${faixa ? `<span style="color:#7ae87a">· ${faixa} hp</span>` : ""}</div>
          <div class="tiny dim">${s.words ? `<b>${s.words}</b> · ` : ""}${s.mana} mana · nv ${s.lvl} · cd ${Math.round((s.cd||1000)/1000)}s
            ${mass ? `<span style="color:#ffd65a">· mass (2+ aliados feridos)</span>` : ""}</div>
        </div>
        <label class="tiny"><input type="checkbox" data-heal-friend-spell="${id}" ${sel ? "checked" : ""}> ativa</label>
        <label class="tiny dim">HP% <input type="number" min="1" max="99" value="${rule.at}" data-heal-friend-at="${id}" style="width:38px"></label>
        ${mass ? `<label class="tiny dim">aliados <input type="number" min="2" max="8" value="${rule.minTargets || 2}" data-heal-friend-min="${id}" style="width:34px"></label>` : ""}
      </div>`;
    }).join("") + `</div>`;



  // lista de aliados da party com HP
  h += `<div class="small dim mt8 mb4">Aliados na party (${alvos.length}):</div>`;
  if (!alvos.length) {
    h += `<div class="tiny dim">Nenhum aliado na party — convide membros para curá-los.</div>`;
  } else {
    h += alvos.map((m) => {
      const pct = m.maxHp > 0 ? Math.round((m.hp || 0) * 100 / m.maxHp) : 0;
      const ferido = m.maxHp > 0 && Object.values(cfg.healFriendSpells || {}).some((r) => r.enabled && pct < (r.at || r.hpBelow || 70));
      const targetCfg = cfg.healFriendTargets[String(m.id)] || { enabled: true, priority: 1 };
      return `<div class="party-member-row" style="cursor:default">
        <label class="tiny" title="Incluir este aliado no Heal Friend"><input type="checkbox" data-heal-target-enabled="${m.id}" ${targetCfg.enabled ? "checked" : ""}> curar</label>
        <div class="ppm-outfit">${partyOutfitHtml(m)}</div>
        <div class="ppm-info">
          <div class="ppm-name">${m.name}</div>
          <div class="ppm-meta">nv ${m.level || "?"} · ${partyVocName(m.voc)}</div>
          <div class="party-pbar"><div class="fill hp" style="width:${Math.max(0,Math.min(100,pct))}%"></div>
            <span class="val">${fmtFull(Math.floor(m.hp||0))}/${fmtFull(m.maxHp||0)}</span></div>
        </div>
        <label class="tiny dim">prio <input type="number" min="1" max="99" value="${targetCfg.priority}" data-heal-target-priority="${m.id}" style="width:38px"></label>
        <span class="tiny" style="color:${ferido ? "#ff9090" : "#9ce84a"}">${ferido ? "ferido" : "ok"}</span>
      </div>`;
    }).join("");
  }
  h += `<div class="tiny dim mt4">A cura aplica de verdade nos aliados (save deles). A Mass Healing
    (exura gran mas res) só dispara com <b>2+ aliados feridos</b> ao alcance.</div>`;
  box.innerHTML = h;
  // Preview 15x colorida no próprio painel Heal Friend (não usa sheet base).
  for (const m of alvos) {
    const host = box.querySelector(`[data-party-preview="${m.id}"]`);
    if (host) partyApplyOutfitPreview(host, m, 32);
  }

  // handlers
  const priority = $("#helper-heal-priority");
  if (priority) priority.addEventListener("change", () => { cfg.healFriendPriority = priority.value; if (typeof saveCharacterToRoster === "function") saveCharacterToRoster(p); });
  // Delegação única: os controles sobrevivem a re-renderizações e não
  // dependem do label/card pai para ativar a checkbox.
  box.onchange = (ev) => {
    const el = ev.target;
    if (el.dataset.healFriendSpell) {
      const id = el.dataset.healFriendSpell;
      cfg.healFriendSpells[id].enabled = !!el.checked;
    } else if (el.dataset.healFriendAt) {
      const id = el.dataset.healFriendAt;
      cfg.healFriendSpells[id].at = Math.max(1, Math.min(99, parseInt(el.value, 10) || 70));
    } else if (el.dataset.healFriendMin) {
      const id = el.dataset.healFriendMin;
      cfg.healFriendSpells[id].minTargets = Math.max(2, Math.min(8, parseInt(el.value, 10) || 2));
    } else return;
    if (typeof saveCharacterToRoster === "function") saveCharacterToRoster(p);
    renderHealFriend(p);
  };
  $$("#helper-heal-friend-panel [data-heal-target-enabled]").forEach((el) => el.addEventListener("change", () => {
    const key = String(el.dataset.healTargetEnabled);
    cfg.healFriendTargets[key] = cfg.healFriendTargets[key] || { priority: 1 };
    cfg.healFriendTargets[key].enabled = el.checked;
    if (typeof saveCharacterToRoster === "function") saveCharacterToRoster(p);
  }));
  $$("#helper-heal-friend-panel [data-heal-target-priority]").forEach((el) => el.addEventListener("change", () => {
    const key = String(el.dataset.healTargetPriority);
    cfg.healFriendTargets[key] = cfg.healFriendTargets[key] || { enabled: true };
    cfg.healFriendTargets[key].priority = Math.max(1, Math.min(99, parseInt(el.value, 10) || 1));
    el.value = cfg.healFriendTargets[key].priority;
    if (typeof saveCharacterToRoster === "function") saveCharacterToRoster(p);
  }));
}
