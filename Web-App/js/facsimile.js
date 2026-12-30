// Fixed-page DOCX. Each inline drawing is one point shorter than the page
// to leave room for Word's paragraph marker without adding a blank page.
export const wordMime='application/vnd.openxmlformats-officedocument.wordprocessingml.document'
export async function facsimile(file,out){
  const pdf=await import('../libs/pdf.min.mjs')
  pdf.GlobalWorkerOptions.workerSrc=new URL('../libs/pdf.worker.min.mjs',import.meta.url).href
  const doc=await pdf.getDocument({data:await file.arrayBuffer(),isEvalSupported:false}).promise
  const zip=new JSZip()
  const ns='http://schemas.openxmlformats.org/'
  const r=ns+'officeDocument/2006/relationships'
  const rel=ns+'package/2006/relationships'
  zip.file('[Content_Types].xml','<Types xmlns="'+ns+'package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="jpg" ContentType="image/jpeg"/><Override PartName="/word/document.xml" ContentType="'+wordMime+'.main+xml"/></Types>')
  zip.file('_rels/.rels','<Relationships xmlns="'+rel+'"><Relationship Id="root" Type="'+r+'/officeDocument" Target="word/document.xml"/></Relationships>')
  let body='',images='',section=''
  try{
    for(let i=1;i<=doc.numPages;i++){
      out.textContent='Rendering page '+i+' of '+doc.numPages
      const page=await doc.getPage(i)
      const {width,height}=page.getViewport({scale:1})
      const ratio=Math.min(1,1580/Math.max(width,height))
      const w=Math.round(width*20*ratio),h=Math.round(height*20*ratio)
      const view=page.getViewport({scale:Math.min(2,Math.sqrt(6000000/(width*height)))})
      const c=document.createElement('canvas')
      c.width=Math.ceil(view.width)
      c.height=Math.ceil(view.height)
      await page.render({canvasContext:c.getContext('2d'),viewport:view}).promise
      const blob=await new Promise(ok=>c.toBlob(ok,'image/jpeg',.92))
      if(!blob)throw Error('Image export failed on page '+i)
      zip.file('word/media/p'+i+'.jpg',await blob.arrayBuffer())
      c.width=0
      page.cleanup()
      images+='<Relationship Id="p'+i+'" Type="'+r+'/image" Target="media/p'+i+'.jpg"/>'
      const extent='cx="'+(w-20)*635+'" cy="'+(h-20)*635+'"'
      const props='<w:sectPr><w:type w:val="nextPage"/><w:pgSz w:w="'+w+'" w:h="'+h+'"/><w:pgMar w:top="0" w:right="0" w:bottom="0" w:left="0" w:header="0" w:footer="0" w:gutter="0"/></w:sectPr>'
      const para='<w:pPr><w:spacing w:before="0" w:after="0" w:line="'+(h-18)+'" w:lineRule="exact"/><w:rPr><w:sz w:val="2"/></w:rPr>'+(i<doc.numPages?props:'')+'</w:pPr>'
      section=props
      const drawing='<wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent '+extent+'/><wp:docPr id="'+i+'" name="Page '+i+'"/><a:graphic><a:graphicData uri="'+ns+'drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="'+i+'" name="Page '+i+'"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="p'+i+'"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext '+extent+'/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline>'
      body+='<w:p>'+para+'<w:bookmarkStart w:id="'+i+'" w:name="Page_'+i+'"/><w:r><w:rPr><w:sz w:val="2"/></w:rPr><w:drawing>'+drawing+'</w:drawing></w:r><w:bookmarkEnd w:id="'+i+'"/></w:p>'
    }
  }finally{await doc.destroy()}
  zip.file('word/_rels/document.xml.rels','<Relationships xmlns="'+rel+'">'+images+'</Relationships>')
  zip.file('word/document.xml','<w:document xmlns:w="'+ns+'wordprocessingml/2006/main" xmlns:r="'+r+'" xmlns:wp="'+ns+'drawingml/2006/wordprocessingDrawing" xmlns:a="'+ns+'drawingml/2006/main" xmlns:pic="'+ns+'drawingml/2006/picture"><w:body>'+body+section+'</w:body></w:document>')
  return zip.generateAsync({type:'blob',mimeType:wordMime})
}
