document.getElementById('batchRun').onclick=async function(){
  const field=id=>document.getElementById(id)
  const log=field('log'), groups=new Map(), zip=new JSZip()
  const images=!!field('imageInput')
  const files=[...field('tree').files]
  const filter=field('filter').files[0]
  const custom=field('batchName').value.trim().replace(/\.pdf$/i,'')
  this.disabled=true
  log.textContent=''
  try{
    if(/[\\/:*?"<>|]/.test(custom)) throw Error('Invalid output name.')
    const allowed=filter?(await filter.text()).split(',').map(s=>s.trim().replaceAll('\\','/')):null
    for(const file of files){
      if(!(images?/\.(jpe?g|png)$/i:/\.pdf$/i).test(file.name)) continue
      const path=file.webkitRelativePath.split('/')
      path.pop()
      if(allowed&&!allowed.some(s=>('/'+s).endsWith('/'+path.join('/')))) continue
      const key=field('group').selectedIndex?path[0]:path.join('/')
      if(!groups.has(key)) groups.set(key,[])
      groups.get(key).push(file)
    }
    if(!groups.size) throw Error('No matching files found.')
    for(const [key,items] of groups){
      const name=custom||key.split('/').pop()
      items.sort((a,b)=>a.webkitRelativePath.localeCompare(b.webkitRelativePath,undefined,{numeric:true}))
      try{
        const blob=await (images?generatePDF:mergePDFDocuments)(items,{name,author:field('authorName').value})
        zip.file(key+'/'+name+'.pdf',blob)
        log.textContent+=key+' · '+items.length+' files\n'
      }catch(error){log.textContent+=key+' · Failed: '+error.message+'\n'}
    }
    if(!Object.keys(zip.files).length) return
    zip.file('report.txt',log.textContent)
    const link=document.createElement('a')
    link.href=URL.createObjectURL(await zip.generateAsync({type:'blob'}))
    link.download='documents.zip'
    link.click()
    setTimeout(()=>URL.revokeObjectURL(link.href),60000)
  }catch(error){log.textContent=error.message}
  finally{this.disabled=false}
}
