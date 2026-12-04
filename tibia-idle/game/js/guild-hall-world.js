"use strict";

let GUILD_HALL_WORLD = null;
let GUILD_HALL_WORLD_GENERATION = 0;

/* BFS sobre células livres. `to` pode ser {x,y} ou um predicate — com
 * predicate a primeira célula que satisfaz o teste é a mais próxima. */
function guildHallPath(template, hall, definitions, from, to) {
  const key = (p) => `${p.x},${p.y}`;
  const goal = typeof to === "function" ? to : (p) => key(p) === key(to);
  const free = new Set(template.walkable.map(key));
  /* Portas: o walkable do template é calculado com elas abertas — célula
   * de porta fechada sai do conjunto (estado vivo vem em template.doors). */
  for (const d of template.doors || []) if (!d.open) free.delete(`${d.x},${d.y}`);
  for (const item of hall.furniture) {
    const def = definitions.find((d) => d.id === item.catalogId);
    if (item.status !== "placed" || !def || !def.blocking || def.placement === "wall") continue;
    const rotated = item.rotation === 90 || item.rotation === 270;
    const w = rotated ? def.height : def.width, h = rotated ? def.width : def.height;
    for (let y = item.y; y < item.y + h; y++) for (let x = item.x; x < item.x + w; x++) free.delete(`${x},${y}`);
  }
  if (typeof to !== "function" && !free.has(key(to))) return [];
  const queue = [from], previous = new Map([[key(from), null]]);
  let found = null;
  for (let i = 0; i < queue.length; i++) {
    const p = queue[i];
    if (p !== from && goal(p)) { found = p; break; }
    for (const n of [{ x: p.x + 1, y: p.y }, { x: p.x - 1, y: p.y }, { x: p.x, y: p.y + 1 }, { x: p.x, y: p.y - 1 }]) {
      if (!free.has(key(n)) || previous.has(key(n))) continue;
      previous.set(key(n), p); queue.push(n);
    }
  }
  if (!found) return [];
  const result = [];
  for (let p = found; previous.get(key(p)); p = previous.get(key(p))) result.unshift(p);
  return result;
}
/* Movimento contínuo por tecla segurada (mesmo modelo das hunts:
 * G.walkKeys + tick): holdKeys guarda o estado real das teclas e
 * holdOrder decide a direção (a última pressionada manda). Cada passo é
 * confirmado pelo servidor; ao fim do passo o tick anda de novo se a
 * tecla ainda estiver segurada — cadência igual ao clique no chão. */
function guildHallHoldDir(w) {
  const order = w.holdOrder || [];
  for (let i = order.length - 1; i >= 0; i--) {
    const k = order[i];
    if (w.holdKeys && w.holdKeys[k]) return w.holdKeys[k];
  }
  return null;
}
function guildHallHoldTick(w) {
  if (!guildHallWorldCurrent(w) || w.moving || w.path.length || w.vault) return;
  const m = guildHallHoldDir(w);
  if (!m) return;
  w.pendingTrain = null;
  const to = { x: w.data.self.x + m[0], y: w.data.self.y + m[1] };
  w.path = guildHallPath(w.data.template, w.data.hall, w.definitions, w.data.self, to);
  /* Bloqueado: continua tentando enquanto a tecla estiver segurada —
   * uma porta pode abrir e liberar o caminho. */
  if (!w.path.length) { w.holdTimer = setTimeout(() => guildHallHoldTick(w), 240); return; }
  if (w.preview) guildHallWorldWalkPreview(w); else guildHallWorldWalk(w);
}
function guildHallWorldCurrent(w) {
  return GUILD_HALL_WORLD === w && typeof G !== "undefined" && G.p && Number(G.p.id) === w.characterId && w.identity === guildHallIdentity() && w.generation === GUILD_HALL_WORLD_GENERATION;
}
function guildHallWorldStatus(w, text) {
  if (guildHallWorldCurrent(w)) w.root.querySelector("[data-gh-status]").textContent = text;
}
function guildHallWorldVisibleCount(w) {
  let n = 0;
  for (const a of w.actors.values()) if (a.isPilot !== false) n++;
  return n;
}
/* Alterna entre o modo normal embutido na cena do jogo (todos os menus
 * livres) e o modo decoração em overlay de tela cheia com a gaveta da
 * Store. */
/* Retorna o item de mobília posicionado que cobre a célula (x, y),
 * respeitando a pegada rotacionada — base para hover/click no mundo. */
function guildHallFurnitureAt(w, x, y) {
  const hits = (w.data.hall.furniture || []).filter((item) => {
    const def = w.definitions.find((d) => d.id === item.catalogId);
    if (item.status !== "placed" || !def) return false;
    const rotated = item.rotation === 90 || item.rotation === 270;
    return x >= item.x && y >= item.y && x < item.x + (rotated ? def.height : def.width) && y < item.y + (rotated ? def.width : def.height);
  });
  /* Carpet aberto é cobertura de piso: o clique prefere o móvel de verdade
   * posicionado sobre ele; só devolve o carpet se nada mais cobrir a célula. */
  return hits.find((item) => !item.unfolded) || hits[0] || null;
}
/* Frame da animação de móvel: sprite sheet horizontal com duração por
 * frame vinda do Tibia.dat. Todas as ofertas animadas usam sync global
 * (async=0), então o frame depende só do relógio — todas as instâncias
 * do mesmo item animam juntas, como no client oficial. */
