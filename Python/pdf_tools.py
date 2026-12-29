"""Local PDF text utilities and reading-list tools."""
import argparse
from pathlib import Path
import re
from urllib.parse import urljoin, urlparse
from zipfile import ZipFile, ZIP_DEFLATED

from bs4 import BeautifulSoup
from pypdf import PdfReader
import requests

CLIENT = "PDF-Utils/2.0 (+https://github.com/Rachakonda-Ravi/PDF-UTILS)"
FONT = Path(__file__).resolve().parent / "Lato.ttf"
if not FONT.exists():
    FONT = FONT.parent.parent / "Web-App/assets/Lato.ttf"


def pages(path):
    return [page.extract_text() or "" for page in PdfReader(path).pages]


def render(words, font_path=FONT):
    from io import BytesIO
    from reportlab.pdfbase import pdfmetrics
    from reportlab.pdfbase.ttfonts import TTFont
    from reportlab.pdfgen.canvas import Canvas

    font = TTFont("Reader", str(font_path))
    pdfmetrics.registerFont(font)
    buf = BytesIO()
    doc = Canvas(buf, pagesize=(595, 842))
    y, line, width = 782, [], 0
    for word in [*words, None]:
        size = pdfmetrics.stringWidth(word or "", "Reader", 11)
        if word and any(ord(c) not in font.face.charWidths for c in word):
            raise ValueError("Unsupported character. Supply a matching --font TTF.")
        if size > 483:
            raise ValueError("A word exceeds the page width. Use text export.")
        if line and (word is None or width + size > 483):
            if y < 56:
                doc.showPage()
                y = 782
            doc.setFont("Reader", 11)
            doc.drawString(56, y, " ".join(line))
            line, width, y = [], 0, y - 17
        line.append(word)
        width += size + pdfmetrics.stringWidth(" ", "Reader", 11)
    doc.save()
    return buf.getvalue()


def split(texts, n, out, font=FONT):
    if n < 1:
        raise ValueError("Words per part must be positive.")
    if not texts or any(not t.strip() for t in texts):
        raise ValueError("Empty or unreadable page. Check for scans or blank pages first.")
    words = " ".join(texts).split()
    if (len(words) + n - 1) // n > 5000:
        raise ValueError("Choose a larger limit for at most 5,000 parts.")
    with ZipFile(out, "x", ZIP_DEFLATED) as archive:
        try:
            for i in range(0, len(words), n):
                archive.writestr(f"part-{i//n+1:04}.pdf", render(words[i:i+n], font))
        except Exception:
            archive.close()
            Path(out).unlink()
            raise


def story(url):
    parsed = urlparse(urljoin("https://www.fanfiction.net/", url))
    if parsed.scheme in ("http", "https"):
        for host, prefix in [("fanfiction.net", "s"), ("archiveofourown.org", "works")]:
            if parsed.hostname in (host, "www."+host, "m."+host):
                match = re.match(rf"/{prefix}/([0-9]+)(?:/|$)", parsed.path)
                if match:
                    return f"https://{host if prefix=='works' else 'www.'+host}/{prefix}/{match[1]}"


def listing(files):
    links = {}
    for file in files:
        for a in BeautifulSoup(file.read_bytes(), "html.parser").select("a[href]"):
            url = story(a["href"])
            if url:
                links[url] = None
    return list(links)


def download(url, fmt, out):
    url = story(url)
    if not url:
        raise ValueError("Supply a FanFiction.net story or AO3 work URL.")
    session = requests.Session()
    session.headers["User-Agent"] = CLIENT

    def get(link, **kwargs):
        response = session.get(link, timeout=60, allow_redirects=False, **kwargs)
        if response.status_code != 200:
            raise ValueError(f"Provider returned {response.status_code}. Open the work manually.")
        return response

    if "archiveofourown.org" in url:
        soup = BeautifulSoup(get(url).content, "html.parser")
        anchor = soup.select_one(f'li.download a[href*=".{fmt}"]')
        if not anchor:
            raise ValueError("No public download link. Use AO3 in your browser.")
        link = urljoin(url, anchor["href"])
    else:
        data = get("https://fichub.net/api/v0/epub", params={"q": url}).json()
        if data.get("err") or not data.get("urls", {}).get(fmt):
            raise ValueError("FicHub could not export the story.")
        link = urljoin("https://fichub.net/", data["urls"][fmt])
    if urlparse(link).hostname not in ("fichub.net", "archiveofourown.org") or not link.startswith("https://"):
        raise ValueError("Unexpected download host.")
    content = get(link).content
    if not content.startswith(b"%PDF-" if fmt == "pdf" else b"PK\x03\x04"):
        raise ValueError("No valid download returned.")
    with out.open("xb") as f:
        f.write(content)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("tool", choices=["split", "text", "count", "community", "fiction"])
    parser.add_argument("source", nargs="+")
    parser.add_argument("-n", type=int, default=250000)
    parser.add_argument("--font", type=Path, default=FONT)
    parser.add_argument("--format", choices=["epub", "pdf"], default="epub")
    parser.add_argument("-o", type=Path)
    args = parser.parse_args()
    if args.tool != "community" and len(args.source) != 1:
        parser.error("Choose one source.")
    if args.tool == "fiction":
        return download(args.source[0], args.format, args.o or Path("story."+args.format))
    if args.tool == "community":
        links = listing(map(Path, args.source))
        if not links:
            parser.error("No story links found.")
        with (args.o or Path("stories.txt")).open("x", encoding="utf8") as f:
            f.write("\n".join(links))
        return
    path = Path(args.source[0])
    texts = pages(path)
    print(len(texts), "pages,", sum(len(t.split()) for t in texts), "words,",
          sum(not t.strip() for t in texts), "pages without text")
    if args.tool == "split":
        split(texts, args.n, args.o or path.with_suffix(".parts.zip"), args.font)
    elif args.tool == "text":
        with (args.o or path.with_suffix(".txt")).open("x", encoding="utf8") as f:
            f.write("\n\n".join(texts))


if __name__ == "__main__":
    main()
