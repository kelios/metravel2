import React from 'react';
import {act,fireEvent,render,screen,within} from '@testing-library/react';
import {TextDecoder,TextEncoder} from 'node:util';
import ReadyBookPreview from '@/components/books/preview/ReadyBookPreview.web';
import {fetchVerifiedBookAsset} from '@/services/book/readyBooks/download';
import {bookPageTextLayer,loadBookPageText,pageTextParts} from '@/services/book/readyBooks/pageText';
import {textLayerUri,validateTextLayerDocument,type PageTextDescriptor,type PageTextDocument,type PageTextPage} from '@/services/book/readyBooks/pageTextContract.cjs';
import {publishedFixture} from '../../services/book/readyBooks/publicationFixtures';

jest.mock('@/services/book/readyBooks/download',()=>({fetchVerifiedBookAsset:jest.fn()}));
jest.mock('@/components/ui/Button',()=>({__esModule:true,default:jest.requireActual<typeof import('react')>('react').forwardRef<HTMLButtonElement,{label:string;onPress:()=>void;disabled?:boolean}>(({label,onPress,disabled},ref)=><button ref={ref} disabled={disabled} onClick={onPress}>{label}</button>)}));
jest.mock('@/components/books/bookCopy',()=>({useBookCopy:()=>((key:string,params?:Record<string,string>)=>key==='pageTextPage'&&params?`Page ${params.page}`:key)}));

const profileId='pocket-150x100' as const;
const verified:Record<number,PageTextPage>={
  8:{number:8,status:'verified',blocks:[
    {kind:'heading',level:1,text:'Замок Мальборк'},{kind:'heading',level:2,text:'Подзаголовок'},{kind:'paragraph',text:'Мальборк вытянулся вдоль реки Ногат.'},
    {kind:'link',text:'Место на карте',href:'https://metravel.by/map?placeId=15434'},{kind:'link',text:'Статья на сайте',href:'https://metravel.by/travels/malbork'}]},
  11:{number:11,status:'verified',blocks:[{kind:'heading',level:1,text:'Вавель'},{kind:'link',text:'Место на карте',href:'https://metravel.by/map?placeId=2'}]},
  12:{number:12,status:'unavailable'},
};
let serial=0;
/** Each book gets its own file hash, so the loader cache never leaks between tests. */
function bookWithText(components:('body'|'cover')[]=['body']){
  const book=publishedFixture(),documents=new Map<string,PageTextDocument>();
  for(const component of components){
    const group=book.preview.find(p=>p.profileId===profileId&&p.component===component)!;
    const sha256=(++serial).toString(16).padStart(64,'0');
    const identity={bookId:book.id,revision:book.revision,profileId,component,sourceSha256:group.sourceSha256,pageCount:group.pages.length};
    const layer:PageTextDescriptor={schemaVersion:1,kind:'page-text-layer',mime:'application/json',...identity,bytes:10,sha256,uri:textLayerUri({...identity,sha256})};
    const document:PageTextDocument={schemaVersion:1,...identity,contentLocale:'ru',pages:group.pages.map(({number}):PageTextPage=>
      component==='body'&&verified[number]?verified[number]:component==='cover'&&number===1?{number,status:'verified',blocks:[{kind:'heading',level:1,text:'Польша'}]}:{number,status:'blank',visualBlank:true})};
    group.textLayer=layer;documents.set(layer.uri,validateTextLayerDocument(layer,document));
  }
  return {book,documents};
}
const encode=(value:unknown)=>new TextEncoder().encode(JSON.stringify(value)).buffer as ArrayBuffer;
const serve=(documents:Map<string,PageTextDocument>)=>jest.mocked(fetchVerifiedBookAsset).mockImplementation(async file=>encode(documents.get(file.uri)));
const spread=(matches:boolean)=>Object.defineProperty(window,'matchMedia',{configurable:true,value:()=>({matches,addEventListener:jest.fn(),removeEventListener:jest.fn()})});
const block=()=>screen.getByText('pageTextTitle',{selector:'summary'}).closest('details')!;
function toggle(open:boolean){const details=block();act(()=>{details.open=open;fireEvent(details,new Event('toggle'));});}
const goTo=(page:number)=>fireEvent.change(screen.getByRole('spinbutton'),{target:{value:String(page)}});
const part=(value:'body'|'cover')=>fireEvent.change(screen.getByRole('combobox',{name:'previewSection'}),{target:{value}});

