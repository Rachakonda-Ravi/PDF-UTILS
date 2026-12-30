import {extract, parts, wordFile} from './text.js'

import {pageTools,settings,runPages} from './pages.js'
import {scan,controls} from './ocr.js'
import {convertWord} from './docx.js'
const tools = {
  wordpdf:['W','Word to PDF','Reflow DOCX text with clickable heading bookmarks.','Convert'],
  ocr:['Aa','Scan to text','Recognize printed pages in eight languages. Review and export TXT or Word.','Convert'],
  split:['Cut','Split by words','Create smaller, text-only PDFs with a word limit you choose.','PDF'],
  merge:['+','Merge PDFs','Combine documents in your preferred order.','PDF','pdf-merge'],
  docs:['W','PDF to Word','Turn page text into an editable DOCX.','Convert'],
  images:['▧','Images to PDF','Arrange pictures or convert entire folders.','Convert','img-to-pdf'],
  epub:['E','EPUB to PDF','Set type, page size and bookmarks for your books.','Convert','epub-to-pdf'],
  count:['#','Count words','Check page totals and find pages without text.','PDF'],
  text:['T','PDF to text','Save the text of a document as UTF-8.','Convert'],
  ...pageTools,
  scan:['≡','List subfolders','Save direct subfolder paths to subfolders.txt.','Organize'],
  rename:['Aa','Rename by prefix','Preview new file or folder names and save a ZIP.','Organize'],
  fiction:['§','Download fiction','Open a FanFiction.net story in FicHub or get a work from AO3.','Reading'],
  community:['☷','Community queue','Paste a community listing or import saved pages to collect titles and links.','Reading']
}
const desk = document.querySelector('#desk')
const el = id => document.getElementById(id)
function home(){
  desk.innerHTML = '<section class="hero"><small>Document workshop</small><h1>Make room for<br><em>better reading.</em></h1><p>Split a long manuscript, bind chapters or tidy your library.<br>Free tools, no account required.</p><svg viewBox="0 0 360 300" aria-hidden="true"><circle cx="184" cy="150" r="135" fill="#205451"/><g transform="rotate(16 190 150)"><rect x="125" y="43" width="168" height="217" rx="12" fill="#ecaa78"/></g><g transform="rotate(-13 160 150)"><rect x="75" y="39" width="170" height="222" rx="10" fill="#f9f6e9"/><path d="M104 84h75M104 100h48" stroke="#175251" stroke-width="9"/><path d="M104 142h110m-110 16h110m-110 16h76m-76 30h110m-110 16h90" stroke="#9cb8af" stroke-width="5"/><path d="M192 39v76l15-14 15 14V39" fill="#59be93"/></g><path d="M302 43l6 23 22 6-22 6-6 23-6-23-22-6 22-6Z" fill="#baf2c9"/></svg></section><div class="toolbar"><input type="search" placeholder="Search tools…" aria-label="Search tools"></div><section class="grid"></section>'
  const search=desk.querySelector('input'), grid=desk.querySelector('.grid')
  let filter='All'
  function show(){
    grid.replaceChildren()
    for(const [key,[icon,title,info,cat,page]] of Object.entries(tools)){
      if(filter!=='All' && filter!==cat || !(title+' '+info).toLowerCase().includes(search.value.toLowerCase())) continue
      const a=document.createElement('a')
      a.className='tile'
      a.href=page?'pages/'+page+'.html':'#'+key
      a.dataset.cat=cat
      a.innerHTML='<span class="symbol">'+icon+'</span><h2>'+title+'</h2><p>'+info+'</p>'
      grid.append(a)
    }
    if(!grid.children.length) grid.textContent='No matching tools. Try another search or category.'
  }
  for(const name of ['All','PDF','Convert','Organize','Reading']){
    const b=document.createElement('button')
    b.textContent=name
    b.classList.toggle('active',name===filter)
    b.onclick=()=>{desk.querySelector('.active').classList.remove('active');b.classList.add('active');filter=name;show()}
    search.before(b)
  }
  search.oninput=show
  show()
}

