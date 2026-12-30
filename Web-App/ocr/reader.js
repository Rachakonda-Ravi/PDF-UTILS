// Both the Node CLI and the browser worker use the same offline recognizer.
const local = typeof module !== 'undefined'
const languages = ['eng','tel','san','ara','chi_sim','fra','spa','rus']
async function reader(lang,layout){
  if(!languages.includes(lang)) throw Error('Unsupported OCR language')
  let factory,data
  if(local){
    factory=require('./core.js')
    data=require('fs').readFileSync(require('path').join(__dirname,lang+'.traineddata'))
  }else{
    importScripts('core.js')
    factory=TesseractCore
    const response=await fetch(lang+'.traineddata')
    if(!response.ok) throw Error('Could not load the selected OCR model.')
    data=new Uint8Array(await response.arrayBuffer())
  }
  const m=await factory({printErr:()=>{}})
  m.FS.writeFile(lang+'.traineddata',data)
  const api=new m.TessBaseAPI()
  if(api.Init(null,lang,1,null)!==0)throw Error('Cannot initialize OCR.')
  api.SetVariable('tessedit_pageseg_mode',layout==='auto'?'3':'6')
  return bytes=>{
    m.FS.writeFile('/input',bytes)
    if(api.SetImageFile(1,0))throw Error('Cannot read the page image.')
    let text=api.GetUTF8Text().trimEnd().normalize('NFC')
    const confidence=api.MeanTextConf()
    const tsv=api.GetTSVText(0).split('\n').map(line=>line.split('\t'))
    const width=Number(tsv[0][8]),height=Number(tsv[0][9])
    const boxes=tsv.filter(row=>row[0]==='4').map(row=>[row[6]/width,row[7]/height,row[8]/width,row[9]/height])
    api.Clear()
    if(lang==='chi_sim')text=text.replace(/(?<=[\p{Script=Han}。！？、，]) +(?=[\p{Script=Han}。！？、，])/gu,'')
    if(lang==='san')text=text.replace(/\u200c(?=[।॥\s]|$)/g,'')
    return {text,confidence,boxes}
  }
}
if(local){
  let rl
  ;(async()=>{
    const read=await reader(process.argv[2],process.argv[3])
    rl=require('readline').createInterface({input:process.stdin})
    for await(const path of rl)console.log(JSON.stringify(read(require('fs').readFileSync(path))))
  })().catch(error=>{console.error(error.message);process.exitCode=1;rl?.close()})
}else{
  let read
  self.onmessage=async({data})=>{
    try{
      read??=await reader(data.lang,data.layout)
      self.postMessage(read(data.bytes))
    }catch(e){self.postMessage({error:e.message})}
  }
}
