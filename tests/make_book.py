from pathlib import Path
import sys,pymupdf as f,zipfile
from docx import Document
sys.path.insert(0,'../Python')
from PDF_Merge import merge_pdfs
from word_to_pdf import convert
from page_tools import process
from pdf_tools import split,pages
doc=Document()
doc.add_heading('A collection',0)
doc.add_paragraph('Subtitle',style='Subtitle')
pdf=f.open()
toc=[]
for i in range(1,16):
    title=f'Chapter {i}'
    heading=f'Location {i}'
    doc.add_heading(title,1)
    doc.add_heading(heading,2)
    doc.add_paragraph('A short test paragraph. '*35)
    page=pdf.new_page()
    page.insert_text((72,85),title)
    page.insert_text((72,150),heading)
    page.insert_text((72,210),'Body text')
    toc.extend([[1,title,i,70],[2,heading,i,135]])
pdf.set_toc(toc)
pdf.save('book.pdf')
doc.save('book.docx')
def clean(path):
    p=Path(path)
    if p.exists():raise FileExistsError('Run in an empty scratch directory')
    return p
convert(Path('book.docx'),clean('py-word.pdf'))
merge_pdfs([Path('book.pdf'),Path('book.pdf')],clean('py-merge.pdf'),'Test')
process(Path('book.pdf'),clean('py-reorder.pdf'),'extract','15,1,7')
process(Path('book.pdf'),clean('py-divide.zip'),'divide',step=5)
split(pages('book.pdf'),30,clean('py-split.zip'),outline=pdf.get_toc())
