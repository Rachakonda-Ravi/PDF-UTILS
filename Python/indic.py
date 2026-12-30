"""Recover logical text from Chromium Identity-H PDFs with ActualText."""
import re


def logical(page):
    from pypdf._cmap import get_encoding

    reverse = None
    spans = []
    result = []
    baseline = None
    fonts = page["/Resources"]["/Font"]
    tables = {}
    table = None
    for args, op in page.get_contents().operations:
        if op == b"BDC":
            if spans or "/ActualText" not in args[1]:
                return None
            spans.append(str(args[1]["/ActualText"]))
        elif op == b"BMC" and args[0] == "/ReversedChars":
            reverse = len(result)
        elif op == b"EMC" and not spans and reverse is not None:
            result[reverse:] = reversed(result[reverse:])
            reverse = None
        elif op == b"EMC":
            result.append(spans.pop())
        elif op == b"Tf":
            key = args[0]
            if key not in tables:
                if fonts[key]["/Encoding"] != "/Identity-H":
                    return None
                tables[key] = get_encoding(fonts[key])[1]
            table = tables[key]
        elif op == b"Tm":
            y = float(args[-1])
            if result and baseline is not None and abs(y-baseline) > 2:
                result.append("\n")
            baseline = y
        elif op == b"Tj" and not spans:
            data = args[0].original_bytes
            result.extend(table[c] for c in data.decode("utf-16-be"))
        elif op in (b"TJ", b"Do", b"BMC", b"'", b'"', b"T*"):
            return None
    return None if spans else "".join(result)


def read_page(page):
    content = page.get_contents()
    if content is not None and b"/ActualText" in content.get_data() and b"TJ" in content.get_data():
        try:
            recovered = positioned(page)
            if recovered:
                return recovered
        except (KeyError, TypeError, ValueError, IndexError, AttributeError, ImportError):
            pass
    text = page.extract_text() or ""
    if re.search(r"[\x00\u0600-\u06ff\ufb50-\ufeff\u0900-\u097f\u0c00-\u0c7f]", text):
        if b"/ActualText" in page.get_contents().get_data():
            try:
                text = logical(page) or text
            except (KeyError, TypeError, ValueError, IndexError, AttributeError, ImportError):
                pass
    if "\x00" in text or "\ufffd" in text:
        raise ValueError("Unmapped characters. Use OCR or export a Unicode PDF.")
    return text.rstrip("\n")

def positioned(page, layout=None):
    """Reassemble one-byte subset text with separate space runs and ActualText."""
    from pypdf._cmap import get_encoding
    fonts=page["/Resources"]["/Font"]
    tables={}
    lines={}
    color="000000"
    state=[]
    bold=italic=False
    actual=None
    claimed=False
    for args,op in page.get_contents().operations:
        if op==b"q":
            state.append((color,bold))
        elif op==b"Q" and state:
            color,bold=state.pop()
        elif op==b"rg":
            color="".join(f"{int(c*255+.5):02x}" for c in args)
        elif op==b"Tr":
            bold=args[0]==2
        elif op==b"BT":
            italic=False
            x=y=0
        elif op==b"Tf":
            key,size=args
            if key not in tables:
                f=fonts[key]
                if f["/Subtype"]!="/TrueType":
                    return None
                tables[key]=(get_encoding(f)[1],f["/Widths"],f["/FirstChar"])
            table,widths,first=tables[key]
        elif op==b"Tm":
            x,y=args[-2:]
            italic=bool(args[2])
        elif op==b"Td":
            x+=args[0]
            y+=args[1]
        elif op==b"BDC":
            actual=str(args[1]["/ActualText"])
            claimed=False
        elif op==b"EMC":
            actual=None
        elif op in (b"TJ",b"Tj"):
            for value in (args[0] if op==b"TJ" else args):
                if isinstance(value,(int,float)):
                    x-=value*size/1000
                    continue
                for code in value.original_bytes:
                    width=widths[code-first]*size/1000
                    text=table[chr(code)] if actual is None else ("" if claimed else actual)
                    if text:
                        base=next((b for b in lines if abs(b-y)<size*.35),y)
                        lines.setdefault(base,[]).append((x,text,width,str(fonts[key]["/BaseFont"]),size,color,bold,italic))
                    claimed=True
                    x+=width
        elif op in (b"'",b'"',b"T*",b"TD",b"BMC"):
            return None
    result=[]
    previous=None
    for base in sorted(lines,reverse=True):
        if previous is not None and previous-base>34:
            result.append("")
        previous=base
        line=""
        right=float("-inf")
        if layout is not None:
            fields=("x","value","width","name","size","color","bold","italic")
            layout.append({"y":base,"items":[dict(zip(fields,v)) for v in lines[base]]})
        for left,text,width,*_ in sorted(lines[base],key=lambda item:item[0]):
            if left-right>32 and line and not line[-1].isspace() and not text[0].isspace():
                line+=" "
            line+=text
            right=max(right,left+width)
        result.append(line.strip())
    return "\n".join(result)