function guildHallAnimFrame(anim, now) {
  if (!anim || anim.frames < 2 || !anim.total) return 0;
  let t = ((now % anim.total) + anim.total) % anim.total, f = 0;
  while (f < anim.frames - 1 && t >= anim.durations[f]) { t -= anim.durations[f]; f++; }
  return f;
}
/* Portas da hall: o item da porta está embutido na legenda do mapa — para
 * refletir o estado vivo, cada célula de porta ganha uma entrada própria
 * com o id do estado atual (o z-order sai do TILEFLAGS: fechada entra no
 * passe de bloqueio, aberta no passe de chão). Idempotente: re-sync sobre
 * a própria entrada troca o id novamente sem perder os demais itens. */
function guildHallDoorSync(w) {
  const doors = (w.data && w.data.template && w.data.template.doors) || [];
  w.doors = new Map(doors.map((d) => [`${d.x},${d.y}`, d]));
  if (!w.map || !w.map.rows) return;
  for (const d of doors) {
    const row = w.map.rows[d.y];
    if (typeof row !== "string" || d.x < 0 || d.x >= row.length) continue;
    const base = w.map.leg[row[d.x]] || {};
    const wanted = d.open ? d.openId : d.closedId;
    const items = (base.g || []).map((id) => (id === d.closedId || id === d.openId) ? wanted : id);
    const key = String.fromCharCode(0xE000 + d.x * 64 + d.y);
    const entry = {};
    if (base.v) entry.v = base.v;
    if (items.length) entry.g = items;
    if (!d.open) entry.bloc = true;
    w.map.leg[key] = entry;
    w.map.rows[d.y] = row.slice(0, d.x) + key + row.slice(d.x + 1);
  }
}
function guildHallDoorAt(w, x, y) {
  return w.doors ? w.doors.get(`${x},${y}`) || null : null;
}
/* Menu de contexto da porta (mesmo visual do menu de móveis do editor):
 * Abrir/Fechar chama a ação live; o servidor valida alcance e faz
 * broadcast do novo estado para os membros da guild. */
