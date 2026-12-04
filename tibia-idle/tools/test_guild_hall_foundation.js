"use strict";

const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const Properties = require("../server/properties");
const Catalog = require("../server/property_catalog");
const root = fs.mkdtempSync(path.join(os.tmpdir(), "guild-hall-test-"));
process.env.GLOBAL_IDLE_DATA_DIR = root;
process.env.MYSQL_HOST = "";
const { JsonStore } = require("../server/db");
const points = [];
for (let y = 0; y < 7; y++) for (let x = 0; x < 7; x++) points.push({ x, y, z: 7 });
const template = { id: "small", name: "Small", published: true, version: 1, stage: 1, otbm: "fixture",
  sha256: "0".repeat(64), width: 7, height: 7, floor: 7, walkable: points, decorable: points,
  spawn: { x: 0, y: 3, z: 7 }, exit: { x: 6, y: 3, z: 7 }, services: [{ x: 3, y: 3, z: 7 }] };
const chair = { id: "chair", published: true, price: 20, width: 1, height: 1,
  rotations: [0, 90, 180, 270], blocking: true, kind: "decoration" };
const dummy = Object.assign({}, chair, { id: "dummy", kind: "dummy" });
const carpet = Object.assign({}, chair, { id: "carpet", unfoldsTo: 99999, unfoldedSprite: "assets/furniture/carpet-u.png" });
const catalog = { initialTemplate: "small", templates: [template,
  Object.assign({}, template, { id: "medium", stage: 2, price: 250,
    decorable: points.filter((p) => p.x < 4) })], furniture: [chair, dummy, carpet] };
const cmd = (action, fields = {}) => Object.assign({ action, requestId: "test-request-0001", catalogVersion: 1, expectedPrice: 20 }, fields);
const leader = { account_id: 1, guild_id: 1, rank: "leader" };
const guild = { id: 1, coins: 1000, points: 10 };

