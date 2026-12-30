import {outlineFromFile,hierarchy,mapped} from './navigation.js'
export const pageTools={
  extract:['↗','Extract & reorder','Choose pages in any order, including reversed ranges.','PDF'],
  remove:['−','Remove pages','Leave out unwanted pages and save a new PDF.','PDF'],
  rotate:['↻','Rotate pages','Turn selected pages or the entire document.','PDF'],
  divide:['÷','Split by pages','Keep the original layout in fixed-size groups.','PDF'],
  png:['▤','PDF to PNG','Export selected pages as high-resolution images.','Convert']
}

export function settings(mode){
  if(mode==='divide') return '<label>Pages per file<input type="number" id="step" min="1" value="1" required></label>'
  const required=['remove','extract'].includes(mode)
  return '<label>Page numbers<input id="range" placeholder="'+(required?'Example: 1, 4-6, 9':'All pages')+'" '+(required?'required':'')+'></label><p>Count from 1. Separate pages with commas. Use 6-4 for reverse order. Each page can appear once.</p>'+
  (mode==='rotate'?'<label>Clockwise turn<select id="degrees"><option>90</option><option>180</option><option>270</option></select></label>':'')
}

function select(value,total,mode){
  if(!value && ['png','rotate'].includes(mode)) return Array.from({length:total},(_,i)=>i)
  const result=new Set()
  for(const part of value.split(',')){
    const match=part.trim().match(/^(\d+)(?:\s*-\s*(\d+))?$/)
    if(!match) throw Error('Enter page numbers or ranges like 2, 5-7.')
    const a=Number(match[1]), b=Number(match[2]||a)
    if(Math.min(a,b)<1||Math.max(a,b)>total) throw Error('Choose pages between 1 and '+total+'.')
    for(let i=a;;i+=Math.sign(b-a)){
      if(result.has(i-1)) throw Error('Page '+i+' appears twice.')
      result.add(i-1)
      if(i===b)break
    }
  }
  if(mode==='remove'&&result.size===total)throw Error('Keep at least one page.')
  return [...result]
}

export async function runPages(mode,file,form,out,save){
  const bytes=await file.arrayBuffer()
  const name=file.name.replace(/\.pdf$/i,'')+'-'+mode
  const value=form.querySelector('#range')?.value.trim()
  const zip=new JSZip()
  if(mode==='png'){
    const pdf=await import('../libs/pdf.min.mjs')
    pdf.GlobalWorkerOptions.workerSrc=new URL('../libs/pdf.worker.min.mjs',import.meta.url).href
    const doc=await pdf.getDocument({data:bytes,isEvalSupported:false}).promise
    try{
      const indices=select(value,doc.numPages,mode)
      for(const i of indices){
        out.textContent='Rendering page '+(i+1)
        const page=await doc.getPage(i+1)
        const viewport=page.getViewport({scale:2})
        if(viewport.width*viewport.height>32000000)throw Error('Page exceeds the image size limit.')
        const canvas=document.createElement('canvas')
        canvas.width=Math.ceil(viewport.width)
        canvas.height=Math.ceil(viewport.height)
        await page.render({canvasContext:canvas.getContext('2d'),viewport}).promise
        const blob=await new Promise(resolve=>canvas.toBlob(resolve))
        if(!blob)throw Error('Could not render page '+(i+1))
        zip.file('page-'+String(i+1).padStart(4,'0')+'.png',blob)
        page.cleanup()
      }
    }finally{await doc.destroy()}
  }else{
    const doc=await PDFLib.PDFDocument.load(bytes)
    const count=doc.getPageCount()
    const original=await outlineFromFile(file)
    async function copy(indices){
      const target=await PDFLib.PDFDocument.create()
      for(const page of await target.copyPages(doc,indices))target.addPage(page)
      const tree=hierarchy(mapped(original,indices))
      if(tree.length)epubAddOutline(target,tree,Infinity)
      return target.save()
    }
    if(mode==='divide'){
      const n=Number(form.querySelector('#step').value)
      if(!Number.isSafeInteger(n)||n<1)throw Error('Enter a positive whole number.')
      for(let i=0;i<count;i+=n){
        out.textContent='Writing part '+(i/n+1)
        zip.file('part-'+String(i/n+1).padStart(4,'0')+'.pdf',await copy(Array.from({length:Math.min(n,count-i)},(_,j)=>i+j)))
      }
    }else{
      const indices=select(value,count,mode)
      if(mode==='rotate'){
        for(const i of indices){
          const page=doc.getPage(i)
          page.setRotation(PDFLib.degrees((page.getRotation().angle+Number(form.querySelector('#degrees').value))%360))
        }
      }
      const excluded=new Set(indices)
      const data=mode==='remove'?await copy(Array.from({length:count},(_,i)=>i).filter(i=>!excluded.has(i))):mode==='extract'?await copy(indices):await doc.save()
      out.textContent=indices.length+' page(s) selected'
      return save(out,data,name+'.pdf')
    }
  }
  out.textContent=Object.keys(zip.files).length+' files'
  save(out,await zip.generateAsync({type:'blob'}),name+'.zip')
}
