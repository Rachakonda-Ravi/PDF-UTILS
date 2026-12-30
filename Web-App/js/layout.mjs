import {chapter} from './navigation.js'
const ns='http://schemas.openxmlformats.org/'
const rel=ns+'officeDocument/2006/relationships'
const relationships=ns+'package/2006/relationships'
const type='application/vnd.openxmlformats-officedocument.wordprocessingml'
const fonts={'Lohit Telugu':'Lohit-Telugu','Lohit Devanagari':'Lohit-Devanagari','Timmana':'Timmana'}
const esc=value=>String(value).replace(/[\x00-\x08\x0b-\x1f]/g,'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const twips=points=>Math.round(points*20)
function face(item){
  if(/Timmana/.test(item.name))return 'Timmana'
  if(/Lohit-Telugu/.test(item.name))return 'Lohit Telugu'
  if(/Lohit-Devanagari/.test(item.name))return 'Lohit Devanagari'
  if(/Serif|Times/.test(item.name))return 'Times New Roman'
  if(/[\u0900-\u097f\u0c00-\u0c7f]/.test(item.value))return 'Nirmala UI'
  if(/[\u3400-\u9fff]/.test(item.value))return 'Microsoft YaHei'
  return 'Arial'
}

function compose(row){
  const items=row.items.sort((a,b)=>a.x-b.x)
  const first=items.find(g=>g.value.trim())
  if(!first)return null
  const runs=[],tabs=[]
  let right=-Infinity
  for(const g of items){
    if(!runs.length&&!g.value.trim())continue
    const gap=g.x-right
    const f=face(g)
    const prev=runs.at(-1)
    const style=[f,g.color,g.size,!!g.bold,!!g.italic].join('/')
    if(prev&&gap>32&&g.value.trim()){
      tabs.push(twips(g.x))
      runs.push({tab:true})
    }
    if(!runs.at(-1)?.tab && prev?.style===style)prev.text+=g.value
    else runs.push({style,f,text:g.value,color:g.color||'000000',size:g.size,bold:g.bold,italic:g.italic})
    right=Math.max(right,g.x+g.width)
  }
  const text=runs.map(r=>r.tab?' ':r.text).join('').trim()
  return {x:first.x,y:row.y,size:first.size,runs,tabs,text}
}

function drawing(id,w,h){
  const ext='cx="'+Math.round(w*12700)+'" cy="'+Math.round(h*12700)+'"'
  return '<w:r><w:drawing><wp:anchor distT="0" distB="0" distL="0" distR="0" simplePos="0" relativeHeight="0" behindDoc="1" locked="0" layoutInCell="1" allowOverlap="1">'+
  '<wp:simplePos x="0" y="0"/><wp:positionH relativeFrom="page"><wp:posOffset>0</wp:posOffset></wp:positionH><wp:positionV relativeFrom="page"><wp:posOffset>0</wp:posOffset></wp:positionV><wp:extent '+ext+'/>'+
  '<wp:wrapNone/><wp:docPr id="'+id+'" name="Artwork '+id+'"/><a:graphic><a:graphicData uri="'+ns+'drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="'+id+'" name="Artwork '+id+'"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="img'+id+'"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext '+ext+'/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:anchor></w:drawing></w:r>'
}

function run(r,used){
  if(r.tab)return '<w:r><w:tab/></w:r>'
  if(fonts[r.f])used.add(r.f)
  const size=Math.round(2*r.size)
  return '<w:r><w:rPr><w:rFonts w:ascii="'+r.f+'" w:hAnsi="'+r.f+'" w:cs="'+r.f+'" w:eastAsia="'+r.f+'"/>'+
    (r.bold?'<w:b/><w:bCs/>':'')+(r.italic?'<w:i/><w:iCs/>':'')+
    '<w:noProof/><w:color w:val="'+r.color+'"/><w:sz w:val="'+size+'"/><w:szCs w:val="'+size+'"/></w:rPr><w:t xml:space="preserve">'+esc(r.text)+'</w:t></w:r>'
}

export async function writeLayout(zip,pages,asset){
  const targets=new Map()
  if(!pages.some(p=>p.titles?.length)){
    for(const page of pages.slice(0,12))for(const line of page.rows){
      const match=compose(line)?.text.match(/^\s*(.{2,140}?)\s*(?:…|\.{3,})\s*(\d+)\s*$/)
      if(match)targets.set(Number(match[2])-1,match[1])
    }
  }
  const used=new Set()
  const xml=' xmlns:w="'+ns+'wordprocessingml/2006/main" xmlns:r="'+rel+'"'
  let body='',images='',lastSection=''
  for(const [index,page] of pages.entries()){
    const id=index+1,{width,height}=page
    if(width>1584||height>1584)throw Error('Page exceeds Word’s 22-inch limit.')
    const rows=page.rows.map(compose).filter(Boolean).sort((a,b)=>b.y-a.y)
    if(targets.size>=3&&targets.has(index)){
      const title=targets.get(index), normal=s=>s.replace(/\s+/g,'')
      const prefix=title.match(/^\d+\./)?.[0]
      const found=rows.find(r=>normal(r.text).startsWith(normal(title))||(prefix&&normal(r.text).startsWith(prefix)))
      if(found)page.titles=[{text:found.text,level:1}]
    }
    if(rows.some(r=>/[\u0000\ufffd]/.test(r.text)))throw Error('Unmapped text on page '+id+'. Use OCR or a Unicode PDF.')
    if(page.image){
      zip.file('word/media/p'+id+'.png',page.image)
      images+='<Relationship Id="img'+id+'" Type="'+rel+'/image" Target="media/p'+id+'.png"/>'
    }
    if(!rows.length)rows.push({x:0,y:height-12,size:1,runs:[],tabs:[],text:''})
    // Word suppresses space-before at page breaks and centers the baseline
    // inside oversized exact lines. Reserve the top whitespace separately.
    const first=rows[0]
    const inset=Math.max(0,height-first.y+first.size*.26-Math.max(14,first.size*1.35))
    const same=index>0&&pages[index-1].width===width&&pages[index-1].height===height
    const pageBreak=same?'<w:pageBreakBefore/>':''
    if(inset>=1)body+='<w:p><w:pPr>'+pageBreak+'<w:spacing w:before="0" w:after="0" w:line="'+twips(inset)+'" w:lineRule="exact"/><w:rPr><w:sz w:val="2"/></w:rPr></w:pPr></w:p>'
    let previous=inset>=1?inset:0
    const section='<w:sectPr><w:type w:val="nextPage"/><w:pgSz w:w="'+twips(width)+'" w:h="'+twips(height)+'"/><w:pgMar w:top="0" w:right="0" w:bottom="0" w:left="0" w:header="0" w:footer="0" w:gutter="0"/></w:sectPr>'
    lastSection=section
    const next=pages[index+1]
    const resize=next&&(next.width!==width||next.height!==height)
    for(const [j,row] of rows.entries()){
      const end=Math.min(height-.5,height-row.y+row.size*.26)
      const advance=Math.max(1,end-previous)
      previous=end
      const spacing=!j?advance:Math.min(advance,Math.max(14,row.size*1.35))
      const heading=page.titles?.find(t=>t.text.trim()===row.text)?.level||
        chapter(row.text)
      body+='<w:p><w:pPr>'+(heading?'<w:pStyle w:val="Heading'+Math.min(9,heading)+'"/>':'')+
        (!j&&inset<1?pageBreak:'')+'<w:widowControl w:val="0"/>'+
        (row.tabs.length?'<w:tabs>'+row.tabs.map(t=>'<w:tab w:val="left" w:pos="'+t+'"/>').join('')+'</w:tabs>':'')+
        '<w:snapToGrid w:val="0"/><w:spacing w:before="'+twips(advance-spacing)+'" w:after="0" w:line="'+twips(spacing)+'" w:lineRule="exact"/><w:ind w:left="'+twips(row.x)+'" w:right="0"/>'+
        (heading?'<w:outlineLvl w:val="'+(Math.min(9,heading)-1)+'"/>':'')+
        '<w:rPr><w:sz w:val="2"/><w:szCs w:val="2"/></w:rPr>'+(resize&&j===rows.length-1?section:'')+'</w:pPr>'+
        (!j&&page.image?drawing(id,width,height):'')+row.runs.map(r=>run(r,used)).join('')+'</w:p>'
    }
  }
  let table='',links=''
  for(const [i,name] of [...used].entries()){
    const bytes=new Uint8Array(await asset(fonts[name]+'.ttf'))
    const guid=crypto.randomUUID().toUpperCase()
    const mask=guid.replaceAll('-','').match(/../g).reverse().map(x=>parseInt(x,16))
    for(let j=0;j<32;j++)bytes[j]^=mask[j%16]
    zip.file('word/fonts/font'+i+'.odttf',bytes)
    table+='<w:font w:name="'+name+'"><w:embedRegular r:id="f'+i+'" w:fontKey="{'+guid+'}"/></w:font>'
    links+='<Relationship Id="f'+i+'" Type="'+rel+'/font" Target="fonts/font'+i+'.odttf"/>'
  }
  const types={document:'document.main',fontTable:'fontTable',settings:'settings',styles:'styles'}
  zip.file('[Content_Types].xml','<Types xmlns="'+ns+'package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="odttf" ContentType="application/vnd.openxmlformats-officedocument.obfuscatedFont"/>'+Object.entries(types).map(([k,v])=>'<Override PartName="/word/'+k+'.xml" ContentType="'+type+'.'+v+'+xml"/>').join('')+'</Types>')
  zip.file('_rels/.rels','<Relationships xmlns="'+relationships+'"><Relationship Id="r1" Type="'+rel+'/officeDocument" Target="word/document.xml"/></Relationships>')
  zip.file('word/_rels/document.xml.rels','<Relationships xmlns="'+relationships+'">'+images+['styles','settings','fontTable'].map(k=>'<Relationship Id="'+k+'" Type="'+rel+'/'+k+'" Target="'+k+'.xml"/>').join('')+'</Relationships>')
  zip.file('word/fontTable.xml','<w:fonts'+xml+'>'+table+'</w:fonts>')
  zip.file('word/_rels/fontTable.xml.rels','<Relationships xmlns="'+relationships+'">'+links+'</Relationships>')
  zip.file('word/settings.xml','<w:settings'+xml+'><w:embedTrueTypeFonts/><w:doNotAutoCompressPictures/><w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat></w:settings>')
  zip.file('word/styles.xml','<w:styles'+xml+'><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>'+Array.from({length:9},(_,i)=>'<w:style w:type="paragraph" w:styleId="Heading'+(i+1)+'"><w:name w:val="heading '+(i+1)+'"/><w:qFormat/><w:pPr><w:outlineLvl w:val="'+i+'"/></w:pPr></w:style>').join('')+'</w:styles>')
  zip.file('word/document.xml','<w:document'+xml+' xmlns:wp="'+ns+'drawingml/2006/wordprocessingDrawing" xmlns:a="'+ns+'drawingml/2006/main" xmlns:pic="'+ns+'drawingml/2006/picture"><w:body>'+body+lastSection+'</w:body></w:document>')
  return zip.generateAsync({type:'uint8array',compression:'DEFLATE'})
}
