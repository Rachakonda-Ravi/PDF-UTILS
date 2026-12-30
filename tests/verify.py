import sys, json, subprocess,zipfile
from pathlib import Path
from docx import Document
from docx.oxml.ns import qn
import pymupdf
sys.path.insert(0,'../Python')
import pdf_tools
from tempfile import TemporaryDirectory
from PIL import Image
canvas=Image.new('RGB',(760,4*70),'white')
for lang,lines in json.loads(Path('cases.json').read_text(encoding='utf8')).items():
    assert pdf_tools.pages(lang+'.pdf')==lines
    with TemporaryDirectory() as temp:
        import shutil
        shutil.copy('../Python/pdf-to-docs.py',temp)
        shutil.copy('../Python/indic.py',temp)
        shutil.copy('../Python/navigation.py',temp)
        subprocess.run([sys.executable,temp+'/pdf-to-docs.py'],input=f"{Path(lang+'.pdf').resolve()}\nArial\nn\n",text=True,stdout=subprocess.PIPE,check=True)
        for face in ['Arial','Calibri','Nirmala UI','python']:
            path=Path(temp)/(lang+'.docx') if face=='python' else Path(face+lang+'.docx')
            doc=Document(path)
            assert [p.text for p in doc.paragraphs if p.text]==lines,(lang,face)
            for p in doc.paragraphs:
                if p.text:
                    run=p.runs[0]
                    if lang=='ar':
                        assert p._p.pPr.find(qn('w:bidi')) is not None
                    if lang=='zh':
                        assert run._r.rPr.rFonts.get(qn('w:eastAsia'))=='Microsoft YaHei'
                    assert run.font.name==('Arial' if face=='python' else face)
                    assert run._r.rPr.rFonts.get(qn('w:cs'))==('Arial' if lang=='ar' else 'Nirmala UI')
        target=Path(temp)/'parts.zip'
        pdf_tools.split(lines,5,target)
        for j,path in enumerate([lang+'.parts.zip',target]):
            with zipfile.ZipFile(path) as archive:
                result=[]
                for i,k in enumerate(archive.namelist()):
                    pdf=pymupdf.open(stream=archive.read(k),filetype='pdf')
                    words=' '.join(p.get_text() for p in pdf).split()
                    assert 0<len(words)<=5
                    result+=words
                    if not i and lang in ('sa','te'):
                        pix=pdf[0].get_pixmap(matrix=pymupdf.Matrix(2,2),clip=pymupdf.Rect(50,44,430,79))
                        canvas.paste(Image.frombytes('RGB',(pix.width,pix.height),pix.samples),(0,70*(2*(lang=='sa')+j)))
                assert result==' '.join(lines).split(),(lang,result)
    print(lang,'exact match, DOCX fonts, Python and browser splits passed')
canvas.save('proof.png')
