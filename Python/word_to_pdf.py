"""Reflow DOCX paragraphs and heading styles as a bookmarked PDF."""
import argparse
from pathlib import Path
from html import escape
import re
from docx import Document
from docx.oxml.ns import qn
from docx.text.paragraph import Paragraph
import pymupdf
from navigation import chapter


def level(p):
    for node in (p._p, p.style.element):
        entry=node.find(qn('w:pPr')+'/'+qn('w:outlineLvl'))
        if entry is not None:
            value=int(entry.get(qn('w:val')))
            if value<9:
                return value+1
    name=p.style.name.lower()
    if name in ('title','subtitle'):
        return 1 if name=='title' else 2
    match=re.match(r'heading\s*([1-9])$',name)
    return int(match[1]) if match else chapter(p.text)


def convert(path,target):
    doc=Document(path)
    html=[]
    levels=[]
    for el in doc.element.body.iter(qn('w:p')):
        para=Paragraph(el,doc)
        if not para.text.strip():
            continue
        depth=level(para)
        tag='h'+str(min(6,depth)) if depth else 'p'
        if depth:
            levels.append(depth)
        html.append(f'<{tag}>'+escape(para.text)+f'</{tag}>')
    if not html:
        raise ValueError("No readable paragraphs")
    story=pymupdf.Story(''.join(html))
    toc=[]
    def mark(position):
        if position.heading and position.open_close & 1:
            previous=toc[-1][0] if toc else 0
            depth=min(previous+1,levels[len(toc)])
            toc.append([depth,position.text,position.page_num,position.rect[1]])
    with story.write_with_links(lambda n,r:(pymupdf.Rect(0,0,595,842),pymupdf.Rect(50,50,545,792),None),mark) as pdf:
        if toc:
            pdf.set_toc(toc)
        with target.open('xb') as out:
            out.write(pdf.tobytes(deflate=True))


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source',type=Path)
    parser.add_argument('-o',type=Path)
    args=parser.parse_args()
    convert(args.source,args.o or args.source.with_suffix('.pdf'))
