"""Render promocional da Guild Hall para Instagram (1080x1080).

Composicao feita com assets reais do jogo:

  * mapa OTBM da hall lido pelo parser oficial (game/js/otbm.js via node)
    e renderizado tile a tile com render_item_860 (Tibia.dat 8.60);
  * mobilia de game/assets/furniture/*.png posicionada sobre o chao;
  * personagens com render_outfit_860 (looktypes das vocacoes);
  * overlay com titulo e URL.

Uso:
    python tools/render_guildhall_promo.py --bare   # so o mapa, sem deco
    python tools/render_guildhall_promo.py          # arte final
"""
import json
import os
import subprocess
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from PIL import Image, ImageDraw, ImageFont  # noqa: E402
from tibia_assets_860 import Dat860, Spr860, render_item_860, render_outfit_860  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
GAME = os.path.normpath(os.path.join(HERE, "..", "game"))
DAT_DIR = os.path.normpath(os.path.join(HERE, "..", "..", "refs", "tibia860"))
MAP_PATH = os.path.join(GAME, "maps", "gh_carlin_small.otbm")
FURN_DIR = os.path.join(GAME, "assets", "furniture")
CELLS_JSON = os.path.join(HERE, "_gh_cells.json")
OUT_BARE = os.path.join(HERE, "promo_guildhall_bare.png")
OUT_FINAL = os.path.join(HERE, "promo_guildhall.png")

TILE = 32

DUMP_JS = (
    "const fs=require('fs');const OTBM=require(%s);"
    "const b=fs.readFileSync(%s);"
    "const m=OTBM.read(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength));"
    "fs.writeFileSync(%s,JSON.stringify(m.cells));"
)


def load_cells():
    js = DUMP_JS % tuple(json.dumps(p) for p in
                         (os.path.join(GAME, "js", "otbm.js"), MAP_PATH, CELLS_JSON))
    subprocess.run(["node", "-e", js], check=True)
    raw = json.load(open(CELLS_JSON))
    tiles = {}
    for key, cell in raw.items():
        x, y = (int(v) for v in key.split(","))
        stack = ([cell["g"]] if cell.get("g") else []) + list(cell.get("items") or [])
        if stack:
            tiles[(x, y)] = stack
    return tiles


_sprite_cache = {}


def item_img(dat, spr, item_id):
    if item_id not in _sprite_cache:
        _sprite_cache[item_id] = render_item_860(dat, spr, item_id)
    return _sprite_cache[item_id]


def paste_tile(canvas, img, x, y):
    """Ancora a sprite no canto inferior direito do tile (convencao Tibia)."""
    if img is None:
        return
    canvas.paste(img, (x * TILE + TILE - img.width, y * TILE + TILE - img.height), img)


def render_map(dat, spr, tiles):
    xs = [p[0] for p in tiles] or [0]
    ys = [p[1] for p in tiles] or [0]
    w, h = (max(xs) + 1) * TILE, (max(ys) + 1) * TILE
    canvas = Image.new("RGBA", (w, h), (0, 0, 0, 255))
    for (x, y) in sorted(tiles, key=lambda p: (p[1], p[0])):
        for iid in tiles[(x, y)]:
            paste_tile(canvas, item_img(dat, spr, iid), x, y)
    return canvas


def furn(slug, rot=0, unfolded=False, anim=False):
    if anim:
        # primeiro frame do sheet de animacao
        path = os.path.join(FURN_DIR, "%s-%s-a.png" % (slug, rot))
        if os.path.exists(path):
            sheet = Image.open(path).convert("RGBA")
            h = sheet.height
            return sheet.crop((0, 0, h, h)) if sheet.width > h else sheet
    name = "%s-%s.png" % (slug, "u" if unfolded else rot)
    path = os.path.join(FURN_DIR, name)
    if not os.path.exists(path):
        path = os.path.join(FURN_DIR, "%s-0.png" % slug)
    return Image.open(path).convert("RGBA") if os.path.exists(path) else None


def draw_furn(canvas, img, x, y):
    if img is None:
        return
    canvas.paste(img, (x * TILE + TILE - img.width, y * TILE + TILE - img.height), img)


