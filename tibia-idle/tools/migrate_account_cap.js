/* Ajuste de CAP para o modelo DA CONTA (1000oz + 25 por level da conta).
 *
 * Reescreve data.cap de cada personagem em server/data/characters.json com
 * o valor unificado da conta (accounts.level — já compartilhado). A cap do
 * shared_inventory não é persistida (carimbada a cada leitura por
 * db.accountSharedInventory), então só os espelhos por personagem precisam
 * de ajuste. Idempotente.
 *
 * Uso: node tools/migrate_account_cap.js [--data-dir <dir>]
 */
"use strict";
const fs = require("fs");
const path = require("path");

const capFor = (lvl) => 1000 + 25 * Math.max(1, Math.floor(Number(lvl) || 1));

const argv = process.argv.slice(2);
const di = argv.indexOf("--data-dir");
const DATA = di >= 0 && argv[di + 1]
  ? path.resolve(argv[di + 1])
  : path.join(__dirname, "..", "server", "data");

const accountsPath = path.join(DATA, "accounts.json");
const charsPath = path.join(DATA, "characters.json");
const accounts = JSON.parse(fs.readFileSync(accountsPath, "utf8"));
const chars = JSON.parse(fs.readFileSync(charsPath, "utf8"));

const accLevel = new Map();
for (const a of accounts || [])
  accLevel.set(Number(a.id), Math.max(1, Math.floor(Number(a.level) || 1)));

let changed = 0, skipped = 0;
for (const c of chars || []) {
  const want = capFor(accLevel.get(Number(c.account_id)) || 1);
  if (typeof c.data === "string") {
    let d = null;
    try { d = JSON.parse(c.data); } catch (e) { skipped++; continue; }
    if (d && d.cap === want) continue;
    if (!d || typeof d !== "object") { skipped++; continue; }
    d.cap = want;
    c.data = JSON.stringify(d);
    changed++;
  } else if (c.data && typeof c.data === "object") {
    if (c.data.cap === want) continue;
    c.data.cap = want;
    changed++;
  } else skipped++;
}

fs.writeFileSync(charsPath, JSON.stringify(chars, null, 1));
console.log(`migrate_account_cap: ${changed} personagens ajustados` +
  (skipped ? ` (${skipped} sem data válido)` : "") +
  ` | caps por conta: ${[...accLevel.entries()].map(([id, l]) => `acc${id}=${capFor(l)}oz`).join(", ")}`);
