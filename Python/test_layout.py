"""Exercise the installed Python entry point and shared DOCX writer."""
import subprocess
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from zipfile import ZipFile

import pymupdf
from docx import Document


class LayoutWordTest(unittest.TestCase):
    def test_editable_pages_and_art(self):
        with TemporaryDirectory() as tmp:
            src = Path(tmp) / 'book.pdf'
            dest = src.with_suffix('.docx')
            with pymupdf.open() as pdf:
                for n in range(1, 4):
                    page = pdf.new_page()
                    page.insert_text((64, 70), f'Chapter {n}')
                    page.insert_text((64, 100), f'Editable line {n}')
                    if n == 2:
                        page.draw_line((64, 120), (150, 120))
                pdf.save(src)
            subprocess.run([sys.executable, Path(__file__).with_name('pdf-to-docs.py'),
                            '--layout', src, '-o', dest], check=True)
            doc = Document(dest)
            rows = [p for p in doc.paragraphs if p.text]
            self.assertEqual([p.text for p in rows], [
                text for i in range(1, 4) for text in (f'Chapter {i}', f'Editable line {i}')
            ])
            self.assertTrue(all(p.style.name == 'Heading 1' for p in rows[::2]))
            self.assertEqual(sum(bool(p.paragraph_format.page_break_before)
                                 for p in doc.paragraphs), 2)
            rows[3].runs[-1].text = 'Edited'
            doc.save(dest)
            self.assertIn('Edited', [p.text for p in Document(dest).paragraphs])
            with ZipFile(dest) as bundle:
                self.assertEqual([p for p in bundle.namelist() if p.endswith('.png')],
                                 ['word/media/p2.png'])
                art = pymupdf.Pixmap(bundle.read('word/media/p2.png'))
                self.assertEqual(art.pixel(135, 195), (255, 255, 255))
                self.assertLess(art.pixel(135, 240)[0], 255)