try {
  assert.equal(Properties.templateReady(template), true);
  assert.equal(Properties.templateReady(Object.assign({}, template, { spawn: { x: 9, y: 0, z: 7 } })), false);
  assert.equal(Properties.templateReady(Object.assign({}, template, { walkable: points.concat(points[0]) })), false);
  assert.equal(Properties.templateReady(Object.assign({}, template, { services: [] })), false);
  assert.equal(Catalog.releaseReady, true);
  assert.equal(Properties.reduce(guild, leader, null, cmd("acquire"), Object.assign({}, Catalog, { templates: [] })).error, "GUILD_HALL_MAP_UNAVAILABLE");
  assert.equal(Properties.reduce(guild, Object.assign({}, leader, { rank: "member" }), null, cmd("acquire"), catalog).error, "GUILD_HALL_FORBIDDEN");
  assert.equal(Properties.reduce(guild, leader, null, cmd("acquire", { requestId: "bad" }), catalog).error, "GUILD_HALL_INVALID_REQUEST");
  assert.equal(Properties.reduce(Object.assign({}, guild, { coins: 499 }), leader, null, cmd("acquire"), catalog).error, "GUILD_HALL_COINS_LOW");
  const acquired = Properties.reduce(guild, leader, null, cmd("acquire"), catalog);
  assert(acquired.ok); assert.equal(acquired.cost, 500); assert.equal(acquired.gained, 0);
  assert.equal(acquired.points, 10); assert.equal(acquired.hall.ownerType, undefined);
  assert.equal(Properties.publicHall(acquired.hall).ownerType, "guild");
  assert.equal(Properties.reduce(guild, leader, acquired.hall, cmd("acquire"), catalog).error, "GUILD_HALL_ALREADY_OWNED");
  assert.equal(Properties.reduce(guild, leader, acquired.hall, cmd("buy", { catalogId: "chair", quantity: 1, expectedRevision: 1, expectedPrice: 19, catalogVersion: 1 }), catalog).error, "GUILD_HALL_CATALOG_CONFLICT");
  let r = Properties.reduce(guild, leader, acquired.hall, cmd("buy", { catalogId: "chair", quantity: 2, expectedRevision: 1 }), catalog);
  assert(r.ok); assert.equal(r.cost, 40); assert.equal(r.gained, 2); assert.equal(r.hall.furniture.length, 2);
  assert.equal(acquired.hall.furniture.length, 0);
  assert.equal(Properties.reduce(guild, leader, acquired.hall, cmd("buy", { catalogId: "chair", quantity: -1, expectedRevision: 1 }), catalog).error, "GUILD_HALL_INVALID_QUANTITY");
  assert.equal(Properties.reduce(guild, leader, acquired.hall, cmd("buy", { catalogId: "chair", quantity: 1, expectedRevision: 0 }), catalog).error, "GUILD_HALL_VERSION_CONFLICT");
  assert.equal(Properties.reduce(guild, leader, acquired.hall, cmd("buy", { catalogId: "__proto__", quantity: 1, expectedRevision: 1 }), catalog).error, "GUILD_HALL_ITEM_UNAVAILABLE");
  let hall = r.hall;
  const id = hall.furniture[0].id;
  const place = (x, y) => cmd("place", { furnitureId: id, x, y, z: 7, rotation: 0, expectedRevision: hall.revision });
  assert.equal(Properties.reduce(guild, leader, hall, place(7, 0), catalog).error, "GUILD_HALL_INVALID_LAYOUT");
  /* Spawn/serviços são mobiliáveis — a casa inteira aceita móvel; a
   * entrada só é vedada quando spawn + TODAS as adjacentes selam. */
  r = Properties.reduce(guild, leader, hall, place(0, 3), catalog);
  assert(r.ok); hall = r.hall;
  const sealed = [[0, 3], [0, 2], [0, 4], [1, 3]].map(([x, y], i) =>
    ({ id: "seal" + i, catalogId: "chair", status: "placed", x, y, z: 7, rotation: 0 }));
  assert.equal(Properties.validateLayout(template, sealed, [chair]), false);
  r = Properties.reduce(guild, leader, hall, place(5, 1), catalog);
  assert(r.ok); assert.equal(r.gained, 0); assert.equal(r.cost, 0); hall = r.hall;
  assert.equal(Properties.reduce(guild, leader, hall, cmd("upgrade", { templateId: "medium", expectedPrice: 249, expectedRevision: hall.revision }), catalog).error, "GUILD_HALL_CATALOG_CONFLICT");
  r = Properties.reduce(guild, leader, hall, cmd("upgrade", { templateId: "medium", expectedPrice: 250, expectedRevision: hall.revision }), catalog);
  assert(r.ok); assert.equal(r.hall.furniture[0].status, "stored"); assert.equal(r.hall.furniture.length, 2);
  assert.equal(r.hall.stage, 2); assert.equal(r.cost, 250); assert.equal(r.gained, 0);
  assert.equal(Properties.reduce(guild, leader, r.hall, cmd("upgrade", { templateId: "small", expectedRevision: r.hall.revision }), catalog).error, "GUILD_HALL_UPGRADE_UNAVAILABLE");
  const wall = Array.from({ length: 7 }, (_, y) => ({ id: String(y), catalogId: "chair", status: "placed", x: 2, y, z: 7, rotation: 0 }));
  assert.equal(Properties.validateLayout(template, wall, [chair]), false);
  assert.equal(Properties.validateLayout(template, wall.slice(1), [chair]), true);
  const overlapping = [Object.assign({}, wall[0]), Object.assign({}, wall[0], { id: "other" })];
  assert.equal(Properties.validateLayout(template, overlapping, [chair]), false);
  /* Carpet unfold: abrir vira cobertura de piso — não ocupa célula, não
   * move nem gira; recolher restaura o item rolado ocupante. */
  const openLayout = [Object.assign({}, wall[0], { catalogId: "carpet", unfolded: true }),
    Object.assign({}, wall[0], { id: "on-top" })];
  assert.equal(Properties.validateLayout(template, openLayout, [chair, carpet]), true);
  const carpetHall = Object.assign({}, hall, { revision: 900,
    furniture: [{ id: "rug", catalogId: "carpet", status: "placed", x: 5, y: 5, z: 7, rotation: 0 },
      { id: "seat", catalogId: "chair", status: "placed", x: 6, y: 6, z: 7, rotation: 0 }] });
  let unfold = Properties.reduce(guild, leader, carpetHall, cmd("unfold", { furnitureId: "rug", expectedRevision: 900 }), catalog);
  assert(unfold.ok); assert.equal(unfold.hall.furniture[0].unfolded, true);
  assert.equal(Properties.reduce(guild, leader, unfold.hall, cmd("unfold", { furnitureId: "rug", expectedRevision: 901 }), catalog).error, "GUILD_HALL_INVALID_LAYOUT");
  assert.equal(Properties.reduce(guild, leader, unfold.hall, cmd("move", { furnitureId: "rug", x: 0, y: 0, z: 7, rotation: 0, expectedRevision: 901 }), catalog).error, "GUILD_HALL_ITEM_UNFOLDED");
  assert.equal(Properties.reduce(guild, leader, unfold.hall, cmd("rotate", { furnitureId: "rug", x: 5, y: 5, z: 7, rotation: 90, expectedRevision: 901 }), catalog).error, "GUILD_HALL_ITEM_UNFOLDED");
  const over = Properties.reduce(guild, leader, unfold.hall, cmd("move", { furnitureId: "seat", x: 5, y: 5, z: 7, rotation: 0, expectedRevision: 901 }), catalog);
  assert(over.ok);
  /* Recolher com móvel em cima é rejeitado; libera depois de afastar. */
  assert.equal(Properties.reduce(guild, leader, over.hall, cmd("fold", { furnitureId: "rug", expectedRevision: over.hall.revision }), catalog).error, "GUILD_HALL_INVALID_LAYOUT");
  const back = Properties.reduce(guild, leader, over.hall, cmd("move", { furnitureId: "seat", x: 6, y: 6, z: 7, rotation: 0, expectedRevision: over.hall.revision }), catalog);
  assert(back.ok);
  let fold = Properties.reduce(guild, leader, back.hall, cmd("fold", { furnitureId: "rug", expectedRevision: back.hall.revision }), catalog);
  assert(fold.ok); assert.equal(fold.hall.furniture[0].unfolded, undefined);
  assert.equal(Properties.reduce(guild, leader, fold.hall, cmd("fold", { furnitureId: "rug", expectedRevision: fold.hall.revision }), catalog).error, "GUILD_HALL_INVALID_LAYOUT");
  assert.equal(Properties.reduce(guild, leader, fold.hall, cmd("unfold", { furnitureId: "seat", expectedRevision: fold.hall.revision }), catalog).error, "GUILD_HALL_ITEM_UNAVAILABLE");
  const stored = Properties.reduce(guild, leader, unfold.hall, cmd("store", { furnitureId: "rug", expectedRevision: 901 }), catalog);
  assert(stored.ok); assert.equal(stored.hall.furniture[0].status, "stored"); assert.equal(stored.hall.furniture[0].unfolded, undefined);
  const db = new JsonStore();
  for (const field of Object.keys(db)) assert(typeof JsonStore.prototype[field] !== "function", `JsonStore field shadows method: ${field}`);
  assert.equal(typeof db.guildMembers, "function"); assert.equal(typeof db.guildRequests, "function");
  db.accounts.push({ id: 1, login: "fixture", gold: 0, level: 1 });
  db.characters.push({ id: 1, account_id: 1, name: "Fixture", data: "{}", save_version: 1 });
  db.guilds.push(copy(guild)); db._guildMembers.push(copy(leader));
  db.leases.push({ account_id: 1, holder_id: "holder", secret_hash: "hash", expires_at: new Date(Date.now() + 60000).toISOString() });
  const lease = { holderId: "holder", secretHash: "hash" };
  assert.equal(db.guildHallTransact(1, 1, 1, cmd("acquire"), null, catalog).error, "LEASE_REQUIRED");
  assert.equal(db.guildHallTransact(1, 1, 99, cmd("acquire"), lease, catalog).error, "GUILD_HALL_FORBIDDEN");
  const first = db.guildHallTransact(1, 1, 1, cmd("acquire"), lease, catalog);
  assert(first.ok); assert.equal(db.guildById(1).coins, 500); assert.equal(db.guildLog.length, 1);
  const duplicate = db.guildHallTransact(1, 1, 1, cmd("acquire"), lease, catalog);
  assert(duplicate.ok && duplicate.replayed); assert.equal(db.guildById(1).coins, 500); assert.equal(db.guildLog.length, 1);
  assert.equal(db.guildHallTransact(1, 1, 1, cmd("buy"), lease, catalog).error, "GUILD_HALL_REQUEST_REUSED");
  assert.equal(db.guildHallTransact(1, 1, 1, cmd("acquire", { requestId: "different-request-0001" }), lease, catalog).error, "GUILD_HALL_ALREADY_OWNED");
  const save = db._guildSave;
  db._guildSave = () => { throw new Error("disk failure"); };
  const buy = cmd("buy", { requestId: "buy-furniture-0001", catalogId: "dummy", quantity: 2, expectedRevision: 1 });
  assert.throws(() => db.guildHallTransact(1, 1, 1, buy, lease, catalog), /disk failure/);
  assert.equal(db.guildById(1).coins, 500); assert.equal(db.guildById(1).points, 10);
  assert.equal(db.guildHallGet(1).revision, 1); assert.equal(db.guildLog.length, 1); assert.equal(db.guildHallOperations.length, 1);
  db._guildSave = save;
  assert(db.guildHallTransact(1, 1, 1, buy, lease, catalog).ok);
  assert.equal(db.guildById(1).coins, 460); assert.equal(db.guildById(1).points, 12);
  const exposed = db.guildHallGet(1); exposed.furniture.length = 0;
  assert.equal(db.guildHallGet(1).furniture.length, 2);
  db._save();
  const restarted = new JsonStore();
  assert.equal(restarted.guildHallGet(1).furniture.length, 2);
  assert.equal(restarted.guildById(1).coins, 460);
  assert.equal(db.guildMemberRemove(1, 1).error, "GUILD_HALL_ASSETS_LOCKED");
  assert(db.guildById(1)); assert.equal(db.guildHallGet(1).furniture.length, 2);
  db._guildMembers[0].rank = "member";
  assert.equal(db.guildHallTransact(1, 1, 1, buy, lease, catalog).error, "GUILD_HALL_FORBIDDEN");
  assert.equal(db.guildHallGet(2), null);
  console.log("OK: Guild Hall foundation: release gates, permissions, cost, points, layout/path checks, migration, replay, rollback and JSON restart.");
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}
function copy(v) { return JSON.parse(JSON.stringify(v)); }
