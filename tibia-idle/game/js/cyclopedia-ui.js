/*
 * cyclopedia-ui.js — a janela da Cyclopedia
 *
 * Layout do cliente: coluna de abas a esquerda com os icones oficiais e o
 * conteudo a direita. As abas que o jogo ainda nao sustenta aparecem, mas
 * dizem exatamente o que falta em vez de mostrar uma tela falsa.
 */
"use strict";

const CYCLO = { aba: "bestiary", sub: "stats", filtro: "all", busca: "",
                sel: null };

function cycloIcon(aba, ativo) {
  return `assets/ui/cyclopedia/${aba.icone}_${ativo ? "on" : "off"}.png`;
}

function closeCyclopediaModal() {
  const modal = $("#modal");
  if (modal) modal.classList.remove("show", "wide", "modal-cyclo");
}

function cycloCharmIdFromEl(el) {
  if (!el) return typeof resolveCharmId === "function" ? resolveCharmId(CYCLO.charmSel) : CYCLO.charmSel;
  const raw = el.getAttribute("data-charm-id") || (el.dataset && el.dataset.charmId) || CYCLO.charmSel;
  return typeof resolveCharmId === "function" ? resolveCharmId(raw) : raw;
}

function openCyclopedia(aba) {
  const p = G.p;
  if (!p) return;
  ensureCyclopedia(p);
  ensureWardrobe(p);
  if (aba) CYCLO.aba = aba;
  /* A sidebar só tem as 5 abas — se o estado ficou numa aba removida
   * (ex.: "hunts"), volta para o bestiário em vez de tela vazia. */
  if (!CYCLO_ABAS.some((a) => a.id === CYCLO.aba)) CYCLO.aba = "bestiary";

  $("#modal-body").classList.remove("chard-modal-shell");
  $("#modal-body").innerHTML = `
    <div class="cyclo-header">
      <div class="cyclo-title">📖 Cyclopedia</div>
      <div class="cyclo-header-right">
        <span class="cyclo-gold-pill" id="cyclo-gold"></span>
        <button class="cyclo-close" id="cyclo-close" aria-label="Fechar">✕</button>
      </div>
    </div>
    <div class="panel-body cyclo-wrap">
      <div class="cyclo-tabs" id="cyclo-tabs"></div>
      <div class="cyclo-content" id="cyclo-content"></div>
    </div>`;
  $("#modal").classList.add("show");
  $("#modal").classList.add("wide");
  $("#modal").classList.add("modal-cyclo");
  $("#cyclo-close").addEventListener("click", () => {
    $("#modal").classList.remove("show", "wide", "modal-cyclo");
  });
  renderCycloTabs();
  renderCycloContent();
}

function renderCycloTabs() {
  const el = $("#cyclo-tabs");
  if (!el) return;
  el.innerHTML = CYCLO_ABAS.map((a) => `
    <div class="cyclo-tab ${CYCLO.aba === a.id ? "active" : ""}
                ${a.pronta ? "" : "indisponivel"}" data-cyclo-tab="${a.id}">
      <img src="${cycloIcon(a, CYCLO.aba === a.id)}" alt="">
      <span>${a.nome}</span>
    </div>`).join("");
  $$("#cyclo-tabs [data-cyclo-tab]").forEach((b) =>
    b.addEventListener("click", () => {
      CYCLO.aba = b.dataset.cycloTab;
      CYCLO.sel = null;
      CYCLO.bossSel = null;
      CYCLO.busca = "";
      CYCLO.pag = 0;
      CYCLO.filtro = "all";
      CYCLO.slotPick = 0;
      CYCLO.slotBusca = "";
      renderCycloTabs();
      renderCycloContent();
    }));
  const g = $("#cyclo-gold");
  if (g) g.textContent = fmtFull(G.p.gold) + " gp";
}

function renderCycloContent() {
  const el = $("#cyclo-content");
  if (!el) return;
  const p = G.p;
  const aba = CYCLO_ABAS.find((a) => a.id === CYCLO.aba);
  if (!aba) return;
  if (!aba.pronta) {
    el.innerHTML = `
      <div class="cyclo-vazio">
        <img src="${cycloIcon(aba, true)}" alt="" style="opacity:.5">
        <div class="small mt8" style="color:#d4af37">${aba.nome}</div>
        <div class="tiny dim mt4" style="max-width:340px;line-height:1.5">
          Existe no cliente oficial, mas ainda não no jogo.<br><br>
          <b>O que falta:</b> ${aba.falta}
        </div>
      </div>`;
    return;
  }
  ({
    character: renderCycloCharacter,
    bestiary: renderCycloBestiary,
    bosstiary: renderCycloBosstiary,
    bossSlot: renderCycloBossSlots,
    charms: renderCycloCharms,
    items: renderCycloItems,
  }[CYCLO.aba] || (() => { el.innerHTML = ""; }))(p, el);
}

/* ------------------------------------------------------------ personagem */

const CYCLO_CHAR_SUBS = [
  { id: "stats", nome: "Estatísticas", icone: "icon_generalstats" },
  { id: "combat", nome: "Combate", icone: "icon-character-generalstats-combatstats" },
  { id: "items", nome: "Itens", icone: "icon_items" },
  { id: "appearance", nome: "Aparências", icone: "icon_outfitsmounts" },
];

function renderCycloCharacter(p, el) {
  el.innerHTML = `
    <div class="cyclo-subtabs" id="cyclo-subs">
      ${CYCLO_CHAR_SUBS.map((s) => `
        <button class="sm ${CYCLO.sub === s.id ? "primary" : ""}"
                data-cyclo-sub="${s.id}">
          <img src="assets/ui/cyclopedia/character/${s.icone}.png"
               style="width:14px;height:14px;vertical-align:-2px" alt="">
          ${s.nome}
        </button>`).join("")}
    </div>
    <div id="cyclo-sub-body"></div>`;
  $$("#cyclo-subs [data-cyclo-sub]").forEach((b) =>
    b.addEventListener("click", () => {
      CYCLO.sub = b.dataset.cycloSub;
      renderCycloCharacter(p, el);
    }));
  const body = $("#cyclo-sub-body");
  ({
    stats: cycloStats, combat: cycloCombat,
    items: cycloItems, appearance: cycloAppearance,
  }[CYCLO.sub] || cycloStats)(p, body);
}

function linhaStat(k, v) {
  return `<div class="stat-row"><span class="k">${k}</span>
          <span class="v">${v}</span></div>`;
}

function cycloStats(p, el) {
  const max = maxStats(p);
  const g = gearStats(p);
  const prox = expForLevel(p.level + 1);
  const atual = expForLevel(p.level);
  el.innerHTML = `
    <div class="cyclo-cols">
      <div>
        <div class="small dim mb4">Geral</div>
        ${linhaStat("Nome", p.name)}
        ${linhaStat("Vocação", VOCATIONS[p.voc].name)}
        ${linhaStat("Nível", p.level)}
        ${linhaStat("Experiência", fmtFull(Math.floor(p.exp)))}
        ${linhaStat("Para o próximo nível",
                    fmtFull(Math.max(0, prox - Math.floor(p.exp))))}
        ${linhaStat("Progresso",
          Math.floor(((p.exp - atual) / Math.max(1, prox - atual)) * 100) + "%")}
        ${linhaStat("Vida", `${Math.floor(p.hp)} / ${max.hp}`)}
        ${linhaStat("Mana", `${Math.floor(p.mp)} / ${max.mp}`)}
        ${linhaStat("Capacidade", fmtFull(max.cap))}
        ${linhaStat("Gold", fmtFull(p.gold) + " gp")}
      </div>
      <div>
        <div class="small dim mb4">Habilidades</div>
        ${linhaStat("Magic Level", p.ml + (g.mag ? ` (+${g.mag})` : ""))}
        ${linhaStat("Punho", effSkill(p, "fist"))}
        ${linhaStat("Espada", effSkill(p, "sword"))}
        ${linhaStat("Machado", effSkill(p, "axe"))}
        ${linhaStat("Clava", effSkill(p, "club"))}
        ${linhaStat("Distância", effSkill(p, "dist"))}
        ${linhaStat("Escudo", effSkill(p, "shield"))}
        <div class="small dim mt8 mb4">Sessão</div>
        ${linhaStat("Monstros mortos", fmtFull(p.totalKills || 0))}
        ${linhaStat("Bestiário",
          `${bestiarySummary(p).descobertos} / ${bestiarySummary(p).total}`)}
        ${linhaStat("Charm points", fmtFull(p.charmPoints || 0))}
      </div>
    </div>`;
}

function cycloCombat(p, el) {
  const d = playerDamage(p);
  const def = playerDefense(p);
  const b = typeof buffTotals === "function" ? buffTotals(p) : null;
  const c = typeof charmTotals === "function" ? charmTotals(p) : null;
  const imb = typeof imbTotals === "function" ? imbTotals(p) : null;
  const elems = Object.keys(ELEMENTS);
  el.innerHTML = `
    <div class="cyclo-cols">
      <div>
        <div class="small dim mb4">Ataque</div>
        ${linhaStat("Tipo", d.type === "magic" ? "Mágico"
                    : d.type === "distance" ? "Distância" : "Corpo a corpo")}
        ${linhaStat("Dano por golpe", `${d.min} – ${d.max}`)}
        ${linhaStat("Elemento", (ELEMENTS[d.element] || {}).name || d.element)}
        ${linhaStat("Velocidade de ataque",
                    (typeof attackInterval === "function"
                     ? Math.round(attackInterval({}, p)) : 2000) + " ms")}
        ${b ? linhaStat("Modificador de buff",
              Math.round(b.dmgDealt * 100) + "%") : ""}
        ${c && c.vampirismo ? linhaStat("Vampirismo (charm)",
              c.vampirismo + "%") : ""}
        <div class="small dim mt8 mb4">Defesa</div>
        ${linhaStat("Armadura", def.armor)}
        ${linhaStat("Defesa", def.defense)}
        ${linhaStat("Shielding", def.shielding)}
        ${b ? linhaStat("Dano recebido",
              Math.round(b.dmgReceived * 100) + "%") : ""}
        ${c && c.esquiva ? linhaStat("Esquiva (charm)", c.esquiva + "%") : ""}
      </div>
      <div>
        <div class="small dim mb4">Resistências elementais</div>
        ${elems.map((e) => {
          const prot = (imb && imb.prot && imb.prot[e]) || 0;
          const dano = (c && c.dano[e]) || 0;
          return `<div class="stat-row">
            <span class="k" style="color:${ELEMENTS[e].color}">
              ${ELEMENTS[e].name}</span>
            <span class="v">${prot ? "+" + prot + "% res" : "—"}
              ${dano ? ` · +${dano}% dano` : ""}</span></div>`;
        }).join("")}
        <div class="tiny dim mt8">
          Resistências vêm dos imbuements; o bônus de dano vem dos charms.
        </div>
      </div>
    </div>`;
}

function cycloItems(p, el) {
  const slots = SLOTS.filter((s) => p.equip[s]);
  // p.bag e um objeto slug -> quantidade, nao um array
  const bag = Object.keys(p.bag || {}).filter((s) => (p.bag[s] || 0) > 0);
  el.innerHTML = `
    <div class="small dim mb4">Equipado (${slots.length})</div>
    <div class="cyclo-grid">
      ${slots.map((s) => {
        const e = p.equip[s];
        const it = GAMEDATA.items[e.item];
        return `<div class="cyclo-cell ${itemClsBorder(e.item)}" title="${it ? it.n : e.item}">
          ${itemImg(e.item, 32)}
          <div class="tiny dim">${s}</div>
        </div>`;
      }).join("") || `<div class="dim tiny">Nada equipado.</div>`}
    </div>
    <div class="small dim mt8 mb4">Mochila (${bag.length})</div>
    <div class="cyclo-grid">
      ${bag.map((slug) => {
        const it = GAMEDATA.items[slug];
        const n = p.bag[slug];
        return `<div class="cyclo-cell ${itemClsBorder(slug)}" title="${it ? it.n : slug}">
          ${itemImg(slug, 32)}
          ${n > 1 ? `<span class="cyclo-qtd">${n}</span>` : ""}
        </div>`;
      }).join("") || `<div class="dim tiny">Mochila vazia.</div>`}`;
}

