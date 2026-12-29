export async function extract(file,out){
  const pdf=await import('../libs/pdf.min.mjs')
  pdf.GlobalWorkerOptions.workerSrc=new URL('../libs/pdf.worker.min.mjs',import.meta.url).href
  const doc=await pdf.getDocument({data:await file.arrayBuffer(),isEvalSupported:false}).promise
  const pages=[]
  try{
    for(let i=1;i<=doc.numPages;i++){
      out.textContent='Reading page '+i+' of '+doc.numPages
      const page=await doc.getPage(i)
      const {items}=await page.getTextContent()
      pages.push(items.map(item=>item.str+(item.hasEOL?'\n':'')).join(''))
      page.cleanup()
    }
    return pages
  }finally{await doc.destroy()}
}

export async function parts(words,n,fontFile,out){
  if(!Number.isInteger(n)||n<1||Math.ceil(words.length/n)>5000) throw Error('Use a positive whole number producing at most 5,000 parts.')
  const bytes=fontFile?await fontFile.arrayBuffer():await (await fetch(new URL('../assets/Lato.ttf',import.meta.url))).arrayBuffer()
  const zip=new JSZip()
  for(let i=0;i<words.length;i+=n){
    const doc=await PDFLib.PDFDocument.create()
    doc.registerFontkit(fontkit)
    const font=await doc.embedFont(bytes,{subset:true})
    const supported=new Set(font.getCharacterSet())
    let page, y=0, line=[], width=0
    const space=font.widthOfTextAtSize(' ',11), widths=new Map()
    function flush(){
      if(y<56){page=doc.addPage([595,842]);y=782}
      page.drawText(line.join(' '),{font,size:11,x:56,y})
      y-=17
      line=[];width=0
    }
    for(let j=i;j<Math.min(i+n,words.length);j++){
      if(j%2000===0){
        out.textContent='Typesetting '+j.toLocaleString()+' / '+words.length.toLocaleString()
        await new Promise(resolve=>setTimeout(resolve,0))
      }
      const word=words[j]
      if(!widths.has(word)){
        for(const c of word) if(!supported.has(c.codePointAt(0))) throw Error('Choose a font supporting “'+c+'” or export plain text.')
        widths.set(word,font.widthOfTextAtSize(word,11))
      }
      const w=widths.get(word)
      if(w>483) throw Error('A word exceeds the page width. Export plain text instead.')
      if(width+w>483) flush()
      line.push(word)
      width+=w+space
    }
    if(line.length) flush()
    zip.file('part-'+String(i/n+1).padStart(4,'0')+'.pdf',await doc.save())
  }
  return zip.generateAsync({type:'blob'})
}

export async function wordFile(name,pages){
  const zip=new JSZip()
  const ns='http://schemas.openxmlformats.org/'
  zip.file('[Content_Types].xml','<Types xmlns="'+ns+'package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>')
  zip.file('_rels/.rels','<Relationships xmlns="'+ns+'package/2006/relationships"><Relationship Id="rId1" Type="'+ns+'officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>')
  function paragraph(text,size){
    const safe=text.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g,'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
    return '<w:p><w:r>'+(size?'<w:rPr><w:b/><w:sz w:val="'+size+'"/></w:rPr>':'')+'<w:t xml:space="preserve">'+safe.replace(/\r?\n/g,'</w:t><w:br/><w:t xml:space="preserve">')+'</w:t></w:r></w:p>'
  }
  const body=pages.map((text,i)=>paragraph('Page '+(i+1),28)+paragraph(text.trim()||'[No readable text found on this page]')).join('<w:p><w:r><w:br w:type="page"/></w:r></w:p>')
  zip.file('word/document.xml','<w:document xmlns:w="'+ns+'wordprocessingml/2006/main"><w:body>'+paragraph(name,40)+body+'</w:body></w:document>')
  return zip.generateAsync({type:'blob',compression:'DEFLATE'})
}
