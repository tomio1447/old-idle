"""
import_otbm_sprites.py — varre um (ou mais) mapa .otbm salvo pelo editor
(game/rme/) e extrai para o jogo os sprites que ainda nao existem em
game/assets/tiles/<id>.png.

Sem isso a hunt instanciada da otbm (otbmhunt.js) desenharia buracos nos
tiles importados de ids novos. O recorte segue a convencao de
extract_tiles.py (PNG 32x32 ancordado no canto superior esquerdo).

Tambem regenera game/rme/data/known_tiles.js (a "verificar sprites" do
editor compara contra a lista nova) e completa js/tiledata.js com os nomes
oficiais do items.xml do Canary quando faltam.

Uso:
    TIBIA860=/home/user/work/15x860_repo/extracted \
        python3 import_otbm_sprites.py game/maps/amazoncamp_venore.otbm [...]
"""
import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from PIL import Image  # noqa: E402
from tibia_assets_860 import Dat860, Spr860, render_item_860  # noqa: E402

SRC = os.environ.get("TIBIA860", "/home/user/work/15x860_repo/extracted")
HERE = os.path.dirname(os.path.abspath(__file__))
GAME = os.path.normpath(os.path.join(HERE, "..", "game"))
TILES_DIR = os.path.join(GAME, "assets", "tiles")
CANARY_XML = os.path.join(HERE, "data", "canary-items.xml")
PATTERN_DATA = os.path.join(GAME, "js", "tilepatterndata.js")

NODE_START = 0xFE
NODE_END = 0xFF
ESCAPE = 0xFD


class Rdr:
    def __init__(self, data):
        self.d = data
        self.i = 0

    def peek(self):
        return self.d[self.i] if self.i < len(self.d) else None

    def take(self):
        b = self.d[self.i]
        self.i += 1
        return b

    def u8(self):
        b = self.take()
        if b == ESCAPE:
            b = self.take()
        return b

    def u16(self):
        return self.u8() | (self.u8() << 8)

    def u32(self):
        return (self.u8() | (self.u8() << 8) | (self.u8() << 16) |
                (self.u8() << 24))

    def skip_str(self):
        n = self.u16()
        for _ in range(n):
            self.u8()

    def attr(self, aid, ctx):
        if aid in (1, 2, 6, 7, 11, 13):
            self.skip_str()
        elif aid in (3, 12, 16, 22, 23):
            self.u32()
        elif aid in (4, 5, 9):
            v = self.u16()
            if aid == 9 and ctx.get("cell") is not None and \
                    not ctx["cell"][0]:
                ctx["cell"][0] = v
                ctx["ids"].add(v)
        elif aid == 8:
            self.u16(); self.u16(); self.u8()
        elif aid in (14, 15):
            self.u8()
        else:
            raise ValueError("atributo OTBM desconhecido %d" % aid)


def ids_do_canary_otbm(data, path):
    """IDs do OTBM moderno do Canary Map Editor (header u32 zero).

    Node ids modernos: 0 header, 2 map data, 4 tile area, 5 tile e 6 item.
    Coleta todos os andares publicados: hunts usam normalmente z=2, enquanto
    mapas de cidade/templo podem usar z=7.
    """
    r = Rdr(data)
    r.i = 4
    ids = set()

    def attr(aid, ctx):
        # Espelha o skipAttr do readCanaryV4 (game/js/otbm.js):
        # str c/ u16 len {1,2,6,7,11,13,23,24}; u32 {3,12,16,22};
        # u16 {4,5,9,10}; teleport {8}; u8 {14,15}.
        if aid in (1, 2, 6, 7, 11, 13, 23, 24):
            r.skip_str()
        elif aid in (3, 12, 16, 22):
            r.u32()
        elif aid == 9:
            ground = r.u16()
            if ctx.get("z") is not None:
                ids.add(ground)
        elif aid in (4, 5, 10):
            r.u16()
        elif aid == 8:
            r.u16(); r.u16(); r.u8()
        elif aid in (14, 15):
            r.u8()
        else:
            raise ValueError("atributo Canary OTBM desconhecido %d" % aid)

    def parse(ctx, depth=0):
        if depth > 64:
            raise ValueError(path + ": OTBM Canary muito profundo")
        typ = r.u8()
        child = dict(ctx or {})
        if typ == 0:
            r.u32(); r.u16(); r.u16(); r.u32(); r.u32()
        elif typ == 4:
            child = {"x": r.u16(), "y": r.u16(), "z": r.u8()}
        elif typ == 5:
            r.u8(); r.u8()
        elif typ == 14:  # HOUSETILE: x/y u8 + houseId u32
            r.u8(); r.u8(); r.u32()
        elif typ == 6:
            item = r.u16()
            if child.get("z") is not None:
                ids.add(item)

        while True:
            nxt = r.peek()
            if nxt is None:
                raise ValueError(path + ": fim prematuro do OTBM Canary")
            if nxt == NODE_END:
                r.take()
                return
            if nxt == NODE_START:
                r.take()
                parse(child, depth + 1)
                continue
            r.take()
            if typ in (0, 4):
                raise ValueError(path + ": dados inesperados no node %d" % typ)
            attr(nxt, child)

    if r.peek() != NODE_START:
        raise ValueError(path + ": sem node raiz Canary")
    r.take()
    parse({})
    return ids


