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
for(const [mode,filename] of Object.entries({wordpdf:'book.docx',docs:'book.pdf',split:'book.pdf',extract:'book.pdf',divide:'book.pdf'})){
   await p.goto(url+'#'+mode)
   await p.waitForSelector('.primary')
   await p.setInputFiles('#files',filename)
   if(mode==='split')await p.fill('#limit','30')
   if(mode==='extract')await p.fill('#range','15,1,7')
   if(mode==='divide')await p.fill('#step','5')
   await p.click('.primary')
   await p.waitForSelector('.primary:enabled')
   if(!await p.locator('[download]').count())throw Error(mode+await p.innerText('output'))
   const [d]=await Promise.all([p.waitForEvent('download'),p.click('[download]')])
   if(mode==='docs'){
     require('node:assert/strict').equal(d.suggestedFilename(),'book.docx')
     require('node:assert/strict').equal(await p.locator('[download]').evaluate(async a=>(await fetch(a.href)).headers.get('content-type')),'application/vnd.openxmlformats-officedocument.wordprocessingml.document')
   }
   await d.saveAs('web-'+mode+'.'+d.suggestedFilename().split('.').pop())
   console.log(mode,'complete')
 }
 await p.goto(url+'pages/pdf-merge.html')
 await p.check('#tocOption')
 fs.copyFileSync('book.pdf','book2.pdf')
 await p.setInputFiles('#pdfInput',['book.pdf','book2.pdf'])
 const [d]=await Promise.all([p.waitForEvent('download'),p.click('#mergePDF')])
 await d.saveAs('web-merge.pdf')
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>server.close())
