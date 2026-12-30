import sys,json,tempfile
from pathlib import Path
import pymupdf
from docx import Document
sys.path.insert(0,'../Python')
import ocr
cases=json.loads(Path('cases.json').read_text(encoding='utf8'))
errors=[]
for code,lang in dict(te='tel',sa='san',en='eng',ar='ara',zh='chi_sim',ru='rus',fr='fra',es='spa').items():
    source=Path(f'scan-{code}.pdf')
    with pymupdf.open(source) as doc:
        assert len(doc)==len(cases[code]) and all(not p.get_text() and p.get_images() for p in doc)
    with tempfile.TemporaryDirectory() as temp:
        prefix=Path(temp)/code
        ocr.export(source,lang,prefix,make_pdf=True)
        for file in [prefix,Path(f'scan-{code}-ocr')]:
            pdf_path=file.with_suffix('.pdf') if file==prefix else Path(f'scan-{code}-searchable.pdf')
            with pymupdf.open(pdf_path) as pdf:
                copied=[p.get_text().strip() for p in pdf]
                if copied!=cases[code]:
                    errors.append((str(pdf_path),copied))
                assert len(pdf.get_toc())==3
                with pymupdf.open(source) as src:
                    for i,page in enumerate(pdf):
                        assert page.get_pixmap().samples==src[i].get_pixmap().samples
            texts=file.with_suffix('.txt').read_text(encoding='utf8').split('\n\n')
            paras=[p.text for p in Document(file.with_suffix('.docx')).paragraphs if p.text]
            if texts!=cases[code] or paras!=cases[code]:
                errors.append((str(file),texts,paras))
        print(code,'checked')
assert not errors,errors

for code,lang in [('te','tel'),('sa','san')]:
    rows=list(ocr.recognize(code+'-lines.pdf',lang))
    assert rows[0]['text'].splitlines()==cases[code],rows
    print(lang,'multi-line exact')
