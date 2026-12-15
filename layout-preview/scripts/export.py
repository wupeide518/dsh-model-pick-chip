"""Export a DXF drawing as SVG or PDF for the DXF preview plugin.

Usage:
  python export.py <file.dxf> --out=<path> [--format=pdf|svg] [--page=a4|a3|a2|a1|auto]
                   [--orient=landscape|portrait] [--margin=10] [--scale=fit|1:1]
                   [--mode=mono|color]

Prints one JSON document on stdout:
  {"ok": true, "format": "pdf", "bytes": 21731, "width_mm": 297, "height_mm": 210,
   "time_ms": 61, "warnings": ["patched 3 text styles to msyh.ttc"], "scale": "fit"}
or {"ok": false, "error": {"code": ..., "message": ...}} and exits non-zero.

The rendering uses ezdxf's official drawing addon, so hatch patterns, lineweights,
linetypes and text are handled the way a plotter would.
"""

import json
import os
import re
import sys

try:
    import ezdxf
    from ezdxf import bbox as ezbbox
    from ezdxf import recover
    from ezdxf.addons.drawing import RenderContext, Frontend, layout
    from ezdxf.addons.drawing.config import (
        BackgroundPolicy,
        ColorPolicy,
        Configuration,
        HatchPolicy,
        LinePolicy,
        LineweightPolicy,
        TextPolicy,
    )
except Exception as exc:  # pragma: no cover - dependency probe
    print(json.dumps({"ok": False, "error": {"code": "missing-ezdxf", "message": str(exc)}}))
    sys.exit(3)


PAGE_MM = {
    "a4": (210.0, 297.0),
    "a3": (297.0, 420.0),
    "a2": (420.0, 594.0),
    "a1": (594.0, 841.0),
}

# Styles that are known to lack CJK glyphs or that the drawing addon cannot
# resolve; the export falls back to Microsoft YaHei, which covers Chinese and
# the micro sign used for micrometres.
FALLBACK_FONT = "msyh.ttc"
BAD_FONT_HINTS = (".shx", "simhei.ttf", "isocp", "txt.shx", "romans.shx", "hztxt")


def fail(code, message, status=2):
    print(json.dumps({"ok": False, "error": {"code": code, "message": message}}))
    sys.exit(status)


def parse_args(argv):
    opts = {"format": "pdf", "page": "a4", "orient": "landscape", "margin": 10.0, "scale": "fit", "mode": "mono"}
    positional = []
    for item in argv:
        if item.startswith("--"):
            key, _, value = item[2:].partition("=")
            if key in opts:
                opts[key] = value
            elif key == "out":
                opts["out"] = value
        else:
            positional.append(item)
    if not positional:
        fail("usage", "usage: export.py <file.dxf> --out=<path>", 2)
    opts["path"] = positional[0]
    if not opts.get("out"):
        fail("usage", "missing --out=<path>", 2)
    try:
        opts["margin"] = float(opts["margin"])
    except ValueError:
        fail("bad-request", "margin must be a number", 2)
    return opts


def load_document(path):
    try:
        return ezdxf.readfile(path), None
    except Exception as first:
        try:
            doc, _auditor = recover.readfile(path)
            return doc, None
        except Exception as second:
            return None, "%s / recover: %s" % (first, second)


def supports_cjk(font_name):
    name = (font_name or "").lower()
    if not name:
        return False
    if any(hint in name for hint in BAD_FONT_HINTS):
        return False
    return True


def patch_fonts(doc):
    """Point text styles at a CJK-capable TTF so Chinese survives the export."""
    patched = []
    seen = set()
    styles = doc.styles
    for layout_obj in doc.layouts:
        for entity in layout_obj:
            etype = entity.dxftype()
            if etype not in ("TEXT", "MTEXT"):
                continue
            name = entity.dxf.get("style", "Standard")
            if name in seen:
                continue
            seen.add(name)
            try:
                style = styles.get(name)
            except Exception:
                style = None
            font = style.dxf.get("font", "") if style is not None else ""
            if supports_cjk(font):
                continue
            if style is None:
                try:
                    styles.add(name, font=FALLBACK_FONT)
                    patched.append(name)
                except Exception:
                    pass
                continue
            try:
                style.dxf.font = FALLBACK_FONT
                # Big font only matters for SHX; dropping it keeps TTF clean.
                if style.dxf.hasattr("bigfont"):
                    style.dxf.discard("bigfont")
                patched.append(name)
            except Exception:
                pass
    return patched


