"""Write an invisible logical text layer over upright image-only pages."""
from io import BytesIO
from pathlib import Path
import pymupdf
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen.canvas import Canvas
from navigation import chapter
from pdf_tools import FONT


def searchable(source, language, rows, target):
    name={"ara":"Arabic","chi_sim":"Chinese","tel":"Telugu","san":"Devanagari"}.get(language,"Lato")
    font=TTFont(name,str(FONT.with_name(name+".ttf")))
    pdfmetrics.registerFont(font)
    marks=[]
    with pymupdf.open(source) as pdf:
        for index,(page,row) in enumerate(zip(pdf,rows)):
            if page.rotation or page.get_text().strip():
                raise ValueError("Searchable PDF requires upright image-only pages.")
            w,h=page.rect.width,page.rect.height
            buf=BytesIO()
            canvas=Canvas(buf,pagesize=(w,h))
            lines=[s for s in row["text"].splitlines() if s.strip()]
            found=False
            for j,line in enumerate(lines):
                if any(ord(c) not in font.face.charWidths for c in line):
                    raise ValueError("Unsupported search font character. Use TXT or DOCX.")
                x,y,width,height=row["boxes"][j] if j<len(row["boxes"]) else (.05,.05+.9*j/len(lines),.9,.9/len(lines))
                value=line[::-1] if language=="ara" else line
                size=min(h*height*.9,w*width/max(.01,pdfmetrics.stringWidth(value,name,1)))
                text=canvas.beginText(w*x,h*(1-y-.8*height))
                text.setFont(name,size)
                text.setTextRenderMode(3)
                text.textOut(value)
                canvas.drawText(text)
                if chapter(line):
                    marks.append([1,line,index+1,h*y])
                    found=True
            if not found:
                marks.append([1,f"Page {index+1}",index+1])
            canvas.save()
            if lines:
                with pymupdf.open(stream=buf.getvalue(),filetype="pdf") as layer:
                    page.show_pdf_page(page.rect,layer,0)
        if not pdf.get_toc():
            pdf.set_toc(marks)
        with Path(target).open("xb") as out:
            out.write(pdf.tobytes(deflate=True))
