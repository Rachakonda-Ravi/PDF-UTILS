import getpass
import logging

from pathlib import Path
from datetime import datetime

try:
    import pymupdf as fitz   # PyMuPDF (new name)
except ImportError:
    import fitz                 # PyMuPDF (older versions)


# ==============================
# Configuration
# ==============================

BASE_DIR = Path(__file__).parent
OUTPUT_DIR = BASE_DIR / "output"

PAGE_SIZE = "a4"       # Output page size
FONT_SIZE = 11         # Base font size used when reflowing the EPUB


# --------------------------------------------------
# Logging
# --------------------------------------------------

def setup_logger():

    OUTPUT_DIR.mkdir(exist_ok=True)

    log_name = datetime.now().strftime("%d%m%Y_%H%M_EPUB_Log.txt")
    log_path = OUTPUT_DIR / log_name

    # FileHandler(encoding=...) works on Python 3.8+
    # (logging.basicConfig(encoding=...) needs 3.9+)
    handler = logging.FileHandler(log_path, encoding="utf-8")

    handler.setFormatter(
        logging.Formatter("%(asctime)s | %(message)s")
    )

    logger = logging.getLogger()
    logger.handlers.clear()
    logger.addHandler(handler)
    logger.setLevel(logging.INFO)

    return log_path


# --------------------------------------------------
# Input handling
# --------------------------------------------------

def clean_path(text):

    return text.strip().strip('"').strip("'")


def get_epub_files(user_input):
    """
    Accepts:
      - a single .epub file
      - several .epub files separated by commas
      - a folder containing .epub files
    """

    epubs = []

    for item in user_input.split(","):

        if not item.strip():
            continue

        path = Path(clean_path(item))

        if path.is_dir():

            found = sorted(
                f for f in path.iterdir()
                if f.is_file() and f.suffix.lower() == ".epub"
            )

            logging.info(
                f"Scanned folder: {path} ({len(found)} EPUB files)"
            )

            epubs.extend(found)

        elif path.is_file() and path.suffix.lower() == ".epub":

            epubs.append(path)

        else:

            print(f"Skipped (not an EPUB file or folder): {path}")

            logging.info(
                f"Skipped invalid input: {path}"
            )

    return epubs


# --------------------------------------------------
# Author selection
# --------------------------------------------------

def get_author_mode():

    print()
    print("Author options")
    print("1. Use author stored in the EPUB (fallback: username)")
    print("2. Use username as author")
    print("3. Enter author name")

    choice = input("Choose (1/2/3): ").strip()

    if choice == "2":
        return "user", getpass.getuser()

    if choice == "3":

        name = input("Enter author name: ").strip()

        if name:
            return "custom", name

        print("No name entered, using username instead")

        return "user", getpass.getuser()

    return "epub", None


# --------------------------------------------------
# Conversion
# --------------------------------------------------

def unique_output_path(name):

    output = OUTPUT_DIR / f"{name}.pdf"

    counter = 1

    while output.exists():

        output = OUTPUT_DIR / f"{name}_{counter}.pdf"
        counter += 1

    return output


def clean_toc(toc, page_count):
    """
    Make an EPUB table of contents safe for set_toc():
    - drops entries without a valid page
    - first entry must be level 1
    - a level may not jump more than one step deeper
    """

    cleaned = []
    previous = 0

    for level, title, page in toc:

        if page < 1 or page > page_count:
            continue

        level = max(1, min(level, previous + 1))

        cleaned.append(
            [level, (title or "").strip() or "Untitled", page]
        )

        previous = level

    return cleaned


def convert_epub_to_pdf(epub_path, author_mode, author_value):

    logging.info(f"Opening: {epub_path}")

    book = fitz.open(epub_path)

    try:

        if book.needs_pass:
            raise ValueError("EPUB is encrypted / password protected")

        # Reflow the EPUB into fixed A4 pages
        page_rect = fitz.paper_rect(PAGE_SIZE)

        book.layout(
            rect=page_rect,
            fontsize=FONT_SIZE
        )

        if book.page_count == 0:
            raise ValueError("No readable content found (empty or invalid EPUB)")

        meta = book.metadata or {}
        toc = clean_toc(book.get_toc(), book.page_count)

        title = (meta.get("title") or "").strip() or epub_path.stem

        if author_mode == "epub":

            author = (
                (meta.get("author") or "").strip()
                or getpass.getuser()
            )

        else:

            author = author_value

        logging.info(f"Pages after layout: {book.page_count}")
        logging.info(f"Bookmarks found: {len(toc)}")

        pdf_bytes = book.convert_to_pdf()

    finally:

        book.close()

    pdf = fitz.open("pdf", pdf_bytes)

    try:

        # Keep the EPUB's table of contents as PDF bookmarks
        if toc:

            try:
                pdf.set_toc(toc)

            except Exception as error:

                logging.info(
                    f"Bookmarks skipped: {error}"
                )

        pdf.set_metadata(
            {
                "title": title,
                "author": author
            }
        )

        output_file = unique_output_path(epub_path.stem)

        pdf.save(
            output_file,
            garbage=3,
            deflate=True
        )

        pages = pdf.page_count

    finally:

        pdf.close()

    logging.info(f"Created: {output_file} ({pages} pages)")

    return output_file, pages


# --------------------------------------------------
# Main
# --------------------------------------------------

def main():

    log_file = setup_logger()

    print("=" * 45)
    print("        EPUB TO PDF CONVERTER")
    print("=" * 45)

    print()
    print("Enter an EPUB file, a folder containing EPUB files,")
    print("or several paths separated by commas.")
    print()

    user_input = input("Enter path: ")

    epubs = get_epub_files(user_input)

    if not epubs:

        print()
        print("No EPUB files found")

        return

    author_mode, author_value = get_author_mode()

    logging.info("EPUB TO PDF STARTED")
    logging.info(f"Total EPUB files: {len(epubs)}")
    logging.info(f"Author mode: {author_mode}")

    print()

    success = 0
    failed = 0

    for index, epub in enumerate(epubs, 1):

        print(f"[{index}/{len(epubs)}] Converting: {epub.name}")

        try:

            output_file, pages = convert_epub_to_pdf(
                epub,
                author_mode,
                author_value
            )

            print(f"    Created: {output_file} ({pages} pages)")

            success += 1

        except Exception as error:

            print(f"    Failed: {error}")

            logging.info(
                f"FAILED: {epub} | {error}"
            )

            failed += 1

    logging.info(
        f"STATUS: {success} succeeded, {failed} failed"
    )

    print()
    print("Completed")
    print(f"Succeeded: {success}")
    print(f"Failed: {failed}")
    print(f"Output folder: {OUTPUT_DIR}")
    print(f"Log: {log_file}")


if __name__ == "__main__":

    main()
