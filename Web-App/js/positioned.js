// Simple subset fonts in LibreOffice PDFs can emit spaces before the text.
// Place each logical cluster once, at its first painted glyph, on its baseline.
const key=PDFLib.PDFName.of
const tables=new WeakMap()
function simpleFont(font){
  if(tables.has(font))return tables.get(font)
  if(String(font.get(key('Subtype')))!=='/TrueType')throw Error('Not a simple font')
  const cmap=new TextDecoder().decode(PDFLib.decodePDFRawStream(font.lookup(key('ToUnicode'))).decode())
  if(!/<00>\s*<FF>/i.test(cmap)||cmap.includes('beginbfrange'))throw Error('Not a byte map')
  const glyphs=new Map()
  for(const [,block] of cmap.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)){
    for(const [,id,data] of block.matchAll(/<([\da-f]{2})>\s*<([\da-f]+)>/gi))
      glyphs.set(parseInt(id,16),PDFLib.PDFHexString.of('FEFF'+data).decodeText())
  }
  const first=font.lookup(key('FirstChar')).asNumber()
  const widths=font.lookup(key('Widths')).asArray().map(v=>v.asNumber())
  const result={first,widths,glyphs,name:String(font.get(key('BaseFont')))}
  tables.set(font,result)
  return result
}

export function positioned(stream,fonts,layout=null){
  if((!layout&&(!stream.includes('/ActualText')||!stream.includes('TJ')))||/[\(\)]\s*Tj/.test(stream))return null
  const rows=[]
  let count=0
  let last=0
  for(const match of stream.matchAll(/\bBT\b([\s\S]*?)\bET\b/g)){
    const block=match[1]
    const rgb=[...stream.slice(last,match.index).matchAll(/([\d.]+) ([\d.]+) ([\d.]+) rg/g)].at(-1)
    const color=rgb?rgb.slice(1).map(x=>Math.round(x*255).toString(16).padStart(2,'0')).join(''):'000000'
    last=match.index
    const bold=/\b2 Tr/.test(block),italic=/1 0 0\.\d+ 1 /.test(block)
    let x=0,y=0,font,size,actual=null,claimed=false
    const tokens=/([-\d.]+)\s+([-\d.]+)\s+(Td|Tm)|\/(\w+)\s+([\d.]+)\s+Tf|\/ActualText\s*<FEFF([\da-f]+)>\s*>>\s*BDC|\b(EMC)\b|(<[\da-f]+>|\[[^\]]*\])\s*T[Jj]/gi
    for(const [,left,top,move,id,pt,span,end,run] of block.matchAll(tokens)){
      if(move){
        x=Number(left)+(move==='Td'?x:0)
        y=Number(top)+(move==='Td'?y:0)
      }else if(id){
        font=simpleFont(fonts.lookup(key(id)))
        size=Number(pt)
      }else if(span){
        actual=PDFLib.PDFHexString.of('FEFF'+span).decodeText()
        claimed=false
      }else if(end){
        actual=null
      }else if(run){
        count++
        for(const [,hex,shift] of run.matchAll(/<([\da-f]+)>|(-?[\d.]+)/gi)){
          if(!hex){x-=Number(shift)*size/1000;continue}
          for(let j=0;j<hex.length;j+=2){
            const code=parseInt(hex.slice(j,j+2),16)
            const width=font.widths[code-font.first]*size/1000
            const value=actual===null?font.glyphs.get(code):claimed?'':actual
            if(value===undefined||!Number.isFinite(width))return null
            if(value){
              let line=rows.find(r=>Math.abs(r.y-y)<size*.35)
              if(!line){line={y,items:[]};rows.push(line)}
              line.items.push({x,value,width,name:font.name,size,color,bold,italic})
            }
            claimed=true
            x+=width
          }
        }
      }
    }
  }
  if(count!==[...stream.matchAll(/\bT[Jj]\b/g)].length||!rows.length)return null
  rows.sort((a,b)=>b.y-a.y)
  if(layout)layout.push(...rows)
  return rows.map((row,i)=>{
    const gap=i&&rows[i-1].y-row.y>34?'\n':''
    let text='',right=-Infinity
    for(const g of row.items.sort((a,b)=>a.x-b.x)){
      if(g.x-right>32 && text && !/\s$/.test(text) && !/^\s/.test(g.value))text+=' '
      text+=g.value
      right=Math.max(right,g.x+g.width)
    }
    return gap+text.trim()
  }).join('\n')
}