def ids_do_otbm(path):
    """Devolve todos os item ids usados no andar z=7 do arquivo."""
    data = open(path, "rb").read()
    if data[:4] == b"\0\0\0\0":
        return ids_do_canary_otbm(data, path)
    if data[:4] != b"OTBM":
        raise ValueError(path + ": magic OTBM ausente")
    r = Rdr(data)
    r.i = 4
    r.u32()  # versao
    ctx = {"ids": set(), "cell": [0]}
    ids = set()

    def parse(area_z):
        typ = r.u8()
        base = (0, 0, 7)
        if typ == 1:
            base = (r.u16(), r.u16(), r.u8())
        elif typ in (2, 14):
            r.u8(); r.u8()
        elif typ == 3:
            item = r.u16()
            if area_z[2] == 7:
                ids.add(item)
        my_z = base if typ == 1 else area_z
        cell_state = {"ids": ids, "cell": [0]}
        while True:
            nxt = r.peek()
            if nxt is None:
                return
            if nxt == NODE_END:
                r.take()
                return
            if nxt == NODE_START:
                r.take()
                if typ == 3:
                    parse(area_z)   # item aninhado (container): pega id tambem
                else:
                    parse(my_z)
                continue
            r.take()
            r.attr(nxt, cell_state if typ in (2, 14) and area_z[2] == 7
                   else {"ids": set(), "cell": [None]})

    if r.peek() != NODE_START:
        raise ValueError(path + ": sem no raiz")
    r.take()
    parse((0, 0, 7))
    return ids


def recorte32(img):
    """Recorta a sprite para 32x32 ancorado no canto superior esquerdo.
    Itens maiores que 32x32 (2x2, 2x1 etc.) são salvos no tamanho original
    para preservar a arte completa — o TileSprites.draw() do jogo já faz o
    ancoramento correto no canvas."""
    if img.size == (32, 32):
        return img
    # Se a sprite é maior que 32x32 (item 2x2, 2x1, etc.), preserva
    if img.size[0] > 32 or img.size[1] > 32:
        return img
    base = Image.new("RGBA", (32, 32), (0, 0, 0, 0))
    base.alpha_composite(img, (0, 0))
    return base


def quadrante_unico(img):
    """Se todo o conteúdo visível couber num único quadrante 32x32 do grupo,
    devolve a caixa (x0, y0, x1, y1) desse quadrante; senão devolve None.

    Grounds/borders "fake multi-SQM" (ex.: mountain 2x2 com 3 sprites
    vazios, como 16866) só têm pixels num quadrante. Desenhados com a
    âncora inferior-direita do client, a textura cai um SQM para
    cima/esquerda e a célula dona fica vazia — o "espaço" nas paredes.
    Recortar o quadrante transforma o item no 1x1 que ele realmente é."""
    b = img.getbbox()
    if not b:
        return (0, 0, 32, 32)
    qx, qy = b[0] // 32 * 32, b[1] // 32 * 32
    if b[2] <= qx + 32 and b[3] <= qy + 32:
        return (qx, qy, qx + 32, qy + 32)
    return None


