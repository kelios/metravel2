/** @jest-environment node */
import { readFileSync } from 'node:fs'
import { webcrypto } from 'node:crypto'
import { PDFDocument, PDFArray, PDFDict, PDFName, PDFRawStream, decodePDFRawStream, degrees } from '@cantoo/pdf-lib'
import { parseGameActivityCard } from '@/components/games/gameActivity'
import { printPackItem } from '@/components/games/printPackSelection'
import { buildPrintPack } from '@/services/games/printPack'
import { fetchGameActivity } from '@/components/games/gameActivityApi'
jest.mock('@/components/games/gameActivityApi', () => ({ fetchGameActivity: jest.fn() }))

const assets = 'https://metravel.by/travel-games-media/fixture/'
const font = new Uint8Array(readFileSync('data/travelBooks/assets/fonts/marckscript/MarckScript-Regular.ttf'))
const originalFetch = globalThis.fetch
const cryptoDescriptor = Object.getOwnPropertyDescriptor(globalThis,'crypto')
beforeAll(() => Object.defineProperty(globalThis,'crypto',{configurable:true,value:{subtle:{
  digest(algorithm:string,bytes:BufferSource){
    const view=ArrayBuffer.isView(bytes)?new Uint8Array(bytes.buffer,bytes.byteOffset,bytes.byteLength):new Uint8Array(bytes)
    return webcrypto.subtle.digest(algorithm,Buffer.from(Array.from(view)))
  },
}}}))
afterAll(() => {
  globalThis.fetch = originalFetch
  if (cryptoDescriptor) Object.defineProperty(globalThis,'crypto',cryptoDescriptor)
  else Reflect.deleteProperty(globalThis,'crypto')
})
afterEach(() => jest.clearAllMocks())