def content_size(doc, msp):
    try:
        extents = ezbbox.extents(msp, fast=True)
        if extents.has_data:
            return float(extents.size.x), float(extents.size.y)
    except Exception:
        pass
    return 100.0, 100.0


def build_page(doc, msp, opts):
    margin = max(0.0, min(50.0, opts["margin"]))
    page_key = opts["page"].lower()
    drawing_w, drawing_h = content_size(doc, msp)
    if page_key == "auto":
        width = max(drawing_w + 2 * margin, 210.0)
        height = max(drawing_h + 2 * margin, 297.0)
        width, height = min(width, 1189.0), min(height, 1682.0)
    elif page_key in PAGE_MM:
        width, height = PAGE_MM[page_key]
        if opts["orient"].lower() == "portrait":
            if width > height:
                width, height = height, width
        else:
            if height > width:
                width, height = height, width
    else:
        fail("bad-request", "unknown page %r" % opts["page"], 2)
    return layout.Page(width, height, layout.Units.mm, margins=layout.Margins.all(margin)), drawing_w, drawing_h


def present_svg(text, page):
    """Rewrite ezdxf's million-unit SVG canvas into a print-sized viewBox.

    ezdxf maps the page onto a viewBox of 1_000_000 units and only writes the
    millimetres into width/height. Viewers that ignore the mm unit (Quark, some
    Windows previewers) then treat the drawing as a million-pixel bitmap: a
    0.25 mm line looks like an 840 px stroke, the zoom bottoms out around 1 %
    and "fit to window" can no longer show the whole sheet.

    Wrapping the payload in one scale() group and shrinking the viewBox to
    96 dpi pixels keeps every path identical, keeps the printed size exact
    (1122.52 px = 297 mm) and lets any viewer show the sheet at a sane size.
    """
    match = re.search(r'viewBox="0 0 ([0-9.]+) ([0-9.]+)"', text)
    if match is None:
        return text
    vb_width = float(match.group(1))
    px_width = page.width * 96.0 / 25.4
    px_height = page.height * 96.0 / 25.4
    scale = px_width / vb_width
    text = text.replace(match.group(0), 'viewBox="0 0 %.2f %.2f"' % (px_width, px_height), 1)
    text = re.sub(r'width="[^"]*"', 'width="%.2f"' % px_width, text, count=1)
    text = re.sub(r'height="[^"]*"', 'height="%.2f"' % px_height, text, count=1)
    text = re.sub(r"encoding='[^']*'", "encoding='utf-8'", text, count=1)
    # Layout drawings are measured in um with nm features; a "real" 0.25 mm
    # lineweight is 4.4 um wide at 1:57 magnification (the A4 fit of a 4.8 mm
    # chip), so neighbouring features fuse into black bands at any zoom level.
    # CAD applications switch to screen-space hairlines for exactly this case:
    # a 1 px stroke that never scales (vector-effect), like the canvas preview.
    text = re.sub(
        r"stroke-width: [0-9.]+;",
        "stroke-width: 1; vector-effect: non-scaling-stroke;",
        text,
    )
    svg_start = text.find("<svg")
    if svg_start < 0:
        return text
    open_end = text.index(">", svg_start) + 1
    text = text[:open_end] + '<g transform="scale(%.10f)">' % scale + text[open_end:]
    closing = text.rfind("</svg>")
    if closing < 0:
        return text
    return text[:closing] + "</g>" + text[closing:]