def draw_char(dat, spr, canvas, looktype, x, y, colors=(78, 68, 58, 76), addon=0, direction=2):
    img = render_outfit_860(dat, spr, looktype, direction=direction, frame=0, addon=addon, colors=colors)
    if img is None:
        return
    # personagem ocupa 1 SQM: ancora centralizado na base do tile
    canvas.paste(img, (x * TILE + (TILE - img.width) // 2, y * TILE + TILE - img.height), img)


# decoracao: (slug, x, y, kwargs) — coordenadas locais do mapa
# sala interna: parquet x10-17, y11-18; parede norte em y10
DECOR = [
    # carpetes abertos no centro (funcao "Abrir aqui")
    ("azure-carpet", 13, 14, {"unfolded": True}),
    ("azure-carpet", 14, 14, {"unfolded": True}),
    ("azure-carpet", 13, 15, {"unfolded": True}),
    ("azure-carpet", 14, 15, {"unfolded": True}),
    # cama + mesa + cadeiras
    ("grandiose-bed", 12, 12, {}),
    ("grandiose-table", 14, 15, {}),
    ("grandiose-chair", 12, 15, {"rot": 90}),
    ("grandiose-chair", 16, 15, {"rot": 270}),
    # moveis encostados nas paredes (sprites 64x64 cobrem o tile ancora + acima/esq)
    ("grandiose-cupboard", 11, 11, {}),
    ("festive-fireplace", 11, 14, {}),
    ("demon-statue", 17, 12, {}),
    # deco de parede (parede norte / leste)
    ("golden-dragon-tapestry", 13, 10, {}),
    ("grandiose-painting", 16, 10, {}),
    ("grandiose-lamp", 18, 13, {}),
    # canto do treino: dummy + lampada
    ("demon-exercise-dummy", 17, 15, {}),
    ("crystal-lamp", 17, 18, {}),
    # plantas e pet animado sobre o carpete
    ("dragon-plant", 11, 17, {}),
    ("baby-dragon", 15, 17, {"anim": True}),
]

# personagens: (looktype, x, y, kwargs) — knight=131, hunter=129, mage=130, druid=144
CHARS = [
    (131, 12, 16, {"colors": (38, 46, 38, 46), "direction": 2}),
    (144, 16, 16, {"colors": (69, 69, 81, 77), "direction": 3}),
    (129, 13, 18, {"colors": (77, 77, 77, 79), "direction": 1}),
    (130, 15, 18, {"colors": (95, 95, 105, 114), "direction": 1}),
]


# recorte em pixels: 360x360 centrado na casa -> 3x NEAREST = 1080 exato
CROP_PX = (280, 290, 640, 650)


def compose(canvas):
    """1080x1080: recorte da casa em 2x NEAREST + gradientes + texto."""
    out_w, out_h = 1080, 1080
    canvas = canvas.crop(CROP_PX)
    scale = out_w / canvas.width
    scene = canvas.resize((round(canvas.width * scale), round(canvas.height * scale)),
                          Image.NEAREST)
    frame = Image.new("RGBA", (out_w, out_h), (0, 0, 0, 255))
    x_off = (out_w - scene.width) // 2
    y_off = (out_h - scene.height) // 2
    frame.paste(scene, (x_off, y_off), scene)

    grad = Image.new("L", (1, out_h))
    for y in range(out_h):
        top = max(0, 1 - y / 240)
        bot = max(0, 1 - (out_h - 1 - y) / 200)
        grad.putpixel((0, y), round(225 * max(top, bot)))
    frame.paste(Image.new("RGBA", (out_w, out_h), (8, 10, 18, 255)), (0, 0), grad.resize((out_w, out_h)))

    d = ImageDraw.Draw(frame)
    font_dir = "C:/Windows/Fonts"

    def font(name, size):
        try:
            return ImageFont.truetype(os.path.join(font_dir, name), size)
        except OSError:
            return ImageFont.truetype(os.path.join(font_dir, "arialbd.ttf"), size)

    def text(y, s, f, fill, stroke=3):
        box = d.textbbox((0, 0), s, font=f, stroke_width=stroke)
        d.text(((out_w - (box[2] - box[0])) / 2, y), s, font=f, fill=fill,
               stroke_width=stroke, stroke_fill=(8, 10, 18, 255))

    text(52, "GUILD HALLS", font("palab.ttf", 92), (242, 201, 76, 255))
    text(170, "Decore • Treine • Evolua com a sua guild", font("bahnschrift.ttf", 34), (235, 235, 240, 255), 2)
    text(982, "global-idle.com", font("bahnschrift.ttf", 44), (255, 255, 255, 255))
    return frame.convert("RGB")


def main():
    bare = "--bare" in sys.argv
    dat = Dat860(os.path.join(DAT_DIR, "Tibia.dat"))
    spr = Spr860(os.path.join(DAT_DIR, "Tibia.spr"))
    tiles = load_cells()
    print("tiles:", len(tiles))
    canvas = render_map(dat, spr, tiles)
    if bare:
        canvas.save(OUT_BARE)
        print("salvo:", OUT_BARE, canvas.size)
        return
    # painter's algorithm: mescla deco e chars ordenados por y (e x)
    jobs = [(y, x, lambda c, s=slug, k=kw, x0=x, y0=y: draw_furn(c, furn(s, **k), x0, y0))
            for slug, x, y, kw in DECOR]
    jobs += [(y, x, lambda c, lt=lt0, k=kw0, x0=x, y0=y: draw_char(dat, spr, c, lt, x0, y0, **k))
             for lt0, x, y, kw0 in CHARS]
    for y, x, fn in sorted(jobs, key=lambda j: (j[0], j[1])):
        fn(canvas)
    out = compose(canvas)
    out.save(OUT_FINAL)
    print("salvo:", OUT_FINAL, out.size)


if __name__ == "__main__":
    main()