function row(id:string,title:string,kind='coloring') {
  return parseGameActivityCard({slug:id,kind,edition:1,title,content_locale:'pl',print_locale:'pl',print_url:assets+id+'.pdf'})!
}
async function pdf(width:number,height:number,rotation=0,count=1){
  const doc = await PDFDocument.create()
  for(let i=0;i<count;i++){
    const page=doc.addPage([width,height])
    page.setCropBox(2,3,width-4,height-6)
    page.setRotation(degrees(rotation))
  }
  return doc.save()
}
function transport(files:Record<string,Uint8Array>) {
  globalThis.fetch = jest.fn(async input => {
    const url = String(input)
    const bytes = url.endsWith('.ttf') ? font : files[url]
    if (!bytes) throw new Error('Unexpected request')
    const response = new Response(new Uint8Array(bytes),{headers:{'content-type':url.endsWith('.ttf')?'font/ttf':'application/pdf'}})
    Object.defineProperty(response,'url',{value:url})
    return response
  })
}
function tocText(pdf:PDFDocument) {
  const page=pdf.getPage(0)
  const fonts=page.node.Resources()!.lookup(PDFName.of('Font'),PDFDict)
  const unicode=new Map<string,string>()
  for(const key of fonts.keys()){
    const font=fonts.lookup(key,PDFDict)
    const source=Buffer.from(decodePDFRawStream(font.lookup(PDFName.of('ToUnicode'),PDFRawStream)).decode()).toString()
    for(const match of source.matchAll(/<([A-Fa-f\d]{4})>\s*<([A-Fa-f\d]{4,})>/g)){
      unicode.set(match[1].toUpperCase(),String.fromCharCode(...match[2].match(/.{4}/g)!.map(hex=>parseInt(hex,16))))
    }
  }
  const contents=page.node.Contents()
  const entries=contents instanceof PDFArray?contents.asArray().map(ref=>pdf.context.lookup(ref)):contents?[contents]:[]
  const decoded=entries.filter((entry):entry is PDFRawStream=>entry instanceof PDFRawStream).map(stream=>Buffer.from(decodePDFRawStream(stream).decode()).toString('latin1')).join('\n')
  return Array.from(decoded.matchAll(/<([A-Fa-f\d]+)>\s*Tj/g),match=>match[1].match(/.{4}/g)!.map(glyph=>unicode.get(glyph.toUpperCase())??'�').join('')).join(' ')
}
it('joins actual source pages in selection order without resizing, with a Polish Unicode TOC and verified A4 worksheet', async () => {
  const first=row('first','Łódź'), second=row('second','Żółw'), sheet=row('sheet','Dziennik','worksheet')
  const detail={...sheet,bindings:[{targetType:'travel',targetId:'1',label:null,travelSlug:'fixture',questCityId:null}],payload:{
    schemaVersion:1,worksheetType:'diary',contentLocale:'pl',printVariants:{
      a4:{url:sheet.printUrl,pageCount:2},a5:{url:assets+'sheet-a5.pdf',pageCount:2},
    },
  }}
  ;(fetchGameActivity as jest.Mock).mockResolvedValue(detail)
  transport({[first.printUrl!]:await pdf(300,420),[second.printUrl!]:await pdf(420,300,90),[sheet.printUrl!]:await pdf(595,842,0,2)})
  const signal=new AbortController().signal
  const result=await buildPrintPack([first,second,sheet].map(item=>printPackItem(item)!), 'Spis treści','pl',signal)
  const merged=await PDFDocument.load(result)
  expect(merged.getTitle()).toBe('Spis treści')
  expect(tocText(merged)).toBe('Spis treści 1. Łódź [PL] 2 2. Żółw [PL] 3 3. Dziennik (A4) [PL] 4')
  expect(merged.getPageCount()).toBe(5)
  expect(merged.getPages().slice(1).map(page=>[page.getWidth(),page.getHeight(),page.getRotation().angle,page.getCropBox()])).toEqual([
    [300,420,0,{x:2,y:3,width:296,height:414}],
    [420,300,90,{x:2,y:3,width:416,height:294}],
    [595,842,0,{x:2,y:3,width:591,height:836}],
    [595,842,0,{x:2,y:3,width:591,height:836}],
  ])
  expect(fetchGameActivity).toHaveBeenCalledWith('sheet','pl',signal)
  expect((globalThis.fetch as jest.Mock).mock.calls.slice(1).map(call=>call[0])).toEqual([first.printUrl,second.printUrl,sheet.printUrl])
  expect(globalThis.fetch).toHaveBeenCalledWith(first.printUrl,expect.objectContaining({signal,credentials:'omit',redirect:'error'}))
  detail.payload.printVariants.a4.pageCount=3
  await expect(buildPrintPack([first,sheet].map(item=>printPackItem(item)!), 'Spis treści','pl',signal)).rejects.toThrow('Worksheet page count changed')
})
it.each([['ru','Оглавление','Мирский замок'],['be','Змест','Мірскі замак'],['uk','Зміст','Київ'],['pl','Spis treści','Łódź'],['en','Contents','Krakow']])('embeds a verified font for %s without transliteration', async (locale,heading,title)=>{
  const one=row('one',title),two=row('two',title)
  const bytes=await pdf(210,297)
  transport({[one.printUrl!]:bytes,[two.printUrl!]:bytes})
  const result=await buildPrintPack([one,two].map(item=>printPackItem(item)!),heading,locale,new AbortController().signal)
  expect((await PDFDocument.load(result)).getTitle()).toBe(heading)
})
it('fails closed on a changed worksheet, alien path, aborted generation and unsupported glyph', async()=>{
  const one=row('one','Test'),two=row('two','Test','worksheet')
  const bytes=await pdf(210,297)
  transport({[one.printUrl!]:bytes,[two.printUrl!]:bytes})
  ;(fetchGameActivity as jest.Mock).mockResolvedValue(null)
  const items=[one,two].map(item=>printPackItem(item)!)
  await expect(buildPrintPack(items,'Contents','en',new AbortController().signal)).rejects.toThrow('Worksheet changed')
  expect(globalThis.fetch).not.toHaveBeenCalledWith(two.printUrl,expect.anything())
  expect(printPackItem({...one,printUrl:'https://example.com/travel-games-media/fixture/one.pdf'})).toBeNull()
  const controller=new AbortController();controller.abort()
  await expect(buildPrintPack(items,'Contents','en',controller.signal)).rejects.toThrow('cancelled')
  await expect(buildPrintPack(items,'😀','en',new AbortController().signal)).rejects.toThrow('Unsupported')
})

it('checks monotonic deadline immediately after a slow PDF parser, before more asset requests',async()=>{
  const one=row('one','Test'),two=row('two','Test')
  const bytes=await pdf(210,297)
  transport({[one.printUrl!]:bytes,[two.printUrl!]:bytes})
  let now=1
  const monotonic=jest.spyOn(performance,'now').mockImplementation(()=>now)
  const original=PDFDocument.load
  const load=jest.spyOn(PDFDocument,'load').mockImplementation(async(...args)=>{
    const source=await original(...args)
    now=60_002
    return source
  })
  try {
    const signal=new AbortController().signal
    await expect(buildPrintPack([one,two].map(item=>printPackItem(item)!), 'Contents','en',signal,60_001)).rejects.toThrow('deadline exceeded')
    expect(signal.aborted).toBe(false)
    expect(globalThis.fetch).not.toHaveBeenCalledWith(two.printUrl,expect.anything())
  } finally { load.mockRestore();monotonic.mockRestore() }
})