def carregar_patterns():
    if not os.path.exists(PATTERN_DATA):
        return {}
    src = open(PATTERN_DATA, encoding="utf-8").read()
    try:
        return json.loads(src[src.index("{"):src.rindex("}") + 1])
    except (ValueError, json.JSONDecodeError):
        return {}


def extrair_patterns(dat, spr, usados):
    """Exporta patterns X/Y do DAT para impedir repetição quadriculada.

    O mesmo client id pode ter 2×2 ou 4×4 variações escolhidas pela posição
    da célula. Guardar somente xp=0/yp=0 repete uma textura idêntica em todo
    SQM e deixa as emendas visíveis. O strip gerado contém
    frame -> pattern-y -> pattern-x; o runtime seleciona pela coordenada.
    """
    patterns = carregar_patterns()
    gerados = 0
    for cid in sorted(usados):
        obj = dat.item(cid)
        if obj is None or not obj.groups:
            continue
        group = obj.groups[0]
        # Patterns posicionais pertencem a grounds/borders/paredes OnBottom.
        # Em fluid containers e itens carregáveis, px/py representa subtipo
        # (cor do líquido etc.), não a coordenada do mapa.
        # Grounds animados px=py=1 (água, lava: anim>1) também viram
        # pattern — o runtime usa as durações reais do DAT em vez do
        # timing fake da strip _anim.
        positional = bool({"Ground", "GroundBorder", "OnBottom"} & obj.flags)
        if not positional or (group.px <= 1 and group.py <= 1 and group.anim <= 1):
            patterns.pop(str(cid), None)
            stale = os.path.join(TILES_DIR, "%d_pattern.png" % cid)
            if os.path.exists(stale):
                os.remove(stale)
            continue
        frames = max(1, group.anim)
        aw, ah = group.width * 32, group.height * 32
        total = frames * group.py * group.px
        fases = []
        visible = False
        for frame in range(frames):
            for yp in range(group.py):
                for xp in range(group.px):
                    image = render_item_860(dat, spr, cid, frame=frame, xp=xp, yp=yp)
                    fases.append(image)
                    visible = visible or bool(image and image.getbbox())
        if not visible:
            continue
        # Squeeze: se TODAS as fases couberem num único quadrante 32x32,
        # o grupo é um "fake multi-SQM" — recorta para 1x1 real.
        quads = None
        if aw > 32 or ah > 32:
            quads = [(quadrante_unico(f) if f is not None else (0, 0, 32, 32))
                     for f in fases]
            if all(q is not None for q in quads):
                aw = ah = 32
            else:
                quads = None
        strip = Image.new("RGBA", (aw * total, ah), (0, 0, 0, 0))
        for index, image in enumerate(fases):
            if image is None:
                continue
            if quads:
                image = image.crop(quads[index])
            strip.alpha_composite(image, (index * aw, 0))
        strip.save(os.path.join(TILES_DIR, "%d_pattern.png" % cid), optimize=True)
        ds = list(group.durations[:frames]) if group.durations else [120] * frames
        if len(ds) < frames:
            ds.extend([120] * (frames - len(ds)))
        patterns[str(cid)] = {
            "px": group.px, "py": group.py, "af": frames,
            "aw": aw, "ah": ah, "durations": ds,
            "duration": sum(ds),
        }
        gerados += 1

    with open(PATTERN_DATA, "w", encoding="utf-8") as fh:
        fh.write("/* Gerado por tools/import_otbm_sprites.py.\n"
                 " * Patterns X/Y reais do DAT por coordenada do mapa. */\n")
        fh.write("window.TILE_PATTERNS = " + json.dumps(
            patterns, separators=(",", ":")) + ";\n")
    return gerados


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    if not args:
        print(__doc__)
        return 1
    usados = set()
    for path in args:
        try:
            ids = ids_do_otbm(path)
        except Exception as e:
            print("erro lendo %s: %s" % (path, e))
            continue
        print("%s: %d ids usados" % (os.path.basename(path), len(ids)))
        usados |= ids

    existentes = {int(n[:-4]) for n in os.listdir(TILES_DIR)
                  if n[:-4].isdigit() and n.endswith(".png")}
    falta = sorted(usados - existentes)
    print("faltam sprites: %d -> %s" %
          (len(falta), falta if len(falta) <= 40 else "..."))
    dat_path = os.path.join(SRC, "Tibia.dat")
    spr_path = os.path.join(SRC, "Tibia.spr")
    dat = spr = None
    if os.path.exists(dat_path) and os.path.exists(spr_path):
        dat = Dat860(dat_path)
        spr = Spr860(spr_path)

    # Fallback: outro client (ex: RME 760) com ids que nao existem no client
    # principal. Usado para tiles modernos do Canary Map Editor que nao tem
    # sprite no 8.60/15.x with-8.60-main.
    fallback_dat = fallback_spr = None
    fallback_src = os.environ.get("TIBIAFALLBACK")
    if fallback_src and os.path.exists(os.path.join(fallback_src, "Tibia.dat")):
        fallback_dat = Dat860(
            os.path.join(fallback_src, "Tibia.dat"),
            extended=False, frame_durations=False, frame_groups=False)
        fallback_spr = Spr860(
            os.path.join(fallback_src, "Tibia.spr"), extended=False)

    criar = []
    if falta:
        if dat is None or spr is None:
            raise RuntimeError("Tibia.dat/Tibia.spr ausentes em " + SRC)
        for cid in falta:
            img = render_item_860(dat, spr, cid)
            fonte = dat
            if img is None or not img.getbbox():
                if fallback_dat and fallback_spr:
                    img = render_item_860(fallback_dat, fallback_spr, cid)
                    fonte = fallback_dat
            if img is None or not img.getbbox():
                print("  %d: sem sprite no client (N/A), pulando" % cid)
                continue
            # Ground/border "fake multi-SQM" (conteúdo num só quadrante
            # 32x32): recorta para 1x1 — ancorar em 2x2 jogava a textura
            # um SQM para cima/esquerda e abria buracos nas paredes.
            obj = fonte.item(cid) if fonte else None
            if (img.size[0] > 32 or img.size[1] > 32) and obj and bool(
                    {"Ground", "GroundBorder", "OnBottom"} & obj.flags):
                quad = quadrante_unico(img)
                if quad is not None:
                    img = img.crop(quad)
            recorte32(img).save(os.path.join(TILES_DIR, "%d.png" % cid))
            criar.append(cid)
        print("extraidos %d sprites para %s" % (len(criar), TILES_DIR))

    if dat is not None and spr is not None:
        print("patterns X/Y extraídos:", extrair_patterns(dat, spr, usados))
    else:
        print("patterns X/Y ignorados: fonte DAT/SPR indisponível")

    # tiledata.js: completa nomes oficiais para os ids novos
    tiledata = os.path.join(GAME, "js", "tiledata.js")
    corpo = open(tiledata, encoding="utf-8").read()
    NOMES = {}
    if os.path.exists(CANARY_XML):
        _x = open(CANARY_XML, encoding="iso-8859-1").read()
        for _m in re.finditer(r'<item id="(\d+)"[^>]*name="([^"]+)"', _x):
            NOMES.setdefault(int(_m.group(1)), _m.group(2).strip())
    add = []
    for cid in criar:
        if ('"%d"' % cid) in corpo:
            continue
        nome = NOMES.get(cid, "item %d" % cid).replace('"', '\\"')
        add.append('  "%d": {"n": "%s"},' % (cid, nome))
    if add:
        corpo = corpo.rstrip()
        assert corpo.endswith("};")
        corpo = corpo[:-2] + "\n" + "\n".join(add) + "\n};\n"
        open(tiledata, "w", encoding="utf-8").write(corpo)
        print("js/tiledata.js: +%d nomes" % len(add))

    # known_tiles.js atualizado
    known = sorted(existentes | set(criar))
    kt = "/* known_tiles.js — GERADO (build_rme_catalog.py /\n"
    kt += " * import_otbm_sprites.py): ids presentes em game/assets/tiles. */\n"
    kt += "window.RME_KNOWN_TILES = " + json.dumps(
        known, separators=(",", ":")) + ";\n"
    with open(os.path.join(GAME, "rme", "data", "known_tiles.js"), "w") as f:
        f.write(kt)
    print("rme/data/known_tiles.js: %d ids" % len(known))
    return 0


if __name__ == "__main__":
    sys.exit(main())
