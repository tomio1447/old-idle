#!/usr/bin/env node
/* patch_gh_carlin_borders.js — insere itens de GroundBorder ausentes no
 * gh_carlin_small.otbm (Canary V4) via patch binario: localiza os TILE /
 * HOUSETILE alvo e injeta nos ITEM filhos antes dos existentes (bordas
 * desenham por baixo da decoracao, convencao do proprio mapa), preservando
 * todos os demais bytes/atributos/houseIds do arquivo.
 *
 * Uso: node tools/patch_gh_carlin_borders.js [--dry]
 */
"use strict";
const fs = require("fs");
const path = require("path");

const MAP = path.join(__dirname, "..", "game", "maps", "gh_carlin_small.otbm");
const DRY = process.argv.includes("--dry");

// minX/minY do mapa publicado (sourceBounds): local -> abs = local + offset
const OFF_X = 1009, OFF_Y = 1017;

// Cada patch: celula local -> ids a inserir como primeiros itens.
// Bordas na convencao do mapa: 315 = franja de grama na borda leste da terra
// (mesma peca de (11,2)/(10,5)); (2,11) recebe 304+9521 igualando os vizinhos
// (3,11)/(4,11) na base sul da torre.
const PATCHES = [
  // borda leste do campo de terra (x9, y6-10) — corta contra a grama x10+
  [9, 6, [315]], [9, 7, [315]], [9, 8, [315]], [9, 9, [315]], [9, 10, [315]],
  // degrau norte do campo (x10, y3-4)
  [10, 3, [315]], [10, 4, [315]],
  // borda leste do jardim (x15, y21-25) contra grama x16
  [15, 21, [315]], [15, 22, [315]], [15, 23, [315]], [15, 24, [315]], [15, 25, [315]],
  // base sul da torre: terra ao sul da pedra, iguala (3,11)/(4,11)
  [2, 11, [304, 9521]],
];

const NS = 0xFE, NE = 0xFF, ESC = 0xFD;

function main() {
  const orig = fs.readFileSync(MAP);
  const d = orig;
  let i = 4; // u32 versao
  const take = () => d[i++];
  const u8 = () => { let v = d[i++]; if (v === ESC) v = d[i++]; return v; };
  const u16 = () => u8() | (u8() << 8);
  const u32 = () => (u8() | (u8() << 8) | (u8() << 16) | (u8() << 24)) >>> 0;
  const skipAttr = (id) => {
    if ([1, 2, 6, 7, 11, 13].includes(id)) { const l = u16(); for (let n = 0; n < l; n++) u8(); }
    else if ([3, 12, 16, 22].includes(id)) u32();
    else if ([23, 24].includes(id)) { const l = u16(); for (let n = 0; n < l; n++) u8(); }
    else if ([4, 5, 9, 10].includes(id)) u16();
    else if (id === 8) { u16(); u16(); u8(); }
    else if ([14, 15].includes(id)) u8();
    else throw new Error("attr Canary desconhecido " + id + " @" + i);
  };

  // wanted["absX,absY"] = {ids, at: insertOffset}
  const wanted = new Map();
  for (const [lx, ly, ids] of PATCHES)
    wanted.set((lx + OFF_X) + "," + (ly + OFF_Y), { ids, at: -1, lx, ly });

  function node(ctx) {
    const type = u8();
    let child = ctx;
    if (type === 0) { u32(); u16(); u16(); u32(); u32(); }
    else if (type === 4) { child = { x: u16(), y: u16(), z: u8() }; }
    else if (type === 5 || type === 14) {
      const x = u8(), y = u8();
      let house = 0;
      if (type === 14) house = u32();
      if (ctx) child = { x: ctx.x + x, y: ctx.y + y, z: ctx.z, house };
    } else if (type === 6) { u16(); }
    while (true) {
      const n = d[i];
      if (n === undefined) throw new Error("fim prematuro @" + i);
      // tile alvo: o primeiro item novo entra ANTES do primeiro filho
      // existente (fica por baixo da decoracao) ou antes do 0xFF de fim.
      const isTile = child && child.house !== undefined;
      if (isTile) {
        const w = wanted.get(child.x + "," + child.y);
        if (w && w.at === -1 && (n === NS || n === NE)) w.at = i;
      }
      if (n === NE) { i++; return; }
      if (n === NS) { i++; node(child); continue; }
      i++;
      if (type === 0 || type === 4) throw new Error("attr no no " + type);
      skipAttr(n);
    }
  }
  if (take() !== NS) throw new Error("sem no raiz");
  node(null);

  const missing = [...wanted.entries()].filter(([, w]) => w.at === -1);
  if (missing.length) {
    for (const [k] of missing) console.error("celula nao encontrada no OTBM:", k);
    process.exit(1);
  }

  // Monta o novo buffer inserindo "0xFE 06 <id u16> 0xFF" em cada ponto.
  const ins = [...wanted.values()]
    .map((w) => ({ at: w.at, ids: w.ids, lx: w.lx, ly: w.ly }))
    .sort((a, b) => a.at - b.at);
  const chunks = [];
  let prev = 0;
  const escU8 = (arr, b) => {
    b &= 0xFF;
    if (b === NS || b === NE || b === ESC) arr.push(ESC);
    arr.push(b);
  };
  for (const p of ins) {
    chunks.push(d.subarray(prev, p.at));
    const bytes = [];
    for (const id of p.ids) { bytes.push(NS, 6); escU8(bytes, id & 0xFF); escU8(bytes, (id >> 8) & 0xFF); bytes.push(NE); }
    chunks.push(Buffer.from(bytes));
    console.log("+local(" + p.lx + "," + p.ly + ") abs(" + (p.lx + OFF_X) + "," + (p.ly + OFF_Y) + ") <- items", p.ids.join(","), "@" + p.at);
    prev = p.at;
  }
  chunks.push(d.subarray(prev));
  const out = Buffer.concat(chunks);
  console.log("tamanho:", orig.length, "->", out.length, "(+" + (out.length - orig.length) + " bytes)");
  if (!DRY) {
    fs.writeFileSync(MAP, out);
    console.log("gravado", MAP);
  } else console.log("--dry: nada gravado");
}

main();
