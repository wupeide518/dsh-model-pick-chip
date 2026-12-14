"""Extract a compact vector scene from a GDSII / OASIS file for the DXF preview plugin.

Usage:  python gds_scene.py <file.gds|file.oas> [--max-entities N] [--cell NAME]

Geometry is converted to micrometres on the way in (gdstk handles the file
unit), so the JSON contract matches scene.py exactly:

  { "ok": true, "path", "size", "units", "version", "bbox":[x0,y0,x1,y1],
    "counts": {entities, layers, curves, unsupported, truncated},
    "layers": [{name, color, count}],
    "items": [ [layerIndex, "L", closed, [[x,y], ...]] ] }

Cells are read from the top level (or every cell when the hierarchy has no
obvious top) and references are flattened. Paths are included as their
polygonal outline, so wires keep their real width.

A library can hold many top cells side by side (a test-chip dump, a mask
plate, a converted CAD file).  Flattening all of them at once produces a huge
empty bounding box with the real layout as a speck, so the default view is the
single top cell with the most geometry (ties broken by bounding-box area).
`--cell NAME` picks a specific cell; `topCells` in the JSON lists the
candidates so a viewer can offer a switch.

Errors print { "ok": false, "error": {code, message} } and exit non-zero.
"""

import json
import os
import sys

try:
    import gdstk
except Exception as exc:  # pragma: no cover - dependency probe
    print(json.dumps({"ok": False, "error": {"code": "missing-gdstk", "message": str(exc)}}))
    sys.exit(3)

UM = 1e-6

# Layer colours follow the first-seen order; the palette is tuned for dark
# backgrounds like the DXF plugin's canvas.
PALETTE = [
    "#ffffff", "#ff6b6b", "#4fc3f7", "#ffd54f", "#81c784", "#ba68c8",
    "#ff8a65", "#4dd0e1", "#f06292", "#aed581", "#9575cd", "#90a4ae",
]


def fail(code, message, status=1):
    print(json.dumps({"ok": False, "error": {"code": code, "message": message}}))
    sys.exit(status)


def round_xy(points):
    return [[round(x, 3), round(y, 3)] for x, y in points]


def main():
    args = []
    max_entities = 200000
    wanted_cell = None
    for value in sys.argv[1:]:
        if value.startswith("--max-entities="):
            try:
                max_entities = max(1, int(value.split("=", 1)[1]))
            except ValueError:
                pass
        elif value.startswith("--cell="):
            wanted_cell = value.split("=", 1)[1]
        elif not value.startswith("--"):
            args.append(value)
    if not args:
        fail("usage", "usage: gds_scene.py <file.gds|file.oas>")
    path = args[0]
    if not os.path.isfile(path):
        fail("not-found", "file not found: %s" % path)
    ext = os.path.splitext(path)[1].lower()
    if ext not in (".gds", ".oas"):
        fail("unsupported-format", "gds_scene.py reads .gds and .oas files only")
    reader = gdstk.read_gds if ext == ".gds" else gdstk.read_oas
    try:
        library = reader(path, unit=UM)
    except Exception as exc:
        fail("parse-failed", "cannot read %s: %s" % (os.path.basename(path), exc))
    version = "GDSII" if ext == ".gds" else "OASIS"

    try:
        top_cells = library.top_level()
    except Exception:
        top_cells = []
    if not top_cells:
        top_cells = list(library.cells)

    def flatten(cell):
        try:
            polygons = cell.get_polygons(apply_repetitions=True, include_paths=True, depth=None)
        except Exception as exc:
            fail("parse-failed", "cannot flatten cell %s: %s" % (cell.name, exc))
        return [polygon for polygon in polygons if polygon.points.shape[0] >= 2]

    def bounding_box(polygons):
        box = None
        for polygon in polygons:
            for x, y in polygon.points:
                if box is None:
                    box = [float(x), float(y), float(x), float(y)]
                else:
                    if x < box[0]:
                        box[0] = float(x)
                    if y < box[1]:
                        box[1] = float(y)
                    if x > box[2]:
                        box[2] = float(x)
                    if y > box[3]:
                        box[3] = float(y)
        return box

    chosen = None
    chosen_polygons = []
    top_summary = []
    if wanted_cell is not None:
        for cell in top_cells:
            if cell.name == wanted_cell:
                chosen = cell
                chosen_polygons = flatten(cell)
                break
        if chosen is None:
            for cell in library.cells:
                if cell.name == wanted_cell:
                    chosen = cell
                    chosen_polygons = flatten(cell)
                    break
        if chosen is None:
            fail("cell-not-found", "cell not found: %s" % wanted_cell)
    else:
        best_score = None
        for cell in top_cells:
            polygons = flatten(cell)
            box = bounding_box(polygons)
            area = 0.0 if box is None else max(0.0, (box[2] - box[0]) * (box[3] - box[1]))
            score = (len(polygons), area)
            top_summary.append({"name": cell.name, "count": len(polygons)})
            if len(polygons) == 0:
                continue
            if best_score is None or score > best_score:
                best_score = score
                chosen = cell
                chosen_polygons = polygons
        if chosen is None:
            chosen_polygons = []
        top_summary.sort(key=lambda entry: entry["count"], reverse=True)
        top_summary = top_summary[:25]

    layers = []
    layer_index = {}
    layer_counts = []
    items = []
    bbox = None
    entities = 0
    truncated = False
    skipped_labels = 0

    def layer_of(number, datatype):
        key = (int(number), int(datatype))
        idx = layer_index.get(key)
        if idx is None:
            idx = len(layers)
            layer_index[key] = idx
            layers.append({"name": "L%d/%d" % key, "color": PALETTE[idx % len(PALETTE)], "count": 0})
            layer_counts.append(0)
        return idx

    def touch(points):
        nonlocal bbox
        for x, y in points:
            if bbox is None:
                bbox = [x, y, x, y]
            else:
                if x < bbox[0]:
                    bbox[0] = x
                if y < bbox[1]:
                    bbox[1] = y
                if x > bbox[2]:
                    bbox[2] = x
                if y > bbox[3]:
                    bbox[3] = y

    if chosen is not None:
        try:
            skipped_labels = len(chosen.get_labels(depth=None))
        except Exception:
            pass
    for polygon in chosen_polygons:
        if entities >= max_entities:
            truncated = True
            break
        points = round_xy([(float(p[0]), float(p[1])) for p in polygon.points])
        if len(points) < 2:
            continue
        touch(points)
        key = (polygon.layer, polygon.datatype)
        idx = layer_of(*key)
        layer_counts[idx] += 1
        items.append([idx, "L", 1, points])
        entities += 1

    for idx, entry in enumerate(layers):
        entry["count"] = layer_counts[idx]

    result = {
        "ok": True,
        "path": os.path.abspath(path),
        "size": os.path.getsize(path),
        "units": "um",
        "version": version,
        "cell": None if chosen is None else chosen.name,
        "cellCount": len(top_cells),
        "topCells": top_summary if wanted_cell is None else [],
        "bbox": bbox or [0.0, 0.0, 0.0, 0.0],
        "counts": {
            "entities": entities,
            "layers": len(layers),
            "curves": 0,
            "truncated": truncated,
            "unsupported": {
                **({"labels": skipped_labels} if skipped_labels else {}),
                **({"cells": len(top_cells) - 1} if len(top_cells) > 1 else {}),
            },
        },
        "layers": layers,
        "items": items,
    }
    print(json.dumps(result, separators=(",", ":")))


if __name__ == "__main__":
    main()
