"use strict";

const crypto = require("crypto");
const Catalog = require("./property_catalog");
const Properties = require("./properties");
const PropertyTraining = require("./property_training");
const pointKey = (p) => `${p.x},${p.y}`;
/* Erros de live chegam ao status/toast do cliente; sem msg o código cru
 * aparecia (ex.: GUILD_HALL_MOVE_RATE ao clicar rápido demais). */
const LIVE_MSG = {
  GUILD_HALL_MOVE_RATE: "Passos rápidos demais. Aguarde um instante.",
  GUILD_HALL_MOVE_CONFLICT: "Movimento fora de sincronia. Reposicionando.",
  GUILD_HALL_MOVE_INVALID: "Não é possível caminhar para essa posição.",
  GUILD_HALL_COMBAT_ACTIVE: "Termine o combate antes de entrar na Guild Hall.",
  GUILD_HALL_DUMMY_UNAVAILABLE: "Sem linha de visão do dummy — máx. 7 SQM e sem paredes no caminho.",
  GUILD_HALL_TRAINING_CONTEXT_LOST: "O treino neste dummy foi reiniciado.",
};
const failure = (error, code = 409) => ({ code, body: { ok: false, error, ...(LIVE_MSG[error] ? { msg: LIVE_MSG[error] } : {}) } });