beforeEach(()=>{Object.assign(globalThis,{TextDecoder});spread(false);jest.mocked(fetchVerifiedBookAsset).mockReset();});

describe('page text in the online preview',()=>{
  it('stays out of an edition without published text',()=>{
    render(<ReadyBookPreview book={publishedFixture()} profileId={profileId} onClose={jest.fn()}/>);
    expect(screen.queryByText('pageTextTitle')).toBeNull();
    expect(screen.getByText('contents',{selector:'summary'})).toBeTruthy();
  });
  it('reads a place as headings, story and links, then turns to the next page and stays open',async()=>{
    const {book,documents}=bookWithText();serve(documents);
    render(<ReadyBookPreview book={book} profileId={profileId} onClose={jest.fn()}/>);goTo(8);
    expect(fetchVerifiedBookAsset).not.toHaveBeenCalled();
    toggle(true);
    const article=await screen.findByRole('article',{name:'Page 8'});
    expect(within(article).getByRole('heading',{level:4}).textContent).toBe('Замок Мальборк');
    expect(within(article).getByRole('heading',{level:5}).textContent).toBe('Подзаголовок');
    const story=within(article).getByText('Мальборк вытянулся вдоль реки Ногат.');
    expect(story.closest('[lang]')!.getAttribute('lang')).toBe('ru');
    expect(within(within(article).getByRole('list')).getAllByRole('link').map(link=>[link.textContent,link.getAttribute('href')])).toEqual([
      ['Место на карте','https://metravel.by/map?placeId=15434'],['Статья на сайте','https://metravel.by/travels/malbork']]);
    fireEvent.click(screen.getByRole('button',{name:'next'}));
    expect(within(screen.getByRole('article',{name:'Page 9'})).getByText('pageTextBlank')).toBeTruthy();
    expect(screen.queryByText('Замок Мальборк')).toBeNull();
    expect(within(block()).getByRole('status').textContent).toBe('Page 9');
    goTo(12);
    expect(within(screen.getByRole('article',{name:'Page 12'})).getByText('pageTextUnavailable')).toBeTruthy();
    expect(block().open).toBe(true);
    expect(fetchVerifiedBookAsset).toHaveBeenCalledTimes(1);
  });
  it('shows both pages of a desktop spread in reading order',async()=>{
    spread(true);
    const {book,documents}=bookWithText();serve(documents);
    render(<ReadyBookPreview book={book} profileId={profileId} onClose={jest.fn()}/>);goTo(9);toggle(true);
    await screen.findByRole('article',{name:'Page 8'});
    expect(within(block()).getAllByRole('article').map(article=>article.querySelector('h3')!.textContent)).toEqual(['Page 8','Page 9']);
  });
  it('switches to the cover text and stays open across a part without text',async()=>{
    const both=bookWithText(['body','cover']);serve(both.documents);
    const view=render(<ReadyBookPreview book={both.book} profileId={profileId} onClose={jest.fn()}/>);toggle(true);
    await screen.findByRole('article',{name:'Page 1'});part('cover');
    expect(await screen.findByRole('heading',{level:4,name:'Польша'})).toBeTruthy();
    view.unmount();
    const bodyOnly=bookWithText();serve(bodyOnly.documents);
    render(<ReadyBookPreview book={bodyOnly.book} profileId={profileId} onClose={jest.fn()}/>);toggle(true);
    await screen.findByRole('article',{name:'Page 1'});part('cover');
    expect(screen.queryByText('pageTextTitle')).toBeNull();
    part('body');
    expect(block().open).toBe(true);
    expect(await screen.findByRole('article',{name:'Page 1'})).toBeTruthy();
  });
  it('reports a failed load, keeps focus in the block and retries',async()=>{
    const {book,documents}=bookWithText();
    jest.mocked(fetchVerifiedBookAsset).mockRejectedValueOnce(new Error('DOWNLOAD_HASH'));
    render(<ReadyBookPreview book={book} profileId={profileId} onClose={jest.fn()}/>);toggle(true);
    const alert=await screen.findByRole('alert');
    expect(alert.textContent).toContain('pageTextError');
    expect(within(block()).queryByRole('article')).toBeNull();
    serve(documents);
    fireEvent.click(within(alert).getByRole('button',{name:'retry'}));
    expect(document.activeElement).toBe(screen.getByRole('group',{name:'pageTextTitle'}));
    expect(await screen.findByRole('article',{name:'Page 1'})).toBeTruthy();
  });
  it('turns the page by arrow key from a link without losing keyboard focus',async()=>{
    const {book,documents}=bookWithText();serve(documents);
    render(<ReadyBookPreview book={book} profileId={profileId} onClose={jest.fn()}/>);goTo(8);toggle(true);
    const link=await screen.findByRole('link',{name:'Место на карте'});
    link.focus();fireEvent.keyDown(link,{key:'ArrowRight'});
    expect((screen.getByRole('spinbutton') as HTMLInputElement).value).toBe('9');
    expect(block().contains(document.activeElement)).toBe(true);
  });
  it.each(['shiftKey','altKey','ctrlKey','metaKey'])('leaves an arrow with %s to the browser: text selection and history',async modifier=>{
    const {book,documents}=bookWithText();serve(documents);
    render(<ReadyBookPreview book={book} profileId={profileId} onClose={jest.fn()}/>);goTo(8);toggle(true);
    const link=await screen.findByRole('link',{name:'Место на карте'});
    link.focus();
    expect(fireEvent.keyDown(link,{key:'ArrowRight',[modifier]:true})).toBe(true);
    expect((screen.getByRole('spinbutton') as HTMLInputElement).value).toBe('8');
    expect(document.activeElement).toBe(link);
  });
  it('drops a late body answer after switching to the cover',async()=>{
    const {book,documents}=bookWithText(['body','cover']);
    const pending:{uri:string;signal?:AbortSignal;resolve:(bytes:ArrayBuffer)=>void}[]=[];
    jest.mocked(fetchVerifiedBookAsset).mockImplementation((file,signal)=>new Promise(resolve=>{pending.push({uri:file.uri,signal,resolve});}));
    render(<ReadyBookPreview book={book} profileId={profileId} onClose={jest.fn()}/>);toggle(true);part('cover');
    const [body,cover]=pending;
    expect(body.signal?.aborted).toBe(true);
    await act(async()=>cover.resolve(encode(documents.get(cover.uri))));
    await act(async()=>body.resolve(encode(documents.get(body.uri))));
    expect(screen.getByRole('heading',{level:4,name:'Польша'})).toBeTruthy();
  });
});