function story(raw){
  try{
    const u=new URL(raw,'https://www.fanfiction.net/')
    if(!/^https?:$/.test(u.protocol)) return
    const ff=/^((www|m)\.)?fanfiction\.net$/.test(u.hostname)
    const id=ff?u.pathname.match(/^\/s\/(\d+)(\/|$)/):/^(www\.)?archiveofourown\.org$/.test(u.hostname)&&u.pathname.match(/^\/works\/(\d+)(\/|$)/)
    if(id) return (ff?'https://www.fanfiction.net/s/':'https://archiveofourown.org/works/')+id[1]
  }catch{}
}
import {wordMime,facsimile} from './facsimile.js'
function save(out,data,name){
  const a=document.createElement('a')
  a.className='action'
  a.download=name
  const mime=({docx:wordMime,txt:'text/plain;charset=utf-8',pdf:'application/pdf',zip:'application/zip'})[name.split('.').pop().toLowerCase()]
  const blob=mime?new Blob([data],{type:mime}):data instanceof Blob?data:new Blob([data])
  a.href=URL.createObjectURL(blob)
  a.textContent='Download '+name
  out.append(a)
}
function clear(out){
  out.querySelectorAll('[download]').forEach(a=>URL.revokeObjectURL(a.href))
  out.replaceChildren()
}
function folderTask(mode,files,out){
  const names=new Map(), used=new Set(), zip=new JSZip()
  const from=el('from')?.value, to=el('to')?.value
  const folders=el('kind')?.value==='Folders'
  if(to && /[\\/:*?"<>|]/.test(to)) throw Error('Invalid prefix.')
  let root
  for(const file of files){
    const path=file.webkitRelativePath.split('/')
    root=path.shift()
    const name=path[0], dir=path.length>1
    if(mode==='scan'){
      if(dir) names.set(name,root+'/'+name)
      continue
    }
    if(!names.has(name)){
      const dest=dir===folders && name.startsWith(from)?to+name.slice(from.length):name
      if(!dest||/[. ]$/.test(dest)||used.has(dest.toLowerCase())) throw Error('Invalid or duplicate name: '+dest)
      used.add(dest.toLowerCase())
      names.set(name,dest)
    }
    path[0]=names.get(name)
    zip.file(path.join('/'),file)
  }
  if(mode==='scan'){
    out.textContent=names.size+' visible subfolders\n'+[...names.values()].join('\n')
    return save(out,[...names.values()].join(','),'subfolders.txt')
  }
  const changes=[...names].filter(([a,b])=>a!==b)
  if(!changes.length) throw Error('No matching names would change.')
  out.textContent=changes.map(pair=>pair.join(' → ')).join('\n')
  return zip.generateAsync({type:'blob'}).then(blob=>save(out,blob,root+'-renamed.zip'))
}

function listingRows(html){
  const template=document.createElement('template')
  template.innerHTML=html
  const rows=new Map()
  for(const a of template.content.querySelectorAll('a[href]')){
    const url=story(a.getAttribute('href'))
    if(url&&(!rows.has(url)||a.classList.contains('stitle'))) rows.set(url,a.textContent.trim().replace(/\s+/g,' '))
  }
  return rows
}

let queue=''
function route(){
  const previous=desk.querySelector('#paste')
  if(previous) queue=previous.value
  const mode=location.hash.slice(1).split('?')[0]
  if(el('result')) clear(el('result'))
  window.scrollTo(0,0)
  if(!Object.hasOwn(tools,mode)) return home()
  const [,title,info]=tools[mode]
  const folder=['rename','scan'].includes(mode)
  const extras={
    ocr:controls,
    wordpdf:'<p>Reflows paragraphs and headings. Images, page design and complex formatting are omitted. Use Word export for exact layout.</p>',
    text:'<p>Plain text keeps reading order and line breaks. To keep images, colors and spacing, choose <a href="#docs">PDF to Word</a> and select Original pages. For scans use <a href="#ocr">Scan to text</a>.</p>',
    docs:'<label>Word layout<select id="docMode"><option value="editable">Editable text and headings</option><option value="layout">Editable layout · keep artwork</option><option value="original">Original pages · images in Word</option></select></label><p>Editable layout uses one paragraph per printed line and keeps graphics behind the text. Font spacing may vary. Scans stay images. Editable text reflows. Original pages preserve the look, including illustrations, but the words are part of the image.</p><div id="editOptions"><label>Word font<select id="face"><option>Calibri</option><option>Arial</option><option>Times New Roman</option><option>Nirmala UI</option><option value="">Word default</option></select></label><p>Common fonts use Nirmala UI for Indic text, Arial for Arabic and Microsoft YaHei for Chinese. Choose Word default for system fallback. Font changes require readable Unicode text.</p><label><input style="width:auto;display:inline" type="checkbox" id="headings"> Add document and page headings</label></div>',
    split:'<label>Words per part<input id="limit" type="number" required min="1" value="250000"></label><p>Reflows extracted words. Original layout, images and formatting are omitted. AI limits vary by model. Counts use spaces, so continuous Chinese text may count as one word. For those files, try <a href="#divide">Split by pages</a>. Remove blank pages or run OCR on scans first.</p><label>Optional TrueType font for other alphabets<input type="file" id="font" accept=".ttf"></label>',
    rename:'<label>Change direct children<select id="kind"><option>Folders</option><option>Files</option></select></label><label>Current prefix<input id="from" placeholder="Leave empty to prepend"></label><label>Replacement<input id="to"></label>',
    community:'<p>Open <a target="_blank" rel="noopener" href="https://www.fanfiction.net/community/House-of-Ignis/135049/99/0/1/0/0/0/0/">House of Ignis ↗</a> or <a target="_blank" rel="noopener" href="https://www.fanfiction.net/community/House-of-Peverell/134875/99/0/1/0/0/0/0/">House of Peverell ↗</a>. Select all on a listing page, copy, then paste below. Repeat for the next page or select saved HTML files. Titles link to exact IDs.</p><label>Paste listings or story URLs<textarea id="paste" rows="5" style="width:100%"></textarea></label><p>Review one work at a time.</p>',
    fiction:'<label>Story URL<input required type="url" id="url" placeholder="https://www.fanfiction.net/s/…"></label><p>Use the provider’s download menu to choose a format. Availability depends on the work. <a href="#community">Build a community queue</a></p>'
  }
  desk.innerHTML='<form class="panel"><a href="./">← All tools</a><h1>'+title+'</h1><p>'+info+'</p>'+(Object.hasOwn(pageTools,mode)?settings(mode):extras[mode]||'')+
    (folder?'<p>Browser access uses relative paths and omits empty folders. Originals remain unchanged.</p>':'')+
    (mode==='fiction'?'':'<label>'+(folder?'Folder':mode==='community'?'Saved pages':mode==='wordpdf'?'Word document':'PDF document')+'<input required id="files" type="file" '+(folder?'webkitdirectory multiple':mode==='community'?'multiple accept=".html,.htm"':mode==='wordpdf'?'accept=".docx"':'accept=".pdf"')+'></label>')+
    '<button class="primary">'+({fiction:'Get download link',rename:'Preview changes',community:'Build queue'}[mode]||title)+'</button><output id="result" aria-live="polite"></output></form>'
  const form=desk.querySelector('form'), out=el('result')
  if(mode==='fiction'){
    const local=location.origin==='http://127.0.0.1:8765'
    form.querySelector('button').insertAdjacentHTML('beforebegin',local?
      '<label>Download format<select id="format"><option>epub</option><option>pdf</option></select></label>':
      '<p>For direct downloads, run <code>python Python/serve.py</code> from the full repository.</p>')
    if(local) form.querySelector('button').textContent='Request story'
  }
  if(mode==='community'){
    const paste=el('paste')
    paste.value=queue
    el('files').required=false
    paste.onpaste=e=>{
      const html=e.clipboardData.getData('text/html')
      if(!html) return
      const rows=listingRows(html)
      if(!rows.size) return
      e.preventDefault()
      paste.value+=[...rows].map(([url,title])=>url+'\t'+title).join('\n')+'\n'
      clear(out)
    }
  }
  if(mode==='fiction' && location.hash.includes('?')) el('url').value=new URLSearchParams(location.hash.split('?')[1]).get('url')||''
  if(mode==='docs')el('docMode').onchange=()=>{el('editOptions').hidden=el('docMode').value!=='editable'}
  form.oninput=()=>clear(out)
  form.onsubmit=async e=>{
    e.preventDefault()
    clear(out)
    const files=Array.from(el('files')?.files||[])
    for(const input of form.elements) input.disabled=true
    out.textContent='Working…'
    try{
      if(mode==='wordpdf')return await convertWord(files[0],out,save)
      if(mode==='ocr')return await scan(files[0],form,out,save,clear)
      if(Object.hasOwn(pageTools,mode)) return await runPages(mode,files[0],form,out,save)
      if(folder) return await folderTask(mode,files,out)
      if(mode==='fiction'||mode==='community'){
        const links=new Set()
        if(mode==='fiction') links.add(story(el('url').value))
        const titles=new Map()
        if(mode==='community'){
          for(const line of form.querySelector('#paste').value.split(/\r?\n/)){
            const [raw,title]=line.trim().split('\t')
            const url=story(raw)
            if(url) titles.set(url,title||url)
          }
          for(const file of files){
            for(const [url,title] of listingRows(await file.text())) titles.set(url,title)
          }
          for(const url of titles.keys()) links.add(url)
          form.querySelector('#paste').value=[...titles].map(([url,title])=>url+'\t'+title).join('\n')+'\n'
        }
        links.delete(undefined)
        if(!links.size) throw Error('No valid story links found.')
        out.textContent=links.size+' work(s)\n'
        if(mode==='community') save(out,[...links].join('\n'),'stories.txt')
        for(const link of links){
          const a=document.createElement('a'), ff=link.includes('fanfiction.net')
          a.href=ff?'https://fichub.net/?q='+encodeURIComponent(link):link
          a.textContent=(ff?'Open in FicHub':'Open on AO3')+' · '+link.split('/').pop()+' ↗'
          a.target='_blank';a.rel='noopener noreferrer'
          if(mode==='community'){
            const open=document.createElement('a')
            open.textContent=titles.get(link)||link
            open.href='#fiction?url='+encodeURIComponent(link)
            out.append(open,' · ')
          }
          out.append(a,'\n')
          const format=form.querySelector('#format')?.value
          if(format){
            const response=await fetch('/story',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({url:link,format})})
            if(response.ok) save(out,await response.blob(),'story-'+link.split('/').pop()+'.'+format)
            else out.append('Direct download unavailable. Use the provider link above.')
          }
        }
        return
      }
      if(mode==='docs'&&form.querySelector('#docMode').value==='layout'){
        const {hybrid}=await import('./hybrid.js')
        const output=await hybrid(files[0],out)
        out.textContent='Editable layout ready'
        return save(out,output,files[0].name.replace(/\.pdf$/i,'')+'-layout.docx')
      }
      if(mode==='docs'&&form.querySelector('#docMode').value==='original'){
        const output=await facsimile(files[0],out)
        out.textContent='Original pages ready'
        return save(out,output,files[0].name.replace(/\.pdf$/i,'')+'-original.docx')
      }
      const pages=await extract(files[0],out)
      const name=files[0].name.replace(/\.pdf$/i,'')
      const words=pages.join(' ').match(/\S+/gu)||[]
      const empty=pages.flatMap((p,i)=>p.trim()?[]:[i+1])
      const summary=words.length.toLocaleString()+' words · '+pages.length+' pages'+(empty.length?'\nNo text on pages '+empty.join(', '):'')
      out.textContent=summary
      if(mode==='text'||mode==='docs'){
        const preview=document.createElement('details'),label=document.createElement('summary'),sample=document.createElement('div')
        label.textContent='Preview extracted text'
        sample.dir='auto'
        sample.textContent=pages.join('\n\n').slice(0,2000)
        preview.append(label,sample)
        out.append(preview)
      }
      if(mode==='text') save(out,pages.join('\n\n'),name+'.txt')
      if(mode==='docs') save(out,await wordFile(name,pages,form.querySelector('#face').value,form.querySelector('#headings').checked,pages.outline),name+'.docx')
      if(mode==='split'){
        if(empty.length||!words.length) throw Error(summary+'\nCheck for blank pages or scans before splitting.')
        const n=Number(form.querySelector('#limit').value)
        const zip=await parts(words,n,form.querySelector('#font').files[0],out,pages.marks)
        out.textContent=summary+' · '+Math.ceil(words.length/n)+' parts'
        save(out,zip,name+'.parts.zip')
      }
    }catch(error){out.textContent=error.message}
    finally{for(const input of form.elements) input.disabled=false}
  }
}
window.addEventListener('hashchange',route)
route()
