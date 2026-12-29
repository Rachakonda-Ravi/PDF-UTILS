from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch, Mock
from zipfile import ZipFile

import pymupdf
from pdf_tools import download, listing, split, story


class Tools(unittest.TestCase):
    def setUp(self):
        folder = TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.path = Path(folder.name) / "out.zip"

    def test_exact(self):
        split(["One two three four", "five six seven"], 3, self.path)
        with ZipFile(self.path) as z:
            chunks = []
            for name in z.namelist():
                with pymupdf.open(stream=z.read(name), filetype="pdf") as doc:
                    chunks.append(doc[0].get_text().split())
        self.assertEqual(chunks, [["One","two","three"],["four","five","six"],["seven"]])
        with self.assertRaises(FileExistsError):
            split(["again"], 1, self.path)

    def test_limits(self):
        for pages, n in [([" "], 1), (["one"], 0), (["a "*5001], 1)]:
            with self.assertRaises(ValueError):
                split(pages, n, self.path)
            self.assertFalse(self.path.exists())

    def test_listing(self):
        self.path.write_text('<a href="/s/42/1">A</a><a href="/s/42/2">B</a>')
        self.assertEqual(listing([self.path]), ["https://www.fanfiction.net/s/42"])
        self.assertIsNone(story("https://example.com/s/42"))

    @patch("pdf_tools.requests.Session")
    def test_providers(self, session):
        get = session.return_value.get
        first = Mock(status_code=200)
        first.json.return_value = {"urls":{"pdf":"/cache/test.pdf"}}
        get.side_effect = [first, Mock(status_code=200,content=b"%PDF-test"),
                           Mock(status_code=200,content=b'<li class="download"><a href="/downloads/1/a.epub">epub</a></li>'),
                           Mock(status_code=200,content=b"PK\x03\x04test")]
        download("https://www.fanfiction.net/s/1", "pdf", self.path)
        download("https://archiveofourown.org/works/1", "epub", self.path.with_suffix(".epub"))
        self.assertEqual(get.call_args_list[1].args[0], "https://fichub.net/cache/test.pdf")
        self.assertEqual(get.call_args.args[0], "https://archiveofourown.org/downloads/1/a.epub")


if __name__ == "__main__":
    unittest.main()
