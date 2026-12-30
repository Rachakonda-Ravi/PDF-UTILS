"""Collect editable lines and render only the non-text artwork."""
import base64
import json
from pathlib import Path
import subprocess
import tempfile

import pymupdf as fitz
from pypdf import PdfReader
from indic import positioned


def extract_rows(page, raw):
    rows = []
    if b"/ActualText" in page.read_contents():
        try:
            if positioned(raw, rows):
                return rows
        except (ValueError, KeyError, TypeError, IndexError, AttributeError):
            pass
    rows = []
    for block in page.get_text("dict", flags=0)["blocks"]:
        for line in block.get("lines", []):
            items = [dict(x=s["origin"][0], value=s["text"], name=s["font"],
                          size=s["size"], color=f'{s["color"]:06x}',
                          width=s["bbox"][2]-s["bbox"][0],
                          bold=bool(s["flags"] & 16), italic=bool(s["flags"] & 2))
                     for s in line["spans"]]
            if items:
                rows.append(dict(y=page.rect.height-line["spans"][0]["origin"][1], items=items))
    return rows


def collect(path):
    reader = PdfReader(path)
    pages = []
    with fitz.open(path) as doc:
        toc = doc.get_toc()
        for i, page in enumerate(doc):
            data = dict(width=page.rect.width, height=page.rect.height,
                        rows=extract_rows(page, reader.pages[i]),
                        titles=[dict(text=t, level=l) for l,t,n in toc if n==i+1])
            if page.get_image_info() or page.get_drawings():
                with fitz.open() as scratch:
                    scratch.insert_pdf(doc, from_page=i, to_page=i, annots=False)
                    art = scratch[0]
                    art.add_redact_annot(art.rect, fill=False)
                    art.apply_redactions(images=0, graphics=0, text=0)
                    png = art.get_pixmap(dpi=144).tobytes("png")
                    data["image"] = base64.b64encode(png).decode()
            pages.append(data)
    return pages


def save_layout(path, output):
    here = Path(__file__).resolve().parent
    with tempfile.TemporaryDirectory() as tmp:
        model = Path(tmp) / "pages.json"
        model.write_text(json.dumps(collect(path), ensure_ascii=False), encoding="utf8")
        subprocess.run(["node", here / "layout_cli.mjs", model, output], check=True)