describe('page text loader',()=>{
  it.each(['revision','sourceSha256','pageCount','bookId','profileId','component'] as const)('hides a layer whose %s differs from the pages on screen',key=>{
    const {book}=bookWithText(),group=book.preview.find(p=>p.textLayer)!;
    expect(bookPageTextLayer(book,profileId,'body')).toBe(group.textLayer);
    const changed={...group.textLayer!,[key]:key==='pageCount'?5:key==='component'?'cover':key==='profileId'?'album-a5':'other'} as PageTextDescriptor;
    group.textLayer={...changed,uri:textLayerUri(changed)};
    expect(bookPageTextLayer(book,profileId,'body')).toBeUndefined();
  });
  it('hides a layer served from another address',()=>{
    const {book}=bookWithText(),group=book.preview.find(p=>p.textLayer)!;
    group.textLayer={...group.textLayer!,uri:'https://metravel.by/travel-books/other.json'};
    expect(bookPageTextLayer(book,profileId,'body')).toBeUndefined();
  });
  it('rejects a document of another edition or with shifted pages and does not cache it',async()=>{
    const {book,documents}=bookWithText(),layer=bookPageTextLayer(book,profileId,'body')!,document=documents.get(layer.uri)!;
    for(const wrong of [{...document,revision:'other'},{...document,pages:document.pages.slice(1)},{...document,pages:[document.pages[1],document.pages[0],...document.pages.slice(2)]},null]){
      jest.mocked(fetchVerifiedBookAsset).mockResolvedValueOnce(encode(wrong));
      await expect(loadBookPageText(layer)).rejects.toThrow('BOOK_PAGE_TEXT_IDENTITY');
    }
    serve(documents);
    expect(await loadBookPageText(layer)).toEqual(document);
  });
  it('groups only neighbouring links and keeps the order of the page',()=>{
    const link=(text:string)=>({kind:'link' as const,text,href:'https://metravel.by/'+text}),paragraph={kind:'paragraph' as const,text:'p'};
    expect(pageTextParts([link('a'),link('b'),paragraph,link('c')])).toEqual([{kind:'links',links:[link('a'),link('b')]},paragraph,{kind:'links',links:[link('c')]}]);
  });
});
