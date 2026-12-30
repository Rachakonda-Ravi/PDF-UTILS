"""Local multilingual OCR. Requires Python dependencies and Node.js 20+."""
import argparse
import json
from pathlib import Path
from subprocess import Popen, PIPE
from tempfile import TemporaryDirectory
import pymupdf
from docx import Document
from docx.oxml import OxmlElement
from docx.oxml.ns import qn

ENGINE = Path(__file__).resolve().parent / "ocr" / "reader.js"
if not ENGINE.exists():
    ENGINE = ENGINE.parents[2] / "Web-App/ocr/reader.js"
LANGS = ("eng","tel","san","ara","chi_sim","fra","spa","rus")


def recognize(source, language, dpi=None, layout="block"):
    automatic = dpi is None
    dpi = dpi or {"tel":300, "san":240}.get(language,300)
    if language not in LANGS or not 100 <= dpi <= 600:
        raise ValueError("Choose a valid language and 100–600 DPI")
    with pymupdf.open(source) as doc, TemporaryDirectory() as tmp:
        image = Path(tmp) / "page.png"
        with Popen(["node",str(ENGINE),language,layout],stdin=PIPE,stdout=PIPE,
                   text=True,encoding="utf8") as worker:
            try:
                for index,page in enumerate(doc):
                    if page.rect.width * page.rect.height * (dpi/72)**2 > 24000000:
                        raise ValueError("Reduce DPI for this page size")
                    def read(resolution):
                        pix = page.get_pixmap(dpi=resolution, colorspace=pymupdf.csGRAY)
                        pix.save(str(image))
                        print(image, file=worker.stdin, flush=True)
                        result = worker.stdout.readline()
                        if not result:
                            raise RuntimeError("OCR engine stopped. Verify Node and the language model.")
                        return json.loads(result)
                    row = read(dpi)
                    text=row["text"]
                    bracket=text.startswith(("(", "[")) and not any(c in text for c in ")]")
                    dense="\n" in text and row["confidence"]<90
                    if automatic and ((language=="tel" and (bracket or dense)) or (language=="san" and dense)):
                        other=read(180 if language=="tel" else 200)
                        if len(other["boxes"])==len(row["boxes"]) and other["confidence"]>row["confidence"]:
                            row,other=other,row
                        if language=="tel" and bracket and row["text"] and other["text"]:
                            first=row["text"].split()[0]
                            second=other["text"].split()[0]
                            if first.startswith(("(","[")) and first!=second and first[1:]==second.lstrip("(["):
                                row["text"]=row["text"][1:]
                    yield row
            finally:
                worker.stdin.close()


def export(source, language, prefix, dpi=None, layout="block", make_pdf=False):
    from navigation import chapter
    pages=list(recognize(source, language, dpi, layout))
    if not any(p["text"].strip() for p in pages):
        raise ValueError("No readable text. Check language and resolution.")
    target=Path(str(prefix)+".docx")
    txt=Path(str(prefix)+".txt")
    if target.exists() or txt.exists():
        raise FileExistsError("Choose a new output prefix")
    document=Document()
    for index,p in enumerate(pages):
        print(f'Page {index+1}: {p["confidence"]}% OCR confidence')
        if index:
            document.add_page_break()
        for line in p["text"].split("\n"):
            level=chapter(line)
            para=document.add_heading(line, level) if level else document.add_paragraph(line)
            if language=="ara":
                para._p.get_or_add_pPr().append(OxmlElement("w:bidi"))
            for run in para.runs:
                run.font.name="Calibri"
                fonts=run._r.rPr.rFonts
                fonts.set(qn("w:cs"),"Arial" if language=="ara" else "Nirmala UI")
                fonts.set(qn("w:eastAsia"),"Microsoft YaHei")
    if make_pdf:
        from searchable import searchable
        searchable(source,language,pages,Path(str(prefix)+".pdf"))
    document.save(target)
    txt.write_text("\n\n".join(p["text"] for p in pages),encoding="utf8")


if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source",type=Path)
    parser.add_argument("--lang",choices=LANGS,required=True)
    parser.add_argument("--dpi",type=int)
    parser.add_argument("--layout",choices=["block","auto"],default="block")
    parser.add_argument("-o",type=Path,help="Output prefix for TXT and DOCX")
    parser.add_argument("--searchable",action="store_true",help="Also create a searchable image-only PDF")
    args=parser.parse_args()
    export(args.source,args.lang,args.o or args.source.with_suffix(".ocr"),args.dpi,args.layout,args.searchable)
