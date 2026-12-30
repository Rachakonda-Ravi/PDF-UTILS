const {chromium}=require('playwright-core')
const fs=require('fs'),http=require('http')
const server=http.createServer((req,res)=>{
 let path=new URL(req.url,'http://localhost').pathname
 if(path==='/')path='/index.html'
 res.setHeader('Content-Type',({html:'text/html',css:'text/css',js:'text/javascript',mjs:'text/javascript'})[path.split('.').pop()]||'application/octet-stream')
 fs.readFile('../Web-App'+path,(err,data)=>{if(err)res.writeHead(404);res.end(data)})
}).listen(0,'127.0.0.1')
;(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true})
 try{
 const p=await browser.newPage({viewport:{width:1140,height:840}})
 p.setDefaultTimeout(20000)
 p.on('pageerror',e=>console.log('ERROR',e.message))
 p.on('console',m=>{if(m.type()==='error')console.log(m.text().slice(0,160))})
 const url='http://127.0.0.1:'+server.address().port+'/'
 await p.goto(url)
const cases=JSON.parse(fs.readFileSync('cases.json','utf8'))
 await p.goto(url+'#ocr')
 p.setDefaultTimeout(150000)
 for(const [code,lang] of Object.entries({te:'tel',sa:'san',en:'eng',ar:'ara',zh:'chi_sim',ru:'rus',fr:'fra',es:'spa'})){
   await p.selectOption('#language',lang)
   await p.setInputFiles('#files','scan-'+code+'.pdf')
   await p.click('.primary')
   await p.waitForSelector('.primary:enabled')
   if(!await p.locator('.review').count())throw Error(await p.innerText('output'))
   const result=await p.locator('.review textarea').evaluateAll(nodes=>nodes.map(n=>n.value))
   require('node:assert/strict').deepEqual(result,cases[code]);console.log(lang,'exact')
   await p.getByText('Prepare TXT and Word files').click()
   await p.waitForSelector('[download$=".docx"]')
   await p.getByText('Create searchable PDF').click()
   await p.waitForSelector('.review button:disabled',{state:'hidden'})
   if(!await p.locator('[download$=".pdf"]').count())throw Error(await p.innerText('output'))
   for(const ext of ['txt','docx','pdf']){
     const type=await p.locator('[download$=".'+ext+'"]').evaluate(async a=>(await fetch(a.href)).headers.get('content-type'))
     require('node:assert/strict').equal(type,{txt:'text/plain;charset=utf-8',docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',pdf:'application/pdf'}[ext])
     const [d]=await Promise.all([p.waitForEvent('download'),p.click('[download$=".'+ext+'"]')])
     await d.saveAs(d.suggestedFilename())
   }
 }
 for(const [code,lang] of [['te','tel'],['sa','san']]){
   await p.selectOption('#language',lang)
   await p.setInputFiles('#files',code+'-lines.pdf')
   await p.click('.primary')
   await p.waitForSelector('.primary:enabled')
   require('node:assert/strict').equal(await p.inputValue('.review textarea'),cases[code].join('\n'))
   console.log(lang,'multi-line exact')
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>server.close())