/* ------------------------------------------------------------ aparências */

function cycloAppearance(p, el, opts) {
  /* opts.minimal (usado pela janela de Detalhes do personagem): esconde o
   * bloco de prévia/addons/montaria do topo — a aba Outfit desenha o seu
   * proprio. Persiste no elemento para os re-renders internos.
   * opts.ownedOnly (janela de personalização): só mostra itens obtidos —
   * sem preço, sem filtros de loja, sem fluxo de compra. */
  if (opts) el._cycloOpts = opts;
  opts = el._cycloOpts || {};
  const ownedOnly = !!opts.ownedOnly;
  const modo = CYCLO.appModo || (CYCLO.appModo = "outfit");
  const filtro = ownedOnly ? "owned" : (CYCLO.filtro || "all");
  const atual = currentAppearance(p);
  const mnt = currentMount(p);

  const lista = modo === "outfit"
    ? appearanceCatalog(p, filtro)
    : mountCatalog(p, filtro);

  const cardOutfit = (o) => {
    const tem = ownsOutfit(p, o.id);
    const ads = ownedAddons(p, o.id);
    const ativo = atual && atual.id === o.id;
    // o .base.png e a arte neutra (sai branca): o canvas colorido e montado
    // depois em pintarCards(), com as cores do proprio personagem
    return `<div class="app-card ${ativo ? "ativo" : ""} ${tem ? "" : "bloq"}"
                 data-app-outfit="${o.id}">
      <div class="app-img" data-pintar="${o.id}">
        <div class="tiny dim app-img-loading">…</div>
      </div>
      <div class="tiny">${o.nome}</div>
      <div class="tiny dim">
        ${tem ? (o.addons ? `addons ${ads}/${o.addons}` : "sem addon")
              : `<span class="gold-txt">ADDONER / Store</span>`}
      </div>
    </div>`;
  };
  const cardMount = (m) => {
    const tem = ownsMount(p, m.id);
    const ativo = mnt && mnt.id === m.id;
    return `<div class="app-card ${ativo ? "ativo" : ""} ${tem ? "" : "bloq"}"
                 data-app-mount="${m.id}">
      <div class="app-img" data-pintar-mount="${m.id}">
        <div class="tiny dim app-img-loading">…</div>
      </div>
      <div class="tiny">${m.nome}</div>
      <div class="tiny dim">
        ${tem ? `+${m.speed} vel` : `<span class="gold-txt">Lothar / Store</span>`}
      </div>
    </div>`;
  };

  el.innerHTML = `
    ${opts.minimal ? "" : `<div class="row mb8" style="gap:10px;align-items:flex-start">
      <div>
        <div id="app-preview" class="outfit-preview"></div>
        <div class="tiny dim center mt4" style="max-width:110px">
          ${atual ? atual.nome : "—"}${mnt ? "<br>+ " + mnt.nome : ""}
        </div>
      </div>
      <div style="flex:1;min-width:0">
        <div class="small dim mb4">Addons do visual atual</div>
        <div class="row wrap mb8" style="gap:4px" id="app-addons">
          ${[[0, "Nenhum"], [1, "Addon 1"], [2, "Addon 2"], [3, "Os dois"]]
            .map(([n, t]) => {
              const donos = atual ? ownedAddons(p, atual.id) : 0;
              const temAddons = atual ? (atual.addons || 0) : 0;
              const mask = atual ? ownedAddonMask(p, atual.id) : 0;
              const ok = (mask & n) === n;
              return `<button class="sm ${(p.outfit.addons || 0) === n ? "primary" : ""}"
                data-set-addon="${n}" ${ok ? "" : "disabled"}
                title="${ok ? "" : "Compre o addon primeiro"}">${t}</button>`;
            }).join("")}
        </div>
        ${!ownedOnly && atual && (atual.addons || 0) > ownedAddons(p, atual.id) ? `
          <button class="sm mb8" data-buy-addon="${atual.id}">
            Obter addons no ADDONER
          </button>` : ""}
        <div class="small dim mb4">Montaria</div>
        <div class="row wrap" style="gap:4px">
          <button class="sm ${!mnt ? "primary" : ""}" data-set-mount="">
            A pé</button>
          ${mnt ? `<span class="tiny dim" style="align-self:center">
            Montado em <b>${mnt.nome}</b> (+${mnt.speed} velocidade)</span>` : ""}
        </div>
      </div>
    </div>`}

    <div class="row wrap mb4" style="gap:4px">
      <button class="sm ${modo === "outfit" ? "primary" : ""}"
        data-app-modo="outfit">Visuais</button>
      <button class="sm ${modo === "mount" ? "primary" : ""}"
        data-app-modo="mount">Montarias</button>
      <span style="flex:1"></span>
      ${ownedOnly ? "" : [["all", "Todos"], ["owned", "Meus"], ["locked", "À venda"],
         ["premium", "Premium"]].map(([f, t]) =>
        `<button class="sm ${filtro === f ? "primary" : ""}"
          data-app-filtro="${f}">${t}</button>`).join("")}
    </div>
    <div class="tiny dim mb4">${lista.length} ${modo === "outfit" ? "visuais" : "montarias"}
      · clique para ${modo === "outfit" ? "vestir" : "montar"}${ownedOnly ? "" : " ou comprar"}</div>
    <div class="app-grid">${lista.map(modo === "outfit" ? cardOutfit : cardMount).join("") ||
      (ownedOnly ? `<div class="tiny dim" style="padding:10px;grid-column:1/-1">
        Nenhum ${modo === "outfit" ? "visual" : "montaria"} obtido — novos visuais e
        montarias são adquiridos na Store.</div>` : "")}</div>`;

  /* Troca o PNG neutro de cada card pelo canvas colorido.
   * Feito em lotes com requestAnimationFrame: colorir 127 sprites de uma vez
   * congela a aba, porque cada um percorre a mascara pixel a pixel. */
  const pintarCards = () => {
    const alvos = $$("#cyclo-content [data-pintar], #cyclo-content [data-pintar-mount]");
    let i = 0;
    const cores = (p.outfit && p.outfit.colors) ||
                  DEFAULT_OUTFIT_COLORS[p.voc] || DEFAULT_OUTFIT_COLORS.none;
    const lote = () => {
      let feitos = 0;
      while (i < alvos.length && feitos < 12) {
        const box = alvos[i];
        // outfits usam as cores do personagem; montarias saem sem recolorir
        // (o .base.png e um spritesheet — exibir a imagem inteira buga o card)
        const cv = box.dataset.pintarMount
          ? AppearanceRenderer.mount(box.dataset.pintarMount, "s", 0)
          : AppearanceRenderer.outfit(box.dataset.pintar, 0, cores);
        if (cv) {
          // Esconde o <img> do spritesheet inteiro e substitui pelo canvas
          // de uma celula so, com tamanho explicito para caber no card.
          cv.style.width = "48px";
          cv.style.height = "52px";
          cv.style.imageRendering = "pixelated";
          cv.style.objectFit = "contain";
          box.innerHTML = "";
          box.appendChild(cv);
          i++; feitos++;
        } else {
          // ainda carregando: tenta de novo no proximo quadro
          break;
        }
      }
      if (i < alvos.length) requestAnimationFrame(lote);
    };
    requestAnimationFrame(lote);
  };
  pintarCards();

  // prévia com montaria e addons — espera o bicho por ~1,4s; depois
  // mostra a pose a pe (montaria lenta/404 nao deixava a caixa vazia)
  let previewEspera = 0;
  const desenhar = () => {
    const cv = AppearanceRenderer.preview(p, "s", previewEspera >= 10);
    const box = $("#app-preview");
    if (!box) return;
    if (!cv) { previewEspera++;
               box.innerHTML = `<div class="tiny dim">carregando…</div>`;
               setTimeout(desenhar, 140); return; }
    // Canvas da preview precisa receber tamanho CSS; sem isso outfits sem
    // addon podiam ficar em 1:1 minúsculo/transparente no quadro do modal.
    cv.style.width = "76px"; cv.style.height = "76px";
    cv.style.imageRendering = "pixelated";
    box.innerHTML = "";
    box.appendChild(cv);
  };
  desenhar();

  $$("#cyclo-content [data-app-modo]").forEach((b) =>
    b.addEventListener("click", () => {
      CYCLO.appModo = b.dataset.appModo;
      cycloAppearance(p, el);
    }));
  $$("#cyclo-content [data-app-filtro]").forEach((b) =>
    b.addEventListener("click", () => {
      CYCLO.filtro = b.dataset.appFiltro;
      cycloAppearance(p, el);
    }));
  $$("#cyclo-content [data-set-addon]").forEach((b) =>
    b.addEventListener("click", () => {
      setAddons(p, +b.dataset.setAddon);
      save(); renderAll();
      cycloAppearance(p, el);
    }));
  $$("#cyclo-content [data-buy-addon]").forEach((b) =>
    b.addEventListener("click", () => {
      if (accountApiConfigured()) return openCosmeticNpc("addoner");
      const r = buyAddon(p, b.dataset.buyAddon);
      if (!r.ok) { toast(r.erro); return; }
      toast(`Addon ${r.addon} comprado por <span class="gold-txt">${fmtFull(r.preco)} gp</span>`);
      setAddons(p, ownedAddons(p, b.dataset.buyAddon) >= 2 ? 3
                : ownedAddons(p, b.dataset.buyAddon));
      save(); renderAll(); renderCycloTabs();
      cycloAppearance(p, el);
    }));
  $$("#cyclo-content [data-set-mount]").forEach((b) =>
    b.addEventListener("click", () => {
      setMount(p, b.dataset.setMount || null);
      save(); renderAll();
      cycloAppearance(p, el);
    }));
  $$("#cyclo-content [data-app-outfit]").forEach((c) =>
    c.addEventListener("click", () => {
      const id = c.dataset.appOutfit;
      if (ownsOutfit(p, id)) {
        setAppearance(p, id);
        toast(`Visual: <b>${APP_OUTFIT[id].nome}</b>`);
      } else {
        if (accountApiConfigured()) return openCosmeticNpc("addoner");
        const r = buyOutfit(p, id);
        if (!r.ok) { toast(r.erro); return; }
        setAppearance(p, id);
        toast(`<b>${APP_OUTFIT[id].nome}</b> comprado por
               <span class="gold-txt">${fmtFull(r.preco)} gp</span>`);
      }
      save(); renderAll(); renderCycloTabs();
      cycloAppearance(p, el);
    }));
  $$("#cyclo-content [data-app-mount]").forEach((c) =>
    c.addEventListener("click", () => {
      const id = c.dataset.appMount;
      if (ownsMount(p, id)) {
        setMount(p, currentMount(p) && currentMount(p).id === id ? null : id);
      } else {
        if (accountApiConfigured()) return openCosmeticNpc("lothar");
        const r = buyMount(p, id);
        if (!r.ok) { toast(r.erro); return; }
        setMount(p, id);
        toast(`<b>${APP_MOUNT[id].nome}</b> comprada por
               <span class="gold-txt">${fmtFull(r.preco)} gp</span>`);
      }
      save(); renderAll(); renderCycloTabs();
      cycloAppearance(p, el);
    }));
}

/* ------------------------------------------------------------- bestiário */

