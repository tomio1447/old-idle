import argparse
import json
import os
import shutil
import subprocess
from pathlib import Path

from PIL import Image
from import_otbm_sprites import recorte32, extrair_patterns, quadrante_unico
from tibia_assets_860 import Dat860, Spr860, render_item_860

ROOT = Path(__file__).resolve().parents[1]
GAME = ROOT / "game"
SOURCE = Path(os.environ.get("TIBIA860", ROOT.parent / "refs" / "tibia860"))
MAPS = ["gh_carlin_small", "gh_darashia_medium", "dh_yalahar_big"]
NODE_IDS = """
const fs=require('fs'),OTBM=require(process.argv[1]),ids=new Set();
for(const file of process.argv.slice(2)){const b=fs.readFileSync(file);
const m=OTBM.read(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),{z:7});
for(const c of Object.values(m.cells)){if(c.g)ids.add(c.g);for(const id of c.items||[])ids.add(id);}}
console.log(JSON.stringify([...ids]));
"""

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--dry", action="store_true")
    args = parser.parse_args()
    sources = [GAME / "beta-maps" / "houses" / (name + ".otbm") for name in MAPS]
    ids = json.loads(subprocess.run(["node", "-e", NODE_IDS, str(GAME / "js" / "otbm.js"), *map(str, sources)], capture_output=True, text=True, check=True).stdout)
    flags_path = GAME / "js" / "tileflags.js"
    prefix, body = flags_path.read_bytes().split(b"window.TILEFLAGS = ", 1)
    flags = json.loads(body.rstrip().rstrip(b";"))
    dat, spr = Dat860(str(SOURCE / "Tibia.dat")), Spr860(str(SOURCE / "Tibia.spr"))
    positional, missing, invisible, added_flags = set(), [], [], 0
    wall_hooks = {}
    for cid in sorted(ids):
        obj = dat.item(cid)
        if obj is None:
            raise ValueError(f"Missing DAT item {cid}")
        group = obj.groups[0]
        hooks = sorted({"HookSouth", "HookEast"} & obj.flags)
        if hooks:
            wall_hooks[str(cid)] = hooks
        if {"Ground", "GroundBorder", "OnBottom"} & obj.flags and (group.px > 1 or group.py > 1):
            positional.add(cid)
        destination = GAME / "assets" / "tiles" / f"{cid}.png"
        if not destination.exists():
            image = render_item_860(dat, spr, cid)
            missing.append(cid)
            if image is None or not image.getbbox():
                invisible.append({"id": cid, "flags": sorted(obj.flags)})
                image = Image.new("RGBA", (32, 32), (0, 0, 0, 0))
            elif (image.width > 32 or image.height > 32) and {"Ground", "GroundBorder", "OnBottom"} & obj.flags:
                quad = quadrante_unico(image)
                if quad is not None:
                    image = image.crop(quad)
            if not args.dry:
                recorte32(image).save(destination)
        if str(cid) not in flags:
            walk = int("Ground" in obj.flags and "NotWalkable" not in obj.flags and bool(obj.props.get("speed")))
            block = int("NotWalkable" in obj.flags or ("Ground" in obj.flags and not walk))
            if walk or block:
                flags[str(cid)] = [walk, block] + ([group.width, group.height] if group.width > 1 or group.height > 1 else [])
                added_flags += 1
    print(json.dumps({"ids": len(ids), "missingSprites": missing, "newFlags": added_flags, "invisible": invisible, "patterns": len(positional)}, indent=2))
    if args.dry:
        return
    for source in sources:
        destination = GAME / "maps" / source.name
        if destination.exists() and destination.read_bytes() != source.read_bytes():
            raise ValueError(f"Published map differs; explicit approval required: {destination}")
        if not destination.exists():
            shutil.copyfile(source, destination)
    (GAME / "data/guild-wall-hooks.json").write_text(json.dumps(wall_hooks, indent=2) + "\n", encoding="utf-8")
    flags_path.write_bytes(prefix + b"window.TILEFLAGS = " + json.dumps(flags, separators=(",", ":")).encode("ascii") + b";\n")
    print("Patterns:", extrair_patterns(dat, spr, positional))
    known_path = GAME / "rme" / "data" / "known_tiles.js"
    known_prefix = known_path.read_bytes().split(b"window.RME_KNOWN_TILES = ", 1)[0]
    known = sorted(int(p.stem) for p in (GAME / "assets" / "tiles").glob("*.png") if p.stem.isdigit())
    known_path.write_bytes(known_prefix + b"window.RME_KNOWN_TILES = " + json.dumps(known, separators=(",", ":")).encode("ascii") + b";\n")

if __name__ == "__main__":
    main()
