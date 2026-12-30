export function chapter(line){
  return line.length<=150 && /^(?:(?:chapter|part|book|section|chapitre|capítulo|глава|часть|الفصل|الباب|అధ్యాయం|अध्यायः?)\s+\S+|第.{1,12}[章节部卷]|prologue\b|epilogue\b)/iu.test(line.trim())?1:0
}

export function hierarchy(entries){
  const roots=[],stack=[]
  for(const row of entries){
    const item={...row,children:[]}
    while(stack.length&&stack.at(-1).level>=item.level)stack.pop()
    ;(stack.at(-1)?.children||roots).push(item)
    stack.push(item)
  }
  return roots
}

export function mapped(entries,indices,offset=0){
  const pages=new Map(indices.map((p,i)=>[p,i+offset]))
  return entries.filter(r=>pages.has(r.dest.page)).map(r=>({...r,dest:{...r.dest,page:pages.get(r.dest.page)}}))
}

export async function readOutline(doc,detect=false){
  const rows=[]
  async function visit(nodes,level){
    for(const node of nodes||[]){
      let next=level
      try{
        const dest=typeof node.dest==='string'?await doc.getDestination(node.dest):node.dest
        if(dest){
          const page=Number.isInteger(dest[0])?dest[0]:await doc.getPageIndex(dest[0])
          if(page>=0&&page<doc.numPages){
            const y=dest[1]?.name==='XYZ'?dest[3]:dest[1]?.name==='FitH'?dest[2]:null
            rows.push({title:node.title,level,dest:{page,y:y??(await doc.getPage(page+1)).view[3]}})
            next++
          }
        }
      }catch{ /* Ignore broken destinations but still inspect their children. */ }
      await visit(node.items,next)
    }
  }
  await visit(await doc.getOutline(),1)
  if(detect&&!rows.length){
    for(let i=0;i<doc.numPages;i++){
      const page=await doc.getPage(i+1)
      const {items}=await page.getTextContent()
      for(const item of items)if(chapter(item.str))rows.push({title:item.str.trim(),level:1,dest:{page:i,y:item.transform[5]+item.height}})
      page.cleanup()
    }
  }
  return rows
}

export async function outlineFromFile(file,detect=true){
  const pdf=await import('../libs/pdf.min.mjs')
  pdf.GlobalWorkerOptions.workerSrc=new URL('../libs/pdf.worker.min.mjs',import.meta.url).href
  const doc=await pdf.getDocument({data:await file.arrayBuffer(),isEvalSupported:false}).promise
  try{return await readOutline(doc,detect)}finally{await doc.destroy()}
}