function create(options = {}) {
  const catalog = options.catalog || Catalog, clock = options.clock || Date.now;
  const sessions = new Map(), revisions = new Map(), streamId = crypto.randomUUID();
  const ttl = options.ttl || 30000, stepMs = options.stepMs || 200;
  let tail = Promise.resolve();
  const serial = (fn) => {
    const work = tail.then(fn);
    tail = work.catch(() => {});
    return work;
  };
  const actor = (s, profile) => {
    const id = profile ? profile.characterId : s.characterId;
    return { characterId: id, name: profile ? profile.name : s.name, voc: profile ? profile.voc : s.voc,
      x: s.x, y: s.y, z: s.z, facing: s.facing, isPilot: id === s.characterId, followerIndex: profile ? s.roster.indexOf(profile) : 0, partySize: s.roster.length,
      training: !!s.training && s.training.characterIds.includes(id) };
  };
  const ownActors = (s) => s.roster.map((p) => actor(s, p));
  const actors = (guildId) => [...sessions.values()].filter((s) => s.guildId === guildId).flatMap(ownActors);
  async function emit(db, guildId, change) {
    const sequence = (revisions.get(guildId) || 0) + 1;
    revisions.set(guildId, sequence);
    const members = await db.guildMembers(guildId);
    const payload = Object.assign({ guildId, streamId, sequence, serverTime: clock() }, change);
    if (options.publish) await Promise.all(members.map((m) => options.publish(Number(m.account_id), "guild-hall-live", payload)));
  }
  async function endTraining(db, s, reason, settle = false) {
    const context = s.training;
    if (!context) return;
    if (settle && options.endTraining) await options.endTraining(db, { accountId: s.accountId, characterId: s.characterId,
      guildId: s.guildId, holderId: s.holderId, secretHash: s.secretHash, authToken: s.authToken }, Object.assign({}, context, { characterIds: context.characterIds.slice() }), Math.min(clock(), context.until == null ? Infinity : context.until));
    if (sessions.get(s.accountId) !== s || s.training !== context) return;
    delete s.training;
    await emit(db, s.guildId, { action: "training-stop", characterId: s.characterId, characterIds: context.characterIds, reason });
  }
  async function remove(db, s, reason) {
    if (sessions.get(s.accountId) !== s) return;
    await endTraining(db, s, reason, ["exit", "replaced"].includes(reason));
    sessions.delete(s.accountId);
    await emit(db, s.guildId, { action: "leave", characterId: s.characterId, characterIds: s.roster.map((p) => p.characterId), reason });
  }
  async function prune(db, guildId) {
    const members = new Set((await db.guildMembers(guildId)).map((m) => Number(m.account_id)));
    for (const s of [...sessions.values()]) if (clock() - s.seenAt >= ttl ||
      s.guildId === guildId && !members.has(s.accountId)) await remove(db, s, "access-expired");
  }
  function cells(hall, template) {
    const blocked = new Set();
    for (const item of hall.furniture) {
      const def = catalog.furniture.find((d) => d.id === item.catalogId);
      if (item.status === "placed" && def && def.blocking && def.placement !== "wall")
        Properties.footprint(item, def).forEach((p) => blocked.add(pointKey(p)));
    }
    return new Set(template.walkable.filter((p) => !blocked.has(pointKey(p))).map(pointKey));
  }
  async function reconcile(db, guildId, hall, template) {
    const walkable = cells(hall, template);
    for (const s of sessions.values()) if (s.guildId === guildId) {
      if (s.training && !PropertyTraining.valid(s.training, hall, template, catalog.furniture, s)) {
        if (s.training.until == null) s.training.until = s.training.since;
        await endTraining(db, s, "layout", true);
      }
      if (s.templateId !== hall.templateId || s.templateVersion !== hall.templateVersion || !walkable.has(pointKey(s))) {
        await endTraining(db, s, "repositioned", true);
        Object.assign(s, template.spawn, { templateId: hall.templateId, templateVersion: hall.templateVersion });
        await emit(db, guildId, { action: "move", actor: actor(s), actors: ownActors(s), repositioned: true });
      }
    }
    return walkable;
  }
  function snapshot(s, hall, template) {
    return { code: 200, body: { ok: true, streamId, sessionId: s.id, sequence: revisions.get(s.guildId) || 0,
      nextMoveSequence: s.moveSequence + 1, canManage: !!s.canManage, expiresIn: ttl, serverTime: clock(), self: actor(s),
      roster: s.roster.map((p) => Object.assign({}, p)),
      trainingContext: s.training ? { id: s.training.id, kind: s.training.kind, since: s.training.since, furnitureId: s.training.furnitureId, characterIds: s.training.characterIds.slice() } : null,
      actors: actors(s.guildId), hall: Properties.publicHall(hall),
      template: { id: template.id, version: template.version, otbm: template.otbm, floor: template.floor,
        width: template.width, height: template.height, origin: template.origin,
        spawn: template.spawn, walkable: template.walkable, decorable: template.decorable, wallSlots: template.wallSlots || [] } } };
  }
  async function requestLocked(db, body, lease) {
    if (!body || typeof body !== "object" || Array.isArray(body)) return failure("GUILD_HALL_INVALID_REQUEST", 400);
    if (typeof body.token !== "string") return failure("SESSION_INVALID", 401);
    const account = await db.findAccountByToken(body.token);
    if (!account) return failure("SESSION_INVALID", 401);
    const accountId = Number(account.id), previous = sessions.get(accountId);
    if (!lease || !await db.leaseValidate(accountId, lease.holderId, lease.secretHash, clock())) {
      if (previous && lease && previous.holderId === lease.holderId) await remove(db, previous, "lease-lost");
      return failure("LEASE_REQUIRED", 423);
    }
    const characterId = Number(body.char_id);
    if (!Number.isSafeInteger(characterId) || characterId <= 0) return failure("GUILD_HALL_FORBIDDEN", 403);
    const character = await db.findCharacter(characterId);
    if (!character || Number(character.account_id) !== accountId) return failure("GUILD_HALL_FORBIDDEN", 403);
    const ownSession = previous && previous.characterId === characterId && previous.id === body.session_id &&
      previous.holderId === lease.holderId && previous.secretHash === lease.secretHash;
    if (body.action === "exit") {
      if (!ownSession) return failure("GUILD_HALL_SESSION_LOST", 403);
      await remove(db, previous, "exit");
      return { code: 200, body: { ok: true } };
    }
    const member = await db.guildMemberByAccount(accountId);
    if (!member) {
      if (previous) await remove(db, previous, "membership-lost");
      return failure("GUILD_HALL_FORBIDDEN", 403);
    }
    const guildId = Number(member.guild_id);
    if (previous && previous.guildId !== guildId) await remove(db, previous, "membership-changed");
    if (!catalog.releaseReady) return failure("GUILD_HALL_RELEASE_PENDING");
    const hall = await db.guildHallGet(guildId);
    if (!hall) return failure("GUILD_HALL_NOT_OWNED");
    const template = catalog.templates.find((t) => t.id === hall.templateId && t.version === hall.templateVersion);
    if (!Properties.templateReady(template) || options.assetReady && !options.assetReady(template)) return failure("GUILD_HALL_MAP_UNAVAILABLE");
    const busy = options.busy ? await options.busy(db, account, character) : await db.instanceGet(accountId);
    if (busy && ["active", "checkpointed"].includes(busy.status)) {
      if (previous) await remove(db, previous, "combat-started");
      return failure("GUILD_HALL_COMBAT_ACTIVE");
    }
    await prune(db, guildId);
    if (previous) { previous.canManage = Properties.manages(member.rank); if (ownSession) previous.authToken = body.token; }
    if (body.action === "enter") {
      if (previous && sessions.get(accountId) === previous && ownSession) {
        previous.seenAt = clock();
        await reconcile(db, guildId, hall, template);
        return snapshot(previous, hall, template);
      }
      if (previous) await remove(db, previous, "replaced");
      const rows = typeof db.charactersOf === "function" ? await db.charactersOf(accountId) : [character];
      const roster = [character, ...rows.filter((c) => Number(c.id) !== characterId && Number(c.account_id) === accountId)].slice(0, 4)
        .map((c) => ({ characterId: Number(c.id), name: String(c.name || ""), voc: String(c.voc || "") }));
      const s = Object.assign({ id: crypto.randomUUID(), accountId, guildId, characterId,
        name: String(character.name || ""), voc: String(character.voc || ""), canManage: Properties.manages(member.rank), authToken: body.token, holderId: lease.holderId,
        secretHash: lease.secretHash, roster, templateId: hall.templateId, templateVersion: hall.templateVersion,
        seenAt: clock(), movedAt: -Infinity, moveSequence: 0, facing: "s" }, template.spawn);
      sessions.set(accountId, s);
      await emit(db, guildId, { action: "enter", actor: actor(s), actors: ownActors(s) });
      return snapshot(s, hall, template);
    }
    const s = sessions.get(accountId);
    if (!ownSession || s !== previous || s.guildId !== guildId) return failure("GUILD_HALL_SESSION_LOST", 403);
    const walkable = await reconcile(db, guildId, hall, template);
    if (body.action === "train") {
      const ids = body.char_ids === undefined ? [s.characterId] : Array.isArray(body.char_ids) ? body.char_ids.map(Number).sort((a, b) => a - b) : [];
      if (!ids.length || ids.length > 4 || new Set(ids).size !== ids.length || ids.some((id) => !s.roster.some((p) => p.characterId === id))) return failure("GUILD_HALL_FORBIDDEN", 403);
      const context = PropertyTraining.begin(hall, template, catalog.furniture, s, body.furniture_id, clock(), catalog.dummyBonus, catalog.dummyStoreBonus);
      if (!context) return failure("GUILD_HALL_DUMMY_UNAVAILABLE");
      context.characterIds = ids;
      if (!s.training || s.training.furnitureId !== context.furnitureId || s.training.characterIds.join(",") !== ids.join(",")) {
        await endTraining(db, s, "dummy-changed", true);
        s.training = context;
        const item = hall.furniture.find((f) => f.id === context.furnitureId), dx = item.x - s.x, dy = item.y - s.y;
        if (dx || dy) s.facing = Math.abs(dx) > Math.abs(dy) ? dx > 0 ? "e" : "w" : dy > 0 ? "s" : "n";
        await emit(db, guildId, { action: "train", actor: actor(s), actors: ownActors(s) });
      }
      s.seenAt = clock();
      return snapshot(s, hall, template);
    }
    if (body.action === "stop-training") {
      if (s.training && body.context_id !== s.training.id) return failure("GUILD_HALL_TRAINING_CONTEXT_LOST");
      await endTraining(db, s, "stop", true);
      s.seenAt = clock();
      return snapshot(s, hall, template);
    }
    if (body.action === "move") {
      const signature = `${body.x},${body.y},${body.z}`;
      if (body.sequence === s.moveSequence && signature === s.lastMove) return snapshot(s, hall, template);
      await endTraining(db, s, "move", true);
      if (!Number.isSafeInteger(body.sequence) || body.sequence !== s.moveSequence + 1) return failure("GUILD_HALL_MOVE_CONFLICT");
      if (!Number.isSafeInteger(body.x) || !Number.isSafeInteger(body.y) || body.z !== template.floor ||
        Math.abs(body.x - s.x) + Math.abs(body.y - s.y) !== 1 || !walkable.has(signature.slice(0, signature.lastIndexOf(","))))
        return failure("GUILD_HALL_MOVE_INVALID");
      if (clock() - s.movedAt < stepMs) return failure("GUILD_HALL_MOVE_RATE", 429);
      s.facing = body.x > s.x ? "e" : body.x < s.x ? "w" : body.y > s.y ? "s" : "n";
      Object.assign(s, { x: body.x, y: body.y, movedAt: clock(), moveSequence: body.sequence, lastMove: signature });
      await emit(db, guildId, { action: "move", actor: actor(s), actors: ownActors(s) });
    } else if (body.action !== "heartbeat") return failure("GUILD_HALL_INVALID_REQUEST", 400);
    s.seenAt = clock();
    return snapshot(s, hall, template);
  }
  return { serial, request: (db, body, lease) => serial(() => requestLocked(db, body, lease)),
    access: (db, body, lease, task) => serial(async () => {
      const result = await requestLocked(db, Object.assign({}, body, { action: "heartbeat" }), lease);
      if (result.code !== 200) return result;
      const account = await db.findAccountByToken(body.token), s = account && sessions.get(Number(account.id));
      if (!s || s.id !== result.body.sessionId) return failure("GUILD_HALL_SESSION_LOST", 403);
      return task({ accountId: s.accountId, guildId: s.guildId, characterId: s.characterId, canManage: !!s.canManage });
    }),
    checkpoint: (db, args, advance) => serial(async () => {
      const s = sessions.get(Number(args.accountId));
      const denied = { ok: false, error: "GUILD_HALL_TRAINING_CONTEXT_LOST" };
      if (!args.contextId) return s && s.training && args.ids.some((id) => s.training.characterIds.includes(id)) ? denied : advance(null);
      if (!s || !s.training || args.ids.join(",") !== s.training.characterIds.join(",") || s.training.id !== args.contextId ||
        clock() - s.seenAt >= ttl || !args.lease || s.holderId !== args.lease.holderId || s.secretHash !== args.lease.secretHash ||
        !await db.leaseValidate(s.accountId, s.holderId, s.secretHash, clock())) return denied;
      const member = await db.guildMemberByAccount(s.accountId), character = await db.findCharacter(s.characterId);
      if (!member || Number(member.guild_id) !== s.guildId || !character || Number(character.account_id) !== s.accountId) {
        await remove(db, s, "access-expired"); return denied;
      }
      const busy = options.busy ? await options.busy(db, { id: s.accountId }, character) : await db.instanceGet(s.accountId);
      if (busy && ["active", "checkpointed"].includes(busy.status)) { await remove(db, s, "combat-started"); return denied; }
      const hall = await db.guildHallGet(s.guildId);
      const template = hall && catalog.templates.find((t) => t.id === hall.templateId && t.version === hall.templateVersion);
      if (!catalog.releaseReady || !Properties.templateReady(template) || options.assetReady && !options.assetReady(template)) return denied;
      await reconcile(db, s.guildId, hall, template);
      if (!s.training || s.training.id !== args.contextId || s.training.trainingSessionId && s.training.trainingSessionId !== args.sessionId) return denied;
      s.training.trainingSessionId = args.sessionId;
      if (typeof args.authToken === "string") s.authToken = args.authToken;
      s.seenAt = clock();
      return advance(Object.assign({}, s.training, { characterIds: s.training.characterIds.slice() }));
    }),
    layoutChanged: (db, guildId, revision) => {
      const at = clock();
      for (const s of sessions.values()) if (s.guildId === Number(guildId) && s.training &&
        s.training.revision < revision && s.training.until == null) s.training.until = at;
      return serial(async () => {
        const hall = await db.guildHallGet(guildId);
        if (!hall) return;
        const template = catalog.templates.find((t) => t.id === hall.templateId && t.version === hall.templateVersion);
        if (!Properties.templateReady(template)) return;
        await reconcile(db, guildId, hall, template);
        await emit(db, guildId, { action: "layout", revision });
      });
    } };
}

module.exports = { create };
