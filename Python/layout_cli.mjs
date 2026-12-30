import {readFileSync,writeFileSync,existsSync} from 'node:fs'
const local=path=>new URL(path,import.meta.url)
const bundled=existsSync(local('./layout.mjs'))
const {writeLayout}=await import(local(bundled?'./layout.mjs':'../Web-App/js/layout.mjs'))
const {default:Zip}=await import(local(bundled?'./jszip.min.js':'../Web-App/libs/jszip.min.js'))
const pages=JSON.parse(readFileSync(process.argv[2],'utf8'))
for(const page of pages)if(page.image)page.image=Buffer.from(page.image,'base64')
const asset=name=>readFileSync(local((bundled?'./':'../Web-App/assets/')+name))
writeFileSync(process.argv[3],await writeLayout(new Zip(),pages,asset))
