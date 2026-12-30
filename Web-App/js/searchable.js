import {chapter,hierarchy,outlineFromFile} from './navigation.js'

export async function searchable(file,lang,rows,texts){
  const doc=await PDFLib.PDFDocument.load(await file.arrayBuffer())
  const name=({ara:'Arabic',chi_sim:'Chinese',tel:'Telugu',san:'Devanagari'})[lang]||'Lato'
  const bytes=await (await fetch(new URL('../assets/'+name+'.ttf',import.meta.url))).arrayBuffer()
  doc.registerFontkit({create(data){
    const base=fontkit.create(data)
    return new Proxy(base,{get(target,key){
      if(key==='layout')return text=>({glyphs:target.glyphsForString(text)})
      return target[key]
    }})
  }})
  const font=await doc.embedFont(bytes,{subset:true})
  const chars=new Set(font.getCharacterSet())
  const outline=await outlineFromFile(file,false)
  const extra=[]
  rows.forEach(({boxes},i)=>{
    const page=doc.getPage(i)
    const {width,height,x:left,y:bottom}=page.getCropBox()
    if(page.getRotation().angle%360)throw Error('Normalize rotated pages before adding a search layer.')
    const lines=texts[i].split('\n').filter(s=>s.trim())
    let found=false
    lines.forEach((line,j)=>{
      const [x,y,w,h]=boxes[j]||[.05,.05+.9*j/lines.length,.9,.9/lines.length]
      const value=lang==='ara'?[...line].reverse().join(''):line
      for(const c of value)if(!chars.has(c.codePointAt(0)))throw Error('Search font lacks “'+c+'”. Use TXT or Word to preserve all characters.')
      const size=Math.min(height*h*.9,width*w/Math.max(.01,font.widthOfTextAtSize(value,1)))
      page.drawText(value,{x:left+x*width,y:bottom+height*(1-y-.8*h),size,font,opacity:0})
      if(chapter(line)){
        extra.push({level:1,title:line,dest:{page:i,y:bottom+height*(1-y)}})
        found=true
      }
    })
    if(!found)extra.push({level:1,title:'Page '+(i+1),dest:{page:i,y:bottom+height}})
  })
  epubAddOutline(doc,hierarchy(outline.length?outline:extra),Infinity)
  return doc.save()
}