function openGuildHallDoorMenu(w, door, clientX, clientY) {
  if (typeof closeGuildHallItemMenu === "function") closeGuildHallItemMenu(w);
  const stage = w.canvas.parentElement, s = stage.getBoundingClientRect();
  const menu = document.createElement("div"); menu.className = "gh-item-menu";
  menu.innerHTML = `<strong>Porta</strong>
    <button type="button" data-act="toggle">${door.open ? "Fechar" : "Abrir"}</button>
    <button type="button" data-act="close">Cancelar</button>`;
  menu.style.left = `${Math.max(4, Math.min(clientX - s.left, s.width - 190))}px`;
  menu.style.top = `${Math.max(4, Math.min(clientY - s.top, s.height - 150))}px`;
  stage.appendChild(menu); w.itemMenu = menu;
  menu.querySelector('[data-act="toggle"]').onclick = () => {
    if (typeof closeGuildHallItemMenu === "function") closeGuildHallItemMenu(w);
    guildHallWorldCall(w, "door", { x: door.x, y: door.y });
  };
  menu.querySelector('[data-act="close"]').onclick = () => {
    if (typeof closeGuildHallItemMenu === "function") closeGuildHallItemMenu(w);
  };
}
function guildHallWorldSetDeco(w, on) {
  if (!guildHallWorldCurrent(w) || w.preview) return;
  const wrap = document.getElementById("scene-wrap");
  w.deco = !!on && !!wrap;
  w.root.classList.toggle("gh-embedded", !w.deco);
  (w.deco || !wrap ? document.body : wrap).appendChild(w.root);
  if (wrap) wrap.classList.toggle("gh-open", !w.deco);
  const stageEl = w.root.querySelector(".gh-world-stage");
  if (stageEl) stageEl.style.height = (!w.deco && wrap && w._sceneH) ? w._sceneH + "px" : "";
  w.canvas.focus();
}
function guildHallWorldApply(w, data) {
  if (!guildHallWorldCurrent(w) || !data || !data.ok) return;
  if (data.streamId && data.streamId === w.data.streamId && data.sequence < w.data.sequence) {
    w.data.nextMoveSequence = Math.max(w.data.nextMoveSequence || 1, data.nextMoveSequence || 1);
    return;
  }
  if (w.data.template && data.template && w.data.template.id !== data.template.id) {
    closeGuildHallWorld(); toast("O modelo da Guild Hall mudou. Entre novamente para carregar o novo mapa."); return;
  }
  const previousRevision = w.data.hall && w.data.hall.revision, previousRole = w.canManage;
  const now = performance.now(), old = w.actors || new Map();
  w.actors = new Map((data.actors || []).map((a) => {
    const prev = old.get(a.characterId);
    const p = prev ? guildHallWorldPosition(prev, now) : a;
    /* stackAt marca a ordem de chegada NA CÉLULA (a.x,a.y é o destino
     * lógico, não o interpolado): quem chegou primeiro na pilha é quem
     * já ocupava o SQM — usado no desenho para manter esse personagem
     * por cima e o nome na posição mais baixa da pilha. */
    const stackAt = prev && prev.x === a.x && prev.y === a.y ? prev.stackAt : ++w.stackSeq;
    return [a.characterId, Object.assign({}, a, { fromX: p.x, fromY: p.y, at: now, stackAt })];
  }));
  w.data = data;
  if (typeof data.canManage === "boolean") w.canManage = data.canManage;
  guildHallDoorSync(w);
  guildHallDummySnapshot(w, data);
  w.root.querySelector("[data-gh-visitors]").textContent = `${guildHallWorldVisibleCount(w)} personagem(ns)`;
  if (w.drawer && (previousRevision !== data.hall.revision || previousRole !== w.canManage)) renderGuildHallEditor(w);
}
function guildHallWorldPosition(actor, now) {
  const t = Math.min(1, Math.max(0, (now - actor.at) / 180));
  const near = Math.abs(actor.x - actor.fromX) + Math.abs(actor.y - actor.fromY) <= 2;
  return near ? { x: actor.fromX + (actor.x - actor.fromX) * t, y: actor.fromY + (actor.y - actor.fromY) * t } : actor;
}
async function guildHallWorldCall(w, action, fields = {}) {
  if (!guildHallWorldCurrent(w)) return null;
  const r = await guildApi("POST", "/api/guild/hall/live", Object.assign({ char_id: w.characterId,
    action, session_id: w.data.sessionId }, fields, accountLeaseFields()));
  if (!guildHallWorldCurrent(w)) return null;
  const data = r && r.data;
  if (!data || !data.ok) {
    if (data && ["GUILD_HALL_SESSION_LOST", "GUILD_HALL_FORBIDDEN", "LEASE_REQUIRED", "SESSION_INVALID", "GUILD_HALL_COMBAT_ACTIVE"].includes(data.error)) {
      closeGuildHallWorld(); toast("Acesso à Guild Hall encerrado.");
    } else guildHallWorldStatus(w, data && (data.msg || data.error) || "Falha de comunicação com a Guild Hall.");
    return null;
  }
  if (action !== "exit") guildHallWorldApply(w, data);
  return data;
}
async function guildHallWorldHeartbeat(w) {
  if (!guildHallWorldCurrent(w) || w.preview || w.heartbeatPending) return;
  w.heartbeatPending = true;
  try { await guildHallWorldCall(w, "heartbeat"); }
  catch (error) { guildHallWorldStatus(w, "Reconectando à Guild Hall..."); }
  finally { w.heartbeatPending = false; }
  clearTimeout(w.heartbeat);
  if (guildHallWorldCurrent(w)) w.heartbeat = setTimeout(() => guildHallWorldHeartbeat(w), 5000);
}
async function guildHallWorldWalk(w) {
  if (!guildHallWorldCurrent(w) || w.preview || w.moving || !w.path.length) return;
  w.moving = true;
  const step = w.path.shift();
  try {
    const data = await guildHallWorldCall(w, "move", { sequence: w.data.nextMoveSequence, x: step.x, y: step.y, z: w.data.template.floor });
    if (!data) { w.path = []; w.pendingTrain = null; }
  } catch (error) {
    w.path = []; w.pendingTrain = null; guildHallWorldStatus(w, "Movimento não confirmado. Aguarde a reconexão.");
  } finally { w.moving = false; }
  if (guildHallWorldCurrent(w) && w.path.length) w.walkTimer = setTimeout(() => guildHallWorldWalk(w), 220);
  else if (guildHallWorldCurrent(w) && guildHallHoldDir(w)) w.holdTimer = setTimeout(() => guildHallHoldTick(w), 210);
  else if (guildHallWorldCurrent(w) && w.pendingTrain) {
    /* Chegou ao dummy: agenda pendente do "Iniciar Treino" dispara agora. */
    const pending = w.pendingTrain; w.pendingTrain = null;
    const item = (w.data.hall.furniture || []).find((f) => f.id === pending.furnitureId);
    const def = item && w.definitions.find((d) => d.id === item.catalogId);
    if (def && def.kind === "dummy" && typeof startGuildHallDummyTraining === "function")
      startGuildHallDummyTraining(w, item, () => guildHallWorldCurrent(w), pending.ids);
  }
}
function guildHallWorldWalkPreview(w) {
  if (!guildHallWorldCurrent(w) || !w.preview || w.moving || !w.path.length) return;
  w.moving = true;
  const step = w.path.shift(), now = performance.now(), actor = w.actors.get(w.characterId);
  const pos = actor ? guildHallWorldPosition(actor, now) : { x: w.data.self.x, y: w.data.self.y };
  const dx = step.x - w.data.self.x, dy = step.y - w.data.self.y;
  Object.assign(w.data.self, { x: step.x, y: step.y,
    facing: Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "e" : "w") : (dy > 0 ? "s" : "n") });
  if (actor) w.actors.set(w.characterId, Object.assign({}, w.data.self, { fromX: pos.x, fromY: pos.y, at: now, stackAt: ++w.stackSeq }));
  w.moving = false;
  if (guildHallWorldCurrent(w) && w.path.length) w.walkTimer = setTimeout(() => guildHallWorldWalkPreview(w), 220);
  else if (guildHallWorldCurrent(w) && guildHallHoldDir(w)) w.holdTimer = setTimeout(() => guildHallHoldTick(w), 210);
}
function guildHallWorldDraw(w, now) {
  if (!guildHallWorldCurrent(w)) { if (GUILD_HALL_WORLD === w) closeGuildHallWorld(); return; }
  const canvas = w.canvas, rect = canvas.getBoundingClientRect(), ratio = Math.min(2, window.devicePixelRatio || 1);
  if (canvas.width !== Math.round(rect.width * ratio) || canvas.height !== Math.round(rect.height * ratio)) {
    canvas.width = Math.round(rect.width * ratio); canvas.height = Math.round(rect.height * ratio);
  }
  const ctx = canvas.getContext("2d"), tile = Math.max(16, Math.min(48, Math.round(rect.width / 21)));
  const self = w.actors.get(w.data.self.characterId) || w.data.self, pos = guildHallWorldPosition(self, now);
  const cameraX = rect.width / 2 - (pos.x + 0.5) * tile, cameraY = rect.height / 2 - (pos.y + 0.5) * tile;
  w.view = { tile, cameraX, cameraY };
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0); ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = "#060806"; ctx.fillRect(0, 0, rect.width, rect.height);
  ctx.translate(cameraX, cameraY);
  const cols = w.map.rows[0].length, rows = w.map.rows.length;
  const win = { x0: Math.floor(-cameraX / tile) - 3, y0: Math.floor(-cameraY / tile) - 3,
    x1: Math.ceil((rect.width - cameraX) / tile) + 3, y1: Math.ceil((rect.height - cameraY) / tile) + 3 };
  drawTileCharMap(ctx, w.map, cols * tile, rows * tile, cols, rows, "ground", { win });
  const drawables = [];
  for (const item of w.data.hall.furniture) {
    if (item.status !== "placed") continue;
    const def = w.definitions.find((d) => d.id === item.catalogId);
    if (!def) continue;
    const paint = () => {
      const anim = item.unfolded ? def.unfoldedAnim : def.anim && def.anim[String(item.rotation)];
      let img, sx = 0, sw = 0;
      if (anim && anim.frames > 1) {
        img = Sprites.get(`assets/furniture/${def.id}-${item.unfolded ? "u" : item.rotation}-a.png`);
        if (img && img.complete && img.naturalWidth) {
          sw = img.naturalWidth / anim.frames;
          sx = guildHallAnimFrame(anim, now) * sw;
        }
      } else img = Sprites.get(item.unfolded && def.unfoldedSprite ? def.unfoldedSprite : `assets/furniture/${def.id}-${item.rotation}.png`);
      if (img && img.complete && img.naturalWidth) {
        if (!sw) sw = img.naturalWidth;
        ctx.drawImage(img, sx, 0, sw, img.naturalHeight,
          (item.x + 1) * tile - sw * tile / 32, (item.y + 1) * tile - img.naturalHeight * tile / 32,
          sw * tile / 32, img.naturalHeight * tile / 32);
      }
    };
    if (!def.blocking && def.placement !== "wall") paint();
    else drawables.push({ tx: item.x, ty: item.y, draw: paint });
  }
  /* Stack: vários personagens podem ocupar o mesmo SQM. stackAt ordena
   * por chegada na célula — stackIdx 0 é quem já estava: ele desenha por
   * último (outfit visível/por cima) e fica com o nome na linha mais
   * baixa; cada chegada nova empilha o nome uma linha acima. */
  const stacks = new Map();
  for (const a of w.actors.values()) {
    if (a.isPilot === false) continue;
    const k = `${a.x},${a.y}`;
    let g = stacks.get(k);
    if (!g) stacks.set(k, g = []);
    g.push(a);
  }
  for (const g of stacks.values()) {
    g.sort((a, b) => (a.stackAt || 0) - (b.stackAt || 0));
    for (let i = 0; i < g.length; i++) g[i].stackIdx = i;
  }
  for (const a of w.actors.values()) {
    if (a.isPilot === false) continue;
    const p = guildHallWorldPosition(a, now);
    const stackIdx = a.stackIdx || 0;
    drawables.push({ tx: a.x, ty: a.y, order: 2 - stackIdx * 0.001, draw: () => {
      const player = a.characterId === w.characterId ? G.p : (w.ownedPlayers && w.ownedPlayers.get(a.characterId)) || { name: a.name, voc: a.voc };
      const clock = player.trainingClock, interval = a.characterId === w.characterId && typeof exerciseInterval === "function" ? exerciseInterval(player) : 2000;
      const phase = clock ? (Math.max(0, Date.now() - clock.at) + (clock.carry || 0)) % interval : now % interval;
      const img = OutfitRenderer.forPlayer(player, a.facing || "s", a.training && phase < 200 ? 1 : 0);
      const offset = a.isPilot === false ? ([[0, 0], [-0.15, 0.1], [0.15, 0.1], [0, -0.2]][a.followerIndex] || [0, 0]) : [0, 0];
      const px = (p.x + 0.5 + offset[0]) * tile, py = (p.y + 0.5 + offset[1]) * tile;
      if (spriteReady(img)) {
        const scale = tile / 32, width = spriteW(img) * scale, height = spriteH(img) * scale;
        const origin = creatureTileOrigin(px, py, width, height, tile, img._spriteAnchor, scale);
        ctx.drawImage(img, origin.x, origin.y, width, height);
      } else drawAcademyMemberFallback(ctx, px, py, tile, player);
      ctx.font = "bold 11px Arial"; ctx.textAlign = "center"; ctx.lineWidth = 3;
      ctx.strokeStyle = "#101015"; ctx.fillStyle = a.characterId === w.characterId ? "#ffe6a0" : "#eee";
      if (a.isPilot !== false) {
        const nameY = py - tile - stackIdx * 11;
        ctx.strokeText(a.name, px, nameY); ctx.fillText(a.name, px, nameY);
      }
    } });
  }
  /* FX do treino no dummy: cada membro "lança" a sua exercise weapon —
   * o sprite voa do personagem até o dummy durante a fase de golpe
   * (trainingClock) e o impacto toca a tira "poff" sobre a pegada. */
  const trFx = w.propertyTraining;
  if (trFx && trFx.furnitureId) {
    const trItem = (w.data.hall && w.data.hall.furniture || []).find((i) => i.id === trFx.furnitureId);
    if (trItem && trItem.status === "placed") {
      const def = w.definitions.find((d) => d.id === trItem.catalogId) || {};
      const rot = trItem.rotation === 90 || trItem.rotation === 270;
      const fw = rot ? def.height || 1 : def.width || 1, fh = rot ? def.width || 1 : def.height || 1;
      const ax = trItem.x + fw - 1, ay = trItem.y + fh - 1;
      const frames = typeof fxFrameCount === "function" ? fxFrameCount("poff") : 0;
      let impact = Infinity;
      for (const m of trFx.members || []) {
        const clock = m.p && m.p.trainingClock;
        if (!clock) continue;
        const interval = typeof exerciseInterval === "function" ? exerciseInterval(m.p) : 2000;
        const ph = (Math.max(0, Date.now() - clock.at) + (clock.carry || 0)) % interval;
        const actor = w.actors.get(m.id), pos = actor ? guildHallWorldPosition(actor, now) : null;
        const dist = pos ? Math.max(Math.abs(pos.x - ax), Math.abs(pos.y - ay)) : 0;
        const flight = Math.min(450, 130 + dist * 45);
        if (pos && ph < flight) {
          const src = typeof trainingPlanIcon === "function" && typeof ensureTraining === "function"
            ? trainingPlanIcon(m.p, ensureTraining(m.p).activePlan) : "assets/ui/training/exercise-sword.gif";
          const t = ph / flight;
          drawables.push({ tx: ax, ty: ay, order: 3, draw: () => {
            const img = Sprites.get(src);
            if (!spriteReady(img)) return;
            const sx = (pos.x + 0.5) * tile + ((ax + 0.5) * tile - (pos.x + 0.5) * tile) * t;
            const sy = (pos.y + 0.5) * tile + ((ay + 0.75) * tile - (pos.y + 0.5) * tile) * t;
            const size = tile * 0.7;
            ctx.save(); ctx.translate(sx, sy); ctx.rotate(t * Math.PI * 2.5);
            if (ax < pos.x) ctx.scale(-1, 1);
            ctx.drawImage(img, -size / 2, -size / 2, size, size); ctx.restore();
          } });
        } else if (frames && ph < flight + frames * 80) impact = Math.min(impact, ph - flight);
      }
      if (impact !== Infinity) {
        drawables.push({ tx: ax, ty: ay, order: 3, draw: () => {
          const img = Sprites.fx("poff");
          if (!spriteReady(img)) return;
          const frameW = img.naturalWidth / frames, f = Math.min(frames - 1, Math.floor(impact / 80));
          const sc = tile / 32;
          ctx.drawImage(img, f * frameW, 0, frameW, img.naturalHeight,
            (ax + 0.5) * tile - frameW * sc / 2, (ay + 0.75) * tile - img.naturalHeight * sc / 2,
            frameW * sc, img.naturalHeight * sc);
        } });
      }
    }
  }
  drawBlockingTilesInterleaved(ctx, w.map, cols * tile, rows * tile, cols, rows, { win, drawables });
  if (w.selectedFurniture && w.hover && !w.preview) guildHallWorldDrawGhost(w, ctx, tile, cols, rows);
  w.frame = requestAnimationFrame((t) => guildHallWorldDraw(w, t));
}
async function closeGuildHallWorld() {
  const w = GUILD_HALL_WORLD;
  if (!w) return;
  stopGuildHallDummyTraining(w, false);
  if (typeof closeGuildHallVault === "function") closeGuildHallVault(w);
  if (w.trainingModalClose) w.trainingModalClose();
  GUILD_HALL_WORLD = null; GUILD_HALL_WORLD_GENERATION++;
  cancelAnimationFrame(w.frame); clearTimeout(w.heartbeat); clearTimeout(w.walkTimer); clearTimeout(w.holdTimer);
  document.removeEventListener("keydown", w.key, true);
  document.removeEventListener("keyup", w.keyup, true);
  for (const [type, fn] of w.listeners) window.removeEventListener(type, fn);
  w.root.remove();
  const sceneWrap = document.getElementById("scene-wrap");
  if (sceneWrap) sceneWrap.classList.remove("gh-open");
  if (G.guildHall === w) {
    G.guildHall = null;
    if (w.identity === guildHallIdentity()) G.paused = w.wasPaused || typeof accountLeaseAllowsSimulation === "function" && !accountLeaseAllowsSimulation();
  }
  if (!w.preview && w.identity === guildHallIdentity()) {
    try { await guildApi("POST", "/api/guild/hall/live", Object.assign({ char_id: w.characterId, action: "exit", session_id: w.data.sessionId }, accountLeaseFields())); }
    catch (error) {}
  }
}
async function openGuildHallWorld(templateId) {
  const isPreview = !!templateId;
  if (GUILD_HALL_WORLD || !G.p) return;
  if (!isPreview && (G.combat || G.training)) { toast("Finalize o combate ou treino antes de entrar na Guild Hall."); return; }
  const generation = ++GUILD_HALL_WORLD_GENERATION, identity = guildHallIdentity(), characterId = Number(sessionCharId());
  const current = () => generation === GUILD_HALL_WORLD_GENERATION && identity === guildHallIdentity() && (isPreview || (!G.combat && !G.training));
  try {
    const status = await guildApi("GET", `/api/guild/hall?char_id=${encodeURIComponent(characterId)}`);
    if (!current()) return;
    if (!status.data || !status.data.ok) { toast("Não foi possível carregar a Guild Hall."); return; }
    let data;
    if (templateId) {
      const response = await fetch("data/guild-halls.json?v=2");
      if (!response.ok) throw new Error("TEMPLATE_LOAD_FAILED");
      const templates = await response.json(), template = templates.templates.find((t) => t.id === templateId);
      if (!template) throw new Error("TEMPLATE_NOT_FOUND");
      const self = Object.assign({ characterId, name: G.p.name, voc: G.p.voc, facing: "s" }, template.spawn);
      data = { ok: true, template, self, actors: [self], hall: { guildId: status.data.guildId, furniture: [] }, sequence: 0 };
    } else {
      const response = await guildApi("POST", "/api/guild/hall/live", Object.assign({ char_id: characterId, action: "enter" }, accountLeaseFields()));
      if (!response.data || !response.data.ok) { toast(response.data && (response.data.msg || response.data.error) || "Não foi possível entrar."); return; }
      data = response.data;
    }
    if (!current()) return;
    /* Cache-bust pelo sha do template: a versão não muda quando o arquivo
     * é editado no lugar (patch binário), mas o hash sim. */
    const mapBust = (data.template.sha256 || "").slice(0, 12) || data.template.version;
    const response = await fetch(`maps/${encodeURIComponent(data.template.otbm)}.otbm?v=${mapBust}`);
    if (!response.ok) throw new Error("MAP_LOAD_FAILED");
    const parsed = OTBM.read(await response.arrayBuffer(), { z: data.template.floor });
    const map = OTBM.huntMapFromOtbm(parsed, window.TILEFLAGS);
    if (!current()) return;
    if (map.rows.length !== data.template.height || map.rows[0].length !== data.template.width) throw new Error("MAP_BOUNDS_MISMATCH");
    const root = document.createElement("section"); root.className = "gh-world"; root.setAttribute("role", "dialog"); root.setAttribute("aria-modal", "true");
    root.innerHTML = `<header><div><small>${templateId ? "PRÉVIA SEM COMPRAS OU PROGRESSÃO" : "INSTÂNCIA PRIVADA DA GUILD"}</small><h2>${guildEsc(status.data.guildName)}</h2></div>
      <span data-gh-visitors></span><button type="button" data-gh-vault ${templateId ? "disabled" : ""}>Guild Depot</button><button type="button" data-gh-editor ${templateId ? "disabled" : ""}>Store / Decorar</button><button type="button" data-gh-exit>Sair</button></header>
      <div class="gh-world-stage"><canvas tabindex="0" aria-label="Mapa da Guild Hall"></canvas><img class="gh-dummy-tip" src="/imagens/icondummy.gif" alt="" hidden></div>
      <footer><span data-gh-status>${templateId ? "Prévia visual do modelo — clique no chão para caminhar. Nenhum TC será debitado." : "Clique no chão para caminhar. Setas ou WASD para mover."}</span><button type="button" data-gh-stop-training hidden>Parar treino</button></footer>`;
    const w = { root, canvas: root.querySelector("canvas"), map, data, definitions: status.data.furniture,
      generation, identity, characterId, catalogVersion: status.data.catalogVersion, dummyBonus: Number(status.data.dummyBonus) || 0,
      dummyStoreBonus: Number(status.data.dummyStoreBonus) || 0,
      templates: status.data.templates || [], preview: !!templateId, canManage: !!status.data.canManage, wasPaused: G.paused, actors: new Map(), path: [], listeners: [], stackSeq: 0 };
    w.ownedPlayers = new Map((typeof trainingAccountCharacters === "function" ? trainingAccountCharacters() : [G.p]).map((p) => [Number(p.id), p]));
    GUILD_HALL_WORLD = w;
    const sceneWrap = document.getElementById("scene-wrap");
    if (!w.preview && sceneWrap) {
      root.classList.add("gh-embedded"); sceneWrap.appendChild(root);
      /* Barra no topo + tela de jogo empurrada para baixo: o stage fica
       * com a altura que a cena tinha (nenhum SQM de visão é perdido) e
       * o conjunto cresce ~70px, empurrando o conteúdo abaixo. */
      const scene = sceneWrap.querySelector("#scene");
      w._sceneH = scene ? scene.offsetHeight : 0;
      const stageEl = root.querySelector(".gh-world-stage");
      if (stageEl && w._sceneH) stageEl.style.height = w._sceneH + "px";
      sceneWrap.classList.add("gh-open");
      const modal = document.getElementById("modal"); if (modal) modal.classList.remove("show");
    } else document.body.appendChild(root);
    if (!w.preview) { G.guildHall = w; G.paused = true; }
    guildHallWorldApply(w, data);
    root.querySelector("[data-gh-exit]").onclick = closeGuildHallWorld;
    root.querySelector("[data-gh-vault]").onclick = () => openGuildHallVault(w);
    root.querySelector("[data-gh-editor]").onclick = () => { closeGuildHallVault(w); guildHallWorldSetDeco(w, !w.drawer); openGuildHallEditor(w); };
    root.querySelector("[data-gh-stop-training]").onclick = () => stopGuildHallDummyTraining(w);
    const step = (x, y) => {
      /* Novo alvo manual cancela uma aproximação de treino pendente. */
      w.pendingTrain = null;
      w.path = guildHallPath(w.data.template, w.data.hall, w.definitions, w.data.self, { x, y });
      if (w.preview) guildHallWorldWalkPreview(w); else guildHallWorldWalk(w);
    };
    const dummyTip = root.querySelector(".gh-dummy-tip");
    const tipState = (over) => {
      dummyTip.hidden = !over;
      if (!w.selectedFurniture) w.canvas.style.cursor = over ? "pointer" : "";
    };
    w.canvas.onmousemove = (event) => {
      if (!w.view) { w.hover = null; tipState(false); return; }
      const r = w.canvas.getBoundingClientRect(), v = w.view;
      const x = Math.floor((event.clientX - r.left - v.cameraX) / v.tile), y = Math.floor((event.clientY - r.top - v.cameraY) / v.tile);
      w.hover = { x, y };
      /* "!" no cursor para móveis com ação — mesmo ícone do dummy
       * (icondummy.gif): dummy de treino, Reward Shrine e Imbuing Shrine. */
      const over = !w.selectedFurniture &&
        (!!guildHallDummyAt(w, x, y) || !!guildHallShrineAt(w, x, y) ||
         (typeof guildHallImbueShrineAt === "function" && !!guildHallImbueShrineAt(w, x, y)));
      if (over) {
        const s = w.canvas.parentElement.getBoundingClientRect();
        dummyTip.style.left = `${event.clientX - s.left + 14}px`; dummyTip.style.top = `${event.clientY - s.top - 36}px`;
      }
      tipState(over);
      if (!over && !w.selectedFurniture && !w.drawer &&
          (guildHallDoorAt(w, x, y) || guildHallShrineAt(w, x, y) ||
           (typeof guildHallImbueShrineAt === "function" && guildHallImbueShrineAt(w, x, y)))) w.canvas.style.cursor = "pointer";
    };
    w.canvas.onmouseleave = () => { w.hover = null; tipState(false); };
    w.canvas.onclick = (event) => {
      if (!w.view) return;
      const r = w.canvas.getBoundingClientRect(), v = w.view;
      const x = Math.floor((event.clientX - r.left - v.cameraX) / v.tile), y = Math.floor((event.clientY - r.top - v.cameraY) / v.tile);
      if (w.preview) { step(x, y); return; }
      if (guildHallEditorPlace(w, x, y)) { if (typeof closeGuildHallItemMenu === "function") closeGuildHallItemMenu(w); return; }
      if (w.drawer) {
        const hit = w.canManage && typeof openGuildHallItemMenu === "function" ? guildHallFurnitureAt(w, x, y) : null;
        if (hit) { openGuildHallItemMenu(w, hit, event.clientX, event.clientY); return; }
        if (typeof closeGuildHallItemMenu === "function") closeGuildHallItemMenu(w);
        step(x, y); return;
      }
      if (typeof closeGuildHallItemMenu === "function") closeGuildHallItemMenu(w);
      const door = guildHallDoorAt(w, x, y);
      if (door) { openGuildHallDoorMenu(w, door, event.clientX, event.clientY); return; }
      const shrine = typeof guildHallShrineAt === "function" ? guildHallShrineAt(w, x, y) : null;
      if (shrine) { guildHallShrineInteract(w, shrine, event.clientX, event.clientY); return; }
      const imbue = typeof guildHallImbueShrineAt === "function" ? guildHallImbueShrineAt(w, x, y) : null;
      if (imbue) { guildHallImbueShrineInteract(w, imbue, event.clientX, event.clientY); return; }
      const dummy = guildHallDummyAt(w, x, y);
      if (dummy) guildHallDummyInteract(w, dummy); else step(x, y);
    };
    w.holdKeys = {}; w.holdOrder = [];
    const moves = { ArrowUp: [0, -1], w: [0, -1], ArrowDown: [0, 1], s: [0, 1], ArrowLeft: [-1, 0], a: [-1, 0], ArrowRight: [1, 0], d: [1, 0] };
    const holdDown = (event) => {
      const d = moves[event.key];
      if (!w.holdKeys[event.key]) { w.holdKeys[event.key] = d; w.holdOrder.push(event.key); }
      if (!event.repeat) {
        /* Tecla manual cancela o caminho de clique — igual às hunts,
         * input de direção sempre vence o walkGoal. */
        w.path = []; clearTimeout(w.walkTimer);
        guildHallHoldTick(w);
      }
    };
    w.key = (event) => {
      if (!guildHallWorldCurrent(w)) return;
      /* Modo normal embutido: só intercepta teclas de movimento quando
       * nenhum painel está aberto — demais teclas seguem para o jogo. */
      if (w.root.classList.contains("gh-embedded")) {
        if (w.vault || (w.trainingModalClose && $("#modal").classList.contains("show")) || !moves[event.key] ||
          (event.target && /^(INPUT|SELECT|TEXTAREA|BUTTON)$/.test(event.target.tagName))) return;
        event.stopImmediatePropagation(); event.preventDefault();
        holdDown(event);
        return;
      }
      event.stopImmediatePropagation();
      if (w.vault) {
        if (event.key === "Escape") { event.preventDefault(); closeGuildHallVault(w); }
        return;
      }
      if (w.trainingModalClose && $("#modal").classList.contains("show")) {
        if (event.key === "Escape") { event.preventDefault(); w.trainingModalClose(); }
        return;
      }
      if (event.key !== "Escape" && event.target && /^(INPUT|SELECT|TEXTAREA|BUTTON)$/.test(event.target.tagName)) return;
      if (event.key === "Escape") { event.preventDefault(); if (w.drawer) closeGuildHallEditor(w); else closeGuildHallWorld(); }
      else if (moves[event.key]) { event.preventDefault(); holdDown(event); }
    };
    w.keyup = (event) => {
      if (!w.holdKeys[event.key]) return;
      delete w.holdKeys[event.key];
      const i = w.holdOrder.indexOf(event.key);
      if (i >= 0) w.holdOrder.splice(i, 1);
    };
    document.addEventListener("keydown", w.key, true);
    document.addEventListener("keyup", w.keyup, true);
    const holdBlur = () => { w.holdKeys = {}; w.holdOrder = []; clearTimeout(w.holdTimer); };
    w.listeners.push(["blur", holdBlur]); window.addEventListener("blur", holdBlur);
    for (const type of ["tibia-idle-session-invalid", "tibia-idle-server-offline"]) {
      const fn = () => closeGuildHallWorld(); w.listeners.push([type, fn]); window.addEventListener(type, fn);
    }
    if (!w.preview) {
      const live = (event) => {
        const delta = event.detail;
        if (!guildHallWorldCurrent(w) || !delta || delta.guildId !== w.data.hall.guildId || delta.streamId !== w.data.streamId || delta.sequence <= w.data.sequence) return;
        if (delta.sequence !== w.data.sequence + 1 || delta.action === "layout") { clearTimeout(w.heartbeat); guildHallWorldHeartbeat(w); return; }
        w.data.sequence = delta.sequence;
        guildHallDummyEvent(w, delta);
        if (!guildHallWorldCurrent(w)) return;
        /* Porta aberta/fechada por outro membro: atualiza o estado vivo e
         * a legenda da célula (o snapshot do heartbeat reconfirma). */
        if (delta.action === "door" && delta.door) {
          const d = ((w.data.template && w.data.template.doors) || []).find((o) => o.x === delta.door.x && o.y === delta.door.y);
          if (d) { d.open = !!delta.door.open; guildHallDoorSync(w); }
        }
        if (delta.action === "leave") for (const id of delta.characterIds || [delta.characterId]) w.actors.delete(id);
        for (const actor of delta.actors || (delta.actor ? [delta.actor] : [])) {
          const old = w.actors.get(actor.characterId), p = old ? guildHallWorldPosition(old, performance.now()) : actor;
          const stackAt = old && old.x === actor.x && old.y === actor.y ? old.stackAt : ++w.stackSeq;
          w.actors.set(actor.characterId, Object.assign({}, actor, { fromX: p.x, fromY: p.y, at: performance.now(), stackAt }));
          if (actor.characterId === w.characterId) Object.assign(w.data.self, actor);
        }
        w.root.querySelector("[data-gh-visitors]").textContent = `${guildHallWorldVisibleCount(w)} personagem(ns)`;
      };
      w.listeners.push(["tibia-idle-sync-guild-hall-live", live]); window.addEventListener("tibia-idle-sync-guild-hall-live", live);
      w.heartbeat = setTimeout(() => guildHallWorldHeartbeat(w), 5000);
    }
    w.canvas.focus(); w.frame = requestAnimationFrame((t) => guildHallWorldDraw(w, t));
  } catch (error) {
    if (current()) toast("Não foi possível carregar a Guild Hall. Nenhuma compra foi realizada.");
  }
}
