"""Extract, remove, rotate, group or rasterize PDF pages."""
import argparse
from pathlib import Path
import re
from zipfile import ZipFile
import pymupdf


def select(spec, total, mode):
    if not spec and mode in ('png', 'rotate'):
        return list(range(total))
    result = {}
    for part in spec.split(','):
        match = re.fullmatch(r'([0-9]+)(?:\s*-\s*([0-9]+))?', part.strip())
        if not match:
            raise ValueError('Enter pages like 2,5-7')
        a, b = int(match[1]), int(match[2] or match[1])
        if min(a, b) < 1 or max(a, b) > total:
            raise ValueError(f'Choose pages between 1 and {total}')
        step = 1 if a <= b else -1
        for i in range(a, b+step, step):
            if i-1 in result:
                raise ValueError(f'Duplicate page {i}')
            result[i-1] = None
    if mode == 'remove' and len(result) == total:
        raise ValueError('Keep at least one page')
    return list(result)


def process(source, target, mode, spec='', degrees=90, step=1):
    with pymupdf.open(source) as doc:
        if not doc.is_pdf or doc.needs_pass:
            raise ValueError('Choose an unlocked PDF')
        if step < 1:
            raise ValueError('Group size must be positive')
        pages = select(spec, len(doc), mode) if mode != 'divide' else []
        from navigation import outline, remap
        source_toc = outline(doc) if mode in ('extract','remove','divide') else []
        if mode == 'rotate':
            for i in pages:
                page = doc[i]
                page.set_rotation((page.rotation+degrees) % 360)
        elif mode == 'extract':
            doc.select(pages)
            doc.set_toc(remap(source_toc,pages))
        elif mode == 'remove':
            excluded=set(pages)
            keep=[i for i in range(len(doc)) if i not in excluded]
            doc.delete_pages(pages)
            doc.set_toc(remap(source_toc,keep))
        elif mode in ('divide','png'):
            with ZipFile(target, 'x') as archive:
                if mode == 'png':
                    for i in pages:
                        page = doc[i]
                        if page.rect.width * page.rect.height * 4 > 32000000:
                            raise ValueError('Page exceeds image size limit')
                        archive.writestr(f'page-{i+1:04}.png', page.get_pixmap(dpi=144).tobytes('png'))
                else:
                    for i in range(0, len(doc), step):
                        with pymupdf.open() as part:
                            part.insert_pdf(doc, from_page=i, to_page=min(i+step,len(doc))-1)
                            part.set_toc(remap(source_toc,range(i,i+len(part))))
                            archive.writestr(f'part-{i//step+1:04}.pdf',part.tobytes(garbage=4))
            return
        else:
            raise ValueError('Unknown operation')
        data = doc.tobytes(garbage=4)
        with target.open('xb') as out:
            out.write(data)


if __name__ == '__main__':
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('mode', choices=['extract','remove','rotate','divide','png'])
    cli.add_argument('source',type=Path)
    cli.add_argument('--pages', default='')
    cli.add_argument('--degrees',type=int, choices=[90,180,270],default=90)
    cli.add_argument('--step',type=int,default=1)
    cli.add_argument('-o',type=Path)
    args = cli.parse_args()
    suffix = '.zip' if args.mode in ('divide','png') else '.pdf'
    target = args.o or args.source.with_name(args.source.stem+'-'+args.mode+suffix)
    process(args.source,target,args.mode,args.pages,args.degrees,args.step)
    print(target)
