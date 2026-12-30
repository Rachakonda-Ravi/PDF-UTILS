from pathlib import Path
import pymupdf as f
for l in ['te','sa','en','ar','ru','fr','es','zh']:
    with f.open(l+'.pdf') as doc, f.open() as out:
        for i,page in enumerate(doc):
            clip=f.Rect(0,0,595,150)
            pix=page.get_pixmap(dpi=300,clip=clip,colorspace=f.csGRAY)
            pix.save(f'{l}{i}.png')
            out.new_page(width=595,height=150).insert_image(clip,pixmap=pix)
        out.save('scan-'+l+'.pdf',deflate=True)

for lang in ['te','sa']:
    with f.open('scan-'+lang+'.pdf') as src, f.open() as out:
        page=out.new_page()
        for i,source in enumerate(src):
            pix=source.get_pixmap(dpi=300,clip=f.Rect(0,32,595,70))
            page.insert_image(f.Rect(0,38*i,595,38*i+38),pixmap=pix)
        out.save(lang+'-lines.pdf',deflate=True)
