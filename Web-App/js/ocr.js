import {wordFile} from './text.js'

export const controls='<label>Printed language<select id="language">'+
  Object.entries({eng:'English',tel:'Telugu · తెలుగు',san:'Sanskrit · संस्कृतम्',ara:'Arabic · العربية',chi_sim:'Simplified Chinese · 中文',fra:'French · Français',rus:'Russian · Русский',spa:'Spanish · Español'})
    .map(([key,title])=>'<option value="'+key+'">'+title+'</option>').join('')+
  '</select></label><label>Page layout<select id="layout"><option value="block">Single text block</option><option value="auto">Automatic columns</option></select></label>'+
  '<label>Resolution<select id="dpi"><option value="">Recommended</option>'+[150,180,200,220,240,270,300,350,400].map(n=>'<option>'+n+'</option>').join('')+
  '</select></label><p>The language model loads on demand. Your PDF stays on this device. Review every page before exporting. Confidence is an estimate.</p>'

export async function scan(file,form,out,save,clear){
  const lang=form.querySelector('#language').value
  const layout=form.querySelector('#layout').value
  const dpi=Number(form.querySelector('#dpi').value)||({tel:300,san:240}[lang]||300)
  const pdf=await import('../libs/pdf.min.mjs')
  pdf.GlobalWorkerOptions.workerSrc=new URL('../libs/pdf.worker.min.mjs',import.meta.url).href
  const doc=await pdf.getDocument({data:await file.arrayBuffer(),isEvalSupported:false}).promise
  const worker=new Worker(new URL('../ocr/reader.js',import.meta.url))
  const rows=[]
  let imageOnly=true
  const cancel=document.createElement('button')
  cancel.type='button'
  cancel.textContent='Cancel OCR'
  form.before(cancel)
  let stop=false, rejectJob
  cancel.onclick=()=>{stop=true;rejectJob?.(Error('OCR cancelled.'))}
  window.addEventListener('hashchange',cancel.onclick,{once:true})
  try{
    for(let i=1;i<=doc.numPages;i++){
      out.textContent='Reading page '+i+' of '+doc.numPages+(i===1?' · Loading recognition model…':'…')
      const page=await doc.getPage(i)
      if((await page.getTextContent()).items.some(item=>item.str?.trim()))imageOnly=false
      async function recognize(dpi){
        const viewport=page.getViewport({scale:dpi/72})
        if(viewport.width*viewport.height>24000000)throw Error('Page is too large. Choose a lower resolution.')
        const canvas=document.createElement('canvas')
        canvas.width=Math.ceil(viewport.width)
        canvas.height=Math.ceil(viewport.height)
        await page.render({canvasContext:canvas.getContext('2d'),viewport}).promise
        const blob=await new Promise(resolve=>canvas.toBlob(resolve))
        const bytes=new Uint8Array(await blob.arrayBuffer())
        if(stop)throw Error('OCR cancelled.')
        const row=await new Promise((resolve,reject)=>{
          rejectJob=reject
          worker.onmessage=({data})=>data.error?reject(Error(data.error)):resolve(data)
          worker.onerror=()=>reject(Error('Could not start OCR. Reload and try again.'))
          worker.postMessage({lang,layout,bytes},[bytes.buffer])
        })
        canvas.width=0
        return row
      }
      let row=await recognize(dpi)
      const retry=!form.querySelector('#dpi').value
      // Compare recognition confidence on dense lines at a lower resolution.
      const candidates=[row]
      if(retry && ['tel','san'].includes(lang) && row.text.includes('\n') && row.confidence<90){
        const alternate=await recognize(lang==='tel'?180:200)
        if(alternate.boxes.length===row.boxes.length){
          candidates.push(alternate)
          if(alternate.confidence>row.confidence)row=alternate
        }
      }
      // Telugu pre-base marks may be mistaken for a leading bracket.
      if(retry && lang==='tel' && /^[([][\u0c00-\u0c7f]/.test(row.text) && !/[)\]]/.test(row.text)){
        const base=page.getViewport({scale:1})
        if(base.width*base.height*(350/72)**2<=24000000)candidates.push(await recognize(350))
        const first=row.text.split(/\s/)[0]
        if(candidates.some(other=>{
          const word=other.text.split(/\s/)[0]
          return word!==first && word.replace(/^[([]/,'')===first.slice(1)
        }))row.text=row.text.slice(1)
      }
      rows.push(row)
      page.cleanup()
    }
  }finally{
    window.removeEventListener('hashchange',cancel.onclick)
    cancel.remove()
    worker.terminate()
    await doc.destroy()
  }
  const review=document.createElement('section')
  review.className='review'
  const fields=rows.map(({text,confidence},i)=>{
    const label=document.createElement('label')
    label.textContent='Page '+(i+1)+' · '+confidence+'% confidence'+(!text.trim()?' · No text found':confidence<85?' · Check carefully':'')
    const field=document.createElement('textarea')
    field.dir='auto'
    field.rows=Math.min(12,Math.max(3,text.split('\n').length+1))
    field.style.width='100%'
    field.value=text
    label.append(field)
    review.append(label)
    return field
  })
  const make=document.createElement('button')
  make.type='button'
  make.textContent='Prepare TXT and Word files'
  const files=document.createElement('div')
  make.onclick=async()=>{
    clear(files)
    const texts=fields.map(field=>field.value)
    if(!texts.some(s=>s.trim())){files.textContent='No text to export. Try a different language, layout or resolution.';return}
    const name=file.name.replace(/\.pdf$/i,'')+'-ocr'
    save(files,texts.join('\n\n'),name+'.txt')
    save(files,await wordFile(name,texts,'Calibri',false),name+'.docx')
  }
  const pdfButton=document.createElement('button')
  pdfButton.type='button'
  pdfButton.textContent='Create searchable PDF'
  pdfButton.onclick=async()=>{
    pdfButton.disabled=true
    fields.forEach(f=>f.readOnly=true)
    try{
      const {searchable}=await import('./searchable.js')
      const texts=fields.map(f=>f.value)
      if(!texts.some(s=>s.trim()))throw Error('No readable text.')
      const data=await searchable(file,lang,rows,texts)
      save(files,data,file.name.replace(/\.pdf$/i,'')+'-searchable.pdf')
    }catch(e){files.append(e.message)}
    finally{pdfButton.disabled=false;fields.forEach(f=>f.readOnly=false)}
  }
  review.oninput=e=>{e.stopPropagation();clear(files)}
  review.append(make,imageOnly?pdfButton:"Searchable PDF is available for image-only files.",files)
  out.replaceChildren(review)
}
