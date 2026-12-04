"use strict";

const AutoHunt = (() => {
  const defaults = { enabled: false, huntId: "", mode: "non-pvp", lowGold: false,
    lowStamina: false, staminaMinutes: 60, resumeStaminaMinutes: 180, resumeGold: 10000 };
  function normalize(raw) {
    const v = raw && typeof raw === "object" ? raw : {};
    const integer = (key, min, max) => {
      const n = Number(v[key] === undefined ? defaults[key] : v[key]);
      if (!Number.isSafeInteger(n) || n < min || n > max) throw new Error("Valor inválido: " + key);
      return n;
    };
    const huntId = typeof v.huntId === "string" && /^[a-z0-9-]{0,100}$/.test(v.huntId) ? v.huntId : "";
    const config = { enabled: v.enabled === true, huntId, mode: v.mode === "pvp" ? "pvp" : "non-pvp",
      lowGold: v.lowGold === true, lowStamina: v.lowStamina === true,
      staminaMinutes: integer("staminaMinutes", 0, 899),
      resumeStaminaMinutes: integer("resumeStaminaMinutes", 1, 900),
      resumeGold: integer("resumeGold", 1, 1000000000000) };
    if (config.enabled && !huntId) throw new Error("Escolha uma hunt.");
    if (config.lowStamina && config.resumeStaminaMinutes <= config.staminaMinutes)
      throw new Error("A stamina para voltar deve ser maior que a stamina de pausa.");
    return config;
  }
  function pauseReasons(config, stamina, failures, now) {
    return { stamina: config.lowStamina && stamina <= config.staminaMinutes * 60,
      gold: config.lowGold && failures.some((v) => v && v.cost > 0 && now >= v.at && now - v.at < 6000) };
  }
  function recovered(config, reasons, stamina, gold, cost) {
    return (!reasons.stamina || stamina >= config.resumeStaminaMinutes * 60) &&
      (!reasons.gold || gold >= Math.max(config.resumeGold, cost + 1));
  }
  const runtime = { config: Object.assign({}, defaults), identity: "", phase: "idle", pending: null,
    generation: 0, internal: false, training: null, blocked: false, online: true, retryAt: 0 };
  function identity() {
    const a = sessionAccount();
    return String(a && a.id || "") + ":" + String(G.p && G.p.id || "");
  }
  function vip() {
    const a = sessionAccount();
    return Number(a && a.vipUntil || G.p && G.p.vipUntil) > Date.now();
  }
  function cancel() {
    runtime.generation++;
    runtime.pending = null; runtime.training = null; runtime.entry = false; runtime.holds = 0; runtime.phase = "idle"; runtime.blocked = true;
  }
  function apply(raw) {
    let config;
    try { config = normalize(raw); } catch (e) { config = Object.assign({}, defaults); }
    if (JSON.stringify(config) !== JSON.stringify(runtime.config)) {
      cancel(); runtime.config = config; runtime.blocked = false;
    }
    paint();
  }
  function paint() {
    const b = document.getElementById("btn-auto-hunt");
    if (!b) return;
    const active = runtime.config.enabled && vip();
    b.hidden = !vip();
    b.classList.toggle("auto-hunt-active", active && !runtime.blocked);
    b.setAttribute("aria-pressed", String(active && !runtime.blocked));
    b.title = active ? "Auto hunt: " + runtime.phase : "Configurar Auto hunt (VIP)";
  }
  function terminal(reason) {
    if (!["boss-defeated", "quest-completed", "party-wipe", "stamina", "pvp-battle-end"].includes(reason)) return;
    if (!runtime.config.enabled || !vip() || runtime.blocked) return;
    if (runtime.pending) return;
    runtime.pending = { identity: identity(), at: Date.now(), generation: runtime.generation, reason };
    runtime.phase = "waiting-end";
  }
  function stopped(c) {
    if (runtime.internal) return;
    if (!runtime.pending && c && (c.ended || c.dead || c.bossDefeated))
      terminal(c.dead ? "party-wipe" : c.bossDefeated ? "boss-defeated" : "quest-completed");
    if (!runtime.pending) cancel();
  }
  function allowed() {
    return runtime.online && navigator.onLine !== false && vip() && G.p && !G.guildHall &&
      (!accountApiConfigured() || accountLeaseAllowsSimulation()) && !G.foreignInstance &&
      !(typeof partyBlocksHunt === "function" && partyBlocksHunt());
  }
  function act(fn) {
    runtime.internal = true;
    try { return fn(); } finally { runtime.internal = false; }
  }
  function hold() {
    const generation = runtime.generation;
    runtime.holds = (runtime.holds || 0) + 1;
    return () => { if (generation === runtime.generation) runtime.holds = Math.max(0, runtime.holds - 1); };
  }
  async function enter() {
    if (runtime.holds || Date.now() < runtime.retryAt || runtime.phase === "starting" ||
        document.getElementById("modal")?.classList.contains("show")) return;
    const hu = GAMEDATA.hunts[runtime.config.huntId];
    if (!hu || hu.comingSoon || (hu.requirement && !huntRequirementCheck(G.p, hu).ok)) {
      cancel(); toast("Auto hunt pausado: hunt indisponível ou requisito não atendido.", "bad"); return;
    }
    runtime.phase = "starting";
    const generation = runtime.generation, who = identity();
    try {
      if (accountApiConfigured()) {
        const remote = await accountLoadInstance(sessionToken());
        if (generation !== runtime.generation || who !== identity() || !allowed()) return;
        if (!remote || !remote.ok || remote.stale || remote.instance && remote.instance.status !== "ended") {
          runtime.phase = "waiting-end"; runtime.retryAt = Date.now() + 3000; return;
        }
      }
      if (G.combat || G.huntEntryPendingToken || generation !== runtime.generation || who !== identity() || !allowed()) return;
      runtime.entry = true;
      act(() => startHunt(runtime.config.huntId, runtime.config.mode, false,
        () => generation === runtime.generation && who === identity() && allowed() && !runtime.blocked));
      runtime.retryAt = Date.now() + 15000;
    } catch (e) {
      runtime.retryAt = Date.now() + 5000;
    } finally {
      if (generation === runtime.generation && runtime.phase === "starting") runtime.phase = "idle";
    }
  }
  function tick() {
    if (!G.p || !sessionAccount()) return;
    const who = identity();
    if (runtime.identity !== who) { cancel(); runtime.identity = who; runtime.blocked = false; }
    if (!runtime.config.enabled) { paint(); return; }
    if (!allowed()) { cancel(); paint(); return; }
    const c = G.combat, now = Date.now(), cfg = runtime.config;
    if (runtime.entry && c) { runtime.entry = false; runtime.pending = null; runtime.training = null; runtime.phase = "hunting"; }
    if (c && !runtime.blocked && !runtime.pending && !c.pvpBattle && !c.worldBoss &&
        !(c.boss && c.boss.worldBoss) && !c.questId) {
      const failures = (c.players || [{ p: G.p }]).filter((e) => e.p &&
        (String(e.p.id || e.id) === String(G.p.id) || String(e.p.accountId) === String(sessionAccount().id)))
        .map((e) => e.p._autoHuntSupplyFailure).filter((v) => v && v.cost > (Number(G.p.gold) || 0));
      const reasons = pauseReasons(cfg, Number(G.p.stamina) || 0, failures, now);
      if ((reasons.gold || reasons.stamina) && !c.ended && !c.bossDefeated && !G.huntEntryPendingToken) {
        const cost = reasons.gold ? Math.max(...failures.map((v) => Number(v.cost) || 0)) : 0;
        runtime.training = { reasons, cost, identity: who };
        runtime.phase = "training";
        act(() => startTrainingArea());
      }
    }
    if (runtime.training && runtime.training.identity === who && G.training && !G.combat) {
      const t = runtime.training;
      if (cfg.lowStamina && Number(G.p.stamina) <= cfg.staminaMinutes * 60) t.reasons.stamina = true;
      if (recovered(cfg, t.reasons, Number(G.p.stamina) || 0, Number(G.p.gold) || 0, t.cost)) enter();
    } else if (runtime.pending) {
      const p = runtime.pending;
      if (p.identity !== who || p.generation !== runtime.generation) cancel();
      else if (!G.combat && !G.training && !G.huntEntryPendingToken) {
        const failure = G.p._autoHuntSupplyFailure;
        const reasons = pauseReasons(cfg, Number(G.p.stamina) || 0,
          failure && failure.cost > (Number(G.p.gold) || 0) ? [failure] : [], now);
        if (p.reason === "stamina") reasons.stamina = true;
        if (reasons.stamina || reasons.gold) {
          runtime.pending = null;
          runtime.training = { reasons, cost: reasons.gold ? failure.cost : 0, identity: who };
          runtime.phase = "training"; act(() => startTrainingArea());
        } else enter();
      } else if (!G.combat && G.training && p.reason === "stamina") {
        runtime.pending = null;
        runtime.training = { reasons: { stamina: true, gold: false }, cost: 0, identity: who };
        runtime.phase = "training";
      }
    }
    paint();
  }
  function open() {
    if (!vip()) return;
    const cfg = runtime.config, body = document.getElementById("modal-body");
    body.innerHTML = `<div class="panel-title">Auto hunt — VIP</div><div class="panel-body auto-hunt-form">
      <label><input id="ah-enabled" type="checkbox"> Ativar Auto hunt</label>
      <label>Hunt de destino <span class="ah-hunt-field"><select id="ah-hunt"></select>
        <span id="ah-hunt-mob" class="ah-hunt-mob" aria-hidden="true"></span></span></label>
      <label>Instância <select id="ah-mode"><option value="non-pvp">Non-PvP</option><option value="pvp">PvP</option></select></label>
      <label><input id="ah-gold" type="checkbox"> Ir ao treino se faltar gold para suprimentos</label>
      <label>Voltar com pelo menos (gold) <input id="ah-resume-gold" type="number" min="1" max="1000000000000"></label>
      <label><input id="ah-stamina" type="checkbox"> Ir ao treino com stamina baixa</label>
      <label>Pausar com stamina restante (minutos) <input id="ah-minutes" type="number" min="0" max="899"></label>
      <label>Voltar com stamina (minutos) <input id="ah-resume-minutes" type="number" min="1" max="900"></label>
      <p class="tiny dim">Só funciona com o jogo aberto. Após conclusão ou morte, retorna à hunt escolhida. Sair manualmente pausa a automação. O treino não gera gold; reponha o saldo para voltar.</p>
      <div id="ah-error" role="alert"></div><div class="row"><button id="ah-save" class="primary">Salvar / retomar</button><button id="ah-close">Fechar</button></div></div>`;
    const get = (id) => document.getElementById(id);
    for (const [id, checked] of [["ah-enabled", cfg.enabled], ["ah-gold", cfg.lowGold], ["ah-stamina", cfg.lowStamina]]) get(id).checked = checked;
    const select = get("ah-hunt");
    const visibleIds = new Set((window.HUNT_MODAL_SECTIONS || []).flatMap((section) => section.ids));
    for (const [id, hu] of Object.entries(GAMEDATA.hunts).filter(([id, h]) => visibleIds.has(id) && !h.comingSoon)) {
      const option = document.createElement("option"); option.value = id; option.textContent = hu.name || id;
      select.appendChild(option);
    }
    select.value = cfg.huntId;
    /* Preview animado: 1 monstro da hunt escolhida — prefere o primeiro com
     * idle real (mesma regra do bestiário); senão o ciclo de caminhada sul. */
    const paintMob = () => {
      const box = get("ah-hunt-mob");
      if (!box) return;
      const hu = GAMEDATA.hunts[select.value];
      const list = (hu && hu.monsters) || [];
      const slug = list.find((s) => typeof monsterIdleMeta === "function" && monsterIdleMeta(s)) || list[0] || "";
      box.innerHTML = slug && typeof mobImg === "function"
        ? mobImg(slug, 44, "", { walkAnim: true }) : "";
    };
    select.addEventListener("change", paintMob);
    paintMob();
    get("ah-mode").value = cfg.mode;
    get("ah-resume-gold").value = cfg.resumeGold;
    get("ah-minutes").value = cfg.staminaMinutes;
    get("ah-resume-minutes").value = cfg.resumeStaminaMinutes;
    document.getElementById("modal").classList.add("show");
    get("ah-close").onclick = () => document.getElementById("modal").classList.remove("show");
    get("ah-save").onclick = async () => {
      const who = identity();
      try {
        const config = normalize({ enabled: get("ah-enabled").checked, huntId: select.value,
          mode: get("ah-mode").value, lowGold: get("ah-gold").checked, lowStamina: get("ah-stamina").checked,
          staminaMinutes: Number(get("ah-minutes").value), resumeStaminaMinutes: Number(get("ah-resume-minutes").value),
          resumeGold: Number(get("ah-resume-gold").value) });
        get("ah-save").disabled = true;
        const result = await accountAutoHuntSave(config);
        if (who !== identity()) return;
        if (!result.ok) throw new Error(result.msg || "Não foi possível salvar.");
        apply(result.autoHunt); runtime.blocked = false; runtime.identity = who;
        if (config.enabled && G.training) {
          runtime.training = { reasons: { stamina: config.lowStamina, gold: config.lowGold }, cost: 0, identity: who };
          runtime.phase = "training";
        }
        if (config.enabled && !G.combat && !G.training) {
          runtime.pending = { identity: who, generation: runtime.generation, at: Date.now(), reason: "configured" };
        }
        document.getElementById("modal").classList.remove("show");
      } catch (e) {
        if (get("ah-error")) get("ah-error").textContent = e.message;
      } finally { if (get("ah-save")) get("ah-save").disabled = false; }
    };
  }
  function boot() {
    document.getElementById("btn-auto-hunt").addEventListener("click", open);
    document.addEventListener("click", (event) => {
      if (event.target.closest("#btn-training, #btn-hunts, #btn-bosses, #btn-world-bosses, #btn-quests")) { cancel(); paint(); }
    }, true);
    window.addEventListener("offline", () => { runtime.online = false; cancel(); paint(); });
    window.addEventListener("online", () => { runtime.online = true; });
    window.addEventListener("tibia-idle-sync-character", (event) => {
      if (event.detail && event.detail.sharedInventory) apply(event.detail.sharedInventory.autoHunt);
    });
    for (const event of ["tibia-idle-lease-lost", "tibia-idle-session-invalid", "tibia-idle-sync-disconnected", "tibia-idle-server-offline"])
      window.addEventListener(event, () => { cancel(); paint(); });
    setInterval(tick, 1000);
  }
  if (typeof document !== "undefined") {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
    else boot();
  }
  return { normalize, pauseReasons, recovered, apply, terminal, stopped, cancel, hold, tick, runtime };
})();
if (typeof module !== "undefined" && module.exports) module.exports = AutoHunt;
