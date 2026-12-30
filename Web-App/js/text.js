import {logicalText} from './indic.js'
import {chapter,hierarchy,readOutline} from './navigation.js'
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
    pages.outline=await readOutline(doc)
    if(!pages.outline.length){
      // Index lines with dot leaders and printed destination numbers.
      const targets=new Map()
      for(const line of pages.slice(0,12).join('\n').split('\n')){
        const row=line.match(/^\s*(.{2,140}?)\s*(?:…|\.{3,})\s*(\d+)\s*$/)
        if(row&&Number(row[2])<=pages.length)targets.set(Number(row[2])-1,row[1])
      }
      if(targets.size>=3)for(const [page,title] of targets){
        const normal=s=>s.replace(/\s+/g,'')
        const found=pages[page]?.split('\n').find(s=>normal(s).startsWith(normal(title))||(/^\d+\./.test(title)&&normal(s).startsWith(title.match(/^\d+\./)[0])))
        if(found)pages.outline.push({title:found.trim(),level:1,dest:{page}})
      }
    }
    pages.marks=[]
    let index=0
    pages.forEach((text,page)=>{
      const rows=pages.outline.filter(r=>r.dest.page===page)
      const used=new Set()
      for(const line of text.split(/\r?\n/)){
        const row=rows.find(r=>!used.has(r)&&r.title.trim()===line.trim())
        if(row) used.add(row)
        const level=row?.level||chapter(line)
        if(level)pages.marks.push({index,title:line.trim(),level})
        index+=line.match(/\S+/gu)?.length||0
      }
      const start=index-(text.match(/\S+/gu)?.length||0)
      for(const row of rows)if(!used.has(row))pages.marks.push({index:start,title:row.title,level:row.level})
    })
    return pages
  }finally{await doc.destroy()}
}

export async function parts(words,n,fontFile,out,marks=[]){
  if(!Number.isInteger(n)||n<1||Math.ceil(words.length/n)>5000) throw Error('Use a positive whole number producing at most 5,000 parts.')
  const language=words.some(w=>/[\u0c00-\u0c7f]/.test(w))?'Telugu':words.some(w=>/[\u0900-\u097f]/.test(w))?'Devanagari':
    words.some(w=>/[\u0600-\u06ff]/.test(w))?'Arabic':
    words.some(w=>/[\u3400-\u9fff]/.test(w))?'Chinese':'Lato'
  const bytes=fontFile?await fontFile.arrayBuffer():await (await fetch(new URL('../assets/'+language+'.ttf',import.meta.url))).arrayBuffer()
  const byIndex=new Map()
  for(const mark of marks){
    if(!byIndex.has(mark.index))byIndex.set(mark.index,[])
    byIndex.get(mark.index).push(mark)
  }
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
    const bookmarks=[]
    let heading=0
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
      if(heading)page.drawLine({start:{x:47,y:y-2},end:{x:47,y:y+10},thickness:2,color:PDFLib.rgb(0,0.4,0.35)})
      page.drawText(language==='Arabic'?[...text].reverse().join(''):text,{font,size:11,x:56,y,opacity:shaped?0:1})
      y-=shaped?21:17
      line=[];width=0
    }
    for(let j=i;j<Math.min(i+n,words.length);j++){
      if(j%2000===0){
        out.textContent='Typesetting '+j.toLocaleString()+' / '+words.length.toLocaleString()
        await new Promise(resolve=>setTimeout(resolve,0))
      }
      const starts=byIndex.get(j)
      if(starts){
        if(line.length)await flush()
        if(starts[0].paragraph&&y>56)y-=8
        heading=starts[0].paragraph?starts[0].level:0
        if(heading&&y<106)y=0
        for(const mark of starts)if(mark.level)bookmarks.push({
          ...mark,dest:{page:y<56?doc.getPageCount():doc.getPageCount()-1,y:y<56?782:y}
        })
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
    if(bookmarks.length)epubAddOutline(doc,hierarchy(bookmarks),Infinity)
    zip.file('part-'+String(i/n+1).padStart(4,'0')+'.pdf',await doc.save())
  }
  return zip.generateAsync({type:'blob'})
  }finally{if(face) document.fonts.delete(face)}
}

export async function wordFile(name,pages,font='Calibri',headings=true,outline=[]){
  const zip=new JSZip()
  const ns='http://schemas.openxmlformats.org/'
  zip.file('[Content_Types].xml','<Types xmlns="'+ns+'package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>')
  zip.file('_rels/.rels','<Relationships xmlns="'+ns+'package/2006/relationships"><Relationship Id="rId1" Type="'+ns+'officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>')
  const styles=Array.from({length:9},(_,i)=>'<w:style w:type="paragraph" w:styleId="Heading'+(i+1)+'"><w:name w:val="heading '+(i+1)+'"/><w:qFormat/><w:pPr><w:outlineLvl w:val="'+i+'"/></w:pPr></w:style>').join('')
  zip.file('word/styles.xml','<w:styles xmlns:w="'+ns+'wordprocessingml/2006/main">'+'<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>'+styles+'</w:styles>')
  zip.file('word/_rels/document.xml.rels','<Relationships xmlns="'+ns+'package/2006/relationships"><Relationship Id="rStyles" Type="'+ns+'officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>')
  function paragraph(text,size,level=0){
    const safe=text.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g,'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
    const rtl=/^[^\p{L}]*[\u0600-\u06ff]/u.test(text)
    const complex=/[\u0600-\u06ff]/.test(text)?'Arial':'Nirmala UI'
    const face=font?'<w:rFonts w:ascii="'+font+'" w:hAnsi="'+font+'" w:eastAsia="Microsoft YaHei" w:cs="'+complex+'"/>':''
    const props='<w:rPr>'+face+(size?'<w:b/><w:sz w:val="'+size+'"/><w:szCs w:val="'+size+'"/>':'')+'</w:rPr>'
    const depth=Math.min(9,level)
    const style=depth?'<w:pStyle w:val="Heading'+depth+'"/>':''
    const outlineLevel=depth?'<w:outlineLvl w:val="'+(depth-1)+'"/>':''
    return '<w:p><w:pPr>'+style+(rtl?'<w:bidi/>':'')+outlineLevel+'</w:pPr>'+'<w:r>'+props+'<w:t xml:space="preserve">'+safe.replace(/\r?\n/g,'</w:t><w:br/><w:t xml:space="preserve">')+'</w:t></w:r></w:p>'
  }
  const body=pages.map((text,i)=>(headings?paragraph('Page '+(i+1),28,1):'')+(text||'[No readable text found on this page]').split(/\r?\n/).map(line=>{
    const level=outline.find(row=>row.dest.page===i&&row.title.trim()===line.trim())?.level||chapter(line)
    return paragraph(line,level?28:0,level&&headings?level+1:level)
  }).join('')).join('<w:p><w:r><w:br w:type="page"/></w:r></w:p>')
  zip.file('word/document.xml','<w:document xmlns:w="'+ns+'wordprocessingml/2006/main"><w:body>'+(headings?paragraph(name,40,1):'')+body+'</w:body></w:document>')
  return zip.generateAsync({type:'blob',compression:'DEFLATE',mimeType:'application/vnd.openxmlformats-officedocument.wordprocessingml.document'})
}
