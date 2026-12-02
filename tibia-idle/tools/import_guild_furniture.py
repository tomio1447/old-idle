import argparse
import hashlib
import json
import os
import re
import xml.etree.ElementTree as ET
from pathlib import Path

from tibia_assets_860 import Dat860, Spr860, render_item_860

ROOT = Path(__file__).resolve().parents[1]
GAME = ROOT / "game"

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--source", default="C:/crystalserver")
    parser.add_argument("--dry", action="store_true")
    args = parser.parse_args()
    source = Path(args.source)
    store_path = source / "data/modules/scripts/gamestore/gamestore.lua"
    store_bytes = store_path.read_bytes()
    store = store_bytes.decode("utf-8")
    section = store[store.index("-- House ~ Decorations"):store.index("-- House ~ Hirelings")]
    xml = ET.parse(source / "data/items/items.xml").getroot()
    items = {}
    for node in xml.findall("item"):
        lo = int(node.get("id") or node.get("fromid") or 0)
        hi = int(node.get("id") or node.get("toid") or lo)
        for item_id in range(lo, hi + 1):
            items[item_id] = node
    dat_dir = Path(os.environ.get("TIBIA860", ROOT.parent / "refs/tibia860"))
    dat, spr = Dat860(str(dat_dir / "Tibia.dat")), Spr860(str(dat_dir / "Tibia.spr"))
    destination = GAME / "assets/furniture"
    if not args.dry:
        destination.mkdir(exist_ok=True)
    records, unavailable, seen = [], [], set()
    pattern = r'name = "([^"\n]+)",\s*price = (\d+),\s*itemtype = (\d+|\{[^}]+\}),\s*count = (\d+),.*?type = GameStore\.OfferTypes\.(OFFER_TYPE_HOUSE|OFFER_TYPE_ITEM_BED),'
    for match in re.finditer(pattern, section, re.S):
        name, price, raw_ids, count, offer_type = match.groups()
        component_ids = [int(v) for v in re.findall(r"\d+", raw_ids)]
        sid, price, count = component_ids[0], int(price), int(count)
        if count != 1 or price < 1:
            raise ValueError(f"Offer requires explicit pack pricing: {name}, count={count}, price={price}")
        slug = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")
        if slug in seen:
            raise ValueError(f"Duplicate furniture id: {slug}")
        seen.add(slug)
        categories = re.findall(r'\n\t\tname = "(Decorations|Furniture|Beds|Upgrades)"', section[:match.start()])
        category = categories[-1] if categories else "Decorations"
        node = items.get(sid)
        if node is None:
            raise ValueError(f"Store item not registered: {sid} {name}")
        attrs = {a.get("key"): a.get("value") for a in node.findall("attribute")}
        rotations, sprites = [], {}
        current, rotation = sid, 0
        reason = None
        while current not in sprites.values() and rotation < 360:
            obj = dat.item(current)
            if obj is None:
                reason = "missing-client-sprite"
                break
            image = render_item_860(dat, spr, current)
            if image is None or not image.getbbox():
                reason = "empty-client-sprite"
                break
            rotations.append(rotation)
            sprites[str(rotation)] = current
            if not args.dry:
                image.save(destination / f"{slug}-{rotation}.png")
            current_node = items.get(current)
            target = current_node.find("attribute[@key='rotateto']") if current_node is not None else None
            if target is None:
                break
            current = int(target.get("value"))
            rotation += 90
        obj = dat.item(sid)
        placement = "wall" if obj and "Hangable" in obj.flags else "floor"
        if len(component_ids) > 1:
            reason = reason or "composite-placement-pending"
        if reason:
            unavailable.append({"id": slug, "reason": reason})
        kind = "dummy" if attrs.get("type") == "dummy" else "decoration"
        records.append({"id": slug, "name": name, "price": 300 if kind == "dummy" else 100,
            "count": count, "sourceItemId": sid, "componentIds": component_ids,
            "category": category, "published": reason is None, "unavailableReason": reason,
            "kind": kind, "placement": placement,
            "width": 1, "height": 1, "blocking": bool(obj and "NotWalkable" in obj.flags),
            "rotations": rotations, "spriteIds": sprites,
            "sprite": f"assets/furniture/{slug}-0.png"})
    if not records:
        raise ValueError("No house offers parsed")
    result = {"version": 2, "source": "crystalserver/data/modules/scripts/gamestore/gamestore.lua",
        "pricing": "custom: decoration=100 TC; dummy=300 TC",
        "sourceSha256": hashlib.sha256(store_bytes).hexdigest(), "items": records}
    print(json.dumps({"offers": len(records), "categories": sorted(set(r["category"] for r in records)),
        "dummyOffers": [{"name": r["name"], "price": r["price"], "cid": r["sourceItemId"]} for r in records if r["kind"] == "dummy"],
        "unavailable": unavailable}, indent=2))
    if not args.dry:
        (GAME / "data/guild-furniture.json").write_text(json.dumps(result, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

if __name__ == "__main__":
    main()
