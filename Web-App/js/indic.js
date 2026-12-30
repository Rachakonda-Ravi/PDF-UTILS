import {positioned} from './positioned.js'
// Chromium prints reordered glyphs inside ActualText spans. Preserve logical
// Unicode order, including explicit space glyphs, for Identity-H text runs.
const decode = stream => new TextDecoder('latin1').decode(PDFLib.decodePDFRawStream(stream).decode())
const utf16 = hex => PDFLib.PDFHexString.of('FEFF'+hex).decodeText()
const name = key => PDFLib.PDFName.of(key)
function mapping(font){
  if(font.get(name('Encoding'))?.toString()!=='/Identity-H') throw Error('Unsupported font encoding')
  const cmap=decode(font.lookup(name('ToUnicode')))
  const table=new Map()
  for(const [,block] of cmap.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)){
    for(const [,key,val] of block.matchAll(/<([\da-f]{4})>\s*<([\da-f]+)>/gi)) table.set(parseInt(key,16),utf16(val))
  }
  for(const [,block] of cmap.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)){
    if(block.includes('[')) throw Error('Array range')
    for(const [,a,b,c] of block.matchAll(/<([\da-f]{4})>\s*<([\da-f]{4})>\s*<([\da-f]{4})>/gi)){
      const start=parseInt(a,16)
      for(let i=start;i<=parseInt(b,16);i++) table.set(i,String.fromCharCode(parseInt(c,16)+i-start))
    }
  }
  return table
}

export function logicalText(page,layout=null){
  const content=page.node.Contents()
  const stream=content instanceof PDFLib.PDFArray?Array.from({length:content.size()},(_,i)=>decode(content.lookup(i))).join('\n'):decode(content)
  if(layout || (stream.includes('TJ')&&stream.includes('/ActualText')))return positioned(stream,page.node.Resources().lookup(name('Font')),layout)
  if(!stream.includes('/ActualText')||/\b(?:TJ|Do|BI|T\*)\b|['"]/.test(stream)) return null
  const fonts=page.node.Resources().lookup(name('Font'))
  const tables=new Map()
  let reversed=null, table, span=false, result='', baseline
  const tokens=/\/ActualText\s*<FEFF([\da-f]+)>\s*>>\s*BDC|\b(EMC|BDC|BMC)\b|\/(\w+)\s+[\d.]+\s+Tf|([-\d.]+)\s+Tm|<([\da-f]+)>\s*Tj|\b(Tj)\b/gi
  for(const [,actual,mark,font,y,hex,unknown] of stream.matchAll(tokens)){
    if(unknown||mark==='BDC') return null
    if(actual){
      if(span) return null
      span=utf16(actual)
    }else if(mark==='BMC'){
      if(reversed||!stream.includes('/ReversedChars BMC'))return null
      reversed=[]
    }else if(mark==='EMC'&&!span&&reversed){
      result+=reversed.reverse().join('')
      reversed=null
    }else if(mark){
      if(!span) return null
      if(reversed) reversed.push(span)
      else result+=span
      span=false
    }else if(font){
      if(!tables.has(font)) tables.set(font,mapping(fonts.lookup(name(font))))
      table=tables.get(font)
    }else if(y){
      if(result && Math.abs(Number(y)-baseline)>2) result+='\n'
      baseline=Number(y)
    }else if(!span){
      if(hex.length%4) return null
      for(let i=0;i<hex.length;i+=4){
        const char=table?.get(parseInt(hex.slice(i,i+4),16))
        if(!char) return null
        if(reversed) reversed.push(char)
        else result+=char
      }
    }
  }
  return reversed||span||!result||result.includes('\0')?null:result
}
