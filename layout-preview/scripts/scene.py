"""Extract a compact vector scene from a DXF file for the DXF preview plugin.

Usage:  python scene.py <file.dxf> [--max-entities N]

Prints one JSON document on stdout:
  { "ok": true, "path", "size", "units", "bbox":[x0,y0,x1,y1],
    "counts": {entities, layers, curves, unsupported, truncated},
    "layers": [{name, color, count}],
    "items": [ <geometry> | <text> | <point> ] }

Geometry item: [layerIndex, kind, closed, [[x,y], ...]]
Text item:     [layerIndex, "t", rotation, [x,y], height, text]
Point item:    [layerIndex, "p", [x,y]]

kind is one of l (line), L (polyline), a (arc), C (circle), s (spline),
h (hatch boundary), b (solid/face).

Errors print { "ok": false, "error": {code, message} } and exit non-zero.
"""

import json
import math
import os
import sys

try:
    import ezdxf
    from ezdxf import colors as ezcolors
    from ezdxf import recover
except Exception as exc:  # pragma: no cover - dependency probe
    print(json.dumps({"ok": False, "error": {"code": "missing-ezdxf", "message": str(exc)}}))
    sys.exit(3)


def fail(code, message, status=1):
    print(json.dumps({"ok": False, "error": {"code": code, "message": message}}))
    sys.exit(status)


def round_xy(points):
    return [[round(x, 3), round(y, 3)] for x, y in points]


def layer_color(layer):
    try:
        rgb = layer.rgb
        if rgb is not None:
            return "#%02x%02x%02x" % (rgb[0], rgb[1], rgb[2])
    except Exception:
        pass
    aci = 7
    try:
        aci = int(layer.dxf.get("color", 7))
    except Exception:
        aci = 7
    try:
        r, g, b = ezcolors.aci2rgb(aci)
        return "#%02x%02x%02x" % (r, g, b)
    except Exception:
        return "#ffffff"


def tolerance(diag):
    # ~1.5k samples across the largest extent keeps curves smooth without
    # ballooning the payload for big layouts.
    return max(diag / 1500.0, 1e-4)


class Builder:
    def __init__(self, max_entities, tol):
        self.max_entities = max_entities
        self.tol = tol
        self.items = []
        self.layers = []
        self.layer_index = {}
        self.layer_counts = {}
        self.entities = 0
        self.curves = 0
        self.unsupported = {}
        self.truncated = False
        self.bbox = None

    def layer(self, name):
        idx = self.layer_index.get(name)
        if idx is None:
            idx = len(self.layers)
            self.layer_index[name] = idx
            self.layers.append(name)
            self.layer_counts[name] = 0
        return idx

    def touch(self, x0, y0, x1, y1):
        if self.bbox is None:
            self.bbox = [x0, y0, x1, y1]
        else:
            self.bbox[0] = min(self.bbox[0], x0)
            self.bbox[1] = min(self.bbox[1], y0)
            self.bbox[2] = max(self.bbox[2], x1)
            self.bbox[3] = max(self.bbox[3], y1)

    def add_path(self, layer, kind, points, closed):
        points = round_xy(points)
        if len(points) < 2:
            if points:
                self.touch(points[0][0], points[0][1], points[0][0], points[0][1])
            return
        xs = [p[0] for p in points]
        ys = [p[1] for p in points]
        self.touch(min(xs), min(ys), max(xs), max(ys))
        idx = self.layer(layer)
        self.layer_counts[layer] += 1
        self.items.append([idx, kind, 1 if closed else 0, points])
        if kind in ("a", "C", "s"):
            self.curves += 1

    def add_text(self, layer, position, height, rotation, text):
        if not text or not str(text).strip():
            return
        x, y = float(position[0]), float(position[1])
        h = float(height or 2.5)
        self.touch(x, y, x + max(h, 1.0), y + max(h, 1.0))
        idx = self.layer(layer)
        self.layer_counts[layer] += 1
        self.items.append([idx, "t", round(float(rotation or 0.0), 2), [round(x, 3), round(y, 3)], round(h, 3), str(text)[:200]])

    def skip(self, etype):
        self.unsupported[etype] = self.unsupported.get(etype, 0) + 1


def points_of(curve, tol):
    out = []
    try:
        for v in curve.flattening(tol):
            out.append((v.x, v.y))
    except Exception:
        return out
    return out


