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
const cases={
 fr:['Le début du livre.','La lumière éclaire la forêt.','Voici la dernière page.'],
 es:['El primer capítulo.','¿Cómo estás hoy?','Aquí termina la historia.'],
 ru:['Первая страница книги.','Солнце светит над рекой.','Здесь заканчивается рассказ.'],
 ar:['بداية الكتاب','يقرأ الطالب الكتاب','نهاية القصة'],
 zh:['第一章','春天来了。','故事结束了。'],
 en:['Beginning — office, affinity & café.','Middle: “A quick test” 123.','The final line ends here.'],
 te:['ప్రారంభం తెలుగు భాష అందమైనది.','విద్యార్థులు పుస్తకాలు చదువుతున్నారు.','చివరి వాక్యం ఇక్కడ ముగుస్తుంది.'],
 sa:['आरम्भः संस्कृतभाषा सुन्दरी अस्ति।','विद्यार्थिनः पुस्तकानि पठन्ति।','अत्र अन्तिमं वाक्यं समाप्तम्।']}
 fs.writeFileSync('cases.json',JSON.stringify(cases))
const errors=[]
 p.on('pageerror',e=>errors.push(e.message))
 for(const [lang,lines] of Object.entries(cases)){
 const page=await browser.newPage()
 await page.setContent('<style>section{break-after:page;font:20px '+({ar:'Arial',zh:'"Microsoft YaHei"',ru:'Arial'}[lang]||'"Nirmala UI"')+';padding:45px}</style>'+lines.map(s=>'<section dir="auto" lang="'+lang+'">'+s+'</section>').join(''))
 await page.pdf({path:lang+'.pdf',format:'A4'})
 await page.close()
 for(const [mode,font] of [['text'],['docs','Calibri'],['docs','Arial'],['docs','Nirmala UI'],['split']]){
 await p.goto(url+'#'+mode)
 await p.waitForFunction(m=>document.querySelector('h1').textContent===({text:'PDF to text',docs:'PDF to Word',split:'Split by words'})[m],mode)
 await p.setInputFiles('#files',lang+'.pdf')
 if(font)await p.selectOption('#face',font)
 if(mode==='split')await p.fill('#limit','5')
 await p.click('.primary')
 await p.waitForSelector('.primary:enabled')
 if(!await p.locator('[download]').count())throw Error(lang+mode+await p.innerText('output'))
 const [d]=await Promise.all([p.waitForEvent('download'),p.click('[download]')])
 await d.saveAs((font||'')+d.suggestedFilename())
 if(mode==='text' && fs.readFileSync(lang+'.txt','utf8')!==lines.join('\n\n')) throw Error('Text mismatch '+lang+' '+fs.readFileSync(lang+'.txt','utf8'))
 }
 console.log(lang,'website conversions passed')
 }
 await p.goto(url+'#community')
 await p.locator('#paste').waitFor()
 await p.locator('#paste').evaluate(e=>{
 const dt=new DataTransfer()
 dt.setData('text/html','<a class="stitle" href="/s/11126195/1/No-Competition">No Competition</a><a href="/s/11126195/10">Next</a><a href="/s/14481317/1/">Harry Potter And The Streak Of Insanity by ElHope333</a>')
 e.dispatchEvent(new ClipboardEvent('paste',{clipboardData:dt,bubbles:true,cancelable:true}))
 })
 await p.click('.primary')
 if(!(await p.innerText('output')).startsWith('2 work(s)'))throw Error('community duplicate')
 await p.getByText('No Competition',{exact:true}).click()
 await p.waitForSelector('#url')
 if(await p.inputValue('#url')!=='https://www.fanfiction.net/s/11126195')throw Error('wrong ID')
 await p.goBack()
 await p.waitForSelector('#paste')
 if(!(await p.inputValue('#paste')).includes('No Competition'))throw Error('lost queue')
 if(errors.length)throw Error(errors.join())
 console.log('community passed')
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>server.close())
