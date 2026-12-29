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
    text = page.extract_text() or ""
    if re.search(r"[\x00\u0600-\u06ff\ufb50-\ufeff\u0900-\u097f\u0c00-\u0c7f]", text):
        if b"/ActualText" in page.get_contents().get_data():
            try:
                text = logical(page) or text
            except (KeyError, TypeError, ValueError, IndexError, AttributeError, ImportError):
                pass
    if "\x00" in text or "\ufffd" in text:
        raise ValueError("Unmapped characters. Use OCR or export a Unicode PDF.")
    return text