def convert(entity, builder, depth=0):
    etype = entity.dxftype()
    if builder.entities >= builder.max_entities:
        builder.truncated = True
        return
    builder.entities += 1
    layer = entity.dxf.get("layer", "0")

    try:
        if etype == "LINE":
            builder.add_path(layer, "l", [(entity.dxf.start.x, entity.dxf.start.y), (entity.dxf.end.x, entity.dxf.end.y)], False)
        elif etype == "LWPOLYLINE":
            pts = [(p[0], p[1]) for p in entity.get_points("xy")]
            builder.add_path(layer, "L", pts, entity.closed)
        elif etype == "POLYLINE":
            pts = [(v.dxf.location.x, v.dxf.location.y) for v in entity.vertices]
            builder.add_path(layer, "L", pts, entity.is_closed)
        elif etype == "CIRCLE":
            c = entity.dxf.center
            r = entity.dxf.radius
            n = 128
            pts = [(c.x + r * math.cos(2 * math.pi * i / n), c.y + r * math.sin(2 * math.pi * i / n)) for i in range(n)]
            builder.add_path(layer, "C", pts, True)
        elif etype == "ARC":
            c = entity.dxf.center
            r = entity.dxf.radius
            a0 = math.radians(entity.dxf.start_angle)
            a1 = math.radians(entity.dxf.end_angle)
            if a1 <= a0:
                a1 += 2 * math.pi
            n = max(8, int(48 * (a1 - a0) / (2 * math.pi)))
            pts = [(c.x + r * math.cos(a0 + (a1 - a0) * i / n), c.y + r * math.sin(a0 + (a1 - a0) * i / n)) for i in range(n + 1)]
            builder.add_path(layer, "a", pts, False)
        elif etype == "ELLIPSE":
            from ezdxf import path as ezpath
            builder.add_path(layer, "a", points_of(ezpath.make_path(entity), builder.tol), False)
        elif etype == "SPLINE":
            builder.add_path(layer, "s", points_of(entity, builder.tol), False)
        elif etype == "HATCH":
            for boundary in entity.paths:
                pts = points_of(boundary, builder.tol)
                if len(pts) >= 2:
                    builder.add_path(layer, "h", pts, True)
        elif etype in ("SOLID", "TRACE", "3DFACE"):
            pts = []
            for name in ("vtx0", "vtx1", "vtx2", "vtx3"):
                v = entity.dxf.get(name, None)
                if v is not None:
                    pts.append((v.x, v.y))
            builder.add_path(layer, "b", pts, True)
        elif etype == "POINT":
            p = entity.dxf.location
            builder.touch(p.x, p.y, p.x, p.y)
            idx = builder.layer(layer)
            builder.layer_counts[layer] += 1
            builder.items.append([idx, "p", [round(p.x, 3), round(p.y, 3)]])
        elif etype == "TEXT":
            ins = entity.dxf.insert
            builder.add_text(layer, (ins.x, ins.y), entity.dxf.get("height", 2.5), entity.dxf.get("rotation", 0.0), entity.dxf.get("text", ""))
        elif etype == "MTEXT":
            ins = entity.dxf.insert
            try:
                text = entity.plain_text()
            except Exception:
                text = entity.dxf.get("text", "")
            builder.add_text(layer, (ins.x, ins.y), entity.dxf.get("char_height", 2.5), entity.dxf.get("rotation", 0.0), text)
        elif etype == "INSERT":
            if depth >= 8:
                builder.skip(etype)
                return
            for child in entity.virtual_entities():
                convert(child, builder, depth + 1)
        elif etype == "DIMENSION":
            try:
                children = list(entity.virtual_entities())
            except Exception:
                children = []
            if not children:
                builder.skip(etype)
            for child in children:
                convert(child, builder, depth + 1)
        elif etype == "LEADER":
            pts = [(v.x, v.y) for v in entity.vertices]
            builder.add_path(layer, "L", pts, False)
        elif etype in ("XLINE", "RAY", "VIEWPORT", "ATTDEF", "SEQEND", "VERTEX"):
            builder.skip(etype)
        else:
            builder.skip(etype)
    except Exception as exc:
        builder.skip(etype)
        sys.stderr.write("skip %s: %s\n" % (etype, exc))


def load_document(path):
    try:
        return ezdxf.readfile(path), None
    except Exception as first:
        try:
            doc, auditor = recover.readfile(path)
            return doc, None
        except Exception as second:
            return None, "%s / recover: %s" % (first, second)


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    max_entities = 200000
    for a in sys.argv[1:]:
        if a.startswith("--max-entities="):
            try:
                max_entities = max(1, int(a.split("=", 1)[1]))
            except ValueError:
                pass
    if not args:
        fail("usage", "usage: scene.py <file.dxf>")
    path = args[0]
    if not os.path.isfile(path):
        fail("not-found", "file not found: %s" % path)
    if not path.lower().endswith(".dxf"):
        fail("unsupported-format", "only DXF files are supported by this version")

    doc, error = load_document(path)
    if doc is None:
        fail("parse-failed", error or "the file is not a readable DXF")

    msp = doc.modelspace()
    diag = 1.0
    try:
        from ezdxf import bbox as ezbbox
        extents = ezbbox.extents(msp, fast=True)
        if extents.has_data:
            diag = max(extents.size.x, extents.size.y, 1e-3)
    except Exception:
        diag = 1.0

    builder = Builder(max_entities, tolerance(diag))
    for entity in msp:
        convert(entity, builder)

    try:
        units = ezdxf.units.decode(int(doc.header.get("$INSUNITS", 0)))
    except Exception:
        units = "unitless"

    layers = []
    for name in builder.layers:
        try:
            layers.append({"name": name, "color": layer_color(doc.layers.get(name)), "count": builder.layer_counts.get(name, 0)})
        except Exception:
            layers.append({"name": name, "color": "#ffffff", "count": builder.layer_counts.get(name, 0)})

    result = {
        "ok": True,
        "path": os.path.abspath(path),
        "size": os.path.getsize(path),
        "units": units,
        "version": doc.dxfversion,
        "bbox": builder.bbox or [0.0, 0.0, 0.0, 0.0],
        "counts": {
            "entities": builder.entities,
            "layers": len(layers),
            "curves": builder.curves,
            "truncated": builder.truncated,
            "unsupported": builder.unsupported,
        },
        "layers": layers,
        "items": builder.items,
    }
    print(json.dumps(result, separators=(",", ":")))


if __name__ == "__main__":
    main()