function renderCycloBestiary(p, el) {
  const resumo = bestiarySummary(p);
  const busca = (CYCLO.busca || "").toLowerCase();
  /* Só criaturas ativas nas hunts/quests — o catálogo Canary completo tem
   * ~1650 fichas, mas a maioria não existe no jogo (bestiarySlugs). */
  let ls = typeof bestiarySlugs === "function" ? bestiarySlugs()
    : Object.keys(GAMEDATA.monsters);
  if (busca) {
    ls = ls.filter((s) =>
      GAMEDATA.monsters[s].name.toLowerCase().indexOf(busca) !== -1);
  }
  if (CYCLO.filtro === "owned") ls = ls.filter((s) => bestiaryStage(p, s) > 0);
  else if (CYCLO.filtro === "locked") ls = ls.filter((s) => bestiaryStage(p, s) === 0);
  ls.sort((a, b) => GAMEDATA.monsters[a].hp - GAMEDATA.monsters[b].hp);

  if (CYCLO.sel && GAMEDATA.monsters[CYCLO.sel]) {
    return cycloBestiaryDetail(p, el, CYCLO.sel);
  }

  // Paginacao. Com os 1655 monstros do Canary, desenhar a grade inteira de
  // uma vez cria 1655 cards e a mesma quantidade de backgrounds recortados —
  // o suficiente para travar a aba do navegador. Antes eram 91 cards e o
  // problema nao aparecia.
  const POR_PAGINA = 60;
  const totalPags = Math.max(1, Math.ceil(ls.length / POR_PAGINA));
  if (CYCLO.pag === undefined) CYCLO.pag = 0;
  CYCLO.pag = Math.max(0, Math.min(totalPags - 1, CYCLO.pag));
  const pagina = ls.slice(CYCLO.pag * POR_PAGINA,
                          (CYCLO.pag + 1) * POR_PAGINA);

  el.innerHTML = `
    <div class="cyc-toolbar">
      <div class="cyc-stats tiny">
        <span>Descobertos <b class="gold-txt">${resumo.descobertos}</b>/${resumo.total}</span>
        <span class="dim">•</span>
        <span>Completos <b style="color:#9ce84a">${resumo.completos}</b></span>
        <span class="dim">•</span>
        <span><b class="gold-txt">${fmtFull(resumo.pontos)}</b> charm points</span>
      </div>
      <div class="cyc-controls">
        <input id="cyclo-busca" class="cyc-search" placeholder="Buscar…"
          value="${CYCLO.busca || ""}">
        <div class="cyc-filter-group">
          ${[["all", "Todos"], ["owned", "Vistos"], ["locked", "Ocultos"]]
            .map(([f, t]) => `<button class="cyc-filter-btn ${CYCLO.filtro === f ? "on" : ""}"
              data-best-filtro="${f}">${t}</button>`).join("")}
        </div>
      </div>
    </div>
    <div class="app-grid">
      ${pagina.map((s) => {
        const m = GAMEDATA.monsters[s];
        const pr = bestiaryProgress(p, s);
        const visto = pr.estagio > 0;
        const st = typeof bestiaryStages === "function"
          ? bestiaryStages(p, s) : [pr.pct, 0, 0];
        return `<div class="app-card mob-card ${visto ? "" : "bloq is-unknown"}
          ${pr.completo ? "is-complete" : ""}" data-best="${s}">
          <div class="app-img">
            ${mobImg(s, 48, visto ? "" : "filter:brightness(0);")}
          </div>
          <div class="tiny mob-name">${visto ? m.name : "???"}</div>
          <div class="tiny dim">${pr.kills} mortes</div>
          <div class="mob-stages">
            ${st.map((w) => `<span class="mob-stage-bar"><span
              class="mob-stage-fill" style="width:${(w * 100).toFixed(0)}%"></span></span>`).join("")}
          </div>
        </div>`;
      }).join("") || `<div class="dim tiny">Nenhum monstro nesse filtro.</div>`}
    </div>
    ${totalPags > 1 ? `<div class="row mt8" style="gap:6px;align-items:center">
      <button class="sm" data-best-pag="${CYCLO.pag - 1}"
        ${CYCLO.pag === 0 ? "disabled" : ""}>‹ Anterior</button>
      <div class="tiny dim">Página ${CYCLO.pag + 1} de ${totalPags}
        · ${ls.length} criaturas</div>
      <button class="sm" data-best-pag="${CYCLO.pag + 1}"
        ${CYCLO.pag >= totalPags - 1 ? "disabled" : ""}>Próxima ›</button>
    </div>` : ""}`;

  el.querySelectorAll("[data-best-pag]").forEach((b) =>
    b.addEventListener("click", () => {
      CYCLO.pag = parseInt(b.dataset.bestPag, 10);
      renderCycloBestiary(p, el);
    }));

  const inp = $("#cyclo-busca");
  if (inp) inp.addEventListener("input", () => {
    CYCLO.busca = inp.value;
    CYCLO.pag = 0;              // filtrar volta para a primeira pagina
    renderCycloBestiary(p, el);
    const n = $("#cyclo-busca");
    if (n) { n.focus(); n.setSelectionRange(n.value.length, n.value.length); }
  });
  $$("#cyclo-content [data-best-filtro]").forEach((b) =>
    b.addEventListener("click", () => {
      CYCLO.filtro = b.dataset.bestFiltro;
      CYCLO.pag = 0;
      renderCycloBestiary(p, el);
    }));
  $$("#cyclo-content [data-best]").forEach((c) =>
    c.addEventListener("click", () => {
      CYCLO.sel = c.dataset.best;
      renderCycloBestiary(p, el);
    }));
}

function cycloBestiaryDetail(p, el, slug) {
  const m = GAMEDATA.monsters[slug];
  const pr = bestiaryProgress(p, slug);
  const oculto = `<span class="dim">???</span>`;
  const ver = (campo, valor) =>
    bestiaryReveals(p, slug, campo) ? valor : oculto;

  const best = m.best || {};
  const classe = BEST_CLASSES[(best.classe || "").toLowerCase()] || best.classe || "—";
  const charmPts = best.charm || 25;
  const DIFICULDADE = ["Fácil", "Fácil", "Médio", "Difícil", "Muito difícil"];
  const dificuldade = best.stars ? DIFICULDADE[Math.max(0, Math.min(4, best.stars - 1))] : "—";
  const stages = (typeof bestiaryStages === "function"
    ? bestiaryStages(p, slug) : [pr.pct, 0, 0]);

  el.innerHTML = `
    <div class="best-detail">
      <div class="best-topbar">
        <div class="best-topbar-left">
          <button class="sm" id="best-voltar">← Voltar</button>
          <h3 class="best-name">${pr.estagio > 0 ? m.name : "???"}</h3>
        </div>
        <span class="best-status">${pr.completo ? `<b class="ok">Completo</b>` : pr.nome} · ${pr.kills} mortes</span>
      </div>
      <div class="best-top-grid">
        <section class="best-box">
          <div class="best-hero">
            <div class="best-sprite">${mobImg(slug, 64, pr.estagio > 0 ? "" : "filter:brightness(0);")}</div>
            <div class="best-hero-meta">
              <span class="best-class">${classe} · ${charmPts} pts</span>
              <span class="best-diff">Dificuldade: ${dificuldade}</span>
            </div>
          </div>
          <div class="best-stats">
            ${linhaStat("Vida", ver("hp", fmtFull(m.hp)))}
            ${linhaStat("Experiência", ver("exp", fmtFull(m.exp)))}
            ${linhaStat("Dano base", ver("dano", m.damage))}
            ${linhaStat("Armadura", ver("armadura", m.armor))}
            ${linhaStat("Velocidade", ver("velocidade", m.speed || "—"))}
            ${linhaStat("Foge com", ver("velocidade",
              m.runAt ? m.runAt + "% de vida" : "não foge"))}
          </div>
        </section>
        <section class="best-box">
          <h4 class="best-box-title">Progresso</h4>
          <div class="best-stages">
            ${stages.map((w) => `<div class="best-stage ${w >= 1 ? "is-done" : ""}"><i style="width:${(Math.max(0, Math.min(1, w)) * 100).toFixed(0)}%"></i></div>`).join("")}
          </div>
          <div class="best-progress-note">
            ${pr.completo ? "Bestiário completo!"
              : `${pr.kills} / ${pr.alvo} para <b>${
                BEST_ESTAGIOS[Math.min(pr.estagio, 3)].nome}</b>`}
          </div>
          <div class="best-locations">
            <strong>Locais</strong>
            <span>${bestiaryReveals(p, slug, "resistencias")
              ? (best.locais || "—") : oculto}</span>
          </div>
        </section>
        <section class="best-box">
          <h4 class="best-box-title">Resistências</h4>
          <div class="best-elem">
          ${bestiaryReveals(p, slug, "resistencias")
            ? ["physical","earth","energy","fire","ice","holy","death"].map((e) => {
                const state = typeof resistPercentInfo === "function" ? resistPercentInfo((m.resist && m.resist[e]) || 0) : { percent:100,color:"#9a948a",effect:"Neutro" };
                return `<div class="best-elem-row" title="${state.effect}">
                  <span class="best-elem-name" style="color:${(ELEMENTS[e] || {}).color || "#ccc"}">${(ELEMENTS[e] || {}).name || e}</span>
                  <span class="best-elem-pct" style="color:${state.color}">${state.percent}%</span>
                </div>`;
              }).join("")
            : `<div class="tiny dim">Mate ${bestiaryMarcos(slug)[2]} para revelar.</div>`}
          </div>
        </section>
      </div>
      <section class="best-box">
        <h4 class="best-box-title">Loot</h4>
        <div class="best-loot">
        ${bestiaryReveals(p, slug, "loot")
          ? (m.loot || []).filter((l) => l.item).map((l) => `
              <div class="best-loot-row">
                <span class="best-loot-item">
                  ${itemImg(l.item, 18)}
                  <span>${itemName(l.item)}</span></span>
                <span class="best-loot-chance">${l.chance}%${l.max > 1 ? " • até " + l.max : ""}</span>
              </div>`).join("") || `<div class="tiny dim">Sem loot.</div>`
          : `<div class="tiny dim">Mate ${bestiaryMarcos(slug)[1]} para revelar.</div>`}
        </div>
      </section>
    </div>`;
  $("#best-voltar").addEventListener("click", () => {
    CYCLO.sel = null;
    renderCycloBestiary(p, el);
  });
}

/* ------------------------------------------------------------ bosstiário */

