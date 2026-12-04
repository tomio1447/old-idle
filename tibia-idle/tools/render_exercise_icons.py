"""Sprites oficiais das exercise weapons (Tibia 15.x) -> game/assets/ui/training/.

  * exercise-* (28552-57, 44065, 50293): plano gratis "Training Exercise Weapon" (azul)
  * durable-*  (35279-84, 44066, 50294): mid 10kk "Durable Exercise Weapon" (verde)
  * lasting-*  (35285-90, 44067, 50295): TC "Lasting Exercise Weapon" (brilho vermelho)

Saida: GIF animado com as 5 fases oficiais (100ms por frame = loop de 500ms,
mesmas duracoes do appearances.dat).
"""
import sys, os
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from render_15x_sprites import Sprites15x, _CELL

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)),
                   "..", "game", "assets", "ui", "training")
IDS = {
  "exercise-sword":28552,"exercise-axe":28553,"exercise-club":28554,"exercise-bow":28555,
  "exercise-rod":28556,"exercise-wand":28557,"exercise-shield":44065,"exercise-wraps":50293,
  "durable-sword":35279,"durable-axe":35280,"durable-club":35281,"durable-bow":35282,
  "durable-rod":35283,"durable-wand":35284,"durable-shield":44066,"durable-wraps":50294,
  "lasting-sword":35285,"lasting-axe":35286,"lasting-club":35287,"lasting-bow":35288,
  "lasting-rod":35289,"lasting-wand":35290,"lasting-shield":44067,"lasting-wraps":50295,
}
DUR_MS = 100  # duracao oficial: 100ms por fase


def render_frames(s, cid):
    """Uma imagem por fase da animacao (camada 0, todas as celulas)."""
    o = s.appearances.object(cid)
    if not o or not o.groups:
        return []
    g = o.groups[0]
    w, h = g.pattern_width, g.pattern_height
    frames = []
    for phase in range(max(1, g.phases)):
        canvas = Image.new("RGBA", (w * _CELL, h * _CELL))
        for py in range(h):
            for px in range(w):
                sid = g.sprite_at(layer=0, px=px, py=py, phase=phase)
                img = s.sprite(sid)
                if img:
                    canvas.alpha_composite(
                        img, ((w - 1 - px) * _CELL, (h - 1 - py) * _CELL))
        frames.append(canvas.resize((64, 64), Image.NEAREST))
    return frames


def main():
    s = Sprites15x()
    os.makedirs(OUT, exist_ok=True)
    for slug, cid in IDS.items():
        frames = render_frames(s, cid)
        if not frames:
            print("FAIL", slug, cid); continue
        frames[0].save(os.path.join(OUT, slug + ".gif"), save_all=True,
                       append_images=frames[1:], duration=DUR_MS, loop=0,
                       disposal=2)
        print("OK", slug, len(frames), "frames")


if __name__ == "__main__":
    main()
