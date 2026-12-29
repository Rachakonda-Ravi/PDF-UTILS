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
const assert=require('node:assert/strict')
 await p.setViewportSize({width:375,height:820})
 for(const path of ['','#rotate','pages/pdf-merge.html','pages/img-to-pdf.html','pages/epub-to-pdf.html']){
   await p.goto(url+path)
   await p.waitForSelector('h1')
   for(const colorScheme of ['light','dark','light']){
     await p.emulateMedia({colorScheme})
     const [color,width]=await p.evaluate(()=>[getComputedStyle(document.body).backgroundColor,document.documentElement.scrollWidth])
     assert.equal(color,colorScheme==='dark'?'rgb(16, 25, 28)':'rgb(247, 248, 244)')
     assert.ok(width<=375,path+' overflow '+width)
   }
 }
 console.log('Light/dark switches and mobile widths passed')
 for(const mode of ['extract','remove','rotate','divide','png']){
   await p.goto(url+'#'+mode)
   await p.waitForFunction(()=>document.querySelector('.primary')?.textContent===document.querySelector('h1')?.textContent)
   await p.setInputFiles('#files','en.pdf')
   if(mode!=='divide'){
     await p.fill('#range','0')
     await p.click('.primary')
     await p.waitForSelector('.primary:enabled')
     assert.match(await p.innerText('output'),/between 1 and 3/)
     await p.fill('#range',mode==='extract'?'3-2,1':'2')
   }else await p.fill('#step','2')
   await p.click('.primary')
   await p.waitForSelector('.primary:enabled')
   if(!await p.locator('[download]').count())throw Error(await p.innerText('output'))
   const [d]=await Promise.all([p.waitForEvent('download'),p.click('[download]')])
   await d.saveAs(d.suggestedFilename())
   console.log(d.suggestedFilename())
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>server.close())