function renderCycloBosstiary(p, el) {
  ensureBosstiary(p);
  if (CYCLO.bossSel && GAMEDATA.monsters[CYCLO.bossSel]) {
    return cycloBossDetail(p, el, CYCLO.bossSel);
  }
  const cat = CYCLO.bossFiltro || "todos";
  const busca = (CYCLO.bossBusca || "").toLowerCase();
  let ls = bosstiaryList(cat);
  if (busca) ls = ls.filter((s) =>
    (GAMEDATA.monsters[s].name || "").toLowerCase().indexOf(busca) !== -1);
  const rs = bosstiarySummary(p);

  // mesma paginacao do bestiario: 353 bosses de uma vez travam a aba
  const POR_PAGINA = 60;
  const totalPags = Math.max(1, Math.ceil(ls.length / POR_PAGINA));
  if (CYCLO.bossPag === undefined) CYCLO.bossPag = 0;
  CYCLO.bossPag = Math.max(0, Math.min(totalPags - 1, CYCLO.bossPag));
  const pagina = ls.slice(CYCLO.bossPag * POR_PAGINA,
                          (CYCLO.bossPag + 1) * POR_PAGINA);

  el.innerHTML = `
    <div class="cyc-toolbar">
      <div class="cyc-stats tiny">
        <span>Nível <b class="gold-txt">${rs.nivel}</b></span>
        <span class="dim">•</span>
        <span><b class="gold-txt">${fmtFull(rs.pontos)}</b> pontos</span>
        <span class="dim">•</span>
        <span>Dano <b style="color:#9ce84a">+${Math.round((rs.bonus - 1) * 100)}%</b></span>
        <span class="dim">•</span>
        <span>${rs.descobertos}/${rs.total} encontrados · ${rs.completos} completos</span>
      </div>
      <div class="cyc-controls">
        <input id="cyclo-boss-busca" class="cyc-search" placeholder="Buscar…"
          value="${CYCLO.bossBusca || ""}">
        <div class="cyc-filter-group">
          ${["todos", "bane", "archfoe", "nemesis"].map((f) => `
            <button class="cyc-filter-btn ${cat === f ? "on" : ""}" data-boss-filtro="${f}"
              ${f !== "todos" ? `style="color:${BOSS_CATS[f].cor}"` : ""}>
              ${f === "todos" ? "Todos" : BOSS_CATS[f].nome}</button>`).join("")}
        </div>
      </div>
    </div>
    <div class="app-grid">
      ${pagina.map((slug) => {
        const m = GAMEDATA.monsters[slug];
        const pr = bosstiaryProgress(p, slug);
        const visto = pr.kills > 0;
        return `<div class="app-card mob-card ${visto ? "" : "bloq is-unknown"}
          ${pr.completo ? "is-complete" : ""}" data-boss-ficha="${slug}">
          <div class="app-img">
            ${(typeof bossMobImg === "function"
              ? bossMobImg(slug, 48, visto ? "" : "filter:brightness(0);")
              : mobImg(slug, 48, visto ? "" : "filter:brightness(0);"))}
          </div>
          <div class="tiny mob-name">${visto ? m.name : "???"}</div>
          <div class="tiny" style="color:${pr.cat.cor}">${pr.cat.nome}</div>
          <div class="tiny dim">${pr.kills} / ${pr.alvo}</div>
          <div class="mini-bar-track"><span class="mini-bar-fill"
            style="width:${(pr.pct * 100).toFixed(0)}%;background:${pr.cat.cor}"></span></div>
        </div>`;
      }).join("") || `<div class="dim tiny">Nenhum boss nesse filtro.</div>`}
    </div>
    ${totalPags > 1 ? `<div class="row mt8" style="gap:6px;align-items:center">
      <button class="sm" data-boss-pag="${CYCLO.bossPag - 1}"
        ${CYCLO.bossPag === 0 ? "disabled" : ""}>‹ Anterior</button>
      <div class="tiny dim">Página ${CYCLO.bossPag + 1} de ${totalPags}
        · ${ls.length} bosses</div>
      <button class="sm" data-boss-pag="${CYCLO.bossPag + 1}"
        ${CYCLO.bossPag >= totalPags - 1 ? "disabled" : ""}>Próxima ›</button>
    </div>` : ""}`;

  const bossInp = $("#cyclo-boss-busca");
  if (bossInp) bossInp.addEventListener("input", () => {
    CYCLO.bossBusca = bossInp.value;
    CYCLO.bossPag = 0;
    renderCycloBosstiary(p, el);
    const n = $("#cyclo-boss-busca");
    if (n) { n.focus(); n.setSelectionRange(n.value.length, n.value.length); }
  });
  el.querySelectorAll("[data-boss-filtro]").forEach((b) =>
    b.addEventListener("click", () => {
      CYCLO.bossFiltro = b.dataset.bossFiltro;
      CYCLO.bossPag = 0;        // trocar de categoria volta ao inicio
      renderCycloBosstiary(p, el);
    }));
  el.querySelectorAll("[data-boss-pag]").forEach((b) =>
    b.addEventListener("click", () => {
      CYCLO.bossPag = parseInt(b.dataset.bossPag, 10);
      renderCycloBosstiary(p, el);
    }));
  el.querySelectorAll("[data-boss-ficha]").forEach((c) =>
    c.addEventListener("click", () => {
      CYCLO.bossSel = c.dataset.bossFicha;
      renderCycloBosstiary(p, el);
    }));
}

/* ------------------------------------------------------------ boss slots
 * Boss Slots no molde io_bosstiary do Crystalserver: 2 slots fixos (o 2º
 * exige 1.500 boss points) + o slot fixo do boss do dia. Um boss slotted
 * dá chance extra de loot ao ser abatido (bônus dos pontos + 25% se o boss
 * está no nível 3) — aplicado no chanceMult autoritativo do servidor.
 * Remover custa a partir da 3ª vez (300k*remoções-500k). Todas as ops vão
 * pela rota autoritativa /api/character/boss-slot — o servidor decide o
 * caminho instância×cidade e debita o wallet da conta. */
function renderCycloBossSlots(p, el) {
  ensureBosstiary(p);
  ensureBossSlots(p);
  const pts = p.bossPoints || 0;
  const bonusBase = bossLootBonusPct(pts);
  const removes = p.bossSlotRemoves || 0;
  const slot2Ok = pts >= BOSS_SLOT2_POINTS;
  const slot3Ok = (typeof bossSlot3Owned === "function") ? bossSlot3Owned(p) : !!p.bossSlot3;
  const unlocked = bossSlotList(p);
  const daily = (typeof dailyBoostCurrent === "function") ? dailyBoostCurrent() : null;
  const dailyBoss = daily && daily.boss && daily.boss.slug ? daily.boss : null;
  /* Modelo de alvo persistente (mockup): um slot fica SELECIONADO e o picker
   * embaixo é sempre visível — clicar num boss atribui ao slot alvo. */
  const selectable = (s) => s === 1 || (s === 2 && slot2Ok) || (s === 3 && slot3Ok);
  let target = Number(CYCLO.slotTarget) || 0;
  if (!selectable(target))
    target = [1, 2, 3].find((s) => selectable(s) && !p.bossSlots[s])
          || [1, 2, 3].find(selectable) || 0;
  CYCLO.slotTarget = target;
  const busca = (CYCLO.slotBusca || "").toLowerCase();
  const pickList = unlocked.filter((s) => {
    if (!busca) return true;
    const m = GAMEDATA.monsters[s];
    return m && (m.name || "").toLowerCase().indexOf(busca) !== -1;
  });

  const slotBox = (slot) => {
    const slug = p.bossSlots[slot];
    const m = slug && GAMEDATA.monsters[slug];
    const isTarget = target === slot;
    const head = `<div class="slot-header"><span>SLOT ${slot}</span>
      <span>${isTarget ? "SELECIONADO" : ""}</span></div>`;
    if (slot === 2 && !slot2Ok) return `
      <div class="boss-slot-box is-locked">${head}
        <div class="slot-center-empty">
          <div class="slot-plus-btn is-lock">🔒</div>
          <div class="slot-hint">Desbloqueia com<br>
            <b class="val-gold">${fmtFull(pts)} / ${fmtFull(BOSS_SLOT2_POINTS)}</b> boss points</div>
          <div class="mini-bar-track"><span class="mini-bar-fill"
            style="width:${Math.min(100, (pts / BOSS_SLOT2_POINTS) * 100).toFixed(0)}%"></span></div>
        </div>
      </div>`;
    if (slot === 3 && !slot3Ok) return `
      <div class="boss-slot-box is-locked">${head}
        <div class="slot-center-empty">
          <div class="slot-plus-btn is-lock">🔒</div>
          <div class="slot-hint">Desbloqueia por<br>
            <b class="val-gold">${typeof BOSS_SLOT3_COINS !== "undefined" ? BOSS_SLOT3_COINS : 150} Tibia Coins</b><br>
            <span class="dim" style="font-size:10px">vale para toda a conta</span></div>
          <button class="sm slot-buy-btn" data-slot3-buy>
            Desbloquear <img src="assets/ui/coins/tibia-coins.gif" class="coin-gif"
              alt=""></button>
        </div>
      </div>`;
    if (!m) return `
      <div class="boss-slot-box ${isTarget ? "is-target" : ""}
        ${unlocked.length ? "is-selectable" : "is-locked"}"
        ${unlocked.length ? `data-slot-target="${slot}"` : ""}>${head}
        <div class="slot-center-empty">
          <div class="slot-plus-btn">${unlocked.length ? "+" : "🔒"}</div>
          <div class="slot-hint">${unlocked.length
            ? "Clique para associar um boss"
            : "Alcance o nível 1 de um boss no Bosstiário"}</div>
        </div>
      </div>`;
    const pr = bosstiaryProgress(p, slug);
    const lvl = bossSlotLevel(p, slug);
    const bonus = bossSlotBonusPct(p, slug);
    const preco = bossSlotRemovePrice(removes);
    return `
      <div class="boss-slot-box is-selectable ${isTarget ? "is-target" : ""}"
        data-slot-target="${slot}">${head}
        <div class="slot-center-filled">
          <div class="slot-sprite">${bossMobImg(slug, 44)}</div>
          <div class="slot-boss-name">${m.name}</div>
          <div class="slot-boss-meta" style="color:${pr.cat.cor}">${pr.cat.nome} • Nv ${lvl}</div>
          <div class="slot-bonus-line">+${bonus}% loot • ${pr.kills} kills</div>
        </div>
        <button class="slot-clear-btn" data-slot-remove="${slot}">
          ${preco > 0 ? `Remover (${fmtFull(preco)} gp)` : "Remover boss"}</button>
      </div>`;
  };

  const dailyBox = dailyBoss ? `
    <div class="boss-slot-box is-boosted">
      <div class="slot-header"><span>BOSS DO DIA</span>
        <span class="slot-tag-boost">BOOSTED</span></div>
      <div class="slot-center-filled">
        <div class="slot-sprite">${bossMobImg(dailyBoss.slug, 44)}</div>
        <div class="slot-boss-name">${dailyBoss.name || dailyBoss.slug}</div>
        <div class="slot-boss-meta" style="color:#fde047">Boosted</div>
        <div class="slot-bonus-line">+${Math.floor(Number(daily.lootBonus) || 0)}% loot
          • kills ×${BOSS_SLOT_DAILY_KILLS}</div>
      </div>
      <div class="slot-footer-note">Fixo — muda todo dia às 00h</div>
    </div>` : `
    <div class="boss-slot-box is-locked">
      <div class="slot-header"><span>BOSS DO DIA</span><span></span></div>
      <div class="slot-center-empty">
        <div class="slot-plus-btn is-lock">🔒</div>
        <div class="slot-hint">Carregando o boss do dia…</div>
      </div>
    </div>`;

  el.innerHTML = `
    <div class="bs-summary-bar">
      <div class="bs-summary-items">
        <span><strong class="val-gold">${fmtFull(pts)}</strong> boss points</span>
        <span>•</span>
        <span>Bônus de loot <strong class="val-green">+${bonusBase}%</strong>
          (+25% no nível 3)</span>
        <span>•</span>
        <span>Remoções: <strong>${removes}</strong> • próxima
          ${bossSlotRemovePrice(removes) ? fmtFull(bossSlotRemovePrice(removes)) + " gp" : "grátis"}</span>
      </div>
    </div>
    <div class="bs-slots-grid">
      ${slotBox(1)}
      ${slotBox(2)}
      ${slotBox(3)}
      ${dailyBox}
    </div>
    ${target ? `
      <div class="bs-picker-bar">
        <h2 class="bs-picker-title">Escolha um boss para o
          <span>Slot ${target}</span> (${pickList.length} desbloqueados)</h2>
        <div class="bs-picker-actions">
          <input id="bslot-busca" class="bs-search" type="search"
            placeholder="Buscar..." value="${CYCLO.slotBusca || ""}">
          <button class="bs-cancel-btn" id="bslot-pick-close">Cancelar</button>
        </div>
      </div>
      <div class="bs-boss-grid">
        ${pickList.map((slug) => {
          const m = GAMEDATA.monsters[slug];
          const pr = bosstiaryProgress(p, slug);
          const lvl = bossSlotLevel(p, slug);
          const assigned = [1, 2, 3].some((k) => p.bossSlots[k] === slug);
          return `<div class="bs-boss-card ${assigned ? "is-assigned" : ""}"
            data-slot-boss="${slug}">
            <span class="bs-card-sprite">${bossMobImg(slug, 40)}</span>
            <span class="bs-card-name">${m.name}</span>
            <span class="bs-card-rank" style="color:${pr.cat.cor}">${pr.cat.nome} • Nv ${lvl}</span>
            <span class="bs-card-kills">${pr.kills} kills${assigned ? " • Ativo" : ""}</span>
          </div>`;
        }).join("") || `<div class="dim tiny">Nenhum boss desbloqueado.</div>`}
      </div>` : ""}`;

  const doOp = (slot, slug, op) => {
    const finish = () => {
      CYCLO.slotBusca = "";
      renderCycloBossSlots(p, el);
    };
    if (typeof accountBossSlotOp === "function" &&
        typeof accountApiConfigured === "function" && accountApiConfigured() &&
        typeof accountSessionToken === "function" && accountSessionToken()) {
      accountBossSlotOp(accountSessionToken(), p.id, { op, slot, slug }).then((res) => {
        if (!res || !res.ok) { toast(res && res.msg || "Operação recusada"); return; }
        if (res.bossSlots) p.bossSlots = Object.assign({}, res.bossSlots);
        if (res.bossSlotRemoves !== undefined)
          p.bossSlotRemoves = Number(res.bossSlotRemoves) || 0;
        if (res.bossSlot3) p.bossSlot3 = 1;
        if (res.cosmetics) {
          const acc = (typeof sessionAccount === "function") ? sessionAccount() : null;
          if (acc && typeof acc === "object") acc.cosmetics = res.cosmetics;
        }
        if (typeof res.gold === "number") p.gold = res.gold;
        save();
        if (typeof renderAll === "function") renderAll();
        toast(op === "assign" ? `Boss associado ao Slot ${slot}!`
          : op === "unlock3" ? "Slot 3 desbloqueado!" : "Boss removido do slot.");
        finish();
      }).catch(() => toast("Falha de rede."));
      return;
    }
    /* unlock3 é compra por CONTA (Tibia Coins) — não existe caminho local. */
    if (op === "unlock3") {
      toast("O slot 3 só desbloqueia numa conta online (Tibia Coins)."); return;
    }
    /* Sem conta/servidor: aplica direto no p e persiste local (gold local é
     * a única referência — não há wallet de conta). */
    const r = op === "assign" ? bossSlotAssign(p, slot, slug) : bossSlotRemove(p, slot);
    if (!r.ok) { toast(r.erro); return; }
    if (typeof charmSaveChar === "function") charmSaveChar(p); else save();
    if (typeof renderAll === "function") renderAll();
    toast(op === "assign" ? `Boss associado ao Slot ${slot}!`
      : `Boss removido${r.preco ? ` por ${fmtFull(r.preco)} gp` : ""}.`);
    finish();
  };

  /* Clicar num slot selecionável (vazio ou cheio) marca ele como alvo —
   * o picker embaixo atribui ao alvo. */
  el.querySelectorAll("[data-slot-target]").forEach((b) =>
    b.addEventListener("click", (ev) => {
      if (ev.target.closest("[data-slot-remove]") ||
          ev.target.closest("[data-slot3-buy]")) return;
      CYCLO.slotTarget = Number(b.dataset.slotTarget) || 0;
      renderCycloBossSlots(p, el);
    }));
  el.querySelectorAll("[data-slot-remove]").forEach((b) =>
    b.addEventListener("click", (ev) => {
      ev.stopPropagation();
      doOp(Number(b.dataset.slotRemove), "", "remove");
    }));
  el.querySelectorAll("[data-slot3-buy]").forEach((b) =>
    b.addEventListener("click", (ev) => {
      ev.stopPropagation();
      doOp(3, "", "unlock3");
    }));
  el.querySelectorAll("[data-slot-boss]").forEach((c) =>
    c.addEventListener("click", () => doOp(target, c.dataset.slotBoss, "assign")));
  const inp = $("#bslot-busca");
  if (inp) inp.addEventListener("input", () => {
    CYCLO.slotBusca = inp.value;
    renderCycloBossSlots(p, el);
    const n = $("#bslot-busca");
    if (n) { n.focus(); n.setSelectionRange(n.value.length, n.value.length); }
  });
  const close = $("#bslot-pick-close");
  if (close) close.addEventListener("click", () => {
    CYCLO.slotBusca = "";
    CYCLO.slotTarget = 0;
    renderCycloBossSlots(p, el);
  });
}

