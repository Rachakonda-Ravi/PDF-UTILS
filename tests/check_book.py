from pathlib import Path
import shutil
import subprocess
from tempfile import TemporaryDirectory
import sys
from zipfile import ZipFile

from docx import Document
import pymupdf


def check_pdf(doc,count):
    rows=doc.get_toc(simple=False)
    assert len(rows)==count,(len(rows),count)
    for depth,title,num,details in rows:
        if title.startswith("book"):
            continue
        page=doc[num-1]
        matches=page.search_for(title)
        assert matches,(title,num,page.get_text()[:100])
        assert min(abs(rect.y0-details["to"].y) for rect in matches)<40,(title,num,details["to"])
    return doc.get_toc()


for prefix in ["web","py"]:
    with pymupdf.open(prefix+"-merge.pdf") as doc:
        toc=check_pdf(doc,62)
        assert [row[2] for row in toc if row[0]==2]==list(range(2,32))
        assert len(doc[0].get_links())==2
    with pymupdf.open("web-wordpdf.pdf" if prefix=="web" else "py-word.pdf") as doc:
        toc=check_pdf(doc,32)
        assert toc[0][:2]==[1,"A collection"]
        assert toc[1][:2]==[2,"Subtitle"]
        assert [t[1] for t in toc[2:] if t[0]==1]==[f'Chapter {i}' for i in range(1,16)]
    with pymupdf.open("web-extract.pdf" if prefix=="web" else "py-reorder.pdf") as doc:
        check_pdf(doc,6)
    for mode in ['divide','split']:
        with ZipFile(f"{prefix}-{mode}.zip") as z:
            assert len(z.namelist())==3
            for k in z.namelist():
                with pymupdf.open(stream=z.read(k),filetype='pdf') as doc:
                    check_pdf(doc,10)
    print(prefix,"PDF destinations verified")
with TemporaryDirectory() as tmp:
    for script in ('pdf-to-docs.py','navigation.py','indic.py'):
        shutil.copy('../Python/'+script,tmp)
    subprocess.run([sys.executable,tmp+'/pdf-to-docs.py'],input=str(Path('book.pdf').resolve())+'\nArial\nn\n',text=True,check=True,stdout=subprocess.PIPE)
    for path in ['web-docs.docx',tmp+'/book.docx']:
        paras=Document(path).paragraphs
        for level,label in [(1,'Chapter'),(2,'Location')]:
            assert [p.text for p in paras if p.style and p.style.name==f'Heading {level}']==[f'{label} {i}' for i in range(1,16)]
print("Word headings verified")
