import {chapter} from './navigation.js'
import {parts} from './text.js'

export async function convertWord(file,out,save){
  const zip=await JSZip.loadAsync(file)
  async function xml(path){
    const entry=zip.file('word/'+path+'.xml')
    if(!entry)return null
    const doc=new DOMParser().parseFromString(await entry.async('text'),'application/xml')
    if(doc.querySelector('parsererror'))throw Error('Invalid Word XML.')
    return doc
  }
  const doc=await xml('document')
  if(!doc)throw Error('Choose a DOCX file.')
  const styles=await xml('styles')
  const all=(node,tag)=>Array.from(node?.getElementsByTagNameNS('*',tag)||[])
  const val=(node,key='val')=>node?.getAttribute('w:'+key)||node?.getAttribute(key)
  const levels=new Map()
  function level(name){
    const style=(name||'').toLowerCase().replace(/\s/g,'')
    if(style==='title')return 1
    if(style==='subtitle')return 2
    return Number(style.match(/^heading([1-9])$/)?.[1]||0)
  }
  for(const s of all(styles,'style')){
    const id=val(s,'styleId'), n=val(all(s,'outlineLvl')[0])
    levels.set(id,n!=null&&Number(n)<9?Number(n)+1:level(val(all(s,'name')[0]))||level(id))
  }
  const paragraphs=[]
  for(const p of all(doc,'p')){
    const text=all(p,'t').map(t=>t.textContent).join('').trim()
    if(!text)continue
    const style=val(all(p,'pStyle')[0])
    const n=val(all(p,'outlineLvl')[0])
    paragraphs.push({text,level:n!=null&&Number(n)<9?Number(n)+1:levels.get(style)||level(style)||chapter(text)})
  }
  if(!paragraphs.length)throw Error('No readable paragraphs found.')
  const words=[],marks=[]
  for(const row of paragraphs){
    marks.push({index:words.length,title:row.text,level:row.level,paragraph:true})
    words.push(...row.text.split(/\s+/))
  }
  const archive=await parts(words,words.length,null,out,marks)
  const pdf=await (await JSZip.loadAsync(archive)).file('part-0001.pdf').async('uint8array')
  out.textContent=paragraphs.length+' paragraphs · '+marks.filter(m=>m.level).length+' bookmarks'
  save(out,pdf,file.name.replace(/\.docx$/i,'')+'.pdf')
}
