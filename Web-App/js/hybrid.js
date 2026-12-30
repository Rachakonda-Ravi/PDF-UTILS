import {logicalText} from './indic.js'
import {writeLayout} from './layout.mjs'
import {readOutline} from './navigation.js'

async function rowsFor(page,raw,viewport){
  const rows=[]
  try{
    if(raw&&logicalText(raw,rows)&&rows.length)return rows
  }catch{ /* Standard extraction for unsupported font maps. */ }
  const {items,styles}=await page.getTextContent({disableNormalization:true})
  for(const item of items){
    if(!item.str)continue
    const [, ,c,d,x,base]=item.transform
    const size=Math.hypot(c,d)||item.height||12
    const [left,top]=viewport.convertToViewportPoint(x,base)
    const y=viewport.height-top
    let row=rows.find(r=>Math.abs(r.y-y)<size*.3)
    if(!row){row={y,items:[]};rows.push(row)}
    row.items.push({x:left,value:item.str,width:item.width,size,name:styles[item.fontName]?.fontFamily})
  }
  return rows
}

async function artwork(page,ops){
  const list=await page.getOperatorList()
  const text=new Set([ops.showText,ops.showSpacedText,ops.nextLineShowText,ops.nextLineSetSpacingShowText])
  const paints=new Set(Object.entries(ops).filter(([name])=>/^(paint|shadingFill|constructPath|fill|stroke)/.test(name)).map(([,n])=>n))
  if(!list.fnArray.some((op,i)=>paints.has(op)&&(op!==ops.constructPath||list.argsArray[i][0]!==ops.endPath)))return
  const viewport=page.getViewport({scale:2})
  const canvas=document.createElement('canvas')
  canvas.width=Math.ceil(viewport.width)
  canvas.height=Math.ceil(viewport.height)
  try{
    await page.render({canvasContext:canvas.getContext('2d'),viewport,
      operationsFilter:i=>!text.has(list.fnArray[i])}).promise
    const blob=await new Promise(resolve=>canvas.toBlob(resolve))
    return new Uint8Array(await blob.arrayBuffer())
  }finally{canvas.width=canvas.height=0}
}

export async function hybrid(file,out){
  const pdf=await import('../libs/pdf.min.mjs')
  pdf.GlobalWorkerOptions.workerSrc=new URL('../libs/pdf.worker.min.mjs',import.meta.url).href
  const doc=await pdf.getDocument({data:await file.arrayBuffer(),isEvalSupported:false}).promise
  const pages=[]
  try{
    const raw=await PDFLib.PDFDocument.load(await file.arrayBuffer()).catch(()=>null)
    const outline=await readOutline(doc)
    for(let i=0;i<doc.numPages;i++){
      out.textContent='Building editable page '+(i+1)+' of '+doc.numPages
      const page=await doc.getPage(i+1)
      const view=page.getViewport({scale:1})
      pages.push({width:view.width,height:view.height,rows:await rowsFor(page,raw?.getPage(i),view),
        titles:outline.filter(t=>t.dest.page===i),image:await artwork(page,pdf.OPS)})
      page.cleanup()
    }
    out.textContent='Packaging Word document'
    return await writeLayout(new JSZip(),pages,async name=>{
      const res=await fetch(new URL('../assets/'+name,import.meta.url))
      if(!res.ok)throw Error('Could not load '+name)
      return res.arrayBuffer()
    })
  }finally{await doc.destroy()}
}
