import React from 'react';
import {PassThrough} from 'node:stream';
import {renderToPipeableStream} from 'react-dom/server.node';
import {renderToStaticMarkup} from 'react-dom/server';
import ReadyBookDetails from '@/components/books/ReadyBookDetails.web';
import ReadyBookContents from '@/components/books/ReadyBookContents.web';
import {readyBooks} from '@/services/book/readyBooks/catalog';
import {loadReadyBookMetadata} from '@/services/book/readyBooks/bookMetadata';
import publication from '@/data/travelBooks/manifest.json';
import contents from '@/data/travelBooks/contents.json';

jest.mock('@/components/books/BooksFrame',()=>({BooksFrame:({children,title}:any)=><main><h1>{title}</h1>{children}</main>}));
jest.mock('../../../components/books/preview/ReadyBookPreview',()=>({__esModule:true,default:()=>null}),{virtual:true});
jest.mock('expo-router',()=>({Link:({children,href}:any)=><a href={href}>{children}</a>,useRouter:()=>({push:jest.fn()}),useLocalSearchParams:()=>({}),useFocusEffect:()=>{}}));
jest.mock('@/services/book/readyBooks/bookMetadata',()=>({loadReadyBookMetadata:jest.fn()}));

function streamHtml(element:React.ReactElement){
  return new Promise<string>((resolve,reject)=>{
    const output=new PassThrough();
    let html='';
    output.on('data',chunk=>{html+=chunk.toString();});
    output.on('end',()=>resolve(html));
    output.on('error',reject);
    const stream=renderToPipeableStream(element,{onAllReady:()=>stream.pipe(output),onError:reject});
  });
}

it('streams the exact complete selected-edition contents before effects or the metadata request',async()=>{
  for(const summary of readyBooks){
    const published=publication.books.find(book=>book.id===summary.id)!;
    const html=await streamHtml(<ReadyBookDetails slug={summary.slug}/>);
    const host=document.createElement('div');host.innerHTML=html;
    // «Маршрут книги» shows eight places, but the first HTML carries all of them (#2948).
    const rows=host.querySelectorAll('.rbe-route li');
    expect(rows).toHaveLength(published.stops.length);
    expect(Array.from(rows).map(row=>row.querySelector('.rbe-route-t')?.textContent)).toEqual(published.stops.map(stop=>stop.title));
    expect(Array.from(rows).every(row=>row.querySelector('.rbe-route-t')?.getAttribute('lang')==='ru')).toBe(true);
    expect(Array.from(rows).filter(row=>!row.hasAttribute('hidden'))).toHaveLength(Math.min(8,published.stops.length));
    expect(html).toContain('application/ld+json');
    expect(loadReadyBookMetadata).not.toHaveBeenCalled();
  }
});

it('refuses a different metadata revision rather than showing another edition contents',()=>{
  const summary=readyBooks[0];
  expect(()=>renderToStaticMarkup(<ReadyBookContents book={{...summary,revision:'different'}}/>)).toThrow('BOOK_CONTENTS_IDENTITY');
  expect(()=>renderToStaticMarkup(<ReadyBookContents book={{...summary,metadata:{...summary.metadata,sha256:'0'.repeat(64)}}}/>)).toThrow('BOOK_CONTENTS_IDENTITY');
  expect(contents.books).toHaveLength(readyBooks.length);
});

it('links the visible index title and its printed page to the existing stop preview URL (#4070)',()=>{
  const summary=readyBooks.find(book=>book.slug==='belarus')!;
  const host=document.createElement('div');
  host.innerHTML=renderToStaticMarkup(<ReadyBookContents book={summary}/>);
  const links=host.querySelectorAll<HTMLAnchorElement>('.rbe-route-preview');
  expect(links[0].getAttribute('href')).toBe('/books/belarus?stop=point-356');
  expect(links[1].getAttribute('href')).toBe('/books/belarus?stop=point-421');
  expect(links[0].querySelector('.rbe-route-p')?.textContent).toContain('8');
  expect(links[1].querySelector('.rbe-route-p')?.textContent).toContain('11');
  expect(links[0].querySelector('.rbe-route-t')?.textContent).toContain('Ислочь');
});

it('separates the Polish quest edition’s online starts from its printed page numbers (#4079)',()=>{
  const summary=readyBooks.find(book=>book.slug==='poland-quests-1')!;
  const html=renderToStaticMarkup(<ReadyBookContents book={summary}/>);
  const host=document.createElement('div');
  host.innerHTML=html;
  const rows=Array.from(host.querySelectorAll('.rbe-route li'));
  const published=publication.books.find(book=>book.slug===summary.slug)!;
  expect(rows).toHaveLength(37);
  expect(host.querySelectorAll('.rbe-route a[hreflang="ru"]')).toHaveLength(37);
  rows.forEach((row,index)=>{
    const stop=published.stops[index];
    expect(row.querySelector('a')?.getAttribute('href')).toMatch(new RegExp(`^/quests/[0-9]+/${stop.id}$`));
    expect(row.querySelector('.rbe-route-p')?.textContent).toContain(String(stop.page));
    expect(row.querySelector('.rbe-route-p a')).toBeNull();
  });
  expect(rows[0].querySelector('a')?.getAttribute('href')).toBe('/quests/1/krakow-dragon');
  expect(rows[1].querySelector('a')?.getAttribute('href')).toBe('/quests/1/pakocim-voices');
  for(const other of readyBooks.filter(book=>book.slug!==summary.slug)){
    expect(renderToStaticMarkup(<ReadyBookContents book={other}/>)).not.toContain('hrefLang="ru"');
  }
});
