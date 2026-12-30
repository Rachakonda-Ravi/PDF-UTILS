"""Save a PDF as page images in DOCX. Text is intentionally not editable."""
from io import BytesIO
from pathlib import Path
from docx import Document
from docx.shared import Pt
from docx.enum.section import WD_SECTION
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
import pymupdf


def save_pages(source,target):
    word=Document()
    with pymupdf.open(source) as pdf:
        for i,page in enumerate(pdf):
            section=word.add_section(WD_SECTION.NEW_PAGE) if i else word.sections[0]
            w,h=page.rect.width,page.rect.height
            scale=min(1,1580/max(w,h))
            section.page_width=Pt(w*scale)
            section.page_height=Pt(h*scale)
            section.left_margin=section.right_margin=Pt(0)
            section.top_margin=section.bottom_margin=Pt(0)
            p=word.add_paragraph()
            p.paragraph_format.space_after=Pt(0)
            p.paragraph_format.line_spacing=Pt(h*scale-3)
            link=OxmlElement("w:bookmarkStart")
            link.set(qn('w:id'),str(i))
            link.set(qn('w:name'),f'Page_{i+1}')
            p._p.append(link)
            ratio=min(2,(6000000/(w*h))**.5)
            data=page.get_pixmap(matrix=pymupdf.Matrix(ratio,ratio)).tobytes('jpeg',jpg_quality=92)
            p.add_run().add_picture(BytesIO(data),width=Pt(w*scale-3),height=Pt(h*scale-4))
            end=OxmlElement('w:bookmarkEnd')
            end.set(qn('w:id'),str(i))
            p._p.append(end)
    with Path(target).open('xb') as dest:
        word.save(dest)
