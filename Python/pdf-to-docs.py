import os
import re
from pypdf import PdfReader
from docx import Document
from docx.oxml.ns import qn
from docx.oxml import OxmlElement
from indic import read_page

def clean_text(text):
    """
    Remove NULL bytes and ASCII control characters that XML (python-docx) cannot handle.
    Keeps standard whitespace like newlines (\n), carriage returns (\r), and tabs (\t).
    """
    if not text:
        return ""
    # Matches control characters excluding \t (0x09), \n (0x0A), \r (0x0D)
    return re.sub(r'[\x00-\x08\x0B\x0C\x0E-\x1F\x7F-\x84\x86-\x9F]', '', text)

def convert_pdf_to_doc():
    # Get the directory where this script is located
    script_dir = os.path.dirname(os.path.abspath(__file__))
    
    # Prompt user for the PDF file path
    pdf_path = input("Enter the path to the PDF file: ").strip(' "\'')
    
    if not os.path.exists(pdf_path):
        print(f"Error: File not found at '{pdf_path}'")
        return

    # Set output filename based on the PDF name
    pdf_name = os.path.splitext(os.path.basename(pdf_path))[0]
    output_docx_path = os.path.join(script_dir, f"{pdf_name}.docx")

    print("\nReading PDF and converting...")
    reader = PdfReader(pdf_path)
    import pymupdf
    from navigation import chapter
    with pymupdf.open(pdf_path) as source:
        styles = {(num,title.strip()):depth for depth,title,num in source.get_toc()}
    total_pages = len(reader.pages)
    print(f"Total pages detected: {total_pages}\n")

    face = input("Word font [Calibri, Arial, Times New Roman, Nirmala UI, default]: ").strip() or "Calibri"
    headings = input("Include title and page headings? [y/N] ").lower() == "y"
    doc = Document()
    if headings:
        doc.add_heading(clean_text(pdf_name), level=0)

    for i, page in enumerate(reader.pages, start=1):
        raw_text = read_page(page)
        cleaned_text = clean_text(raw_text)
        
        # Add heading for page indicator
        if headings:
            doc.add_heading(f"--- Page {i} ---", level=2)
        
        for line in (cleaned_text.splitlines() if cleaned_text.strip() else ["[No readable text found on this page]"]):
            depth = styles.get((i,line.strip())) or chapter(line)
            para = doc.add_heading("",level=min(9,depth+int(headings))) if depth else doc.add_paragraph()
            run = para.add_run(line)
            arabic = re.search(r"[\u0600-\u06ff]",cleaned_text)
            if re.match(r"^\W*[\u0600-\u06ff]",cleaned_text):
                run._r.getparent().get_or_add_pPr().append(OxmlElement("w:bidi"))
            if face.lower() != "default":
                run.font.name = face
                run._element.rPr.rFonts.set(qn("w:cs"), "Arial" if arabic else "Nirmala UI")
                run._element.rPr.rFonts.set(qn("w:eastAsia"), "Microsoft YaHei")

            
        # Insert a page break between PDF pages
        if i < total_pages:
            doc.add_page_break()
            
        # Dynamically updates on the same line in terminal/command prompt
        print(f"\rProcessing page {i}/{total_pages}...", end="", flush=True)

    doc.save(output_docx_path)
    print(f"\n\nDone! Saved output to: {output_docx_path}")

if __name__ == "__main__":
    import sys
    if len(sys.argv)>1:
        import argparse
        from pathlib import Path
        from page_images import save_pages
        parser=argparse.ArgumentParser()
        group=parser.add_mutually_exclusive_group(required=True)
        group.add_argument('--layout',type=Path)
        group.add_argument('--original',type=Path)
        parser.add_argument('-o',type=Path)
        args=parser.parse_args()
        if args.layout:
            from layout_word import save_layout
            save_layout(args.layout,args.o or args.layout.with_suffix('.layout.docx'))
        else:
            save_pages(args.original,args.o or args.original.with_suffix('.original.docx'))
    else:
        convert_pdf_to_doc()