/* Ficha de boss no molde do bestiário: info permanente (vida, exp, dano,
 * armadura, velocidade, resistências) e loot, como no modal de boss.
 * Acima do painel vai o progresso do Bosstiary (kills, categoria, pontos). */
function cycloBossDetail(p, el, slug) {
  const m = GAMEDATA.monsters[slug];
  const pr = bosstiaryProgress(p, slug);
  const elements = ["physical","earth","energy","fire","ice","holy","death"];
  const resistRows = elements.map((e) => {
    const state = typeof resistPercentInfo === "function" ? resistPercentInfo((m.resist && m.resist[e]) || 0) : { percent:100,color:"#9a948a",effect:"Neutro" };
    const d = (typeof ELEMENTS !== "undefined" && ELEMENTS[e]) || { name: e, color: "#ccc" };
    return `<div class="best-elem-row" title="${state.effect}">
      <span class="best-elem-name" style="color:${d.color}">
        ${typeof dmgIconImg === "function" ? dmgIconImg(e, 10) : ""}${d.name}</span>
      <span class="best-elem-pct" style="color:${state.color}">${state.percent}%</span>
    </div>`;
  }).join("");
  const lootRows = (m.loot || []).filter((l) => l.item).map((l) => {
    const it = GAMEDATA.items[l.item];
    const title = `${itemName(l.item)} · ${l.chance}%${l.max > 1 ? " · até " + l.max + "x" : ""}`;
    return `<div class="best-loot-row" data-boss-drop="${l.item}" title="${title}" style="cursor:help">
      <span class="best-loot-item">${itemImg(l.item, 18)}
        <span>${it ? it.n : l.item}</span></span>
      <span class="best-loot-chance">${l.chance}%${l.max > 1 ? " • até " + l.max : ""}</span>
    </div>`;
  }).join("");
  const elemNome = m.element
    ? ((typeof ELEMENTS !== "undefined" && ELEMENTS[m.element]) || {}).name || m.element
    : null;
  const elemCor = m.element
    ? ((typeof ELEMENTS !== "undefined" && ELEMENTS[m.element]) || {}).color || "#c8c0a8"
    : "#c8c0a8";
  const classe = m.best && m.best.classe
    ? (BEST_CLASSES[(m.best.classe || "").toLowerCase()] || m.best.classe)
    : "Boss";
  el.innerHTML = `
    <div class="best-detail">
      <div class="best-topbar">
        <div class="best-topbar-left">
          <button class="sm" id="boss-voltar">← Voltar</button>
          <h3 class="best-name">${m.name}</h3>
          <span class="boss-tier-badge"
            style="color:${pr.cat.cor};border-color:${pr.cat.cor}">${pr.cat.nome}</span>
        </div>
        <span class="best-status">${pr.completo ? `<b class="ok">Completo</b>` : "Em progresso"} · ${pr.kills} / ${pr.alvo} abates</span>
      </div>
      <div class="best-top-grid">
        <section class="best-box">
          <div class="best-hero">
            <div class="best-sprite">${typeof bossMobImg === "function"
              ? bossMobImg(slug, 64) : mobImg(slug, 64)}</div>
            <div class="best-hero-meta">
              <span class="best-class" style="color:${pr.cat.cor}">${pr.cat.nome} · ${pr.cat.pts} pts/abate</span>
              <span class="best-diff">${classe}</span>
            </div>
          </div>
          <div class="best-stats">
            ${linhaStat("Vida", fmtFull(m.hp || 0))}
            ${linhaStat("Experiência", fmtFull(m.exp || 0))}
            ${linhaStat("Dano base", m.damage || 0)}
            ${linhaStat("Armadura", m.armor || 0)}
            ${linhaStat("Velocidade", m.speed || "—")}
            ${linhaStat("Foge com", m.runAt ? m.runAt + "% de vida" : "não foge")}
            ${elemNome ? linhaStat("Elemento",
                `<span style="color:${elemCor}">${elemNome}</span>`) : ""}
          </div>
        </section>
        <section class="best-box">
          <h4 class="best-box-title">Progresso</h4>
          <div class="best-stages" style="grid-template-columns:1fr">
            <div class="best-stage ${pr.completo ? "is-done" : ""}"><i style="width:${(pr.pct * 100).toFixed(0)}%;background:${pr.completo ? "" : pr.cat.cor}"></i></div>
          </div>
          <div class="best-progress-note">
            ${pr.completo ? "Bosstiário completo!"
              : `${pr.kills} / ${pr.alvo} abates para completar`}
          </div>
          ${m.best && m.best.locais ? `<div class="best-locations">
            <strong>Locais</strong>
            <span>${m.best.locais}</span>
          </div>` : ""}
        </section>
        <section class="best-box">
          <h4 class="best-box-title">Resistências</h4>
          <div class="best-elem">
            ${resistRows || `<div class="tiny dim">Nenhuma resistência.</div>`}
          </div>
        </section>
      </div>
      <section class="best-box">
        <h4 class="best-box-title">Loot</h4>
        <div class="best-loot">
          ${lootRows || `<div class="tiny dim">Sem loot.</div>`}
        </div>
      </section>
    </div>`;
  $("#boss-voltar").addEventListener("click", () => {
    CYCLO.bossSel = null;
    renderCycloBosstiary(p, el);
  });
  // tooltips dos drops (igual ao modal do boss)
  el.querySelectorAll("[data-boss-drop]").forEach((row) => {
    const slug = row.dataset.bossDrop;
    row.addEventListener("mouseenter", () => {
      if (typeof showTip === "function" && typeof itemTip === "function")
        showTip(itemTip(slug, "Drop de " + m.name));
    });
    row.addEventListener("mouseleave", () => {
      if (typeof hideTip === "function") hideTip();
    });
  });
}

/* ---------------------------------------------------------------- charms */

/* Pool da conta: charms/pontos são compartilhados. O espelho de um char
 * NÃO ativo pode estar velho (online) — sincroniza do G.p antes de operar.
 * Offline os accessors já leem a mesma conta (sync vira no-op barato). */
function charmPoolSync(selP) {
  const live = (typeof G !== "undefined" && G && G.p) ? G.p : null;
  if (live && selP !== live) {
    selP.charms = Object.assign({}, live.charms);
    selP.charmPoints = live.charmPoints;
    /* O delta de charmPoints no save usa _charmPointsBase — sem espelhar a
     * base, um char não-ativo com base velha injetava a diferença inteira do
     * pool de novo (pontos duplicados a cada assign/clear salvo). */
    selP._charmPointsBase = live.charmPoints;
  }
  ensureCyclopedia(selP);
  return selP;
}

/* Persiste assign/clear de um char que talvez NÃO seja o ativo:
 * roster local sempre; save no servidor quando online — TAMBÉM para o
 * char ativo: a fila (ACCOUNT_SAVE_PENDING) impede que um /api/me ou SSE
 * reverta o unlock antes dele chegar ao servidor (era o bug do Desbloquear
 * que mostrava o toast mas não persistia). */
function charmSaveChar(selP) {
  if (typeof saveCharacterToRoster === "function") saveCharacterToRoster(selP);
  if (typeof accountApiConfigured === "function" && accountApiConfigured()
      && typeof accountSaveCharacter === "function" && typeof accountSessionToken === "function") {
    accountSaveCharacter(accountSessionToken(), String(selP.id), selP).catch(() => {});
  }
  save();
}

