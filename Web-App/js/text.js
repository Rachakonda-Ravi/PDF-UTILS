import {logicalText} from './indic.js'
export async function extract(file,out){
  const pdf=await import('../libs/pdf.min.mjs')
  pdf.GlobalWorkerOptions.workerSrc=new URL('../libs/pdf.worker.min.mjs',import.meta.url).href
  const doc=await pdf.getDocument({data:await file.arrayBuffer(),isEvalSupported:false}).promise
  const pages=[]
  let source
  try{
    for(let i=1;i<=doc.numPages;i++){
      out.textContent='Reading page '+i+' of '+doc.numPages
      const page=await doc.getPage(i)
      const {items}=await page.getTextContent({disableNormalization:true})
      let value=items.map(item=>item.str+(item.hasEOL?'\n':'')).join('')
      if(/[\u0600-\u06ff\ufb50-\ufeff\u0900-\u097f\u0c00-\u0c7f\u0000]/.test(value)){
        try{
          source??=await PDFLib.PDFDocument.load(await file.arrayBuffer())
          value=logicalText(source.getPage(i-1))??value
        }catch{ /* Unsupported stream. Keep the standard extraction. */ }
      }
      if(/[\u0000\ufffd]/.test(value)) throw Error('Unmapped text on page '+i+'. Use OCR or a Unicode PDF before converting.')
      pages.push(value)
      page.cleanup()
    }
    return pages
  }finally{await doc.destroy()}
}

export async function parts(words,n,fontFile,out){
  if(!Number.isInteger(n)||n<1||Math.ceil(words.length/n)>5000) throw Error('Use a positive whole number producing at most 5,000 parts.')
  const language=words.some(w=>/[\u0c00-\u0c7f]/.test(w))?'Telugu':words.some(w=>/[\u0900-\u097f]/.test(w))?'Devanagari':
    words.some(w=>/[\u0600-\u06ff]/.test(w))?'Arabic':
    words.some(w=>/[\u3400-\u9fff]/.test(w))?'Chinese':'Lato'
  const bytes=fontFile?await fontFile.arrayBuffer():await (await fetch(new URL('../assets/'+language+'.ttf',import.meta.url))).arrayBuffer()
  const zip=new JSZip()
  const shaped=language!=='Lato'
  let ctx,face
  if(shaped){
    face=new FontFace('Reader'+crypto.randomUUID().replaceAll('-',''),bytes)
    await face.load()
    document.fonts.add(face)
    const canvas=document.createElement('canvas')
    canvas.width=1190
    canvas.height=1684
    ctx=canvas.getContext('2d')
    ctx.scale(2,2)
    ctx.font='11px '+face.family
    if(language==='Arabic') ctx.direction='rtl'
  }
  try{
  for(let i=0;i<words.length;i+=n){
    const doc=await PDFLib.PDFDocument.create()
    // Canvas performs Indic shaping. The invisible layer maps the original
    // logical characters directly, avoiding reordered glyph extraction.
    doc.registerFontkit(!shaped?fontkit:{create(data){
      const base=fontkit.create(data)
      return new Proxy(base,{get(target,key){
        if(key==='layout') return text=>({glyphs:target.glyphsForString(text)})
        return target[key]
      }})
    }})
    const font=await doc.embedFont(bytes,{subset:true})
    const supported=new Set(font.getCharacterSet())
    let page, y=0, line=[], width=0
    const space=font.widthOfTextAtSize(' ',11), widths=new Map()
    async function paint(){
      if(!ctx||!page) return
      const image=await doc.embedPng(ctx.canvas.toDataURL())
      page.drawImage(image,{x:0,y:0,width:595,height:842})
      ctx.clearRect(0,0,595,842)
    }
    async function flush(){
      if(y<56){await paint();page=doc.addPage([595,842]);y=782}
      const text=line.join(' ')
      if(ctx) ctx.fillText(text,language==='Arabic'?539:56,842-y)
      page.drawText(language==='Arabic'?[...text].reverse().join(''):text,{font,size:11,x:56,y,opacity:shaped?0:1})
      y-=shaped?21:17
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
        widths.set(word,Math.max(ctx?.measureText(word).width||0,font.widthOfTextAtSize(word,11)))
      }
      const w=widths.get(word)
      if(w>483 && language==='Chinese'){
        if(line.length) await flush()
        let chunk=''
        for(const char of word){
          if(chunk && Math.max(ctx.measureText(chunk+char).width,font.widthOfTextAtSize(chunk+char,11))>483){
            line=[chunk]
            await flush()
            chunk=''
          }
          chunk+=char
        }
        line=[chunk]
        width=Math.max(ctx.measureText(chunk).width,font.widthOfTextAtSize(chunk,11))+space
        continue
      }
      if(w>483) throw Error('A word exceeds the page width. Export plain text instead.')
      if(width+w>483) await flush()
      line.push(word)
      width+=w+space
    }
    if(line.length) await flush()
    await paint()
    zip.file('part-'+String(i/n+1).padStart(4,'0')+'.pdf',await doc.save())
  }
  return zip.generateAsync({type:'blob'})
  }finally{if(face) document.fonts.delete(face)}
}

export async function wordFile(name,pages,font='Calibri',headings=true){
  const zip=new JSZip()
  const ns='http://schemas.openxmlformats.org/'
  zip.file('[Content_Types].xml','<Types xmlns="'+ns+'package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>')
  zip.file('_rels/.rels','<Relationships xmlns="'+ns+'package/2006/relationships"><Relationship Id="rId1" Type="'+ns+'officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>')
  function paragraph(text,size){
    const safe=text.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g,'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
    const rtl=/^[^\p{L}]*[\u0600-\u06ff]/u.test(text)
    const complex=/[\u0600-\u06ff]/.test(text)?'Arial':'Nirmala UI'
    const face=font?'<w:rFonts w:ascii="'+font+'" w:hAnsi="'+font+'" w:eastAsia="Microsoft YaHei" w:cs="'+complex+'"/>':''
    const props='<w:rPr>'+face+(size?'<w:b/><w:sz w:val="'+size+'"/><w:szCs w:val="'+size+'"/>':'')+'</w:rPr>'
    return '<w:p>'+(rtl?'<w:pPr><w:bidi/></w:pPr>':'')+'<w:r>'+props+'<w:t xml:space="preserve">'+safe.replace(/\r?\n/g,'</w:t><w:br/><w:t xml:space="preserve">')+'</w:t></w:r></w:p>'
  }
  const body=pages.map((text,i)=>(headings?paragraph('Page '+(i+1),28):'')+paragraph(text||'[No readable text found on this page]')).join('<w:p><w:r><w:br w:type="page"/></w:r></w:p>')
  zip.file('word/document.xml','<w:document xmlns:w="'+ns+'wordprocessingml/2006/main"><w:body>'+(headings?paragraph(name,40):'')+body+'</w:body></w:document>')
  return zip.generateAsync({type:'blob',compression:'DEFLATE'})
}
