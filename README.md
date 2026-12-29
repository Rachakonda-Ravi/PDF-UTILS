# PDF Utils

A document workshop for the browser and Python. The original C image converters remain in [C](C/README.md).

## Start locally

Use Python 3.11 or newer from the repository root. Install into a virtual environment.

```sh
python -m pip install -r Python/requirements.txt
python Python/serve.py
```

Open [the local workshop](http://127.0.0.1:8765/). The local server adds individual story downloads. The [GitHub Pages deployment](https://rachakonda-ravi.github.io/PDF-UTILS/) serves the static Web-App directory from main. Serve over HTTP for PDF.js modules, workers and local font loading.

## Utility audit

Before this change, three of six Python utilities had dedicated browser pages. All six now have browser workflows. Five additional tools share the Python CLI in [pdf_tools.py](Python/pdf_tools.py).

| Tool | Python entry in Python/ | Web behavior |
|---|---|---|
| Images to PDF | img2pdf.py | Images, ZIP or folder tree, A4 or native dimensions, author and title |
| Merge PDFs | PDF_Merge.py | PDFs, ZIP or folders, sorting, optional linked contents and bookmarks |
| EPUB to PDF | epub2pdf.py | Multiple books, embedded or custom author, fonts and bookmarks |
| PDF to Word | pdf-to-docs.py | DOCX with page headings and page breaks |
| List subfolders | Folders_Scan.py | Comma-separated relative paths to visible direct subfolders |
| Rename by prefix | Folders_Rename.py | Preview and download a renamed ZIP copy of direct files or directories |
| Split by words | pdf_tools.py split | Numbered text-only PDFs in a ZIP |
| Count words | pdf_tools.py count | Page and word totals, blank-page warnings |
| PDF to text | pdf_tools.py text | Plain UTF-8 text |
| Download fiction | pdf_tools.py fiction | Single-work provider links or local EPUB/PDF downloads |
| Community queue | pdf_tools.py community | Deduplicated links from saved HTML pages |

Browser folder selection omits empty directories and hides absolute paths. Choose the parent folder even when supplying a subfolders.txt filter. Browsers use manually entered authors in place of operating-system usernames. Python prefix renaming modifies files in place. Use a backup first.

## Examples

```sh
python Python/pdf_tools.py split book.pdf
python Python/pdf_tools.py split book.pdf -n 50000 -o smaller.zip --font reader.ttf
python Python/pdf_tools.py count book.pdf
python Python/pdf_tools.py text book.pdf
python Python/pdf_tools.py community page1.html page2.html -o stories.txt
python Python/pdf_tools.py fiction "https://www.fanfiction.net/s/STORY_ID/1" --format epub -o story.epub
python Python/pdf_tools.py fiction "https://archiveofourown.org/works/WORK_ID" --format pdf -o story.pdf
python -m unittest discover -s Python -v
```

Replace placeholder IDs with a public work you have permission to save. Each fiction command requests a single work. FanFiction.net links use [FicHub](https://fichub.net/api). AO3 downloads use the work’s public download menu. Login requirements, provider restrictions and author opt-outs may prevent downloads. No cookies or credentials are collected. Community pages must be saved individually in a browser. The queue covers only the supplied HTML and does not bulk-download stories.

## Word splitting

The default is 250,000 whitespace-separated words per part. This is a configurable reading target. AI context limits vary by model and tokenization. The last part can be shorter. Each export is capped at 5,000 files. Text is reflowed on A4 using Lato or a supplied TTF. Graphics, tables, links, columns and original typography are omitted. Check the extracted text for reading order and hyphenation. PDF.js and pypdf can extract different text from the same source. Image-only pages require OCR. Remove blank pages before splitting. Complex scripts may require additional shaping support.

## Dependencies

Browser dependencies are bundled. PDF.js 5.4.624 uses the [Apache license](Web-App/libs/pdfjs-LICENSE.txt). Lato uses the [SIL Open Font License](Web-App/assets/Lato-license.txt). The original pdf-lib, fontkit, Sortable and JSZip assets remain in Web-App/libs.