/* Personagem selecionado no seletor do painel de charms (default: ativo). */
function charmSelectedChar() {
  const chars = (typeof getCharacters === "function") ? getCharacters() : [];
  const activeId = String(((typeof G !== "undefined" && G && G.p) ? G.p.id : "") || "");
  let sel = chars.find((c) => String(c.id) === String(CYCLO.charmChar || ""));
  if (!sel) sel = chars.find((c) => String(c.id) === activeId) || chars[0] || null;
  if (sel) CYCLO.charmChar = String(sel.id);
  /* Overlay otimista do assign/clear: um sync de conta concorrente pode
   * reidratar o roster com o blob anterior ao PUT/instance-patch — o
   * charmRace sumia por alguns segundos e o detalhe "voltava para a
   * primeira criatura da lista". Segura o valor local até o servidor
   * ecoar o mesmo valor (ou TTL expirar). */
  const pend = CYCLO._pendingCharm;
  if (pend && sel) {
    const cur = (sel.charmRace || {})[pend.id] || null;
    if (cur === pend.race) CYCLO._pendingCharm = null;
    else if (Date.now() - pend.at > 15000) CYCLO._pendingCharm = null;
    else if (String(sel.id) === pend.charId) {
      sel.charmRace = Object.assign({}, sel.charmRace);
      if (pend.race) sel.charmRace[pend.id] = pend.race;
      else delete sel.charmRace[pend.id];
    }
  }
  return { chars: chars, selP: sel };
}

function renderCycloCharms(p, el) {
  ensureCyclopedia(p);
  const { chars, selP } = charmSelectedChar();
  const pts = p.charmPoints || 0; // pool DA CONTA (mesmo p/ todos os chars)
  const tab = CYCLO.charmTab === "minor" ? "minor" : "major";
  const sel = CYCLO.charmSel && CHARMS[CYCLO.charmSel] ? CYCLO.charmSel : null;
  const selRaceList = selP && typeof bestiaryFinishedList === "function"
    ? bestiaryFinishedList(selP) : [];
  const ids = Object.keys(CHARMS).filter((id) => CHARMS[id].cat === tab);
  const vocAbbr = (typeof otcAnalyserVocAbbr === "function") ? otcAnalyserVocAbbr : (v) => v || "";

  el.innerHTML = `
    <div class="gi-charms-panel">
      <div class="gi-charms-topbar">
        <p class="gi-charms-rule">
          Charm points vêm dos estágios do bestiário e ficam na <b>conta</b>:
          desbloqueios valem para todos os personagens, mas cada um <b>associa
          as próprias runas</b> às criaturas que completou no bestiário.
        </p>
        <div class="gi-charms-balance">
          <span>✦</span><strong>${fmtFull(pts)}</strong><small>pts</small>
        </div>
      </div>

      <div class="gi-charms-toolbar">
        <div class="gi-charms-subtabs">
          ${[["major", "Major Charms"], ["minor", "Minor Charms"]]
            .map(([t, l]) => `<button type="button" class="gi-subtab ${tab === t ? "is-active" : ""}"
              data-charm-tab="${t}">${l}</button>`).join("")}
        </div>
        <div class="gi-charms-legend">
          <span class="leg-item"><i class="dot dot-unlocked"></i> Desbloqueada</span>
          <span class="leg-item"><i class="dot dot-assigned"></i> Associada</span>
        </div>
      </div>

      <div class="gi-charms-charbox">
        <span class="gi-charbox-label">Aplicar em</span>
        <select id="gi-charm-char-sel" class="gi-charm-char-sel">
          ${chars.map((c) => `<option value="${c.id}" ${selP && String(c.id) === String(selP.id) ? "selected" : ""}>
            ${c.name}${c.id === ((typeof G !== "undefined" && G.p) ? G.p.id : "") ? " (ativo)" : ""} · nv ${c.level || 1} ${vocAbbr(c.voc)}</option>`).join("")}
        </select>
        <span class="gi-charbox-hint">o bônus só vale para este personagem</span>
      </div>

      <div class="gi-charms-body">
        <div class="gi-charms-grid">
          ${ids.map((id) => {
            const c = CHARMS[id];
            const tem = selP ? charmOwned(selP, id) : false;
            const tier = tem && typeof charmTier === "function" ? charmTier(selP, id) : 0;
            const race = selP ? charmAssignedRace(selP, id) : null;
            const cls = ["gi-charm-card"];
            if (sel === id) cls.push("is-selected");
            if (race) cls.push("is-assigned");
            else if (tem) cls.push("is-unlocked");
            return `<button type="button" class="${cls.join(" ")}" data-charm-sel="${id}">
              <div class="gi-charm-icon">${charmIconHtml(id, 28)}</div>
              <div class="gi-charm-meta">
                <span class="gi-charm-name">${c.nome}${tier > 0 ? ` <b style="color:#ffb84d">Nv.${tier}</b>` : ""}</span>
                <span class="gi-charm-cost">${fmtFull(c.custo)} pts</span>
                <span class="gi-charm-tag">${c.elemento ? c.elemento : c.tipo}</span>
              </div>
              ${race && typeof mobImg === "function"
                ? `<span class="gi-charm-race" title="${(GAMEDATA.monsters[race] && GAMEDATA.monsters[race].name) || race}">${mobImg(race, 24)}</span>` : ""}
            </button>`;
          }).join("") || `<div class="tiny dim">Nenhum charm nesse filtro.</div>`}
        </div>

        <aside class="gi-charm-inspector" id="charm-detail">
          ${sel && selP ? cycloCharmDetail(selP, sel, selRaceList)
            : `<div class="tiny dim" style="padding:16px;text-align:center">
                 Selecione uma runa para desbloquear ou associar.</div>`}
        </aside>
      </div>
    </div>`;

  el.querySelectorAll("[data-charm-tab]").forEach((b) =>
    b.addEventListener("click", () => {
      CYCLO.charmTab = b.dataset.charmTab;
      if (CYCLO.charmSel && CHARMS[CYCLO.charmSel] &&
          CHARMS[CYCLO.charmSel].cat !== CYCLO.charmTab) CYCLO.charmSel = null;
      renderCycloCharms(p, el);
    }));
  el.querySelectorAll("[data-charm-sel]").forEach((b) =>
    b.addEventListener("click", () => {
      CYCLO.charmSel = b.dataset.charmSel;
      renderCycloCharms(p, el);
    }));
  const charSel = $("#gi-charm-char-sel");
  if (charSel) charSel.addEventListener("change", () => {
    CYCLO.charmChar = charSel.value;
    renderCycloCharms(p, el);
  });
  const raceSel = $("#charm-race-sel");
  if (raceSel) raceSel.addEventListener("change", () => {
    const prev = $("#charm-race-preview");
    if (prev && typeof mobImg === "function") prev.innerHTML = mobImg(raceSel.value, 36);
  });
  if (!selP) return;
  const player = charmPoolSync(selP);
  /* Assign/clear propagam o charmRace para a entidade de combate local e,
   * se o char participa da instância autoritativa, gravam via patch
   * dedicado — a extração terminal preserva (era o motivo do bloqueio). */
  const charmSyncCombat = (target, charmId, race, op) => {
    const c = (typeof G !== "undefined" && G) ? G.combat : null;
    if (c) {
      const ents = Array.isArray(c.players) ? c.players : (c.player ? [c.player] : []);
      const ent = ents.find((e) => e && e.p &&
        String(e.p.id !== undefined && e.p.id !== null ? e.p.id : e.id) === String(target.id));
      if (ent && ent.p) ent.p.charmRace = Object.assign({}, target.charmRace);
    }
    if (typeof accountSelectInstanceCharm === "function" &&
        typeof accountInstanceActive === "function" && accountInstanceActive() &&
        typeof accountSessionToken === "function") {
      accountSelectInstanceCharm(accountSessionToken(), target.id, charmId, race, op).catch(() => {});
    }
  };
  /* Pool da conta em caçada online: o débito real sai pela extração do p
   * autoritativo (patch /api/instance/charm buy|upgrade). O shift do
   * _charmPointsBase zera o delta do save comum — sem isso o débito
   * duplicaria (save + extração). Se o patch falhar, restaura o base e o
   * save seguinte carrega o débito uma vez. */
  const charmPoolCommit = (target, spent, charmId, op) => {
    if (typeof onlineAuthorityCombat !== "function" || !onlineAuthorityCombat()) return;
    const c = (typeof G !== "undefined" && G) ? G.combat : null;
    const ents = c ? (Array.isArray(c.players) ? c.players : (c.player ? [c.player] : [])) : [];
    const inInstance = ents.some((e) => e && e.p &&
      String(e.p.id !== undefined && e.p.id !== null ? e.p.id : e.id) === String(target.id));
    if (!inInstance) return;
    const base = Number(target._charmPointsBase);
    /* Sem base o save grava o pool ABSOLUTO (já debitado) — mandar o op
     * junto debitaria duas vezes. Nesse caso o save comum resolve sozinho. */
    if (!Number.isFinite(base)) return;
    const prevPts = Number(target.charmPoints) || 0;
    const prevCharms = Object.assign({}, target.charms);
    /* Falha do patch = a operação não valeu: reverte pontos + tier local
     * (rollback limpo, sem cobrança) e devolve a base pro save sair zerado. */
    const restore = () => {
      target._charmPointsBase = base;
      target.charmPoints = prevPts + spent;
      target.charms = prevCharms;
      if (typeof renderAll === "function") renderAll();
      const cyc = $("#cyclo-panel .cyclo-body");
      if (cyc) renderCycloCharms(G && G.p ? G.p : target, cyc);
    };
    target._charmPointsBase = Math.max(0, base - spent);
    if (typeof accountSelectInstanceCharm === "function" &&
        typeof accountInstanceActive === "function" && accountInstanceActive() &&
        typeof accountSessionToken === "function") {
      accountSelectInstanceCharm(accountSessionToken(), target.id, charmId, "", op)
        .then((res) => { if (!res || !res.ok) restore(); }).catch(restore);
    } else restore();
  };
  const buy = $("#charm-buy");
  if (buy) buy.addEventListener("click", () => {
    const id = cycloCharmIdFromEl(buy) || CYCLO.charmSel;
    const r = buyCharm(player, id);   // pool da conta — debita 1x só
    if (!r.ok) { toast(r.erro); return; }
    const cid = r.id || id;
    charmPoolCommit(player, CHARMS[cid].custo || 0, cid, "buy");
    toast(`Charm <b>${CHARMS[cid].nome}</b> desbloqueado na conta!`);
    charmSaveChar(player); renderAll(); renderCycloCharms(p, el);
  });
  const upg = $("#charm-upgrade");
  if (upg) upg.addEventListener("click", () => {
    const id = cycloCharmIdFromEl(upg) || CYCLO.charmSel;
    const r = upgradeCharm(player, id);   // pool da conta — debita 1x só
    if (!r.ok) { toast(r.erro); return; }
    const cid = r.id || id;
    charmPoolCommit(player, charmCostAt(cid, r.tier || 2), cid, "upgrade");
    toast(`Charm <b>${CHARMS[cid].nome}</b> melhorado p/ nível ${r.tier}!`);
    charmSaveChar(player); renderAll(); renderCycloCharms(p, el);
  });
  const clr = $("#charm-clear");
  if (clr) clr.addEventListener("click", () => {
    const id = cycloCharmIdFromEl(clr) || CYCLO.charmSel;
    const r = clearCharm(player, id);   // assign é por personagem
    if (!r.ok) { toast(r.erro); return; }
    CYCLO._pendingCharm = { charId: String(player.id), id: r.id || id, race: null, at: Date.now() };
    toast(`Runa removida da criatura para <b>${player.name}</b>.`);
    charmSaveChar(player); renderAll(); renderCycloCharms(p, el);
    charmSyncCombat(player, r.id || id, "", "clear");
  });
  const asg = $("#charm-assign");
  if (asg) asg.addEventListener("click", () => {
    const selEl = $("#charm-race-sel");
    const slug = selEl && selEl.value;
    const id = cycloCharmIdFromEl(asg) || CYCLO.charmSel;
    const r = assignCharm(player, id, slug);  // grava só no charmRace DESTE char
    if (!r.ok) { toast(r.erro); return; }
    CYCLO._pendingCharm = { charId: String(player.id), id: r.id || id, race: slug, at: Date.now() };
    toast(`Runa associada a <b>${GAMEDATA.monsters[slug].name}</b> para <b>${player.name}</b>.`);
    charmSaveChar(player); renderAll(); renderCycloCharms(p, el);
    charmSyncCombat(player, r.id || id, slug, "assign");
  });
}

