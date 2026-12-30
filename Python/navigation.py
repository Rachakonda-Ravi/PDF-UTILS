"""Page destinations use one-based numbering in PyMuPDF tables of contents."""
import re


def chapter(text):
    pattern = r"^(?:(?:chapter|part|book|section|chapitre|capítulo|глава|часть|الفصل|الباب|అధ్యాయం|अध्यायः?)\s+\S+|第.{1,12}[章节部卷]|prologue\b|epilogue\b)"
    return int(len(text)<=150 and bool(re.match(pattern,text.strip(),re.I)))


def outline(doc):
    rows = []
    for level,title,num,dest in doc.get_toc(simple=False):
        if 1<=num<=len(doc):
            point = dest.get("to")
            rows.append([level,title,num,point.y if hasattr(point,"y") else 0])
    if not rows:
        for idx,page in enumerate(doc):
            for block in page.get_text("dict",flags=0)["blocks"]:
                for line in block.get("lines",[]):
                    text="".join(span["text"] for span in line["spans"]).strip()
                    if chapter(text):
                        rows.append([1,text,idx+1,line["bbox"][1]])
    return rows


def remap(rows, indices, offset=0, depth=0):
    pages={page+1:i+1+offset for i,page in enumerate(indices)}
    result=[]
    last=0
    for level,title,num,y in rows:
        if num in pages:
            last=min(last+1,level)
            result.append([depth+last,title,pages[num],y])
    return result