def main():
    opts = parse_args(sys.argv[1:])
    path = opts["path"]
    if not os.path.isfile(path):
        fail("not-found", "file not found: %s" % path)
    if not path.lower().endswith(".dxf"):
        fail("unsupported-format", "only DXF files are supported by this version")

    doc, error = load_document(path)
    if doc is None:
        fail("parse-failed", error or "the file is not a readable DXF")

    warnings = []
    try:
        patched = patch_fonts(doc)
        if patched:
            warnings.append("patched %d text style(s) to %s: %s" % (len(patched), FALLBACK_FONT, ", ".join(patched[:6])))
    except Exception as exc:
        warnings.append("font patch skipped: %s" % exc)

    msp = doc.modelspace()
    page, drawing_w, drawing_h = build_page(doc, msp, opts)

    fmt = opts["format"].lower()
    if fmt not in ("pdf", "svg"):
        fail("bad-request", "format must be pdf or svg", 2)
    mode = opts["mode"].lower()
    if mode not in ("mono", "color"):
        fail("bad-request", "mode must be mono or color", 2)

    scale_mode = opts["scale"].lower()
    if scale_mode not in ("fit", "1:1"):
        fail("bad-request", "scale must be fit or 1:1", 2)

    try:
        insunits = int(doc.header.get("$INSUNITS", 0))
    except Exception:
        insunits = 0
    unit_mm = {0: 1.0, 1: 25.4, 2: 304.8, 4: 1.0, 5: 10.0, 6: 1000.0, 8: 0.0000254}.get(insunits, 1.0)

    if scale_mode == "1:1":
        mm_w, mm_h = drawing_w * unit_mm, drawing_h * unit_mm
        if mm_w > page.width or mm_h > page.height:
            fail(
                "page-too-small",
                "1:1 export needs %.1f x %.1f mm, page is %.1f x %.1f mm; use --scale=fit or a bigger --page"
                % (mm_w, mm_h, page.width, page.height),
                2,
            )

    cfg = Configuration(
        lineweight_policy=LineweightPolicy.ABSOLUTE,
        line_policy=LinePolicy.ACCURATE,
        hatch_policy=HatchPolicy.SHOW_APPROXIMATE_PATTERN,
        color_policy=ColorPolicy.BLACK if mode == "mono" else ColorPolicy.COLOR,
        background_policy=BackgroundPolicy.WHITE,
        text_policy=TextPolicy.FILLING,
        min_lineweight=0.05,
    )
    settings = layout.Settings(
        fit_page=(scale_mode == "fit"),
        scale=1.0,
        page_alignment=layout.PageAlignment.MIDDLE_CENTER,
    )

    import time

    started = time.time()
    try:
        if fmt == "svg":
            from ezdxf.addons.drawing.svg import SVGBackend
            from ezdxf.addons.drawing import svg as svg_module

            # ezdxf's SVG backend formats every coordinate as an integer inside the
            # 1_000_000-unit view box: on a 297 mm page one unit is ~0.3 um, so a
            # drawing measured in um loses its nm-level detail. The format strings
            # are module-level globals; widen them to 3 decimals (0.3 nm here) and
            # every polyline / curve emitter picks up the finer grid.
            for name in (
                "CMD_M_ABS", "CMD_M_REL", "CMD_L_ABS", "CMD_L_REL",
                "CMD_C3_ABS", "CMD_C3_REL", "CMD_C4_ABS", "CMD_C4_REL",
            ):
                template = getattr(svg_module, name, None)
                if isinstance(template, str):
                    setattr(svg_module, name, template.replace(".0f", ".3f"))

            backend = SVGBackend()
            Frontend(RenderContext(doc), backend, config=cfg).draw_layout(msp, finalize=True)
            text = backend.get_string(page, settings=settings)
            payload = present_svg(text, page).encode("utf-8")
        else:
            from ezdxf.addons.drawing.pymupdf import PyMuPdfBackend

            backend = PyMuPdfBackend()
            Frontend(RenderContext(doc), backend, config=cfg).draw_layout(msp, finalize=True)
            payload = backend.get_pdf_bytes(page, settings=settings)
    except Exception as exc:
        fail("export-failed", "%s: %s" % (type(exc).__name__, exc), 1)

    out = opts["out"]
    try:
        directory = os.path.dirname(out)
        if directory:
            os.makedirs(directory, exist_ok=True)
        with open(out, "wb") as handle:
            handle.write(payload)
    except Exception as exc:
        fail("write-failed", str(exc), 1)

    print(
        json.dumps(
            {
                "ok": True,
                "format": fmt,
                "bytes": len(payload),
                "width_mm": round(page.width, 2),
                "height_mm": round(page.height, 2),
                "scale": scale_mode,
                "mode": mode,
                "margin_mm": opts["margin"],
                "time_ms": int((time.time() - started) * 1000),
                "warnings": warnings,
            },
            ensure_ascii=False,
        )
    )


if __name__ == "__main__":
    main()