function cycloCharmDetail(p, id, finished) {
  const c = CHARMS[id];
  const tem = charmOwned(p, id);
  const tier = tem && typeof charmTier === "function" ? charmTier(p, id) : 0;
  const race = charmAssignedRace(p, id);
  const pode = (p.charmPoints || 0) >= c.custo;
  const upCost = tier > 0 && tier < 3 && typeof charmCostAt === "function"
    ? charmCostAt(id, tier + 1) : 0;
  const podeUp = upCost > 0 && (p.charmPoints || 0) >= upCost;
  const fxChance = tier > 0 && typeof charmFx === "function"
    ? charmFx(id, "chance", tier) : (c.chance || 0);
  const fxPercent = tier > 0 && typeof charmFx === "function"
    ? charmFx(id, "percent", tier) : (c.percent || 0);
  const opts = finished.map((s) => {
    const taken = charmOnRace(p, s);
    const dis = taken && taken !== id ? "disabled" : "";
    const selOpt = race === s ? "selected" : "";
    return `<option value="${s}" ${selOpt} ${dis}>${GAMEDATA.monsters[s].name}${
      taken && taken !== id ? " (ocupada)" : ""}</option>`;
  }).join("");
  return `
    <div class="gi-inspector-head">
      <div class="gi-inspector-thumb">${charmIconHtml(id, 32)}</div>
      <div>
        <h4 class="gi-inspector-title">${c.nome}${tier > 0 ? ` <span class="gi-inspector-sub">· Nível ${tier}/3</span>` : ""}</h4>
        <span class="gi-inspector-sub">Custo: <strong>${fmtFull(c.custo)} pts</strong> · ${c.cat} · ${c.elemento || c.tipo}</span>
      </div>
    </div>
    <p class="gi-inspector-desc">${c.desc}</p>
    ${c.chance != null ? `<div class="gi-inspector-sub">Chance (nível ${tier || 1}): <b>${fxChance}%</b></div>` : ""}
    ${c.percent != null ? `<div class="gi-inspector-sub">Efeito: <b>${fxPercent}%</b></div>` : ""}
    <div class="gi-assigned-box">
      <span class="gi-assigned-label">Criatura Associada (${p.name || "—"})</span>
      ${race
        ? `<strong class="gi-assigned-value gi-assigned-mob">
             ${mobImg(race, 28)} ${GAMEDATA.monsters[race].name}</strong>`
        : `<strong class="gi-assigned-value">Nenhuma criatura selecionada</strong>`}
    </div>
    <div class="gi-inspector-actions">
      ${!tem
        ? `<button type="button" class="gi-btn-unlock" id="charm-buy" data-charm-id="${id}"
             ${pode ? "" : "disabled"}>Desbloquear (${fmtFull(c.custo)} pts)</button>`
        : (tier < 3
          ? `<button type="button" class="gi-btn-unlock" id="charm-upgrade" data-charm-id="${id}"
               ${podeUp ? "" : "disabled"}>Melhorar p/ nível ${tier + 1} (${fmtFull(upCost)} pts)</button>`
          : "")
        + (race
          ? `<button type="button" class="gi-btn-assign" id="charm-clear" data-charm-id="${id}">Remover associação</button>`
          : (finished.length
            ? (function () {
                const max = typeof charmMaxActive === "function" ? charmMaxActive() : 2;
                const count = typeof charmActiveCount === "function" ? charmActiveCount(p) : 0;
                const full = count >= max;
                const limitTxt = max === Infinity
                  ? `${count} charms ativos — Charm Expansion (sem limite)`
                  : `${count}/${max} charms ativos${full ? " — limite atingido" : ""}`;
                return `<div class="gi-assign-row">
                     <span id="charm-race-preview">${mobImg(finished[0], 36)}</span>
                     <select id="charm-race-sel" class="gi-charm-race-sel">${opts}</select>
                   </div>
                   <button type="button" class="gi-btn-assign" id="charm-assign" data-charm-id="${id}" ${full ? "disabled" : ""}>
                     Associar Criatura</button>
                   <div class="tiny dim">${limitTxt}${full ? ". Charm Expansion (Store → Extras) remove o limite." : ""}</div>`;
              })()
            : `<div class="tiny dim">Complete o bestiário de uma criatura com este personagem para associar.</div>`))}
    </div>`;
}

/* ----------------------------------------------------------------- itens */

/* ----------------------------------------------------------------- itens
 *
 * Catalogo no formato do baiakidle: coluna de categorias a esquerda com a
 * contagem, lista no meio e o detalhe do item selecionado a direita. Antes
 * era uma grade unica de 160 itens sem separacao, impossivel de navegar.
 *
 * As categorias seguem a taxonomia do TibiaWiki (Armas corpo a corpo,
 * Distancia, Wands & Rods, Escudos, Aljavas, Extra Slot...), casada com os
 * campos `s` (slot) e `t` (tipo) que o jogo ja guarda em cada item.
 */
const ITEM_CATS = [
  // armas, na mesma ordem do mercado do Tibia
  { id: "sword", nome: "Espadas", grupo: "Armas",
    match: (it) => it.t === "sword" },
  { id: "axe", nome: "Machados", grupo: "Armas",
    match: (it) => it.t === "axe" },
  { id: "club", nome: "Clavas", grupo: "Armas",
    match: (it) => it.t === "club" },
  { id: "distance", nome: "Distância", grupo: "Armas",
    match: (it) => it.s === "weapon" && it.t === "distance" },
  { id: "wand", nome: "Wands & Rods", grupo: "Armas",
    match: (it) => it.s === "weapon" && (it.t === "magic" || it.cat === "wand") },
  { id: "fist", nome: "Punho (Monk)", grupo: "Armas",
    match: (it) => it.t === "fist" },
  // defesa
  { id: "shield", nome: "Escudos", grupo: "Defesa",
    match: (it) => it.s === "shield" && it.t === "shield" },
  { id: "spellbook", nome: "Spellbooks", grupo: "Defesa",
    match: (it) => it.t === "spellbook" },
  { id: "quiver", nome: "Aljavas", grupo: "Defesa",
    match: (it) => it.t === "quiver" },
  { id: "ammo", nome: "Munição", grupo: "Defesa",
    match: (it) => it.s === "ammo" },
  // vestimenta
  { id: "helmet", nome: "Elmos", grupo: "Vestimenta",
    match: (it) => it.s === "helmet" },
  { id: "armor", nome: "Armaduras", grupo: "Vestimenta",
    match: (it) => it.s === "armor" },
  { id: "legs", nome: "Calças", grupo: "Vestimenta",
    match: (it) => it.s === "legs" },
  { id: "boots", nome: "Botas", grupo: "Vestimenta",
    match: (it) => it.s === "boots" },
  { id: "amulet", nome: "Amuletos", grupo: "Vestimenta",
    match: (it) => it.s === "amulet" },
  { id: "ring", nome: "Anéis", grupo: "Vestimenta",
    match: (it) => it.s === "ring" },
  { id: "extra", nome: "Extra Slot", grupo: "Vestimenta",
    match: (it) => it.s === "extra" },
  // resto
  { id: "supply", nome: "Suprimentos", grupo: "Outros",
    match: (it) => it.t === "supply" },
  { id: "loot", nome: "Despojos", grupo: "Outros",
    match: (it) => it.t === "loot" },
];

/* Ordena por nivel exigido e depois por poder, para a lista mostrar a
 * progressao em vez da ordem alfabetica */
function itemSortKey(it) {
  const poder = (it.atk || 0) + (it.arm || 0) + (it.def || 0) +
                (it.elDmg || 0) + (it.mdmg || 0) + (it.mag || 0) * 5;
  return [(it.lvl || 0), poder];
}

/* Vocacoes disponiveis no filtro. `todas` mostra tudo, incluindo o que a
 * vocacao do jogador nao pode usar. */
const ITEM_VOCS = [
  { id: "", nome: "Todas" },
  { id: "mine", nome: "Minha" },
  { id: "knight", nome: "Knight" },
  { id: "paladin", nome: "Paladin" },
  { id: "druid", nome: "Druid" },
  { id: "sorcerer", nome: "Sorcerer" },
  { id: "monk", nome: "Monk" },
];

/* Aplica os filtros de vocacao, nivel, origem e busca a uma lista de slugs.
 *
 * O filtro de vocacao trata "sem restricao" como liberado para todos: no
 * items.xml a maioria dos itens simplesmente nao declara vocacao, e escondê-los
 * ao filtrar por Knight deixaria a lista quase vazia.
 */
function filtraItens(p, ids) {
  const f = CYCLO.itemFiltro || {};
  const busca = (CYCLO.busca || "").trim().toLowerCase();
  return ids.filter((i) => {
    const it = GAMEDATA.items[i];
    if (!it) return false;
    if (busca && (it.n || "").toLowerCase().indexOf(busca) === -1) return false;
    if (f.voc) {
      const alvo = f.voc === "mine" ? p.voc : f.voc;
      if (it.vocs && it.vocs.indexOf(alvo) === -1) return false;
    }
    if (f.lvlMax && (it.lvl || 0) > f.lvlMax) return false;
    if (f.usavel && !itemLiberado(p, it)) return false;
    if (f.origem === "loja" && !itemNaLoja(it)) return false;
    if (f.origem === "drop" && itemNaLoja(it)) return false;
    if (f.anim && !itemAnimado(it, slug)) return false;
    if (f.cls && (it.cls || 0) !== f.cls) return false;
    return true;
  });
}

