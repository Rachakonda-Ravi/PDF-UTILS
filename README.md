# PDF Utils

A document workshop for the browser and Python. The original C image converters remain in [C](C/README.md).

The interface follows your system light or dark appearance, including changes while the page is open. Language support concerns document text. The interface remains in English.

Page operations use 1-based ranges without duplicates. These edits can invalidate signatures or discard document-level metadata and navigation. Removing a page is not secure redaction. The word splitter counts whitespace-separated tokens. For unspaced Chinese use page splitting for predictable boundaries. Arabic Word paragraphs use right-to-left direction and Arial, and Chinese uses Microsoft YaHei where available.

## Start locally

Use Python 3.11 or newer from the repository root. Install into a virtual environment.

```sh
python -m pip install -r Python/requirements.txt
python Python/serve.py
```

Open [the local workshop](http://127.0.0.1:8765/). The local server adds individual story downloads. The [GitHub Pages deployment](https://rachakonda-ravi.github.io/PDF-UTILS/) serves the static Web-App directory from main. Serve over HTTP for PDF.js modules, workers and local font loading.

## Utility audit

Before this change, three of six Python utilities had dedicated browser pages. All six now have browser workflows. There are now 18 paired tools.

| Tool | Python entry in Python/ | Web behavior |
|---|---|---|
| Images to PDF | img2pdf.py | Images, ZIP or folder tree, A4 or native dimensions, author and title |
| Merge PDFs | PDF_Merge.py | PDFs, ZIP or folders, sorting, optional linked contents and bookmarks |
| EPUB to PDF | epub2pdf.py | Multiple books, embedded or custom author, fonts and bookmarks |
| Scan to text | ocr.py | Recognize scans, review text and create TXT, DOCX or searchable PDF |
| Word to PDF | word_to_pdf.py | Reflow DOCX text with nested bookmarks |
| PDF to Word | pdf-to-docs.py | DOCX with page headings and page breaks |
| List subfolders | Folders_Scan.py | Comma-separated relative paths to visible direct subfolders |
| Rename by prefix | Folders_Rename.py | Preview and download a renamed ZIP copy of direct files or directories |
| Extract and reorder | page_tools.py extract | Page ranges in the requested order |
| Remove pages | page_tools.py remove | Save a new document without selected pages |
| Rotate pages | page_tools.py rotate | Turn selected pages clockwise |
| Split by pages | page_tools.py divide | Group pages in a ZIP with original layout |
| PDF to PNG | page_tools.py png | One image per selected page at 2× scale |
| Split by words | pdf_tools.py split | Numbered text-only PDFs in a ZIP |
| Count words | pdf_tools.py count | Page and word totals, blank-page warnings |
| PDF to text | pdf_tools.py text | Plain UTF-8 text |
| Download fiction | pdf_tools.py fiction | Single-work provider links or local EPUB/PDF downloads |
| Community queue | pdf_tools.py community | Deduplicated links from saved HTML pages |

Browser folder selection omits empty directories and hides absolute paths. Choose the parent folder even when supplying a subfolders.txt filter. Browsers use manually entered authors in place of operating-system usernames. Python prefix renaming modifies files in place. Use a backup first.

## Examples

```sh
python Python/page_tools.py extract book.pdf --pages 3-1,5
python Python/page_tools.py remove book.pdf --pages 2,4-6
python Python/page_tools.py rotate book.pdf --pages 1-3 --degrees 90
python Python/page_tools.py divide book.pdf --step 20
python Python/page_tools.py png book.pdf --pages 1,4
python Python/pdf_tools.py split book.pdf
python Python/pdf_tools.py split book.pdf -n 50000 -o smaller.zip --font reader.ttf
python Python/pdf_tools.py count book.pdf
python Python/pdf_tools.py text book.pdf
python Python/pdf_tools.py community page1.html page2.html -o stories.txt
python Python/pdf_tools.py fiction "https://www.fanfiction.net/s/STORY_ID/1" --format epub -o story.epub
python Python/pdf_tools.py fiction "https://archiveofourown.org/works/WORK_ID" --format pdf -o story.pdf
python -m unittest discover -s Python -v
```

Replace placeholder IDs with a public work you have permission to save. Each fiction command requests a single work. FanFiction.net links use [FicHub](https://fichub.net/api). AO3 downloads use the work’s public download menu. Login requirements, provider restrictions and author opt-outs may prevent downloads. No cookies or credentials are collected. Copy a listing page (Ctrl+A, Ctrl+C) and paste it into Community queue. Repeat for each listing page or import multiple saved HTML files. Copy with rich links intact or paste one full URL per line. Select a title to open the download tool with the canonical work ID. Back returns to your queue during the session. No bulk archiving or automatic cross-tab access.

## Word splitting

The default is 250,000 whitespace-separated words per part. This is a configurable reading target. AI context limits vary by model and tokenization. The last part can be shorter. Each export is capped at 5,000 files. Text is reflowed on A4 using Lato or a supplied TTF. Graphics, tables, links, columns and original typography are omitted. Check the extracted text for reading order and hyphenation. PDF.js and pypdf can extract different text from the same source. Image-only pages require OCR. Remove blank pages before splitting. Complex scripts may require additional shaping support.

## Dependencies

Browser dependencies are bundled. PDF.js 5.4.624 uses the [Apache license](Web-App/libs/pdfjs-LICENSE.txt). Lato uses the [SIL Open Font License](Web-App/assets/Lato-license.txt). The original pdf-lib, fontkit, Sortable and JSZip assets remain in Web-App/libs.

## Multilingual reading

PDF to Word and plain text support readable Unicode. For Chromium Identity-H PDFs, the converters use ActualText spans when possible to preserve logical Indic character order. In Word choose Calibri, Arial, Times New Roman, Nirmala UI or the application default. Common fonts use Nirmala UI for complex scripts when installed. Page headings are optional. This does not translate text or restore missing character maps.

The splitter selects bundled Noto Sans Telugu, Devanagari, Arabic or [Simplified Chinese](Web-App/assets/SC-license.txt) for those scripts and uses shaped page images with a searchable Unicode layer. For mixed alphabets, supply a font covering every character. Fonts are distributed under [OFL](Web-App/assets/Noto-license.txt). Verify unfamiliar PDFs, especially older non-Unicode fonts, unusual reading orders, combined scripts and scans.

### Repeat the multilingual tests

From the root, with Chrome, Nirmala UI, Node, playwright-core and Python requirements installed, run the following from an empty scratch folder inside this repository, one level below the root.

~~~sh
node ../tests/languages.cjs
python ../tests/verify.py
node ../tests/pages.cjs
python ../tests/pages.py
~~~

These tests generate eight three-page PDFs (English, French, Spanish, Russian, Arabic, Simplified Chinese, Telugu and Sanskrit) in Chrome, compare all page strings, inspect the actual Word runs and font fields, verify text copied out of the split archives and exercise pasted community links. The scratch folder receives all test documents.

## OCR and navigation

Open **Scan to text** for image-only PDFs. Choose the printed language, start recognition and review the text page by page. Adjust resolution or try automatic column detection for complex layouts. Corrections are included in the downloads. A searchable PDF keeps the page images with an invisible line-level text layer. Use upright image-only pages to avoid overlapping existing text. Selection boxes are approximate, especially after editing. OCR can misread punctuation and conjuncts even with high confidence.

The browser downloads the selected model from this site and runs it on your device. The Python CLI requires Node.js 20+ on PATH for the same bundled engine. No separate Tesseract install or API key is required. Use eng, tel, san, ara, chi_sim, fra, rus or spa. Python outputs TXT and DOCX plus an optional PDF. Use a fresh output prefix.

~~~sh
python Python/ocr.py scans.pdf --lang tel --searchable -o result
python Python/ocr.py book.pdf --lang san --layout auto --dpi 240 -o book-scan
python Python/pdf-to-docs.py --layout source.pdf -o editable-layout.docx
python Python/pdf-to-docs.py --original source.pdf -o page-images.docx
python Python/word_to_pdf.py story.docx -o chapters.pdf
~~~

**PDF to Word** offers three layouts. **Editable layout** places selectable Word paragraphs at the positions of printed lines and puts illustrations and rules behind them. Select it in the browser or use `--layout` with Node.js 22.12+ and the Python dependencies. Both use the same Word writer. Matching Lohit Telugu, Lohit Devanagari and Timmana fonts are embedded where detected (licenses in Web-App/assets). Other fonts may be substituted. This works best on horizontal, text-based pages. Word spacing can change, especially after edits. Tables retain drawn rules without becoming native Word cells. Text baked into images remains part of the image. Scanned pages require separate OCR.

**Editable text** prioritizes reflow. Editable mode uses Word heading styles when matching headings are available. Original pages places an image of each page in Word, including illustrations. Text in those images cannot be edited directly. The original-pages download can be large. Plain TXT has no fonts or graphics. For scans, run OCR separately.

**Word to PDF** reflows DOCX text and maps Title, Subtitle and heading levels to PDF bookmarks. Use the native Word export for illustrations, exact styling, tables and complex layouts. Open Bookmarks or Document outline in a PDF viewer, or View → Navigation Pane in Word. Merging preserves internal outline hierarchies under each source file. Extraction and splitting remap retained destinations. Word-count splits approximate destinations by matching lines or page starts. Chapter detection is heuristic for untagged documents. External targets and unusual PDF actions may not carry over. Image collections use image names. TXT and PNG do not have an outline pane.

The OCR assets in Web-App/ocr include the LSTM build from [tesseract.js-core 6.1.2](https://www.npmjs.com/package/tesseract.js-core/v/6.1.2) and eight [tessdata_best](https://github.com/tesseract-ocr/tessdata_best) language files under the [Apache 2.0 license](Web-App/ocr/LICENSE.txt).

### Additional regression checks

After the language tests, run these in the same disposable scratch folder. The scan generator rasterizes the synthetic pages, with extra dense Telugu and Sanskrit examples. The verification scripts compare all page text, rendered scan pixels and internal destinations.

~~~sh
python ../tests/make_book.py
node ../tests/navigation.cjs
python ../tests/check_book.py
python ../tests/scans.py
node ../tests/ocr.cjs
python ../tests/check_scans.py
~~~
