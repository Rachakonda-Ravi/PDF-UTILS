import json
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
from zipfile import ZipFile
import pymupdf
from PIL import Image
from io import BytesIO

sys.path.insert(0, '../Python')
from page_tools import process, select

lines = json.loads(Path('cases.json').read_text(encoding='utf8'))['en']
for spec in ['0', '4', '1,1', '1-3', '1.5', '-1']:
    try:
        select(spec, 3, 'remove')
    except ValueError:
        continue
    raise AssertionError(spec)

with TemporaryDirectory() as folder:
    for mode in ['extract','remove','rotate','divide','png']:
        name = 'en-'+mode+('.zip' if mode in ('divide','png') else '.pdf')
        target = Path(folder)/name
        process(Path('en.pdf'),target,mode,'3-2,1' if mode=='extract' else '2',step=2)
        for path in (target,Path(name)):
            if mode == 'png':
                with ZipFile(path) as z:
                    assert z.namelist()==['page-0002.png']
                    image = Image.open(BytesIO(z.read(z.namelist()[0]))).convert('L')
                    assert image.width>1100 and image.getextrema()[0] < 80
            elif mode == 'divide':
                with ZipFile(path) as z:
                    docs = [pymupdf.open(stream=z.read(k),filetype='pdf') for k in z.namelist()]
                    assert list(map(len,docs))==[2,1]
                    assert [p.get_text().strip() for d in docs for p in d]==lines
            else:
                with pymupdf.open(path) as d:
                    expected={'extract':lines[::-1],'remove':lines[::2],'rotate':lines}[mode]
                    assert [p.get_text().strip() for p in d]==expected
                    if mode=='rotate':
                        assert [p.rotation for p in d]==[0,90,0]
        print(mode,'passed both implementations')