function renderCycloItems(p, el) {
  const cat = CYCLO.itemCat || "sword";
  const def = ITEM_CATS.find((c) => c.id === cat) || ITEM_CATS[0];
  // chave propria: CYCLO.filtro ja e uma STRING usada pelo bestiario e pela
  // aba de aparencias; escrever um objeto ali quebrava as duas
  if (!CYCLO.itemFiltro) CYCLO.itemFiltro = { voc: "", lvlMax: 0, origem: "" };
  const f = CYCLO.itemFiltro;

  const daCat = (c) => Object.keys(GAMEDATA.items)
    .filter((i) => c.match(GAMEDATA.items[i]));

  const brutos = daCat(def);
  let ids = filtraItens(p, brutos);
  ids.sort((a, b) => {
    const ka = itemSortKey(GAMEDATA.items[a]);
    const kb = itemSortKey(GAMEDATA.items[b]);
    return (ka[0] - kb[0]) || (ka[1] - kb[1]) ||
           (GAMEDATA.items[a].n || a).localeCompare(GAMEDATA.items[b].n || b);
  });

  const sel = CYCLO.itemSel && GAMEDATA.items[CYCLO.itemSel]
    ? CYCLO.itemSel : null;

  // maior nivel da categoria, para calibrar o slider
  let maxLvl = 0;
  for (const i of brutos) maxLvl = Math.max(maxLvl, GAMEDATA.items[i].lvl || 0);
  maxLvl = Math.ceil(maxLvl / 25) * 25 || 100;

  const btn = (chave, valor, texto, ativo) =>
    `<div class="item-filtro ${ativo ? "active" : ""}"
      data-filtro="${chave}" data-valor="${valor}">${texto}</div>`;

  // as categorias sao agrupadas (Armas / Defesa / Vestimenta / Outros) para
  // a coluna nao virar uma lista corrida de 19 linhas
  let grupoAtual = "";
  const colunaCats = ITEM_CATS.map((c) => {
    const n = daCat(c).length;
    if (!n) return "";
    let cab = "";
    if (c.grupo !== grupoAtual) {
      grupoAtual = c.grupo;
      cab = `<div class="tiny dim" style="padding:6px 4px 2px">${c.grupo}</div>`;
    }
    return cab + `<div class="item-cat ${cat === c.id ? "active" : ""}"
      data-item-cat="${c.id}">${c.nome} <span class="dim">(${n})</span></div>`;
  }).join("");

  el.innerHTML = `
    <div class="row mb8" style="gap:6px;align-items:center">
      <input id="cyclo-busca-item" placeholder="Buscar item…"
        value="${CYCLO.busca || ""}"
        style="flex:1;padding:5px;background:#14120e;color:#c8c0a8;border:1px solid #16140f">
      <span class="tiny dim">${ids.length} de ${brutos.length}</span>
    </div>
    <div class="item-filtros">
      ${ITEM_VOCS.map((v) =>
        btn("voc", v.id, v.nome, (f.voc || "") === v.id)).join("")}
      <span class="sep"></span>
      ${btn("origem", "", "Todos", !f.origem)}
      ${btn("origem", "loja", "Loja", f.origem === "loja")}
      ${btn("origem", "drop", "Drop", f.origem === "drop")}
      <span class="sep"></span>
      ${btn("usavel", "1", "Só usáveis", !!f.usavel)}
      ${btn("anim", "1", "Animados", !!f.anim)}
      <span class="sep"></span>
      <label>nv ≤ <input id="cyclo-lvl" type="range" min="0" max="${maxLvl}"
        step="5" value="${f.lvlMax || maxLvl}">
        <b style="color:#ffe680" id="cyclo-lvl-val">${f.lvlMax || "∞"}</b></label>
      ${(f.voc || f.origem || f.usavel || f.anim || f.lvlMax)
        ? `<div class="item-filtro" id="cyclo-limpar"
             style="color:#c86a4a">✕ limpar</div>` : ""}
    </div>
    <div class="item-browser">
      <div class="item-cats">${colunaCats}</div>
      <div class="item-list">
        ${ids.map((i) => {
          const it = GAMEDATA.items[i];
          const bloq = !itemLiberado(p, it);
          return `<div class="item-row ${sel === i ? "active" : ""} ${itemClsBorder(i)}"
                       data-item-pick="${i}" style="${bloq ? "opacity:.55" : ""}">
            ${itemImg(i, 26)}
            <span class="small">${it.n}</span>
            ${it.af ? `<span class="badge-anim" title="sprite animada">▸</span>` : ""}
            ${it.cls ? `<span class="badge-cls" title="classificação ${it.cls}">C${it.cls}</span>` : ""}
            ${it.lvl ? `<span class="tiny dim">nv ${it.lvl}</span>` : ""}
          </div>`;
        }).join("") || `<div class="dim tiny" style="padding:10px">Nada com esses filtros.</div>`}
      </div>
      <div class="item-detail">
        ${sel ? detalheItem(p, sel)
              : `<div class="dim tiny" style="padding:20px;text-align:center">
                   Selecione um item para ver os detalhes.</div>`}
      </div>
    </div>`;

  const inp = $("#cyclo-busca-item");
  if (inp) inp.addEventListener("input", () => {
    CYCLO.busca = inp.value;
    renderCycloItems(p, el);
    const n = $("#cyclo-busca-item");
    if (n) { n.focus(); n.setSelectionRange(n.value.length, n.value.length); }
  });
  const lim = $("#cyclo-limpar");
  if (lim) lim.addEventListener("click", () => {
    CYCLO.itemFiltro = { voc: "", lvlMax: 0, origem: "" };
    renderCycloItems(p, el);
  });
  const sl = $("#cyclo-lvl");
  if (sl) sl.addEventListener("input", () => {
    const v = parseInt(sl.value, 10);
    f.lvlMax = v >= maxLvl ? 0 : v;
    const lbl = $("#cyclo-lvl-val");
    if (lbl) lbl.textContent = f.lvlMax || "∞";
    clearTimeout(CYCLO._lvlTimer);
    // redesenha com atraso: arrastar o slider redesenharia a lista a cada
    // pixel e travaria a aba com 170 itens
    CYCLO._lvlTimer = setTimeout(() => renderCycloItems(p, el), 180);
  });
  $$("#cyclo-content [data-filtro]").forEach((b) =>
    b.addEventListener("click", () => {
      const k = b.dataset.filtro, v = b.dataset.valor;
      if (k === "usavel" || k === "anim") f[k] = f[k] ? 0 : 1;
      else f[k] = f[k] === v ? "" : v;
      CYCLO.itemSel = null;
      renderCycloItems(p, el);
    }));
  $$("#cyclo-content [data-item-cat]").forEach((b) =>
    b.addEventListener("click", () => {
      CYCLO.itemCat = b.dataset.itemCat;
      CYCLO.itemSel = null;
      f.lvlMax = 0;
      renderCycloItems(p, el);
    }));
  $$("#cyclo-content [data-item-pick]").forEach((b) =>
    b.addEventListener("click", () => {
      CYCLO.itemSel = b.dataset.itemPick;
      renderCycloItems(p, el);
    }));
}

/* Painel de detalhe do item selecionado.
 *
 * Mostra tudo que veio do Canary: classificacao da forja, augments,
 * resistencias por elemento, leech, bonus de skill e o preco de NPC real
 * (que e so informativo — a economia do jogo usa `sell`/`buy`).
 */
function detalheItem(p, slug) {
  const it = GAMEDATA.items[slug];
  if (!it) return "";
  const linha = (k, v) => v
    ? `<div class="stat-row"><span class="k">${k}</span><span class="v">${v}</span></div>`
    : "";
  const el = it.el && ELEMENTS[it.el] ? ELEMENTS[it.el] : null;
  const q = it.t === "quiver" ? QUIVER_DEFS[slug] : null;
  const equipado = SLOTS.some((s) => p.equip[s] && p.equip[s].item === slug);
  const naBag = (p.bag && p.bag[slug]) || 0;
  const liberado = itemLiberado(p, it);

  const skills = ["sword", "axe", "club", "dist", "shield", "fist"]
    .filter((s) => it[s])
    .map((s) => `+${it[s]} ${s}`).join(", ");

  const res = it.res ? Object.keys(it.res).map((e) => {
    const cor = (ELEMENTS[e] || {}).color || "#ccc";
    const nome = (ELEMENTS[e] || {}).name || e;
    return `<span style="color:${cor}">${it.res[e] > 0 ? "+" : ""}${it.res[e]}% ${nome}</span>`;
  }).join(" · ") : "";

  const aug = it.aug ? it.aug.map((a) =>
    `<div class="tiny" style="color:#9ce84a">▸ ${
      typeof augmentLabel === "function" ? augmentLabel(a) : (a.s + " +" + a.v + "% " + (a.k || ""))
    }</div>`).join("") : "";

  return `
    <div style="text-align:center;padding:8px 0">
      <div style="display:flex;justify-content:center">${itemImg(slug, 48)}</div>
      <div class="small mt4" style="color:#d4af37">${it.n}</div>
      ${equipado ? `<div class="tiny" style="color:#9ce84a">equipado</div>`
                 : (naBag ? `<div class="tiny dim">${naBag} na mochila</div>` : "")}
      ${!liberado ? `<div class="tiny" style="color:#c86a4a">não pode usar ainda</div>` : ""}
    </div>
    ${linha("Nível", it.lvl || "")}
    ${linha("Vocação", it.vocs ? it.vocs.join(", ") : "")}
    ${linha("Ataque", it.atk || "")}
    ${linha("Dano elemental", it.elDmg && el
      ? `<span style="color:${el.color}">${it.elDmg} ${el.name}</span>` : "")}
    ${linha("Dano mágico", it.mdmg
      ? (it.dmgMin ? `${it.dmgMin}–${it.dmgMax}` : it.mdmg) : "")}
    ${linha("Mana por tiro", it.manaCost || "")}
    ${linha("Defesa", it.def ? it.def + (it.extraDef ? ` (+${it.extraDef})` : "") : "")}
    ${linha("Armadura", it.arm || "")}
    ${linha("Magic level", it.mag ? "+" + it.mag : "")}
    ${linha("Skills", skills)}
    ${linha("Elemento", !it.elDmg && el
      ? `<span style="color:${el.color}">${el.name}</span>` : "")}
    ${linha("Resistências", res)}
    ${linha("Elemental Bond", it.bond && ELEMENTS[it.bond]
      ? `<span style="color:${ELEMENTS[it.bond].color}">${ELEMENTS[it.bond].name}</span>
         <span class="tiny dim">(elemento das magias)</span>` : "")}
    ${linha("Mantra", it.mantra
      ? `<span style="color:#7ec8ff">${it.mantra}</span>
         <span class="tiny dim">(abate dano elemental)</span>` : "")}
    ${linha("Life leech", it.lifeLeech ? it.lifeLeech + "%" : "")}
    ${linha("Mana leech", it.manaLeech ? it.manaLeech + "%" : "")}
    ${linha("Regen. vida", it.hpreg || "")}
    ${linha("Regen. mana", it.mpreg || "")}
    ${linha("Velocidade", it.spd ? "+" + it.spd : "")}
    ${linha("Duas mãos", it.th ? "sim" : "")}
    ${linha("Peso", it.w ? it.w.toFixed(2) + " oz" : "")}
    ${it.s === "ammo"
      ? linha("Custo por tiro", `<span class="gold-txt">${it.shotCost || it.buy || 0} gp</span>`)
      : linha("Compra", it.buy ? `<span class="gold-txt">${fmtFull(it.buy)} gp</span>` : "")}
    ${linha("Venda", it.sell ? `<span class="gold-txt">${fmtFull(it.sell)} gp</span>` : "")}
    ${linha("Preço NPC (Tibia)", it.npcBuy
      ? `<span class="dim">${fmtFull(it.npcBuy)} gp</span>` : "")}
    ${it.cls ? linha("Classificação",
      `<span style="color:#d4af37">${it.cls}</span>
       <span class="tiny dim">(forja: até tier ${it.cls * 2 + 2})</span>`) : ""}
    ${aug ? `<div class="stat-row" style="display:block">
      <div class="k mb4">Augments</div>${aug}</div>` : ""}
    ${q ? `
      ${linha("Espaços", q.cap)}
      ${q.shotDmg ? linha("Perfect shot",
        `<span style="color:#ffe680">+${q.shotDmg} a ${q.shotRange} SQM</span>`) : ""}
      ${q.prot ? Object.keys(q.prot).map((e) => linha(
        "Resistência", `<span style="color:${(ELEMENTS[e] || {}).color || "#ccc"}">+${q.prot[e]}% ${e}</span>`)).join("") : ""}
      ${q.drop ? `<div class="tiny mt4" style="color:#c07cff">${
        typeof quiverDropSource === "function" ? quiverDropSource(slug) : "drop de boss"}</div>` : ""}
    ` : ""}
    ${it.imbSlots ? linha("Slots de imbuement", it.imbSlots) : ""}
    ${!itemNaLoja(it) && it.s
      ? `<div class="tiny mt4" style="color:#c07cff">só por drop ou quest</div>` : ""}`;
}
